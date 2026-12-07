// 洛阳铸钱场 M2 高光桥段（「踏像拆链 · 自由砍锁 + 拼刀角力」）：
//   一世界连续四区（23.20 s · ~142 m · 零瞬移切场 · 零闪回），保留任务 B 全部自然火烟夜空（MintSkySystem）与一阶段铜人：
//     1) 0.00–5.20 s 一区·踏像冲锋：严虎砸断窑锁倾倒 15 m 铜人 → 刘白沿铜臂直冲而上（跃沸铜瀑 / 闪坠落铁配重 / 踏肩登桥）
//     2) 5.20–10.80 s 二区·真实自由操控微目标（5.6 s）：交还玩家真实 WASD/摇杆移动 + J 普攻连斩 + K 闪避，亲手斩碎左右两处绞盘铁锁（各 3 刀）释放铜人巨首！
//     3) 10.80–18.40 s 三区·滑链踏首：顺倾斜铁链急滑 J×3 连斩火链 → 踏滚落铜人巨首凌空跃过 10 m 熔铜瀑 → 零穿模滑铲穿过急坠铸铁大梁 → 跃破炉门
//     4) 18.40–23.20 s 四区·地心环形熔铜炉心：J×5 高频连按拼刀推开严虎大钺 → 1.20 s 英雄定格（对峙距 5.26 m）→ 0 像素衔接永久留在全新「地心环形熔铜炉心」二阶段！
import * as THREE from 'three';
import { V3, camera as worldCamera, lightFocus } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { MAP_CELL } from '../asm/roomMaps';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import type { Rect } from '../asm/types';
import type { BattleActor } from '../bestiary/battle';
import type { Blocks } from './blocks';
import type { Solids, Solid } from './solids';
import type { UiLayer } from '../ui3d/layer';
import type { BtnName } from './input';
import { CineShotPlayer, type CineShotImpulse, type CineShotKnot, type CineShotPose } from './cineShot';
import { CINE_LENS } from '../look/cineLens';
import { GRADE } from '../look/post';
import {
  SetpieceQteChain,
  type SetpieceQteHudState,
  type SetpieceQteInputSnap,
  type SetpieceQteMode,
  type SetpieceQteResult,
} from './setpieceQte';
import { MoltenCopperSystem, DriftingBrickBatch, VoxelBoxBatch } from './elementFx';
import { MintQteChoreo, type MintHeroPoseState } from './mintQteChoreo';
import {
  buildContinuousMintChaseWorld,
  P2_MINT_OFFSET_Z,
  CATWALK_Y,
  CATWALK_LOCKS,
  P2_MINT_CRUCIBLE_LAYOUT,
  type ContinuousMintWorld,
} from './mintChaseStages';
import { MintSkySystem, type MintDramaStage, type MintStageExtra } from '../look/mintSky';
import { setVolumetricSky } from '../look/volumetricClouds';
import { setMintVistaCollapse, updateMintVistaAtmos } from '../asm/luoyang/mint_vista';
import { followShadow } from '../scenes/stage';
import { slashArc } from './slashArc';
import { fxEmbers, fxFlare, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { shake, hitstop } from '../engine/clock';
import { cue } from '../../audio/cues';
import { TUNE } from './tune';

const COL_VOX = 0.12;
const BZ = {
  deep:   0x1b2421,
  dark:   0x283630,
  body:   0x384c42,
  lit:    0x4d6658,
  bright: 0x627e6c,
  patina: 0x3b6a58,
  trim:   0x9c7b3b,
  baked:  0x5e3418,
  bakedL: 0x844418,
  cut0:   0x622408,
  cut1:   0xc84e0a,
  cut2:   0xf47a10,
  cut3:   0xffca34,
};

const BODY_POS = new THREE.Vector3(-0.8, 0, -14.8);
const HEAD_START = new THREE.Vector3(4.85, 0, -14.75);

const SHIFT_DUR = 17.80;
const T_FREE_START = 4.20;
const T_FREE_EXIT_START = 9.80;
const T_ACT3_START = 10.45;
const T_ACT4_START = 12.20;
const T_CLASH_START = 12.80;
const T_FREEZE_START = 15.10;
const T_FREEZE_END = 16.45;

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
  onShiftStart?: () => void;
  onShiftEnd?: () => void;
}

export type MintCam = CineShotPose;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const wrapAngle = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const lerpAngle = (a: number, b: number, t: number) => a + wrapAngle(b - a) * clamp01(t);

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

/** Phase-1 Lying Giant Bronze Colossus Torso & Arm (preserved 100% intact for Phase 1!). */
function buildTorsoAndHand(): THREE.Group {
  const w = new VoxWorld(COL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  bx(24, 2, -6, 30, 14, 6, BZ.cut0);
  bx(25, 3, -5, 31, 13, 5, BZ.cut1, 1);
  bx(28, 4, -4, 31, 12, 4, BZ.cut2, 1);
  bx(29, 5, -2, 31, 10, 2, BZ.cut3, 1);
  bx(10, 0, -16, 26, 15, 16, BZ.body);
  bx(10, 0, -16, 26, 3, 16, BZ.deep);
  bx(12, 16, -14, 24, 18, 14, BZ.lit);
  bx(13, 19, -12, 23, 19, 12, BZ.bright);
  bx(10, 4, 15, 25, 14, 16, BZ.lit);
  bx(10, 4, -16, 25, 14, -15, BZ.dark);
  for (const sz of [-15, 12]) {
    bx(14, 6, sz, 24, 17, sz + 3, BZ.dark);
    bx(16, 18, sz + 1, 22, 19, sz + 2, BZ.trim);
  }
  bx(12, 17, -14, 13, 19, 14, BZ.patina);
  bx(22, 17, -13, 23, 19, 13, BZ.patina);
  bx(-12, 0, -12, 10, 15, 12, BZ.body);
  bx(-12, 0, -12, 10, 3, 12, BZ.deep);
  bx(-10, 16, -10, 9, 17, 10, BZ.lit);
  for (let px = -10; px <= 6; px += 5) {
    bx(px, 16, -10, px + 3, 17, 10, BZ.lit);
    bx(px + 4, 16, -10, px + 4, 17, 10, BZ.patina);
  }
  bx(-15, 2, -12, -12, 17, 12, BZ.dark);
  bx(-14, 17, -11, -13, 18, 11, BZ.trim);
  bx(-22, 0, -10, -16, 14, 10, BZ.cut0);
  bx(-27, 0, -8, -19, 9, 12, BZ.cut1, 1);
  bx(-28, 1, -6, -20, 7, 11, BZ.cut2, 1);
  bx(-27, 2, -2, -21, 6, 9, BZ.cut3, 1);
  bx(2, 0, 14, 21, 10, 21, BZ.body);
  bx(4, 11, 15, 20, 12, 20, BZ.lit);
  bx(-26, 0, 16, -4, 7, 24, BZ.body);
  bx(-25, 8, 17, -5, 9, 23, BZ.lit);
  bx(-30, 0, 15, -26, 8, 25, BZ.dark);
  const g = finishVox(w, 1.45);
  g.position.copy(BODY_POS);
  g.name = 'mintColossusBody';
  return g;
}

/** Phase-1 Giant Bronze Open Palm (preserved 100% intact for Phase 1!). */
function buildGiantPalm(): THREE.Group {
  const w = new VoxWorld(COL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  bx(-48, 0, 13, -30, 4, 28, BZ.dark);
  bx(-48, 0, 13, -30, 1, 28, BZ.deep);
  bx(-35, 5, 14, -30, 5, 27, BZ.body);
  bx(-48, 5, 13, -44, 5, 27, BZ.body);
  bx(-44, 4, 16, -35, 4, 23, BZ.deep);
  bx(-43, 4, 19, -36, 4, 20, BZ.patina);
  bx(-37, 0, 29, -31, 4, 34, BZ.dark);
  bx(-38, 1, 35, -32, 6, 39, BZ.dark);
  bx(-38, 3, 39, -32, 8, 41, BZ.dark);
  const fingers: ReadonlyArray<readonly [number, number, number]> = [
    [25, 18, 8], [20, 21, 9], [15, 19, 8], [10, 14, 7],
  ];
  for (const [fz, len, tipTop] of fingers) {
    const p1 = -49 - Math.round(len * 0.36);
    const p2 = -49 - Math.round(len * 0.70);
    const p3 = -49 - len;
    bx(p1, 0, fz, -49, 4, fz + 2, BZ.dark);
    bx(p2, 1, fz, p1 - 1, 5, fz + 2, BZ.dark);
    bx(p3, 2, fz, p2 - 1, tipTop, fz + 2, BZ.dark);
    bx(p3, tipTop, fz, p2 - 1, tipTop, fz + 2, BZ.lit);
  }
  const g = finishVox(w, 1.35);
  g.position.copy(BODY_POS);
  g.name = 'mintColossusPalm';
  return g;
}

/** Sculpted 3.36m Han Bronze Warrior Head — also doubles as the MOVING SPRINGBOARD in Act 3! */
function buildColossusHead(): THREE.Group {
  const w = new VoxWorld(COL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const Y = -12;
  bx(-6, Y + 0, -5, 6, Y + 2, 5, BZ.cut0);
  bx(-5, Y + 0, -4, 5, Y + 1, 4, BZ.cut1, 1);
  bx(-5, Y + 3, -5, 5, Y + 5, 5, BZ.dark);
  bx(-6, Y + 5, -6, 6, Y + 7, 6, BZ.body);
  bx(-8, Y + 9, -8, 8, Y + 20, 6, BZ.body);
  bx(-7, Y + 20, -7, 7, Y + 21, 6, BZ.lit);
  bx(-6, Y + 8, 6, 6, Y + 19, 7, BZ.body);
  bx(-3, Y + 9, 7, 3, Y + 9, 7, BZ.deep);
  bx(-7, Y + 11, 7, -3, Y + 13, 8, BZ.lit);
  bx(3, Y + 11, 7, 7, Y + 13, 8, BZ.lit);
  bx(-1, Y + 11, 8, 1, Y + 16, 9, BZ.lit);
  bx(-6, Y + 14, 7, -2, Y + 14, 7, BZ.deep);
  bx(2, Y + 14, 7, 6, Y + 14, 7, BZ.deep);
  bx(-7, Y + 16, 7, 7, Y + 17, 9, BZ.body);
  bx(-7, Y + 17, 8, 7, Y + 17, 9, BZ.bright);
  bx(-7, Y + 18, 7, 7, Y + 20, 8, BZ.lit);
  bx(-10, Y + 10, -2, -9, Y + 17, 2, BZ.dark);
  bx(9, Y + 10, -2, 10, Y + 17, 2, BZ.dark);
  bx(-8, Y + 21, -7, 8, Y + 22, 7, BZ.dark);
  bx(-8, Y + 21, 7, 8, Y + 21, 7, BZ.trim);
  bx(-5, Y + 23, -5, 5, Y + 25, 5, BZ.dark);
  bx(-5, Y + 26, -5, 5, Y + 26, 5, BZ.dark);
  bx(-1, Y + 26, -5, 1, Y + 27, 5, BZ.lit);
  bx(-8, Y + 24, -1, 8, Y + 24, 1, BZ.trim);

  const inner = finishVox(w, 1.35);
  const pivot = new THREE.Group();
  pivot.name = 'mintColossusHead';
  pivot.add(inner);
  pivot.position.set(HEAD_START.x, 1.44, HEAD_START.z);
  pivot.rotation.set(-0.44, -0.28, 0.22);
  return pivot;
}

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
      addBox(x, y, z, alongX ? 0.20 : (horiz ? 0.16 : 0.10), horiz ? 0.10 : 0.18, alongX ? (horiz ? 0.16 : 0.10) : 0.20, horiz);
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

function buildStaticSlabsMesh(rects: Rect[]): THREE.Mesh | null {
  if (!rects.length) return null;
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], idx: number[] = [];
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

// ================================================================== Deterministic Vertically-Stacked Foundry Routes (ZERO Foot-Sliding, ZERO Mystery Teleports!)
//   Act 1 (0.00..4.20s): Grounded close-quarters halberd duel in Phase-1 courtyard (0.00m root slide!) -> Beat 3 shatters courtyard floor -> BOTH plunge straight down into molten shaft!
//   Act 2 (4.20..10.45s): Suspended Iron Smelting Gantry at y = +12.6m DIRECTLY OVER the visible Phase-2 Annular Crucible (z = P2_MINT_OFFSET_Z)! True zero-slip free-control cutting 2 anchor chains -> gantry shears free!
//   Act 3 (10.45..12.20s): Continuous vertical plunge straight down 10.2m -> 0.0m onto the EXACT Central Crucible Anvil below (ZERO teleport!)
//   Act 4 (12.20..17.80s): Grounded steel-locked J×5 Blade-Lock Clash (0.00m slide!) -> Hit 5 explosive 0.43s knockback skid -> Iconic Hero Freeze -> Seamless Phase-2 handoff!
function evalAct1Route(t: number): { x: number; y: number; z: number; yaw: number; speed: number; dist: number; airborne: boolean; mode: MintHeroPoseState['mode']; modeU: number; weaveSign: number; weaveAmt: number } {
  const faceEast = Math.PI * 0.5;
  // 0.00..0.78s: Planted coiled martial ready stance (0.00m root slide!)
  if (t < 0.78) {
    return { x: -1.25, y: 0.0, z: -4.2, yaw: faceEast, speed: 0, dist: 0, airborne: false, mode: 'pushoff', modeU: clamp01(t / 0.78), weaveSign: 0, weaveAmt: 0 };
  }
  // 0.78..1.95s: Beat 1 — Deep skeletal low wuxia duck-weave right underneath Yan Hu's sweeping halberd (0.00m foot slip!)
  if (t < 1.95) {
    const u = smooth((t - 0.78) / 1.17);
    return {
      x: -1.25, y: 0.0, z: -4.2,
      yaw: faceEast, speed: 0, dist: 0, airborne: false,
      mode: 'duel_duck', modeU: u, weaveSign: -1, weaveAmt: Math.sin(u * Math.PI),
    };
  }
  // 1.95..3.65s: Beats 2 & 3 — Planted two-handed overhead steel parry -> explosive diagonal counter-cleave shattering the courtyard floor (0.00m foot slip!)
  if (t < 3.65) {
    const u = smooth((t - 1.95) / 1.70);
    return {
      x: -1.15, y: 0.0, z: -4.2,
      yaw: faceEast, speed: 0, dist: 0, airborne: false,
      mode: 'duel_parry', modeU: u, weaveSign: 0, weaveAmt: 0,
    };
  }
  // 3.65..4.20s: Causal Floor Collapse — courtyard slabs drop out from under BOTH warriors as they plunge straight into the molten furnace shaft below!
  const fu = clamp01((t - 3.65) / (T_FREE_START - 3.65));
  return {
    x: -1.15, y: -5.2 * (fu * fu), z: -4.2,
    yaw: faceEast, speed: 0, dist: 0, airborne: true,
    mode: 'plunge', modeU: fu * 0.45, weaveSign: 0, weaveAmt: 0,
  };
}

function evalAct3And4Route(t: number, startX: number, startZ: number): { x: number; y: number; z: number; yaw: number; speed: number; dist: number; airborne: boolean; mode: MintHeroPoseState['mode']; modeU: number } {
  const Z4 = P2_MINT_OFFSET_Z;
  const heroEndX = P2_MINT_CRUCIBLE_LAYOUT.heroStand[0]; // -2.6
  const heroEndZ = Z4 + P2_MINT_CRUCIBLE_LAYOUT.heroStand[1]; // Z4 + 0.4
  const faceBossYaw = Math.atan2(P2_MINT_CRUCIBLE_LAYOUT.bossStand[0] - heroEndX, P2_MINT_CRUCIBLE_LAYOUT.bossStand[1] - P2_MINT_CRUCIBLE_LAYOUT.heroStand[1]);

  // Act 3 (10.45..12.20s): Continuous vertical plunge straight down from the collapsing gantry (y = 10.2m -> 0.0m) onto the EXACT Crucible Anvil directly underneath!
  if (t < T_ACT4_START) {
    const u = clamp01((t - T_ACT3_START) / (T_ACT4_START - T_ACT3_START));
    const y = (CATWALK_Y - 2.4) * (1 - u * u);
    const x = lerp(startX, heroEndX, smooth(u));
    const z = lerp(startZ, heroEndZ, smooth(u));
    return { x, y, z, yaw: faceBossYaw, speed: 0, dist: 18.0, airborne: u < 0.94, mode: 'plunge', modeU: u };
  }
  // Act 4A (12.20..12.80s): Heavy grounded landing recoil crouch on the Central Crucible Anvil Hub (0.00m foot slip!)
  if (t < T_CLASH_START) {
    const u = clamp01((t - T_ACT4_START) / (T_CLASH_START - T_ACT4_START));
    return { x: heroEndX, y: 0, z: heroEndZ, yaw: faceBossYaw, speed: 0, dist: 18.0, airborne: false, mode: 'pushoff', modeU: clamp01(0.2 + u * 0.8) };
  }
  // Act 4B (12.80..15.10s): Iconic 5-Tap Halberd Blade-Lock Mash Clash (planted deep stance, 0.00m foot slip!)
  if (t < T_FREEZE_START) {
    return { x: heroEndX, y: 0, z: heroEndZ, yaw: faceBossYaw, speed: 0, dist: 18.0, airborne: false, mode: 'clash', modeU: clamp01((t - T_CLASH_START) / (T_FREEZE_START - T_CLASH_START)) };
  }
  // Act 4C (15.10..17.80s): Grounded Freeze Frame Standoff under blazing Luoyang fire-smoke sky (0.00m foot slip!)
  return { x: heroEndX, y: 0, z: heroEndZ, yaw: faceBossYaw, speed: 0, dist: 18.0, airborne: false, mode: 'standoff', modeU: clamp01((t - T_FREEZE_START) / (SHIFT_DUR - T_FREEZE_START)) };
}

/** 100% ZERO-SLIP Yan Hu Boss Route — planted during strikes, airborne during plunges, single explosive 0.43s dust-skid on final clash blowback! */
function evalBossRoute(t: number, clashPush: number): { x: number; y: number; z: number; yaw: number; mode: 'smash' | 'pursuit' | 'plunge' | 'clash' | 'standoff'; u: number; airborne: boolean } {
  const Z4 = P2_MINT_OFFSET_Z;
  const bxEnd = P2_MINT_CRUCIBLE_LAYOUT.bossStand[0]; // +2.6
  const bzEnd = Z4 + P2_MINT_CRUCIBLE_LAYOUT.bossStand[1]; // Z4 - 0.4
  const hxEnd = P2_MINT_CRUCIBLE_LAYOUT.heroStand[0];
  const hzEnd = Z4 + P2_MINT_CRUCIBLE_LAYOUT.heroStand[1];
  const faceHeroEnd = Math.atan2(hxEnd - bxEnd, hzEnd - bzEnd);
  const faceWest = -Math.PI * 0.5;

  // Act 1 (0.00..3.65s): Planted in close-quarters halberd duel right across from Liu Bai (0.00m foot slip!) -> Beat 3 explosive 0.30s recoil skid -> plunges into shattered shaft!
  if (t < 1.95) {
    return { x: 1.05, y: 0.0, z: -4.2, yaw: faceWest, mode: 'smash', u: (t * 0.92) % 1.0, airborne: false };
  }
  if (t < 3.35) {
    const u = smooth((t - 1.95) / 1.40);
    return { x: 0.95, y: 0.0, z: -4.2, yaw: faceWest, mode: 'smash', u: clamp01(0.15 + u * 0.85), airborne: false };
  }
  if (t < 3.65) {
    // Crisp 0.30s explosive recoil skid as Beat 3 counter-cleave blasts him back & cracks the courtyard floor!
    const ku = smooth((t - 3.35) / 0.30);
    return { x: lerp(0.95, 2.25, ku), y: 0.0, z: -4.2, yaw: faceWest, mode: 'clash', u: ku, airborne: false };
  }
  if (t < T_FREE_START) {
    const fu = clamp01((t - 3.65) / (T_FREE_START - 3.65));
    return { x: 2.25, y: -5.4 * (fu * fu), z: -4.2, yaw: faceWest, mode: 'plunge', u: fu * 0.5, airborne: true };
  }
  // Act 2 (4.20..9.80s): Planted SOLIDLY on the far East corner of the Suspended Iron Gantry (+5.0, CATWALK_Y, Z4 + 3.8) slamming slag telegraphs (0.00m slide!)
  if (t < T_FREE_EXIT_START) {
    const u = clamp01((t - T_FREE_START) / (T_FREE_EXIT_START - T_FREE_START));
    return { x: 5.0, y: CATWALK_Y, z: Z4 + 3.8, yaw: -2.25, mode: 'smash', u: (u * 3.0) % 1.0, airborne: false };
  }
  // Act 2 -> 3 Gantry Drop (9.80..10.45s): Plummets with the shearing iron gantry directly above the Crucible!
  if (t < T_ACT3_START) {
    const u = clamp01((t - T_FREE_EXIT_START) / (T_ACT3_START - T_FREE_EXIT_START));
    return { x: lerp(5.0, 3.2, smooth(u)), y: CATWALK_Y - 2.4 * (u * u), z: lerp(Z4 + 3.8, Z4 + 1.2, smooth(u)), yaw: faceHeroEnd, mode: 'plunge', u: u * 0.35, airborne: true };
  }
  // Act 3 Vertical Plunge (10.45..12.20s): Meteor overhead halberd plunge landing DIRECTLY onto (-0.50, 0, Z4 + 0.28) = crisp 2.10m steel-to-steel blade-lock (ZERO hat clip, ZERO skating charge!)
  if (t < T_ACT4_START) {
    const u = clamp01((t - T_ACT3_START) / (T_ACT4_START - T_ACT3_START));
    return {
      x: lerp(2.8, -0.50, smooth(u)),
      y: (CATWALK_Y - 2.2) * (1 - u * u),
      z: lerp(Z4 + 1.0, hzEnd - 0.12, smooth(u)),
      yaw: faceHeroEnd,
      mode: 'plunge',
      u,
      airborne: u < 0.94,
    };
  }
  // Act 4A (12.20..12.80s): Planted heavy landing slam right in front of Liu Bai (0.00m foot slip!)
  if (t < T_CLASH_START) {
    const u = smooth((t - T_ACT4_START) / (T_CLASH_START - T_ACT4_START));
    return { x: -0.50, y: 0.0, z: hzEnd - 0.12, yaw: faceHeroEnd, mode: 'smash', u: clamp01(0.45 + u * 0.55), airborne: false };
  }
  // Act 4B TRUE Steel-Locked Blade Clash (12.80..15.10s): Planted steel-to-steel during hits 1..4 (clean 2.10m blade intersection!), then ONE explosive 0.42s dust-cloud knockback skid on Hit 5!
  if (t < T_FREEZE_START) {
    const u = clamp01((t - T_CLASH_START) / (T_FREEZE_START - T_CLASH_START));
    const finalBlow = Math.max(clashPush >= 0.95 ? smooth(clamp01((u - 0.52) / 0.28)) : 0, smooth(clamp01((u - 0.78) / 0.20)));
    const microBrace = clashPush * 0.14 * (1 - finalBlow);
    const x = lerp(-0.50 + microBrace, bxEnd, finalBlow);
    const z = lerp(hzEnd - 0.12, bzEnd, finalBlow);
    return { x, y: 0.0, z, yaw: faceHeroEnd, mode: 'clash', u: Math.max(clashPush * 0.55, finalBlow), airborne: false };
  }
  return { x: bxEnd, y: 0.0, z: bzEnd, yaw: faceHeroEnd, mode: 'standoff', u: 0, airborne: false };
}

export class MintSetpiece {
  private group = new THREE.Group();
  private torsoGroup: THREE.Group;
  private palmGroup: THREE.Group;
  private headGroup: THREE.Group;
  private headChains: THREE.Mesh;
  private torsoChain: THREE.Mesh;
  private cutLight: THREE.PointLight;
  private staticSlabs: THREE.Mesh | null = null;
  private copperFx: MoltenCopperSystem | null = null;
  private chaseHazardBatch: DriftingBrickBatch;
  private fieryChainBatch: VoxelBoxBatch;
  private headSolid: Solid;
  private extraSolids: Solid[] = [];
  private baseSceneryRoots: Array<{ obj: THREE.Object3D; vis: boolean }> = [];
  private p1ArenaSolids: Solid[] = [];
  private p2ArenaSolids: Solid[] = [];
  private p2TopologyApplied = false;
  private chaseWorld: ContinuousMintWorld | null = null;
  private dripT = 0;

  // Intro camera state
  introActive = false;
  introT = 0;
  private readonly introDur = 2.25;

  // Phase 2 M2 state
  shiftActive = false;
  shifted = false;
  shiftT = 0;
  private readonly shiftDur = SHIFT_DUR;
  private activeZone: 1 | 2 | 3 | 4 = 1;
  private cineShot = new CineShotPlayer();
  private pendingCameraCut = false;
  private lastShotId = -1;
  private slowCamK = 0;
  private act2CamX = 0;
  private act2CamZ = P2_MINT_OFFSET_Z;
  private frozenShiftT: number | null = null;

  // Free-control Suspended Smelting Gantry Micro-Objective state (4.20..9.80s)
  private freePos = new THREE.Vector3(-0.8, CATWALK_Y, P2_MINT_OFFSET_Z - 2.4);
  private freeYaw = 0;
  private freeDist = 0;
  private freeSpeed = 0;
  private freeSlashCd = 0;
  private freeDashT = 0;
  private freeDashDir = new THREE.Vector2(0, 1);
  private lockHp: [number, number] = [3, 3];
  private lockShake: [number, number] = [0, 0];
  private freeLocksBroken = 0;
  private freeLockHits = 0;
  private freePenaltyApplied = false;
  private freeExitSnap = new THREE.Vector3(-0.8, CATWALK_Y, P2_MINT_OFFSET_Z);
  private freeExitCaptured = false;
  private freeSlagMask = 0;

  // Dynamic setpiece & clash state
  private chainMashCleaved = 0;
  private clashMashCount = 0;
  private clashPushSmooth = 0;
  private hazardSlamMask = 0;
  private catwalkJoltT = 0;
  private clashLightFlash = 0;
  private emberAcc = 0;
  private clashLight: THREE.PointLight;
  private lastHeroState: MintHeroPoseState = {
    x: 0, y: 0, z: -3.8, yaw: 0, speed: 0, dist: 0, curv: 0, airborne: false,
    mode: 'pushoff', modeU: 0, weaveSign: 0, weaveAmt: 0, clashPush: 0,
  };
  private camHeroAnchor = new THREE.Vector3(0, 0, -3.8);

  qte: SetpieceQteChain | null = null;
  private qteMode: SetpieceQteMode = null;
  private choreo = new MintQteChoreo();
  readonly mintSky: MintSkySystem;
  private hemiLight: THREE.HemisphereLight | null = null;
  private hemiOrigSky = new THREE.Color();
  private hemiOrigGround = new THREE.Color();
  private hemiOrigI = 1.5;
  private hemiBound = false;
  private demoElementActive = false;

  constructor(private host: MintHost, playIntro: boolean) {
    this.group.name = 'mintSetpiece';

    // Snapshot Phase-1 static scenery roots & Phase-1 solids BEFORE adding setpiece meshes!
    for (const child of host.root.children) {
      this.baseSceneryRoots.push({ obj: child, vis: child.visible });
    }
    this.p1ArenaSolids = host.solids.list.slice();

    this.mintSky = new MintSkySystem();
    setVolumetricSky(this.mintSky);
    this.torsoGroup = buildTorsoAndHand();
    this.palmGroup = buildGiantPalm();
    this.headGroup = buildColossusHead();

    this.headChains = buildChainsMesh([
      [V3(4.55, 0.85, -18.25), V3(4.55, 1.95, -15.45), 0.22],
      [V3(5.65, 0.85, -18.25), V3(5.65, 1.65, -15.35), 0.20],
      [V3(12.80, 2.25, -14.75), V3(5.95, 1.80, -14.75), 0.36],
    ]);
    this.torsoChain = buildChainsMesh([
      [V3(-0.6, 0.85, -18.25), V3(-0.6, 1.65, -16.15), 0.16],
      [V3(-12.6, 2.60, -14.80), V3(-3.8, 1.25, -14.80), 0.42],
    ]);
    this.cutLight = new THREE.PointLight(0xff8014, 4.4, 11, 1.5);
    this.cutLight.position.set(-3.7, 0.95, -13.6);
    this.clashLight = new THREE.PointLight(0xffd268, 0.0, 22, 1.4);
    this.clashLight.position.set(-1.7, 1.5, P2_MINT_OFFSET_Z);

    this.chaseHazardBatch = new DriftingBrickBatch(48, 'mintChaseHazards');
    this.chaseHazardBatch.mesh.visible = false;
    this.fieryChainBatch = new VoxelBoxBatch(64, {
      name: 'mintFieryChainBarriers',
      emissive: true,
      shade: false,
      toneMapped: false,
    });
    this.fieryChainBatch.mesh.visible = false;

    this.group.add(
      this.torsoGroup, this.palmGroup, this.headGroup, this.headChains, this.torsoChain,
      this.cutLight, this.clashLight, this.chaseHazardBatch.mesh, this.fieryChainBatch.mesh,
    );

    const coll = host.sp.fixed?.collapsible ?? [];
    this.staticSlabs = buildStaticSlabsMesh(coll);
    if (this.staticSlabs) this.group.add(this.staticSlabs);
    host.root.add(this.group);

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
  get freePhaseActive(): boolean { return this.shiftActive && this.shiftT >= T_FREE_START && this.shiftT < T_FREE_EXIT_START; }

  setQteMode(mode: SetpieceQteMode) {
    this.qteMode = mode;
    this.qte?.setDebugMode(mode);
  }

  qteHudState(): SetpieceQteHudState | null {
    if (!this.shiftActive) return null;
    if (this.freePhaseActive) {
      const rem = clamp01(1 - (this.shiftT - T_FREE_START) / (T_FREE_EXIT_START - T_FREE_START));
      return {
        active: true,
        barShow: true,
        leadBtn: 'attack',
        targetBtn: 'attack',
        accentColor: 0xffc844,
        remainFrac: rem,
        holdMode: false,
        mashMode: false,
        mashCount: this.freeLocksBroken,
        mashTarget: 2,
        charge: this.freeLocksBroken / 2,
        flashWhite: false,
        wrongPulse: 0,
        hitPulse: this.freeLockHits,
        hpFlashT: 0,
        skipFrac: 0,
      };
    }
    return this.qte?.active ? this.qte.hudState() : null;
  }

  renderQteOverlay(anchors: Record<BtnName, { x: number; y: number; size: number }>) {
    if (!this.shiftActive || !this.qte?.active) return;
    if (this.freePhaseActive) return; // Diegetic 3D lock rings & diamond pips guide the player cleanly in free control!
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

  private ensureChaseWorldBuilt() {
    if (!this.chaseWorld) {
      this.chaseWorld = buildContinuousMintChaseWorld();
      this.group.add(this.chaseWorld.root);
    }
    if (!this.copperFx) {
      this.copperFx = new MoltenCopperSystem({ parent: this.group });
    }
  }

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

  private syncAtmosphereStage(stage: MintDramaStage, progress: number, dt: number, extra?: MintStageExtra) {
    this.mintSky.setDramaStage(stage, progress, extra);
    this.mintSky.update(dt);
    const sc = this.mintSky.cfg;
    updateMintVistaAtmos(worldCamera.position, sc.copperGlow, sc.nanggongSurge);
    this.ensureHemiLight();
    if (this.hemiLight) {
      const h = sc.gradeHeat;
      const fl = sc.gradeFlash;
      const hd = sc.gradeHold;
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
    this.cutLight.intensity = 3.8 + sc.copperGlow * 2.0 + sc.gradeFlash * 1.4;
  }

  private restorePhase1Visibility() {
    for (const rec of this.baseSceneryRoots) rec.obj.visible = rec.vis;
    if (this.chaseWorld) {
      this.chaseWorld.root.visible = false;
      this.chaseWorld.root.position.set(0, 0, 0);
      this.chaseWorld.crucibleLight.intensity = 0;
    }
    this.mintSky.worldOffset.set(0, 0, 0);
    this.torsoGroup.visible = true;
    this.palmGroup.visible = true;
    this.headGroup.visible = true;
    this.headGroup.position.set(HEAD_START.x, 1.44, HEAD_START.z);
    this.headGroup.rotation.set(-0.44, -0.28, 0.22);
    this.headChains.visible = true;
    this.torsoChain.visible = true;
    if (this.staticSlabs) {
      this.staticSlabs.visible = true;
      this.staticSlabs.position.set(0, 0, 0);
    }
    this.activeZone = 1;
  }

  private applyContinuousWorldVisibility(t: number) {
    this.ensureChaseWorldBuilt();
    const cw = this.chaseWorld!;

    // Act 1 (0.00..4.20s): Fight RIGHT INSIDE the blazing Phase-1 Luoyang Mint Courtyard in front of the colossal Bronze Colossus; at 3.65..4.20s courtyard floor physically shatters downward!
    if (t < T_FREE_START) {
      for (const rec of this.baseSceneryRoots) rec.obj.visible = rec.vis;
      this.torsoGroup.visible = true;
      this.palmGroup.visible = true;
      this.headGroup.visible = true;
      this.headChains.visible = true;
      this.torsoChain.visible = true;
      if (this.staticSlabs) {
        this.staticSlabs.visible = true;
        const dropU = t >= 3.65 ? smooth((t - 3.65) / (T_FREE_START - 3.65)) : 0;
        this.staticSlabs.position.set(0, -dropU * 6.5, 0);
      }
      cw.root.visible = false;
      cw.crucibleLight.intensity = 0;
      this.activeZone = 1;
      return;
    }

    cw.root.visible = true;
    cw.root.position.set(0, 0, 0);

    for (const rec of this.baseSceneryRoots) rec.obj.visible = false;
    this.torsoGroup.visible = false;
    this.palmGroup.visible = false;
    this.headGroup.visible = false;
    this.headChains.visible = false;
    this.torsoChain.visible = false;
    if (this.staticSlabs) {
      this.staticSlabs.visible = false;
      this.staticSlabs.position.set(0, 0, 0);
    }

    // Vertically Stacked Single Foundry Shaft at z = P2_MINT_OFFSET_Z: Suspended Iron Gantry (y = 12.6m) directly ABOVE the visible Annular Molten Crucible (y = 0m)!
    const inCatwalk = t < T_ACT3_START;
    cw.zone1Ramp.visible = false;
    cw.zone2Catwalk.visible = inCatwalk;
    const joltDip = this.catwalkJoltT > 0 ? -Math.sin((this.catwalkJoltT / 0.45) * Math.PI * 2.0) * (this.catwalkJoltT / 0.45) * 0.42 : 0;
    if (inCatwalk && t >= T_FREE_EXIT_START) {
      const cu = clamp01((t - T_FREE_EXIT_START) / (T_ACT3_START - T_FREE_EXIT_START));
      cw.zone2Catwalk.position.set(0, -2.6 * (cu * cu) + joltDip, 0);
      cw.zone2Catwalk.rotation.set(cu * 0.14, 0, -cu * 0.10);
    } else {
      cw.zone2Catwalk.position.set(0, joltDip, 0);
      cw.zone2Catwalk.rotation.set(0, 0, 0);
    }
    cw.zone3Foundry.visible = false;
    cw.zone4Crucible.visible = true;
    cw.northDistantCity.visible = true;
    cw.crucibleLight.intensity = !inCatwalk ? 4.6 : 3.4;

    this.activeZone = t < T_ACT3_START ? 2 : t < T_ACT4_START ? 3 : 4;
  }

  /** Lock the brand-new Annular Molten Crucible Phase-2 Battlefield permanently at (0, 0, 0) (identical for played-through & skipped!). */
  private lockPermanentPhase2Arena() {
    this.ensureChaseWorldBuilt();
    const cw = this.chaseWorld!;
    for (const rec of this.baseSceneryRoots) rec.obj.visible = false;
    this.torsoGroup.visible = false;
    this.palmGroup.visible = false;
    this.headGroup.visible = false;
    this.headChains.visible = false;
    this.torsoChain.visible = false;
    if (this.staticSlabs) this.staticSlabs.visible = false;
    this.chaseHazardBatch.mesh.visible = false;
    this.fieryChainBatch.mesh.visible = false;

    for (const s of this.p1ArenaSolids) s.on = false;
    for (const s of this.extraSolids) s.on = false;
    this.headSolid.on = false;

    if (!this.p2TopologyApplied) {
      this.p2TopologyApplied = true;
      for (const sp of P2_MINT_CRUCIBLE_LAYOUT.solids) {
        this.p2ArenaSolids.push(this.host.solids.add({
          kind: 'cover', shape: 'box',
          x: sp.x, z: sp.z, hx: sp.hx, hz: sp.hz, maxY: sp.maxY, baseY: 0, slam: true,
        }));
      }
    } else {
      for (const s of this.p2ArenaSolids) s.on = true;
    }

    this.host.grid.setPit(this.host.sp.box, 'molten');
    for (const r of P2_MINT_CRUCIBLE_LAYOUT.dryRects) {
      this.host.grid.set(r, FLOOR);
    }

    cw.root.visible = true;
    cw.root.position.set(0, 0, -P2_MINT_OFFSET_Z);
    cw.zone1Ramp.visible = false;
    cw.zone2Catwalk.visible = false;
    cw.zone3Foundry.visible = false;
    cw.zone4Crucible.visible = true;
    cw.northDistantCity.visible = true;
    cw.crucibleLight.intensity = 4.4;

    this.mintSky.worldOffset.set(0, 0, 0);
    followShadow(0, 0);
    lightFocus.set(0, 0, 0);
    setMintVistaCollapse(1.0);
    this.host.setCopperState?.(0, 0);
    this.activeZone = 4;
  }

  /** Disciplined 5-Shot Vertical Foundry Cinema Grammar (0ms crisp hard cuts via lastShotId, smooth slowCamK, ZERO whip-pan teleports!) */
  private resolveShotId(t: number): number {
    if (t < 1.95) return 0;
    if (t < T_FREE_START) return 1;
    if (t < T_ACT3_START) return 2;
    if (t < T_ACT4_START) return 3;
    return 4;
  }

  private evalChaseCamFrame(t: number): { base: [number, number, number]; look: [number, number, number]; fov: number } {
    const h = this.camHeroAnchor;
    const Z4 = P2_MINT_OFFSET_Z;
    const sk = this.slowCamK;

    // Shot 0 (0.00..1.95s): Ultra-low SW upward lens framing planted Liu Bai (left) & Yan Hu (right) + Bronze Colossus & burning Luoyang sky!
    if (t < 1.95) {
      const u = smooth(t / 1.95);
      return {
        base: [lerp(-3.5, -2.9, u) + sk * 0.25, lerp(1.08, 0.98, u) - sk * 0.05, lerp(2.6, 1.8, u) - sk * 0.45],
        look: [lerp(-0.1, 0.0, u), lerp(1.62, 1.88, u), lerp(-6.5, -8.5, u)],
        fov: lerp(48, 45, u) - sk * 5,
      };
    }

    // Shot 1 (1.95..4.20s — 0ms CRISP HARD CUT!): Reverse SE upward close-up (180°-rule compliant: Liu Bai still LEFT, Yan Hu still RIGHT!) -> tilts down into shattering floor shaft at 3.65..4.20s!
    if (t < T_FREE_START) {
      const u = smooth((t - 1.95) / (T_FREE_START - 1.95));
      const dropU = t >= 3.65 ? smooth((t - 3.65) / (T_FREE_START - 3.65)) : 0;
      return {
        base: [lerp(3.4, 2.7, u) - sk * 0.28, lerp(1.04, 0.98, u) + dropU * 1.4, lerp(2.4, 1.5, u) - sk * 0.45],
        look: [lerp(0.0, 0.1, u), lerp(1.68, 1.95, u) - dropU * 4.4, lerp(-6.8, -8.0, u) + dropU * 3.8],
        fov: lerp(47, 44, u) - sk * 5 + dropU * 14,
      };
    }

    // Shot 2 (4.20..10.45s — 0ms CRISP HARD CUT into the furnace shaft!): Elevated 3/4 downward-angled camera on the Suspended Iron Gantry (y = 12.6m) showing BOTH anchor chains AND the REAL Annular Molten Crucible 12.6m below!
    if (t < T_ACT3_START) {
      const cx = this.act2CamX * 0.36;
      const cz = lerp(Z4, this.act2CamZ, 0.28);
      const dropU = t >= T_FREE_EXIT_START ? smooth((t - T_FREE_EXIT_START) / (T_ACT3_START - T_FREE_EXIT_START)) : 0;
      return {
        base: [cx, CATWALK_Y + lerp(6.8, 5.2, dropU), cz - lerp(10.2, 8.8, dropU)],
        look: [cx * 0.45, CATWALK_Y - lerp(1.0, 4.8, dropU), cz + lerp(1.4, 0.4, dropU)],
        fov: lerp(52, 66, dropU),
      };
    }

    // Shot 3 (10.45..12.20s — 0ms CRISP HARD CUT, SAME (0, Z4) AXIS!): Wide-angle vertical plunge framing BOTH full-body plunging warriors (bamboo hat to boots!) AND the blazing Crucible Anvil rising below!
    if (t < T_ACT4_START) {
      const u = clamp01((t - T_ACT3_START) / (T_ACT4_START - T_ACT3_START));
      return {
        base: [lerp(h.x - 0.8, -0.6, smooth(u)), Math.max(2.6, h.y + lerp(4.4, 2.3, smooth(u))), h.z + lerp(6.0, 6.6, smooth(u))],
        look: [lerp(0.2, -0.3, u), Math.max(0.45, h.y - 1.9 * (1 - u * 0.50)), Z4 - 0.4],
        fov: lerp(68, 54, u) - sk * 5,
      };
    }

    // Shot 4 (12.20..16.45s — ONE 0ms CRISP HARD CUT AT 12.20s -> CONTINUOUS SMOOTH FLOW THROUGH CLASH + FREEZE!): Ground-hugging 0.96m two-shot under blazing Luoyang smoke!
    if (t < T_FREEZE_START) {
      const u = smooth((t - T_ACT4_START) / (T_FREEZE_START - T_ACT4_START));
      return {
        base: [lerp(-0.45, -0.30, u) - sk * 0.18, lerp(0.98, 0.96, u), lerp(Z4 + 7.2, Z4 + 7.0, u) - sk * 0.65],
        look: [lerp(-0.15, 0.0, u), lerp(1.65, 2.02, u), lerp(Z4 - 1.8, Z4 - 3.6, u)],
        fov: lerp(47, 45, u) - sk * 5,
      };
    }

    const fu = clamp01((t - T_FREEZE_START) / (T_FREEZE_END - T_FREEZE_START));
    return {
      base: [lerp(-0.30, -0.15, fu), lerp(0.96, 0.94, fu), lerp(Z4 + 7.0, Z4 + 6.5, fu)],
      look: [0.0, lerp(2.02, 2.15, fu), Z4 - 3.6],
      fov: lerp(45, 42, fu),
    };
  }

  private startShiftCineShot() {
    const H = () => this.camHeroAnchor;
    const focusHeroBox = () => {
      const h = H();
      return { min: [h.x - 2.2, h.y - 0.3, h.z - 2.2] as const, max: [h.x + 2.2, h.y + 2.6, h.z + 2.2] as const, margin: 0.14 };
    };
    const focusStandoffBox = () => ({
      min: [-4.4, -0.3, P2_MINT_OFFSET_Z - 3.6] as const,
      max: [ 4.4,  2.8, P2_MINT_OFFSET_Z + 2.4] as const,
      margin: 0.16,
    });
    const chaseBase = () => this.evalChaseCamFrame(this.shiftT).base;
    const chaseLook = () => this.evalChaseCamFrame(this.shiftT).look;

    const knots: CineShotKnot[] = [
      { t: 0.00, base: chaseBase, look: chaseLook, fov: 47, hold: true, lens: { focusBox: focusHeroBox, aperture: 0.28, bgScale: 0.24, exposure: 0.96, halation: 0.32, grain: 0.12, vignette: 0.20, speedBlur: 0, letterbox: 0.85 } },
      { t: 1.95, base: chaseBase, look: chaseLook, fov: 45, cut: true, lens: { focusBox: focusHeroBox, aperture: 0.34, bgScale: 0.26, exposure: 0.94, halation: 0.38, grain: 0.14, vignette: 0.24, speedBlur: 0.10, letterbox: 1.0 } },
      { t: T_FREE_START, base: chaseBase, look: chaseLook, fov: 50, cut: true, lens: { focusBox: focusHeroBox, aperture: 0.22, bgScale: 0.18, exposure: 0.96, halation: 0.28, grain: 0.12, vignette: 0.18, speedBlur: 0.0, letterbox: 0.65 } },
      { t: T_ACT3_START, base: chaseBase, look: chaseLook, fov: 76, cut: true, lens: { focusBox: focusHeroBox, aperture: 0.42, bgScale: 0.34, exposure: 0.92, halation: 0.46, grain: 0.16, vignette: 0.30, speedBlur: 0.50, letterbox: 1.0 } },
      { t: T_ACT4_START, base: chaseBase, look: chaseLook, fov: 46, cut: true, lens: { focusBox: focusStandoffBox, aperture: 0.34, bgScale: 0.24, exposure: 0.94, halation: 0.40, grain: 0.14, vignette: 0.26, speedBlur: 0.12, letterbox: 1.0 } },
      { t: T_FREEZE_START, base: chaseBase, look: chaseLook, fov: 44, hold: true, lens: { focusBox: focusStandoffBox, aperture: 0.26, bgScale: 0.16, exposure: 0.98, halation: 0.30, grain: 0.12, vignette: 0.18, speedBlur: 0.0, letterbox: 1.0 } },
      { t: T_FREEZE_END, base: chaseBase, look: chaseLook, fov: 42, hold: true, lens: { focusBox: focusStandoffBox, aperture: 0.24, bgScale: 0.14, exposure: 0.98, halation: 0.24, grain: 0.12, vignette: 0.16, speedBlur: 0.0, letterbox: 1.0 } },
      { t: SHIFT_DUR, base: 'normal', look: 'normal', fov: 'normal', hold: true, lens: { aperture: 0, bgScale: 0, exposure: 1.0, halation: 0, grain: 0, vignette: 0, speedBlur: 0, letterbox: 0 } },
    ];

    const impulses: CineShotImpulse[] = [
      { kind: 'shockwave', at: 2.15, dur: 0.44, x: 0.50, y: 0.50, r0: 0.04, r1: 0.95, width: 0.08, amp: 0.045 },
      { kind: 'shockwave', at: 4.02, dur: 0.46, x: 0.50, y: 0.50, r0: 0.04, r1: 1.05, width: 0.09, amp: 0.052 },
      { kind: 'shockwave', at: 10.35, dur: 0.52, x: 0.50, y: 0.52, r0: 0.04, r1: 1.15, width: 0.09, amp: 0.058 },
      { kind: 'shockwave', at: 12.20, dur: 0.46, x: 0.50, y: 0.54, r0: 0.04, r1: 1.10, width: 0.09, amp: 0.054 },
      { kind: 'shockwave', at: 14.95, dur: 0.52, x: 0.50, y: 0.48, r0: 0.04, r1: 1.15, width: 0.09, amp: 0.058 },
      { kind: 'flare',     at: 14.95, dur: 0.44, anamorphic: 0.76, anamorphicY: 0.48, halationBoost: 0.30, chroma: 0.24 },
    ];

    this.cineShot.start(knots, { impulses, skipAfter: 0.45, driveLens: true, holdUi: true });
  }

  startShift() {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.shiftActive = true;
    this.shiftT = 0;
    this.frozenShiftT = null;
    this.ensureChaseWorldBuilt();
    this.restorePhase1Visibility();

    // Reset free-control & dynamic state (stacked directly above Phase-2 Crucible at P2_MINT_OFFSET_Z!)
    this.freePos.set(-0.8, CATWALK_Y, P2_MINT_OFFSET_Z - 2.6);
    this.freeYaw = 0;
    this.freeDist = 0;
    this.freeSpeed = 0;
    this.freeSlashCd = 0;
    this.freeDashT = 0;
    this.lockHp = [3, 3];
    this.lockShake = [0, 0];
    this.freeLocksBroken = 0;
    this.freeLockHits = 0;
    this.freePenaltyApplied = false;
    this.freeExitCaptured = false;
    this.freeSlagMask = 0;
    this.chainMashCleaved = 0;
    this.clashMashCount = 0;
    this.clashPushSmooth = 0;
    this.hazardSlamMask = 0;
    this.catwalkJoltT = 0;
    this.clashLightFlash = 0;
    this.emberAcc = 0;
    this.lastShotId = -1;
    this.slowCamK = 0;
    this.act2CamX = -0.8;
    this.act2CamZ = P2_MINT_OFFSET_Z - 1.2;
    this.clashLight.intensity = 0;
    this.choreo.reset();
    this.resetLockVisuals();
    this.pendingCameraCut = true;

    this.host.onShiftStart?.();
    this.host.setHeroInv(35);

    if (!this.qte && this.host.uiLayer) {
      this.qte = new SetpieceQteChain(this.host.uiLayer);
    }

    // 5 Grounded Martial Beats (Act 1 Close-Quarters 3-Beat Halberd Exchange + Act 2 Free-Control 6-Hit Double-Lock + Act 3 Plunge Breakfall + Act 4 J×5 Blade-Lock Clash!)
    if (this.qte) {
      this.qte.start(
        [
          {
            id: 'mint_duel_duck',
            at: 1.05,
            btn: 'dash',
            kind: 'tap',
            slowScale: 0.34,
            window: 0.85,
            color: 0xff9a38,
            onHit: () => this.choreo.onQuickResolve('dash', true, this.camHeroAnchor),
            onMiss: () => this.choreo.onQuickResolve('dash', false, this.camHeroAnchor),
          },
          {
            id: 'mint_duel_parry',
            at: 2.15,
            btn: 'attack',
            kind: 'tap',
            slowScale: 0.34,
            window: 0.85,
            color: 0xffe068,
            onHit: () => {
              const bp = evalBossRoute(this.shiftT, 0);
              this.choreo.onDuelParrySlash(1, this.camHeroAnchor, V3(bp.x, bp.y, bp.z));
              this.clashLightFlash = 1.0;
            },
            onMiss: () => this.choreo.triggerMissHurt(this.camHeroAnchor),
          },
          {
            id: 'mint_duel_counter',
            at: 3.15,
            btn: 'attack',
            kind: 'tap',
            slowScale: 0.34,
            window: 0.85,
            color: 0xffe068,
            onHit: () => {
              const bp = evalBossRoute(this.shiftT, 0);
              this.choreo.onDuelParrySlash(2, this.camHeroAnchor, V3(bp.x, bp.y, bp.z));
              this.clashLightFlash = 1.35;
            },
            onMiss: () => this.choreo.triggerMissHurt(this.camHeroAnchor),
          },
          // (4.20..9.80s: TRUE FREE-CONTROL — live WASD + J×6 slashing BOTH bronze anchor-chain locks!)
          {
            id: 'mint_plunge_breakfall',
            at: 11.40,
            btn: 'jump',
            kind: 'tap',
            slowScale: 0.40,
            window: 0.85,
            color: 0xffd268,
            onHit: () => this.choreo.onQuickResolve('jump', true, this.camHeroAnchor),
            onMiss: () => this.choreo.onQuickResolve('jump', false, this.camHeroAnchor),
          },
          {
            id: 'mint_halberd_clash',
            at: 12.85,
            btn: 'attack',
            kind: 'mash',
            mashTarget: 5,
            slowScale: 0.30,
            window: 1.70,
            color: 0xffe068,
            onMashStep: (step, total) => {
              this.clashMashCount = Math.max(this.clashMashCount, step);
              const bp = evalBossRoute(this.shiftT, this.clashMashCount / total);
              this.choreo.onClashMashStep(step, total, this.camHeroAnchor, V3(bp.x, bp.y, bp.z));
              this.clashLightFlash = step >= total ? 1.85 : 0.95 + step * 0.14;
              if (step >= total) {
                hitstop(0.045);
                this.host.flareCopper?.(1.0);
                // Sleek molten copper plumes erupting in the OUTER rear moat corners (never blocking the Crucible parapet or burning sky!)
                this.copperFx?.spawnColumn(-10.2, P2_MINT_OFFSET_Z - 9.8, { baseY: -1.5, maxH: 3.4, radius: 0.72, riseDur: 0.55, holdDur: 0.45, slumpDur: 0.80 });
                this.copperFx?.spawnColumn( 10.2, P2_MINT_OFFSET_Z - 9.8, { baseY: -1.5, maxH: 3.4, radius: 0.72, riseDur: 0.55, holdDur: 0.45, slumpDur: 0.80 });
              }
            },
            onMiss: () => this.choreo.triggerMissHurt(this.camHeroAnchor),
          },
        ],
        {
          seenKey: 'mint_m2_martial',
          slowScale: 0.38,
          hitstopDur: 0,
          defaultWindow: 0.85,
          firstWindow: 1.05,
          skipAfter: 0.45,
          missDamage: 4,
          onVibrate: this.host.onVibrate,
          onMissDamage: this.host.onQteMissDamage,
          onComplete: (res) => {
            const combined: SetpieceQteResult = {
              hits: res.hits + this.freeLocksBroken,
              total: res.total + 2,
              skipped: res.skipped,
              outcomes: [
                ...res.outcomes.slice(0, 3),
                this.lockHp[0] <= 0 ? 'hit' : 'miss',
                this.lockHp[1] <= 0 ? 'hit' : 'miss',
                ...res.outcomes.slice(3),
              ],
            };
            this.host.onQteComplete?.(combined);
          },
        },
      );
      if (this.qteMode !== null) this.qte.setDebugMode(this.qteMode);
    }

    // NOTE: applyHeroPose runs directly inside updateShiftVisuals() every frame AFTER show.ts's hero.a.update(dt)
    // so nothing external (skipStory / duel.abort / talk cleanup) can ever reset Liu Bai back to default idle!
    this.host.setHeroScriptPose?.(null);

    this.startShiftCineShot();
    cue('boom', 0.90);
    cue('roar', 0.85);
    shake(0.35 * TUNE.shake);
  }

  private resetLockVisuals() {
    if (!this.chaseWorld) return;
    for (let i = 0; i < this.chaseWorld.locks.length; i++) {
      const lk = this.chaseWorld.locks[i];
      lk.root.visible = true;
      lk.coreMesh.visible = true;
      lk.coreMesh.position.set(0, 0, 0);
      lk.chainMesh.visible = true;
      lk.ringMesh.visible = true;
      lk.pipsGroup.visible = true;
      for (const p of lk.pips) p.visible = true;
    }
    for (const w of this.chaseWorld.slagWarnRings) w.visible = false;
  }

  private hitAnchorLock(idx: 0 | 1) {
    if (this.lockHp[idx] <= 0) return;
    this.lockHp[idx]--;
    this.freeLockHits++;
    this.lockShake[idx] = 0.24;
    const lk = this.chaseWorld?.locks[idx];
    if (lk) {
      for (let p = 0; p < lk.pips.length; p++) {
        lk.pips[p].visible = p < this.lockHp[idx];
      }
      if (this.lockHp[idx] <= 0) {
        this.freeLocksBroken++;
        lk.coreMesh.visible = false;
        lk.chainMesh.visible = false;
        lk.ringMesh.visible = false;
        lk.pipsGroup.visible = false;
        // Palpable iron smelting gantry drop jolt + molten spark geyser bursting along the snapped tension chain!
        this.catwalkJoltT = 0.45;
        const pt = V3(lk.x, lk.y + 1.0, lk.z);
        const sx = lk.x < 0 ? -1 : 1;
        for (let k = 1; k <= 4; k++) {
          fxSparks(V3(lk.x + sx * k * 0.9, lk.y + 1.4 + k * 0.95, lk.z), 0xffd24a, 10, 5.8, { life: 0.42 });
        }
        fxFlare(pt, 0xffd24a, 4.4, 0.42);
        fxRing(V3(lk.x, lk.y + 0.14, lk.z), 0xffa828, 4.0, { life: 0.48, width: 0.28, fill: 0.10 });
        fxSparks(pt, 0xffe068, 30, 7.6, { life: 0.52 });
        fxSmoke(pt, 0x484440, 14, { r: 1.4, spd: 2.6, up: 2.0, s: 0.62, life: 0.85 });
        cue('ropeSnap', 1.0);
        cue('boom', 0.95);
        shake(0.48 * TUNE.shake);
      }
    }
  }

  /** Step TRUE FREE-CONTROL micro-objective on the Suspended Iron Smelting Gantry directly over the Phase-2 Crucible (4.20..9.80s)! */
  private stepFreeControlCatwalk(dt: number, t: number, qteInput?: SetpieceQteInputSnap) {
    if (this.freeSlashCd > 0) this.freeSlashCd = Math.max(0, this.freeSlashCd - dt);
    if (this.freeDashT > 0) this.freeDashT = Math.max(0, this.freeDashT - dt);
    const Z = P2_MINT_OFFSET_Z;

    let mx = 0, mz = 0;
    let wantSlash = false;
    let wantDash = false;

    if (this.qteMode === 'auto') {
      // Smooth zero-idle autopilot pacing across 4.20..9.80s: break Lock L (~6.4s) -> dodge Slag 1 -> break Lock R (~9.1s) -> step to center launch mark right as gantry shears!
      const tgtIdx = this.lockHp[0] > 0 ? 0 : (this.lockHp[1] > 0 ? 1 : -1);
      if (tgtIdx >= 0) {
        const lk = CATWALK_LOCKS[tgtIdx];
        const gx = lk.x + (tgtIdx === 0 ? 1.50 : -1.50);
        const gz = lk.z - 0.35;
        const detour = tgtIdx === 1 && t < 6.65;
        const tx = detour ? 0.6 : gx;
        const tz = detour ? Z - 2.4 : gz;
        const dx = tx - this.freePos.x;
        const dz = tz - this.freePos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.40) {
          mx = dx / d;
          mz = dz / d;
        } else if (!detour) {
          this.freeYaw = Math.atan2(lk.x - this.freePos.x, lk.z - this.freePos.z);
          if (this.freeSlashCd <= 0) wantSlash = true;
        }
      } else {
        const dx = -0.8 - this.freePos.x;
        const dz = (Z + 0.4) - this.freePos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.30) { mx = dx / d; mz = dz / d; }
      }
    } else if (this.qteMode === 'miss') {
      const dx = 0.0 - this.freePos.x;
      const dz = (Z - 2.0) - this.freePos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.4) { mx = dx / d * 0.5; mz = dz / d * 0.5; }
    } else if (qteInput) {
      // LIVE PLAYER INPUT! Camera faces +Z (South), so screen-up (move.y < 0) moves +Z and screen-right (move.x > 0) moves -X!
      mx = -qteInput.move.x;
      mz = -qteInput.move.y;
      const ml = Math.hypot(mx, mz);
      if (ml > 1) { mx /= ml; mz /= ml; }
      if (qteInput.b.attack.pressed && this.freeSlashCd <= 0) wantSlash = true;
      if (qteInput.b.dash.pressed && this.freeDashT <= 0) wantDash = true;
    }

    if (wantDash) {
      this.freeDashT = 0.22;
      const dl = Math.hypot(mx, mz);
      if (dl > 0.1) this.freeDashDir.set(mx / dl, mz / dl);
      else this.freeDashDir.set(Math.sin(this.freeYaw), Math.cos(this.freeYaw));
      cue('dash', 0.88);
    }

    const moveSpd = this.freeDashT > 0 ? 11.5 : 7.6;
    const vx = this.freeDashT > 0 ? this.freeDashDir.x * moveSpd : mx * moveSpd;
    const vz = this.freeDashT > 0 ? this.freeDashDir.y * moveSpd : mz * moveSpd;

    // Exact post-clamp world displacement -> MATHEMATICAL 0.00m foot slip even against gantry rim curbs!
    const ox = this.freePos.x;
    const oz = this.freePos.z;
    const nx = Math.max(-5.5, Math.min(5.5, ox + vx * dt));
    const nz = Math.max(Z - 4.4, Math.min(Z + 4.4, oz + vz * dt));
    const step = Math.hypot(nx - ox, nz - oz);
    this.freePos.set(nx, CATWALK_Y, nz);
    this.freeDist += step;
    this.freeSpeed = dt > 1e-4 ? step / dt : 0;
    if (this.freeSpeed > 0.35) {
      const targetYaw = Math.atan2(nx - ox, nz - oz);
      this.freeYaw = lerpAngle(this.freeYaw, targetYaw, Math.min(1, dt * 16));
    }

    if (wantSlash) {
      this.freeSlashCd = this.qteMode === 'auto' ? 0.56 : 0.26;
      // Check nearest unbroken lock within generous 3.1m katana reach!
      let hitIdx: 0 | 1 | -1 = -1;
      let bestD = 3.1;
      for (let i = 0; i < 2; i++) {
        if (this.lockHp[i] <= 0) continue;
        const lk = CATWALK_LOCKS[i];
        const d = Math.hypot(lk.x - this.freePos.x, lk.z - this.freePos.z);
        if (d < bestD) { bestD = d; hitIdx = i as 0 | 1; }
      }
      if (hitIdx === 0 || hitIdx === 1) {
        const lk = CATWALK_LOCKS[hitIdx];
        this.freeYaw = Math.atan2(lk.x - this.freePos.x, lk.z - this.freePos.z);
        this.choreo.triggerFreeSlash(this.freePos, this.freeYaw, V3(lk.x, lk.y + 1.1, lk.z));
        this.hitAnchorLock(hitIdx);
      } else {
        this.choreo.triggerFreeSlash(this.freePos, this.freeYaw, null);
      }
    }

    // Two telegraphed falling molten slag blocks onto the suspended gantry
    const fireSlag = (bit: number, sx: number, sz: number) => {
      if (this.freeSlagMask & (1 << bit)) return;
      this.freeSlagMask |= (1 << bit);
      fxSparks(V3(sx, CATWALK_Y + 0.35, sz), 0xff9a20, 16, 5.2, { life: 0.40 });
      fxRing(V3(sx, CATWALK_Y + 0.08, sz), 0xff7818, 2.2, { life: 0.38, width: 0.22, fill: 0.07 });
      cue('boom', 0.78);
      shake(0.28 * TUNE.shake);
    };
    if (t >= 5.95) fireSlag(0, -1.2, Z - 0.8);
    if (t >= 7.95) fireSlag(1,  1.5, Z + 0.9);
  }

  /** Update Act-1 molten sweeps & eruption, Act-2 telegraphed multi-block slag clusters + chain snaps, Act-3 plunging debris/geysers/speed streaks & Act-4 clash lighting! */
  private updateDynamicHazards(t: number, dt: number) {
    if (this.catwalkJoltT > 0) this.catwalkJoltT = Math.max(0, this.catwalkJoltT - dt);
    if (this.clashLightFlash > 0) this.clashLightFlash = Math.max(0, this.clashLightFlash - dt * 3.8);

    if (this.chaseWorld) {
      for (let i = 0; i < this.chaseWorld.locks.length; i++) {
        const lk = this.chaseWorld.locks[i];
        if (this.lockShake[i] > 0) {
          this.lockShake[i] = Math.max(0, this.lockShake[i] - dt);
          const s = this.lockShake[i] * 0.65;
          lk.coreMesh.position.set(Math.sin(t * 70) * s, 0, Math.cos(t * 62) * s);
        } else {
          lk.coreMesh.position.set(0, 0, 0);
        }
        lk.pipsGroup.rotation.y = t * 2.4;
        lk.ringMesh.scale.setScalar(0.95 + 0.12 * Math.sin(t * 6.0 + i));
      }
      // Update pulsing red-orange ground warning telegraph rings 0.65s BEFORE each molten slag cluster hits!
      const slagWin: ReadonlyArray<readonly [number, number]> = [[5.25, 5.95], [7.25, 7.95]];
      for (let i = 0; i < this.chaseWorld.slagWarnRings.length; i++) {
        const wm = this.chaseWorld.slagWarnRings[i];
        const [t0, t1] = slagWin[i];
        const on = t >= t0 && t <= t1 + 0.06;
        wm.visible = on;
        if (on) {
          const u = clamp01((t - t0) / (t1 - t0));
          wm.scale.setScalar(1.35 - u * 0.55 + Math.sin(t * 36) * 0.06);
          (wm.material as THREE.MeshBasicMaterial).opacity = 0.45 + 0.48 * u;
        }
      }
      this.chaseWorld.moltenLakeMat.uniforms.uTime.value = t;
      this.chaseWorld.moltenLakeMat.uniforms.uSurge.value = t >= T_CLASH_START ? 0.92 : (t >= T_ACT3_START ? 0.68 : 0.42);
    }

    // Continuous buoyant molten foundry embers & backlit furnace smoke across ALL 4 acts!
    this.emberAcc += dt;
    if (this.emberAcc >= 0.08 && dt > 0.0005) {
      this.emberAcc = 0;
      const h = this.camHeroAnchor;
      if (t < T_FREE_START) {
        // Act 1 burning courtyard & Colossus embers + furnace smoke!
        fxEmbers(V3((Math.random() - 0.5) * 9.0, 0.35 + Math.random() * 1.4, -7.0 - Math.random() * 7.0), 0xff9820, 4, { r: 1.4, up: 2.2, life: 0.85 });
      } else if (t < T_ACT3_START) {
        // Act 2 rising golden embers & steam from the blazing Crucible directly beneath the suspended gantry!
        const side = Math.random() < 0.5 ? -1 : 1;
        fxEmbers(V3(side * (6.2 + Math.random() * 2.5), CATWALK_Y - 2.4, P2_MINT_OFFSET_Z + (Math.random() - 0.5) * 10.0), 0xffa828, 4, { r: 1.4, up: 4.2, life: 1.05 });
        if (Math.random() < 0.45) fxSmoke(V3(side * 7.8, CATWALK_Y - 2.8, P2_MINT_OFFSET_Z + (Math.random() - 0.5) * 9.0), 0x4a2414, 2, { r: 1.2, spd: 1.4, up: 3.2, s: 0.85, life: 0.90 });
      } else if (t >= T_ACT4_START) {
        // Act 4 blazing Luoyang Crucible embers drifting across the foreground!
        fxEmbers(V3(h.x + (Math.random() - 0.5) * 11.0, 0.4 + Math.random() * 2.4, P2_MINT_OFFSET_Z - 3.5 + (Math.random() - 0.5) * 8.0), 0xffa828, 4, { r: 1.6, up: 2.4, life: 1.05 });
      }
    }

    // Act 1 Yan Hu tight diagonal halberd glint (t = 0.98s — NO stretched dotted bar!) & explosive molten floor-rupture sparks (t = 3.68s -> Act 2!)
    if (t >= 0.98 && t < 1.35 && !(this.hazardSlamMask & 4)) {
      this.hazardSlamMask |= 4;
      slashArc.scaledLine({
        a: V3(0.45, 2.05, -3.75),
        b: V3(-0.75, 1.15, -4.45),
        palette: 'iai',
        cubeSize: 0.16,
        life: 0.22,
        hdrMul: 1.45,
      });
      fxFlare(V3(-0.15, 1.55, -4.15), 0xffb838, 2.8, 0.28);
      fxSparks(V3(-0.15, 1.55, -4.15), 0xffc844, 20, 6.2, { life: 0.36 });
      cue('swingHeavy', 0.98);
    }
    if (t >= 3.68 && t < T_FREE_START && !(this.hazardSlamMask & 2)) {
      this.hazardSlamMask |= 2;
      GRADE.flash = Math.max(GRADE.flash, 0.46);
      fxFlare(V3(-0.2, 0.95, -4.4), 0xffd258, 4.6, 0.40);
      fxSparks(V3(-0.2, 0.85, -4.4), 0xffc844, 42, 9.2, { life: 0.56 });
      fxRing(V3(-0.2, 0.16, -4.4), 0xff9a20, 7.2, { life: 0.54, width: 0.32, fill: 0.10 });
      fxSmoke(V3(-0.2, 0.6, -4.4), 0x482414, 14, { r: 2.2, spd: 3.0, up: 2.4, s: 0.85, life: 0.85 });
      cue('boom', 0.98);
      shake(0.56 * TUNE.shake);
    }

    this.headGroup.visible = t < T_FREE_START;
    this.chaseHazardBatch.reset();
    // Act 2 Multi-Block Incandescent Molten Slag Clusters (5.25..6.40s & 7.25..8.40s) with trailing hot crust chunks!
    const pushSlagCluster = (sx: number, sz: number, tStart: number) => {
      const f = clamp01((t - tStart) / 0.68);
      const y = lerp(CATWALK_Y + 7.2, CATWALK_Y + 0.48, f * f);
      this.chaseHazardBatch.pushTilted(sx, y, sz, 0.64, 0.48, 0.64, f * 2.2, f * 1.4, 0.2, 0x3a1c12, 0xff8c18, 0x1e0e08);
      this.chaseHazardBatch.pushTilted(sx + 0.36, y + 0.32, sz - 0.24, 0.34, 0.28, 0.38, -f * 3.1, f * 2.0, 0.5, 0x562210, 0xffd248, 0x2a1008);
      this.chaseHazardBatch.pushTilted(sx - 0.32, y + 0.26, sz + 0.28, 0.30, 0.26, 0.32, f * 2.8, -f * 2.4, -0.4, 0x2e160e, 0xffa828, 0x180a06);
    };
    if (t >= 5.25 && t <= 6.40) pushSlagCluster(-1.2, P2_MINT_OFFSET_Z - 0.8, 5.25);
    if (t >= 7.25 && t <= 8.40) pushSlagCluster( 1.5, P2_MINT_OFFSET_Z + 0.9, 7.25);

    // Act 3 Extreme 70° Vertical Plunge: 16 falling iron gantry beams/chunks + far-corner outer moat molten jets (never clipping lens!) + upward-rushing ember streaks!
    this.fieryChainBatch.reset();
    if (t >= T_ACT3_START && t <= T_ACT4_START + 0.35) {
      const pu = clamp01((t - T_ACT3_START) / (T_ACT4_START - T_ACT3_START));
      const Z4 = P2_MINT_OFFSET_Z;
      if (!(this.hazardSlamMask & 8)) {
        this.hazardSlamMask |= 8;
        // Compact molten geysers strictly in the far outer caldera corners (±12.6, Z4 ± 11.6) so NOTHING clips the camera corners!
        for (const [gx, gz] of [[-12.6, Z4 - 11.4], [12.6, Z4 - 11.4], [-12.6, Z4 + 11.4], [12.6, Z4 + 11.4]] as const) {
          this.copperFx?.spawnColumn(gx, gz, { baseY: -1.5, maxH: 2.5, radius: 0.54, riseDur: 0.60, holdDur: 0.65, slumpDur: 0.85 });
        }
      }
      for (let k = 0; k < 16; k++) {
        const ang = k * 0.42 + 0.25;
        const rx = Math.cos(ang) * (2.2 + (k % 4) * 1.45);
        const rz = Z4 + Math.sin(ang) * (2.0 + (k % 3) * 1.55);
        const ry = Math.max(-1.0, (18.5 + k * 1.5) * (1 - pu * pu * 1.06));
        const isBeam = (k % 3) === 0;
        this.chaseHazardBatch.pushTilted(rx, ry, rz, isBeam ? 1.15 : 0.68, 0.36, isBeam ? 0.38 : 0.78, pu * 5.6 + k, pu * 3.8, k * 0.4, 0x3e2a20, 0xff7e20, 0x1a1412);
      }
      // Sleek vertical high-speed ember streaks screaming UPWARD around the outer perimeter (strict >= 3.6m camera clearance -> ZERO blurry foreground bars!)
      const h = this.camHeroAnchor;
      const cp = worldCamera.position;
      for (let k = 0; k < 22; k++) {
        const ang = k * 2.399;
        const rad = 3.8 + (k % 5) * 1.45;
        const frac = ((t * 4.8 + k * 0.17) % 1.0);
        const sx = h.x + Math.cos(ang) * rad;
        const sy = h.y - 5.5 + frac * 12.5;
        const sz = h.z + Math.sin(ang) * rad;
        if (Math.hypot(sx - cp.x, sy - cp.y, sz - cp.z) < 3.6) continue;
        this.fieryChainBatch.push(sx, sy, sz, 0.036, 1.15, 0.036, (k & 1) ? 0xffc844 : 0xff7218);
      }
      if (t >= T_ACT4_START && !(this.hazardSlamMask & 1)) {
        this.hazardSlamMask |= 1;
        GRADE.flash = Math.max(GRADE.flash, 0.42);
        fxSparks(V3(-2.6, 0.3, Z4 + 0.4), 0xffb838, 34, 8.2, { life: 0.50 });
        fxRing(V3(0, 0.12, Z4), 0xff8c18, 7.6, { life: 0.54, width: 0.34, fill: 0.10 });
        cue('boom', 0.98);
        shake(0.60 * TUNE.shake);
      }
    }
    this.chaseHazardBatch.commit();
    this.chaseHazardBatch.mesh.visible = (t >= 5.25 && t <= 8.40) || (t >= T_ACT3_START && t <= T_ACT4_START + 0.35);
    this.fieryChainBatch.commit();
    this.fieryChainBatch.mesh.visible = t >= T_ACT3_START && t <= T_ACT4_START + 0.12;

    // Dynamic blazing steel-clash & anvil rim light!
    if (this.clashLightFlash > 0.02 || (t >= T_CLASH_START && t < T_FREEZE_END)) {
      const h = this.camHeroAnchor;
      const bp = evalBossRoute(t, this.clashPushSmooth);
      this.clashLight.position.set((h.x + bp.x) * 0.5, h.y + 1.5, (h.z + bp.z) * 0.5 + 0.4);
      const baseHold = t >= T_CLASH_START && t < T_FREEZE_END ? 3.8 : 0.0;
      this.clashLight.intensity = baseHold + this.clashLightFlash * 11.0;
    } else {
      this.clashLight.intensity = 0;
    }
  }

  private resolveShiftStage(t: number): { stage: MintDramaStage; progress: number; flash?: number } {
    if (t < 1.20) return { stage: 'omen', progress: clamp01(t / 1.20) };
    if (t < T_CLASH_START) return { stage: 'motion', progress: clamp01((t - 1.20) / (T_CLASH_START - 1.20)) };
    if (t < T_FREEZE_START) {
      const p = clamp01((t - T_CLASH_START) / (T_FREEZE_START - T_CLASH_START));
      const flash = Math.exp(-Math.pow((t - 14.95) / 0.26, 2));
      return { stage: 'catch', progress: p, flash };
    }
    if (t < T_FREEZE_END) return { stage: 'hold', progress: clamp01((t - T_FREEZE_START) / (T_FREEZE_END - T_FREEZE_START)) };
    return { stage: 'p2', progress: clamp01((t - T_FREEZE_END) / (SHIFT_DUR - T_FREEZE_END)) };
  }

  private placeBossAt(x: number, y: number, z: number, yaw: number) {
    const bp = this.host.bossPos();
    if (bp) bp.set(x, 0, z);
    const ba = this.host.bossActor?.();
    if (ba) {
      ba.home.set(x, y, z);
      ba.root.position.set(x, y, z);
      ba.yaw = yaw;
      ba.root.rotation.y = yaw;
    }
  }

  private parkMinionsSafely() {
    const ms = this.host.minions?.();
    if (!ms?.length) return;
    // Always park minions strictly on the OUTER furnace ring (>= 12.5m from Central Hub!) so they NEVER cheap-shot Liu Bai on handoff!
    const outerRing: ReadonlyArray<readonly [number, number]> = [
      [-13.8, 0.0], [13.8, 0.0], [0.0, -12.6], [0.0, 12.6],
      [-8.4, -12.6], [8.4, -12.6], [-8.4, 12.6], [8.4, 12.6],
    ];
    for (let i = 0; i < ms.length; i++) {
      const [ax, az] = outerRing[i % outerRing.length];
      ms[i].a.root.visible = true;
      ms[i].pos.set(ax, 0, az);
      ms[i].a.place(ms[i].pos, 0);
    }
  }

  private updateShiftVisuals(t: number, dt: number, qteInput?: SetpieceQteInputSnap) {
    // 0) Detect hard-cut shot transitions -> trigger 0ms instant director cut (eliminates ALL cross-map swoop/whip-pan bugs!)
    const shotId = this.resolveShotId(t);
    if (shotId !== this.lastShotId) {
      this.lastShotId = shotId;
      this.pendingCameraCut = true;
    }
    const rawSlow = this.qte?.hudState()?.targetBtn != null && !this.freePhaseActive ? 1 : 0;
    this.slowCamK += (rawSlow - this.slowCamK) * Math.min(1, Math.max(0.016, dt) * 6.0);

    this.applyContinuousWorldVisibility(t);
    this.choreo.stepTimers(dt);
    // Hide Phase-1 background grunts during the setpiece so zero static minions photobomb Act 1 close-ups!
    const ms = this.host.minions?.();
    if (ms?.length) {
      for (const m of ms) m.a.root.visible = false;
    }

    // 1) Compute Hero state across all 4 vertically-stacked acts (including TRUE ZERO-SLIP FREE-CONTROL in Act 2!)
    let hs: MintHeroPoseState;
    if (t < T_FREE_START) {
      const r = evalAct1Route(t);
      hs = { ...r, curv: 0, clashPush: 0 };
      // Pre-stage Act 2 starting position on the Suspended Iron Gantry directly above the Crucible!
      this.freePos.set(-0.8, CATWALK_Y, P2_MINT_OFFSET_Z - 2.6);
      this.freeDist = 0;
      this.act2CamX = -0.8;
      this.act2CamZ = P2_MINT_OFFSET_Z - 1.2;
    } else if (t < T_FREE_EXIT_START) {
      if (this.frozenShiftT == null) {
        this.stepFreeControlCatwalk(dt, t, qteInput);
      }
      const kCam = Math.min(1, Math.max(0.016, dt) * 6.5);
      this.act2CamX += (this.freePos.x - this.act2CamX) * kCam;
      this.act2CamZ += (this.freePos.z - this.act2CamZ) * kCam;
      hs = {
        x: this.freePos.x,
        y: CATWALK_Y,
        z: this.freePos.z,
        yaw: this.freeYaw,
        speed: this.freeSpeed,
        dist: this.freeDist,
        curv: 0,
        airborne: false,
        mode: 'free',
        modeU: 0,
        weaveSign: 0,
        weaveAmt: 0,
        clashPush: 0,
      };
      this.freeExitSnap.copy(this.freePos);
      this.freeExitCaptured = false;
    } else if (t < T_ACT3_START) {
      // If any anchor lock wasn't broken before timer expiry -> apply fair non-lethal chip damage & snap them open!
      if (!this.freePenaltyApplied) {
        this.freePenaltyApplied = true;
        const unbroken = (this.lockHp[0] > 0 ? 1 : 0) + (this.lockHp[1] > 0 ? 1 : 0);
        if (unbroken > 0) {
          this.host.onQteMissDamage?.(unbroken * 4);
          this.choreo.triggerMissHurt(this.freePos);
        }
        if (this.chaseWorld) {
          for (const lk of this.chaseWorld.locks) {
            lk.coreMesh.visible = false;
            lk.chainMesh.visible = false;
            lk.ringMesh.visible = false;
            lk.pipsGroup.visible = false;
          }
        }
      }
      if (!this.freeExitCaptured) {
        this.freeExitCaptured = true;
        this.freeExitSnap.copy(this.freePos);
      }
      const u = clamp01((t - T_FREE_EXIT_START) / (T_ACT3_START - T_FREE_EXIT_START));
      const dropY = CATWALK_Y - 2.4 * (u * u);
      hs = {
        x: this.freeExitSnap.x,
        y: dropY,
        z: this.freeExitSnap.z,
        yaw: this.freeYaw,
        speed: 0,
        dist: this.freeDist,
        curv: 0,
        airborne: true,
        mode: 'plunge',
        modeU: u * 0.30,
        weaveSign: 0,
        weaveAmt: 0,
        clashPush: 0,
      };
    } else {
      const r = evalAct3And4Route(t, this.freeExitSnap.x, this.freeExitSnap.z);
      const targetPush = this.clashMashCount / 5;
      this.clashPushSmooth += (targetPush - this.clashPushSmooth) * Math.min(1, dt * 10);
      hs = { ...r, curv: 0, weaveSign: 0, weaveAmt: 0, clashPush: Math.max(this.clashPushSmooth, r.mode === 'clash' ? smooth(Math.max(0, (r.modeU - 0.72) / 0.28)) : 0) };
    }

    this.lastHeroState = hs;
    this.camHeroAnchor.set(hs.x, hs.y, hs.z);

    // Keep shadow box, light focus & Task B's MintSkySystem smoothly centered with the traveling world!
    followShadow(hs.x, hs.z);
    lightFocus.set(hs.x, hs.y, hs.z);
    this.mintSky.worldOffset.set(hs.x * 0.2, hs.y, hs.z);

    // Apply hero world position + CineActing pose EVERY FRAME directly (zero lag, immune to external scriptPose wipes!)
    this.host.resetHeroMotion?.();
    const hp = this.host.heroPos();
    hp.set(hs.x, 0, hs.z);
    const ha = this.host.heroActor?.();
    if (ha) {
      if (ha.act) { ha.act.cancel(); ha.act = null; }
      ha.body.scale.set(1, 1, 1);
      ha.off.set(0, 0, 0);
      ha.root.visible = true;
      ha.home.set(hs.x, hs.y, hs.z);
      ha.root.position.set(hs.x, hs.y, hs.z);
      ha.yaw = hs.yaw;
      ha.root.rotation.y = hs.yaw;
      this.choreo.applyHeroPose(ha, hs, t, this.shiftDur, this.frozenShiftT !== null);
    }

    // Apply Yan Hu boss position + CineActing pose
    const bp = evalBossRoute(t, hs.clashPush);
    this.placeBossAt(bp.x, bp.y, bp.z, bp.yaw);
    const ba = this.host.bossActor?.();
    if (ba) {
      this.choreo.applyBossPose(ba, bp, t, this.shiftDur, this.frozenShiftT !== null);
    }

    // Update dynamic falling obstacles, rolling Bronze Head springboard, and fiery chain barriers
    this.updateDynamicHazards(t, dt);

    // Sync Task B's natural burning-Luoyang sky, volumetric smoke & stage grading!
    const st = this.resolveShiftStage(t);
    setMintVistaCollapse(clamp01((t - 4.0) / 4.0));
    this.syncAtmosphereStage(st.stage, st.progress, this.frozenShiftT != null ? 0 : Math.max(0.001, dt), {
      copperRise: clamp01(t / 14.0),
      nanggongSurge: clamp01((t - 5.0) / 5.0),
      flash: st.flash,
    });
    this.copperFx?.update(Math.max(0.001, dt));
  }

  skipShift() {
    if (!this.shiftActive) return;
    if (this.qte?.active) this.qte.finish(true);
    this.cineShot.stop();
    CINE_LENS.reset();
    GRADE.flash = 0;
    slashArc.clear();
    this.host.setHeroScriptPose?.(null);
    this.choreo.reset();

    this.lockPermanentPhase2Arena();
    this.host.refreshNav();
    const [hx, hz] = P2_MINT_CRUCIBLE_LAYOUT.heroStand;
    const [bx, bz] = P2_MINT_CRUCIBLE_LAYOUT.bossStand;
    this.host.placeHeroSafe(hx, hz);
    const ha = this.host.heroActor?.();
    if (ha) ha.body.position.set(0, 0, 0);
    this.placeBossAt(bx, 0, bz, Math.atan2(hx - bx, hz - bz));
    this.parkMinionsSafely();

    this.shiftActive = false;
    this.shifted = true;
    this.frozenShiftT = null;
    this.pendingCameraCut = true;
    this.host.onShiftEnd?.();
    this.host.setHeroInv(2.8);
  }

  freezeShiftAt(t: number | null) {
    const prevT = this.shiftT;
    if (t != null) {
      if (!this.shiftActive) {
        this.shifted = false;
        this.startShift();
      }
      this.frozenShiftT = t;
      if (Math.abs(t - prevT) > 0.18) {
        this.pendingCameraCut = true;
        slashArc.clear();
      }
      this.shiftT = Math.max(0, Math.min(this.shiftDur - 0.02, t));
      // Deterministic free-control snapshot position when scrubbing directly into Zone 2!
      if (this.shiftT >= T_FREE_START && this.shiftT < T_FREE_EXIT_START) {
        const fu = clamp01((this.shiftT - T_FREE_START) / (T_FREE_EXIT_START - T_FREE_START));
        this.freePos.set(fu < 0.5 ? lerp(-0.8, -2.8, fu * 2) : lerp(-2.8, 2.8, (fu - 0.5) * 2), CATWALK_Y, P2_MINT_OFFSET_Z + lerp(-2.2, 1.2, fu));
        this.freeYaw = fu < 0.5 ? -0.9 : 0.9;
        this.act2CamX = this.freePos.x;
        this.act2CamZ = this.freePos.z;
      }
      this.cineShot.setTime(this.shiftT);
      this.updateShiftVisuals(this.shiftT, 0.001);
      this.cineShot.syncLensNow();
    } else {
      this.frozenShiftT = null;
    }
  }

  update(realDt: number, skipPressed: boolean, qteInput?: SetpieceQteInputSnap) {
    const dt = Math.min(0.05, Math.max(0, realDt));

    this.dripT -= dt;
    if (this.dripT <= 0 && !this.shifted && !this.shiftActive) {
      this.dripT = 0.24;
      fxEmbers(V3(-3.6 + Math.random() * 0.7, 0.22, -13.0), 0xff9218, 2, { r: 0.22, up: 0.85, life: 0.55 });
    }

    if (this.introActive) {
      this.introT += dt;
      if ((skipPressed && this.introT > 0.25) || this.introT >= this.introDur) {
        this.introActive = false;
      }
    }

    if (this.shiftActive) {
      let simDt = dt;
      if (this.frozenShiftT != null) {
        this.shiftT = this.frozenShiftT;
        simDt = 0;
      } else if (this.qte?.active && qteInput) {
        // During Act 2 free control, keep real 1.0x speed so player movement & slashes feel crisp!
        if (this.freePhaseActive) {
          if (qteInput.skipHeld && this.shiftT > 0.45) {
            this.skipShift();
            return;
          }
          simDt = dt;
        } else {
          const step = this.qte.step(realDt, this.shiftT, qteInput);
          if (step.skipped) {
            this.skipShift();
            return;
          }
          simDt = step.simDt;
        }
        this.shiftT += simDt;
      } else {
        if (qteInput?.skipHeld && this.shiftT > 0.45) {
          this.skipShift();
          return;
        }
        this.shiftT += simDt;
      }

      this.host.setHeroInv(35);
      this.cineShot.setTime(this.shiftT);
      this.updateShiftVisuals(this.shiftT, simDt, qteInput);

      if (this.frozenShiftT == null && this.shiftT >= this.shiftDur) {
        if (this.qte?.active) this.qte.finish(false);
        this.cineShot.stop();
        CINE_LENS.reset();
        GRADE.flash = 0;
        slashArc.clear();
        this.choreo.reset();
        this.host.setHeroScriptPose?.(null);

        this.lockPermanentPhase2Arena();
        this.host.refreshNav();
        const [hx, hz] = P2_MINT_CRUCIBLE_LAYOUT.heroStand;
        const [bx, bz] = P2_MINT_CRUCIBLE_LAYOUT.bossStand;
        this.host.placeHeroSafe(hx, hz);
        const ha = this.host.heroActor?.();
        if (ha) ha.body.position.set(0, 0, 0);
        this.placeBossAt(bx, 0, bz, Math.atan2(hx - bx, hz - bz));
        this.parkMinionsSafely();

        this.shiftActive = false;
        this.shifted = true;
        this.pendingCameraCut = true;
        this.host.onShiftEnd?.();
        this.host.setHeroInv(2.8);
      }
    } else {
      if (this.chaseWorld && this.shifted) {
        this.chaseWorld.moltenLakeMat.uniforms.uTime.value += dt;
      }
      this.syncAtmosphereStage(this.shifted ? 'p2' : 'p1', 1.0, dt);
      if (this.demoElementActive) {
        this.copperFx?.update(dt);
      }
    }
  }

  demoElementStage(stage: number) {
    this.demoElementActive = false;
    this.introActive = false;
    this.ensureChaseWorldBuilt();
    this.copperFx!.clear();
    this.copperFx!.spawnColumn(0.0, 0.0, { baseY: -0.26, maxH: 1.38, radius: 1.78, riseDur: 0.60, holdDur: 0.50, slumpDur: 0.65 });
    const steps = stage === 0 ? 8 : stage === 1 ? 16 : stage === 2 ? 25 : 62;
    for (let i = 0; i < steps; i++) this.copperFx!.update(1 / 30);
  }

  camPose(normal: MintCam): MintCam | null {
    if (this.introActive) {
      const hp = this.host.heroPos();
      const shotBase = V3(hp.x - 1.35, 2.55, hp.z + 3.85);
      const shotLook = V3(-0.35, 0.45, -18.5);
      const midBase = V3(hp.x * 0.5, 5.8, hp.z + 8.6);
      const midLook = V3(0.0, -0.1, -13.5);
      if (this.introT < 1.05) {
        const p = smooth(this.introT / 1.05);
        return { base: shotBase.clone().lerp(V3(hp.x - 0.9, 2.85, hp.z + 4.35), p), look: shotLook.clone().lerp(V3(0, 0.3, -17.0), p), fov: 54 - 1.5 * p };
      }
      if (this.introT < 1.55) {
        const p = smooth((this.introT - 1.05) / 0.50);
        return { base: V3(hp.x - 0.9, 2.85, hp.z + 4.35).lerp(midBase, p), look: V3(0, 0.3, -17.0).lerp(midLook, p), fov: 52.5 + (50 - 52.5) * p };
      }
      const p = smooth((this.introT - 1.55) / (this.introDur - 1.55));
      return { base: midBase.clone().lerp(normal.base, p), look: midLook.clone().lerp(normal.look, p), fov: 50 + (normal.fov - 50) * p };
    }

    if (this.shiftActive) {
      const cf = this.evalChaseCamFrame(this.shiftT);
      let normalForShot = normal;
      if (this.shiftT >= T_FREEZE_END - 0.05) {
        const [ex, ez] = P2_MINT_CRUCIBLE_LAYOUT.heroStand;
        const dy = normal.base.y - normal.look.y;
        const dz = normal.base.z - normal.look.z;
        const ly = normal.look.y;
        normalForShot = {
          base: V3(ex, ly + dy, ez - 0.8 + dz + P2_MINT_OFFSET_Z),
          look: V3(ex, ly, ez - 0.8 + P2_MINT_OFFSET_Z),
          fov: normal.fov,
        };
      }
      const pose = this.cineShot.camPose(normalForShot, (cam, ct) => {
        if (ct <= T_FREEZE_END) cam.fov = cf.fov;
        // Palpable iron-clash & vertical-plunge micro-vibration!
        const vib = (ct >= T_ACT3_START && ct < T_ACT4_START) ? 0.048
          : (ct >= T_CLASH_START && ct < T_FREEZE_START) ? 0.022 + this.clashLightFlash * 0.018
          : (this.catwalkJoltT > 0 ? (this.catwalkJoltT / 0.45) * 0.065 : 0);
        if (vib > 0.001) {
          cam.base.x += Math.sin(ct * 62.0) * vib;
          cam.base.y += Math.cos(ct * 71.0) * vib * 0.85;
        }
      });
      return pose;
    }
    return null;
  }

  private measureActorScreenPct(a: BattleActor | null | undefined) {
    if (!a) return null;
    a.root.updateMatrixWorld(true);
    worldCamera.updateMatrixWorld(true);
    const b = a.bones;
    const pts: THREE.Vector3[] = [];
    const headBone = b.hat ?? b.head;
    let headNdcX = 0, headNdcY = -2;
    if (headBone) {
      const p = new THREE.Vector3();
      headBone.getWorldPosition(p);
      p.y += b.hat ? 0.22 : 0.28;
      pts.push(p);
      const hp = p.clone().project(worldCamera);
      headNdcX = hp.x; headNdcY = hp.y;
    }
    for (const fb of [b.footL, b.footR, b.shinL, b.shinR].filter(Boolean)) {
      const p = new THREE.Vector3();
      fb!.getWorldPosition(p);
      if (fb === b.shinL || fb === b.shinR) p.y -= 0.34;
      pts.push(p);
    }
    if (pts.length < 2) {
      const rp = new THREE.Vector3();
      a.root.getWorldPosition(rp);
      pts.push(rp.clone().add(V3(0, 1.82, 0)), rp.clone());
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
    const toPct = (ndc: number) => +(((ndc + 1) * 0.5) * 100).toFixed(1);
    const headPct = anyFront ? toPct(headNdcY) : 0;
    const headPctX = anyFront ? toPct(headNdcX) : 0;
    const headMinEdgePct = anyFront ? +Math.min(headPct, 100 - headPct, headPctX, 100 - headPctX).toFixed(1) : -1;
    return { pct: +pct.toFixed(1), headPct, headPctX, headMinEdgePct, inView };
  }

  state() {
    const ha = this.host.heroActor?.() ?? null;
    const ba = this.host.bossActor?.() ?? null;
    const heroBox = this.measureActorScreenPct(ha);
    const bossBox = this.measureActorScreenPct(ba);
    let heroBossDist = 0;
    let footLWorld: [number, number, number] | null = null;
    let footRWorld: [number, number, number] | null = null;
    let heroHeadTopY: number | null = null;
    let heroFootMinY: number | null = null;
    let heroHipY: number | null = null;
    let heroChestY: number | null = null;
    if (ha) {
      ha.root.updateMatrixWorld(true);
      const hb = ha.bones.hat ?? ha.bones.head;
      if (hb) { const p = new THREE.Vector3(); hb.getWorldPosition(p); heroHeadTopY = +(p.y + (ha.bones.hat ? 0.22 : 0.28)).toFixed(3); }
      if (ha.bones.hips) { const p = new THREE.Vector3(); ha.bones.hips.getWorldPosition(p); heroHipY = +p.y.toFixed(3); }
      if (ha.bones.chest) { const p = new THREE.Vector3(); ha.bones.chest.getWorldPosition(p); heroChestY = +p.y.toFixed(3); }
      if (ha.bones.footL) { const p = new THREE.Vector3(); ha.bones.footL.getWorldPosition(p); footLWorld = [+p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4)]; }
      if (ha.bones.footR) { const p = new THREE.Vector3(); ha.bones.footR.getWorldPosition(p); footRWorld = [+p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4)]; }
      if (footLWorld && footRWorld) heroFootMinY = +Math.min(footLWorld[1], footRWorld[1]).toFixed(3);
    }
    if (ha && ba) {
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
      shiftTExact: this.shiftT,
      shiftDur: SHIFT_DUR,
      activeZone: this.activeZone,
      freePhaseActive: this.freePhaseActive,
      freeLocksBroken: this.freeLocksBroken,
      freeLockHits: this.freeLockHits,
      lockHp: [...this.lockHp],
      chainMashCleaved: this.chainMashCleaved,
      clashMashCount: this.clashMashCount,
      heroPos: [+this.lastHeroState.x.toFixed(3), +this.lastHeroState.y.toFixed(3), +this.lastHeroState.z.toFixed(3)],
      heroSpeed: +this.lastHeroState.speed.toFixed(2),
      heroDist: +this.lastHeroState.dist.toFixed(2),
      footLWorld,
      footRWorld,
      heroHeadTopY,
      heroFootMinY,
      heroHipY,
      heroChestY,
      skyStage: this.mintSky.cfg.stage,
      skyStageProgress: +this.mintSky.cfg.stageProgress.toFixed(2),
      grade: this.mintSky.getMintGrade().map(v => +v.toFixed(2)),
      heroScreenPct: heroBox?.pct ?? 0,
      heroHeadPct: heroBox?.headPct ?? 0,
      heroHeadPctX: heroBox?.headPctX ?? 0,
      heroHeadMinEdgePct: heroBox?.headMinEdgePct ?? -1,
      heroInView: heroBox?.inView ?? false,
      bossScreenPct: bossBox?.pct ?? 0,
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
    this.cineShot.stop();
    CINE_LENS.reset();
    GRADE.flash = 0;
    slashArc.clear();
    this.restorePhase1Visibility();
    this.chaseWorld?.dispose();
    this.chaseWorld = null;
    this.qte?.dispose();
    this.copperFx?.dispose();
    this.chaseHazardBatch.dispose();
    this.fieryChainBatch.dispose();
    this.host.setHeroScriptPose?.(null);
    for (const s of this.extraSolids) s.on = false;
    this.headSolid.on = false;
    for (const s of this.p2ArenaSolids) s.on = false;
    if (this.hemiLight) {
      this.hemiLight.color.copy(this.hemiOrigSky);
      this.hemiLight.groundColor.copy(this.hemiOrigGround);
      this.hemiLight.intensity = this.hemiOrigI;
    }
    setVolumetricSky(null);
    this.mintSky.dispose();
    this.group.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry?.dispose();
        const m = o.material;
        if (Array.isArray(m)) m.forEach(x => x.dispose());
        else m?.dispose();
      }
    });
    this.group.parent?.remove(this.group);
  }
}
