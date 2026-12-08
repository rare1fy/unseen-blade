// 洛阳铸钱场 M2 导演分镜走位版（「斩链坠炉」 · 15.8s · 单竖井连续空间 · 零闪白 · 零悬空 · 零穿模）：
//   0.00–2.00 s: 巨像北沿压迫感，阎虎自影中步出抡钺当头一劈；① ~1.50s 闪（低身滑过钺底）
//   2.00–3.80 s: 低机位反打，双手架刀硬顶第二钺，火花四溅、台面裂开冒铜
//   3.80–9.00 s: 真自由（低近 3/4 跟随镜头 ~46° / ~10m，非俯拍）：玩家走位砍断东西两只锚链锁扣；阎虎全程追砍（每 ~1.3s 一钺，tele.ts 预警）；熔铜坨下落（tele.ts 预警）
//   9.00–12.00 s: 双链崩断，16×16 铸台向东南倾 20° 下坠 35m；两人双脚全程踏在倾面上（她刀插台缝稳住、阎虎钺剁台面）；广角贴东南低沿仰拍，3D 坑壁砖层/铁箍/管道/炉口高速向上掠过；③ ~10.45s 连按斩×3 劈开甩链
//   12.00–14.50 s: 铸台砸落熔铜湖面浮住并推开铜浪；巨像头坠湖掀大浪；低机位双人近景，阎虎冲来拼刀；④ ~13.15s 连按斩×5 顶飞重钺
//   14.50–15.40 s: 0.90s 定格（她近处 2/3 侧面刀尖斜指，阎虎 5.26m 外空手单膝跪起，背靠半沉巨像与燃天）→ 15.40–15.80 s 平滑回二阶段战斗镜头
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
import { Tele, inside as teleInside } from './tele';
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
  PLAT_START_Y,
  LAKE_BASE_Y,
  CATWALK_LOCKS,
  PIT_MOUTH_YS,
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
import { cue, bindSetpieceAudioClock, syncSetpieceAudioEpoch } from '../../audio/cues';
import { audio } from '../../audio/audio';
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

// 15.80s Storyboard Timeline Constants
const T_ACT1B = 2.00;
const T_FREE_START = 3.80;
const T_PLUNGE_START = 9.00;
const T_IMPACT_START = 12.00;
const T_CLASH_START = 12.85;
const T_FREEZE_START = 14.50;
const T_FREEZE_END = 15.40;
const SHIFT_DUR = 15.80;

const SLAG_EVENTS: ReadonlyArray<{ tWarn: number; tHit: number; lx: number; lz: number }> = [
  { tWarn: 4.35, tHit: 5.10, lx: -2.0, lz: -1.6 },
  { tWarn: 5.95, tHit: 6.70, lx:  0.8, lz:  1.4 },
  { tWarn: 7.45, tHit: 8.20, lx:  3.2, lz: -1.8 },
];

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

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const _tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _tmpQPlat = new THREE.Quaternion();
const _tmpQYaw = new THREE.Quaternion();
const _tmpMPlat = new THREE.Matrix4();
const _tmpScale = new THREE.Vector3(1, 1, 1);
const _tmpPos = new THREE.Vector3();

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

/** Phase-1 Sculpted Han Bronze Warrior Head (preserved 100% intact for Phase 1!). */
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

// ================================================================== Suspended Casting Platform Kinematics (0..15.80s)
interface PlatformPose {
  y: number;
  pitch: number; // +X rotation lowers South (+Z)
  roll: number;  // -Z rotation lowers East (+X)
  tiltDeg: number;
}

function evalPlatformPose(t: number, joltDip = 0): PlatformPose {
  if (t < T_PLUNGE_START) {
    return { y: PLAT_START_Y + joltDip, pitch: 0, roll: 0, tiltDeg: 0 };
  }
  if (t < T_IMPACT_START) {
    const u = clamp01((t - T_PLUNGE_START) / (T_IMPACT_START - T_PLUNGE_START));
    // Strong immediate drop speed from frame 1 (9.0s) accelerating into the molten copper lake at 12.0s!
    const y = PLAT_START_Y * (1.0 - (0.48 * u + 0.52 * Math.pow(u, 1.85)));
    // Snap into 20° SE tilt on chain snap (0..0.10), hold with subtle plunge shudder (0.10..0.85), level out into lake splash (0.85..1.0)
    let env: number;
    if (u < 0.10) env = smooth(u / 0.10);
    else if (u < 0.85) env = 1.0 + 0.04 * Math.sin(u * 26.0);
    else env = 1.0 - smooth((u - 0.85) / 0.15);
    const pitch =  0.250 * env; // ~14.3° lowering +Z (South)
    const roll  = -0.250 * env; // ~14.3° lowering +X (East) -> combined tilt ~20.1° toward SE!
    const cosTilt = Math.max(-1, Math.min(1, Math.cos(pitch) * Math.cos(roll)));
    const tiltDeg = Math.acos(cosTilt) * (180 / Math.PI);
    return { y, pitch, roll, tiltDeg };
  }
  return { y: 0, pitch: 0, roll: 0, tiltDeg: 0 };
}

function buildPlatformMatrix(p: PlatformPose, outMat: THREE.Matrix4, outQuat: THREE.Quaternion) {
  _tmpEuler.set(p.pitch, 0, p.roll, 'XYZ');
  outQuat.setFromEuler(_tmpEuler);
  _tmpPos.set(0, p.y, P2_MINT_OFFSET_Z);
  outMat.compose(_tmpPos, outQuat, _tmpScale);
}

// ================================================================== Hero & Boss Blocking Routes (Every second is active combat — ZERO standing still > 0.6s!)
function evalAct1HeroLocal(t: number): {
  lx: number; lz: number; yaw: number; speed: number; dist: number;
  mode: MintHeroPoseState['mode']; modeU: number; weaveSign: number; weaveAmt: number;
} {
  // 0.00..0.95s: Liu Bai steps decisively forward-left toward Yan Hu emerging from the Colossus shadow (clean left/right separation!)
  if (t < 0.95) {
    const u = smooth(t / 0.95);
    const lx = lerp(-1.85, -1.25, u);
    const lz = lerp( 1.70,  0.55, u);
    const yaw = Math.atan2(1.1 - lx, -1.6 - lz);
    return { lx, lz, yaw, speed: 1.55, dist: u * 1.45, mode: 'sprint', modeU: u, weaveSign: 0, weaveAmt: 0 };
  }
  // 0.95..2.00s: Prompt ① (~1.50s dash): Deep low wuxia duck-slide right underneath Yan Hu's heavy halberd cleave!
  if (t < T_ACT1B) {
    const u = smooth((t - 0.95) / (T_ACT1B - 0.95));
    const lx = lerp(-1.25, -0.55, u);
    const lz = lerp( 0.55, -0.35, u);
    const yaw = Math.atan2(1.2 - lx, -1.3 - lz);
    return { lx, lz, yaw, speed: 1.2, dist: 1.45 + u * 1.15, mode: 'duel_duck', modeU: u, weaveSign: -1, weaveAmt: Math.sin(u * Math.PI) };
  }
  // 2.00..3.35s: Act 1B reverse shot — heavy two-handed steel parry against Yan Hu's second halberd slam (deck cracks & seeps copper!)
  if (t < 3.35) {
    const u = smooth((t - T_ACT1B) / 1.35);
    const lx = lerp(-0.85, -1.05, u);
    const lz = lerp(-0.30, -0.15, u);
    const yaw = Math.PI * 0.5;
    return { lx, lz, yaw, speed: 0.35, dist: 2.6, mode: 'duel_parry', modeU: u, weaveSign: 0, weaveAmt: 0 };
  }
  // 3.35..3.80s: Compact athletic recoil stride keeping BOTH warriors cleanly centered in frame!
  const u = smooth((t - 3.35) / (T_FREE_START - 3.35));
  const lx = lerp(-1.05, -1.35, u);
  const lz = lerp(-0.15,  0.25, u);
  const yaw = Math.atan2(-6.0 - lx, -0.4 - lz);
  return { lx, lz, yaw, speed: 1.6, dist: 2.6 + u * 0.7, mode: 'sprint', modeU: u, weaveSign: 0, weaveAmt: 0 };
}

function evalAct1BossLocal(t: number): {
  lx: number; lz: number; yaw: number; mode: 'smash' | 'pursuit' | 'clash'; u: number;
} {
  // 0.00..0.95s: Yan Hu strides out from the Giant Colossus shadow raising his massive war halberd!
  if (t < 0.95) {
    const u = smooth(t / 0.95);
    const lx = lerp(1.65, 1.05, u);
    const lz = lerp(-4.20, -1.65, u);
    const yaw = Math.atan2(-1.2 - lx, 0.6 - lz);
    return { lx, lz, yaw, mode: u < 0.60 ? 'pursuit' : 'smash', u: u < 0.60 ? u * 1.5 : (u - 0.60) * 0.65 };
  }
  // 0.95..2.00s: Massive sweeping overhead halberd cleave as Liu Bai ducks underneath!
  if (t < T_ACT1B) {
    const u = clamp01((t - 0.95) / (T_ACT1B - 0.95));
    const lx = lerp(1.05, 1.20, smooth(u));
    const lz = lerp(-1.65, -0.95, smooth(u));
    const yaw = Math.atan2(-0.8 - lx, 0.1 - lz);
    return { lx, lz, yaw, mode: 'smash', u: clamp01(0.25 + u * 0.75) };
  }
  // 2.00..3.35s: Act 1B second heavy downward cleave locked against Liu Bai's katana, cracking the casting deck!
  if (t < 3.35) {
    const u = smooth((t - T_ACT1B) / 1.35);
    const lx = lerp(1.15, 1.05, u);
    const lz = lerp(-0.30, -0.15, u);
    return { lx, lz, yaw: -Math.PI * 0.5, mode: u < 0.65 ? 'smash' : 'clash', u: u < 0.65 ? clamp01(0.15 + u * 1.2) : (u - 0.65) * 2.0 };
  }
  // 3.35..3.80s: Compact recoil stride keeping both cleanly framed!
  const u = smooth((t - 3.35) / (T_FREE_START - 3.35));
  return { lx: lerp(1.05, 1.55, u), lz: lerp(-0.15, -0.65, u), yaw: -2.2, mode: 'pursuit', u };
}

function evalAct4And5Hero(t: number, clashPush: number): MintHeroPoseState {
  const Z4 = P2_MINT_OFFSET_Z;
  const heroEndX = P2_MINT_CRUCIBLE_LAYOUT.heroStand[0]; // -2.6
  const heroEndZ = Z4 + P2_MINT_CRUCIBLE_LAYOUT.heroStand[1]; // Z4 + 0.4
  const faceBossYaw = Math.atan2(P2_MINT_CRUCIBLE_LAYOUT.bossStand[0] - heroEndX, P2_MINT_CRUCIBLE_LAYOUT.bossStand[1] - P2_MINT_CRUCIBLE_LAYOUT.heroStand[1]);

  // 12.00..12.85s: Recovers from splashdown impact on anvil & surges forward to meet Yan Hu's charge!
  if (t < T_CLASH_START) {
    const u = smooth((t - T_IMPACT_START) / (T_CLASH_START - T_IMPACT_START));
    const x = lerp(-2.8, -2.05, u);
    const z = lerp(Z4 + 0.85, heroEndZ, u);
    return {
      x, y: 0, z, yaw: faceBossYaw, speed: 1.4, dist: 16.0 + u * 1.1, curv: 0, airborne: false,
      mode: u < 0.45 ? 'pushoff' : 'sprint', modeU: u, weaveSign: 0, weaveAmt: 0, clashPush: 0,
    };
  }
  // 12.85..14.50s: Close low-angle steel-locked J×5 Blade-Lock Clash -> flings Yan Hu's halberd away & steps back cleanly to heroStand!
  if (t < T_FREEZE_START) {
    const u = clamp01((t - T_CLASH_START) / (T_FREEZE_START - T_CLASH_START));
    const stepBack = smooth(clamp01((u - 0.78) / 0.22));
    const x = lerp(-2.05, heroEndX, stepBack);
    const z = heroEndZ;
    return {
      x, y: 0, z, yaw: lerpAngle(faceBossYaw, 1.12, stepBack), speed: stepBack > 0 ? 1.5 : 0, dist: 17.5, curv: 0, airborne: false,
      mode: stepBack > 0.75 ? 'standoff' : 'clash', modeU: u, weaveSign: 0, weaveAmt: 0, clashPush,
    };
  }
  // 14.50..15.80s: 0.90s Freeze Frame (front 3/4 near foreground left, face & blindfold clear, blade angled diagonally) -> smooth return to battle cam!
  const fu = clamp01((t - T_FREEZE_START) / (SHIFT_DUR - T_FREEZE_START));
  return {
    x: heroEndX, y: 0, z: heroEndZ, yaw: lerpAngle(0.24, faceBossYaw, smooth(clamp01((t - T_FREEZE_END) / (SHIFT_DUR - T_FREEZE_END)))),
    speed: 0, dist: 18.0, curv: 0, airborne: false,
    mode: 'standoff', modeU: fu, weaveSign: 0, weaveAmt: 0, clashPush: 1,
  };
}

function evalAct4And5Boss(t: number, clashPush: number): {
  x: number; y: number; z: number; yaw: number;
  mode: 'smash' | 'pursuit' | 'clash' | 'kneel_disarmed' | 'standoff'; u: number; airborne: boolean; disarmed: boolean;
} {
  const Z4 = P2_MINT_OFFSET_Z;
  const bxEnd = P2_MINT_CRUCIBLE_LAYOUT.bossStand[0]; // +2.6
  const bzEnd = Z4 + P2_MINT_CRUCIBLE_LAYOUT.bossStand[1]; // Z4 - 0.4
  const hxEnd = P2_MINT_CRUCIBLE_LAYOUT.heroStand[0];
  const hzEnd = Z4 + P2_MINT_CRUCIBLE_LAYOUT.heroStand[1];
  const faceHeroEnd = Math.atan2(hxEnd - bxEnd, hzEnd - bzEnd);

  // 12.00..12.85s: Yan Hu charges aggressively across the floating anvil bringing his halberd crashing down!
  if (t < T_CLASH_START) {
    const u = smooth((t - T_IMPACT_START) / (T_CLASH_START - T_IMPACT_START));
    const x = lerp(2.85, 0.05, u);
    const z = lerp(Z4 - 1.10, hzEnd - 0.14, u);
    return {
      x, y: 0, z, yaw: faceHeroEnd,
      mode: u < 0.62 ? 'pursuit' : 'smash',
      u: u < 0.62 ? (u * 2.4) % 1.0 : clamp01((u - 0.62) / 0.38),
      airborne: false, disarmed: false,
    };
  }
  // 12.85..14.50s: Steel-locked clash (hits 1..4 planted at 2.10m) -> Hit 5 flings his halberd away & blasts him back to 5.26m!
  if (t < T_FREEZE_START) {
    const u = clamp01((t - T_CLASH_START) / (T_FREEZE_START - T_CLASH_START));
    const finalBlow = Math.max(clashPush >= 0.95 ? smooth(clamp01((u - 0.56) / 0.26)) : 0, smooth(clamp01((u - 0.74) / 0.22)));
    const microBrace = clashPush * 0.16 * (1 - finalBlow);
    const x = lerp(0.05 + microBrace, bxEnd, finalBlow);
    const z = lerp(hzEnd - 0.14, bzEnd, finalBlow);
    const disarmed = finalBlow > 0.22;
    return {
      x, y: 0, z, yaw: faceHeroEnd,
      mode: finalBlow > 0.72 ? 'kneel_disarmed' : 'clash',
      u: finalBlow > 0.72 ? (finalBlow - 0.72) / 0.28 * 0.25 : Math.max(clashPush * 0.55, finalBlow),
      airborne: false, disarmed,
    };
  }
  // 14.50..15.40s: Freeze frame — empty-handed 5.26m away rising from one knee! (15.40..15.80s: recovers for Phase 2)
  const ku = clamp01((t - T_FREEZE_START) / (T_FREEZE_END - T_FREEZE_START));
  const disarmed = t < T_FREEZE_END + 0.15;
  return {
    x: bxEnd, y: 0, z: bzEnd, yaw: faceHeroEnd,
    mode: t < T_FREEZE_END + 0.10 ? 'kneel_disarmed' : 'standoff',
    u: 0.15 + ku * 0.75,
    airborne: false, disarmed,
  };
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

  // Intro camera state (Phase 1 — preserved)
  introActive = false;
  introT = 0;
  private readonly introDur = 2.25;

  // Phase 2 Setpiece state
  shiftActive = false;
  shifted = false;
  shiftT = 0;
  private readonly shiftDur = SHIFT_DUR;
  private activeZone: 1 | 2 | 3 | 4 = 1;
  private cineShot = new CineShotPlayer();
  private pendingCameraCut = false;
  private lastShotId = -1;
  private slowCamK = 0;
  private act2CamX = -1.8;
  private act2CamZ = P2_MINT_OFFSET_Z + 1.0;
  private frozenShiftT: number | null = null;

  // Platform live state (exposed in state() for drop.json!)
  private curPlatPose: PlatformPose = { y: PLAT_START_Y, pitch: 0, roll: 0, tiltDeg: 0 };

  // Act 2 Free-Control state (3.80..9.00s, platform-local coords on 16x16m deck!)
  private freeLocalPos = new THREE.Vector2(-1.8, 1.0);
  private freeYaw = -1.2;
  private freeDist = 0;
  private freeSpeed = 0;
  private freeSlashCd = 0;
  private freeDashT = 0;
  private freeDashDir = new THREE.Vector2(-1, 0);
  private lockHp: [number, number] = [3, 3];
  private lockShake: [number, number] = [0, 0];
  private freeLocksBroken = 0;
  private freeLockHits = 0;
  private freePenaltyApplied = false;
  private freeExitLocal = new THREE.Vector2(-1.4, -0.2);
  private freeExitCaptured = false;
  private freeSlagMask = 0;

  // Act 2 Yan Hu active chase & attack AI + tele.ts warnings
  private freeBossLocal = new THREE.Vector2(1.95, -1.25);
  private freeBossYaw = -2.2;
  private freeBossState: 'chase' | 'windup' | 'swing' | 'recover' = 'chase';
  private freeBossTimer = 0;
  private freeBossCd = 0.55;
  private freeBossDist = 0;
  private freeBossTele: Tele | null = null;
  private slagTeles: Array<Tele | null> = [null, null, null];

  // Dynamic setpiece & clash state
  private chainMashCleaved = 0;
  private clashMashCount = 0;
  private clashPushSmooth = 0;
  private hazardSlamMask = 0;
  private audioModT = -1;
  private catwalkJoltT = 0;
  private clashLightFlash = 0;
  private emberAcc = 0;
  private clashLight: THREE.PointLight;
  private lastHeroState: MintHeroPoseState = {
    x: 0, y: PLAT_START_Y, z: P2_MINT_OFFSET_Z, yaw: 0, speed: 0, dist: 0, curv: 0, airborne: false,
    mode: 'pushoff', modeU: 0, weaveSign: 0, weaveAmt: 0, clashPush: 0,
  };
  private camHeroAnchor = new THREE.Vector3(0, PLAT_START_Y, P2_MINT_OFFSET_Z);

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

    for (const child of host.root.children) {
      this.baseSceneryRoots.push({ obj: child, vis: child.visible });
    }
    this.p1ArenaSolids = host.solids.list.slice();

    this.mintSky = new MintSkySystem();
    setVolumetricSky(this.mintSky);
    audio.warmPrefix('ub_sp_mint_');
    audio.warmPrefix('ub_sp_firesea_loop_');
    audio.warmPrefix('ub_sp_qte_cue_');
    audio.warmPrefix('ub_sp_slash_giant_');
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
    this.clashLight = new THREE.PointLight(0xffd268, 0.0, 24, 1.4);
    this.clashLight.position.set(-1.5, 1.5, P2_MINT_OFFSET_Z);

    this.chaseHazardBatch = new DriftingBrickBatch(48, 'mintChaseHazards');
    this.chaseHazardBatch.mesh.visible = false;
    this.fieryChainBatch = new VoxelBoxBatch(600, {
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
  get freePhaseActive(): boolean { return this.shiftActive && this.shiftT >= T_FREE_START && this.shiftT < T_PLUNGE_START; }

  setQteMode(mode: SetpieceQteMode) {
    this.qteMode = mode;
    this.qte?.setDebugMode(mode);
  }

  qteHudState(): SetpieceQteHudState | null {
    if (!this.shiftActive || this.shiftT >= T_FREEZE_START) return null;
    if (this.freePhaseActive) {
      const rem = clamp01(1 - (this.shiftT - T_FREE_START) / (T_PLUNGE_START - T_FREE_START));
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
    if (this.freePhaseActive || this.shiftT >= T_FREEZE_START) {
      this.qte.hideOverlays();
      return;
    }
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

  private clearAllTeles() {
    if (this.freeBossTele) {
      this.freeBossTele.dispose();
      this.freeBossTele = null;
    }
    for (let i = 0; i < this.slagTeles.length; i++) {
      if (this.slagTeles[i]) {
        this.slagTeles[i]!.dispose();
        this.slagTeles[i] = null;
      }
    }
  }

  private restoreBossWeaponAndRot() {
    const ha = this.host.heroActor?.();
    if (ha) ha.root.rotation.set(0, ha.yaw, 0);
    const ba = this.host.bossActor?.();
    if (ba) {
      ba.root.rotation.set(0, ba.yaw, 0);
      if (ba.bones.weapon) ba.bones.weapon.visible = true;
    }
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
      // Plunge & pit bottom: darken top hemisphere toward furnace soot-black while intensifying warm orange bottom bounce!
      const pitDepth = this.shiftActive ? clamp01((this.shiftT - T_PLUNGE_START) / 3.0) : (this.shifted ? 0.85 : 0.0);
      this.hemiLight.color.setRGB(
        Math.max(0.08, 0.36 - h * 0.14 - pitDepth * 0.14 - hd * 0.04 + fl * 0.08),
        Math.max(0.10, 0.46 - h * 0.18 - pitDepth * 0.18 - hd * 0.04 + fl * 0.07),
        Math.max(0.14, 0.64 - h * 0.18 - pitDepth * 0.26 - hd * 0.04 + fl * 0.05),
      );
      this.hemiLight.groundColor.setRGB(
        0.34 + h * 0.56 + pitDepth * 0.22 + fl * 0.16,
        0.16 + h * 0.20 + pitDepth * 0.10 + fl * 0.12,
        0.08 - h * 0.05 + fl * 0.06,
      );
      this.hemiLight.intensity = this.hemiOrigI * (0.96 + h * 0.18 + pitDepth * 0.12 + fl * 0.12);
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
    this.mintSky.cfg.pitMouthGlow = 0.0;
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

  /** Unified Single Furnace Pit visibility & transform driver across all 15.80s! */
  private applyPitWorldState(t: number, plat: PlatformPose) {
    this.ensureChaseWorldBuilt();
    const cw = this.chaseWorld!;
    const Z = P2_MINT_OFFSET_Z;

    // Hide Phase-1 courtyard; entire 15.8s setpiece happens in the unified Furnace Pit at z = P2_MINT_OFFSET_Z!
    for (const rec of this.baseSceneryRoots) rec.obj.visible = false;
    this.torsoGroup.visible = false;
    this.palmGroup.visible = false;
    this.headGroup.visible = false;
    this.headChains.visible = false;
    this.torsoChain.visible = false;
    if (this.staticSlabs) this.staticSlabs.visible = false;

    cw.root.visible = true;
    cw.root.position.set(0, 0, 0);

    // 1) Real 3D Furnace Pit Shaft walls: ALWAYS visible from 0..15.80s (including Pit Bottom 12.0s+!)
    //    During 9.0..12.0s plunge, pitShaftPlungeUpper extends all 8 walls to y=68m so brick courses, hoops & furnace vents fill 100% of background from frame 1!
    const inPlunge = t >= T_PLUNGE_START && t < T_IMPACT_START;
    cw.pitShaft.visible = true;
    cw.pitShaftSouth.visible = true;
    cw.pitShaftPlungeUpper.visible = inPlunge;

    // 2) 16x16m Suspended Casting Platform: visible 0..12.0s, tilts 20° SE & drops 35m -> 0m during 9.0..12.0s!
    cw.castingPlatform.visible = t < T_IMPACT_START;
    cw.castingPlatform.position.set(0, plat.y, Z);
    cw.castingPlatform.rotation.set(plat.pitch, 0, plat.roll, 'XYZ');
    cw.deckCracks.visible = t >= 2.55 && t < T_IMPACT_START;
    cw.deckCoolingGlobs.visible = t >= 2.75 && t < T_IMPACT_START;

    // Show lock target markers & diamond pips cleanly during Act 2 free control (3.8..9.0s); keep lock housings & wall chains visible during 0..9.0s!
    const inFree = t >= T_FREE_START && t < T_PLUNGE_START;
    for (let i = 0; i < cw.locks.length; i++) {
      const lk = cw.locks[i];
      const alive = this.lockHp[i] > 0 && t < T_PLUNGE_START;
      lk.root.visible = t < T_PLUNGE_START;
      lk.coreMesh.visible = alive;
      lk.chainMesh.visible = alive;
      lk.frameMesh.visible = alive && inFree;
      lk.pipsGroup.visible = alive && inFree;
    }

    // 3) Giant Leaning Half-Molten Bronze Colossus Torso & Detachable Head!
    //    - 0.00..9.00s: Torso & Head perched on North pit rim above the 35m platform (head + shoulders fill upper ~40% of Shot 0!)
    //    - 9.00..12.00s: Hidden as the casting deck drops deep into the enclosed furnace shaft (pit walls fill 100% of background from frame 1!)
    //    - 12.06..12.82s: Head detaches & plummets DOWN FROM THE PIT OPENING OVERHEAD into the molten lake behind BOTH warriors (x=5.2, z=Z-14.2)!
    //    - 12.82..15.80s: Head rests half-sunken in the molten lake behind both warriors (clean gap between hero & boss, ZERO overlap with either!)
    cw.colossusTorso.visible = t < T_PLUNGE_START;
    if (t < T_PLUNGE_START) {
      cw.colossusTorso.position.set(0.0, PLAT_START_Y - 2.6, Z - 13.6);
      cw.colossusTorso.rotation.set(0.12, 0.05, -0.10);
      cw.colossusHead.visible = true;
      cw.colossusHead.position.set(0.4, PLAT_START_Y + 8.6, Z - 12.6);
      cw.colossusHead.rotation.set(0.16, 0.05, -0.10);
      cw.colossusHead.scale.setScalar(1.0);
    } else if (t < 12.06) {
      cw.colossusHead.visible = false;
    } else if (t < 12.82) {
      // Head plunges straight down from the pit opening above (y=26.5m -> 0.68m) directly into the NE molten copper lake behind both warriors!
      const hu = clamp01((t - 12.06) / 0.76);
      const hy = lerp(26.5, 0.68, hu * hu);
      cw.colossusHead.visible = true;
      cw.colossusHead.position.set(lerp(3.6, 4.2, hu), hy, lerp(Z - 10.6, Z - 9.8, hu));
      cw.colossusHead.rotation.set(lerp(0.28, -0.14, hu), lerp(-0.12, -0.34, hu), lerp(-0.14, 0.16, hu));
      cw.colossusHead.scale.setScalar(0.84);
    } else {
      // Half-sunken giant bronze head bobbing gently directly in the glowing molten copper lake behind both warriors (clean gap between hero & boss!)
      const sinkBob = Math.exp(-(t - 12.82) * 3.5) * Math.sin((t - 12.82) * 14.0) * 0.38;
      cw.colossusHead.visible = true;
      cw.colossusHead.position.set(4.2, 0.68 + sinkBob, Z - 9.8);
      cw.colossusHead.rotation.set(-0.14, -0.34, 0.16);
      cw.colossusHead.scale.setScalar(0.84);
    }

    // 4) Phase-2 Annular Molten Crucible visible from plunge onward; distant open-horizon city stays OFF (we are 35m deep inside the pit!)
    cw.zone4Crucible.visible = t >= T_PLUNGE_START;
    cw.northDistantCity.visible = false;

    // 5) Molten Copper Lake elevation surge & 3D crust slabs + physical 3D radial wave crests!
    const surgeRise = t >= 11.4 && t < 13.4
      ? Math.sin(clamp01((t - 11.4) / 2.0) * Math.PI) * 0.85
      : 0;
    const lakeY = LAKE_BASE_Y + surgeRise;
    cw.moltenLakeMesh.position.set(0, lakeY, Z);
    cw.moltenCrustGroup.position.set(0, lakeY + Math.sin(t * 0.9) * 0.06, 0);
    cw.moltenLakeMat.uniforms.uCenterZ.value = Z;

    // Expanding platform-impact molten wave ring + 3D vertex wave crest (12.00..13.20s, open on South side so ZERO camera occlusion!)
    if (t >= T_IMPACT_START && t < 13.20) {
      const wu = clamp01((t - T_IMPACT_START) / 1.20);
      cw.impactWaveMesh.visible = true;
      cw.impactWaveMesh.position.set(0, lakeY + 0.10 + Math.sin(wu * Math.PI) * 0.65, Z);
      const scXZ = 1.0 + wu * 1.50;
      cw.impactWaveMesh.scale.set(scXZ, Math.max(0.05, 1.05 * (1 - wu * 0.85)), scXZ);
      cw.moltenLakeMat.uniforms.uWaveR.value = 6.8 * scXZ;
      cw.moltenLakeMat.uniforms.uWaveAmp.value = (1 - wu) * 1.15;
    } else {
      cw.impactWaveMesh.visible = false;
      cw.moltenLakeMat.uniforms.uWaveAmp.value = 0;
    }

    // Colossus-head splashdown 3D radial wave crest + ring (12.80..13.95s, frames the sunken head!)
    if (t >= 12.80 && t < 13.95) {
      const su = clamp01((t - 12.80) / 1.15);
      cw.headSplashMesh.visible = true;
      cw.headSplashMesh.position.set(4.2, lakeY + 0.14 + Math.sin(su * Math.PI) * 1.05, Z - 9.8);
      const sc = 0.78 + su * 1.45;
      cw.headSplashMesh.scale.set(sc, Math.max(0.05, 1.20 * (1 - su * 0.85)), sc);
      cw.moltenLakeMat.uniforms.uHeadWaveR.value = 2.8 + su * 8.5;
      cw.moltenLakeMat.uniforms.uHeadWaveAmp.value = (1 - su) * 1.25;
    } else {
      cw.headSplashMesh.visible = false;
      cw.moltenLakeMat.uniforms.uHeadWaveAmp.value = 0;
    }

    // 6) Flung War Halberd prop (14.10..15.55s: spins through air & embeds obliquely into stone anvil behind kneeling Yan Hu!)
    if (t >= 14.08 && t < T_FREEZE_END + 0.15) {
      cw.thrownHalberd.visible = true;
      const fu = clamp01((t - 14.08) / 0.42);
      if (fu < 1.0) {
        const hx = lerp(0.2, 3.85, fu);
        const hy = 1.5 + Math.sin(fu * Math.PI) * 3.4 + (1 - fu) * 0.2;
        const hz = lerp(Z + 0.2, Z - 1.35, fu);
        cw.thrownHalberd.position.set(hx, hy, hz);
        cw.thrownHalberd.rotation.set(0.4, 0.6, fu * Math.PI * 3.2);
      } else {
        // Planted blade-down obliquely into stone anvil behind empty-handed Yan Hu!
        cw.thrownHalberd.position.set(3.85, 0.72, Z - 1.35);
        cw.thrownHalberd.rotation.set(0.22, -0.55, 2.78);
      }
    } else {
      cw.thrownHalberd.visible = false;
    }

    cw.crucibleLight.position.set(0, plat.y + 4.5, Z);
    cw.crucibleLight.intensity = t >= T_IMPACT_START ? 4.6 : 3.8;
    this.activeZone = t < T_FREE_START ? 1 : t < T_PLUNGE_START ? 2 : t < T_IMPACT_START ? 3 : 4;
  }

  /** Lock permanent Phase-2 Annular Molten Crucible at (0, 0, 0) (identical for played-through & skipped!). */
  private lockPermanentPhase2Arena() {
    this.ensureChaseWorldBuilt();
    this.clearAllTeles();
    this.restoreBossWeaponAndRot();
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
    // Keep encircling pit walls visible in Phase-2 combat (hide only South wall so the South combat camera is never blocked!)
    cw.pitShaft.visible = true;
    cw.pitShaftSouth.visible = false;
    cw.pitShaftPlungeUpper.visible = false;
    cw.castingPlatform.visible = false;
    cw.colossusTorso.visible = false;
    cw.colossusHead.visible = false;
    cw.thrownHalberd.visible = false;
    cw.impactWaveMesh.visible = false;
    cw.headSplashMesh.visible = false;
    cw.moltenLakeMesh.position.set(0, LAKE_BASE_Y, P2_MINT_OFFSET_Z);
    cw.moltenCrustGroup.position.set(0, LAKE_BASE_Y, 0);
    cw.moltenLakeMat.uniforms.uCenterZ.value = 0;
    cw.moltenLakeMat.uniforms.uWaveAmp.value = 0;
    cw.moltenLakeMat.uniforms.uHeadWaveAmp.value = 0;
    cw.zone4Crucible.visible = true;
    cw.northDistantCity.visible = false;
    cw.crucibleLight.position.set(0, 4.2, P2_MINT_OFFSET_Z);
    cw.crucibleLight.intensity = 4.4;

    this.mintSky.worldOffset.set(0, 0, 0);
    this.mintSky.cfg.pitMouthGlow = 1.0;
    followShadow(0, 0);
    lightFocus.set(0, 0, 0);
    setMintVistaCollapse(1.0);
    this.host.setCopperState?.(0, 0);
    this.activeZone = 4;
  }

  /** 6-Shot Storyboard Camera Grammar (0ms crisp action cuts, ZERO flash cuts, ZERO wall clipping!). */
  private resolveShotId(t: number): number {
    if (t < T_ACT1B) return 0;         // 0.00..2.00s: Behind Liu Bai 0.9m upward -> Colossus upper 40%, Yan Hu swinging
    if (t < T_FREE_START) return 1;    // 2.00..3.80s: Low-angle reverse shot -> two-handed parry & cracked deck
    if (t < T_PLUNGE_START) return 2;  // 3.80..9.00s: Low 3/4 follow camera (~46° / ~10m) -> free control cutting locks
    if (t < T_IMPACT_START) return 3;  // 9.00..12.00s: Wide-angle low SE-rim upward plunge -> rushing pit walls!
    if (t < T_FREEZE_START) return 4;  // 12.00..14.50s: Low 0.9m upward two-shot -> lake splash, head fall, blade clash
    return 5;                          // 14.50..15.80s: Hero Freeze 2/3 profile -> smooth ease to Phase-2 battle cam
  }

  private evalChaseCamFrame(t: number): { base: [number, number, number]; look: [number, number, number]; fov: number } {
    const Z = P2_MINT_OFFSET_Z;
    const sk = this.slowCamK;
    const plat = this.curPlatPose;

    // Shot 0 (0.00..2.00s): Behind Liu Bai, 0.9m above deck looking UPWARD -> Giant Bronze Colossus HEAD & SHOULDERS fill upper ~40%, Liu Bai left, Yan Hu right-center!
    if (t < T_ACT1B) {
      const u = smooth(t / T_ACT1B);
      const y0 = PLAT_START_Y;
      return {
        base: [lerp(-2.95, -2.45, u) + sk * 0.22, y0 + lerp(0.92, 0.88, u), Z + lerp(5.45, 4.25, u) - sk * 0.50],
        look: [lerp(0.15, 0.25, u), y0 + lerp(3.85, 3.25, u) - sk * 0.35, Z - lerp(6.8, 5.8, u)],
        fov: lerp(54, 49, u) - sk * 5,
      };
    }

    // Shot 1 (2.00..3.80s): Low-angle reverse shot (0.9m above deck) framing Liu Bai (left) & Yan Hu (right) cleanly with wide margins + glowing cracked copper deck!
    if (t < T_FREE_START) {
      const u = smooth((t - T_ACT1B) / (T_FREE_START - T_ACT1B));
      const y0 = PLAT_START_Y;
      return {
        base: [lerp(3.25, 2.75, u), y0 + lerp(0.96, 0.94, u), Z + lerp(4.45, 3.85, u)],
        look: [lerp(-0.15, -0.25, u), y0 + lerp(1.50, 1.38, u), Z - lerp(1.8, 1.6, u)],
        fov: lerp(50, 48, u),
      };
    }

    // Shot 2 (3.80..9.00s): Low, close 3/4 combat-style follow camera (~44° pitch, ~10m distance, NOT high top-down!)
    //   Follows hero smoothly; shows active lock + square markers + chasing Yan Hu + tele.ts warnings + Giant Colossus & pit shaft edges!
    if (t < T_PLUNGE_START) {
      const cx = this.act2CamX * 0.56;
      const cz = lerp(Z, this.act2CamZ, 0.62);
      return {
        base: [cx, PLAT_START_Y + 6.6, cz + 7.4],
        look: [cx * 0.70, PLAT_START_Y + 0.85, cz - 1.5],
        fov: 53,
      };
    }

    // Shot 3 (9.00..12.00s): Wide-angle plunge camera mounted on the SE rim of the 20°-tilted deck looking NW into the rushing brick shaft!
    //   From frame 1 (9.0s), 3D pit shaft brick courses, iron hoops, pipes, girders & glowing furnace mouths fill 100% of background and rush violently UPWARD!
    if (t < T_IMPACT_START) {
      const u = clamp01((t - T_PLUNGE_START) / (T_IMPACT_START - T_PLUNGE_START));
      buildPlatformMatrix(plat, _tmpMPlat, _tmpQPlat);
      const bL = V3(lerp(3.55, 3.20, u) - sk * 0.25, lerp(1.52, 1.18, u), lerp(4.45, 4.00, u) - sk * 0.30);
      const lL = V3(lerp(-0.25, -0.40, u), lerp(1.22, 1.48, u), lerp(-1.45, -1.75, u));
      bL.applyMatrix4(_tmpMPlat);
      lL.applyMatrix4(_tmpMPlat);
      return {
        base: [bL.x, bL.y, bL.z],
        look: [lL.x, lL.y, lL.z],
        fov: lerp(60, 64, Math.sin(u * Math.PI)) - sk * 5,
      };
    }

    // Shot 4 (12.00..14.50s): Low 0.90m upward-tilted two-shot at pit bottom!
    //   Warriors stand cleanly in the lower-middle third; encircling bottom-lit pit walls fill the horizon;
    //   Task B burning-Luoyang fire-smoke sky shows through the pit mouth overhead where the bronze head drops into the copper lake!
    if (t < T_FREEZE_START) {
      const u = smooth((t - T_IMPACT_START) / (T_FREEZE_START - T_IMPACT_START));
      return {
        base: [lerp(-0.42, -0.32, u) - sk * 0.14, lerp(0.94, 0.90, u), Z + lerp(6.55, 5.95, u) - sk * 0.42],
        look: [lerp(0.05, 0.0, u), lerp(2.95, 2.75, u), Z - lerp(2.4, 2.8, u)],
        fov: lerp(60, 56, u) - sk * 4,
      };
    }

    // Shot 5 (14.50..15.40s): 0.90s Freeze Frame — Liu Bai foreground left in FRONT 3/4 (face, blindfold & diagonal blade tip all clear!),
    //   Yan Hu 5.26m away right rising on one knee, giant bronze head half-sunken in the molten lake cleanly BEHIND BOTH,
    //   encircling bottom-lit pit walls with Task B burning-Luoyang fire-smoke sky visible through pit mouth overhead!
    const fu = clamp01((t - T_FREEZE_START) / (T_FREEZE_END - T_FREEZE_START));
    return {
      base: [lerp(-3.00, -2.82, fu), lerp(1.18, 1.15, fu), Z + lerp(5.25, 4.92, fu)],
      look: [lerp(0.22, 0.26, fu), lerp(2.26, 2.28, fu), Z - 2.8],
      fov: lerp(54, 51, fu),
    };
  }

  private startShiftCineShot() {
    const H = () => this.camHeroAnchor;
    const focusHeroBox = () => {
      const h = H();
      return { min: [h.x - 2.4, h.y - 0.4, h.z - 2.4] as const, max: [h.x + 2.4, h.y + 2.8, h.z + 2.4] as const, margin: 0.16 };
    };
    const focusStandoffBox = () => ({
      min: [-4.4, -0.3, P2_MINT_OFFSET_Z - 3.6] as const,
      max: [ 4.4,  2.8, P2_MINT_OFFSET_Z + 2.4] as const,
      margin: 0.16,
    });
    const chaseBase = () => this.evalChaseCamFrame(this.shiftT).base;
    const chaseLook = () => this.evalChaseCamFrame(this.shiftT).look;

    const knots: CineShotKnot[] = [
      { t: 0.00, base: chaseBase, look: chaseLook, fov: 52, hold: true, lens: { focusBox: focusHeroBox, aperture: 0.24, bgScale: 0.18, exposure: 0.96, halation: 0.26, grain: 0.10, vignette: 0.18, speedBlur: 0, letterbox: 0.85 } },
      { t: T_ACT1B, base: chaseBase, look: chaseLook, fov: 48, cut: true, lens: { focusBox: focusHeroBox, aperture: 0.28, bgScale: 0.20, exposure: 0.96, halation: 0.30, grain: 0.12, vignette: 0.20, speedBlur: 0, letterbox: 0.90 } },
      { t: T_FREE_START, base: chaseBase, look: chaseLook, fov: 53, cut: true, lens: { focusBox: focusHeroBox, aperture: 0.16, bgScale: 0.12, exposure: 0.98, halation: 0.22, grain: 0.08, vignette: 0.14, speedBlur: 0, letterbox: 0.50 } },
      { t: T_PLUNGE_START, base: chaseBase, look: chaseLook, fov: 66, cut: true, lens: { focusBox: focusHeroBox, aperture: 0.26, bgScale: 0.20, exposure: 0.96, halation: 0.32, grain: 0.12, vignette: 0.22, speedBlur: 0.28, letterbox: 0.95 } },
      { t: T_IMPACT_START, base: chaseBase, look: chaseLook, fov: 48, cut: true, lens: { focusBox: focusStandoffBox, aperture: 0.28, bgScale: 0.20, exposure: 0.96, halation: 0.32, grain: 0.12, vignette: 0.20, speedBlur: 0.06, letterbox: 0.95 } },
      { t: T_FREEZE_START, base: chaseBase, look: chaseLook, fov: 44, cut: true, hold: true, lens: { focusBox: focusStandoffBox, aperture: 0.24, bgScale: 0.14, exposure: 0.98, halation: 0.26, grain: 0.10, vignette: 0.18, speedBlur: 0, letterbox: 0.95 } },
      { t: T_FREEZE_END, base: chaseBase, look: chaseLook, fov: 41, hold: true, lens: { focusBox: focusStandoffBox, aperture: 0.20, bgScale: 0.12, exposure: 0.98, halation: 0.20, grain: 0.08, vignette: 0.14, speedBlur: 0, letterbox: 0.85 } },
      { t: SHIFT_DUR, base: 'normal', look: 'normal', fov: 'normal', hold: true, lens: { aperture: 0, bgScale: 0, exposure: 1.0, halation: 0, grain: 0, vignette: 0, speedBlur: 0, letterbox: 0 } },
    ];

    const impulses: CineShotImpulse[] = [
      { kind: 'shockwave', at: 2.55, dur: 0.40, x: 0.50, y: 0.52, r0: 0.04, r1: 0.90, width: 0.08, amp: 0.036 },
      { kind: 'shockwave', at: 12.02, dur: 0.44, x: 0.50, y: 0.55, r0: 0.04, r1: 1.05, width: 0.08, amp: 0.045 },
      { kind: 'shockwave', at: 14.12, dur: 0.46, x: 0.48, y: 0.48, r0: 0.04, r1: 1.08, width: 0.08, amp: 0.048 },
    ];

    this.cineShot.start(knots, { impulses, skipAfter: 0.45, driveLens: true, holdUi: true });
  }

  startShift() {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.shiftActive = true;
    this.shiftT = 0;
    this.frozenShiftT = null;
    this.clearAllTeles();
    this.restoreBossWeaponAndRot();
    this.ensureChaseWorldBuilt();

    // Reset free-control & Yan Hu chase AI state
    this.freeLocalPos.set(-1.8, 1.0);
    this.freeYaw = -1.2;
    this.freeDist = 0;
    this.freeSpeed = 0;
    this.freeSlashCd = 0;
    this.freeDashT = 0;
    this.lockHp = [3, 3];
    this.lockShake = [0, 0];
    this.freeLocksBroken = 0;
    this.freeLockHits = 0;
    this.freePenaltyApplied = false;
    this.freeExitLocal.set(-1.4, -0.2);
    this.freeExitCaptured = false;
    this.freeSlagMask = 0;

    this.freeBossLocal.set(1.95, -1.25);
    this.freeBossYaw = -2.2;
    this.freeBossState = 'chase';
    this.freeBossTimer = 0;
    this.freeBossCd = 0.45;
    this.freeBossDist = 0;

    this.chainMashCleaved = 0;
    this.clashMashCount = 0;
    this.clashPushSmooth = 0;
    this.hazardSlamMask = 0;
    this.audioModT = -1;
    this.catwalkJoltT = 0;
    this.clashLightFlash = 0;
    this.emberAcc = 0;
    this.lastShotId = -1;
    this.slowCamK = 0;
    this.act2CamX = -1.8;
    this.act2CamZ = P2_MINT_OFFSET_Z + 1.0;
    this.curPlatPose = evalPlatformPose(0, 0);
    this.clashLight.intensity = 0;
    this.choreo.reset();
    this.resetLockVisuals();
    this.pendingCameraCut = true;

    this.host.onShiftStart?.();
    this.host.setHeroInv(35);

    if (!this.qte && this.host.uiLayer) {
      this.qte = new SetpieceQteChain(this.host.uiLayer);
    }

    // 4 Prompts total: ① ~1.50s dash, ② 3.80..9.00s free-control locks, ③ ~10.45s chain mash×3, ④ ~13.15s clash mash×5
    if (this.qte) {
      this.qte.start(
        [
          {
            id: 'mint_duel_duck',
            at: 1.48,
            btn: 'dash',
            kind: 'tap',
            slowScale: 0.50,
            window: 0.85,
            color: 0xff9a38,
            onHit: () => this.choreo.onQuickResolve('dash', true, this.camHeroAnchor),
            onMiss: () => this.choreo.onQuickResolve('dash', false, this.camHeroAnchor),
          },
          // (3.80..9.00s: Prompt ② TRUE FREE-CONTROL — cut West & East anchor locks while Yan Hu chases & swings!)
          {
            id: 'mint_chain_cleave',
            at: 10.42,
            btn: 'attack',
            kind: 'mash',
            mashTarget: 3,
            slowScale: 0.48,
            window: 1.35,
            color: 0xffc844,
            onMashStep: (step) => {
              this.chainMashCleaved = Math.max(this.chainMashCleaved, step);
              buildPlatformMatrix(this.curPlatPose, _tmpMPlat, _tmpQPlat);
              const aimW = V3(-0.35, 1.05, 0.25).applyMatrix4(_tmpMPlat);
              this.choreo.onChainMashStep(step, this.camHeroAnchor, aimW);
            },
            onMiss: () => this.choreo.triggerMissHurt(this.camHeroAnchor),
          },
          {
            id: 'mint_halberd_clash',
            at: 13.15,
            btn: 'attack',
            kind: 'mash',
            mashTarget: 5,
            slowScale: 0.42,
            window: 1.65,
            color: 0xffe068,
            onMashStep: (step, total) => {
              this.clashMashCount = Math.max(this.clashMashCount, step);
              const bp = evalAct4And5Boss(this.shiftT, this.clashMashCount / total);
              this.choreo.onClashMashStep(step, total, this.camHeroAnchor, V3(bp.x, bp.y, bp.z));
              this.clashLightFlash = step >= total ? 1.85 : 0.90 + step * 0.14;
              if (step >= total) {
                hitstop(0.04);
                this.host.flareCopper?.(1.0);
              }
            },
            onMiss: () => this.choreo.triggerMissHurt(this.camHeroAnchor),
          },
        ],
        {
          seenKey: 'mint_m2_plunge_v3',
          slowScale: 0.48,
          hitstopDur: 0,
          defaultWindow: 0.85,
          firstWindow: 1.05,
          skipAfter: 0.45,
          missDamage: 6,
          onVibrate: this.host.onVibrate,
          onMissDamage: this.host.onQteMissDamage,
          onComplete: (res) => {
            const freeHit = this.lockHp[0] <= 0 && this.lockHp[1] <= 0;
            const combined: SetpieceQteResult = {
              hits: res.hits + (freeHit ? 1 : 0),
              total: res.total + 1,
              skipped: res.skipped,
              outcomes: [
                res.outcomes[0] ?? 'miss',
                freeHit ? 'hit' : 'miss',
                res.outcomes[1] ?? 'miss',
                res.outcomes[2] ?? 'miss',
              ],
            };
            this.host.onQteComplete?.(combined);
          },
        },
      );
      if (this.qteMode !== null) this.qte.setDebugMode(this.qteMode);
    }

    this.host.setHeroScriptPose?.(null);
    this.startShiftCineShot();
    bindSetpieceAudioClock(() => this.shiftT, true);
    audio.stopAllSetpiece(0.15);
    audio.setSetpieceMusicGain(0.18, 0.55);
    audio.startLoop('mint_fire', 'ub_sp_firesea_loop_', { gain: 0.16, rate: 0.92, fadeIn: 0.45, followSlow: true });
    cue('boom', 0.72);
    cue('roar', 0.85);
    shake(0.32 * TUNE.shake);
  }

  private resetLockVisuals() {
    if (!this.chaseWorld) return;
    for (const lk of this.chaseWorld.locks) {
      lk.root.visible = true;
      lk.coreMesh.visible = true;
      lk.coreMesh.position.set(0, 0, 0);
      lk.chainMesh.visible = true;
      lk.frameMesh.visible = true;
      lk.pipsGroup.visible = true;
      for (const p of lk.pips) p.visible = true;
    }
  }

  private hitAnchorLock(idx: 0 | 1) {
    if (this.lockHp[idx] <= 0) return;
    this.lockHp[idx]--;
    this.freeLockHits++;
    this.lockShake[idx] = 0.24;
    audio.playSetpiece('ub_sp_mint_lock_hit_', { gain: 0.92, pickIdx: this.freeLockHits % 2, note: `lock_hit_${idx}` });
    const lk = this.chaseWorld?.locks[idx];
    if (lk) {
      for (let p = 0; p < lk.pips.length; p++) {
        lk.pips[p].visible = p < this.lockHp[idx];
      }
      if (this.lockHp[idx] <= 0) {
        this.freeLocksBroken++;
        lk.coreMesh.visible = false;
        lk.chainMesh.visible = false;
        lk.frameMesh.visible = false;
        lk.pipsGroup.visible = false;
        this.catwalkJoltT = 0.42;
        const pt = V3(lk.lx, PLAT_START_Y + 1.0, P2_MINT_OFFSET_Z + lk.lz);
        const sx = lk.lx < 0 ? -1 : 1;
        for (let k = 1; k <= 4; k++) {
          fxSparks(V3(lk.lx + sx * k * 1.1, PLAT_START_Y + 1.4 + k * 0.45, P2_MINT_OFFSET_Z + lk.lz), 0xffd24a, 10, 5.8, { life: 0.42 });
        }
        fxFlare(pt, 0xffd24a, 0.20, 0.12);
        fxSparks(pt, 0xffe068, 22, 6.8, { life: 0.36 });
        audio.playSetpiece('ub_sp_mint_chain_snap_', { gain: 0.96, note: `lock_chain_snap_${idx}` });
        cue('ropeSnap', 0.85);
        shake(0.42 * TUNE.shake);
      }
    }
  }

  /** Step Act 2 Free-Control (3.80..9.00s): player movement/slashes + Yan Hu active chase-and-cleave AI + tele.ts pixel warnings! */
  private stepFreeControlDeck(dt: number, t: number, qteInput?: SetpieceQteInputSnap) {
    if (this.freeSlashCd > 0) this.freeSlashCd = Math.max(0, this.freeSlashCd - dt);
    if (this.freeDashT > 0) this.freeDashT = Math.max(0, this.freeDashT - dt);
    const Z = P2_MINT_OFFSET_Z;

    // 1) Step Yan Hu Active Chase & Cleave AI (chases continuously & cleaves every ~1.25..1.45s with tele.ts cone!)
    const dxB = this.freeLocalPos.x - this.freeBossLocal.x;
    const dzB = this.freeLocalPos.y - this.freeBossLocal.y;
    const distB = Math.hypot(dxB, dzB);
    const yawToHero = Math.atan2(dxB, dzB);
    const coneShape = { k: 'cone' as const, r: 3.6, half: 0.68 };

    if (this.freeBossState === 'chase') {
      this.freeBossCd = Math.max(0, this.freeBossCd - dt);
      const chaseSpd = 4.9;
      if (distB > 1.85) {
        const stepB = Math.min(distB - 1.55, chaseSpd * dt);
        this.freeBossLocal.x = Math.max(-6.8, Math.min(6.8, this.freeBossLocal.x + (dxB / Math.max(0.01, distB)) * stepB));
        this.freeBossLocal.y = Math.max(-6.0, Math.min(6.2, this.freeBossLocal.y + (dzB / Math.max(0.01, distB)) * stepB));
        this.freeBossDist += stepB;
      }
      this.freeBossYaw = lerpAngle(this.freeBossYaw, yawToHero, Math.min(1, dt * 10));
      // Trigger next heavy halberd swing every 1.2..1.45s (or when in range after short cd)
      if (this.freeBossCd <= 0 && (distB < 4.4 || this.freeBossTimer >= 0.72)) {
        this.freeBossState = 'windup';
        this.freeBossTimer = 0;
        this.freeBossYaw = yawToHero;
        if (this.freeBossTele) this.freeBossTele.dispose();
        this.freeBossTele = new Tele(coneShape);
        this.freeBossTele.g.position.y = PLAT_START_Y + 0.08;
        this.freeBossTele.set(this.freeBossLocal.x, Z + this.freeBossLocal.y, this.freeBossYaw, 0.02, 0.56);
      } else {
        this.freeBossTimer += dt;
      }
    } else if (this.freeBossState === 'windup') {
      const windDur = 0.56;
      this.freeBossTimer += dt;
      const p = clamp01(this.freeBossTimer / windDur);
      // Track lightly early in windup, then lock aim so player can cleanly dodge!
      if (p < 0.35) this.freeBossYaw = lerpAngle(this.freeBossYaw, yawToHero, Math.min(1, dt * 5));
      if (this.freeBossTele) {
        this.freeBossTele.g.position.y = PLAT_START_Y + 0.08;
        this.freeBossTele.set(this.freeBossLocal.x, Z + this.freeBossLocal.y, this.freeBossYaw, p, windDur - this.freeBossTimer);
        this.freeBossTele.update(dt);
      }
      if (this.freeBossTimer >= windDur) {
        this.freeBossState = 'swing';
        this.freeBossTimer = 0;
        this.freeBossTele?.flash();
        // Lunge slightly forward & emit heavy halberd slash arc + sparks!
        const fx = Math.sin(this.freeBossYaw), fz = Math.cos(this.freeBossYaw);
        this.freeBossLocal.x = Math.max(-6.8, Math.min(6.8, this.freeBossLocal.x + fx * 0.55));
        this.freeBossLocal.y = Math.max(-6.0, Math.min(6.2, this.freeBossLocal.y + fz * 0.55));
        const swingCenter = V3(this.freeBossLocal.x + fx * 1.9, PLAT_START_Y + 1.15, Z + this.freeBossLocal.y + fz * 1.9);
        const rx = -fz, rz = fx;
        slashArc.scaledLine({
          a: swingCenter.clone().add(V3(-rx * 1.45, 0.35, -rz * 1.45)),
          b: swingCenter.clone().add(V3( rx * 1.45, -0.35,  rz * 1.45)),
          palette: 'iai',
          cubeSize: 0.18,
          life: 0.24,
          hdrMul: 1.45,
        });
        fxSparks(swingCenter, 0xffb838, 16, 5.8, { life: 0.32 });
        cue('swingHeavy', 0.94);
        shake(0.22 * TUNE.shake);
        // Non-lethal hit reaction if Liu Bai didn't dodge out of the cone telegraph
        if (this.freeDashT <= 0 && teleInside(coneShape, this.freeBossLocal.x, Z + this.freeBossLocal.y, this.freeBossYaw, this.freeLocalPos.x, Z + this.freeLocalPos.y, 0.35)) {
          this.choreo.triggerMissHurt(V3(this.freeLocalPos.x, PLAT_START_Y, Z + this.freeLocalPos.y));
        }
      }
    } else if (this.freeBossState === 'swing') {
      this.freeBossTimer += dt;
      this.freeBossTele?.update(dt);
      if (this.freeBossTimer >= 0.22) {
        this.freeBossState = 'recover';
        this.freeBossTimer = 0;
      }
    } else {
      this.freeBossTimer += dt;
      this.freeBossTele?.update(dt);
      if (this.freeBossTimer >= 0.22) {
        if (this.freeBossTele) { this.freeBossTele.dispose(); this.freeBossTele = null; }
        this.freeBossState = 'chase';
        this.freeBossTimer = 0;
        this.freeBossCd = 0.38;
      }
    }

    // 2) Step Hero Input / Auto Pilot / Miss Mode
    let mx = 0, mz = 0;
    let wantSlash = false;
    let wantDash = false;

    if (this.qteMode === 'auto') {
      // Auto mode: decisively break West lock (t~5.3s) -> sprint across dodging Yan Hu's cone -> break East lock (t~7.9s) -> reposition cleanly!
      const tgtIdx = this.lockHp[0] > 0 ? 0 : (this.lockHp[1] > 0 ? 1 : -1);
      // Dodge sideways if inside Yan Hu's hot cone telegraph!
      const inBossDanger = this.freeBossState === 'windup' && this.freeBossTimer > 0.34
        && teleInside(coneShape, this.freeBossLocal.x, Z + this.freeBossLocal.y, this.freeBossYaw, this.freeLocalPos.x, Z + this.freeLocalPos.y, 0.45);
      if (inBossDanger && this.freeDashT <= 0) {
        const perpX = Math.cos(this.freeBossYaw);
        const perpZ = -Math.sin(this.freeBossYaw);
        mx = perpX; mz = perpZ;
        wantDash = true;
      } else if (tgtIdx >= 0) {
        const lk = CATWALK_LOCKS[tgtIdx];
        const gx = lk.lx + (tgtIdx === 0 ? 1.55 : -1.55);
        const gz = lk.lz;
        const dx = gx - this.freeLocalPos.x;
        const dz = gz - this.freeLocalPos.y;
        const d = Math.hypot(dx, dz);
        if (d > 0.48) {
          mx = dx / d;
          mz = dz / d;
        } else {
          this.freeYaw = Math.atan2(lk.lx - this.freeLocalPos.x, lk.lz - this.freeLocalPos.y);
          if (this.freeSlashCd <= 0) wantSlash = true;
        }
      } else {
        // After both locks broken, keep agile combat footwork orbiting toward center-west!
        const tx = -1.6 + Math.sin(t * 2.4) * 1.1;
        const tz = 0.2 + Math.cos(t * 2.1) * 0.9;
        const dx = tx - this.freeLocalPos.x;
        const dz = tz - this.freeLocalPos.y;
        const d = Math.hypot(dx, dz);
        if (d > 0.25) { mx = dx / d; mz = dz / d; }
      }
    } else if (this.qteMode === 'miss') {
      // Miss mode: circles near south-center without attacking locks so both locks remain intact for miss audit
      const tx = Math.sin(t * 1.7) * 2.2;
      const tz = 2.4 + Math.cos(t * 1.5) * 1.2;
      const dx = tx - this.freeLocalPos.x;
      const dz = tz - this.freeLocalPos.y;
      const d = Math.hypot(dx, dz);
      if (d > 0.35) { mx = dx / d * 0.65; mz = dz / d * 0.65; }
    } else if (qteInput) {
      // Live player input! Camera faces North (-Z), so screen-up (move.y > 0) = -Z and screen-right (move.x > 0) = +X!
      mx = qteInput.move.x;
      mz = -qteInput.move.y;
      const ml = Math.hypot(mx, mz);
      if (ml > 1) { mx /= ml; mz /= ml; }
      if (qteInput.b.attack.pressed && this.freeSlashCd <= 0) wantSlash = true;
      if (qteInput.b.dash.pressed && this.freeDashT <= 0) wantDash = true;
    }

    if (wantDash) {
      this.freeDashT = 0.24;
      const dl = Math.hypot(mx, mz);
      if (dl > 0.1) this.freeDashDir.set(mx / dl, mz / dl);
      else this.freeDashDir.set(Math.sin(this.freeYaw), Math.cos(this.freeYaw));
      cue('dash', 0.88);
    }

    const moveSpd = this.freeDashT > 0 ? 12.2 : 8.2;
    const vx = this.freeDashT > 0 ? this.freeDashDir.x * moveSpd : mx * moveSpd;
    const vz = this.freeDashT > 0 ? this.freeDashDir.y * moveSpd : mz * moveSpd;

    const ox = this.freeLocalPos.x;
    const oz = this.freeLocalPos.y;
    const nx = Math.max(-6.8, Math.min(6.8, ox + vx * dt));
    const nz = Math.max(-6.2, Math.min(6.4, oz + vz * dt));
    const step = Math.hypot(nx - ox, nz - oz);
    this.freeLocalPos.set(nx, nz);
    this.freeDist += step;
    this.freeSpeed = dt > 1e-4 ? step / dt : 0;
    if (this.freeSpeed > 0.35) {
      const targetYaw = Math.atan2(nx - ox, nz - oz);
      this.freeYaw = lerpAngle(this.freeYaw, targetYaw, Math.min(1, dt * 16));
    }

    if (wantSlash) {
      this.freeSlashCd = this.qteMode === 'auto' ? 0.36 : 0.24;
      let hitIdx: 0 | 1 | -1 = -1;
      let bestD = 3.2;
      for (let i = 0; i < 2; i++) {
        if (this.lockHp[i] <= 0) continue;
        const lk = CATWALK_LOCKS[i];
        const d = Math.hypot(lk.lx - this.freeLocalPos.x, lk.lz - this.freeLocalPos.y);
        if (d < bestD) { bestD = d; hitIdx = i as 0 | 1; }
      }
      const heroW = V3(this.freeLocalPos.x, PLAT_START_Y, Z + this.freeLocalPos.y);
      if (hitIdx === 0 || hitIdx === 1) {
        const lk = CATWALK_LOCKS[hitIdx];
        this.freeYaw = Math.atan2(lk.lx - this.freeLocalPos.x, lk.lz - this.freeLocalPos.y);
        this.choreo.triggerFreeSlash(heroW, this.freeYaw, V3(lk.lx, PLAT_START_Y + 1.1, Z + lk.lz));
        this.hitAnchorLock(hitIdx);
      } else {
        this.choreo.triggerFreeSlash(heroW, this.freeYaw, null);
      }
    }

    // 3) Step 3 Falling Molten Copper Blobs using real tele.ts circle warnings (ZERO smooth red rings!)
    for (let i = 0; i < SLAG_EVENTS.length; i++) {
      const ev = SLAG_EVENTS[i];
      if (t >= ev.tWarn && t < ev.tHit + 0.22) {
        if (!this.slagTeles[i]) {
          const tl = new Tele({ k: 'circle', r: 1.80, ahead: 0 });
          tl.g.position.y = PLAT_START_Y + 0.08;
          this.slagTeles[i] = tl;
        }
        const tl = this.slagTeles[i]!;
        tl.g.position.y = PLAT_START_Y + 0.08;
        if (t < ev.tHit) {
          const p = clamp01((t - ev.tWarn) / (ev.tHit - ev.tWarn));
          tl.set(ev.lx, Z + ev.lz, 0, p, ev.tHit - t);
        } else if (!(this.freeSlagMask & (1 << i))) {
          this.freeSlagMask |= (1 << i);
          tl.flash();
          const pt = V3(ev.lx, PLAT_START_Y + 0.35, Z + ev.lz);
          fxSparks(pt, 0xff9a20, 14, 4.8, { life: 0.30 });
          this.copperFx?.spawnGlobSplash(V3(ev.lx, PLAT_START_Y + 0.06, Z + ev.lz), { count: 4, speed: 1.9, up: 2.2, scale: 0.65, surfaceY: PLAT_START_Y + 0.02 });
          audio.playSetpiece('ub_sp_mint_lake_slam_', { gain: 0.42, rate: 1.32, note: `slag_splat_${i}` });
          shake(0.26 * TUNE.shake);
        }
        tl.update(dt);
      } else if (this.slagTeles[i]) {
        this.slagTeles[i]!.dispose();
        this.slagTeles[i] = null;
      }
    }
  }

  /** Update dynamic hazards: Act 1B deck crack sparks, Act 2 falling slag chunks, Act 3 whipping fiery chain + upward pit streaks, Act 4 head splash! */
  private updateDynamicHazards(t: number, dt: number, plat: PlatformPose) {
    if (this.catwalkJoltT > 0) this.catwalkJoltT = Math.max(0, this.catwalkJoltT - dt);
    if (this.clashLightFlash > 0) this.clashLightFlash = Math.max(0, this.clashLightFlash - dt * 3.8);
    const Z = P2_MINT_OFFSET_Z;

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
        lk.pipsGroup.rotation.y = t * 2.6;
      }
      this.chaseWorld.moltenLakeMat.uniforms.uTime.value = t;
      this.chaseWorld.moltenLakeMat.uniforms.uSurge.value = t >= T_IMPACT_START ? 0.88 : (t >= T_PLUNGE_START ? 0.65 : 0.38);
    }

    // One-shot dramatic sparks (ZERO GRADE.flash white fog wash!)
    if (t >= 1.38 && t < 1.80 && !(this.hazardSlamMask & 1)) {
      this.hazardSlamMask |= 1;
      slashArc.scaledLine({
        a: V3(0.45, PLAT_START_Y + 1.95, Z - 0.55),
        b: V3(-0.95, PLAT_START_Y + 1.05, Z + 0.25),
        palette: 'iai',
        cubeSize: 0.16,
        life: 0.22,
        hdrMul: 1.45,
      });
      fxSparks(V3(-0.25, PLAT_START_Y + 1.45, Z - 0.15), 0xffc844, 18, 6.0, { life: 0.34 });
      cue('swingHeavy', 0.96);
    }
    if (t >= 2.55 && t < T_FREE_START && !(this.hazardSlamMask & 2)) {
      this.hazardSlamMask |= 2;
      const mid = V3(0.0, PLAT_START_Y + 1.25, Z - 0.2);
      fxFlare(mid, 0xffe068, 0.20, 0.12);
      fxSparks(mid, 0xffd24a, 28, 7.2, { life: 0.38 });
      this.copperFx?.spawnGlobSplash(V3(0.0, PLAT_START_Y + 0.08, Z - 0.2), { count: 5, speed: 2.2, up: 2.8, scale: 0.72, surfaceY: PLAT_START_Y + 0.02 });
      audio.playSetpiece('ub_sp_mint_blade_clash_', { gain: 0.78, rate: 1.05, note: 'act1b_parry_clash' });
      audio.playSetpiece('ub_sp_mint_deck_groan_', { gain: 0.46, rate: 1.08, note: 'act1b_deck_crack' });
      cue('parry', 0.96);
      shake(0.42 * TUNE.shake);
    }
    if (t >= T_PLUNGE_START && !(this.hazardSlamMask & 4)) {
      this.hazardSlamMask |= 4;
      for (const lk of CATWALK_LOCKS) {
        fxSparks(V3(lk.lx, PLAT_START_Y + 1.2, Z + lk.lz), 0xffc844, 24, 7.5, { life: 0.48 });
      }
      audio.playSetpiece('ub_sp_mint_chain_snap_', { gain: 1.00, note: 'plunge_dual_chain_snap' });
      audio.playSetpiece('ub_sp_mint_deck_groan_', { gain: 0.98, note: 'plunge_deck_tear_groan' });
      audio.startLoop('mint_plunge', 'ub_sp_mint_plunge_wind_', { gain: 0.28, rate: 0.85, fadeIn: 0.30, followSlow: true });
      this.audioModT = t;
      cue('ropeSnap', 0.90);
      shake(0.48 * TUNE.shake);
    }
    if (t >= T_PLUNGE_START && t < T_IMPACT_START && t - this.audioModT >= 0.25) {
      this.audioModT = t;
      const pu = clamp01((t - T_PLUNGE_START) / (T_IMPACT_START - T_PLUNGE_START));
      audio.modLoop('mint_plunge', { gain: 0.28 + pu * 0.62, rate: 0.85 + pu * 0.34, ramp: 0.22 });
      audio.modLoop('mint_fire', { gain: 0.18 + pu * 0.28, rate: 0.95 + pu * 0.14, ramp: 0.22 });
    }
    if (t >= T_IMPACT_START && !(this.hazardSlamMask & 8)) {
      this.hazardSlamMask |= 8;
      // Platform slams onto molten copper lake! (NO white flash!)
      audio.stopLoop('mint_plunge', 0.06);
      audio.playSetpiece('ub_sp_mint_lake_slam_', { gain: 1.05, note: 'pit_lake_splashdown' });
      fxSparks(V3(0, 0.45, Z), 0xffa828, 38, 9.2, { life: 0.56 });
      fxRing(V3(0, 0.12, Z), 0xff7814, 9.0, { life: 0.54, width: 0.34, fill: 0.10 });
      this.copperFx?.spawnColumn(-9.5, Z - 6.5, { baseY: -1.5, maxH: 3.8, radius: 0.78, riseDur: 0.48, holdDur: 0.38, slumpDur: 0.72 });
      this.copperFx?.spawnColumn( 9.5, Z - 6.5, { baseY: -1.5, maxH: 3.8, radius: 0.78, riseDur: 0.48, holdDur: 0.38, slumpDur: 0.72 });
      shake(0.55 * TUNE.shake);
    }
    if (t >= 12.80 && !(this.hazardSlamMask & 16)) {
      this.hazardSlamMask |= 16;
      // Giant bronze colossus head crashes into molten lake behind the warriors -> twin flanking copper plumes framing the sunken head cleanly!
      audio.playSetpiece('ub_sp_mint_head_splash_', { gain: 1.02, note: 'colossus_head_lake_crash' });
      fxSparks(V3(4.2, 1.4, Z - 9.8), 0xffb838, 42, 10.5, { life: 0.65 });
      this.copperFx?.spawnColumn(1.4, Z - 9.8, { baseY: -1.5, maxH: 2.8, radius: 0.64, riseDur: 0.40, holdDur: 0.35, slumpDur: 0.75 });
      this.copperFx?.spawnColumn(7.0, Z - 9.8, { baseY: -1.5, maxH: 2.8, radius: 0.64, riseDur: 0.40, holdDur: 0.35, slumpDur: 0.75 });
      shake(0.45 * TUNE.shake);
    }
    if (t >= T_FREEZE_START && !(this.hazardSlamMask & 32)) {
      this.hazardSlamMask |= 32;
      audio.modLoop('mint_fire', { gain: 0.22, rate: 0.92, ramp: 0.25 });
    }

    // Continuous buoyant molten embers (surge rapidly upward from below right from frame 1 of the 9..12s plunge!)
    this.emberAcc += dt;
    const inPlunge = t >= T_PLUNGE_START && t < T_IMPACT_START;
    if (this.emberAcc >= (inPlunge ? 0.028 : 0.09) && dt > 0.0005) {
      this.emberAcc = 0;
      const h = this.camHeroAnchor;
      fxEmbers(
        V3(h.x + (Math.random() - 0.5) * 13.0, h.y + (inPlunge ? -2.2 : 0.4) + Math.random() * 2.2, h.z + (Math.random() - 0.5) * 12.0),
        0xffb42c,
        inPlunge ? 10 : 3,
        { r: inPlunge ? 3.2 : 1.4, up: inPlunge ? 16.5 : 2.2, life: inPlunge ? 0.80 : 0.9 },
      );
    }

    // Dynamic batches: falling molten slag chunks (Act 2) & whipping red-hot snapped chain + upward pit streaks (Act 3)
    this.chaseHazardBatch.reset();
    this.fieryChainBatch.reset();
    let hasHazards = false;
    let hasChains = false;

    if (t >= T_FREE_START && t < T_PLUNGE_START) {
      for (const ev of SLAG_EVENTS) {
        if (t >= ev.tWarn && t <= ev.tHit + 0.35) {
          hasHazards = true;
          const f = clamp01((t - ev.tWarn) / (ev.tHit - ev.tWarn));
          // Heavy viscous dark-crust molten copper glob (dark cooled slag shell + glowing molten underside seam + trailing heavy droplet!)
          const sy = lerp(PLAT_START_Y + 5.2, PLAT_START_Y + 0.36, f * f);
          // Dark cooled crust shell wrapping molten core
          this.chaseHazardBatch.pushTilted(ev.lx, sy + 0.08, Z + ev.lz, 0.44, 0.28, 0.44, f * 1.4, f * 0.9, 0.15, 0x241410, 0x1a0f0c, 0x7c2a0c);
          // Bright viscous molten copper belly bulging beneath the crust
          this.chaseHazardBatch.pushTilted(ev.lx, sy - 0.14, Z + ev.lz, 0.36, 0.22, 0.36, -f * 1.2, f * 0.7, 0.1, 0xe0520c, 0xffaa28, 0x9c2e0a);
          // Trailing heavy viscous droplet stretched behind as it falls
          if (f < 0.92) {
            this.chaseHazardBatch.pushTilted(ev.lx + 0.18, sy + 0.56, Z + ev.lz - 0.14, 0.20, 0.28, 0.20, f * 2.0, -f * 1.2, 0.2, 0x381910, 0xd84e0c, 0x1c0e0a);
          }
        }
      }
    }

    if (t >= T_PLUNGE_START && t < T_IMPACT_START) {
      buildPlatformMatrix(plat, _tmpMPlat, _tmpQPlat);
      // 1) THICK FORGED-IRON RED-HOT WHIPPING CHAIN (9.75..11.20s):
      //    Each link is a real hollow square forged-iron chain ring (4 thick bars), interlocking cleanly along a sweeping arc,
      //    and shattering link-by-link flying outward when slashed by Liu Bai!
      if (t >= 9.75 && t < 11.20) {
        hasChains = true;
        const wu = clamp01((t - 9.75) / 1.25);
        const broken = this.chainMashCleaved >= 3;
        const cutAge = broken ? Math.max(0, t - 10.58) : 0;
        const segs = 18;
        const pushSquareLink = (
          cx: number, cy: number, cz: number,
          tx: number, ty: number, tz: number,
          horiz: boolean, ironCol: number, hotCol: number,
        ) => {
          const tl = Math.hypot(tx, ty, tz) || 1;
          const ax = tx / tl, ay = ty / tl, az = tz / tl;
          // Perpendicular ring width vector (alternating horizontal vs vertical links!)
          let bx = horiz ? -az : 0;
          let by = horiz ? 0 : 1;
          let bz = horiz ? ax : 0;
          const bl = Math.hypot(bx, by, bz) || 1;
          bx /= bl; by /= bl; bz /= bl;
          const halfLen = 0.27;
          const halfWid = 0.21;
          const barR = 0.044;
          // Two parallel dark-forged iron side rails along chain tangent (clear hollow center!)
          for (const sgn of [-1, 1]) {
            this.fieryChainBatch.push(
              cx + bx * halfWid * sgn, cy + by * halfWid * sgn, cz + bz * halfWid * sgn,
              Math.abs(ax) * halfLen + barR, Math.abs(ay) * halfLen + barR, Math.abs(az) * halfLen + barR,
              ironCol,
            );
          }
          // Two glowing red-hot forged end bars closing the square ring!
          for (const sgn of [-1, 1]) {
            this.fieryChainBatch.push(
              cx + ax * halfLen * sgn, cy + ay * halfLen * sgn, cz + az * halfLen * sgn,
              Math.abs(bx) * halfWid + barR, Math.abs(by) * halfWid + barR, Math.abs(bz) * halfWid + barR,
              hotCol,
            );
          }
        };
        const pts: THREE.Vector3[] = [];
        for (let k = 0; k < segs; k++) {
          const s = k / (segs - 1);
          const whipWave = Math.sin(s * Math.PI * 1.65 - wu * 7.2) * 0.42;
          const lx = lerp(-5.8, 1.4, s);
          const ly = 0.85 + Math.pow(1 - s, 1.75) * 3.1 + whipWave;
          const lz = lerp(-3.6, -0.15, s) + Math.sin(wu * Math.PI) * (0.68 - Math.abs(s - 0.52) * 1.1);
          const wp = V3(lx, ly, lz).applyMatrix4(_tmpMPlat);
          if (broken && cutAge > 0.001) {
            // Individual square links fly apart explosively from the cut center (k ≈ 9)!
            const distFromCut = Math.abs(k - 9);
            const sideSign = k < 9 ? -1 : 1;
            const spread = Math.max(0.25, 1.0 - distFromCut * 0.08);
            const seed = (k * 37) % 11 - 5;
            wp.x += sideSign * cutAge * (4.2 + distFromCut * 0.35) * spread;
            wp.y += cutAge * (3.8 + seed * 0.45) * spread + cutAge * cutAge * 2.6;
            wp.z += (seed * 0.55) * cutAge * spread;
          }
          pts.push(wp);
        }
        for (let k = 0; k < segs; k++) {
          const p0 = pts[Math.max(0, k - 1)];
          const p1 = pts[Math.min(segs - 1, k + 1)];
          const horiz = (k & 1) === 0;
          const isHot = k >= 5 && k <= 14;
          const ironCol = isHot ? 0x5c2212 : 0x2c2426;
          const hotCol = isHot ? 0xf26414 : 0x9c3210;
          pushSquareLink(pts[k].x, pts[k].y, pts[k].z, p1.x - p0.x, p1.y - p0.y, p1.z - p0.z, horiz, ironCol, hotCol);
        }
      }
      // 2) Dense upward-surging fiery sparks & fine glowing ember trails from below right from t=9.0s (crisp embers, NO thick neon rods!)
      hasChains = true;
      const cp = worldCamera.position;
      for (let k = 0; k < 110; k++) {
        const ang = k * 2.39996;
        const rad = 4.8 + (k % 7) * 2.0;
        const spd = 4.8 + (k % 5) * 1.4;
        const frac = ((t * spd + k * 0.137) % 1.0);
        const wobbleX = Math.sin(t * 7.5 + k * 1.9) * 0.24;
        const sx = Math.cos(ang) * rad + wobbleX;
        const sy = plat.y - 8.5 + frac * 22.0;
        const sz = Z + Math.sin(ang) * rad;
        if (Math.hypot(sx - cp.x, sy - cp.y, sz - cp.z) < 3.4) continue;
        const isFleck = (k % 3) !== 0;
        const halfW = isFleck ? (0.042 + (k % 2) * 0.024) : 0.030;
        const halfH = isFleck ? (0.12 + (k % 4) * 0.07) : (0.48 + (k % 3) * 0.24);
        const col = (k % 5 === 0) ? 0xfff0a0 : (k % 3 === 0) ? 0xffb832 : (k & 1) ? 0xff7e18 : 0xe4460a;
        this.fieryChainBatch.push(sx, sy, sz, halfW, halfH, halfW, col);
      }
      // 3) Small broken stone & chain debris shooting UPWARD past the plunging platform (outside ±7.5m -> NEVER blocks hero or camera!)
      hasHazards = true;
      for (let k = 0; k < 12; k++) {
        const ang = k * 0.56 + 0.25;
        const rad = 8.4 + (k % 3) * 1.8;
        const frac = ((t * 3.1 + k * 0.21) % 1.0);
        const rx = Math.cos(ang) * rad;
        const ry = plat.y - 5.5 + frac * 18.0;
        const rz = Z + Math.sin(ang) * rad;
        if (Math.hypot(rx - cp.x, ry - cp.y, rz - cp.z) < 4.2) continue;
        this.chaseHazardBatch.pushTilted(rx, ry, rz, 0.44, 0.34, 0.44, t * 4.5 + k, t * 3.2, k, 0x382820, 0xff7e20, 0x1a1412);
      }
    }

    this.chaseHazardBatch.commit();
    this.chaseHazardBatch.mesh.visible = hasHazards;
    this.fieryChainBatch.commit();
    this.fieryChainBatch.mesh.visible = hasChains;

    // Dynamic warm clash key light + Plunge furnace-vent pass illumination (lights up Liu Bai & Yan Hu each time a vent rushes past!)
    if (inPlunge) {
      let ventPulse = 0;
      for (let i = 0; i < PIT_MOUTH_YS.length; i++) {
        const d = plat.y - PIT_MOUTH_YS[i];
        const p = Math.exp(-(d * d) / 1.45);
        if (p > ventPulse) ventPulse = p;
      }
      const h = this.camHeroAnchor;
      this.clashLight.color.setHex(0xff8c22);
      this.clashLight.position.set(h.x - 1.8, h.y + 1.8, h.z - 2.4);
      this.clashLight.intensity = 1.6 + ventPulse * 11.5;
    } else if (this.clashLightFlash > 0.02 || (t >= T_CLASH_START && t < T_FREEZE_END)) {
      const h = this.camHeroAnchor;
      this.clashLight.color.setHex(0xffd268);
      this.clashLight.position.set(h.x + 1.0, h.y + 1.5, h.z + 0.3);
      const baseHold = t >= T_CLASH_START && t < T_FREEZE_END ? 3.5 : 0.0;
      this.clashLight.intensity = baseHold + this.clashLightFlash * 9.5;
    } else {
      this.clashLight.intensity = 0;
    }
  }

  /** 4-Stage Color Grading Arc (Opening cool night+distant fire -> Free lower copper orange -> Plunge bright below/black above -> Pit bottom molten orange & dark walls + pit-mouth sky). */
  private resolveShiftStage(t: number): { stage: MintDramaStage; progress: number; flash?: number } {
    if (t < T_FREE_START) return { stage: 'omen', progress: clamp01(t / T_FREE_START) * 0.55 };
    if (t < T_PLUNGE_START) return { stage: 'motion', progress: clamp01((t - T_FREE_START) / (T_PLUNGE_START - T_FREE_START)) * 0.62 };
    if (t < T_IMPACT_START) return { stage: 'motion', progress: 0.62 + clamp01((t - T_PLUNGE_START) / (T_IMPACT_START - T_PLUNGE_START)) * 0.38 };
    if (t < T_FREEZE_START) {
      const p = clamp01((t - T_IMPACT_START) / (T_FREEZE_START - T_IMPACT_START));
      const flash = Math.exp(-Math.pow((t - 14.12) / 0.20, 2)) * 0.62;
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
      ba.root.rotation.set(0, yaw, 0);
    }
  }

  private parkMinionsSafely() {
    const ms = this.host.minions?.();
    if (!ms?.length) return;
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
    const Z = P2_MINT_OFFSET_Z;
    const shotId = this.resolveShotId(t);
    if (shotId !== this.lastShotId) {
      this.lastShotId = shotId;
      this.pendingCameraCut = true;
    }
    const rawSlow = this.qte?.hudState()?.targetBtn != null && !this.freePhaseActive ? 1 : 0;
    this.slowCamK += (rawSlow - this.slowCamK) * Math.min(1, Math.max(0.016, dt) * 6.0);

    // Compute exact platform pose (y, pitch, roll, tiltDeg)
    const joltDip = this.catwalkJoltT > 0 ? -Math.sin((this.catwalkJoltT / 0.42) * Math.PI * 2.0) * (this.catwalkJoltT / 0.42) * 0.35 : 0;
    const plat = evalPlatformPose(t, joltDip);
    this.curPlatPose = plat;
    buildPlatformMatrix(plat, _tmpMPlat, _tmpQPlat);

    this.applyPitWorldState(t, plat);
    this.choreo.stepTimers(dt);

    // Hide minions cleanly during setpiece
    const ms = this.host.minions?.();
    if (ms?.length) {
      for (const m of ms) m.a.root.visible = false;
    }

    // Dispose any Act-2 tele.ts warnings immediately once outside Act 2
    if (t < T_FREE_START || t >= T_PLUNGE_START) {
      this.clearAllTeles();
    }

    // 1) Compute Hero & Boss states across all 5 acts!
    let hs: MintHeroPoseState;
    let bp: { x: number; y: number; z: number; yaw: number; mode: 'smash' | 'pursuit' | 'deck_anchor' | 'plunge' | 'clash' | 'kneel_disarmed' | 'standoff'; u: number; airborne: boolean; disarmed?: boolean };
    let glueToPlatform = false;

    if (t < T_FREE_START) {
      // Act 1A & 1B (0.00..3.80s) on top of the 35m suspended casting platform
      const hr = evalAct1HeroLocal(t);
      hs = {
        x: hr.lx, y: plat.y, z: Z + hr.lz, yaw: hr.yaw, speed: hr.speed, dist: hr.dist,
        curv: 0, airborne: false, mode: hr.mode, modeU: hr.modeU,
        weaveSign: hr.weaveSign, weaveAmt: hr.weaveAmt, clashPush: 0,
      };
      const br = evalAct1BossLocal(t);
      bp = { x: br.lx, y: plat.y, z: Z + br.lz, yaw: br.yaw, mode: br.mode, u: br.u, airborne: false, disarmed: false };
      this.freeLocalPos.set(-1.8, 1.0);
      this.freeBossLocal.set(1.95, -1.25);
      this.act2CamX = -1.8;
      this.act2CamZ = Z + 1.0;
    } else if (t < T_PLUNGE_START) {
      // Act 2 (3.80..9.00s): True Free Control + Active Chasing Yan Hu + tele.ts warnings!
      if (this.frozenShiftT == null) {
        this.stepFreeControlDeck(dt, t, qteInput);
      }
      const kCam = Math.min(1, Math.max(0.016, dt) * 6.5);
      this.act2CamX += (this.freeLocalPos.x - this.act2CamX) * kCam;
      this.act2CamZ += ((Z + this.freeLocalPos.y) - this.act2CamZ) * kCam;
      hs = {
        x: this.freeLocalPos.x, y: plat.y, z: Z + this.freeLocalPos.y,
        yaw: this.freeYaw, speed: this.freeSpeed, dist: this.freeDist,
        curv: 0, airborne: false, mode: 'free', modeU: 0, weaveSign: 0, weaveAmt: 0, clashPush: 0,
      };
      const bossMode = this.freeBossState === 'chase' ? 'pursuit' : 'smash';
      const bossU = this.freeBossState === 'chase' ? (this.freeBossDist * 0.45) % 1.0
        : this.freeBossState === 'windup' ? clamp01(this.freeBossTimer / 0.56) * 0.42
        : this.freeBossState === 'swing' ? 0.42 + clamp01(this.freeBossTimer / 0.22) * 0.42
        : 0.84 + clamp01(this.freeBossTimer / 0.22) * 0.16;
      bp = {
        x: this.freeBossLocal.x, y: plat.y, z: Z + this.freeBossLocal.y,
        yaw: this.freeBossYaw, mode: bossMode, u: bossU, airborne: false, disarmed: false,
      };
      this.freeExitLocal.copy(this.freeLocalPos);
      this.freeExitCaptured = false;
    } else if (t < T_IMPACT_START) {
      // Act 3 (9.00..12.00s): Both chains snap, platform tilts 20° SE & drops 35m -> 0m!
      // BOTH warriors' boots are 100% glued to the tilted deck surface (ZERO floating!)
      if (!this.freePenaltyApplied) {
        this.freePenaltyApplied = true;
        const unbroken = (this.lockHp[0] > 0 ? 1 : 0) + (this.lockHp[1] > 0 ? 1 : 0);
        if (unbroken > 0) {
          this.host.onQteMissDamage?.(6);
          this.choreo.triggerMissHurt(V3(this.freeExitLocal.x, plat.y, Z + this.freeExitLocal.y));
        }
      }
      if (!this.freeExitCaptured) {
        this.freeExitCaptured = true;
        this.freeExitLocal.copy(this.freeLocalPos);
      }
      glueToPlatform = true;
      const settle = smooth(clamp01((t - T_PLUNGE_START) / 0.42));
      const hLx = lerp(this.freeExitLocal.x, -1.45, settle);
      const hLz = lerp(this.freeExitLocal.y, -0.15, settle);
      const bLx = lerp(this.freeBossLocal.x,  1.65, settle);
      const bLz = lerp(this.freeBossLocal.y, -1.95, settle);
      const hWorld = V3(hLx, 0, hLz).applyMatrix4(_tmpMPlat);
      const bWorld = V3(bLx, 0, bLz).applyMatrix4(_tmpMPlat);
      hs = {
        x: hWorld.x, y: hWorld.y, z: hWorld.z, yaw: 0.85,
        speed: 0, dist: this.freeDist, curv: 0, airborne: false,
        mode: 'deck_brace', modeU: clamp01((t - T_PLUNGE_START) / 3.0),
        weaveSign: 0, weaveAmt: 0, clashPush: 0,
      };
      bp = {
        x: bWorld.x, y: bWorld.y, z: bWorld.z, yaw: -0.95,
        mode: 'deck_anchor', u: clamp01((t - T_PLUNGE_START) / 3.0),
        airborne: false, disarmed: false,
      };
    } else {
      // Act 4 & 5 (12.00..15.80s): Lake splashdown, colossus head drop, J×5 blade clash, disarmed freeze!
      const targetPush = this.clashMashCount / 5;
      this.clashPushSmooth += (targetPush - this.clashPushSmooth) * Math.min(1, dt * 10);
      const autoFinishPush = t >= T_CLASH_START ? smooth(clamp01((t - 13.85) / 0.45)) : 0;
      const push = Math.max(this.clashPushSmooth, autoFinishPush);
      hs = evalAct4And5Hero(t, push);
      bp = evalAct4And5Boss(t, push);
    }

    this.lastHeroState = hs;
    this.camHeroAnchor.set(hs.x, hs.y, hs.z);

    followShadow(hs.x, hs.z);
    lightFocus.set(hs.x, hs.y, hs.z);
    this.mintSky.worldOffset.set(hs.x * 0.15, hs.y * 0.25, hs.z);

    // Apply Hero Pose + exact tilted-platform orientation when plunging!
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
      ha.root.rotation.set(0, hs.yaw, 0);
      this.choreo.applyHeroPose(ha, hs, t, this.shiftDur, this.frozenShiftT !== null);
      if (glueToPlatform) {
        _tmpQYaw.setFromAxisAngle(UP_AXIS, ha.yaw);
        ha.root.quaternion.copy(_tmpQPlat).multiply(_tmpQYaw);
      } else {
        ha.root.rotation.set(0, ha.yaw, 0);
      }
    }

    // Apply Boss Pose + disarmed empty-handed visibility + tilted-platform orientation!
    this.placeBossAt(bp.x, bp.y, bp.z, bp.yaw);
    const ba = this.host.bossActor?.();
    if (ba) {
      this.choreo.applyBossPose(ba, bp, t, this.shiftDur, this.frozenShiftT !== null);
      if (ba.bones.weapon) ba.bones.weapon.visible = !bp.disarmed;
      if (glueToPlatform) {
        _tmpQYaw.setFromAxisAngle(UP_AXIS, ba.yaw);
        ba.root.quaternion.copy(_tmpQPlat).multiply(_tmpQYaw);
      } else {
        ba.root.rotation.set(0, ba.yaw, 0);
      }
    }

    // Update dynamic sparks, slag chunks, whipping chain, upward streaks, clash lighting
    this.updateDynamicHazards(t, dt, plat);

    // Sync burning Luoyang sky & atmosphere (preserve true character colors!)
    // At pit bottom (12.0s+), enable overhead Task-B volumetric fire-smoke sky & rim-spill smoke inside the pit mouth!
    const st = this.resolveShiftStage(t);
    setMintVistaCollapse(clamp01((t - 4.0) / 4.0));
    this.mintSky.cfg.pitMouthGlow = t >= T_IMPACT_START ? 1.0 : 0.0;
    this.syncAtmosphereStage(st.stage, st.progress, this.frozenShiftT != null ? 0 : Math.max(0.001, dt), {
      copperRise: clamp01(t / 13.0),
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
    this.clearAllTeles();
    this.restoreBossWeaponAndRot();
    audio.stopAllSetpiece(0.20);
    audio.setSetpieceSlowRate(1.0);
    audio.setSetpieceMusicGain(1.0, 0.60);
    bindSetpieceAudioClock(null);
    audio.startLoop('mint_fire', 'ub_sp_firesea_loop_', { gain: 0.11, rate: 0.90, fadeIn: 0.85, followSlow: false });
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
      // Deterministic snapshot placement when scrubbed directly into Act 2 free control!
      if (this.shiftT >= T_FREE_START && this.shiftT < T_PLUNGE_START) {
        const fu = clamp01((this.shiftT - T_FREE_START) / (T_PLUNGE_START - T_FREE_START));
        const lx = fu < 0.45 ? lerp(-1.8, -4.4, fu / 0.45) : lerp(-4.4, 4.4, (fu - 0.45) / 0.55);
        const lz = lerp(1.0, -0.2, fu);
        this.freeLocalPos.set(lx, lz);
        this.freeYaw = fu < 0.45 ? -1.4 : 1.4;
        this.freeBossLocal.set(lx + (fu < 0.45 ? 2.6 : -2.6), lz - 1.2);
        this.freeBossYaw = Math.atan2(lx - this.freeBossLocal.x, lz - this.freeBossLocal.y);
        this.act2CamX = lx;
        this.act2CamZ = P2_MINT_OFFSET_Z + lz;
      }
      this.cineShot.setTime(this.shiftT);
      if (this.shiftT >= T_FREEZE_START) this.qte?.hideOverlays();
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
      const wasZero = this.shiftT <= 0.0001;
      let simDt = dt;
      if (this.frozenShiftT != null) {
        this.shiftT = this.frozenShiftT;
        simDt = 0;
      } else if (this.qte?.active && qteInput) {
        if (this.freePhaseActive) {
          if (qteInput.skipHeld && this.shiftT > 0.45) {
            this.skipShift();
            return;
          }
          audio.setSetpieceSlowRate(1.0);
          simDt = dt;
        } else {
          const step = this.qte.step(realDt, this.shiftT, qteInput);
          if (step.skipped) {
            this.skipShift();
            return;
          }
          simDt = step.simDt;
          audio.setSetpieceSlowRate(dt > 1e-4 ? Math.max(0.5, Math.min(1.0, simDt / dt)) : 1.0);
        }
        this.shiftT += simDt;
      } else {
        if (qteInput?.skipHeld && this.shiftT > 0.45) {
          this.skipShift();
          return;
        }
        audio.setSetpieceSlowRate(1.0);
        this.shiftT += simDt;
      }
      if (wasZero && this.shiftT > 0) syncSetpieceAudioEpoch(this.shiftT);

      this.host.setHeroInv(35);
      this.cineShot.setTime(this.shiftT);
      this.updateShiftVisuals(this.shiftT, simDt, qteInput);

      if (this.frozenShiftT == null && this.shiftT >= this.shiftDur) {
        if (this.qte?.active) this.qte.finish(false);
        this.cineShot.stop();
        CINE_LENS.reset();
        GRADE.flash = 0;
        slashArc.clear();
        this.clearAllTeles();
        this.restoreBossWeaponAndRot();
        audio.stopAllSetpiece(0.20);
        audio.setSetpieceSlowRate(1.0);
        audio.setSetpieceMusicGain(1.0, 0.85);
        bindSetpieceAudioClock(null);
        audio.startLoop('mint_fire', 'ub_sp_firesea_loop_', { gain: 0.11, rate: 0.90, fadeIn: 0.90, followSlow: false });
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
        const bob = Math.sin(this.chaseWorld.moltenLakeMat.uniforms.uTime.value * 0.85) * 0.05;
        this.chaseWorld.moltenCrustGroup.position.set(0, LAKE_BASE_Y + bob, 0);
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
        const vib = (ct >= T_PLUNGE_START && ct < T_IMPACT_START) ? 0.044
          : (ct >= T_CLASH_START && ct < T_FREEZE_START) ? 0.020 + this.clashLightFlash * 0.015
          : (this.catwalkJoltT > 0 ? (this.catwalkJoltT / 0.42) * 0.055 : 0);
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
    if (ha) {
      ha.root.updateMatrixWorld(true);
      const hb = ha.bones.hat ?? ha.bones.head;
      if (hb) { const p = new THREE.Vector3(); hb.getWorldPosition(p); heroHeadTopY = +(p.y + (ha.bones.hat ? 0.22 : 0.28)).toFixed(3); }
      if (ha.bones.footL) { const p = new THREE.Vector3(); ha.bones.footL.getWorldPosition(p); footLWorld = [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)]; }
      if (ha.bones.footR) { const p = new THREE.Vector3(); ha.bones.footR.getWorldPosition(p); footRWorld = [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)]; }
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
      freeBossState: this.freeBossState,
      chainMashCleaved: this.chainMashCleaved,
      clashMashCount: this.clashMashCount,
      platformY: +this.curPlatPose.y.toFixed(2),
      platformTiltDeg: +this.curPlatPose.tiltDeg.toFixed(1),
      platformPitchDeg: +(this.curPlatPose.pitch * 180 / Math.PI).toFixed(1),
      platformRollDeg: +(this.curPlatPose.roll * 180 / Math.PI).toFixed(1),
      camPos: [+worldCamera.position.x.toFixed(2), +worldCamera.position.y.toFixed(2), +worldCamera.position.z.toFixed(2)],
      heroPos: [+this.lastHeroState.x.toFixed(3), +this.lastHeroState.y.toFixed(3), +this.lastHeroState.z.toFixed(3)],
      heroSpeed: +this.lastHeroState.speed.toFixed(2),
      heroDist: +this.lastHeroState.dist.toFixed(2),
      footLWorld,
      footRWorld,
      heroHeadTopY,
      heroFootMinY,
      skyStage: this.mintSky.cfg.stage,
      skyStageProgress: +this.mintSky.cfg.stageProgress.toFixed(2),
      grade: this.mintSky.getMintGrade().map(v => +v.toFixed(2)),
      heroScreenPct: heroBox?.pct ?? 0,
      heroHeadPct: heroBox?.headPct ?? 0,
      heroHeadPctX: heroBox?.headPctX ?? 0,
      heroHeadMinEdgePct: heroBox?.headMinEdgePct ?? -1,
      heroInView: heroBox?.inView ?? false,
      bossScreenPct: bossBox?.pct ?? 0,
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
    this.cineShot.stop();
    CINE_LENS.reset();
    GRADE.flash = 0;
    slashArc.clear();
    this.clearAllTeles();
    this.restoreBossWeaponAndRot();
    audio.stopAllSetpiece(0.20);
    audio.setSetpieceSlowRate(1.0);
    audio.setSetpieceMusicGain(1.0, 0.35);
    bindSetpieceAudioClock(null);
    audio.releasePrefix('ub_sp_mint_');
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
