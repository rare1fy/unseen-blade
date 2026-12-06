// 12-05 首领场样板（洛阳铸钱场 · 阎虎）：
//   1. 大：场地北边三分之一（北栏杆前）横卧十五米半熔汉代十二金人——歪斜的平顶冠雕塑巨首 + 宽肩交领札甲躯干 + 锯开流铜的暗红发光腰口 + 伸出的铠甲巨臂与五指分开的朝上巨掌（主角可跳站掌心）+ 正交锚定铁链
//   2. 进场亮相镜头：约 2.25 秒低机位过肩俯瞰高台、铜人、高炉与台外三层火城，按任意键可跳过，不黏手
//   3. 变：阎虎 60% 血转二阶段时约 3.65 秒转场演出——镜头拉高 → 砸断铁链、巨首滚落南岛新掩体位 → 地面 `,` 块由北向南先亮白边轻抖、再化为有厚度的深灰石板翻滚沉入熔铜并溅起橙色方块 → 全部塌完时铜水整片亮起一次、热浪把余烬方块往上吹、镜头停半拍再回战斗视角
import * as THREE from 'three';
import { V3, camera as worldCamera } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { MAP_CELL } from '../asm/roomMaps';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import { LY } from '../asm/luoyang/ly_kit';
import type { Rect } from '../asm/types';
import type { BattleActor } from '../bestiary/battle';
import type { Blocks, Piece } from './blocks';
import type { Solids, Solid } from './solids';
import { fxEmbers, fxFlare, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { TUNE } from './tune';
import { CINE_LENS } from '../look/cineLens';
import { CineShotPlayer, type CineShotKnot, type CineShotImpulse, type CineShotPose } from './cineShot';
import type { UiLayer } from '../ui3d/layer';
import {
  SetpieceQteChain,
  type SetpieceQteHudState,
  type SetpieceQteInputSnap,
  type SetpieceQteMode,
  type SetpieceQteResult,
} from './setpieceQte';
import type { BtnName } from './input';
import { MoltenCopperSystem, ForgedIronChainRig, VoxelBoxBatch } from './elementFx';
import { MintQteChoreo } from './mintQteChoreo';
import { setMintVistaCollapse, updateMintVistaAtmos } from '../asm/luoyang/mint_vista';
import { MintSkySystem, type MintDramaStage, type MintStageExtra } from '../look/mintSky';
import { setVolumetricSky } from '../look/volumetricClouds';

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
  heroActor?: () => BattleActor | null;
  setHeroScriptPose?: (fn: (() => void) | null) => void;
  resetHeroMotion?: () => void;
  placeHeroSafe: (x: number, z: number) => void;
  bossPos: () => THREE.Vector3 | null;
  bossActor?: () => BattleActor | null;
  minions?: () => Array<{ id: number; a: BattleActor; pos: THREE.Vector3 }>;
  setHeroInv: (s: number) => void;
  flareCopper?: (strength?: number) => void;
  setCopperState?: (rise: number, crack: number) => void;
  uiLayer?: UiLayer;
  onVibrate?: (level: 'light' | 'medium' | 'heavy') => void;
  onQteMissDamage?: (dmg: number) => void;
  onQteComplete?: (res: SetpieceQteResult) => void;
}

export type MintCam = CineShotPose;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (t: number) => { const c = clamp01(t); return c * c * (3 - 2 * c); };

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
  // Heavy flared bronze wrist bracer (connects seamlessly to the separate articulated Giant Open Palm!)
  bx(-30, 0, 15, -26, 8, 25, BZ.dark);
  bx(-29, 9, 16, -27, 9, 24, BZ.trim);
  bx(-29, 2, 24, -27, 5, 25, BZ.bakedL);

  // Heavy dark-slate stone chock blocks wedged cleanly under the fallen shoulders so the colossus sits grounded
  bx(14, 0, -17, 22, 3, -14, 0x2a3038);
  bx(-8, 0, -14, 2, 3, -11, 0x2a3038);

  const g = finishVox(w, 1.45);
  g.position.copy(BODY_POS);
  g.name = 'mintColossusBody';
  return g;
}

/** Build the Colossus's separate Giant Upward-Facing Dark-Bronze Open Palm & 5 Cupped Articulated Fingers:
 *  - Separated from torsoGroup so torso softening never sinks the palm into the stone floor;
 *  - Crisp dark antique bronze silhouette (deep/dark/body + verdigris patina palm creases & knuckle joints) so it reads unmistakably as a monumental hand — NEVER glowing yellow steps;
 *  - Warm molten-copper orange under-lighting strictly along the bottom underside (y=0..2);
 *  - Supports a tactile physical landing dip when Liu Bai touches down in Beat 2! */
function buildGiantPalm(): THREE.Group {
  const w = new VoxWorld(COL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };

  // 1) Broad Dark-Bronze Palm Base (x = -48..-30, z = +13..+28, flat landing deck at y = 0.60m = 5 voxels!)
  bx(-48, 0, 13, -30, 4, 28, BZ.dark);
  bx(-48, 0, 13, -30, 1, 28, BZ.deep);
  // Warm molten-copper bounce strictly along the lower outer underside facing south/west molten trench!
  bx(-48, 0, 27, -30, 2, 28, BZ.baked);
  bx(-47, 0, 28, -31, 1, 28, BZ.bakedL);
  bx(-48, 0, 14, -47, 2, 27, BZ.baked);
  // Sculpted dark-bronze palm anatomy: raised heel, thumb mound (thenar), outer ulnar rim & recessed dark palm hollow!
  bx(-35, 5, 14, -30, 5, 27, BZ.body);      // heel of palm
  bx(-43, 5, 23, -33, 5, 28, BZ.body);      // thenar thumb pad
  bx(-48, 5, 13, -44, 5, 27, BZ.body);      // knuckle mound across base of 4 fingers
  bx(-47, 5, 13, -31, 5, 15, BZ.body);      // outer pinky-side palm ridge
  bx(-44, 4, 16, -35, 4, 23, BZ.deep);      // deep dark recessed palm hollow (clear contrast against standing hero!)
  bx(-43, 4, 19, -36, 4, 20, BZ.patina);    // oxidized verdigris palm lifeline crease
  bx(-41, 4, 16, -40, 4, 22, BZ.patina);    // cross palm crease
  bx(-34, 5, 16, -31, 5, 25, BZ.lit);       // subtle burnished bronze bevel on heel

  // 2) Cupped Splayed Thumb extending South-Southeast (+Z = 29..41) — rises to y = 8 voxels (0.96m) so silhouette reads immediately!
  bx(-37, 0, 29, -31, 4, 34, BZ.dark);
  bx(-37, 0, 29, -31, 1, 34, BZ.baked);     // molten under-glow along underside
  bx(-36, 5, 29, -32, 5, 33, BZ.body);
  bx(-37, 4, 34, -31, 5, 34, BZ.deep);      // crisp thumb knuckle crease
  bx(-38, 1, 35, -32, 6, 39, BZ.dark);
  bx(-38, 1, 35, -32, 2, 39, BZ.bakedL);    // underlit bottom edge
  bx(-37, 6, 35, -33, 7, 38, BZ.body);
  bx(-38, 3, 39, -32, 8, 41, BZ.dark);      // upturned cupped thumb tip silhouette!
  bx(-37, 8, 39, -33, 8, 41, BZ.lit);       // crisp bronze rim along upturned tip

  // 3) Four Distinct Separated Cupped Fingers extending West (-X = -49..-70), 2-voxel open air gap between EVERY finger!
  //    Each finger steps upward across 3 articulated phalanges (proximal -> middle -> high upturned fingertip y = 7..9 = 0.84..1.08m)
  //    creating an unmistakable dark-bronze 5-fingered hand silhouette from EVERY camera angle!
  const fingers: ReadonlyArray<readonly [number, number, number]> = [
    [25, 18, 8], // Index  (z = 25..27, upturned to y=8)
    [20, 21, 9], // Middle (z = 20..22, longest & highest cupped tip y=9!)
    [15, 19, 8], // Ring   (z = 15..17, upturned to y=8)
    [10, 14, 7], // Pinky  (z = 10..12, upturned to y=7)
  ];
  for (const [fz, len, tipTop] of fingers) {
    const p1 = -49 - Math.round(len * 0.36);
    const p2 = -49 - Math.round(len * 0.70);
    const p3 = -49 - len;
    // Proximal phalanx (y = 0..4, dark bronze + warm molten underside!)
    bx(p1, 0, fz, -49, 4, fz + 2, BZ.dark);
    bx(p1, 0, fz, -49, 1, fz + 2, BZ.baked);
    bx(p1 + 1, 4, fz, -49, 4, fz + 2, BZ.body);
    bx(p1, 3, fz, p1, 4, fz + 2, BZ.deep);       // 1st knuckle crease
    bx(p1 + 1, 3, fz, p1 + 1, 4, fz + 2, BZ.patina);
    // Middle phalanx (curls upward y = 1..6)
    bx(p2, 1, fz, p1 - 1, 5, fz + 2, BZ.dark);
    bx(p2, 1, fz, p1 - 1, 2, fz + 2, BZ.bakedL); // warm molten glow under curled finger!
    bx(p2 + 1, 5, fz, p1 - 1, 6, fz + 2, BZ.body);
    bx(p2, 4, fz, p2, 6, fz + 2, BZ.deep);       // 2nd knuckle crease
    // Distal phalanx + proud upturned cupped fingertip (y = 2..tipTop)
    bx(p3, 2, fz, p2 - 1, tipTop, fz + 2, BZ.dark);
    bx(p3, 2, fz, p2 - 1, 3, fz + 2, BZ.bakedL); // warm fire catch under fingertip
    bx(p3, tipTop, fz, p2 - 1, tipTop, fz + 2, BZ.lit); // subtle dark-bronze top bevel
    if (fz >= 24) bx(p3, 1, fz + 2, -49, 3, fz + 2, BZ.baked); // warm fire bounce on south index flank
  }

  const g = finishVox(w, 1.35);
  g.position.copy(BODY_POS);
  g.name = 'mintColossusPalm';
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

interface RingSlabRec {
  rect: Rect;
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  /** Time (seconds on 12s shift timeline) when molten cracks start glowing around this slab */
  glowAt: number;
  /** Time when viscous copper beneath heaves & tilts the slab upward */
  tiltAt: number;
  /** Time when the tilted slab slides/plunges into the molten copper */
  plungeAt: number;
  tiltAxisX: number;
  tiltAxisZ: number;
  slideX: number;
  slideZ: number;
  pitted: boolean;
  splashed: boolean;
}

/**
 * Single-draw-call batched collapsing flagstone field + 1-draw-call rising molten crack seams (only 2 draw calls total vs ~60!).
 * Orders slabs outward-to-inward following the orbiting camera direction:
 *   1. Molten orange-gold light wells up along the slab's perimeter cracks;
 *   2. Rising viscous copper heaves & tilts the thick stone slab upward (+0.18..0.28m, 10–18°);
 *   3. The tilted slab slides & plunges into the copper, triggering heavy molten glob splashes and updating FloorGrid!
 */
class RingSlabCollapseField {
  readonly group = new THREE.Group();
  readonly slabMesh: THREE.Mesh;
  readonly seamBatch: VoxelBoxBatch;
  private readonly slabs: RingSlabRec[] = [];
  private readonly posAttr: THREE.Float32BufferAttribute;
  private readonly nrmAttr: THREE.Float32BufferAttribute;
  private readonly colAttr: THREE.Float32BufferAttribute;

  constructor(rects: Rect[], parent: THREE.Object3D) {
    this.group.name = 'mintRingSlabs';
    const HERO_X = -4.8, HERO_Z = -3.6;

    // Partition collapsible rects into chunky ~2×1 cell thick stone slabs
    const raw: Rect[] = [];
    for (const r of rects) {
      const nz = Math.max(1, Math.round((r.z1 - r.z0) / MAP_CELL));
      const dz = (r.z1 - r.z0) / nz;
      const nx = Math.max(1, Math.round((r.x1 - r.x0) / (MAP_CELL * 2.05)));
      const dx = (r.x1 - r.x0) / nx;
      for (let j = 0; j < nz; j++) {
        const z0 = r.z0 + j * dz, z1 = z0 + dz;
        for (let i = 0; i < nx; i++) {
          raw.push({ x0: r.x0 + i * dx, x1: r.x0 + (i + 1) * dx, z0, z1 });
        }
      }
    }

    // Order outward-to-inward following the orbiting camera sweep (South/SE -> SW -> West -> NW -> inner rings -> Hero's slab at Beat 1!)
    for (const rect of raw) {
      const cx = (rect.x0 + rect.x1) * 0.5;
      const cz = (rect.z0 + rect.z1) * 0.5;
      const hx = (rect.x1 - rect.x0) * 0.5 - 0.03;
      const hz = (rect.z1 - rect.z0) * 0.5 - 0.03;
      const distFromHero = Math.hypot(cx - HERO_X, cz - HERO_Z);
      const isHeroSlab = distFromHero < 1.85;
      const radialDist = Math.hypot(cx * 0.72, cz * 1.15); // distance from arena center (outer ring sinks first!)
      // Angle around arena following camera orbit (-180..+180 -> 0..1 sweeping SE -> S -> SW -> W -> NW -> N -> E)
      const orbitAng = ((Math.atan2(cx, cz) + Math.PI * 0.75) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      const orbitFrac = orbitAng / (Math.PI * 2);

      let tiltAt: number;
      if (isHeroSlab) {
        // Slab right under Liu Bai tilts sharply at t = 2.24s right before Beat 1 Dash (2.60s) and plunges right after she dashes off!
        tiltAt = 2.24;
      } else {
        // Outer rings collapse earliest (1.45..3.2s), inner rings sweep inward following the camera orbit (2.8..5.75s)
        const outerScore = Math.max(0, Math.min(1, 1.0 - (radialDist - 3.0) / 10.5)); // 0 = outermost, 1 = innermost
        tiltAt = 1.48 + outerScore * 2.65 + orbitFrac * 1.65;
      }

      const dirX = cx >= 0 ? 1 : -1;
      const dirZ = cz >= 0 ? 1 : -1;
      this.slabs.push({
        rect, cx, cz, hx, hz,
        glowAt: Math.max(0.55, tiltAt - 0.58),
        tiltAt,
        plungeAt: isHeroSlab ? 2.74 : tiltAt + 0.44,
        tiltAxisX: dirZ * (0.75 + ((Math.abs(Math.round(cx)) % 3) * 0.15)),
        tiltAxisZ: -dirX * (0.65 + ((Math.abs(Math.round(cz)) % 3) * 0.15)),
        slideX: -cx * 0.06,
        slideZ: -cz * 0.05,
        pitted: false,
        splashed: false,
      });
    }

    const n = Math.max(1, this.slabs.length);
    const vCount = n * 24; // 6 faces × 4 verts per slab
    const pos = new Float32Array(vCount * 3);
    const nrm = new Float32Array(vCount * 3);
    const col = new Float32Array(vCount * 3);
    const idx = new Uint16Array(n * 36);
    const cTopA = new THREE.Color(0x434a54), cTopB = new THREE.Color(0x3e454e), cSide = new THREE.Color(0x262b32), cBot = new THREE.Color(0x7c3410);

    for (let s = 0; s < n; s++) {
      const topC = (s & 1) ? cTopA : cTopB;
      const faceCols = [topC, cBot, cSide, cSide, cSide, cSide];
      for (let f = 0; f < 6; f++) {
        const vb = s * 24 + f * 4;
        const ib = s * 36 + f * 6;
        idx[ib] = vb; idx[ib + 1] = vb + 1; idx[ib + 2] = vb + 2;
        idx[ib + 3] = vb; idx[ib + 4] = vb + 2; idx[ib + 5] = vb + 3;
        const fc = faceCols[f];
        for (let k = 0; k < 4; k++) {
          const co = (vb + k) * 3;
          col[co] = fc.r; col[co + 1] = fc.g; col[co + 2] = fc.b;
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.Float32BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.nrmAttr = new THREE.Float32BufferAttribute(nrm, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.Float32BufferAttribute(col, 3);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('normal', this.nrmAttr);
    geo.setAttribute('color', this.colAttr);
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.slabMesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.slabMesh.receiveShadow = true;
    this.slabMesh.frustumCulled = false;
    this.slabMesh.userData.noBatch = true;
    this.slabMesh.name = 'mintCollapsingSlabs';

    this.seamBatch = new VoxelBoxBatch(Math.max(128, n * 4), {
      name: 'mintSlabCrackGlow',
      emissive: true,
      shade: false,
      toneMapped: false,
    });

    this.group.add(this.slabMesh, this.seamBatch.mesh);
    this.group.visible = false;
    parent.add(this.group);
    this.update(0, () => {});
  }

  private writeSlab(
    idx: number,
    cx: number, cy: number, cz: number,
    hx: number, hy: number, hz: number,
    rx: number, rz: number,
    visible: boolean,
  ) {
    const P = this.posAttr.array as Float32Array;
    const N = this.nrmAttr.array as Float32Array;
    if (!visible) {
      const base = idx * 24 * 3;
      for (let i = 0; i < 72; i++) P[base + i] = 0;
      return;
    }
    const cxR = Math.cos(rx), sxR = Math.sin(rx);
    const czR = Math.cos(rz), szR = Math.sin(rz);
    const xform = (lx: number, ly: number, lz: number, out: Float32Array, off: number) => {
      // Rotate Z then X
      const x1 = lx * czR - ly * szR;
      const y1 = lx * szR + ly * czR;
      const y2 = y1 * cxR - lz * sxR;
      const z2 = y1 * sxR + lz * cxR;
      out[off] = cx + x1;
      out[off + 1] = cy + y2;
      out[off + 2] = cz + z2;
    };
    const xformN = (nx: number, ny: number, nz: number, out: Float32Array, off: number) => {
      const x1 = nx * czR - ny * szR;
      const y1 = nx * szR + ny * czR;
      const y2 = y1 * cxR - nz * sxR;
      const z2 = y1 * sxR + nz * cxR;
      out[off] = x1; out[off + 1] = y2; out[off + 2] = z2;
    };
    const faces: ReadonlyArray<{ pts: readonly [number, number, number][]; n: readonly [number, number, number] }> = [
      { pts: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]], n: [0, 1, 0] },
      { pts: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]], n: [0, -1, 0] },
      { pts: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]], n: [0, 0, 1] },
      { pts: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]], n: [0, 0, -1] },
      { pts: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]], n: [1, 0, 0] },
      { pts: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]], n: [-1, 0, 0] },
    ];
    for (let f = 0; f < 6; f++) {
      const face = faces[f];
      const vb = idx * 24 + f * 4;
      for (let k = 0; k < 4; k++) {
        const pt = face.pts[k];
        const o = (vb + k) * 3;
        xform(pt[0], pt[1], pt[2], P, o);
        xformN(face.n[0], face.n[1], face.n[2], N, o);
      }
    }
  }

  /** Advance slab upheaval, glowing molten crack seams, and slide-plunge at timeline timestamp `t`. */
  update(t: number, onPlunge: (rect: Rect, cx: number, cz: number) => void) {
    const hy = 0.21; // 6-voxel (0.42m) thick heavy stone flagstone slab
    this.seamBatch.reset();
    let anyVis = false;

    for (let i = 0; i < this.slabs.length; i++) {
      const s = this.slabs[i];
      const plungeDur = 0.62;
      if (t >= s.plungeAt + plungeDur) {
        if (!s.pitted) {
          s.pitted = true;
          onPlunge(s.rect, s.cx, s.cz);
        }
        this.writeSlab(i, 0, -5, 0, 0, 0, 0, 0, 0, false);
        continue;
      }
      anyVis = true;

      let cy = -hy + 0.004;
      let cx = s.cx;
      let cz = s.cz;
      let rx = 0;
      let rz = 0;

      // Phase 1: Molten copper light welling up through the perimeter seams before tilt!
      if (t >= s.glowAt && t < s.plungeAt + 0.25) {
        const gu = clamp01((t - s.glowAt) / Math.max(0.15, s.tiltAt - s.glowAt));
        const seamH = 0.03 + gu * 0.07;
        const seamW = 0.07 + gu * 0.05;
        const seamCol = gu > 0.65 ? 0xe86c0c : 0xa63a06;
        const topCol = gu > 0.65 ? 0xff9a14 : 0xd25c08;
        const sy = 0.02 + gu * 0.04;
        this.seamBatch.push(s.cx, sy, s.rect.z0 + 0.03, s.hx, seamH, seamW, seamCol, topCol);
        this.seamBatch.push(s.cx, sy, s.rect.z1 - 0.03, s.hx, seamH, seamW, seamCol, topCol);
        this.seamBatch.push(s.rect.x0 + 0.03, sy, s.cz, seamW, seamH, s.hz, seamCol, topCol);
        this.seamBatch.push(s.rect.x1 - 0.03, sy, s.cz, seamW, seamH, s.hz, seamCol, topCol);
      }

      if (t >= s.tiltAt && t < s.plungeAt) {
        // Phase 2: Viscous copper underneath heaves & tilts the slab upward!
        const tu = smooth((t - s.tiltAt) / Math.max(0.12, s.plungeAt - s.tiltAt));
        const rumble = Math.sin(t * 36 + i * 2.1) * 0.018 * tu;
        cy += tu * 0.22 + rumble;
        rx = tu * 0.22 * s.tiltAxisX;
        rz = tu * 0.20 * s.tiltAxisZ;
      } else if (t >= s.plungeAt) {
        // Phase 3: Tilted slab slides sideways & plunges heavily into the rising copper!
        if (!s.pitted) {
          s.pitted = true;
          onPlunge(s.rect, s.cx, s.cz);
        }
        const pu = clamp01((t - s.plungeAt) / plungeDur);
        const drop = pu * pu * 1.65;
        cy += 0.22 * (1 - pu) - drop;
        cx += s.slideX * pu * 2.8;
        cz += s.slideZ * pu * 2.8;
        rx = (0.22 + pu * 0.68) * s.tiltAxisX;
        rz = (0.20 + pu * 0.56) * s.tiltAxisZ;
      }

      this.writeSlab(i, cx, cy, cz, s.hx, hy, s.hz, rx, rz, true);
    }

    this.posAttr.needsUpdate = true;
    this.nrmAttr.needsUpdate = true;
    this.seamBatch.commit();
    this.group.visible = anyVis;
  }

  hideAll() {
    this.group.visible = false;
    this.seamBatch.reset();
    this.seamBatch.commit();
  }

  dispose() {
    this.slabMesh.geometry.dispose();
    (this.slabMesh.material as THREE.Material).dispose();
    this.seamBatch.dispose();
    this.group.parent?.remove(this.group);
  }
}

// Choreographed spatial anchors for the 12s orbiting Phase-2 setpiece (all verified against mint 22×19 roomMaps layout):
const HERO_START      = new THREE.Vector3(-4.8, 0.0, -3.6);   // Omen: on collapsible slab right east of c7 bridge
const HERO_DASH_END   = new THREE.Vector3(-6.6, 0.0, -7.8);   // Post Beat 1: north shore lip just north of c7 bridge
const HERO_PALM_POS   = new THREE.Vector3(-6.1, 0.60, -11.9); // Post Beat 2: dead-center on Colossus's jumpable giant open palm!
const HERO_HOLD_POS   = new THREE.Vector3(-1.4, 0.0, 9.6);    // Post Head-Wipe / Beat 4 / Hero Hold: safe South Island center-left (4.9m west of HEAD_END!)
const BOSS_OMEN_POS   = new THREE.Vector3(2.2, 0.0, -7.8);    // Omen: Yan Hu on east North Island (8.2m from Hero across sinking slabs!)
const BOSS_PACE_POS   = new THREE.Vector3(2.8, 0.0, -8.0);    // Beats 1-3: Yan Hu prowls east on North Island (9.4-9.7m from Hero, never < 4m!)
const BOSS_LEAP_START = new THREE.Vector3(-1.2, 0.0, 1.4);    // Post Head-Wipe (7.45s): Yan Hu already mid-leap through heatwave over molten lake (8.2m from Hero!)
const BOSS_CLASH_POS  = new THREE.Vector3(-1.9, 0.0, 6.95);   // Beat 4 (8.55-8.85s): lands on South Island north lip (2.7m clash spacing!)
const BOSS_STAGGER_POS = new THREE.Vector3(-2.6, -0.16, 4.1); // Post-Parry Recoil & Hero Hold (9.55-10.65s): 2.9m knockback across bright molten copper (5.63m from Hero -> 4-7m spec!)
const BOSS_HOLD_POS   = new THREE.Vector3(-0.6, 0.0, -7.8);   // Phase-2 start (11.65-12.00s): Yan Hu vaults visibly back onto North Island!

// Safe off-camera island edges where any surviving minions wait out the cutscene (never in molten pits!)
const MINION_SAFE_SPOTS: ReadonlyArray<readonly [number, number]> = [
  [-17.2, 1.5],
  [ 17.2, 1.5],
  [-17.2, -3.5],
  [ 17.2, -3.5],
  [ 10.5, -10.5],
  [-10.5, -10.5],
];

/** Soft luminous optical glow veil hovering right above the molten copper lake (1 draw call, WebGL1-safe, zero hard edges!). */
function buildCopperSurfaceHalo(): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const mat = new THREE.ShaderMaterial({
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform float uTime, uHeat, uFlash;
      varying vec2 vUv;
      varying vec3 vWorld;
      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.345);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      void main() {
        if (uHeat <= 0.01 && uFlash <= 0.01) discard;
        vec2 d = (vUv - 0.5) * 2.0;
        float r2 = dot(d, d);
        if (r2 > 1.0) discard;
        // Silky radial Gaussian falloff + gentle rising convection shimmer (ZERO hard block boundary!)
        float env = exp(-r2 * 2.65) * (1.0 - smoothstep(0.68, 1.0, sqrt(r2)));
        float n0 = vnoise(vWorld.xz * 0.22 + vec2(-uTime * 0.24, uTime * 0.16));
        float n1 = vnoise(vWorld.xz * 0.48 + vec2(uTime * 0.18, -uTime * 0.30));
        float flow = 0.68 + 0.32 * (n0 * 0.62 + n1 * 0.38);
        vec3 warmGlow = vec3(1.00, 0.34, 0.03) * (uHeat * 0.22);
        vec3 peakGlow = vec3(1.00, 0.82, 0.44) * (uFlash * 0.24);
        vec3 col = (warmGlow + peakGlow) * env * flow;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
    uniforms: {
      uTime: { value: 0 },
      uHeat: { value: 0 },
      uFlash: { value: 0 },
    },
  });
  const geo = new THREE.PlaneGeometry(24.0, 22.0);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'mintCopperSurfaceHalo';
  mesh.position.set(0.0, 0.06, -1.2);
  mesh.visible = false;
  mesh.renderOrder = 2;
  return { mesh, mat };
}

export class MintSetpiece {
  private group = new THREE.Group();
  private torsoGroup: THREE.Group;
  private palmGroup: THREE.Group;
  private headGroup: THREE.Group;
  private headChains: THREE.Mesh;
  private torsoChain: THREE.Mesh;
  private headChainChords: Array<[THREE.Vector3, THREE.Vector3, number]> = [];
  private cutLight: THREE.PointLight;
  private staticSlabs: THREE.Mesh | null = null;
  // Lazily allocated ONLY when the Phase-2 setpiece (or element QA) starts -> ZERO Phase-1 draw calls, tris, or extra lights!
  private ringSlabs: RingSlabCollapseField | null = null;
  private copperFx: MoltenCopperSystem | null = null;
  private chainRig: ForgedIronChainRig | null = null;
  private waistSurgeBatch: VoxelBoxBatch | null = null;
  private headSolid: Solid;
  private extraSolids: Solid[] = [];
  private dripT = 0;
  private col2Fired = false;
  private colBeat2Fired = false;
  private swellFiredMask = 0;
  private whipShattered = false;

  // Intro camera state (~2.25s over-the-shoulder reveal)
  introActive = false;
  introT = 0;
  private readonly introDur = 2.25;

  // Phase 2 shift state (12.0s orbiting close-up setpiece: Omen -> Dash -> Jump -> Slash/Head Wipe -> Parry -> Hero Hold -> Return)
  shiftActive = false;
  shifted = false;
  shiftT = 0;
  private readonly shiftDur = 12.0;
  private chainsSnapped = false;
  private slabsStarted = false;
  private bouncesDone = 0;
  private headSettled = false;
  private climaxFired = false;
  private vistaCueFired = false;

  // Cinematic orbiting camera & lens player
  private cineShot = new CineShotPlayer();
  private pendingCameraCut = false;
  private activeCamShot = -1;
  private frozenShiftT: number | null = null;

  // Actor takeover state (restored cleanly on finish/skip)
  private heroStagePos = new THREE.Vector3().copy(HERO_START);
  private heroStageYaw = Math.PI;
  private bossStagePos = new THREE.Vector3().copy(BOSS_OMEN_POS);
  private bossStageYaw = 0;

  // QTE chain (lazily instantiated on startShift -> zero Phase-1 UI/draw overhead!) & CineActing choreography
  qte: SetpieceQteChain | null = null;
  private qteMode: SetpieceQteMode = null;
  private choreo = new MintQteChoreo();
  /** Natural burning-Luoyang night sky + volumetric fire-smoke plumes (active ONLY inside `mint`!). */
  readonly mintSky: MintSkySystem;
  /** Soft additive optical glow veil floating above the molten copper lake (0 draw calls in P1!). */
  private copperHalo: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial };
  private haloTime = 0;
  /** Cached scene HemisphereLight for stage-driven bottom-up copper bounce (restored cleanly on dispose!). */
  private hemiLight: THREE.HemisphereLight | null = null;
  private hemiOrigSky = new THREE.Color();
  private hemiOrigGround = new THREE.Color();
  private hemiOrigI = 1.5;
  private hemiBound = false;

  constructor(private host: MintHost, playIntro: boolean) {
    this.group.name = 'mintSetpiece';
    this.mintSky = new MintSkySystem();
    setVolumetricSky(this.mintSky);
    this.copperHalo = buildCopperSurfaceHalo();
    this.torsoGroup = buildTorsoAndHand();
    this.palmGroup = buildGiantPalm();
    this.headGroup = buildColossusHead();

    // Orthogonal axis-aligned forged iron mooring chains (running straight along Z to north parapet & straight along X to east pier — zero staircase diagonals!)
    this.headChainChords = [
      [V3(4.55, 0.85, -18.25), V3(4.55, 1.95, -15.45), 0.22],
      [V3(5.65, 0.85, -18.25), V3(5.65, 1.65, -15.35), 0.20],
      [V3(12.80, 2.25, -14.75), V3(5.95, 1.80, -14.75), 0.36],
    ];
    this.headChains = buildChainsMesh(this.headChainChords);
    this.torsoChain = buildChainsMesh([
      [V3(-0.6, 0.85, -18.25), V3(-0.6, 1.65, -16.15), 0.16],
      [V3(-12.6, 2.60, -14.80), V3(-3.8, 1.25, -14.80), 0.42],
    ]);

    // Dedicated warm molten-orange point light at the sawn melted waist (illuminates bronze flank, palm & surrounding stone!)
    this.cutLight = new THREE.PointLight(0xff8014, 4.4, 11, 1.5);
    this.cutLight.position.set(-3.7, 0.95, -13.6);

    this.group.add(this.torsoGroup, this.palmGroup, this.headGroup, this.headChains, this.torsoChain, this.cutLight, this.copperHalo.mesh);

    // Phase-1 static cool-slate cover slabs over all `,` collapsible pits (1 draw call! RingSlabCollapseField & shift FX are built lazily on startShift!)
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

  setQteMode(mode: SetpieceQteMode) {
    this.qteMode = mode;
    this.qte?.setDebugMode(mode);
  }

  qteHudState(): SetpieceQteHudState | null {
    return this.shiftActive && this.qte?.active ? this.qte.hudState() : null;
  }

  renderQteOverlay(anchors: Record<BtnName, { x: number; y: number; size: number }>) {
    if (!this.shiftActive || !this.qte?.active) return;
    this.qte.renderOverlay(anchors);
  }

  consumeCameraCut(): boolean {
    if (!this.pendingCameraCut) return false;
    this.pendingCameraCut = false;
    return true;
  }

  skipIntro() {
    if (!this.introActive) return;
    this.introActive = false;
  }

  /** Build the 12.0s orbiting low-angle close-up CineShot trajectory around Liu Bai:
   *  - Continuous low orbit around her (y ≈ 1.3–1.8m, dist ≈ 3.6–4.8m) from behind -> SW -> West -> NW front-oblique;
   *  - Single hidden cut at t = 7.45s masked cleanly behind the 3.36m giant bronze head rolling across the lens;
   *  - Side two-shot for Beat 4 (both Liu Bai & Yan Hu cleanly framed at 4–7m spacing over molten copper);
   *  - Continuous orbit behind her for the 10.0–11.15s Hero Hold facing Yan Hu across the molten sea & burning Luoyang;
   *  - Smooth return to live Phase-2 battle cam (11.15–12.0s) with zero black screen. */
  private buildShiftShot(): { knots: CineShotKnot[]; impulses: CineShotImpulse[] } {
    const H = () => this.heroStagePos;
    const B = () => this.bossStagePos;

    /** Orbit helper: place camera at horizontal angle `angDeg` (0 = South of Hero, -90 = West, -180 = North) and `dist` metres from Hero. */
    const orbitPos = (angDeg: number, dist: number, camY: number): [number, number, number] => {
      const h = H();
      const rad = (angDeg * Math.PI) / 180;
      return [h.x + Math.sin(rad) * dist, h.y + camY, h.z + Math.cos(rad) * dist];
    };

    const heroFocusBox = (pad = 1.6) => () => {
      const h = H();
      return {
        min: [h.x - pad, Math.max(-0.2, h.y - 0.1), h.z - pad] as const,
        max: [h.x + pad, h.y + 2.15, h.z + pad] as const,
        margin: 0.14,
      };
    };

    const duoFocusBox = () => {
      const h = H(), b = B();
      return {
        min: [Math.min(h.x, b.x) - 1.4, -0.2, Math.min(h.z, b.z) - 1.4] as const,
        max: [Math.max(h.x, b.x) + 1.4, Math.max(h.y, b.y) + 2.5, Math.max(h.z, b.z) + 1.4] as const,
        margin: 0.14,
      };
    };

    const knots: CineShotKnot[] = [
      // ── 0.00s: Drop smoothly from battle camera into low orbiting close-up behind Liu Bai
      {
        t: 0.00,
        base: 'start',
        look: 'start',
        fov: 'start',
        lens: {
          focusBox: heroFocusBox(2.0),
          aperture: 0.0,
          bgScale: 0.55,
          halation: 0.0,
          grain: 0.0,
          vignette: 0.0,
          letterbox: 0.0,
        },
      },
      // ── 0.70s: Settle behind-right low angle (looking past her at Yan Hu across the sinking slabs, Colossus & burning Luoyang)
      {
        t: 0.70,
        base: () => orbitPos(16, 5.25, 1.56),
        look: () => { const h = H(); return [h.x + 1.05, h.y + 1.16, h.z - 2.6]; },
        fov: 46,
        lens: {
          focusBox: heroFocusBox(1.8),
          aperture: 0.50,
          bgScale: 0.42,
          halation: 0.36,
          halationThreshold: 1.28,
          grain: 0.14,
          vignette: 0.18,
          letterbox: 1.0,
        },
      },
      // ── 1.55s: End of Omen — orbit smoothly to SSW behind her as cracks glow at her feet
      {
        t: 1.55,
        base: () => orbitPos(-24, 4.75, 1.48),
        look: () => { const h = H(); return [h.x + 0.25, h.y + 1.02, h.z - 1.6]; },
        fov: 45,
        lens: {
          focusBox: heroFocusBox(1.8),
          aperture: 0.52,
          bgScale: 0.44,
          halation: 0.42,
          grain: 0.15,
          vignette: 0.20,
          letterbox: 1.0,
        },
      },
      // ── 2.60s: Beat 1 (Dash) — SW rear-side close-up showing tilting slab & molten copper right underneath
      {
        t: 2.60,
        base: () => orbitPos(-56, 4.75, 1.48),
        look: () => { const h = H(); return [h.x - 0.10, h.y + 0.96, h.z - 1.0]; },
        fov: 45,
        lens: {
          focusBox: heroFocusBox(1.9),
          aperture: 0.52,
          bgScale: 0.44,
          halation: 0.46,
          heatHaze: 0.18,
          grain: 0.15,
          vignette: 0.20,
          letterbox: 1.0,
        },
      },
      // ── 3.65s: Continuing orbit to West side as she braces on the north shore lip
      {
        t: 3.65,
        base: () => orbitPos(-82, 4.85, 1.40),
        look: () => { const h = H(); return [h.x + 0.10, h.y + 1.02, h.z - 0.8]; },
        fov: 46,
        lens: {
          focusBox: heroFocusBox(1.8),
          aperture: 0.52,
          bgScale: 0.42,
          halation: 0.48,
          heatHaze: 0.22,
          grain: 0.15,
          vignette: 0.20,
          letterbox: 1.0,
        },
      },
      // ── 4.60s: Beat 2 (Jump) — Low West-side slight upward angle, molten copper column erupting beneath her leap onto the giant palm!
      {
        t: 4.60,
        base: () => orbitPos(-96, 5.15, 1.22),
        look: () => { const h = H(); return [h.x + 0.12, h.y + 1.05, h.z - 0.45]; },
        fov: 48,
        lens: {
          focusBox: heroFocusBox(2.2),
          aperture: 0.50,
          bgScale: 0.42,
          halation: 0.52,
          heatHaze: 0.26,
          grain: 0.16,
          vignette: 0.20,
          letterbox: 1.0,
        },
      },
      // ── 5.65s: Landed on giant bronze palm — orbit around toward NW front-oblique
      {
        t: 5.65,
        base: () => orbitPos(-124, 4.85, 1.42),
        look: () => { const h = H(); return [h.x + 0.35, h.y + 1.02, h.z + 0.18]; },
        fov: 46,
        lens: {
          focusBox: heroFocusBox(2.0),
          aperture: 0.52,
          bgScale: 0.44,
          halation: 0.48,
          heatHaze: 0.22,
          grain: 0.15,
          vignette: 0.20,
          letterbox: 1.0,
        },
      },
      // ── 6.60s: Beat 3 (Slash) — NW front-oblique close-up, snapping chain whips toward her & camera!
      {
        t: 6.60,
        base: () => orbitPos(-138, 4.75, 1.46),
        look: () => { const h = H(); return [h.x + 0.48, h.y + 1.02, h.z + 0.28]; },
        fov: 45,
        lens: {
          focusBox: heroFocusBox(2.0),
          aperture: 0.54,
          bgScale: 0.44,
          halation: 0.52,
          heatHaze: 0.20,
          grain: 0.16,
          vignette: 0.22,
          letterbox: 1.0,
        },
      },
      // ── 7.42s: Giant Bronze Head rolls right across the camera lens (wipes frame!)
      {
        t: 7.42,
        base: () => orbitPos(-142, 4.65, 1.42),
        look: () => { const h = H(); return [h.x + 0.38, h.y + 1.00, h.z + 0.25]; },
        fov: 45,
        hold: true,
        lens: {
          focusBox: heroFocusBox(2.0),
          aperture: 0.54,
          bgScale: 0.46,
          halation: 0.50,
          grain: 0.16,
          vignette: 0.24,
          letterbox: 1.0,
        },
      },
      // ── 7.45s: Hidden cut behind the giant bronze head wipe -> Immediate side two-shot on South Island (Liu Bai complete in frame + Yan Hu leaping across molten lake!)
      {
        t: 7.45,
        cut: true,
        base: () => [HERO_HOLD_POS.x - 7.1, 1.66, HERO_HOLD_POS.z - 0.9],
        look: () => [HERO_HOLD_POS.x - 0.1, 1.42, HERO_HOLD_POS.z - 3.3],
        fov: 49,
        lens: {
          focusBox: duoFocusBox,
          aperture: 0.46,
          bgScale: 0.34,
          halation: 0.48,
          heatHaze: 0.28,
          grain: 0.15,
          vignette: 0.20,
          letterbox: 1.0,
        },
      },
      // ── 8.15s: Beat 4 Prep (iai charge) — Smooth follow as Yan Hu arcs low & ferocious over molten lake toward South Island lip!
      {
        t: 8.15,
        base: () => [HERO_HOLD_POS.x - 6.4, 1.62, HERO_HOLD_POS.z - 0.8],
        look: () => [HERO_HOLD_POS.x - 0.2, 1.44, HERO_HOLD_POS.z - 2.0],
        fov: 48,
        lens: {
          focusBox: duoFocusBox,
          aperture: 0.48,
          bgScale: 0.34,
          halation: 0.50,
          heatHaze: 0.28,
          grain: 0.15,
          vignette: 0.20,
          letterbox: 1.0,
        },
      },
      // ── 8.80s: Beat 4 (Hold-Release Parry) — Side two-shot, both Liu Bai & Yan Hu cleanly framed inside safe margins over blazing copper!
      {
        t: 8.80,
        base: () => [HERO_HOLD_POS.x - 5.7, 1.54, HERO_HOLD_POS.z - 0.5],
        look: () => [HERO_HOLD_POS.x - 0.25, 1.16, HERO_HOLD_POS.z - 1.4],
        fov: 46,
        lens: {
          focusBox: duoFocusBox,
          aperture: 0.50,
          bgScale: 0.34,
          halation: 0.54,
          heatHaze: 0.30,
          grain: 0.16,
          vignette: 0.20,
          letterbox: 1.0,
        },
      },
      // ── 9.28s: Mid-orbit clockwise around Liu Bai while Yan Hu recoils 2.9m back across the molten lip (keeps BOTH safely framed!)
      {
        t: 9.28,
        base: () => [HERO_HOLD_POS.x - 4.2, 1.48, HERO_HOLD_POS.z + 2.0],
        look: () => [HERO_HOLD_POS.x - 0.3, 1.14, HERO_HOLD_POS.z - 2.5],
        fov: 45.5,
        lens: {
          focusBox: duoFocusBox,
          aperture: 0.46,
          bgScale: 0.26,
          halation: 0.50,
          heatHaze: 0.26,
          grain: 0.15,
          vignette: 0.20,
          letterbox: 1.0,
        },
      },
      // ── 9.75s: Hero Hold entry (0.90s poster hold: Liu Bai 3/4 side profile foreground-right, Yan Hu braced 5.6m away over bright copper, collapsed Nanggong + spark pillar behind!)
      {
        t: 9.75,
        base: () => [HERO_HOLD_POS.x - 2.45, 1.46, HERO_HOLD_POS.z + 3.05],
        look: () => [HERO_HOLD_POS.x - 0.25, 1.15, HERO_HOLD_POS.z - 4.8],
        fov: 45,
        hold: true,
        lens: {
          focusBox: duoFocusBox,
          aperture: 0.42,
          bgScale: 0.16,
          halation: 0.48,
          heatHaze: 0.22,
          grain: 0.14,
          vignette: 0.22,
          letterbox: 1.0,
        },
      },
      // ── 10.65s: Hero Hold slow push-in end (0.90s total hold; then camera rises cleanly to frame Yan Hu's entire visible backward vault!)
      {
        t: 10.65,
        base: () => [HERO_HOLD_POS.x - 2.15, 1.48, HERO_HOLD_POS.z + 2.55],
        look: () => [HERO_HOLD_POS.x - 0.25, 1.16, HERO_HOLD_POS.z - 5.0],
        fov: 43,
        hold: true,
        lens: {
          focusBox: duoFocusBox,
          aperture: 0.40,
          bgScale: 0.14,
          halation: 0.46,
          heatHaze: 0.18,
          grain: 0.14,
          vignette: 0.20,
          letterbox: 1.0,
        },
      },
      // ── 11.25s: Mid-pullout elevated wide-follow so Yan Hu's entire airborne backward vault arc stays cleanly inside the frame!
      {
        t: 11.25,
        base: () => [HERO_HOLD_POS.x - 1.2, 6.4, HERO_HOLD_POS.z + 7.4],
        look: () => [HERO_HOLD_POS.x + 0.1, 1.4, HERO_HOLD_POS.z - 6.8],
        fov: 46,
        lens: {
          aperture: 0.16,
          bgScale: 0.06,
          halation: 0.20,
          heatHaze: 0.08,
          grain: 0.06,
          vignette: 0.08,
          letterbox: 0.45,
        },
      },
      // ── 12.00s: Smooth pull-out back into live Phase-2 battle camera while Yan Hu lands his visible backward vault on North Island!
      {
        t: 12.00,
        base: 'normal',
        look: 'normal',
        fov: 'normal',
        hold: true,
        lens: {
          aperture: 0.0,
          bgScale: 0.0,
          halation: 0.0,
          heatHaze: 0.0,
          grain: 0.0,
          vignette: 0.0,
          letterbox: 0.0,
        },
      },
    ];

    const impulses: CineShotImpulse[] = [
      // Beat 4 parry shockwave across the molten copper lake!
      { kind: 'shockwave', at: 8.84, dur: 0.46, x: 0.52, y: 0.52, r0: 0.05, r1: 0.92, width: 0.08, amp: 0.026 },
      { kind: 'flare', at: 8.82, dur: 0.18, anamorphic: 0.55, anamorphicY: 0.52, halationBoost: 0.35, chroma: 0.25 },
    ];
    return { knots, impulses };
  }

  /** Lazily construct setpiece-only FX (MoltenCopperSystem, ForgedIronChainRig, WaistSurge, RingSlabs) ONLY when shift/element QA begins -> ZERO Phase-1 overhead! */
  private ensureShiftFx(withSlabs: boolean) {
    if (!this.copperFx) {
      this.copperFx = new MoltenCopperSystem({ parent: this.group, maxBoxes: 520, withLight: true });
    }
    if (!this.chainRig) {
      this.chainRig = new ForgedIronChainRig(this.headChainChords, { parent: this.group, maxBoxes: 260 });
      this.chainRig.mesh.visible = false;
    }
    if (!this.waistSurgeBatch) {
      this.waistSurgeBatch = new VoxelBoxBatch(48, {
        name: 'mintColossusWaistSurge',
        emissive: true,
        shade: false,
        toneMapped: false,
      });
      this.waistSurgeBatch.mesh.visible = false;
      this.group.add(this.waistSurgeBatch.mesh);
    }
    if (withSlabs && !this.ringSlabs) {
      const coll = this.host.sp.fixed?.collapsible ?? [];
      if (coll.length) this.ringSlabs = new RingSlabCollapseField(coll, this.group);
    }
    if (!this.qte && this.host.uiLayer) {
      this.qte = new SetpieceQteChain(this.host.uiLayer);
    }
  }

  /** Dispose transient setpiece-only FX once Phase-2 shift finishes or skips so Phase-2 steady-state stays lean. */
  private releaseTransientShiftFx() {
    this.ringSlabs?.dispose();
    this.ringSlabs = null;
    this.copperFx?.dispose();
    this.copperFx = null;
    this.chainRig?.dispose();
    this.chainRig = null;
  }

  /** Trigger Yan Hu's Phase-2 battlefield collapse setpiece (12.0s orbiting close-up)! */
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
    this.vistaCueFired = false;
    this.col2Fired = false;
    setMintVistaCollapse(0);
    this.colBeat2Fired = false;
    this.swellFiredMask = 0;
    this.whipShattered = false;
    this.activeCamShot = -1;
    this.pendingCameraCut = false;
    this.frozenShiftT = null;

    // Lazily build all setpiece-only meshes & FX right as shift starts (zero Phase-1 draw/tri/light overhead!)
    this.ensureShiftFx(true);

    // Swap static mooring chains to dynamic heat-glowing ForgedIronChainRig & activate 2-draw-call RingSlabCollapseField!
    this.headChains.visible = false;
    this.chainRig!.mesh.visible = true;
    this.chainRig!.setTension(0.15, 0.08);
    this.beginSlabCollapse();

    // Stage Liu Bai, Yan Hu & minions cleanly so no actor is buried in molten copper or blocking the lens
    this.heroStagePos.copy(HERO_START);
    this.heroStageYaw = Math.PI; // facing North toward Yan Hu & Colossus
    this.bossStagePos.copy(BOSS_OMEN_POS);
    this.bossStageYaw = 0; // facing South toward Liu Bai
    this.host.placeHeroSafe(HERO_START.x, HERO_START.z);
    this.placeBossAt(BOSS_OMEN_POS, 0);
    this.parkMinionsSafely();

    this.host.setHeroInv(30);
    this.choreo.reset();
    this.host.setHeroScriptPose?.(() => this.applyHeroScriptPose());

    // Start 4-beat high-speed QTE chain (Dash slab -> Jump copper column -> Slash hot chain -> Hold-Release parry Yan Hu!)
    if (this.qte) {
      this.qte.setDebugMode(this.qteMode);
      this.qte.start(
        [
          {
            id: 'mint_beat1_dash',
            at: 2.60,
            btn: 'dash',
            kind: 'tap',
            color: 0x74d8ff,
            onHit: () => {
              this.choreo.triggerBeat1Dash(true, this.heroStagePos);
            },
            onMiss: () => {
              this.choreo.triggerBeat1Dash(false, this.heroStagePos);
            },
          },
          {
            id: 'mint_beat2_jump',
            at: 4.60,
            btn: 'jump',
            kind: 'tap',
            color: 0x9ef0dc,
            onHit: () => {
              this.choreo.triggerBeat2Leap(true, this.heroStagePos);
            },
            onMiss: () => {
              this.choreo.triggerBeat2Leap(false, this.heroStagePos);
            },
          },
          {
            id: 'mint_beat3_slash',
            at: 6.60,
            btn: 'attack',
            kind: 'tap',
            color: 0xffd060,
            onHit: () => {
              this.choreo.triggerBeat3Cleave(true, this.heroStagePos);
              if (!this.whipShattered) {
                this.whipShattered = true;
                const cutAt = V3(HERO_PALM_POS.x + 0.65, HERO_PALM_POS.y + 1.05, HERO_PALM_POS.z - 0.15);
                this.chainRig?.shatterWhip(cutAt);
                fxSparks(cutAt, 0xffd858, 28, 7.6, { life: 0.52 });
                fxFlare(cutAt, 0xffe478, 2.8, 0.30);
              }
            },
            onMiss: () => {
              this.choreo.triggerBeat3Cleave(false, this.heroStagePos);
              if (!this.whipShattered) {
                this.whipShattered = true;
                this.chainRig?.shatterWhip(V3(HERO_PALM_POS.x + 0.4, HERO_PALM_POS.y + 1.0, HERO_PALM_POS.z));
              }
            },
          },
          {
            id: 'mint_beat4_parry',
            prepAt: 8.15,
            at: 8.80,
            btn: 'attack',
            kind: 'hold_release',
            color: 0xffe070,
            onPrep: () => {
              this.choreo.setBeat4Charge(0, false, this.heroStagePos);
            },
            onHoldProgress: (charge, ready) => {
              this.choreo.setBeat4Charge(charge, ready, this.heroStagePos);
            },
            onHit: () => {
              this.choreo.triggerBeat4Parry(true, this.heroStagePos);
              if (!this.climaxFired) this.fireClimaxHeatwave();
            },
            onMiss: () => {
              this.choreo.triggerBeat4Parry(false, this.heroStagePos);
              if (!this.climaxFired) this.fireClimaxHeatwave();
            },
          },
        ],
        {
          seenKey: 'mint_collapse',
          onVibrate: this.host.onVibrate,
          onMissDamage: this.host.onQteMissDamage,
          onComplete: this.host.onQteComplete,
        },
      );
    }

    const { knots, impulses } = this.buildShiftShot();
    this.cineShot.start(knots, { impulses, driveLens: true, holdUi: true });

    cue('roar', 1.0);
    shake(0.35 * TUNE.shake);
  }

  /** Skip the Phase-2 cutscene cleanly: immediately finalize head roll, floor collapse, and hero/boss/minion safety! */
  skipShift() {
    if (!this.shiftActive) return;
    if (this.qte?.active) this.qte.finish(true);
    if (!this.chainsSnapped) this.doSnapChains();
    if (!this.headSettled) this.settleHead();
    if (this.staticSlabs) {
      this.staticSlabs.parent?.remove(this.staticSlabs);
      this.staticSlabs.geometry.dispose();
      this.staticSlabs = null;
    }
    const coll = this.host.sp.fixed?.collapsible ?? [];
    for (const r of coll) this.host.grid.setPit(r, 'molten');
    this.releaseTransientShiftFx();
    this.host.setCopperState?.(0, 0);
    this.applyColossusSoftening(1.0);
    this.palmGroup.position.copy(BODY_POS);
    setMintVistaCollapse(1.0);
    this.host.refreshNav();
    this.choreo.reset();
    this.host.setHeroScriptPose?.(null);
    // Guarantee deterministic safe landing identical to normal completion
    this.host.placeHeroSafe(HERO_HOLD_POS.x, HERO_HOLD_POS.z);
    this.ensureHeroSafe();
    this.placeBossAt(BOSS_HOLD_POS, 0);
    this.parkMinionsSafely();
    this.cineShot.stop();
    CINE_LENS.reset();
    this.shiftActive = false;
    this.shifted = true;
    this.frozenShiftT = null;
    this.host.setHeroInv(0.75);
  }

  private placeBossAt(pos: THREE.Vector3, yaw: number) {
    const bp = this.host.bossPos();
    if (bp) bp.copy(pos);
    const ba = this.host.bossActor?.();
    if (ba) ba.place(pos, yaw);
  }

  private parkMinionsSafely() {
    const ms = this.host.minions?.();
    if (!ms || !ms.length) return;
    for (let i = 0; i < ms.length; i++) {
      const [sx, sz] = MINION_SAFE_SPOTS[i % MINION_SAFE_SPOTS.length];
      ms[i].pos.set(sx, 0, sz);
      ms[i].a.place(ms[i].pos, Math.atan2(-sx, -sz));
    }
  }

  /** Full CineActing hero pose + world-space linked ribbon chains (called every frame inside scriptPose!). */
  private applyHeroScriptPose() {
    const ha = this.host.heroActor?.();
    if (!ha) return;
    this.host.resetHeroMotion?.();
    const hp = this.host.heroPos();
    hp.set(this.heroStagePos.x, 0, this.heroStagePos.z);
    ha.root.position.copy(this.heroStagePos);
    ha.yaw = this.heroStageYaw;
    ha.root.rotation.y = this.heroStageYaw;
    this.choreo.applyHeroPose(ha, this.shiftT, this.shiftDur);
  }

  /** Compute deterministic hero & boss stage positions along the 12.0s timeline (Step 1 base; Step 3 adds QTE outcome choreography). */
  private updateStagedActors(t: number) {
    // 1) Hero trajectory along the arena:
    //    0.00..2.60: on tilting slab (-4.8, 0, -3.6) facing Yan Hu
    //    2.60..3.15: Beat 1 dash low across sinking slab/beam -> (-6.6, 0, -7.8)
    //    3.15..4.60: brace on north shore lip facing Colossus giant palm
    //    4.60..5.35: Beat 2 leap arc over erupting copper column -> Colossus giant palm (-6.1, 0.60, -11.9)
    //    5.35..7.44: on giant palm facing snapping chain & approaching head
    //    7.45..12.00: hidden behind head wipe -> South Island (-1.6, 0, 10.6) facing Yan Hu & North Cliff
    if (t < 2.60) {
      this.heroStagePos.copy(HERO_START);
      this.heroStageYaw = Math.atan2(BOSS_OMEN_POS.x - HERO_START.x, BOSS_OMEN_POS.z - HERO_START.z);
    } else if (t < 3.15) {
      const u = smooth((t - 2.60) / 0.55);
      this.heroStagePos.lerpVectors(HERO_START, HERO_DASH_END, u);
      this.heroStageYaw = Math.atan2(HERO_DASH_END.x - HERO_START.x, HERO_DASH_END.z - HERO_START.z);
    } else if (t < 4.60) {
      this.heroStagePos.copy(HERO_DASH_END);
      this.heroStageYaw = Math.atan2(HERO_PALM_POS.x - HERO_DASH_END.x, HERO_PALM_POS.z - HERO_DASH_END.z);
    } else if (t < 5.35) {
      const u = clamp01((t - 4.60) / 0.75);
      const su = smooth(u);
      this.heroStagePos.lerpVectors(HERO_DASH_END, HERO_PALM_POS, su);
      // Parabolic jump arc over the copper column (peak ~2.05m above floor!)
      const arc = Math.sin(u * Math.PI) * 1.65;
      this.heroStagePos.y = HERO_DASH_END.y + (HERO_PALM_POS.y - HERO_DASH_END.y) * su + arc;
      this.heroStageYaw = Math.atan2(HERO_PALM_POS.x - HERO_DASH_END.x, HERO_PALM_POS.z - HERO_DASH_END.z);
    } else if (t < 7.45) {
      // Tactile palm landing dip when Liu Bai touches down at t = 5.35s (-0.11m sink + damped elastic rebound over 0.48s!)
      const sinceLand = t - 5.35;
      let palmDip = 0;
      if (sinceLand >= 0 && sinceLand < 0.52) {
        const lu = sinceLand / 0.52;
        palmDip = -0.11 * Math.sin(Math.min(1, lu * 2.2) * Math.PI * 0.5) * Math.exp(-lu * 4.2) * Math.cos(lu * Math.PI * 1.4);
      }
      this.palmGroup.position.set(BODY_POS.x, BODY_POS.y + palmDip, BODY_POS.z);
      this.heroStagePos.set(HERO_PALM_POS.x, HERO_PALM_POS.y + palmDip, HERO_PALM_POS.z);
      this.heroStageYaw = Math.atan2(HEAD_START.x - HERO_PALM_POS.x, HEAD_START.z - HERO_PALM_POS.z);
    } else {
      this.palmGroup.position.copy(BODY_POS);
      this.heroStagePos.copy(HERO_HOLD_POS);
      this.heroStageYaw = Math.atan2(this.bossStagePos.x - HERO_HOLD_POS.x, this.bossStagePos.z - HERO_HOLD_POS.z);
    }
    if (t < 5.35) this.palmGroup.position.copy(BODY_POS);

    // 2) Yan Hu trajectory:
    //    0.00..3.80: East North Island (2.2, 0, -7.8) — Omen yue stomp, raises yue & roars across sinking slabs (8.2-8.8m from Hero!)
    //    3.80..5.80: Prowls slightly east along North Island rim (2.2, -7.8) -> (2.8, -8.0) (9.4-9.7m from Hero, never < 4m!)
    //    5.80..7.45: Holds east North Island (2.8, 0, -8.0), whips head toward snapping chains & giant head, coils to leap
    //    7.45..8.55: Already mid-leap through heatwave across molten sea (-1.2, 0.9, 1.4) -> lands on South Island lip (-1.9, 0, 6.95)
    //    8.55..8.85: Overhead yue chop clash with Liu Bai at 2.7m spacing
    //    8.85..9.55: Jolted backward 2.9m in a heavy low skid-stagger (max y = 0.42m, NEVER flying into sky!) -> kneels/braces at (-2.6, -0.16, 4.1)
    //    9.55..10.65: Hero Hold — panting & leaning on planted giant yue across bright molten copper (5.63m from Liu Bai!)
    //    10.65..10.90: Crouch coil anticipation preparing to vault back
    //    10.90..11.65: Visible airborne backward vault across molten lake (-2.6, -0.16, 4.1) -> North Island (-0.6, 0, -7.8) (arc peak 3.1m)
    //    11.65..12.00: Solid cushioned landing on North Island (-0.6, 0, -7.8) into Phase-2 combat stance!
    if (t < 3.80) {
      this.bossStagePos.copy(BOSS_OMEN_POS);
      this.bossStageYaw = Math.atan2(this.heroStagePos.x - this.bossStagePos.x, this.heroStagePos.z - this.bossStagePos.z);
    } else if (t < 5.80) {
      const u = smooth((t - 3.80) / 2.00);
      this.bossStagePos.lerpVectors(BOSS_OMEN_POS, BOSS_PACE_POS, u);
      this.bossStageYaw = Math.atan2(this.heroStagePos.x - this.bossStagePos.x, this.heroStagePos.z - this.bossStagePos.z);
    } else if (t < 7.45) {
      this.bossStagePos.copy(BOSS_PACE_POS);
      // Turn toward the snapping chains/giant head around t=6.25..6.95s, then snap south toward Hero!
      const lookHeadK = t > 6.10 && t < 7.10 ? Math.sin(clamp01((t - 6.10) / 1.00) * Math.PI) : 0;
      const toHeroYaw = Math.atan2(this.heroStagePos.x - this.bossStagePos.x, this.heroStagePos.z - this.bossStagePos.z);
      const toHeadYaw = Math.atan2(HEAD_START.x - this.bossStagePos.x, HEAD_START.z - this.bossStagePos.z);
      let diff = toHeadYaw - toHeroYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.bossStageYaw = toHeroYaw + diff * lookHeadK * 0.65;
    } else if (t < 8.55) {
      const u = clamp01((t - 7.45) / 1.10);
      const su = smooth(u);
      this.bossStagePos.lerpVectors(BOSS_LEAP_START, BOSS_CLASH_POS, su);
      // Low predatory heatwave pounce (peaks at y=1.55m so both his head & raised giant yue stay completely inside frame!)
      const arcPhase = 0.12 + u * 0.88;
      this.bossStagePos.y = Math.sin(arcPhase * Math.PI) * 1.55;
      this.bossStageYaw = Math.atan2(HERO_HOLD_POS.x - this.bossStagePos.x, HERO_HOLD_POS.z - this.bossStagePos.z);
    } else if (t < 8.85) {
      this.bossStagePos.copy(BOSS_CLASH_POS);
      this.bossStageYaw = Math.atan2(HERO_HOLD_POS.x - BOSS_CLASH_POS.x, HERO_HOLD_POS.z - BOSS_CLASH_POS.z);
    } else if (t < 9.55) {
      const u = clamp01((t - 8.85) / 0.70);
      const su = smooth(u);
      this.bossStagePos.lerpVectors(BOSS_CLASH_POS, BOSS_STAGGER_POS, su);
      // Heavy low stagger hop (max 0.42m — NEVER flying into the sky!)
      this.bossStagePos.y = (1 - su) * BOSS_CLASH_POS.y + su * BOSS_STAGGER_POS.y + Math.sin(u * Math.PI) * 0.42;
      this.bossStageYaw = Math.atan2(HERO_HOLD_POS.x - this.bossStagePos.x, HERO_HOLD_POS.z - this.bossStagePos.z);
    } else if (t < 10.90) {
      this.bossStagePos.copy(BOSS_STAGGER_POS);
      this.bossStageYaw = Math.atan2(HERO_HOLD_POS.x - BOSS_STAGGER_POS.x, HERO_HOLD_POS.z - BOSS_STAGGER_POS.z);
    } else if (t < 11.65) {
      const u = clamp01((t - 10.90) / 0.75);
      const su = smooth(u);
      this.bossStagePos.lerpVectors(BOSS_STAGGER_POS, BOSS_HOLD_POS, su);
      this.bossStagePos.y = (1 - su) * BOSS_STAGGER_POS.y + su * BOSS_HOLD_POS.y + Math.sin(u * Math.PI) * 2.15;
      this.bossStageYaw = Math.atan2(HERO_HOLD_POS.x - this.bossStagePos.x, HERO_HOLD_POS.z - this.bossStagePos.z);
    } else {
      this.bossStagePos.copy(BOSS_HOLD_POS);
      this.bossStageYaw = Math.atan2(HERO_HOLD_POS.x - BOSS_HOLD_POS.x, HERO_HOLD_POS.z - BOSS_HOLD_POS.z);
    }

    // Apply live transforms & CineActing poses for Hero, Yan Hu & parked minions
    this.host.resetHeroMotion?.();
    const hp = this.host.heroPos();
    hp.set(this.heroStagePos.x, 0, this.heroStagePos.z);
    const ha = this.host.heroActor?.();
    if (ha) {
      ha.root.position.copy(this.heroStagePos);
      ha.yaw = this.heroStageYaw;
      ha.root.rotation.y = this.heroStageYaw;
      this.choreo.applyHeroPose(ha, t, this.shiftDur);
    }
    this.placeBossAt(this.bossStagePos, this.bossStageYaw);
    const ba = this.host.bossActor?.();
    if (ba) {
      this.choreo.applyBossPose(ba, t, this.shiftDur);
    }
    this.parkMinionsSafely();
  }

  private doSnapChains() {
    this.chainsSnapped = true;
    this.headChains.visible = false;
    this.chainRig?.snapAndWhip(V3(4.2, 1.95, -14.6), V3(HERO_PALM_POS.x - 0.6, HERO_PALM_POS.y + 1.15, HERO_PALM_POS.z - 0.3));
    cue('ropeSnap', 1.0);
    cue('wallSlam', 0.85);
    shake(0.42 * TUNE.shake);
    for (const pt of [V3(4.6, 1.9, -15.4), V3(8.4, 2.0, -14.75), V3(5.6, 1.5, -16.8)]) {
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
    if (this.ringSlabs) this.ringSlabs.group.visible = true;
  }

  /** Soften the reclining Han bronze colossus (torso sags ~3 voxels, sawn waist molten flow widens & surges!). */
  private applyColossusSoftening(k: number) {
    const s = smooth(k);
    this.torsoGroup.position.set(BODY_POS.x, BODY_POS.y - s * 0.34, BODY_POS.z);
    this.torsoGroup.scale.set(1 + s * 0.03, 1 - s * 0.10, 1 + s * 0.02);
    this.torsoGroup.rotation.set(0, 0, -s * 0.045);

    if (!this.waistSurgeBatch) return;
    this.waistSurgeBatch.reset();
    if (s > 0.04) {
      const pulse = 0.92 + 0.10 * Math.sin(this.shiftT * 10);
      const wScale = (0.55 + s * 0.85) * pulse;
      // Thickened glowing molten copper spilling down from the softened sawn waist into the molten trench!
      this.waistSurgeBatch.push(-3.95, 0.42 - s * 0.12, -13.25, 0.65 * wScale, 0.42, 0.85 * wScale, 0xd26808, 0xff9810);
      this.waistSurgeBatch.push(-3.80, 0.24, -12.65, 0.48 * wScale, 0.28, 1.05 * wScale, 0xff9810, 0xffd236);
      this.waistSurgeBatch.push(-3.65, 0.14, -12.15, 0.28 * wScale, 0.16, 0.72 * wScale, 0xffd236, 0xffe978);
      // Secondary thickened copper rivulet oozing off the south waist flank
      this.waistSurgeBatch.push(-2.55, 0.18, -12.85, 0.38 * wScale, 0.22, 0.78 * wScale, 0xe87a0c, 0xffb824);
      this.waistSurgeBatch.mesh.visible = true;
    } else {
      this.waistSurgeBatch.mesh.visible = false;
    }
    this.waistSurgeBatch.commit();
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

  /** Climax beat: shockwave ripples across the molten copper lake with heavy viscous glob eruptions & craters! */
  private fireClimaxHeatwave() {
    this.climaxFired = true;
    this.host.flareCopper?.(1.0);
    cue('roar', 0.85);
    cue('wallSlam', 0.75);
    shake(0.38 * TUNE.shake);
    // Heavy viscous molten globs & bright craters erupting radially across the molten copper sea (NO fine water spray!)
    for (const [gx, gz] of [
      [-4.2, 2.2], [0.0, 1.4], [4.2, 2.2],
      [-2.8, -2.2], [2.8, -2.2], [0.0, 4.4],
    ] as const) {
      const pt = V3(gx, -0.35, gz);
      this.copperFx?.spawnGlobSplash(pt, { count: 4, speed: 2.2, up: 3.4, scale: 1.05, surfaceY: -0.42 });
      fxEmbers(pt, 0xff9a18, 6, { r: 1.2, up: 4.2, life: 0.95 });
    }
    fxRing(V3(-1.0, -0.30, 5.2), 0xffb828, 6.2, { life: 0.62, width: 0.34, fill: 0.08 });
    fxRing(V3(0.0, -0.32, 0.0), 0xffa81c, 4.8, { life: 0.54, width: 0.28, fill: 0.06 });
    fxFlare(V3(-1.0, 0.55, 6.8), 0xffb020, 4.4, 0.48);
  }

  /** Guarantee hero never finishes Phase-2 shift standing on a molten pit or inside the rolled head. */
  private ensureHeroSafe() {
    const hp = this.host.heroPos();
    const g = this.host.grid;
    const inPit = !!g.pitAt(hp.x, hp.z) || g.at(hp.x, hp.z) !== FLOOR;
    const inHead = Math.abs(hp.x - HEAD_END.x) < 1.8 && Math.abs(hp.z - HEAD_END.z) < 1.8;
    if (!inPit && !inHead) return;
    const anchors: Array<[number, number]> = [
      [-1.6, 10.6],    // South Island center-left (Hero Hold position!)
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

  /** Update the rolling giant bronze head position deterministically for timestamp t (rolls past camera at t=7.42s -> settles at HEAD_END at t=8.45s!). */
  private updateHeadRoll(t: number) {
    if (!this.chainsSnapped || this.headSettled) return;
    if (t < 7.05) {
      // Shakes free at HEAD_START right after chains snap
      const wob = Math.sin(t * 28) * 0.08;
      this.headGroup.position.set(HEAD_START.x + wob, 1.44, HEAD_START.z + Math.abs(wob));
      return;
    }
    // Phase A (7.05..7.55s): rolls from HEAD_START right past Hero on the giant palm & straight across the NW camera lens (wipe at t=7.42s)!
    // Phase B (7.55..8.45s): thunders across the east causeway onto South Island HEAD_END = (3.45, 1.36, 10.2)!
    if (t < 7.55) {
      const u = clamp01((t - 7.05) / 0.50);
      const wipePt = V3(-7.6, 1.85, -13.2); // directly between Hero (-6.1, 0.6, -11.9) and NW camera (-9.4, 2.05, -14.8)!
      const hx = HEAD_START.x + (wipePt.x - HEAD_START.x) * u;
      const hz = HEAD_START.z + (wipePt.z - HEAD_START.z) * u;
      const bounce = Math.abs(Math.sin(u * Math.PI * 2)) * 0.45;
      this.headGroup.position.set(hx, 1.55 + bounce, hz);
      this.headGroup.rotation.set(-0.44 + u * Math.PI * 1.4, -0.28 + u * 0.9, 0.22 + u * Math.PI * 0.8);
      return;
    }
    const u = clamp01((t - 7.55) / 0.90);
    const e = smooth(u);
    const startSouth = V3(5.6, 1.45, -2.5);
    const hx = startSouth.x + (HEAD_END.x - startSouth.x) * e + Math.sin(e * Math.PI) * 1.6;
    const hz = startSouth.z + (HEAD_END.z - startSouth.z) * e;
    const bounce = Math.abs(Math.sin(e * Math.PI * 2)) * (1 - e * 0.65) * 0.72;
    this.headGroup.position.set(hx, 1.38 + bounce, hz);
    this.headGroup.rotation.set(-0.44 + e * Math.PI * 2.0, -0.28 - 0.20 * e, 0.22 - 0.06 * e);

    const bounceIdx = Math.floor(e * 2);
    if (bounceIdx > this.bouncesDone && bounceIdx < 2) {
      this.bouncesDone = bounceIdx;
      shake(0.28 * TUNE.shake);
      cue('wallSlam', 0.72);
      fxSmoke(V3(hx, 0.2, hz), 0x6a6e76, 7, { r: 0.9, spd: 1.8, up: 0.7, s: 0.45, life: 0.7 });
      fxSparks(V3(hx, 0.35, hz), 0xffb028, 10, 4.5);
      this.host.blocks.scar(hx, hz, 'slam', { r: 1.4 });
    }
    if (u >= 1) this.settleHead();
  }

  /** Locate the scene's HemisphereLight once so stage-driven upward molten bounce illuminates island cliffs, colossus underside, and fighters cleanly. */
  private ensureHemiLight() {
    if (this.hemiBound) return;
    let root: THREE.Object3D = this.host.root;
    while (root.parent) root = root.parent;
    root.traverse(o => {
      if (!this.hemiLight && o instanceof THREE.HemisphereLight) {
        this.hemiLight = o;
        this.hemiOrigSky.copy(o.color);
        this.hemiOrigGround.copy(o.groundColor);
        this.hemiOrigI = o.intensity;
        this.hemiBound = true;
      }
    });
  }

  /**
   * Synchronize natural sky, volumetric smoke, vista haze, soft copper halo veil, and upward molten bounce lighting
   * strictly from the semantic drama stage (decoupled from timeline duration!).
   */
  private syncAtmosphereStage(stage: MintDramaStage, progress: number, dt: number, extra?: MintStageExtra) {
    this.mintSky.setDramaStage(stage, progress, extra);
    this.mintSky.update(dt);
    const sc = this.mintSky.cfg;
    updateMintVistaAtmos(worldCamera.position, sc.copperGlow, sc.nanggongSurge);

    // Soft optical glow halo floating smoothly above the exposed molten copper lake (hidden in P1 -> 0 P1 draw calls!)
    this.haloTime += dt;
    const haloHeat = stage === 'p1' ? 0 : Math.max(0, sc.copperGlow - 0.12) / 0.88;
    const haloOn = haloHeat > 0.02 || sc.gradeFlash > 0.02;
    this.copperHalo.mesh.visible = haloOn;
    if (haloOn) {
      this.copperHalo.mat.uniforms.uTime.value = this.haloTime;
      this.copperHalo.mat.uniforms.uHeat.value = haloHeat;
      this.copperHalo.mat.uniforms.uFlash.value = sc.gradeFlash;
    }

    // Bottom-up soft molten orange hemisphere bounce & cool nocturnal sky contrast (decays upward cleanly!)
    this.ensureHemiLight();
    if (this.hemiLight) {
      const h = sc.gradeHeat;
      const fl = sc.gradeFlash;
      const hd = sc.gradeHold;
      // P1: cool slate sky + restrained warm ground -> Motion/Hold: deep cool indigo sky + vivid bottom-up molten orange bounce!
      this.hemiLight.color.setRGB(
        0.34 - h * 0.14 - hd * 0.05 + fl * 0.10,
        0.44 - h * 0.16 - hd * 0.05 + fl * 0.09,
        0.60 - h * 0.14 - hd * 0.04 + fl * 0.06,
      );
      this.hemiLight.groundColor.setRGB(
        0.38 + h * 0.58 + fl * 0.16,
        0.18 + h * 0.22 + fl * 0.14,
        0.09 - h * 0.06 + fl * 0.08,
      );
      this.hemiLight.intensity = this.hemiOrigI * (0.94 + h * 0.20 + fl * 0.14);
    }
    // Scale sawn-waist molten point light subtly with stage heat
    this.cutLight.intensity = 3.8 + sc.copperGlow * 2.0 + sc.gradeFlash * 1.4;
  }

  /** Map the current 12s timeline cursor to semantic Mint drama stages (first caller of the stage-driven API). */
  private resolveShiftStage(t: number): { stage: MintDramaStage; progress: number; flash?: number } {
    if (t < 1.50) return { stage: 'omen', progress: clamp01(t / 1.50) };
    if (t < 7.80) return { stage: 'motion', progress: clamp01((t - 1.50) / 6.30) };
    if (t < 9.75) {
      const p = clamp01((t - 7.80) / 1.95);
      // Beat 4 parry shockwave peaks right at t = 8.85s then falls back smoothly!
      const flash = Math.exp(-Math.pow((t - 8.85) / 0.34, 2));
      return { stage: 'catch', progress: p, flash };
    }
    if (t < 10.65) return { stage: 'hold', progress: clamp01((t - 9.75) / 0.90) };
    return { stage: 'p2', progress: clamp01((t - 10.65) / 1.35) };
  }

  update(realDt: number, skipPressed: boolean, qteInput?: SetpieceQteInputSnap) {
    const dt = Math.min(0.05, Math.max(0, realDt));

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

    // 2) Phase-2 collapse setpiece (12.0s orbiting close-up)
    if (this.shiftActive) {
      let simDt = dt;
      if (this.frozenShiftT != null) {
        this.shiftT = this.frozenShiftT;
        simDt = 0;
      } else if (this.qte?.active && qteInput) {
        const step = this.qte.step(realDt, this.shiftT, qteInput);
        if (step.skipped) {
          this.skipShift();
          return;
        }
        simDt = step.simDt;
        this.shiftT += simDt;
      } else {
        // Long-press skip support even before QTE chain is active in Step 1 (also accepts Esc/hold)
        if (qteInput?.skipHeld && this.shiftT > 0.45) {
          this.skipShift();
          return;
        }
        this.shiftT += simDt;
      }

      const t = this.shiftT;
      this.host.setHeroInv(30);

      // Detect hard camera cut at the giant-head wipe (t = 7.45s) so world camera snaps cleanly without sweeping across the arena
      const shotIdx = t < 7.45 ? 0 : 1;
      if (this.activeCamShot !== -1 && shotIdx !== this.activeCamShot) {
        this.pendingCameraCut = true;
      }
      this.activeCamShot = shotIdx;

      // Update Hero, Yan Hu & minions along the choreographed timeline + CineActing tracks
      this.choreo.step(simDt, t, this.heroStagePos, this.bossStagePos, this.host.heroActor?.() ?? null);
      this.updateStagedActors(t);

      // 1) Whole-sheet viscous molten copper rise & cell-by-cell crust cracking
      let copperRise = 0;
      let copperCrack = 0;
      if (t < 1.50) {
        const u = smooth(t / 1.50);
        copperRise = u * 0.55;
        copperCrack = u * 0.38;
      } else if (t < 6.80) {
        const u = smooth((t - 1.50) / 5.30);
        copperRise = 0.55 + u * 0.40;
        copperCrack = 0.38 + u * 0.54;
      } else if (t < 10.65) {
        copperRise = 0.95 + (t >= 8.80 && t < 9.40 ? 0.05 : 0);
        copperCrack = 0.92;
      } else {
        const u = smooth((t - 10.65) / 1.35);
        copperRise = 0.95 * (1 - u);
        copperCrack = 0.92 * (1 - u);
      }
      this.host.setCopperState?.(copperRise, copperCrack);

      // 2) Outward-to-inward orbit-following slab upheaval & slide-plunge (only 2 draw calls!)
      let gridDirty = false;
      this.ringSlabs?.update(t, (rect, cx, cz) => {
        this.host.grid.setPit(rect, 'molten');
        gridDirty = true;
        this.copperFx?.spawnGlobSplash(V3(cx, -0.45 + copperRise * 0.35, cz), {
          count: 4,
          speed: 2.1,
          up: 3.2,
          scale: 0.95,
          surfaceY: -0.45 + copperRise * 0.35,
        });
        fxEmbers(V3(cx, -0.15, cz), 0xff9414, 5, { r: 0.9, up: 2.6, life: 0.65 });
      });
      if (gridDirty) this.host.refreshNav();

      // 3) Broad viscous crust swells & splitting slag plates in camera sightline
      if (!(this.swellFiredMask & 1) && t >= 1.25) {
        this.swellFiredMask |= 1;
        this.copperFx?.spawnCrustSwell(-2.2, -0.35, -0.2, 3.2, 2.4, 2.2);
      }
      if (!(this.swellFiredMask & 2) && t >= 3.10) {
        this.swellFiredMask |= 2;
        this.copperFx?.spawnCrustSwell(-3.8, -0.25, -4.8, 3.0, 2.4, 2.0);
      }
      if (!(this.swellFiredMask & 4) && t >= 7.80) {
        this.swellFiredMask |= 4;
        this.copperFx?.spawnCrustSwell(-0.8, -0.22, 3.2, 3.6, 2.6, 2.4);
      }

      // 4) Broad concentric molten copper domes ("馒头形": base width >= 2.4x height, cracking/sliding crust, 4 heavy globs, sealing crater!)
      if (!this.col2Fired && t >= 3.15) {
        this.col2Fired = true;
        this.copperFx?.spawnColumn(-2.6, -5.6, { baseY: -0.34, maxH: 1.15, radius: 1.55, riseDur: 0.48, holdDur: 0.46, slumpDur: 0.58 });
      }
      if (!this.colBeat2Fired && t >= 4.22) {
        this.colBeat2Fired = true;
        // Primary Beat 2 molten copper dome swelling right ahead of Liu Bai as she leaps onto the dark-bronze giant palm!
        this.copperFx?.spawnColumn(-6.35, -9.25, { baseY: -0.30, maxH: 1.25, radius: 1.58, riseDur: 0.44, holdDur: 0.50, slumpDur: 0.58 });
        cue('fire', 0.95);
        shake(0.28 * TUNE.shake);
      }

      // 5) Softening Han Bronze Colossus (t = 3.2..6.5s: torso sags downward & sawn waist molten runoff widens!)
      const softK = clamp01((t - 3.20) / 3.30);
      this.applyColossusSoftening(softK);

      // 6) Forged iron mooring chains: pull taut & heat cherry-red -> glowing orange (0..6.25s) -> snap & whip toward palm -> cleave into square iron links!
      if (!this.chainsSnapped) {
        const tens = clamp01(t / 4.2);
        const heat = clamp01((t - 0.8) / 4.8);
        this.chainRig?.setTension(tens, heat);
        if (t >= 6.25) this.doSnapChains();
      } else {
        const whipU = clamp01((t - 6.25) / 0.42);
        this.chainRig?.setWhipProgress(whipU);
        if (!this.whipShattered && t >= 6.66) {
          this.whipShattered = true;
          this.chainRig?.shatterWhip(V3(HERO_PALM_POS.x + 0.65, HERO_PALM_POS.y + 1.05, HERO_PALM_POS.z - 0.15));
          fxSparks(V3(HERO_PALM_POS.x + 0.65, HERO_PALM_POS.y + 1.05, HERO_PALM_POS.z - 0.15), 0xffd048, 22, 7.2, { life: 0.48 });
          cue('parry', 0.95);
          shake(0.32 * TUNE.shake);
        }
      }

      // 7) Giant bronze head close-pass roll (passes right between Liu Bai & lens at t = 7.42s -> settles at HEAD_END!)
      this.updateHeadRoll(t);

      // 7.5) Distant Vista Event (~6.0s): Luoyang Nanggong Palace roof collapses into a rising spark pillar & the 4 fires link into one!
      const vistaP = clamp01((t - 5.85) / 1.55);
      setMintVistaCollapse(vistaP);
      // Drive natural burning-Luoyang sky, volumetric smoke, air halo & stage color grading via semantic drama stage!
      const st = this.resolveShiftStage(t);
      this.syncAtmosphereStage(st.stage, st.progress, this.frozenShiftT != null ? 0 : (simDt > 0 ? simDt : 0.001), {
        copperRise,
        nanggongSurge: vistaP,
        flash: st.flash,
      });
      if (!this.vistaCueFired && t >= 6.00) {
        this.vistaCueFired = true;
        cue('boom', 0.55);
        shake(0.18 * TUNE.shake);
      }

      // 8) Upward-bouncing molten orange under-glow (positioned below deck/palm lip so bronze palm & fighters are genuinely underlit from below!)
      const ugX = t < 7.45 ? this.heroStagePos.x + 0.9 : (this.heroStagePos.x + this.bossStagePos.x) * 0.5;
      const ugZ = t < 7.45 ? this.heroStagePos.z + 1.4 : (this.heroStagePos.z + this.bossStagePos.z) * 0.5;
      const ugY = t < 7.45 ? -0.10 : 0.16;
      const flashBoost = this.mintSky.cfg.gradeFlash * 1.1;
      const ugI = t > 10.65 ? 6.4 * (1 - smooth((t - 10.65) / 1.35)) : (3.6 + copperRise * 3.8 + flashBoost);
      this.copperFx?.setUnderglow(ugX, ugY, ugZ, ugI);

      // Step molten FX & dynamic forged iron chains on the shared setpiece clock!
      this.copperFx?.update(simDt > 0 ? simDt : 0.001);
      this.chainRig?.update(simDt > 0 ? simDt : 0.001);

      // Climax molten sea flare right on Beat 4 parry shockwave (t = 8.85s)!
      if (!this.climaxFired && t >= 8.85) this.fireClimaxHeatwave();

      // Finish the 12.0s setpiece cleanly -> Phase-2 Four-Island Molten Copper Combat!
      if (this.frozenShiftT == null && t >= this.shiftDur) {
        if (this.qte?.active) this.qte.finish(false);
        if (!this.chainsSnapped) this.doSnapChains();
        if (!this.headSettled) this.settleHead();
        // Ensure all collapsible pits are marked molten identically to before
        const coll = this.host.sp.fixed?.collapsible ?? [];
        for (const r of coll) this.host.grid.setPit(r, 'molten');
        this.releaseTransientShiftFx();
        this.host.setCopperState?.(0, 0);
        this.applyColossusSoftening(1.0);
        this.palmGroup.position.copy(BODY_POS);
        setMintVistaCollapse(1.0);
        this.host.refreshNav();
        this.choreo.reset();
        this.host.setHeroScriptPose?.(null);
        this.host.placeHeroSafe(HERO_HOLD_POS.x, HERO_HOLD_POS.z);
        this.ensureHeroSafe();
        this.placeBossAt(BOSS_HOLD_POS, 0);
        this.parkMinionsSafely();
        this.cineShot.stop();
        CINE_LENS.reset();
        this.shiftActive = false;
        this.shifted = true;
        this.activeCamShot = -1;
        this.host.setHeroInv(0.75);
      }
    } else {
      // Steady-state Phase 1 (cool burning city) vs Phase 2 (post-collapse warm molten lake combat!)
      this.syncAtmosphereStage(this.shifted ? 'p2' : 'p1', 1.0, dt);
      // Keep copperFX ticking briefly if demoElementStage is active outside shift!
      if (this.demoElementActive) {
        this.copperFx?.update(dt);
        this.chainRig?.update(dt);
      }
    }
  }

  private demoElementActive = false;

  /** QA helper for element.jpg: stage deterministic frozen close-up moments of the molten copper dome (0..3). */
  demoElementStage(stage: number) {
    // Freeze the staged instant so screenshot wait frames don't drift past the mid-air glob fling!
    this.demoElementActive = false;
    this.introActive = false;
    if (this.staticSlabs) this.staticSlabs.visible = false;
    this.ringSlabs?.hideAll();
    const coll = this.host.sp.fixed?.collapsible ?? [];
    for (const r of coll) this.host.grid.setPit(r, 'molten');
    this.ensureShiftFx(false);
    this.copperFx!.clear();
    this.headChains.visible = false;
    this.chainRig!.mesh.visible = false;

    if (stage === 0) {
      // Stage 0 (鼓起): Broad concentric molten dome bulging up with dark slag crust cap just beginning to part!
      this.host.setCopperState?.(0.75, 0.35);
      this.copperFx!.spawnColumn(0.0, 0.0, { baseY: -0.26, maxH: 1.38, radius: 1.78, riseDur: 0.60, holdDur: 0.50, slumpDur: 0.65 });
      this.copperFx!.setUnderglow(0.0, 0.10, 1.4, 6.2);
      for (let i = 0; i < 8; i++) this.copperFx!.update(1 / 30);
    } else if (stage === 1) {
      // Stage 1 (裂皮): Dome nearing full height — chunky dark slag crust plates split apart & sliding flush down the concentric slope!
      this.host.setCopperState?.(0.82, 0.65);
      this.copperFx!.spawnColumn(0.0, 0.0, { baseY: -0.26, maxH: 1.38, radius: 1.78, riseDur: 0.60, holdDur: 0.50, slumpDur: 0.65 });
      this.copperFx!.setUnderglow(0.0, 0.15, 1.4, 6.8);
      for (let i = 0; i < 16; i++) this.copperFx!.update(1 / 30);
    } else if (stage === 2) {
      // Stage 2 (甩坨): Dome at crest with 4 large cohesive multi-cell heavy globs caught cleanly mid-arc!
      this.host.setCopperState?.(0.85, 0.72);
      this.copperFx!.spawnColumn(0.0, 0.0, { baseY: -0.26, maxH: 1.38, radius: 1.78, riseDur: 0.60, holdDur: 0.50, slumpDur: 0.65 });
      this.copperFx!.setUnderglow(0.0, 0.20, 1.4, 7.2);
      for (let i = 0; i < 25; i++) this.copperFx!.update(1 / 30);
    } else {
      // Stage 3 (塌回): Dome collapsed back into the bath — wide stepped glowing crater visibly sealing inward from outer crust!
      this.host.setCopperState?.(0.65, 0.45);
      this.copperFx!.spawnColumn(0.0, 0.0, { baseY: -0.26, maxH: 1.38, radius: 1.78, riseDur: 0.60, holdDur: 0.50, slumpDur: 0.65 });
      this.copperFx!.setUnderglow(0.0, 0.15, 1.4, 6.4);
      for (let i = 0; i < 62; i++) this.copperFx!.update(1 / 30);
    }
  }

  /** QA helper: freeze/scrub the 12s setpiece at an exact timestamp `t` (or resume with `null`). */
  freezeShiftAt(t: number | null) {
    const prevT = this.shiftT;
    if (t != null) {
      if (!this.shiftActive) {
        this.shifted = false;
        this.startShift();
      }
      // Set frozenShiftT AFTER startShift() (startShift resets frozenShiftT = null!) so freeze truly holds!
      this.frozenShiftT = t;
      if (Math.abs(t - prevT) > 0.20) this.pendingCameraCut = true;
      this.shiftT = t;
      this.update(0.001, false);
    } else {
      this.frozenShiftT = null;
    }
  }

  /** Compute blended camera framing during intro reveal or 12s Phase-2 collapse; returns null during regular combat. */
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
      this.cineShot.setTime(this.shiftT);
      return this.cineShot.camPose(normal, (cam, ct) => {
        // Subtle furnace-rumble micro-tremor during active floor collapse (never shakes harshly at 4m close-up!)
        const vib = ct > 1.2 && ct < 9.5 ? 0.024 : 0.0;
        if (vib > 0.001) {
          cam.base.x += Math.sin(ct * 46.0) * vib;
          cam.base.y += Math.cos(ct * 53.0) * vib * 0.75;
        }
      });
    }

    return null;
  }

  private measureActorScreenPct(a: BattleActor | null): {
    pct: number;
    headPct: number;
    headNdcX: number;
    headNdcY: number;
    headInView: boolean;
    waistPct: number;
    footPct: number;
    inView: boolean;
  } | null {
    if (!a) return null;
    a.root.updateMatrixWorld(true);
    worldCamera.updateMatrixWorld(true);
    const b = a.bones;
    const pts: THREE.Vector3[] = [];
    const headBone = b.hat ?? b.head;
    let headNdcX = -2;
    let headNdcY = -2;
    let headNdcZ = 2;
    if (headBone) {
      const p = new THREE.Vector3();
      headBone.getWorldPosition(p);
      p.y += b.hat ? 0.22 : 0.28;
      pts.push(p);
      const hn = p.clone().project(worldCamera);
      headNdcX = hn.x;
      headNdcY = hn.y;
      headNdcZ = hn.z;
    }
    const waistBone = b.spine ?? b.hips ?? a.body;
    const wp = new THREE.Vector3();
    waistBone.getWorldPosition(wp);
    const waistNdcY = wp.clone().project(worldCamera).y;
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
      const hn = pts[0].clone().project(worldCamera);
      headNdcX = hn.x;
      headNdcY = hn.y;
      headNdcZ = hn.z;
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
    const headInView = headNdcZ > -1.0 && headNdcZ < 1.0 && headNdcX > -0.96 && headNdcX < 0.96 && headNdcY > -0.96 && headNdcY < 0.96;
    const toPct = (ndcY: number) => +(((ndcY + 1) * 0.5) * 100).toFixed(1);
    return {
      pct: +pct.toFixed(1),
      headPct: anyFront ? toPct(headNdcY) : 0,
      headNdcX: +headNdcX.toFixed(3),
      headNdcY: +headNdcY.toFixed(3),
      headInView,
      waistPct: anyFront ? toPct(waistNdcY) : 0,
      footPct: anyFront ? toPct(yMin) : 0,
      inView,
    };
  }

  state() {
    const ha = this.host.heroActor?.() ?? null;
    const ba = this.host.bossActor?.() ?? null;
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
      skyStage: this.mintSky.cfg.stage,
      skyStageProgress: +this.mintSky.cfg.stageProgress.toFixed(2),
      grade: this.mintSky.getMintGrade().map(v => +v.toFixed(2)),
      heroScreenPct: heroBox?.pct ?? 0,
      heroHeadPct: heroBox?.headPct ?? 0,
      heroHeadNdcX: heroBox?.headNdcX ?? 0,
      heroHeadNdcY: heroBox?.headNdcY ?? 0,
      heroHeadInView: heroBox?.headInView ?? false,
      heroWaistPct: heroBox?.waistPct ?? 0,
      heroFootPct: heroBox?.footPct ?? 0,
      heroInView: heroBox?.inView ?? false,
      bossScreenPct: bossBox?.pct ?? 0,
      bossHeadNdcX: bossBox?.headNdcX ?? 0,
      bossHeadNdcY: bossBox?.headNdcY ?? 0,
      bossInView: bossBox?.inView ?? false,
      heroBossDist,
      qteMode: this.qteMode,
      qte: this.qte ? {
        active: this.qte.active,
        ...this.qte.getResult(),
        hud: this.qte.hudState(),
      } : null,
      headPos: [
        +this.headGroup.position.x.toFixed(2),
        +this.headGroup.position.y.toFixed(2),
        +this.headGroup.position.z.toFixed(2),
      ],
    };
  }

  dispose() {
    if (this.hemiLight) {
      this.hemiLight.color.copy(this.hemiOrigSky);
      this.hemiLight.groundColor.copy(this.hemiOrigGround);
      this.hemiLight.intensity = this.hemiOrigI;
      this.hemiLight = null;
    }
    this.mintSky.dispose();
    this.cineShot.stop();
    this.qte?.dispose();
    this.qte = null;
    this.releaseTransientShiftFx();
    this.waistSurgeBatch?.dispose();
    this.waistSurgeBatch = null;
    this.host.setCopperState?.(0, 0);
    setMintVistaCollapse(0);
    CINE_LENS.reset();
    this.host.setHeroScriptPose?.(null);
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
