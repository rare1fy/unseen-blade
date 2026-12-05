// 黄巾破庙 · 石雷（hj_boss_temple）首领场高光桥段第二版 · 样板：「石台拔起，冲进雷云」
//   镜头语法：垂直升降跟拍（场内格子/高度/碰撞不变，场外分近/中/远三层按 1.00× / 0.72× / 0.36× 向下视差运动 + 头顶雷云压下穿云）
//   1. 进场亮相镜头（~2.2s，可跳过）：主角全身落画面下三分之一，仰望重檐残殿与头顶压低的巨型雷云；
//   2. 高光桥段（10.6s，三拍四段升降，可跳过、主角无敌、留 4 个 QTE 时间轴挂点）：
//      - 预兆（0.0–1.6s）：天暗，三道远雷由远及近劈入麦田（雷声一道比一道紧），电弧沿石板砖缝爬满庭院一圈勾出整块石台；
//      - 劈（1.6–2.4s）：最粗天雷（瞬时整道、白芯紫白边、闪白帧→黑白剪影帧→余像→回击）劈裂重檐残殿、引燃烧塌木梁、跳传铜钟，石台四周裂开光缝；
//      - 升（2.4–9.4s）：离地（重慢震、镜头低头越过北沿看残殿回廊被剪断下退）→ 加速（麦田火海缩成全景活地图、火星烟缕碎块向下掠过镜头、镜头抬平仰望云底压来）→
//        穿云（画面青黑、体素云块擦镜下刷、云中双雷频闪剪影）→ 急停（冲出云层上沿急刹过冲回稳、浮土碎石簌簌落下）；
//      - 定格（9.4–10.6s）：岩柱顶上立于雷云环抱之中，云隙透出深处火海，石雷举杖引雷落于杖头；
//   3. 二阶段云顶岩柱战斗：高墙已被剪断只剩参差矮墙根（膝到腰高真体素、碰撞不变），台外是缓缓流动的云面与云隙火光，每隔数秒台外落雷闪亮冷调台面；
//   4. 收场沉回地面：石雷血归零慢放期间，雷云散开、石台沉回原处（闪白落定），地面状态恢复废墟残局，后续处决/对话/韩越翻墙登场全在地面上演零穿帮。
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { HC } from '../asm/hanmo/hj_temple_kit';
import { TEMPLE_FIRE_LINES, TEMPLE_VALLEY_Y, fireLineZ } from '../asm/hanmo/temple_vista';
import { Blaze } from './title';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import { PLAY } from '../scenes/props';
import { applyMood, type Mood } from '../scenes/stage';
import type { BattleActor } from '../bestiary/battle';
import type { Blocks, Piece } from './blocks';
import type { Solids, Solid } from './solids';
import { Tele } from './tele';
import { fxChips, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { TUNE } from './tune';
import { effectLimit } from '../look/quality';
import { GRADE } from '../look/post';
import {
  LightningSystem,
  setActiveLightning,
  BuoyantSparks,
  SmokePlumeField,
  BurningWoodSystem,
  SteppedFireLight,
  VoxelBoxBatch,
  type SmokeEmitterSpec,
} from './elementFx';

const HALL_VOX = 0.14;
const BELL_VOX = 0.10;
const BELL_START = new THREE.Vector3(-6.4, 0, -2.8);
const BELL_END = new THREE.Vector3(-3.6, 0, 3.3);
const RISE_TARGET = 78.0; // Total virtual altitude gained (metres)
const CLOUD_START_Y = 24.5; // Base altitude of flat black thundercloud underside in Phase 1 (clearly looming over the ruined temple!)
const CLOUD_TOP_SETTLE_Y = -3.6; // Cloud canopy Y in Phase 2 so sculpted cloud billows & glowing fire rifts ring the terrace rim!

const BELL_C = {
  deep:   0x1b221c,
  dark:   0x2e3a2c,
  body:   0x465640,
  lit:    0x647658,
  patina: 0x265c4c,
  gilt:   0xb89648,
};

const BREACH_RIM_DARK = 0x8e3410;
const BREACH_RIM_WARM = 0xc85414;

/** Four QTE timeline hook slots reserved for the next task (13b high-speed QTE chain). */
export interface TempleQteHooks {
  /** Fired at liftoff (~2.65s) */
  onQteLiftoff?: (t: number) => void;
  /** Fired mid-acceleration (~5.30s) */
  onQteAccel?: (t: number) => void;
  /** Fired just before cloud punch-through (~7.05s) */
  onQteCloud?: (t: number) => void;
  /** Fired just before hard brake (~8.50s) */
  onQteBrake?: (t: number) => void;
}

export interface TempleHost {
  root: THREE.Object3D;
  sp: ShapePlan;
  grid: FloorGrid;
  solids: Solids;
  blocks: Blocks;
  refreshNav: () => void;
  heroPos: () => THREE.Vector3;
  heroActor: () => BattleActor | null;
  setHeroScriptPose: (fn: (() => void) | null) => void;
  placeHeroSafe: (x: number, z: number) => void;
  bossPos: () => THREE.Vector3 | null;
  bossActor: () => BattleActor | null;
  setHeroInv: (s: number) => void;
  stageMood: () => Mood | null;
  qteHooks?: TempleQteHooks;
}

export interface TempleCam {
  base: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

function finishVox(w: VoxWorld, glowStrength = 1.25): THREE.Group {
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

function makeRng(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ------------------------------------------------------------------ 1. Towering Stepped Voxel Thundercloud Canopy (10× wider than temple!)
interface CloudCluster {
  cx: number;
  cz: number;
  yOff: number;
  hw: number;
  hd: number;
  h: number;
  ring: number; // 0 = inner storm ring around terrace, 1 = vast north/outer wall
  seed: number;
}

/**
 * Colossal stepped voxel thundercloud ring & flat dark cloud belly (2 draw calls total):
 *   - Phase 1: looms overhead & across the north horizon (10× larger than the ruined temple), flat black underside
 *   - Every 2-3s, travelling sheet lightning illuminates ONLY the interior cloud core blocks while outer rims stay dark!
 *   - Phase 2: settles right below the stone pillar top as a slowly drifting dark cloud sea with jagged rifts revealing the glowing fire sea far below!
 */
class ThundercloudCanopy {
  readonly group = new THREE.Group();
  private shellBatch: VoxelBoxBatch;
  private coreBatch: VoxelBoxBatch;
  private clusters: CloudCluster[] = [];
  private riftGlows: Array<{ x: number; z: number; hw: number; hd: number }> = [];
  private t = 0;
  private stepAcc = 0;
  private litWaveIdx = 0;
  private litTimer = 1.1;
  private litAge = 99;
  private driftX = 0;
  private phase2Mode = false;

  constructor() {
    this.group.name = 'templeThunderclouds';
    const qRatio = Math.max(0.55, Math.min(1.0, effectLimit(100) / 100));
    const rng = makeRng(88421);

    // A) Inner sculpted ring of dark billowing clouds right outside the rising stone pillar (visible in Phase 2 top-down combat!)
    //    Carefully spaced so 6 vivid orange-red fire rifts shine right up through the cloud gaps along N, NW, NE, W, E edges!
    const ringSpots: ReadonlyArray<readonly [number, number, number, number, number]> = [
      // Close north-edge billows right outside the broken north curb (leaving blazing fire rifts at x = -11, +3, +16!)
      [-23, -24, 9.5, 7.5, 4.0],
      [ -4, -27, 7.5, 6.8, 3.8],
      [ 14, -25, 8.0, 7.0, 3.9],
      [ 31, -22, 10.5, 8.5, 4.4],
      [-36, -21, 11.0, 9.0, 4.5],
      // Flanking West & East cloud sea right beside the knee-high broken side stubs!
      [-25,  -7, 9.0, 10.5, 3.6],
      [-29,  11, 11.0, 11.0, 3.5],
      [ 25,  -7, 9.0, 10.5, 3.6],
      [ 29,  11, 11.0, 11.0, 3.5],
      // Mid-ring thunderhead shelves (dramatic layered depth behind north rim during Hero Hold!)
      [-48, -46, 22, 16, 8.5],
      [-12, -52, 18, 15, 8.2],
      [ 32, -48, 21, 16, 8.8],
      [ 72, -38, 22, 18, 9.2],
      [-76, -36, 22, 18, 9.2],
      // South-flank framing clouds
      [-54,  44, 26, 18, 7.5],
      [  0,  48, 28, 18, 7.0],
      [ 54,  44, 26, 18, 7.5],
    ];
    for (const [cx, cz, hw, hd, h] of ringSpots) {
      this.clusters.push({ cx, cz, yOff: (rng() - 0.5) * 0.9, hw, hd, h, ring: 0, seed: rng() * 100 });
    }

    // B) Colossal outer storm wall & overhanging thunderhead anvils (spanning x = ±145, z = -148..-55 -> >14× temple width!)
    const outerSpots: ReadonlyArray<readonly [number, number, number, number, number]> = [
      [-118, -82, 36, 26, 15.5],
      [ -62, -94, 38, 28, 17.5],
      [  -4, -104, 42, 28, 19.0],
      [  56, -96, 38, 26, 17.0],
      [ 116, -82, 36, 26, 15.5],
      [-104, -134, 44, 26, 21.0],
      [ -28, -142, 48, 26, 23.0],
      [  48, -138, 46, 26, 22.0],
      [ 120, -126, 40, 26, 19.5],
      // Low overhanging black thundercloud belly directly above the north valley in Phase 1 (z = -38..-68)
      [ -44, -58, 26, 16, 10.5],
      [  44, -58, 26, 16, 10.5],
    ];
    for (const [cx, cz, hw, hd, h] of outerSpots) {
      this.clusters.push({ cx, cz, yOff: 1.0 + (rng() - 0.5) * 1.8, hw, hd, h, ring: 1, seed: rng() * 100 });
    }

    // Vivid glowing fire-sea rifts peering up from far below right between the Phase-2 cloud billows!
    this.riftGlows = [
      { x: -13, z: -23, hw: 5.5, hd: 4.5 },
      { x:   4, z: -22, hw: 6.2, hd: 4.6 },
      { x:  19, z: -21, hw: 4.8, hd: 4.2 },
      { x: -21, z: -15, hw: 4.2, hd: 5.2 },
      { x:  21, z: -15, hw: 4.2, hd: 5.2 },
      { x: -24, z: -38, hw: 10.5, hd: 8.0 },
      { x:  12, z: -38, hw: 11.5, hd: 8.5 },
      { x:  48, z: -64, hw: 16.0, hd: 10.5 },
      { x: -52, z: -68, hw: 16.0, hd: 10.5 },
    ];

    const maxShell = Math.round(this.clusters.length * 6 * qRatio) + 32;
    const maxCore = Math.round(this.clusters.length * 3 * qRatio) + 32;

    this.shellBatch = new VoxelBoxBatch(maxShell, {
      name: 'thundercloudShell',
      emissive: false,
      shade: true,
      toneMapped: true,
    });
    this.coreBatch = new VoxelBoxBatch(maxCore, {
      name: 'thundercloudInternalLit',
      emissive: true,
      shade: false,
      toneMapped: true,
    });
    this.group.add(this.shellBatch.mesh, this.coreBatch.mesh);
    this.group.position.set(0, CLOUD_START_Y, 0);
    this.rebuild();
  }

  setPhase2(on: boolean) {
    if (this.phase2Mode !== on) {
      this.phase2Mode = on;
      this.rebuild();
    }
  }

  /** Force an immediate internal sheet-lightning flash in a north cloud cluster (used during Omen / Hold!). */
  pulseInternal(clusterIdx?: number) {
    this.litWaveIdx = clusterIdx ?? (15 + Math.floor(Math.random() * 8));
    this.litAge = 0;
    this.rebuild();
  }

  private rebuild() {
    this.shellBatch.reset();
    this.coreBatch.reset();
    const dx = Math.sin(this.driftX) * 4.2;

    // 1. In Phase 2, paint vivid warm red-orange fire-sea rifts glowing up through deep cloud gaps!
    if (this.phase2Mode) {
      const pulse = Math.sin(Math.floor(this.t * 8) * 0.7) * 0.5 + 0.5;
      for (let i = 0; i < this.riftGlows.length; i++) {
        const rf = this.riftGlows[i];
        const rx = rf.x + dx * 0.35;
        this.coreBatch.push(rx, -1.6, rf.z, rf.hw, 0.45, rf.hd, 0x9c2808, 0xc8420c);
        this.coreBatch.push(rx + (i & 1 ? 0.9 : -0.9), -1.1, rf.z, rf.hw * 0.58, 0.38, rf.hd * 0.58, pulse > 0.45 ? 0xf27012 : 0xd44c0a, 0xffaa24);
      }
    }

    // 2. Render every stepped voxel thundercloud cluster: flat black bottom + dark outer silhouette + travelling internal lightning core!
    const activeWave = this.litAge < 0.44;
    const waveStep = Math.floor(this.litAge / 0.14); // travels across 3 adjacent clusters!

    for (let i = 0; i < this.clusters.length; i++) {
      const cl = this.clusters[i];
      const cx = cl.cx + dx * (cl.ring === 0 ? 1.0 : 0.45);
      const cy = cl.yOff;
      const cz = cl.cz;

      // Check if internal distant lightning is currently illuminating this cluster's belly/interior
      let litK = 0;
      if (activeWave) {
        const dIdx = Math.abs(i - ((this.litWaveIdx + waveStep) % this.clusters.length));
        if (dIdx === 0) litK = 1.0;
        else if (dIdx === 1) litK = 0.55;
      }

      // Layer A: Wide FLAT BLACK UNDERSIDE (底是平的、黑的 — terrifying storm belly!)
      const flatSide = cl.ring === 0 ? 0x1a1e2c : 0x161a26;
      const flatTop  = cl.ring === 0 ? 0x262c3e : 0x202636;
      const flatBot  = 0x0e1018;
      this.shellBatch.pushBounds(
        cx - cl.hw, cy, cz - cl.hd,
        cx + cl.hw, cy + cl.h * 0.28, cz + cl.hd,
        flatSide, flatTop, flatBot,
      );

      // Layer B: Stepped mid-cloud body (outer silhouette stays DARK, inner core glows when internally lit!)
      const mw = cl.hw * 0.78, md = cl.hd * 0.76;
      const y1 = cy + cl.h * 0.28;
      const y2 = cy + cl.h * 0.68;
      if (litK > 0.25) {
        // Outer dark silhouette cap stays dark while interior core blazes cool electric violet-blue from inside!
        const litHex = litK > 0.7 ? 0x9aa8ff : 0x6270c8;
        const litTop = litK > 0.7 ? 0xd2dcff : 0x8c9af0;
        this.coreBatch.pushBounds(
          cx - mw * 0.92, y1 + 0.1, cz - md * 0.92,
          cx + mw * 0.92, y2 - 0.1, cz + md * 0.92,
          litHex, litTop, 0x8290ea,
        );
        // Dark outer rim brackets flanking the lit interior so the OUTLINE stays dark (云团自己亮，轮廓不亮)!
        this.shellBatch.pushBounds(cx - mw, y1, cz - md, cx - mw * 0.78, y2, cz + md, 0x181c28, 0x242a3c);
        this.shellBatch.pushBounds(cx + mw * 0.78, y1, cz - md, cx + mw, y2, cz + md, 0x181c28, 0x242a3c);
      } else {
        this.shellBatch.pushBounds(
          cx - mw, y1, cz - md,
          cx + mw, y2, cz + md,
          0x22283a, 0x323a52, 0x141822,
        );
      }

      // Layer C: Stepped upper anvil crown (always dark slate-indigo silhouette cap!)
      const cw = cl.hw * 0.48, cd = cl.hd * 0.48;
      this.shellBatch.pushBounds(
        cx - cw, y2, cz - cd,
        cx + cw, cy + cl.h, cz + cd,
        0x283044, 0x3d4864, 0x1c2232,
      );
    }

    this.shellBatch.commit();
    this.coreBatch.commit();
  }

  update(dt: number) {
    this.t += dt;
    this.driftX += dt * (this.phase2Mode ? 0.14 : 0.06);
    this.litAge += dt;
    this.litTimer -= dt;
    if (this.litTimer <= 0) {
      this.litTimer = 2.0 + Math.random() * 1.3;
      this.litWaveIdx = Math.floor(Math.random() * this.clusters.length);
      this.litAge = 0;
    }
    this.stepAcc += dt;
    if (this.stepAcc >= 1 / 12) {
      this.stepAcc = 0;
      this.rebuild();
    }
  }

  dispose() {
    this.shellBatch.dispose();
    this.coreBatch.dispose();
    this.group.parent?.remove(this.group);
  }
}

// ------------------------------------------------------------------ 2. Massive Stepped Rock Pillar Skirt beneath the Stone Terrace
function buildRockPillarSkirt(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'templeRockPillar';
  const batch = new VoxelBoxBatch(96, {
    name: 'templeRockPillarMesh',
    emissive: false,
    shade: true,
    toneMapped: true,
  });

  const x0 = PLAY.x0 - 0.65, x1 = PLAY.x1 + 0.65;
  const z0 = PLAY.z0 - 0.55, z1 = PLAY.z1 + 0.85;
  const cx = (x0 + x1) * 0.5, cz = (z0 + z1) * 0.5;
  const hw = (x1 - x0) * 0.5, hd = (z1 - z0) * 0.5;

  // Massive stepped Han stone & dark bedrock column plunging 36m beneath the courtyard floor!
  const tiers: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [ -0.10,  -2.2, 1.00, 0x5c5448, 0x70685a],
    [ -2.20,  -5.6, 0.94, 0x4b443b, 0x5a5248],
    [ -5.60, -10.4, 0.88, 0x3c3734, 0x49433e],
    [-10.40, -17.0, 0.82, 0x2f2c2e, 0x3a3638],
    [-17.00, -25.5, 0.76, 0x242328, 0x2e2c32],
    [-25.50, -36.0, 0.70, 0x1c1c22, 0x24242c],
  ];
  for (const [yTop, yBot, sc, sideC, topC] of tiers) {
    batch.pushBounds(cx - hw * sc, yBot, cz - hd * sc, cx + hw * sc, yTop, cz + hd * sc, sideC, topC);
  }
  // Jagged vertical rock ribs jutting out along the north/west/east cliff faces so the downward view reads dramatic voxel strata!
  const rng = makeRng(7123);
  for (let i = 0; i < 16; i++) {
    const u = (i / 15) * 2 - 1;
    const rx = cx + u * hw * 0.88;
    const rh = 6 + rng() * 14;
    const rw = 1.1 + rng() * 1.4;
    batch.pushBounds(rx - rw, -0.4 - rh, z0 - 0.9, rx + rw, -0.4, z0 + 0.4, 0x443e38, 0x5c544a);
  }
  for (let i = 0; i < 10; i++) {
    const u = (i / 9) * 2 - 1;
    const rz = cz + u * hd * 0.82;
    const rh = 5 + rng() * 11;
    batch.pushBounds(x0 - 0.8, -0.5 - rh, rz - 1.3, x0 + 0.4, -0.5, rz + 1.3, 0x3f3a36, 0x544d44);
    batch.pushBounds(x1 - 0.4, -0.5 - rh, rz - 1.3, x1 + 0.8, -0.5, rz + 1.3, 0x3f3a36, 0x544d44);
  }

  batch.commit();
  g.add(batch.mesh);
  g.visible = false;
  return g;
}

// ------------------------------------------------------------------ 3. Glowing Cracked Fracture Seam Ring around Terrace Perimeter
function buildFractureSeamRing(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'templeFractureSeam';
  const batch = new VoxelBoxBatch(48, {
    name: 'templeFractureSeamMesh',
    emissive: true,
    shade: false,
    toneMapped: false,
  });
  const x0 = PLAY.x0 - 0.45, x1 = PLAY.x1 + 0.45;
  const z0 = PLAY.z0 - 0.45, z1 = PLAY.z1 + 0.65;
  // Crisp broken electric-amber fracture seams wrapping all four edges of the torn stone slab!
  for (let x = x0; x < x1; x += 3.2) {
    batch.pushBounds(x, -0.18, z0 - 0.24, Math.min(x1, x + 2.4), 0.14, z0 + 0.10, 0xb8a8ff, 0xf2f0ff);
    batch.pushBounds(x, -0.18, z1 - 0.10, Math.min(x1, x + 2.4), 0.14, z1 + 0.24, 0xb8a8ff, 0xf2f0ff);
  }
  for (let z = z0; z < z1; z += 3.2) {
    batch.pushBounds(x0 - 0.24, -0.18, z, x0 + 0.10, 0.14, Math.min(z1, z + 2.4), 0xb8a8ff, 0xf2f0ff);
    batch.pushBounds(x1 - 0.10, -0.18, z, x1 + 0.24, 0.14, Math.min(z1, z + 2.4), 0xb8a8ff, 0xf2f0ff);
  }
  batch.commit();
  g.add(batch.mesh);
  g.visible = false;
  return g;
}

// ------------------------------------------------------------------ 4. High-Speed Downward Rush Streaks (Cloud chunks, embers, edge stones whipping past cam!)
interface RushItem {
  x: number; y: number; z: number;
  vy: number;
  hx: number; hy: number; hz: number;
  kind: 'ember' | 'smoke' | 'cloud' | 'rock';
  col: number;
}

class AscentRushFX {
  readonly mesh: THREE.Mesh;
  private batch: VoxelBoxBatch;
  private items: RushItem[] = [];

  constructor() {
    const cap = Math.max(48, Math.round(110 * Math.max(0.55, effectLimit(100) / 100)));
    this.batch = new VoxelBoxBatch(cap, {
      name: 'ascentRushFX',
      emissive: false,
      shade: true,
      toneMapped: true,
      renderOrder: 13,
    });
    this.mesh = this.batch.mesh;
  }

  spawn(kind: RushItem['kind'], at: THREE.Vector3, vy: number) {
    if (this.items.length >= this.batch.maxBoxes) return;
    if (kind === 'cloud') {
      const w = 1.6 + Math.random() * 3.4;
      const h = 1.2 + Math.random() * 2.2;
      this.items.push({ x: at.x, y: at.y, z: at.z, vy, hx: w, hy: h, hz: w * 0.75, kind, col: Math.random() < 0.5 ? 0x1e2436 : 0x2b3348 });
    } else if (kind === 'rock') {
      const s = 0.18 + Math.random() * 0.28;
      this.items.push({ x: at.x, y: at.y, z: at.z, vy, hx: s, hy: s * 0.85, hz: s, kind, col: Math.random() < 0.5 ? 0x5c5448 : 0x464038 });
    } else if (kind === 'smoke') {
      const s = 0.55 + Math.random() * 0.85;
      this.items.push({ x: at.x, y: at.y, z: at.z, vy, hx: s, hy: s * 1.4, hz: s, kind, col: 0x2c2422 });
    } else {
      const s = 0.08 + Math.random() * 0.08;
      this.items.push({ x: at.x, y: at.y, z: at.z, vy, hx: s, hy: s * 3.2, hz: s, kind, col: Math.random() < 0.5 ? 0xffb428 : 0xff6e14 });
    }
  }

  clear() {
    this.items.length = 0;
    this.batch.reset();
    this.batch.commit();
  }

  update(dt: number) {
    this.batch.reset();
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.y += it.vy * dt;
      if (it.kind === 'rock') it.vy -= 18 * dt;
      if (it.y < -36) {
        this.items.splice(i, 1);
        continue;
      }
      this.batch.push(it.x, it.y, it.z, it.hx, it.hy, it.hz, it.col);
    }
    this.batch.commit();
  }

  dispose() {
    this.batch.dispose();
    this.items.length = 0;
  }
}

// ------------------------------------------------------------------ 5. Wheatfield Blaze + 15 Wind-Sheared Smoke Plumes
function buildWheatfieldBlaze(): Blaze {
  const qRatio = Math.max(0.55, Math.min(1.0, effectLimit(100) / 100));
  const vents: Array<{ x: number; y: number; z: number; w: number; d: number; h: number; n: number }> = [];

  for (let li = 0; li < TEMPLE_FIRE_LINES.length; li++) {
    const line = TEMPLE_FIRE_LINES[li];
    const effStep = line.step / qRatio;
    let k = 0;
    for (let x = line.xMin + effStep * 0.35; x <= line.xMax - effStep * 0.35; x += effStep, k++) {
      // Natural wind-driven gaps & bursts along each fire front (never a uniform picket fence!)
      const gust = Math.sin(x * 0.11 + li * 2.3) + Math.cos(x * 0.23 - li * 1.4) * 0.6;
      if (gust < -0.78) continue;
      const fz = fireLineZ(line, x) + ((k % 3) - 1) * 0.65;
      const wave = 0.5 + 0.5 * Math.sin(x * 0.19 + li * 1.9 + (k & 1) * 0.8);
      const h = (line.hMin + (line.hMax - line.hMin) * wave) * (0.78 + 0.35 * Math.max(0, gust));
      vents.push({
        x, y: line.y, z: fz,
        w: line.w * (0.85 + 0.35 * wave), d: line.d * 1.35, h,
        n: Math.max(7, Math.round(line.n * (0.72 + 0.32 * wave))),
      });
    }
  }
  // Near bluff-slope flames tucked behind the ruined hall breaches
  for (const [bx, by, bz, bh, bw] of [
    [-7.6, -2.2, -21.5, 2.8, 3.0],
    [-4.2, -2.0, -22.0, 3.2, 3.2],
    [-1.2, -1.9, -22.2, 3.5, 3.4],
    [ 1.8, -2.0, -22.0, 3.2, 3.2],
    [ 5.0, -2.2, -21.5, 2.8, 3.0],
    [ 8.2, -2.3, -21.2, 2.6, 2.8],
  ] as const) {
    vents.push({ x: bx, y: by, z: bz, w: bw, d: 1.1, h: bh, n: 10 });
  }

  // Pass empty smoke & sparks: we use SmokePlumeField (15 flat-topped wind-sheared plumes!) & BuoyantSparks!
  const blaze = new Blaze(vents, 0.72, [], [-95, 95, -110, -24], 0);
  blaze.g.name = 'templeWheatBlaze';
  blaze.g.traverse(o => { o.userData.noBatch = true; });
  blaze.update(0.016, 0);
  return blaze;
}

function buildWheatfieldSmokePlumes(): SmokePlumeField {
  // 15 staggered smoke columns rising across the entire wheatfield sea (narrow at base, fire-lit orange-red underneath, wind-sheared flat at top!)
  const specs: SmokeEmitterSpec[] = [
    { x: -42, y: TEMPLE_VALLEY_Y + 1.4, z: -34, baseW: 2.0, ceilingH: 17.5, windX: 2.2, windZ: -0.3, puffs: 14 },
    { x: -18, y: TEMPLE_VALLEY_Y + 1.5, z: -32, baseW: 2.2, ceilingH: 19.0, windX: 2.4, windZ: -0.2, puffs: 15 },
    { x:  12, y: TEMPLE_VALLEY_Y + 1.4, z: -35, baseW: 1.9, ceilingH: 16.5, windX: 2.1, windZ: -0.3, puffs: 13 },
    { x: -24, y: TEMPLE_VALLEY_Y + 1.5, z: -47, baseW: 2.4, ceilingH: 21.0, windX: 2.5, windZ: -0.3, puffs: 15 },
    { x:   6, y: TEMPLE_VALLEY_Y + 1.5, z: -45, baseW: 2.6, ceilingH: 23.0, windX: 2.7, windZ: -0.2, puffs: 16 },
    { x:  36, y: TEMPLE_VALLEY_Y + 1.6, z: -48, baseW: 2.5, ceilingH: 22.0, windX: 2.6, windZ: -0.3, puffs: 15 },
    { x:  58, y: TEMPLE_VALLEY_Y + 1.4, z: -44, baseW: 2.1, ceilingH: 18.0, windX: 2.3, windZ: -0.4, puffs: 12 },
    { x: -64, y: TEMPLE_VALLEY_Y + 1.6, z: -62, baseW: 2.8, ceilingH: 24.5, windX: 2.8, windZ: -0.3, puffs: 14 },
    { x: -32, y: TEMPLE_VALLEY_Y + 1.6, z: -63, baseW: 3.0, ceilingH: 26.0, windX: 3.0, windZ: -0.2, puffs: 15 },
    { x:  -6, y: TEMPLE_VALLEY_Y + 1.5, z: -66, baseW: 2.7, ceilingH: 24.0, windX: 2.7, windZ: -0.3, puffs: 14 },
    { x:  24, y: TEMPLE_VALLEY_Y + 1.6, z: -62, baseW: 2.5, ceilingH: 22.5, windX: 2.6, windZ: -0.3, puffs: 13 },
    { x: -42, y: TEMPLE_VALLEY_Y + 1.6, z: -80, baseW: 3.2, ceilingH: 27.5, windX: 3.2, windZ: -0.3, puffs: 13 },
    { x:  14, y: TEMPLE_VALLEY_Y + 1.6, z: -79, baseW: 3.4, ceilingH: 28.5, windX: 3.1, windZ: -0.3, puffs: 14 },
    { x:  62, y: TEMPLE_VALLEY_Y + 1.6, z: -82, baseW: 3.1, ceilingH: 26.5, windX: 3.0, windZ: -0.3, puffs: 13 },
    { x: -12, y: TEMPLE_VALLEY_Y + 1.6, z: -98, baseW: 3.8, ceilingH: 31.0, windX: 3.5, windZ: -0.4, puffs: 14 },
  ];
  return new SmokePlumeField(specs, { name: 'templeWheatSmokePlumes' });
}

// ------------------------------------------------------------------ 6. Architectural Voxel Builders (Main Hall, Cloisters, Bronze Bell, Phase 2 Rubble)
interface FallChunk {
  obj: THREE.Object3D;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  floorY: number;
  done: boolean;
  scars?: [number, number];
}

function buildPermanentHallBase(): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  for (const [a, b] of [[-94, -18], [18, 94]] as const) {
    bx(a, 0, -15, b, 3, 11, HC.stoneD);
    bx(a, 4, -15, b, 4, 11, HC.slab);
    bx(a, 4, 9, b, 4, 11, HC.stoneL);
    const s0 = a < 0 ? a : b - 18;
    const s1 = a < 0 ? a + 18 : b;
    bx(s0, 5, -15, s1, 8, -11, HC.earthD);
    bx(s0, 9, -15, s1, 9, -11, HC.stone);
  }
  for (const cx of [-76, -44, -18, 18, 44, 76]) {
    bx(cx - 3, 0, 5, cx + 3, 4, 11, HC.stoneD);
    bx(cx - 2, 5, 6, cx + 2, 5, 10, HC.stoneL);
    bx(cx - 1, 6, 7, cx + 1, 8, 9, HC.redD);
    bx(cx - 1, 9, 7, cx, 10, 9, HC.char);
  }
  const g = finishVox(w);
  g.position.set(0, 0, -14.2);
  g.name = 'templeHallBase';
  return g;
}

function stampMainDoubleRoofHalf(w: VoxWorld, ox: number, oy: number, oz: number, side: -1 | 1) {
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const hw = 25;
  bx(ox - hw, oy, oz - 15, ox + hw, oy + 2, oz - 11, HC.woodD);
  bx(ox - hw, oy, oz + 10, ox + hw, oy + 2, oz + 14, HC.woodD);
  bx(ox - hw, oy + 1, oz + 14, ox + hw, oy + 1, oz + 14, HC.redD);
  for (let x = -hw + 4; x <= hw - 4; x += 12) bx(ox + x - 1, oy, oz - 14, ox + x + 1, oy + 2, oz + 13, HC.wood);

  const lowTiers: ReadonlyArray<readonly [number, number, number, number]> = [[0, 3, 17, 3], [2, 6, 13, 3], [4, 9, 10, 2]];
  for (let ti = 0; ti < lowTiers.length; ti++) {
    const [ins, yb, zh, th] = lowTiers[ti];
    const x0 = ox + (side < 0 ? -hw + ins : -hw);
    const x1 = ox + (side > 0 ? hw - ins : hw);
    bx(x0, oy + yb, oz - zh, x1, oy + yb + th - 1, oz + zh, ti % 2 === 0 ? HC.tile : HC.tileD);
    for (let x = x0 + 2; x <= x1 - 2; x += 3) bx(x, oy + yb + th - 1, oz - zh, x, oy + yb + th - 1, oz + zh, HC.tileL);
  }

  const ux0 = ox + (side < 0 ? -hw + 6 : -hw);
  const ux1 = ox + (side > 0 ? hw - 6 : hw);
  bx(ux0, oy + 11, oz - 9, ux1, oy + 18, oz + 9, HC.earthD);
  bx(ux0, oy + 11, oz + 9, ux1, oy + 18, oz + 9, HC.redD);
  for (let x = ux0 + 2; x <= ux1 - 2; x += 8) {
    bx(x, oy + 11, oz + 9, x + 1, oy + 18, oz + 10, HC.woodD);
    bx(x, oy + 11, oz - 10, x + 1, oy + 18, oz - 9, HC.woodD);
  }
  bx(ux0 - 1, oy + 18, oz - 10, ux1 + 1, oy + 19, oz + 10, HC.woodD);

  const upTiers: ReadonlyArray<readonly [number, number, number, number]> = [[4, 20, 13, 3], [7, 23, 10, 3], [10, 26, 7, 3], [13, 29, 4, 3]];
  for (let ti = 0; ti < upTiers.length; ti++) {
    const [ins, yb, zh, th] = upTiers[ti];
    const x0 = ox + (side < 0 ? -hw + ins : -hw);
    const x1 = ox + (side > 0 ? hw - ins : hw);
    bx(x0, oy + yb, oz - zh, x1, oy + yb + th - 1, oz + zh, ti % 2 === 0 ? HC.tile : HC.tileD);
    for (let x = x0 + 2; x <= x1 - 2; x += 3) bx(x, oy + yb + th - 1, oz - zh, x, oy + yb + th - 1, oz + zh, HC.tileL);
  }

  const rx0 = ox + (side < 0 ? -hw + 13 : -hw);
  const rx1 = ox + (side > 0 ? hw - 13 : hw);
  bx(rx0, oy + 32, oz - 1, rx1, oy + 34, oz + 1, HC.tileD);
  bx(rx0, oy + 35, oz, rx1, oy + 35, oz, HC.tileL);
  const finX = side < 0 ? rx0 : rx1 - 2;
  bx(finX, oy + 33, oz - 2, finX + 2, oy + 39, oz + 2, HC.tileD);
  bx(finX, oy + 39, oz - 1, finX + 2, oy + 39, oz + 1, HC.stoneL);

  if (side < 0) {
    w.box(ox + 2, oy + 2, oz - 16, ox + 25, oy + 36, oz + 13, null);
    w.box(ox - 4, oy + 8, oz - 12, ox + 2, oy + 28, oz + 9, null);
    for (const rz of [-8, -2, 4, 9]) bx(ox - 3, oy + 18, oz + rz, ox + 12, oy + 19, oz + rz + 1, HC.char);
    bx(ox + 1, oy + 3, oz + 6, ox + 22, oy + 4, oz + 8, HC.char);
    bx(ox - 5, oy + 8, oz - 10, ox - 4, oy + 27, oz + 7, BREACH_RIM_WARM, 1);
    bx(ox + 1, oy + 2, oz - 12, ox + 24, oy + 3, oz - 9, BREACH_RIM_DARK, 1);
  } else {
    w.box(ox - 25, oy + 5, oz - 15, ox - 9, oy + 36, oz + 10, null);
    for (const rz of [-6, 1, 7]) bx(ox - 18, oy + 18, oz + rz, ox - 8, oy + 19, oz + rz + 1, HC.char);
    bx(ox - 9, oy + 6, oz - 11, ox - 8, oy + 28, oz + 6, BREACH_RIM_WARM, 1);
    bx(ox - 24, oy + 4, oz - 12, ox - 9, oy + 5, oz - 9, BREACH_RIM_DARK, 1);
  }

  const bX = side < 0 ? -12 : 4;
  bx(ox + bX, oy - 12, oz + 14, ox + bX + 5, oy - 1, oz + 14, HC.yel);
  bx(ox + bX + 2, oy - 10, oz + 15, ox + bX + 3, oy - 3, oz + 15, HC.ink);
}

function stampHallWing(w: VoxWorld, ox: number, oy: number, oz: number, side: -1 | 1) {
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  bx(ox - 23, oy, oz - 14, ox + 23, oy + 25, oz - 11, HC.earth);
  for (let y = 5; y < 25; y += 5) bx(ox - 23, oy + y, oz - 11, ox + 23, oy + y, oz - 11, HC.earthD);

  const h0 = ox + (side < 0 ? 1 : -15);
  const h1 = ox + (side < 0 ? 15 : -1);
  w.box(h0, oy + 8, oz - 15, h1, oy + 22, oz - 10, null);
  w.box(h0 + 3, oy + 6, oz - 15, h1 - 2, oy + 8, oz - 10, null);
  bx(h0 - 1, oy + 8, oz - 14, h0 - 1, oy + 21, oz - 11, HC.char);
  bx(h1 + 1, oy + 8, oz - 14, h1 + 1, oy + 21, oz - 11, HC.char);
  bx(h0 - 1, oy + 9, oz - 12, h0 - 1, oy + 20, oz - 11, BREACH_RIM_WARM, 1);
  bx(h1 + 1, oy + 9, oz - 12, h1 + 1, oy + 20, oz - 11, BREACH_RIM_WARM, 1);

  bx(ox - 24, oy + 25, oz - 16, ox + 24, oy + 27, oz + 13, HC.woodD);
  bx(ox - 25, oy + 28, oz - 17, ox + 25, oy + 30, oz + 14, HC.tile);
  for (let x = -23; x <= 23; x += 3) bx(ox + x, oy + 30, oz - 17, ox + x, oy + 30, oz + 14, HC.tileL);
  bx(ox - 22, oy + 31, oz - 13, ox + 22, oy + 33, oz + 10, HC.tileD);
  bx(ox - 19, oy + 34, oz - 9, ox + 19, oy + 36, oz + 6, HC.tile);
  bx(ox - 16, oy + 37, oz - 3, ox + 16, oy + 39, oz + 2, HC.tileD);

  if (side > 0) {
    w.box(ox + 2, oy + 25, oz - 18, ox + 26, oy + 41, oz + 16, null);
    w.box(ox - 6, oy + 30, oz - 2, ox + 3, oy + 41, oz + 16, null);
    w.box(ox + 8, oy + 14, oz - 15, ox + 24, oy + 25, oz - 10, null);
    for (const rz of [-10, -2, 6, 11]) bx(ox - 4, oy + 26, oz + rz, ox + 10, oy + 27, oz + rz + 1, HC.char);
    bx(ox + 2, oy + 22, oz + 8, ox + 13, oy + 24, oz + 12, HC.char);
    bx(ox + 8, oy + 19, oz + 9, ox + 16, oy + 21, oz + 12, HC.tileD);
    bx(ox + 8, oy + 14, oz - 14, ox + 22, oy + 15, oz - 11, BREACH_RIM_WARM, 1);
  }
}

function buildMainRoofHalf(side: -1 | 1): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  stampMainDoubleRoofHalf(w, 0, 0, 0, side);
  const g = finishVox(w);
  g.position.set(side * 3.5, 4.2, -14.5);
  g.name = side < 0 ? 'templeRoofL' : 'templeRoofR';
  return g;
}

function buildHallWing(side: -1 | 1): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  stampHallWing(w, 0, 0, 0, side);
  const g = finishVox(w);
  g.position.set(side * 10.2, 0.70, -14.5);
  g.name = side < 0 ? 'templeWingW' : 'templeWingE';
  return g;
}

function buildStandingColumn(heightVox: number, broken = false): (w: VoxWorld) => void {
  return (w: VoxWorld) => {
    w.box(-4, 0, -4, 4, 2, 4, HC.stoneD);
    w.box(-3, 3, -3, 3, 3, 3, HC.stoneL);
    w.box(-2, 4, -1, 2, heightVox, 1, HC.red);
    w.box(-1, 4, -2, 1, heightVox, 2, HC.red);
    w.box(-2, 4, -1, 2, 7, 1, HC.redD);
    w.box(-1, 4, -2, 1, 7, 2, HC.redD);
    if (broken) {
      w.box(-2, heightVox - 2, -1, 1, heightVox + 2, 1, HC.char);
      w.box(-1, heightVox + 1, -2, 1, heightVox + 3, 0, HC.charL);
    } else {
      w.box(-4, heightVox + 1, -4, 4, heightVox + 3, 4, HC.woodD);
      w.box(-6, heightVox + 4, -2, 6, heightVox + 5, 2, HC.wood);
    }
  };
}

function buildCloisterRoofHalf(side: -1 | 1, zCenter: number): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  bx(-8, 0, -15, 8, 2, 15, HC.woodD);
  bx(-10, 3, -15, 10, 5, 15, HC.tile);
  for (let z = -14; z <= 14; z += 3) bx(-10, 5, z, 10, 5, z, HC.tileL);
  const hi0 = side < 0 ? -10 : -1, hi1 = side < 0 ? 1 : 10;
  bx(hi0, 6, -15, hi1, 8, 15, HC.tileD);
  const g = finishVox(w);
  g.position.set(side * 14.3, 2.95, zCenter);
  return g;
}

function buildGreatBronzeBell(): THREE.Group {
  const w = new VoxWorld(BELL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  bx(-11, -3, -2, -8, 3, 2, BELL_C.dark);
  bx(-11, -2, -1, -9, 2, 1, BELL_C.gilt);
  bx(-8, -5, -5, -4, 5, 5, BELL_C.body);
  bx(-8, 4, -4, -4, 5, 4, BELL_C.lit);
  bx(-6, -5, -5, -6, 5, 5, BELL_C.patina);
  bx(-4, -6, -6, 5, 6, 6, BELL_C.body);
  bx(-4, -5, -7, 5, 5, 7, BELL_C.body);
  bx(-4, -7, -5, 5, 7, 5, BELL_C.body);
  bx(-3, 6, -5, 4, 7, 5, BELL_C.lit);
  for (const gx of [-1, 3]) {
    bx(gx, -7, -5, gx, 7, 5, BELL_C.patina);
    bx(gx, -5, -7, gx, 5, 7, BELL_C.patina);
  }
  for (const sx of [-3, 0, 2]) {
    for (const sz of [-4, 0, 4]) {
      bx(sx, 7, sz, sx, 7, sz, BELL_C.gilt);
      bx(sx, sz, 7, sx, sz, 7, BELL_C.gilt);
    }
  }
  bx(5, -8, -6, 9, 8, 6, BELL_C.dark);
  bx(5, -6, -8, 9, 6, 8, BELL_C.dark);
  bx(5, -7, -7, 9, 7, 7, BELL_C.body);
  bx(6, 7, -6, 8, 8, 6, BELL_C.lit);
  bx(9, -7, -5, 9, 7, 5, BELL_C.gilt);
  bx(9, -5, -7, 9, 5, 7, BELL_C.gilt);
  w.box(5, -5, -5, 9, 5, 5, null);
  bx(4, -5, -5, 4, 5, 5, BELL_C.deep);

  const inner = finishVox(w);
  const pivot = new THREE.Group();
  pivot.name = 'templeBronzeBell';
  pivot.add(inner);
  pivot.position.set(BELL_START.x, 0.78, BELL_START.z);
  pivot.rotation.set(0.08, -0.35, -0.06);
  return pivot;
}

function buildPhase2RubbleCovers(): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  const cx = (m: number) => Math.round(m / HALL_VOX);
  const fallenBeam = (wx: number, wz: number, halfLen: number, withRedCol: boolean) => {
    const X = cx(wx), Z = cx(wz);
    bx(X - halfLen, 0, Z - 4, X + halfLen, 2, Z + 4, HC.tileD);
    bx(X - halfLen + 2, 3, Z - 3, X + halfLen - 2, 4, Z + 3, HC.tile);
    bx(X - halfLen - 2, 1, Z - 2, X + halfLen + 2, 4, Z + 1, HC.char);
    bx(X - halfLen, 5, Z - 1, X + halfLen - 1, 5, Z + 1, HC.charL);
    if (withRedCol) {
      bx(X - 5, 0, Z + 2, X + 6, 3, Z + 5, HC.redD);
      bx(X - 4, 4, Z + 3, X + 5, 4, Z + 4, HC.red);
      bx(X + 5, 0, Z + 2, X + 6, 3, Z + 5, HC.char);
    }
  };
  fallenBeam(-5.2, -10.6, 13, true);
  fallenBeam(5.4, -10.4, 13, true);
  fallenBeam(-10.6, -4.4, 9, true);
  fallenBeam(10.6, -4.4, 9, true);
  const g = finishVox(w);
  g.visible = false;
  g.name = 'templePhase2Rubble';
  return g;
}

function buildPhase1StaticHall(): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const cx = (m: number) => Math.round(m / HALL_VOX);
  const cy = (m: number) => Math.round(m / HALL_VOX);
  const cz = (m: number) => Math.round(m / HALL_VOX);

  stampMainDoubleRoofHalf(w, cx(-3.5), cy(4.2), cz(-14.5), -1);
  stampMainDoubleRoofHalf(w, cx( 3.5), cy(4.2), cz(-14.5),  1);
  stampHallWing(w, cx(-10.2), cy(0.70), cz(-14.5), -1);
  stampHallWing(w, cx( 10.2), cy(0.70), cz(-14.5),  1);

  bx(cx(-2.6), cy(0.70), cz(-16.1), cx(-2.2), cy(3.9), cz(-15.7), HC.char);
  bx(cx( 2.2), cy(0.70), cz(-16.1), cx( 2.6), cy(3.9), cz(-15.7), HC.char);
  bx(cx(-2.3), cy(1.00), cz(-16.0), cx(-2.2), cy(3.6), cz(-15.8), BREACH_RIM_WARM, 1);
  bx(cx( 2.2), cy(1.00), cz(-16.0), cx( 2.3), cy(3.6), cz(-15.8), BREACH_RIM_WARM, 1);

  for (const side of [-1, 1] as const) {
    const ox = cx(side * 14.3), oy = cy(2.95), oz = cz(-5.8);
    bx(ox - 8, oy, oz - 32, ox + 8, oy + 2, oz + 30, HC.woodD);
    bx(ox - 10, oy + 3, oz - 33, ox + 10, oy + 5, oz + 31, HC.tile);
    for (let z = -31; z <= 29; z += 3) bx(ox - 10, oy + 5, oz + z, ox + 10, oy + 5, oz + z, HC.tileL);
    const hi0 = ox + (side < 0 ? -10 : -1), hi1 = ox + (side < 0 ? 1 : 10);
    bx(hi0, oy + 6, oz - 32, hi1, oy + 8, oz + 30, HC.tileD);
  }

  const addCol = (wx: number, wz: number, yBase: number, topH: number, broken = false) => {
    const x = cx(wx), z = cz(wz), yb = cy(yBase);
    bx(x - 2, yb, z - 2, x + 2, yb + 1, z + 2, HC.stoneD);
    bx(x - 1, yb + 2, z - 1, x + 1, yb + topH, z + 1, HC.red);
    bx(x - 1, yb + 2, z - 1, x + 1, yb + 4, z + 1, HC.redD);
    if (broken) {
      bx(x - 1, yb + topH, z - 1, x, yb + topH + 2, z + 1, HC.char);
      bx(x, yb + topH + 1, z - 1, x + 1, yb + topH + 1, z, HC.charL);
    } else {
      bx(x - 2, yb + topH + 1, z - 2, x + 2, yb + topH + 2, z + 2, HC.woodD);
    }
  };
  for (const wx of [-10.6, -6.2, -2.5, 2.5]) addCol(wx, -13.0, 0.70, 23, false);
  addCol( 6.2, -13.0, 0.70, 12, true);
  addCol(10.6, -13.0, 0.70,  9, true);
  for (const wz of [-9.2, -5.6, -2.4, 3.4]) {
    addCol(-13.6, wz, 0, 18, false);
    addCol( 13.6, wz, 0, 18, false);
  }

  const g = finishVox(w, 1.35);
  g.name = 'templePhase1Static';
  return g;
}

// ------------------------------------------------------------------ 7. Hero & Boss Cutscene Acting Poses during the 11s Ascent
function applyHeroAscentPose(a: BattleActor, shiftT: number) {
  const b = a.bones;
  for (const k of Object.keys(b)) b[k].rotation.set(0, 0, 0);
  a.body.position.set(0, 0, 0);
  a.body.rotation.set(0, 0, 0);
  a.yaw = Math.PI; // face North toward Shi Lei & the burning vista!

  const setR = (name: string, rx: number, ry = 0, rz = 0) => {
    const bn = b[name];
    if (bn) bn.rotation.set(rx, ry, rz);
  };

  if (shiftT < 2.4) {
    // Omen & Cleave: poised low combat guard, right hand on hilt, left palm guarding chest
    a.body.position.y = -0.06;
    setR('spine', 0.14); setR('chest', 0.08, -0.18);
    setR('legL', -0.26, 0, 0.08); setR('shinL', 0.44);
    setR('legR', 0.22, 0, -0.08); setR('shinR', 0.30);
    setR('armR', -0.55, 0.2, 0.15); setR('foreR', -0.75);
    setR('armL', -0.45, -0.25, -0.18); setR('foreL', -0.95);
    const wind = Math.sin(shiftT * 9.0) * 0.18;
    for (const rn of ['bfA1', 'bfB1', 'hrA1']) setR(rn, 0.35 + wind, 0, 0.12);
    for (const rn of ['bfA2', 'bfB2', 'hrA2']) setR(rn, 0.25 - wind, 0, 0.08);
  } else if (shiftT < 4.4) {
    // Liftoff: violent quake! Hero ducks low & presses left hand onto her bamboo hat brim!
    const vib = Math.sin(shiftT * 38) * 0.04;
    a.body.position.y = -0.24 + vib;
    setR('spine', 0.36); setR('chest', 0.18, -0.12); setR('head', -0.12);
    setR('legL', -0.68, 0, 0.18); setR('shinL', 1.15);
    setR('legR', 0.42, 0, -0.18); setR('shinR', 0.72);
    // Left arm lifted sharply to hold bamboo hat brim!
    setR('armL', -2.25, -0.28, -0.35); setR('foreL', -1.05, 0, 0.35);
    setR('armR', 0.32, 0, 0.38); setR('foreR', -0.55);
    const gust = Math.sin(shiftT * 18) * 0.28;
    for (const rn of ['bfA1', 'bfB1', 'hrA1']) setR(rn, 0.85 + gust, 0, 0.22);
    for (const rn of ['bfA2', 'bfB2', 'hrA2']) setR(rn, 0.65 - gust, 0, -0.15);
    if (b.cape) setR('cape', 0.75 + gust * 0.5);
  } else if (shiftT < 6.9) {
    // Acceleration: rocketing upward! Hair, blindfold tails & sash whip sharply UPWARD in gale updraft!
    const flutter = Math.sin(shiftT * 28) * 0.32;
    const flutter2 = Math.cos(shiftT * 34) * 0.26;
    a.body.position.y = -0.16;
    setR('spine', 0.28); setR('chest', 0.12, -0.14); setR('head', -0.22); // tilts up watching cloud belly!
    setR('legL', -0.54, 0, 0.20); setR('shinL', 0.90);
    setR('legR', 0.36, 0, -0.20); setR('shinR', 0.60);
    setR('armL', -2.05, -0.2, -0.25); setR('foreL', -0.95);
    setR('armR', 0.45, 0.12, 0.42); setR('foreR', -0.45);
    // Dramatic upward-whipped ribbons & white hair!
    setR('bfA1', 2.05 + flutter, 0, 0.35); setR('bfA2', 0.45 + flutter2, 0, -0.25); setR('bfA3', 0.35 - flutter);
    setR('bfB1', 1.95 - flutter, 0, -0.35); setR('bfB2', 0.42 - flutter2, 0, 0.25);
    setR('hrA1', 1.85 + flutter * 0.8); setR('hrA2', 0.55 + flutter2 * 0.6); setR('hrA3', 0.35 - flutter * 0.5);
    if (b.cape) setR('cape', 1.45 + flutter * 0.5);
    if (b.sashT) setR('sashT', -1.25 + flutter2 * 0.5);
  } else if (shiftT < 8.4) {
    // Cloud Punch-Through: deep tight wind-cutting crouch, low center of gravity!
    const fl = Math.sin(shiftT * 36) * 0.36;
    a.body.position.y = -0.34;
    setR('spine', 0.54); setR('chest', 0.28, -0.22); setR('head', -0.35);
    setR('legL', -0.92, 0, 0.24); setR('shinL', 1.45);
    setR('legR', 0.55, 0, -0.24); setR('shinR', 0.95);
    setR('armL', -1.85, -0.3, -0.32); setR('foreL', -1.15);
    setR('armR', 0.72, 0.22, 0.55); setR('foreR', -0.35);
    setR('bfA1', 2.25 + fl, 0, 0.4); setR('bfA2', 0.5 - fl);
    setR('bfB1', 2.15 - fl, 0, -0.4); setR('bfB2', 0.45 + fl);
    setR('hrA1', 2.05 + fl * 0.7); setR('hrA2', 0.6 - fl * 0.6);
    if (b.cape) setR('cape', 1.65 + fl * 0.4);
  } else if (shiftT < 9.4) {
    // Hard Brake: absorbs overshoot stop jolt then rises tall into battle stance!
    const u = clamp01((shiftT - 8.4) / 1.0);
    const jolt = Math.sin(u * Math.PI) * 0.22;
    a.body.position.y = -0.28 * (1 - u) - jolt * 0.5;
    setR('spine', 0.42 * (1 - u) + 0.10); setR('chest', 0.14 * (1 - u), -0.15);
    setR('legL', -0.75 * (1 - u) - 0.22, 0, 0.16); setR('shinL', 1.2 * (1 - u) + 0.35);
    setR('legR', 0.45 * (1 - u) + 0.18, 0, -0.16); setR('shinR', 0.75 * (1 - u) + 0.25);
    setR('armL', -1.2 * (1 - u) - 0.3, -0.15, -0.18); setR('foreL', -0.85);
    setR('armR', 0.35, 0.15, 0.32); setR('foreR', -0.45);
    const settle = (1 - u) * 1.4;
    for (const rn of ['bfA1', 'bfB1', 'hrA1']) setR(rn, 0.35 + settle);
  } else {
    // Hero Hold (9.4-10.6s): calm lethal stance facing Shi Lei atop the lightning-ringed cloud pillar!
    const br = Math.sin(shiftT * 3.0) * 0.03;
    a.body.position.y = -0.04;
    setR('spine', 0.10 + br); setR('chest', 0.04, -0.24); setR('head', -0.06, 0.18);
    setR('legL', -0.22, 0, 0.10); setR('shinL', 0.34);
    setR('legR', 0.18, 0, -0.10); setR('shinR', 0.24);
    setR('armL', -0.32, -0.2, -0.18); setR('foreL', -0.88);
    setR('armR', 0.26, 0.18, 0.34); setR('foreR', -0.35);
    const drift = Math.sin(shiftT * 7.5) * 0.18;
    setR('bfA1', 0.55 + drift, 0, 0.16); setR('bfB1', 0.48 - drift, 0, -0.16);
    setR('hrA1', 0.42 + drift * 0.7);
  }
}

function applyBossChannelPose(a: BattleActor, shiftT: number) {
  const b = a.bones;
  for (const k of Object.keys(b)) b[k].rotation.set(0, 0, 0);
  a.body.position.set(0, 0, 0);
  a.body.rotation.set(0, 0, 0);
  a.yaw = 0; // face South toward Liu Bai & camera!
  const setR = (name: string, rx: number, ry = 0, rz = 0) => {
    const bn = b[name];
    if (bn) bn.rotation.set(rx, ry, rz);
  };
  if (shiftT < 1.2) {
    // Slamming staff into the temple stone!
    const u = clamp01(shiftT / 0.55);
    setR('spine', 0.22 * u); setR('chest', 0.12 * u, 0.15);
    setR('armR', -1.8 + 1.45 * u, 0, -0.25); setR('foreR', -0.45);
    setR('armL', -0.5, 0, 0.35); setR('foreL', -0.75);
  } else {
    // Raising thunder staff skyward, channeling the ascent & calling sky lightning onto staff tip!
    const pulse = Math.sin(shiftT * 10.0) * 0.08;
    a.body.position.y = shiftT > 2.4 && shiftT < 8.8 ? 0.18 + Math.sin(shiftT * 5) * 0.06 : 0;
    setR('spine', -0.14); setR('chest', -0.10, -0.12); setR('head', -0.28);
    setR('armR', -2.65 + pulse, 0.1, -0.32); setR('foreR', -0.22);
    setR('armL', -1.95 - pulse, -0.15, 0.42); setR('foreL', -0.42);
    setR('legL', -0.16, 0, 0.14); setR('legR', 0.16, 0, -0.14);
  }
}

// ------------------------------------------------------------------ 8. Main TempleSetpiece Controller
export class TempleSetpiece {
  private group = new THREE.Group();
  private nearDynamicGroup = new THREE.Group();
  private midDynamicGroup = new THREE.Group();

  private lightning: LightningSystem;
  private clouds: ThundercloudCanopy;
  private pillarSkirt: THREE.Group;
  private fractureRim: THREE.Group;
  private rushFx: AscentRushFX;

  private fieldBlaze: Blaze;
  private fieldSmoke: SmokePlumeField;
  private fieldSparks: BuoyantSparks;
  private burnWood: BurningWoodSystem;
  private fireLight: SteppedFireLight;

  private hallBase: THREE.Group;
  private p1Static: THREE.Group | null = null;
  private roofL: THREE.Group | null = null;
  private roofR: THREE.Group | null = null;
  private wingW: THREE.Group | null = null;
  private wingE: THREE.Group | null = null;
  private cloisterRoofs: THREE.Group[] = [];
  private bellGroup: THREE.Group;
  private rubbleGroup: THREE.Group;

  // References to external vista & farHorizon layers on host.root for 3-tier vertical parallax!
  private vistaNear: THREE.Object3D | null = null;
  private vistaMid: THREE.Object3D | null = null;
  private vistaFar: THREE.Object3D | null = null;
  private farHorizonObjs: THREE.Object3D[] = [];
  private baseMood: Mood | null = null;
  private stormDarkMood: Mood | null = null;
  private cloudInteriorMood: Mood | null = null;
  private phase2CoolMood: Mood | null = null;

  private p1ColSolids: Solid[] = [];
  private hallPieces: Piece[] = [];
  private cloisterPiecesW: Piece[] = [];
  private cloisterPiecesE: Piece[] = [];
  private bellSolid: Solid;
  private p2Solids: Solid[] = [];
  private fallChunks: FallChunk[] = [];
  private warnTeles: Tele[] = [];

  private blazeT = 0;
  private sparkAcc = 0;
  private rushAcc = 0;
  private rumbleAcc = 0;
  private p2BoltTimer = 2.8;
  private bellShakeT = 0;
  private bellRingCd = 0;
  private bellRestingPos = BELL_START.clone();

  // Virtual ascent state (0 = ground, 78 = rock pillar summit inside thunderclouds!)
  riseDist = 0;
  elevated = false;

  // Intro camera reveal (~2.20s, skippable after 0.25s)
  introActive = false;
  introT = 0;
  private readonly introDur = 2.20;

  // Phase-2 Vertical Ascent Setpiece (10.6s, skippable after 0.45s)
  shiftActive = false;
  shifted = false;
  shiftT = 0;
  private readonly shiftDur = 10.60;

  // Boss-Death Descent back to Ground (~1.15s during slowmo!)
  descentActive = false;
  descended = false;
  private descentT = 0;
  private readonly descentDur = 1.10;
  private descentFlashed = false;

  // Timeline event flags
  private omenBoltFired = [false, false, false];
  private perimeterTraced = false;
  private cleaveFired = false;
  private hallDropped = false;
  private bellStruck = false;
  private bellSettled = false;
  private bellBounceDone = 0;
  private cloistersDropped = false;
  private rubbleSettled = false;
  private cloudStrobe1 = false;
  private cloudStrobe2 = false;
  private brakeThud = false;
  private holdBoltFired = false;
  private holdBolt2Fired = false;
  private qteFired = [false, false, false, false];
  private activeMoodKey: 'base' | 'omen' | 'cloud' | 'p2' = 'base';

  constructor(private host: TempleHost, playIntro: boolean) {
    this.group.name = 'templeSetpiece';
    this.nearDynamicGroup.name = 'templeNearDynamic';
    this.midDynamicGroup.name = 'templeMidDynamic';

    // Capture base mood & build storm / cloud / cool-Phase-2 lighting moods
    const m0 = host.stageMood();
    if (m0) {
      this.baseMood = { ...m0, skyStyle: m0.skyStyle ? { ...m0.skyStyle } : undefined };
      this.stormDarkMood = {
        ...m0,
        bg: 0x1d1a26, fog: 0x26202e,
        hemiSky: 0x565c7c, hemiGround: 0x3a261e, hemiI: m0.hemiI * 0.74,
        key: 0x9aa4cc, keyI: m0.keyI * 0.68,
        skyTop: 0x0c0e1c, skyMid: 0x1d2034, skyHor: 0x5c3e3a,
        skyStyle: m0.skyStyle ? { ...m0.skyStyle, horGlow: 0x8e4828, cloudCol: 0x161824, cloudTop: 0x24283a, cloudLit: 0x7c5868 } : undefined,
      };
      this.cloudInteriorMood = {
        ...m0,
        bg: 0x0b0f1d, fog: 0x101628,
        hemiSky: 0x3a4a7a, hemiGround: 0x181c2c, hemiI: m0.hemiI * 0.56,
        key: 0x7a92d8, keyI: m0.keyI * 0.52,
        skyTop: 0x070a14, skyMid: 0x10162a, skyHor: 0x1e2842,
        skyStyle: m0.skyStyle ? { ...m0.skyStyle, horGlow: 0x263250, cloudCol: 0x101420, cloudTop: 0x1c2234, cloudLit: 0x485888 } : undefined,
      };
      // Phase 2 atop the rock pillar: distinctly COOLER storm-indigo/slate tier vs Phase 1 warm golden dusk!
      this.phase2CoolMood = {
        ...m0,
        bg: 0x141b30, fog: 0x1d2640,
        hemiSky: 0x7892cc, hemiGround: 0x323044, hemiI: m0.hemiI * 0.96,
        key: 0xb6ccf8, keyI: m0.keyI * 0.92,
        moon: 0x8ca8e8, moonI: Math.max(0.45, m0.moonI * 1.15),
        skyTop: 0x080d1e, skyMid: 0x162242, skyHor: 0x384b76,
        skyStyle: m0.skyStyle ? { ...m0.skyStyle, horGlow: 0x4c5e8a, groundCol: 0x182032, cloudCol: 0x161c2e, cloudTop: 0x2a3450, cloudLit: 0x7486c2 } : undefined,
      };
    }

    // Grab external parallax vista groups built by temple_vista.ts & farHorizon.ts
    this.vistaNear = host.root.getObjectByName('templeVistaNear') ?? null;
    this.vistaMid  = host.root.getObjectByName('templeVistaMid') ?? null;
    this.vistaFar  = host.root.getObjectByName('templeVistaFar') ?? null;
    for (const nm of ['farHorizonOpaque', 'farHorizonEmissive', 'farHorizonSmoke']) {
      const o = host.root.getObjectByName(nm);
      if (o) this.farHorizonObjs.push(o);
    }

    // Shared ElementFx LightningSystem (mounted in setpiece & set active so Shi Lei's spells use it too!)
    this.lightning = new LightningSystem({ parent: this.group, withLight: true, maxBoxes: 820 });
    setActiveLightning(this.lightning);

    // Towering voxel thunderclouds (10× wider than temple, moving internal lightning!)
    this.clouds = new ThundercloudCanopy();
    this.pillarSkirt = buildRockPillarSkirt();
    this.fractureRim = buildFractureSeamRing();
    this.rushFx = new AscentRushFX();

    // Sweeping wheatfield fire sea (Blaze flame tongues + 15 flat-topped smoke plumes + buoyant sparks!) -> lives in midDynamicGroup (0.72× parallax!)
    this.fieldBlaze = buildWheatfieldBlaze();
    this.fieldSmoke = buildWheatfieldSmokePlumes();
    this.fieldSparks = new BuoyantSparks(200, { wind: [2.6, 0.3], buoyancy: 4.0, name: 'templeWheatSparks' });
    this.burnWood = new BurningWoodSystem(this.fieldSparks, 88);
    this.midDynamicGroup.add(this.fieldBlaze.g, this.fieldSmoke.mesh, this.fieldSparks.mesh);

    // Phase-1 ruined hall & cloisters -> live in nearDynamicGroup (1.0× parallax, stay behind on ground & shear away downward!)
    this.hallBase = buildPermanentHallBase();
    this.hallBase.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = false; });
    this.p1Static = buildPhase1StaticHall();
    this.nearDynamicGroup.add(this.hallBase, this.p1Static, this.burnWood.mesh);

    // Arena-bound objects (stay on the rising stone terrace at y = 0!)
    this.bellGroup = buildGreatBronzeBell();
    this.rubbleGroup = buildPhase2RubbleCovers();
    this.rubbleGroup.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = false; });
    this.fireLight = new SteppedFireLight(V3(-0.6, 3.2, -16.2), 3.4, 22, 1.35);

    this.group.add(
      this.nearDynamicGroup,
      this.midDynamicGroup,
      this.clouds.group,
      this.pillarSkirt,
      this.fractureRim,
      this.rushFx.mesh,
      this.bellGroup,
      this.rubbleGroup,
      this.fireLight.light,
    );
    host.root.add(this.group);

    // Register metallic conductors so nearby lightning bolts jump crisply onto the bronze bell, hero blade, and Shi Lei's staff!
    this.lightning.registerConductor({
      id: 'bronzeBell',
      pos: () => this.bellGroup.position.clone(),
      radius: 1.4,
      onConduct: () => this.pingBell(this.bellRestingPos.x, this.bellRestingPos.z),
    });
    this.lightning.registerConductor({
      id: 'heroBlade',
      pos: () => {
        const hp = this.host.heroPos();
        return V3(hp.x, 1.15, hp.z);
      },
      radius: 0.7,
    });
    this.lightning.registerConductor({
      id: 'bossStaff',
      pos: () => {
        const bp = this.host.bossPos();
        return bp ? V3(bp.x, 2.2, bp.z) : null;
      },
      radius: 0.9,
    });

    // Phase-1 column cover solids
    for (const cx of [-10.6, -6.2, -2.5, 2.5, 6.2, 10.6]) {
      const h = cx > 5 ? 2.0 : 4.2;
      this.p1ColSolids.push(host.solids.add({ kind: 'cover', shape: 'box', x: cx, z: -13.0, hx: 0.42, hz: 0.42, maxY: h, baseY: 0, slam: true }));
    }
    for (const cz of [-9.2, -5.6, -2.4, 3.4]) {
      this.p1ColSolids.push(host.solids.add({ kind: 'cover', shape: 'box', x: -13.6, z: cz, hx: 0.36, hz: 0.36, maxY: 3.0, baseY: 0, slam: true }));
      this.p1ColSolids.push(host.solids.add({ kind: 'cover', shape: 'box', x:  13.6, z: cz, hx: 0.36, hz: 0.36, maxY: 3.0, baseY: 0, slam: true }));
    }
    this.bellSolid = host.solids.add({
      kind: 'cover', shape: 'box',
      x: BELL_START.x, z: BELL_START.z, hx: 1.05, hz: 0.85, maxY: 1.65, baseY: 0, slam: true,
    });
    host.refreshNav();

    if (playIntro) {
      this.introActive = true;
      this.introT = 0;
    }
  }

  /** Apply 3-tier vertical parallax displacement to all external world layers (arena stays fixed at y = 0!). */
  private applyRiseOffset(dist: number, cloudLiftExtra = 0) {
    this.riseDist = dist;
    const yNear = -dist;
    const yMid  = -dist * 0.72;
    const yFar  = -dist * 0.36;

    this.nearDynamicGroup.position.y = yNear;
    if (this.vistaNear) this.vistaNear.position.y = yNear;

    this.midDynamicGroup.position.y = yMid;
    if (this.vistaMid) this.vistaMid.position.y = yMid;

    if (this.vistaFar) this.vistaFar.position.y = yFar;
    for (const fh of this.farHorizonObjs) fh.position.y = yFar;

    // Cloud canopy starts at +44m overhead, plunges through y=0 during Cloud Punch (dist=46..69), settles at -4.2m in Phase 2!
    const cloudProgress = clamp01(dist / RISE_TARGET);
    const cloudY = CLOUD_START_Y + (CLOUD_TOP_SETTLE_Y - CLOUD_START_Y) * Math.pow(cloudProgress, 0.92) + cloudLiftExtra;
    this.clouds.group.position.y = cloudY;
    this.clouds.setPhase2(dist > 62 && cloudLiftExtra < 10);

    this.pillarSkirt.visible = dist > 0.25;
  }

  private setMoodState(key: 'base' | 'omen' | 'cloud' | 'p2') {
    if (this.activeMoodKey === key) return;
    this.activeMoodKey = key;
    const m = key === 'base' ? this.baseMood
      : key === 'omen' ? this.stormDarkMood
      : key === 'cloud' ? this.cloudInteriorMood
      : this.phase2CoolMood;
    if (m) applyMood(m);
  }

  private activateDynamicPieces() {
    if (!this.p1Static) return;
    this.disposeObj(this.p1Static);
    this.p1Static = null;
    for (const s of this.p1ColSolids) s.on = false;
    this.p1ColSolids = [];

    this.roofL = buildMainRoofHalf(-1);
    this.roofR = buildMainRoofHalf(1);
    this.wingW = buildHallWing(-1);
    this.wingE = buildHallWing(1);
    this.cloisterRoofs = [
      buildCloisterRoofHalf(-1, -7.9),
      buildCloisterRoofHalf(-1, -3.7),
      buildCloisterRoofHalf(1, -7.9),
      buildCloisterRoofHalf(1, -3.7),
    ];
    for (const obj of [this.roofL, this.roofR, this.wingW, this.wingE, ...this.cloisterRoofs]) {
      obj.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = false; });
      // Attach to nearDynamicGroup so collapsed hall/cloister roofs drop away downward with the ground layer during Liftoff!
      this.nearDynamicGroup.add(obj);
    }

    const colSpecs: ReadonlyArray<readonly [number, number, boolean]> = [
      [-10.6, 46, false], [-6.2, 46, false], [-2.5, 46, false], [2.5, 46, false],
      [  6.2, 24, true],  [10.6, 18, true],
    ];
    for (const [cx, hv, brk] of colSpecs) {
      const p = this.host.blocks.addMass({ build: buildStandingColumn(hv, brk), x: cx, z: -13.0, y: 0.70, solid: null, sfx: 'wood' });
      if (p) this.hallPieces.push(p);
    }
    for (const cz of [-9.2, -5.6, -2.4, 3.4]) {
      const pw = this.host.blocks.addMass({ build: buildStandingColumn(36), x: -13.6, z: cz, y: 0, solid: null, sfx: 'wood' });
      if (pw) this.cloisterPiecesW.push(pw);
      const pe = this.host.blocks.addMass({ build: buildStandingColumn(36), x:  13.6, z: cz, y: 0, solid: null, sfx: 'wood' });
      if (pe) this.cloisterPiecesE.push(pe);
    }
    this.host.refreshNav();
  }

  private disposeObj(obj: THREE.Object3D | null) {
    if (!obj) return;
    obj.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry?.dispose();
        const mat = o.material;
        if (Array.isArray(mat)) mat.forEach(m => m.dispose());
        else mat?.dispose();
      }
    });
    obj.parent?.remove(obj);
  }

  private cleanupFallenDynamics() {
    this.disposeObj(this.roofL); this.roofL = null;
    this.disposeObj(this.roofR); this.roofR = null;
    this.disposeObj(this.wingW); this.wingW = null;
    this.disposeObj(this.wingE); this.wingE = null;
    for (const r of this.cloisterRoofs) this.disposeObj(r);
    this.cloisterRoofs = [];
    this.fallChunks = [];
  }

  get active(): boolean { return this.introActive || this.shiftActive; }
  get locksInput(): boolean { return this.shiftActive; }

  skipIntro() {
    if (!this.introActive) return;
    this.introActive = false;
  }

  pingBell(x: number, z: number) {
    if (this.bellRingCd > 0) return;
    const d = Math.hypot(x - this.bellRestingPos.x, z - this.bellRestingPos.z);
    if (d > 3.2) return;
    this.bellRingCd = 0.85;
    this.bellShakeT = 0.45;
    cue('bell', 0.95);
    cue('parry', 0.60);
    const bp = this.bellRestingPos.clone().setY(0.85);
    fxRing(bp.clone().setY(0.15), 0xd8d0ff, 2.8, { life: 0.48, width: 0.24, fill: 0.06 } as never);
    fxSparks(bp, 0xeee8ff, 14, 5.2, { life: 0.45 });
  }

  startShift() {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.shiftActive = true;
    this.shiftT = 0;
    this.omenBoltFired = [false, false, false];
    this.perimeterTraced = false;
    this.cleaveFired = false;
    this.hallDropped = false;
    this.bellStruck = false;
    this.bellSettled = false;
    this.bellBounceDone = 0;
    this.cloistersDropped = false;
    this.rubbleSettled = false;
    this.cloudStrobe1 = false;
    this.cloudStrobe2 = false;
    this.brakeThud = false;
    this.holdBoltFired = false;
    this.holdBolt2Fired = false;
    this.qteFired = [false, false, false, false];

    this.host.setHeroInv(30);
    // Position Hero cleanly in open courtyard clear of the rolling bronze bell (-3.6, 3.3) so her full silhouette reads cleanly in every ascent & hold shot!
    this.host.placeHeroSafe(2.2, 4.2);
    const ba = this.host.bossActor();
    if (ba) {
      ba.home.set(-0.2, 0, -6.2);
      ba.root.position.set(-0.2, 0, -6.2);
    }
    this.host.setHeroScriptPose(() => {
      const ha = this.host.heroActor();
      if (ha) applyHeroAscentPose(ha, this.shiftT);
    });

    this.setMoodState('omen');
    cue('roar', 1.0);
    shake(0.28 * TUNE.shake);
  }

  /** Skip straight to the finished post-brake Phase-2 cloud-top rock pillar state! */
  skipShift() {
    if (!this.shiftActive) return;
    this.clearWarns();
    this.rushFx.clear();
    this.lightning.clear();

    if (this.p1Static) {
      this.disposeObj(this.p1Static);
      this.p1Static = null;
    }
    for (const s of this.p1ColSolids) s.on = false;
    this.p1ColSolids = [];
    this.cleanupFallenDynamics();
    for (const p of [...this.hallPieces, ...this.cloisterPiecesW, ...this.cloisterPiecesE]) {
      if (p.state !== 'gone') this.host.blocks.removePiece(p);
    }
    if (!this.bellSettled) this.settleBell();
    if (!this.rubbleSettled) this.settlePhase2Rubble();

    this.applyRiseOffset(RISE_TARGET);
    this.elevated = true;
    this.fractureRim.visible = true;
    this.fireLight.setBaseIntensity(0.4);
    this.setMoodState('p2');
    this.host.setHeroScriptPose(null);
    this.ensureHeroSafe();
    this.shiftActive = false;
    this.shifted = true;
    this.host.setHeroInv(0.75);
  }

  /**
   * CRITICAL: Triggered when Shi Lei's HP hits 0 (during boss-death slowmo)!
   * Disperses the thunderclouds & brings the stone terrace cleanly back down to solid ground
   * so post-boss execution, dialogue, AND Han Yue's north-wall vault play cleanly with zero clipping!
   */
  startDescent() {
    if (!this.elevated && !this.shiftActive) {
      this.snapToGround();
      return;
    }
    if (this.shiftActive) this.skipShift();
    this.descentActive = true;
    this.descentT = 0;
    this.descentFlashed = false;
    this.lightning.clear();
    cue('pillarFall', 0.9);
    cue('boom', 0.75);
  }

  /** Instant guaranteed ground return (called as safeguard before boss execution / Han Yue wall vault!). */
  snapToGround() {
    this.descentActive = false;
    this.descended = true;
    this.elevated = false;
    this.shiftActive = false;
    this.shifted = true;
    this.host.setHeroScriptPose(null);
    this.rushFx.clear();
    this.lightning.clear();

    if (this.p1Static) {
      this.disposeObj(this.p1Static);
      this.p1Static = null;
    }
    for (const s of this.p1ColSolids) s.on = false;
    this.p1ColSolids = [];
    this.cleanupFallenDynamics();
    if (!this.bellSettled) this.settleBell();
    if (!this.rubbleSettled) this.settlePhase2Rubble();

    // Restore ground elevation (y = 0) & lift clouds high overhead so burnt ruins + Han Yue's wall are 100% grounded!
    this.applyRiseOffset(0, 30);
    this.clouds.group.visible = false;
    this.pillarSkirt.visible = false;
    this.fractureRim.visible = false;
    this.fireLight.setBaseIntensity(4.4);
    this.setMoodState('base');
    GRADE.flash = 0;
    GRADE.impact = 0;
  }

  private clearWarns() {
    for (const t of this.warnTeles) t.dispose();
    this.warnTeles = [];
  }

  private fireCleaveLightning() {
    this.cleaveFired = true;
    // Colossal primary Han-fretwork lightning cleaving the Main Hall spine!
    this.lightning.strike({
      from: V3(0.0, 38.0, -15.0),
      to: V3(0.0, 4.4, -14.2),
      seed: 9001,
      thickness: 0.36,
      branches: 4,
      restrikes: 3,
      screenFlash: true,
      flashStrength: 1.0,
      sound: true,
      soundDelay: 0.04,
      shakeAmt: 0.65,
      groundArcs: true,
      groundArcCount: 5,
      groundArcReach: 4.8,
      conduct: true,
      charWood: true,
      lightIntensity: 16.0,
      onIgnite: () => {
        // Trigger wood burning collapse on the split hall rafters (char -> sag -> snap glowing ember chunks!)
        this.burnWood.spawnBeam(-2.4, 5.2, -13.6, 2.2, 0.24, 0.28, 0.4);
        this.burnWood.spawnBeam( 2.4, 5.2, -13.6, 2.2, 0.24, 0.28, 0.4);
      },
    });
    cue('wallBreak', 0.92);
    const burstN = Math.max(8, Math.round(effectLimit(18)));
    this.host.blocks.debris.burst(V3(0, 6.2, -14.2), [HC.tile, HC.tileD, HC.char, HC.wood, 0xffa828], {
      n: burstN, big: 6, speed: 6.2, up: 4.8, spread: 2.0, size: 0.14, floor: 0,
    });
  }

  private dropMainHall() {
    this.hallDropped = true;
    this.activateDynamicPieces();
    this.clearWarns();
    cue('pillarFall', 1.0);
    cue('wallSlam', 0.95);
    shake(0.46 * TUNE.shake);

    if (this.roofL && this.roofR && this.wingW && this.wingE) {
      this.fallChunks.push(
        { obj: this.roofL, vel: V3(-2.1, 0.9, 2.2), rotVel: V3(1.15, -0.25, 0.72), floorY: 0.35, done: false, scars: [-5.2, -10.6] },
        { obj: this.roofR, vel: V3( 2.2, 0.9, 2.1), rotVel: V3(1.20,  0.25, -0.75), floorY: 0.35, done: false, scars: [ 5.4, -10.4] },
        { obj: this.wingW, vel: V3(-1.6, 0.3, 1.4), rotVel: V3(0.95,  0.15, 0.55), floorY: 0.10, done: false },
        { obj: this.wingE, vel: V3( 1.6, 0.3, 1.4), rotVel: V3(0.95, -0.15, -0.55), floorY: 0.10, done: false },
      );
    }
    for (let i = 0; i < this.hallPieces.length; i++) {
      const p = this.hallPieces[i];
      if (p.state === 'idle') this.host.blocks.collapse(p, { dir: [i < 3 ? -0.55 : 0.55, 0.85], chunks: 5 });
    }
    this.fireLight.setBaseIntensity(4.6);
  }

  private strikeBell() {
    this.bellStruck = true;
    this.lightning.arcBetween(V3(-1.2, 4.8, -13.0), BELL_START.clone().setY(1.2), { seed: 4412, thick: 0.14, life: 0.24 });
    cue('bell', 1.0);
    cue('parry', 0.85);
    shake(0.32 * TUNE.shake);
    fxRing(BELL_START.clone().setY(0.14), 0xd8d0ff, 3.6, { life: 0.50, width: 0.28, fill: 0.08 } as never);
    this.bellSolid.on = false;
    this.host.refreshNav();
  }

  private settleBell() {
    this.bellSettled = true;
    this.bellRestingPos.copy(BELL_END);
    this.bellGroup.position.set(BELL_END.x, 0.78, BELL_END.z);
    this.bellGroup.rotation.set(0.10, 0.52, 0.05);
    this.bellSolid.x = BELL_END.x;
    this.bellSolid.z = BELL_END.z;
    this.bellSolid.on = true;
    this.host.refreshNav();
    this.host.blocks.scar(BELL_END.x, BELL_END.z, 'slam', { r: 1.7 });
    fxSmoke(V3(BELL_END.x, 0.3, BELL_END.z), 0x7c7262, 8, { r: 1.1, spd: 1.8, up: 0.8, s: 0.48, life: 0.75 });
    cue('bell', 0.85);
  }

  private dropCloisters() {
    this.cloistersDropped = true;
    cue('pillarFall', 0.90);
    if (this.cloisterRoofs.length >= 4) {
      this.fallChunks.push(
        { obj: this.cloisterRoofs[0], vel: V3( 2.2, 0.6, -0.3), rotVel: V3( 0.45,  0.25, -1.65), floorY: 0.95, done: false },
        { obj: this.cloisterRoofs[1], vel: V3( 2.6, 0.4,  0.4), rotVel: V3(-0.35,  0.20, -1.55), floorY: 0.95, done: false, scars: [-10.6, -4.4] },
        { obj: this.cloisterRoofs[2], vel: V3(-2.2, 0.6, -0.3), rotVel: V3( 0.45, -0.25,  1.65), floorY: 0.95, done: false },
        { obj: this.cloisterRoofs[3], vel: V3(-2.6, 0.4,  0.4), rotVel: V3(-0.35, -0.20,  1.55), floorY: 0.95, done: false, scars: [ 10.6, -4.4] },
      );
    }
    for (let i = 0; i < this.cloisterPiecesW.length; i++) {
      const pw = this.cloisterPiecesW[i];
      if (pw.state === 'idle') this.host.blocks.topple(pw, { dir: [1, 0.12], warn: 0.10 + i * 0.10, dmgFoe: 0, dmgHero: 0, then: 'shatter' });
    }
    for (let i = 0; i < this.cloisterPiecesE.length; i++) {
      const pe = this.cloisterPiecesE[i];
      if (pe.state === 'idle') this.host.blocks.topple(pe, { dir: [-1, 0.12], warn: 0.10 + i * 0.10, dmgFoe: 0, dmgHero: 0, then: 'shatter' });
    }
  }

  private settlePhase2Rubble() {
    this.rubbleSettled = true;
    this.rubbleGroup.visible = true;
    const specs: ReadonlyArray<readonly [number, number, number, number, number]> = [
      [-5.2, -10.6, 1.9, 0.58, 0.78],
      [ 5.4, -10.4, 1.9, 0.58, 0.78],
      [-10.6, -4.4, 1.35, 0.55, 0.68],
      [ 10.6, -4.4, 1.35, 0.55, 0.68],
    ];
    for (const [x, z, hx, hz, maxY] of specs) {
      this.p2Solids.push(this.host.solids.add({ kind: 'cover', shape: 'box', x, z, hx, hz, maxY, baseY: 0, slam: true }));
      this.host.blocks.scar(x, z, 'slam', { r: 1.5 });
    }
    this.host.refreshNav();
  }

  private ensureHeroSafe() {
    const hp = this.host.heroPos();
    const blocked = (x: number, z: number) => {
      if (this.host.grid.at(x, z) !== FLOOR || this.host.grid.pitAt(x, z)) return true;
      if (Math.hypot(x - BELL_END.x, z - BELL_END.z) < 1.85) return true;
      for (const s of this.p2Solids) {
        if (s.on && Math.abs(x - s.x) < s.hx + 0.75 && Math.abs(z - s.z) < s.hz + 0.75) return true;
      }
      return false;
    };
    if (!blocked(hp.x, hp.z)) return;
    const anchors: Array<[number, number]> = [[0.0, 2.0], [0.0, -3.5], [3.5, 4.5], [-3.5, 7.5], [0.0, 8.8]];
    let best = anchors[0], bd = Infinity;
    for (const a of anchors) {
      if (blocked(a[0], a[1])) continue;
      const d = Math.hypot(a[0] - hp.x, a[1] - hp.z);
      if (d < bd) { bd = d; best = a; }
    }
    this.host.placeHeroSafe(best[0], best[1]);
  }

  update(dt: number, skipPressed: boolean) {
    this.blazeT += dt;
    this.fieldBlaze.update(dt, this.blazeT);
    this.fieldSmoke.update(dt);
    this.burnWood.update(dt);
    this.clouds.update(dt);
    this.lightning.update(dt);
    this.fireLight.update(dt);

    // Emit buoyant rising sparks along the sweeping wheatfield fire lines
    this.sparkAcc += dt;
    if (this.sparkAcc >= 0.08) {
      this.sparkAcc = 0;
      const li = Math.floor(Math.random() * TEMPLE_FIRE_LINES.length);
      const line = TEMPLE_FIRE_LINES[li];
      const rx = line.xMin + Math.random() * (line.xMax - line.xMin);
      const rz = fireLineZ(line, rx);
      this.fieldSparks.emit(V3(rx, line.y + 0.8, rz), { count: 2, spread: 2.8, size: 0.22, life: 2.8, vy0: 2.2 });
    }
    this.fieldSparks.update(dt);

    if (this.bellRingCd > 0) this.bellRingCd -= dt;
    if (this.bellShakeT > 0) {
      this.bellShakeT = Math.max(0, this.bellShakeT - dt);
      const j = Math.sin(this.bellShakeT * 52) * 0.055 * (this.bellShakeT / 0.45);
      this.bellGroup.position.x = this.bellRestingPos.x + j;
    }

    // Step tumbling roof chunks on nearDynamicGroup
    for (const fc of this.fallChunks) {
      if (fc.done) continue;
      fc.vel.y -= 17.5 * dt;
      fc.obj.position.addScaledVector(fc.vel, dt);
      fc.obj.rotation.x += fc.rotVel.x * dt;
      fc.obj.rotation.y += fc.rotVel.y * dt;
      fc.obj.rotation.z += fc.rotVel.z * dt;
      if (fc.obj.position.y <= fc.floorY) {
        fc.done = true;
        // Keep the split burning roofs & collapsed cloisters VISIBLE on nearDynamicGroup so as the terrace lifts off,
        // looking down over the north edge clearly shows the ruined hall & cloisters receding downward below us!
        fc.obj.position.y = fc.floorY;
        const p = fc.obj.position.clone().setY(0.35 + this.nearDynamicGroup.position.y);
        if (this.riseDist < 4.0) {
          fxSmoke(p, 0x766c5e, 8, { r: 2.0, spd: 2.2, up: 1.1, s: 0.68, life: 0.85 });
          fxChips(p, [HC.tile, HC.char, HC.stone], 8, { speed: 4.5, up: 3.0, size: 0.12 });
          if (fc.scars) this.host.blocks.scar(fc.scars[0], fc.scars[1], 'slam', { r: 1.8 });
          cue('wallSlam', 0.88);
        }
      }
    }

    // ---------------------------------------------------------------- Intro Reveal
    if (this.introActive) {
      this.introT += dt;
      if ((skipPressed && this.introT > 0.25) || this.introT >= this.introDur) {
        this.introActive = false;
      }
    }

    // ---------------------------------------------------------------- 10.6s Vertical Ascent Setpiece ("石台拔起，冲进雷云")
    if (this.shiftActive) {
      this.shiftT += dt;
      this.host.setHeroInv(30);
      if (skipPressed && this.shiftT > 0.45) {
        this.skipShift();
        return;
      }

      const t = this.shiftT;
      // Keep Shi Lei actively channeling throughout the entire ascent!
      const ba = this.host.bossActor();
      if (ba) applyBossChannelPose(ba, t);

      // ── PHASE 1: OMEN (0.0 – 1.6s) ──
      // Three far-to-near lightning bolts hitting the wheatfield — each closer, sound arriving tighter!
      if (!this.omenBoltFired[0] && t >= 0.18) {
        this.omenBoltFired[0] = true;
        this.clouds.pulseInternal(17);
        this.lightning.strike({
          from: V3(-22, CLOUD_START_Y, -74), to: V3(-22, TEMPLE_VALLEY_Y + 0.5, -72),
          seed: 3101, thickness: 0.34, branches: 3, restrikes: 2,
          screenFlash: false, sound: true, soundDelay: 0.72, shakeAmt: 0.22,
          groundArcs: false, conduct: false, lightIntensity: 0,
        });
      }
      if (!this.omenBoltFired[1] && t >= 0.66) {
        this.omenBoltFired[1] = true;
        this.clouds.pulseInternal(18);
        this.lightning.strike({
          from: V3(16, CLOUD_START_Y, -46), to: V3(16, TEMPLE_VALLEY_Y + 0.5, -44),
          seed: 3102, thickness: 0.32, branches: 3, restrikes: 2,
          screenFlash: true, flashStrength: 0.35, sound: true, soundDelay: 0.36, shakeAmt: 0.34,
          groundArcs: false, conduct: false, lightIntensity: 6.0,
        });
      }
      if (!this.omenBoltFired[2] && t >= 1.12) {
        this.omenBoltFired[2] = true;
        this.clouds.pulseInternal(2);
        this.lightning.strike({
          from: V3(-8, CLOUD_START_Y, -24), to: V3(-8, TEMPLE_VALLEY_Y + 1.0, -24),
          seed: 3103, thickness: 0.30, branches: 3, restrikes: 2,
          screenFlash: true, flashStrength: 0.55, sound: true, soundDelay: 0.14, shakeAmt: 0.44,
          groundArcs: true, groundArcCount: 3, groundArcReach: 4.0, conduct: false, lightIntensity: 10.0,
        });
      }
      // Creeping orthogonal electric arcs racing around the ENTIRE courtyard stone perimeter!
      if (!this.perimeterTraced && t >= 0.48) {
        this.perimeterTraced = true;
        const x0 = PLAY.x0 + 0.4, x1 = PLAY.x1 - 0.4, z0 = PLAY.z0 + 0.3, z1 = PLAY.z1 - 0.3;
        this.lightning.spawnPerimeterTrace([[0, z0], [x0, z0], [x0, z1], [0, z1]], { y: 0.09, stepMs: 22, holdS: 1.15, thick: 0.12 });
        this.lightning.spawnPerimeterTrace([[0, z0], [x1, z0], [x1, z1], [0, z1]], { y: 0.09, stepMs: 22, holdS: 1.15, thick: 0.12 });
      }

      // ── PHASE 2: CLEAVE (1.6 – 2.4s) ──
      if (!this.cleaveFired && t >= 1.62) this.fireCleaveLightning();
      if (!this.hallDropped && t >= 1.88) this.dropMainHall();
      if (!this.bellStruck && t >= 1.96) this.strikeBell();
      if (!this.cloistersDropped && t >= 2.04) this.dropCloisters();
      if (t >= 1.92) this.fractureRim.visible = true;

      // Animate bronze bell rolling to Phase-2 cover spot
      if (this.bellStruck && !this.bellSettled) {
        const u = clamp01((t - 1.98) / 0.95);
        const bx = BELL_START.x + (BELL_END.x - BELL_START.x) * u;
        const bz = BELL_START.z + (BELL_END.z - BELL_START.z) * u;
        const bounce = Math.abs(Math.sin(u * Math.PI * 2.5)) * (1 - u * 0.65) * 0.58;
        this.bellGroup.position.set(bx, 0.78 + bounce, bz);
        this.bellGroup.rotation.set(0.08 + u * Math.PI * 2.0, -0.35 + 0.87 * u, -0.06 + Math.sin(u * Math.PI * 2.5) * 0.25);
        const bi = Math.floor(u * 2.5);
        if (bi > this.bellBounceDone && bi < 3) {
          this.bellBounceDone = bi;
          cue('bell', 0.60);
        }
        if (u >= 1) this.settleBell();
      }
      if (!this.rubbleSettled && t >= 2.35) this.settlePhase2Rubble();

      // ── PHASE 3: VERTICAL ASCENT (2.4 – 9.4s): Liftoff -> Acceleration -> Cloud Punch -> Hard Brake! ──
      // Compute smooth 4-stage altitude curve (0 -> 9.5 -> 46.0 -> 69.0 -> 78.0 + overshoot settle!)
      let dist = 0;
      if (t >= 2.4 && t < 4.4) {
        // 3a. LIFTOFF (2.4 – 4.4s): heavy, slow, violent rumbling separation!
        const u = (t - 2.4) / 2.0;
        dist = 9.5 * Math.pow(u, 2.1);
        this.rumbleAcc += dt;
        if (this.rumbleAcc >= 0.34) {
          this.rumbleAcc = 0;
          cue('pillarFall', 0.55);
          shake(0.28 * TUNE.shake);
        }
        if (!this.qteFired[0] && t >= 2.65) { this.qteFired[0] = true; this.host.qteHooks?.onQteLiftoff?.(t); }
      } else if (t >= 4.4 && t < 6.9) {
        // 3b. ACCELERATION (4.4 – 6.9s): explosive climb! Wheatfield becomes a colossal fire map!
        const u = (t - 4.4) / 2.5;
        dist = 9.5 + 36.5 * (u * (0.62 + 0.38 * u));
        this.rumbleAcc += dt;
        if (this.rumbleAcc >= 0.42) {
          this.rumbleAcc = 0;
          cue('snowWind', 0.65);
          shake(0.18 * TUNE.shake);
        }
        if (t > 5.8 && Math.random() < dt * 1.4) this.clouds.pulseInternal();
        if (!this.qteFired[1] && t >= 5.30) { this.qteFired[1] = true; this.host.qteHooks?.onQteAccel?.(t); }
      } else if (t >= 6.9 && t < 8.4) {
        // 3c. CLOUD PUNCH-THROUGH (6.9 – 8.4s): dark blue-black storm interior + brushing cloud chunks + 2 strobe silhouette bolts!
        const u = (t - 6.9) / 1.5;
        dist = 46.0 + 23.0 * u;
        this.setMoodState('cloud');
        if (!this.qteFired[2] && t >= 7.05) { this.qteFired[2] = true; this.host.qteHooks?.onQteCloud?.(t); }
        if (!this.cloudStrobe1 && t >= 7.32) {
          this.cloudStrobe1 = true;
          this.lightning.strike({
            from: V3(-11.5, 22, -8.0), to: V3(-10.5, -2.0, -7.5),
            seed: 7701, thickness: 0.32, branches: 3, restrikes: 1,
            screenFlash: true, flashStrength: 1.0, sound: true, soundDelay: 0.04, shakeAmt: 0.55,
            groundArcs: true, groundArcCount: 3, groundArcReach: 3.5, conduct: true, lightIntensity: 16.0,
          });
        }
        if (!this.cloudStrobe2 && t >= 7.88) {
          this.cloudStrobe2 = true;
          this.lightning.strike({
            from: V3(12.0, 22, -6.5), to: V3(11.0, -2.0, -6.0),
            seed: 7702, thickness: 0.34, branches: 3, restrikes: 1,
            screenFlash: true, flashStrength: 1.0, sound: true, soundDelay: 0.04, shakeAmt: 0.58,
            groundArcs: true, groundArcCount: 3, groundArcReach: 3.5, conduct: true, lightIntensity: 16.0,
          });
        }
      } else if (t >= 8.4 && t < 9.4) {
        // 3d. HARD BRAKE (8.4 – 9.4s): punch out top of clouds, slam to a halt with subtle overshoot bounce!
        const u = (t - 8.4) / 1.0;
        const easeOut = 1 - Math.pow(1 - u, 3);
        const overshoot = Math.sin(u * Math.PI * 1.4) * (1 - u) * 1.15;
        dist = 69.0 + 9.0 * easeOut + overshoot;
        this.setMoodState('p2');
        this.fireLight.setBaseIntensity(0.4);
        if (!this.qteFired[3] && t >= 8.50) { this.qteFired[3] = true; this.host.qteHooks?.onQteBrake?.(t); }
        if (!this.brakeThud && t >= 8.75) {
          this.brakeThud = true;
          cue('wallSlam', 1.0);
          cue('boom', 0.85);
          shake(0.54 * TUNE.shake);
          // Loose dust & gravel cascade off the stone terrace rim!
          for (let ex = -12; ex <= 12; ex += 4.8) {
            this.rushFx.spawn('rock', V3(ex, 0.2, PLAY.z0 - 0.4), -2.5 - Math.random() * 3.0);
            fxSmoke(V3(ex, 0.25, PLAY.z0 + 0.2), 0x626878, 3, { r: 0.9, spd: 1.2, up: 0.5, s: 0.45, life: 0.85 });
          }
        }
      } else if (t >= 9.4) {
        // ── PHASE 4: HERO HOLD (9.4 – 10.6s) ──
        dist = RISE_TARGET;
        this.setMoodState('p2');
        if (!this.holdBoltFired && t >= 9.48) {
          this.holdBoltFired = true;
          this.clouds.pulseInternal(10);
          const bp = this.host.bossPos() ?? V3(-0.2, 0, -6.2);
          // Dramatic sky lightning striking straight onto Shi Lei's raised staff tip!
          this.lightning.strike({
            from: V3(bp.x - 1.4, 26.0, bp.z - 2.0),
            to: V3(bp.x, 2.35, bp.z),
            seed: 9999,
            thickness: 0.28,
            branches: 3,
            restrikes: 3,
            screenFlash: true,
            flashStrength: 0.42,
            sound: true,
            soundDelay: 0.05,
            shakeAmt: 0.36,
            groundArcs: true,
            groundArcCount: 4,
            groundArcReach: 4.4,
            conduct: true,
            lightIntensity: 14.0,
          });
        }
        if (!this.holdBolt2Fired && t >= 9.76) {
          this.holdBolt2Fired = true;
          this.clouds.pulseInternal(18);
          const bp = this.host.bossPos() ?? V3(-0.2, 0, -6.2);
          // Second crisp channel bolt striking Shi Lei's staff right on the poster hold peak!
          this.lightning.strike({
            from: V3(bp.x + 1.2, 26.0, bp.z - 1.6),
            to: V3(bp.x, 2.35, bp.z),
            seed: 9991,
            thickness: 0.24,
            branches: 3,
            restrikes: 2,
            screenFlash: false,
            sound: false,
            groundArcs: true,
            groundArcCount: 3,
            groundArcReach: 3.8,
            conduct: true,
            lightIntensity: 12.0,
          });
        }
      }

      this.applyRiseOffset(dist);

      // Spawn high-speed downward-streaking visual motion cues during Ascent (sparks, smoke wisps, edge rocks, cloud blocks!)
      this.rushAcc += dt;
      if (t >= 2.4 && t < 8.9 && this.rushAcc >= 0.045) {
        this.rushAcc = 0;
        if (t < 4.4) {
          // Crumbling edge rocks plunging downward off the terrace rim
          const side = Math.random() < 0.5 ? -1 : 1;
          this.rushFx.spawn('rock', V3((Math.random() - 0.5) * 24, 0.1, PLAY.z0 - 0.4), -4.0 - Math.random() * 4.0);
          this.rushFx.spawn('rock', V3(side * 14.2, 0.1, (Math.random() - 0.5) * 18), -3.5 - Math.random() * 4.0);
        } else if (t < 6.9) {
          // High-speed embers, smoke wisps & tumbling edge stones streaking top-to-bottom past the camera!
          for (let k = 0; k < 3; k++) {
            this.rushFx.spawn('ember', V3((Math.random() - 0.5) * 26, 12 + Math.random() * 10, -18 + Math.random() * 26), -26 - Math.random() * 16);
          }
          this.rushFx.spawn('smoke', V3((Math.random() - 0.5) * 28, 14 + Math.random() * 8, -22 + Math.random() * 22), -20 - Math.random() * 12);
          this.rushFx.spawn('rock', V3((Math.random() - 0.5) * 24, 0.1, PLAY.z0 - 0.6), -14 - Math.random() * 8);
        } else if (t < 8.4) {
          // Thick dark voxel cloud blocks brushing directly past the camera top-to-bottom!
          for (let k = 0; k < 4; k++) {
            const sideX = (Math.random() < 0.5 ? -1 : 1) * (4.5 + Math.random() * 16);
            this.rushFx.spawn('cloud', V3(sideX, 14 + Math.random() * 10, -14 + Math.random() * 22), -32 - Math.random() * 14);
          }
          this.rushFx.spawn('cloud', V3((Math.random() - 0.5) * 10, 16, -22), -34);
        }
      }
      this.rushFx.update(dt);

      // Finish the 10.6s setpiece cleanly -> enter Phase-2 Cloud-Top Pillar Combat!
      if (this.shiftT >= this.shiftDur) {
        this.cleanupFallenDynamics();
        this.rushFx.clear();
        this.host.setHeroScriptPose(null);
        this.ensureHeroSafe();
        this.applyRiseOffset(RISE_TARGET);
        this.elevated = true;
        this.shiftActive = false;
        this.shifted = true;
        this.host.setHeroInv(0.75);
      }
    }

    // ---------------------------------------------------------------- Phase-2 Ambient Cloud-Top Lightning (visual-only, zero damage!)
    if (this.elevated && !this.shiftActive && !this.descentActive) {
      this.p2BoltTimer -= dt;
      if (this.p2BoltTimer <= 0) {
        this.p2BoltTimer = 2.6 + Math.random() * 1.6;
        // Strike either the outer clouds or right on the broken terrace rim — pure atmosphere!
        const angle = (Math.random() - 0.5) * Math.PI * 1.15;
        const r = 17.5 + Math.random() * 18.0;
        const tx = Math.sin(angle) * r;
        const tz = -Math.cos(angle) * r - 4.0;
        const ty = r < 20 ? 0.3 : -2.5;
        this.clouds.pulseInternal();
        this.lightning.strike({
          from: V3(tx + (Math.random() - 0.5) * 4, 24.0, tz),
          to: V3(tx, ty, tz),
          thickness: 0.22,
          branches: 2,
          restrikes: 2,
          screenFlash: true,
          flashStrength: 0.16, // subtle cool flash across the terrace without obscuring combat!
          sound: true,
          shakeAmt: 0.14,
          groundArcs: r < 20,
          groundArcCount: 2,
          groundArcReach: 3.0,
          conduct: false,
          lightIntensity: 11.0,
        });
      }
    }

    // ---------------------------------------------------------------- Boss-Death Descent back to Ground (~1.10s!)
    if (this.descentActive) {
      this.descentT += dt;
      const u = clamp01(this.descentT / this.descentDur);
      // Clouds rapidly scatter upward while stone terrace drops cleanly back to y = 0!
      const dist = RISE_TARGET * Math.pow(1 - u, 2.2);
      const cloudLift = smooth(u) * 34.0;
      this.applyRiseOffset(dist, cloudLift);

      if (!this.descentFlashed && u >= 0.62) {
        this.descentFlashed = true;
        GRADE.flashCol.setHex(0xf4f2e8);
        GRADE.flash = 0.52;
        cue('wallSlam', 0.95);
        shake(0.45 * TUNE.shake);
      }
      if (u >= 1) {
        this.snapToGround();
        fxSmoke(V3(0, 0.3, -12), 0x766c5e, 12, { r: 6.0, spd: 2.5, up: 1.0, s: 0.7, life: 1.0 });
      }
    }
  }

  /**
   * Vertical Ascent Follow-Cam Grammar (垂直升降跟拍):
   *   - Intro: hero full-body lower-third looking up at tall ruined double-eave hall + looming flat black thunderclouds!
   *   - Omen & Cleave (0–2.4s): wide dramatic view of courtyard perimeter arcs & main hall cleaved by lightning.
   *   - Liftoff (2.4–4.4s): glides forward & PITCHES DOWN over the north rim watching the split hall & cloisters shear away below!
   *   - Acceleration (4.4–6.9s): looks down across the vast burning wheatfield fire map -> smoothly tilts UP past horizontal to see the flat black cloud ceiling rushing down at us!
   *   - Cloud Punch (6.9–8.4s): tight storm-buffeted low follow cam as voxel clouds brush past & double strobe silhouettes hit!
   *   - Hard Brake (8.4–9.4s): subtle vertical overshoot & settle onto heroic cloud-top vista!
   *   - Hero Hold (9.4–10.6s): iconic poster hold -> smooth blend into Phase-2 combat cam!
   */
  camPose(normal: TempleCam): TempleCam | null {
    if (this.introActive) {
      const hp = this.host.heroPos();
      const shotBase0 = V3(hp.x - 1.35, 1.95, hp.z + 6.3);
      const shotBase1 = V3(hp.x - 0.80, 2.30, hp.z + 6.8);
      const shotLook0 = V3(0.0, 4.2, -16.0);
      const shotLook1 = V3(0.0, 4.8, -16.0);
      const midBase = V3(hp.x * 0.35, 6.8, hp.z + 9.4);
      const midLook = V3(0.0, 1.6, -10.5);

      if (this.introT < 1.10) {
        const p = smooth(this.introT / 1.10);
        return { base: shotBase0.clone().lerp(shotBase1, p), look: shotLook0.clone().lerp(shotLook1, p), fov: 53 - 1.0 * p };
      }
      if (this.introT < 1.60) {
        const p = smooth((this.introT - 1.10) / 0.50);
        return { base: shotBase1.clone().lerp(midBase, p), look: shotLook1.clone().lerp(midLook, p), fov: 52 + (49 - 52) * p };
      }
      const p = smooth((this.introT - 1.60) / (this.introDur - 1.60));
      return { base: midBase.clone().lerp(normal.base, p), look: midLook.clone().lerp(normal.look, p), fov: 49 + (normal.fov - 49) * p };
    }

    if (this.shiftActive) {
      const t = this.shiftT;
      // Keyframe camera waypoints along the 10.6s Vertical Ascent Follow-Cam arc:
      // 1) Omen & Cleave: wide courtyard view showing perimeter arcs, looming flat black thundercloud ceiling & cleaving bolt!
      const kOmen   = { base: V3( 0.0,  9.2,  14.8), look: V3( 0.0,  3.8, -16.0), fov: 52 };
      const kCleave = { base: V3( 0.8, 10.0,  14.2), look: V3( 0.0,  5.0, -14.8), fov: 55 };
      // 2) Liftoff: glides RIGHT TO THE NORTH CLIFF LIP & PITCHES STEEPLY DOWN so you look straight past our sheer rock pillar down at the split burning hall & cloisters receding below!
      const kLiftHi = { base: V3(-4.2,  6.2, -15.2), look: V3( 0.4, -7.8, -24.5), fov: 58 };
      // 3) Acceleration (fire map): poised right over the cliff edge looking steeply down across the COLOSSAL burning wheatfield map (5 fire fronts + tiny burning villages/watchtowers/windmills + 15 smoke plumes)!
      const kMapDn  = { base: V3( 4.6,  7.8, -15.4), look: V3(-0.8, -32.0, -64.0), fov: 62 };
      // 4) Acceleration (tilt up to clouds): drops low behind Liu Bai & tilts steeply UP past her wind-whipped hair/ribbons to watch the flat black cloud ceiling plunging down!
      const kLookUp = { base: V3( 4.6,  2.0,   9.6), look: V3(-0.2,  16.5, -24.0), fov: 58 };
      // 5) Cloud Punch: tight dramatic low follow cam as thick voxel cloud chunks brush past & double strobe bolts hit!
      const kCloud  = { base: V3( 4.8,  2.3,   9.8), look: V3( 0.2,   2.2,  -6.5), fov: 58 };
      // 6) Hard Brake overshoot -> 7) Hero Hold poster frame (Liu Bai full-body lower-right third, Shi Lei staff struck by live lightning center, glowing cloud sea & fiery rifts framing the horizon!)
      const kBrake  = { base: V3( 5.4,  6.2,  13.2), look: V3(-0.6,   1.8, -18.5), fov: 55 };
      const kHold   = { base: V3( 5.0,  4.8,  12.0), look: V3(-0.6,   1.4, -18.5), fov: 54 };

      const lerpCam = (a: TempleCam, b: TempleCam, u: number): TempleCam => ({
        base: a.base.clone().lerp(b.base, u),
        look: a.look.clone().lerp(b.look, u),
        fov: a.fov + (b.fov - a.fov) * u,
      });

      if (t < 0.55) return lerpCam(normal, kOmen, smooth(t / 0.55));
      if (t < 1.60) return lerpCam(kOmen, kCleave, smooth((t - 0.55) / 1.05));
      if (t < 2.40) return kCleave;
      if (t < 4.10) return lerpCam(kCleave, kLiftHi, smooth((t - 2.40) / 1.70));
      if (t < 4.55) return kLiftHi;
      if (t < 5.65) return lerpCam(kLiftHi, kMapDn, smooth((t - 4.55) / 1.10));
      if (t < 6.05) return kMapDn;
      if (t < 6.95) return lerpCam(kMapDn, kLookUp, smooth((t - 6.05) / 0.90));
      if (t < 8.40) {
        const cam = lerpCam(kLookUp, kCloud, smooth((t - 6.95) / 0.65));
        cam.base.x += Math.sin(t * 29) * 0.14;
        cam.base.y += Math.cos(t * 33) * 0.12;
        return cam;
      }
      if (t < 8.95) return lerpCam(kCloud, kBrake, smooth((t - 8.40) / 0.55));
      if (t < 9.40) return lerpCam(kBrake, kHold, smooth((t - 8.95) / 0.45));
      if (t < 10.22) return kHold;
      return lerpCam(kHold, normal, smooth((t - 10.22) / (this.shiftDur - 10.22)));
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
      riseDist: +this.riseDist.toFixed(2),
      elevated: this.elevated,
      descentActive: this.descentActive,
      descended: this.descended,
      bellPos: [
        +this.bellGroup.position.x.toFixed(2),
        +this.bellGroup.position.y.toFixed(2),
        +this.bellGroup.position.z.toFixed(2),
      ],
    };
  }

  dispose() {
    setActiveLightning(null);
    this.host.setHeroScriptPose(null);
    this.clearWarns();
    this.lightning.dispose();
    this.clouds.dispose();
    this.rushFx.dispose();
    this.fieldBlaze.dispose();
    this.fieldSmoke.dispose();
    this.fieldSparks.dispose();
    this.burnWood.dispose();
    this.bellSolid.on = false;
    for (const s of this.p1ColSolids) s.on = false;
    this.p1ColSolids = [];
    for (const s of this.p2Solids) s.on = false;
    this.p2Solids = [];
    this.group.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry?.dispose();
        const mat = o.material;
        if (Array.isArray(mat)) mat.forEach(m => m.dispose());
        else mat?.dispose();
      }
    });
    this.group.parent?.remove(this.group);
  }
}
