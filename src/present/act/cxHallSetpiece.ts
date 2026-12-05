// 第五关 · 许都雪 · 藏刀阁（cx_hall / cx_vault · 最终首领 崔玄）动态演出与二十六刀落地崩阁系统：
//   1. 一阶段（封闭暖烛高阁 · 三面二十六柄文家巨刀墙）：
//      暖暗暗红木地、粗大朱漆高柱与厚重屋梁围成封闭高阁，东西北三面墙自地至梁横挂二十六柄比人还长（2.25m）的体素环首大刀，
//      冷冽钢锋映出烛火高光；北面完好高墙与半边木桁屋顶严密遮蔽窗外雪夜。
//   2. 进场亮相镜头（约 2.40 秒，0.25 秒后可跳过）：
//      自南门口低机位缓缓抬头，刘白全身稳落画面下三分之一，镜头掠过东西两壁与北壁二十六柄横挂巨刀，最终定格在阁深处背立的崔玄身上，随后平滑升回 35° 战斗俯视角。
//   3. 二阶段「万刀震落 · 崩壁露雪」（约 3.90 秒，0.45 秒后可跳过、主角无敌、结束保安全站位）：
//      崔玄 2/3 血转阶段时镜头拉开 → 二十六柄巨刀在墙上齐声震颤脱离，分四波凌空旋落（地板先亮细长红金落点预警），
//      其中 14 柄钉入中庭木地成留有宽敞过道的刀阵掩体（高度 1.65m，略齐人物头顶不遮人），12 柄斜插外廊与北口；
//      同时北墙与北半边屋顶轰然震裂向外塌毁，瞬间露出阁外雪夜许都的重檐灯窗与寒月天际，大雪直灌入阁、冷蓝月光洒满北半殿，与南半殿暖黄烛火冷暖对撞！
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { MAP_CELL } from '../asm/roomMaps';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import { CX } from '../asm/cui/cx_kit';
import { cxHallLayout } from '../asm/cui/cx_hall_vista';
import type { Blocks } from './blocks';
import type { Solids, Solid } from './solids';
import { fxChips, fxFlare, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { TUNE } from './tune';
import { effectLimit } from '../look/quality';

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
  placeHeroSafe: (x: number, z: number) => void;
  ensureFoesSafe: () => void;
  bossPos: () => THREE.Vector3 | null;
  setHeroInv: (s: number) => void;
}

export interface CxHallCam {
  base: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

interface BladeSlot {
  // Wall-mounted Phase-1 pose
  wallPos: THREE.Vector3;
  wallQuat: THREE.Quaternion;
  // Impaled Phase-2 floor pose
  floorPos: THREE.Vector3;
  floorQuat: THREE.Quaternion;
  // Tactical cover registration (true for the 14 interior floor blades; false for 12 perimeter/decorative blades)
  tactical: boolean;
  // Animation schedule during Phase-2 shift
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
  fallen: boolean;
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

/** Build shared voxel geometry for ONE 2.25m larger-than-human Han Ring-Pommel Blade (local +Y = tip 0 -> pommel 2.25m!). */
function buildGiantBladeGeometries(): { body: THREE.BufferGeometry; glint: THREE.BufferGeometry } {
  const bodyBoxes: BoxDef[] = [
    // Tapered steel point (y = 0.00..0.34)
    { x0: -0.06, y0: 0.00, z0: -0.028, x1: 0.07, y1: 0.16, z1: 0.028, col: 0xd0dce8 },
    { x0: -0.10, y0: 0.16, z0: -0.032, x1: 0.10, y1: 0.36, z1: 0.032, col: 0xc2d0e0 },
    // Heavy straight Han blade spine & fuller (y = 0.36..1.66)
    { x0: -0.13, y0: 0.36, z0: -0.036, x1: 0.03, y1: 1.66, z1: 0.036, col: 0x8e9cb0 }, // dark back spine
    { x0:  0.03, y0: 0.36, z0: -0.030, x1: 0.11, y1: 1.66, z1: 0.030, col: 0xcfdbe8 }, // silver body
    // Ornate bronze crossguard (格, y = 1.66..1.76)
    { x0: -0.22, y0: 1.66, z0: -0.075, x1: 0.22, y1: 1.76, z1: 0.075, col: CX.bronze, topCol: CX.bronzeL },
    // Cord-wrapped dark hardwood grip (柄, y = 1.76..2.06)
    { x0: -0.065, y0: 1.76, z0: -0.048, x1: 0.065, y1: 2.06, z1: 0.048, col: 0x2b1d17 },
    // Crimson silk hilt tassel (刀穗)
    { x0:  0.07, y0: 1.68, z0: -0.03, x1: 0.14, y1: 2.00, z1: 0.03, col: CX.red },
    // Iconic Han Ring-Pommel (环首, hollow gold square ring y = 2.06..2.28)
    { x0: -0.11, y0: 2.06, z0: -0.045, x1: 0.11, y1: 2.11, z1: 0.045, col: CX.gold },
    { x0: -0.11, y0: 2.23, z0: -0.045, x1: 0.11, y1: 2.28, z1: 0.045, col: CX.gold },
    { x0: -0.11, y0: 2.11, z0: -0.045, x1: -0.06, y1: 2.23, z1: 0.045, col: CX.gold },
    { x0:  0.06, y0: 2.11, z0: -0.045, x1: 0.11, y1: 2.23, z1: 0.045, col: CX.gold },
  ];

  // Crisp bright unlit keen-edge catchlight strip + gold ring highlight (catches candlelight & moonlight unmistakably!)
  const glintBoxes: BoxDef[] = [
    { x0: 0.08, y0: 0.18, z0: -0.022, x1: 0.14, y1: 1.64, z1: 0.022, col: 0xeaf4ff },
    { x0: 0.04, y0: 0.02, z0: -0.020, x1: 0.09, y1: 0.18, z1: 0.020, col: 0xf4faff },
    { x0: -0.09, y0: 2.22, z0: -0.05, x1: 0.09, y1: 2.27, z1: 0.05, col: 0xf6cf68 },
  ];

  return {
    body: packVoxelBoxes(bodyBoxes, true),
    glint: packVoxelBoxes(glintBoxes, false),
  };
}

/** Build the 6 collapsible North Blade-Wall segments + 4 collapsible North Half-Roof truss chunks! */
function buildCollapsibleNorthArchitecture(L: Layout): CollapseChunk[] {
  const chunks: CollapseChunk[] = [];
  const x0 = L.northOpenX0, x1 = L.northOpenX1, nz = L.northWallZ;
  const span = x1 - x0;
  const segCount = 6;
  const segW = span / segCount;
  const wallH = 6.2;

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });

  // 1) 6 tall North Wall mahogany & crimson shrine segments (completely encloses the north breach in Phase 1!)
  for (let i = 0; i < segCount; i++) {
    const sx0 = x0 + i * segW;
    const sx1 = sx0 + segW + 0.06;
    const cx = (sx0 + sx1) * 0.5;
    const hw = (sx1 - sx0) * 0.5;
    const boxes: BoxDef[] = [
      // Main thick dark timber backing wall (y = 0.35..6.2)
      { x0: -hw, y0: 0.35, z0: -0.42, x1: hw, y1: wallH, z1: 0.22, col: 0x4b3326 },
      // Recessed warm mahogany wall panel facing south (+z)
      { x0: -hw + 0.25, y0: 0.7, z0: 0.22, x1: hw - 0.25, y1: wallH - 0.8, z1: 0.32, col: 0x604232 },
      // Dark lacquered baseboard & heavy crimson top cornice beam
      { x0: -hw, y0: 0.35, z0: 0.22, x1: hw, y1: 0.72, z1: 0.38, col: 0x2a1d17 },
      { x0: -hw, y0: wallH - 0.85, z0: -0.45, x1: hw, y1: wallH, z1: 0.48, col: 0x30201a },
      { x0: -hw, y0: wallH - 0.65, z0: 0.32, x1: hw, y1: wallH - 0.2, z1: 0.52, col: CX.redD },
      // Tall crimson structural pilasters framing every bay
      { x0: -hw, y0: 0.4, z0: 0.18, x1: -hw + 0.32, y1: wallH - 0.6, z1: 0.48, col: CX.red },
      { x0:  hw - 0.32, y0: 0.4, z0: 0.18, x1: hw, y1: wallH - 0.6, z1: 0.48, col: CX.red },
    ];
    // Horizontal lacquered pegs holding the 8 North Wall giant blades on segments 1, 2 (left) and 3, 4 (right)
    if (i === 1 || i === 4) {
      for (const py of [1.35, 2.45, 3.55, 4.65]) {
        boxes.push(
          { x0: -0.85, y0: py - 0.14, z0: 0.28, x1: -0.68, y1: py + 0.08, z1: 0.62, col: CX.ink },
          { x0:  0.68, y0: py - 0.14, z0: 0.28, x1:  0.85, y1: py + 0.08, z1: 0.62, col: CX.ink },
        );
      }
    }
    // Central grand Cui Clan crimson-and-gold shrine plaque across the middle two bays (i === 2, 3)
    if (i === 2 || i === 3) {
      boxes.push(
        { x0: -hw + 0.35, y0: 0.7, z0: 0.28, x1: hw - 0.35, y1: 4.5, z1: 0.40, col: 0x3b1815 },
        { x0: -hw + 0.35, y0: 4.45, z0: 0.32, x1: hw - 0.35, y1: 5.25, z1: 0.54, col: CX.ink },
        { x0: -hw + 0.55, y0: 4.62, z0: 0.52, x1: hw - 0.55, y1: 5.08, z1: 0.60, col: CX.gold },
      );
    }

    const mesh = new THREE.Mesh(packVoxelBoxes(boxes, true), mat);
    mesh.position.set(cx, 0, nz);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.noBatch = true;
    mesh.name = `cxNorthWall_${i}`;
    // Center chunks burst outward first, flanks follow!
    const distFromCenter = Math.abs(i - 2.5);
    chunks.push({
      mesh,
      basePos: V3(cx, 0, nz),
      vel: V3((i - 2.5) * 1.4, 2.4, -7.8 - (2.5 - distFromCenter) * 1.5),
      rotVel: V3(-1.35 - (i % 2) * 0.35, (i - 2.5) * 0.22, (i < 3 ? 0.35 : -0.35)),
      delay: 1.62 + distFromCenter * 0.08,
      fallen: false,
    });
  }

  // 2) 4 Massive North Half-Roof dark-timber truss & black-tile roof chunks (spanning deep over the northern hall + high gable fascia so Phase-1 intro & pre-collapse shots look 100% enclosed warm indoor vault!)
  const roofCount = 4;
  const rw = (span + 4.8) / roofCount;
  for (let i = 0; i < roofCount; i++) {
    const rx0 = x0 - 2.4 + i * rw;
    const rx1 = rx0 + rw + 0.08;
    const cx = (rx0 + rx1) * 0.5;
    const hw = (rx1 - rx0) * 0.5;
    const rz0 = nz - 1.2, rz1 = nz + 19.5;
    const cz = (rz0 + rz1) * 0.5;
    const hd = (rz1 - rz0) * 0.5;
    const boxes: BoxDef[] = [
      // Heavy vaulted dark-mahogany ceiling deck + black tile outer cap
      { x0: -hw, y0: 0.0, z0: -hd, x1: hw, y1: 0.45, z1: hd, col: 0x2c1e18 },
      { x0: -hw, y0: 0.45, z0: -hd, x1: hw, y1: 1.05, z1: hd, col: CX.tile, topCol: CX.snow },
      // High upper dark-timber vaulted gable wall above the north wall (y = 0..4.4 relative to 6.25 => seals the sky completely in Phase 1!)
      { x0: -hw, y0: -0.2, z0: -hd, x1: hw, y1: 4.5, z1: -hd + 1.2, col: 0x2a1c16 },
      // Bold exposed crimson-trimmed Han transverse rafters underneath
      { x0: -hw + 0.25, y0: -0.55, z0: -hd + 0.4, x1: -hw + 0.85, y1: 0.0, z1: hd - 0.4, col: 0x3b261c },
      { x0:  hw - 0.85, y0: -0.55, z0: -hd + 0.4, x1:  hw - 0.25, y1: 0.0, z1: hd - 0.4, col: 0x3b261c },
      { x0: -hw, y0: -0.58, z0: -hd + 4.5, x1: hw, y1: 0.0, z1: -hd + 5.2, col: CX.redD },
      { x0: -hw, y0: -0.58, z0: -hd + 11.0, x1: hw, y1: 0.0, z1: -hd + 11.7, col: CX.redD },
      { x0: -hw, y0: -0.58, z0: hd - 0.75, x1: hw, y1: 0.0, z1: hd, col: CX.redD },
    ];
    const mesh = new THREE.Mesh(packVoxelBoxes(boxes, true), mat);
    mesh.position.set(cx, 6.25, cz);
    mesh.userData.noBatch = true;
    mesh.name = `cxNorthRoof_${i}`;
    chunks.push({
      mesh,
      basePos: V3(cx, 6.25, cz),
      vel: V3((i - 1.5) * 1.9, 1.8, -8.5),
      rotVel: V3(-1.55, (i - 1.5) * 0.25, (i < 2 ? 0.45 : -0.45)),
      delay: 1.72 + Math.abs(i - 1.5) * 0.09,
      fallen: false,
    });
  }

  return chunks;
}

/** Build Phase-2 jagged shattered north breach timber stumps + blown-in snowy frost drifts along the north threshold (1 draw call!). */
function buildBreachRuinsAndSnow(L: Layout): THREE.Group {
  const w = new VoxWorld(0.14, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  const cx = (m: number) => Math.round(m / 0.14);
  const cz = (m: number) => Math.round(m / 0.14);

  const zLine = cz(L.northWallZ);
  // Splintered crimson & dark mahogany wall stumps at the far left/right of the shattered north opening
  for (const [mx, h] of [[L.northOpenX0 + 0.8, 12], [L.northOpenX0 + 2.4, 7], [L.northOpenX1 - 2.4, 8], [L.northOpenX1 - 0.8, 13]] as const) {
    const X = cx(mx);
    bx(X - 2, 1, zLine - 2, X + 2, h, zLine + 2, 0x3b261c);
    bx(X - 1, h, zLine - 1, X + 1, h + 2, zLine + 1, CX.redD);
    bx(X - 2, h + 1, zLine - 2, X + 1, h + 2, zLine + 1, CX.snow);
  }
  // Crisp blown-in moonlit snow drifts accumulated across the shattered north threshold & northern floorboards!
  const drifts: ReadonlyArray<readonly [number, number, number, number]> = [
    [-9.2, 0.8, 3.6, 1.4], [-3.8, 1.2, 4.2, 1.8], [2.4, 0.9, 3.8, 1.6], [8.6, 1.1, 3.4, 1.5],
    [-6.6, 3.4, 2.8, 1.2], [0.2, 3.8, 3.2, 1.3], [6.4, 3.2, 2.6, 1.1],
    [-11.2, 2.2, 2.2, 1.4], [11.0, 2.4, 2.2, 1.3],
  ];
  for (const [dx, dz, rw, rd] of drifts) {
    const x0 = cx(L.cx + dx - rw), x1 = cx(L.cx + dx + rw);
    const z0 = cz(L.northWallZ + dz - rd), z1 = cz(L.northWallZ + dz + rd);
    bx(x0, 0, z0, x1, 0, z1, 0xb6cae4);
    bx(x0 + 3, 1, z0 + 2, x1 - 3, 1, z1 - 2, 0xd8e6f8);
  }

  const g = new THREE.Group();
  for (const m of w.build({ glow: 1.0 })) {
    m.receiveShadow = true;
    m.castShadow = false;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  g.visible = false;
  g.name = 'cxHallBreachRuins';
  return g;
}

/** Build crisp square-pixel falling snow Points pouring through the collapsed north roof & breach in Phase 2 (1 draw call!). */
function buildBreachSnowParticles(L: Layout): { points: THREE.Points; pos: Float32Array; speeds: Float32Array; count: number } {
  const count = Math.max(120, Math.round(effectLimit(240)));
  const pos = new Float32Array(count * 3);
  const speeds = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3 + 0] = L.cx + (Math.random() - 0.5) * 32.0;
    pos[i * 3 + 1] = Math.random() * 9.5;
    pos[i * 3 + 2] = L.northWallZ - 4.0 + Math.random() * 24.0;
    speeds[i * 3 + 0] = -0.7 + Math.random() * 1.4;
    speeds[i * 3 + 1] = -(1.9 + Math.random() * 1.6);
    speeds[i * 3 + 2] = 1.6 + Math.random() * 1.8; // wind blows snow southward from the north breach into the warm hall!
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xdceaff,
    size: 0.20,
    sizeAttenuation: true,
    transparent: false,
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

/** Build ONE merged static mesh for the dark-lacquered West & East wall mounting pegs holding the 18 side blades. */
function buildSideWallBrackets(slots: BladeSlot[]): THREE.Mesh {
  const boxes: BoxDef[] = [];
  for (let i = 0; i < 18; i++) {
    const p = slots[i].wallPos;
    const isW = i < 9;
    const x0 = isW ? p.x - 0.35 : p.x - 0.05;
    const x1 = isW ? p.x + 0.05 : p.x + 0.35;
    for (const dz of [-0.62, 0.62]) {
      boxes.push({ x0, y0: p.y - 0.14, z0: p.z + dz - 0.07, x1, y1: p.y + 0.05, z1: p.z + dz + 0.07, col: CX.ink });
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
  private blades: BladeSlot[] = [];
  private bladeSolids: Solid[] = [];
  private collapseChunks: CollapseChunk[] = [];
  private breachRuins: THREE.Group;
  private snow: ReturnType<typeof buildBreachSnowParticles>;
  private warmLights: THREE.PointLight[] = [];
  private coldLights: THREE.PointLight[] = [];
  private warnGeo: THREE.PlaneGeometry;
  private warnMat: THREE.MeshBasicMaterial;

  private animT = 0;
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpSpin = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3(1, 1, 1);

  // Entry intro reveal (~2.40s, skippable after 0.25s)
  introActive = false;
  introT = 0;
  private readonly introDur = 2.40;

  // Phase-2 blade-drop & north-wall collapse (~3.90s, skippable after 0.45s)
  shiftActive = false;
  shifted = false;
  shiftT = 0;
  private readonly shiftDur = 3.90;
  private bladesTriggered = false;
  private collapseTriggered = false;
  private breachOpened = false;

  constructor(private host: CxHallHost, playIntro: boolean) {
    this.L = cxHallLayout(host.sp.box);
    const L = this.L;
    this.group.name = 'cxHallSetpiece';

    // 1) Define EXACTLY 26 larger-than-human Wen Clan blades across 3 walls (9 West + 9 East + 8 North = 26!)
    this.warnGeo = new THREE.PlaneGeometry(0.46, 1.95);
    this.warnGeo.rotateX(-Math.PI / 2);
    this.warnMat = new THREE.MeshBasicMaterial({ color: 0xff5a36, toneMapped: false, transparent: true, opacity: 0.72, depthWrite: false });
    this.blades = this.create26BladeSlots(L);

    // 2) Pack ALL 26 animated giant blades into ONLY 2 InstancedMeshes (2 draw calls total!)
    const { body, glint } = buildGiantBladeGeometries();
    const bodyMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const glintMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    this.bladeBodyIM = new THREE.InstancedMesh(body, bodyMat, this.blades.length);
    this.bladeGlintIM = new THREE.InstancedMesh(glint, glintMat, this.blades.length);
    this.bladeBodyIM.castShadow = false;
    this.bladeBodyIM.receiveShadow = true;
    this.bladeBodyIM.frustumCulled = false;
    this.bladeGlintIM.frustumCulled = false;
    this.bladeBodyIM.userData.noBatch = true;
    this.bladeGlintIM.userData.noBatch = true;
    this.bladeBodyIM.name = 'cxHall26BladesBody';
    this.bladeGlintIM.name = 'cxHall26BladesGlint';
    this.group.add(this.bladeBodyIM, this.bladeGlintIM);

    // Dark lacquered pegs on East & West side walls
    this.group.add(buildSideWallBrackets(this.blades));

    // Set initial Phase-1 horizontal wall-mounted transforms
    for (let i = 0; i < this.blades.length; i++) {
      this.setBladeInstance(i, this.blades[i].wallPos, this.blades[i].wallQuat);
    }
    this.bladeBodyIM.instanceMatrix.needsUpdate = true;
    this.bladeGlintIM.instanceMatrix.needsUpdate = true;

    // 3) Collapsible North Wall (6 segments) + North Half-Roof (4 trusses) + Phase-2 Breach Ruins & Snow!
    this.collapseChunks = buildCollapsibleNorthArchitecture(L);
    for (const ch of this.collapseChunks) this.group.add(ch.mesh);
    this.breachRuins = buildBreachRuinsAndSnow(L);
    this.snow = buildBreachSnowParticles(L);
    this.group.add(this.breachRuins, this.snow.points);

    // 4) Cold vs Warm Dynamic Split Lighting (ONLY 5 point lights total — well within 12-light cap!)
    const lWarmW = new THREE.PointLight(0xffa042, 3.5, 24, 1.35);
    lWarmW.position.set(L.westWallX + 4.4, 3.4, L.southZ - 5.2);
    const lWarmE = new THREE.PointLight(0xffa042, 3.5, 24, 1.35);
    lWarmE.position.set(L.eastWallX - 4.4, 3.4, L.southZ - 5.2);
    const lColdNW = new THREE.PointLight(0x64b4ff, 0, 30, 1.15);
    lColdNW.position.set(L.cx - 6.8, 3.6, L.northWallZ + 4.2);
    const lColdMid = new THREE.PointLight(0x74c0ff, 0, 30, 1.15);
    lColdMid.position.set(L.cx, 4.0, L.northWallZ + 5.6);
    const lColdNE = new THREE.PointLight(0x64b4ff, 0, 30, 1.15);
    lColdNE.position.set(L.cx + 6.8, 3.6, L.northWallZ + 4.2);
    this.warmLights = [lWarmW, lWarmE];
    this.coldLights = [lColdNW, lColdMid, lColdNE];
    this.group.add(lWarmW, lWarmE, lColdNW, lColdMid, lColdNE);

    host.root.add(this.group);

    if (playIntro) {
      this.introActive = true;
      this.introT = 0;
    }
  }

  private create26BladeSlots(L: Layout): BladeSlot[] {
    const C = MAP_CELL;
    // Helper: horizontal blade on wall (local +Y = tip->pommel along wall axis)
    const makeQuat = (ex: number, ey: number, ez: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(ex, ey, ez, 'YXZ'));

    // 1) Wall mounts: 9 West + 9 East + 8 North = EXACTLY 26 BLADES!
    const wallMounts: Array<{ pos: THREE.Vector3; quat: THREE.Quaternion }> = [];
    // West Wall (9): 3 Z bays × 3 soaring height tiers (local +Y -> +Z horizontal, +X -> +Y vertical width, +Z broadside facing +X inward!)
    for (const row of [5.8, 9.5, 13.0]) {
      for (const h of [1.45, 2.75, 4.05]) {
        wallMounts.push({
          pos: V3(L.westWallX + 0.42, h, L.Z0 + row * C - 1.12),
          quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, Math.PI / 2, 0, 'XYZ')),
        });
      }
    }
    // East Wall (9): 3 Z bays cleanly skipping the row-9 East Exit × 3 height tiers (+Z broadside facing -X inward!)
    for (const row of [5.4, 7.2, 12.8]) {
      for (const h of [1.45, 2.75, 4.05]) {
        wallMounts.push({
          pos: V3(L.eastWallX - 0.42, h, L.Z0 + row * C + 1.12),
          quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, -Math.PI / 2, 0, 'XYZ')),
        });
      }
    }
    // North Wall (8): 2 grand 4-tier columns flanking Cui Xuan's central shrine (horizontal along X, broadside facing +Z!)
    for (const side of [-1, 1] as const) {
      const bx = L.cx + side * 6.4;
      for (const h of [1.35, 2.45, 3.55, 4.65]) {
        wallMounts.push({
          pos: V3(bx - side * 1.12, h, L.northWallZ + 0.62),
          quat: makeQuat(0, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2), // local +Y -> ±X (horizontal pointing inward!)
        });
      }
    }

    // 2) Floor impale targets: 14 tactical interior cover blades (3 wide navigable blade-array lanes!) + 12 dramatic perimeter blades!
    const targets: Array<{ x: number; z: number; tactical: boolean; yaw: number; tilt: number }> = [
      // 14 interior tactical cover blades (minimum 3.8m corridor clearance, clear of B, S, and both exits!)
      { x: L.cx - 7.6, z: L.Z0 + 6.4 * C,  tactical: true, yaw:  0.35, tilt: 0.08 },
      { x: L.cx - 3.6, z: L.Z0 + 7.6 * C,  tactical: true, yaw: -0.25, tilt: 0.07 },
      { x: L.cx - 9.4, z: L.Z0 + 9.4 * C,  tactical: true, yaw:  0.65, tilt: 0.09 },
      { x: L.cx - 5.0, z: L.Z0 + 10.6 * C, tactical: true, yaw: -0.45, tilt: 0.06 },
      { x: L.cx - 8.2, z: L.Z0 + 12.8 * C, tactical: true, yaw:  0.22, tilt: 0.08 },
      { x: L.cx - 3.2, z: L.Z0 + 13.0 * C, tactical: true, yaw: -0.60, tilt: 0.07 },
      { x: L.cx - 5.8, z: L.Z0 + 15.0 * C, tactical: true, yaw:  0.40, tilt: 0.06 },

      { x: L.cx + 7.6, z: L.Z0 + 6.4 * C,  tactical: true, yaw: -0.35, tilt: 0.08 },
      { x: L.cx + 3.6, z: L.Z0 + 7.6 * C,  tactical: true, yaw:  0.25, tilt: 0.07 },
      { x: L.cx + 9.4, z: L.Z0 + 9.4 * C,  tactical: true, yaw: -0.65, tilt: 0.09 },
      { x: L.cx + 5.0, z: L.Z0 + 10.6 * C, tactical: true, yaw:  0.45, tilt: 0.06 },
      { x: L.cx + 8.2, z: L.Z0 + 12.8 * C, tactical: true, yaw: -0.22, tilt: 0.08 },
      { x: L.cx + 3.2, z: L.Z0 + 13.0 * C, tactical: true, yaw:  0.60, tilt: 0.07 },
      { x: L.cx + 5.8, z: L.Z0 + 15.0 * C, tactical: true, yaw: -0.40, tilt: 0.06 },

      // 12 dramatic perimeter & shattered-north-breach blades (impaled along outer aisles & broken threshold, zero lane blockage!)
      { x: L.westWallX + 1.5, z: L.Z0 + 5.2 * C,  tactical: false, yaw:  0.8, tilt: 0.14 },
      { x: L.westWallX + 1.6, z: L.Z0 + 8.2 * C,  tactical: false, yaw: -0.5, tilt: 0.12 },
      { x: L.westWallX + 1.5, z: L.Z0 + 11.4 * C, tactical: false, yaw:  1.1, tilt: 0.15 },
      { x: L.westWallX + 1.7, z: L.Z0 + 14.2 * C, tactical: false, yaw: -0.9, tilt: 0.13 },
      { x: L.eastWallX - 1.5, z: L.Z0 + 5.2 * C,  tactical: false, yaw: -0.8, tilt: 0.14 },
      { x: L.eastWallX - 1.6, z: L.Z0 + 7.4 * C,  tactical: false, yaw:  0.6, tilt: 0.12 },
      { x: L.eastWallX - 1.5, z: L.Z0 + 11.8 * C, tactical: false, yaw: -1.0, tilt: 0.15 },
      { x: L.eastWallX - 1.7, z: L.Z0 + 14.2 * C, tactical: false, yaw:  0.9, tilt: 0.13 },
      { x: L.cx - 10.4,       z: L.northWallZ + 1.8, tactical: false, yaw:  0.3, tilt: 0.18 },
      { x: L.cx - 6.0,        z: L.northWallZ + 1.6, tactical: false, yaw: -0.4, tilt: 0.16 },
      { x: L.cx + 6.0,        z: L.northWallZ + 1.6, tactical: false, yaw:  0.4, tilt: 0.16 },
      { x: L.cx + 10.4,       z: L.northWallZ + 1.8, tactical: false, yaw: -0.3, tilt: 0.18 },
    ];

    const slots: BladeSlot[] = [];
    for (let i = 0; i < 26; i++) {
      const m = wallMounts[i];
      const tgt = targets[i];
      const wave = i % 4;
      const launchT = 0.56 + wave * 0.24 + ((i * 7) % 5) * 0.035;
      // Tip buries -0.58m deep in wood floor => pommel stands cleanly at y = +1.67m (just above hero's hat!)
      const floorPos = V3(tgt.x, -0.58, tgt.z);
      const floorQuat = makeQuat(tgt.tilt, tgt.yaw, (i % 2 === 0 ? 1 : -1) * tgt.tilt * 0.7);
      slots.push({
        wallPos: m.pos,
        wallQuat: m.quat,
        floorPos,
        floorQuat,
        tactical: tgt.tactical,
        rattleT: 0.18 + (i % 5) * 0.04,
        launchT,
        flightDur: 0.44 + (i % 3) * 0.04,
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

  get active(): boolean { return this.introActive || this.shiftActive; }
  get locksInput(): boolean { return this.shiftActive; }

  skipIntro() {
    if (!this.introActive) return;
    this.introActive = false;
  }

  /** Trigger Cui Xuan's Phase-2 blade-drop & north-wall snowy-Xudu breach setpiece! */
  startShift() {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.shiftActive = true;
    this.shiftT = 0;
    this.bladesTriggered = false;
    this.collapseTriggered = false;
    this.breachOpened = false;
    this.host.setHeroInv(25);
    cue('bladeChorus', 1.0);
    cue('draw', 0.95);
    shake(0.32 * TUNE.shake);
  }

  /** Register the 14 interior floor blades as crisp navigable tactical cover obstacles! */
  private registerBladeSolids() {
    if (this.bladeSolids.length > 0) return;
    for (const b of this.blades) {
      if (!b.tactical) continue;
      this.bladeSolids.push(this.host.solids.add({
        kind: 'cover', shape: 'box',
        x: b.floorPos.x, z: b.floorPos.z,
        hx: 0.42, hz: 0.42, maxY: 1.65, baseY: 0, slam: true,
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

  /** Guarantee hero never finishes Phase-2 shift overlapping one of the 14 newly impaled tactical floor blades! */
  private ensureHeroSafe() {
    const hp = this.host.heroPos();
    const g = this.host.grid;
    const hitBlade = this.blades.some(b => b.tactical && Math.hypot(hp.x - b.floorPos.x, hp.z - b.floorPos.z) < 0.95);
    if (!hitBlade && g.at(hp.x, hp.z) === FLOOR) return;
    const anchors: Array<[number, number]> = [
      [this.L.cx,       this.L.Z0 + 9.5 * MAP_CELL],
      [this.L.cx,       this.L.Z0 + 13.5 * MAP_CELL],
      [this.L.cx - 2.0, this.L.Z0 + 11.2 * MAP_CELL],
      [this.L.cx + 2.0, this.L.Z0 + 11.2 * MAP_CELL],
    ];
    let best = anchors[0], bd = Infinity;
    for (const a of anchors) {
      const d = Math.hypot(a[0] - hp.x, a[1] - hp.z);
      if (d < bd) { bd = d; best = a; }
    }
    this.host.placeHeroSafe(best[0], best[1]);
    fxRing(V3(best[0], 0.06, best[1]), 0xdceaff, 1.25, { life: 0.45 } as never);
  }

  /** Skip the Phase-2 cutscene cleanly: instantly impale all 26 blades, collapse north wall & roof, open snowy Xudu breach! */
  skipShift() {
    if (!this.shiftActive) return;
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
    this.breachOpened = true;
    this.breachRuins.visible = true;
    this.snow.points.visible = true;
    for (const l of this.coldLights) l.intensity = 6.8;
    this.registerBladeSolids();
    this.ensureHeroSafe();
    this.host.ensureFoesSafe();
    this.shiftActive = false;
    this.shifted = true;
    this.host.setHeroInv(0.75);
  }

  update(dt: number, skipPressed: boolean) {
    this.animT += dt;

    // Gentle warm candlelight flicker on southern hall walls
    const flick = 0.90 + 0.10 * Math.sin(this.animT * 7.8) * Math.cos(this.animT * 3.7);
    this.warmLights[0].intensity = 3.2 * flick;
    this.warmLights[1].intensity = 3.2 * (0.92 + 0.08 * Math.cos(this.animT * 8.6));

    // Animate drifting snowy Xudu wind flakes pouring through the broken north roof & breach in Phase 2!
    if (this.snow.points.visible) {
      const pos = this.snow.pos, spd = this.snow.speeds, L = this.L;
      for (let i = 0; i < this.snow.count; i++) {
        const o = i * 3;
        pos[o + 0] += (spd[o + 0] + Math.sin(this.animT * 1.4 + i) * 0.45) * dt;
        pos[o + 1] += spd[o + 1] * dt;
        pos[o + 2] += spd[o + 2] * dt;
        if (pos[o + 1] < 0.05 || pos[o + 2] > L.southZ - 1.5) {
          pos[o + 0] = L.cx + (Math.random() - 0.5) * 30.0;
          pos[o + 1] = 6.8 + Math.random() * 3.2;
          pos[o + 2] = L.northWallZ - 4.5 + Math.random() * 14.0;
        }
      }
      (this.snow.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }

    // 1) Entry intro camera reveal (~2.40s, skippable after 0.25s)
    if (this.introActive) {
      this.introT += dt;
      if ((skipPressed && this.introT > 0.25) || this.introT >= this.introDur) {
        this.introActive = false;
      }
    }

    // 2) Phase-2 blade-drop & north-wall collapse (~3.90s, skippable after 0.45s)
    if (this.shiftActive) {
      this.shiftT += dt;
      this.host.setHeroInv(25);
      if (skipPressed && this.shiftT > 0.45) {
        this.skipShift();
        return;
      }

      if (!this.bladesTriggered && this.shiftT >= 0.22) {
        this.bladesTriggered = true;
        cue('bladeChorus', 0.9);
      }

      // Beat A–B (0.20..2.15s): All 26 giant wall blades rattle loose, flash narrow landing warnings, spin down & stab the wooden floor!
      let matrixDirty = false;
      for (let i = 0; i < this.blades.length; i++) {
        const b = this.blades[i];
        if (b.landed) continue;

        // Show narrow glowing ground landing warning 0.34s before impact!
        const impactT = b.launchT + b.flightDur;
        if (!b.warnShown && this.shiftT >= impactT - 0.34) {
          b.warnShown = true;
          const wm = new THREE.Mesh(this.warnGeo, this.warnMat);
          wm.position.set(b.floorPos.x, 0.04, b.floorPos.z);
          wm.rotation.y = (i * 0.45) % Math.PI;
          wm.userData.noBatch = true;
          this.group.add(wm);
          b.warnMesh = wm;
        }
        if (b.warnMesh) {
          const p = 0.75 + 0.25 * Math.sin(this.shiftT * 32);
          b.warnMesh.scale.set(p, 1, 1);
        }

        if (this.shiftT < b.launchT) {
          // Violent resonant rattling on wall brackets before breaking free!
          if (this.shiftT >= b.rattleT) {
            const amp = 0.08 * Math.min(1, (this.shiftT - b.rattleT) / 0.25);
            this.tmpPos.copy(b.wallPos).add(V3(
              Math.sin(this.shiftT * 58 + i * 3) * amp,
              Math.cos(this.shiftT * 64 + i * 5) * amp,
              Math.sin(this.shiftT * 52 + i * 7) * amp * 0.6,
            ));
            this.setBladeInstance(i, this.tmpPos, b.wallQuat);
            matrixDirty = true;
          }
          continue;
        }

        const u = Math.min(1, (this.shiftT - b.launchT) / b.flightDur);
        if (u >= 1) {
          b.landed = true;
          if (b.warnMesh) { b.warnMesh.parent?.remove(b.warnMesh); b.warnMesh = null; }
          this.setBladeInstance(i, b.floorPos, b.floorQuat);
          matrixDirty = true;
          const hit = V3(b.floorPos.x, 0.12, b.floorPos.z);
          fxSparks(hit, STEEL_SPARKS, 9, 4.8, { life: 0.38 });
          fxChips(hit, [0x583c2c, 0x362720, CX.gold], 5);
          fxRing(hit.clone().setY(0.05), 0xdceeff, 0.95, { life: 0.32 } as never);
          if (i % 3 === 0) { cue('draw', 0.55); shake(0.14 * TUNE.shake); }
          continue;
        }

        // Parabolic spinning flight from wall bracket -> wooden floorboards!
        const ease = u * u * (2.2 - 1.2 * u);
        this.tmpPos.lerpVectors(b.wallPos, b.floorPos, ease);
        this.tmpPos.y += Math.sin(u * Math.PI) * b.arcH;
        this.tmpQuat.slerpQuaternions(b.wallQuat, b.floorQuat, Math.min(1, u * 1.15));
        // Crisp 360° airborne blade spin that snaps straight into point-down impale on impact!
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

      // Beat C (1.60..2.65s): North Wall & North Half-Roof shatter outward/downward revealing snowy midnight Xudu!
      if (!this.collapseTriggered && this.shiftT >= 1.60) {
        this.collapseTriggered = true;
        cue('wallBreak', 1.0);
        cue('snowWind', 0.95);
        shake(0.50 * TUNE.shake);
        this.breachOpened = true;
        this.breachRuins.visible = true;
        this.snow.points.visible = true;
        for (const dx of [-10, -4, 2, 8]) {
          const pt = V3(this.L.cx + dx, 3.2, this.L.northWallZ + 0.4);
          this.host.blocks.debris.burst(pt, TIMBER_CHIPS, {
            n: Math.max(8, Math.round(effectLimit(14))), big: 4, speed: 6.2, up: 4.5, spread: 2.2, size: 0.18, floor: -2.0,
          });
          fxSmoke(pt, 0xc4d6ec, 6, { r: 2.2, spd: 2.8, up: 1.4, s: 0.9, life: 1.0 });
        }
      }

      if (this.collapseTriggered) {
        for (const ch of this.collapseChunks) {
          if (ch.fallen) continue;
          const ct = this.shiftT - ch.delay;
          if (ct < 0) continue;
          // Gravity-driven outward-northward plunge so collapsed masonry drops cleanly outside the north breach!
          ch.mesh.position.set(
            ch.basePos.x + ch.vel.x * ct,
            ch.basePos.y + ch.vel.y * ct - 10.5 * ct * ct,
            ch.basePos.z + ch.vel.z * ct,
          );
          ch.mesh.rotation.set(ch.rotVel.x * ct, ch.rotVel.y * ct, ch.rotVel.z * ct);
          if (ch.mesh.position.y < -10.0) {
            ch.fallen = true;
            ch.mesh.visible = false;
          }
        }
        // Smoothly flood cold icy-blue moonlight from the north breach to contrast the warm southern candlelight!
        const coldU = smooth((this.shiftT - 1.65) / 0.85);
        for (const l of this.coldLights) l.intensity = 6.8 * coldU;
      }

      // End of shift (3.90s): lock all 26 blades, register 14 tactical floor cover solids, ensure safe hero/foes!
      if (this.shiftT >= this.shiftDur) {
        this.clearAllWarnings();
        for (let i = 0; i < this.blades.length; i++) {
          this.blades[i].landed = true;
          this.setBladeInstance(i, this.blades[i].floorPos, this.blades[i].floorQuat);
        }
        this.bladeBodyIM.instanceMatrix.needsUpdate = true;
        this.bladeGlintIM.instanceMatrix.needsUpdate = true;
        for (const ch of this.collapseChunks) { ch.fallen = true; ch.mesh.visible = false; }
        this.breachRuins.visible = true;
        this.snow.points.visible = true;
        for (const l of this.coldLights) l.intensity = 6.8;
        this.registerBladeSolids();
        this.ensureHeroSafe();
        this.host.ensureFoesSafe();
        this.shiftActive = false;
        this.shifted = true;
        this.host.setHeroInv(0.75);
      }
    }
  }

  /** Compute blended camera framing during intro reveal or Phase-2 blade-drop & breach collapse; returns null in normal combat. */
  camPose(normal: CxHallCam): CxHallCam | null {
    const L = this.L;
    if (this.introActive) {
      const hp = this.host.heroPos();
      // Low doorway tilt-up: keeps FULL-BODY Liu Bai (head to feet!) cleanly in the lower third, sweeps up across the soaring 3 enclosed walls packed with 26 gleaming horizontal blades, and settles on back-turned Cui Xuan deep in the hall!
      const lowBase = V3(hp.x, 2.35, hp.z + 7.4);
      const lowLook = V3(L.cx, 2.25, L.northWallZ + 1.2);
      const tiltBase = V3(hp.x, 3.05, hp.z + 5.8);
      const tiltLook = V3(L.cx, 3.25, L.northWallZ + 0.6);
      const midBase = V3(hp.x, 7.6, hp.z + 10.2);
      const midLook = V3(L.cx, 1.2, L.bossZ + 2.0);

      if (this.introT < 1.25) {
        const p = smooth(this.introT / 1.25);
        return {
          base: lowBase.clone().lerp(tiltBase, p),
          look: lowLook.clone().lerp(tiltLook, p),
          fov: 56 - 2 * p,
        };
      }
      if (this.introT < 1.78) {
        const p = smooth((this.introT - 1.25) / 0.53);
        return {
          base: tiltBase.clone().lerp(midBase, p),
          look: tiltLook.clone().lerp(midLook, p),
          fov: 54 - 4 * p,
        };
      }
      const p = smooth((this.introT - 1.78) / (this.introDur - 1.78));
      return {
        base: midBase.clone().lerp(normal.base, p),
        look: midLook.clone().lerp(normal.look, p),
        fov: 50 + (normal.fov - 50) * p,
      };
    }

    if (this.shiftActive) {
      // Wide theatrical framing:
      //  - Beat 1 (0..1.55s): INSIDE the enclosed warm hall (below roof rafters!) showing all 3 blade walls detaching & spinning down into the wooden floor!
      //  - Beat 2 (1.55..2.65s): sweeps smoothly as the North Wall + Roof shatter outward, revealing snowy midnight Xudu & the full winter moon for the VERY FIRST TIME!
      //  - Beat 3 (2.65..3.35s): crisp half-beat payoff hold of the half-cold-moonlight / half-warm-candlelight blade array + snowy Xudu skyline!
      const dropBase = V3(L.cx, 5.5, L.southZ + 4.4);
      const dropLook = V3(L.cx, 1.6, L.northWallZ + 6.5);
      const holdBase = V3(L.cx, 7.4, L.southZ + 4.8);
      const holdLook = V3(L.cx, 2.2, L.northWallZ - 14.0);
      const wideFov = 55;

      if (this.shiftT < 0.42) {
        const p = smooth(this.shiftT / 0.42);
        return {
          base: normal.base.clone().lerp(dropBase, p),
          look: normal.look.clone().lerp(dropLook, p),
          fov: normal.fov + (wideFov - normal.fov) * p,
        };
      }
      if (this.shiftT < 1.55) {
        return { base: dropBase.clone(), look: dropLook.clone(), fov: wideFov };
      }
      if (this.shiftT < 2.65) {
        const p = smooth((this.shiftT - 1.55) / 1.10);
        return {
          base: dropBase.clone().lerp(holdBase, p),
          look: dropLook.clone().lerp(holdLook, p),
          fov: wideFov,
        };
      }
      if (this.shiftT < 3.35) {
        return { base: holdBase.clone(), look: holdLook.clone(), fov: wideFov };
      }
      const p = smooth((this.shiftT - 3.35) / (this.shiftDur - 3.35));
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
      bladesLanded: this.blades.filter(b => b.landed).length,
      breachOpened: this.breachOpened,
    };
  }

  dispose() {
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
