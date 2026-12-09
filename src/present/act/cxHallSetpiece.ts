// 第五关 · 许都雪 · 藏刀阁（cx_hall / cx_vault · 最终首领 崔玄）动态演出与二十六刀落地崩阁系统（返工精修版）：
//   1. 一阶段（完全封闭暖烛高阁 · 三面二十六柄文家巨刀列）：
//      - 进场一阶段彻底隐藏屋外雪夜远景与冬夜天空，绝不穿帮；亮相镜头抬头可见粗大深木横梁与平棊天花，战斗镜头上沿直见北墙下层巨刀列与连枝铜灯。
//      - 精确 26 柄 2.90m 宽面体素环首大刀（北墙 2 列×5=10、西墙 2 列×4=8、东墙 2 列×4=8），每列垫黑漆底板、朱柱夹峙、脚下连枝铜灯，
//        刀刃配有 12 fps 逐格步进的烛光高光点（非平滑扫光），冷冽亮钢比墙面高两档，在俯视战斗镜头与抬头亮相镜头里都一眼读出「满墙大刀」。
//   2. 进场亮相镜头（约 2.65 秒，0.25 秒后可跳过）：
//      - 机位略偏右，刘白全身稳落画面左下三分之一（不挡中线与崔玄），镜头从南门口低处沿北墙刀列自地一路抬至头顶粗梁，再落回定格于两列巨刀间背立的崔玄。
//   3. 二阶段「万刀震落 · 崩壁露雪」（约 3.90 秒，0.45 秒后可跳过、主角无敌、结束保安全站位）：
//      - 26 柄巨刀震脱分四波旋落插地，其中 14 柄在中庭排成 4 道横平竖直、前后错开的短刀列（4+4+3+3，柄距 0.95m，列间通道 ≥ 8m，露地高 1.65m），12 柄插在外廊与碎北口；
//      - 北墙与北半边屋顶向外崩塌，瞬间显现高台之外一层层退低的雪夜许都重檐与暖窗；
//      - 切回战斗镜头瞬间可见「冷暖对半」：北面三分之一地板铺开大块冷蓝灰月光木板与一格厚直角积雪、留 3 段覆雪断梁残骸掩体与断墙桩、大颗方块雪斜灌北半殿，南半殿保持暖烛红木。
import * as THREE from 'three';
import { V3, camera as worldCamera } from '../engine/world';
import { MAP_CELL } from '../asm/roomMaps';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import { CX } from '../asm/cui/cx_kit';
import { cxHallLayout } from '../asm/cui/cx_hall_vista';
import type { Blocks } from './blocks';
import type { Solids, Solid } from './solids';
import { fxChips, fxRing, fxSparks } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { TUNE } from './tune';
import { effectLimit } from '../look/quality';
import type { BattleActor } from '../bestiary/battle';
import type { UiLayer } from '../ui3d/layer';
import type { SetpieceQteHudState, SetpieceQteInputSnap, SetpieceQteMode, SetpieceQteResult } from './setpieceQte';
import { CxHallV3Runner, CX_SHIFT_DUR } from './cxHallV3Runner';

const TIMBER_CHIPS = [0x4e3528, CX.redD, CX.tile, CX.snow, 0x362720];
const STEEL_SPARKS = 0xd8ecff;

type Layout = ReturnType<typeof cxHallLayout>;

export interface CxHallHost {
  root: THREE.Object3D;
  sp: ShapePlan;
  grid: FloorGrid;
  solids: Solids;
  blocks: Blocks;
  refreshNav: () => void;
  heroPos: () => THREE.Vector3;
  heroActor?: () => BattleActor | null;
  setHeroScriptPose?: (fn: (() => void) | null) => void;
  placeHeroSafe: (x: number, z: number) => void;
  ensureFoesSafe: () => void;
  bossPos: () => THREE.Vector3 | null;
  bossActor?: () => BattleActor | null;
  setBossPos?: (x: number, y: number, z: number, yaw: number) => void;
  setHeroInv: (s: number) => void;
  setOutdoorSky: (on: boolean) => void;
  uiLayer?: UiLayer;
  onVibrate?: (level: 'light' | 'medium' | 'heavy') => void;
  onQteMissDamage?: (dmg: number) => void;
  onQteComplete?: (res: SetpieceQteResult) => void;
  onShiftStart?: () => void;
  onShiftEnd?: () => void;
}

export interface CxHallCam {
  base: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

interface BladeSlot {
  wallPos: THREE.Vector3;
  wallQuat: THREE.Quaternion;
  floorPos: THREE.Vector3;
  floorQuat: THREE.Quaternion;
  tactical: boolean;
  rattleT: number;
  launchT: number;
  flightDur: number;
  arcH: number;
  spinDir: number;
  warnShown: boolean;
  landed: boolean;
  warnMesh: THREE.Mesh | null;
}

interface CollapseChunk {
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  delay: number;
  gravity: number;
  fallen: boolean;
  isRoof: boolean;
  tier: number;
  widthM: number;
  heightM: number;
  restY: number;
  slideDur: number;
  slideVelZ: number;
  slideVelX: number;
  bounceH: number;
  hitRotX: number;
  finalRotX: number;
  finalRotY: number;
  finalRotZ: number;
  maxZ: number;
  hideAfter: number;
  impactFired: boolean;
}

interface ScatteredBlade {
  startPos: THREE.Vector3;
  startQuat: THREE.Quaternion;
  vel: THREE.Vector3;
  spinVel: THREE.Vector3;
  delay: number;
  gravity: number;
  restY: number;
  slideDur: number;
  slideVelZ: number;
  slideVelX: number;
  bounceH: number;
  finalYaw: number;
  finalPitch: number;
  finalRoll: number;
  maxZ: number;
}

interface VoxelDustCube {
  basePos: THREE.Vector3;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  delay: number;
  life: number;
  size: number;
}

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

interface BoxDef {
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  col: number;
  topCol?: number;
}

const tmpC = new THREE.Color();

function packVoxelBoxes(boxes: BoxDef[], shade = true): THREE.BufferGeometry {
  const fc = boxes.length * 6;
  const vc = fc * 4;
  const pos = new Float32Array(vc * 3);
  const nrm = new Float32Array(vc * 3);
  const col = new Float32Array(vc * 3);
  const idx = vc > 65535 ? new Uint32Array(fc * 6) : new Uint16Array(fc * 6);
  let vi = 0, ii = 0;

  const face = (
    p0: [number, number, number], p1: [number, number, number], p2: [number, number, number], p3: [number, number, number],
    nx: number, ny: number, nz: number, hex: number, mul: number,
  ) => {
    tmpC.setHex(hex);
    const r = Math.min(1, tmpC.r * mul), g = Math.min(1, tmpC.g * mul), b = Math.min(1, tmpC.b * mul);
    const base = vi;
    const pts = [p0, p1, p2, p3];
    for (let k = 0; k < 4; k++) {
      const o = vi * 3;
      pos[o] = pts[k][0]; pos[o + 1] = pts[k][1]; pos[o + 2] = pts[k][2];
      nrm[o] = nx; nrm[o + 1] = ny; nrm[o + 2] = nz;
      col[o] = r; col[o + 1] = g; col[o + 2] = b;
      vi++;
    }
    idx[ii++] = base; idx[ii++] = base + 1; idx[ii++] = base + 2;
    idx[ii++] = base; idx[ii++] = base + 2; idx[ii++] = base + 3;
  };

  for (const b of boxes) {
    const { x0, y0, z0, x1, y1, z1 } = b;
    const top = b.topCol ?? b.col;
    face([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 1, 0, top, shade ? 1.12 : 1);
    face([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, -1, 0, b.col, shade ? 0.65 : 1);
    face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, b.col, shade ? 1.0 : 1);
    face([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1, b.col, shade ? 0.78 : 1);
    face([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0, b.col, shade ? 0.9 : 1);
    face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0, b.col, shade ? 0.84 : 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

function quatFromBasis(ex: THREE.Vector3, ey: THREE.Vector3, ez: THREE.Vector3): THREE.Quaternion {
  const m = new THREE.Matrix4().makeBasis(ex, ey, ez);
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

/** Build shared voxel geometry for ONE monumental 2.90m × 0.28m Han Ring-Pommel Blade (local +Y = tip 0 -> pommel 2.90m, +X = keen edge!). */
function buildGiantBladeGeometries(): { body: THREE.BufferGeometry; glint: THREE.BufferGeometry; sparkle: THREE.BufferGeometry } {
  const bodyBoxes: BoxDef[] = [
    // Bold tapered steel point (y = 0.00..0.44)
    { x0: -0.08, y0: 0.00, z0: -0.042, x1: 0.09, y1: 0.20, z1: 0.042, col: 0xd8e6f6 },
    { x0: -0.13, y0: 0.20, z0: -0.046, x1: 0.13, y1: 0.44, z1: 0.046, col: 0xc8daf0 },
    // Heavy broad Han blade (width 0.28m = 4 scene voxels, thickness 0.096m — unmistakably reads as a massive blade from 35° top-down!)
    { x0: -0.14, y0: 0.44, z0: -0.048, x1: -0.02, y1: 2.16, z1: 0.048, col: 0x8ea2ba }, // dark spine fuller
    { x0: -0.02, y0: 0.44, z0: -0.044, x1:  0.11, y1: 2.16, z1: 0.044, col: 0xd6e4f4 }, // bright cold steel flat
    // Heavy gilded bronze crossguard (格, y = 2.16..2.28)
    { x0: -0.26, y0: 2.16, z0: -0.088, x1: 0.26, y1: 2.28, z1: 0.088, col: 0xc8922c, topCol: 0xebb846 },
    // Cord-wrapped dark hardwood grip (柄, y = 2.28..2.64)
    { x0: -0.08, y0: 2.28, z0: -0.056, x1: 0.08, y1: 2.64, z1: 0.056, col: 0x261914 },
    // Vivid crimson silk tassel hanging from hilt (红穗)
    { x0:  0.09, y0: 2.22, z0: -0.042, x1: 0.19, y1: 2.68, z1: 0.042, col: 0xd62420, topCol: 0xee3830 },
    // Iconic Han Gilded Ring-Pommel (鎏金环首, hollow gold square ring y = 2.64..2.90)
    { x0: -0.13, y0: 2.64, z0: -0.052, x1: 0.13, y1: 2.70, z1: 0.052, col: 0xe6b640 },
    { x0: -0.13, y0: 2.84, z0: -0.052, x1: 0.13, y1: 2.90, z1: 0.052, col: 0xe6b640 },
    { x0: -0.13, y0: 2.70, z0: -0.052, x1: -0.07, y1: 2.84, z1: 0.052, col: 0xe6b640 },
    { x0:  0.07, y0: 2.70, z0: -0.052, x1: 0.13, y1: 2.84, z1: 0.052, col: 0xe6b640 },
  ];

  // Crisp bright unlit cold-steel cutting edge + gilded ring highlight (pops 2 stops above dark lacquer wall!)
  const glintBoxes: BoxDef[] = [
    { x0: 0.09, y0: 0.22, z0: -0.036, x1: 0.155, y1: 2.15, z1: 0.036, col: 0xdceeff },
    { x0: 0.04, y0: 0.02, z0: -0.032, x1: 0.105, y1: 0.22, z1: 0.032, col: 0xe8f4ff },
    { x0: -0.12, y0: 2.83, z0: -0.058, x1: 0.12, y1: 2.90, z1: 0.058, col: 0xffd252 },
    { x0: -0.12, y0: 2.65, z0: -0.058, x1: 0.12, y1: 2.71, z1: 0.058, col: 0xf2be42 },
  ];

  // Single discrete stepped voxel candlelight glint block (steps notch-by-notch along blade at 12 fps!)
  const sparkleBoxes: BoxDef[] = [
    { x0: 0.05, y0: -0.12, z0: -0.058, x1: 0.175, y1: 0.12, z1: 0.058, col: 0xfff6d4 },
  ];

  return {
    body: packVoxelBoxes(bodyBoxes, true),
    glint: packVoxelBoxes(glintBoxes, false),
    sparkle: packVoxelBoxes(sparkleBoxes, false),
  };
}

/** Build 36 massive (>= 1.5m: ~2.29m × 2.12m × 0.92m) inward-collapsing North Wall masonry blocks (3 vertical tiers × 12 columns = 6 bays × 2) + swift-clearing North Half-Roof. */
function buildCollapsibleNorthArchitecture(L: Layout): CollapseChunk[] {
  const chunks: CollapseChunk[] = [];
  const x0 = L.northOpenX0, x1 = L.northOpenX1, nz = L.northWallZ;
  const span = x1 - x0;
  const bayCount = 6;
  const subPerBay = 2;
  const colCount = bayCount * subPerBay; // 12 columns -> each block is 2.29m wide × 2.08..2.14m tall (>= 1.5m!)
  const colW = span / colCount;

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });

  // 3 masonry tiers: [yBot, yTop] — Tier 2 (top) crashes INWARD first, Tier 1 (mid) second, Tier 0 (base) third!
  const tiers: ReadonlyArray<readonly [number, number]> = [
    [0.00, 2.08], // Tier 0 (lower wall & baseboard, 2.08m tall)
    [2.08, 4.22], // Tier 1 (mid blade-rack wall, 2.14m tall)
    [4.22, 6.35], // Tier 2 (top cornice & shrine lintel, 2.13m tall)
  ];

  // 1) 36 chunky voxel masonry North Wall blocks — crash INWARD (+Z) toward the fighters, bounce, roll, slide, and stop strictly behind the fighter line (>= 6m clear!)
  for (let tierIdx = 0; tierIdx < tiers.length; tierIdx++) {
    const [yBot, yTop] = tiers[tierIdx];
    const yMid = (yBot + yTop) * 0.5;
    const blockH = yTop - yBot;
    const ly0 = yBot - yMid;
    const ly1 = yTop - yMid;
    for (let col = 0; col < colCount; col++) {
      const bay = Math.floor(col / subPerBay);
      const sub = col % subPerBay; // 0 = left half of bay, 1 = right half of bay
      const sx0 = x0 + col * colW;
      const sx1 = sx0 + colW + 0.025;
      const cx = (sx0 + sx1) * 0.5;
      const hw = (sx1 - sx0) * 0.5;
      const isBladeBay = bay === 1 || bay === 4;
      const isShrine = bay === 2 || bay === 3;

      const boxes: BoxDef[] = [
        // Thick chunky Han brick/timber masonry core (0.84m deep)
        { x0: -hw, y0: ly0, z0: -0.46, x1: hw, y1: ly1, z1: 0.24, col: tierIdx === 2 ? 0x452f24 : 0x4e3528, topCol: 0x7c624e },
        // Staggered chiseled stone-brick courses on the north exterior face (-Z) with dark mortar seams so tumbled blocks read as real LEGO masonry, NEVER plain grey slabs!
        { x0: -hw + 0.04, y0: ly0 + 0.08, z0: -0.56, x1: -0.06,      y1: -0.08,      z1: -0.44, col: 0x626c7c, topCol: 0x9aa8bc },
        { x0:  0.06,      y0: ly0 + 0.08, z0: -0.56, x1:  hw - 0.04, y1: -0.08,      z1: -0.44, col: 0x525c6c, topCol: 0x8c9ab0 },
        { x0: -hw + 0.04, y0:  0.08,      z0: -0.56, x1:  0.22,      y1: ly1 - 0.08, z1: -0.44, col: 0x586274, topCol: 0x92a0b4 },
        { x0:  0.34,      y0:  0.08,      z0: -0.56, x1:  hw - 0.04, y1: ly1 - 0.08, z1: -0.44, col: 0x6a7486, topCol: 0xa2b0c4 },
        // Dark mortar & timber tie-beam relief ribs + chiseled fractured stone end-bricks on top/bottom cross-sections (faces camera when lying flat!)
        { x0: -hw + 0.04, y0: ly0 + 0.03, z0: -0.52, x1: hw - 0.04, y1: ly0 + 0.24, z1: 0.28, col: 0x2b1d16 },
        { x0: -hw + 0.04, y0: -0.10,      z0: -0.50, x1: hw - 0.04, y1: 0.10,       z1: 0.27, col: 0x35241c },
        { x0: -hw + 0.04, y0: ly1 - 0.24, z0: -0.52, x1: hw - 0.04, y1: ly1 - 0.02, z1: 0.28, col: 0x6b4b38 },
        { x0: -hw + 0.10, y0: ly1 - 0.02, z0: -0.44, x1: -0.14,      y1: ly1 + 0.06, z1: 0.14, col: 0x564134, topCol: 0x765e4c },
        { x0:  0.14,      y0: ly1 - 0.02, z0: -0.40, x1:  hw - 0.10, y1: ly1 + 0.06, z1: 0.18, col: 0x4b3a2e, topCol: 0x685242 },
        { x0: -hw + 0.14, y0: ly0 - 0.06, z0: -0.42, x1:  0.04,      y1: ly0 + 0.02, z1: 0.16, col: 0x4c3b30, topCol: 0x6c5646 },
        { x0:  0.22,      y0: ly0 - 0.06, z0: -0.38, x1:  hw - 0.10, y1: ly0 + 0.02, z1: 0.14, col: 0x5a4537, topCol: 0x7a6250 },
        // Recessed south-facing interior panel (pitch-dark lacquer behind the 2 blade columns so steel pops +2 stops!)
        {
          x0: sub === 0 ? -hw + 0.34 : -hw,
          y0: Math.max(ly0, 0.48 - yMid),
          z0: 0.24,
          x1: sub === 1 ? hw - 0.34 : hw,
          y1: Math.min(ly1, 5.60 - yMid),
          z1: 0.34,
          col: isBladeBay ? 0x160f0d : 0x4d3326,
        },
      ];
      // Bold crimson structural pillars framing each of the 6 architectural bays cleanly
      if (sub === 0) {
        boxes.push({ x0: -hw, y0: ly0, z0: 0.18, x1: -hw + 0.36, y1: Math.min(ly1, 5.77 - yMid), z1: 0.54, col: CX.red });
      } else {
        boxes.push({ x0: hw - 0.36, y0: ly0, z0: 0.18, x1: hw, y1: Math.min(ly1, 5.77 - yMid), z1: 0.54, col: CX.red });
      }
      if (tierIdx === 0) {
        boxes.push({ x0: -hw, y0: ly0, z0: 0.22, x1: hw, y1: 0.48 - yMid, z1: 0.42, col: 0x241712 });
      }
      if (tierIdx === 2) {
        boxes.push(
          { x0: -hw, y0: 5.55 - yMid, z0: -0.58, x1: hw, y1: ly1, z1: 0.54, col: 0x2a1c16, topCol: 0x8d9cb0 },
          { x0: -hw, y0: 5.73 - yMid, z0: 0.32, x1: hw, y1: 6.17 - yMid, z1: 0.58, col: CX.redD },
        );
      }
      // Horizontal dark-lacquered blade-rack pegs mounted on left/right halves of bays 1 & 4
      if (isBladeBay) {
        const tierPegs = tierIdx === 0 ? [0.68, 1.74] : tierIdx === 1 ? [2.80, 3.86] : [4.92];
        for (const py of tierPegs) {
          if (sub === 0) {
            boxes.push({ x0: hw - 1.02, y0: py - 0.18 - yMid, z0: 0.28, x1: hw - 0.82, y1: py + 0.06 - yMid, z1: 0.68, col: CX.ink });
          } else {
            boxes.push({ x0: -hw + 0.82, y0: py - 0.18 - yMid, z0: 0.28, x1: -hw + 1.02, y1: py + 0.06 - yMid, z1: 0.68, col: CX.ink });
          }
        }
      }
      // Central grand Cui Clan crimson-and-gold shrine niche (bays 2 & 3)
      if (isShrine) {
        const sxA = sub === 0 ? -hw + 0.36 : -hw;
        const sxB = sub === 1 ? hw - 0.36 : hw;
        if (tierIdx < 2) {
          boxes.push({ x0: sxA, y0: Math.max(ly0, 0.48 - yMid), z0: 0.28, x1: sxB, y1: ly1, z1: 0.42, col: 0x381513 });
        } else {
          boxes.push(
            { x0: sxA, y0: ly0, z0: 0.28, x1: sxB, y1: 4.55 - yMid, z1: 0.42, col: 0x381513 },
            { x0: sxA, y0: 4.50 - yMid, z0: 0.32, x1: sxB, y1: 5.32 - yMid, z1: 0.58, col: CX.ink },
            { x0: sub === 0 ? sxA + 0.20 : -hw, y0: 4.68 - yMid, z0: 0.54, x1: sub === 1 ? sxB - 0.20 : hw, y1: 5.14 - yMid, z1: 0.64, col: CX.gold },
          );
        }
      }

      const mesh = new THREE.Mesh(packVoxelBoxes(boxes, true), mat);
      mesh.position.set(cx, yMid, nz);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.userData.noBatch = true;
      mesh.name = `cxNorthWall_t${tierIdx}_c${col}`;

      const h = ((tierIdx * 37 + col * 19 + 7) % 23) / 22;
      const distFromCenter = Math.abs(col - 5.5);
      const centerFactor = 1 - distFromCenter / 5.5;
      // Designate 14 staggered "hero inward-sliding" blocks that separate cleanly into individual tumbling chunks across the open floor,
      // while the remaining blocks crumble lower along the shattered north threshold so the snowy Xudu skyline stays wide open!
      const isHeroInward =
        (tierIdx === 2 && (col === 1 || col === 3 || col === 4 || col === 6 || col === 7 || col === 9 || col === 10))
        || (tierIdx === 1 && (col === 2 || col === 5 || col === 6 || col === 8))
        || (tierIdx === 0 && (col === 4 || col === 7));
      const delay =
        tierIdx === 2 ? (0.00 + distFromCenter * 0.068 + h * 0.16) :
        tierIdx === 1 ? (0.42 + distFromCenter * 0.064 + h * 0.18) :
        (0.84 + distFromCenter * 0.058 + h * 0.16);
      const vz0 = isHeroInward
        ? (tierIdx === 2 ? (6.4 + centerFactor * 2.8 + h * 1.4) : tierIdx === 1 ? (5.2 + centerFactor * 2.2 + h * 1.1) : (3.6 + centerFactor * 1.6 + h * 0.8))
        : (tierIdx === 2 ? (2.6 + h * 1.4) : tierIdx === 1 ? (1.8 + h * 1.1) : (0.9 + h * 0.8));
      const vy0 =
        tierIdx === 2 ? (0.65 + h * 0.85) :
        tierIdx === 1 ? (0.30 + h * 0.55) :
        (0.32 + h * 0.28);
      const vx0 = ((col - 5.5) * (isHeroInward ? 0.22 : 0.12)) + (h - 0.5) * (isHeroInward ? 2.1 : 0.9);
      const gravity = tierIdx === 0 ? 11.2 : 12.2;
      // Keep settled blocks lying low on their broad masonry faces (restY 0.36..0.44m, breach rubble 0.20..0.30m) so snowy Xudu roofs & glowing windows stay gloriously readable!
      const restY = isHeroInward ? (0.38 + ((col + tierIdx) % 3) * 0.04) : (0.22 + ((col + tierIdx) % 3) * 0.04);
      const slideDur = isHeroInward ? (0.95 + h * 0.35) : (0.55 + h * 0.22);
      const slideVelZ = vz0 * (isHeroInward ? 0.88 : 0.42);
      const bounceH = isHeroInward ? (0.58 + h * 0.36) : (0.22 + h * 0.16);
      const hitRotX = tierIdx === 2 ? (1.70 + h * 0.65) : tierIdx === 1 ? (1.45 + h * 0.50) : (1.18 + h * 0.38);
      // Center aisle hero blocks slide visibly across the moonlit carpet up to z = -5.8 (still >= 6.4m behind Boss & >= 8.5m behind Hero, strictly behind fighter line!);
      // flanking hero blocks stop cleanly behind Row 1 blades (z <= -8.4), and threshold rubble settles near the broken north edge (z <= -14.2)!
      const maxZ = !isHeroInward ? -14.2 : ((col >= 4 && col <= 7) ? -5.8 : -8.4);

      chunks.push({
        mesh,
        basePos: V3(cx, yMid, nz),
        vel: V3(vx0, vy0, vz0),
        rotVel: V3(0, (h - 0.5) * 0.95, ((col % 2 === 0 ? 1 : -1) * (0.22 + h * 0.26))),
        delay,
        gravity,
        fallen: false,
        isRoof: false,
        tier: tierIdx,
        widthM: sx1 - sx0,
        heightM: blockH,
        restY,
        slideDur,
        slideVelZ,
        slideVelX: vx0 * 0.58,
        bounceH,
        hitRotX,
        finalRotX: (col + tierIdx) % 2 === 0 ? Math.PI * 0.5 : Math.PI * 1.5,
        finalRotY: (h - 0.5) * (isHeroInward ? 0.95 : 0.52),
        finalRotZ: ((col % 3) - 1) * 0.05,
        maxZ,
        hideAfter: 999,
        impactFired: false,
      });
    }
  }

  // 2) North Half-Roof: 3 depth bands × 2 halves (all delay = 0.0 so ZERO vertical center slit or horizontal roof light bar ever opens!)
  // Clears cleanly behind cxIntroSouthCeiling / off the north cliff within ~0.34s so the bright snow-night sky illuminates ALL falling wall bricks!
  const roofBands: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
    // [z0, z1, velY, velZ, gravity, hideAfter]
    [nz - 1.2,  nz + 5.2,  2.4, -18.5, 26.0, 0.36], // North eave band -> rips back over north cliff
    [nz + 5.2,  nz + 11.6, 12.0, -6.5,  8.0, 0.32], // Mid band -> lifts swiftly behind south ceiling lip
    [nz + 11.6, nz + 18.0, 12.5, -5.0,  8.0, 0.30], // South band -> lifts swiftly behind south ceiling lip
  ];
  const fullW = span + 7.6;
  const halfW = fullW * 0.5 + 0.06;
  for (let b = 0; b < roofBands.length; b++) {
    const [rz0, rz1, rVy, rVz, rG, hideAfter] = roofBands[b];
    const cz = (rz0 + rz1) * 0.5;
    const hd = (rz1 - rz0) * 0.5 + 0.04;
    for (let s = 0; s < 2; s++) {
      const side = s === 0 ? -1 : 1;
      const cx = L.cx + side * (fullW * 0.25);
      const hw = halfW * 0.5;
      const boxes: BoxDef[] = [
        { x0: -hw, y0: 0.0, z0: -hd, x1: hw, y1: 0.45, z1: hd, col: 0x241712 },
        { x0: -hw, y0: 0.45, z0: -hd, x1: hw, y1: 0.95, z1: hd, col: CX.tile, topCol: CX.tileD },
        { x0: -hw + 0.25, y0: -0.68, z0: -hd + 0.2, x1: -hw + 1.05, y1: 0.0, z1: hd - 0.2, col: 0x3b251b },
        { x0:  hw - 1.05, y0: -0.68, z0: -hd + 0.2, x1:  hw - 0.25, y1: 0.0, z1: hd - 0.2, col: 0x3b251b },
        { x0: -hw, y0: -0.78, z0: -0.5, x1: hw, y1: 0.0, z1: 0.5, col: b === 1 ? CX.redD : 0x462b1e },
      ];
      const mesh = new THREE.Mesh(packVoxelBoxes(boxes, true), mat);
      mesh.position.set(cx, 6.32, cz);
      mesh.userData.noBatch = true;
      mesh.name = `cxNorthRoof_b${b}_s${s}`;
      chunks.push({
        mesh,
        basePos: V3(cx, 6.32, cz),
        vel: V3(side * (b === 0 ? 1.8 : 6.0), rVy, rVz),
        rotVel: V3(b === 0 ? -0.55 : -0.30, 0, -side * (b === 0 ? 0.30 : 0.65)),
        delay: 0.0,
        gravity: rG,
        fallen: false,
        isRoof: true,
        tier: 3,
        widthM: hw * 2,
        heightM: hd * 2,
        restY: 0,
        slideDur: 0,
        slideVelZ: 0,
        slideVelX: 0,
        bounceH: 0,
        hitRotX: 0,
        finalRotX: 0,
        finalRotY: 0,
        finalRotZ: 0,
        maxZ: -30,
        hideAfter,
        impactFired: false,
      });
    }
  }

  return chunks;
}

/** Build 16 scattered fallen Han ring-blades that tumble off the collapsing North Wall weapon racks and skid across the open floorboards & crimson carpet behind both fighters (strictly >= 4m clear, hidden on Phase-2 handoff!). */
function buildScatteredRackBlades(L: Layout): ScatteredBlade[] {
  const nz = L.northWallZ;
  const northColOffset = (L.northOpenX1 - L.northOpenX0) / 6 * 1.5;
  const qNorthL = quatFromBasis(V3(0, 1, 0), V3(-1, 0, 0), V3(0, 0, 1));
  const qNorthR = quatFromBasis(V3(0, 1, 0), V3(1, 0, 0), V3(0, 0, -1));
  const specs: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [
    // [side (-1/1), startY, delay, vx, vz, finalYaw, maxZ] — skid cleanly past the fallen masonry across BOTH the crimson carpet and left/right planks!
    [-1, 4.92, 0.06,  3.2, 10.6,  0.42, -3.6],
    [ 1, 4.92, 0.08, -2.6, 10.2, -0.58, -3.8],
    [-1, 4.50, 0.14,  0.6,  9.8,  1.12, -4.6],
    [ 1, 4.50, 0.16, -0.5,  9.5, -1.04, -4.8],
    [-1, 3.86, 0.24,  4.4,  9.2,  0.76, -4.2],
    [ 1, 3.86, 0.28, -4.2,  8.9, -0.84, -4.5],
    [-1, 3.40, 0.34, -1.8,  8.6,  1.42, -5.8],
    [ 1, 3.40, 0.38,  1.9,  8.4, -1.36, -6.0],
    [-1, 2.80, 0.44,  1.8,  9.4,  0.22, -4.0],
    [ 1, 2.80, 0.48, -1.6,  9.0, -0.30, -4.4],
    [-1, 2.20, 0.56, -0.6,  8.2,  0.92, -6.4],
    [ 1, 2.20, 0.60,  0.8,  8.0, -0.88, -6.6],
    [-1, 1.74, 0.68,  2.8,  7.6,  1.28, -7.2],
    [ 1, 1.74, 0.72, -2.5,  7.4, -1.22, -7.4],
    [-1, 0.95, 0.80,  0.4,  6.8,  0.54, -8.5],
    [ 1, 0.95, 0.84, -0.4,  6.6, -0.60, -8.7],
  ];
  return specs.map(([side, sy, delay, vx, vz, finalYaw, maxZ], i) => {
    const bx = L.cx + side * northColOffset;
    const startPos = V3(bx - side * 1.45, sy, nz + 0.72);
    return {
      startPos,
      startQuat: side < 0 ? qNorthL : qNorthR,
      vel: V3(vx, 1.3 + (i % 3) * 0.45, vz),
      spinVel: V3(5.8 + (i % 4) * 1.3, 3.4 * side, 5.0 * (i % 2 === 0 ? 1 : -1)),
      delay,
      gravity: 12.6,
      restY: 0.11 + (i % 3) * 0.025,
      slideDur: 0.82 + (i % 4) * 0.14,
      slideVelZ: vz * 0.86,
      slideVelX: vx * 0.68,
      bounceH: 0.42 + (i % 3) * 0.15,
      finalYaw,
      finalPitch: Math.PI * 0.5 - 0.05 + (i % 3) * 0.03,
      finalRoll: (i % 2 === 0 ? 1 : -1) * 0.10,
      maxZ,
    };
  });
}

/** Build deterministic clustered VOXEL dust cubes erupting along the collapsing North Wall (1 draw call, ZERO smooth smoke quads!). */
function buildVoxelDustSystem(L: Layout): { mesh: THREE.InstancedMesh; cubes: VoxelDustCube[] } {
  const count = Math.max(84, Math.round(effectLimit(120)));
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const im = new THREE.InstancedMesh(geo, mat, count);
  im.visible = false;
  im.frustumCulled = false;
  im.userData.noBatch = true;
  im.name = 'cxHallVoxelDust';

  const palette = [0x9c968e, 0xb4aea6, 0x847e78, 0xc2bcb4, 0x908a84];
  const col = new THREE.Color();
  const cubes: VoxelDustCube[] = [];
  const span = L.northOpenX1 - L.northOpenX0;

  for (let i = 0; i < count; i++) {
    const tier = i % 3; // 0=mortar crack dust (low-mid), 1=Tier-2 floor smash plume (z ~ -13..-7), 2=Tier-1/0 floor impact plume (z ~ -16..-10)!
    const fracX = (((i * 37 + tier * 13) % 97) / 97);
    const px = L.northOpenX0 + 1.0 + fracX * (span - 2.0);
    const py = tier === 0 ? 2.6 + ((i * 19) % 8) * 0.14 : 0.24 + ((i * 17) % 8) * 0.12;
    const pz =
      tier === 0 ? L.northWallZ + 0.65 + (((i * 29) % 11) / 11) * 1.6 :
      tier === 1 ? L.northWallZ + 6.4 + (((i * 29) % 11) / 11) * 6.0 :
      L.northWallZ + 3.2 + (((i * 23) % 11) / 11) * 5.2;
    const baseDelay = tier === 0 ? 0.08 : tier === 1 ? 0.94 : 1.24;
    const delay = baseDelay + (((i * 41) % 17) / 17) * 0.42;
    const life = 0.72 + (((i * 31) % 13) / 13) * 0.42;
    const size = 0.22 + (((i * 13) % 9) / 9) * 0.24;
    // Grounded impact plumes hugging the floor where bricks smash & slide (NEVER floating high across the moon sky!)
    const vx = ((((i * 53) % 19) / 19) - 0.5) * 3.4;
    const vy = (tier === 0 ? 0.35 : 1.15) + (((i * 47) % 11) / 11) * 0.85;
    const vz = 1.4 + (((i * 59) % 13) / 13) * 2.4;
    cubes.push({
      basePos: V3(px, py, pz),
      vel: V3(vx, vy, vz),
      rotVel: V3(1.8 + (i % 5) * 0.5, 1.4 + (i % 4) * 0.6, 1.2 + (i % 3) * 0.7),
      delay,
      life,
      size,
    });
    col.setHex(palette[i % palette.length]);
    im.setColorAt(i, col);
  }
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  return { mesh: im, cubes };
}

/** Build the South Half coffered ceiling & heavy transverse rafters (ONLY visible during low intro cam — 100% seals the sky above Liu Bai!). */
function buildIntroSouthCeiling(L: Layout): THREE.Mesh {
  const x0 = L.westWallX - 3.5, x1 = L.eastWallX + 3.5;
  const z0 = L.northWallZ + 17.8, z1 = L.southZ + 16.0;
  const yC = 6.32;
  const boxes: BoxDef[] = [
    // Continuous dark flat coffered ceiling slab (平棊天花)
    { x0, y0: yC, z0, x1, y1: yC + 0.55, z1, col: 0x221611 },
  ];
  // Thick transverse dark-mahogany & crimson beams marching overhead every 5.6m!
  for (let bz = z0 + 2.4; bz < z1 - 1.5; bz += 5.6) {
    boxes.push(
      { x0, y0: yC - 0.82, z0: bz - 0.52, x1, y1: yC, z1: bz + 0.52, col: 0x42281c },
      { x0, y0: yC - 0.88, z0: bz - 0.24, x1, y1: yC - 0.65, z1: bz + 0.24, col: CX.redD },
    );
  }
  // Longitudinal purlin beams framing the ceiling coffers
  for (const bx of [L.cx - 11.5, L.cx - 4.5, L.cx + 4.5, L.cx + 11.5]) {
    boxes.push({ x0: bx - 0.42, y0: yC - 0.56, z0, x1: bx + 0.42, y1: yC, z1, col: 0x342017 });
  }
  const mesh = new THREE.Mesh(packVoxelBoxes(boxes, true), new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.userData.noBatch = true;
  mesh.name = 'cxIntroSouthCeiling';
  return mesh;
}

/** Build Phase-2 half-cold moonlit floorboards + 1-voxel-thick orthogonal snowdrifts + 3 low collapsed beam cover chunks + jagged orthogonal wall stumps (2 draw calls!). */
function buildPhase2ColdSplitAndRuins(L: Layout): {
  group: THREE.Group;
  frostMesh: THREE.Mesh;
  ruinMesh: THREE.Mesh;
  debrisCovers: Array<{ x: number; z: number; hx: number; hz: number; maxY: number }>;
} {
  const group = new THREE.Group();
  group.name = 'cxHallBreachRuins';
  group.visible = false;

  const nz = L.northWallZ;
  const C = L.C;

  // ------------------------------------------------------------------ A) Unlit-tinted / Lambert Cold Moonlit North Floor & Flat Orthogonal Snowdrifts (1 draw call!)
  // Uses orthogonal large slabs flush above the wood floor (y = 0.016m) with crisp stepped right-angle edges (ZERO speckles, ZERO diagonal stairs!)
  const frostBoxes: BoxDef[] = [];

  // 1. Cold blue-grey moonlit floorboard bays covering the northern ~38% of the hall (stark right-angle stepped boundary vs warm south wood!)
  const coldBays: ReadonlyArray<readonly [number, number, number, number]> = [
    // [x0, z0, x1, z1] — broad stepped orthogonal moonlight bays across the whole width!
    [L.westWallX + 0.05, nz + 0.05, L.cx - 8.2, nz + 11.8],
    [L.cx - 8.2,         nz + 0.05, L.cx - 2.45, nz + 14.4],
    [L.cx + 2.45,        nz + 0.05, L.cx + 8.6,  nz + 13.6],
    [L.cx + 8.6,         nz + 0.05, L.eastWallX - 0.05, nz + 11.2],
  ];
  for (const [bx0, bz0, bx1, bz1] of coldBays) {
    // Alternating broad orthogonal moonlit plank strips (cool blue-slate vs deep cold indigo-grey)
    let alt = 0;
    for (let px = bx0; px < bx1 - 0.05; px += 1.2) {
      const px1 = Math.min(bx1, px + 1.2);
      frostBoxes.push({
        x0: px, y0: 0.002, z0: bz0, x1: px1, y1: 0.022, z1: bz1,
        col: (alt++ % 2 === 0) ? 0x4a6284 : 0x3b5070,
        topCol: (alt % 2 === 0) ? 0x526c92 : 0x41587a,
      });
    }
  }
  // Cold moonlit central carpet runner segment (z = nz .. nz + 14.8m) — shifts warm crimson-gold carpet into icy twilight blue-plum!
  const carpEndZ = nz + 14.8;
  frostBoxes.push(
    { x0: L.cx - 2.45, y0: 0.004, z0: nz + 0.05, x1: L.cx + 2.45, y1: 0.024, z1: carpEndZ, col: 0x3e3a5c, topCol: 0x48466c },
    { x0: L.cx - 2.32, y0: 0.006, z0: nz + 0.05, x1: L.cx - 2.12, y1: 0.026, z1: carpEndZ, col: 0x829ec2, topCol: 0x94b2d8 },
    { x0: L.cx + 2.12, y0: 0.006, z0: nz + 0.05, x1: L.cx + 2.32, y1: 0.026, z1: carpEndZ, col: 0x829ec2, topCol: 0x94b2d8 },
  );
  // Boss dais medallion moonlit rim (orthogonal cold silver-indigo framing)
  frostBoxes.push(
    { x0: L.bossX - 4.2, y0: 0.005, z0: L.bossZ - 3.2, x1: L.bossX + 4.2, y1: 0.025, z1: L.bossZ + 3.2, col: 0x424a6e, topCol: 0x4d5882 },
    { x0: L.bossX - 3.9, y0: 0.007, z0: L.bossZ - 2.9, x1: L.bossX + 3.9, y1: 0.027, z1: L.bossZ + 2.9, col: 0x54688e, topCol: 0x627aa4 },
    { x0: L.bossX - 3.5, y0: 0.009, z0: L.bossZ - 2.5, x1: L.bossX + 3.5, y1: 0.029, z1: L.bossZ + 2.5, col: 0x3c4060, topCol: 0x464c72 },
  );

  // 2. Large flat 1-voxel-thick (0.07m) blown-in orthogonal snowdrifts across the north third (contiguous stepped right-angle tongues, ZERO floating squares or speckles!)
  const snowPatches: ReadonlyArray<readonly [number, number, number, number]> = [
    // Broad threshold snow shelf right inside the broken north wall
    [L.northOpenX0 + 0.2,  nz + 0.1, L.cx - 3.4,       nz + 4.0],
    [L.cx + 3.4,           nz + 0.1, L.northOpenX1 - 0.2, nz + 3.8],
    [L.cx - 3.4,           nz + 0.1, L.cx + 3.4,       nz + 2.2],
    // Stepped contiguous tongues of drifted snow blowing deeper into the north third!
    [L.cx - 12.6,          nz + 4.0, L.cx - 4.4,       nz + 7.4],
    [L.cx - 10.2,          nz + 7.4, L.cx - 5.4,       nz + 10.2],
    [L.cx - 6.8,           nz + 7.4, L.cx - 3.8,       nz + 9.6],
    [L.cx + 4.2,           nz + 3.8, L.cx + 12.8,      nz + 7.0],
    [L.cx + 5.6,           nz + 7.0, L.cx + 11.0,      nz + 9.8],
    [L.cx + 3.8,           nz + 7.0, L.cx + 6.4,       nz + 9.2],
    // Outer north corners
    [L.westWallX + 0.2,    nz + 1.8, L.northOpenX0 + 0.8, nz + 6.8],
    [L.northOpenX1 - 0.8,  nz + 1.8, L.eastWallX - 0.2,   nz + 6.6],
  ];
  for (const [sx0, sz0, sx1, sz1] of snowPatches) {
    // 雪面压到月光下的冷蓝白，比崔玄的白衣暗一档：他走上雪地时仍是画面里最亮的人（原来 0xc8dff6 出图近乎纯白，白衣压在上面不显）
    frostBoxes.push({ x0: sx0, y0: 0.022, z0: sz0, x1: sx1, y1: 0.095, z1: sz1, col: 0x86a2c4, topCol: 0xa2bcd9 });
  }

  // Pivot frostMesh cleanly at z = nz (northWallZ) so scaling scale.z from 0.02 -> 1.0 sweeps moonlight & snow southward from the collapsed breach!
  for (const b of frostBoxes) {
    b.z0 -= nz;
    b.z1 -= nz;
  }
  const frostMesh = new THREE.Mesh(
    packVoxelBoxes(frostBoxes, true),
    new THREE.MeshBasicMaterial({ vertexColors: true }),
  );
  frostMesh.position.set(0, 0, nz);
  frostMesh.visible = false;
  frostMesh.userData.noBatch = true;
  frostMesh.name = 'cxHallColdFloorAndSnow';
  group.add(frostMesh);

  // ------------------------------------------------------------------ B) Jagged Orthogonal Broken Wall Stumps + 3 Low Snow-Topped Collapsed Beam/Roof Debris Chunks (1 draw call!)
  const ruinBoxes: BoxDef[] = [];
  const debrisCovers: Array<{ x: number; z: number; hx: number; hz: number; maxY: number }> = [];

  // 1. Tall jagged orthogonal broken wall stumps at both ends of the shattered north breach (stepped right angles, snow resting on every step!)
  for (const side of [-1, 1] as const) {
    const edgeX = side < 0 ? L.northOpenX0 : L.northOpenX1;
    const inDir = -side; // points inward toward center
    const steps: ReadonlyArray<readonly [number, number, number]> = [
      // [distFromEdge0, distFromEdge1, height]
      [0.0, 1.35, 3.6],
      [1.35, 2.55, 2.25],
      [2.55, 3.60, 1.15],
    ];
    for (const [d0, d1, h] of steps) {
      const xA = edgeX + inDir * d0;
      const xB = edgeX + inDir * d1;
      const rx0 = Math.min(xA, xB), rx1 = Math.max(xA, xB);
      ruinBoxes.push(
        { x0: rx0, y0: 0.0, z0: nz - 0.42, x1: rx1, y1: h, z1: nz + 0.36, col: 0x3b261c },
        { x0: rx0, y0: h, z0: nz - 0.44, x1: rx1, y1: h + 0.16, z1: nz + 0.38, col: 0xd6e6f8, topCol: 0xe6f2ff },
      );
    }
    // Snapped crimson pillar stub at the breach jamb
    const px = edgeX + inDir * 0.25;
    ruinBoxes.push({ x0: px - 0.26, y0: 0.0, z0: nz + 0.16, x1: px + 0.26, y1: 3.9, z1: nz + 0.56, col: CX.red });
  }

  // 2. Three low collapsed timber beams & broken roof tile chunks resting on the north floor, capped with snow!
  const collapsedBeams: ReadonlyArray<{ x: number; z: number; hx: number; hz: number; h: number; cover: boolean }> = [
    // NW collapsed roof beam & black-tile chunk (acts as crisp low tactical cover, clear of Cui Xuan & bot lanes!)
    { x: L.cx - 8.4, z: nz + 4.4, hx: 1.45, hz: 0.52, h: 0.64, cover: true },
    // NE collapsed roof beam & black-tile chunk (cover!)
    { x: L.cx + 8.6, z: nz + 4.8, hx: 1.40, hz: 0.50, h: 0.62, cover: true },
    // North-left threshold broken rafter & tile rubble (low decorative wreck!)
    { x: L.cx - 4.2, z: nz + 1.9, hx: 1.10, hz: 0.44, h: 0.48, cover: false },
  ];
  for (const b of collapsedBeams) {
    // Heavy dark mahogany beam core + crimson tie collar + shattered black roof tiles + bright snow blanket on top!
    ruinBoxes.push(
      { x0: b.x - b.hx, y0: 0.0, z0: b.z - b.hz, x1: b.x + b.hx, y1: b.h * 0.72, z1: b.z + b.hz, col: 0x3a251c },
      { x0: b.x - b.hx * 0.78, y0: b.h * 0.72, z0: b.z - b.hz * 0.88, x1: b.x + b.hx * 0.62, y1: b.h, z1: b.z + b.hz * 0.88, col: CX.tile },
      { x0: b.x - b.hx * 0.18, y0: 0.0, z0: b.z - b.hz - 0.06, x1: b.x + b.hx * 0.18, y1: b.h * 0.85, z1: b.z + b.hz + 0.06, col: CX.redD },
      { x0: b.x - b.hx * 0.86, y0: b.h, z0: b.z - b.hz * 0.82, x1: b.x + b.hx * 0.74, y1: b.h + 0.14, z1: b.z + b.hz * 0.82, col: 0xcce0f6, topCol: 0xe6f2ff },
    );
    if (b.cover) debrisCovers.push({ x: b.x, z: b.z, hx: b.hx + 0.08, hz: b.hz + 0.08, maxY: b.h + 0.15 });
  }

  const ruinMesh = new THREE.Mesh(
    packVoxelBoxes(ruinBoxes, true),
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  ruinMesh.visible = false;
  ruinMesh.castShadow = false;
  ruinMesh.receiveShadow = true;
  ruinMesh.userData.noBatch = true;
  ruinMesh.name = 'cxHallCollapsedBeamsAndStumps';
  group.add(ruinMesh);

  void C;
  return { group, frostMesh, ruinMesh, debrisCovers };
}

/** Build crisp large chunky square-pixel snow particles pouring obliquely ONLY into the northern half in Phase 2 (1 draw call!). */
function buildBreachSnowParticles(L: Layout): { points: THREE.Points; pos: Float32Array; speeds: Float32Array; count: number } {
  // Keep snow visibly dense across ALL 3 quality tiers (high/mid/low must read identically!)
  const count = Math.max(220, Math.round(effectLimit(320)));
  const pos = new Float32Array(count * 3);
  const speeds = new Float32Array(count * 3);
  const northLimitZ = L.northWallZ + 14.5;
  for (let i = 0; i < count; i++) {
    pos[i * 3 + 0] = L.cx + (Math.random() - 0.5) * 32.0;
    pos[i * 3 + 1] = Math.random() * 8.5;
    pos[i * 3 + 2] = L.northWallZ - 3.0 + Math.random() * (northLimitZ - (L.northWallZ - 3.0));
    // Strong oblique snow blowing in from NW breach -> SE across north half only!
    speeds[i * 3 + 0] = 1.4 + Math.random() * 1.2;
    speeds[i * 3 + 1] = -(2.2 + Math.random() * 1.5);
    speeds[i * 3 + 2] = 2.4 + Math.random() * 1.8;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xeef6ff,
    size: 0.16,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    fog: false,
  });
  const points = new THREE.Points(geo, mat);
  points.visible = false;
  points.frustumCulled = false;
  points.userData.noBatch = true;
  points.name = 'cxHallBreachSnow';
  return { points, pos, speeds, count };
}

/** Build ONE merged static mesh for the dark-lacquered West & East wall mounting pegs holding the 16 side blades. */
function buildSideWallBrackets(slots: BladeSlot[]): THREE.Mesh {
  const boxes: BoxDef[] = [];
  for (let i = 0; i < 16; i++) {
    const p = slots[i].wallPos;
    const isW = i < 8;
    const x0 = isW ? p.x - 0.42 : p.x - 0.06;
    const x1 = isW ? p.x + 0.06 : p.x + 0.42;
    const midZ = isW ? p.z + 1.45 : p.z - 1.45;
    for (const dz of [-0.95, 0.95]) {
      boxes.push({ x0, y0: p.y - 0.18, z0: midZ + dz - 0.09, x1, y1: p.y + 0.06, z1: midZ + dz + 0.09, col: CX.ink });
    }
  }
  const m = new THREE.Mesh(packVoxelBoxes(boxes, true), new THREE.MeshLambertMaterial({ vertexColors: true }));
  m.userData.noBatch = true;
  m.name = 'cxHallSideBrackets';
  return m;
}

export class CxHallSetpiece {
  private L: Layout;
  private group = new THREE.Group();
  private bladeBodyIM: THREE.InstancedMesh;
  private bladeGlintIM: THREE.InstancedMesh;
  private bladeSparkleIM: THREE.InstancedMesh;
  private scatteredBodyIM: THREE.InstancedMesh;
  private scatteredGlintIM: THREE.InstancedMesh;
  private scatteredBlades: ScatteredBlade[] = [];
  private blades: BladeSlot[] = [];
  private bladeSolids: Solid[] = [];
  private collapseChunks: CollapseChunk[] = [];
  private introSouthCeiling: THREE.Mesh;
  private breachRuins: THREE.Group;
  private frostMesh: THREE.Mesh;
  private ruinMesh: THREE.Mesh;
  private voxelDust: { mesh: THREE.InstancedMesh; cubes: VoxelDustCube[] };
  private debrisCovers: Array<{ x: number; z: number; hx: number; hz: number; maxY: number }> = [];
  private snow: ReturnType<typeof buildBreachSnowParticles>;
  private vistaMeshes: THREE.Object3D[] = [];
  private outdoorRevealed = false;
  private warmLights: THREE.PointLight[] = [];
  private coldLights: THREE.PointLight[] = [];
  private warnGeo: THREE.PlaneGeometry;
  private warnMat: THREE.MeshBasicMaterial;

  private animT = 0;
  private lastGlintStep = -1;
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpSpin = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3(1, 1, 1);
  private readonly tmpOff = new THREE.Vector3();

  // Entry intro reveal (~2.65s, skippable after 0.25s)
  introActive = false;
  introT = 0;
  private readonly introDur = 2.65;

  // Phase-2 v3 Standoff ("万刀落尽，一闪", 16.20s, hold-release QTE with 2 fakeouts & long-press skip)
  shiftActive = false;
  shifted = false;
  shiftT = 0;
  private readonly shiftDur = CX_SHIFT_DUR;
  private collapseTriggered = false;
  private breachTriggerT = 6.12;
  private breachOpened = false;
  private warmLightScale = 1.0;
  private coldLightScale = 0.0;
  private pointLightMul = 1.0;
  private v3: CxHallV3Runner;

  constructor(private host: CxHallHost, playIntro: boolean) {
    this.L = cxHallLayout(host.sp.box);
    const L = this.L;
    this.group.name = 'cxHallSetpiece';

    // 0) Locate & HIDE outdoor snowy Xudu vista meshes and winter night sky during Phase 1 (ZERO Phase-1 exterior leaks!)
    host.root.traverse(o => {
      if (o.name === 'cxHallVistaStatic' || o.name === 'cxHallVistaSnow' || o.name === 'cxHallVistaGlow') {
        this.vistaMeshes.push(o);
        o.visible = false;
      }
    });
    host.setOutdoorSky(false);

    // 1) Define EXACTLY 26 monumental 2.90m Wen Clan blades in vertical columns (8 West + 8 East + 10 North = 26!)
    this.warnGeo = new THREE.PlaneGeometry(0.56, 2.25);
    this.warnGeo.rotateX(-Math.PI / 2);
    this.warnMat = new THREE.MeshBasicMaterial({ color: 0xff5a36, toneMapped: false, transparent: true, opacity: 0.78, depthWrite: false });
    this.blades = this.create26BladeSlots(L);

    // 2) Pack ALL 26 animated giant blades + 12-fps stepped candlelight glint into ONLY 3 InstancedMeshes!
    const { body, glint, sparkle } = buildGiantBladeGeometries();
    const bodyMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const glintMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const sparkleMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    this.bladeBodyIM = new THREE.InstancedMesh(body, bodyMat, this.blades.length);
    this.bladeGlintIM = new THREE.InstancedMesh(glint, glintMat, this.blades.length);
    this.bladeSparkleIM = new THREE.InstancedMesh(sparkle, sparkleMat, this.blades.length);
    this.bladeBodyIM.castShadow = false;
    this.bladeBodyIM.receiveShadow = true;
    for (const im of [this.bladeBodyIM, this.bladeGlintIM, this.bladeSparkleIM]) {
      im.frustumCulled = false;
      im.userData.noBatch = true;
    }
    this.bladeBodyIM.name = 'cxHall26BladesBody';
    this.bladeGlintIM.name = 'cxHall26BladesGlint';
    this.bladeSparkleIM.name = 'cxHall26BladesSparkle';
    this.group.add(this.bladeBodyIM, this.bladeGlintIM, this.bladeSparkleIM);

    // 2b) Scattered fallen blades tumbling off the collapsing North Wall weapon racks onto the floor behind the fighters!
    this.scatteredBlades = buildScatteredRackBlades(L);
    this.scatteredBodyIM = new THREE.InstancedMesh(body, bodyMat, this.scatteredBlades.length);
    this.scatteredGlintIM = new THREE.InstancedMesh(glint, glintMat, this.scatteredBlades.length);
    for (const im of [this.scatteredBodyIM, this.scatteredGlintIM]) {
      im.visible = false;
      im.frustumCulled = false;
      im.userData.noBatch = true;
    }
    this.scatteredBodyIM.name = 'cxHallScatteredBladesBody';
    this.scatteredGlintIM.name = 'cxHallScatteredBladesGlint';
    this.group.add(this.scatteredBodyIM, this.scatteredGlintIM);

    // Dark lacquered pegs on East & West side walls
    this.group.add(buildSideWallBrackets(this.blades));

    // Set initial Phase-1 horizontal wall-mounted transforms
    for (let i = 0; i < this.blades.length; i++) {
      this.setBladeInstance(i, this.blades[i].wallPos, this.blades[i].wallQuat);
    }
    this.bladeBodyIM.instanceMatrix.needsUpdate = true;
    this.bladeGlintIM.instanceMatrix.needsUpdate = true;
    this.updateSteppedGlint(0);

    // 3) Collapsible North Wall (6 segments) + North Half-Roof (4 trusses) + Intro South Coffered Ceiling + Phase-2 Cold Split & Ruins!
    this.collapseChunks = buildCollapsibleNorthArchitecture(L);
    for (const ch of this.collapseChunks) this.group.add(ch.mesh);
    this.introSouthCeiling = buildIntroSouthCeiling(L);
    this.group.add(this.introSouthCeiling);

    const p2 = buildPhase2ColdSplitAndRuins(L);
    this.breachRuins = p2.group;
    this.frostMesh = p2.frostMesh;
    this.ruinMesh = p2.ruinMesh;
    this.debrisCovers = p2.debrisCovers;
    this.voxelDust = buildVoxelDustSystem(L);
    this.snow = buildBreachSnowParticles(L);
    this.group.add(this.breachRuins, this.voxelDust.mesh, this.snow.points);

    // 4) Cold vs Warm Dynamic Split Lighting (ONLY 5 point lights total — well within 12-light cap!)
    const lWarmW = new THREE.PointLight(0xff9a38, 4.6, 26, 1.3);
    lWarmW.position.set(L.westWallX + 4.8, 3.6, L.southZ - 5.2);
    const lWarmE = new THREE.PointLight(0xff9a38, 4.6, 26, 1.3);
    lWarmE.position.set(L.eastWallX - 4.8, 3.6, L.southZ - 5.2);
    const lColdNW = new THREE.PointLight(0x5eb4ff, 0, 32, 1.1);
    lColdNW.position.set(L.cx - 7.0, 3.8, L.northWallZ + 4.8);
    const lColdMid = new THREE.PointLight(0x70c4ff, 0, 32, 1.1);
    lColdMid.position.set(L.cx, 4.2, L.northWallZ + 6.2);
    const lColdNE = new THREE.PointLight(0x5eb4ff, 0, 32, 1.1);
    lColdNE.position.set(L.cx + 7.0, 3.8, L.northWallZ + 4.8);
    this.warmLights = [lWarmW, lWarmE];
    this.coldLights = [lColdNW, lColdMid, lColdNE];
    this.group.add(lWarmW, lWarmE, lColdNW, lColdMid, lColdNE);

    host.root.add(this.group);

    this.v3 = new CxHallV3Runner({
      root: host.root,
      layout: L,
      uiLayer: host.uiLayer,
      heroPos: host.heroPos,
      heroActor: host.heroActor,
      setHeroScriptPose: host.setHeroScriptPose,
      placeHeroSafe: host.placeHeroSafe,
      bossPos: host.bossPos,
      bossActor: host.bossActor,
      setBossPos: host.setBossPos,
      ensureFoesSafe: host.ensureFoesSafe,
      setHeroInv: host.setHeroInv,
      onVibrate: host.onVibrate,
      onQteMissDamage: host.onQteMissDamage,
      onQteComplete: host.onQteComplete,
      onShiftStart: host.onShiftStart,
      onShiftEnd: host.onShiftEnd,
      onTriggerBreach: () => this.triggerNorthBreach(),
      onSetLightingMix: (w, c) => {
        this.warmLightScale = w;
        this.coldLightScale = c;
      },
      onSetPointLightMul: m => {
        this.pointLightMul = m;
      },
      onFinishWorld: () => this.finalizePhase2World(),
    });

    if (playIntro) {
      this.introActive = true;
      this.introT = 0;
    }
    this.syncCeilingVisibility();
  }

  /** Show overhead timber ceiling & north roof during low intro cam and v3 standoff (before breach collapses), hide in top-down combat! */
  private syncCeilingVisibility() {
    const showNorthRoof = (this.introActive || this.shiftActive) && !this.shifted;
    for (const ch of this.collapseChunks) {
      if (ch.isRoof && !ch.fallen) ch.mesh.visible = showNorthRoof;
    }
    this.introSouthCeiling.visible = this.introActive || this.shiftActive;
  }

  private revealOutdoorWorld(skipMood = false) {
    if (!this.outdoorRevealed) {
      this.outdoorRevealed = true;
      for (const o of this.vistaMeshes) o.visible = true;
    }
    if (!skipMood) this.host.setOutdoorSky(true);
  }

  private hideOutdoorWorld() {
    if (!this.outdoorRevealed) return;
    this.outdoorRevealed = false;
    for (const o of this.vistaMeshes) o.visible = false;
    this.host.setOutdoorSky(false);
  }

  private create26BladeSlots(L: Layout): BladeSlot[] {
    const C = MAP_CELL;
    const makeQuat = (ex: number, ey: number, ez: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(ex, ey, ez, 'YXZ'));

    // Exact right-handed basis quats so ALL 26 wall blades sit horizontally with their 0.28m broadside facing into the hall & keen steel edge UP (+Y)!
    const qWest = quatFromBasis(V3(0, 1, 0), V3(0, 0, 1), V3(1, 0, 0));    // +Y -> +Z, keen edge +X -> +Y
    const qEast = quatFromBasis(V3(0, 1, 0), V3(0, 0, -1), V3(-1, 0, 0));  // +Y -> -Z, keen edge +X -> +Y
    const qNorthL = quatFromBasis(V3(0, 1, 0), V3(-1, 0, 0), V3(0, 0, 1)); // +Y -> -X, keen edge +X -> +Y
    const qNorthR = quatFromBasis(V3(0, 1, 0), V3(1, 0, 0), V3(0, 0, -1)); // +Y -> +X, keen edge +X -> +Y

    // 1) Wall mounts: 8 West (2 cols × 4) + 8 East (2 cols × 4) + 10 North (2 cols × 5) = EXACTLY 26 BLADES!
    const wallMounts: Array<{ pos: THREE.Vector3; quat: THREE.Quaternion }> = [];
    // West Wall (8): 2 bold vertical columns from 0.72m up to 4.50m (right up to the beam!)
    for (const row of [6.4, 12.2]) {
      for (const h of [0.72, 1.98, 3.24, 4.50]) {
        wallMounts.push({ pos: V3(L.westWallX + 0.50, h, L.Z0 + row * C - 1.45), quat: qWest });
      }
    }
    // East Wall (8): 2 bold vertical columns straddling the row-9 East Exit cleanly
    for (const row of [6.2, 12.6]) {
      for (const h of [0.72, 1.98, 3.24, 4.50]) {
        wallMounts.push({ pos: V3(L.eastWallX - 0.50, h, L.Z0 + row * C + 1.45), quat: qEast });
      }
    }
    // North Wall (10): 2 soaring 5-blade columns centered in wall bays 1 & 4 (L.cx ± 6.86) flanking Cui Xuan's central shrine!
    // Bottom 2 rows (0.68m & 1.74m) + lamps sit cleanly inside the top-down combat camera!
    const northColOffset = (L.northOpenX1 - L.northOpenX0) / 6 * 1.5; // exact center of bay 1 and bay 4 (~6.86m from cx!)
    for (const side of [-1, 1] as const) {
      const bx = L.cx + side * northColOffset;
      for (const h of [0.68, 1.74, 2.80, 3.86, 4.92]) {
        wallMounts.push({
          pos: V3(bx - side * 1.45, h, L.northWallZ + 0.68),
          quat: side < 0 ? qNorthL : qNorthR,
        });
      }
    }

    // 2) Floor impale targets: 14 tactical blades in 4 STAGGERED ORTHOGONAL SHORT BLADE ROWS (4+4+3+3, spacing 0.95m, ≥ 8m corridors!) + 12 outer/breach blades!
    const targets: Array<{ x: number; z: number; tactical: boolean; yaw: number; tilt: number }> = [
      // Row 1 (NW, E–W row of 4 blades along the cold/warm divide, broad steel flat facing south toward camera!)
      { x: L.cx - 8.20, z: L.Z0 + 6.4 * C, tactical: true, yaw:  0.04, tilt: 0.05 },
      { x: L.cx - 7.25, z: L.Z0 + 6.4 * C, tactical: true, yaw: -0.04, tilt: 0.06 },
      { x: L.cx - 6.30, z: L.Z0 + 6.4 * C, tactical: true, yaw:  0.05, tilt: 0.05 },
      { x: L.cx - 5.35, z: L.Z0 + 6.4 * C, tactical: true, yaw: -0.05, tilt: 0.06 },

      // Row 2 (NE, E–W row of 4 blades staggered south of Row 1, broad steel flat facing south!)
      { x: L.cx + 4.40, z: L.Z0 + 8.6 * C, tactical: true, yaw: -0.04, tilt: 0.06 },
      { x: L.cx + 5.35, z: L.Z0 + 8.6 * C, tactical: true, yaw:  0.04, tilt: 0.05 },
      { x: L.cx + 6.30, z: L.Z0 + 8.6 * C, tactical: true, yaw: -0.05, tilt: 0.06 },
      { x: L.cx + 7.25, z: L.Z0 + 8.6 * C, tactical: true, yaw:  0.05, tilt: 0.05 },

      // Row 3 (SW, N–S orthogonal row of 3 blades framing the warm left lane, angled so broadside gleams!)
      { x: L.cx - 4.80, z: L.Z0 + 11.4 * C,        tactical: true, yaw: 0.35, tilt: 0.05 },
      { x: L.cx - 4.80, z: L.Z0 + 11.4 * C + 0.95, tactical: true, yaw: 0.30, tilt: 0.06 },
      { x: L.cx - 4.80, z: L.Z0 + 11.4 * C + 1.90, tactical: true, yaw: 0.35, tilt: 0.05 },

      // Row 4 (SE, E–W row of 3 blades framing the warm right lane!)
      { x: L.cx + 3.80, z: L.Z0 + 13.0 * C, tactical: true, yaw: -0.04, tilt: 0.05 },
      { x: L.cx + 4.75, z: L.Z0 + 13.0 * C, tactical: true, yaw:  0.04, tilt: 0.06 },
      { x: L.cx + 5.70, z: L.Z0 + 13.0 * C, tactical: true, yaw: -0.05, tilt: 0.05 },

      // 12 dramatic perimeter & shattered-north-breach blades (impaled along outer aisles & broken threshold, zero lane blockage!)
      { x: L.westWallX + 1.6, z: L.Z0 + 5.2 * C,  tactical: false, yaw:  0.4, tilt: 0.14 },
      { x: L.westWallX + 1.6, z: L.Z0 + 8.2 * C,  tactical: false, yaw: -0.3, tilt: 0.12 },
      { x: L.westWallX + 1.6, z: L.Z0 + 11.4 * C, tactical: false, yaw:  0.5, tilt: 0.15 },
      { x: L.westWallX + 1.7, z: L.Z0 + 14.2 * C, tactical: false, yaw: -0.4, tilt: 0.13 },
      { x: L.eastWallX - 1.6, z: L.Z0 + 5.2 * C,  tactical: false, yaw: -0.4, tilt: 0.14 },
      { x: L.eastWallX - 1.6, z: L.Z0 + 7.4 * C,  tactical: false, yaw:  0.3, tilt: 0.12 },
      { x: L.eastWallX - 1.6, z: L.Z0 + 11.8 * C, tactical: false, yaw: -0.5, tilt: 0.15 },
      { x: L.eastWallX - 1.7, z: L.Z0 + 14.2 * C, tactical: false, yaw:  0.4, tilt: 0.13 },
      { x: L.cx - 10.6,       z: L.northWallZ + 1.5, tactical: false, yaw:  0.2, tilt: 0.16 },
      { x: L.cx - 6.2,        z: L.northWallZ + 1.4, tactical: false, yaw: -0.2, tilt: 0.15 },
      { x: L.cx + 6.2,        z: L.northWallZ + 1.4, tactical: false, yaw:  0.2, tilt: 0.15 },
      { x: L.cx + 10.6,       z: L.northWallZ + 1.5, tactical: false, yaw: -0.2, tilt: 0.16 },
    ];

    // Staged 16.20s v3 Standoff blade-drop bijection (100% preserving all 26 exact Phase-2 floor positions & orientations!):
    //   - Slots 0..15 (8 West + 8 East side walls): drive Wave 1 (1.60..2.95s, 6), Wave 2 (3.15..4.65s, 7),
    //     Fakeout #1 near-hero Blade #8 (lands 5.20s, 1.05m beside Liu Bai!), Fakeout #2 (lands 10.52s, 1), and Final 26th Trigger Blade (lands 13.00s, 1).
    //   - Slots 16..25 (ALL 10 North Wall blades, 2 cols × 5 tiers): stay 100% intact on the North Wall when OTS cuts in at 6.00s,
    //     then detach row-by-row from top to bottom during the wall collapse (6.24..8.12s) to impale around Liu Bai & Cui Xuan — ZERO floating midair blades!
    const targetForMount: number[] = [
      // West wall mounts 0..7 -> Wave 1/2 + Fakeout #1 (mount 3 -> target 8!) + Fakeout #2 (mount 7 -> target 17)
      14, 15, 0, 8, 1, 16, 9, 17,
      // East wall mounts 8..15 -> Wave 1/2 + Final 26th trigger blade (mount 15 -> target 24!)
      18, 19, 4, 5, 11, 12, 20, 24,
      // North wall left column mounts 16..20 (bottom -> top: h = 0.68, 1.74, 2.80, 3.86, 4.92)
      21, 10, 3, 2, 22,
      // North wall right column mounts 21..25 (bottom -> top: h = 0.68, 1.74, 2.80, 3.86, 4.92)
      23, 13, 7, 6, 25,
    ];
    const schedule = new Map<number, { rattleT: number; launchT: number; flightDur: number }>();
    // Wave 1 (6 outer side-wall blades, 1.60..2.85s)
    [0, 8, 1, 9, 5, 14].forEach((mIdx, k) => schedule.set(mIdx, { rattleT: 0.25 + k * 0.08, launchT: 1.60 + k * 0.16, flightDur: 0.44 }));
    // Wave 2 (7 closer mid-courtyard side-wall blades, 3.15..4.55s)
    [2, 10, 4, 11, 12, 13, 6].forEach((mIdx, k) => schedule.set(mIdx, { rattleT: 1.85 + k * 0.10, launchT: 3.15 + k * 0.16, flightDur: 0.44 }));
    // Fakeout #1 near-hero blade: West mount 3 -> target 8 at (-4.80, 11.4*C), 1.05m beside Liu Bai! Impacts right at 5.20s!
    schedule.set(3, { rattleT: 4.35, launchT: 4.76, flightDur: 0.44 });
    // Breach Salvo: ALL 10 North Wall blades detach top-to-bottom row-by-row as the wall cracks & collapses inward (6.16..7.45s)!
    const northRows: ReadonlyArray<readonly [number, number, number]> = [
      // [leftMount, rightMount, baseLaunchT]
      [20, 25, 6.16], // Top tier (y = 4.92)
      [19, 24, 6.38], // 4th tier (y = 3.86)
      [18, 23, 6.64], // 3rd tier (y = 2.80)
      [17, 22, 6.92], // 2nd tier (y = 1.74)
      [16, 21, 7.22], // Bottom tier (y = 0.68)
    ];
    for (let r = 0; r < northRows.length; r++) {
      const [mL, mR, baseT] = northRows[r];
      schedule.set(mL, { rattleT: 5.85 + r * 0.10, launchT: baseT, flightDur: 0.46 });
      schedule.set(mR, { rattleT: 5.92 + r * 0.10, launchT: baseT + 0.12, flightDur: 0.46 });
    }
    // Fakeout #2 blade: West mount 7 -> target 17 (lands 10.52s)
    schedule.set(7, { rattleT: 9.55, launchT: 10.08, flightDur: 0.44 });
    // Final 26th trigger blade: East mount 15 -> target 24 at (+6.2, -18.2) in snowy breach — impacts right at 13.00s!
    schedule.set(15, { rattleT: 11.75, launchT: 12.56, flightDur: 0.44 });

    const slots: BladeSlot[] = [];
    for (let i = 0; i < 26; i++) {
      const m = wallMounts[i];
      const tgt = targets[targetForMount[i]];
      const sc = schedule.get(i) ?? { rattleT: 0.3, launchT: 2.0, flightDur: 0.44 };
      // Tip buries -1.25m deep into the wooden floorboards => 2.90m blade stands cleanly at y = +1.65m (<= 1.70m, never hides hero/boss!)
      const floorPos = V3(tgt.x, -1.25, tgt.z);
      const floorQuat = makeQuat(tgt.tilt, tgt.yaw, (i % 2 === 0 ? 1 : -1) * tgt.tilt * 0.65);
      slots.push({
        wallPos: m.pos,
        wallQuat: m.quat,
        floorPos,
        floorQuat,
        tactical: tgt.tactical,
        rattleT: sc.rattleT,
        launchT: sc.launchT,
        flightDur: sc.flightDur,
        arcH: 1.8 + (i % 3) * 0.55,
        spinDir: i % 2 === 0 ? 1 : -1,
        warnShown: false,
        landed: false,
        warnMesh: null,
      });
    }
    return slots;
  }

  private setBladeInstance(i: number, pos: THREE.Vector3, quat: THREE.Quaternion) {
    this.tmpMat.compose(pos, quat, this.tmpScale);
    this.bladeBodyIM.setMatrixAt(i, this.tmpMat);
    this.bladeGlintIM.setMatrixAt(i, this.tmpMat);
  }

  /** Step a crisp voxel candlelight highlight notch-by-notch along every blade at 12 fps (NO smooth sweep!). */
  private updateSteppedGlint(step: number) {
    if (step === this.lastGlintStep) return;
    this.lastGlintStep = step;
    for (let i = 0; i < this.blades.length; i++) {
      const b = this.blades[i];
      const landed = b.landed;
      const basePos = landed ? b.floorPos : b.wallPos;
      const baseQuat = landed ? b.floorQuat : b.wallQuat;
      // Hide sparkle mid-flight
      if (this.shiftActive && !landed && this.shiftT >= b.launchT) {
        this.tmpMat.makeScale(0, 0, 0);
        this.bladeSparkleIM.setMatrixAt(i, this.tmpMat);
        continue;
      }
      // 9 discrete voxel notches along the exposed steel blade (wall: 0.34..1.94m; floor: 1.38..2.06m above floorboards)
      const notch = (step + i * 3) % (landed ? 5 : 9);
      const localY = landed ? 1.38 + notch * 0.17 : 0.34 + notch * 0.20;
      this.tmpOff.set(0, localY, 0).applyQuaternion(baseQuat).add(basePos);
      this.tmpMat.compose(this.tmpOff, baseQuat, this.tmpScale);
      this.bladeSparkleIM.setMatrixAt(i, this.tmpMat);
    }
    this.bladeSparkleIM.instanceMatrix.needsUpdate = true;
  }

  get active(): boolean { return this.introActive || this.shiftActive; }
  get locksInput(): boolean { return this.shiftActive; }

  skipIntro() {
    if (!this.introActive) return;
    this.introActive = false;
    this.syncCeilingVisibility();
  }

  setQteMode(mode: SetpieceQteMode) {
    this.v3.setQteMode(mode);
  }

  qteHudState(): SetpieceQteHudState | null {
    return this.v3.qteHudState();
  }

  renderQteOverlay(anchors: Record<'attack' | 'dash' | 'jump' | 'special' | 'ult', { x: number; y: number; size: number }>) {
    this.v3.renderQteOverlay(anchors);
  }

  consumeCameraCut(): boolean {
    return this.v3.consumeCameraCut();
  }

  freezeShiftAt(t: number | null) {
    if (t !== null && !this.shiftActive && !this.shifted) {
      this.startShift();
    }
    this.v3.freezeAt(t);
    if (t !== null && this.shiftActive) {
      this.shiftT = this.v3.shiftT;
      if (this.shiftT < 6.12) {
        this.collapseTriggered = false;
        this.breachOpened = false;
      }
      this.syncBladesAndCollapseAt(this.shiftT, true);
    }
  }

  /** Trigger Cui Xuan's Phase-2 v3 Standoff ("万刀落尽，一闪")! */
  startShift() {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.shiftActive = true;
    this.shiftT = 0;
    this.collapseTriggered = false;
    this.breachOpened = false;
    this.hideOutdoorWorld();
    this.breachRuins.visible = false;
    this.frostMesh.visible = false;
    this.frostMesh.scale.set(1, 1, 0.02);
    this.ruinMesh.visible = false;
    this.voxelDust.mesh.visible = false;
    this.scatteredBodyIM.visible = false;
    this.scatteredGlintIM.visible = false;
    for (const ch of this.collapseChunks) {
      ch.fallen = false;
      ch.impactFired = false;
    }
    this.snow.points.visible = false;
    this.warmLightScale = 1.0;
    this.coldLightScale = 0.0;
    this.syncCeilingVisibility();
    this.v3.start();
  }

  private triggerNorthBreach() {
    if (this.collapseTriggered) return;
    this.collapseTriggered = true;
    this.breachTriggerT = Math.min(this.shiftT, 6.12);
    cue('wallBreak', 1.0);
    cue('snowWind', 0.95);
    shake(0.55 * TUNE.shake);
    this.breachOpened = true;
    // Immediately reveal bright snowy Xudu sky behind the cracking north wall so falling masonry silhouettes pop sharply!
    this.revealOutdoorWorld();
    // Burst chunky hard-edged voxel timber & masonry rubble along the cracking top wall
    for (const dx of [-10, -4, 2, 8]) {
      const pt = V3(this.L.cx + dx, 4.6, this.L.northWallZ + 0.8);
      this.host.blocks.debris.burst(pt, TIMBER_CHIPS, {
        n: Math.max(10, Math.round(effectLimit(16))), big: 5, speed: 6.2, up: 3.2, spread: 2.6, size: 0.26, floor: 0.05,
      });
    }
  }

  private finalizePhase2World() {
    this.clearAllWarnings();
    for (let i = 0; i < this.blades.length; i++) {
      this.blades[i].landed = true;
      this.setBladeInstance(i, this.blades[i].floorPos, this.blades[i].floorQuat);
    }
    this.bladeBodyIM.instanceMatrix.needsUpdate = true;
    this.bladeGlintIM.instanceMatrix.needsUpdate = true;
    for (const ch of this.collapseChunks) {
      ch.fallen = true;
      ch.mesh.visible = false;
    }
    this.scatteredBodyIM.visible = false;
    this.scatteredGlintIM.visible = false;
    this.voxelDust.mesh.visible = false;
    this.breachOpened = true;
    this.revealOutdoorWorld();
    this.breachRuins.visible = true;
    this.frostMesh.visible = true;
    this.frostMesh.scale.set(1, 1, 1);
    this.ruinMesh.visible = true;
    this.snow.points.visible = true;
    (this.snow.points.material as THREE.PointsMaterial).opacity = 0.88;
    this.warmLightScale = 1.0;
    this.coldLightScale = 1.0;
    this.pointLightMul = 1.0;
    for (const l of this.coldLights) l.intensity = 8.5;
    this.registerBladeSolids();
    this.shiftActive = false;
    this.shifted = true;
    this.syncCeilingVisibility();
    this.lastGlintStep = -1;
    this.updateSteppedGlint(Math.floor(this.animT * 12));
  }

  /** Register the 14 interior blade-array obstacles + 2 low snow-capped collapsed beam cover chunks! */
  private registerBladeSolids() {
    if (this.bladeSolids.length > 0) return;
    for (const b of this.blades) {
      if (!b.tactical) continue;
      this.bladeSolids.push(this.host.solids.add({
        kind: 'cover', shape: 'box',
        x: b.floorPos.x, z: b.floorPos.z,
        hx: 0.38, hz: 0.38, maxY: 1.65, baseY: 0, slam: true,
      }));
    }
    for (const d of this.debrisCovers) {
      this.bladeSolids.push(this.host.solids.add({
        kind: 'cover', shape: 'box',
        x: d.x, z: d.z,
        hx: d.hx, hz: d.hz, maxY: d.maxY, baseY: 0, slam: false,
      }));
    }
    this.host.refreshNav();
  }

  private clearAllWarnings() {
    for (const b of this.blades) {
      if (b.warnMesh) {
        b.warnMesh.parent?.remove(b.warnMesh);
        b.warnMesh = null;
      }
    }
  }

  /** Guarantee hero never finishes Phase-2 shift overlapping one of the 14 impaled blades or collapsed beam chunks! */
  private ensureHeroSafe() {
    const hp = this.host.heroPos();
    const g = this.host.grid;
    const hitBlade = this.blades.some(b => b.tactical && Math.hypot(hp.x - b.floorPos.x, hp.z - b.floorPos.z) < 0.95);
    const hitBeam = this.debrisCovers.some(d => Math.abs(hp.x - d.x) < d.hx + 0.65 && Math.abs(hp.z - d.z) < d.hz + 0.65);
    if (!hitBlade && !hitBeam && g.at(hp.x, hp.z) === FLOOR) return;
    const anchors: Array<[number, number]> = [
      [this.L.cx,       this.L.Z0 + 9.5 * MAP_CELL],
      [this.L.cx,       this.L.Z0 + 13.5 * MAP_CELL],
      [this.L.cx - 1.8, this.L.Z0 + 11.0 * MAP_CELL],
      [this.L.cx + 1.8, this.L.Z0 + 11.0 * MAP_CELL],
    ];
    let best = anchors[0], bd = Infinity;
    for (const a of anchors) {
      const d = Math.hypot(a[0] - hp.x, a[1] - hp.z);
      if (d < bd) { bd = d; best = a; }
    }
    this.host.placeHeroSafe(best[0], best[1]);
    fxRing(V3(best[0], 0.06, best[1]), 0xdceaff, 1.25, { life: 0.45 } as never);
  }

  /** Skip the Phase-2 cutscene cleanly: instantly impale all 26 blades, collapse north wall & roof, reveal snowy Xudu breach! */
  skipShift() {
    if (!this.shiftActive) return;
    this.v3.skip();
  }

  private syncBladesAndCollapseAt(t: number, deterministicScrub: boolean) {
    let matrixDirty = false;
    for (let i = 0; i < this.blades.length; i++) {
      const b = this.blades[i];
      if (!deterministicScrub && b.landed) continue;
      if (deterministicScrub && t >= b.launchT + b.flightDur) {
        b.landed = true;
        if (b.warnMesh) { b.warnMesh.parent?.remove(b.warnMesh); b.warnMesh = null; }
        this.setBladeInstance(i, b.floorPos, b.floorQuat);
        matrixDirty = true;
        continue;
      }
      if (deterministicScrub && t < b.launchT) {
        b.landed = false;
        this.setBladeInstance(i, b.wallPos, b.wallQuat);
        matrixDirty = true;
        continue;
      }

      // Skip flat red combat floor warning rectangles during cinematic v3 standoff so floor reads pure cinema!
      if (b.warnMesh) {
        b.warnMesh.parent?.remove(b.warnMesh);
        b.warnMesh = null;
      }

      if (t < b.launchT) {
        if (t >= b.rattleT) {
          const amp = 0.07 * Math.min(1, (t - b.rattleT) / 0.30);
          this.tmpPos.copy(b.wallPos).add(V3(
            Math.sin(t * 58 + i * 3) * amp,
            Math.cos(t * 64 + i * 5) * amp,
            Math.sin(t * 52 + i * 7) * amp * 0.6,
          ));
          this.setBladeInstance(i, this.tmpPos, b.wallQuat);
          matrixDirty = true;
        }
        continue;
      }

      const u = Math.min(1, (t - b.launchT) / b.flightDur);
      if (u >= 1) {
        b.landed = true;
        this.setBladeInstance(i, b.floorPos, b.floorQuat);
        matrixDirty = true;
        if (!deterministicScrub) {
          const hit = V3(b.floorPos.x, 0.12, b.floorPos.z);
          const isAccent = i === 3 || i === 15;
          fxSparks(hit, STEEL_SPARKS, isAccent ? 18 : 9, isAccent ? 6.4 : 4.8, { life: 0.42 });
          fxChips(hit, [0x583c2c, 0x362720, CX.gold], 6);
          fxRing(hit.clone().setY(0.05), 0xdceeff, isAccent ? 1.55 : 0.95, { life: 0.35 } as never);
          if (i % 3 === 0 || isAccent) { cue('draw', isAccent ? 0.85 : 0.52); shake((isAccent ? 0.20 : 0.10) * TUNE.shake); }
        }
        continue;
      }

      const ease = u * u * (2.2 - 1.2 * u);
      this.tmpPos.lerpVectors(b.wallPos, b.floorPos, ease);
      this.tmpPos.y += Math.sin(u * Math.PI) * b.arcH;
      this.tmpQuat.slerpQuaternions(b.wallQuat, b.floorQuat, Math.min(1, u * 1.15));
      const spinAngle = (1 - u) * Math.PI * 2 * b.spinDir;
      this.tmpSpin.setFromAxisAngle(V3(0, 0, 1), spinAngle);
      this.tmpQuat.multiply(this.tmpSpin);
      this.setBladeInstance(i, this.tmpPos, this.tmpQuat);
      matrixDirty = true;
    }
    if (matrixDirty) {
      this.bladeBodyIM.instanceMatrix.needsUpdate = true;
      this.bladeGlintIM.instanceMatrix.needsUpdate = true;
    }

    // Causal inward collapse progression (6.12s..8.40s):
    //   1) t < 6.12s: North wall & all 10 blades 100% intact (pre-crack tremor 6.00..6.12s), warm hall, outdoor sky OFF!
    //   2) t >= 6.12s: Bright snowy night sky opens IMMEDIATELY as the roof tears clear (~0.32s, ZERO horizontal white light bar!);
    //      36 massive (>= 2.08m) brick/timber blocks crash INWARD tier-by-tier onto the floor behind the two motionless fighters,
    //      bounce, tumble, slide across the floorboards (strictly behind fighter line & >= 6m away!), and come to a stop!
    //   3) 14 fallen rack blades tumble & scatter flat across the floor alongside the 10 impaling North Wall blades!
    const breachElapsed = this.collapseTriggered ? (t - this.breachTriggerT) : -1;

    // 1) Inward-collapsing masonry blocks & swift-clearing roof chunks
    for (let ci = 0; ci < this.collapseChunks.length; ci++) {
      const ch = this.collapseChunks[ci];
      if (!this.collapseTriggered || breachElapsed < ch.delay) {
        if (deterministicScrub || !ch.fallen) {
          ch.fallen = false;
          ch.mesh.visible = !ch.isRoof || this.shiftActive;
          if (!ch.isRoof && t >= 6.00 && t < this.breachTriggerT + ch.delay) {
            const trem = 0.055 * smooth((t - 6.00) / Math.max(0.10, (this.breachTriggerT + ch.delay) - 6.00));
            ch.mesh.position.set(
              ch.basePos.x + Math.sin(t * 54 + ci * 2.1) * trem,
              ch.basePos.y + Math.cos(t * 48 + ci * 1.7) * trem * 0.5,
              ch.basePos.z + Math.abs(Math.sin(t * 62 + ci * 3.3)) * trem,
            );
            ch.mesh.rotation.set(trem * 0.65, 0, 0);
          } else {
            ch.mesh.position.copy(ch.basePos);
            ch.mesh.rotation.set(0, 0, 0);
          }
        }
        continue;
      }
      const ct = breachElapsed - ch.delay;
      if (ch.isRoof) {
        if (ct >= ch.hideAfter) {
          ch.fallen = true;
          ch.mesh.visible = false;
        } else {
          ch.fallen = false;
          ch.mesh.visible = true;
          ch.mesh.position.set(
            ch.basePos.x + ch.vel.x * ct,
            ch.basePos.y + ch.vel.y * ct - 0.5 * ch.gravity * ct * ct,
            ch.basePos.z + ch.vel.z * ct,
          );
          ch.mesh.rotation.set(ch.rotVel.x * ct, ch.rotVel.y * ct, ch.rotVel.z * ct);
        }
        continue;
      }

      // Wall masonry block: deterministic inward arc -> floor impact -> bounce/tumble -> decelerating slide -> dead stop!
      ch.fallen = false;
      ch.mesh.visible = true;
      const g = ch.gravity;
      const dyDrop = Math.max(0.05, ch.basePos.y - ch.restY);
      const tHit = (ch.vel.y + Math.sqrt(ch.vel.y * ch.vel.y + 2 * g * dyDrop)) / g;

      if (ct < tHit) {
        const uAir = ct / Math.max(0.01, tHit);
        const px = Math.max(this.L.westWallX + 1.4, Math.min(this.L.eastWallX - 1.4, ch.basePos.x + ch.vel.x * ct));
        const py = ch.basePos.y + ch.vel.y * ct - 0.5 * g * ct * ct;
        const pz = Math.min(ch.maxZ, ch.basePos.z + ch.vel.z * ct);
        ch.mesh.position.set(px, py, pz);
        ch.mesh.rotation.set(
          ch.hitRotX * uAir,
          ch.rotVel.y * ct,
          ch.rotVel.z * ct,
        );
      } else {
        const ts = Math.min(ct - tHit, ch.slideDur);
        const uS = ts / Math.max(0.01, ch.slideDur);
        // Smooth quadratic friction slide (dx/dt = 0 at uS = 1 -> comes to a weighty stop!)
        const slideFrac = uS - 0.5 * uS * uS;
        const xHit = ch.basePos.x + ch.vel.x * tHit;
        const zHit = ch.basePos.z + ch.vel.z * tHit;
        const px = Math.max(this.L.westWallX + 1.4, Math.min(this.L.eastWallX - 1.4, xHit + ch.slideVelX * ch.slideDur * slideFrac));
        const pz = Math.min(ch.maxZ, zHit + ch.slideVelZ * ch.slideDur * slideFrac);
        // Weighty primary bounce + tiny secondary settle hop
        const b1 = uS / 0.38;
        const b2 = (uS - 0.38) / 0.24;
        const hop = (b1 < 1 ? Math.sin(b1 * Math.PI) * ch.bounceH : 0)
          + (b2 > 0 && b2 < 1 ? Math.sin(b2 * Math.PI) * ch.bounceH * 0.26 : 0);
        ch.mesh.position.set(px, ch.restY + hop, pz);
        const rollEase = 1 - (1 - uS) * (1 - uS);
        const ryHit = ch.rotVel.y * tHit;
        const rzHit = ch.rotVel.z * tHit;
        ch.mesh.rotation.set(
          ch.hitRotX + (ch.finalRotX - ch.hitRotX) * rollEase,
          ryHit + (ch.finalRotY - ryHit) * rollEase,
          rzHit + (ch.finalRotZ - rzHit) * rollEase,
        );
        if (!deterministicScrub && !ch.impactFired) {
          ch.impactFired = true;
          if (ci % 4 === 0) {
            shake((ch.tier === 2 ? 0.26 : 0.18) * TUNE.shake);
            fxChips(V3(px, 0.22, pz), TIMBER_CHIPS, 6, { speed: 4.5, up: 2.6, size: 0.16 });
          }
        }
      }
    }

    // 1b) Scattered fallen rack blades tumbling & skidding across the floor behind both fighters!
    const showScattered = this.collapseTriggered && breachElapsed >= 0.04;
    this.scatteredBodyIM.visible = showScattered;
    this.scatteredGlintIM.visible = showScattered;
    if (showScattered) {
      for (let i = 0; i < this.scatteredBlades.length; i++) {
        const sb = this.scatteredBlades[i];
        const bt = breachElapsed - sb.delay;
        if (bt <= 0) {
          this.tmpMat.makeScale(0, 0, 0);
          this.scatteredBodyIM.setMatrixAt(i, this.tmpMat);
          this.scatteredGlintIM.setMatrixAt(i, this.tmpMat);
          continue;
        }
        const g = sb.gravity;
        const dyDrop = Math.max(0.05, sb.startPos.y - sb.restY);
        const tHit = (sb.vel.y + Math.sqrt(sb.vel.y * sb.vel.y + 2 * g * dyDrop)) / g;
        if (bt < tHit) {
          const px = Math.max(this.L.westWallX + 1.5, Math.min(this.L.eastWallX - 1.5, sb.startPos.x + sb.vel.x * bt));
          const py = sb.startPos.y + sb.vel.y * bt - 0.5 * g * bt * bt;
          const pz = Math.min(sb.maxZ, sb.startPos.z + sb.vel.z * bt);
          this.tmpPos.set(px, py, pz);
          this.tmpQuat.setFromEuler(new THREE.Euler(sb.spinVel.x * bt, sb.spinVel.y * bt, sb.spinVel.z * bt));
        } else {
          const ts = Math.min(bt - tHit, sb.slideDur);
          const uS = ts / Math.max(0.01, sb.slideDur);
          const slideFrac = uS - 0.5 * uS * uS;
          const xHit = sb.startPos.x + sb.vel.x * tHit;
          const zHit = sb.startPos.z + sb.vel.z * tHit;
          const px = Math.max(this.L.westWallX + 1.5, Math.min(this.L.eastWallX - 1.5, xHit + sb.slideVelX * sb.slideDur * slideFrac));
          const pz = Math.min(sb.maxZ, zHit + sb.slideVelZ * sb.slideDur * slideFrac);
          const b1 = uS / 0.40;
          const hop = b1 < 1 ? Math.sin(b1 * Math.PI) * sb.bounceH : 0;
          this.tmpPos.set(px, sb.restY + hop, pz);
          const re = 1 - (1 - uS) * (1 - uS);
          const spinFade = (1 - re) * 1.4;
          this.tmpQuat.setFromEuler(new THREE.Euler(
            sb.finalPitch + spinFade * sb.spinVel.x * 0.15,
            sb.finalYaw + spinFade * sb.spinVel.y * 0.25,
            sb.finalRoll + spinFade * sb.spinVel.z * 0.15,
            'YXZ',
          ));
        }
        this.tmpScale.set(1, 1, 1);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.scatteredBodyIM.setMatrixAt(i, this.tmpMat);
        this.scatteredGlintIM.setMatrixAt(i, this.tmpMat);
      }
      this.scatteredBodyIM.instanceMatrix.needsUpdate = true;
      this.scatteredGlintIM.instanceMatrix.needsUpdate = true;
    }

    // 2) Clustered Voxel Dust Cubes (100% hard-edged voxel blocks, ZERO smooth smoke quads!)
    const showDust = this.collapseTriggered && breachElapsed >= 0 && breachElapsed <= 2.95;
    this.voxelDust.mesh.visible = showDust;
    if (showDust) {
      const cubes = this.voxelDust.cubes;
      for (let i = 0; i < cubes.length; i++) {
        const c = cubes[i];
        const age = breachElapsed - c.delay;
        if (age <= 0 || age >= c.life) {
          this.tmpMat.makeScale(0, 0, 0);
          this.voxelDust.mesh.setMatrixAt(i, this.tmpMat);
          continue;
        }
        const u = age / c.life;
        // Crisp chunky puff: expands fast to full voxel cube, holds bulk, shrinks cleanly at end
        const sc = c.size * (u < 0.20 ? (0.35 + 0.65 * (u / 0.20)) : (u < 0.72 ? 1.0 : Math.max(0.01, (1 - u) / 0.28)));
        this.tmpPos.set(
          c.basePos.x + c.vel.x * age,
          Math.max(0.18, c.basePos.y + c.vel.y * age - 1.45 * age * age),
          c.basePos.z + c.vel.z * age,
        );
        this.tmpQuat.setFromEuler(new THREE.Euler(c.rotVel.x * age, c.rotVel.y * age, c.rotVel.z * age));
        this.tmpScale.setScalar(sc);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.voxelDust.mesh.setMatrixAt(i, this.tmpMat);
      }
      this.voxelDust.mesh.instanceMatrix.needsUpdate = true;
    }

    // 3) Bright snowy night sky opens IMMEDIATELY with the crack so falling bricks silhouette sharply against the bright winter night!
    if (this.collapseTriggered && breachElapsed >= 0.0) {
      this.revealOutdoorWorld();
    } else if (deterministicScrub) {
      this.hideOutdoorWorld();
    }

    const sweepU = this.collapseTriggered ? smooth((breachElapsed - 0.12) / 1.35) : 0;
    const showRuins = this.collapseTriggered && breachElapsed >= 0.85;
    this.breachRuins.visible = sweepU > 0.005 || showRuins;
    this.frostMesh.visible = sweepU > 0.005;
    if (this.frostMesh.visible) {
      this.frostMesh.scale.set(1, 1, 0.02 + 0.98 * sweepU);
    }
    this.ruinMesh.visible = showRuins;

    const snowU = this.collapseTriggered ? smooth((breachElapsed - 0.25) / 1.05) : 0;
    this.snow.points.visible = snowU > 0.01;
    if (this.snow.points.visible) {
      (this.snow.points.material as THREE.PointsMaterial).opacity = 0.88 * snowU;
    }
  }

  update(dt: number, skipPressed: boolean, qteSnap?: SetpieceQteInputSnap) {
    this.animT += dt;

    // 12-fps stepped voxel candlelight highlight marching along every blade edge!
    this.updateSteppedGlint(Math.floor(this.animT * 12));

    // Warm candlelight flicker on southern hall walls + dynamic cold split lighting
    const flick = 0.90 + 0.10 * Math.sin(this.animT * 7.8) * Math.cos(this.animT * 3.7);
    const pm = this.shiftActive ? this.pointLightMul : 1.0;
    const ws = (this.shiftActive ? this.warmLightScale : 1.0) * pm;
    this.warmLights[0].intensity = 4.6 * flick * ws;
    this.warmLights[1].intensity = 4.6 * (0.92 + 0.08 * Math.cos(this.animT * 8.6)) * ws;
    if (this.shiftActive) {
      for (const l of this.coldLights) l.intensity = 8.5 * this.coldLightScale * pm;
    }

    // Animate chunky oblique snowfall strictly inside the NORTHERN half in Phase 2 (and across hall during breach standoff!)
    if (this.snow.points.visible) {
      const pos = this.snow.pos, spd = this.snow.speeds, L = this.L;
      const snowLimitZ = this.shiftActive ? L.southZ + 2.0 : L.northWallZ + 14.5;
      for (let i = 0; i < this.snow.count; i++) {
        const o = i * 3;
        pos[o + 0] += (spd[o + 0] + Math.sin(this.animT * 1.4 + i) * 0.35) * dt;
        pos[o + 1] += spd[o + 1] * dt;
        pos[o + 2] += spd[o + 2] * dt;
        if (pos[o + 1] < 0.08 || pos[o + 2] > snowLimitZ || pos[o + 0] > L.eastWallX + 1.0) {
          pos[o + 0] = L.cx - 17.0 + Math.random() * 32.0;
          pos[o + 1] = 5.5 + Math.random() * 3.6;
          pos[o + 2] = L.northWallZ - 3.2 + Math.random() * (this.shiftActive ? 22.0 : 9.8);
        }
      }
      (this.snow.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }

    // 1) Entry intro camera reveal (~2.65s, skippable after 0.25s)
    if (this.introActive) {
      this.introT += dt;
      if ((skipPressed && this.introT > 0.25) || this.introT >= this.introDur) {
        this.introActive = false;
        this.syncCeilingVisibility();
      }
    }

    // 2) Phase-2 v3 Standoff ("万刀落尽，一闪", 16.20s)
    if (this.shiftActive) {
      this.v3.update(dt, qteSnap);
      if (!this.v3.active) return; // finished or skipped cleanly inside v3.update!
      this.shiftT = this.v3.shiftT;
      this.syncBladesAndCollapseAt(this.shiftT, false);
    }
  }

  /** Compute blended camera framing during intro reveal or Phase-2 blade-drop & breach collapse; returns null in normal combat. */
  camPose(normal: CxHallCam): CxHallCam | null {
    const L = this.L;
    if (this.introActive) {
      const hp = this.host.heroPos();
      // Offset camera to the RIGHT (+2.9m) looking slightly left of center -> places FULL-BODY Liu Bai cleanly in the LOWER-LEFT THIRD (never blocking center carpet or Cui Xuan!),
      // then tilts UP along the two soaring 5-blade North Wall columns from floor all the way up to the massive dark-timber ceiling beams & coffers,
      // and settles back down to frame Liu Bai + back-turned Cui Xuan framed between the two blade walls!
      const startBase = V3(hp.x + 2.8, 1.75, hp.z + 6.8);
      const startLook = V3(L.cx - 0.5, 1.55, L.northWallZ + 0.6);

      const upBase = V3(hp.x + 2.6, 2.25, hp.z + 6.2);
      const upLook = V3(L.cx - 0.5, 4.75, L.northWallZ + 0.6); // sweeps right up the North blade columns to the heavy timber ceiling beams!

      const settleBase = V3(hp.x + 2.9, 2.55, hp.z + 6.6);
      const settleLook = V3(L.cx - 0.4, 2.35, L.northWallZ + 0.8); // clean hero payoff frame: full-body Liu Bai left-third, Cui Xuan center, 2 blade columns + rafters!

      if (this.introT < 1.05) {
        const p = smooth(this.introT / 1.05);
        return {
          base: startBase.clone().lerp(upBase, p),
          look: startLook.clone().lerp(upLook, p),
          fov: 55 - 1 * p,
        };
      }
      if (this.introT < 1.95) {
        const p = smooth((this.introT - 1.05) / 0.90);
        return {
          base: upBase.clone().lerp(settleBase, p),
          look: upLook.clone().lerp(settleLook, p),
          fov: 54,
        };
      }
      const p = smooth((this.introT - 1.95) / (this.introDur - 1.95));
      return {
        base: settleBase.clone().lerp(normal.base, p),
        look: settleLook.clone().lerp(normal.look, p),
        fov: 54 + (normal.fov - 54) * p,
      };
    }

    if (this.shiftActive) {
      return this.v3.camPose(normal);
    }

    return null;
  }

  state() {
    let collapseBlocksInView = 0;
    let collapseMinBlockDistToFightersM = 999;
    let collapseMaxBlockZ = -999;
    let collapseBlockMinDimM = 999;
    if (this.shiftActive && this.collapseTriggered) {
      const hp = this.host.heroPos();
      const bp = this.host.bossPos();
      const breachElapsed = this.shiftT - this.breachTriggerT;
      worldCamera.updateMatrixWorld(true);
      const pProj = new THREE.Vector3();
      for (const ch of this.collapseChunks) {
        if (ch.isRoof || !ch.mesh.visible) continue;
        collapseBlockMinDimM = Math.min(collapseBlockMinDimM, ch.widthM, ch.heightM);
        if (breachElapsed <= ch.delay) continue;
        const pos = ch.mesh.position;
        if (pos.z > collapseMaxBlockZ) collapseMaxBlockZ = pos.z;
        const halfRad = Math.max(ch.widthM, ch.heightM) * 0.5;
        const dH = Math.max(0, Math.hypot(pos.x - hp.x, pos.z - hp.z) - halfRad);
        if (dH < collapseMinBlockDistToFightersM) collapseMinBlockDistToFightersM = dH;
        if (bp) {
          const dB = Math.max(0, Math.hypot(pos.x - bp.x, pos.z - bp.z) - halfRad);
          if (dB < collapseMinBlockDistToFightersM) collapseMinBlockDistToFightersM = dB;
        }
        pProj.copy(pos).project(worldCamera);
        if (pProj.z > -1 && pProj.z < 1 && pProj.x > -0.94 && pProj.x < 0.94 && pProj.y > -0.88 && pProj.y < 0.88) {
          collapseBlocksInView++;
        }
      }
    }
    return {
      introActive: this.introActive,
      introT: +this.introT.toFixed(2),
      shiftActive: this.shiftActive,
      shifted: this.shifted,
      shiftT: +this.shiftT.toFixed(2),
      bladesLanded: this.blades.filter(b => b.landed).length,
      breachOpened: this.breachOpened,
      collapseBlocksInView,
      collapseMinBlockDistToFightersM: collapseMinBlockDistToFightersM < 900 ? +collapseMinBlockDistToFightersM.toFixed(2) : null,
      collapseMaxBlockZ: collapseMaxBlockZ > -900 ? +collapseMaxBlockZ.toFixed(2) : null,
      collapseBlockMinDimM: collapseBlockMinDimM < 900 ? +collapseBlockMinDimM.toFixed(2) : null,
      ...this.v3.telemetry(),
    };
  }

  dispose() {
    this.v3.dispose();
    this.clearAllWarnings();
    for (const s of this.bladeSolids) s.on = false;
    this.bladeSolids = [];
    this.warnGeo.dispose();
    this.warnMat.dispose();
    this.group.traverse(o => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
        o.geometry?.dispose();
        const m = o.material;
        if (Array.isArray(m)) m.forEach(x => x.dispose());
        else m?.dispose();
      }
    });
    this.group.parent?.remove(this.group);
  }
}
