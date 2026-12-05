// 黄巾破庙 · 石雷（hj_boss_temple）首领场动态演出与可塌残殿系统：
//   1. 一阶段（残殿遮天）：北沿立着完整的破败汉代三清残殿（厚重青瓦大顶、朱漆殿柱、斗拱大梁、太平道黄幡，仅中央破洞漏出远方麦田火光与黑烟），
//      东西两侧立着青瓦朱柱回廊；院中偏西卧着一口一人多高的古铜大钟（掩体，落雷近处劈中会响会震）。
//   2. 进场亮相镜头（约 2.20 秒，可跳过）：过肩低机位掠过院中铜钟望向北面残殿，看见殿顶破洞漏出的火光与升腾黑烟，随后升回战斗俯视角。
//   3. 二阶段「雷劈残殿」（约 3.60 秒，可跳过、主角无敌、结束保安全站位）：
//      石雷转二阶段时先在地上亮起塌陷预警 → 粗大纯体素天雷轰然劈裂残殿正脊 → 殿顶左右撕裂、大块梁瓦与后墙翻滚砸落（blocks.collapse）→
//      支雷劈中院中大铜钟，钟声大作、声纹方环扩散，铜钟翻滚至院中南侧新掩体位 → 东西回廊柱顺势一根根向院内连环倒塌（blocks.topple）→
//      尘烟稍散、定格半拍：原本被大殿挡住的整片燃烧麦田、横推方块火线与黑烟柱豁然铺满天边！二阶段成为露天废墟，塌落大梁与半截柱成为新掩体。
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { HC } from '../asm/hanmo/hj_temple_kit';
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

function finishVox(w: VoxWorld, glowStrength = 1.4): THREE.Group {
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

/** Permanent stone hall foundation plinths, snapped column stumps, and open center threshold (remains visible in Phase 2!). */
function buildPermanentHallBase(): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  // Raised weathered stone dais curb along north hall footprint (low y = 0..3 so vista stays 100% open in Phase 2!)
  // Left dais wing (-88..-18) and Right dais wing (+18..+88), leaving wide open center threshold (-17..+17) for north exit E!
  for (const [a, b] of [[-88, -18], [18, 88]] as const) {
    bx(a, 0, -14, b, 2, 10, HC.stoneD);
    bx(a, 3, -14, b, 3, 10, HC.slab);
    bx(a, 3, 8, b, 3, 10, HC.stoneL);
    // Low broken rear masonry stubs (y = 4..7) at the outer north corners
    const s0 = a < 0 ? a : b - 18;
    const s1 = a < 0 ? a + 18 : b;
    bx(s0, 4, -14, s1, 7, -10, HC.earthD);
    bx(s0, 8, -14, s1, 8, -10, HC.stone);
  }
  // Six carved stone column bases (柱础) along front hall line (z = +8 in hall local coords => world z ≈ -13.1)
  for (const cx of [-76, -44, -18, 18, 44, 76]) {
    bx(cx - 3, 0, 5, cx + 3, 3, 11, HC.stoneD);
    bx(cx - 2, 4, 6, cx + 2, 4, 10, HC.stoneL);
    // Short charred snapped column stump revealed once the tall shaft topples in Phase 2!
    bx(cx - 1, 5, 7, cx + 1, 7, 9, HC.redD);
    bx(cx - 1, 8, 7, cx, 9, 9, HC.char);
  }
  const g = finishVox(w);
  g.position.set(0, 0, -14.2);
  g.name = 'templeHallBase';
  return g;
}

/** Build one half (left or right) of the Phase-1 Main Hall monumental Han tiled roof + timber beams + hanging talisman banner. */
function buildMainRoofHalf(side: -1 | 1): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  // Local frame centered on this half's center of mass so tilting & tumbling looks weighty and dramatic!
  // Span: 46 voxels wide (~6.4m) × 32 voxels deep (~4.5m), sitting from y = 0..22 (placed at y = 3.35m -> top ~6.4m)
  const hw = 23;
  // Heavy dark timber eave lintel & purlin tie-beams underneath the roof
  bx(-hw, 0, -14, hw, 2, -11, HC.woodD);
  bx(-hw, 0, 10, hw, 2, 13, HC.woodD);
  bx(-hw, 1, 13, hw, 1, 13, HC.redD);
  for (let x = -hw + 4; x <= hw - 4; x += 14) {
    bx(x - 1, 0, -13, x + 1, 2, 12, HC.wood);
  }
  // 3 stepped Han charcoal-tile hip roof tiers (pure orthogonal blocks + crisp tile rib ridges!)
  const tiers: ReadonlyArray<readonly [number, number, number, number]> = [
    [0, 3, 15, 3], // [xInset, yBase, zHalf, thick]
    [3, 6, 11, 3],
    [6, 9, 7, 3],
    [9, 12, 3, 3],
  ];
  for (let ti = 0; ti < tiers.length; ti++) {
    const [ins, yb, zh, th] = tiers[ti];
    const x0 = side < 0 ? -hw + ins : -hw;
    const x1 = side > 0 ? hw - ins : hw;
    bx(x0, yb, -zh, x1, yb + th - 1, zh, ti % 2 === 0 ? HC.tile : HC.tileD);
    for (let x = x0 + 2; x <= x1 - 2; x += 3) {
      bx(x, yb + th - 1, -zh, x, yb + th - 1, zh, HC.tileL);
    }
    if (ti === 0) {
      bx(x0, yb, zh, x1, yb, zh, HC.tileD);
      bx(x0, yb, -zh, x1, yb, -zh, HC.tileD);
    }
  }
  // Heavy central roof ridge (正脊) + outer raised ridge finial (鸱尾)
  const rx0 = side < 0 ? -hw + 9 : -hw;
  const rx1 = side > 0 ? hw - 9 : hw;
  bx(rx0, 15, -1, rx1, 17, 1, HC.tileD);
  bx(rx0, 18, 0, rx1, 18, 0, HC.tileL);
  const finX = side < 0 ? rx0 : rx1 - 2;
  bx(finX, 16, -2, finX + 2, 21, 2, HC.tileD);
  bx(finX, 21, -1, finX + 2, 21, 1, HC.stoneL);

  // Carve an ASYMMETRIC jagged charred lightning-breach hole (off-center on left slope, while center ridge stays bridged cleanly in Phase 1!)
  if (side < 0) {
    // Asymmetric breached hole through left-center roof eaves letting flickering wheatfield firelight leak out!
    w.box(6, 3, -10, 16, 15, 2, null);
    for (const rz of [-8, -4, 0]) bx(5, 3, rz, 16, 4, rz + 1, HC.char);
    bx(5, 4, -9, 5, 13, 1, 0xc25414);
    bx(17, 4, -9, 17, 13, 1, 0xc25414);
  } else {
    // Smaller charred corner crack on the right upper ridge so the standing hall looks weathered yet structurally continuous!
    w.box(-14, 7, -8, -8, 15, -2, null);
    bx(-15, 7, -7, -7, 8, -3, HC.char);
    bx(-15, 8, -7, -15, 14, -3, 0xb85014);
  }

  // Hanging Yellow Turban vertical talisman banner draped cleanly off the front eave beam
  const bX = side < 0 ? 5 : -9;
  bx(bX, -11, 13, bX + 5, -1, 13, HC.yel);
  bx(bX + 2, -9, 14, bX + 3, -3, 14, HC.ink);
  bx(bX, -13, 13, bX + 1, -12, 13, HC.yelD);
  bx(bX + 4, -12, 13, bX + 5, -12, 13, HC.yelD);

  const g = finishVox(w);
  g.position.set(side * 3.18, 3.35, -14.5);
  g.name = side < 0 ? 'templeRoofL' : 'templeRoofR';
  return g;
}

/** Build one outer wing roof + breached rear temple wall panel (West or East of center roof, blocks wheatfields in Phase 1). */
function buildHallWing(side: -1 | 1): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  // Rear weathered rammed-earth & grey-brick temple wall blocking the burning wheatfields in Phase 1!
  // Width: 44 voxels (~6.16m), height: 22 voxels (~3.08m), sitting on the stone dais (y = 0.55m -> 3.63m)
  bx(-21, 0, -13, 21, 20, -10, HC.earth);
  for (let y = 4; y < 20; y += 5) bx(-21, y, -10, 21, y, -10, HC.earthD);
  // Broken peek-through hole in the upper rear wall letting orange wheatfield firelight glimmer through!
  const h0 = side < 0 ? 4 : -13;
  const h1 = side < 0 ? 13 : -4;
  w.box(h0, 10, -14, h1, 18, -9, null);
  bx(h0 - 1, 9, -13, h1 + 1, 9, -10, HC.char);
  bx(h0 - 1, 10, -12, h0 - 1, 17, -10, 0xa84814); // warm fire-lit breach edge
  bx(h1 + 1, 10, -12, h1 + 1, 17, -10, 0xa84814);

  // Wing stepped Han charcoal-tile roof eaves overhanging the flank columns
  bx(-22, 20, -15, 22, 22, 12, HC.woodD);
  bx(-23, 23, -16, 23, 25, 13, HC.tile);
  for (let x = -21; x <= 21; x += 3) bx(x, 25, -16, x, 25, 13, HC.tileL);
  bx(-20, 26, -12, 20, 28, 9, HC.tileD);
  bx(-17, 29, -8, 17, 31, 5, HC.tile);
  bx(-15, 32, -2, 15, 33, 2, HC.tileD);

  const g = finishVox(w);
  g.position.set(side * 9.5, 0.55, -14.5);
  g.name = side < 0 ? 'templeWingW' : 'templeWingE';
  return g;
}

/** Build one tall standing vermilion Han temple column (for Main Hall front or flanking cloisters). */
function buildStandingColumn(heightVox: number): (w: VoxWorld) => void {
  return (w: VoxWorld) => {
    // Plus-section vermilion lacquer shaft on a stone base, centered at (0, 0, 0), using standard CELL=0.07m for Blocks!
    w.box(-4, 0, -4, 4, 2, 4, HC.stoneD);
    w.box(-3, 3, -3, 3, 3, 3, HC.stoneL);
    w.box(-2, 4, -1, 2, heightVox, 1, HC.red);
    w.box(-1, 4, -2, 1, heightVox, 2, HC.red);
    w.box(-2, 4, -1, 2, 7, 1, HC.redD);
    w.box(-1, 4, -2, 1, 7, 2, HC.redD);
    // Carved dark timber dougong bracket capital at top
    w.box(-4, heightVox + 1, -4, 4, heightVox + 3, 4, HC.woodD);
    w.box(-6, heightVox + 4, -2, 6, heightVox + 5, 2, HC.wood);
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
  g.position.set(side * 14.3, 3.05, zCenter);
  g.name = `${side < 0 ? 'cloisterRoofW' : 'cloisterRoofE'}_${zCenter < -6 ? 'N' : 'S'}`;
  return g;
}

/** Build the Great Fallen Han Bronze Temple Bell (一人多高的大铜钟, ~1.9m long, unmistakable silhouette from 35° camera!). */
function buildGreatBronzeBell(): THREE.Group {
  const w = new VoxWorld(BELL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  // Bell lying on its side along local X (mouth opening toward +X, suspension crown at -X), centered at y = 0
  // 1) Crown suspension loop (钟钮, x = -11..-8)
  bx(-11, -3, -2, -8, 3, 2, BELL_C.dark);
  bx(-11, -2, -1, -9, 2, 1, BELL_C.gilt);
  // 2) Upper shoulder dome (钟肩, x = -8..-4, radius 5)
  bx(-8, -5, -5, -4, 5, 5, BELL_C.body);
  bx(-8, 4, -4, -4, 5, 4, BELL_C.lit);
  bx(-6, -5, -5, -6, 5, 5, BELL_C.patina);
  // 3) Main octagonal-stepped bell barrel (钟身, x = -4..+5, radius 6..7)
  bx(-4, -6, -6, 5, 6, 6, BELL_C.body);
  bx(-4, -5, -7, 5, 5, 7, BELL_C.body);
  bx(-4, -7, -5, 5, 7, 5, BELL_C.body);
  bx(-3, 6, -5, 4, 7, 5, BELL_C.lit); // top lit bronze curve
  // Recessed verdigris horizontal casting bands & gilded bronze boss studs (乳丁!)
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
  // 4) Flared heavy rim skirt (钟口, x = +5..+9, radius 8) + hollow dark bronze interior!
  bx(5, -8, -6, 9, 8, 6, BELL_C.dark);
  bx(5, -6, -8, 9, 6, 8, BELL_C.dark);
  bx(5, -7, -7, 9, 7, 7, BELL_C.body);
  bx(6, 7, -6, 8, 8, 6, BELL_C.lit);
  bx(9, -7, -5, 9, 7, 5, BELL_C.gilt); // flared gilded lip edge
  bx(9, -5, -7, 9, 5, 7, BELL_C.gilt);
  // Hollow dark cavity visible inside the mouth (+X)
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

  // Helper: massive fallen charred temple roof beam + dark Han roof tile rubble mound (chunky dark silhouette, zero tiny pebble noise!)
  const fallenBeam = (wx: number, wz: number, halfLen: number, withRedCol: boolean) => {
    const X = cx(wx), Z = cx(wz);
    // Chunky dark fallen roof-tile slab base
    bx(X - halfLen, 0, Z - 4, X + halfLen, 2, Z + 4, HC.tileD);
    bx(X - halfLen + 2, 3, Z - 3, X + halfLen - 2, 4, Z + 3, HC.tile);
    // Heavy charred cross-beam resting diagonally-stepped atop the tiles (strictly orthogonal!)
    bx(X - halfLen - 2, 1, Z - 2, X + halfLen + 2, 4, Z + 1, HC.char);
    bx(X - halfLen, 5, Z - 1, X + halfLen - 1, 5, Z + 1, HC.charL);
    if (withRedCol) {
      // Snapped vermilion temple column drum wedged beside the fallen beam
      bx(X - 5, 0, Z + 2, X + 6, 3, Z + 5, HC.redD);
      bx(X - 4, 4, Z + 3, X + 5, 4, Z + 4, HC.red);
      bx(X + 5, 0, Z + 2, X + 6, 3, Z + 5, HC.char);
    }
  };

  // 1) Fallen Main Hall West Ridge Beam (-5.2, -10.6)
  fallenBeam(-5.2, -10.6, 13, true);
  // 2) Fallen Main Hall East Ridge Beam (+5.4, -10.4)
  fallenBeam(5.4, -10.4, 13, true);
  // 3) Fallen West Cloister Half-Pillar & Eave Chunk (-10.6, -4.4)
  fallenBeam(-10.6, -4.4, 9, true);
  // 4) Fallen East Cloister Half-Pillar & Eave Chunk (+10.6, -4.4)
  fallenBeam(10.6, -4.4, 9, true);

  // Two low broken charred roof-corner rubble clusters along the north dais wings (decorative only, outside play center)
  bx(cx(-11.2), 0, cx(-13.8), cx(-8.0), 3, cx(-12.2), HC.tileD);
  bx(cx(-10.6), 4, cx(-13.5), cx(-8.6), 5, cx(-12.5), HC.char);
  bx(cx(8.0), 0, cx(-13.8), cx(11.2), 3, cx(-12.2), HC.tileD);
  bx(cx(8.6), 4, cx(-13.5), cx(10.6), 5, cx(-12.5), HC.char);

  const g = finishVox(w);
  g.visible = false;
  g.name = 'templePhase2Rubble';
  return g;
}

/** Build ONE merged static mesh for ALL Phase-1 standing roofs, walls, hall columns, and cloister pillars (ONLY 1 draw call in Phase 1!). */
function buildPhase1StaticHall(): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  const cx = (m: number) => Math.round(m / HALL_VOX);
  const cy = (m: number) => Math.round(m / HALL_VOX);
  const cz = (m: number) => Math.round(m / HALL_VOX);

  // 1) Main Hall Center Roof (x = -6.4..+6.4, y = 3.35..6.3, z = -16.6..-12.4)
  for (const side of [-1, 1] as const) {
    const ox = cx(side * 3.18), oy = cy(3.35), oz = cz(-14.5), hw = 23;
    bx(ox - hw, oy, oz - 14, ox + hw, oy + 2, oz - 11, HC.woodD);
    bx(ox - hw, oy, oz + 10, ox + hw, oy + 2, oz + 13, HC.woodD);
    bx(ox - hw, oy + 1, oz + 13, ox + hw, oy + 1, oz + 13, HC.redD);
    for (let x = -hw + 4; x <= hw - 4; x += 14) bx(ox + x - 1, oy, oz - 13, ox + x + 1, oy + 2, oz + 12, HC.wood);
    const tiers: ReadonlyArray<readonly [number, number, number, number]> = [[0, 3, 15, 3], [3, 6, 11, 3], [6, 9, 7, 3], [9, 12, 3, 3]];
    for (let ti = 0; ti < tiers.length; ti++) {
      const [ins, yb, zh, th] = tiers[ti];
      const x0 = ox + (side < 0 ? -hw + ins : -hw);
      const x1 = ox + (side > 0 ? hw - ins : hw);
      bx(x0, oy + yb, oz - zh, x1, oy + yb + th - 1, oz + zh, ti % 2 === 0 ? HC.tile : HC.tileD);
      for (let x = x0 + 2; x <= x1 - 2; x += 3) bx(x, oy + yb + th - 1, oz - zh, x, oy + yb + th - 1, oz + zh, HC.tileL);
      if (ti === 0) { bx(x0, oy + yb, oz + zh, x1, oy + yb, oz + zh, HC.tileD); bx(x0, oy + yb, oz - zh, x1, oy + yb, oz - zh, HC.tileD); }
    }
    const rx0 = ox + (side < 0 ? -hw + 9 : -hw), rx1 = ox + (side > 0 ? hw - 9 : hw);
    bx(rx0, oy + 15, oz - 1, rx1, oy + 17, oz + 1, HC.tileD);
    bx(rx0, oy + 18, oz, rx1, oy + 18, oz, HC.tileL);
    const finX = side < 0 ? rx0 : rx1 - 2;
    bx(finX, oy + 16, oz - 2, finX + 2, oy + 21, oz + 2, HC.tileD);
    bx(finX, oy + 21, oz - 1, finX + 2, oy + 21, oz + 1, HC.stoneL);
    // Asymmetric breached roof hole letting firelight peek through
    if (side < 0) {
      w.box(ox + 6, oy + 3, oz - 10, ox + 16, oy + 15, oz + 2, null);
      for (const rz of [-8, -4, 0]) bx(ox + 5, oy + 3, oz + rz, ox + 16, oy + 4, oz + rz + 1, HC.char);
      bx(ox + 5, oy + 4, oz - 9, ox + 5, oy + 13, oz + 1, 0xc25414);
      bx(ox + 17, oy + 4, oz - 9, ox + 17, oy + 13, oz + 1, 0xc25414);
    } else {
      w.box(ox - 14, oy + 7, oz - 8, ox - 8, oy + 15, oz - 2, null);
      bx(ox - 15, oy + 7, oz - 7, ox - 7, oy + 8, oz - 3, HC.char);
      bx(ox - 15, oy + 8, oz - 7, ox - 15, oy + 14, oz - 3, 0xb85014);
    }
    const bX = ox + (side < 0 ? 5 : -9);
    bx(bX, oy - 11, oz + 13, bX + 5, oy - 1, oz + 13, HC.yel);
    bx(bX + 2, oy - 9, oz + 14, bX + 3, oy - 3, oz + 14, HC.ink);
    bx(bX, oy - 13, oz + 13, bX + 1, oy - 12, oz + 13, HC.yelD);
    bx(bX + 4, oy - 12, oz + 13, bX + 5, oy - 12, oz + 13, HC.yelD);
  }

  // 2) Outer Hall Wings & Breached Rear Walls
  for (const side of [-1, 1] as const) {
    const ox = cx(side * 9.5), oy = cy(0.55), oz = cz(-14.5);
    bx(ox - 21, oy, oz - 13, ox + 21, oy + 20, oz - 10, HC.earth);
    for (let y = 4; y < 20; y += 5) bx(ox - 21, oy + y, oz - 10, ox + 21, oy + y, oz - 10, HC.earthD);
    const h0 = ox + (side < 0 ? 4 : -13), h1 = ox + (side < 0 ? 13 : -4);
    w.box(h0, oy + 10, oz - 14, h1, oy + 18, oz - 9, null);
    bx(h0 - 1, oy + 9, oz - 13, h1 + 1, oy + 9, oz - 10, HC.char);
    bx(h0 - 1, oy + 10, oz - 12, h0 - 1, oy + 17, oz - 10, 0xa84814);
    bx(h1 + 1, oy + 10, oz - 12, h1 + 1, oy + 17, oz - 10, 0xa84814);
    bx(ox - 22, oy + 20, oz - 15, ox + 22, oy + 22, oz + 12, HC.woodD);
    bx(ox - 23, oy + 23, oz - 16, ox + 23, oy + 25, oz + 13, HC.tile);
    for (let x = -21; x <= 21; x += 3) bx(ox + x, oy + 25, oz - 16, ox + x, oy + 25, oz + 13, HC.tileL);
    bx(ox - 20, oy + 26, oz - 12, ox + 20, oy + 28, oz + 9, HC.tileD);
    bx(ox - 17, oy + 29, oz - 8, ox + 17, oy + 31, oz + 5, HC.tile);
    bx(ox - 15, oy + 32, oz - 2, ox + 15, oy + 33, oz + 2, HC.tileD);
  }

  // 3) Flanking West & East Cloister Roofs
  for (const side of [-1, 1] as const) {
    const ox = cx(side * 14.3), oy = cy(3.05), oz = cz(-5.8);
    bx(ox - 8, oy, oz - 30, ox + 8, oy + 2, oz + 30, HC.woodD);
    bx(ox - 10, oy + 3, oz - 31, ox + 10, oy + 5, oz + 31, HC.tile);
    for (let z = -29; z <= 29; z += 3) bx(ox - 10, oy + 5, oz + z, ox + 10, oy + 5, oz + z, HC.tileL);
    const hi0 = ox + (side < 0 ? -10 : -1), hi1 = ox + (side < 0 ? 1 : 10);
    bx(hi0, oy + 6, oz - 30, hi1, oy + 8, oz + 30, HC.tileD);
  }

  // 4) All 14 Standing Vermilion Columns (6 hall front + 8 flanking cloister — 0 extra draw calls in Phase 1!)
  const addCol = (wx: number, wz: number, yBase: number, topH: number) => {
    const x = cx(wx), z = cz(wz), yb = cy(yBase);
    bx(x - 2, yb, z - 2, x + 2, yb + 1, z + 2, HC.stoneD);
    bx(x - 1, yb + 2, z - 1, x + 1, yb + topH, z + 1, HC.red);
    bx(x - 1, yb + 2, z - 1, x + 1, yb + 4, z + 1, HC.redD);
    bx(x - 2, yb + topH + 1, z - 2, x + 2, yb + topH + 2, z + 2, HC.woodD);
  };
  for (const wx of [-10.6, -6.2, -2.5, 2.5, 6.2, 10.6]) addCol(wx, -13.0, 0.35, 21);
  for (const wz of [-9.2, -5.6, -2.4, 3.4]) {
    addCol(-13.6, wz, 0, 19);
    addCol( 13.6, wz, 0, 19);
  }

  const g = finishVox(w);
  g.name = 'templePhase1Static';
  return g;
}

/** Build a dramatic jagged pure-voxel vertical sky lightning bolt mesh (1 draw call, white-gold core + gold step halo). */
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
    // Horizontal voxel jag connector step between segments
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

    this.hallBase = buildPermanentHallBase();
    this.hallBase.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = false; });
    this.p1Static = buildPhase1StaticHall();
    this.bellGroup = buildGreatBronzeBell();
    this.rubbleGroup = buildPhase2RubbleCovers();
    this.rubbleGroup.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = false; });

    this.mainBolt = buildSkyBolt(0.0, -14.2, 23.0, 3.2, 0.52);
    this.bellBolt = buildSkyBolt(BELL_START.x, BELL_START.z, 21.0, 0.6, 0.34);
    this.cloisterBoltW = buildSkyBolt(-13.4, -5.8, 21.0, 2.2, 0.36);
    this.cloisterBoltE = buildSkyBolt(13.4, -5.8, 21.0, 2.2, 0.36);

    // Warm orange firelight leaking through the Phase-1 roof breach, surging in Phase 2 once the hall collapses!
    this.fireLeakLight = new THREE.PointLight(0xff7e1c, 2.4, 18, 1.4);
    this.fireLeakLight.position.set(0.0, 2.3, -16.6);
    // Transient lightning flash light (intensity = 0 at rest)
    this.boltLight = new THREE.PointLight(0xfff2b0, 0, 26, 1.2);
    this.boltLight.position.set(0.0, 6.5, -12.5);

    this.group.add(
      this.hallBase,
      this.p1Static,
      this.bellGroup, this.rubbleGroup,
      this.mainBolt, this.bellBolt, this.cloisterBoltW, this.cloisterBoltE,
      this.fireLeakLight, this.boltLight,
    );
    host.root.add(this.group);

    // Lightweight Phase-1 column collision solids (0 extra draw calls! Swapped to dynamic Blocks pieces ONLY during collapse!)
    for (const cx of [-10.6, -6.2, -2.5, 2.5, 6.2, 10.6]) {
      this.p1ColSolids.push(host.solids.add({ kind: 'cover', shape: 'box', x: cx, z: -13.0, hx: 0.42, hz: 0.42, maxY: 3.3, baseY: 0, slam: true }));
    }
    for (const cz of [-9.2, -5.6, -2.4, 3.4]) {
      this.p1ColSolids.push(host.solids.add({ kind: 'cover', shape: 'box', x: -13.6, z: cz, hx: 0.36, hz: 0.36, maxY: 3.0, baseY: 0, slam: true }));
      this.p1ColSolids.push(host.solids.add({ kind: 'cover', shape: 'box', x:  13.6, z: cz, hx: 0.36, hz: 0.36, maxY: 3.0, baseY: 0, slam: true }));
    }

    // Great Fallen Bronze Bell cover solid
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

  /** Swap the single merged Phase-1 hall mesh out for the modular dynamic roof/wing/column pieces right as lightning strikes! */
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

    for (const cx of [-10.6, -6.2, -2.5, 2.5, 6.2, 10.6]) {
      const p = this.host.blocks.addMass({ build: buildStandingColumn(42), x: cx, z: -13.0, y: 0.35, solid: null, sfx: 'wood' });
      if (p) this.hallPieces.push(p);
    }
    for (const cz of [-9.2, -5.6, -2.4, 3.4]) {
      const pw = this.host.blocks.addMass({ build: buildStandingColumn(38), x: -13.6, z: cz, y: 0, solid: null, sfx: 'wood' });
      if (pw) this.cloisterPiecesW.push(pw);
      const pe = this.host.blocks.addMass({ build: buildStandingColumn(38), x:  13.6, z: cz, y: 0, solid: null, sfx: 'wood' });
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

  /** Called during combat whenever a Thunder bolt lands near the Great Bronze Bell: rings loudly & shudders! */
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

  /** Trigger Stone Thunder's Phase-2 lightning temple-collapse setpiece! */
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

  /** Skip the Phase-2 cutscene cleanly: instantly collapse hall/cloisters, move bell, spawn Phase-2 covers, ensure hero safety! */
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
    this.fireLeakLight.intensity = 4.6;
    this.ensureHeroSafe();
    this.shiftActive = false;
    this.shifted = true;
    this.host.setHeroInv(0.75);
  }

  private clearWarns() {
    for (const t of this.warnTeles) t.dispose();
    this.warnTeles = [];
  }

  /** Show clear ground collapse warning strips along the north hall eaves & flanking cloisters before lightning strikes! */
  private showCollapseWarnings() {
    this.warnShown = true;
    const addStrip = (x: number, z: number, yaw: number, len: number, w: number) => {
      const t = new Tele({ k: 'rect', len, w }, { quiet: true });
      t.g.position.y = 0.04;
      t.set(x, z, yaw, 0.15, 0.75);
      this.warnTeles.push(t);
    };
    // North Main Hall collapse fall zone
    addStrip(-5.4, -13.2, 0, 4.4, 7.6);
    addStrip(5.4, -13.2, 0, 4.4, 7.6);
    // West & East Cloister inward topple strips
    addStrip(-13.4, -5.6, Math.PI * 0.5, 4.2, 7.8);
    addStrip(13.4, -5.6, -Math.PI * 0.5, 4.2, 7.8);
  }

  /** Great Sky Lightning Bolt strikes the Main Hall center roof ridge! */
  private fireMainLightning() {
    this.mainStruck = true;
    this.mainBolt.visible = true;
    this.boltLight.position.set(0.0, 6.2, -13.8);
    this.boltLight.intensity = 14.0;
    cue('thunder', 1.0);
    cue('boom', 0.9);
    cue('wallBreak', 0.9);
    shake(0.58 * TUNE.shake);
    const impact = V3(0.0, 4.6, -14.2);
    fxFlare(impact, 0xfff6b8, 5.2, 0.45);
    fxRing(V3(0.0, 0.15, -13.8), 0xffe478, 5.4, { life: 0.55, width: 0.34, fill: 0.08 } as never);
    fxRing(V3(0.0, 0.12, -13.8), 0xfff2b0, 3.8, { life: 0.44, width: 0.24, fill: 0.06 } as never);
    const burstN = Math.max(8, Math.round(effectLimit(18)));
    fxSparks(impact, 0xfff4b0, burstN + 10, 9.5, { life: 0.65 });
    this.host.blocks.debris.burst(impact, [HC.tile, HC.tileD, HC.char, HC.wood, 0xffe068], {
      n: burstN, big: 6, speed: 6.2, up: 4.8, spread: 1.8, size: 0.14, floor: 0,
    });
  }

  /** Split and collapse the Main Hall roof halves, rear breached walls, and front hall columns! */
  private dropMainHall() {
    this.hallDropped = true;
    this.activateDynamicPieces();
    this.clearWarns();
    cue('pillarFall', 1.0);
    cue('wallSlam', 0.95);
    shake(0.46 * TUNE.shake);

    // Launch roof halves & wing walls as massive tilting voxel rigid chunks crashing onto the courtyard!
    if (this.roofL && this.roofR && this.wingW && this.wingE) {
      this.fallChunks.push(
        { obj: this.roofL, vel: V3(-1.8, 0.8, 2.3), rotVel: V3(1.15, -0.25, 0.72), floorY: 0.35, done: false, scars: [-5.2, -10.6] },
        { obj: this.roofR, vel: V3(1.9, 0.85, 2.2), rotVel: V3(1.20, 0.25, -0.75), floorY: 0.35, done: false, scars: [5.4, -10.4] },
        { obj: this.wingW, vel: V3(-1.4, 0.2, 1.5), rotVel: V3(0.95, 0.15, 0.55), floorY: 0.10, done: false },
        { obj: this.wingE, vel: V3(1.4, 0.2, 1.5), rotVel: V3(0.95, -0.15, -0.55), floorY: 0.10, done: false },
      );
    }

    // Collapse the 6 tall front hall columns via the destruction system (blocks.collapse)!
    for (let i = 0; i < this.hallPieces.length; i++) {
      const p = this.hallPieces[i];
      if (p.state === 'idle') {
        const sx = i < 3 ? -0.55 : 0.55;
        this.host.blocks.collapse(p, { dir: [sx, 0.85], chunks: 5 });
      }
    }
    this.fireLeakLight.intensity = 4.6;
  }

  /** Secondary lightning bolt blasts the Great Bronze Bell: rings out & sends it rolling across the courtyard! */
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

  /** Drop West & East cloister roof eaves and topple cloister pillars sequentially inward in a domino cascade! */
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
    // Domino topple of west & east cloister pillars using blocks.topple (with crisp warning + real fall!)
    for (let i = 0; i < this.cloisterPiecesW.length; i++) {
      const pw = this.cloisterPiecesW[i];
      if (pw.state === 'idle') this.host.blocks.topple(pw, { dir: [1, 0.12], warn: 0.14 + i * 0.13, dmgFoe: 0, dmgHero: 0, then: 'shatter' });
    }
    for (let i = 0; i < this.cloisterPiecesE.length; i++) {
      const pe = this.cloisterPiecesE[i];
      if (pe.state === 'idle') this.host.blocks.topple(pe, { dir: [-1, 0.12], warn: 0.14 + i * 0.13, dmgFoe: 0, dmgHero: 0, then: 'shatter' });
    }
  }

  /** Lock in the 4 dark chunky Phase-2 fallen-beam/pillar covers + update collision & navmesh! */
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

  /** Guarantee hero never finishes Phase-2 shift inside any fallen beam cover or the rolled bronze bell! */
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
    // Ambient firelight flicker & floating embers leaking through the temple breach (subtle in P1, bold in P2!)
    this.leakT -= dt;
    if (this.leakT <= 0) {
      this.leakT = this.shifted ? 0.18 : 0.34;
      const baseI = this.shifted ? 4.4 : 2.3;
      this.fireLeakLight.intensity = baseI + Math.sin(performance.now() * 0.009) * 0.45;
      fxEmbers(V3((Math.random() - 0.5) * (this.shifted ? 14 : 3.2), this.shifted ? 0.6 : 2.4, -15.8), 0xff9218, this.shifted ? 3 : 1, {
        r: this.shifted ? 2.4 : 0.6, up: 1.5, life: 0.9,
      });
    }
    if (this.bellRingCd > 0) this.bellRingCd -= dt;
    if (this.bellShakeT > 0) {
      this.bellShakeT = Math.max(0, this.bellShakeT - dt);
      const j = Math.sin(this.bellShakeT * 52) * 0.055 * (this.bellShakeT / 0.45);
      this.bellGroup.position.x = this.bellRestingPos.x + j;
    }

    // Update falling monumental roof/wall voxel chunks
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

    // 1) Entry intro camera reveal (~2.20s, skippable after 0.25s)
    if (this.introActive) {
      this.introT += dt;
      if ((skipPressed && this.introT > 0.25) || this.introT >= this.introDur) {
        this.introActive = false;
      }
    }

    // 2) Phase-2 lightning temple collapse (~3.60s, skippable after 0.45s)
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

      // Main Sky Lightning Strike onto the roof ridge (0.46s -> 0.96s)
      if (!this.mainStruck && this.shiftT >= 0.46) this.fireMainLightning();
      if (this.mainStruck && this.shiftT < 0.96) {
        this.mainBolt.visible = Math.floor(this.shiftT * 24) % 2 === 0 || this.shiftT < 0.62;
        this.boltLight.intensity = Math.max(0, 14.0 * (1 - (this.shiftT - 0.46) / 0.50));
      } else if (this.mainStruck && this.mainBolt.visible) {
        this.mainBolt.visible = false;
        this.boltLight.intensity = 0;
      }

      // Main Hall roof splits & walls/columns crash down at t = 0.76s
      if (!this.hallDropped && this.shiftT >= 0.76) this.dropMainHall();

      // Secondary bolt hits the Great Bronze Bell at t = 1.08s -> rings & rolls to BELL_END (1.12s -> 2.18s)!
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

      // Flanking Cloisters collapse & pillars domino-topple inward at t = 1.24s
      if (!this.cloistersDropped && this.shiftT >= 1.24) this.dropCloisters();
      if (this.cloistersDropped && this.shiftT > 1.56) {
        this.cloisterBoltW.visible = false;
        this.cloisterBoltE.visible = false;
      }

      // Lock in permanent dark chunky fallen-beam rubble covers as the hall roof crashes down (t = 1.62s)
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

  /** Blended camera framing during intro reveal (teasing firelight behind standing hall) & Phase-2 collapse (revealing the burning wheatfields!). */
  camPose(normal: TempleCam): TempleCam | null {
    if (this.introActive) {
      const hp = this.host.heroPos();
      const shotBase = V3(hp.x - 1.2, 2.45, hp.z + 3.7);
      const shotLook = V3(-0.4, 2.2, -16.5);
      const shotFov = 54;
      const midBase = V3(hp.x * 0.4, 6.2, hp.z + 8.8);
      const midLook = V3(0.0, 1.2, -11.0);
      const midFov = 50;

      if (this.introT < 1.05) {
        const p = smooth(this.introT / 1.05);
        return {
          base: shotBase.clone().lerp(V3(hp.x - 0.7, 2.85, hp.z + 4.2), p),
          look: shotLook.clone().lerp(V3(0.0, 2.4, -15.5), p),
          fov: shotFov - 1.5 * p,
        };
      }
      if (this.introT < 1.55) {
        const p = smooth((this.introT - 1.05) / 0.50);
        return {
          base: V3(hp.x - 0.7, 2.85, hp.z + 4.2).lerp(midBase, p),
          look: V3(0.0, 2.4, -15.5).lerp(midLook, p),
          fov: (shotFov - 1.5) + (midFov - (shotFov - 1.5)) * p,
        };
      }
      const p = smooth((this.introT - 1.55) / (this.introDur - 1.55));
      return {
        base: midBase.clone().lerp(normal.base, p),
        look: midLook.clone().lerp(normal.look, p),
        fov: midFov + (normal.fov - midFov) * p,
      };
    }

    if (this.shiftActive) {
      // Phase A: wide dramatic shot of the whole standing temple hall & cloisters as lightning strikes!
      const strikeBase = V3(0.0, 13.6, 15.6);
      const strikeLook = V3(0.0, 2.0, -13.5);
      const strikeFov = 52;
      // Phase B: lower, grander reveal framing the smoking ruins & ENTIRE blazing wheatfield valley stretching to the dusk horizon!
      const revealBase = V3(0.0, 9.2, 13.8);
      const revealLook = V3(0.0, 0.2, -26.0);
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
      // Half-beat payoff hold (2.45s -> 3.12s) showcasing the open smoking temple & burning wheatfield sea!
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
