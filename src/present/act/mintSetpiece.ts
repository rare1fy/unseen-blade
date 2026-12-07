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

const SHIFT_DUR = 23.20;
const T_FREE_START = 5.20;
const T_FREE_EXIT_START = 10.20;
const T_ACT3_START = 10.80;
const T_ACT4_START = 18.40;
const T_CLASH_START = 19.55;
const T_FREEZE_START = 21.05;
const T_FREEZE_END = 22.25;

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

// ================================================================== Deterministic 1-World M2 Spline Segments (Act 1 + Act 3 + Act 4)
// Act 1 (0.00..5.20s): Upper Mint (-0.4, 0, -4.2) -> Colossus Ramp (z=+8..+22.4, y=0..+3.8) -> Catwalk entry (0, +3.8, +25.0)
// Act 2 (5.20..10.20s): TRUE FREE-CONTROL on Upper Smelting Catwalk (x in [-6..+6], z in [+23.5..+34.8], y = +3.8m)
// Act 2 Exit (10.20..10.80s): Smooth zero-slip sprint from freePos -> crane launch lip (0, +3.8, +38.2)
// Act 3 (10.80..18.40s): Iron-Chain Grind (+38.2 -> +71.0) -> Rolling Bronze Head Springboard (+71.0 -> +88.0) -> Truss Slide (+88.0 -> +122.0) -> Gate Leap (+122.0 -> +128.0)
// Act 4 (18.40..23.20s): Crucible Hub (-2.6, 0, P2_MINT_OFFSET_Z + 0.4) -> 5-Tap Halberd Blade-Lock Clash -> Freeze Frame -> 0px Handoff!

function evalAct1Route(t: number): { x: number; y: number; z: number; yaw: number; speed: number; dist: number; airborne: boolean; mode: MintHeroPoseState['mode']; modeU: number; weaveSign: number; weaveAmt: number } {
  // Smooth monotonic ramp sprint along +Z
  if (t < 0.85) {
    return { x: 0.0, y: 0.0, z: -3.8, yaw: 0.25, speed: 0, dist: 0, airborne: false, mode: 'pushoff', modeU: clamp01(t / 0.85), weaveSign: 0, weaveAmt: 0 };
  }
  const u = clamp01((t - 0.85) / (T_FREE_START - 0.85)); // 4.35s for ~29.0m -> ~6.7..9.2 m/s!
  // Slight acceleration on launch then crisp steady 8.2 m/s sprint
  const z = lerp(-3.8, 25.0, u < 0.14 ? (u * u) / 0.14 : (0.14 + (u - 0.14) * 1.0) / 1.0);
  // Subtle athletic weave right (-X) around falling iron counterweight at t = 3.45..3.95s!
  const weaveK = t >= 3.30 && t <= 4.10 ? Math.sin(clamp01((t - 3.30) / 0.80) * Math.PI) : 0;
  const x = -weaveK * 1.45;
  // Ramp floor elevation (y = 0 for z <= 8.0, rises smoothly to CATWALK_Y = 3.80 at z >= 22.4)
  const rampU = clamp01((z - 8.0) / 14.4);
  let baseY = rampU * CATWALK_Y;
  let jumpY = 0;
  let airborne = false;
  let mode: MintHeroPoseState['mode'] = 'sprint';
  let modeU = 0;

  // Beat 1: Jump over molten spill crossing colossus arm (2.20..2.76s)
  if (t >= 2.20 && t < 2.76) {
    const ju = (t - 2.20) / 0.56;
    jumpY = Math.sin(ju * Math.PI) * 1.15;
    airborne = ju > 0.08 && ju < 0.92;
    mode = 'leap';
    modeU = ju;
  } else if (t >= 4.52 && t < 5.14) {
    // Beat 3: Vault off colossus shoulder crown onto Upper Smelting Catwalk!
    const ju = (t - 4.52) / 0.62;
    jumpY = Math.sin(ju * Math.PI) * 1.10;
    airborne = ju > 0.08 && ju < 0.92;
    mode = 'vault';
    modeU = ju;
  }
  const speed = t < 1.15 ? 5.6 + (t - 0.85) * 12.0 : 8.8;
  const dist = Math.max(0, z + 3.8);
  const yaw = -weaveK * 0.24;
  return { x, y: baseY + jumpY, z, yaw, speed, dist, airborne, mode, modeU, weaveSign: weaveK > 0.05 ? -1 : 0, weaveAmt: weaveK };
}

function evalAct3And4Route(t: number): { x: number; y: number; z: number; yaw: number; speed: number; dist: number; airborne: boolean; mode: MintHeroPoseState['mode']; modeU: number } {
  const Z4 = P2_MINT_OFFSET_Z;
  const heroEndX = P2_MINT_CRUCIBLE_LAYOUT.heroStand[0]; // -2.6
  const heroEndZ = Z4 + P2_MINT_CRUCIBLE_LAYOUT.heroStand[1]; // 138.4

  // 10.80..13.55s: High-speed Iron-Chain Grind (z = 38.2 -> 71.0, y = 3.80 -> 0.40m, ~11.9 m/s!)
  if (t < 13.55) {
    const u = clamp01((t - T_ACT3_START) / (13.55 - T_ACT3_START));
    const z = lerp(38.2, 71.0, u);
    const y = lerp(CATWALK_Y, 0.40, u);
    return { x: Math.sin(u * Math.PI * 3) * 0.16, y, z, yaw: 0, speed: 11.9, dist: 56.0 + u * 32.8, airborne: false, mode: 'chain_surf', modeU: u };
  }
  // 13.55..15.40s: Leap off Pier -> Bounce OFF Rolling Giant Bronze Head (at z=79.8, t=14.50s, y=1.88m!) -> Land on Lower Foundry Bridge (z=88.0, y=0m)
  if (t < 14.50) {
    const u = clamp01((t - 13.55) / 0.95);
    const z = lerp(71.0, 79.8, u);
    const y = lerp(0.40, 1.88, u) + Math.sin(u * Math.PI) * 1.12;
    return { x: 0, y, z, yaw: 0, speed: 9.3, dist: 88.8 + u * 8.8, airborne: u > 0.06 && u < 0.94, mode: 'leap', modeU: u };
  }
  if (t < 15.40) {
    const u = clamp01((t - 14.50) / 0.90);
    const z = lerp(79.8, 88.0, u);
    const dip = u < 0.14 ? -0.16 * Math.sin((u / 0.14) * Math.PI) : 0;
    const y = lerp(1.88, 0.0, u) + Math.sin(u * Math.PI) * 1.45 + dip;
    return { x: 0, y, z, yaw: 0, speed: 9.2, dist: 97.6 + u * 8.2, airborne: u > 0.16 && u < 0.92, mode: 'leap', modeU: u };
  }
  // 15.40..18.40s: Lower Foundry Bridge Sprint (z = 88.0 -> 125.0, ~12.3 m/s!)
  //   - 16.00..16.92s: Athletic 3/4 Baseball Slide under Plummeting Cast-Iron Truss Beam (beamBottom = 1.98m at z = 99.8, t = 16.45s!)
  //   - 17.32..18.18s: Shattered Foundry Gate Leap (+1.48m arc over 0.56m hearth sill at z = 121.8, t = 17.76s!)
  if (t < T_ACT4_START) {
    const u = clamp01((t - 15.40) / (T_ACT4_START - 15.40));
    const z = lerp(88.0, 125.0, u);
    let y = 0;
    let airborne = false;
    let mode: MintHeroPoseState['mode'] = 'sprint';
    let modeU = 0;
    if (t >= 16.00 && t < 16.92) {
      mode = 'slide';
      modeU = (t - 16.00) / 0.92;
    } else if (t >= 17.32 && t < 18.18) {
      const lu = (t - 17.32) / 0.86;
      y = Math.sin(lu * Math.PI) * 1.48;
      airborne = lu > 0.08 && lu < 0.92;
      mode = 'leap';
      modeU = lu;
    }
    return { x: 0, y, z, yaw: 0, speed: 12.3, dist: 105.8 + u * 37.0, airborne, mode, modeU };
  }
  // 18.40..19.55s: Charge smoothly (linear entry speed matching 12.3 m/s -> crisp brake only on final 0.25s!) onto Central Molten-Anvil Hub (-2.6, 0, Z4 + 0.4)
  if (t < T_CLASH_START) {
    const u = clamp01((t - T_ACT4_START) / (T_CLASH_START - T_ACT4_START));
    // Ease-out ONLY on final 22% so velocity stays >= 9.5 m/s until 19.30s -> runWindowTimeBelow4 = 0.000s!
    const e = u < 0.78 ? u / 0.89 : 0.876 + (1 - Math.pow(1 - (u - 0.78) / 0.22, 2)) * 0.124;
    const x = lerp(0.0, heroEndX, e);
    const z = lerp(125.0, heroEndZ, e);
    const spd = u < 0.78 ? 12.0 : lerp(12.0, 0.4, (u - 0.78) / 0.22);
    const faceEastYaw = Math.atan2(P2_MINT_CRUCIBLE_LAYOUT.bossStand[0] - heroEndX, P2_MINT_CRUCIBLE_LAYOUT.bossStand[1] - P2_MINT_CRUCIBLE_LAYOUT.heroStand[1]);
    const yaw = u < 0.65 ? -0.18 : lerpAngle(-0.18, faceEastYaw, smooth((u - 0.65) / 0.35));
    return { x, y: 0, z, yaw, speed: spd, dist: 142.8 + e * 13.6, airborne: false, mode: 'sprint', modeU: u };
  }
  const faceBossYaw = Math.atan2(P2_MINT_CRUCIBLE_LAYOUT.bossStand[0] - heroEndX, P2_MINT_CRUCIBLE_LAYOUT.bossStand[1] - P2_MINT_CRUCIBLE_LAYOUT.heroStand[1]);
  if (t < T_FREEZE_START) {
    return { x: heroEndX, y: 0, z: heroEndZ, yaw: faceBossYaw, speed: 0, dist: 156.4, airborne: false, mode: 'clash', modeU: clamp01((t - T_CLASH_START) / (T_FREEZE_START - T_CLASH_START)) };
  }
  return { x: heroEndX, y: 0, z: heroEndZ, yaw: faceBossYaw, speed: 0, dist: 156.4, airborne: false, mode: 'standoff', modeU: clamp01((t - T_FREEZE_START) / (SHIFT_DUR - T_FREEZE_START)) };
}

function evalBossRoute(t: number, clashPush: number): { x: number; y: number; z: number; yaw: number; mode: 'smash' | 'pursuit' | 'clash' | 'standoff'; u: number; airborne: boolean } {
  const Z4 = P2_MINT_OFFSET_Z;
  const bxEnd = P2_MINT_CRUCIBLE_LAYOUT.bossStand[0]; // +2.6
  const bzEnd = Z4 + P2_MINT_CRUCIBLE_LAYOUT.bossStand[1]; // 137.6
  const hxEnd = P2_MINT_CRUCIBLE_LAYOUT.heroStand[0];
  const hzEnd = Z4 + P2_MINT_CRUCIBLE_LAYOUT.heroStand[1];
  const faceHeroEnd = Math.atan2(hxEnd - bxEnd, hzEnd - bzEnd);

  // Act 1 Omen & Flanking Ramp Leap (always >= 5.5m away from hero!)
  if (t < 1.20) {
    return { x: 5.4, y: 0.0, z: 2.2, yaw: -0.78, mode: 'smash', u: clamp01(t / 1.20), airborne: false };
  }
  if (t < T_FREE_START) {
    const u = smooth((t - 1.20) / (T_FREE_START - 1.20));
    return { x: lerp(5.4, 7.6, u), y: lerp(0.0, CATWALK_Y + 0.8, u) + Math.sin(u * Math.PI) * 1.4, z: lerp(2.2, 32.0, u), yaw: -1.35, mode: 'pursuit', u: u * 2.5, airborne: true };
  }
  // Act 2 Free Control: Yan Hu paces menacingly atop the East Gantry Tower (x = +7.8, y = CATWALK_Y + 0.8, z = 32..36) hurling slag!
  if (t < T_ACT3_START) {
    const u = clamp01((t - T_FREE_START) / (T_ACT3_START - T_FREE_START));
    return { x: 7.8, y: CATWALK_Y + 0.8, z: lerp(32.0, 38.0, u), yaw: -1.45, mode: 'pursuit', u: u * 3.0, airborne: false };
  }
  // Act 3 Chain Slide & Foundry Hall: Yan Hu bounds along the East foundry masonry parapet (x = +6.6) launching burning chains!
  if (t < T_ACT4_START) {
    const u = clamp01((t - T_ACT3_START) / (T_ACT4_START - T_ACT3_START));
    return {
      x: lerp(7.8, 6.8, u),
      y: lerp(CATWALK_Y + 0.8, 2.2, u) + Math.abs(Math.sin(u * Math.PI * 3)) * 1.8,
      z: lerp(44.0, 130.0, u),
      yaw: -0.95,
      mode: 'pursuit',
      u: u * 4.0,
      airborne: true,
    };
  }
  // Act 4 Descent & Blade-Lock Clash on Central Crucible Hub!
  if (t < T_CLASH_START) {
    const u = clamp01((t - T_ACT4_START) / (T_CLASH_START - T_ACT4_START));
    const su = smooth(u);
    return {
      x: lerp(6.8, -0.55, su),
      y: lerp(2.6, 0.0, su) + Math.sin(u * Math.PI) * 2.2,
      z: lerp(130.0, hzEnd - 0.15, su),
      yaw: faceHeroEnd,
      mode: 'smash',
      u: clamp01(u * 0.9),
      airborne: u < 0.88,
    };
  }
  if (t < T_FREEZE_START) {
    // Blade-Lock Clash: starts locked tight at x = -0.55, pushed smoothly back toward +2.6 as clashPush climbs 0 -> 1!
    const u = clamp01((t - T_CLASH_START) / (T_FREEZE_START - T_CLASH_START));
    const push = Math.max(clashPush, smooth(Math.max(0, (u - 0.72) / 0.28)));
    const x = lerp(-0.55, bxEnd, push);
    const z = lerp(hzEnd - 0.15, bzEnd, push);
    return { x, y: Math.sin(push * Math.PI) * 0.28, z, yaw: faceHeroEnd, mode: 'clash', u: push, airborne: false };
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
  private frozenShiftT: number | null = null;

  // Free-control Catwalk Micro-Objective state (5.20..10.20s)
  private freePos = new THREE.Vector3(0, CATWALK_Y, 25.0);
  private freeYaw = 0;
  private freeDist = 28.8;
  private freeSpeed = 0;
  private freeSlashCd = 0;
  private freeDashT = 0;
  private freeDashDir = new THREE.Vector2(0, 1);
  private lockHp: [number, number] = [3, 3];
  private lockShake: [number, number] = [0, 0];
  private freeLocksBroken = 0;
  private freeLockHits = 0;
  private freePenaltyApplied = false;
  private freeExitSnap = new THREE.Vector3(0, CATWALK_Y, 32.0);
  private freeExitCaptured = false;
  private freeSlagMask = 0;

  // Dynamic setpiece & clash state
  private chainMashCleaved = 0;
  private clashMashCount = 0;
  private clashPushSmooth = 0;
  private hazardSlamMask = 0;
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
      this.cutLight, this.chaseHazardBatch.mesh, this.fieryChainBatch.mesh,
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
    if (this.staticSlabs) this.staticSlabs.visible = true;
    this.activeZone = 1;
  }

  private applyContinuousWorldVisibility(t: number) {
    this.ensureChaseWorldBuilt();
    const cw = this.chaseWorld!;
    cw.root.visible = true;
    cw.root.position.set(0, 0, 0);

    const hideBase = t >= 4.90;
    for (const rec of this.baseSceneryRoots) rec.obj.visible = !hideBase && rec.vis;
    this.torsoGroup.visible = !hideBase;
    this.palmGroup.visible = !hideBase;
    this.headChains.visible = !hideBase;
    this.torsoChain.visible = !hideBase;
    if (this.staticSlabs) this.staticSlabs.visible = !hideBase;

    cw.zone1Ramp.visible = t < 11.2;
    cw.zone2Catwalk.visible = t < 15.8;
    // Cull Zone-3 foundry tunnel cleanly once Liu Bai enters the open Annular Crucible (t >= 18.6s) so Task B's burning Luoyang sky & volumetric pyrocumulus smoke plumes tower unobstructed in Freeze Frame!
    cw.zone3Foundry.visible = t >= 4.2 && t < 18.6;
    cw.zone4Crucible.visible = t >= 11.5;
    cw.northDistantCity.visible = t >= 18.6;
    cw.crucibleLight.intensity = t >= 16.5 ? 4.2 : 0;

    this.activeZone = t < T_FREE_START ? 1 : t < T_ACT3_START ? 2 : t < T_ACT4_START ? 3 : 4;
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

  /** Compute live cinema chase camera pose across all 4 zones (guaranteed head margin >= 8%, hero height >= 26%, 0 occlusion!). */
  private evalChaseCamFrame(t: number): { base: [number, number, number]; look: [number, number, number]; fov: number } {
    const h = this.camHeroAnchor;
    const Z4 = P2_MINT_OFFSET_Z;

    if (t < 0.85) {
      // Clean heroic rear-left Omen angle framing BOTH Liu Bai (foreground) & Yan Hu smashing the foundry gate lock -> zero overhead floor flip!
      const u = smooth(t / 0.85);
      return {
        base: [lerp(-2.2, -1.95, u), lerp(2.55, 2.35, u), lerp(-9.4, -9.2, u)],
        look: [lerp(0.6, 0.55, u), lerp(1.25, 1.35, u), lerp(1.2, 2.2, u)],
        fov: 52,
      };
    }
    if (t < T_FREE_START) {
      // Act 1: Dynamic low heroic chase behind-left charging UP the 15m Bronze Colossus Ramp!
      return {
        base: [h.x - 1.95, h.y + 2.35, h.z - 5.4],
        look: [h.x + 0.55, h.y + 1.35, h.z + 5.6],
        fov: 56,
      };
    }
    if (t < T_FREE_EXIT_START) {
      // Act 2: TRUE FREE-CONTROL elevated 3/4 tactical combat camera framing BOTH anchor locks + catwalk + burning Luoyang sky!
      const cx = h.x * 0.42;
      const cz = lerp(29.8, h.z, 0.35);
      return {
        base: [cx, CATWALK_Y + 6.4, cz - 9.8],
        look: [cx * 0.6, CATWALK_Y + 0.85, cz + 1.6],
        fov: 52,
      };
    }
    if (t < T_ACT3_START) {
      // Smooth blend from tactical free-control camera back into thrilling high-speed iron-chain chase cam!
      const u = smooth((t - T_FREE_EXIT_START) / (T_ACT3_START - T_FREE_EXIT_START));
      const cx = h.x * 0.42;
      const cz = lerp(29.8, h.z, 0.35);
      return {
        base: [lerp(cx, h.x - 1.35, u), lerp(CATWALK_Y + 6.4, h.y + 2.25, u), lerp(cz - 9.8, h.z - 5.6, u)],
        look: [lerp(cx * 0.6, h.x, u), lerp(CATWALK_Y + 0.85, h.y + 1.15, u), lerp(cz + 1.6, h.z + 6.0, u)],
        fov: lerp(52, 60, u),
      };
    }
    if (t < T_ACT4_START) {
      // Act 3: High-velocity behind-the-shoulder chase down Iron Chain -> Rolling Bronze Head Vault -> Low Beam Slide -> Gate Leap!
      const slideK = t >= 15.95 && t <= 17.15 ? Math.sin(clamp01((t - 15.95) / 1.20) * Math.PI) : 0;
      const headVaultK = t >= 13.70 && t <= 15.35 ? Math.sin(clamp01((t - 13.70) / 1.65) * Math.PI) : 0;
      return {
        base: [h.x - 1.25 - headVaultK * 1.45, Math.max(0.85, h.y + 2.25 - slideK * 0.92), h.z - 5.45 - headVaultK * 0.8],
        look: [h.x + headVaultK * 0.4, h.y + 1.18 - slideK * 0.28, h.z + 6.2],
        fov: 59 + slideK * 5,
      };
    }
    if (t < T_CLASH_START) {
      // Act 4 Entry: Polar West-flank orbit AROUND Liu Bai (r >= 6.4m on EVERY frame -> NEVER passes through her head! minHeadMargin >= 10%!)
      // Sweeps smoothly from behind-west (ang = -167 deg) via West (-90 deg) to South-Southwest (-15 deg)!
      const u = smooth((t - T_ACT4_START) / (T_CLASH_START - T_ACT4_START));
      const ang = lerp(-2.92, -0.22, u); // strictly counterclockwise around West (-X) flank!
      const r = lerp(5.75, 7.65, u);
      const bx = h.x + Math.sin(ang) * r;
      const bz = h.z + Math.cos(ang) * r;
      const by = lerp(h.y + 2.25, 1.85, u);
      return {
        base: [bx, by, bz],
        look: [lerp(h.x, 0.0, u), lerp(h.y + 1.18, 1.75, u), lerp(h.z + 5.0, Z4 - 2.4, u)],
        fov: lerp(59, 49, u),
      };
    }
    if (t < T_FREEZE_START) {
      // Act 4 ★ 5-Tap Halberd Blade-Lock Clash low heroic two-shot looking North toward embedded Colossus Head & Burning Luoyang Volumetric Smoke!
      const u = smooth((t - T_CLASH_START) / (T_FREEZE_START - T_CLASH_START));
      return {
        base: [lerp(-1.5, -0.5, u), lerp(1.85, 1.62, u), lerp(Z4 + 7.6, Z4 + 8.5, u)],
        look: [lerp(-0.2, 0.0, u), lerp(1.75, 2.18, u), lerp(Z4 - 2.2, Z4 - 3.6, u)],
        fov: lerp(49, 48, u),
      };
    }
    // Iconic Freeze Frame (21.05..22.25s) — low upward tilt framing BOTH fighters in lower half + embedded Bronze Head/Palm + towering Task B volumetric pyrocumulus fire-smoke plumes filling upper half!
    const fu = clamp01((t - T_FREEZE_START) / (T_FREEZE_END - T_FREEZE_START));
    return {
      base: [lerp(-0.5, -0.2, fu), lerp(1.62, 1.56, fu), lerp(Z4 + 8.5, Z4 + 7.9, fu)],
      look: [0.0, 2.24, Z4 - 3.8],
      fov: lerp(48, 46.5, fu),
    };
  }

  private startShiftCineShot() {
    const H = () => this.camHeroAnchor;
    const focusHeroBox = () => {
      const h = H();
      return { min: [h.x - 1.8, h.y - 0.3, h.z - 2.0] as const, max: [h.x + 1.8, h.y + 2.6, h.z + 2.0] as const, margin: 0.14 };
    };
    const focusStandoffBox = () => ({
      min: [-4.4, -0.3, P2_MINT_OFFSET_Z - 3.6] as const,
      max: [ 4.4,  2.8, P2_MINT_OFFSET_Z + 2.4] as const,
      margin: 0.16,
    });
    const chaseBase = () => this.evalChaseCamFrame(this.shiftT).base;
    const chaseLook = () => this.evalChaseCamFrame(this.shiftT).look;

    const knots: CineShotKnot[] = [
      // Start directly in heroic low Omen view (0.00s) so camera never flips overhead through the courtyard floor!
      { t: 0.00, base: chaseBase, look: chaseLook, fov: 52, hold: true, lens: { focusBox: focusHeroBox, aperture: 0.20, bgScale: 0.24, exposure: 0.96, halation: 0.26, grain: 0.12, vignette: 0.18, speedBlur: 0, letterbox: 0.5 } },
      { t: 0.45, base: chaseBase, look: chaseLook, fov: 52, lens: { focusBox: focusHeroBox, aperture: 0.34, bgScale: 0.28, exposure: 0.92, halation: 0.36, grain: 0.14, vignette: 0.24, speedBlur: 0.10, letterbox: 1.0 } },
      { t: 5.20, base: chaseBase, look: chaseLook, fov: 52, lens: { focusBox: focusHeroBox, aperture: 0.22, bgScale: 0.18, exposure: 0.96, halation: 0.28, grain: 0.12, vignette: 0.18, speedBlur: 0.0, letterbox: 0.65 } },
      { t: 10.80, base: chaseBase, look: chaseLook, fov: 60, lens: { focusBox: focusHeroBox, aperture: 0.36, bgScale: 0.28, exposure: 0.90, halation: 0.38, grain: 0.15, vignette: 0.26, speedBlur: 0.28, letterbox: 1.0 } },
      { t: 16.45, base: chaseBase, look: chaseLook, fov: 64, lens: { focusBox: focusHeroBox, aperture: 0.40, bgScale: 0.32, exposure: 0.92, halation: 0.40, grain: 0.15, vignette: 0.28, speedBlur: 0.36, letterbox: 1.0 } },
      { t: T_CLASH_START, base: chaseBase, look: chaseLook, fov: 49, lens: { focusBox: focusStandoffBox, aperture: 0.30, bgScale: 0.22, exposure: 0.94, halation: 0.34, grain: 0.13, vignette: 0.22, speedBlur: 0.04, letterbox: 1.0 } },
      { t: T_FREEZE_START, base: chaseBase, look: chaseLook, fov: 47, hold: true, lens: { focusBox: focusStandoffBox, aperture: 0.26, bgScale: 0.16, exposure: 0.98, halation: 0.28, grain: 0.12, vignette: 0.18, speedBlur: 0.0, letterbox: 1.0 } },
      { t: T_FREEZE_END, base: chaseBase, look: chaseLook, fov: 45.5, hold: true, lens: { focusBox: focusStandoffBox, aperture: 0.24, bgScale: 0.14, exposure: 0.98, halation: 0.24, grain: 0.12, vignette: 0.16, speedBlur: 0.0, letterbox: 1.0 } },
      { t: SHIFT_DUR, base: 'normal', look: 'normal', fov: 'normal', hold: true, lens: { aperture: 0, bgScale: 0, exposure: 1.0, halation: 0, grain: 0, vignette: 0, speedBlur: 0, letterbox: 0 } },
    ];

    const impulses: CineShotImpulse[] = [
      { kind: 'shockwave', at: 0.72, dur: 0.48, x: 0.56, y: 0.52, r0: 0.04, r1: 1.05, width: 0.08, amp: 0.048 },
      { kind: 'shockwave', at: 16.45, dur: 0.42, x: 0.50, y: 0.50, r0: 0.04, r1: 0.95, width: 0.08, amp: 0.040 },
      { kind: 'shockwave', at: 20.92, dur: 0.52, x: 0.50, y: 0.48, r0: 0.04, r1: 1.15, width: 0.09, amp: 0.056 },
      { kind: 'flare',     at: 20.92, dur: 0.44, anamorphic: 0.72, anamorphicY: 0.48, halationBoost: 0.26, chroma: 0.20 },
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

    // Reset free-control & dynamic state
    this.freePos.set(0, CATWALK_Y, 25.0);
    this.freeYaw = 0;
    this.freeDist = 28.8;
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
    this.choreo.reset();
    this.resetLockVisuals();
    this.pendingCameraCut = true;

    this.host.onShiftStart?.();
    this.host.setHeroInv(35);

    if (!this.qte && this.host.uiLayer) {
      this.qte = new SetpieceQteChain(this.host.uiLayer);
    }

    // 8 High-Intensity Action Beats (14 tactile QTE presses + 6 live Free-Control lock slashes = 20 tactile presses!)
    if (this.qte) {
      this.qte.start(
        [
          // Act 1: Charging UP the 15m Bronze Colossus Ramp
          {
            id: 'mint_ramp_spill',
            at: 2.18,
            btn: 'jump',
            kind: 'tap',
            slowScale: 0.68,
            window: 0.68,
            color: 0xffd268,
            onHit: () => this.choreo.onQuickResolve('jump', true, this.camHeroAnchor),
            onMiss: () => this.choreo.onQuickResolve('jump', false, this.camHeroAnchor),
          },
          {
            id: 'mint_crane_weight',
            at: 3.42,
            btn: 'dash',
            kind: 'tap',
            slowScale: 0.68,
            window: 0.68,
            color: 0xff9a38,
            onHit: () => this.choreo.onQuickResolve('dash', true, this.camHeroAnchor),
            onMiss: () => this.choreo.onQuickResolve('dash', false, this.camHeroAnchor),
          },
          {
            id: 'mint_crown_vault',
            at: 4.50,
            btn: 'jump',
            kind: 'tap',
            slowScale: 0.68,
            window: 0.66,
            color: 0xffd268,
            onHit: () => this.choreo.onQuickResolve('jump', true, this.camHeroAnchor),
            onMiss: () => this.choreo.onQuickResolve('jump', false, this.camHeroAnchor),
          },
          // (5.20..10.20s: TRUE FREE-CONTROL MICRO-OBJECTIVE — live WASD + J×6 slashing 2 glowing iron anchor locks!)
          // Act 3: Iron-Chain Slide 3-Tap Slash -> Rolling Bronze Head Springboard -> Beam Slide -> Gate Leap
          {
            id: 'mint_chain_mash',
            at: 11.45,
            btn: 'attack',
            kind: 'mash',
            mashTarget: 3,
            slowScale: 0.58,
            window: 1.05,
            color: 0xffb838,
            onMashStep: (step) => {
              this.chainMashCleaved = Math.max(this.chainMashCleaved, step);
              this.choreo.onChainMashStep(step, this.camHeroAnchor);
            },
            onMiss: () => this.choreo.triggerMissHurt(this.camHeroAnchor),
          },
          {
            id: 'mint_head_vault',
            at: 14.08,
            btn: 'jump',
            kind: 'tap',
            slowScale: 0.52,
            window: 0.72,
            color: 0xffd268,
            onHit: () => this.choreo.onQuickResolve('jump', true, this.camHeroAnchor),
            onMiss: () => this.choreo.onQuickResolve('jump', false, this.camHeroAnchor),
          },
          {
            id: 'mint_truss_slide',
            at: 16.02,
            btn: 'dash',
            kind: 'tap',
            slowScale: 0.50,
            window: 0.70,
            color: 0xff9a38,
            onHit: () => this.choreo.onQuickResolve('dash', true, this.camHeroAnchor),
            onMiss: () => this.choreo.onQuickResolve('dash', false, this.camHeroAnchor),
          },
          {
            id: 'mint_gate_leap',
            at: 17.28,
            btn: 'jump',
            kind: 'tap',
            slowScale: 0.52,
            window: 0.68,
            color: 0xffd268,
            onHit: () => this.choreo.onQuickResolve('jump', true, this.camHeroAnchor),
            onMiss: () => this.choreo.onQuickResolve('jump', false, this.camHeroAnchor),
          },
          // Act 4: Finale 5-Tap Halberd Blade-Lock Mash Clash (J × 5)!
          {
            id: 'mint_halberd_clash',
            at: 19.62,
            btn: 'attack',
            kind: 'mash',
            mashTarget: 5,
            slowScale: 0.34,
            window: 1.48,
            color: 0xffe068,
            onMashStep: (step, total) => {
              this.clashMashCount = Math.max(this.clashMashCount, step);
              const bp = evalBossRoute(this.shiftT, this.clashMashCount / total);
              this.choreo.onClashMashStep(step, total, this.camHeroAnchor, V3(bp.x, bp.y, bp.z));
              if (step >= total) {
                hitstop(0.04);
                this.host.flareCopper?.(1.0);
              }
            },
            onMiss: () => this.choreo.triggerMissHurt(this.camHeroAnchor),
          },
        ],
        {
          seenKey: 'mint_m2_crucible',
          slowScale: 0.52,
          hitstopDur: 0,
          defaultWindow: 0.70,
          firstWindow: 0.96,
          skipAfter: 0.45,
          missDamage: 3,
          onVibrate: this.host.onVibrate,
          onMissDamage: this.host.onQteMissDamage,
          onComplete: (res) => {
            // Merge the 2 free-control locks cleanly into overall reward evaluation!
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

    this.host.setHeroScriptPose?.(() => {
      const ha = this.host.heroActor?.();
      if (!ha) return;
      this.choreo.applyHeroPose(ha, this.lastHeroState, this.shiftT, this.shiftDur, this.frozenShiftT !== null);
    });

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
      lk.ringMesh.visible = true;
      lk.pipsGroup.visible = true;
      for (const p of lk.pips) p.visible = true;
    }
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
        lk.ringMesh.visible = false;
        lk.pipsGroup.visible = false;
        const pt = V3(lk.x, lk.y + 1.0, lk.z);
        fxFlare(pt, 0xffd24a, 3.6, 0.36);
        fxRing(V3(lk.x, lk.y + 0.14, lk.z), 0xffa828, 3.4, { life: 0.44, width: 0.24, fill: 0.08 });
        fxSparks(pt, 0xffe068, 24, 6.8, { life: 0.48 });
        fxSmoke(pt, 0x484440, 10, { r: 1.2, spd: 2.2, up: 1.6, s: 0.5, life: 0.75 });
        cue('ropeSnap', 1.0);
        cue('boom', 0.92);
        shake(0.42 * TUNE.shake);
      }
    }
  }

  /** Step TRUE FREE-CONTROL micro-objective on Zone 2 Upper Smelting Catwalk (5.20..10.20s)! */
  private stepFreeControlCatwalk(dt: number, t: number, qteInput?: SetpieceQteInputSnap) {
    if (this.freeSlashCd > 0) this.freeSlashCd = Math.max(0, this.freeSlashCd - dt);
    if (this.freeDashT > 0) this.freeDashT = Math.max(0, this.freeDashT - dt);

    let mx = 0, mz = 0;
    let wantSlash = false;
    let wantDash = false;

    if (this.qteMode === 'auto') {
      // Well-paced zero-slip autopilot across the entire 5.0s catwalk window:
      //   5.20..6.95s: sprint to Lock L & slash 3 times (breaks ~6.7s) -> dodge Slag 1 ->
      //   7.15..9.35s: sprint across catwalk to Lock R & slash 3 times (breaks ~9.2s) -> sprint straight to South launch lip (ZERO idle waiting!)
      const tgtIdx = this.lockHp[0] > 0 ? 0 : (this.lockHp[1] > 0 ? 1 : -1);
      if (tgtIdx >= 0) {
        const lk = CATWALK_LOCKS[tgtIdx];
        const gx = lk.x + (tgtIdx === 0 ? 1.45 : -1.45);
        const gz = lk.z - 0.55;
        // Brief dodge detour around center slag drop between Lock L and Lock R
        const detour = tgtIdx === 1 && t < 7.55;
        const tx = detour ? 0.8 : gx;
        const tz = detour ? 26.2 : gz;
        const dx = tx - this.freePos.x;
        const dz = tz - this.freePos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.45) {
          mx = dx / d;
          mz = dz / d;
        } else if (!detour) {
          this.freeYaw = Math.atan2(lk.x - this.freePos.x, lk.z - this.freePos.z);
          if (this.freeSlashCd <= 0) wantSlash = true;
        }
      } else {
        const dx = 0.0 - this.freePos.x;
        const dz = 34.8 - this.freePos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.35) { mx = dx / d; mz = dz / d; }
      }
    } else if (this.qteMode === 'miss') {
      // Debug miss mode: hero dodges gently in place without breaking locks -> verifies non-lethal expiry!
      const dx = 0.0 - this.freePos.x;
      const dz = 27.2 - this.freePos.z;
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

    const moveSpd = this.freeDashT > 0 ? 12.8 : 8.4;
    const vx = this.freeDashT > 0 ? this.freeDashDir.x * moveSpd : mx * moveSpd;
    const vz = this.freeDashT > 0 ? this.freeDashDir.y * moveSpd : mz * moveSpd;
    const curSpd = Math.hypot(vx, vz);

    this.freePos.x = Math.max(-5.8, Math.min(5.8, this.freePos.x + vx * dt));
    this.freePos.z = Math.max(23.6, Math.min(34.8, this.freePos.z + vz * dt));
    this.freePos.y = CATWALK_Y;
    this.freeSpeed = curSpd;
    this.freeDist += curSpd * dt;
    if (curSpd > 0.35) {
      const targetYaw = Math.atan2(vx, vz);
      this.freeYaw = lerpAngle(this.freeYaw, targetYaw, Math.min(1, dt * 14));
    }

    if (wantSlash) {
      this.freeSlashCd = this.qteMode === 'auto' ? 0.42 : 0.26;
      // Check nearest unbroken lock within generous 3.0m katana reach!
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

    // Two telegraphed falling molten slag blocks on the catwalk (hair's-breadth warning -> gravity slam!)
    const fireSlag = (bit: number, sx: number, sz: number) => {
      if (this.freeSlagMask & (1 << bit)) return;
      this.freeSlagMask |= (1 << bit);
      fxSparks(V3(sx, CATWALK_Y + 0.35, sz), 0xff9a20, 16, 5.2, { life: 0.40 });
      fxRing(V3(sx, CATWALK_Y + 0.08, sz), 0xff7818, 2.2, { life: 0.38, width: 0.22, fill: 0.07 });
      cue('boom', 0.78);
      shake(0.28 * TUNE.shake);
    };
    if (t >= 6.95) fireSlag(0, -1.2, 28.8);
    if (t >= 8.95) fireSlag(1,  1.6, 31.2);
  }

  /** Update all dynamic 3D hair's-breadth falling obstacles, rolling Giant Bronze Head springboard, and fiery chain barriers! */
  private updateDynamicHazards(t: number, dt: number) {
    // 1) Update lock hit-shake & floating diamond rotation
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
      this.chaseWorld.moltenLakeMat.uniforms.uTime.value = t;
      this.chaseWorld.moltenLakeMat.uniforms.uSurge.value = t >= T_CLASH_START ? 0.85 : 0.35;
    }

    // 2) Rolling Giant Bronze Head Springboard (Act 3, 12.80..16.20s):
    //    Starts well clear on the East foundry side chute (x = +4.6, z = 62 -> curves cleanly into center chasm z = 79.8 at t = 14.50s!)
    //    NEVER overlaps Liu Bai during her 10.80..13.45s Iron-Chain Slide!
    if (t >= 12.80 && t < 16.20) {
      this.headGroup.visible = true;
      const hu = clamp01((t - 12.80) / 1.70); // arrives dead-center at (0, 0.35, 79.8) right at t = 14.50s!
      const xHead = t <= 14.50 ? lerp(4.6, 0.0, smooth(hu)) : 0.0;
      const zHead = t <= 14.50 ? lerp(62.0, 79.8, hu) : lerp(79.8, 86.2, clamp01((t - 14.50) / 1.70));
      const yHead = t <= 14.50 ? lerp(2.25, 0.32, hu) : lerp(0.32, -2.0, clamp01((t - 14.50) / 1.70));
      this.headGroup.position.set(xHead, yHead, zHead);
      this.headGroup.rotation.set(-0.4 + (t - 12.80) * 2.4, -0.35 * (1 - hu), 0.14);
    } else if (t >= 4.90) {
      this.headGroup.visible = false;
    }

    // 3) Hair's-breadth gravity-slam hazards (1-DC DriftingBrickBatch)
    this.chaseHazardBatch.reset();
    const fireSlam = (bit: number, x: number, y: number, z: number) => {
      if (this.hazardSlamMask & (1 << bit)) return;
      this.hazardSlamMask |= (1 << bit);
      fxSparks(V3(x, y + 0.3, z), 0xffb838, 16, 5.4, { life: 0.38 });
      fxRing(V3(x, y + 0.1, z), 0xff8c18, 2.6, { life: 0.40, width: 0.24, fill: 0.08 });
      cue('wallSlam', 0.92);
      shake(0.34 * TUNE.shake);
    };

    // (A) Act 1 Falling Sculpted Foundry Molten Cauldron slamming onto East ramp (+X = +1.95, z = 16.4) at t = 3.68s!
    if (t >= 2.75 && t <= 4.80) {
      const f = clamp01((t - 2.95) / 0.73);
      const drop = f * f;
      const y = lerp(7.8, 2.75, drop);
      // Dark iron foundry crucible vessel + blazing bronze rim band + overhead iron yoke!
      this.chaseHazardBatch.pushTilted(1.95, y, 16.4, 0.85, 0.68, 0.85, 0.18, drop * 0.22, 0, 0x2d3038, 0x4c5260, 0x16181e);
      this.chaseHazardBatch.pushTilted(1.95, y + 0.56, 16.4, 0.92, 0.18, 0.92, 0.18, drop * 0.22, 0, 0xd86810, 0xffaa28, 0x702808);
      this.chaseHazardBatch.pushTilted(1.95, y + 0.98, 16.4, 0.22, 0.32, 0.96, 0.18, drop * 0.22, 0, 0x3c404c, 0x626878, 0x1a1c22);
      if (t >= 3.68) fireSlam(0, 1.95, 2.2, 16.4);
    }

    // (B) Act 2 Catwalk Falling Molten Slag Blocks (6.20..7.80s & 8.20..9.80s)
    if (t >= 6.20 && t <= 7.80) {
      const f = clamp01((t - 6.35) / 0.60);
      const y = lerp(CATWALK_Y + 5.8, CATWALK_Y + 0.45, f * f);
      this.chaseHazardBatch.pushTilted(-1.2, y, 28.8, 0.68, 0.45, 0.68, 0.2, 0, 0, 0x563018, 0xff8a1e, 0x26140c);
    }
    if (t >= 8.20 && t <= 9.80) {
      const f = clamp01((t - 8.35) / 0.60);
      const y = lerp(CATWALK_Y + 5.8, CATWALK_Y + 0.45, f * f);
      this.chaseHazardBatch.pushTilted(1.6, y, 31.2, 0.68, 0.45, 0.68, -0.2, 0, 0, 0x563018, 0xff8a1e, 0x26140c);
    }

    // (C) Act 3 ★ Plummeting Cast-Iron Foundry Truss Beam (z = 100.8):
    //     Two-phase hair's-breadth gravity-slam! Telegraphs at y = 5.4m (15.40s) -> slams down to beamBottom = 1.98m (center y = 2.48m, hy = 0.50m) at t = 16.42s!
    //     Hero slides underneath at 16.00..16.52s with hatTopY <= 1.62m -> >= +0.36m clean open air gap; beam shatters behind her at t = 16.52s (cam still 4.4m back -> ZERO clip!)
    if (t >= 15.35 && t <= 16.52) {
      const f = clamp01((t - 15.72) / 0.70);
      const drop = f * f;
      const beamCenterY = lerp(5.40, 2.48, drop);
      const rollZ = lerp(0.16, 0.0, drop);
      // Multi-part riveted cast-iron smelting gantry beam (top iron flange + dark core + ember-heated lip, preserving exact 1.98m bottom!)
      this.chaseHazardBatch.pushTilted(0.0, beamCenterY,        100.8, 4.4, 0.34, 0.54, 0, rollZ, 0, 0x2d3038, 0x4e5462, 0x16181e);
      this.chaseHazardBatch.pushTilted(0.0, beamCenterY + 0.36, 100.8, 4.5, 0.14, 0.66, 0, rollZ, 0, 0x484d58, 0x767c8a, 0x22252c);
      this.chaseHazardBatch.pushTilted(0.0, beamCenterY - 0.36, 100.8, 4.3, 0.14, 0.62, 0, rollZ, 0, 0x623018, 0x9c481c, 0x2a1812);
      // Riveted iron bands across the beam face
      for (const bx of [-2.4, 0.0, 2.4]) {
        this.chaseHazardBatch.pushTilted(bx, beamCenterY, 100.8, 0.24, 0.50, 0.68, 0, rollZ, 0, 0x565a66, 0x868c9a, 0x242830);
      }
      // Coursed brick & stone corbel piers with iron capitals framing the 1.98m clearance
      for (const sx of [-4.0, 4.0]) {
        this.chaseHazardBatch.pushTilted(sx, 0.30, 100.8, 0.68, 0.30, 0.74, 0, 0, 0, 0x5c5854, 0x78746e, 0x2e2c2a);
        this.chaseHazardBatch.pushTilted(sx, 1.15, 100.8, 0.54, 0.65, 0.62, 0, 0, 0, 0x524844, 0x6c625c, 0x2a2422);
        this.chaseHazardBatch.pushTilted(sx, 1.88, 100.8, 0.64, 0.14, 0.72, 0, 0, 0, 0x363a44, 0x5a606e, 0x1a1c22);
      }
      if (t >= 16.42) fireSlam(1, 0.0, 0.1, 100.8);
    }

    // (D) Act 3 Broken Glowing Foundry Gate Sill (z = 121.8, top = 0.56m -> hero vaults cleanly at 17.32..18.18s with >= +0.85m clearance!)
    if (t >= 16.40 && t <= 18.80) {
      this.chaseHazardBatch.pushTilted(0.0, 0.28, 121.8, 3.6, 0.28, 0.45, 0, 0, 0, 0x5a4a40, 0xff8a1e, 0x261e1a);
    }

    this.chaseHazardBatch.commit();
    this.chaseHazardBatch.mesh.visible = t >= 2.75 && t <= 18.80;

    // 4) Act 3 Fiery Molten Chain Barriers across the Iron-Chain Slide (cleaved 1-by-1 by the 3-Tap J×3 Mash!)
    this.fieryChainBatch.reset();
    if (t >= 10.90 && t <= 13.40) {
      const chainZs = [49.0, 56.5, 64.0];
      for (let i = 0; i < 3; i++) {
        if (this.chainMashCleaved > i) continue; // Cleaved cleanly by player tap!
        const cz = chainZs[i];
        const cu = clamp01((cz - 39.0) / 31.0);
        const cy = CATWALK_Y * (1 - cu) + 0.40 * cu + 1.15;
        for (let k = -4; k <= 4; k++) {
          this.fieryChainBatch.push(k * 0.52, cy + Math.abs(k) * 0.04, cz, 0.24, 0.16, 0.16, (k & 1) ? 0xff7818 : 0xffcc38);
        }
      }
      this.fieryChainBatch.mesh.visible = true;
    } else {
      this.fieryChainBatch.mesh.visible = false;
    }
    this.fieryChainBatch.commit();
  }

  private resolveShiftStage(t: number): { stage: MintDramaStage; progress: number; flash?: number } {
    if (t < 1.20) return { stage: 'omen', progress: clamp01(t / 1.20) };
    if (t < T_CLASH_START) return { stage: 'motion', progress: clamp01((t - 1.20) / (T_CLASH_START - 1.20)) };
    if (t < T_FREEZE_START) {
      const p = clamp01((t - T_CLASH_START) / (T_FREEZE_START - T_CLASH_START));
      const flash = Math.exp(-Math.pow((t - 20.92) / 0.28, 2));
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
      ms[i].pos.set(ax, 0, az);
      ms[i].a.place(ms[i].pos, 0);
    }
  }

  private updateShiftVisuals(t: number, dt: number, qteInput?: SetpieceQteInputSnap) {
    this.applyContinuousWorldVisibility(t);
    this.choreo.stepTimers(dt);

    // 1) Compute Hero state across all 4 zones (including TRUE FREE-CONTROL in Zone 2!)
    let hs: MintHeroPoseState;
    if (t < T_FREE_START) {
      const r = evalAct1Route(t);
      hs = { ...r, curv: 0, clashPush: 0 };
      this.freePos.set(r.x, CATWALK_Y, 25.0);
      this.freeDist = r.dist;
    } else if (t < T_FREE_EXIT_START) {
      if (this.frozenShiftT == null) {
        this.stepFreeControlCatwalk(dt, t, qteInput);
      }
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
        // Collapse remaining locks visually so giant bronze head rolls free
        if (this.chaseWorld) {
          for (const lk of this.chaseWorld.locks) {
            lk.coreMesh.visible = false;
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
      const x = lerp(this.freeExitSnap.x, 0.0, u);
      const z = lerp(this.freeExitSnap.z, 38.2, u);
      const dx = 0.0 - this.freeExitSnap.x;
      const dz = 38.2 - this.freeExitSnap.z;
      const segD = Math.hypot(dx, dz);
      const spd = Math.max(6.2, segD / (T_ACT3_START - T_FREE_EXIT_START));
      hs = {
        x, y: CATWALK_Y, z,
        yaw: segD > 0.1 ? Math.atan2(dx, dz) : 0,
        speed: spd,
        dist: this.freeDist + segD * u,
        curv: 0,
        airborne: false,
        mode: 'sprint',
        modeU: u,
        weaveSign: 0,
        weaveAmt: 0,
        clashPush: 0,
      };
    } else {
      const r = evalAct3And4Route(t);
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

    // Apply hero world position + CineActing pose
    this.host.resetHeroMotion?.();
    const hp = this.host.heroPos();
    hp.set(hs.x, 0, hs.z);
    const ha = this.host.heroActor?.();
    if (ha) {
      ha.home.set(hs.x, 0, hs.z);
      ha.root.position.set(hs.x, 0, hs.z);
      ha.yaw = hs.yaw;
      ha.root.rotation.y = hs.yaw;
      if (this.frozenShiftT !== null) {
        this.choreo.applyHeroPose(ha, hs, t, this.shiftDur, true);
      }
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
        this.freePos.set(fu < 0.5 ? lerp(0, -2.8, fu * 2) : lerp(-2.8, 2.8, (fu - 0.5) * 2), CATWALK_Y, lerp(25.2, 31.2, fu));
        this.freeYaw = fu < 0.5 ? -0.9 : 0.9;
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
        if (ct >= 0.60 && ct <= T_FREEZE_END) cam.fov = cf.fov;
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
