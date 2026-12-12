// 第四关 · 乌林楼船 · 周默（wl_flagship / wl_tower）首领场动态演出与双船火烧沉江系统（返工精修版）：
//   1. 四档明度拉开（一阶段不再整屏暗藏蓝）：
//      - 甲板：深湿褐桐油木板（比旧版暗蓝灰高一档）+ 提灯/火盆周边直角暖光斑；
//      - 江水：更暗的黑蓝江面 + 碎方块橙色火倒影与灯点（西舷外让出宽敞黑蓝水面、东侧水渠清晰读成水）；
//      - 邻船：甲板低半层、桅上卷浅米色硬帆、舷边成排暖灯；
//      - 主桅望楼：全船最亮大件（浅暖木桅、横桁卷浅米色帆、望斗暖灯、周默红令旗）。
//   2. 进场亮相镜头（约 2.35 秒，0.25 秒后可跳过，亮相期自动隐去房间横幅）。
//   3. 二阶段「火烧断船 · 倒桅跃舰」（约 3.95 秒，0.45 秒后可跳过、主角无敌、结束保安全站位）：
//      - 头半秒镜头正对两侧僚舰齐射 18 支长尾亮橙体素火箭落向船头，随后船头燃起真像素火 Blaze 并分 6 波烧沉入江；
//      - 船头烧塌后专门给主桅一拍：预警亮起 -> 浅木主桅带着浅米色帆整根砸落甲板迸出木屑，倒后浅色帆摊在甲板上形成明亮掩体轮廓；
//      - 断口留一道焦黑烧痕带与一明一暗的余烬方块，断口三盏橙色点光（全场景共 4 盏，远低于上限）为人物、舷栏与倒桅打出橙色边光，两船水渠内增亮碎方块火倒影；
//      - 所有火势均压在焦黑残骸龙骨与烧船船体上，绝无空水漂火。
import * as THREE from 'three';
import { V3 } from '../engine/world';
import type { BattleActor } from '../bestiary/battle';
import { VoxWorld } from '../look/voxkit';
import { toon } from '../look/toon';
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
const WOOD_CHIPS = [0xa88258, WL.red, WL.char, 0xe2d6be, 0xff9428];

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
  bossActor: () => BattleActor | null;
  heroGrounded: () => boolean;
  onBoarded: () => boolean;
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

/** Build ONE merged Phase-1 static bow deck (rich wet-brown oiled wood + orthogonal warm lantern pools + extra-low West rail!). */
function buildStaticBowMesh(rects: Rect[], L: Layout): THREE.Mesh | null {
  if (!rects.length) return null;
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], idx: number[] = [];
  const cDeckA = new THREE.Color(0x684f3c);
  const cDeckB = new THREE.Color(0x5c4534);
  const cRunner = new THREE.Color(0x785c46);
  const cWarmPool = new THREE.Color(0x906c46);
  const cTrim = new THREE.Color(WL.red);
  const cSeam = new THREE.Color(0x30231b);
  const cTar = new THREE.Color(WL.tar);
  const cRed = new THREE.Color(WL.red);
  const cWoodL = new THREE.Color(0xa68258);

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

  // 1) Deck plank tiles over every collapsible bow rect (exact alignment with wl_tower.ts wet-brown stern!)
  const yTop = 0.005;
  for (const r of rects) {
    const nx = Math.max(1, Math.round((r.x1 - r.x0) / MAP_CELL));
    const nz = Math.max(1, Math.round((r.z1 - r.z0) / MAP_CELL));
    const dx = (r.x1 - r.x0) / nx, dz = (r.z1 - r.z0) / nz;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x0 = r.x0 + i * dx, x1 = x0 + dx, z0 = r.z0 + j * dz, z1 = z0 + dz + (j === nz - 1 ? 0.08 : 0);
      const xm = (x0 + x1) * 0.5, zm = (z0 + z1) * 0.5;
      const mx = Math.abs(xm - L.mainCX);
      const rim = 0.05;
      pushQuad([x0, yTop - 0.003, z1], [x1, yTop - 0.003, z1], [x1, yTop - 0.003, z0], [x0, yTop - 0.003, z0], [0, 1, 0], cSeam);
      // Orthogonal warm lantern light patches near bow corners & prow braziers!
      const isWarmPool = (zm < L.bowZ0 + 3.6 && (xm < L.mainX0 + 4.0 || xm > L.mainX1 - 4.0))
        || (zm > L.bowZ1 - 4.2 && xm < L.mainX0 + 4.4);
      const baseC = isWarmPool ? cWarmPool : (mx < 2.2 ? cRunner : (((i + j) & 1) ? cDeckA : cDeckB));
      pushQuad([x0 + rim, yTop, z1 - rim], [x1 - rim, yTop, z1 - rim], [x1 - rim, yTop, z0 + rim], [x0 + rim, yTop, z0 + rim], [0, 1, 0], baseC);
      if (mx >= 1.8 && mx <= 2.95) {
        const tx = xm < L.mainCX ? L.mainCX - 2.24 : L.mainCX + 2.24;
        if (tx >= x0 && tx <= x1) {
          pushQuad([tx - 0.14, yTop + 0.002, z1], [tx + 0.14, yTop + 0.002, z1], [tx + 0.14, yTop + 0.002, z0], [tx - 0.14, yTop + 0.002, z0], [0, 1, 0], cTrim);
        }
      }
    }
  }

  // 2) Bow outer hull strakes (y = -2.4 .. -0.04) + extra-low West rail (0.28m) & prow rail
  const bx0 = L.mainX0, bx1 = L.mainX1, bz0 = L.bowZ0, bz1 = L.bowZ1;
  pushBox(bx0 - 0.36, FLAGSHIP_WATER_Y - 0.3, bz0 - 0.36, bx0 + 0.04, -0.55, bz1, cTar);
  pushBox(bx0 - 0.36, -0.55, bz0 - 0.36, bx0 + 0.04, -0.02, bz1, cTrim, cRed);
  pushBox(bx1 - 0.08, FLAGSHIP_WATER_Y - 0.3, bz0 - 0.36, bx1 + 0.06, -0.55, bz1, cTar);
  pushBox(bx1 - 0.08, -0.55, bz0 - 0.36, bx1 + 0.06, -0.02, bz1, cTrim, cRed);
  pushBox(bx0 - 0.36, FLAGSHIP_WATER_Y - 0.3, bz0 - 0.36, bx1 + 0.06, -0.55, bz0 + 0.04, cTar);
  pushBox(bx0 - 0.36, -0.55, bz0 - 0.36, bx1 + 0.06, -0.02, bz0 + 0.04, cTrim, cRed);
  pushBox(bx0 - 0.12, 0, bz0 - 0.12, bx0 + 0.12, 0.16, bz1, cTar);
  pushBox(bx0 - 0.12, 0.16, bz0 - 0.12, bx0 + 0.12, 0.28, bz1, cRed, cWoodL);
  pushBox(bx0 - 0.14, 0, bz0 - 0.14, bx1 + 0.14, 0.22, bz0 + 0.14, cTar);
  pushBox(bx0 - 0.14, 0.22, bz0 - 0.14, bx1 + 0.14, 0.36, bz0 + 0.14, cRed, cWoodL);
  for (let x = bx0 + 1.5; x <= bx1 - 1.5; x += 4.2) {
    pushBox(x - 0.14, 0, bz0 - 0.14, x + 0.14, 0.52, bz0 + 0.14, cTar, cWoodL);
  }
  for (let z = bz0 + 2.0; z <= bz1 - 1.5; z += 4.2) {
    pushBox(bx0 - 0.14, 0, z - 0.14, bx0 + 0.14, 0.44, z + 0.14, cTar, cWoodL);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, toon(0xffffff, { vertexColors: true, rim: 0.35, self: 0.05 }));
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.userData.noBatch = true;
  mesh.name = 'flagshipBowStatic';
  return mesh;
}

/** Build Phase-2 charred black scorched deck band + protruding charred sunken bow wreck ribs & snapped prow timbers (NO floating fires!). */
function buildSunkenKeelMesh(L: Layout): THREE.Group {
  const w = new VoxWorld(0.14, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const cx = (m: number) => Math.round(m / 0.14);
  const cy = (m: number) => Math.round(m / 0.14);
  const cz = (m: number) => Math.round(m / 0.14);

  // 1) Bold 1.6m charred-black scorched deck band along the surviving stern north edge (orthogonal stepped border!)
  const zBreak = cz(L.sternZ0);
  const xStart = cx(L.mainX0 + 0.15), xEnd = cx(L.mainX1 - 0.15);
  bx(xStart, cy(-2.3), zBreak - 1, xEnd, -1, zBreak + 1, 0x161211);
  // Wide charred black scorched planks across z = L.sternZ0 .. L.sternZ0 + 1.55m!
  bx(xStart, 0, zBreak, xEnd, 0, zBreak + 7, 0x1b1615);
  for (let x = xStart; x <= xEnd - 8; x += 12) {
    const ext = 3 + (Math.abs(x * 5) % 5);
    bx(x, 0, zBreak + 7, x + 9, 0, zBreak + 7 + ext, 0x221b19);
  }
  // Splintered charred plank tips jutting out into the fire break-line
  for (let x = xStart + 2; x <= xEnd - 3; x += 6) {
    const jut = 2 + ((Math.abs(x * 7) % 5));
    bx(x, -1, zBreak - jut, x + 3, 0, zBreak, 0x181312);
    bx(x, 0, zBreak - jut, x + 3, 0, zBreak - jut + 1, 0xe86c18, 1);
  }

  // 2) Substantial half-submerged charred Lou-Chuan hull wreck ribs & snapped prow wreck sticking OUT of the -2.2m river right under every sunken-bow fire!
  const yWat = cy(FLAGSHIP_WATER_Y);
  // Central charred keel spine
  bx(cx(L.mainCX - 0.55), yWat - 2, cz(L.bowZ0 + 0.5), cx(L.mainCX + 0.55), yWat + 4, cz(L.bowZ1 - 0.6), 0x1a1514);
  // Five massive arched charred hull rib frames protruding visibly above water (y = -2.2 .. -0.5m!)
  for (let i = 0; i < 5; i++) {
    const rz = L.bowZ0 + 2.0 + i * 2.9;
    const Z = cz(rz);
    bx(cx(L.mainX0 + 1.6), yWat, Z - 2, cx(L.mainX1 - 1.6), yWat + 3, Z + 2, 0x1e1715);
    const hW = i < 2 ? 12 : 9;
    const hE = i > 2 ? 11 : 8;
    bx(cx(L.mainX0 + 0.5), yWat, Z - 2, cx(L.mainX0 + 2.3), yWat + hW, Z + 2, 0x1a1413);
    bx(cx(L.mainX0 + 0.7), yWat + hW - 1, Z - 1, cx(L.mainX0 + 2.1), yWat + hW, Z + 1, 0xe26818, 1);
    bx(cx(L.mainX1 - 2.3), yWat, Z - 2, cx(L.mainX1 - 0.5), yWat + hE, Z + 2, 0x1a1413);
    bx(cx(L.mainX1 - 2.1), yWat + hE - 1, Z - 1, cx(L.mainX1 - 0.7), yWat + hE, Z + 1, 0xe26818, 1);
  }
  // Charred floating deckhouse timber wrecks directly under each sunken-bow Blaze vent (dark charred hull ribs + restrained ember cracks — ZERO orange slabs or floating fire!)
  for (const [fx, fz, hw, hd, hh] of [
    [L.mainCX - 5.2, L.bowZ0 + 6.4, 2.4, 1.8, 7],
    [L.mainCX + 2.6, L.bowZ0 + 5.2, 2.5, 1.8, 8],
    [L.mainCX - 1.4, L.sternZ0 - 4.2, 2.6, 1.6, 7],
    [L.mainCX - 6.6, L.bowZ0 + 2.2, 2.2, 1.5, 6],
    [L.mainCX + 4.6, L.bowZ0 + 2.4, 2.2, 1.5, 6],
  ] as const) {
    const X = cx(fx), Z = cz(fz), rw = cx(hw), rd = cz(hd);
    bx(X - rw, yWat - 1, Z - rd, X + rw, yWat + hh, Z + rd, 0x1b1514);
    bx(X - rw + 1, yWat + hh, Z - rd + 1, X + rw - 1, yWat + hh + 1, Z + rd - 1, 0x261d1a);
    // Restrained smoldering ember crack in the center of the charred timber wreck
    bx(X - 4, yWat + hh + 1, Z - 2, X + 4, yWat + hh + 1, Z + 2, 0xc85414, 1);
    // Snapped charred timber ribs & broken mast stub rising up out of the burning wreck!
    bx(X - 2, yWat + hh, Z - 2, X + 2, yWat + hh + 8, Z + 2, 0x181312);
    bx(X - rw, yWat + hh, Z - 2, X - rw + 2, yWat + hh + 5, Z + 2, 0x1e1715);
    bx(X + rw - 2, yWat + hh, Z - 2, X + rw, yWat + hh + 4, Z + 2, 0x1e1715);
  }

  const g = finishVox(w, 1.35, false);
  g.visible = false;
  g.name = 'flagshipSunkenKeel';
  return g;
}

/** Build pulsing glowing voxel ember blocks embedded inside the charred Phase-2 break-edge band (1 draw call!). */
function buildBreakEmbersMesh(L: Layout): { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial } {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const cHot = new THREE.Color(0xffb430);
  const cDeep = new THREE.Color(0xff5e14);
  const pushBox = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: THREE.Color) => {
    const base = pos.length / 3;
    const pts: Array<[number, number, number]> = [
      [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0],
      [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
    ];
    for (const p of pts) { pos.push(p[0], p[1], p[2]); col.push(c.r, c.g, c.b); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    idx.push(base + 4, base + 5, base + 6, base + 4, base + 6, base + 7);
  };
  let k = 0;
  for (let x = L.mainX0 + 0.6; x <= L.mainX1 - 0.8; x += 0.95) {
    const zOff = 0.12 + ((k * 7) % 5) * 0.26;
    const sz = 0.24 + ((k * 3) % 3) * 0.10;
    pushBox(x, 0.01, L.sternZ0 + zOff, x + sz, 0.085, L.sternZ0 + zOff + sz * 0.75, (k % 2 === 0) ? cHot : cDeep);
    k++;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;
  mesh.userData.noBatch = true;
  mesh.name = 'flagshipBreakEmbers';
  return { mesh, mat };
}

/** Build Phase-2 intense orange broken-block fire reflections inside the water channel between the two ships (1 draw call!). */
function buildPhase2ChannelReflections(L: Layout): THREE.Mesh {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const wy = FLAGSHIP_WATER_Y + 0.11;
  const cBright = new THREE.Color(0xffb432);
  const cMid = new THREE.Color(0xff7418);
  const cDeep = new THREE.Color(0xc84610);
  const pushQuad = (x0: number, z0: number, x1: number, z1: number, c: THREE.Color) => {
    const base = pos.length / 3;
    for (const p of [[x0, wy, z1], [x1, wy, z1], [x1, wy, z0], [x0, wy, z0]]) {
      pos.push(p[0], p[1], p[2]); col.push(c.r, c.g, c.b);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let i = 0; i < 16; i++) {
    const rz = L.bowZ0 + 1.2 + i * 2.05;
    const rw = 0.55 + (i % 3) * 0.16;
    const ox = (i % 2 === 0) ? -0.14 : 0.14;
    const c = (i % 3 === 0) ? cBright : (i % 3 === 1) ? cMid : cDeep;
    pushQuad(L.chanCX + ox - rw, rz - 0.24, L.chanCX + ox + rw, rz + 0.24, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  mesh.visible = false;
  mesh.userData.noBatch = true;
  mesh.name = 'flagshipP2ChannelRefl';
  return mesh;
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
  bx(-2, 11, z0, 2, 12, z1, 0xa88258);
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

/** Build the BRIGHTEST Landmark Prop on the Flagship: 7.3m Light-Timber Watchtower Main Mast + Bulky Light-Beige Furled Sail + Glowing Crow's-Nest Lantern + Zhou Mo's Crimson Command Flag! */
function buildWatchtowerMastVox(): (w: VoxWorld) => void {
  return (w: VoxWorld) => {
    const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
      w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
    };
    const MAST_WOOD = 0xa88258;
    const MAST_LIGHT = 0xc29a6c;
    const SAIL_LIGHT = 0xeee4ce;
    const SAIL_MID = 0xd8cab0;
    const CORD = 0x5c422c;

    // 1) Stepped iron-banded mast partner & timber deck footing (y = 0..10)
    bx(-9, 0, -9, 9, 3, 9, 0x3b2c20);
    bx(-7, 4, -7, 7, 10, 7, MAST_WOOD);
    bx(-8, 6, -8, 8, 7, 8, WL.ironL);
    // 2) Bright warm-tan main mast shaft + iron bands + watchtower support struts (y = 11..102)
    bx(-3, 11, -3, 3, 102, 3, MAST_WOOD);
    bx(-2, 11, -3, 2, 102, -3, MAST_LIGHT);
    bx(-2, 11,  3, 2, 102,  3, MAST_LIGHT);
    for (let y = 16; y <= 94; y += 14) bx(-4, y, -4, 4, y + 1, 4, WL.ironL);
    for (const s of [-1, 1]) {
      bx(s * 6 - 1, 4, -5, s * 6 + 1, 42, -3, 0x6a4e34);
      bx(s * 6 - 1, 4,  3, s * 6 + 1, 42,  5, 0x6a4e34);
    }
    // 3) Elevated Crow's-Nest Watchtower Platform (望楼斗台, y = 42..54) with bright crimson parapet & glowing warm amber lantern!
    bx(-12, 42, -10, 12, 44, 10, MAST_WOOD);
    bx(-13, 45, -11, 13, 51, -10, 0xb82c22);
    bx(-13, 45,  10, 13, 51,  11, 0xb82c22);
    bx(-13, 45, -10, -12, 51, 10, 0xd43628);
    bx( 12, 45, -10,  13, 51, 10, 0xd43628);
    bx(-13, 52, -11, 13, 53, 11, MAST_LIGHT);
    // Large bright glowing warm lookout lantern in/on crow's nest (unmistakable warm beacon from top-down combat cam!)
    bx(12, 46, -3, 17, 52, 3, 0xffd258, 1);
    bx(12, 53, -3, 17, 54, 3, WL.tar);
    bx(12, 45, -3, 17, 45, 3, WL.tar);
    bx(-3, 46, 11, 3, 52, 15, 0xffd258, 1);
    // 4) Wide cross-yard with BULKY ROLLED LIGHT-BEIGE SAIL (浅米色帆, y = 66..92 — brightest element on deck!)
    bx(-3, 88, -24, 3, 91, 24, 0x7c5a38);
    // Thick rolled light-beige sail cylinder slung right along the yardarm!
    bx(-6, 78, -22, 7, 88, 22, SAIL_LIGHT);
    bx(-5, 76, -22, 6, 78, 22, SAIL_MID);
    for (const lz of [-18, -9, 0, 9, 18]) {
      bx(-7, 76, lz - 1, 8, 89, lz + 1, CORD);
    }
    // Lower draped light-beige sail sheet & crimson Wei war band
    bx(2, 60, -19, 5, 76, 19, SAIL_LIGHT);
    bx(2, 66, -19, 5, 70, 19, 0xd22a22);
    bx(-2, 58, -20, 4, 60, 20, 0x7c5a38);
    // 5) Bold Zhou Mo crimson-and-gold command banner streaming cleanly eastward from the masthead!
    bx(3, 93, -2, 22, 102, 2, 0xdc261e);
    bx(5, 95, -2, 18, 100, 2, 0xf2c246);
    bx(7, 96, -2, 16, 99, 2, 0xdc261e);
    bx(22, 93, -2, 26, 96, 2, 0xb81e18);
    bx(22, 99, -2, 26, 102, 2, 0xb81e18);
  };
}

/** Build the bright spread-out light-beige fallen sail & crimson banner draped over the toppled mast (makes the Phase-2 cover silhouette pop brightly!). */
function buildFallenSailSpread(L: Layout): THREE.Group {
  const w = new VoxWorld(0.11, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  const SAIL_L = 0xeee4ce;
  const SAIL_M = 0xd6c8ae;
  // Bright stepped light-beige sail cloth billowing across the deck around the fallen mast (x = +3.2..+6.4m east of mastX!)
  bx(28, 0, -14, 54, 1, 14, SAIL_M);
  bx(30, 1, -12, 52, 2, 12, SAIL_L);
  bx(34, 2, -8,  48, 3,  8, SAIL_L);
  // Crimson Wei war stripe across the spread light-beige sail
  bx(38, 2, -12, 43, 3, 12, 0xd42a22);
  // Broken timber yardarm lying across the spread sail
  bx(32, 3, -15, 34, 5, 15, 0x8e6a44);
  // Zhou Mo's fallen crimson-and-gold command banner pinned at the tip of the mast
  bx(52, 0, -5, 62, 1, 5, 0xdc2820);
  bx(54, 1, -3, 60, 1, 3, 0xf2c246);

  const g = finishVox(w, 1.0, false);
  g.position.set(L.mastX, 0.02, L.mastZ);
  g.visible = false;
  g.name = 'flagshipFallenSailSpread';
  return g;
}

/** Build the heavy iron-bound oak Boarding Gangplank (跳板) that slams across the 1.96m river channel in Phase 2! */
function buildGangplank(L: Layout): THREE.Group {
  const w = new VoxWorld(0.08, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  bx(-28, 0, -18, 0, 1, 18, WL.woodD);
  bx(-28, 2, -17, 0, 2, 17, 0xb08c60);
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
      if (i % 2 === 0) bx(X - 1, -3 + sag, Z - 1, X + 1, -2 + sag, Z + 1, WL.ironL);
      else bx(X - 1, -4 + sag, Z, X + 1, -1 + sag, Z, WL.iron);
    }
  }
  const g = finishVox(w, 1.0, false);
  g.name = 'flagshipChannelChains';
  return g;
}

/** Build a BOLD, UNMISTAKABLE glowing voxel fire-arrow with a 2.6m stepped bright-orange flame trail (clearly visible in frames 001–002 of shift_sheet!). */
function buildFireArrowMesh(): THREE.Group {
  const g = new THREE.Group();
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.28, 0.50),
    new THREE.MeshBasicMaterial({ color: 0xffe468, toneMapped: false }),
  );
  head.position.z = 0.65;
  const trail1 = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.22, 0.72),
    new THREE.MeshBasicMaterial({ color: 0xff9a24, toneMapped: false }),
  );
  trail1.position.z = 0.05;
  const trail2 = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.16, 0.85),
    new THREE.MeshBasicMaterial({ color: 0xff6214, toneMapped: false }),
  );
  trail2.position.z = -0.75;
  const trail3 = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.11, 0.78),
    new THREE.MeshBasicMaterial({ color: 0xd8420c, toneMapped: false }),
  );
  trail3.position.z = -1.55;
  for (const m of [head, trail1, trail2, trail3]) m.userData.noBatch = true;
  g.add(head, trail1, trail2, trail3);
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
  private breakEmbers: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial };
  private p2ChannelRefl: THREE.Mesh;
  private fallenSailSpread: THREE.Group;
  private gunwaleWall: THREE.Group;
  private gangplank: THREE.Group;
  private channelChains: THREE.Group;
  private blaze: Blaze;
  private blazeStage: 0 | 1 | 2 = 0; // 0 = vista only, 1 = vista + bow deck fire, 2 = vista + sunken hull-wreck fire + severed break-line!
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

  // Phase-2 fire & sinking shift (~3.95s, skippable after 0.45s)
  shiftActive = false;
  shifted = false;
  shiftT = 0;
  private readonly shiftDur = 3.95;
  private transfer: { start: THREE.Vector3; end: THREE.Vector3; yaw: number } | null = null;
  private rope: THREE.Mesh | null = null;
  private landingWindow = 0;
  private guide = 0;
  private seenWest = false;
  private boardPulse = 0;
  private bowIgnited = false;
  private slabsStarted = false;
  private mastToppled = false;
  private sailSpreadShown = false;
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

    // 2) Permanent & Phase-2 structures
    this.sunkenKeel = buildSunkenKeelMesh(L);
    this.breakEmbers = buildBreakEmbersMesh(L);
    this.p2ChannelRefl = buildPhase2ChannelReflections(L);
    this.fallenSailSpread = buildFallenSailSpread(L);
    this.gunwaleWall = buildStarboardGunwaleWall(L);
    this.gangplank = buildGangplank(L);
    this.channelChains = buildChannelChains(L);
    this.group.add(
      this.sunkenKeel, this.breakEmbers.mesh, this.p2ChannelRefl, this.fallenSailSpread,
      this.gunwaleWall, this.gangplank, this.channelChains,
    );

    // 3) Single unified pixel-art Blaze instance (ALL fires seated squarely on charred hulls/decks!)
    this.blaze = this.createBlaze(0);
    this.group.add(this.blaze.g);

    // 4) Four warm-orange fire PointLights (total 4, well within cap 12!) casting crisp orange rim light onto hero, Zhou Mo, rails & fallen mast!
    const lPort = new THREE.PointLight(0xff8424, 2.8, 24, 1.3);
    lPort.position.set(L.mainX0 - 2.0, 2.6, L.sternZ0 - 5.5);
    const lBreakW = new THREE.PointLight(0xff7818, 0, 26, 1.15);
    lBreakW.position.set(L.mainCX - 5.6, 2.3, L.sternZ0 + 0.8);
    const lBreakMid = new THREE.PointLight(0xff8422, 0, 26, 1.15);
    lBreakMid.position.set(L.mainCX + 0.2, 2.4, L.sternZ0 + 1.2);
    const lBreakE = new THREE.PointLight(0xff7c1c, 0, 26, 1.15);
    lBreakE.position.set(L.mainCX + 6.2, 2.3, L.sternZ0 + 0.8);
    this.fireLights = [lPort, lBreakW, lBreakMid, lBreakE];
    this.group.add(lPort, lBreakW, lBreakMid, lBreakE);

    // 5) Prepare 18 bold glowing voxel fire-arrows volleying from BOTH flanking warships onto our prow in the first 0.5s!
    const targets: ReadonlyArray<readonly [number, number, -1 | 1]> = [
      // [dx from mainCX, dz from bowZ0, launchSide (-1 port / +1 starboard)]
      [-7.8, 1.8, -1], [-4.4, 1.4, -1], [-1.0, 2.6, -1], [2.4, 1.8, 1], [5.8, 2.4, 1], [8.6, 3.0, 1],
      [-6.8, 4.8, -1], [-3.2, 5.4, -1], [0.4, 4.4, -1],  [3.6, 5.8, 1], [7.2, 5.0, 1], [9.2, 6.2, 1],
      [-5.8, 8.2, -1], [-2.0, 7.6, -1], [1.6, 8.6, 1],   [5.0, 8.0, 1], [-4.0, 10.6, -1], [3.2, 10.2, 1],
    ];
    for (let i = 0; i < targets.length; i++) {
      const [dx, dz, side] = targets[i];
      const tx = L.mainCX + dx, tz = L.bowZ0 + dz;
      const mesh = buildFireArrowMesh();
      this.group.add(mesh);
      const launchX = side < 0 ? (L.mainX0 - 7.5 - (i % 3) * 2.2) : (L.eastX1 + 2.5 + (i % 3) * 2.2);
      this.fireArrows.push({
        mesh,
        p0: V3(launchX, 4.2 + (i % 4) * 1.1, tz - 6.5 - (i % 3) * 2.5),
        p1: V3(tx, 0.14, tz),
        t0: 0.04 + i * 0.022,
        dur: 0.48 + (i % 3) * 0.05,
        arcH: 3.8 + (i % 3) * 0.9,
        hit: false,
      });
    }

    host.root.add(this.group);

    // 6) Towering 7.3m Light-Timber Watchtower Main Mast + Light-Beige Furled Sail (dynamic Blocks piece -> blocks.topple in Phase 2!)
    this.mastPiece = host.blocks.addMass({
      build: buildWatchtowerMastVox(),
      x: L.mastX, z: L.mastZ, y: 0,
      solid: { hx: 0.92, hz: 0.92, maxY: 7.2 },
      core: () => 0xa88258,
      sfx: 'wood',
    });

    // 7) East Ship stern mast solid + Phase-1 Starboard Gunwale Wall solids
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
  startShift(repeat = false) {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.shiftActive = true;
    this.shiftT = 0;
    this.bowIgnited = false;
    this.slabsStarted = false;
    this.mastToppled = false;
    this.sailSpreadShown = false;
    this.gunwaleBroken = false;
    this.gangplankSlammed = false;
    const bp = this.host.bossPos();
    if (bp && bp.x < this.L.eastX0 + 0.5) {
      const a = this.host.bossActor();
      this.transfer = { start: bp.clone(), end: V3(this.L.eastCX, 0, this.L.sternZ0 + 3.2), yaw: a?.yaw ?? 0 };
    }
    if (repeat) return this.skipShift();
    this.host.setHeroInv(25);
    cue('roar', 0.95);
    cue('fire', 0.95);
    shake(0.32 * TUNE.shake);
  }

  /** Build ONE unified Blaze instance covering vista ships (stage 0), intact burning bow (stage 1), or sunken charred hull-wrecks + severed break-edge (stage 2 — ZERO mid-air floating fires!). */
  private createBlaze(stage: 0 | 1 | 2): Blaze {
    const L = this.L;
    const vents = FLAGSHIP_VISTA_FIRES.map(v => ({ ...v }));
    const smokes: Array<[number, number, number]> = FLAGSHIP_VISTA_SMOKES.map(s => [s[0], s[1], s[2]]);
    if (stage === 1) {
      // Stage 1: Fire erupts FIRST on the intact northern prow deck right where the incendiary arrows land!
      vents.push(
        { x: L.mainCX - 7.0, y: 0.05, z: L.bowZ0 + 2.2, w: 3.0, d: 2.0, h: 3.4, n: 18 },
        { x: L.mainCX - 1.4, y: 0.05, z: L.bowZ0 + 1.8, w: 3.4, d: 2.0, h: 3.8, n: 20 },
        { x: L.mainCX + 4.2, y: 0.05, z: L.bowZ0 + 2.6, w: 3.2, d: 2.0, h: 3.5, n: 18 },
        { x: L.mainCX - 5.2, y: 0.05, z: L.bowZ0 + 6.4, w: 2.8, d: 2.0, h: 3.4, n: 16 },
        { x: L.mainCX + 2.6, y: 0.05, z: L.bowZ0 + 5.2, w: 3.0, d: 2.0, h: 3.6, n: 16 },
      );
      smokes.push([L.mainCX - 4.6, 2.8, L.bowZ0 + 2.4], [L.mainCX + 2.6, 2.6, L.bowZ0 + 2.8]);
    } else if (stage === 2) {
      // Stage 2: Once bow sinks, ALL bow fires drop down onto the charred sunken hull-wreck platforms (y = -1.35m) + roar along the severed break-edge (L.sternZ0)!
      const bz = L.sternZ0 - 0.30;
      vents.push(
        // Severed stern break-edge fireline
        { x: L.mainX0 + 2.8, y: -0.05, z: bz,        w: 2.6, d: 0.9, h: 2.5, n: 16 },
        { x: L.mainX0 + 7.2, y: -0.05, z: bz + 0.1,  w: 3.0, d: 0.9, h: 2.9, n: 18 },
        { x: L.mainCX + 1.0, y: -0.05, z: bz,        w: 2.8, d: 0.9, h: 2.7, n: 16 },
        { x: L.mainX1 - 5.2, y: -0.05, z: bz + 0.1,  w: 2.6, d: 0.9, h: 2.4, n: 14 },
        { x: L.mainX1 - 1.5, y: -0.05, z: bz - 0.05, w: 1.8, d: 0.8, h: 2.1, n: 12 },
        // Sunken charred bow wreck fires (seated directly ON the 5 charred wreck platforms in buildSunkenKeelMesh!)
        { x: L.mainCX - 5.2, y: -1.35, z: L.bowZ0 + 6.4, w: 2.8, d: 2.0, h: 3.2, n: 16 },
        { x: L.mainCX + 2.6, y: -1.25, z: L.bowZ0 + 5.2, w: 3.0, d: 2.0, h: 3.4, n: 16 },
        { x: L.mainCX - 1.4, y: -1.35, z: L.sternZ0 - 4.2, w: 2.8, d: 1.8, h: 3.0, n: 14 },
        { x: L.mainCX - 6.6, y: -1.45, z: L.bowZ0 + 2.2, w: 2.4, d: 1.6, h: 2.8, n: 12 },
        { x: L.mainCX + 4.6, y: -1.45, z: L.bowZ0 + 2.4, w: 2.4, d: 1.6, h: 2.8, n: 12 },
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

  /** Skip the Phase-2 cutscene cleanly: instantly ignite bow fire, sink front half, topple mast + spread bright sail, open channel & lower gangplank! */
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
    this.breakEmbers.mesh.visible = true;
    this.p2ChannelRefl.visible = true;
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
    this.sailSpreadShown = true;
    this.fallenSailSpread.visible = true;
    if (!this.gunwaleBroken) this.breakGunwaleWall(true);
    if (!this.gangplankSlammed) this.slamGangplank(true);
    for (let i = 1; i < this.fireLights.length; i++) this.fireLights[i].intensity = 6.5;
    this.host.refreshNav();
    this.swingAcross(0, true);
    this.ensureHeroSafe();
    this.host.ensureFoesDry();
    this.beginBoarding();
    this.shiftActive = false;
    this.shifted = true;
    this.host.setHeroInv(0.75);
  }

  /** Ignite the northern prow FIRST (stage 1) right as the fire arrows strike! */
  private igniteBowBlaze() {
    if (this.bowIgnited) return;
    this.bowIgnited = true;
    this.setBlazeStage(1);
    this.p2ChannelRefl.visible = true;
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
    this.breakEmbers.mesh.visible = true;
    const coll = this.host.sp.fixed?.collapsible ?? [];
    const chunks = sliceBowIntoWaves(coll, this.L.bowZ0);
    this.waveSlabs = chunks.map(({ rect, wave }) => {
      const p = this.host.blocks.addFloor({
        rect, pit: 'water', thick: 6,
        top: (ix, iz) => (ix % 14 === 0 || iz % 28 === 0) ? 0xe06a18 : (((Math.floor(ix / 14) + Math.floor(iz / 28)) & 1) ? 0x2e2420 : 0x3d3028),
        side: 0x221b1a,
      });
      if (p) {
        this.host.blocks.sink(p, {
          warn: 0.24,
          delay: wave * 0.18,
          tumble: true,
          quietWarn: true,
          splash: FIRE_SPLASH,
        });
      }
      return { piece: p, rect, wave, sunk: false };
    });
  }

  /** Topple the bright 7.3m West Watchtower Mast + Light-Beige Sail eastward across the stern deck via blocks.topple! */
  private triggerMastTopple() {
    this.mastToppled = true;
    if (!this.mastPiece || this.mastPiece.state !== 'idle') return;
    fxFlare(V3(this.L.mastX, 1.2, this.L.mastZ), 0xffa834, 3.6, 0.45);
    fxSparks(V3(this.L.mastX, 1.0, this.L.mastZ), 0xffd04c, 26, 7.2, { life: 0.58 });
    cue('fire', 0.9);
    this.host.blocks.topple(this.mastPiece, {
      dir: [1, 0],
      warn: 0.34,
      dmgFoe: 0,
      dmgHero: 0,
      then: 'rest',
      w: 1.6,
    });
    this.registerFallenMastSolid();
  }

  /** Build a resting fallen light-timber mast mesh (used when shift is skipped cleanly!). */
  private spawnFallenMastRest() {
    const w = new VoxWorld(0.11, true);
    const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
      w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
    };
    bx(0, 0, -4, 58, 5, 4, 0x9c7850);
    bx(2, 5, -3, 55, 6, 3, 0xb89266);
    for (let x = 8; x <= 52; x += 12) bx(x, 0, -5, x + 1, 6, 5, WL.ironL);
    bx(22, 0, -9, 34, 8, 9, 0xc22c22);
    bx(23, 8, -8, 33, 9, 8, 0xb89266);
    bx(1, 1, -3, 4, 5, 3, 0xe86c18, 1);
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

  /** The flag captain grabs the rigging as the deck breaks, then lands on the escort ship.
   * Anchor the line to his real hand, including the new cast's shoulder and sleeve offsets. */
  private swingAcross(dt: number, finish = false) {
    const leg = this.transfer, a = this.host.bossActor(), pos = this.host.bossPos();
    if (!leg || !a || !pos) return;
    const t = finish ? this.shiftDur : this.shiftT;
    const ease = (start: number, end: number) => smooth(Math.max(0, Math.min(1, (t - start) / (end - start))));
    const wind = ease(0.05, 0.44), lift = ease(0.44, 1.02);
    const s = ease(0.46, 3.05), fly = Math.sin(Math.PI * s);
    const settle = ease(3.03, 3.21) * (1 - ease(3.21, 3.65));
    pos.lerpVectors(leg.start, leg.end, s);
    pos.y += fly * Math.min(4.1, 1.2 + leg.start.distanceTo(leg.end) * .15);
    const face = Math.atan2(leg.end.x - leg.start.x, leg.end.z - leg.start.z);
    const turn = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
    const hp = this.host.heroPos();
    const back = Math.atan2(hp.x - leg.end.x, hp.z - leg.end.z);
    a.yaw = leg.yaw + turn(face - leg.yaw) * wind + turn(back - face) * ease(2.28, 3.38);
    a.home.copy(pos); a.setRunning(false); a.update(dt);
    const b = a.bones;
    const grip = wind * (1 - ease(2.68, 3.22));
    const bend = 0.18 * (wind - lift) + 0.24 * settle;
    const acting = wind * (1 - ease(3.42, 3.92));
    if (acting > 0) {
      // Blend from the live order pose, never hold the legs rigid above the water.
      const pose = (joint: THREE.Object3D | undefined, x: number, y = 0, z = 0) => {
        if (joint) joint.quaternion.slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)), acting);
      };
      pose(b.spine, 0.12 - 0.29 * fly + bend * 1.4, -0.27 * grip);
      pose(b.armL, -2.83 * grip - 0.18, -0.16, -0.24 * grip);
      pose(b.foreL, -0.4 * grip); pose(b.armR, -0.34 + 0.4 * fly, 0, 0.32 * fly);
      pose(b.legR, -0.95 * fly - bend * 3.5); pose(b.shinR, 0.85 * fly + bend * 5.2);
      pose(b.legL, 0.34 * fly - bend * 2.7); pose(b.shinL, 0.76 * fly + bend * 4.4);
      if (b.hips) b.hips.position.y -= bend;
    }
    if (grip > .16 && b.handL) {
      if (!this.rope) {
        this.rope = new THREE.Mesh(new THREE.BoxGeometry(.073, 1, .073), new THREE.MeshBasicMaterial({ color: 0xc18c55 }));
        this.group.add(this.rope);
      }
      const hand = b.handL.getWorldPosition(V3()), anchor = V3(this.L.eastMastX, 14.2, this.L.eastMastZ);
      const dir = anchor.sub(hand);
      this.rope.position.copy(hand).addScaledVector(dir, .5);
      this.rope.scale.y = dir.length();
      this.rope.quaternion.setFromUnitVectors(V3(0, 1, 0), dir.normalize());
      this.rope.visible = true;
    } else if (this.rope) this.rope.visible = false;
    if (t >= 3.05 && t - dt < 3.05 && !finish) {
      fxChips(pos, WOOD_CHIPS, 7, { up: 2.1, speed: 2.6, size: .09 }); cue('land', .62);
    }
    if (finish || t >= this.shiftDur) this.transfer = null;
  }

  private beginBoarding() {
    this.landingWindow = 6;
    this.guide = this.shiftT >= this.shiftDur ? 1 : 0;
    this.seenWest = this.host.heroPos().x < this.L.chanCX;
  }

  private updateBoarding(dt: number) {
    const target = Math.min(1, Math.max(0, (this.landingWindow - 1.4) / 1.5));
    this.guide += Math.max(-dt * 2.2, Math.min(dt * 2.2, target - this.guide));
    if (this.landingWindow <= 0) return;
    this.landingWindow -= dt;
    const p = this.host.heroPos(), L = this.L;
    if (p.x <= L.mainX1) this.seenWest = true;
    if (!this.seenWest) return;
    if (p.x >= L.eastX0 + .32 && this.host.heroGrounded() && this.host.grid.at(p.x, p.z) === FLOOR) {
      this.landingWindow = 0;
      if (this.host.onBoarded()) {
        cue('land', .78);
        fxChips(p, WOOD_CHIPS, 10, { speed: 3, up: 2.4, size: .09 });
      }
      return;
    }
    // A spark travels along the fallen plank toward the opening. No QTE or follow-up camera lock.
    this.boardPulse -= dt;
    if (this.boardPulse <= 0 && p.x < L.chanX1) {
      this.boardPulse = .11;
      const u = ((6 - this.landingWindow) % 1.15) / 1.15;
      for (const side of [-1, 1]) fxSparks(V3(L.mainX1 - 1.2 + u * (L.C + 2.4), .18, L.plankZ + side * 1.52), 0xffcb70, 2, .65);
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
    if (this.shifted) this.updateBoarding(dt);
    this.blaze.update(dt, this.animT);

    // Organic warm-orange firelight flicker casting orange rim light on characters, rails & fallen mast!
    const flick = 0.88 + 0.12 * Math.sin(this.animT * 9.5) * Math.cos(this.animT * 4.3);
    this.fireLights[0].intensity = 2.8 * flick;
    if (this.bowIgnited) {
      const target = this.shifted ? 6.5 : Math.min(7.2, 2.2 + this.shiftT * 2.1);
      this.fireLights[1].intensity = target * flick;
      this.fireLights[2].intensity = (target + 0.5) * (0.92 + 0.08 * Math.sin(this.animT * 7.8));
      this.fireLights[3].intensity = target * (0.92 + 0.08 * Math.cos(this.animT * 11.2));
    }
    // Rhythmic smoldering pulse on the charred break-edge ember blocks (一明一暗的余烬方块!)
    if (this.breakEmbers.mesh.visible) {
      const ePulse = 0.62 + 0.38 * Math.sin(this.animT * 4.6);
      this.breakEmbers.mat.color.setRGB(ePulse, ePulse * 0.88, ePulse * 0.72);
    }
    // 5 Hz stepped shimmer on the Phase-2 water channel fire reflections
    if (this.p2ChannelRefl.visible) {
      const beat = Math.floor(this.animT * 5);
      this.p2ChannelRefl.position.x = Math.sin(beat * 1.1) * 0.16;
    }

    // 1) Entry intro camera reveal (~2.35s, skippable after 0.25s)
    if (this.introActive) {
      this.introT += dt;
      if ((skipPressed && this.introT > 0.25) || this.introT >= this.introDur) {
        this.introActive = false;
      }
    }

    // 2) Phase-2 burning-flagship breakup setpiece (~3.95s, skippable after 0.45s)
    if (this.shiftActive) {
      this.shiftT += dt;
      this.host.setHeroInv(25);
      if (skipPressed && this.shiftT > 0.45) {
        this.skipShift();
        return;
      }

      this.swingAcross(dt);
      // Beat A (0.04..1.05s): 18 bright long-tailed voxel fire-arrows streak from BOTH flanking warships onto our bow!
      for (const fa of this.fireArrows) {
        if (fa.hit) continue;
        if (this.shiftT < fa.t0) { fa.mesh.visible = false; continue; }
        const u = (this.shiftT - fa.t0) / fa.dur;
        if (u >= 1) {
          fa.hit = true;
          fa.mesh.visible = false;
          fxFlare(fa.p1.clone().setY(0.35), 0xff9828, 2.0, 0.34);
          fxSparks(fa.p1.clone().setY(0.25), 0xffcc48, 10, 4.8, { life: 0.42 });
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

      for (const ws of this.waveSlabs) {
        if (!ws.sunk && ws.piece && ws.piece.state === 'going') {
          ws.sunk = true;
          const cx = (ws.rect.x0 + ws.rect.x1) * 0.5, cz = (ws.rect.z0 + ws.rect.z1) * 0.5;
          fxRing(V3(cx, FLAGSHIP_WATER_Y + 0.12, cz), 0xffa438, 1.35, { life: 0.45, width: 0.22, fill: 0.08 } as never);
          fxSparks(V3(cx, 0.1, cz), 0xffc848, 8, 4.4, { life: 0.45 });
        }
      }

      // Beat B2 (1.52s): Bow finishes sinking -> Blaze shifts to sunken charred hull-wrecks + severed break-edge!
      if (this.blazeStage < 2 && this.shiftT >= 1.52) this.setBlazeStage(2);

      // Beat C (1.48s): DEDICATED MAST TOPPLE BEAT — bright Watchtower Mast + light-beige sail warns & crashes eastward onto stern deck!
      if (!this.mastToppled && this.shiftT >= 1.48) this.triggerMastTopple();
      if (this.mastToppled && !this.sailSpreadShown && this.shiftT >= 2.46) {
        this.sailSpreadShown = true;
        this.fallenSailSpread.visible = true;
        shake(0.45 * TUNE.shake);
        cue('wallSlam', 0.95);
        const hitPt = V3(this.L.mastX + 4.2, 0.25, this.L.mastZ);
        this.host.blocks.debris.burst(hitPt, WOOD_CHIPS, {
          n: Math.max(10, Math.round(effectLimit(18))), big: 4, speed: 5.5, up: 4.2, spread: 1.8, size: 0.14, floor: 0,
        });
        fxSmoke(hitPt, 0xc8b89c, 8, { r: 1.6, spd: 2.5, up: 1.1, s: 0.55, life: 0.8 });
      }

      // Beat D (2.18s): Iron mooring chains snap taut & Starboard Gunwale Shield-Wall bursts open!
      if (!this.gunwaleBroken && this.shiftT >= 2.18) this.breakGunwaleWall(false);

      // Beat E (2.26..2.60s): Heavy oak Boarding Gangplank swings down & SLAMS across the water channel!
      if (this.gunwaleBroken && !this.gangplankSlammed) {
        const u = Math.max(0, Math.min(1, (this.shiftT - 2.26) / 0.34));
        this.gangplank.rotation.z = -1.42 * (1 - u * u);
        if (u >= 1) this.slamGangplank(false);
      }

      // End of shift (3.95s): lock all pits/gangplank, guarantee safe hero & relocate Zhou Mo onto East Warship!
      if (this.shiftT >= this.shiftDur) {
        const coll = this.host.sp.fixed?.collapsible ?? [];
        for (const r of coll) this.host.grid.setPit(r, 'water');
        this.host.grid.set(this.L.plankRect, FLOOR);
        this.fallenSailSpread.visible = true;
        this.host.refreshNav();
        this.ensureHeroSafe();
        this.host.ensureFoesDry();
        this.beginBoarding();
        this.shiftActive = false;
        this.shifted = true;
        this.host.setHeroInv(0.75);
      }
    }
  }

  // Share the last shot's line of sight with gameplay. Leave both feet in
  // frame, relax the lead as she reaches the plank, never take the stick.
  crossingCamera(normal: FlagshipCam, amount = this.guide): FlagshipCam {
    if (amount <= 0) return normal;
    const hp = this.host.heroPos(), L = this.L;
    const k = smooth(amount) * Math.min(1, Math.max(0, (L.eastX0 - hp.x) / 5));
    const dx = Math.min(4.4, Math.max(0, (L.chanCX + 1.2 - hp.x) * .49)) * k;
    const dz = Math.max(-2, Math.min(2, (L.plankZ - hp.z) * .35)) * k;
    return { base: normal.base.clone().add(V3(dx, 2.6*k, 3.6*k + dz)),
      look: normal.look.clone().add(V3(dx, 0, dz)), fov: normal.fov + 2*k };
  }

  /** Compute blended camera framing during intro reveal or Phase-2 fire breakup; returns null during normal combat. */
  camPose(normal: FlagshipCam): FlagshipCam | null {
    const L = this.L;
    if (this.introActive) {
      const hp = this.host.heroPos();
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
      // Beat 1 (0..1.30s): Wide view squarely framing BOTH flanking fire-arrow volleys hitting the prow + 6-wave burning sink!
      // Beat 2 (1.30..2.25s): Dedicated beat framing the bright Watchtower Mast + light-beige sail warning & slamming down across the deck!
      // Beat 3 (2.25..3.40s): Pull back to frame gunwale blast, gangplank slam & crisp half-beat payoff hold of split burning ships!
      const bowBase = V3(-4.5, 16.5, 16.0);
      const bowLook = V3(-4.5, 0.8, -8.5);
      const mastBase = V3(L.mastX + 4.8, 12.2, L.mastZ + 14.5);
      const mastLook = V3(L.mastX + 2.8, 1.4, L.mastZ - 0.5);
      // The prow and mast stay screen-left. Carry the eye right with the captain,
      // landing on the lit plank before easing back behind Liu Bai.
      const track = smooth(Math.min(1, Math.max(0, (this.shiftT - 2.24) / 1.08)));
      const holdBase = V3(-2.4 + 5.6 * track, 15.4 - 1.2 * track, 22.8);
      const holdLook = V3(-1.8 + 7.2 * track, 1.2, 1.5 + 2.6 * track);
      const wideFov = 54;

      if (this.shiftT < 0.30) {
        const p = smooth(this.shiftT / 0.30);
        return {
          base: normal.base.clone().lerp(bowBase, p),
          look: normal.look.clone().lerp(bowLook, p),
          fov: normal.fov + (wideFov - normal.fov) * p,
        };
      }
      if (this.shiftT < 1.30) {
        return { base: bowBase.clone(), look: bowLook.clone(), fov: wideFov };
      }
      if (this.shiftT < 1.68) {
        const p = smooth((this.shiftT - 1.30) / 0.38);
        return {
          base: bowBase.clone().lerp(mastBase, p),
          look: bowLook.clone().lerp(mastLook, p),
          fov: wideFov - 2 * p,
        };
      }
      if (this.shiftT < 2.24) {
        return { base: mastBase.clone(), look: mastLook.clone(), fov: wideFov - 2 };
      }
      if (this.shiftT < 2.75) {
        const p = smooth((this.shiftT - 2.24) / 0.51);
        return {
          base: mastBase.clone().lerp(holdBase, p),
          look: mastLook.clone().lerp(holdLook, p),
          fov: (wideFov - 2) + 2 * p,
        };
      }
      if (this.shiftT < 3.40) {
        return { base: holdBase.clone(), look: holdLook.clone(), fov: wideFov };
      }
      const p = smooth((this.shiftT - 3.40) / (this.shiftDur - 3.40));
      const out = this.crossingCamera(normal, 1);
      return {
        base: holdBase.clone().lerp(out.base, p),
        look: holdLook.clone().lerp(out.look, p),
        fov: wideFov + (out.fov - wideFov) * p,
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
