// 12-05 首领场样板（洛阳铸钱场 · 阎虎）：
//   1. 大：场地北边三分之一（北栏杆前）横卧十五米半熔汉代十二金人——歪斜的平顶冠雕塑巨首 + 宽肩交领札甲躯干 + 锯开流铜的暗红发光腰口 + 伸出的铠甲巨臂与五指分开的朝上巨掌（主角可跳站掌心）+ 正交锚定铁链
//   2. 进场亮相镜头：约 2.25 秒低机位过肩俯瞰高台、铜人、高炉与台外三层火城，按任意键可跳过，不黏手
//   3. 变：阎虎 60% 血转二阶段时约 3.65 秒转场演出——镜头拉高 → 砸断铁链、巨首滚落南岛新掩体位 → 地面 `,` 块由北向南先亮白边轻抖、再化为有厚度的深灰石板翻滚沉入熔铜并溅起橙色方块 → 全部塌完时铜水整片亮起一次、热浪把余烬方块往上吹、镜头停半拍再回战斗视角
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { MAP_CELL } from '../asm/roomMaps';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import { LY } from '../asm/luoyang/ly_kit';
import type { Rect } from '../asm/types';
import type { Blocks, Piece } from './blocks';
import type { Solids, Solid } from './solids';
import { fxEmbers, fxFlare, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { TUNE } from './tune';

const COL_VOX = 0.12; // 12cm monumental Han bronze sculpture voxel: crisp facial steps, lamellar armor, and 5 articulated fingers
const BODY_POS = new THREE.Vector3(-0.8, 0, -14.8);
const HEAD_START = new THREE.Vector3(4.85, 0, -14.75);
const HEAD_END = new THREE.Vector3(3.45, 0, 10.2);

// Authentic ancient Han bronze palette (dark brown-green antique bronze, warm burnished bronze lit step, turquoise verdigris patina in crevices, fire-baked orange side — ZERO khaki stripes!)
const BZ = {
  deep:    0x151817, // near-black deep shadows, closed eye slits, mouth & armor undercuts
  patina:  0x225448, // oxidized copper verdigris patina in recessed grooves & back faces
  dark:    0x2b2d26, // shaded dark antique bronze
  body:    0x413a2d, // primary dark antique bronze (deep warm brown-bronze with subtle green)
  lit:     0x6e5c3e, // upward-facing burnished bronze step (authentic bronze, never khaki green)
  bright:  0x8e744e, // crisp sculpted bronze highlight ONLY on nose/brow/collar/knuckle ridges
  trim:    0xa68246, // cast imperial bronze belt buckle / crown fillet / hairpin
  baked:   0x823b14, // fire-baked bronze flank facing the molten trench
  bakedL:  0xb65616, // hot orange-lit bronze edge facing molten copper
  cut0:    0x56220a, // charred bronze rim at the sawn waist
  cut1:    0xd26808, // glowing dark burnt-orange molten cut (calibrated post-grade H ~22°)
  cut2:    0xff9810, // bright molten orange flow (calibrated post-grade H ~32°)
  cut3:    0xffd236, // incandescent golden molten core (calibrated post-grade H ~44°)
};

const SLAB_SPLASH = [0xd26808, 0xff9810, 0xffd236];

export interface MintHost {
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
  flareCopper?: (strength?: number) => void;
}

export interface MintCam {
  base: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

/** Build a merged VoxWorld into a single Group (1 solid mesh + 1 optional glow mesh). */
function finishVox(w: VoxWorld, glowStrength = 1.45): THREE.Group {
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

/** Build the monumental reclining Han bronze colossus:
 *  broad shoulders -> cross-collar robe -> two-tone lamellar armor torso -> glowing sawn melted waist ->
 *  outstretched armored arm + giant upward-facing open palm with 5 separated segmented fingers! */
function buildTorsoAndHand(): THREE.Group {
  const w = new VoxWorld(COL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };

  // ================================================================ 1. Severed Neck Collar & Broad Two-Shoulder Han Bust (x = +12..+38)
  // Neck stump connecting visually toward the giant tilted head at east (+X)
  bx(31, 2, -6, 37, 13, 6, BZ.dark);
  bx(32, 14, -5, 36, 14, 5, BZ.body);
  bx(31, 0, -6, 37, 2, 6, BZ.deep);
  // Fresh glowing saw-cut lip on the severed neck collar facing the head
  bx(38, 3, -5, 38, 12, 5, BZ.cut0);
  bx(38, 4, -4, 38, 11, 4, BZ.cut1, 1);
  bx(38, 6, -2, 38, 9, 2, BZ.cut2, 1);

  // Broad stepped imperial shoulders (宽肩, z = -15..+15 => 3.6m shoulder breadth!)
  bx(14, 0, -14, 32, 14, 14, BZ.body);
  bx(14, 0, -14, 32, 2, 14, BZ.deep);
  bx(15, 15, -13, 31, 16, 13, BZ.body);
  bx(16, 16, -12, 30, 16, 12, BZ.lit);
  // North (left) bronze shoulder pauldron + resting broken upper arm stub (completes unambiguous two-shoulder humanoid silhouette!)
  bx(16, 2, -18, 30, 13, -14, BZ.dark);
  bx(17, 14, -17, 29, 15, -14, BZ.lit);
  bx(18, 4, -19, 28, 11, -18, BZ.patina);
  // Broken left upper arm resting along the north flank (x = +2..+18, z = -20..-14)
  bx(2, 0, -20, 18, 9, -14, BZ.dark);
  bx(4, 10, -19, 17, 10, -15, BZ.body);
  bx(10, 3, -20, 11, 10, -14, BZ.patina);
  bx(2, 1, -19, 2, 7, -15, BZ.cut0);
  bx(1, 2, -18, 1, 6, -16, BZ.cut1, 1);
  // South (right) shoulder pauldron (warm fire-baked edge facing molten trench, leads directly into the outstretched arm!)
  bx(16, 2, 14, 30, 13, 17, BZ.body);
  bx(16, 2, 16, 30, 6, 17, BZ.baked);
  bx(17, 14, 14, 29, 15, 16, BZ.lit);

  // ================================================================ 2. Cross-Collar Han Lapel (交领右衽) on Upper Chest (x = +12..+32)
  // Recessed verdigris inner robe V-neck + bold stepped orthogonal left-over-right bronze lapel bands
  bx(23, 16, -5, 31, 17, 5, BZ.patina);
  bx(25, 17, -4, 31, 17, 4, BZ.deep);
  // North lapel folding cleanly over right chest (pure orthogonal stepped bands!)
  bx(26, 17, -12, 31, 18, -4, BZ.dark);
  bx(21, 17, -9, 27, 18, -1, BZ.dark);
  bx(16, 17, -6, 22, 18, 3, BZ.dark);
  bx(26, 18, -12, 31, 19, -10, BZ.bright); // crisp burnished bronze collar border
  bx(21, 18, -9, 27, 19, -7, BZ.bright);
  bx(16, 18, -6, 22, 19, -4, BZ.bright);
  // South lapel crossing underneath cleanly
  bx(26, 17, 4, 31, 18, 12, BZ.body);
  bx(21, 17, 1, 27, 18, 9, BZ.body);
  bx(26, 18, 10, 31, 19, 12, BZ.bright);
  bx(21, 18, 7, 27, 19, 9, BZ.bright);
  // Sculpted pectoral chest plates flanking the cross-collar
  bx(15, 16, -12, 21, 17, -7, BZ.lit);
  bx(15, 16, 7, 21, 17, 12, BZ.lit);

  // ================================================================ 3. Han Lamellar Armor Torso (札甲: broad overlapping two-tone plates, ZERO zebra stripes!)
  // Main torso core (x = -17..+15, z = -11..+11, y = 0..15)
  bx(-17, 0, -11, 15, 14, 11, BZ.dark);
  bx(-17, 0, -11, 15, 2, 11, BZ.deep);
  bx(-16, 14, -10, 14, 15, 10, BZ.body);
  // Four broad overlapping rows of chunky rectangular bronze lamellar plates (each plate: solid bronze face + thin top lit bevel + recessed verdigris seam!)
  const plateCols = [9, 3, -3, -9];
  for (const px of plateCols) {
    // Broad overlapping lamellar armor tiles across top of torso (z = -10..+10)
    for (let pz = -10; pz <= 6; pz += 5) {
      bx(px, 16, pz, px + 4, 16, pz + 4, BZ.body);     // broad bronze plate surface
      bx(px + 3, 17, pz, px + 4, 17, pz + 4, BZ.lit);  // crisp 1-step upper lit bevel
      bx(px, 16, pz, px, 16, pz + 4, BZ.patina);       // oxidized verdigris overlap crease
      bx(px, 16, pz, px + 4, 16, pz, BZ.dark);         // subtle horizontal tile seam
    }
    // South flank lamellar plates (facing camera & catching rich orange molten bounce!)
    bx(px, 4, 11, px + 4, 14, 12, BZ.body);
    bx(px + 3, 6, 12, px + 4, 14, 12, BZ.lit);
    bx(px, 3, 11, px + 4, 5, 12, BZ.baked);            // fire-baked lower flank
    bx(px, 4, 11, px, 14, 12, BZ.deep);
    // North flank lamellar plates (deep verdigris patina shadow)
    bx(px, 4, -12, px + 4, 14, -11, BZ.dark);
    bx(px, 4, -12, px, 14, -11, BZ.patina);
  }
  // Heavy imperial cast-bronze waist belt & bold square buckle (x = -15..-11)
  bx(-15, 2, -12, -12, 17, 12, BZ.dark);
  bx(-14, 17, -11, -13, 18, 11, BZ.trim);
  bx(-15, 17, -3, -12, 19, 3, BZ.trim);
  bx(-14, 19, -2, -13, 19, 2, BZ.bright);

  // ================================================================ 4. Sawn-Off Half-Melted West Waist & Dripping Copper Runoff (断口朝熔铜沟发光流铜!)
  // Stepped angled melted cross-section visible directly from the south battle camera!
  bx(-22, 0, -10, -16, 14, 10, BZ.cut0);
  bx(-25, 0, -9, -18, 11, 11, BZ.baked);
  bx(-27, 0, -8, -19, 9, 12, BZ.cut1, 1);
  bx(-28, 1, -6, -20, 7, 11, BZ.cut2, 1);
  bx(-27, 2, -2, -21, 6, 9, BZ.cut3, 1);
  // Glowing molten copper pool & streams pouring out of the sawn waist toward the forearm & molten trench (+Z / -X)!
  bx(-29, 0, 4, -20, 3, 14, BZ.cut1, 1);
  bx(-28, 1, 6, -21, 3, 15, BZ.cut2, 1);
  bx(-26, 2, 8, -22, 3, 13, BZ.cut3, 1);
  bx(-25, 0, 12, -19, 1, 18, BZ.cut2, 1);
  // Secondary molten copper rivulet dripping off the lower waist edge
  bx(-18, 0, 11, -13, 2, 16, BZ.cut1, 1);
  bx(-17, 0, 12, -14, 1, 18, BZ.cut2, 1);
  bx(-16, 1, 13, -15, 1, 16, BZ.cut3, 1);

  // ================================================================ 5. Outstretched Armored Arm + Giant Upward-Facing Open 5-Fingered Hand!
  // Extends continuously from the south shoulder (x = +18, z = +15) out west-southwest to the giant open palm (x = -46..-28, z = +15..+28)!
  // Upper arm (armored sleeve descending from south shoulder)
  bx(2, 0, 14, 21, 10, 21, BZ.body);
  bx(2, 0, 14, 21, 2, 21, BZ.deep);
  bx(4, 11, 15, 20, 12, 20, BZ.lit);
  bx(3, 2, 20, 20, 5, 21, BZ.baked); // warm fire-lit outer arm edge
  // Stepped lamellar arm cuff bands
  for (const ax of [16, 10, 4]) {
    bx(ax, 3, 14, ax + 1, 12, 21, BZ.patina);
  }
  // Elbow joint turning smoothly into the outstretched forearm
  bx(-4, 0, 15, 4, 9, 23, BZ.dark);
  bx(-3, 10, 16, 3, 10, 22, BZ.lit);
  // Forearm & wide flared wrist bracer cuff (x = -29..-4, z = +16..+25)
  bx(-26, 0, 16, -4, 7, 24, BZ.body);
  bx(-26, 0, 16, -4, 1, 24, BZ.deep);
  bx(-25, 8, 17, -5, 9, 23, BZ.lit);
  bx(-25, 2, 23, -5, 4, 24, BZ.baked);
  // Heavy flared bronze wrist bracer
  bx(-30, 0, 15, -26, 8, 25, BZ.dark);
  bx(-29, 9, 16, -27, 9, 24, BZ.trim);
  bx(-29, 2, 24, -27, 5, 25, BZ.bakedL);

  // Giant Upward-Facing Open Palm (掌心朝上摊着, x = -47..-30, z = +14..+28, y = 0..5 => 2.16m × 1.80m flat palm at y = 0.60m!)
  bx(-47, 0, 14, -30, 4, 28, BZ.body);
  bx(-47, 0, 14, -30, 1, 28, BZ.deep);
  // Raised heel-of-hand & thumb mound framing a slightly recessed dark palm center (reads unmistakably as an open upward palm!)
  bx(-35, 5, 15, -30, 5, 27, BZ.lit);     // heel of palm
  bx(-43, 5, 23, -33, 5, 28, BZ.lit);     // thenar thumb pad
  bx(-47, 5, 14, -44, 5, 27, BZ.lit);     // knuckle ridge across base of 4 fingers
  bx(-43, 4, 16, -36, 4, 23, BZ.dark);    // recessed palm hollow
  bx(-42, 4, 19, -37, 4, 20, BZ.patina);  // palm crease shadow
  bx(-47, 1, 27, -30, 3, 28, BZ.bakedL);  // fire-lit south edge of palm

  // Five Distinct Separated Segmented Fingers (五根分开的手指，指节分段，掌心朝上微微勾起！)
  // Thumb extending south-southeast (+Z) with 2 distinct phalanges + upward curved tip
  bx(-37, 0, 29, -31, 4, 34, BZ.body);
  bx(-36, 5, 29, -32, 5, 33, BZ.lit);
  bx(-37, 3, 34, -31, 4, 34, BZ.deep);    // thumb knuckle crease
  bx(-38, 1, 35, -32, 5, 39, BZ.body);
  bx(-37, 6, 36, -33, 6, 39, BZ.bright);  // cupped thumb tip catching light
  bx(-38, 1, 38, -32, 4, 39, BZ.bakedL);

  // Four separated splayed fingers extending west (-X), 2-voxel open gap between every finger!
  // Each finger: proximal phalanx -> knuckle groove -> middle phalanx -> knuckle groove -> upturned distal fingertip!
  const fingers: ReadonlyArray<readonly [number, number, number]> = [
    [25, 16, 6], // Index  (z = 25..27, length 16)
    [20, 19, 7], // Middle (z = 20..22, length 19 — longest!)
    [15, 17, 6], // Ring   (z = 15..17, length 17)
    [10, 13, 5], // Pinky  (z = 10..12, length 13)
  ];
  for (const [fz, len, tipTop] of fingers) {
    const p1 = -48 - Math.round(len * 0.38);
    const p2 = -48 - Math.round(len * 0.72);
    const p3 = -48 - len;
    // Proximal phalanx
    bx(p1, 0, fz, -48, 4, fz + 2, BZ.body);
    bx(p1 + 1, 4, fz, -48, 4, fz + 2, BZ.lit);
    bx(p1, 3, fz, p1, 4, fz + 2, BZ.deep); // 1st knuckle groove
    // Middle phalanx (slightly cupped up)
    bx(p2, 1, fz, p1 - 1, 5, fz + 2, BZ.body);
    bx(p2 + 1, 5, fz, p1 - 1, 5, fz + 2, BZ.lit);
    bx(p2, 4, fz, p2, 5, fz + 2, BZ.deep); // 2nd knuckle groove
    // Distal phalanx + upturned fingertip catching highlight
    bx(p3, 2, fz, p2 - 1, tipTop, fz + 2, BZ.body);
    bx(p3, tipTop, fz, p2 - 1, tipTop, fz + 2, BZ.bright);
    if (fz >= 24) bx(p3, 2, fz + 2, -48, 3, fz + 2, BZ.baked); // warm fire catch on southmost index finger
  }

  // Heavy dark-slate stone chock blocks wedged cleanly under the fallen shoulders so the colossus sits grounded
  bx(14, 0, -17, 22, 3, -14, 0x2a3038);
  bx(-8, 0, -14, 2, 3, -11, 0x2a3038);

  const g = finishVox(w, 1.45);
  g.position.copy(BODY_POS);
  g.name = 'mintColossusBody';
  return g;
}

/** Build the movable 3.36m-tall sculpted Han Bronze Warrior Head:
 *  flat-top imperial crown (平顶冠), stepped forehead, overhanging brow ridge (眉弓), closed eye slits (闭着的横缝),
 *  stepped cheekbones (颧骨), proud nose bridge (鼻梁), recessed tapered jaw/chin (下巴收进去), and long flat Han ears! */
function buildColossusHead(): THREE.Group {
  const w = new VoxWorld(COL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const Y = -12; // center of mass near y = 1.44m

  // 1) Severed neck base & glowing molten underside (y = 0..3)
  bx(-6, Y + 0, -5, 6, Y + 2, 5, BZ.cut0);
  bx(-5, Y + 0, -4, 5, Y + 1, 4, BZ.cut1, 1);
  bx(-3, Y + 0, -2, 3, Y + 0, 2, BZ.cut2, 1);

  // 2) Tapered recessed chin & jaw (下巴收进去, y = 3..8)
  bx(-5, Y + 3, -5, 5, Y + 5, 5, BZ.dark);       // recessed lower chin block
  bx(-4, Y + 3, 5, 4, Y + 4, 6, BZ.deep);        // shadow tucked under chin
  bx(-6, Y + 5, -6, 6, Y + 7, 6, BZ.body);       // lower jaw stepping out
  bx(-3, Y + 5, 6, 3, Y + 7, 7, BZ.lit);         // sculpted chin prominence
  bx(-7, Y + 7, -6, 7, Y + 9, 6, BZ.body);       // mid jaw

  // 3) Main sculpted cranium mass (y = 9..20)
  bx(-8, Y + 9, -8, 8, Y + 20, 6, BZ.body);
  bx(-8, Y + 9, -8, 8, Y + 20, -6, BZ.dark);     // shaded back of skull
  bx(-7, Y + 20, -7, 7, Y + 21, 6, BZ.lit);      // upper skull crown
  // Warm fire-baked bronze on south-west lower cheek catching the molten copper
  bx(-8, Y + 7, 2, -7, Y + 13, 6, BZ.baked);

  // 4) Multi-tiered Han facial planes (facing +Z, y = 8..20)
  // Recessed cheek base plane
  bx(-6, Y + 8, 6, 6, Y + 19, 7, BZ.body);
  // Somber closed mouth crease + sculpted upper/lower lips
  bx(-3, Y + 9, 7, 3, Y + 9, 7, BZ.deep);        // mouth slit
  bx(-2, Y + 8, 7, 2, Y + 8, 8, BZ.dark);        // lower lip shadow
  bx(-3, Y + 10, 7, 3, Y + 10, 8, BZ.lit);       // upper lip / philtrum plane
  // Sculpted projecting cheekbones (颧骨) — stepped out to z = 8 with lit top bevel & shaded lower hollow!
  bx(-7, Y + 11, 7, -3, Y + 13, 8, BZ.lit);
  bx(3, Y + 11, 7, 7, Y + 13, 8, BZ.lit);
  bx(-7, Y + 10, 7, -4, Y + 10, 7, BZ.patina);   // hollow under left cheekbone
  bx(4, Y + 10, 7, 7, Y + 10, 7, BZ.patina);     // hollow under right cheekbone
  // Proud stepped Han nose bridge (鼻梁) projecting 2 full voxel steps out (z = 8..9)!
  bx(-2, Y + 11, 8, 2, Y + 12, 8, BZ.body);      // nostrils / alae
  bx(-1, Y + 11, 8, 1, Y + 16, 9, BZ.lit);       // nose bridge body
  bx(-1, Y + 12, 9, 1, Y + 16, 9, BZ.bright);    // crisp nose ridge highlight
  bx(-1, Y + 11, 9, 1, Y + 11, 9, BZ.deep);      // shadow under nose tip
  // Deeply recessed eye sockets + TWO CLOSED HORIZONTAL EYE SLITS (闭着的横缝) + sculpted upper eyelids!
  bx(-6, Y + 14, 7, -2, Y + 15, 7, BZ.dark);     // left eye socket recess
  bx(2, Y + 14, 7, 6, Y + 15, 7, BZ.dark);       // right eye socket recess
  bx(-6, Y + 14, 7, -2, Y + 14, 7, BZ.deep);     // left closed horizontal eye slit
  bx(2, Y + 14, 7, 6, Y + 14, 7, BZ.deep);       // right closed horizontal eye slit
  bx(-6, Y + 15, 8, -2, Y + 15, 8, BZ.lit);      // left closed upper eyelid step
  bx(2, Y + 15, 8, 6, Y + 15, 8, BZ.lit);        // right closed upper eyelid step
  // Strong overhanging stepped brow ridge (眉弓) casting shadow over the closed eyes!
  bx(-7, Y + 16, 7, 7, Y + 17, 9, BZ.body);
  bx(-7, Y + 17, 8, 7, Y + 17, 9, BZ.bright);    // bright top bevel of brow ridge
  bx(-7, Y + 16, 9, 7, Y + 16, 9, BZ.dark);      // underside overhang
  // Broad stepped forehead (额) receding cleanly above the brow ridge
  bx(-7, Y + 18, 7, 7, Y + 20, 8, BZ.lit);
  bx(-6, Y + 20, 7, 6, Y + 20, 8, BZ.bright);
  // Long rectangular Han ears attached symmetrically to both sides (贴在两侧的长块耳朵)
  bx(-10, Y + 10, -2, -9, Y + 17, 2, BZ.dark);
  bx(-10, Y + 11, -1, -10, Y + 16, 1, BZ.patina);
  bx(-9, Y + 17, -2, -9, Y + 17, 2, BZ.lit);
  bx(9, Y + 10, -2, 10, Y + 17, 2, BZ.dark);
  bx(10, Y + 11, -1, 10, Y + 16, 1, BZ.patina);
  bx(9, Y + 17, -2, 9, Y + 17, 2, BZ.lit);

  // 5) Sculpted Han Topknot & Tiered Ceremonial Coronet (束发冠 / 梁冠, y = 21..27 => 3.36m tall — dark antique bronze with verdigris grooves, ZERO giant pale beige lid!)
  bx(-8, Y + 21, -7, 8, Y + 22, 7, BZ.dark);     // dark bronze sculpted hair crown
  bx(-8, Y + 21, 7, 8, Y + 21, 7, BZ.trim);      // narrow cast-bronze brow fillet
  bx(-7, Y + 22, -6, 7, Y + 22, 6, BZ.patina);   // oxidized patina hair recess
  bx(-5, Y + 23, -5, 5, Y + 25, 5, BZ.dark);     // sculpted imperial topknot bun
  bx(-4, Y + 25, -4, 4, Y + 25, 4, BZ.body);
  // Refined stepped Han coronet ridges (dark bronze body + thin burnished front & center ridge — never a boxy beige pillow!)
  bx(-5, Y + 26, -5, 5, Y + 26, 5, BZ.dark);
  bx(-4, Y + 27, -4, 4, Y + 27, 4, BZ.body);
  bx(-1, Y + 26, -5, 1, Y + 27, 5, BZ.lit);      // central imperial coronet ridge
  bx(-5, Y + 26, 5, 5, Y + 26, 5, BZ.trim);      // front coronet trim edge
  bx(-8, Y + 24, -1, 8, Y + 24, 1, BZ.trim);     // protruding bronze hairpin (笄)

  const inner = finishVox(w, 1.35);
  const pivot = new THREE.Group();
  pivot.name = 'mintColossusHead';
  pivot.add(inner);
  pivot.position.set(HEAD_START.x, 1.44, HEAD_START.z);
  // Tilted back & sideways (头朝一侧歪着) so the sculpted Han face catches overhead light & reads unmistakably from the 35° battle camera!
  pivot.rotation.set(-0.44, -0.28, 0.22);
  return pivot;
}

/** Build chunky axis-aligned forged iron chains (zero diagonal staircase jaggies!) in 1 draw call. */
function buildChainsMesh(chords: Array<[THREE.Vector3, THREE.Vector3, number]>): THREE.Mesh {
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], idx: number[] = [];
  const cA = new THREE.Color(0x3a3e48), cB = new THREE.Color(0x5d6472);
  const addBox = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, bright: boolean) => {
    const c = bright ? cB : cA;
    const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy, z0 = cz - hz, z1 = cz + hz;
    const faces: Array<[[number, number, number][], [number, number, number], number]> = [
      [[[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], 1.2],
      [[[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], 0.65],
      [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], 1.05],
      [[[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], 0.85],
      [[[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], 0.95],
      [[[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], 0.9],
    ];
    for (const [pts, n, mul] of faces) {
      const base = pos.length / 3;
      for (const p of pts) {
        pos.push(p[0], p[1], p[2]);
        nrm.push(n[0], n[1], n[2]);
        col.push(Math.min(1, c.r * mul), Math.min(1, c.g * mul), Math.min(1, c.b * mul));
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };
  for (const [a, b, sag] of chords) {
    const dist = a.distanceTo(b), steps = Math.max(6, Math.round(dist / 0.32));
    const alongX = Math.abs(b.x - a.x) >= Math.abs(b.z - a.z);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const y = a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * sag;
      const horiz = (i & 1) === 0;
      const lx = alongX ? 0.20 : (horiz ? 0.16 : 0.10);
      const lz = alongX ? (horiz ? 0.16 : 0.10) : 0.20;
      const ly = horiz ? 0.10 : 0.18;
      addBox(x, y, z, lx, ly, lz, horiz);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.castShadow = true;
  mesh.userData.noBatch = true;
  mesh.name = 'mintIronChains';
  return mesh;
}

/** Build ONE merged cool dark-slate flagstone cover mesh for all Phase-1 collapsible `,` cells (only +1 draw call in Phase 1!). */
function buildStaticSlabsMesh(rects: Rect[]): THREE.Mesh | null {
  if (!rects.length) return null;
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], idx: number[] = [];
  // Cool dark slate-gray flagstones matching ly_mint floor with very subtle seam contrast (no distracting grid noise)
  const cTop = new THREE.Color(0x434a54), cAlt = new THREE.Color(0x3e454e), cCrack = new THREE.Color(0x30363f), cSide = new THREE.Color(0x282d35);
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
      pushQuad([x0, yTop - 0.002, z1], [x1, yTop - 0.002, z1], [x1, yTop - 0.002, z0], [x0, yTop - 0.002, z0], [0, 1, 0], cCrack);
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
  mesh.userData.noBatch = true;
  mesh.name = 'mintFloorStatic';
  return mesh;
}

/** Partition collapsible rects into chunky 2×1 cell thick tumbling masonry slabs ordered strictly North -> South! */
function sliceIntoWaveSlabs(rects: Rect[]): Array<{ rect: Rect; wave: number }> {
  const out: Array<{ rect: Rect; wave: number }> = [];
  for (const r of rects) {
    const nz = Math.max(1, Math.round((r.z1 - r.z0) / MAP_CELL));
    const dz = (r.z1 - r.z0) / nz;
    for (let j = 0; j < nz; j++) {
      const z0 = r.z0 + j * dz, z1 = z0 + dz;
      const zMid = (z0 + z1) * 0.5;
      // Split into chunky 2-to-3 cell wide slabs so individual thick stone blocks visibly flip & splash into the copper!
      const nx = Math.max(1, Math.round((r.x1 - r.x0) / (MAP_CELL * 2.1)));
      const dx = (r.x1 - r.x0) / nx;
      // Strictly North -> South waves: r6 (-5.88), r7 (-3.92), r8 (-1.96), r10 (+1.96), r11 (+3.92), r12-13 (+5.88..+7.84)
      const wave = zMid < -4.9 ? 0 : zMid < -2.9 ? 1 : zMid < 0.0 ? 2 : zMid < 2.9 ? 3 : zMid < 4.9 ? 4 : 5;
      for (let i = 0; i < nx; i++) {
        out.push({ rect: { x0: r.x0 + i * dx, x1: r.x0 + (i + 1) * dx, z0, z1 }, wave });
      }
    }
  }
  return out;
}

export class MintSetpiece {
  private group = new THREE.Group();
  private torsoGroup: THREE.Group;
  private headGroup: THREE.Group;
  private headChains: THREE.Mesh;
  private torsoChain: THREE.Mesh;
  private cutLight: THREE.PointLight;
  private staticSlabs: THREE.Mesh | null = null;
  private headSolid: Solid;
  private extraSolids: Solid[] = [];
  private waveSlabs: Array<{ piece: Piece | null; rect: Rect; wave: number; sunk: boolean }> = [];
  private dripT = 0;

  // Intro camera state (~2.25s over-the-shoulder reveal)
  introActive = false;
  introT = 0;
  private readonly introDur = 2.25;

  // Phase 2 shift state (~3.85s: chains snap + head rolls + thick slabs flip/splash N->S + molten climax flare & crisp half-beat hold!)
  shiftActive = false;
  shifted = false;
  shiftT = 0;
  private readonly shiftDur = 3.85;
  private chainsSnapped = false;
  private slabsStarted = false;
  private bouncesDone = 0;
  private headSettled = false;
  private climaxFired = false;

  constructor(private host: MintHost, playIntro: boolean) {
    this.group.name = 'mintSetpiece';
    this.torsoGroup = buildTorsoAndHand();
    this.headGroup = buildColossusHead();

    // Orthogonal axis-aligned forged iron mooring chains (running straight along Z to north parapet & straight along X to east pier — zero staircase diagonals!)
    this.headChains = buildChainsMesh([
      [V3(4.55, 0.85, -18.25), V3(4.55, 1.95, -15.45), 0.22],
      [V3(5.65, 0.85, -18.25), V3(5.65, 1.65, -15.35), 0.20],
      [V3(12.80, 2.25, -14.75), V3(5.95, 1.80, -14.75), 0.36],
    ]);
    this.torsoChain = buildChainsMesh([
      [V3(-0.6, 0.85, -18.25), V3(-0.6, 1.65, -16.15), 0.16],
      [V3(-12.6, 2.60, -14.80), V3(-3.8, 1.25, -14.80), 0.42],
    ]);

    // Dedicated warm molten-orange point light at the sawn melted waist (illuminates bronze flank, palm & surrounding stone!)
    this.cutLight = new THREE.PointLight(0xff8014, 4.4, 11, 1.5);
    this.cutLight.position.set(-3.7, 0.95, -13.6);

    this.group.add(this.torsoGroup, this.headGroup, this.headChains, this.torsoChain, this.cutLight);

    // Phase-1 static cool-slate cover slabs over all `,` collapsible pits (1 draw call!)
    const coll = host.sp.fixed?.collapsible ?? [];
    this.staticSlabs = buildStaticSlabsMesh(coll);
    if (this.staticSlabs) this.group.add(this.staticSlabs);

    host.root.add(this.group);

    // Register real gameplay cover solids for torso, outstretched arm, jumpable giant open palm, and movable head!
    // All positioned in the north third (z = -16.6 .. -10.8) so south two-thirds stays wide open for Yan Hu's charges!
    const sTorso = host.solids.add({ kind: 'cover', shape: 'box', x: -0.4, z: -14.8, hx: 3.6, hz: 1.55, maxY: 2.15, baseY: 0, slam: true });
    const sArm   = host.solids.add({ kind: 'cover', shape: 'box', x: -1.6, z: -12.4, hx: 2.3, hz: 0.65, maxY: 1.05, baseY: 0, slam: true });
    const sPalm  = host.solids.add({ kind: 'cover', shape: 'box', x: -6.1, z: -12.2, hx: 1.85, hz: 1.15, maxY: 0.60, baseY: 0, slam: true });
    this.extraSolids.push(sTorso, sArm, sPalm);
    this.headSolid = host.solids.add({ kind: 'cover', shape: 'box', x: HEAD_START.x, z: HEAD_START.z, hx: 1.15, hz: 1.15, maxY: 3.1, baseY: 0, slam: true });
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

  /** Trigger Yan Hu's Phase-2 battlefield collapse setpiece! */
  startShift() {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.shiftActive = true;
    this.shiftT = 0;
    this.chainsSnapped = false;
    this.slabsStarted = false;
    this.bouncesDone = 0;
    this.headSettled = false;
    this.climaxFired = false;
    this.host.setHeroInv(25);
    cue('roar', 1.0);
    shake(0.35 * TUNE.shake);
  }

  /** Skip the Phase-2 cutscene cleanly: immediately finalize head roll, floor collapse, and hero safety! */
  skipShift() {
    if (!this.shiftActive) return;
    if (!this.chainsSnapped) this.doSnapChains();
    if (!this.headSettled) this.settleHead();
    if (this.staticSlabs) {
      this.staticSlabs.parent?.remove(this.staticSlabs);
      this.staticSlabs.geometry.dispose();
      this.staticSlabs = null;
    }
    const coll = this.host.sp.fixed?.collapsible ?? [];
    for (const r of coll) this.host.grid.setPit(r, 'molten');
    for (const ws of this.waveSlabs) {
      if (ws.piece && ws.piece.state !== 'gone') this.host.blocks.removePiece(ws.piece);
      ws.sunk = true;
    }
    this.host.refreshNav();
    this.ensureHeroSafe();
    this.shiftActive = false;
    this.shifted = true;
    this.host.setHeroInv(0.75);
  }

  private doSnapChains() {
    this.chainsSnapped = true;
    this.headChains.visible = false;
    cue('ropeSnap', 1.0);
    cue('wallSlam', 0.85);
    shake(0.42 * TUNE.shake);
    for (const pt of [V3(4.6, 1.9, -15.4), V3(8.4, 2.0, -14.75), V3(5.6, 1.5, -16.8)]) {
      this.host.blocks.debris.burst(pt, [LY.iron, LY.ironL, 0xffa824], { n: 10, big: 3, speed: 4.6, up: 3.5, spread: 0.6, size: 0.09, floor: 0 });
      fxSparks(pt, 0xffc438, 18, 6.5, { life: 0.45 });
    }
    fxFlare(V3(5.1, 1.9, -15.0), 0xffaa28, 2.2, 0.3);
    this.headSolid.on = false;
    this.host.refreshNav();
  }

  private beginSlabCollapse() {
    this.slabsStarted = true;
    if (this.staticSlabs) {
      this.staticSlabs.parent?.remove(this.staticSlabs);
      this.staticSlabs.geometry.dispose();
      this.staticSlabs = null;
    }
    const coll = this.host.sp.fixed?.collapsible ?? [];
    const chunks = sliceIntoWaveSlabs(coll);
    this.waveSlabs = chunks.map(({ rect, wave }) => {
      // Thick 6-voxel (0.42m) dark-slate stone slabs matching the cool dais flagstones cleanly (no noisy mini-checkerboard!)
      const p = this.host.blocks.addFloor({
        rect, pit: 'molten', thick: 6,
        top: (ix, iz) => (ix % 28 === 0 || iz % 24 === 0) ? 0x323842 : (((Math.floor(ix / 28) + Math.floor(iz / 24)) & 1) ? 0x434a54 : 0x3e454e),
        side: 0x262b32,
      });
      if (p) {
        this.host.blocks.sink(p, {
          warn: 0.44,
          delay: wave * 0.21,
          tumble: true,
          quietWarn: true,
          splash: SLAB_SPLASH,
        });
      }
      return { piece: p, rect, wave, sunk: false };
    });
  }

  private settleHead() {
    this.headSettled = true;
    this.headGroup.position.set(HEAD_END.x, 1.36, HEAD_END.z);
    // Reclined slightly backward on South Island so the sculpted bronze face reads clearly to the 35° camera!
    this.headGroup.rotation.set(-0.46, -0.48, 0.16);
    this.headSolid.x = HEAD_END.x;
    this.headSolid.z = HEAD_END.z;
    this.headSolid.on = true;
    this.host.refreshNav();
    this.host.blocks.scar(HEAD_END.x, HEAD_END.z, 'slam', { r: 2.1 });
    fxSmoke(V3(HEAD_END.x, 0.35, HEAD_END.z), 0x6a6e76, 12, { r: 1.4, spd: 2.2, up: 0.9, s: 0.55, life: 0.85 });
    fxSparks(V3(HEAD_END.x, 0.5, HEAD_END.z), 0xffb838, 16, 5.5);
    cue('wallSlam', 1.0);
    shake(0.45 * TUNE.shake);
  }

  /** Climax beat: once all floor slabs plunge, the entire molten sea flares bright orange-gold & heatwave blows voxel embers skyward! */
  private fireClimaxHeatwave() {
    this.climaxFired = true;
    this.host.flareCopper?.(1.0);
    cue('roar', 0.85);
    cue('wallSlam', 0.75);
    shake(0.38 * TUNE.shake);
    // Sweeping curtain of bright orange & gold voxel embers + chunky rising heatwave blocks across all 3 molten basins!
    for (let x = -12.5; x <= 12.5; x += 3.2) {
      for (const z of [-4.8, 0.0, 4.8]) {
        const pt = V3(x, -0.35, z);
        fxEmbers(pt, 0xff9a18, 10, { r: 1.5, up: 5.4, life: 1.05 });
        this.host.blocks.debris.burst(pt, [0xd26808, 0xff9810, 0xffd236, 0xffe978], {
          n: 5, big: 2, speed: 1.6, up: 6.4, spread: 1.4, size: 0.11, floor: -0.68,
        });
      }
    }
    fxRing(V3(0, -0.35, 0.0), 0xffb424, 5.2, { life: 0.55, width: 0.32, fill: 0.08 });
    fxRing(V3(-10.5, -0.35, 0.0), 0xffa018, 2.8, { life: 0.48, width: 0.24, fill: 0.06 });
    fxRing(V3(10.5, -0.35, 0.0), 0xffa018, 2.8, { life: 0.48, width: 0.24, fill: 0.06 });
    fxFlare(V3(0, 0.5, 0.0), 0xffa818, 4.6, 0.54);
  }

  /** Guarantee hero never finishes Phase-2 shift standing on a molten pit or inside the rolled head. */
  private ensureHeroSafe() {
    const hp = this.host.heroPos();
    const g = this.host.grid;
    const inPit = !!g.pitAt(hp.x, hp.z) || g.at(hp.x, hp.z) !== FLOOR;
    const inHead = Math.abs(hp.x - HEAD_END.x) < 1.8 && Math.abs(hp.z - HEAD_END.z) < 1.8;
    if (!inPit && !inHead) return;
    const anchors: Array<[number, number]> = [
      [-0.6, 12.2],    // South Island center
      [-4.2, 12.6],    // South Island west
      [-0.8, -9.2],    // North Island center (clear of colossus!)
      [8.2, -9.6],     // North Island east
      [-16.8, 0.0],    // West Island
      [16.8, 0.0],     // East Island
    ];
    let best = anchors[0], bd = Infinity;
    for (const a of anchors) {
      const d = Math.hypot(a[0] - hp.x, a[1] - hp.z);
      if (d < bd) { bd = d; best = a; }
    }
    this.host.placeHeroSafe(best[0], best[1]);
    fxRing(V3(best[0], 0.06, best[1]), 0xe8f4ff, 1.2, { life: 0.45 } as never);
  }

  update(dt: number, skipPressed: boolean) {
    // Ambient molten copper sparks rising from the colossus's glowing sawn waist!
    this.dripT -= dt;
    if (this.dripT <= 0) {
      this.dripT = 0.24;
      fxEmbers(V3(-3.6 + Math.random() * 0.7, 0.22, -13.0), 0xff9218, 2, { r: 0.22, up: 0.85, life: 0.55 });
      if (Math.random() < 0.45) fxEmbers(V3(-2.6, 0.16, -12.9), 0xffbc28, 1, { r: 0.14, up: 0.65, life: 0.5 });
    }

    // 1) Entry intro camera reveal (~2.25s, skippable after 0.25s)
    if (this.introActive) {
      this.introT += dt;
      if ((skipPressed && this.introT > 0.25) || this.introT >= this.introDur) {
        this.introActive = false;
      }
    }

    // 2) Phase-2 collapse setpiece (~3.65s, skippable after 0.45s)
    if (this.shiftActive) {
      this.shiftT += dt;
      this.host.setHeroInv(25);
      if (skipPressed && this.shiftT > 0.45) {
        this.skipShift();
        return;
      }
      if (!this.chainsSnapped && this.shiftT >= 0.50) this.doSnapChains();

      // Animate rolling 3.36m sculpted bronze head (0.54s -> 1.82s) down the east causeway to South Island!
      if (this.chainsSnapped && !this.headSettled) {
        const u = Math.max(0, Math.min(1, (this.shiftT - 0.54) / 1.28));
        const e = u < 0.88 ? u / 0.88 : 1;
        // Arc onto the east stone bridge (x ≈ +6.86) as it thunders southward
        const arcX = Math.sin(e * Math.PI) * 2.75;
        const hx = HEAD_START.x + (HEAD_END.x - HEAD_START.x) * e + arcX;
        const hz = HEAD_START.z + (HEAD_END.z - HEAD_START.z) * e;
        const bounce = Math.abs(Math.sin(e * Math.PI * 3)) * (1 - e * 0.62) * 0.78;
        this.headGroup.position.set(hx, 1.38 + bounce, hz);
        this.headGroup.rotation.set(-0.44 + e * Math.PI * 2.0, -0.28 - 0.20 * e, 0.22 - 0.06 * e + Math.sin(e * Math.PI * 3) * 0.16);

        const bounceIdx = Math.floor(e * 3);
        if (bounceIdx > this.bouncesDone && bounceIdx < 3) {
          this.bouncesDone = bounceIdx;
          shake(0.28 * TUNE.shake);
          cue('wallSlam', 0.72);
          fxSmoke(V3(hx, 0.2, hz), 0x6a6e76, 7, { r: 0.9, spd: 1.8, up: 0.7, s: 0.45, life: 0.7 });
          fxSparks(V3(hx, 0.35, hz), 0xffb028, 10, 4.5);
          this.host.blocks.scar(hx, hz, 'slam', { r: 1.4 });
        }
        if (u >= 1) this.settleHead();
      }

      // Start the North -> South tumbling thick-slab collapse waves at t = 0.85s
      if (!this.slabsStarted && this.shiftT >= 0.85) this.beginSlabCollapse();

      // Emit fiery orange voxel rings & ember splashes as each slab plunges!
      for (const ws of this.waveSlabs) {
        if (!ws.sunk && ws.piece && ws.piece.state === 'going') {
          ws.sunk = true;
          const cx = (ws.rect.x0 + ws.rect.x1) * 0.5, cz = (ws.rect.z0 + ws.rect.z1) * 0.5;
          fxEmbers(V3(cx, -0.22, cz), 0xff9414, 9, { r: 1.1, up: 3.1, life: 0.78 });
          fxRing(V3(cx, -0.45, cz), 0xffa820, 0.95, { life: 0.38, width: 0.22, fill: 0.08 });
        }
      }

      // Climax beat right as the final wave splashes into the copper (t = 2.72s): whole molten sea flares + rising ember curtain!
      if (!this.climaxFired && this.shiftT >= 2.72) this.fireClimaxHeatwave();

      if (this.shiftT >= this.shiftDur) {
        this.ensureHeroSafe();
        this.shiftActive = false;
        this.shifted = true;
        this.host.setHeroInv(0.75);
      }
    }
  }

  /** Compute blended camera framing during intro reveal or Phase-2 collapse; returns null during regular combat. */
  camPose(normal: MintCam): MintCam | null {
    if (this.introActive) {
      const hp = this.host.heroPos();
      const shotBase = V3(hp.x - 1.35, 2.55, hp.z + 3.85);
      const shotLook = V3(-0.35, 0.45, -18.5);
      const shotFov = 54;
      const midBase = V3(hp.x * 0.5, 5.8, hp.z + 8.6);
      const midLook = V3(0.0, -0.1, -13.5);
      const midFov = 50;

      if (this.introT < 1.05) {
        const p = smooth(this.introT / 1.05);
        return {
          base: shotBase.clone().lerp(V3(hp.x - 0.9, 2.85, hp.z + 4.35), p),
          look: shotLook.clone().lerp(V3(0.0, 0.3, -17.0), p),
          fov: shotFov - 1.5 * p,
        };
      }
      if (this.introT < 1.55) {
        const p = smooth((this.introT - 1.05) / 0.50);
        return {
          base: V3(hp.x - 0.9, 2.85, hp.z + 4.35).lerp(midBase, p),
          look: V3(0.0, 0.3, -17.0).lerp(midLook, p),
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
      const wideBase = V3(0.0, 18.8, 23.0);
      const wideLook = V3(0.0, -0.6, -3.5);
      const wideFov = 50;
      const holdBase = V3(0.0, 17.8, 24.4);
      const holdLook = V3(0.0, -0.4, -0.6);
      if (this.shiftT < 0.48) {
        const p = smooth(this.shiftT / 0.48);
        return {
          base: normal.base.clone().lerp(wideBase, p),
          look: normal.look.clone().lerp(wideLook, p),
          fov: normal.fov + (wideFov - normal.fov) * p,
        };
      }
      if (this.shiftT < 2.70) {
        const k = smooth((this.shiftT - 0.48) / (2.70 - 0.48));
        return {
          base: wideBase.clone().lerp(holdBase, k),
          look: wideLook.clone().lerp(holdLook, k),
          fov: wideFov,
        };
      }
      // Half-beat hold (2.70s -> 3.30s) right at the climax molten sea flare + rising heatwave embers!
      if (this.shiftT < 3.30) {
        return {
          base: holdBase.clone(),
          look: holdLook.clone(),
          fov: wideFov,
        };
      }
      const p = smooth((this.shiftT - 3.30) / (this.shiftDur - 3.30));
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
      headPos: [
        +this.headGroup.position.x.toFixed(2),
        +this.headGroup.position.y.toFixed(2),
        +this.headGroup.position.z.toFixed(2),
      ],
    };
  }

  dispose() {
    this.headSolid.on = false;
    for (const s of this.extraSolids) s.on = false;
    this.extraSolids = [];
    this.group.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry?.dispose();
        const mat = o.material;
        if (Array.isArray(mat)) mat.forEach(m => m.dispose());
        else mat?.dispose();
      }
    });
    this.group.parent?.remove(this.group);
    this.staticSlabs = null;
  }
}
