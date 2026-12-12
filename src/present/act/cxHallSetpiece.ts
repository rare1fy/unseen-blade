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
import { V3, camera as worldCamera, scene as worldScene } from '../engine/world';
import { MAP_CELL } from '../asm/roomMaps';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import { CX } from '../asm/cui/cx_kit';
import { cxHallLayout } from '../asm/cui/cx_hall_vista';
import type { Blocks } from './blocks';
import type { Solids, Solid } from './solids';
import { fxChips, fxFlare, fxRing, fxSparks } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { TUNE } from './tune';
import { effectLimit } from '../look/quality';
import { GRADE } from '../look/post';
import { setActorCelOverride } from '../look/actorFace';
import { applyMood, currentStage, type Mood } from '../scenes/stage';
import type { BattleActor } from '../bestiary/battle';
import type { UiLayer } from '../ui3d/layer';
import type { SetpieceQteHudState, SetpieceQteInputSnap, SetpieceQteMode, SetpieceQteResult } from './setpieceQte';
import { CineActorController, applyBreathOverlay, createZeroPose, sampleCineTrack, type CineTrack } from './cineActing';
import { CxHallV3Runner, type CxFinaleOutcome } from './cxHallV3Runner';

export const CX_P2_SHIFT_DUR = 3.60;
const P2_BREACH_T = 1.35;
const P2_CAM_RETURN_T = 2.65;
const P2_BLADE_MIN_CLEAR = 1.65;

const P3_CANDLE_OUT_DUR = 1.00;
const P3_MOOD_BLEND_DUR = 1.50;

/** Moderate actor cel override for Phase-3 top-down combat: darker icy silhouettes against bright-grey snow floor while keeping hero, boss reveal, red telegraphs & footsteps effortlessly readable. */
export const P3_COMBAT_CEL = {
  tint: [0.52, 0.56, 0.64] as [number, number, number],
  dir: [0.35, 0.72, 0.55] as [number, number, number],
  shadow: [0.54, 0.60, 0.74] as [number, number, number],
};

/** Forward-kinematic Cui Xuan 66% draw-blade & gaze-up track (ZERO arm IK, seam err = 0 cm). */
const CUI_P2_DRAW_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.04, hipZ: 0, footLZ: 0.14, footRZ: -0.14, splayL: 0.08, splayR: -0.08 },
        rot: {
          hips: [0.02, 0.06, 0], spine: [0.02, -0.04, 0], chest: [0.02, -0.04, 0], head: [-0.02, 0, 0],
          armL: [0.20, -0.12, 0.14], foreL: [-0.46, 0, 0],
          armR: [0.14, -0.18, -0.16], foreR: [-0.72, 0, 0],
          weapon: [0.22, 0, 0],
        },
      },
    },
    {
      t: 0.28,
      pose: {
        ground: { hipDrop: 0.06, hipZ: 0, footLZ: 0.18, footRZ: -0.18, splayL: 0.10, splayR: -0.10 },
        rot: {
          hips: [0.02, 0.04, 0], spine: [-0.04, -0.02, 0], chest: [-0.06, -0.02, 0], head: [-0.26, 0, 0],
          armL: [0.24, -0.16, 0.18], foreL: [-0.52, 0, 0],
          armR: [-0.10, -0.14, -0.28], foreR: [-0.24, 0, 0],
          weapon: [0.08, 0, 0],
        },
      },
    },
    {
      t: 0.72,
      pose: {
        ground: { hipDrop: 0.05, hipZ: 0, footLZ: 0.16, footRZ: -0.16, splayL: 0.09, splayR: -0.09 },
        rot: {
          hips: [0.02, 0.04, 0], spine: [-0.02, -0.02, 0], chest: [-0.04, -0.02, 0], head: [-0.20, 0, 0],
          armL: [0.22, -0.14, 0.16], foreL: [-0.48, 0, 0],
          armR: [0.06, -0.10, -0.20], foreR: [-0.20, 0, 0],
          weapon: [0.16, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.04, hipZ: 0, footLZ: 0.12, footRZ: -0.12, splayL: 0.08, splayR: -0.08 },
        rot: {
          hips: [0.02, 0.04, 0], spine: [0.02, -0.02, 0], chest: [0.02, -0.02, 0], head: [-0.02, 0, 0],
          armL: [0.22, -0.14, 0.14], foreL: [-0.46, 0, 0],
          armR: [0.08, -0.08, -0.16], foreR: [-0.22, 0, 0],
          weapon: [0.18, 0, 0],
        },
      },
    },
  ],
};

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
  allFoePositions?: () => THREE.Vector3[];
  setHeroInv: (s: number) => void;
  setOutdoorSky: (on: boolean) => void;
  uiLayer?: UiLayer;
  onVibrate?: (level: 'light' | 'medium' | 'heavy') => void;
  onQteMissDamage?: (dmg: number) => void;
  onQteComplete?: (res: SetpieceQteResult) => void;
  onShiftStart?: () => void;
  onShiftEnd?: () => void;
  canTakeEndingC?: () => boolean;
  promptGatherBlade?: (onSwipedC: () => void, onTimeoutA: () => void) => void;
  onFinaleStart?: () => void;
  onFinaleComplete?: (outcome: CxFinaleOutcome) => void;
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
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 1.0 }),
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

  // Phase-2 66% shift (3.60s non-interactive blade-drop + north wall breach + half-extinguished candles)
  shiftActive = false;
  shifted = false;
  shiftT = 0;
  private readonly shiftDur = CX_P2_SHIFT_DUR;
  private collapseTriggered = false;
  private breachTriggerT = P2_BREACH_T;
  private breachOpened = false;
  private warmLightScale = 1.0;
  private coldLightScale = 0.0;
  private pointLightMul = 1.0;
  private v3: CxHallV3Runner;
  private p2BossCtrl = new CineActorController();
  private p2BossWork = createZeroPose();
  private p2BossPos = new THREE.Vector3();
  private p2BossYaw = 0;
  private p2LastImpactSfxT = -10;
  private p2LastRattleSfxT = -10;
  private p2CamFreezeT: number | null = null;
  private p2MinBladeDistM = 99;
  private p2MinTorsoDistM = 99;
  private lampFlameIM: THREE.InstancedMesh | null = null;
  private lampCoreIM: THREE.InstancedMesh | null = null;
  private lampSpecs: Array<{ pos: THREE.Vector3; halfOut: boolean; extinguished: boolean }> = [];
  private lampDimMul = 1.0;

  // Phase-3 (33% -> 0) snow-fog lighting & thin bright-grey snow floor (persists seamlessly into Finale!)
  p3Active = false;
  p3T = 0;
  private p3SnowFloorMesh: THREE.Mesh | null = null;
  private p3BaseMood: Mood | null = null;
  private p3TargetMood: Mood | null = null;
  private p3SavedLights = new Map<THREE.Light, number>();
  private p3BaseSat = 1.0;
  private p3BaseVig = 0.25;
  private p3BaseExp = 1.28;
  private p3MoodCaptured = false;
  private p3WarmStart = 0.50;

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

    // 4b) 6 bronze pedestal candle flames (all 6 lit in Phase 1; half extinguish at 66% breach; rest extinguish at 33%!)
    const northColOff = (L.northOpenX1 - L.northOpenX0) / 6 * 1.5;
    const lampPts: ReadonlyArray<readonly [number, number, number, boolean]> = [
      // [x, y, z, halfOutAt66]
      [L.cx - northColOff, 1.82, L.northWallZ + 1.10, true],
      [L.cx + northColOff, 1.82, L.northWallZ + 1.10, true],
      [L.westWallX + 0.95, 1.82, L.Z0 + 6.4 * L.C,    true],
      [L.eastWallX - 0.95, 1.82, L.Z0 + 6.2 * L.C,    false],
      [L.westWallX + 0.95, 1.82, L.Z0 + 12.2 * L.C,   false],
      [L.eastWallX - 0.95, 1.82, L.Z0 + 12.6 * L.C,   false],
    ];
    this.lampSpecs = lampPts.map(([x, y, z, halfOut]) => ({ pos: V3(x, y, z), halfOut, extinguished: false }));
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xff8c28, toneMapped: false });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xfff0b0, toneMapped: false });
    this.lampFlameIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.44, 0.24), flameMat, this.lampSpecs.length);
    this.lampCoreIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.28, 0.14), coreMat, this.lampSpecs.length);
    this.lampFlameIM.frustumCulled = false;
    this.lampCoreIM.frustumCulled = false;
    this.lampFlameIM.userData.noBatch = true;
    this.lampCoreIM.userData.noBatch = true;
    this.lampFlameIM.name = 'cxHallLampFlames';
    this.lampCoreIM.name = 'cxHallLampCores';
    this.group.add(this.lampFlameIM, this.lampCoreIM);
    this.updateLampFlames(0);

    // 4c) Phase-3 full-hall thin bright-grey snow floor (y = 0.017m, strictly below contact shadows 0.025m, telegraphs 0.05m & sound rings 0.07m!)
    this.p3SnowFloorMesh = this.buildPhase3SnowFloor(L);
    this.group.add(this.p3SnowFloorMesh);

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
      onShiftStart: host.onFinaleStart ?? host.onShiftStart,
      onShiftEnd: host.onShiftEnd,
      onTriggerBreach: () => this.triggerNorthBreach(true),
      onEnterStandoffStage: () => this.enterFinaleStandoffStage(),
      onSetLightingMix: (w, c) => {
        this.warmLightScale = w;
        this.coldLightScale = c;
      },
      onSetPointLightMul: m => {
        this.pointLightMul = m;
      },
      onFinishWorld: () => this.finalizePhase2World(),
      canTakeEndingC: host.canTakeEndingC,
      promptGatherBlade: host.promptGatherBlade,
      onFinaleComplete: outcome => {
        this.syncCeilingVisibility();
        this.host.onFinaleComplete?.(outcome);
      },
    });

    if (playIntro) {
      this.introActive = true;
      this.introT = 0;
    }
    this.syncCeilingVisibility();
  }

  /** Show overhead timber ceiling & north roof during low intro cam, 66% shift, and Finale standoff (dark framing eave in Ref 1 & Ref 3), hide in top-down combat! */
  private syncCeilingVisibility() {
    const showNorthRoof = (this.introActive || this.shiftActive) && !this.shifted;
    for (const ch of this.collapseChunks) {
      if (ch.isRoof && !ch.fallen) ch.mesh.visible = showNorthRoof;
    }
    const inFlash = this.v3.active && this.v3.branch === 'cut' && this.v3.branchT < 0.10;
    this.introSouthCeiling.visible = (this.introActive || this.shiftActive || (this.v3.active && !this.v3.inFogRise)) && !inFlash;
  }

  /** Hide Phase-2/3 combat floor clutter (26 floor blades, frost slabs, thin snow blanket, breach ruins) as the 0.6s fog swell transitions into Ref 1 ("雪夜留白")! */
  private enterFinaleStandoffStage() {
    this.bladeBodyIM.visible = false;
    this.bladeGlintIM.visible = false;
    this.bladeSparkleIM.visible = false;
    this.breachRuins.visible = false;
    this.frostMesh.visible = false;
    this.ruinMesh.visible = false;
    if (this.p3SnowFloorMesh) this.p3SnowFloorMesh.visible = false;
    this.revealOutdoorWorld(true);
    this.snow.points.visible = true;
    (this.snow.points.material as THREE.PointsMaterial).opacity = 0.88;
    this.syncCeilingVisibility();
  }

  get finaleActive(): boolean { return this.v3.active; }

  /** Trigger Finale "静" right when Cui Xuan's HP reaches 0 (keeps Phase-3 snow-fog continuous, replaces old throat-scene & 3 ending cards!). */
  startFinale() {
    if (this.v3.active) return;
    if (this.shiftActive) this.finalizePhase2World();
    if (!this.p3Active) this.enterPhase3SnowFog(true);
    this.introActive = false;
    this.v3.start();
    this.syncCeilingVisibility();
  }

  skipFinale() {
    if (!this.v3.active) return;
    this.v3.skip();
  }

  freezeFinaleAt(t: number | null) {
    if (t !== null && !this.v3.active) {
      this.startFinale();
    }
    this.v3.freezeAt(t);
    this.syncCeilingVisibility();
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
    // 26b compressed 3.60s blade-drop cascade: rattle -> detach & arc down -> impact pause -> damped blade tremble!
    // Wave 1 (6 outer side-wall blades: rattle 0.22..0.47s, launch 0.56..0.96s, land 0.94..1.34s)
    [0, 8, 1, 9, 5, 14].forEach((mIdx, k) => schedule.set(mIdx, { rattleT: 0.22 + k * 0.05, launchT: 0.56 + k * 0.08, flightDur: 0.38 }));
    // Wave 2 (10 mid/inner side-wall blades: rattle 0.52..0.97s, launch 0.92..1.55s, land 1.30..1.93s)
    [2, 10, 4, 11, 12, 13, 6, 3, 7, 15].forEach((mIdx, k) => schedule.set(mIdx, { rattleT: 0.52 + k * 0.05, launchT: 0.92 + k * 0.07, flightDur: 0.38 }));
    // Wave 3 (ALL 10 North Wall blades detach top-to-bottom row-by-row right as the North Wall shatters at 1.35s, land 1.72..2.32s)
    const northRows: ReadonlyArray<readonly [number, number, number]> = [
      // [leftMount, rightMount, baseLaunchT]
      [20, 25, 1.32], // Top tier (y = 4.92)
      [19, 24, 1.46], // 4th tier (y = 3.86)
      [18, 23, 1.60], // 3rd tier (y = 2.80)
      [17, 22, 1.74], // 2nd tier (y = 1.74)
      [16, 21, 1.88], // Bottom tier (y = 0.68)
    ];
    for (let r = 0; r < northRows.length; r++) {
      const [mL, mR, baseT] = northRows[r];
      schedule.set(mL, { rattleT: 0.94 + r * 0.11, launchT: baseT, flightDur: 0.38 });
      schedule.set(mR, { rattleT: 0.99 + r * 0.11, launchT: baseT + 0.06, flightDur: 0.38 });
    }

    const slots: BladeSlot[] = [];
    for (let i = 0; i < 26; i++) {
      const m = wallMounts[i];
      const tgt = targets[targetForMount[i]];
      const sc = schedule.get(i) ?? { rattleT: 0.3, launchT: 1.0, flightDur: 0.38 };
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
        arcH: 0.72 + (i % 3) * 0.28,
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

  get active(): boolean { return this.introActive || this.shiftActive || this.v3.active; }
  get locksInput(): boolean { return this.shiftActive || this.v3.active; }

  skipIntro() {
    if (!this.introActive) return;
    this.introActive = false;
    this.syncCeilingVisibility();
  }

  setQteMode(mode: SetpieceQteMode) {
    this.v3.setQteMode(mode);
  }

  /** Build full-hall thin bright-grey snow blanket for Phase-3 top-down combat (1 draw call, orthogonal stepped bands, strictly below shadows/telegraphs/sound rings!). */
  private buildPhase3SnowFloor(L: Layout): THREE.Mesh {
    const boxes: BoxDef[] = [];
    const x0 = L.westWallX + 0.06, x1 = L.eastWallX - 0.06;
    const z0 = L.northWallZ + 0.06, z1 = L.southZ + 1.8;
    // Alternating broad orthogonal snow-dusted floorboard bands (balanced mid-bright cool grey so dark Liu Bai, pale Cui Xuan, red telegraphs & bright rings all pop!)
    let alt = 0;
    for (let px = x0; px < x1 - 0.05; px += 1.6) {
      const px1 = Math.min(x1, px + 1.6);
      const col = (alt++ % 2 === 0) ? 0x7a8696 : 0x707c8c;
      boxes.push({ x0: px, y0: 0.002, z0, x1: px1, y1: 0.017, z1, col, topCol: col });
    }
    // Subtle orthogonal central runner & dais border outlines peeking faintly beneath thin snow (gives spatial grounding without clutter!)
    boxes.push(
      { x0: L.cx - 2.42, y0: 0.003, z0, x1: L.cx - 2.18, y1: 0.019, z1, col: 0x5c6676, topCol: 0x5c6676 },
      { x0: L.cx + 2.18, y0: 0.003, z0, x1: L.cx + 2.42, y1: 0.019, z1, col: 0x5c6676, topCol: 0x5c6676 },
      { x0: L.bossX - 4.0, y0: 0.003, z0: L.bossZ - 3.0, x1: L.bossX + 4.0, y1: 0.019, z1: L.bossZ - 2.75, col: 0x5c6676, topCol: 0x5c6676 },
      { x0: L.bossX - 4.0, y0: 0.003, z0: L.bossZ + 2.75, x1: L.bossX + 4.0, y1: 0.019, z1: L.bossZ + 3.0, col: 0x5c6676, topCol: 0x5c6676 },
    );
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const m = new THREE.Mesh(packVoxelBoxes(boxes, false), mat);
    m.visible = false;
    m.renderOrder = 1;
    m.userData.noBatch = true;
    m.name = 'cxHallPhase3SnowFloor';
    return m;
  }

  private capturePhase3BaseMood() {
    if (this.p3MoodCaptured) return;
    this.p3MoodCaptured = true;
    const st = currentStage();
    const md = st?.def.mood;
    if (md) {
      this.p3BaseMood = { ...md, sky: true };
      this.p3TargetMood = {
        ...md,
        sky: true,
        hemiI: 0.5,
        moonI: 2.0,
        keyI: 0.0,
        fog: 0x9aa4b4,
        bg: 0x9aa4b4,
        fogD: 0.034,
        moonPos: [-2, 6, -18],
        skyHor: 0x9aa4b4,
        skyMid: 0x6c7890,
        skyTop: 0x34405a,
        exposure: 1.25,
      };
    }
    this.p3BaseSat = GRADE.sat;
    this.p3BaseVig = GRADE.vig;
    this.p3BaseExp = GRADE.exposure;
    this.p3SavedLights.clear();
    worldScene.traverse(o => {
      if (!(o as THREE.Light).isLight) return;
      const lt = o as THREE.Light;
      if ((lt as THREE.PointLight).isPointLight || (lt as THREE.SpotLight).isSpotLight) {
        if (lt.parent?.name === 'cxHallSetpiece') return;
        if (lt.parent?.name === 'cxHallV3Fx') return;
        this.p3SavedLights.set(lt, lt.intensity);
      }
    });
  }

  /** Trigger Phase-3 (33% -> 0) lights-out: extinguish remaining candles in 1.0s & blend into 26a snow-fog mood + thin bright-grey snow floor in 1.5s! */
  enterPhase3SnowFog(instant = false) {
    if (!this.shifted) {
      this.finalizePhase2World();
    }
    if (!this.p3Active) {
      this.capturePhase3BaseMood();
      this.p3Active = true;
      this.p3T = instant ? P3_MOOD_BLEND_DUR : 0;
      this.p3WarmStart = this.warmLightScale;
    } else if (instant) {
      this.p3T = P3_MOOD_BLEND_DUR;
    }
    this.applyPhase3Mood();
  }

  /** Apply Phase-3 snow-fog mood, light dimming, ground snow & moderate combat actor cel override (skipped for cel override when Finale takes control). */
  private applyPhase3Mood() {
    if (!this.p3Active) return;
    const candleU = smooth(this.p3T / P3_CANDLE_OUT_DUR);
    const moodK = smooth(this.p3T / P3_MOOD_BLEND_DUR);

    // 1) Extinguish remaining warm candles over 1.0s
    this.warmLightScale = this.p3WarmStart * (1 - candleU);
    this.lampDimMul = Math.max(0, 1 - candleU);
    if (candleU >= 0.88) {
      for (const sp of this.lampSpecs) {
        if (!sp.extinguished) {
          sp.extinguished = true;
          fxChips(sp.pos.clone().add(V3(0, 0.25, 0)), [0x6e6a74, 0xd8e2ee], 4, { speed: 1.2, up: 1.5, size: 0.05 });
        }
      }
    }

    // 2) Blend into 26a snow-fog mood over 1.5s (stays active continuously into Finale!)
    if (!this.v3.active) {
      if (this.p3BaseMood && this.p3TargetMood) {
        applyMood(this.p3BaseMood, this.p3TargetMood, moodK);
      }
      const hemiMul = 1.0 + (0.5 - 1.0) * moodK;
      worldScene.traverse(o => {
        if ((o as THREE.HemisphereLight).isHemisphereLight) {
          (o as THREE.HemisphereLight).intensity *= hemiMul;
        }
      });
      const ptMul = 1.0 + (0.2 - 1.0) * moodK;
      this.pointLightMul = ptMul;
      for (const [lt, origI] of this.p3SavedLights) {
        lt.intensity = origI * ptMul;
      }
      GRADE.sat = this.p3BaseSat + (0.3 - this.p3BaseSat) * moodK;
      GRADE.vig = this.p3BaseVig + (0.4 - this.p3BaseVig) * moodK;
      GRADE.exposure = this.p3BaseExp + (1.25 - this.p3BaseExp) * moodK;

      // Moderate combat cel override so Liu Bai, Cui Xuan reveal, red warnings & footstep rings stay crisp in 35° top-down view!
      if (moodK > 0.001) {
        setActorCelOverride({
          tint: P3_COMBAT_CEL.tint,
          dir: P3_COMBAT_CEL.dir,
          shadow: P3_COMBAT_CEL.shadow,
          weight: moodK,
        });
      }

      // Thin bright-grey snow floor fades in cleanly over 1.5s while Phase-2 frost planks fade out
      if (this.p3SnowFloorMesh) {
        this.p3SnowFloorMesh.visible = moodK > 0.01;
        (this.p3SnowFloorMesh.material as THREE.MeshBasicMaterial).opacity = 0.90 * moodK;
      }
      const fMat = this.frostMesh.material as THREE.MeshBasicMaterial;
      fMat.opacity = Math.max(0, 1 - moodK);
      this.frostMesh.visible = moodK < 0.98;
    }
  }

  private restorePhase3Mood() {
    if (!this.p3Active && !this.p3MoodCaptured) return;
    setActorCelOverride(null);
    this.pointLightMul = 1.0;
    for (const [lt, origI] of this.p3SavedLights) {
      lt.intensity = origI;
    }
    this.p3SavedLights.clear();
    if (this.p3BaseMood) {
      applyMood(this.p3BaseMood);
    }
    GRADE.sat = this.p3BaseSat;
    GRADE.vig = this.p3BaseVig;
    GRADE.exposure = this.p3BaseExp;
    this.p3Active = false;
    this.p3MoodCaptured = false;
  }

  private updateLampFlames(t: number) {
    if (!this.lampFlameIM || !this.lampCoreIM) return;
    const hideAll = this.lampDimMul <= 0.01;
    let anyLit = false;
    for (let i = 0; i < this.lampSpecs.length; i++) {
      const sp = this.lampSpecs[i];
      const lit = !hideAll && !sp.extinguished;
      if (!lit) {
        this.tmpMat.makeScale(0, 0, 0);
        this.lampFlameIM.setMatrixAt(i, this.tmpMat);
        this.lampCoreIM.setMatrixAt(i, this.tmpMat);
        continue;
      }
      anyLit = true;
      const flick = (0.90 + 0.12 * Math.sin(t * 11 + i * 1.7)) * this.lampDimMul;
      const sway = 0.14 + 0.06 * Math.sin(t * 9.5 + i * 2.1);
      this.tmpQuat.setFromEuler(new THREE.Euler(0, 0, sway));
      this.tmpPos.set(sp.pos.x, sp.pos.y + 0.20 * this.lampDimMul, sp.pos.z);
      this.tmpScale.set(this.lampDimMul, flick, this.lampDimMul);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.lampFlameIM.setMatrixAt(i, this.tmpMat);

      this.tmpPos.set(sp.pos.x, sp.pos.y + 0.16 * this.lampDimMul, sp.pos.z);
      this.tmpScale.set(this.lampDimMul, (0.92 + 0.08 * Math.cos(t * 13 + i)) * this.lampDimMul, this.lampDimMul);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.lampCoreIM.setMatrixAt(i, this.tmpMat);
    }
    this.tmpScale.set(1, 1, 1);
    this.lampFlameIM.visible = anyLit;
    this.lampCoreIM.visible = anyLit;
    if (anyLit) {
      this.lampFlameIM.instanceMatrix.needsUpdate = true;
      this.lampCoreIM.instanceMatrix.needsUpdate = true;
    }
  }

  private resetBossArmBones(a: BattleActor | null | undefined) {
    if (!a) return;
    const b = a.bones;
    for (const k of ['shL', 'armL', 'foreL', 'handL', 'shR', 'armR', 'foreR', 'handR'] as const) {
      const bn = b[k];
      if (bn?.rest) bn.position.copy(bn.rest.p);
    }
  }

  /** Relocate any blade drop target that conflicts with Hero, Cui Xuan, or any live escort (>= 1.65m clearance, never traps anyone!). */
  private ensureSafeBladeTargets() {
    const L = this.L;
    const g = this.host.grid;
    const actors: THREE.Vector3[] = [];
    const hp = this.host.heroPos();
    if (hp) actors.push(hp.clone());
    const foeList = this.host.allFoePositions?.();
    if (foeList && foeList.length > 0) {
      for (const p of foeList) actors.push(p.clone());
    } else {
      const bp = this.host.bossPos();
      if (bp) actors.push(bp.clone());
    }

    const xMin = L.westWallX + 1.35;
    const xMax = L.eastWallX - 1.35;
    const zMin = L.northWallZ + 1.45;
    const zMax = L.southZ - 1.45;

    const isSpotClear = (cx: number, cz: number, skipIdx: number): boolean => {
      if (cx < xMin || cx > xMax || cz < zMin || cz > zMax) return false;
      if (g.at(cx, cz) !== FLOOR) return false;
      for (const a of actors) {
        if (Math.hypot(cx - a.x, cz - a.z) < P2_BLADE_MIN_CLEAR) return false;
      }
      for (let j = 0; j < this.blades.length; j++) {
        if (j === skipIdx) continue;
        const ob = this.blades[j].floorPos;
        if (Math.hypot(cx - ob.x, cz - ob.z) < 0.88) return false;
      }
      for (const d of this.debrisCovers) {
        if (Math.abs(cx - d.x) < d.hx + 0.72 && Math.abs(cz - d.z) < d.hz + 0.72) return false;
      }
      return true;
    };

    for (let i = 0; i < this.blades.length; i++) {
      const b = this.blades[i];
      const tooClose = actors.some(a => Math.hypot(b.floorPos.x - a.x, b.floorPos.z - a.z) < P2_BLADE_MIN_CLEAR);
      if (!tooClose) continue;
      // Search deterministic expanding orthogonal rings for nearest valid safe floor slot
      let bestX = b.floorPos.x, bestZ = b.floorPos.z, bestDist = Infinity;
      for (let ring = 1; ring <= 8; ring++) {
        const step = ring * 0.95;
        for (let gx = -ring; gx <= ring; gx++) {
          for (let gz = -ring; gz <= ring; gz++) {
            if (Math.abs(gx) !== ring && Math.abs(gz) !== ring) continue;
            const cx = b.floorPos.x + gx * 0.95;
            const cz = b.floorPos.z + gz * 0.95;
            if (!isSpotClear(cx, cz, i)) continue;
            const dist = Math.hypot(cx - b.floorPos.x, cz - b.floorPos.z);
            if (dist < bestDist) {
              bestDist = dist;
              bestX = cx;
              bestZ = cz;
            }
          }
        }
        if (bestDist < Infinity && step > 0) break;
      }
      if (bestDist < Infinity) {
        b.floorPos.set(bestX, -1.25, bestZ);
      }
    }

    // Measure minimum blade-to-actor distance across all 26 targets for gates.json telemetry
    let minD = 99;
    for (const b of this.blades) {
      for (const a of actors) {
        const d = Math.hypot(b.floorPos.x - a.x, b.floorPos.z - a.z);
        if (d < minD) minD = d;
      }
    }
    this.p2MinBladeDistM = +minD.toFixed(3);
  }

  qteHudState(): SetpieceQteHudState | null {
    return this.v3.active ? this.v3.qteHudState() : null;
  }

  renderQteOverlay(anchors: Record<'attack' | 'dash' | 'jump' | 'special' | 'ult', { x: number; y: number; size: number }>) {
    if (this.v3.active) this.v3.renderQteOverlay(anchors);
  }

  consumeCameraCut(): boolean {
    return this.v3.active ? this.v3.consumeCameraCut() : false;
  }

  freezeShiftAt(t: number | null) {
    if (this.v3.active) {
      this.v3.freezeAt(t);
      return;
    }
    if (t !== null && !this.shiftActive && !this.shifted) {
      this.startShift();
    }
    this.p2CamFreezeT = t;
    if (t !== null && this.shiftActive) {
      this.shiftT = Math.max(0, Math.min(this.shiftDur - 0.02, t));
      this.syncPhase2ShiftAt(this.shiftT, 1 / 60, true);
    }
  }

  /** Trigger Cui Xuan's 66% Phase-2 transition (3.60s non-interactive blade-drop + north wall breach + half candles out). */
  startShift(repeat = false) {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.shiftActive = true;
    this.shiftT = 0;
    if (repeat) {
      // Build the second-phase arena around the fighters' live positions.
      // Keep combat cleanup and collision checks, skip the staged drawing pose.
      this.host.onShiftStart?.();
      this.ensureSafeBladeTargets();
      this.finalizePhase2World();
      return;
    }
    this.p2CamFreezeT = null;
    this.collapseTriggered = false;
    this.breachOpened = false;
    this.p2LastImpactSfxT = -10;
    this.p2LastRattleSfxT = -10;
    this.p2MinTorsoDistM = 99;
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
      ch.mesh.position.copy(ch.basePos);
      ch.mesh.rotation.set(0, 0, 0);
    }
    for (const b of this.blades) {
      b.landed = false;
      b.warnShown = false;
    }
    for (const sp of this.lampSpecs) sp.extinguished = false;
    this.snow.points.visible = false;
    this.warmLightScale = 1.0;
    this.coldLightScale = 0.0;
    this.pointLightMul = 1.0;
    this.lampDimMul = 1.0;
    this.host.onShiftStart?.();
    this.host.setHeroInv(6.0);

    // Keep Cui Xuan at safe >= 2.8m from Hero if 66% triggered at point-blank range, then ensure all 26 blade drop targets avoid every fighter!
    const hp = this.host.heroPos();
    const bp = this.host.bossPos();
    if (bp) {
      const dx = bp.x - hp.x, dz = bp.z - hp.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 2.85) {
        const nx = dist > 0.05 ? dx / dist : 0;
        const nz = dist > 0.05 ? dz / dist : -1;
        const tx = Math.max(this.L.westWallX + 1.8, Math.min(this.L.eastWallX - 1.8, hp.x + nx * 3.1));
        const tz = Math.max(this.L.northWallZ + 2.2, Math.min(this.L.southZ - 2.2, hp.z + nz * 3.1));
        this.p2BossPos.set(tx, 0, tz);
      } else {
        this.p2BossPos.copy(bp).setY(0);
      }
      this.p2BossYaw = Math.atan2(hp.x - this.p2BossPos.x, hp.z - this.p2BossPos.z);
      this.host.setBossPos?.(this.p2BossPos.x, 0, this.p2BossPos.z, this.p2BossYaw);
    }
    this.ensureSafeBladeTargets();

    const ba = this.host.bossActor?.();
    if (ba) {
      this.resetBossArmBones(ba);
      this.p2BossCtrl.reset();
      if (ba.bones.fan) ba.bones.fan.visible = false;
      if (ba.bones.blade) ba.bones.blade.visible = true;
      fxFlare(ba.weapon(), 0xeef6ff, 1.3, 0.35);
    }
    cue('draw', 1.0);
    cue('bladeChorus', 0.90);
    shake(0.24 * TUNE.shake);

    this.syncCeilingVisibility();
    this.syncPhase2ShiftAt(0, 1 / 60, true);
  }

  private triggerNorthBreach(skipMood = false) {
    if (this.collapseTriggered) return;
    this.collapseTriggered = true;
    this.breachTriggerT = this.shiftT;
    this.breachOpened = true;
    this.revealOutdoorWorld(skipMood);
  }

  private finalizePhase2World() {
    this.clearAllWarnings();
    this.bladeBodyIM.visible = true;
    this.bladeGlintIM.visible = true;
    this.bladeSparkleIM.visible = true;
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
    // Half of the warm hall candles remain extinguished after the north wall collapses
    for (const sp of this.lampSpecs) sp.extinguished = sp.halfOut;
    this.warmLightScale = 0.50;
    this.coldLightScale = 1.0;
    this.pointLightMul = 1.0;
    for (const l of this.coldLights) l.intensity = 8.5;
    this.registerBladeSolids();
    this.p2BossCtrl.reset();
    const ba = this.host.bossActor?.();
    if (ba) {
      ba.body.position.set(0, 0, 0);
      ba.body.rotation.set(0, 0, 0);
      if (ba.bones.fan) ba.bones.fan.visible = false;
      if (ba.bones.blade) ba.bones.blade.visible = true;
      this.resetBossArmBones(ba);
    }
    this.shiftActive = false;
    this.shifted = true;
    this.p2CamFreezeT = null;
    this.syncCeilingVisibility();
    this.lastGlintStep = -1;
    this.updateSteppedGlint(Math.floor(this.animT * 12));
    this.updateLampFlames(this.animT);
    this.ensureHeroSafe();
    this.host.ensureFoesSafe();
    this.host.onShiftEnd?.();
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

  /** Skip the Phase-2 66% shift cleanly: instantly impale all 26 blades, collapse north wall & roof, reveal snowy Xudu breach! */
  skipShift() {
    if (this.v3.active) {
      this.v3.skip();
      return;
    }
    if (!this.shiftActive) return;
    this.finalizePhase2World();
  }

  /** Animate the 3.60s 66% transition: Cui draws & gazes up, 26 blades rattle -> drop -> impact pause -> tremble, north wall shatters, snow floods in, half candles extinguish! */
  private syncPhase2ShiftAt(t: number, dt: number, instant: boolean) {
    // 1) Cui Xuan draws Wen's blade & lifts head (forward kinematic, ZERO arm IK!)
    const ba = this.host.bossActor?.();
    const ha = this.host.heroActor?.();
    if (ba) {
      this.host.setBossPos?.(this.p2BossPos.x, 0, this.p2BossPos.z, this.p2BossYaw);
      ba.body.scale.set(1, 1, 1);
      ba.off.set(0, 0, 0);
      ba.home.copy(this.p2BossPos);
      ba.root.position.copy(this.p2BossPos);
      this.resetBossArmBones(ba);
      if (ba.bones.fan) ba.bones.fan.visible = false;
      if (ba.bones.blade) ba.bones.blade.visible = true;
      const poseU = Math.min(1, Math.max(0, t / 2.65));
      sampleCineTrack(ba, CUI_P2_DRAW_TRACK, poseU, this.p2BossWork);
      this.p2BossWork.yaw = this.p2BossYaw;
      applyBreathOverlay(this.p2BossWork, t, { period: 3.6, amp: 0.35, sway: 0 });
      this.p2BossCtrl.apply(ba, 'cui_p2_draw', this.p2BossWork, t, {
        blendDur: instant ? 0 : 0.08,
        instant,
        clothEnv: { wind: V3(-0.7, 0.05, t >= P2_BREACH_T ? 1.8 : 0.4), updraft: 0.05, gustAmp: 0.25 },
      });
      ba.yaw = this.p2BossYaw;
      ba.root.rotation.y = this.p2BossYaw;
      this.resetBossArmBones(ba);
    }
    if (ha && ba) {
      ha.root.updateMatrixWorld(true);
      ba.root.updateMatrixWorld(true);
      const hc = new THREE.Vector3(), bc = new THREE.Vector3();
      (ha.bones.chest ?? ha.body).getWorldPosition(hc);
      (ba.bones.chest ?? ba.body).getWorldPosition(bc);
      const d = hc.distanceTo(bc);
      if (d < this.p2MinTorsoDistM) this.p2MinTorsoDistM = +d.toFixed(3);
    }

    // 2) All 26 giant Wen Clan blades: rattle on wall -> arc & plunge -> impact spark & pause -> damped blade tremble!
    this.bladeBodyIM.visible = true;
    this.bladeGlintIM.visible = true;
    this.bladeSparkleIM.visible = true;
    for (let i = 0; i < this.blades.length; i++) {
      const b = this.blades[i];
      const landT = b.launchT + b.flightDur;
      if (t < b.rattleT) {
        if (instant) b.landed = false;
        this.setBladeInstance(i, b.wallPos, b.wallQuat);
      } else if (t < b.launchT) {
        // Wall rattle: rapid metallic shudder before detaching
        if (instant) b.landed = false;
        const rU = (t - b.rattleT) / Math.max(0.05, b.launchT - b.rattleT);
        const amp = (0.018 + 0.036 * rU);
        const jx = Math.sin(t * 78 + i * 2.3) * amp;
        const jy = Math.cos(t * 68 + i * 1.7) * amp * 0.7;
        const jz = Math.sin(t * 84 + i * 3.1) * amp * 0.6;
        this.tmpPos.set(b.wallPos.x + jx, b.wallPos.y + jy, b.wallPos.z + jz);
        this.tmpSpin.setFromEuler(new THREE.Euler(Math.sin(t * 70 + i) * 0.055 * rU, 0, Math.cos(t * 64 + i) * 0.065 * rU));
        this.tmpQuat.copy(b.wallQuat).multiply(this.tmpSpin);
        this.setBladeInstance(i, this.tmpPos, this.tmpQuat);
        if (!instant && t - this.p2LastRattleSfxT > 0.24) {
          this.p2LastRattleSfxT = t;
          cue('bladeRing', 0.34);
        }
      } else if (t < landT) {
        // Detach & arc down toward floor impale point
        if (instant) b.landed = false;
        const u = Math.min(1, (t - b.launchT) / Math.max(0.05, b.flightDur));
        const easePos = u * u * (2.2 - 1.2 * u); // crisp gravity acceleration into floor impact!
        this.tmpPos.lerpVectors(b.wallPos, b.floorPos, Math.min(1, easePos));
        this.tmpPos.y += Math.sin(u * Math.PI) * b.arcH;
        this.tmpQuat.copy(b.wallQuat).slerp(b.floorQuat, smooth(u));
        this.setBladeInstance(i, this.tmpPos, this.tmpQuat);
      } else {
        // Landed: crisp impact pause + damped blade-shaft tremble!
        const age = t - landT;
        if (!b.landed) {
          b.landed = true;
          if (!instant) {
            const hitP = V3(b.floorPos.x, 0.14, b.floorPos.z);
            fxSparks(hitP, STEEL_SPARKS, 7, 3.8, { life: 0.30 });
            fxRing(V3(b.floorPos.x, 0.06, b.floorPos.z), 0xc8def4, 0.95, { life: 0.28 } as never);
            if (t - this.p2LastImpactSfxT > 0.11) {
              this.p2LastImpactSfxT = t;
              cue('wallSlam', 0.42);
              cue('bladeRing', 0.46);
              shake(0.11 * TUNE.shake);
            }
          }
        }
        if (age < 0.42) {
          // Brief 0.04s impact settle pause, then crisp damped steel shiver around planted base!
          const vibT = Math.max(0, age - 0.035);
          const shiver = vibT > 0 ? Math.exp(-vibT * 8.2) * Math.sin(vibT * 52) * 0.085 : 0;
          const sink = age < 0.04 ? -0.05 * (1 - age / 0.04) : 0;
          this.tmpPos.set(b.floorPos.x, b.floorPos.y + sink, b.floorPos.z);
          this.tmpSpin.setFromEuler(new THREE.Euler(shiver * b.spinDir, 0, shiver * 0.55));
          this.tmpQuat.copy(b.floorQuat).multiply(this.tmpSpin);
          this.setBladeInstance(i, this.tmpPos, this.tmpQuat);
        } else {
          this.setBladeInstance(i, b.floorPos, b.floorQuat);
        }
      }
    }
    this.bladeBodyIM.instanceMatrix.needsUpdate = true;
    this.bladeGlintIM.instanceMatrix.needsUpdate = true;

    // 3) North Wall collapse + roof clear + snowy Xudu reveal + frost sweep + half candles out!
    const breached = t >= P2_BREACH_T;
    if (breached && !this.collapseTriggered) {
      this.triggerNorthBreach(false);
      if (!instant) {
        cue('wallBreak', 0.92);
        cue('snowWind', 0.88);
        shake(0.42 * TUNE.shake);
      }
    }
    const breachAge = Math.max(0, t - P2_BREACH_T);
    for (let ci = 0; ci < this.collapseChunks.length; ci++) {
      const ch = this.collapseChunks[ci];
      if (!breached) {
        ch.fallen = false;
        ch.mesh.visible = !ch.isRoof || this.shiftActive;
        if (!ch.isRoof && t >= P2_BREACH_T - 0.30) {
          const trem = 0.055 * smooth((t - (P2_BREACH_T - 0.30)) / 0.30);
          ch.mesh.position.set(
            ch.basePos.x + Math.sin(t * 62 + ci * 2.1) * trem,
            ch.basePos.y + Math.cos(t * 54 + ci * 1.7) * trem * 0.5,
            ch.basePos.z + Math.abs(Math.sin(t * 66 + ci * 3.3)) * trem,
          );
          ch.mesh.rotation.set(trem * 0.35, 0, 0);
        } else {
          ch.mesh.position.copy(ch.basePos);
          ch.mesh.rotation.set(0, 0, 0);
        }
      } else if (ch.isRoof) {
        const u = Math.min(1, breachAge / Math.max(0.15, ch.hideAfter));
        ch.mesh.visible = u < 1;
        ch.fallen = u >= 1;
        if (ch.mesh.visible) {
          ch.mesh.position.set(
            ch.basePos.x + ch.vel.x * breachAge,
            ch.basePos.y + ch.vel.y * breachAge - 0.5 * ch.gravity * breachAge * breachAge,
            ch.basePos.z + ch.vel.z * breachAge,
          );
          ch.mesh.rotation.set(ch.rotVel.x * breachAge, 0, ch.rotVel.z * breachAge);
        }
      } else {
        // Wall masonry blocks crumble swiftly over 1.05s, then clear cleanly so breachRuins + snowy Xudu skyline read unobstructed
        const localT = breachAge - ch.delay * 0.45;
        if (localT <= 0) {
          ch.mesh.visible = true;
          ch.mesh.position.copy(ch.basePos);
          ch.mesh.rotation.set(0, 0, 0);
        } else if (localT < 0.92) {
          ch.mesh.visible = true;
          const py = Math.max(ch.restY, ch.basePos.y + ch.vel.y * localT - 0.5 * ch.gravity * localT * localT);
          const pz = Math.min(ch.maxZ, ch.basePos.z + ch.vel.z * localT * 0.65);
          const px = ch.basePos.x + ch.vel.x * localT * 0.55;
          ch.mesh.position.set(px, py, pz);
          const rotU = Math.min(1, localT / 0.55);
          ch.mesh.rotation.set(ch.finalRotX * rotU, ch.finalRotY * rotU, ch.finalRotZ * rotU);
          if (!ch.impactFired && py <= ch.restY + 0.05 && !instant) {
            ch.impactFired = true;
            if (ci % 4 === 0) fxChips(V3(px, 0.2, pz), TIMBER_CHIPS, 6, { speed: 2.8, up: 2.2, size: 0.12 });
          }
        } else {
          ch.fallen = true;
          ch.mesh.visible = false;
        }
      }
    }

    // Voxel collapse dust cubes erupt along threshold during breach (1.35..2.50s)
    const showDust = breached && breachAge < 1.20;
    this.voxelDust.mesh.visible = showDust;
    if (showDust) {
      const cubes = this.voxelDust.cubes;
      for (let i = 0; i < cubes.length; i++) {
        const c = cubes[i];
        const age = breachAge - c.delay * 0.42;
        if (age <= 0 || age >= c.life) {
          this.tmpMat.makeScale(0, 0, 0);
        } else {
          const u = age / c.life;
          const sc = c.size * (u < 0.25 ? u / 0.25 : 1 - (u - 0.25) / 0.75);
          this.tmpPos.set(
            c.basePos.x + c.vel.x * age,
            Math.max(0.08, c.basePos.y + c.vel.y * age - 2.6 * age * age),
            c.basePos.z + c.vel.z * age,
          );
          this.tmpQuat.setFromEuler(new THREE.Euler(c.rotVel.x * age, c.rotVel.y * age, c.rotVel.z * age));
          this.tmpScale.setScalar(Math.max(0.01, sc));
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        }
        this.voxelDust.mesh.setMatrixAt(i, this.tmpMat);
      }
      this.tmpScale.set(1, 1, 1);
      this.voxelDust.mesh.instanceMatrix.needsUpdate = true;
    }

    // Frost, ruins & snow flood southward as north wall opens!
    this.breachRuins.visible = breached;
    this.ruinMesh.visible = breached && breachAge > 0.22;
    this.frostMesh.visible = breached;
    if (breached) {
      const frostU = smooth(breachAge / 1.05);
      this.frostMesh.scale.set(1, 1, 0.02 + 0.98 * frostU);
      this.snow.points.visible = true;
      (this.snow.points.material as THREE.PointsMaterial).opacity = 0.88 * smooth(breachAge / 0.55);
      const lightU = smooth(breachAge / 0.80);
      this.warmLightScale = 1.0 - 0.50 * lightU; // extinguish half the hall warmth!
      this.coldLightScale = lightU;
      for (const sp of this.lampSpecs) {
        if (sp.halfOut && breachAge >= 0.22 && !sp.extinguished) {
          sp.extinguished = true;
          if (!instant) fxChips(sp.pos.clone().add(V3(0, 0.25, 0)), [0x6e6a74, 0xffaa44], 5, { speed: 1.4, up: 1.6, size: 0.06 });
        }
      }
    } else {
      this.warmLightScale = 1.0;
      this.coldLightScale = 0.0;
      this.snow.points.visible = false;
    }

    // Hide south coffered ceiling before camera lifts smoothly back to top-down combat framing!
    this.introSouthCeiling.visible = this.shiftActive && t < P2_CAM_RETURN_T;
    void dt;
  }

  update(dt: number, skipPressed: boolean, qteSnap?: SetpieceQteInputSnap) {
    this.animT += dt;

    // 12-fps stepped voxel candlelight highlight marching along every blade edge!
    this.updateSteppedGlint(Math.floor(this.animT * 12));
    this.updateLampFlames(this.animT);

    // Warm candlelight flicker on southern hall walls + dynamic cold split lighting
    const flick = 0.90 + 0.10 * Math.sin(this.animT * 7.8) * Math.cos(this.animT * 3.7);
    const pm = this.pointLightMul;
    const ws = this.warmLightScale * pm;
    this.warmLights[0].intensity = 4.6 * flick * ws;
    this.warmLights[1].intensity = 4.6 * (0.92 + 0.08 * Math.cos(this.animT * 8.6)) * ws;
    for (const l of this.coldLights) l.intensity = 8.5 * this.coldLightScale * pm;

    // Animate chunky oblique snowfall strictly inside the NORTHERN half in Phase 2 (and across ENTIRE hall in Phase 3 / breach / Finale!)
    if (this.snow.points.visible) {
      const pos = this.snow.pos, spd = this.snow.speeds, L = this.L;
      const fullHallSnow = this.shiftActive || this.p3Active || this.v3.active;
      const snowLimitZ = fullHallSnow ? L.southZ + 2.0 : L.northWallZ + 14.5;
      for (let i = 0; i < this.snow.count; i++) {
        const o = i * 3;
        pos[o + 0] += (spd[o + 0] + Math.sin(this.animT * 1.4 + i) * 0.35) * dt;
        pos[o + 1] += spd[o + 1] * dt;
        pos[o + 2] += spd[o + 2] * dt;
        if (pos[o + 1] < 0.08 || pos[o + 2] > snowLimitZ || pos[o + 0] > L.eastWallX + 1.0) {
          pos[o + 0] = L.cx - 17.0 + Math.random() * 32.0;
          pos[o + 1] = 5.5 + Math.random() * 3.6;
          pos[o + 2] = L.northWallZ - 3.2 + Math.random() * (fullHallSnow ? 22.0 : 9.8);
        }
      }
      (this.snow.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }

    // 0b) Phase-3 (33% -> 0) snow-fog mood & candle extinguish progression (stays active seamlessly into Finale!)
    if (this.p3Active && !this.v3.active) {
      if (this.p3T < P3_MOOD_BLEND_DUR + 0.05) {
        this.p3T += Math.min(0.05, dt);
        this.applyPhase3Mood();
      }
    }

    // 1) Entry intro camera reveal (~2.65s, skippable after 0.25s)
    if (this.introActive) {
      this.introT += dt;
      if ((skipPressed && this.introT > 0.25) || this.introT >= this.introDur) {
        this.introActive = false;
        this.syncCeilingVisibility();
      }
    }

    // 2) Phase-2 66% shift (3.60s non-interactive blade-drop & north wall breach)
    if (this.shiftActive) {
      this.host.setHeroInv(4.0);
      if (this.p2CamFreezeT !== null) {
        this.syncPhase2ShiftAt(this.p2CamFreezeT, dt, true);
      } else {
        this.shiftT += Math.min(0.05, dt);
        this.syncPhase2ShiftAt(this.shiftT, dt, false);
        if (this.shiftT >= this.shiftDur) {
          this.finalizePhase2World();
          return;
        }
      }
    }

    // 3) Finale "静" (Cui Xuan HP = 0 -> hold-choice standoff -> A / B / C ending handoff!)
    if (this.v3.active) {
      this.v3.update(dt, qteSnap);
      this.syncCeilingVisibility();
      const inFlash = this.v3.active && this.v3.branch === 'cut' && this.v3.branchT < 0.10;
      this.snow.points.visible = (this.v3.active || this.v3.outcome === 'b') && !inFlash;
    }
  }

  /** Keep gentle snowfall drifting across the breached hall during Ending B's dialogue & walk-out (never alters mood/cel!). */
  tickEndingSnow(dt: number) {
    this.snow.points.visible = true;
    this.animT += dt;
    const pos = this.snow.pos, spd = this.snow.speeds, L = this.L;
    const snowLimitZ = L.southZ + 2.0;
    for (let i = 0; i < this.snow.count; i++) {
      const o = i * 3;
      pos[o + 0] += (spd[o + 0] + Math.sin(this.animT * 1.4 + i) * 0.35) * dt;
      pos[o + 1] += spd[o + 1] * dt;
      pos[o + 2] += spd[o + 2] * dt;
      if (pos[o + 1] < 0.08 || pos[o + 2] > snowLimitZ || pos[o + 0] > L.eastWallX + 1.0) {
        pos[o + 0] = L.cx - 17.0 + Math.random() * 32.0;
        pos[o + 1] = 5.5 + Math.random() * 3.6;
        pos[o + 2] = L.northWallZ - 3.2 + Math.random() * 22.0;
      }
    }
    (this.snow.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  /** Compute blended camera framing during intro reveal or Phase-2 blade-drop & breach collapse; returns null in normal combat. */
  camPose(normal: CxHallCam): CxHallCam | null {
    const L = this.L;
    if (this.introActive) {
      const hp = this.host.heroPos();
      const startBase = V3(hp.x + 2.8, 1.75, hp.z + 6.8);
      const startLook = V3(L.cx - 0.5, 1.55, L.northWallZ + 0.6);

      const upBase = V3(hp.x + 2.6, 2.25, hp.z + 6.2);
      const upLook = V3(L.cx - 0.5, 4.75, L.northWallZ + 0.6);

      const settleBase = V3(hp.x + 2.9, 2.55, hp.z + 6.6);
      const settleLook = V3(L.cx - 0.4, 2.35, L.northWallZ + 0.8);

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
      const t = this.p2CamFreezeT ?? this.shiftT;
      // Low wide dramatic framing: sees Liu Bai in foreground + all 3 blade walls dropping into the hall floor + Cui Xuan + north breach opening to snowy Xudu (ZERO hand/hilt closeups!)
      // The moon rises on the right. Hold her silhouette on the left as the
      // roof peels away. Even at the south rail the dolly cannot cross her.
      const hp = this.host.heroPos();
      const shoulder = Math.max(-1.55, Math.min(1.55, hp.x - L.cx));
      const lowStartBase = V3(L.cx + 1.08 + shoulder, 1.68, Math.max(hp.z + 3.15, L.southZ + .74));
      const lowStartLook = V3(L.cx, 2.02, L.northWallZ + 5.4);
      const lowEndBase = V3(L.cx + .82 + shoulder, 1.82, Math.max(hp.z + 2.65, L.southZ - .14));
      const lowEndLook = V3(L.cx, 2.42, L.northWallZ + 2.0);
      const driftU = smooth((t - 0.42) / (P2_CAM_RETURN_T - 0.42));
      const lowBase = lowStartBase.clone().lerp(lowEndBase, driftU);
      const lowLook = lowStartLook.clone().lerp(lowEndLook, driftU);
      const lowFov = 56;

      if (t < 0.42) {
        const u = smooth(t / 0.42);
        return {
          base: normal.base.clone().lerp(lowStartBase, u),
          look: normal.look.clone().lerp(lowStartLook, u),
          fov: normal.fov + (lowFov - normal.fov) * u,
        };
      }
      if (t < P2_CAM_RETURN_T) {
        return { base: lowBase, look: lowLook, fov: lowFov };
      }
      const u = smooth((t - P2_CAM_RETURN_T) / (this.shiftDur - P2_CAM_RETURN_T));
      return {
        base: lowEndBase.clone().lerp(normal.base, u),
        look: lowEndLook.clone().lerp(normal.look, u),
        fov: lowFov + (normal.fov - lowFov) * u,
      };
    }

    if (this.v3.active) {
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
        if (breachElapsed <= ch.delay * 0.45) continue;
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
      ...this.v3.telemetry(),
      introActive: this.introActive,
      introT: +this.introT.toFixed(2),
      shiftActive: this.shiftActive,
      shifted: this.shifted,
      shiftT: +this.shiftT.toFixed(2),
      shiftDur: this.shiftDur,
      p3Active: this.p3Active,
      p3T: +this.p3T.toFixed(2),
      bladesLanded: this.blades.filter(b => b.landed).length,
      breachOpened: this.breachOpened,
      p2MinBladeDistM: this.p2MinBladeDistM < 90 ? this.p2MinBladeDistM : null,
      p2MinTorsoDistM: this.p2MinTorsoDistM < 90 ? this.p2MinTorsoDistM : null,
      collapseBlocksInView,
      collapseMinBlockDistToFightersM: collapseMinBlockDistToFightersM < 900 ? +collapseMinBlockDistToFightersM.toFixed(2) : null,
      collapseMaxBlockZ: collapseMaxBlockZ > -900 ? +collapseMaxBlockZ.toFixed(2) : null,
      collapseBlockMinDimM: collapseBlockMinDimM < 900 ? +collapseBlockMinDimM.toFixed(2) : null,
    };
  }

  dispose() {
    this.v3.dispose();
    this.restorePhase3Mood();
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
