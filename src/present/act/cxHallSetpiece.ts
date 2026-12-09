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
import { V3 } from '../engine/world';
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

/** Build 18 tiered chunky masonry North Wall blocks (3 vertical tiers × 6 bays: top cracks & falls first, mid next, base last over ~1.95s!) + 4 roof trusses dropping cleanly backward without a center split beam. */
function buildCollapsibleNorthArchitecture(L: Layout): CollapseChunk[] {
  const chunks: CollapseChunk[] = [];
  const x0 = L.northOpenX0, x1 = L.northOpenX1, nz = L.northWallZ;
  const span = x1 - x0;
  const segCount = 6;
  const segW = span / segCount;

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });

  // 3 masonry tiers: [yBot, yTop, baseDelay, velZBase, rotXBase]
  const tiers: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [0.00, 2.08, 0.72, -2.35, -0.68], // Tier 0 (lower wall & baseboard — collapses LAST)
    [2.08, 4.22, 0.36, -2.85, -0.80], // Tier 1 (mid blade-rack wall — collapses SECOND)
    [4.22, 6.35, 0.00, -3.35, -0.92], // Tier 2 (top cornice & shrine lintel — cracks & collapses FIRST!)
  ];

  // 1) 18 chunky voxel brick/timber North Wall blocks (pivoted at each block's vertical center yMid for weighty tumbling!)
  for (let tierIdx = 0; tierIdx < tiers.length; tierIdx++) {
    const [yBot, yTop, tierDelay, velZBase, rotXBase] = tiers[tierIdx];
    const yMid = (yBot + yTop) * 0.5;
    const ly0 = yBot - yMid;
    const ly1 = yTop - yMid;
    for (let i = 0; i < segCount; i++) {
      const sx0 = x0 + i * segW;
      const sx1 = sx0 + segW + 0.05;
      const cx = (sx0 + sx1) * 0.5;
      const hw = (sx1 - sx0) * 0.5;
      const isBladeBay = i === 1 || i === 4;
      const isShrine = i === 2 || i === 3;
      const boxes: BoxDef[] = [
        // Main chunky masonry/dark-timber wall block with warm-lit fractured top masonry cap so falling blocks read starkly against the night sky!
        { x0: -hw, y0: ly0, z0: -0.46, x1: hw, y1: ly1, z1: 0.22, col: tierIdx === 2 ? 0x3b261d : 0x452d21, topCol: 0x6b4a36 },
        // Horizontal masonry mortar/brick relief ribs so each falling block unmistakably reads as massive stacked brick/timber
        { x0: -hw + 0.08, y0: ly0 + 0.04, z0: -0.50, x1: hw - 0.08, y1: ly0 + 0.26, z1: 0.26, col: 0x2e1f18 },
        { x0: -hw + 0.08, y0: ly1 - 0.24, z0: -0.50, x1: hw - 0.08, y1: ly1 - 0.02, z1: 0.26, col: 0x5c3e2e },
        // Recessed south-facing interior panel (pitch-dark lacquer behind the 2 blade columns so steel pops +2 stops!)
        { x0: -hw + 0.34, y0: Math.max(ly0, 0.48 - yMid), z0: 0.22, x1: hw - 0.34, y1: Math.min(ly1, 5.60 - yMid), z1: 0.34, col: isBladeBay ? 0x160f0d : 0x4d3326 },
        // Bold crimson structural pillars framing every bay cleanly
        { x0: -hw, y0: ly0, z0: 0.18, x1: -hw + 0.36, y1: Math.min(ly1, 5.77 - yMid), z1: 0.54, col: CX.red },
        { x0:  hw - 0.36, y0: ly0, z0: 0.18, x1: hw, y1: Math.min(ly1, 5.77 - yMid), z1: 0.54, col: CX.red },
      ];
      if (tierIdx === 0) {
        // Dark lacquered baseboard
        boxes.push({ x0: -hw, y0: ly0, z0: 0.22, x1: hw, y1: 0.48 - yMid, z1: 0.42, col: 0x241712 });
      }
      if (tierIdx === 2) {
        // Heavy top cornice beam & crimson frieze
        boxes.push(
          { x0: -hw, y0: 5.55 - yMid, z0: -0.50, x1: hw, y1: ly1, z1: 0.54, col: 0x281a14, topCol: 0x221611 },
          { x0: -hw, y0: 5.73 - yMid, z0: 0.32, x1: hw, y1: 6.17 - yMid, z1: 0.58, col: CX.redD },
        );
      }
      // Horizontal dark-lacquered blade-rack pegs mounted on the corresponding masonry tier!
      if (isBladeBay) {
        const tierPegs = tierIdx === 0 ? [0.68, 1.74] : tierIdx === 1 ? [2.80, 3.86] : [4.92];
        for (const py of tierPegs) {
          boxes.push(
            { x0: -1.02, y0: py - 0.18 - yMid, z0: 0.28, x1: -0.82, y1: py + 0.06 - yMid, z1: 0.68, col: CX.ink },
            { x0:  0.82, y0: py - 0.18 - yMid, z0: 0.28, x1:  1.02, y1: py + 0.06 - yMid, z1: 0.68, col: CX.ink },
          );
        }
      }
      // Central grand Cui Clan crimson-and-gold shrine niche (bays 2 & 3)
      if (isShrine) {
        if (tierIdx < 2) {
          boxes.push({ x0: -hw + 0.36, y0: Math.max(ly0, 0.48 - yMid), z0: 0.28, x1: hw - 0.36, y1: ly1, z1: 0.42, col: 0x381513 });
        } else {
          boxes.push(
            { x0: -hw + 0.36, y0: ly0, z0: 0.28, x1: hw - 0.36, y1: 4.55 - yMid, z1: 0.42, col: 0x381513 },
            { x0: -hw + 0.36, y0: 4.50 - yMid, z0: 0.32, x1: hw - 0.36, y1: 5.32 - yMid, z1: 0.58, col: CX.ink },
            { x0: -hw + 0.58, y0: 4.68 - yMid, z0: 0.54, x1: hw - 0.58, y1: 5.14 - yMid, z1: 0.64, col: CX.gold },
          );
        }
      }

      const mesh = new THREE.Mesh(packVoxelBoxes(boxes, true), mat);
      mesh.position.set(cx, yMid, nz);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.userData.noBatch = true;
      mesh.name = `cxNorthWall_t${tierIdx}_c${i}`;
      const distFromCenter = Math.abs(i - 2.5);
      chunks.push({
        mesh,
        basePos: V3(cx, yMid, nz),
        vel: V3((i - 2.5) * 0.28, 0.40 + (2 - tierIdx) * 0.08, velZBase * 0.52 - (2.5 - distFromCenter) * 0.20),
        rotVel: V3(rotXBase * 0.62 - ((i + tierIdx) % 2) * 0.08, (i - 2.5) * 0.06, (i < 3 ? 0.10 : -0.10)),
        delay: tierDelay + distFromCenter * 0.065,
        gravity: 2.35, // weighty ~1.8–2.0s outward topple so big fractured masonry blocks stay unmistakably visible mid-collapse!
        fallen: false,
        isRoof: false,
      });
    }
  }

  // 2) 4 Massive North Half-Roof dark-timber beam & coffered ceiling chunks
  // Tip backward smoothly together (NO center V-split gap exposing a diagonal sky/moon stripe!)
  const roofCount = 4;
  const rw = (span + 7.6) / roofCount;
  for (let i = 0; i < roofCount; i++) {
    const rx0 = x0 - 3.8 + i * rw;
    const rx1 = rx0 + rw + 0.08;
    const cx = (rx0 + rx1) * 0.5;
    const hw = (rx1 - rx0) * 0.5;
    const rz0 = nz - 1.2, rz1 = nz + 18.0;
    const cz = (rz0 + rz1) * 0.5;
    const hd = (rz1 - rz0) * 0.5;
    const boxes: BoxDef[] = [
      { x0: -hw, y0: 0.0, z0: -hd, x1: hw, y1: 0.45, z1: hd, col: 0x241712 },
      { x0: -hw, y0: 0.45, z0: -hd, x1: hw, y1: 0.95, z1: hd, col: CX.tile, topCol: CX.tileD },
      { x0: -hw + 0.25, y0: -0.68, z0: -hd + 0.4, x1: -hw + 1.05, y1: 0.0, z1: hd - 0.4, col: 0x3b251b },
      { x0:  hw - 1.05, y0: -0.68, z0: -hd + 0.4, x1:  hw - 0.25, y1: 0.0, z1: hd - 0.4, col: 0x3b251b },
      { x0: -hw, y0: -0.78, z0: -hd + 2.2, x1: hw, y1: 0.0, z1: -hd + 3.2, col: 0x462b1e },
      { x0: -hw, y0: -0.78, z0: -hd + 8.6, x1: hw, y1: 0.0, z1: -hd + 9.6, col: CX.redD },
      { x0: -hw, y0: -0.78, z0: -hd + 14.8, x1: hw, y1: 0.0, z1: -hd + 15.8, col: 0x462b1e },
      { x0: -hw, y0: -0.72, z0: hd - 0.9, x1: hw, y1: 0.0, z1: hd, col: CX.redD },
    ];
    const mesh = new THREE.Mesh(packVoxelBoxes(boxes, true), mat);
    mesh.position.set(cx, 6.32, cz);
    mesh.userData.noBatch = true;
    mesh.name = `cxNorthRoof_${i}`;
    chunks.push({
      mesh,
      basePos: V3(cx, 6.32, cz),
      vel: V3((i - 1.5) * 0.20, 0.9, -4.6),
      rotVel: V3(-0.62, 0, 0),
      delay: 0.14 + Math.abs(i - 1.5) * 0.06,
      gravity: 4.8,
      fallen: false,
      isRoof: true,
    });
  }

  return chunks;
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

  const palette = [0x82766c, 0x9c9288, 0x665a52, 0xb4aca2, 0x766c68];
  const col = new THREE.Color();
  const cubes: VoxelDustCube[] = [];
  const span = L.northOpenX1 - L.northOpenX0;

  for (let i = 0; i < count; i++) {
    const tier = i % 3; // 0=top seam first, 1=mid seam, 2=floor impact!
    const fracX = (((i * 37 + tier * 13) % 97) / 97);
    const px = L.northOpenX0 + 0.6 + fracX * (span - 1.2);
    const py = tier === 0 ? 4.4 + ((i * 19) % 10) * 0.15 : tier === 1 ? 2.2 + ((i * 23) % 10) * 0.16 : 0.35 + ((i * 17) % 10) * 0.12;
    const pz = L.northWallZ + 0.35 + (((i * 29) % 11) / 11) * 1.45;
    const baseDelay = tier === 0 ? 0.04 : tier === 1 ? 0.40 : 0.78;
    const delay = baseDelay + (((i * 41) % 17) / 17) * 0.32;
    const life = 0.85 + (((i * 31) % 13) / 13) * 0.55;
    const size = 0.34 + (((i * 13) % 9) / 9) * 0.44;
    // Billow inward (+Z slightly) and upward/outward in chunky voxel clusters
    const vx = ((((i * 53) % 19) / 19) - 0.5) * 3.4;
    const vy = (tier === 2 ? 1.8 : 0.9) + (((i * 47) % 11) / 11) * 1.8;
    const vz = 1.4 + (((i * 59) % 13) / 13) * 2.6 - (tier === 0 ? 1.8 : 0.4);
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
  private breachTriggerT = 6.28;
  private breachOpened = false;
  private warmLightScale = 1.0;
  private coldLightScale = 0.0;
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

  private revealOutdoorWorld() {
    if (this.outdoorRevealed) return;
    this.outdoorRevealed = true;
    for (const o of this.vistaMeshes) o.visible = true;
    this.host.setOutdoorSky(true);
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
    // Breach Salvo: ALL 10 North Wall blades detach top-to-bottom row-by-row as the wall cracks & topples (6.24..8.10s)!
    const northRows: ReadonlyArray<readonly [number, number, number]> = [
      // [leftMount, rightMount, baseLaunchT]
      [20, 25, 6.24], // Top tier (y = 4.92)
      [19, 24, 6.50], // 4th tier (y = 3.86)
      [18, 23, 6.80], // 3rd tier (y = 2.80)
      [17, 22, 7.14], // 2nd tier (y = 1.74)
      [16, 21, 7.50], // Bottom tier (y = 0.68)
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
      if (this.shiftT < 6.28) {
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
    this.snow.points.visible = false;
    this.warmLightScale = 1.0;
    this.coldLightScale = 0.0;
    this.syncCeilingVisibility();
    this.v3.start();
  }

  private triggerNorthBreach() {
    if (this.collapseTriggered) return;
    this.collapseTriggered = true;
    this.breachTriggerT = Math.min(this.shiftT, 6.28);
    cue('wallBreak', 1.0);
    cue('snowWind', 0.95);
    shake(0.50 * TUNE.shake);
    this.breachOpened = true;
    // Burst chunky hard-edged voxel timber & masonry rubble (NO smooth smoke quads — clustered voxel dust drives deterministically in syncBladesAndCollapseAt!)
    for (const dx of [-10, -4, 2, 8]) {
      const pt = V3(this.L.cx + dx, 4.4, this.L.northWallZ + 0.4);
      this.host.blocks.debris.burst(pt, TIMBER_CHIPS, {
        n: Math.max(10, Math.round(effectLimit(16))), big: 5, speed: 5.6, up: 3.4, spread: 2.2, size: 0.22, floor: -2.0,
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

      const impactT = b.launchT + b.flightDur;
      if (!deterministicScrub && !b.warnShown && t >= impactT - 0.34) {
        b.warnShown = true;
        const wm = new THREE.Mesh(this.warnGeo, this.warnMat);
        wm.position.set(b.floorPos.x, 0.04, b.floorPos.z);
        wm.rotation.y = (i * 0.45) % Math.PI;
        wm.userData.noBatch = true;
        this.group.add(wm);
        b.warnMesh = wm;
      }
      if (b.warnMesh) {
        const p = 0.75 + 0.25 * Math.sin(t * 32);
        b.warnMesh.scale.set(p, 1, 1);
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
        if (b.warnMesh) { b.warnMesh.parent?.remove(b.warnMesh); b.warnMesh = null; }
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

    // Causal breach progression (先有因，后有果):
    //   1) t < 6.28s: North wall & all 10 blades 100% intact (pre-crack tremor 6.00..6.28s), dark warm hall, outdoor sky/moonlight/snow OFF!
    //   2) 6.28..8.25s (~1.95s): Top -> mid -> bottom masonry tiers crack & topple outward/downward with chunky voxel dust cubes.
    //   3) t >= 6.60s (after top tier opens wide): reveal outdoor snowy Xudu sky & vista cleanly.
    //   4) 6.75..8.35s: moonlight sweeps southward across dark floorboards (frostMesh.scale.z: 0.02 -> 1.0); ruin stumps appear as base tier falls (7.30s).
    //   5) 7.05..8.35s: snow pours in through the breach (opacity 0 -> 0.88).
    const breachElapsed = this.collapseTriggered ? (t - this.breachTriggerT) : -1;

    // 1) Masonry blocks & roof trusses (with pre-fracture shudder before each block breaks free!)
    for (let ci = 0; ci < this.collapseChunks.length; ci++) {
      const ch = this.collapseChunks[ci];
      if (!this.collapseTriggered || breachElapsed < ch.delay) {
        if (deterministicScrub || !ch.fallen) {
          ch.fallen = false;
          ch.mesh.visible = !ch.isRoof || this.shiftActive;
          if (!ch.isRoof && t >= 6.00 && t < this.breachTriggerT + ch.delay) {
            const trem = 0.045 * smooth((t - 6.00) / Math.max(0.15, (this.breachTriggerT + ch.delay) - 6.00));
            ch.mesh.position.set(
              ch.basePos.x + Math.sin(t * 54 + ci * 2.1) * trem,
              ch.basePos.y + Math.cos(t * 48 + ci * 1.7) * trem * 0.5,
              ch.basePos.z + Math.sin(t * 62 + ci * 3.3) * trem,
            );
            ch.mesh.rotation.set(-trem * 0.45, 0, 0);
          } else {
            ch.mesh.position.copy(ch.basePos);
            ch.mesh.rotation.set(0, 0, 0);
          }
        }
        continue;
      }
      const ct = breachElapsed - ch.delay;
      if (!deterministicScrub && ch.fallen) continue;
      const ny = ch.basePos.y + ch.vel.y * ct - ch.gravity * ct * ct;
      if (ny < -11.5) {
        ch.fallen = true;
        ch.mesh.visible = false;
      } else {
        ch.fallen = false;
        ch.mesh.visible = true;
        ch.mesh.position.set(
          ch.basePos.x + ch.vel.x * ct,
          ny,
          ch.basePos.z + ch.vel.z * ct,
        );
        ch.mesh.rotation.set(ch.rotVel.x * ct, ch.rotVel.y * ct, ch.rotVel.z * ct);
      }
    }

    // 2) Clustered Voxel Dust Cubes (100% hard-edged voxel blocks, ZERO smooth smoke quads!)
    const showDust = this.collapseTriggered && breachElapsed >= 0 && breachElapsed <= 2.75;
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

    // 3) Causal outdoor sky, southward moonlight sweep across floor, ruin stumps, and pouring snow!
    if (this.collapseTriggered && breachElapsed >= 0.30) {
      this.revealOutdoorWorld();
    } else if (deterministicScrub) {
      this.hideOutdoorWorld();
    }

    const sweepU = this.collapseTriggered ? smooth((breachElapsed - 0.45) / 1.60) : 0;
    const showRuins = this.collapseTriggered && breachElapsed >= 1.02;
    this.breachRuins.visible = sweepU > 0.005 || showRuins;
    this.frostMesh.visible = sweepU > 0.005;
    if (this.frostMesh.visible) {
      this.frostMesh.scale.set(1, 1, 0.02 + 0.98 * sweepU);
    }
    this.ruinMesh.visible = showRuins;

    const snowU = this.collapseTriggered ? smooth((breachElapsed - 0.75) / 1.25) : 0;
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
    const ws = this.shiftActive ? this.warmLightScale : 1.0;
    this.warmLights[0].intensity = 4.6 * flick * ws;
    this.warmLights[1].intensity = 4.6 * (0.92 + 0.08 * Math.cos(this.animT * 8.6)) * ws;
    if (this.shiftActive) {
      for (const l of this.coldLights) l.intensity = 8.5 * this.coldLightScale;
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
    return {
      introActive: this.introActive,
      introT: +this.introT.toFixed(2),
      shiftActive: this.shiftActive,
      shifted: this.shifted,
      shiftT: +this.shiftT.toFixed(2),
      bladesLanded: this.blades.filter(b => b.landed).length,
      breachOpened: this.breachOpened,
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
