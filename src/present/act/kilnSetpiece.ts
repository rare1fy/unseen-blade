// 北二首领场 · 百草丹炉台 · 殷毒（nr2_boss_kiln / nr2_kiln）首领场动态演出与大丹炉崩裂系统：
//   1. 大：场北中立一座三层楼高（~7.0m）青铜大丹炉——三只兽爪青铜足、横平竖直阶梯叠出的圆腹、正面大块凹凸兽面纹、双立耳与镂空炉盖，炉口燃起真像素碧绿丹火 Blaze（palette:'venom'）；
//   2. 远：高台悬于深谷药坞之上，一阶段浓雾笼罩（原生 FogExp2，无半透明雾面片），只见近崖与雾中幽绿窑火点；
//   3. 变：殷毒转二阶段（65% 血碎毒鼎破障，与 30% 血灭灯反转 lightsOut.ts 完全错开）触发约 3.85 秒转场演出：
//      - 炉腹裂开碧绿光缝 → 炉盖与三大块兽面炉壁炸飞翻滚，地面亮预警圈后砸落外环成为掩体；
//      - 气浪方环层层推散浓雾，整条药谷第一次看清（谷底药窑火点、阶梯晒药架、对面崖上栈道与吊药篓、清朗夜空）；
//      - 残炉裂口倾泻碧绿药浆，中央 `,` 石板先亮先抖、被顶起再翻滚沉入毒池，二阶段化作「绕着中央毒池的一圈环形场」，半截残炉立于池中继续燃碧火。
import * as THREE from 'three';
import { V3, scene } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { toon } from '../look/toon';
import { MAP_CELL } from '../asm/roomMaps';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import { KILN_FURNACE_POS } from '../asm/north/nr2_kiln_vista';
import { Blaze } from './title';
import type { Rect } from '../asm/types';
import type { Blocks, Piece } from './blocks';
import type { Solids, Solid } from './solids';
import { fxChips, fxEmbers, fxFlare, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { TUNE } from './tune';
import { effectLimit } from '../look/quality';

const F_VOX = 0.14; // 14cm monumental bronze furnace voxel (2x scene voxel: bold crisp tripod legs, stepped round belly, Taotie relief)
const FURNACE_X = KILN_FURNACE_POS[0];
const FURNACE_Z = KILN_FURNACE_POS[1];

// Smoked antique patina bronze palette (bright bronze ridges & verdigris steps pop 1-2 stops above dark bluestone floor!)
const BR = {
  deep:     0x151c1a, // deep recessed shadow / beast eye sockets / furnace hollow
  dark:     0x232f2b, // smoked dark bronze underside
  body:     0x32423c, // primary smoked patina bronze cauldron wall
  verdigris:0x547866, // oxidized verdigris patina stepped bands
  verdigL:  0x729c84, // bright verdigris highlight ridges
  relief:   0x9c8652, // burnished antique gold-bronze Taotie brow / scroll / ear rim
  reliefHi: 0xc2a868, // bright burnished bronze crest catching moonlight
  stoneD:   0x212932, // dark bluestone dais foundation
  stone:    0x333f4c, // stepped dais bluestone
  stoneL:   0x4c5c6e, // dais bevel rim
  venomD:   0x057248, // deep emerald-jade elixir
  venom:    0x0ed486, // pure jewel emerald-jade elixir (calibrated post-ACES ~145° 碧绿)
  venomHi:  0x5effbe, // luminous emerald-jade core
};

const SLAB_SPLASH = [0x0ab472, 0x1ee694, 0x74ffc8];
const BRONZE_CHIPS = [BR.relief, BR.verdigris, BR.body, BR.venom];

export interface KilnHost {
  root: THREE.Object3D;
  sp: ShapePlan;
  grid: FloorGrid;
  solids: Solids;
  blocks: Blocks;
  refreshNav: () => void;
  heroPos: () => THREE.Vector3;
  placeHeroSafe: (x: number, z: number) => void;
  ensureFoesSafe: () => void;
  bossPos: () => THREE.Vector3 | null;
  setHeroInv: (s: number) => void;
}

export interface KilnCam {
  base: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

interface DebrisChunk {
  group: THREE.Group;
  warnMesh: THREE.Mesh;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  launchT: number;
  landT: number;
  arcH: number;
  spinAxis: THREE.Vector3;
  endRotY: number;
  hx: number;
  hz: number;
  height: number;
  launched: boolean;
  landed: boolean;
}

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

function finishVox(w: VoxWorld, glowStrength = 1.35, castShadow = true): THREE.Group {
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

/** Draw an axis-aligned stepped circular disk of voxels at level y (strictly horizontal/vertical blocks, zero diagonal staircases!). */
function voxDisc(
  w: VoxWorld,
  y0: number, y1: number,
  rx: number, rz: number,
  col: number,
  opts: { innerR?: number; glow?: number; rimCol?: number } = {},
) {
  const in2 = opts.innerR != null ? opts.innerR * opts.innerR : -1;
  const rx2 = Math.max(1, rx * rx), rz2 = Math.max(1, rz * rz);
  for (let x = -rx; x <= rx; x++) {
    for (let z = -rz; z <= rz; z++) {
      const d = (x * x) / rx2 + (z * z) / rz2;
      if (d > 1.04) continue;
      if (in2 > 0 && x * x + z * z < in2) continue;
      const isEdge = d > 0.78;
      const c = isEdge && opts.rimCol != null ? opts.rimCol : col;
      for (let y = y0; y <= y1; y++) w.set(x, y, z, c, opts.glow ?? 0);
    }
  }
}

/** Build the permanent lower half of the 3-Story Bronze Alchemy Furnace:
 *  deep bluestone plinth + 3 splayed beast-claw bronze tripod legs + lower stepped cauldron bowl (stands inside the Phase-2 poison pool!). */
function buildFurnaceBase(): THREE.Group {
  const w = new VoxWorld(F_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };

  // 1) Deep stepped bluestone altar plinth (y = -10..1 => rooted down to -1.4m below pool surface, NEVER floats!)
  voxDisc(w, -10, -2, 16, 16, BR.stoneD);
  voxDisc(w, -1, 0, 16, 16, BR.stone, { rimCol: BR.stoneL });
  voxDisc(w, 1, 2, 14, 14, BR.stoneD, { rimCol: BR.stoneL });

  // 2) THREE MASSIVE SPLAYED TRIPOD LEGS (三足: SW, SE, N — unmistakable silhouette from 35° top-down AND intro!)
  const legs: ReadonlyArray<readonly [number, number]> = [
    [-9, 8],  // Front-Left (SW)
    [ 9, 8],  // Front-Right (SE)
    [ 0, -10], // Back-Center (N)
  ];
  for (const [lx, lz] of legs) {
    // Broad beast-claw bronze foot gripping the dais (y = 2..5)
    bx(lx - 4, 2, lz - 4, lx + 4, 4, lz + 4, BR.dark);
    bx(lx - 3, 5, lz - 3, lx + 3, 6, lz + 3, BR.body);
    // Bright bronze toe claws facing outward
    const sx = Math.sign(lx), sz = Math.sign(lz);
    bx(lx + sx * 3 - 1, 2, lz + sz * 3 - 1, lx + sx * 4 + 1, 4, lz + sz * 4 + 1, BR.relief);
    // Heavy tapering tripod column rising into the cauldron belly (y = 6..15)
    bx(lx - 3, 6, lz - 3, lx + 3, 15, lz + 3, BR.body);
    bx(lx - 2, 7, lz - 2, lx + 2, 14, lz + 2, BR.verdigris);
    // Sculpted burnished bronze beast-knee mask (兽膝纹) on outer face of each leg
    bx(lx + sx * 2 - 1, 9, lz + sz * 2 - 1, lx + sx * 3 + 1, 13, lz + sz * 3 + 1, BR.relief);
    bx(lx + sx * 3, 10, lz + sz * 3, lx + sx * 3, 12, lz + sz * 3, BR.reliefHi);
  }

  // Central under-furnace fire grate shadow beneath the belly (so space between the 3 tripod legs reads clearly!)
  voxDisc(w, 3, 4, 5, 5, BR.deep);
  voxDisc(w, 5, 5, 3, 3, BR.venomD, { glow: 0.7 });

  // 3) Lower stepped rounded cauldron bowl (圆腹下半, y = 11..18)
  voxDisc(w, 11, 12, 10, 10, BR.dark, { rimCol: BR.body });
  voxDisc(w, 13, 14, 13, 13, BR.body, { rimCol: BR.verdigris });
  voxDisc(w, 15, 16, 15, 15, BR.body, { innerR: 11, rimCol: BR.relief });
  // Bold cast-bronze lower waist molding ring + jagged fracture teeth along top (y = 17..19)
  voxDisc(w, 17, 17, 15, 15, BR.body, { innerR: 11, rimCol: BR.verdigL });
  // Broken irregular stepped fracture crests (hidden inside furnaceUpper in Phase 1; dramatic broken cauldron rim in Phase 2!)
  bx(-14, 18, -8, -11, 21, 6, BR.body);
  bx(-14, 21, -6, -12, 22, 4, BR.relief);
  bx(11, 18, -6, 14, 20, 7, BR.body);
  bx(12, 20, -4, 14, 21, 5, BR.relief);
  bx(-7, 18, -14, 8, 22, -11, BR.body);
  bx(-5, 22, -14, 6, 23, -12, BR.verdigL);

  const g = finishVox(w, 1.35, true);
  g.position.set(FURNACE_X, 0, FURNACE_Z);
  g.name = 'kilnFurnaceBase';
  return g;
}

/** Build the Phase-2 glowing shattered hearth & 4 cascading emerald poison spouts pouring from the broken furnace base into the pool! */
function buildFurnaceRemnantGlow(): THREE.Group {
  const w = new VoxWorld(F_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 1) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };

  // Boiling emerald elixir cauldron pool inside the broken lower bowl (y = 15..17)
  voxDisc(w, 15, 16, 11, 11, BR.venom, { glow: 1, rimCol: BR.venomD });
  voxDisc(w, 17, 17, 8, 8, BR.venomHi, { glow: 1, rimCol: BR.venom });

  // 4 cascading emerald poison waterfalls pouring straight out of the shattered bowl down into the central poison pool!
  // South primary breach spout (faces camera!)
  bx(-4, 14, 11, 4, 17, 16, BR.venom, 1);
  bx(-2, 15, 13, 2, 17, 16, BR.venomHi, 1);
  bx(-3, -4, 15, 3, 15, 17, BR.venom, 1);
  bx(-1, -4, 16, 1, 14, 17, BR.venomHi, 1);
  // Splash foam mound at pool surface
  bx(-5, -4, 14, 5, -2, 19, BR.venomHi, 1);

  // West spout
  bx(-16, 14, -2, -11, 17, 3, BR.venom, 1);
  bx(-17, -4, -2, -15, 15, 2, BR.venom, 1);
  bx(-17, -4, -1, -16, 13, 1, BR.venomHi, 1);
  bx(-19, -4, -4, -14, -2, 4, BR.venomHi, 1);

  // East spout
  bx(11, 14, -3, 16, 17, 2, BR.venom, 1);
  bx(15, -4, -2, 17, 15, 2, BR.venom, 1);
  bx(16, -4, -1, 17, 13, 1, BR.venomHi, 1);
  bx(14, -4, -4, 19, -2, 4, BR.venomHi, 1);

  // Jagged glowing emerald fracture rim accents
  bx(-10, 17, 10, -5, 18, 12, BR.venomHi, 1);
  bx(5, 17, 10, 10, 18, 12, BR.venomHi, 1);

  const g = finishVox(w, 1.55, false);
  g.position.set(FURNACE_X, 0, FURNACE_Z);
  g.visible = false;
  g.name = 'kilnFurnaceRemnantGlow';
  return g;
}

/** Build the monumental upper 2/3 of the 3-Story Bronze Alchemy Furnace (y = 17..50 => 2.38..7.0m):
 *  stepped circular belly + sculptural Taotie beast face relief + twin dragon-ear handles + openwork furnace lid! */
function buildFurnaceUpper(): THREE.Group {
  const w = new VoxWorld(F_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };

  // 1) Stepped spherical cauldron belly (y = 17..34, max diameter = 32 * 0.14 = 4.48m!)
  voxDisc(w, 17, 19, 15, 15, BR.body, { innerR: 11, rimCol: BR.verdigris });
  voxDisc(w, 20, 27, 16, 16, BR.body, { innerR: 12, rimCol: BR.body });
  voxDisc(w, 28, 31, 15, 15, BR.body, { innerR: 11, rimCol: BR.verdigris });
  voxDisc(w, 32, 34, 13, 13, BR.dark, { innerR: 9, rimCol: BR.relief });

  // Horizontal bronze cast molding bands encircling the belly (bright antique bronze + verdigris so silhouette reads clearly!)
  voxDisc(w, 19, 19, 16, 16, BR.relief, { innerR: 14 });
  voxDisc(w, 30, 31, 16, 16, BR.relief, { innerR: 13, rimCol: BR.reliefHi });

  // 2) MONUMENTAL TAOTIE BEAST-FACE RELIEF (兽面纹) on South Face (+Z, directly facing combat & intro cameras!)
  // Sculpted proud at z = 15..18, x = -11..+11, y = 20..30
  // Dark recessed mask ground
  bx(-10, 20, 15, 10, 29, 16, BR.dark);
  // Tall raised central nose bridge (鼻梁)
  bx(-2, 21, 16, 2, 29, 18, BR.relief);
  bx(-1, 22, 18, 1, 29, 18, BR.reliefHi);
  // Fierce arched bronze brow ridges (眉弓)
  bx(-10, 27, 16, -3, 29, 18, BR.relief);
  bx(  3, 27, 16, 10, 29, 18, BR.relief);
  bx(-11, 28, 16, -4, 29, 18, BR.reliefHi);
  bx(  4, 28, 16, 11, 29, 18, BR.reliefHi);
  // Twin recessed square beast eyes glowing emerald-jade!
  bx(-8, 24, 16, -4, 26, 17, BR.deep);
  bx( 4, 24, 16,  8, 26, 17, BR.deep);
  bx(-7, 24, 17, -5, 26, 17, BR.venom, 1);
  bx( 5, 24, 17,  7, 26, 17, BR.venom, 1);
  bx(-6, 25, 17, -6, 25, 17, BR.venomHi, 1);
  bx( 6, 25, 17,  6, 25, 17, BR.venomHi, 1);
  // Orthogonal cloud-scroll cheek flanges (云雷纹 — pure horizontal/vertical C-bars!)
  for (const s of [-1, 1]) {
    bx(s * 9, 21, 15, s * 11, 26, 17, BR.verdigL);
    bx(s * 6, 21, 16, s * 9, 22, 17, BR.relief);
    // Lower jaw fangs
    bx(s * 5, 19, 16, s * 7, 21, 18, BR.reliefHi);
  }
  bx(-4, 20, 16, 4, 21, 17, BR.deep); // beast mouth slit
  bx(-3, 20, 16, 3, 20, 17, BR.venom, 1); // glowing furnace fire peeking through Taotie mouth!

  // Secondary vertical bronze ribs on West & East belly flanks (read cleanly in top-down 35°!)
  for (const s of [-1, 1]) {
    bx(s * 16, 20, -4, s * 17, 29, 4, BR.verdigris);
    bx(s * 16, 22, -2, s * 18, 27, 2, BR.relief);
    bx(s * 17, 24, -1, s * 18, 25, 1, BR.venom, 1);
  }

  // 3) TWIN TOWERING PIERCED BRONZE DRAGON-EAR HANDLES (双立耳, y = 31..46)
  for (const s of [-1, 1]) {
    const ex = s * 15;
    // Lower ear mount bracket
    bx(ex - 2, 31, -3, ex + 2, 34, 3, BR.body);
    bx(ex - 2, 31, -3, ex + 2, 32, 3, BR.relief);
    // Twin vertical uprights framing an open pierced rectangular window!
    bx(ex - 2, 34, -4, ex + 2, 45, -2, BR.body);
    bx(ex - 2, 34,  2, ex + 2, 45,  4, BR.body);
    // Bright outer bronze edge & top arched bar
    bx(ex + s * 2, 34, -4, ex + s * 2, 45, -2, BR.relief);
    bx(ex + s * 2, 34,  2, ex + s * 2, 45,  4, BR.relief);
    bx(ex - 2, 44, -4, ex + 2, 46, 4, BR.relief);
    bx(ex - 1, 46, -3, ex + 1, 47, 3, BR.reliefHi);
  }

  // 4) Flared Furnace Neck, Rim & Openwork Emerald-Glowing Vent Collar (炉颈与镂空炉口, y = 35..44)
  voxDisc(w, 35, 37, 11, 11, BR.dark, { innerR: 8, rimCol: BR.body });
  voxDisc(w, 38, 40, 14, 14, BR.body, { innerR: 9, rimCol: BR.relief });
  voxDisc(w, 41, 41, 14, 14, BR.reliefHi, { innerR: 10 });
  // Glowing emerald furnace throat bed inside the mouth (y = 39..41)
  voxDisc(w, 39, 40, 9, 9, BR.venom, { glow: 1, rimCol: BR.venomD });
  voxDisc(w, 41, 41, 6, 6, BR.venomHi, { glow: 1 });

  // Openwork tiered bronze crown pillars & floating-free pierced cap ring (y = 42..49) so emerald Blaze flames roar right out!
  for (const [px, pz] of [[-8, -8], [8, -8], [-8, 8], [8, 8], [0, -10], [0, 10], [-10, 0], [10, 0]] as const) {
    bx(px - 1, 42, pz - 1, px + 1, 46, pz + 1, BR.body);
    bx(px - 1, 45, pz - 1, px + 1, 46, pz + 1, BR.relief);
  }
  voxDisc(w, 47, 48, 11, 11, BR.body, { innerR: 7, rimCol: BR.relief });
  voxDisc(w, 49, 50, 9, 9, BR.verdigL, { innerR: 6, rimCol: BR.reliefHi });

  const g = finishVox(w, 1.45, true);
  g.position.set(FURNACE_X, 0, FURNACE_Z);
  g.name = 'kilnFurnaceUpper';
  return g;
}

/** Build the Phase-2 fracture crack-flare overlay on the furnace belly (flashes brightly right before explosion!). */
function buildBlastCracks(): THREE.Group {
  const w = new VoxWorld(F_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, 1);
  };
  // Bright orthogonal emerald energy fissure lines ringing the belly at y = 17..31
  bx(-17, 18, -16, 17, 19, 17, BR.venomHi);
  bx(-1, 18, 16, 1, 33, 18, BR.venomHi);
  bx(-11, 18, 13, -9, 29, 17, BR.venom);
  bx(9, 18, 13, 11, 29, 17, BR.venom);
  bx(-18, 18, -2, -15, 31, 2, BR.venomHi);
  bx(15, 18, -2, 18, 31, 2, BR.venomHi);
  const g = finishVox(w, 2.2, false);
  g.position.set(FURNACE_X, 0, FURNACE_Z);
  g.visible = false;
  g.name = 'kilnBlastCracks';
  return g;
}

/** Build one of the 4 fallen bronze furnace wreckage chunks (0=lid, 1/2=taotie wall slabs, 3=dragon-ear rim). */
function buildWreckChunk(variant: number): THREE.Group {
  const w = new VoxWorld(F_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  if (variant === 0) {
    // Giant tumbled openwork bronze furnace lid (unmistakable landmark debris on the west ring!)
    voxDisc(w, 0, 2, 9, 9, BR.body, { innerR: 4, rimCol: BR.relief });
    voxDisc(w, 3, 5, 7, 7, BR.verdigris, { innerR: 3, rimCol: BR.reliefHi });
    voxDisc(w, 6, 7, 4, 4, BR.relief, { rimCol: BR.reliefHi });
    bx(-3, 0, 7, 3, 2, 9, BR.venom, 1);
  } else if (variant === 1 || variant === 2) {
    // Curved Taotie belly wall slab lying on its side with glowing fractured bronze rim
    bx(-8, 0, -5, 8, 5, 5, BR.body);
    bx(-7, 6, -4, 7, 7, 4, BR.verdigL);
    bx(-6, 7, -2, 6, 8, 2, BR.reliefHi);
    bx(-8, 1, 5, 8, 4, 6, BR.relief);
    bx(-4, 2, 6, 4, 4, 6, BR.venom, 1);
    bx(-8, 0, -6, 8, 2, -5, BR.venom, 1);
  } else {
    // Snapped dragon-ear handle + flared rim chunk
    bx(-6, 0, -5, 6, 4, 5, BR.body);
    bx(-5, 5, -4, 5, 6, 4, BR.relief);
    bx(-4, 6, -4, -2, 11, 4, BR.body);
    bx(2, 6, -4, 4, 11, 4, BR.body);
    bx(-4, 11, -4, 4, 12, 4, BR.reliefHi);
    bx(-6, 0, 5, 6, 2, 6, BR.venom, 1);
  }
  const g = finishVox(w, 1.45, true);
  g.visible = false;
  g.name = `kilnWreck_${variant}`;
  return g;
}

/** Build ONE merged Phase-1 static bluestone floor covering the collapsible central basin (1 draw call, seamlessly matched to nr2KilnFloor!). */
function buildStaticBasinCover(rects: Rect[]): THREE.Mesh | null {
  if (!rects.length) return null;
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], idx: number[] = [];
  const cMain = new THREE.Color(0x39434e);
  const cAlt = new THREE.Color(0x3e4955);
  const cSeam = new THREE.Color(0x283039);

  const pushQuad = (
    p0: [number, number, number], p1: [number, number, number],
    p2: [number, number, number], p3: [number, number, number],
    c: THREE.Color,
  ) => {
    const base = pos.length / 3;
    for (const p of [p0, p1, p2, p3]) { pos.push(p[0], p[1], p[2]); nrm.push(0, 1, 0); col.push(c.r, c.g, c.b); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  const yTop = 0.004;
  for (const r of rects) {
    const nx = Math.max(1, Math.round((r.x1 - r.x0) / MAP_CELL));
    const nz = Math.max(1, Math.round((r.z1 - r.z0) / MAP_CELL));
    const dx = (r.x1 - r.x0) / nx, dz = (r.z1 - r.z0) / nz;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x0 = r.x0 + i * dx, x1 = x0 + dx, z0 = r.z0 + j * dz, z1 = z0 + dz;
        const rim = 0.045;
        pushQuad([x0, yTop - 0.002, z1], [x1, yTop - 0.002, z1], [x1, yTop - 0.002, z0], [x0, yTop - 0.002, z0], cSeam);
        const fill = (((i * 3 + j * 5) & 3) === 0) ? cAlt : cMain;
        pushQuad([x0 + rim, yTop, z1 - rim], [x1 - rim, yTop, z1 - rim], [x1 - rim, yTop, z0 + rim], [x0 + rim, yTop, z0 + rim], fill);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, toon(0xffffff, { vertexColors: true, rim: 0.25, self: 0.04 }));
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.userData.noBatch = true;
  mesh.name = 'kilnFloorStatic';
  return mesh;
}

/** Build ONE merged pure-voxel churning emerald-jade poison pool surface (碧绿, post-ACES calibrated ~145°!) that rises up during Phase 2 shift. */
function buildRisingElixirPool(rects: Rect[]): { group: THREE.Group; pulseMat: THREE.MeshBasicMaterial } {
  const g = new THREE.Group();
  g.name = 'kilnElixirPool';
  if (!rects.length) {
    return { group: g, pulseMat: new THREE.MeshBasicMaterial({ color: 0x26ec72 }) };
  }
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const pPos: number[] = [], pCol: number[] = [], pIdx: number[] = [];
  // Calibrated post-ACES pure emerald-jade bands (碧绿, ~145° HSV after ACES: zero yellow-green dirt, zero cyan wash!)
  const cDeep = new THREE.Color(0x045e3e);
  const cMid  = new THREE.Color(0x09a86c);
  const cBright = new THREE.Color(0x18dc90);
  const cCore = new THREE.Color(0x66ffc4);

  const pushQ = (
    arrP: number[], arrC: number[], arrI: number[],
    x0: number, z0: number, x1: number, z1: number, y: number, c: THREE.Color,
  ) => {
    const b = arrP.length / 3;
    arrP.push(x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0);
    for (let k = 0; k < 4; k++) arrC.push(c.r, c.g, c.b);
    arrI.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };

  // Subdivide each collapsible basin rect into crisp orthogonal 0.49m voxel tiles (1 static base mesh + 1 pulsing foam/vein mesh!)
  const step = 0.49;
  for (const r of rects) {
    const nx = Math.max(1, Math.round((r.x1 - r.x0) / step));
    const nz = Math.max(1, Math.round((r.z1 - r.z0) / step));
    const dx = (r.x1 - r.x0) / nx, dz = (r.z1 - r.z0) / nz;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x0 = r.x0 + i * dx, x1 = x0 + dx, z0 = r.z0 + j * dz, z1 = z0 + dz;
        const cx = (x0 + x1) * 0.5, cz = (z0 + z1) * 0.5;
        const dist = Math.hypot(cx - FURNACE_X, cz - FURNACE_Z);
        const h = Math.abs(Math.sin(Math.floor(cx * 2) * 12.989 + Math.floor(cz * 2) * 78.233) * 43758.5) % 1;
        // Concentric stepped emerald flow radiating out from the shattered furnace + organic swirling bands!
        const band = ((Math.floor(dist * 1.15) + Math.floor((cx + cz) * 0.25)) & 3);
        const baseC = dist < 3.8 ? cBright : (band === 0 ? cDeep : band === 3 ? cBright : cMid);
        pushQ(pos, col, idx, x0, z0, x1, z1, 0, baseC);
        // Glowing jade foam veins & bubbles on upper pulse layer
        if (dist < 4.4 || (band === 3 && h > 0.42) || h > 0.84) {
          const inset = 0.08;
          pushQ(pPos, pCol, pIdx, x0 + inset, z0 + inset, x1 - inset, z1 - inset, 0.025, dist < 3.6 || h > 0.86 ? cCore : cBright);
        }
      }
    }
  }

  const baseGeo = new THREE.BufferGeometry();
  baseGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  baseGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  baseGeo.setIndex(idx);
  const baseMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, toneMapped: true, side: THREE.DoubleSide });
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.userData.noBatch = true;
  baseMesh.renderOrder = 4;
  g.add(baseMesh);

  const pulseGeo = new THREE.BufferGeometry();
  pulseGeo.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3));
  pulseGeo.setAttribute('color', new THREE.Float32BufferAttribute(pCol, 3));
  pulseGeo.setIndex(pIdx);
  const pulseMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, transparent: true, opacity: 0.92, depthWrite: false, toneMapped: true, side: THREE.DoubleSide });
  const pulseMesh = new THREE.Mesh(pulseGeo, pulseMat);
  pulseMesh.userData.noBatch = true;
  pulseMesh.renderOrder = 5;
  g.add(pulseMesh);

  g.position.y = -0.92;
  g.visible = false;
  return { group: g, pulseMat };
}

/** Build Phase-2 asymmetric spilled emerald elixir patches & shattered stone rim kerb (NO repetitive grid of little green squares!). */
function buildPhase2RimSplatter(rects: Rect[]): THREE.Group {
  let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
  for (const r of rects) {
    bx0 = Math.min(bx0, r.x0); bx1 = Math.max(bx1, r.x1);
    bz0 = Math.min(bz0, r.z0); bz1 = Math.max(bz1, r.z1);
  }
  const w = new VoxWorld(0.14, true);
  const cx = (m: number) => Math.round(m / 0.14);
  const cz = (m: number) => Math.round(m / 0.14);
  const X0 = cx(bx0), X1 = cx(bx1), Z0 = cz(bz0), Z1 = cz(bz1);

  // Continuous dark-slate broken rim curb framing the central poison basin (2 voxels thick, organic broken height)
  w.box(X0 - 1, -1, Z1, X1 + 1, 0, Z1 + 1, BR.stoneD);
  w.box(X0 - 1, -1, Z0 - 1, X1 + 1, 0, Z0, BR.stoneD);
  w.box(X0 - 1, -1, Z0, X0, 0, Z1, BR.stoneD);
  w.box(X1, -1, Z0, X1 + 1, 0, Z1, BR.stoneD);

  // Organic stepped asymmetric emerald spill puddles overflowing onto the bluestone ring (multi-lobe, NOT neat bars!)
  const spillLobes: ReadonlyArray<readonly [number, number, number, number]> = [
    [cx(FURNACE_X) - 9, Z1 + 1, cx(FURNACE_X) + 5, Z1 + 5],
    [cx(FURNACE_X) - 4, Z1 + 5, cx(FURNACE_X) + 3, Z1 + 8],
    [cx(FURNACE_X) - 31, Z1 + 1, cx(FURNACE_X) - 21, Z1 + 4],
    [cx(FURNACE_X) - 28, Z1 + 4, cx(FURNACE_X) - 23, Z1 + 6],
    [cx(FURNACE_X) + 21, Z1 + 1, cx(FURNACE_X) + 31, Z1 + 5],
    [cx(FURNACE_X) + 24, Z1 + 5, cx(FURNACE_X) + 28, Z1 + 7],
    [X0 - 5, cz(FURNACE_Z) + 6, X0 - 1, cz(FURNACE_Z) + 17],
    [X0 - 7, cz(FURNACE_Z) + 9, X0 - 5, cz(FURNACE_Z) + 14],
    [X1 + 1, cz(FURNACE_Z) - 4, X1 + 5, cz(FURNACE_Z) + 10],
    [X1 + 5, cz(FURNACE_Z) + 1, X1 + 8, cz(FURNACE_Z) + 6],
    [cx(FURNACE_X) - 6, Z0 - 5, cx(FURNACE_X) + 8, Z0 - 1],
  ];
  for (const [sx0, sz0, sx1, sz1] of spillLobes) {
    w.box(sx0, 0, sz0, sx1, 0, sz1, BR.venomD, 0.78);
    if (sx1 - sx0 >= 4 && sz1 - sz0 >= 3) {
      w.box(sx0 + 1, 0, sz0 + 1, sx1 - 1, 0, sz1 - 1, BR.venom, 1);
    }
  }

  const g = finishVox(w, 1.30, false);
  g.visible = false;
  g.name = 'kilnPhase2Rim';
  return g;
}

/** Build a flat orthogonal square shockwave ring for the fog-clearing blast! */
function buildSquareWaveRing(colHex: number): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  const o = 1, i = 0.84;
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    -o, 0, -o,  o, 0, -o,  o, 0,  o, -o, 0,  o,
    -i, 0, -i,  i, 0, -i,  i, 0,  i, -i, 0,  i,
  ]), 3));
  geo.setIndex([0, 5, 1, 0, 4, 5, 1, 6, 2, 1, 5, 6, 2, 7, 3, 2, 6, 7, 3, 4, 0, 3, 7, 4]);
  const mat = new THREE.MeshBasicMaterial({
    color: colHex,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.visible = false;
  m.renderOrder = 6;
  m.userData.noBatch = true;
  return m;
}

function buildImpactWarnCircle(r: number): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  const o = r, i = r - 0.18;
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    -o, 0, -o,  o, 0, -o,  o, 0,  o, -o, 0,  o,
    -i, 0, -i,  i, 0, -i,  i, 0,  i, -i, 0,  i,
  ]), 3));
  geo.setIndex([0, 5, 1, 0, 4, 5, 1, 6, 2, 1, 5, 6, 2, 7, 3, 2, 6, 7, 3, 4, 0, 3, 7, 4]);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x52ff90,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.visible = false;
  m.renderOrder = 5;
  m.userData.noBatch = true;
  return m;
}

export class KilnSetpiece {
  private group = new THREE.Group();
  private furnaceBase: THREE.Group;
  private furnaceUpper: THREE.Group;
  private remnantGlow: THREE.Group;
  private blastCracks: THREE.Group;
  private staticFloor: THREE.Mesh | null = null;
  private elixirPool: THREE.Group;
  private elixirPulseMat: THREE.MeshBasicMaterial;
  private rimSplatter: THREE.Group;
  private furnaceFireP1: Blaze;
  private furnaceFireP2: Blaze;
  private furnaceLight: THREE.PointLight;
  private poolLightS: THREE.PointLight;
  private shockRings: THREE.Mesh[] = [];
  private chunks: DebrisChunk[] = [];
  private furnaceSolid: Solid | null = null;
  private wreckSolids: Solid[] = [];
  private slabPieces: Piece[] = [];

  private introT = 0;
  private readonly introDur = 2.40;
  private _introActive = true;

  private shiftT = 0;
  private readonly shiftDur = 3.85;
  private _shiftActive = false;
  private _shifted = false;
  private blastDone = false;
  private sinkStarted = false;
  private fogCleared = false;
  private timeAcc = 0;

  // Saved Phase-1 fog values for smooth blast clearing
  private fogP1Density = 0.0175;
  private fogP1Col = new THREE.Color(0x162e26);
  private fogP2Col = new THREE.Color(0x0c192a);
  private bgP1Col = new THREE.Color(0x0e1c18);
  private bgP2Col = new THREE.Color(0x07101f);

  constructor(private host: KilnHost, playIntro = true) {
    this._introActive = playIntro;
    this.group.name = 'kilnSetpiece';
    host.root.add(this.group);

    // 1) Great 3-Story Bronze Alchemy Furnace (base + upper + Phase-2 glowing remnant)
    this.furnaceBase = buildFurnaceBase();
    this.furnaceUpper = buildFurnaceUpper();
    this.remnantGlow = buildFurnaceRemnantGlow();
    this.blastCracks = buildBlastCracks();
    this.group.add(this.furnaceBase, this.furnaceUpper, this.remnantGlow, this.blastCracks);

    // Register solid collision for the furnace base (radius ~2.3m so hero/foes never clip into the tripod legs)
    this.furnaceSolid = host.solids.add({ kind: 'cover', shape: 'box', x: FURNACE_X, z: FURNACE_Z, hx: 2.35, hz: 2.35, maxY: 6.5, baseY: 0, slam: true });

    // 2) Authentic pixel-art emerald Blaze fires (ZERO stacked boxes!):
    //    - P1: roaring emerald fire emerging from top mouth of the intact 3-story furnace (y = 5.75m)
    //    - P2: broader roaring emerald fire billowing out of the shattered lower cauldron rim (y = 2.25m)
    const sparkLimit = effectLimit(95);
    this.furnaceFireP1 = new Blaze(
      [
        { x: FURNACE_X, y: 5.75, z: FURNACE_Z, w: 2.2, d: 2.0, h: 3.1, n: 18 },
        { x: FURNACE_X - 1.1, y: 5.55, z: FURNACE_Z + 0.6, w: 1.1, d: 1.0, h: 2.2, n: 10 },
        { x: FURNACE_X + 1.1, y: 5.55, z: FURNACE_Z + 0.6, w: 1.1, d: 1.0, h: 2.2, n: 10 },
      ],
      0.45,
      [[FURNACE_X, 7.6, FURNACE_Z], [FURNACE_X + 0.6, 7.2, FURNACE_Z - 0.5]],
      [FURNACE_X - 3.5, FURNACE_X + 3.5, FURNACE_Z - 3.5, FURNACE_Z + 3.5],
      sparkLimit,
      'venom',
    );
    this.group.add(this.furnaceFireP1.g);

    this.furnaceFireP2 = new Blaze(
      [
        { x: FURNACE_X, y: 2.28, z: FURNACE_Z, w: 3.2, d: 2.8, h: 3.3, n: 22 },
        { x: FURNACE_X, y: 2.05, z: FURNACE_Z + 1.9, w: 1.6, d: 1.2, h: 2.0, n: 12 },
        { x: FURNACE_X - 1.8, y: 2.05, z: FURNACE_Z, w: 1.4, d: 1.2, h: 1.9, n: 10 },
        { x: FURNACE_X + 1.8, y: 2.05, z: FURNACE_Z, w: 1.4, d: 1.2, h: 1.9, n: 10 },
      ],
      0.55,
      [[FURNACE_X, 4.2, FURNACE_Z], [FURNACE_X - 0.8, 3.8, FURNACE_Z + 0.6]],
      [FURNACE_X - 5.5, FURNACE_X + 5.5, FURNACE_Z - 5.5, FURNACE_Z + 5.5],
      sparkLimit,
      'venom',
    );
    this.furnaceFireP2.g.visible = false;
    this.group.add(this.furnaceFireP2.g);

    // 3) Restrained emerald furnace & central-pool bounce lights (only 2 point lights!)
    this.furnaceLight = new THREE.PointLight(0x38f484, 5.2, 18, 1.4);
    this.furnaceLight.position.set(FURNACE_X, 4.4, FURNACE_Z + 3.2);
    this.group.add(this.furnaceLight);

    this.poolLightS = new THREE.PointLight(0x26ec72, 0, 16, 1.5);
    this.poolLightS.position.set(FURNACE_X, 1.8, 1.2);
    this.group.add(this.poolLightS);

    // 4) Phase-1 static bluestone slabs + Phase-2 rising emerald elixir pool + rim splatter
    const coll = host.sp.fixed?.collapsible ?? [];
    this.staticFloor = buildStaticBasinCover(coll);
    if (this.staticFloor) this.group.add(this.staticFloor);
    const ep = buildRisingElixirPool(coll);
    this.elixirPool = ep.group;
    this.elixirPulseMat = ep.pulseMat;
    this.group.add(this.elixirPool);
    this.rimSplatter = buildPhase2RimSplatter(coll);
    this.group.add(this.rimSplatter);

    // 5) 3 expanding fog-clearing voxel square shockwave rings
    for (let i = 0; i < 3; i++) {
      const m = buildSquareWaveRing(i === 0 ? 0x7effb0 : 0x26e870);
      m.position.set(FURNACE_X, 0.35 + i * 0.45, FURNACE_Z);
      this.group.add(m);
      this.shockRings.push(m);
    }

    // 6) 4 massive fallen bronze furnace chunks landing on the outer ring during Phase-2 shift
    const chunkDefs: ReadonlyArray<{
      v: number; end: [number, number]; launchT: number; landT: number; arcH: number;
      rotY: number; hx: number; hz: number; h: number;
    }> = [
      { v: 0, end: [-10.2, -1.2], launchT: 0.72, landT: 1.48, arcH: 9.2, rotY: 0.25, hx: 1.35, hz: 1.35, h: 1.2 },
      { v: 1, end: [ 11.2, -2.4], launchT: 0.78, landT: 1.56, arcH: 8.6, rotY: -0.4, hx: 1.25, hz: 0.95, h: 1.2 },
      { v: 2, end: [ -8.4,  6.2], launchT: 0.86, landT: 1.66, arcH: 8.8, rotY: 0.65, hx: 1.20, hz: 0.95, h: 1.2 },
      { v: 3, end: [  9.6,  5.6], launchT: 0.92, landT: 1.72, arcH: 7.8, rotY: -0.5, hx: 1.05, hz: 0.95, h: 1.5 },
    ];
    for (const d of chunkDefs) {
      const g = buildWreckChunk(d.v);
      const warn = buildImpactWarnCircle(Math.max(d.hx, d.hz) + 0.55);
      warn.position.set(d.end[0], 0.08, d.end[1]);
      this.group.add(g, warn);
      this.chunks.push({
        group: g,
        warnMesh: warn,
        startPos: V3(FURNACE_X, 4.4, FURNACE_Z),
        endPos: V3(d.end[0], 0, d.end[1]),
        launchT: d.launchT,
        landT: d.landT,
        arcH: d.arcH,
        spinAxis: V3(d.v % 2 === 0 ? 1 : -0.6, 0.4, d.v % 2 === 0 ? 0.5 : -1).normalize(),
        endRotY: d.rotY,
        hx: d.hx,
        hz: d.hz,
        height: d.h,
        launched: false,
        landed: false,
      });
    }

    // Snapshot initial fog
    if (scene.fog instanceof THREE.FogExp2) {
      this.fogP1Density = scene.fog.density;
      this.fogP1Col.copy(scene.fog.color);
    }
    if (scene.background instanceof THREE.Color) {
      this.bgP1Col.copy(scene.background);
    }

    host.refreshNav();
  }

  get active() { return this._introActive || this._shiftActive; }
  get introActive() { return this._introActive; }
  get shiftActive() { return this._shiftActive; }
  get shifted() { return this._shifted; }
  get locksInput() { return this._introActive || this._shiftActive; }

  state() {
    return {
      intro: this._introActive,
      introT: +this.introT.toFixed(2),
      shift: this._shiftActive,
      shiftT: +this.shiftT.toFixed(2),
      shifted: this._shifted,
      fogDensity: scene.fog instanceof THREE.FogExp2 ? +scene.fog.density.toFixed(4) : 0,
      chunksLanded: this.chunks.filter(c => c.landed).length,
    };
  }

  startShift(repeat = false) {
    if (this._shifted || this._shiftActive) return;
    this._introActive = false;
    this._shiftActive = true;
    this.shiftT = 0;
    this.blastDone = false;
    this.sinkStarted = false;
    this.fogCleared = false;
    if (repeat) return this.finishShiftImmediate(true);
    this.host.setHeroInv(this.shiftDur + 1.0);
    this.blastCracks.visible = true;
    cue('roar', 0.95);
    shake(0.32 * TUNE.shake);
  }

  private triggerBlast(quiet = false) {
    if (this.blastDone) return;
    this.blastDone = true;
    this.furnaceUpper.visible = false;
    this.blastCracks.visible = false;
    this.remnantGlow.visible = true;
    this.furnaceFireP1.g.visible = false;
    this.furnaceFireP2.g.visible = true;
    if (this.furnaceSolid) this.furnaceSolid.maxY = 2.6;
    if (quiet) return;

    const top = V3(FURNACE_X, 3.6, FURNACE_Z);
    fxFlare(top, 0x68ff9e, 5.5, 0.55);
    fxSparks(top, 0x76ffaa, 42, 11.0);
    fxChips(top, BRONZE_CHIPS, effectLimit(32), { speed: 9.5, up: 7.5, size: 0.22, glow: 0.5 });
    fxSmoke(top, 0x1a5634, 18, { r: 2.2, spd: 2.8, up: 3.0, s: 1.1, life: 1.4 });
    fxRing(V3(FURNACE_X, 0.2, FURNACE_Z), 0x4ef686, 8.5, { life: 0.65, width: 0.45 } as never);
    cue('boom', 1.0);
    shake(0.65 * TUNE.shake);

    // Show landing warnings for all 4 chunks immediately
    for (const ch of this.chunks) ch.warnMesh.visible = true;
  }

  private triggerBasinSink() {
    if (this.sinkStarted) return;
    this.sinkStarted = true;
    if (this.staticFloor) this.staticFloor.visible = false;
    this.elixirPool.visible = true;
    this.elixirPool.position.y = -0.92;

    const coll = this.host.sp.fixed?.collapsible ?? [];
    const tile = MAP_CELL;
    const tiles: Array<{ rect: Rect; dist: number }> = [];
    for (const r of coll) {
      const nx = Math.max(1, Math.round((r.x1 - r.x0) / tile));
      const nz = Math.max(1, Math.round((r.z1 - r.z0) / tile));
      const dx = (r.x1 - r.x0) / nx, dz = (r.z1 - r.z0) / nz;
      for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
          const tr: Rect = { x0: r.x0 + i * dx, x1: r.x0 + (i + 1) * dx, z0: r.z0 + j * dz, z1: r.z0 + (j + 1) * dz };
          const mx = (tr.x0 + tr.x1) * 0.5, mz = (tr.z0 + tr.z1) * 0.5;
          tiles.push({ rect: tr, dist: Math.hypot(mx - FURNACE_X, mz - FURNACE_Z) });
        }
      }
    }
    tiles.sort((a, b) => a.dist - b.dist);
    const maxD = Math.max(1, tiles[tiles.length - 1]?.dist ?? 8);

    // Concentric waves outward from the shattered furnace: warn -> shake -> heave -> tumble into emerald poison pool!
    for (const item of tiles) {
      const wave = Math.min(4, Math.floor((item.dist / maxD) * 4.5));
      const p = this.host.blocks.addFloor({
        rect: item.rect,
        pit: 'poison',
        thick: 6,
        top: 0x39434e,
        side: 0x222932,
      });
      if (p) {
        this.slabPieces.push(p);
        this.host.blocks.sink(p, {
          warn: 0.42,
          delay: wave * 0.24,
          tumble: true,
          quietWarn: true,
          warnCol: 0x34f07c,
          splash: SLAB_SPLASH,
        });
      }
    }
    cue('boom', 0.72);
    shake(0.30 * TUNE.shake);
  }

  private landChunk(ch: DebrisChunk, quiet = false) {
    if (ch.landed) return;
    ch.landed = true;
    ch.warnMesh.visible = false;
    ch.group.visible = true;
    ch.group.position.copy(ch.endPos);
    ch.group.rotation.set(0, ch.endRotY, 0);

    const s = this.host.solids.add({ kind: 'cover', shape: 'box', x: ch.endPos.x, z: ch.endPos.z, hx: ch.hx, hz: ch.hz, maxY: ch.height, baseY: 0, slam: true });
    this.wreckSolids.push(s);
    if (quiet) return;

    fxRing(ch.endPos.clone().setY(0.12), 0x4ef686, 2.8, { life: 0.42 } as never);
    fxChips(ch.endPos.clone().setY(0.5), BRONZE_CHIPS, effectLimit(14), { speed: 5.5, up: 4.0, size: 0.14 });
    fxSmoke(ch.endPos.clone().setY(0.35), 0x263830, 8, { r: 0.85, spd: 1.6, up: 1.2, s: 0.55, life: 0.75 });
    cue('wallSlam', 0.85);
    shake(0.24 * TUNE.shake);
  }

  private applyClearedFog(k: number) {
    const t = smooth(k);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.density = this.fogP1Density + (0.0046 - this.fogP1Density) * t;
      scene.fog.color.copy(this.fogP1Col).lerp(this.fogP2Col, t);
    }
    if (scene.background instanceof THREE.Color) {
      scene.background.copy(this.bgP1Col).lerp(this.bgP2Col, t);
    }
    this.poolLightS.intensity = 3.6 * t;
  }

  skipShift() {
    if (this._shiftActive) this.finishShiftImmediate();
  }

  private finishShiftImmediate(quiet = false) {
    this.triggerBlast(quiet);
    if (!this.sinkStarted) {
      this.sinkStarted = true;
      if (this.staticFloor) this.staticFloor.visible = false;
      const coll = this.host.sp.fixed?.collapsible ?? [];
      for (const r of coll) this.host.grid.setPit(r, 'poison');
    }
    this.elixirPool.visible = true;
    this.elixirPool.position.y = -0.18;
    this.rimSplatter.visible = true;
    for (const ch of this.chunks) this.landChunk(ch, quiet);
    for (const sr of this.shockRings) sr.visible = false;
    this.applyClearedFog(1);
    this.fogCleared = true;
    this._shiftActive = false;
    this._shifted = true;
    this.ensureHeroSafe();
    this.host.ensureFoesSafe();
    this.host.refreshNav();
  }

  private ensureHeroSafe() {
    const h = this.host.heroPos();
    const g = this.host.grid;
    const hitChunk = (x: number, z: number) =>
      this.chunks.some(c => Math.abs(x - c.endPos.x) < c.hx + 0.65 && Math.abs(z - c.endPos.z) < c.hz + 0.65)
      || (Math.abs(x - FURNACE_X) < 2.9 && Math.abs(z - FURNACE_Z) < 2.9);
    if (!g.pitAt(h.x, h.z) && g.at(h.x, h.z) === FLOOR && !hitChunk(h.x, h.z)) return;
    // Pick nearest safe point on the outer bluestone ring
    const candidates: Array<[number, number]> = [
      [0.49, 8.8], [-11.5, 4.5], [11.8, 4.5], [-11.8, -5.0], [12.2, -5.0], [0.49, -11.8], [0.49, 10.5],
    ];
    let best = candidates[0], bestD = Infinity;
    for (const pt of candidates) {
      if (g.pitAt(pt[0], pt[1]) || g.at(pt[0], pt[1]) !== FLOOR || hitChunk(pt[0], pt[1])) continue;
      const d = Math.hypot(pt[0] - h.x, pt[1] - h.z);
      if (d < bestD) { bestD = d; best = pt; }
    }
    this.host.placeHeroSafe(best[0], best[1]);
  }

  update(dt: number, skipPressed: boolean) {
    this.timeAcc += dt;

    // Update emerald pixel-art Blaze flames & furnace light pulse
    if (this.furnaceFireP1.g.visible) {
      this.furnaceFireP1.update(dt, this.timeAcc);
      this.furnaceLight.intensity = 5.0 * this.furnaceFireP1.level(this.timeAcc);
    }
    if (this.furnaceFireP2.g.visible) {
      this.furnaceFireP2.update(dt, this.timeAcc);
      this.furnaceLight.intensity = 4.6 * this.furnaceFireP2.level(this.timeAcc);
      this.furnaceLight.position.set(FURNACE_X, 2.8, FURNACE_Z + 2.6);
      this.poolLightS.intensity = 3.5 + 0.45 * Math.sin(this.timeAcc * 4.5);
    }
    if (this.elixirPool.visible) {
      // 5Hz discrete voxel shimmer on the churning emerald pool veins
      const q = Math.floor(this.timeAcc * 5) / 5;
      this.elixirPulseMat.opacity = 0.72 + 0.24 * Math.sin(q * 3.8);
    }

    // 1) Intro showcase camera (~2.40 s, skippable after 0.25 s)
    if (this._introActive) {
      this.introT += dt;
      if ((skipPressed && this.introT >= 0.25) || this.introT >= this.introDur) {
        this._introActive = false;
      }
      return;
    }

    // 2) Phase-2 Furnace Blast + Fog Clear + Central Poison Basin Sink (~3.85 s)
    if (this._shiftActive) {
      this.shiftT += dt;
      this.host.setHeroInv(0.8);
      if (skipPressed && this.shiftT >= 0.45) {
        this.finishShiftImmediate();
        return;
      }

      // Pre-blast rumble & emerald fissure glow (0.00..0.68 s)
      if (!this.blastDone) {
        // The stone base holds. Pressure rocks the lip twice, then pushes it up.
        const u = Math.min(1, this.shiftT / .68);
        const j = u * u * .105;
        this.furnaceUpper.position.set(
          FURNACE_X + Math.sin(12.56 * u) * j,
          j * (1.1 - .27 * Math.cos(12.56 * u)),
          FURNACE_Z + Math.sin(6.28 * u) * j * .46,
        );
        this.blastCracks.position.copy(this.furnaceUpper.position);
        if (Math.random() < dt * 24) {
          fxSparks(V3(FURNACE_X + (Math.random() - 0.5) * 3.0, 3.2 + Math.random() * 2.0, FURNACE_Z + 1.8), 0x68ff9e, 3, 5.5);
        }
        if (this.shiftT >= 0.68) this.triggerBlast();
      }

      // Tumbling bronze wreckage chunks (0.72..1.72 s)
      for (const ch of this.chunks) {
        if (ch.landed) continue;
        if (this.shiftT >= ch.launchT && !ch.launched) {
          ch.launched = true;
          ch.group.visible = true;
        }
        if (ch.launched) {
          const k = Math.max(0, Math.min(1, (this.shiftT - ch.launchT) / (ch.landT - ch.launchT)));
          ch.group.position.lerpVectors(ch.startPos, ch.endPos, k);
          ch.group.position.y += 4 * ch.arcH * k * (1 - k);
          ch.group.setRotationFromAxisAngle(ch.spinAxis, k * Math.PI * 2.4);
          if (ch.warnMesh.visible) {
            const mat = ch.warnMesh.material as THREE.MeshBasicMaterial;
            mat.opacity = 0.55 + 0.40 * Math.sin(this.shiftT * 28);
            const sc = 0.85 + 0.18 * k;
            ch.warnMesh.scale.set(sc, 1, sc);
          }
          if (k >= 1) this.landChunk(ch);
        }
      }

      // Expanding fog-clearing voxel shockwave rings (0.85..2.35 s)
      for (let i = 0; i < this.shockRings.length; i++) {
        const t0 = 0.82 + i * 0.26;
        const dur = 1.25;
        const sr = this.shockRings[i];
        if (this.shiftT >= t0 && this.shiftT < t0 + dur) {
          sr.visible = true;
          const k = (this.shiftT - t0) / dur;
          const rad = 2.4 + 46.0 * (1 - Math.pow(1 - k, 2.2));
          sr.scale.set(rad, 1, rad);
          (sr.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.78;
        } else {
          sr.visible = false;
        }
      }
      if (this.shiftT >= 0.90) {
        const fogK = Math.min(1, (this.shiftT - 0.90) / 1.35);
        this.applyClearedFog(fogK);
        if (fogK >= 1) this.fogCleared = true;
      }

      // Trigger concentric central basin collapse (t = 1.15 s) and watch emerald elixir surge up into the basin!
      if (!this.sinkStarted && this.shiftT >= 1.15) {
        this.triggerBasinSink();
      }
      if (this.sinkStarted) {
        const riseK = smooth(Math.min(1, (this.shiftT - 1.25) / 1.45));
        this.elixirPool.position.y = -0.92 + 0.74 * riseK;
        if (this.shiftT >= 2.15) this.rimSplatter.visible = true;
      }

      // Heave-up visual kick on newly spawned slabs right before they tumble down
      if (this.sinkStarted && this.shiftT >= 1.20 && this.shiftT <= 2.65 && Math.random() < dt * 16) {
        fxEmbers(V3(FURNACE_X + (Math.random() - 0.5) * 11.0, 0.25, FURNACE_Z + 2.0 + (Math.random() - 0.5) * 9.0), 0x42f884, 3, { up: 2.2 });
      }

      if (this.shiftT >= this.shiftDur) {
        for (const sr of this.shockRings) sr.visible = false;
        this.applyClearedFog(1);
        this._shiftActive = false;
        this._shifted = true;
        this.ensureHeroSafe();
        this.host.ensureFoesSafe();
        this.host.refreshNav();
      }
    }
  }

  camPose(combat: KilnCam): KilnCam | null {
    if (this._introActive) {
      const k = Math.min(1, this.introT / this.introDur);
      const hp = this.host.heroPos();
      // Hero stands FULL-BODY (feet to hat!) in lower-left third, strictly INSIDE south wall (z <= 13.4m, ZERO wall clipping!), Yin Du mid-frame, towering 3-story Bronze Furnace + misty valley behind!
      const camZ0 = Math.min(13.2, hp.z + 5.0);
      const camZ1 = Math.min(13.6, hp.z + 5.4);
      const p0 = V3(hp.x + 2.55, 2.45, camZ0);
      const l0 = V3(FURNACE_X - 0.15, 2.05, FURNACE_Z + 2.4);
      const p1 = V3(hp.x + 2.85, 2.95, camZ1);
      const l1 = V3(FURNACE_X - 0.05, 2.40, FURNACE_Z + 0.8);

      if (k < 0.72) {
        const u = smooth(k / 0.72);
        return {
          base: p0.clone().lerp(p1, u),
          look: l0.clone().lerp(l1, u),
          fov: 50,
        };
      }
      const u = smooth((k - 0.72) / 0.28);
      return {
        base: p1.clone().lerp(combat.base, u),
        look: l1.clone().lerp(combat.look, u),
        fov: 50 + (combat.fov - 50) * u,
      };
    }

    if (this._shiftActive) {
      const t = this.shiftT;
      const pPre = V3(FURNACE_X + 0.6, 8.6, 12.8);
      const lPre = V3(FURNACE_X, 2.8, FURNACE_Z);

      const pBlast = V3(FURNACE_X + 1.0, 12.2, 16.5);
      const lBlast = V3(FURNACE_X, 1.4, FURNACE_Z - 2.2);

      // Drift through the settling dust. Keep the valley horizon in frame
      // and the ruined rim in the foreground during the half-beat of silence.
      const drift = smooth(Math.max(0, Math.min(1, (t - 1.65) / 1.8)));
      const pValley = V3(FURNACE_X - 1.65 * drift, 10.4 - 1.75 * drift, 15.8 - 1.2 * drift);
      const lValley = V3(FURNACE_X + .9 * drift, 0.2 + 1.95 * drift, -16.5);

      if (t < 0.68) {
        const u = smooth(t / 0.68);
        return {
          base: combat.base.clone().lerp(pPre, u),
          look: combat.look.clone().lerp(lPre, u),
          fov: combat.fov + (50 - combat.fov) * u,
        };
      }
      if (t < 1.65) {
        const u = smooth((t - 0.68) / 0.97);
        return {
          base: pPre.clone().lerp(pBlast, u),
          look: lPre.clone().lerp(lBlast, u),
          fov: 50 + 4 * u,
        };
      }
      if (t < 2.85) {
        const u = smooth((t - 1.65) / 1.20);
        return {
          base: pBlast.clone().lerp(pValley, u),
          look: lBlast.clone().lerp(lValley, u),
          fov: 54,
        };
      }
      // Heroic hold beat (2.85..3.45 s) on ruined furnace in central emerald pool + cleared Medicine Valley!
      if (t < 3.45) {
        return { base: pValley.clone(), look: lValley.clone(), fov: 54 };
      }
      const u = smooth((t - 3.45) / (this.shiftDur - 3.45));
      return {
        base: pValley.clone().lerp(combat.base, u),
        look: lValley.clone().lerp(combat.look, u),
        fov: 54 + (combat.fov - 54) * u,
      };
    }

    return null;
  }

  dispose() {
    this.furnaceFireP1.dispose();
    this.furnaceFireP2.dispose();
    if (this.furnaceSolid) { this.furnaceSolid.on = false; this.furnaceSolid = null; }
    for (const s of this.wreckSolids) s.on = false;
    this.wreckSolids.length = 0;
    this.group.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach(mm => mm.dispose());
        else m.material?.dispose();
      }
    });
    this.group.removeFromParent();
  }
}
