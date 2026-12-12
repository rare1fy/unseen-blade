// Task 5 #2 · 洛阳铸钱场（阎虎 · ly_boss / mint）全高台实战变形与青铜巨首破甲系统：
//   - 全程留在 9 米高、俯瞰三层燃烧洛阳的铸钱高台打（彻底拆除旧 15.8s 提示链 QTE 与 z=+138 切场坑底）；
//   - 一阶段（100→66%）：宽阔完整铸钱高台。北沿残炉斜坡架着青铜巨首，由两根冷铁锁链拴在北台双铁桩上；阎虎重劈震地时铁链微响泛出声纹（埋伏笔）；
//   - 转阶段（66%，3.2s 只看不按、零切场、主角与阎虎均在画中）：阎虎重踏高台，西北高炉喷焰，北排首批石板当面裂沉入熔铜，两根铁链烤红绷紧，镜头滑回战斗；
//   - 二阶段（66% → 破甲，核心高光全在自由战斗中）：
//       1) 脚下越打越小：剩余 3 批可塌石板按节拍逐批提前 2.2s 亮起锐利橙红裂纹预警 + 声纹，随后物理倾倒沉入熔铜，实时更新 FloorGrid 与寻路（留四岛两窄石梁，永不锁死）；
//       2) 引斧断链、巨首破甲：把穿着灼热重甲的阎虎引到两处烤红铁桩旁，诱他挥「开山劈」或「冲阵」亲手斩断两根铁链（断一根时巨首歪斜松动给强反馈；断第二根时地面拉出橙金滚道预警，0.55s 后青铜巨首轰隆滚过中场，迎面撞碎阎虎重甲、漫天飞甲片 + 3.5s 硬直！）；
//   - 三阶段（破甲后 → 0%）：巨首半陷中场熔铜海成新掩体，两人在残岛窄梁间展开赤膊狂暴单挑。
import * as THREE from 'three';
import { V3, camera as worldCamera } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { MAP_CELL } from '../asm/roomMaps';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import type { Rect } from '../asm/types';
import type { BattleActor } from '../bestiary/battle';
import type { Blocks } from './blocks';
import type { Solids, Solid } from './solids';
import type { UiLayer } from '../ui3d/layer';
import type { SetpieceQteHudState, SetpieceQteInputSnap, SetpieceQteMode } from './setpieceQte';
import { DriftingBrickBatch, VoxelBoxBatch } from './elementFx';
import { MintSkySystem, type MintDramaStage } from '../look/mintSky';
import { setVolumetricSky } from '../look/volumetricClouds';
import { updateMintVistaAtmos } from '../asm/luoyang/mint_vista';
import { fxChips, fxEmbers, fxFlare, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { shake, hitstop } from '../engine/clock';
import { cue } from '../../audio/cues';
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
  cut0:   0x622408,
  cut1:   0xc84e0a,
  cut2:   0xf47a10,
  cut3:   0xffca34,
};

export const MINT_BODY_POS = new THREE.Vector3(-0.8, 0, -14.8);
export const MINT_HEAD_PERCH = new THREE.Vector3(4.85, 2.05, -14.2);
export const MINT_HEAD_SUNK_POS = new THREE.Vector3(1.55, 0.48, -1.55);
export const MINT_CHAIN_BOLLARDS: ReadonlyArray<readonly [number, number]> = [
  [1.65, -10.45], // Left (West) mooring bollard on north solid deck
  [7.85, -10.45], // Right (East) mooring bollard on north solid deck
];

const SHIFT_DUR = 3.20;
const TELEGRAPH_DUR = 2.20;
const SINK_DUR = 0.80;
const BATCH_INTERVALS = [0, 10.5, 13.0, 13.5] as const; // Batch 0 at shift; Batches 1..3 progressively during Phase 2!
const ROLL_WARN_DUR = 0.58;
const ROLL_TRAVEL_DUR = 1.18;
const CHAIN_CUT_RADIUS = 2.55;
const HEAD_BOSS_HIT_RADIUS = 3.25;
const HEAD_HERO_HIT_RADIUS = 1.70;

export type SlabBatchState = 'intact' | 'telegraph' | 'sinking' | 'sunk';
export type ChainState = 'cool' | 'hot' | 'snapped';
export type HeadRollState = 'perched' | 'tilted' | 'telegraph' | 'rolling' | 'sunk';

export interface MintCam {
  base: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

export interface MintHost {
  root: THREE.Object3D;
  sp: ShapePlan;
  grid: FloorGrid;
  solids: Solids;
  blocks: Blocks;
  refreshNav: () => void;
  heroPos: () => THREE.Vector3;
  heroY?: () => number;
  heroDodging?: () => boolean;
  heroActor?: () => BattleActor | null;
  setHeroScriptPose?: (fn: (() => void) | null) => void;
  resetHeroMotion?: () => void;
  placeHeroSafe: (x: number, z: number) => void;
  bossPos: () => THREE.Vector3 | null;
  bossActor?: () => BattleActor | null;
  placeBossSafe?: (x: number, z: number) => void;
  minions?: () => Array<{ id: number; a: BattleActor; pos: THREE.Vector3 }>;
  setHeroInv: (s: number) => void;
  hurtHero?: (dmg: number, from: THREE.Vector3) => void;
  perfectDodge?: (from: THREE.Vector3) => void;
  flareCopper?: (strength?: number) => void;
  setCopperState?: (rise: number, crack: number) => void;
  onChainBroken?: (brokenCount: 1 | 2, bollardPos: THREE.Vector3) => void;
  onBronzeHeadHitBoss?: (impactPos: THREE.Vector3) => void;
  uiLayer?: UiLayer;
  onVibrate?: (level: 'light' | 'medium' | 'heavy') => void;
  onShiftStart?: () => void;
  onShiftEnd?: () => void;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function finishVox(w: VoxWorld, glowStrength = 1.4, castShadow = true): THREE.Group {
  const g = new THREE.Group();
  for (const m of w.build({ glow: glowStrength })) {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

function disposeObjTree(o: THREE.Object3D | null | undefined) {
  if (!o) return;
  o.traverse(n => {
    if (n instanceof THREE.Mesh) {
      n.geometry?.dispose();
      const m = n.material;
      if (Array.isArray(m)) m.forEach(x => x.dispose());
      else m?.dispose();
    }
  });
  o.parent?.remove(o);
}

/** Phase-1 Lying Giant Bronze Colossus Torso & Arm on North Rim. */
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
  g.position.copy(MINT_BODY_POS);
  g.name = 'mintColossusBody';
  return g;
}

/** Phase-1 Giant Bronze Open Palm. */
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
  g.position.copy(MINT_BODY_POS);
  g.name = 'mintColossusPalm';
  return g;
}

/** Sculpted Han Bronze Warrior Head (perched on cradle -> rolls across arena -> half-submerged in center molten copper!). */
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
  pivot.position.copy(MINT_HEAD_PERCH);
  pivot.rotation.set(-0.24, -0.32, 0.14);
  pivot.scale.setScalar(1.12);
  return pivot;
}

/** Stepped dark-brick smelter cradle ramp at north-east holding the Giant Bronze Head tilted toward the courtyard! */
function buildSmelterCradle(): THREE.Group {
  const w = new VoxWorld(0.14, true);
  const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number, g = 0) =>
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), c, g);
  B(-16, 0, -14, 16, 4, 10, 0x262930);
  B(-14, 5, -14, 14, 9, 4, 0x333742);
  B(-12, 10, -14, 12, 13, -4, 0x2a2e38);
  // Heavy iron skid rails angling south onto the courtyard
  B(-9, 10, -12, -7, 11, 8, 0x525a66);
  B(7, 10, -12, 9, 11, 8, 0x525a66);
  // Subtle molten slag glow beneath the cradle
  B(-6, 0, 10, 6, 1, 13, 0xff7014, 1);
  B(-4, 1, 10, 4, 1, 12, 0xffc638, 1);
  const g = finishVox(w, 1.35, true);
  g.position.set(4.85, 0, -14.8);
  g.name = 'mintSmelterCradle';
  return g;
}

/** Heavy forged-iron mooring bollard with separate cool/hot top shackle highlight! */
function buildChainBollard(x: number, z: number): {
  group: THREE.Group;
  coolMesh: THREE.Group;
  hotMesh: THREE.Group;
  snappedMesh: THREE.Group;
  ringMesh: THREE.Mesh;
} {
  const makeBollard = (mode: ChainState): THREE.Group => {
    const w = new VoxWorld(0.085, true);
    const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number, g = 0) =>
      w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), c, g);
    B(-5, 0, -5, 5, 3, 5, 0x262930);
    if (mode === 'snapped') {
      // Cleaved iron stump with glowing hot cut lip
      B(-3, 4, -3, 3, 8, 3, 0x322828);
      B(-3, 8, -3, 3, 9, 3, 0xd85a14, 1);
    } else {
      const hot = mode === 'hot';
      B(-3, 4, -3, 3, 12, 3, hot ? 0x5c2412 : 0x3a404a);
      B(-4, 11, -4, 4, 13, 4, hot ? 0xff7a18 : 0x5d6774, hot ? 1 : 0);
      B(-2, 14, -2, 2, 16, 2, hot ? 0xffd248 : 0x7e8a98, hot ? 1 : 0);
    }
    return finishVox(w, 1.45, true);
  };

  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const coolMesh = makeBollard('cool');
  const hotMesh = makeBollard('hot');
  const snappedMesh = makeBollard('snapped');
  hotMesh.visible = false;
  snappedMesh.visible = false;

  // Ground telegraph ring around bollard when Phase-2 hot (invites player to bait Yan Hu's axe here!)
  const ringGeo = new THREE.RingGeometry(1.15, 1.42, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffb838, transparent: true, opacity: 0.0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.y = 0.07;
  ringMesh.visible = false;
  ringMesh.renderOrder = 6;
  ringMesh.userData.noBatch = true;

  group.add(coolMesh, hotMesh, snappedMesh, ringMesh);
  return { group, coolMesh, hotMesh, snappedMesh, ringMesh };
}

/** Build glowing molten waterline collar around the half-submerged Giant Bronze Head in Phase 3! */
function buildSubmergedCollar(): THREE.Group {
  const w = new VoxWorld(0.12, true);
  for (let i = -15; i <= 15; i++) {
    for (let j = -15; j <= 15; j++) {
      const d = Math.hypot(i, j);
      if (d >= 11 && d <= 15) {
        w.set(i, 0, j, d < 13 ? 0xffc63c : 0xff6a14, 1);
      }
    }
  }
  const g = finishVox(w, 1.55, false);
  g.visible = false;
  return g;
}

interface SlabTile {
  cx: number;
  cz: number;
  rect: Rect;
  mesh: THREE.Mesh;
  seam: THREE.Mesh;
  tiltX: number;
  tiltZ: number;
  delay: number;
}

interface SlabBatch {
  id: 0 | 1 | 2 | 3;
  state: SlabBatchState;
  t: number;
  tiles: SlabTile[];
  group: THREE.Group;
}

function slabBatchOf(cz: number): 0 | 1 | 2 | 3 {
  if (cz < -4.8) return 0; // North row 6 (sinks at 66% shift!)
  if (cz < -0.9) return 1; // North-mid rows 7..8
  if (cz < 4.9) return 2;  // South-mid rows 10..11
  return 3;                // South rim rows 12..13
}

interface FlyingArmorShard {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Vector3;
  spin: THREE.Vector3;
  size: [number, number, number];
  topC: number;
  sideC: number;
  life: number;
  maxLife: number;
}

/** Minimum distance from point (px, pz) to segment (ax, az) -> (bx, bz). */
function pointToSegDist2D(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = clamp01(((px - ax) * dx + (pz - az) * dz) / len2);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

export class MintSetpiece {
  private group = new THREE.Group();
  private torsoGroup: THREE.Group;
  private palmGroup: THREE.Group;
  private headGroup: THREE.Group;
  private cradleGroup: THREE.Group;
  private submergedCollar: THREE.Group;
  private cutLight: THREE.PointLight;
  private headLight: THREE.PointLight;

  private bollards: Array<ReturnType<typeof buildChainBollard>> = [];
  private bollardSolids: Solid[] = [];
  private chainStates: [ChainState, ChainState] = ['cool', 'cool'];
  private chainBatch: VoxelBoxBatch;
  private chainFlashT: [number, number] = [0, 0];

  private batches: SlabBatch[] = [];
  private slabTileGeo: THREE.BoxGeometry;
  private slabRimGeo: THREE.BoxGeometry;
  private slabMatA: THREE.MeshStandardMaterial;
  private slabMatB: THREE.MeshStandardMaterial;
  private slabCrackMat: THREE.MeshBasicMaterial;
  private nextBatchIdx = 1;
  private nextBatchCd: number = BATCH_INTERVALS[1];

  private rollWarnGroup: THREE.Group;
  private rollWarnFill: THREE.Mesh;
  private rollWarnEdges: THREE.Mesh[] = [];

  private shardBatch: DriftingBrickBatch;
  private shards: FlyingArmorShard[] = [];
  private plumeBatch: VoxelBoxBatch;
  private plumeT = 0;

  private headSolid: Solid;
  private extraSolids: Solid[] = [];

  // Phase-1 courtyard reveal camera (2.25s, skippable)
  introActive = false;
  introT = 0;
  private readonly introDur = 2.25;

  // 3.20s In-Place Phase Shift at 66% HP (ZERO QTE, ZERO teleport!)
  shiftActive = false;
  shifted = false;
  shiftT = 0;
  private shiftBatchTriggered = false;
  private shiftChainsHeated = false;
  private pendingCameraCut = false;

  // Giant Bronze Head roll state machine
  private headState: HeadRollState = 'perched';
  private headRollT = 0;
  private headStart = new THREE.Vector3();
  private headMid = new THREE.Vector3();
  private headEnd = new THREE.Vector3();
  private headHitBoss = false;
  private headHitHero = false;

  private timeAcc = 0;
  private emberAcc = 0;
  readonly mintSky: MintSkySystem;
  private hemiLight: THREE.HemisphereLight | null = null;
  private hemiOrigSky = new THREE.Color();
  private hemiOrigGround = new THREE.Color();
  private hemiOrigI = 1.5;
  private hemiBound = false;

  constructor(private host: MintHost, playIntro: boolean) {
    this.group.name = 'mintSetpiece';

    this.mintSky = new MintSkySystem();
    setVolumetricSky(this.mintSky);

    this.torsoGroup = buildTorsoAndHand();
    this.palmGroup = buildGiantPalm();
    this.headGroup = buildColossusHead();
    this.cradleGroup = buildSmelterCradle();
    this.submergedCollar = buildSubmergedCollar();

    this.cutLight = new THREE.PointLight(0xff8014, 4.4, 14, 1.45);
    this.cutLight.position.set(-3.7, 1.1, -13.6);
    this.headLight = new THREE.PointLight(0xff9628, 3.6, 16, 1.4);
    this.headLight.position.set(MINT_HEAD_PERCH.x, 3.2, MINT_HEAD_PERCH.z + 2.2);

    this.chainBatch = new VoxelBoxBatch(260, {
      name: 'mintAnchorChains',
      emissive: true,
      shade: false,
      toneMapped: false,
    });
    this.shardBatch = new DriftingBrickBatch(96, 'mintArmorShards');
    this.shardBatch.mesh.visible = false;
    this.plumeBatch = new VoxelBoxBatch(96, {
      name: 'mintFurnacePlume',
      emissive: true,
      shade: false,
      toneMapped: false,
    });
    this.plumeBatch.mesh.visible = false;

    // Roll lane warning visual (visible during 0.58s telegraph + active roll!)
    this.rollWarnGroup = new THREE.Group();
    const fillMat = new THREE.MeshBasicMaterial({
      color: 0xff8c1e, transparent: true, opacity: 0.34, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    });
    const edgeMat = new THREE.MeshBasicMaterial({
      color: 0xffdf68, transparent: true, opacity: 0.80, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    });
    this.rollWarnFill = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.0).rotateX(-Math.PI / 2), fillMat);
    const eL = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 1.0).rotateX(-Math.PI / 2), edgeMat);
    const eR = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 1.0).rotateX(-Math.PI / 2), edgeMat);
    eL.position.x = -1.7;
    eR.position.x = 1.7;
    this.rollWarnEdges = [eL, eR];
    this.rollWarnGroup.add(this.rollWarnFill, eL, eR);
    this.rollWarnGroup.visible = false;
    this.rollWarnGroup.renderOrder = 7;

    this.group.add(
      this.torsoGroup, this.palmGroup, this.cradleGroup, this.headGroup, this.submergedCollar,
      this.cutLight, this.headLight, this.chainBatch.mesh, this.shardBatch.mesh, this.plumeBatch.mesh,
      this.rollWarnGroup,
    );

    // 2 Forged-Iron Chain Mooring Bollards on North Solid Deck
    for (const [bx, bz] of MINT_CHAIN_BOLLARDS) {
      const b = buildChainBollard(bx, bz);
      this.bollards.push(b);
      this.group.add(b.group);
      this.bollardSolids.push(host.solids.add({
        kind: 'cover', shape: 'box', x: bx, z: bz, hx: 0.48, hz: 0.48, maxY: 1.35, baseY: 0, slam: false,
      }));
    }

    // 4 Progressive Batches of Collapsible Stone Slabs directly over mint's molten copper pit!
    this.slabTileGeo = new THREE.BoxGeometry(MAP_CELL - 0.12, 0.34, MAP_CELL - 0.12);
    this.slabRimGeo = new THREE.BoxGeometry(MAP_CELL + 0.01, 0.04, MAP_CELL + 0.01);
    this.slabMatA = new THREE.MeshStandardMaterial({ color: 0x414852, roughness: 0.88, metalness: 0.08 });
    this.slabMatB = new THREE.MeshStandardMaterial({ color: 0x39404a, roughness: 0.90, metalness: 0.08 });
    this.slabCrackMat = new THREE.MeshBasicMaterial({ color: 0xff8c1c, toneMapped: false });

    const coll = host.sp.fixed?.collapsible ?? [];
    for (let bi = 0 as 0 | 1 | 2 | 3; bi < 4; bi++) {
      const g = new THREE.Group();
      g.name = `mintSlabBatch_${bi}`;
      this.group.add(g);
      this.batches.push({ id: bi as 0 | 1 | 2 | 3, state: 'intact', t: 0, tiles: [], group: g });
    }
    let tileSeed = 1;
    for (const r of coll) {
      const nx = Math.max(1, Math.round((r.x1 - r.x0) / MAP_CELL));
      const nz = Math.max(1, Math.round((r.z1 - r.z0) / MAP_CELL));
      const dx = (r.x1 - r.x0) / nx, dz = (r.z1 - r.z0) / nz;
      for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
          const x0 = r.x0 + i * dx, x1 = x0 + dx, z0 = r.z0 + j * dz, z1 = z0 + dz;
          const cx = (x0 + x1) * 0.5, cz = (z0 + z1) * 0.5;
          const bi = slabBatchOf(cz);
          const mesh = new THREE.Mesh(this.slabTileGeo, ((i + j) & 1) ? this.slabMatA : this.slabMatB);
          // Flush intact scale hides molten copper seams in Phase 1; snaps to 1.0 on telegraph to reveal razor-sharp glowing cracks!
          mesh.scale.set(1.075, 1.0, 1.075);
          mesh.position.set(cx, -0.166, cz);
          mesh.receiveShadow = true;
          mesh.castShadow = false;
          mesh.userData.noBatch = true;
          const seam = new THREE.Mesh(this.slabRimGeo, this.slabCrackMat);
          seam.position.set(cx, -0.012, cz);
          seam.visible = false;
          seam.userData.noBatch = true;
          this.batches[bi].group.add(mesh, seam);
          tileSeed = (tileSeed * 1664525 + 1013904223) >>> 0;
          const s0 = (tileSeed & 255) / 255 - 0.5;
          const s1 = ((tileSeed >> 8) & 255) / 255 - 0.5;
          const s2 = ((tileSeed >> 16) & 255) / 255;
          this.batches[bi].tiles.push({
            cx, cz,
            rect: { x0, x1, z0, z1 },
            mesh, seam,
            tiltX: (s0 >= 0 ? 1 : -1) * (0.35 + Math.abs(s0) * 0.7),
            tiltZ: (s1 >= 0 ? 1 : -1) * (0.35 + Math.abs(s1) * 0.7),
            delay: s2 * 0.24,
          });
        }
      }
    }

    host.root.add(this.group);

    // North rim Colossus solids + initial Giant Bronze Head cover solid on cradle
    const sTorso = host.solids.add({ kind: 'cover', shape: 'box', x: -0.4, z: -14.8, hx: 3.6, hz: 1.55, maxY: 2.15, baseY: 0, slam: true });
    const sArm   = host.solids.add({ kind: 'cover', shape: 'box', x: -1.6, z: -12.4, hx: 2.3, hz: 0.65, maxY: 1.05, baseY: 0, slam: true });
    const sPalm  = host.solids.add({ kind: 'cover', shape: 'box', x: -6.1, z: -12.2, hx: 1.85, hz: 1.15, maxY: 0.60, baseY: 0, slam: true });
    this.extraSolids.push(sTorso, sArm, sPalm);
    this.headSolid = host.solids.add({ kind: 'cover', shape: 'box', x: MINT_HEAD_PERCH.x, z: MINT_HEAD_PERCH.z, hx: 1.45, hz: 1.45, maxY: 3.4, baseY: 0, slam: true });
    host.refreshNav();

    this.rebuildChains();
    host.setCopperState?.(0.12, 0.18);

    if (playIntro) {
      this.introActive = true;
      this.introT = 0;
    }
  }

  get active(): boolean { return this.introActive || this.shiftActive; }
  get locksInput(): boolean { return this.shiftActive; }
  get freePhaseActive(): boolean { return false; }

  // Kept as no-op shims for show.ts compatibility (Mint has ZERO QTE prompt chains!)
  setQteMode(_mode: SetpieceQteMode) {}
  qteHudState(): SetpieceQteHudState | null { return null; }
  renderQteOverlay(_anchors: Record<string, { x: number; y: number; size: number }>) {}
  freezeShiftAt(_t: number | null) {}
  demoElementStage(_stage: number) {}

  consumeCameraCut(): boolean {
    if (!this.pendingCameraCut) return false;
    this.pendingCameraCut = false;
    return true;
  }

  skipIntro() {
    this.introActive = false;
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

  private syncAtmosphere(dt: number) {
    const sunkCount = this.batches.filter(b => b.state === 'sunk' || b.state === 'sinking').length;
    const heat = this.shifted ? 0.35 + sunkCount * 0.14 : (this.shiftActive ? 0.25 + smooth(this.shiftT / SHIFT_DUR) * 0.30 : 0.15);
    const stage: MintDramaStage = this.shifted ? 'p2' : (this.shiftActive ? 'omen' : 'p1');
    this.mintSky.setDramaStage(stage, clamp01(heat));
    this.mintSky.cfg.copperGlow = 0.45 + heat * 0.55;
    this.mintSky.cfg.nanggongSurge = 0.40 + heat * 0.48;
    this.mintSky.update(dt);
    updateMintVistaAtmos(worldCamera.position, this.mintSky.cfg.copperGlow, this.mintSky.cfg.nanggongSurge);

    this.ensureHemiLight();
    if (this.hemiLight) {
      this.hemiLight.color.setRGB(
        Math.max(0.14, 0.34 - heat * 0.10),
        Math.max(0.14, 0.42 - heat * 0.14),
        Math.max(0.16, 0.56 - heat * 0.18),
      );
      this.hemiLight.groundColor.setRGB(
        0.34 + heat * 0.48,
        0.16 + heat * 0.18,
        0.08 - heat * 0.03,
      );
      this.hemiLight.intensity = this.hemiOrigI * (0.96 + heat * 0.14);
    }
    this.cutLight.intensity = 4.2 + heat * 3.0;
    this.headLight.position.set(this.headGroup.position.x, Math.max(1.6, this.headGroup.position.y + 1.2), this.headGroup.position.z + 1.4);
    this.headLight.intensity = this.headState === 'rolling' ? 14.0 : this.headState === 'sunk' ? 9.5 : (this.shifted ? 7.5 : 3.6);
  }

  /** Rebuild the 2 dynamic forged-iron anchor chains linking bollards to the Giant Bronze Head. */
  private rebuildChains() {
    this.chainBatch.reset();
    const hp = this.headGroup.position;
    let any = false;
    for (let i = 0; i < 2; i++) {
      const st = this.chainStates[i];
      const b = this.bollards[i];
      b.coolMesh.visible = st === 'cool';
      b.hotMesh.visible = st === 'hot';
      b.snappedMesh.visible = st === 'snapped';
      b.ringMesh.visible = st === 'hot' && this.shifted && !this.shiftActive;
      if (b.ringMesh.visible) {
        const pulse = 0.32 + 0.24 * Math.sin(this.timeAcc * 6.5 + i * 2.1);
        (b.ringMesh.material as THREE.MeshBasicMaterial).opacity = pulse;
        const sc = 1.0 + 0.08 * Math.sin(this.timeAcc * 4.5 + i);
        b.ringMesh.scale.set(sc, 1, sc);
      }

      const [bx, bz] = MINT_CHAIN_BOLLARDS[i];
      const a = V3(bx, 1.12, bz);
      const sideX = i === 0 ? -0.95 : 0.95;
      const headAnchor = V3(hp.x + sideX, hp.y + 0.48, hp.z + 0.65);

      if (st === 'cool' || st === 'hot') {
        const steps = 14;
        const flash = this.chainFlashT[i] > 0;
        const vib = Math.sin(this.timeAcc * 28 + i * 3) * (this.chainFlashT[i] > 0 ? 0.12 : st === 'hot' ? 0.025 : 0);
        for (let k = 0; k <= steps; k++) {
          const u = k / steps;
          const sag = (st === 'hot' ? 0.08 : 0.22) * Math.sin(u * Math.PI);
          const x = lerp(a.x, headAnchor.x, u) + vib * Math.sin(u * Math.PI);
          const y = lerp(a.y, headAnchor.y, u) - sag;
          const z = lerp(a.z, headAnchor.z, u);
          const horiz = (k & 1) === 0;
          const col = flash
            ? 0xffe884
            : st === 'hot'
              ? (horiz ? 0xffb236 : 0xff5a12)
              : (horiz ? 0x727e8c : 0x3b424d);
          this.chainBatch.push(x, y, z, horiz ? 0.16 : 0.10, horiz ? 0.09 : 0.16, 0.16, col);
          any = true;
        }
      } else if (this.headState === 'perched' || this.headState === 'tilted') {
        // Short broken chain end dangling from the bronze head while still on cradle
        for (let k = 0; k < 5; k++) {
          const u = k / 4;
          this.chainBatch.push(headAnchor.x + (i === 0 ? -0.22 : 0.22) * u, headAnchor.y - u * 1.25, headAnchor.z + u * 0.28, 0.10, 0.13, 0.10, k > 2 ? 0xd85a18 : 0x4b4244);
          any = true;
        }
      }
    }
    this.chainBatch.commit();
    this.chainBatch.mesh.visible = any;
  }

  /** Trigger the crisp 3.20s in-place Phase Shift at 66% HP (ZERO QTE, ZERO teleport!). */
  startShift() {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.shiftActive = true;
    this.shiftT = 0;
    this.shiftBatchTriggered = false;
    this.shiftChainsHeated = false;
    this.plumeT = 2.8;
    this.host.onShiftStart?.();
    this.host.setHeroInv(SHIFT_DUR + 1.2);
    // Keep hero & boss on safe solid north/south stone right away so Batch 0 (row 6) never drops out under their feet during the 3s shift!
    this.ensureActorsClearOfBatch(0);
    // Immediately flash Batch 0 fracture cracks so the player sees the first row start cracking on Frame 0!
    this.startBatchTelegraph(0, 0.85);
    cue('roar', 0.95);
    cue('boom', 0.72);
    shake(0.38 * TUNE.shake);
  }

  skipShift() {
    if (!this.shiftActive) return;
    this.finishShiftImmediate();
  }

  private finishShiftImmediate() {
    if (this.batches[0].state !== 'sunk') {
      this.commitBatchSunk(0);
    }
    this.heatAnchorChains();
    this.shiftActive = false;
    this.shifted = true;
    this.nextBatchIdx = 1;
    this.nextBatchCd = BATCH_INTERVALS[1];
    this.host.setCopperState?.(0.74, 0.82);
    this.host.onShiftEnd?.();
    this.host.setHeroInv(1.5);
  }

  private heatAnchorChains() {
    if (this.shiftChainsHeated) return;
    this.shiftChainsHeated = true;
    for (let i = 0; i < 2; i++) {
      if (this.chainStates[i] === 'cool') {
        this.chainStates[i] = 'hot';
        this.chainFlashT[i] = 0.65;
        const [bx, bz] = MINT_CHAIN_BOLLARDS[i];
        fxSparks(V3(bx, 1.15, bz), 0xffb83c, 16, 5.2, { life: 0.45 });
        fxRing(V3(bx, 0.14, bz), 0xffc852, 2.6, { life: 0.55 } as never);
      }
    }
    cue('parry', 0.85);
    cue('click', 0.80);
    this.rebuildChains();
  }

  private startBatchTelegraph(bi: number, customTeleDur?: number) {
    const b = this.batches[bi];
    if (!b || b.state !== 'intact') return;
    b.state = 'telegraph';
    b.t = customTeleDur !== undefined ? (TELEGRAPH_DUR - customTeleDur) : 0;
    for (const tile of b.tiles) {
      // Flat stone tile cleanly ABOVE glowing orange mortar rim -> razor-sharp orthogonal glowing cracks!
      tile.mesh.scale.set(1.0, 1.0, 1.0);
      tile.mesh.position.y = -0.144;
      tile.mesh.rotation.set(0, 0, 0);
      tile.seam.visible = true;
      tile.seam.position.y = -0.010;
    }
    if (b.tiles.length > 0) {
      const mid = b.tiles[Math.floor(b.tiles.length / 2)];
      fxRing(V3(mid.cx, 0.12, mid.cz), 0xffaa34, 4.4, { life: 0.65 } as never);
    }
    cue('wallSlam', 0.55);
    shake(0.22 * TUNE.shake);
  }

  private beginBatchSink(bi: number) {
    const b = this.batches[bi];
    if (!b || b.state === 'sinking' || b.state === 'sunk') return;
    b.state = 'sinking';
    b.t = 0;
    for (const tile of b.tiles) tile.seam.visible = false;
    cue('boom', 0.82);
    shake(0.36 * TUNE.shake);
    this.host.flareCopper?.(0.85);
    for (let i = 0; i < b.tiles.length; i += 2) {
      const t = b.tiles[i];
      fxEmbers(V3(t.cx, 0.12, t.cz), 0xff8c22, 6, { r: 0.8, up: 3.4, life: 0.65 });
      fxSmoke(V3(t.cx, 0.15, t.cz), 0x4a3528, 3, { r: 0.7, spd: 1.4, up: 1.8, s: 0.48, life: 0.65 });
    }
  }

  private commitBatchSunk(bi: number) {
    const b = this.batches[bi];
    if (!b || b.state === 'sunk') return;
    b.state = 'sunk';
    b.group.visible = false;
    for (const tile of b.tiles) {
      this.host.grid.setPit(tile.rect, 'molten');
    }
    this.host.refreshNav();
    this.ensureActorsOnFloor();
    const sunkCount = this.batches.filter(x => x.state === 'sunk').length;
    this.host.setCopperState?.(0.65 + sunkCount * 0.088, 0.72 + sunkCount * 0.07);
    this.host.flareCopper?.(0.75);
  }

  /** Pre-shift safety nudge: keep hero & boss off Batch 0 AND give a crisp 2.8m shockwave pushback if they overlapped in melee! */
  private ensureActorsClearOfBatch(bi: number) {
    const b = this.batches[bi];
    if (!b) return;
    const onBatch = (x: number, z: number) =>
      b.tiles.some(t => x >= t.rect.x0 - 0.35 && x <= t.rect.x1 + 0.35 && z >= t.rect.z0 - 0.35 && z <= t.rect.z1 + 0.35);
    const bp = this.host.bossPos();
    if (bp && onBatch(bp.x, bp.z)) {
      this.host.placeBossSafe?.(Math.max(-6.5, Math.min(6.5, bp.x)), -8.4);
    }
    const hp = this.host.heroPos();
    if (onBatch(hp.x, hp.z)) {
      this.host.placeHeroSafe(Math.abs(hp.x) > 5 ? (hp.x < 0 ? -6.86 : 6.86) : -3.2, -8.4);
    } else if (bp && Math.hypot(hp.x - bp.x, hp.z - bp.z) < 2.6) {
      // Stomp shockwave gently pushes Liu Bai 2.8m west-south onto solid north deck so both silhouettes read cleanly!
      const sx = Math.max(-9.5, Math.min(9.5, bp.x - 3.1));
      const sz = Math.max(-11.2, Math.min(-7.6, bp.z + 1.1));
      if (this.host.grid.at(sx, sz) === FLOOR) {
        this.host.placeHeroSafe(sx, sz);
      }
    }
  }

  /** Guarantee hero and boss are never stranded over newly-opened molten copper after a batch finishes sinking. */
  private ensureActorsOnFloor() {
    const hp = this.host.heroPos();
    if (this.host.grid.at(hp.x, hp.z) !== FLOOR) {
      const [fx, fz] = this.host.grid.nearestFloor(hp.x, hp.z);
      this.host.placeHeroSafe(fx, fz);
      fxEmbers(V3(fx, 0.2, fz), 0xff8c22, 8, { up: 2.2 });
    }
    const bp = this.host.bossPos();
    if (bp && this.host.grid.at(bp.x, bp.z) !== FLOOR) {
      const [bx, bz] = this.host.grid.nearestFloor(bp.x, bp.z);
      this.host.placeBossSafe?.(bx, bz);
    }
  }

  /** Force next intact batch to begin telegraphing (also callable by tests/debug). */
  triggerNextSlabBatch(): boolean {
    while (this.nextBatchIdx < 4 && this.batches[this.nextBatchIdx].state !== 'intact') {
      this.nextBatchIdx++;
    }
    if (this.nextBatchIdx >= 4) return false;
    this.startBatchTelegraph(this.nextBatchIdx);
    this.nextBatchIdx++;
    this.nextBatchCd = BATCH_INTERVALS[this.nextBatchIdx] ?? 99;
    return true;
  }

  /** Called by ly_ai.ts whenever Yan Hu swings, cleaves, or charges! */
  onBossStrike(atk: string, origin: THREE.Vector3, yaw: number, reach: number) {
    const dirX = Math.sin(yaw), dirZ = Math.cos(yaw);
    const endX = origin.x + dirX * reach;
    const endZ = origin.z + dirZ * reach;

    // Phase 1 foreshadowing: heavy axe chops rattle the cool anchor chains & emit subtle acoustic rings!
    if (!this.shifted) {
      if (atk === 'chop') {
        for (let i = 0; i < 2; i++) {
          this.chainFlashT[i] = 0.25;
          const [bx, bz] = MINT_CHAIN_BOLLARDS[i];
          fxRing(V3(bx, 0.14, bz), 0xffe4b8, 2.2, { life: 0.45 } as never);
        }
        cue('click', 0.55);
      }
      return;
    }

    // Phase 2: heavy axe chops shake the arena & speed up the next sinking slab batch!
    if (atk === 'chop' && this.nextBatchIdx < 4 && this.batches[this.nextBatchIdx]?.state === 'intact') {
      this.nextBatchCd = Math.max(1.2, this.nextBatchCd - 3.5);
    }

    // Check if Yan Hu's own axe cleave / ram / sweep severs an intact red-hot iron chain!
    if (this.headState !== 'perched' && this.headState !== 'tilted') return;
    if (atk !== 'chop' && atk !== 'ram' && atk !== 'sweep') return;

    const cutR = atk === 'chop' ? CHAIN_CUT_RADIUS + 0.35 : CHAIN_CUT_RADIUS;
    for (let i = 0; i < 2; i++) {
      if (this.chainStates[i] !== 'hot') continue;
      const [bx, bz] = MINT_CHAIN_BOLLARDS[i];
      const d = pointToSegDist2D(bx, bz, origin.x, origin.z, endX, endZ);
      if (d <= cutR) {
        this.severChain(i as 0 | 1);
        break; // At most one chain per swing so each cut gets its own dramatic beat!
      }
    }
  }

  /** Sever one of the 2 iron anchor chains (0 = left, 1 = right). 1st -> head tilts loose; 2nd -> Giant Bronze Head rolls! */
  severChain(idx: 0 | 1): boolean {
    if (this.chainStates[idx] === 'snapped') return false;
    this.chainStates[idx] = 'snapped';
    this.chainFlashT[idx] = 0;
    const [bx, bz] = MINT_CHAIN_BOLLARDS[idx];
    const pt = V3(bx, 1.15, bz);
    if (this.bollardSolids[idx]) this.bollardSolids[idx].on = false;

    fxFlare(pt, 0xffe272, 2.8, 0.35);
    fxSparks(pt, 0xffe680, 32, 8.2, { life: 0.55 });
    fxRing(V3(bx, 0.16, bz), 0xffd258, 3.8, { life: 0.52 } as never);
    fxChips(pt, [0xffa024, 0xffdf68, 0x4b4648], 14, { speed: 6.5, up: 4.8, size: 0.12 });
    cue('ropeSnap', 1.0);
    cue('parry', 0.92);
    shake(0.45 * TUNE.shake);
    hitstop(0.055 * TUNE.hitstop);
    this.host.onVibrate?.('heavy');

    const broken = (this.chainStates[0] === 'snapped' ? 1 : 0) + (this.chainStates[1] === 'snapped' ? 1 : 0);
    if (broken === 1) {
      // 1st chain snapped: Giant Bronze Head lurches & tilts visibly forward on the cradle -> unmistakable positive feedback!
      this.headState = 'tilted';
      this.headGroup.position.set(MINT_HEAD_PERCH.x - 0.25, MINT_HEAD_PERCH.y - 0.26, MINT_HEAD_PERCH.z + 1.05);
      this.headGroup.rotation.set(0.16, -0.36, 0.24);
      fxSmoke(this.headGroup.position.clone().setY(0.6), 0x625244, 12, { r: 1.5, spd: 2.2, up: 1.6, s: 0.72, life: 0.85 });
      cue('wallSlam', 0.85);
      this.host.onChainBroken?.(1, pt);
    } else {
      // 2nd chain snapped: LAUNCH THE GIANT BRONZE HEAD ROLL!
      this.host.onChainBroken?.(2, pt);
      this.beginBronzeHeadRoll();
    }
    this.rebuildChains();
    return true;
  }

  /** Aim quadratic Bezier so B(0.5) passes dead-center through Yan Hu's live position before splashing into center copper sea. */
  private aimHeadRollAtBoss() {
    const bp = this.host.bossPos();
    const targetM = bp
      ? V3(Math.max(-8.5, Math.min(9.5, bp.x)), 1.52, Math.max(-11.2, Math.min(3.5, bp.z)))
      : V3(3.2, 1.52, -7.2);
    this.headEnd.copy(MINT_HEAD_SUNK_POS);
    this.headMid.set(
      Math.max(-12.5, Math.min(13.5, 2 * targetM.x - 0.5 * this.headStart.x - 0.5 * this.headEnd.x)),
      1.52,
      Math.max(-14.2, Math.min(5.0, 2 * targetM.z - 0.5 * this.headStart.z - 0.5 * this.headEnd.z)),
    );
    const dx = targetM.x - this.headStart.x;
    const dz = targetM.z - this.headStart.z;
    const lenToBoss = Math.max(4.5, Math.hypot(dx, dz));
    const laneLen = Math.min(15.0, lenToBoss + 4.8);
    const yaw = Math.atan2(dx, dz);
    this.rollWarnGroup.position.set(
      this.headStart.x + Math.sin(yaw) * (laneLen * 0.5),
      0.08,
      this.headStart.z + Math.cos(yaw) * (laneLen * 0.5),
    );
    this.rollWarnGroup.rotation.y = yaw;
    this.rollWarnGroup.scale.set(1, 1, laneLen);
  }

  private beginBronzeHeadRoll() {
    if (this.headState === 'telegraph' || this.headState === 'rolling' || this.headState === 'sunk') return;
    this.headState = 'telegraph';
    this.headRollT = 0;
    this.headHitBoss = false;
    this.headHitHero = false;
    this.headSolid.on = false;

    this.headStart.copy(this.headGroup.position);
    this.aimHeadRollAtBoss();
    this.rollWarnGroup.visible = true;

    cue('boom', 0.90);
    cue('warHorn', 0.72);
    shake(0.42 * TUNE.shake);
  }

  /** Explode 30 glowing red-hot shattered lamellar armor shards radially from Yan Hu's chest! */
  spawnArmorShatter(center: THREE.Vector3) {
    this.shards.length = 0;
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const spd = 4.2 + Math.random() * 5.2;
      const isHot = i % 3 === 0;
      const isCrim = i % 4 === 1;
      this.shards.push({
        pos: center.clone().add(V3(Math.cos(a) * 0.45, 0.8 + Math.random() * 0.8, Math.sin(a) * 0.45)),
        vel: V3(Math.cos(a) * spd, 3.2 + Math.random() * 4.4, Math.sin(a) * spd),
        rot: V3(Math.random() * 3, Math.random() * 3, Math.random() * 3),
        spin: V3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
        size: [0.11 + Math.random() * 0.11, 0.04 + Math.random() * 0.03, 0.10 + Math.random() * 0.11],
        topC: isHot ? 0xff9224 : isCrim ? 0xd43028 : 0x4a4448,
        sideC: isHot ? 0xffdc64 : 0x262124,
        life: 0,
        maxLife: 1.85 + Math.random() * 0.75,
      });
    }
    this.shardBatch.mesh.visible = true;
  }

  private updateArmorShards(dt: number) {
    if (!this.shards.length) {
      this.shardBatch.mesh.visible = false;
      return;
    }
    this.shardBatch.reset();
    let alive = 0;
    for (const s of this.shards) {
      s.life += dt;
      if (s.life >= s.maxLife) continue;
      s.vel.y -= 14.5 * dt;
      s.pos.addScaledVector(s.vel, dt);
      if (s.pos.y < 0.08) {
        s.pos.y = 0.08;
        s.vel.y = Math.abs(s.vel.y) * 0.35;
        s.vel.x *= 0.72;
        s.vel.z *= 0.72;
      }
      s.rot.addScaledVector(s.spin, dt);
      const shrink = s.life > s.maxLife * 0.75 ? Math.max(0.05, 1 - (s.life - s.maxLife * 0.75) / (s.maxLife * 0.25)) : 1;
      this.shardBatch.pushTilted(
        s.pos.x, s.pos.y, s.pos.z,
        s.size[0] * shrink, s.size[1] * shrink, s.size[2] * shrink,
        s.rot.x, s.rot.y, s.rot.z,
        s.topC, s.sideC, 0x1a1618,
      );
      alive++;
    }
    this.shardBatch.commit();
    this.shardBatch.mesh.visible = alive > 0;
    if (alive === 0) this.shards.length = 0;
  }

  private updateFurnacePlume(dt: number) {
    if (this.plumeT <= 0) {
      this.plumeBatch.mesh.visible = false;
      return;
    }
    this.plumeT = Math.max(0, this.plumeT - dt);
    const k = clamp01(this.plumeT / 2.2);
    this.plumeBatch.reset();
    for (let i = 0; i < 36; i++) {
      const u = ((i / 36) + this.timeAcc * 0.72) % 1.0;
      // Anchored directly to the real NW Blast Furnace stack throat (-18.0, 6.8, -14.7) in ly_infill.ts!
      const px = -18.0 + u * 1.4 + Math.sin(this.timeAcc * 6 + i * 1.7) * (0.28 + u * 0.75);
      const py = 6.75 + u * 6.4 * k;
      const pz = -14.7 + Math.cos(this.timeAcc * 5 + i * 2.1) * (0.28 + u * 0.75);
      const sz = (0.36 - u * 0.14) * (0.65 + 0.35 * k);
      const col = u < 0.24 ? 0xffe46c : u < 0.50 ? 0xff7814 : u < 0.74 ? 0x9c2e10 : 0x282124;
      this.plumeBatch.push(px, py, pz, sz, sz * 1.15, sz, col);
    }
    if (Math.random() < dt * 16) {
      fxEmbers(V3(-18.0, 7.2, -14.7), 0xff9a28, 2, { r: 0.9, up: 4.5, life: 0.9 });
      fxSmoke(V3(-18.0, 7.6, -14.7), 0x3b2b24, 1, { r: 0.9, spd: 1.5, up: 3.2, s: 0.85, life: 1.1 });
    }
    this.plumeBatch.commit();
    this.plumeBatch.mesh.visible = true;
  }

  private updateHeadRoll(dt: number) {
    if (this.headState === 'telegraph') {
      this.headRollT += dt;
      const u = clamp01(this.headRollT / ROLL_WARN_DUR);
      // Rock violently on the lip of the cradle while amber warning lane pulses!
      this.headGroup.position.set(
        this.headStart.x + Math.sin(this.headRollT * 42) * 0.12 * u,
        this.headStart.y - u * 0.25,
        this.headStart.z + u * 0.65,
      );
      this.headGroup.rotation.x = 0.16 + u * 0.38;
      const pulse = 0.26 + 0.26 * Math.sin(this.headRollT * 26);
      (this.rollWarnFill.material as THREE.MeshBasicMaterial).opacity = pulse;
      if (this.headRollT >= ROLL_WARN_DUR) {
        this.headState = 'rolling';
        this.headRollT = 0;
        this.headStart.copy(this.headGroup.position);
        this.aimHeadRollAtBoss();
        cue('boom', 0.95);
        shake(0.48 * TUNE.shake);
      }
      return;
    }

    if (this.headState !== 'rolling') return;
    this.headRollT += dt;
    const u = clamp01(this.headRollT / ROLL_TRAVEL_DUR);
    // Gravity-accelerated quadratic Bezier: cradle -> directly through Yan Hu -> splashdown in center molten copper sea!
    const t = u * u * (0.35 + 0.65 * u);
    const inv = 1 - t;
    const x = inv * inv * this.headStart.x + 2 * inv * t * this.headMid.x + t * t * this.headEnd.x;
    const z = inv * inv * this.headStart.z + 2 * inv * t * this.headMid.z + t * t * this.headEnd.z;
    const y = t < 0.82
      ? lerp(1.62, 1.48, t / 0.82) + Math.abs(Math.sin(t * Math.PI * 5.0)) * 0.14
      : lerp(1.48, MINT_HEAD_SUNK_POS.y, smooth((t - 0.82) / 0.18));

    this.headGroup.position.set(x, y, z);
    const rollYaw = Math.atan2(this.headEnd.x - this.headStart.x, this.headEnd.z - this.headStart.z);
    this.headGroup.rotation.order = 'YXZ';
    this.headGroup.rotation.y = rollYaw;
    this.headGroup.rotation.x = t * Math.PI * 3.85;
    this.headGroup.rotation.z = 0.26 * Math.sin(t * Math.PI * 2);
    this.headGroup.scale.setScalar(lerp(1.12, 1.28, smooth(t)));

    if (Math.random() < dt * 28) {
      fxSmoke(V3(x, 0.28, z), 0x5c4838, 2, { r: 1.0, spd: 1.8, up: 1.1, s: 0.58, life: 0.55 });
      fxEmbers(V3(x, 0.35, z), 0xffa02c, 3, { r: 0.9, up: 2.6, life: 0.45 });
    }

    // Check head-on collision with Yan Hu -> ARMOR SHATTER CLIMAX!
    const bp = this.host.bossPos();
    if (!this.headHitBoss && bp && Math.hypot(bp.x - x, bp.z - z) <= HEAD_BOSS_HIT_RADIUS) {
      this.headHitBoss = true;
      const impactPt = bp.clone().setY(1.25);
      this.spawnArmorShatter(bp);
      fxFlare(impactPt, 0xffdf72, 4.2, 0.45);
      fxSparks(impactPt, 0xfff0a4, 42, 9.5, { life: 0.65 });
      fxRing(bp.clone().setY(0.18), 0xffe484, 5.4, { life: 0.58 } as never);
      cue('boom', 1.0);
      cue('guardBreak', 1.0);
      shake(0.75 * TUNE.shake);
      hitstop(0.095 * TUNE.hitstop);
      this.host.onVibrate?.('heavy');
      this.host.onBronzeHeadHitBoss?.(V3(x, 0, z));
    }

    // Check fair graze / perfect-dodge against Liu Bai
    const hp = this.host.heroPos();
    const hy = this.host.heroY?.() ?? 0;
    if (!this.headHitHero && hy < 1.3 && Math.hypot(hp.x - x, hp.z - z) <= HEAD_HERO_HIT_RADIUS) {
      this.headHitHero = true;
      if (this.host.heroDodging?.()) {
        this.host.perfectDodge?.(V3(x, 0, z));
      } else {
        this.host.hurtHero?.(8, V3(x, 0, z));
      }
    }

    // Final splashdown half-submerged in center molten copper sea!
    if (u >= 1) {
      this.headState = 'sunk';
      this.rollWarnGroup.visible = false;
      this.headGroup.position.copy(MINT_HEAD_SUNK_POS);
      this.headGroup.rotation.set(-0.32, -0.58, 0.34);
      this.headGroup.scale.setScalar(1.28);
      this.submergedCollar.position.set(MINT_HEAD_SUNK_POS.x, -0.22, MINT_HEAD_SUNK_POS.z);
      this.submergedCollar.visible = true;

      // Register permanent solid cover at resting splashdown spot!
      this.headSolid.x = MINT_HEAD_SUNK_POS.x;
      this.headSolid.z = MINT_HEAD_SUNK_POS.z;
      this.headSolid.hx = 1.45;
      this.headSolid.hz = 1.45;
      this.headSolid.maxY = 2.0;
      this.headSolid.on = true;
      this.host.refreshNav();

      const sp = MINT_HEAD_SUNK_POS.clone().setY(0.25);
      fxFlare(sp, 0xff8a1c, 3.8, 0.45);
      fxEmbers(sp, 0xffa62e, 28, { r: 2.2, up: 4.8, life: 0.85 });
      fxRing(sp, 0xff9224, 5.2, { life: 0.62 } as never);
      this.host.flareCopper?.(1.0);
      cue('boom', 0.90);
      shake(0.55 * TUNE.shake);
    }
  }

  private updateSlabs(dt: number) {
    // Advance active telegraph/sinking animations on all 4 batches
    for (const b of this.batches) {
      if (b.state === 'telegraph') {
        b.t += dt;
        const pulse = 0.55 + 0.45 * Math.sin(b.t * 22);
        this.slabCrackMat.color.setRGB(1.0, 0.36 + 0.44 * pulse, 0.08 + 0.24 * pulse);
        if (Math.random() < dt * 14 && b.tiles.length > 0) {
          const tile = b.tiles[Math.floor(Math.random() * b.tiles.length)];
          fxEmbers(V3(tile.cx, 0.08, tile.cz), 0xff9828, 1, { r: 0.6, up: 1.6, life: 0.42 });
        }
        if (b.t >= TELEGRAPH_DUR) {
          this.beginBatchSink(b.id);
        }
      } else if (b.state === 'sinking') {
        b.t += dt;
        const u = clamp01(b.t / SINK_DUR);
        for (const tile of b.tiles) {
          const tu = clamp01((b.t - tile.delay) / Math.max(0.15, SINK_DUR - tile.delay));
          const ease = tu * tu;
          tile.mesh.position.y = -0.144 - ease * 1.15;
          tile.mesh.rotation.set(tile.tiltX * ease, 0, tile.tiltZ * ease);
        }
        if (u >= 1) {
          this.commitBatchSunk(b.id);
        }
      }
    }

    // Live Phase-2 progressive shrinking rhythm (Batches 1 -> 2 -> 3 one by one!)
    if (this.shifted && !this.shiftActive && this.nextBatchIdx < 4) {
      const anyBusy = this.batches.some(b => b.state === 'telegraph' || b.state === 'sinking');
      if (!anyBusy) {
        this.nextBatchCd -= dt;
        if (this.nextBatchCd <= 0) {
          this.triggerNextSlabBatch();
        }
      }
    }
  }

  update(dt: number, skipPressed: boolean, qteInput?: SetpieceQteInputSnap) {
    this.timeAcc += dt;
    for (let i = 0; i < 2; i++) {
      if (this.chainFlashT[i] > 0) this.chainFlashT[i] = Math.max(0, this.chainFlashT[i] - dt);
    }

    this.updateSlabs(dt);
    this.updateHeadRoll(dt);
    this.updateArmorShards(dt);
    this.updateFurnacePlume(dt);
    this.rebuildChains();
    this.syncAtmosphere(dt);

    // Subtle rising furnace embers in Phase 2/3
    if (this.shifted && !this.shiftActive) {
      this.emberAcc += dt;
      if (this.emberAcc >= 0.24) {
        this.emberAcc = 0;
        fxEmbers(V3((Math.random() - 0.5) * 16, 0.12, -5.5 + Math.random() * 12), 0xff8a20, 1, { r: 0.4, up: 2.2, life: 0.9 });
      }
    }

    // 1) Room-entry courtyard vista reveal (2.25s, skippable)
    if (this.introActive) {
      this.introT += dt;
      if ((skipPressed && this.introT >= 0.25) || this.introT >= this.introDur) {
        this.introActive = false;
      }
      return;
    }

    // 2) Crisp 3.20s In-Place Phase Shift at 66% HP (Shot B: Batch 0 sinks + both chains glow red-hot!)
    if (this.shiftActive) {
      this.shiftT += dt;
      this.host.setHeroInv(1.2);
      const wantSkip = (skipPressed || qteInput?.skipHeld) && this.shiftT >= 0.45;
      if (wantSkip) {
        this.finishShiftImmediate();
        return;
      }
      if (!this.shiftBatchTriggered && this.shiftT >= 0.90) {
        this.shiftBatchTriggered = true;
        this.beginBatchSink(0);
      }
      if (!this.shiftChainsHeated && this.shiftT >= 1.70) {
        this.heatAnchorChains();
      }
      if (this.shiftT >= SHIFT_DUR) {
        if (this.batches[0].state !== 'sunk') this.commitBatchSunk(0);
        this.heatAnchorChains();
        this.shiftActive = false;
        this.shifted = true;
        this.nextBatchIdx = 1;
        this.nextBatchCd = BATCH_INTERVALS[1];
        this.host.setCopperState?.(0.74, 0.82);
        this.host.onShiftEnd?.();
        this.host.setHeroInv(1.6);
      }
    }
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

    // 3.20s In-Place Phase Shift Camera (zero hard cut: elevated wide framing shows BOTH hero & roaring boss, Batch 0 plunge, NW furnace eruption & red-hot chains!)
    if (this.shiftActive) {
      const t = this.shiftT;
      const pCollapse = V3(4.6, 5.35, 9.2);
      const lCollapse = V3(-0.2, 0.85, -6.8);
      const pChains = V3(3.2, 4.65, 5.8);
      const lChains = V3(3.0, 1.15, -10.4);

      if (t < 0.55) {
        const u = smooth(t / 0.55);
        return { base: normal.base.clone().lerp(pCollapse, u), look: normal.look.clone().lerp(lCollapse, u), fov: lerp(normal.fov, 54, u) };
      }
      if (t < 1.65) {
        const u = smooth((t - 0.55) / 1.10);
        return { base: pCollapse.clone().lerp(V3(4.0, 5.05, 7.6), u), look: lCollapse.clone().lerp(V3(1.1, 1.00, -8.6), u), fov: 54 };
      }
      if (t < 2.45) {
        const u = smooth((t - 1.65) / 0.80);
        return { base: V3(4.0, 5.05, 7.6).lerp(pChains, u), look: V3(1.1, 1.00, -8.6).lerp(lChains, u), fov: lerp(54, 49, u) };
      }
      const u = smooth((t - 2.45) / (SHIFT_DUR - 2.45));
      return { base: pChains.clone().lerp(normal.base, u), look: lChains.clone().lerp(normal.look, u), fov: lerp(49, normal.fov, u) };
    }

    return null;
  }

  /** Expose active glowing bollard positions so Yan Hu AI can naturally lunge/chop nearby when baited! */
  activeHotBollards(): Array<[number, number]> {
    if (!this.shifted || (this.headState !== 'perched' && this.headState !== 'tilted')) return [];
    const out: Array<[number, number]> = [];
    for (let i = 0; i < 2; i++) {
      if (this.chainStates[i] === 'hot') out.push([MINT_CHAIN_BOLLARDS[i][0], MINT_CHAIN_BOLLARDS[i][1]]);
    }
    return out;
  }

  state() {
    return {
      introActive: this.introActive,
      introT: +this.introT.toFixed(2),
      shiftActive: this.shiftActive,
      shifted: this.shifted,
      shiftT: +this.shiftT.toFixed(2),
      shiftDur: SHIFT_DUR,
      slabStates: this.batches.map(b => b.state),
      sunkBatches: this.batches.filter(b => b.state === 'sunk').length,
      nextBatchIdx: this.nextBatchIdx,
      nextBatchCd: +Math.max(0, this.nextBatchCd).toFixed(2),
      chainStates: [...this.chainStates],
      chainsBroken: this.chainStates.filter(c => c === 'snapped').length,
      headState: this.headState,
      headHitBoss: this.headHitBoss,
      headPos: [
        +this.headGroup.position.x.toFixed(2),
        +this.headGroup.position.y.toFixed(2),
        +this.headGroup.position.z.toFixed(2),
      ],
    };
  }

  dispose() {
    audio.stopAllSetpiece(0.20);
    this.chainBatch.dispose();
    this.shardBatch.dispose();
    this.plumeBatch.dispose();
    this.slabTileGeo.dispose();
    this.slabRimGeo.dispose();
    this.slabMatA.dispose();
    this.slabMatB.dispose();
    this.slabCrackMat.dispose();
    for (const s of this.extraSolids) s.on = false;
    for (const s of this.bollardSolids) s.on = false;
    this.headSolid.on = false;
    if (this.hemiLight) {
      this.hemiLight.color.copy(this.hemiOrigSky);
      this.hemiLight.groundColor.copy(this.hemiOrigGround);
      this.hemiLight.intensity = this.hemiOrigI;
    }
    setVolumetricSky(null);
    this.mintSky.dispose();
    disposeObjTree(this.group);
  }
}
