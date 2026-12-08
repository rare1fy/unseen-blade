// 曲巷伏道 · 伏墙部件（封死的偏棚：新补土墙 + 平草顶披檐 + 先手塌 / 自己炸碎块飞散与自然柔烟）
// 通用组件，不引用任何地点专属文件（保持 indoorLoadOrder 洁净）。
import * as THREE from 'three';
import { VoxWorld } from '../look/voxkit';
import { CELL } from '../bestiary/kit';
import { M } from '../scenes/props';
import { WALL } from '../asm/arena';
import { V3, TAU } from '../engine/world';
import { fxChips } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';

export type AmbushWallOutcome = 'broken' | 'burst';

interface ShatterChunk {
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  hx: number;
  hy: number;
  hz: number;
  bounces: number;
  settled: boolean;
  restDur: number;
  age: number;
}

interface SoftDustPuff {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  s0: number;
  s1: number;
  baseAlpha: number;
  spin: number;
  age: number;
  life: number;
}

export interface AmbushWallVisual {
  wallPivot: THREE.Group;
  eaveGroup: THREE.Group;
  rubble: THREE.Group;
  chunksGroup: THREE.Group;
  dustGroup: THREE.Group;
  seam: THREE.Mesh;
  alleySign: 1 | -1;
  edgeLocalZ: number;
  width: number;
  depth: number;
  wallHeightM: number;
  outcome: AmbushWallOutcome | null;
  animT: number;
  dur: number;
  chunksActive: boolean;
  chunks: ShatterChunk[];
  dust: SoftDustPuff[];
}

const AW_COL = {
  // 新补土墙：比两边旧墙（0xa88a60 / 0xc8b99c）新一号、浅一号，横平竖直配横向草筋带
  mud: 0xd2b88a,
  mudL: 0xe0c89c,
  mudD: 0xb69c70,
  straw: 0xc6a65a,
  strawD: 0x9c8044,
  foot: 0x8e7e68,
  footD: 0x726450,
  post: 0x4c3828,
  wood: 0x6c5238,
  woodL: 0x866848,
  // 平草顶披檐：一整块横平竖直的板 + 檐口两格台阶收边
  thatch: 0x948466,
  thatchL: 0xaa9878,
  thatchD: 0x6a5c46,
  rubble: 0xb89e74,
  rubbleD: 0x8a7658,
};

let sharedDustTex: THREE.Texture | null = null;

/** Smooth, natural radial-fBm translucent dust cloud DataTexture (never square pixel blocks, zero DOM canvas needed). */
function getSoftDustTex(): THREE.Texture {
  if (sharedDustTex) return sharedDustTex;
  const W = 64, H = 64;
  const d = new Uint8Array(W * H * 4);
  const hash = (x: number, y: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const vnoise = (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy), b = hash(ix + 1, iy);
    const c = hash(ix, iy + 1), e = hash(ix + 1, iy + 1);
    return (a + (b - a) * ux) * (1 - uy) + (c + (e - c) * ux) * uy;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const nx = (x + 0.5) / (W * 0.5) - 1;
      const ny = (y + 0.5) / (H * 0.5) - 1;
      const r = Math.hypot(nx, ny);
      const fbm = vnoise(nx * 2.5 + 4.1, ny * 2.5 + 2.7) * 0.62
        + vnoise(nx * 5.2 + 1.3, ny * 5.2 + 6.9) * 0.38;
      // Soft billowing cloud silhouette: smooth radial decay modulated by gentle organic cloud puffs
      const radial = Math.max(0, 1 - r);
      const soft = radial * radial * (3 - 2 * radial);
      const density = soft * (0.58 + 0.58 * fbm);
      const k = (y * W + x) * 4;
      d[k] = 246;
      d[k + 1] = 236;
      d[k + 2] = 216;
      d[k + 3] = Math.round(Math.max(0, Math.min(1, density)) * 235);
    }
  }
  const tex = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  sharedDustTex = tex;
  return sharedDustTex;
}

function buildVoxGroup(vw: VoxWorld): THREE.Group {
  const g = new THREE.Group();
  for (const m of vw.build({ rim: 0.3, edge: 0.16, ground: false })) g.add(m);
  return g;
}

/** Deterministic PRNG for repeatable virtual-clock shatter choreography. */
function detRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Build one strictly orthogonal centered voxel block chunk (zero diagonal stairs, zero per-voxel speckles, zero smooth curves). */
function buildChunkMesh(
  kind: 'mud' | 'wood' | 'thatch',
  wxCells: number,
  wyCells: number,
  wzCells: number,
): { group: THREE.Group; hx: number; hy: number; hz: number } {
  const vw = new VoxWorld(CELL);
  const x0 = -Math.floor(wxCells / 2);
  const x1 = x0 + wxCells - 1;
  const y0 = -Math.floor(wyCells / 2);
  const y1 = y0 + wyCells - 1;
  const z0 = -Math.floor(wzCells / 2);
  const z1 = z0 + wzCells - 1;

  if (kind === 'mud') {
    // Chunky rammed-earth block with layered base, pale cap, and horizontal straw band
    vw.box(x0, y0, z0, x1, y1, z1, AW_COL.mud);
    vw.box(x0, y0, z0, x1, Math.min(y1, y0 + 1), z1, AW_COL.mudD);
    vw.box(x0, y1, z0, x1, y1, z1, AW_COL.mudL);
    if (wyCells >= 6) {
      const sy = y0 + Math.floor(wyCells * 0.5);
      vw.box(x0, sy, z0, x1, Math.min(y1 - 1, sy + 1), z1, AW_COL.straw);
    }
  } else if (kind === 'wood') {
    // Orthogonal structural plank / beam with dark core and lighter grain face
    vw.box(x0, y0, z0, x1, y1, z1, AW_COL.wood);
    vw.box(x0, y0, z0, x1, y0, z1, AW_COL.post);
    vw.box(x0, y1, z0, x1, y1, z1, AW_COL.woodL);
  } else {
    // Orthogonal flat thatch roof slab with timber underside & bamboo battens
    vw.box(x0, y0, z0, x1, y0, z1, AW_COL.wood);
    vw.box(x0, Math.min(y1, y0 + 1), z0, x1, y1, z1, AW_COL.thatch);
    vw.box(x0, y1, z0, x1, y1, z1, AW_COL.thatchL);
    if (wxCells >= 8) {
      const bx = x0 + Math.floor(wxCells * 0.45);
      vw.box(bx, y1, z0, Math.min(x1, bx + 1), y1, z1, AW_COL.thatchD);
    }
  }

  const group = buildVoxGroup(vw);
  // Center exact bounding box around (0, 0, 0) so rotation & exact ground support height never float or sink
  const cx = ((x0 + x1 + 1) * 0.5) * CELL;
  const cy = ((y0 + y1 + 1) * 0.5) * CELL;
  const cz = ((z0 + z1 + 1) * 0.5) * CELL;
  for (const ch of group.children) {
    ch.position.set(-cx, -cy, -cz);
  }
  return {
    group,
    hx: (wxCells * CELL) * 0.5,
    hy: (wyCells * CELL) * 0.5,
    hz: (wzCells * CELL) * 0.5,
  };
}

const _rotM = new THREE.Matrix4();
const _rotE = new THREE.Euler();

/** Exact vertical half-extent of a rotated orthogonal box (hx, hy, hz) so lowest corner sits cleanly at y = 0. */
function rotatedSupportY(rx: number, ry: number, rz: number, hx: number, hy: number, hz: number): number {
  _rotE.set(rx, ry, rz, 'XYZ');
  _rotM.makeRotationFromEuler(_rotE);
  const e = _rotM.elements;
  return Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz;
}

/** Nearest right-angle snap for clean flat ground resting (0 gap, 0 ground penetration). */
function snapRightAngle(rad: number): number {
  const q = Math.PI * 0.5;
  return Math.round(rad / q) * q;
}

/**
 * 构建一处伏墙（三格宽新补土墙 + 盖住一格深空当的平草顶披檐 + 塌后低矮碎砖堆）。
 * 坐标系：Piece.g 局部系（局部 X 沿墙长，局部 Z 垂直墙面，alleySign * +Z 朝巷子）。
 */
export function buildAmbushWall(
  w: number,
  d: number,
  alleySign: 1 | -1,
  wallH: number,
): AmbushWallVisual {
  const half = Math.round(w / CELL / 2);
  const halfD = Math.round(d / CELL / 2);
  const T = M(WALL.thick);
  const H = Math.min(44, Math.max(36, M(wallH) - 6));
  const edgeLocalZ = alleySign * (d / 2 - WALL.thick / 2);
  const zLo = -Math.floor(T / 2);
  const zHi = T - Math.floor(T / 2) - 1;
  const alleyFaceZ = alleySign > 0 ? zHi : zLo;

  // 1) 新补薄土墙（立在靠巷子那一侧的格边上；未破前完好呈现，破/炸时立即切换为多块碎裂大块体）
  const wv = new VoxWorld(CELL);
  // 石土基础（y = 0..2）
  wv.box(-half, 0, zLo, half - 1, 2, zHi, AW_COL.foot);
  wv.box(-half, 0, zLo, half - 1, 0, zHi, AW_COL.footD);
  // 新补土墙主体（y = 3..H-1，纯整块大面，无随机碎点）
  wv.box(-half, 3, zLo, half - 1, H - 1, zHi, AW_COL.mud);
  wv.box(-half, 3, zLo, half - 1, 4, zHi, AW_COL.mudD);
  wv.box(-half, H - 1, zLo, half - 1, H - 1, zHi, AW_COL.mudL);
  // 几道横向草筋带（水平整条，读出「新补薄泥草墙」质感）
  for (const by of [10, 19, 28, 37]) {
    if (by + 1 >= H - 1) continue;
    wv.box(-half + 2, by, zLo, half - 3, by + 1, zHi, AW_COL.straw);
    wv.box(-half + 2, by, alleyFaceZ, half - 3, by, alleyFaceZ, AW_COL.strawD);
  }
  // 两端贴旧墙的竖向立木收口柱
  wv.box(-half, 3, zLo, -half + 1, H - 1, zHi, AW_COL.post);
  wv.box(half - 2, 3, zLo, half - 1, H - 1, zHi, AW_COL.post);
  // 中缝浅凹槽（砍击裂缝由此展开，未砍时不扎眼）
  for (let y = 6; y < H - 5; y++) {
    wv.set(0, y, alleyFaceZ, null);
  }

  const wallPivot = new THREE.Group();
  wallPivot.position.set(0, 0, edgeLocalZ);
  wallPivot.add(buildVoxGroup(wv));

  // 裂缝高亮片（挂在墙面上；空墙永不变亮，有人墙砍 1/2 刀时变宽变亮）
  const seam = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, Math.max(0.9, (H - 10) * CELL), Math.max(0.11, (T + 1) * CELL)),
    new THREE.MeshBasicMaterial({
      color: 0xc2b69e,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  seam.position.set(0, (H * 0.48) * CELL, 0);
  seam.renderOrder = 3;
  wallPivot.add(seam);

  // 2) 平草顶披檐（覆盖整块 1 格深空当，从上往下完全看不见里面；檐口两格正交台阶收边，无斜线阶梯）
  const ev = new VoxWorld(CELL);
  const bayLo = -halfD;
  const bayHi = halfD - 1;
  // 檐下承托横梁（前后两根）
  ev.box(-half, H - 1, bayLo, half - 1, H, bayLo + 1, AW_COL.post);
  ev.box(-half, H - 1, bayHi - 1, half - 1, H, bayHi, AW_COL.wood);
  // 整块平草顶板（严格盖满 [-half..half-1] × [bayLo..bayHi]）
  ev.box(-half, H + 1, bayLo, half - 1, H + 3, bayHi, AW_COL.thatch);
  ev.box(-half, H + 3, bayLo, half - 1, H + 3, bayHi, AW_COL.thatchL);
  // 正交压檐竹木横条（清晰的大块韵律，不碎点）
  for (let x = -half + 6; x <= half - 7; x += 14) {
    ev.box(x, H + 3, bayLo, x + 1, H + 3, bayHi, AW_COL.thatchD);
  }
  // 朝巷子一侧的檐口两格台阶收边（横平竖直两档收边）
  if (alleySign > 0) {
    ev.box(-half, H, bayHi + 1, half - 1, H + 1, bayHi + 2, AW_COL.thatchD);
    ev.box(-half, H + 1, bayHi + 1, half - 1, H + 1, bayHi + 2, AW_COL.thatch);
    ev.box(-half, H + 2, bayHi + 1, half - 1, H + 2, bayHi + 1, AW_COL.thatchL);
  } else {
    ev.box(-half, H, bayLo - 2, half - 1, H + 1, bayLo - 1, AW_COL.thatchD);
    ev.box(-half, H + 1, bayLo - 2, half - 1, H + 1, bayLo - 1, AW_COL.thatch);
    ev.box(-half, H + 2, bayLo - 1, half - 1, H + 2, bayLo - 1, AW_COL.thatchL);
  }
  const eaveGroup = buildVoxGroup(ev);

  // 3) 塌 / 炸后留在豁口里的低矮碎砖堆（总高 <= 4 格 = 0.28 m <= 0.35 m，绝不挡路或挡镜头）
  const rv = new VoxWorld(CELL);
  const backZ0 = alleySign > 0 ? bayLo + 1 : 2;
  const backZ1 = alleySign > 0 ? -2 : bayHi - 1;
  rv.box(-half + 3, 0, backZ0, -10, 2, backZ1, AW_COL.rubbleD);
  rv.box(-half + 6, 3, backZ0 + 1, -14, 3, backZ1 - 1, AW_COL.rubble);
  rv.box(8, 0, backZ0, half - 4, 2, backZ1, AW_COL.rubble);
  rv.box(12, 3, backZ0 + 1, half - 8, 3, backZ1 - 1, AW_COL.rubbleD);
  // 豁口中央只留薄薄一层散碎土块与折断草席（高 1~2 格 = 0.14 m）
  rv.box(-8, 0, backZ0 + 2, 6, 1, backZ1 - 2, AW_COL.rubbleD);
  rv.box(-4, 1, backZ0 + 3, 3, 1, backZ1 - 3, AW_COL.thatchD);
  const rubble = buildVoxGroup(rv);
  rubble.visible = false;

  const chunksGroup = new THREE.Group();
  chunksGroup.name = 'ambushWallChunks';
  const dustGroup = new THREE.Group();
  dustGroup.name = 'ambushWallDust';

  return {
    wallPivot,
    eaveGroup,
    rubble,
    chunksGroup,
    dustGroup,
    seam,
    alleySign,
    edgeLocalZ,
    width: w,
    depth: d,
    wallHeightM: H * CELL,
    outcome: null,
    animT: -1,
    dur: 0.42,
    chunksActive: false,
    chunks: [],
    dust: [],
  };
}

/** Dispose dynamically spawned shatter chunks and soft dust sprites cleanly. */
function clearDynamicShatter(vis: AmbushWallVisual) {
  for (const ch of vis.chunks) {
    ch.mesh.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach(mt => mt.dispose());
        else (m.material as THREE.Material | undefined)?.dispose();
      }
    });
    vis.chunksGroup.remove(ch.mesh);
  }
  vis.chunks.length = 0;

  for (const dp of vis.dust) {
    dp.mat.dispose();
    vis.dustGroup.remove(dp.sprite);
  }
  vis.dust.length = 0;
  vis.chunksActive = false;
}

/** Dispose all GPU resources owned by an ambush wall visual (called by RoomPieces.dispose). */
export function disposeAmbushWall(vis: AmbushWallVisual) {
  clearDynamicShatter(vis);
}

/** Spawn 15 distinct orthogonal voxel-block chunks (rammed earth, timber planks, thatch roof slabs) + soft natural dust clouds. */
function spawnShatterPieces(vis: AmbushWallVisual, outcome: AmbushWallOutcome) {
  clearDynamicShatter(vis);
  const s = vis.alleySign;
  const hw = vis.width * 0.5;
  const wallH = vis.wallHeightM;
  const rng = detRand(outcome === 'burst' ? 40917 : 27183);

  // Blueprint of 15 big orthogonal blocks spanning the wall face & flat thatch roof
  const specs: Array<{
    kind: 'mud' | 'wood' | 'thatch';
    xFrac: number;
    yFrac: number;
    zLocal: number;
    wx: number;
    wy: number;
    wz: number;
  }> = [
    // 6 rammed earth wall blocks (lower & upper rows along wall face)
    { kind: 'mud',    xFrac: -0.72, yFrac: 0.28, zLocal: vis.edgeLocalZ, wx: 13, wy: 9,  wz: 4 },
    { kind: 'mud',    xFrac: -0.20, yFrac: 0.34, zLocal: vis.edgeLocalZ, wx: 11, wy: 10, wz: 4 },
    { kind: 'mud',    xFrac:  0.34, yFrac: 0.26, zLocal: vis.edgeLocalZ, wx: 12, wy: 8,  wz: 4 },
    { kind: 'mud',    xFrac:  0.76, yFrac: 0.38, zLocal: vis.edgeLocalZ, wx: 10, wy: 9,  wz: 4 },
    { kind: 'mud',    xFrac: -0.45, yFrac: 0.72, zLocal: vis.edgeLocalZ, wx: 12, wy: 8,  wz: 4 },
    { kind: 'mud',    xFrac:  0.16, yFrac: 0.74, zLocal: vis.edgeLocalZ, wx: 11, wy: 9,  wz: 4 },
    // 4 wooden structural planks / posts (end posts + horizontal roof beams)
    { kind: 'wood',   xFrac: -0.84, yFrac: 0.58, zLocal: vis.edgeLocalZ, wx: 3,  wy: 15, wz: 3 },
    { kind: 'wood',   xFrac:  0.84, yFrac: 0.55, zLocal: vis.edgeLocalZ, wx: 3,  wy: 14, wz: 3 },
    { kind: 'wood',   xFrac: -0.32, yFrac: 0.94, zLocal: vis.edgeLocalZ * 0.6, wx: 16, wy: 3, wz: 3 },
    { kind: 'wood',   xFrac:  0.38, yFrac: 0.94, zLocal: vis.edgeLocalZ * 0.5, wx: 15, wy: 3, wz: 3 },
    // 5 thatched roof slabs breaking up the flat lean-to canopy
    { kind: 'thatch', xFrac: -0.72, yFrac: 1.04, zLocal: 0.05 * s,  wx: 13, wy: 3, wz: 11 },
    { kind: 'thatch', xFrac: -0.26, yFrac: 1.05, zLocal: -0.10 * s, wx: 12, wy: 3, wz: 10 },
    { kind: 'thatch', xFrac:  0.18, yFrac: 1.04, zLocal: 0.12 * s,  wx: 13, wy: 3, wz: 11 },
    { kind: 'thatch', xFrac:  0.66, yFrac: 1.05, zLocal: -0.06 * s, wx: 12, wy: 3, wz: 10 },
    { kind: 'thatch', xFrac:  0.00, yFrac: 0.98, zLocal: 0.45 * s,  wx: 14, wy: 3, wz: 7  },
  ];

  const isBurst = outcome === 'burst';
  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    const built = buildChunkMesh(sp.kind, sp.wx, sp.wy, sp.wz);
    const x0 = sp.xFrac * (hw - 0.35);
    const y0 = Math.max(built.hy + 0.05, sp.yFrac * wallH);
    const z0 = sp.zLocal;

    let vx: number, vy: number, vz: number;
    let vrx: number, vry: number, vrz: number;

    if (isBurst) {
      // Burst outward into the alley as scattered individual chunks (never one flat slab over the hero's head!)
      const forwardBase = sp.kind === 'thatch' ? 1.8 : sp.kind === 'wood' ? 3.2 : 3.5;
      const forward = forwardBase + rng() * 2.1 + (1 - Math.abs(sp.xFrac)) * 0.7;
      vx = sp.xFrac * (1.2 + rng() * 1.4) + (rng() - 0.5) * 0.8;
      // Keep vertical arcs moderate so chunks scatter vividly across the alley without blocking the camera
      vy = (sp.kind === 'thatch' ? 1.4 : 1.8) + rng() * 1.6;
      vz = s * forward;
      vrx = s * (3.2 + rng() * 4.5);
      vry = (rng() - 0.5) * 5.2;
      vrz = (rng() - 0.5) * 4.6;
    } else {
      // Preemptive collapse: shatter inward into the alcove as distinct falling chunks (never one intact falling wall!)
      const inwardBase = sp.kind === 'thatch' ? 0.35 : 0.95;
      const inward = inwardBase + rng() * 1.15;
      vx = sp.xFrac * (0.45 + rng() * 0.65) + (rng() - 0.5) * 0.55;
      vy = (sp.kind === 'thatch' ? 0.4 : 0.9) + rng() * 0.9;
      vz = -s * inward;
      vrx = -s * (2.6 + rng() * 3.8);
      vry = (rng() - 0.5) * 3.8;
      vrz = (rng() - 0.5) * 3.4;
    }

    built.group.position.set(x0, y0, z0);
    vis.chunksGroup.add(built.group);
    vis.chunks.push({
      mesh: built.group,
      x: x0, y: y0, z: z0,
      vx, vy, vz,
      rx: (rng() - 0.5) * 0.15,
      ry: (rng() - 0.5) * 0.15,
      rz: (rng() - 0.5) * 0.15,
      vrx, vry, vrz,
      hx: built.hx, hy: built.hy, hz: built.hz,
      bounces: 0,
      settled: false,
      restDur: 1.55 + rng() * 0.55,
      age: 0,
    });
  }

  // Spawn 16 natural soft translucent dissipating dust clouds (smooth radial fBm, never square blocks!)
  const dustTex = getSoftDustTex();
  const dustCount = isBurst ? 16 : 14;
  for (let i = 0; i < dustCount; i++) {
    const tFrac = (i / (dustCount - 1)) * 2 - 1;
    const mat = new THREE.SpriteMaterial({
      map: dustTex,
      color: i % 3 === 0 ? 0xc2ab8a : i % 3 === 1 ? 0xd2be9e : 0xb49c7c,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    mat.rotation = rng() * TAU;
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 10;
    const px = tFrac * (hw - 0.25) + (rng() - 0.5) * 0.45;
    const py = 0.45 + rng() * (wallH * 0.72);
    const pz = vis.edgeLocalZ + (isBurst ? s * (0.20 + rng() * 0.65) : -s * (0.10 + rng() * 0.45));
    const s0 = 1.05 + rng() * 0.65;
    const s1 = s0 * (2.1 + rng() * 0.7);
    sprite.position.set(px, py, pz);
    sprite.scale.set(s0, s0, 1);
    vis.dustGroup.add(sprite);
    vis.dust.push({
      sprite,
      mat,
      x: px, y: py, z: pz,
      vx: tFrac * (isBurst ? 1.1 : 0.45) + (rng() - 0.5) * 0.7,
      vy: 0.45 + rng() * 0.75,
      vz: isBurst ? s * (1.2 + rng() * 2.1) : -s * (0.3 + rng() * 0.7),
      s0,
      s1,
      baseAlpha: isBurst ? (0.36 + rng() * 0.14) : (0.32 + rng() * 0.14),
      spin: (rng() - 0.5) * 0.85,
      age: 0,
      life: 1.05 + rng() * 0.55,
    });
  }

  vis.chunksActive = true;
}

/** 触发伏墙塌（broken，朝里碎塌）或炸（burst，朝巷子炸碎）的初始特效 */
export function startAmbushWallAnim(
  vis: AmbushWallVisual,
  outcome: AmbushWallOutcome,
  center: THREE.Vector3,
  alleyDir: readonly [number, number],
) {
  vis.outcome = outcome;
  vis.animT = 0;
  vis.dur = outcome === 'broken' ? 0.42 : 0.38;
  vis.seam.visible = false;
  // Immediately replace the intact wall & eave with shattering orthogonal voxel chunks + soft natural dust
  vis.wallPivot.visible = false;
  vis.eaveGroup.visible = false;
  vis.rubble.visible = true;

  spawnShatterPieces(vis, outcome);

  cue('wallBreak', 1);
  shake(outcome === 'burst' ? 0.34 : 0.24);

  // Small secondary flying debris chips (no glowing ground ring, no solid white flash!)
  const ax = alleyDir[0], az = alleyDir[1];
  if (outcome === 'broken') {
    fxChips(center.clone().setY(1.0), [AW_COL.mud, AW_COL.mudD, AW_COL.thatch], 12, { speed: 2.8, up: 1.6 });
  } else {
    const outAt = V3(center.x + ax * 1.1, 0.85, center.z + az * 1.1);
    fxChips(outAt, [AW_COL.mud, AW_COL.mudD, AW_COL.thatch, AW_COL.wood], 16, { speed: 4.2, up: 2.2 });
  }
}

/** Simulate shattering chunks (gravity, exact non-clipping/non-floating landing, ground rest, clean fade) and soft dust. */
export function stepAmbushWallChunks(vis: AmbushWallVisual, dt: number): boolean {
  if (!vis.chunksActive) return false;
  const step = Math.min(0.05, Math.max(0, dt));
  let anyAlive = false;

  const GRAV = 15.2;
  for (const ch of vis.chunks) {
    ch.age += step;
    if (!ch.settled) {
      ch.vy -= GRAV * step;
      const drag = Math.exp(-0.45 * step);
      ch.vx *= drag;
      ch.vz *= drag;
      ch.x += ch.vx * step;
      ch.y += ch.vy * step;
      ch.z += ch.vz * step;
      ch.rx += ch.vrx * step;
      ch.ry += ch.vry * step;
      ch.rz += ch.vrz * step;

      const supY = rotatedSupportY(ch.rx, ch.ry, ch.rz, ch.hx, ch.hy, ch.hz);
      if (ch.y <= supY) {
        ch.y = supY;
        if (ch.bounces < 1 && Math.abs(ch.vy) > 1.35) {
          ch.bounces++;
          ch.vy = -ch.vy * 0.22;
          ch.vx *= 0.48;
          ch.vz *= 0.48;
          ch.vrx *= 0.35;
          ch.vry *= 0.35;
          ch.vrz *= 0.35;
        } else {
          // Settle cleanly flush on y = 0 (exact nearest 90° flat orientation -> zero gap, zero penetration)
          ch.settled = true;
          ch.vx = 0; ch.vy = 0; ch.vz = 0;
          ch.vrx = 0; ch.vry = 0; ch.vrz = 0;
          ch.rx = snapRightAngle(ch.rx);
          ch.rz = snapRightAngle(ch.rz);
          ch.y = rotatedSupportY(ch.rx, ch.ry, ch.rz, ch.hx, ch.hy, ch.hz);
        }
      }
      ch.mesh.position.set(ch.x, ch.y, ch.z);
      ch.mesh.rotation.set(ch.rx, ch.ry, ch.rz);
      ch.mesh.scale.setScalar(1);
      ch.mesh.visible = true;
      anyAlive = true;
    } else {
      // Rest solidly on ground until restDur, then smoothly shrink/sink cleanly over 0.45 s
      const fadeDur = 0.45;
      const fadeStart = ch.restDur;
      if (ch.age < fadeStart) {
        ch.mesh.position.set(ch.x, ch.y, ch.z);
        ch.mesh.rotation.set(ch.rx, ch.ry, ch.rz);
        ch.mesh.scale.setScalar(1);
        ch.mesh.visible = true;
        anyAlive = true;
      } else if (ch.age < fadeStart + fadeDur) {
        const u = (ch.age - fadeStart) / fadeDur;
        const sc = Math.max(0.01, 1 - u * u);
        // Keep bottom resting on y = 0 while shrinking so it never floats!
        const supY = rotatedSupportY(ch.rx, ch.ry, ch.rz, ch.hx, ch.hy, ch.hz);
        ch.mesh.position.set(ch.x, supY * sc, ch.z);
        ch.mesh.rotation.set(ch.rx, ch.ry, ch.rz);
        ch.mesh.scale.setScalar(sc);
        ch.mesh.visible = true;
        anyAlive = true;
      } else {
        ch.mesh.visible = false;
      }
    }
  }

  for (const dp of vis.dust) {
    dp.age += step;
    if (dp.age >= dp.life) {
      dp.sprite.visible = false;
      continue;
    }
    const k = dp.age / dp.life;
    const drag = Math.exp(-2.1 * step);
    dp.vx *= drag;
    dp.vy *= drag;
    dp.vz *= drag;
    dp.x += dp.vx * step;
    dp.y += (dp.vy + 0.18) * step;
    dp.z += dp.vz * step;
    dp.mat.rotation += dp.spin * step;
    const sc = dp.s0 + (dp.s1 - dp.s0) * (1 - Math.pow(1 - k, 2.2));
    const fade = k < 0.12 ? k / 0.12 : Math.pow(1 - (k - 0.12) / 0.88, 1.55);
    dp.sprite.position.set(dp.x, dp.y, dp.z);
    dp.sprite.scale.set(sc, sc, 1);
    dp.mat.opacity = dp.baseAlpha * fade;
    dp.sprite.visible = true;
    anyAlive = true;
  }

  if (!anyAlive) {
    clearDynamicShatter(vis);
  }
  return vis.chunksActive;
}

/** 推进伏墙塌 / 炸的逐帧动画，返回开门结算是否完成（碎块落地滞留由 stepAmbushWallChunks 继续演完） */
export function stepAmbushWallAnim(
  vis: AmbushWallVisual,
  dt: number,
  _center: THREE.Vector3,
  _alleyDir: readonly [number, number],
): boolean {
  if (vis.animT < 0 || !vis.outcome) return false;
  vis.animT += dt;
  stepAmbushWallChunks(vis, dt);
  return vis.animT >= vis.dur;
}
