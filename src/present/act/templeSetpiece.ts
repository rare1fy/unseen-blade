// 黄巾破庙 · 石雷（hj_boss_temple）首领场动态演出与可塌残殿系统（V2 返工精修）：
//   1. 一阶段（高耸重檐残殿）：北沿立着明显高于东西回廊的汉代重檐残殿（高约 9.4 m，重檐黑瓦、朱漆高柱、斗拱大梁），
//      一阶段即显残破：殿顶左中大塌洞、东侧檐角塌陷、东面两根断柱；洞内透出背后麦田火海映出的成片橙红火光；
//      院中偏西卧着一口一人多高的古铜大钟（掩体，落雷近处劈中会响会震）。
//   2. 麦田火海（Blaze 像素火）：复用开始画面的 Blaze 像素火（约 9.5 cm 像素格、四色硬边色带、12 帧步进、断开的火星点阵与下窄上宽随风飘散的点阵浓烟），
//      在北面麦田谷地沿四道横推火线一字排开（仅 5 draw calls，总绘制数守住上一轮预算）。
//   3. 进场亮相镜头（约 2.20 秒，可跳过）：主角全身落在画面下三分之一，掠过院中铜钟仰望高耸重檐残殿与洞中橙红火光，再升回战斗视角。
//   4. 二阶段「雷劈残殿」（约 3.60 秒，可跳过、主角无敌、结束保安全站位）：
//      地现预警 → 粗大纯体素天雷劈裂重檐正脊 → 殿顶左右撕裂砸落、殿柱碎塌 → 支雷劈响铜钟并滚落新掩体位 → 东西回廊柱连环向内倒塌 →
//      尘烟散开定格半拍：四道横推的 Blaze 像素火线与起伏金黄麦垄豁然铺满天边！
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { HC } from '../asm/hanmo/hj_temple_kit';
import { TEMPLE_FIRE_LINES, TEMPLE_VALLEY_Y, fireLineZ } from '../asm/hanmo/temple_vista';
import { Blaze } from './title';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import type { Blocks, Piece } from './blocks';
import type { Solids, Solid } from './solids';
import { Tele } from './tele';
import { fxChips, fxEmbers, fxFlare, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { TUNE } from './tune';
import { effectLimit } from '../look/quality';

const HALL_VOX = 0.14; // chunky 14cm architectural voxel for monumental temple roofs & beams
const BELL_VOX = 0.10; // crisp 10cm bronze bell sculpture voxel
const BELL_START = new THREE.Vector3(-6.4, 0, -2.8);
const BELL_END = new THREE.Vector3(-3.6, 0, 3.3);

// Authentic weathered Han bronze bell palette
const BELL_C = {
  deep:   0x1b221c,
  dark:   0x2e3a2c,
  body:   0x465640,
  lit:    0x647658,
  patina: 0x265c4c,
  gilt:   0xb89648,
  stone:  0x6a645a,
  stoneL: 0x8a8276,
};

// Subtle warm orange-red firelight rim bounce along jagged broken rafters (never flat poster slabs!)
const BREACH_RIM_DARK = 0x8e3410;
const BREACH_RIM_WARM = 0xc85414;

export interface TempleHost {
  root: THREE.Object3D;
  sp: ShapePlan;
  grid: FloorGrid;
  solids: Solids;
  blocks: Blocks;
  refreshNav: () => void;
  heroPos: () => THREE.Vector3;
  placeHeroSafe: (x: number, z: number) => void;
  bossPos: () => THREE.Vector3 | null;
  setHeroInv: (s: number) => void;
}

export interface TempleCam {
  base: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

function finishVox(w: VoxWorld, glowStrength = 1.25): THREE.Group {
  const g = new THREE.Group();
  for (const m of w.build({ glow: glowStrength })) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

interface FallChunk {
  obj: THREE.Object3D;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  floorY: number;
  done: boolean;
  scars?: [number, number];
}

/** Build the 4 staggered horizontal pixel-art fire lines & wind-drifting smoke plumes over the wheatfield valley using Blaze. */
function buildWheatfieldBlaze(): Blaze {
  const qRatio = Math.max(0.58, Math.min(1.0, effectLimit(100) / 100));
  const vents: Array<{ x: number; y: number; z: number; w: number; d: number; h: number; n: number }> = [];

  for (let li = 0; li < TEMPLE_FIRE_LINES.length; li++) {
    const line = TEMPLE_FIRE_LINES[li];
    const effStep = line.step / qRatio;
    let k = 0;
    for (let x = line.xMin + effStep * 0.35; x <= line.xMax - effStep * 0.35; x += effStep, k++) {
      const fz = fireLineZ(line, x);
      const wave = 0.5 + 0.5 * Math.sin(x * 0.17 + li * 1.9 + (k & 1) * 0.7);
      const h = line.hMin + (line.hMax - line.hMin) * wave;
      vents.push({
        x,
        y: line.y,
        z: fz,
        w: line.w,
        d: line.d,
        h,
        n: Math.max(10, Math.round(line.n * (0.85 + 0.25 * wave))),
      });
    }
  }

  // Near bluff-slope flames tucked behind the ruined hall doorway & breaches (visible as warm roaring firelight through the P1 hall openings, yet low enough never to block the cliff-edge vista!)
  for (const [bx, by, bz, bh, bw] of [
    [-7.6, -2.2, -21.5, 2.8, 3.0],
    [-4.2, -2.0, -22.0, 3.2, 3.2],
    [-1.2, -1.9, -22.2, 3.5, 3.4],
    [ 1.8, -2.0, -22.0, 3.2, 3.2],
    [ 5.0, -2.2, -21.5, 2.8, 3.0],
    [ 8.2, -2.3, -21.2, 2.6, 2.8],
  ] as const) {
    vents.push({ x: bx, y: by, z: bz, w: bw, d: 1.1, h: bh, n: 12 });
  }

  // Three rich billowing Bayer-dithered smoke plumes: narrow over the fire lines, fanning wide & drifting east high in the dusk sky (0 extra draw calls!)
  const smokeAt: Array<[number, number, number]> = [
    // West billowing plume
    [-25.5, TEMPLE_VALLEY_Y + 2.4, -42.5],
    [-24.0, TEMPLE_VALLEY_Y + 4.8, -43.0],
    [-21.2, TEMPLE_VALLEY_Y + 7.4, -43.6],
    [-17.8, TEMPLE_VALLEY_Y + 10.2, -44.2],
    [-22.2, TEMPLE_VALLEY_Y + 5.6, -42.2],
    // Center billowing plume (rises behind the collapsed hall roof hole!)
    [ -8.5, TEMPLE_VALLEY_Y + 2.6, -54.0],
    [ -6.5, TEMPLE_VALLEY_Y + 5.2, -54.8],
    [ -3.2, TEMPLE_VALLEY_Y + 8.0, -55.6],
    [  0.8, TEMPLE_VALLEY_Y + 10.8, -56.4],
    [ -4.8, TEMPLE_VALLEY_Y + 6.2, -53.8],
    // East billowing plume
    [ 18.0, TEMPLE_VALLEY_Y + 2.4, -44.8],
    [ 20.0, TEMPLE_VALLEY_Y + 5.0, -45.4],
    [ 23.0, TEMPLE_VALLEY_Y + 7.8, -46.0],
    [ 26.8, TEMPLE_VALLEY_Y + 10.4, -46.8],
    [ 21.2, TEMPLE_VALLEY_Y + 5.8, -44.4],
  ];

  const sparksN = Math.max(70, Math.round(150 * qRatio));
  const blaze = new Blaze(vents, 0.64, smokeAt, [-48, 48, -76, -26], sparksN);
  blaze.g.name = 'templeWheatBlaze';
  blaze.g.traverse(o => { o.userData.noBatch = true; });
  blaze.update(0.016, 0);
  return blaze;
}

/** Permanent raised stone hall foundation plinths, snapped column stumps, and open center threshold (remains visible in Phase 2!). */
function buildPermanentHallBase(): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  // Raised weathered 2-tier Han stone terrace (y = 0..4 => 0.70m tall, noticeably elevating the hall while staying low & open in Phase 2!)
  for (const [a, b] of [[-94, -18], [18, 94]] as const) {
    bx(a, 0, -15, b, 3, 11, HC.stoneD);
    bx(a, 4, -15, b, 4, 11, HC.slab);
    bx(a, 4, 9, b, 4, 11, HC.stoneL);
    // Low broken rear masonry stubs at the outer north corners
    const s0 = a < 0 ? a : b - 18;
    const s1 = a < 0 ? a + 18 : b;
    bx(s0, 5, -15, s1, 8, -11, HC.earthD);
    bx(s0, 9, -15, s1, 9, -11, HC.stone);
  }
  // Six carved stone column bases (柱础) along front hall line (world z ≈ -13.0)
  for (const cx of [-76, -44, -18, 18, 44, 76]) {
    bx(cx - 3, 0, 5, cx + 3, 4, 11, HC.stoneD);
    bx(cx - 2, 5, 6, cx + 2, 5, 10, HC.stoneL);
    bx(cx - 1, 6, 7, cx + 1, 8, 9, HC.redD);
    bx(cx - 1, 9, 7, cx, 10, 9, HC.char);
  }
  const g = finishVox(w);
  g.position.set(0, 0, -14.2);
  g.name = 'templeHallBase';
  return g;
}

/** Shared voxel helper to stamp one half (left or right) of the towering double-eave ruined Main Hall roof (重檐残殿). */
function stampMainDoubleRoofHalf(
  w: VoxWorld,
  ox: number,
  oy: number,
  oz: number,
  side: -1 | 1,
) {
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const hw = 25; // half-width of one half => full center hall width ~14m (-7m..+7m)

  // 1) Heavy lower eave lintels & timber bracket beams (y = 0..2 => world ~4.2..4.6m)
  bx(ox - hw, oy, oz - 15, ox + hw, oy + 2, oz - 11, HC.woodD);
  bx(ox - hw, oy, oz + 10, ox + hw, oy + 2, oz + 14, HC.woodD);
  bx(ox - hw, oy + 1, oz + 14, ox + hw, oy + 1, oz + 14, HC.redD);
  for (let x = -hw + 4; x <= hw - 4; x += 12) {
    bx(ox + x - 1, oy, oz - 14, ox + x + 1, oy + 2, oz + 13, HC.wood);
  }

  // 2) Sweeping Lower Eave Roof (下檐, y = 3..9 => world ~4.6..5.6m)
  const lowTiers: ReadonlyArray<readonly [number, number, number, number]> = [
    [0, 3, 17, 3],
    [2, 6, 13, 3],
    [4, 9, 10, 2],
  ];
  for (let ti = 0; ti < lowTiers.length; ti++) {
    const [ins, yb, zh, th] = lowTiers[ti];
    const x0 = ox + (side < 0 ? -hw + ins : -hw);
    const x1 = ox + (side > 0 ? hw - ins : hw);
    bx(x0, oy + yb, oz - zh, x1, oy + yb + th - 1, oz + zh, ti % 2 === 0 ? HC.tile : HC.tileD);
    for (let x = x0 + 2; x <= x1 - 2; x += 3) {
      bx(x, oy + yb + th - 1, oz - zh, x, oy + yb + th - 1, oz + zh, HC.tileL);
    }
    if (ti === 0) {
      bx(x0, oy + yb, oz + zh, x1, oy + yb, oz + zh, HC.tileD);
      bx(x0, oy + yb, oz - zh, x1, oy + yb, oz - zh, HC.tileD);
    }
  }

  // 3) Upper Clerestory Tier (重檐上层平座与暗朱格子墙, y = 11..19 => world ~5.7..6.9m)
  const ux0 = ox + (side < 0 ? -hw + 6 : -hw);
  const ux1 = ox + (side > 0 ? hw - 6 : hw);
  bx(ux0, oy + 11, oz - 9, ux1, oy + 18, oz + 9, HC.earthD);
  bx(ux0, oy + 11, oz + 9, ux1, oy + 18, oz + 9, HC.redD);
  // Dark timber clerestory pillars & upper eave bracket lintel
  for (let x = ux0 + 2; x <= ux1 - 2; x += 8) {
    bx(x, oy + 11, oz + 9, x + 1, oy + 18, oz + 10, HC.woodD);
    bx(x, oy + 11, oz - 10, x + 1, oy + 18, oz - 9, HC.woodD);
  }
  bx(ux0 - 1, oy + 18, oz - 10, ux1 + 1, oy + 19, oz + 10, HC.woodD);

  // 4) Monumental Upper Hip Roof (上檐大屋顶, y = 20..32 => world ~7.0..8.8m)
  const upTiers: ReadonlyArray<readonly [number, number, number, number]> = [
    [4, 20, 13, 3],
    [7, 23, 10, 3],
    [10, 26, 7, 3],
    [13, 29, 4, 3],
  ];
  for (let ti = 0; ti < upTiers.length; ti++) {
    const [ins, yb, zh, th] = upTiers[ti];
    const x0 = ox + (side < 0 ? -hw + ins : -hw);
    const x1 = ox + (side > 0 ? hw - ins : hw);
    bx(x0, oy + yb, oz - zh, x1, oy + yb + th - 1, oz + zh, ti % 2 === 0 ? HC.tile : HC.tileD);
    for (let x = x0 + 2; x <= x1 - 2; x += 3) {
      bx(x, oy + yb + th - 1, oz - zh, x, oy + yb + th - 1, oz + zh, HC.tileL);
    }
    if (ti === 0) {
      bx(x0, oy + yb, oz + zh, x1, oy + yb, oz + zh, HC.tileD);
    }
  }

  // 5) Towering Central Ridge (正脊) + Tall Corner Ridge Finials (鸱尾, top ~9.4m!)
  const rx0 = ox + (side < 0 ? -hw + 13 : -hw);
  const rx1 = ox + (side > 0 ? hw - 13 : hw);
  bx(rx0, oy + 32, oz - 1, rx1, oy + 34, oz + 1, HC.tileD);
  bx(rx0, oy + 35, oz, rx1, oy + 35, oz, HC.tileL);
  const finX = side < 0 ? rx0 : rx1 - 2;
  bx(finX, oy + 33, oz - 2, finX + 2, oy + 39, oz + 2, HC.tileD);
  bx(finX, oy + 39, oz - 1, finX + 2, oy + 39, oz + 1, HC.stoneL);

  // 6) BIG PHASE-1 COLLAPSED ROOF HOLE (大塌洞!) genuinely OPEN through upper + clerestory + lower roof!
  //    Real live Blaze fire tongues & warm dusk glow shine straight through the jagged rafters (ZERO flat poster slabs!)
  if (side < 0) {
    // Huge jagged collapse crater spanning the left-center roof slope & upper ridge (x = ox+2 .. ox+25)
    w.box(ox + 2, oy + 2, oz - 16, ox + 25, oy + 36, oz + 13, null);
    w.box(ox - 4, oy + 8, oz - 12, ox + 2, oy + 28, oz + 9, null);
    // Snapped charred rafters & sagging broken purlins bridging across the open void
    for (const rz of [-8, -2, 4, 9]) {
      bx(ox - 3, oy + 18, oz + rz, ox + 12, oy + 19, oz + rz + 1, HC.char);
    }
    bx(ox + 1, oy + 3, oz + 6, ox + 22, oy + 4, oz + 8, HC.char);
    // Subtle warm firelight bounce rim along the jagged broken wood edges (real Blaze flames roar behind it!)
    bx(ox - 5, oy + 8, oz - 10, ox - 4, oy + 27, oz + 7, BREACH_RIM_WARM, 1);
    bx(ox + 1, oy + 2, oz - 12, ox + 24, oy + 3, oz - 9, BREACH_RIM_DARK, 1);
  } else {
    // Continuation of the central roof collapse across the seam into the right half (x = ox-25 .. ox-9)
    w.box(ox - 25, oy + 5, oz - 15, ox - 9, oy + 36, oz + 10, null);
    for (const rz of [-6, 1, 7]) {
      bx(ox - 18, oy + 18, oz + rz, ox - 8, oy + 19, oz + rz + 1, HC.char);
    }
    bx(ox - 9, oy + 6, oz - 11, ox - 8, oy + 28, oz + 6, BREACH_RIM_WARM, 1);
    bx(ox - 24, oy + 4, oz - 12, ox - 9, oy + 5, oz - 9, BREACH_RIM_DARK, 1);
  }

  // 7) Hanging Yellow Turban talisman banners draped from the intact lower eave beams
  const bX = side < 0 ? -12 : 4;
  bx(ox + bX, oy - 12, oz + 14, ox + bX + 5, oy - 1, oz + 14, HC.yel);
  bx(ox + bX + 2, oy - 10, oz + 15, ox + bX + 3, oy - 3, oz + 15, HC.ink);
  bx(ox + bX, oy - 14, oz + 14, ox + bX + 1, oy - 13, oz + 14, HC.yelD);
  bx(ox + bX + 4, oy - 13, oz + 14, ox + bX + 5, oy - 13, oz + 14, HC.yelD);
}

/** Shared voxel helper to stamp West (intact-weathered) or East (COLLAPSED EAVES CORNER!) outer hall wing + breached rear wall. */
function stampHallWing(
  w: VoxWorld,
  ox: number,
  oy: number,
  oz: number,
  side: -1 | 1,
) {
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  // Tall rear rammed-earth & grey-brick temple wall blocking the wheatfields in Phase 1 (y = 0..25 => ~0.7..4.2m)
  bx(ox - 23, oy, oz - 14, ox + 23, oy + 25, oz - 11, HC.earth);
  for (let y = 5; y < 25; y += 5) bx(ox - 23, oy + y, oz - 11, ox + 23, oy + y, oz - 11, HC.earthD);

  // Genuinely OPEN jagged breach hole in the rear wing wall letting real Blaze flames & orange-red firelight roar through!
  const h0 = ox + (side < 0 ? 1 : -15);
  const h1 = ox + (side < 0 ? 15 : -1);
  w.box(h0, oy + 8, oz - 15, h1, oy + 22, oz - 10, null);
  w.box(h0 + 3, oy + 6, oz - 15, h1 - 2, oy + 8, oz - 10, null);
  bx(h0 - 1, oy + 8, oz - 14, h0 - 1, oy + 21, oz - 11, HC.char);
  bx(h1 + 1, oy + 8, oz - 14, h1 + 1, oy + 21, oz - 11, HC.char);
  bx(h0 - 1, oy + 9, oz - 12, h0 - 1, oy + 20, oz - 11, BREACH_RIM_WARM, 1);
  bx(h1 + 1, oy + 9, oz - 12, h1 + 1, oy + 20, oz - 11, BREACH_RIM_WARM, 1);

  // Outer wing Han charcoal-tile roof (taller than cloisters: y = 25..40 => ~4.2..6.3m!)
  bx(ox - 24, oy + 25, oz - 16, ox + 24, oy + 27, oz + 13, HC.woodD);
  bx(ox - 25, oy + 28, oz - 17, ox + 25, oy + 30, oz + 14, HC.tile);
  for (let x = -23; x <= 23; x += 3) bx(ox + x, oy + 30, oz - 17, ox + x, oy + 30, oz + 14, HC.tileL);
  bx(ox - 22, oy + 31, oz - 13, ox + 22, oy + 33, oz + 10, HC.tileD);
  bx(ox - 19, oy + 34, oz - 9, ox + 19, oy + 36, oz + 6, HC.tile);
  bx(ox - 16, oy + 37, oz - 3, ox + 16, oy + 39, oz + 2, HC.tileD);

  // EAST WING COLLAPSED EAVES CORNER (一侧檐角塌了!): jagged caved-in east roof corner + exposed charred rafters + slumped corner tiles!
  if (side > 0) {
    // Shear away the outer east roof corner & upper wall in dramatic orthogonal steps
    w.box(ox + 2, oy + 25, oz - 18, ox + 26, oy + 41, oz + 16, null);
    w.box(ox - 6, oy + 30, oz - 2, ox + 3, oy + 41, oz + 16, null);
    w.box(ox + 8, oy + 14, oz - 15, ox + 24, oy + 25, oz - 10, null);
    // Snapped charred rafters & sagging broken corner beam sticking out over the broken east column
    for (const rz of [-10, -2, 6, 11]) {
      bx(ox - 4, oy + 26, oz + rz, ox + 10, oy + 27, oz + rz + 1, HC.char);
    }
    bx(ox + 2, oy + 22, oz + 8, ox + 13, oy + 24, oz + 12, HC.char);
    bx(ox + 8, oy + 19, oz + 9, ox + 16, oy + 21, oz + 12, HC.tileD); // slumped broken eave chunk
    // Firelight licking across the broken rear east corner
    bx(ox + 8, oy + 14, oz - 14, ox + 22, oy + 15, oz - 11, BREACH_RIM_WARM, 1);
  }
}

/** Build one half (left or right) of the Phase-1 Main Hall monumental double-eave roof for dynamic collapse! */
function buildMainRoofHalf(side: -1 | 1): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  stampMainDoubleRoofHalf(w, 0, 0, 0, side);
  const g = finishVox(w);
  g.position.set(side * 3.5, 4.2, -14.5);
  g.name = side < 0 ? 'templeRoofL' : 'templeRoofR';
  return g;
}

/** Build one outer wing roof + breached rear wall panel (West or East) for dynamic collapse! */
function buildHallWing(side: -1 | 1): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  stampHallWing(w, 0, 0, 0, side);
  const g = finishVox(w);
  g.position.set(side * 10.2, 0.70, -14.5);
  g.name = side < 0 ? 'templeWingW' : 'templeWingE';
  return g;
}

/** Build one standing or already-snapped vermilion Han temple column (for dynamic Blocks collapse/topple). */
function buildStandingColumn(heightVox: number, broken = false): (w: VoxWorld) => void {
  return (w: VoxWorld) => {
    w.box(-4, 0, -4, 4, 2, 4, HC.stoneD);
    w.box(-3, 3, -3, 3, 3, 3, HC.stoneL);
    w.box(-2, 4, -1, 2, heightVox, 1, HC.red);
    w.box(-1, 4, -2, 1, heightVox, 2, HC.red);
    w.box(-2, 4, -1, 2, 7, 1, HC.redD);
    w.box(-1, 4, -2, 1, 7, 2, HC.redD);
    if (broken) {
      w.box(-2, heightVox - 2, -1, 1, heightVox + 2, 1, HC.char);
      w.box(-1, heightVox + 1, -2, 1, heightVox + 3, 0, HC.charL);
    } else {
      w.box(-4, heightVox + 1, -4, 4, heightVox + 3, 4, HC.woodD);
      w.box(-6, heightVox + 4, -2, 6, heightVox + 5, 2, HC.wood);
    }
  };
}

/** Build one half of a flanking West or East cloister roof eave segment (splits into chunky halves when collapsing!). */
function buildCloisterRoofHalf(side: -1 | 1, zCenter: number): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  bx(-8, 0, -15, 8, 2, 15, HC.woodD);
  bx(-10, 3, -15, 10, 5, 15, HC.tile);
  for (let z = -14; z <= 14; z += 3) bx(-10, 5, z, 10, 5, z, HC.tileL);
  const hi0 = side < 0 ? -10 : -1;
  const hi1 = side < 0 ? 1 : 10;
  bx(hi0, 6, -15, hi1, 8, 15, HC.tileD);
  const g = finishVox(w);
  g.position.set(side * 14.3, 2.95, zCenter);
  g.name = `${side < 0 ? 'cloisterRoofW' : 'cloisterRoofE'}_${zCenter < -6 ? 'N' : 'S'}`;
  return g;
}

/** Build the Great Fallen Han Bronze Temple Bell (一人多高的大铜钟, ~1.9m long, unmistakable silhouette from 35° camera!). */
function buildGreatBronzeBell(): THREE.Group {
  const w = new VoxWorld(BELL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  bx(-11, -3, -2, -8, 3, 2, BELL_C.dark);
  bx(-11, -2, -1, -9, 2, 1, BELL_C.gilt);
  bx(-8, -5, -5, -4, 5, 5, BELL_C.body);
  bx(-8, 4, -4, -4, 5, 4, BELL_C.lit);
  bx(-6, -5, -5, -6, 5, 5, BELL_C.patina);
  bx(-4, -6, -6, 5, 6, 6, BELL_C.body);
  bx(-4, -5, -7, 5, 5, 7, BELL_C.body);
  bx(-4, -7, -5, 5, 7, 5, BELL_C.body);
  bx(-3, 6, -5, 4, 7, 5, BELL_C.lit);
  for (const gx of [-1, 3]) {
    bx(gx, -7, -5, gx, 7, 5, BELL_C.patina);
    bx(gx, -5, -7, gx, 5, 7, BELL_C.patina);
  }
  for (const sx of [-3, 0, 2]) {
    for (const sz of [-4, 0, 4]) {
      bx(sx, 7, sz, sx, 7, sz, BELL_C.gilt);
      bx(sx, sz, 7, sx, sz, 7, BELL_C.gilt);
    }
  }
  bx(5, -8, -6, 9, 8, 6, BELL_C.dark);
  bx(5, -6, -8, 9, 6, 8, BELL_C.dark);
  bx(5, -7, -7, 9, 7, 7, BELL_C.body);
  bx(6, 7, -6, 8, 8, 6, BELL_C.lit);
  bx(9, -7, -5, 9, 7, 5, BELL_C.gilt);
  bx(9, -5, -7, 9, 5, 7, BELL_C.gilt);
  w.box(5, -5, -5, 9, 5, 5, null);
  bx(4, -5, -5, 4, 5, 5, BELL_C.deep);

  const inner = finishVox(w);
  const pivot = new THREE.Group();
  pivot.name = 'templeBronzeBell';
  pivot.add(inner);
  pivot.position.set(BELL_START.x, 0.78, BELL_START.z);
  pivot.rotation.set(0.08, -0.35, -0.06);
  return pivot;
}

/** Build ONE merged dark chunky Phase-2 fallen rubble & beam cover mesh (only 1 draw call in Phase 2!). */
function buildPhase2RubbleCovers(): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  const cx = (m: number) => Math.round(m / HALL_VOX);

  const fallenBeam = (wx: number, wz: number, halfLen: number, withRedCol: boolean) => {
    const X = cx(wx), Z = cx(wz);
    bx(X - halfLen, 0, Z - 4, X + halfLen, 2, Z + 4, HC.tileD);
    bx(X - halfLen + 2, 3, Z - 3, X + halfLen - 2, 4, Z + 3, HC.tile);
    bx(X - halfLen - 2, 1, Z - 2, X + halfLen + 2, 4, Z + 1, HC.char);
    bx(X - halfLen, 5, Z - 1, X + halfLen - 1, 5, Z + 1, HC.charL);
    if (withRedCol) {
      bx(X - 5, 0, Z + 2, X + 6, 3, Z + 5, HC.redD);
      bx(X - 4, 4, Z + 3, X + 5, 4, Z + 4, HC.red);
      bx(X + 5, 0, Z + 2, X + 6, 3, Z + 5, HC.char);
    }
  };

  fallenBeam(-5.2, -10.6, 13, true);
  fallenBeam(5.4, -10.4, 13, true);
  fallenBeam(-10.6, -4.4, 9, true);
  fallenBeam(10.6, -4.4, 9, true);

  bx(cx(-11.2), 0, cx(-13.8), cx(-8.0), 3, cx(-12.2), HC.tileD);
  bx(cx(-10.6), 4, cx(-13.5), cx(-8.6), 5, cx(-12.5), HC.char);
  bx(cx(8.0), 0, cx(-13.8), cx(11.2), 3, cx(-12.2), HC.tileD);
  bx(cx(8.6), 4, cx(-13.5), cx(10.6), 5, cx(-12.5), HC.char);

  const g = finishVox(w);
  g.visible = false;
  g.name = 'templePhase2Rubble';
  return g;
}

/** Build ONE merged static mesh for ALL Phase-1 standing double-eave ruined hall, wings, cloisters & columns (ONLY 1-2 draw calls in Phase 1!). */
function buildPhase1StaticHall(): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const cx = (m: number) => Math.round(m / HALL_VOX);
  const cy = (m: number) => Math.round(m / HALL_VOX);
  const cz = (m: number) => Math.round(m / HALL_VOX);

  // 1) Towering Double-Eave Ruined Main Hall Center (top ~9.4m, huge backlit roof collapse hole!)
  stampMainDoubleRoofHalf(w, cx(-3.5), cy(4.2), cz(-14.5), -1);
  stampMainDoubleRoofHalf(w, cx( 3.5), cy(4.2), cz(-14.5),  1);

  // 2) Outer Hall Wings & Breached Rear Walls (East wing has a dramatic collapsed eaves corner!)
  stampHallWing(w, cx(-10.2), cy(0.70), cz(-14.5), -1);
  stampHallWing(w, cx( 10.2), cy(0.70), cz(-14.5),  1);

  // 3) Open center doorway with charred timber lintel stubs (real Blaze firelight roars directly behind it — ZERO flat poster slabs!)
  bx(cx(-2.6), cy(0.70), cz(-16.1), cx(-2.2), cy(3.9), cz(-15.7), HC.char);
  bx(cx( 2.2), cy(0.70), cz(-16.1), cx( 2.6), cy(3.9), cz(-15.7), HC.char);
  bx(cx(-2.3), cy(1.00), cz(-16.0), cx(-2.2), cy(3.6), cz(-15.8), BREACH_RIM_WARM, 1);
  bx(cx( 2.2), cy(1.00), cz(-16.0), cx( 2.3), cy(3.6), cz(-15.8), BREACH_RIM_WARM, 1);

  // 4) Flanking West & East Cloister Roofs (noticeably lower at y = 2.95..4.1m so the 9.4m Main Hall towers over them!)
  for (const side of [-1, 1] as const) {
    const ox = cx(side * 14.3), oy = cy(2.95), oz = cz(-5.8);
    bx(ox - 8, oy, oz - 32, ox + 8, oy + 2, oz + 30, HC.woodD);
    bx(ox - 10, oy + 3, oz - 33, ox + 10, oy + 5, oz + 31, HC.tile);
    for (let z = -31; z <= 29; z += 3) bx(ox - 10, oy + 5, oz + z, ox + 10, oy + 5, oz + z, HC.tileL);
    const hi0 = ox + (side < 0 ? -10 : -1), hi1 = ox + (side < 0 ? 1 : 10);
    bx(hi0, oy + 6, oz - 32, hi1, oy + 8, oz + 30, HC.tileD);
  }

  // 5) Standing & Broken Vermilion Columns:
  //    4 intact tall hall front columns + 2 BROKEN snapped columns on the east side (+6.2 & +10.6) + 8 cloister pillars!
  const addCol = (wx: number, wz: number, yBase: number, topH: number, broken = false) => {
    const x = cx(wx), z = cz(wz), yb = cy(yBase);
    bx(x - 2, yb, z - 2, x + 2, yb + 1, z + 2, HC.stoneD);
    bx(x - 1, yb + 2, z - 1, x + 1, yb + topH, z + 1, HC.red);
    bx(x - 1, yb + 2, z - 1, x + 1, yb + 4, z + 1, HC.redD);
    if (broken) {
      bx(x - 1, yb + topH, z - 1, x, yb + topH + 2, z + 1, HC.char);
      bx(x, yb + topH + 1, z - 1, x + 1, yb + topH + 1, z, HC.charL);
    } else {
      bx(x - 2, yb + topH + 1, z - 2, x + 2, yb + topH + 2, z + 2, HC.woodD);
    }
  };
  for (const wx of [-10.6, -6.2, -2.5, 2.5]) addCol(wx, -13.0, 0.70, 23, false);
  addCol( 6.2, -13.0, 0.70, 12, true); // broken snapped column under damaged east main eave
  addCol(10.6, -13.0, 0.70,  9, true); // broken snapped column under collapsed east corner
  for (const wz of [-9.2, -5.6, -2.4, 3.4]) {
    addCol(-13.6, wz, 0, 18, false);
    addCol( 13.6, wz, 0, 18, false);
  }

  const g = finishVox(w, 1.35);
  g.name = 'templePhase1Static';
  return g;
}

/** Build a dramatic jagged pure-voxel vertical sky lightning bolt mesh (white-gold core + gold step halo). */
function buildSkyBolt(x: number, z: number, topY: number, botY: number, thick: number): THREE.Group {
  const g = new THREE.Group();
  const matCore = new THREE.MeshBasicMaterial({ color: 0xfffce0, toneMapped: false, fog: false });
  const matHalo = new THREE.MeshBasicMaterial({ color: 0xffd038, toneMapped: false, fog: false });
  const segs = 9;
  const dy = (topY - botY) / segs;
  const offsets = [0, 0.55, -0.45, 0.72, -0.60, 0.35, -0.50, 0.25, 0];
  for (let i = 0; i < segs; i++) {
    const y0 = botY + i * dy;
    const ox = offsets[i] * thick * 2.2;
    const oz = ((i & 1) ? 0.32 : -0.28) * thick;
    const core = new THREE.Mesh(new THREE.BoxGeometry(thick * 0.72, dy + 0.12, thick * 0.72), matCore);
    core.position.set(x + ox, y0 + dy * 0.5, z + oz);
    core.userData.noBatch = true;
    g.add(core);
    const halo = new THREE.Mesh(new THREE.BoxGeometry(thick * 1.45, dy * 0.78, thick * 1.45), matHalo);
    halo.position.set(x + ox, y0 + dy * 0.5, z + oz);
    halo.userData.noBatch = true;
    g.add(halo);
    if (i > 0) {
      const prevOx = offsets[i - 1] * thick * 2.2;
      const span = Math.abs(ox - prevOx) + thick * 0.7;
      const conn = new THREE.Mesh(new THREE.BoxGeometry(span, thick * 0.65, thick * 0.65), matCore);
      conn.position.set(x + (ox + prevOx) * 0.5, y0, z + oz);
      conn.userData.noBatch = true;
      g.add(conn);
    }
  }
  g.visible = false;
  g.name = 'templeSkyBolt';
  return g;
}

export class TempleSetpiece {
  private group = new THREE.Group();
  private fieldBlaze: Blaze;
  private hallBase: THREE.Group;
  private p1Static: THREE.Group | null = null;
  private roofL: THREE.Group | null = null;
  private roofR: THREE.Group | null = null;
  private wingW: THREE.Group | null = null;
  private wingE: THREE.Group | null = null;
  private cloisterRoofs: THREE.Group[] = [];
  private bellGroup: THREE.Group;
  private rubbleGroup: THREE.Group;
  private mainBolt: THREE.Group;
  private bellBolt: THREE.Group;
  private cloisterBoltW: THREE.Group;
  private cloisterBoltE: THREE.Group;
  private fireLeakLight: THREE.PointLight;
  private boltLight: THREE.PointLight;

  private p1ColSolids: Solid[] = [];
  private hallPieces: Piece[] = [];
  private cloisterPiecesW: Piece[] = [];
  private cloisterPiecesE: Piece[] = [];
  private bellSolid: Solid;
  private p2Solids: Solid[] = [];
  private fallChunks: FallChunk[] = [];
  private warnTeles: Tele[] = [];

  private blazeT = 0;
  private leakT = 0;
  private bellShakeT = 0;
  private bellRingCd = 0;
  private bellRestingPos = BELL_START.clone();

  // Intro camera reveal (~2.20s, skippable after 0.25s)
  introActive = false;
  introT = 0;
  private readonly introDur = 2.20;

  // Phase-2 lightning collapse setpiece (~3.60s, skippable after 0.45s)
  shiftActive = false;
  shifted = false;
  shiftT = 0;
  private readonly shiftDur = 3.60;
  private warnShown = false;
  private mainStruck = false;
  private hallDropped = false;
  private bellStruck = false;
  private bellSettled = false;
  private bellBounceDone = 0;
  private cloistersDropped = false;
  private rubbleSettled = false;

  constructor(private host: TempleHost, playIntro: boolean) {
    this.group.name = 'templeSetpiece';

    this.fieldBlaze = buildWheatfieldBlaze();
    this.hallBase = buildPermanentHallBase();
    this.hallBase.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = false; });
    this.p1Static = buildPhase1StaticHall();
    this.bellGroup = buildGreatBronzeBell();
    this.rubbleGroup = buildPhase2RubbleCovers();
    this.rubbleGroup.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = false; });

    this.mainBolt = buildSkyBolt(0.0, -14.2, 26.0, 4.2, 0.56);
    this.bellBolt = buildSkyBolt(BELL_START.x, BELL_START.z, 21.0, 0.6, 0.34);
    this.cloisterBoltW = buildSkyBolt(-13.4, -5.8, 21.0, 2.2, 0.36);
    this.cloisterBoltE = buildSkyBolt(13.4, -5.8, 21.0, 2.2, 0.36);

    // Warm orange-red firelight pouring through the ruined hall breach in P1, surging across the courtyard in P2!
    this.fireLeakLight = new THREE.PointLight(0xff7218, 3.2, 20, 1.35);
    this.fireLeakLight.position.set(-0.6, 3.2, -16.2);
    this.boltLight = new THREE.PointLight(0xfff2b0, 0, 28, 1.2);
    this.boltLight.position.set(0.0, 7.8, -12.5);

    this.group.add(
      this.fieldBlaze.g,
      this.hallBase,
      this.p1Static,
      this.bellGroup, this.rubbleGroup,
      this.mainBolt, this.bellBolt, this.cloisterBoltW, this.cloisterBoltE,
      this.fireLeakLight, this.boltLight,
    );
    host.root.add(this.group);

    for (const cx of [-10.6, -6.2, -2.5, 2.5, 6.2, 10.6]) {
      const h = cx > 5 ? 2.0 : 4.2;
      this.p1ColSolids.push(host.solids.add({ kind: 'cover', shape: 'box', x: cx, z: -13.0, hx: 0.42, hz: 0.42, maxY: h, baseY: 0, slam: true }));
    }
    for (const cz of [-9.2, -5.6, -2.4, 3.4]) {
      this.p1ColSolids.push(host.solids.add({ kind: 'cover', shape: 'box', x: -13.6, z: cz, hx: 0.36, hz: 0.36, maxY: 3.0, baseY: 0, slam: true }));
      this.p1ColSolids.push(host.solids.add({ kind: 'cover', shape: 'box', x:  13.6, z: cz, hx: 0.36, hz: 0.36, maxY: 3.0, baseY: 0, slam: true }));
    }

    this.bellSolid = host.solids.add({
      kind: 'cover', shape: 'box',
      x: BELL_START.x, z: BELL_START.z, hx: 1.05, hz: 0.85, maxY: 1.65, baseY: 0, slam: true,
    });
    host.refreshNav();

    if (playIntro) {
      this.introActive = true;
      this.introT = 0;
    }
  }

  /** Swap the merged Phase-1 hall mesh out for modular dynamic roof/wing/column pieces right as lightning strikes! */
  private activateDynamicPieces() {
    if (!this.p1Static) return;
    this.disposeObj(this.p1Static);
    this.p1Static = null;
    for (const s of this.p1ColSolids) s.on = false;
    this.p1ColSolids = [];

    this.roofL = buildMainRoofHalf(-1);
    this.roofR = buildMainRoofHalf(1);
    this.wingW = buildHallWing(-1);
    this.wingE = buildHallWing(1);
    this.cloisterRoofs = [
      buildCloisterRoofHalf(-1, -7.9),
      buildCloisterRoofHalf(-1, -3.7),
      buildCloisterRoofHalf(1, -7.9),
      buildCloisterRoofHalf(1, -3.7),
    ];
    for (const obj of [this.roofL, this.roofR, this.wingW, this.wingE, ...this.cloisterRoofs]) {
      obj.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = false; });
      this.group.add(obj);
    }

    const colSpecs: ReadonlyArray<readonly [number, number, boolean]> = [
      [-10.6, 46, false], [-6.2, 46, false], [-2.5, 46, false], [2.5, 46, false],
      [  6.2, 24, true],  [10.6, 18, true],
    ];
    for (const [cx, hv, brk] of colSpecs) {
      const p = this.host.blocks.addMass({ build: buildStandingColumn(hv, brk), x: cx, z: -13.0, y: 0.70, solid: null, sfx: 'wood' });
      if (p) this.hallPieces.push(p);
    }
    for (const cz of [-9.2, -5.6, -2.4, 3.4]) {
      const pw = this.host.blocks.addMass({ build: buildStandingColumn(36), x: -13.6, z: cz, y: 0, solid: null, sfx: 'wood' });
      if (pw) this.cloisterPiecesW.push(pw);
      const pe = this.host.blocks.addMass({ build: buildStandingColumn(36), x:  13.6, z: cz, y: 0, solid: null, sfx: 'wood' });
      if (pe) this.cloisterPiecesE.push(pe);
    }
    this.host.refreshNav();
  }

  private disposeObj(obj: THREE.Object3D | null) {
    if (!obj) return;
    obj.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry?.dispose();
        const mat = o.material;
        if (Array.isArray(mat)) mat.forEach(m => m.dispose());
        else mat?.dispose();
      }
    });
    obj.parent?.remove(obj);
  }

  private cleanupFallenDynamics() {
    this.disposeObj(this.roofL); this.roofL = null;
    this.disposeObj(this.roofR); this.roofR = null;
    this.disposeObj(this.wingW); this.wingW = null;
    this.disposeObj(this.wingE); this.wingE = null;
    for (const r of this.cloisterRoofs) this.disposeObj(r);
    this.cloisterRoofs = [];
    this.fallChunks = [];
  }

  get active(): boolean { return this.introActive || this.shiftActive; }
  get locksInput(): boolean { return this.shiftActive; }

  skipIntro() {
    if (!this.introActive) return;
    this.introActive = false;
  }

  pingBell(x: number, z: number) {
    if (this.bellRingCd > 0) return;
    const d = Math.hypot(x - this.bellRestingPos.x, z - this.bellRestingPos.z);
    if (d > 3.1) return;
    this.bellRingCd = 0.85;
    this.bellShakeT = 0.45;
    cue('bell', 0.95);
    cue('parry', 0.65);
    const bp = this.bellRestingPos.clone().setY(0.85);
    fxRing(bp.clone().setY(0.15), 0xffe888, 2.8, { life: 0.52, width: 0.24, fill: 0.06 } as never);
    fxSparks(bp, 0xfff0a0, 14, 5.2, { life: 0.45 });
  }

  startShift() {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.shiftActive = true;
    this.shiftT = 0;
    this.warnShown = false;
    this.mainStruck = false;
    this.hallDropped = false;
    this.bellStruck = false;
    this.bellSettled = false;
    this.bellBounceDone = 0;
    this.cloistersDropped = false;
    this.rubbleSettled = false;
    this.host.setHeroInv(25);
    cue('roar', 1.0);
    cue('thunder', 0.75);
    shake(0.32 * TUNE.shake);
  }

  skipShift() {
    if (!this.shiftActive) return;
    this.clearWarns();
    this.mainBolt.visible = false;
    this.bellBolt.visible = false;
    this.cloisterBoltW.visible = false;
    this.cloisterBoltE.visible = false;
    this.boltLight.intensity = 0;

    if (this.p1Static) {
      this.disposeObj(this.p1Static);
      this.p1Static = null;
    }
    for (const s of this.p1ColSolids) s.on = false;
    this.p1ColSolids = [];
    this.cleanupFallenDynamics();

    for (const p of [...this.hallPieces, ...this.cloisterPiecesW, ...this.cloisterPiecesE]) {
      if (p.state !== 'gone') this.host.blocks.removePiece(p);
    }
    if (!this.bellSettled) this.settleBell();
    if (!this.rubbleSettled) this.settlePhase2Rubble();
    this.fireLeakLight.intensity = 4.8;
    this.ensureHeroSafe();
    this.shiftActive = false;
    this.shifted = true;
    this.host.setHeroInv(0.75);
  }

  private clearWarns() {
    for (const t of this.warnTeles) t.dispose();
    this.warnTeles = [];
  }

  private showCollapseWarnings() {
    this.warnShown = true;
    const addStrip = (x: number, z: number, yaw: number, len: number, w: number) => {
      const t = new Tele({ k: 'rect', len, w }, { quiet: true });
      t.g.position.y = 0.04;
      t.set(x, z, yaw, 0.15, 0.75);
      this.warnTeles.push(t);
    };
    addStrip(-5.4, -13.2, 0, 4.4, 7.6);
    addStrip(5.4, -13.2, 0, 4.4, 7.6);
    addStrip(-13.4, -5.6, Math.PI * 0.5, 4.2, 7.8);
    addStrip(13.4, -5.6, -Math.PI * 0.5, 4.2, 7.8);
  }

  private fireMainLightning() {
    this.mainStruck = true;
    this.mainBolt.visible = true;
    this.boltLight.position.set(0.0, 8.2, -13.8);
    this.boltLight.intensity = 15.0;
    cue('thunder', 1.0);
    cue('boom', 0.9);
    cue('wallBreak', 0.9);
    shake(0.58 * TUNE.shake);
    const impact = V3(0.0, 6.8, -14.2);
    fxFlare(impact, 0xfff6b8, 5.6, 0.45);
    fxRing(V3(0.0, 0.15, -13.8), 0xffe478, 5.4, { life: 0.55, width: 0.34, fill: 0.08 } as never);
    fxRing(V3(0.0, 0.12, -13.8), 0xfff2b0, 3.8, { life: 0.44, width: 0.24, fill: 0.06 } as never);
    const burstN = Math.max(8, Math.round(effectLimit(18)));
    fxSparks(impact, 0xfff4b0, burstN + 10, 9.5, { life: 0.65 });
    this.host.blocks.debris.burst(impact, [HC.tile, HC.tileD, HC.char, HC.wood, 0xffe068], {
      n: burstN, big: 6, speed: 6.2, up: 4.8, spread: 1.8, size: 0.14, floor: 0,
    });
  }

  private dropMainHall() {
    this.hallDropped = true;
    this.activateDynamicPieces();
    this.clearWarns();
    cue('pillarFall', 1.0);
    cue('wallSlam', 0.95);
    shake(0.46 * TUNE.shake);

    if (this.roofL && this.roofR && this.wingW && this.wingE) {
      this.fallChunks.push(
        { obj: this.roofL, vel: V3(-2.0, 0.85, 2.4), rotVel: V3(1.15, -0.25, 0.72), floorY: 0.35, done: false, scars: [-5.2, -10.6] },
        { obj: this.roofR, vel: V3(2.1, 0.90, 2.3), rotVel: V3(1.20, 0.25, -0.75), floorY: 0.35, done: false, scars: [5.4, -10.4] },
        { obj: this.wingW, vel: V3(-1.5, 0.25, 1.5), rotVel: V3(0.95, 0.15, 0.55), floorY: 0.10, done: false },
        { obj: this.wingE, vel: V3(1.5, 0.25, 1.5), rotVel: V3(0.95, -0.15, -0.55), floorY: 0.10, done: false },
      );
    }

    for (let i = 0; i < this.hallPieces.length; i++) {
      const p = this.hallPieces[i];
      if (p.state === 'idle') {
        const sx = i < 3 ? -0.55 : 0.55;
        this.host.blocks.collapse(p, { dir: [sx, 0.85], chunks: 5 });
      }
    }
    this.fireLeakLight.intensity = 4.8;
  }

  private strikeBell() {
    this.bellStruck = true;
    this.bellBolt.visible = true;
    this.boltLight.position.set(BELL_START.x, 3.5, BELL_START.z);
    this.boltLight.intensity = 10.0;
    cue('bell', 1.0);
    cue('thunder', 0.85);
    cue('parry', 0.85);
    shake(0.36 * TUNE.shake);
    const bp = BELL_START.clone().setY(0.9);
    fxFlare(bp, 0xfff0a0, 3.2, 0.35);
    fxRing(BELL_START.clone().setY(0.14), 0xffe878, 3.8, { life: 0.55, width: 0.28, fill: 0.08 } as never);
    fxSparks(bp, 0xfff4b8, 22, 7.5, { life: 0.55 });
    this.bellSolid.on = false;
    this.host.refreshNav();
  }

  private settleBell() {
    this.bellSettled = true;
    this.bellRestingPos.copy(BELL_END);
    this.bellGroup.position.set(BELL_END.x, 0.78, BELL_END.z);
    this.bellGroup.rotation.set(0.10, 0.52, 0.05);
    this.bellSolid.x = BELL_END.x;
    this.bellSolid.z = BELL_END.z;
    this.bellSolid.on = true;
    this.host.refreshNav();
    this.host.blocks.scar(BELL_END.x, BELL_END.z, 'slam', { r: 1.7 });
    fxSmoke(V3(BELL_END.x, 0.3, BELL_END.z), 0x7c7262, 10, { r: 1.2, spd: 2.0, up: 0.8, s: 0.5, life: 0.8 });
    fxRing(V3(BELL_END.x, 0.14, BELL_END.z), 0xffe880, 2.2, { life: 0.48, width: 0.2, fill: 0.05 } as never);
    cue('bell', 0.85);
    cue('wallSlam', 0.85);
    shake(0.32 * TUNE.shake);
  }

  private dropCloisters() {
    this.cloistersDropped = true;
    this.cloisterBoltW.visible = true;
    this.cloisterBoltE.visible = true;
    cue('thunder', 0.8);
    cue('pillarFall', 0.95);
    shake(0.38 * TUNE.shake);

    this.fallChunks.push(
      { obj: this.cloisterRoofs[0], vel: V3(2.2, 0.7, -0.3), rotVel: V3(0.45, 0.25, -1.65), floorY: 0.95, done: false },
      { obj: this.cloisterRoofs[1], vel: V3(2.6, 0.5, 0.4),  rotVel: V3(-0.35, 0.20, -1.55), floorY: 0.95, done: false, scars: [-10.6, -4.4] },
      { obj: this.cloisterRoofs[2], vel: V3(-2.2, 0.7, -0.3), rotVel: V3(0.45, -0.25, 1.65), floorY: 0.95, done: false },
      { obj: this.cloisterRoofs[3], vel: V3(-2.6, 0.5, 0.4),  rotVel: V3(-0.35, -0.20, 1.55), floorY: 0.95, done: false, scars: [10.6, -4.4] },
    );
    for (let i = 0; i < this.cloisterPiecesW.length; i++) {
      const pw = this.cloisterPiecesW[i];
      if (pw.state === 'idle') this.host.blocks.topple(pw, { dir: [1, 0.12], warn: 0.14 + i * 0.13, dmgFoe: 0, dmgHero: 0, then: 'shatter' });
    }
    for (let i = 0; i < this.cloisterPiecesE.length; i++) {
      const pe = this.cloisterPiecesE[i];
      if (pe.state === 'idle') this.host.blocks.topple(pe, { dir: [-1, 0.12], warn: 0.14 + i * 0.13, dmgFoe: 0, dmgHero: 0, then: 'shatter' });
    }
  }

  private settlePhase2Rubble() {
    this.rubbleSettled = true;
    this.rubbleGroup.visible = true;
    const specs: ReadonlyArray<readonly [number, number, number, number, number]> = [
      [-5.2, -10.6, 1.9, 0.58, 0.78],
      [ 5.4, -10.4, 1.9, 0.58, 0.78],
      [-10.6, -4.4, 1.35, 0.55, 0.68],
      [ 10.6, -4.4, 1.35, 0.55, 0.68],
    ];
    for (const [x, z, hx, hz, maxY] of specs) {
      this.p2Solids.push(this.host.solids.add({ kind: 'cover', shape: 'box', x, z, hx, hz, maxY, baseY: 0, slam: true }));
      this.host.blocks.scar(x, z, 'slam', { r: 1.5 });
    }
    this.host.refreshNav();
  }

  private ensureHeroSafe() {
    const hp = this.host.heroPos();
    const blocked = (x: number, z: number) => {
      if (this.host.grid.at(x, z) !== FLOOR || this.host.grid.pitAt(x, z)) return true;
      if (Math.hypot(x - BELL_END.x, z - BELL_END.z) < 1.85) return true;
      for (const s of this.p2Solids) {
        if (s.on && Math.abs(x - s.x) < s.hx + 0.75 && Math.abs(z - s.z) < s.hz + 0.75) return true;
      }
      return false;
    };
    if (!blocked(hp.x, hp.z)) return;
    const anchors: Array<[number, number]> = [
      [0.0, 2.0],
      [0.0, -3.5],
      [3.5, 4.5],
      [-3.5, 7.5],
      [0.0, 8.8],
    ];
    let best = anchors[0], bd = Infinity;
    for (const a of anchors) {
      if (blocked(a[0], a[1])) continue;
      const d = Math.hypot(a[0] - hp.x, a[1] - hp.z);
      if (d < bd) { bd = d; best = a; }
    }
    this.host.placeHeroSafe(best[0], best[1]);
    fxRing(V3(best[0], 0.06, best[1]), 0xfff2c0, 1.2, { life: 0.45 } as never);
  }

  update(dt: number, skipPressed: boolean) {
    // Animate the 4 horizontal pixel-art Blaze fire lines + drifting Bayer-dithered smoke plumes
    this.blazeT += dt;
    this.fieldBlaze.update(dt, this.blazeT);

    // Ambient firelight flicker & floating embers leaking through the ruined hall breach
    this.leakT -= dt;
    if (this.leakT <= 0) {
      this.leakT = this.shifted ? 0.18 : 0.30;
      const baseI = this.shifted ? 4.6 : 3.2;
      this.fireLeakLight.intensity = baseI + Math.sin(this.blazeT * 9.0) * 0.55;
      fxEmbers(V3((Math.random() - 0.5) * (this.shifted ? 14 : 4.2), this.shifted ? 0.6 : 3.2, -15.4), 0xff8c18, this.shifted ? 3 : 2, {
        r: this.shifted ? 2.4 : 0.9, up: 1.6, life: 0.9,
      });
    }
    if (this.bellRingCd > 0) this.bellRingCd -= dt;
    if (this.bellShakeT > 0) {
      this.bellShakeT = Math.max(0, this.bellShakeT - dt);
      const j = Math.sin(this.bellShakeT * 52) * 0.055 * (this.bellShakeT / 0.45);
      this.bellGroup.position.x = this.bellRestingPos.x + j;
    }

    for (const fc of this.fallChunks) {
      if (fc.done) continue;
      fc.vel.y -= 17.5 * dt;
      fc.obj.position.addScaledVector(fc.vel, dt);
      fc.obj.rotation.x += fc.rotVel.x * dt;
      fc.obj.rotation.y += fc.rotVel.y * dt;
      fc.obj.rotation.z += fc.rotVel.z * dt;
      if (fc.obj.position.y <= fc.floorY) {
        fc.done = true;
        fc.obj.visible = false;
        const p = fc.obj.position.clone().setY(0.35);
        const nDebris = Math.max(6, Math.round(effectLimit(14)));
        this.host.blocks.debris.burst(p, [HC.tile, HC.tileD, HC.char, HC.woodD, HC.redD], {
          n: nDebris, big: 5, speed: 4.8, up: 4.2, spread: 1.6, size: 0.14, floor: 0,
        });
        fxSmoke(p, 0x766c5e, 10, { r: 2.2, spd: 2.4, up: 1.2, s: 0.72, life: 0.95 });
        fxChips(p, [HC.tile, HC.char, HC.stone], 10, { speed: 4.8, up: 3.2, size: 0.12 });
        if (fc.scars) this.host.blocks.scar(fc.scars[0], fc.scars[1], 'slam', { r: 2.0 });
        cue('wallSlam', 0.92);
        shake(0.34 * TUNE.shake);
      }
    }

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

      if (!this.warnShown && this.shiftT >= 0.06) this.showCollapseWarnings();
      for (const t of this.warnTeles) {
        const k = Math.min(1, this.shiftT / 0.72);
        t.set(t.g.position.x, t.g.position.z, t.g.rotation.y, k, undefined);
        t.update(dt);
      }

      if (!this.mainStruck && this.shiftT >= 0.46) this.fireMainLightning();
      if (this.mainStruck && this.shiftT < 0.96) {
        this.mainBolt.visible = Math.floor(this.shiftT * 24) % 2 === 0 || this.shiftT < 0.62;
        this.boltLight.intensity = Math.max(0, 15.0 * (1 - (this.shiftT - 0.46) / 0.50));
      } else if (this.mainStruck && this.mainBolt.visible) {
        this.mainBolt.visible = false;
        this.boltLight.intensity = 0;
      }

      if (!this.hallDropped && this.shiftT >= 0.76) this.dropMainHall();

      if (!this.bellStruck && this.shiftT >= 1.08) this.strikeBell();
      if (this.bellStruck && this.shiftT < 1.44) {
        this.bellBolt.visible = Math.floor(this.shiftT * 26) % 2 === 0;
        this.boltLight.intensity = Math.max(0, 10.0 * (1 - (this.shiftT - 1.08) / 0.36));
      } else if (this.bellStruck && this.bellBolt.visible) {
        this.bellBolt.visible = false;
        this.boltLight.intensity = 0;
      }
      if (this.bellStruck && !this.bellSettled) {
        const u = Math.max(0, Math.min(1, (this.shiftT - 1.12) / 1.06));
        const bx = BELL_START.x + (BELL_END.x - BELL_START.x) * u;
        const bz = BELL_START.z + (BELL_END.z - BELL_START.z) * u;
        const bounce = Math.abs(Math.sin(u * Math.PI * 2.5)) * (1 - u * 0.65) * 0.62;
        this.bellGroup.position.set(bx, 0.78 + bounce, bz);
        this.bellGroup.rotation.set(0.08 + u * Math.PI * 2.0, -0.35 + 0.87 * u, -0.06 + Math.sin(u * Math.PI * 2.5) * 0.25);
        const bi = Math.floor(u * 2.5);
        if (bi > this.bellBounceDone && bi < 3) {
          this.bellBounceDone = bi;
          cue('bell', 0.65);
          shake(0.18 * TUNE.shake);
          fxSmoke(V3(bx, 0.2, bz), 0x7c7262, 5, { r: 0.7, spd: 1.4, up: 0.5, s: 0.36, life: 0.6 });
          this.host.blocks.scar(bx, bz, 'slam', { r: 1.1 });
        }
        if (u >= 1) this.settleBell();
      }

      if (!this.cloistersDropped && this.shiftT >= 1.24) this.dropCloisters();
      if (this.cloistersDropped && this.shiftT > 1.56) {
        this.cloisterBoltW.visible = false;
        this.cloisterBoltE.visible = false;
      }

      if (!this.rubbleSettled && this.shiftT >= 1.62) this.settlePhase2Rubble();

      if (this.shiftT >= this.shiftDur) {
        this.cleanupFallenDynamics();
        this.ensureHeroSafe();
        this.shiftActive = false;
        this.shifted = true;
        this.host.setHeroInv(0.75);
      }
    }
  }

  /** Blended camera framing: intro keeps hero FULL-BODY in lower third looking up at the tall ruined double-eave hall! */
  camPose(normal: TempleCam): TempleCam | null {
    if (this.introActive) {
      const hp = this.host.heroPos();
      // Pull camera 6.3–6.8m behind hero so FULL body (boots to hat) stays comfortably in the lower third of the frame!
      const shotBase0 = V3(hp.x - 1.35, 1.95, hp.z + 6.3);
      const shotBase1 = V3(hp.x - 0.80, 2.25, hp.z + 6.8);
      const shotLook0 = V3(0.0, 3.6, -14.5);
      const shotLook1 = V3(0.0, 3.9, -14.5);
      const shotFov = 52;
      const midBase = V3(hp.x * 0.35, 6.8, hp.z + 9.4);
      const midLook = V3(0.0, 1.6, -10.5);
      const midFov = 49;

      if (this.introT < 1.10) {
        const p = smooth(this.introT / 1.10);
        return {
          base: shotBase0.clone().lerp(shotBase1, p),
          look: shotLook0.clone().lerp(shotLook1, p),
          fov: shotFov - 1.0 * p,
        };
      }
      if (this.introT < 1.60) {
        const p = smooth((this.introT - 1.10) / 0.50);
        return {
          base: shotBase1.clone().lerp(midBase, p),
          look: shotLook1.clone().lerp(midLook, p),
          fov: (shotFov - 1.0) + (midFov - (shotFov - 1.0)) * p,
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
      const strikeBase = V3(0.0, 14.0, 16.0);
      const strikeLook = V3(0.0, 2.6, -13.5);
      const strikeFov = 52;
      const revealBase = V3(0.0, 9.0, 13.6);
      const revealLook = V3(0.0, -0.4, -28.0);
      const revealFov = 54;

      if (this.shiftT < 0.45) {
        const p = smooth(this.shiftT / 0.45);
        return {
          base: normal.base.clone().lerp(strikeBase, p),
          look: normal.look.clone().lerp(strikeLook, p),
          fov: normal.fov + (strikeFov - normal.fov) * p,
        };
      }
      if (this.shiftT < 1.65) {
        return { base: strikeBase.clone(), look: strikeLook.clone(), fov: strikeFov };
      }
      if (this.shiftT < 2.45) {
        const p = smooth((this.shiftT - 1.65) / 0.80);
        return {
          base: strikeBase.clone().lerp(revealBase, p),
          look: strikeLook.clone().lerp(revealLook, p),
          fov: strikeFov + (revealFov - strikeFov) * p,
        };
      }
      if (this.shiftT < 3.12) {
        return { base: revealBase.clone(), look: revealLook.clone(), fov: revealFov };
      }
      const p = smooth((this.shiftT - 3.12) / (this.shiftDur - 3.12));
      return {
        base: revealBase.clone().lerp(normal.base, p),
        look: revealLook.clone().lerp(normal.look, p),
        fov: revealFov + (normal.fov - revealFov) * p,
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
      bellPos: [
        +this.bellGroup.position.x.toFixed(2),
        +this.bellGroup.position.y.toFixed(2),
        +this.bellGroup.position.z.toFixed(2),
      ],
    };
  }

  dispose() {
    this.clearWarns();
    this.fieldBlaze.dispose();
    this.bellSolid.on = false;
    for (const s of this.p1ColSolids) s.on = false;
    this.p1ColSolids = [];
    for (const s of this.p2Solids) s.on = false;
    this.p2Solids = [];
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
