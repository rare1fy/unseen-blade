// 曲巷伏道 · 伏墙部件（封死的偏棚：新补土墙 + 平草顶披檐 + 先手塌 / 自己炸两种动画）
// 通用组件，不引用任何地点专属文件（保持 indoorLoadOrder 洁净）。
import * as THREE from 'three';
import { VoxWorld } from '../look/voxkit';
import { CELL } from '../bestiary/kit';
import { M } from '../scenes/props';
import { WALL } from '../asm/arena';
import { V3 } from '../engine/world';
import { fxSmoke, fxChips, fxRing } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';

export type AmbushWallOutcome = 'broken' | 'burst';

export interface AmbushWallVisual {
  wallPivot: THREE.Group;
  eaveGroup: THREE.Group;
  rubble: THREE.Group;
  seam: THREE.Mesh;
  alleySign: 1 | -1;
  edgeLocalZ: number;
  outcome: AmbushWallOutcome | null;
  animT: number;
  dur: number;
  dustDone: boolean;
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
  // 平草顶披檐：一整块横平竖直的板 + 檐口两格台阶收边
  thatch: 0x948466,
  thatchL: 0xaa9878,
  thatchD: 0x6a5c46,
  rubble: 0xb89e74,
  rubbleD: 0x8a7658,
};

function buildVoxGroup(vw: VoxWorld): THREE.Group {
  const g = new THREE.Group();
  for (const m of vw.build({ rim: 0.3, edge: 0.16, ground: false })) g.add(m);
  return g;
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

  // 1) 新补薄土墙（立在靠巷子那一侧的格边上，绕墙脚 edgeLocalZ 旋转倒塌 / 炸开）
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

  return {
    wallPivot,
    eaveGroup,
    rubble,
    seam,
    alleySign,
    edgeLocalZ,
    outcome: null,
    animT: -1,
    dur: 0.42,
    dustDone: false,
  };
}

/** 触发伏墙塌（broken，朝里倒）或炸（burst，朝巷子炸开）的初始特效 */
export function startAmbushWallAnim(
  vis: AmbushWallVisual,
  outcome: AmbushWallOutcome,
  center: THREE.Vector3,
  alleyDir: readonly [number, number],
) {
  vis.outcome = outcome;
  vis.animT = 0;
  vis.dur = outcome === 'broken' ? 0.42 : 0.38;
  vis.dustDone = false;
  vis.seam.visible = false;

  cue('wallBreak', 1);
  shake(outcome === 'burst' ? 0.36 : 0.26);

  const ax = alleyDir[0], az = alleyDir[1];
  const mouth = V3(center.x + ax * 0.65, 0.45, center.z + az * 0.65);

  if (outcome === 'broken') {
    // 先手塌：烟尘浓在豁口里，碎土块往里收
    fxSmoke(center.clone().setY(0.55), 0xb8a484, 18, { r: 1.55, spd: 1.35, up: 1.0, s: 0.56, life: 1.05 });
    fxChips(center.clone().setY(1.1), [AW_COL.mud, AW_COL.mudD, AW_COL.thatch], 20, { speed: 3.4, up: 2.0 });
    fxRing(mouth.clone().setY(0.06), 0xdce6f2, 2.2, { life: 0.55 });
  } else {
    // 自己炸：墙板朝巷子爆开，烟尘与土块往巷子外飞
    const outAt = V3(center.x + ax * 1.35, 0.85, center.z + az * 1.35);
    fxSmoke(mouth.clone().setY(0.6), 0xb8a07e, 20, { r: 1.75, spd: 2.2, up: 1.15, s: 0.62, life: 1.1 });
    fxChips(outAt, [AW_COL.mud, AW_COL.mudD, AW_COL.thatch, AW_COL.wood], 26, { speed: 5.2, up: 2.6 });
    fxRing(mouth.clone().setY(0.07), 0xff8a50, 2.8, { life: 0.55 });
  }
}

/** 推进伏墙塌 / 炸的逐帧动画，返回是否已演完 */
export function stepAmbushWallAnim(
  vis: AmbushWallVisual,
  dt: number,
  center: THREE.Vector3,
  alleyDir: readonly [number, number],
): boolean {
  if (vis.animT < 0 || !vis.outcome) return false;
  vis.animT += dt;
  const k = Math.min(1, vis.animT / vis.dur);
  const s = vis.alleySign;

  if (vis.outcome === 'broken') {
    // 先手塌：薄墙朝里倒（top 朝 -s*Z），披檐跟着掉进豁口压住人
    const fallK = Math.min(1, k / 0.72);
    const e = fallK * fallK;
    vis.wallPivot.rotation.x = -s * 1.38 * e;
    vis.wallPivot.position.y = -0.25 * e;
    vis.eaveGroup.position.y = -2.65 * e;
    vis.eaveGroup.position.z = -s * 0.35 * e;
    vis.eaveGroup.rotation.x = -s * 0.24 * e;
    if (k >= 0.42 && !vis.rubble.visible) {
      vis.rubble.visible = true;
    }
    if (k >= 0.78 && !vis.dustDone) {
      vis.dustDone = true;
      vis.wallPivot.visible = false;
      vis.eaveGroup.visible = false;
      fxSmoke(center.clone().setY(0.35), 0xa89678, 12, { r: 1.4, spd: 1.1, up: 0.6, s: 0.48, life: 0.85 });
    }
  } else {
    // 自己炸：墙板朝巷子猛炸出去，披檐掀飞
    const blastK = Math.min(1, k / 0.72);
    const e = 1 - Math.pow(1 - blastK, 3);
    vis.wallPivot.rotation.x = s * 1.48 * e;
    vis.wallPivot.position.z = vis.edgeLocalZ + s * 0.78 * e;
    vis.wallPivot.position.y = 0.24 * Math.sin(blastK * Math.PI) - 0.32 * blastK;
    vis.eaveGroup.position.y = 0.95 * blastK - 1.65 * blastK * blastK;
    vis.eaveGroup.position.z = s * 1.65 * e;
    vis.eaveGroup.rotation.x = s * 0.62 * e;
    if (k >= 0.32 && !vis.rubble.visible) {
      vis.rubble.visible = true;
    }
    if (k >= 0.75 && !vis.dustDone) {
      vis.dustDone = true;
      vis.wallPivot.visible = false;
      vis.eaveGroup.visible = false;
      const ax = alleyDir[0], az = alleyDir[1];
      fxChips(V3(center.x + ax * 1.4, 0.5, center.z + az * 1.4), [AW_COL.mud, AW_COL.thatch], 12, { speed: 3.5, up: 1.2 });
    }
  }

  return k >= 1;
}
