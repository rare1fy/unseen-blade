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
import { V3, scene as worldScene, camera as worldCamera, prewarmSubtree } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { HC } from '../asm/hanmo/hj_temple_kit';
import { TEMPLE_VALLEY_Y, updateTempleVistaAtmos } from '../asm/hanmo/temple_vista';
import { LivingFireSea } from './fireSeaSim';
import { RIM_CELL, RIM_TIMBERS, TIMBER_TOP, TIMBER_FIRE_Y, TimberFire, rimOffset, timberIgnition } from './templeRim';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import { PLAY } from '../scenes/props';
import { applyMood, type Mood } from '../scenes/stage';
import type { BattleActor } from '../bestiary/battle';
import type { Blocks, Piece } from './blocks';
import type { Solids, Solid } from './solids';
import { Tele } from './tele';
import { fxChips, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue, bindSetpieceAudioClock, syncSetpieceAudioEpoch } from '../../audio/cues';
import { audio } from '../../audio/audio';
import { warmVoiceFile, saySetpieceVoice } from '../../audio/voice';
import { TUNE } from './tune';
import { effectLimit } from '../look/quality';
import { GRADE } from '../look/post';
import { setStormRim, resetStormRim, setFireUplight, resetFireUplight } from '../look/toon';
import { CINE_LENS, registerPostDofLayer, unregisterPostDofLayer } from '../look/cineLens';
import { VolumetricCloudSystem, setVolumetricSky } from '../look/volumetricClouds';
import { PixelSkyCardRing } from '../look/pixelSkyCards';
import { CineShotPlayer, type CineShotKnot, type CineShotImpulse, type CineShotPose } from './cineShot';
import type { UiLayer } from '../ui3d/layer';
import type { BtnName } from './input';
import {
  SetpieceQteChain,
  type SetpieceQteHudState,
  type SetpieceQteInputSnap,
  type SetpieceQteMode,
  type SetpieceQteResult,
} from './setpieceQte';
import { TempleQteChoreo } from './templeQteChoreo';
import { TempleT2Runner, type TempleBranchChoice, type TempleRiseSyncState } from './templeT2Runner';
import { TempleShiftCollapseFx, type DebrisAuditBox } from './templeShiftFx';
import {
  TempleP2RiderSystem,
  type RiderRisePhase,
  type TempleP2RiderClaim,
} from './templeP2Riders';
import {
  TempleBossIntroController,
  buildTempleHeadlessStatue,
  buildTempleRainPuddle,
  TEMPLE_STATUE_POS,
  type TempleBossIntroCallbacks,
} from './templeBossIntro';
import {
  TemplePlayController,
  TEMPLE_BELL_POS,
  TEMPLE_QUE_POS,
  TEMPLE_LANTERN_POS,
  type TempleRuleSnapshot,
} from './templePlay';
import type { EKind, Foe } from './enemy';
import {
  applyBreathOverlay,
  createZeroPose,
  resolvePoseInput,
  sampleCineTrack,
  type CineActorController,
  type CineTrack,
} from './cineActing';
import {
  LightningSystem,
  LightningRibbonBatch,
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
const RISE_TARGET = 225.0; // Total virtual altitude gained (metres) so perspective shrinks ground flames >12x into a wildfire map!
const CLOUD_START_Y = 25.5; // Base altitude of flat black thundercloud underside in Phase 1 (clearly looming over the ruined temple!)
const CLOUD_HOLD_Y = -52.0; // Lowered cloud sea floor during Hero Hold so ~36-40m of sculpted rock pillar punches up dramatically out of a billowing cloud-wave collar!
const CLOUD_TOP_SETTLE_Y = -4.2; // Phase-2 combat billowing cloud sea tops right outside the broken wall stubs!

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
  foes?: () => Foe[];
  bossFoe?: () => Foe | null;
  onFlagBlast?: (flag: Foe, boltFrom: THREE.Vector3) => void;
  onQueStrike?: (queId: 'que_w' | 'que_e', pos: THREE.Vector3, dmg: number, fromBoss: boolean) => void;
  onSkyCallCatch?: (boss: Foe, dmg: number, kneelDur: number) => void;
  onSkyCallMiss?: (pos: THREE.Vector3, r: number, dmg: number) => void;
  minions?: () => Array<{ id: number; a: BattleActor; pos: THREE.Vector3 }>;
  setHeroInv: (s: number) => void;
  stageMood: () => Mood | null;
  qteHooks?: TempleQteHooks;
  uiLayer?: UiLayer;
  onVibrate?: (level: 'light' | 'medium' | 'heavy') => void;
  onQteMissDamage?: (dmg: number) => void;
  onQteComplete?: (res: SetpieceQteResult) => void;
  onBossShout?: (which: 'cangtian' | 'huangtian', dur: number) => void;
  hideBossBanner?: () => void;
  onShiftStart?: () => void;
  onShiftEnd?: () => void;
  /** 28l: 统计主玩法层当前可见的地面标记/圈（蓄力圈、杀意圈、QTE 圈、受击弧、飞镖瞄线、预警圈等）。 */
  countGameplayMarkers?: () => number;
}

export type TempleCam = CineShotPose;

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

// ------------------------------------------------------------------ 1. Towering Stepped Voxel Thundercloud Canopy (10–40× wider than temple!)
interface CloudCluster {
  cx: number;
  cz: number;
  yOff: number;
  hw: number;
  hd: number;
  h: number;
  ring: number; // 0 = inner storm ring, 1 = vast north/outer wall, 2 = colossal Hero-Hold thunderhead mountains
  seed: number;
}

type CloudMode = 'p1' | 'hold' | 'p2';

/**
 * Colossal stepped voxel thundercloud ring, towering thunderhead mountains & flat dark cloud belly (2 draw calls total):
 *   - 'p1': looms overhead & across the north horizon (10× larger than the ruined temple), flat black underside
 *   - 'hold': colossal thunderhead mountains (dozens of times larger than the terrace!) ringing a giant jagged cloud-sea hole
 *             directly around the slender rock pillar, with multiple interior cloud lightning cores & fire-lit hole rims!
 *   - 'p2': multi-layer receding cloud sea below the terrace drifting in one direction with bright 12fps-pulsing fire rifts!
 */
class ThundercloudCanopy {
  readonly group = new THREE.Group();
  private shellBatch: VoxelBoxBatch;
  private coreBatch: VoxelBoxBatch;
  private p1Clusters: CloudCluster[] = [];
  private holdClusters: CloudCluster[] = [];
  private p2Clusters: Array<CloudCluster & { layer: 0 | 1 | 2; speed: number; span: number }> = [];
  private riftGlows: Array<{ x: number; z: number; hw: number; hd: number }> = [];
  private t = 0;
  private stepAcc = 0;
  private litWaveIdx = 0;
  private litPos: { x: number; z: number } | null = null;
  private litTimer = 1.1;
  private litAge = 99;
  private driftDist = 0;
  private mode: CloudMode = 'p1';

  constructor() {
    this.group.name = 'templeThunderclouds';
    const qRatio = Math.max(0.55, Math.min(1.0, effectLimit(100) / 100));
    const rng = makeRng(88421);

    // A) Phase-1 & Cloud-Punch clusters (looming flat black storm belly overhead & north horizon!)
    const ringSpots: ReadonlyArray<readonly [number, number, number, number, number]> = [
      [-23, -24, 10.5, 8.0, 4.2],
      [ -4, -27,  8.5, 7.2, 4.0],
      [ 14, -25,  9.0, 7.5, 4.1],
      [ 31, -22, 11.0, 9.0, 4.5],
      [-36, -21, 11.5, 9.5, 4.6],
      [-25,  -7,  9.5, 10.5, 3.8],
      [-29,  11, 11.0, 11.0, 3.6],
      [ 25,  -7,  9.5, 10.5, 3.8],
      [ 29,  11, 11.0, 11.0, 3.6],
      [-48, -46, 22, 16, 8.8],
      [-12, -52, 19, 15, 8.5],
      [ 32, -48, 22, 16, 9.0],
      [ 72, -38, 23, 18, 9.4],
      [-76, -36, 23, 18, 9.4],
      // Flanking overhead storm ceiling banks (leaves a clean center sightline corridor during Cloud Punch so Hero & Shi Lei are NEVER occluded by a cloud slab!)
      [-28,  -6, 18, 20, 9.5],
      [ 28,  -6, 18, 20, 9.5],
      [  0, -34, 28, 14, 10.5],
      [-38,  18, 24, 18, 8.0],
      [ 38,  18, 24, 18, 8.0],
    ];
    for (const [cx, cz, hw, hd, h] of ringSpots) {
      this.p1Clusters.push({ cx, cz, yOff: (rng() - 0.5) * 0.8, hw, hd, h, ring: 0, seed: rng() * 100 });
    }
    const outerSpots: ReadonlyArray<readonly [number, number, number, number, number]> = [
      [-126, -86, 40, 28, 16.5],
      [ -64, -98, 42, 30, 18.5],
      [  -4, -108, 46, 30, 20.0],
      [  58, -100, 42, 28, 18.0],
      [ 124, -86, 40, 28, 16.5],
      [-110, -142, 48, 28, 22.0],
      [ -28, -150, 52, 28, 24.0],
      [  52, -146, 50, 28, 23.0],
      [ 128, -134, 44, 28, 20.5],
      [ -44, -60, 28, 17, 11.0],
      [  44, -60, 28, 17, 11.0],
    ];
    for (const [cx, cz, hw, hd, h] of outerSpots) {
      this.p1Clusters.push({ cx, cz, yOff: 1.0 + (rng() - 0.5) * 1.6, hw, hd, h, ring: 1, seed: rng() * 100 });
    }

    // B) HERO-HOLD COMPOSITION (mounted at CLOUD_HOLD_Y = -32m, camera at (24, 14.5, 208) looking at (30.5, -13, -8), fov 30):
    //    Terrace sits at upper-left rule-of-thirds (-0.35, +0.26), 32m rock pillar punches cleanly out of the cloud sea!
    //    - Lower-right (x = +32..+115, z = -35..+58): MASSIVE open jagged cloud-sea crater showing the glowing fire sea far below!
    //    - Upper-right (x = +85..+220, z = -110..-185): COLOSSAL thundercloud mountain towering way higher than the terrace (y up to +44m), still leaving sky strip above!
    //    - Upper-left & far horizon: lower terraced cloud shelf leaving a clean strip of quiet night sky + narrow rose-gold dusk horizon glow!
    const holdRingSea: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
      // Left & foreground cloud sea framing the pillar and closing the west/south-west floor
      [-92,  46,  0.0, 68, 42, 11.0],
      [-18,  72, -1.0, 56, 28,  9.5],
      [-110, -24, 1.0, 68, 46, 14.0],
      [-18, -56,  1.5, 50, 32, 13.0],
      [-175, 16,  1.5, 64, 54, 16.0],
      // Outer east & far south-east rim framing the huge lower-right fire crater!
      [168,  34,  0.5, 52, 42, 13.0],
      [172, -44,  1.5, 58, 42, 16.0],
      [ 84,  94, -1.5, 64, 22,  9.0],
      [ 72, -76,  2.5, 52, 26, 15.0],
    ];
    for (const [cx, cz, yOff, hw, hd, h] of holdRingSea) {
      this.holdClusters.push({ cx, cz, yOff, hw, hd, h, ring: 0, seed: rng() * 100 });
    }
    const holdMountains: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
      // Upper-RIGHT colossal thunderhead mountain (tallest peak in the frame, well above terrace y=0, leaving narrow rose-gold + deep indigo sky above!)
      [126, -124,  6.0, 74, 48, 70.0],
      [194, -106,  5.0, 68, 46, 62.0],
      [ 66, -148,  6.0, 62, 42, 54.0],
      [176, -172,  8.0, 86, 50, 76.0],
      // Left / NW supporting storm wall (rises high enough to frame a NARROW rose-gold horizon strip above it, lower than the upper-right giant!)
      [-118, -126, 6.0, 68, 44, 54.0],
      [ -48, -146, 6.0, 64, 42, 48.0],
      [-185,  -92, 5.0, 68, 44, 48.0],
      // High upper-left cloud anvil lip from which the Hero Hold lightning zigzags down onto Shi Lei's staff!
      [ -28,  -26, 82.0, 42, 26, 18.0],
    ];
    for (const [cx, cz, yOff, hw, hd, h] of holdMountains) {
      this.holdClusters.push({ cx, cz, yOff, hw, hd, h, ring: 2, seed: rng() * 100 });
    }

    // C) PHASE-2 RECEDING MULTI-LAYER CLOUD SEA (mounted at CLOUD_TOP_SETTLE_Y = -8.5m -> sits 3.5..13.5m BELOW the terrace floor!)
    //    Three depth tiers streaming steadily EASTWARD (+X) with crisp jagged holes directly along the combat camera's upper/side sightline (slope 0.44..0.58)!
    const p2LayerSpecs: ReadonlyArray<readonly [number, number, number, number, number, number, 0 | 1 | 2]> = [
      // Layer 0 (upper drifting cloud billows at world y = -4.8..-2.6m, fast east drift 2.6 m/s, bright silver-slate crests!)
      [-52, -23,  3.6,  9.5, 4.2, 2.2, 0],
      [-23, -24,  3.7,  6.0, 3.6, 2.0, 0],
      [ 11, -24,  3.6,  6.2, 3.8, 2.1, 0],
      [ 44, -23,  3.7,  9.5, 4.2, 2.2, 0],
      [-46, -46,  3.4, 14.0, 6.0, 2.6, 0],
      [ -4, -48,  3.5, 11.5, 5.8, 2.5, 0],
      [ 42, -46,  3.4, 14.5, 6.0, 2.6, 0],
      [-32,  -2,  3.4,  6.5, 6.5, 2.2, 0],
      [ 32,  -2,  3.4,  6.5, 6.5, 2.2, 0],
      // Layer 1 (mid receding cloud deck at world y = -7.8..-5.4m, medium east drift 1.4 m/s, frames the jagged fire holes!)
      [-58, -33,  0.6, 13.0, 6.5, 2.4, 1],
      [-28, -34,  0.5,  6.8, 5.2, 2.2, 1],
      [ -5, -34,  0.6,  5.5, 4.8, 2.2, 1],
      [ 27, -33,  0.5,  7.5, 5.4, 2.2, 1],
      [ 56, -33,  0.6, 13.5, 6.5, 2.4, 1],
      [-42, -52,  0.4, 20.0, 9.5, 3.0, 1],
      [  2, -54,  0.5, 18.0, 9.0, 3.0, 1],
      [ 44, -52,  0.4, 20.0, 9.5, 3.0, 1],
      [-34, -14,  0.5,  7.5, 6.5, 2.2, 1],
      [ 34, -14,  0.5,  7.5, 6.5, 2.2, 1],
      [-34,   8,  0.4,  9.5, 8.5, 2.2, 1],
      [ 34,   8,  0.4,  9.5, 8.5, 2.2, 1],
      // Layer 2 (deep bottom storm deck at world y = -12.5..-9.8m, slow drift 0.6 m/s, dark indigo abyss framing fire holes!)
      [-64, -38, -4.0, 24.0, 16.0, 2.8, 2],
      [ 64, -38, -4.0, 24.0, 16.0, 2.8, 2],
      [  0, -64, -4.0, 62.0, 16.0, 3.5, 2],
      [-50,   0, -4.2, 20.0, 24.0, 2.8, 2],
      [ 50,   0, -4.2, 20.0, 24.0, 2.8, 2],
    ];
    for (const [cx, cz, yOff, hw, hd, h, layer] of p2LayerSpecs) {
      const speed = layer === 0 ? 2.6 : layer === 1 ? 1.35 : 0.55;
      const span = layer === 0 ? 118 : layer === 1 ? 140 : 172;
      this.p2Clusters.push({ cx, cz, yOff, hw, hd, h, ring: layer, layer, speed, span, seed: rng() * 100 });
    }

    // Vivid glowing orange-red fire-sea rifts positioned squarely at z = -34..-42 (slope 0.48..0.56 -> dead-center in top-down p2_fight.png!)
    this.riftGlows = [
      { x: -16, z: -36, hw: 6.8, hd: 5.5 },
      { x:   3, z: -38, hw: 7.8, hd: 6.0 },
      { x:  20, z: -35, hw: 6.5, hd: 5.2 },
      { x: -24, z: -18, hw: 4.5, hd: 6.5 },
      { x:  24, z: -18, hw: 4.5, hd: 6.5 },
      { x: -28, z: -46, hw: 9.0, hd: 6.5 },
      { x:  16, z: -48, hw: 9.5, hd: 6.5 },
    ];

    const maxShell = Math.round(Math.max(this.p1Clusters.length, this.holdClusters.length, this.p2Clusters.length, 44) * 10 * qRatio) + 96;
    const maxCore = Math.round(Math.max(this.p1Clusters.length, this.holdClusters.length, this.p2Clusters.length, 44) * 4 * qRatio) + 64;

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

  setMode(m: CloudMode) {
    if (this.mode !== m) {
      this.mode = m;
      this.rebuild();
    }
  }

  setPhase2(on: boolean) {
    this.setMode(on ? 'p2' : 'p1');
  }

  /** Force an immediate internal sheet-lightning flash in a cloud cluster. */
  pulseInternal(clusterIdx?: number) {
    const list = this.mode === 'hold' ? this.holdClusters : this.mode === 'p2' ? this.p2Clusters : this.p1Clusters;
    this.litWaveIdx = clusterIdx != null ? (clusterIdx % list.length) : Math.floor(Math.random() * list.length);
    this.litPos = null;
    this.litAge = 0;
    this.rebuild();
  }

  /** Illuminate the exact patch of cloud sea surrounding a world-space outer lightning impact (from inside!). */
  pulseAt(worldX: number, worldZ: number) {
    this.litPos = { x: worldX, z: worldZ };
    this.litAge = 0;
    this.rebuild();
  }

  private rebuild() {
    this.shellBatch.reset();
    this.coreBatch.reset();
    const dx = Math.sin(this.driftDist * 0.25) * 4.2;

    if (this.mode === 'hold') {
      // HERO HOLD MODE: Thin-slab stacked terraced storm clouds (bright lavender-slate tops #7a7ea3 -> slate-violet #474c78 -> deep indigo #2a2f52, ZERO pure black!)
      // Clouds rimming the lower-right fire crater get 2-3 stepped warm amber-rose underside tiers (#d99a5b -> #b9714e -> #6c4c64)!
      const litIndices = new Set<number>([
        (this.litWaveIdx) % this.holdClusters.length,
        9, 11, 12,
      ]);
      for (let i = 0; i < this.holdClusters.length; i++) {
        const cl = this.holdClusters[i];
        const cx = cl.cx + dx * (cl.ring === 0 ? 0.8 : 0.3);
        const cy = cl.yOff;
        const cz = cl.cz;
        const lit = litIndices.has(i) && (cl.ring === 2 || this.litAge < 0.72);
        const nearFireCrater = cl.ring === 0 && cx > -35 && cz > -85;
        const tiers = cl.ring === 2 ? 6 : 4;
        const stepH = cl.h / tiers;

        for (let ti = 0; ti < tiers; ti++) {
          const u = ti / Math.max(1, tiers - 1); // 0 = flat dark bottom, 1 = bright lavender top
          // Stepped horizontal terrace profile: wide flat belly, irregular stepped shelves, slight anvil flare on top tier of giant peaks!
          const anvil = cl.ring === 2 && ti === tiers - 1 ? 0.16 : 0;
          const wK = Math.max(0.32, 1.0 - u * 0.56 + anvil + (ti === 1 ? 0.06 : 0));
          const dK = Math.max(0.34, 1.0 - u * 0.50 + anvil * 0.5);
          const ox = Math.sin(cl.seed + ti * 1.7) * cl.hw * 0.12 * u;
          const oz = Math.cos(cl.seed + ti * 2.1) * cl.hd * 0.08 * u;
          const y0 = cy + ti * stepH;
          const y1 = y0 + stepH * 0.96;
          const tw = cl.hw * wK;
          const td = cl.hd * dK;

          // True indigo-violet color script (red+blue enriched to compensate Dunhuang grade -> lands squarely on #2a2f52 / #474c78 / #7a7ea3 post-ACES!)
          let sideC = ti === 0 ? 0x3b346a : ti === 1 ? 0x483f7c : ti === 2 ? 0x574c90 : ti === 3 ? 0x675ba2 : ti === 4 ? 0x766ab2 : 0x8478be;
          let topC  = ti === 0 ? 0x4e4684 : ti === 1 ? 0x5e5496 : ti === 2 ? 0x6e64a8 : ti === 3 ? 0x7e74b8 : ti === 4 ? 0x8c82c4 : 0x988ed0;
          let botC  = ti === 0 ? 0x332d5e : 0x3e376e;

          // Subtle 3-step warm amber-rose fire bounce strictly on crater-facing undersides (NEVER a loud solid orange stripe!)
          if (nearFireCrater && ti === 0) {
            sideC = 0x6b4a66; topC = 0x584e88; botC = 0xc67e56;
          } else if (nearFireCrater && ti === 1) {
            sideC = 0x574674; topC = 0x685d98; botC = 0xa86650;
          } else if (cl.ring === 2 && ti === 0 && cx > 20) {
            sideC = 0x50406e; botC = 0x985e52;
          }

          // Internal lightning core tucked recessed inside mid-tier thin-slab gaps (#c9c4f0, NEVER a flat grey box!)
          if (lit && ti === Math.floor(tiers * 0.45)) {
            const gapX = cx + ox + (i & 1 ? 0.12 : -0.12) * tw;
            this.coreBatch.pushBounds(
              gapX - tw * 0.28, y0 + stepH * 0.18, cz + oz - td * 0.68,
              gapX + tw * 0.28, y1 - stepH * 0.18, cz + oz + td * 0.68,
              0x9e94dc, 0xc4bce8, 0x8278c4,
            );
            // Flanking indigo-violet cloud ledges framing the recessed lightning core
            this.shellBatch.pushBounds(cx + ox - tw, y0, cz + oz - td, gapX - tw * 0.26, y1, cz + oz + td, sideC, topC, botC);
            this.shellBatch.pushBounds(gapX + tw * 0.26, y0, cz + oz - td, cx + ox + tw, y1, cz + oz + td, sideC, topC, botC);
          } else {
            this.shellBatch.pushBounds(cx + ox - tw, y0, cz + oz - td, cx + ox + tw, y1, cz + oz + td, sideC, topC, botC);
          }
        }
      }
      this.shellBatch.commit();
      this.coreBatch.commit();
      return;
    }

    // PHASE 2 COMBAT MODE: Multi-layer thin-slab receding indigo-violet cloud sea flowing EASTWARD (+X),
    // with restrained glowing amber-red fire veins peering through deep jagged rifts & localized internal lightning!
    if (this.mode === 'p2') {
      const step12 = Math.floor(this.t * 12);
      // 1) Deep warm umber + thin amber-gold wildfire veins peeking through the cloud holes (NOT flat red rectangles!)
      for (let i = 0; i < this.riftGlows.length; i++) {
        const rf = this.riftGlows[i];
        const ph = Math.sin(step12 * 0.72 + i * 1.9);
        const bright = ph > 0.05;
        // Warm dark-umber charred ground bed inside the cloud hole (#3c2b24)
        this.shellBatch.push(rf.x, -1.1, rf.z, rf.hw * 1.18, 0.35, rf.hd * 1.18, 0x3c2c25, 0x48352c, 0x30231e);
        // Ember outer vein (#c2452e -> #f08a3c)
        this.coreBatch.push(rf.x + (i & 1 ? 0.6 : -0.6), -0.45, rf.z, rf.hw * 0.84, 0.28, rf.hd * 0.36, 0xb8422c, 0xdc7234);
        // Thin luminous gold fire line core (#ffd27a)
        this.coreBatch.push(rf.x - (i & 1 ? 0.5 : -0.5), -0.05, rf.z + 0.35, rf.hw * 0.62, 0.22, rf.hd * 0.16, bright ? 0xf08a3c : 0xc86430, bright ? 0xffd27a : 0xe89242);
      }

      // 2) Three receding depth layers of thin terraced indigo-violet cloud slabs drifting EASTWARD (+X)!
      const litActive = this.litAge < 0.42;
      for (let i = 0; i < this.p2Clusters.length; i++) {
        const cl = this.p2Clusters[i];
        const half = cl.span * 0.5;
        let cx = cl.cx + this.t * cl.speed;
        cx = ((((cx + half) % cl.span) + cl.span) % cl.span) - half;
        if (Math.abs(cx) < 16.5 && cl.cz > -18.5 && cl.cz < 15.0) continue;
        if (cl.layer <= 1 && cl.cz > -44 && cl.cz < -28 && ((cx > -21 && cx < -10) || (cx > -4 && cx < 10) || (cx > 14 && cx < 25))) continue;

        const cy = cl.yOff;
        const cz = cl.cz;

        let litK = 0;
        if (litActive) {
          if (this.litPos) {
            const d = Math.hypot(cx - this.litPos.x, cz - this.litPos.z);
            if (d < 16) litK = 1.0;
            else if (d < 28) litK = 0.58;
          } else {
            const dIdx = Math.abs(i - (this.litWaveIdx % this.p2Clusters.length));
            if (dIdx === 0) litK = 1.0;
            else if (dIdx === 1) litK = 0.55;
          }
        }

        // Rich true indigo-violet receding tiers (compensated for Dunhuang teal shift -> #7a7ea3 top, #474c78 mid, #2a2f52 deep!)
        const sideCol = cl.layer === 0 ? 0x5c5292 : cl.layer === 1 ? 0x483f7c : 0x373064;
        const topCol  = cl.layer === 0 ? 0x7e74b4 : cl.layer === 1 ? 0x62589a : 0x4b4280;
        const botCol  = cl.layer === 0 ? 0x4a407a : 0xb26850;

        // 3 stacked thin horizontal stepped tiers per drifting cloud bank
        const h1 = cy + cl.h * 0.34, h2 = cy + cl.h * 0.68, h3 = cy + cl.h;
        this.shellBatch.pushBounds(cx - cl.hw, cy, cz - cl.hd, cx + cl.hw, h1, cz + cl.hd, sideCol, topCol, botCol);
        const mw = cl.hw * 0.78, md = cl.hd * 0.76;
        if (litK > 0.25) {
          const litHex = litK > 0.7 ? 0xb8acee : 0x8c82cc;
          const litTop = litK > 0.7 ? 0xded6fc : 0xb6acec;
          this.coreBatch.pushBounds(cx - mw * 0.76, h1 + 0.04, cz - md * 0.76, cx + mw * 0.76, h2 - 0.04, cz + md * 0.76, litHex, litTop, 0xa296de);
          this.shellBatch.pushBounds(cx - mw, h1, cz - md, cx - mw * 0.68, h2, cz + md, sideCol, topCol, botCol);
          this.shellBatch.pushBounds(cx + mw * 0.68, h1, cz - md, cx + mw, h2, cz + md, sideCol, topCol, botCol);
        } else {
          this.shellBatch.pushBounds(cx - mw, h1, cz - md, cx + mw, h2, cz + md, sideCol, topCol, botCol);
        }
        const cw = cl.hw * 0.50, cd = cl.hd * 0.52;
        this.shellBatch.pushBounds(cx - cw + (i & 1 ? 0.6 : -0.6), h2, cz - cd, cx + cw + (i & 1 ? 0.6 : -0.6), h3, cz + cd, topCol, 0x8e84c2, sideCol);
      }

      this.shellBatch.commit();
      this.coreBatch.commit();
      return;
    }

    // PHASE 1 & ASCENT MODE: Multi-tier thin horizontal terraced storm clouds (deep indigo #2a2f52 -> slate violet #474c78 -> dusty lavender #7a7ea3),
    // with 2-3 stepped warm amber-rose fire-lit undersides (#d99a5b -> #b9714e -> #6e4e62) and travelling #c9c4f0 internal lightning!
    const activeWave = this.litAge < 0.48;
    const waveStep = Math.floor(this.litAge / 0.14);

    for (let i = 0; i < this.p1Clusters.length; i++) {
      const cl = this.p1Clusters[i];
      const cx = cl.cx + dx * (cl.ring === 0 ? 1.0 : 0.45);
      const cy = cl.yOff;
      const cz = cl.cz;

      let litK = 0;
      if (activeWave) {
        const dIdx = Math.abs(i - ((this.litWaveIdx + waveStep) % this.p1Clusters.length));
        if (dIdx === 0) litK = 1.0;
        else if (dIdx === 1) litK = 0.55;
      }

      const tiers = cl.ring === 1 ? 5 : 4;
      const stepH = cl.h / tiers;
      const overFire = cz < -18; // clouds above the burning wheatfield catch stepped warm amber-rose bounce on lower 2 tiers!

      for (let ti = 0; ti < tiers; ti++) {
        const u = ti / Math.max(1, tiers - 1);
        const wK = Math.max(0.36, 1.0 - u * 0.54 + (ti === 1 ? 0.05 : 0));
        const dK = Math.max(0.38, 1.0 - u * 0.48);
        const ox = Math.sin(cl.seed + ti * 1.9) * cl.hw * 0.10 * u;
        const y0 = cy + ti * stepH;
        const y1 = y0 + stepH * 0.96;
        const tw = cl.hw * wK;
        const td = cl.hd * dK;

        // Farther ring (ring === 1) is slightly lighter & cooler indigo-violet ("越远越浅越冷")!
        const farBoost = cl.ring === 1 ? 1 : 0;
        let sideC = ti === 0 ? (farBoost ? 0x463e78 : 0x393266)
          : ti === 1 ? (farBoost ? 0x544a8a : 0x463e76)
          : ti === 2 ? (farBoost ? 0x64589c : 0x564c8a)
          : ti === 3 ? (farBoost ? 0x7468ae : 0x665c9e)
          : 0x8276bc;
        let topC = ti === 0 ? 0x524886 : ti === 1 ? 0x62589a : ti === 2 ? 0x7468ae : ti === 3 ? 0x8478be : 0x9286cc;
        let botC = farBoost ? 0x3c3468 : 0x322c5c;

        // 2-step warm amber-rose underside facing the burning wheatfield below (#d99a5b -> #b9714e -> #6c4c66)
        if (overFire && ti === 0) {
          sideC = 0x704c64;
          botC = 0xd29058;
        } else if (overFire && ti === 1) {
          sideC = 0x5a4876;
          botC = 0xb46c52;
        }

        if (litK > 0.25 && ti === Math.floor(tiers * 0.45)) {
          const litHex = litK > 0.7 ? 0xb8b2ea : 0x8884c6;
          const litTop = litK > 0.7 ? 0xdad6f8 : 0xb2aee8;
          this.coreBatch.pushBounds(cx + ox - tw * 0.56, y0 + 0.08, cz - td * 0.78, cx + ox + tw * 0.56, y1 - 0.08, cz + td * 0.78, litHex, litTop, 0xa29ee0);
          this.shellBatch.pushBounds(cx + ox - tw, y0, cz - td, cx + ox - tw * 0.50, y1, cz + td, sideC, topC, botC);
          this.shellBatch.pushBounds(cx + ox + tw * 0.50, y0, cz - td, cx + ox + tw, y1, cz + td, sideC, topC, botC);
        } else {
          this.shellBatch.pushBounds(cx + ox - tw, y0, cz - td, cx + ox + tw, y1, cz + td, sideC, topC, botC);
        }
      }
    }

    this.shellBatch.commit();
    this.coreBatch.commit();
  }

  update(dt: number) {
    this.t += dt;
    this.driftDist += dt * (this.mode === 'p2' ? 1.8 : 0.45);
    this.litAge += dt;
    this.litTimer -= dt;
    if (this.litTimer <= 0) {
      this.litTimer = 1.8 + Math.random() * 1.2;
      const list = this.mode === 'hold' ? this.holdClusters : this.p1Clusters;
      this.litWaveIdx = Math.floor(Math.random() * list.length);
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

// ------------------------------------------------------------------ 2. Sculpted Asymmetric Geological Rock Pillar (Foundations + Faulted Ochre Strata + Vertical Clefts + Roots + Half-Walls!)
function buildRockPillarSkirt(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'templeRockPillar';
  const qRatio = Math.max(0.55, Math.min(1.0, effectLimit(100) / 100));
  const maxBoxes = Math.round(720 * qRatio);
  const batch = new VoxelBoxBatch(maxBoxes, {
    name: 'templeRockPillarMesh',
    emissive: false,
    shade: true,
    toneMapped: true,
  });

  const x0 = PLAY.x0 - 0.68, x1 = PLAY.x1 + 0.68;
  const z0 = PLAY.z0 - 0.56, z1 = PLAY.z1 + 0.88;
  const cx = (x0 + x1) * 0.5, cz = (z0 + z1) * 0.5;
  const hw = (x1 - x0) * 0.5, hd = (z1 - z0) * 0.5;

  // Color helpers: lit West/SW flank (+16% catching lightning & fire) vs shadowed East/SE flank (-18% cool umber-indigo) for strong 3D chiaroscuro volume!
  const cTmp = new THREE.Color();
  const tintFace = (hex: number, litSide: boolean, depthFade = 0): number => {
    cTmp.setHex(hex);
    if (litSide) {
      cTmp.r = Math.min(1, cTmp.r * 1.15 + 0.02);
      cTmp.g = Math.min(1, cTmp.g * 1.12 + 0.015);
      cTmp.b = Math.min(1, cTmp.b * 1.08 + 0.01);
    } else {
      cTmp.r *= 0.78;
      cTmp.g *= 0.78;
      cTmp.b = Math.min(1, cTmp.b * 0.88 + 0.018);
    }
    if (depthFade > 0) {
      // Lower buried column gently cools toward deep indigo-umber so it seats naturally into the cloud sea
      cTmp.lerp(new THREE.Color(0x3b3556), Math.min(0.45, depthFade));
    }
    return cTmp.getHex();
  };

  // ── A) TOP TEMPLE FOUNDATION (y = -0.06..-3.8m): Dressed Han ashlar stone courses (条石) + compacted rammed-earth plinth (夯土)!
  // Calibrated for ACES so limestone courses read warm sandstone-grey and rammed earth reads muted ochre-clay, distinct from bedrock below!
  batch.pushBounds(x0, -1.55, z0, x1, -0.06, z1, 0x7a6f60, 0x908474, 0x5c5348);
  // Ashlar stone course joints & protruding corner quoins along S, E, W faces
  for (let kx = -3; kx <= 3; kx++) {
    const bx = cx + kx * (hw * 0.28);
    const lit = bx < cx + 1.0;
    const bw = hw * 0.13;
    const jut = (Math.abs(kx) === 3) ? 0.55 : ((kx & 1) ? 0.28 : 0.14);
    batch.pushBounds(bx - bw, -1.52, z1 - 0.2, bx + bw, -0.10, z1 + jut, tintFace(0x887c6c, lit), tintFace(0x9c907e, lit), 0x62584c);
  }
  // Thin mortar course seam at y = -1.6m
  batch.pushBounds(x0 + 0.15, -1.78, z0 + 0.15, x1 - 0.15, -1.52, z1 - 0.15, 0x5a4f44, 0x6c6054, 0x4b423a);
  // Rammed-earth temple plinth (夯土 y = -1.78..-3.75m, warm ochre-clay with subtle horizontal compaction band)
  batch.pushBounds(cx - hw * 0.96, -3.75, cz - hd * 0.96, cx + hw * 0.96, -1.78, cz + hd * 0.96, 0x745f49, 0x8a7258, 0x584738);
  batch.pushBounds(cx - hw * 0.97, -2.85, cz - hd * 0.97, cx + hw * 0.97, -2.58, cz + hd * 0.97, 0x8c765d, 0xa0896e, 0x6b5845);

  // ── B) ASYMMETRIC SCULPTED BEDROCK COLUMN (y = -3.75..-135m):
  // 4 independent overlapping geological fault blocks (SW, SE, NW, NE) with DIFFERENT waist pinches, rock eaves, and staggered strata!
  // Calibrated post-ACES to hit rich ochre-brown strata (#8e7a62 / #7d6650 / #5e4d40) + thin pale mineral seam!
  const strataPalette = [0x74604c, 0x64503e, 0x554437, 0x4a3b32];
  const strataTop     = [0x8a745c, 0x78624d, 0x685444, 0x5c4a3e];
  const seamColor = 0x9c8a70;

  // Vertical slices with organic geological silhouette: wide foundation -> overhanging rock eave (-7..-11m) -> dramatic waist pinch (-16..-28m) -> asymmetric lower buttress flare (-30..-48m) -> deep root shaft!
  interface SliceSpec { yTop: number; yBot: number; wSW: number; wSE: number; wNW: number; wNE: number; dS: number; dN: number; si: number }
  const slices: ReadonlyArray<SliceSpec> = [
    { yTop:  -3.75, yBot:  -6.8, wSW: 0.98, wSE: 0.91, wNW: 0.93, wNE: 0.96, dS: 0.96, dN: 0.92, si: 0 },
    { yTop:  -6.80, yBot: -10.4, wSW: 1.05, wSE: 0.86, wNW: 0.88, wNE: 0.92, dS: 1.02, dN: 0.86, si: 1 }, // SW dramatic overhanging rock eave!
    { yTop: -10.40, yBot: -14.6, wSW: 0.84, wSE: 0.96, wNW: 0.82, wNE: 0.86, dS: 0.88, dN: 0.82, si: 2 }, // SE jutting rock ledge!
    { yTop: -14.60, yBot: -19.2, wSW: 0.72, wSE: 0.76, wNW: 0.75, wNE: 0.70, dS: 0.76, dN: 0.72, si: 3 }, // Waist pinch begins!
    { yTop: -19.20, yBot: -24.8, wSW: 0.64, wSE: 0.68, wNW: 0.66, wNE: 0.62, dS: 0.68, dN: 0.64, si: 1 }, // Tight sculpted waist (收腰)!
    { yTop: -24.80, yBot: -31.5, wSW: 0.78, wSE: 0.64, wNW: 0.72, wNE: 0.74, dS: 0.76, dN: 0.68, si: 0 }, // Mid overhanging rock shelf on SW!
    { yTop: -31.50, yBot: -40.0, wSW: 0.66, wSE: 0.74, wNW: 0.64, wNE: 0.68, dS: 0.70, dN: 0.62, si: 2 }, // Asymmetric SE buttress!
    { yTop: -40.00, yBot: -54.0, wSW: 0.66, wSE: 0.68, wNW: 0.64, wNE: 0.66, dS: 0.66, dN: 0.60, si: 3 },
    { yTop: -54.00, yBot: -72.0, wSW: 0.68, wSE: 0.66, wNW: 0.64, wNE: 0.66, dS: 0.66, dN: 0.60, si: 1 },
    { yTop: -72.00, yBot: -98.0, wSW: 0.68, wSE: 0.66, wNW: 0.64, wNE: 0.66, dS: 0.66, dN: 0.60, si: 2 },
    { yTop: -98.00, yBot: -145., wSW: 0.68, wSE: 0.66, wNW: 0.64, wNE: 0.66, dS: 0.66, dN: 0.60, si: 3 },
  ];

  // Fault-offset vertical shifts per quadrant so horizontal rock strata NEVER line up like uniform stacked planks!
  const faultOff = { sw: 0.0, se: -1.45, nw: 0.95, ne: -0.75 };
  for (let idx = 0; idx < slices.length; idx++) {
    const sl = slices[idx];
    const df = Math.max(0, (-sl.yTop - 22) / 95);
    const baseS = strataPalette[sl.si];
    const baseT = strataTop[sl.si];
    const altS  = strataPalette[(sl.si + 1) % strataPalette.length];
    const altT  = strataTop[(sl.si + 1) % strataTop.length];

    // Inner solid core prevents any see-through cracks between quadrants
    const coreW = Math.min(sl.wSW, sl.wSE, sl.wNW, sl.wNE) * 0.78;
    const coreD = Math.min(sl.dS, sl.dN) * 0.78;
    batch.pushBounds(cx - hw * coreW, sl.yBot, cz - hd * coreD, cx + hw * coreW, sl.yTop, cz + hd * coreD, tintFace(0x52453c, false, df), tintFace(0x66564a, false, df));

    // 4 fault-shifted overlapping rock quadrants with distinct lit (West) vs shadow (East) sides!
    const pushQuad = (qx0: number, qx1: number, qz0: number, qz1: number, yShift: number, litSide: boolean, useAlt: boolean) => {
      const yt = Math.min(-3.65, sl.yTop + yShift);
      const yb = sl.yBot + yShift * 0.85;
      if (yt - yb < 0.5) return;
      const sc = tintFace(useAlt ? altS : baseS, litSide, df);
      const tc = tintFace(useAlt ? altT : baseT, litSide, df);
      const bc = tintFace(0x4b3e36, false, df);
      batch.pushBounds(qx0, yb, qz0, qx1, yt, qz1, sc, tc, bc);
      // Thin crisp pale mineral seam line between strata layers (only in upper 48m where readable!)
      if (idx > 0 && idx < 8) {
        const seamC = tintFace(seamColor, litSide, df * 0.6);
        batch.pushBounds(qx0 - 0.12, yt - 0.36, qz0 - 0.12, qx1 + 0.12, yt + 0.04, qz1 + 0.12, seamC, seamC, sc);
      }
    };

    // SW block (lit side facing camera-left — receives lightning & fire glow!)
    pushQuad(cx - hw * sl.wSW, cx + hw * 0.04, cz - hd * 0.08, cz + hd * sl.dS, faultOff.sw, true, false);
    // SE block (shadowed side facing camera-right — fault-dropped by 1.45m!)
    pushQuad(cx - hw * 0.02, cx + hw * sl.wSE, cz - hd * 0.08, cz + hd * sl.dS * 0.94, faultOff.se, false, true);
    // NW block (lit far-left shoulder)
    pushQuad(cx - hw * sl.wNW, cx + hw * 0.06, cz - hd * sl.dN, cz + hd * 0.08, faultOff.nw, true, true);
    // NE block (shadowed far-right shoulder)
    pushQuad(cx - hw * 0.04, cx + hw * sl.wNE, cz - hd * sl.dN, cz + hd * 0.08, faultOff.ne, false, false);
  }

  // ── C) SCULPTED CRAGGY BUTTRESS RIBS & DEEP VERTICAL FRACTURE CLEFTS (竖裂) breaking horizontal monotony!
  const rng = makeRng(9413);
  if (qRatio > 0.6) {
    // 5 tall vertical fractured rock ribs + dark vertical cleft seams running down the South face (facing our camera!)
    const southCrags: ReadonlyArray<readonly [number, number, number, number, boolean]> = [
      // [xFrac, yTop, yBot, jut, litSide]
      [-0.72,  -4.0, -36.0, 2.2, true],
      [-0.26,  -5.5, -42.0, 1.8, true],
      [ 0.14,  -4.2, -32.0, 1.6, false],
      [ 0.56,  -6.0, -44.0, 2.4, false],
      [-0.50, -18.0, -56.0, 1.9, true],
    ];
    for (let ci = 0; ci < southCrags.length; ci++) {
      const [xf, yT, yB, jut, lit] = southCrags[ci];
      const steps = 6;
      const sh = (yT - yB) / steps;
      let curX = cx + xf * hw * 0.85;
      for (let k = 0; k < steps; k++) {
        const yt = yT - k * sh;
        const yb = yt - sh * 1.05;
        const sc = yt > -14 ? 0.92 : yt > -25 ? 0.72 : yt > -36 ? 0.74 : 0.60;
        const zFace = cz + hd * sc;
        const rw = 1.6 + rng() * 1.6;
        const rJut = jut * (0.65 + 0.45 * rng());
        const sHex = tintFace(strataPalette[(ci + k) % 4], lit, Math.max(0, (-yt - 22) / 90));
        const tHex = tintFace(strataTop[(ci + k) % 4], lit, Math.max(0, (-yt - 22) / 90));
        batch.pushBounds(curX - rw, yb, zFace - 0.8, curX + rw, yt, zFace + rJut, sHex, tHex, 0x443832);
        // Dark recessed vertical fissure cleft hugging the right side of each crag rib!
        batch.pushBounds(curX + rw - 0.15, yb + 0.2, zFace + rJut * 0.45, curX + rw + 0.72, yt - 0.1, zFace + rJut + 0.18, 0x382e30, 0x45393c, 0x2f272a);
        curX += (rng() - 0.5) * 1.4;
      }
    }
    // East & West flank vertical crag buttresses so silhouette edges look authentically jagged & rocky!
    for (const side of [-1, 1] as const) {
      const lit = side < 0;
      for (let k = 0; k < 7; k++) {
        const yt = -4.5 - k * 6.8 - rng() * 2.0;
        const yb = yt - (4.8 + rng() * 3.8);
        const sc = yt > -14 ? 0.94 : yt > -26 ? 0.72 : 0.66;
        const xFace = cx + side * hw * sc;
        const zc = cz + (rng() - 0.5) * hd * sc * 1.25;
        const zd = 2.4 + rng() * 3.2;
        const jut = 1.2 + rng() * 1.8;
        const sHex = tintFace(strataPalette[(k + (side > 0 ? 2 : 0)) % 4], lit, Math.max(0, (-yt - 22) / 90));
        const tHex = tintFace(strataTop[(k + (side > 0 ? 2 : 0)) % 4], lit, Math.max(0, (-yt - 22) / 90));
        if (side < 0) {
          batch.pushBounds(xFace - jut, yb, zc - zd, xFace + 0.6, yt, zc + zd, sHex, tHex, 0x443832);
        } else {
          batch.pushBounds(xFace - 0.6, yb, zc - zd, xFace + jut, yt, zc + zd, sHex, tHex, 0x443832);
        }
      }
    }
  }

  // ── D) CLINGING NATURAL & ARCHITECTURAL DETAILS ON THE UPPER ROCK WALLS (土块、树根、半截墙)!
  // 1) Hanging clumps of torn earth/turf right beneath the foundation lip
  const turfClumps: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-11.5, -1.2, z1 + 0.4, 2.4, 2.2],
    [ -2.2, -1.6, z1 + 0.5, 3.0, 2.6],
    [  8.8, -1.4, z1 + 0.4, 2.6, 2.4],
    [ x1 + 0.4, -1.5, 4.5, 2.0, 2.5],
    [ x0 - 0.4, -1.5, -2.0, 2.0, 2.4],
  ];
  for (const [tx, ty, tz, tw, th] of turfClumps) {
    batch.pushBounds(tx - tw, ty - th, tz - 0.7, tx + tw, ty, tz + 0.7, 0x6b563f, 0x7e684e, 0x4e3e30);
    batch.pushBounds(tx - tw * 0.65, ty - th - 1.4, tz - 0.45, tx + tw * 0.45, ty - th, tz + 0.45, 0x5c4936, 0x6e5942, 0x46382c);
  }

  // 2) Dangling gnarled orthogonal voxel tree roots (树根) hanging 4–9m down the South & East rock walls!
  const rootSpecs: ReadonlyArray<readonly [number, number, number, number]> = [
    [-9.2, -2.0, z1 + 0.75, 7.5],
    [-4.6, -2.4, z1 + 0.85, 9.2],
    [ 3.8, -2.1, z1 + 0.70, 6.8],
    [11.2, -2.6, z1 + 0.65, 8.0],
    [-12.8, -3.0, z1 + 0.55, 6.2],
  ];
  for (let ri = 0; ri < rootSpecs.length; ri++) {
    const [rx0, ry0, rz0, len] = rootSpecs[ri];
    let rx = rx0, ry = ry0;
    const segs = 4;
    const stepY = len / segs;
    for (let s = 0; s < segs; s++) {
      const thick = Math.max(0.18, 0.42 - s * 0.07);
      const col = s < 2 ? 0x6b4a35 : 0x563c2c;
      const topC = s < 2 ? 0x825b42 : 0x6b4b36;
      batch.pushBounds(rx - thick, ry - stepY, rz0 - thick, rx + thick, ry, rz0 + thick, col, topC);
      const jog = ((ri + s) & 1 ? 1 : -1) * (0.55 + (s % 2) * 0.45);
      batch.pushBounds(Math.min(rx, rx + jog), ry - stepY - thick, rz0 - thick, Math.max(rx, rx + jog), ry - stepY + thick, rz0 + thick, col, topC);
      rx += jog;
      ry -= stepY;
    }
  }

    // 3) Half-sheared sandstone & grey-tile temple wall remnants (半截墙) still embedded in the upper South & East cliffs!
  const halfWalls: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
    // [x0, y0, z0, x1, y1, z1]
    [-13.2, -6.2, z1 + 0.1,  -7.8, -1.6, z1 + 1.15],
    [  5.4, -5.8, z1 + 0.1,  11.6, -1.8, z1 + 1.10],
    [ x1 + 0.1, -6.4, -7.0, x1 + 1.15, -1.8, -1.2],
  ];
  for (const [wx0, wy0, wz0, wx1, wy1, wz1] of halfWalls) {
    batch.pushBounds(wx0, wy0, wz0, wx1, wy1 - 0.55, wz1, 0x8c7f6c, 0xa29580, 0x665c4e);
    batch.pushBounds(wx0 - 0.15, wy1 - 0.55, wz0 - 0.15, wx1 + 0.15, wy1, wz1 + 0.15, 0x424d60, 0x5d6b82, 0x323b4a);
  }

  batch.commit();
  g.add(batch.mesh);
  g.visible = false;
  return g;
}

// ------------------------------------------------------------------ 2b. Recognizable Architectural & Earth Debris (瓦 / 梁 / 墙皮石块 / 赭褐土石 — NEVER black blocks!)
interface ClingSlab {
  mesh: THREE.Group;
  releaseT: number;
  released: boolean;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  outDir: THREE.Vector3;
  /** Foreground sweeper passes rapidly near the moving camera lens for cinematic depth! */
  foreground?: boolean;
  fgOffset?: THREE.Vector3;
}

function buildClingSlab(kind: 'roof' | 'beam' | 'wall' | 'eave' | 'rock', seed: number, scale = 1.0): THREE.Group {
  const w = new VoxWorld(0.18 * scale, true);
  if (kind === 'roof') {
    // Recognizable Han slate blue-grey roof tile section (#4a5568 + lit ridges #6b7992 + fire-lit amber edge #e08444!)
    w.box(-6, 0, -4, 6, 1, 4, 0x6b4a35);        // warm timber rafters underneath
    w.box(-7, 2, -5, 7, 3, 5, 0x4a5568);        // slate blue-grey roof tiles
    for (let x = -6; x <= 6; x += 3) w.box(x, 3, -5, x, 3, 5, 0x6c7a92); // bright tile ridges
    w.box(-5, 4, -3, 5, 5, 3, 0x3b4456);        // upper shadow tile course
    w.box(6, 2, -5, 7, 3, 5, 0xe08444, 1);      // warm fire-lit glowing edge!
    w.box(5, 4, -3, 5, 5, 3, 0xc2452e, 1);
  } else if (kind === 'beam') {
    // Recognizable timber tie-beam (#6b4a35 / #875f44) with ONE burning charred ember end (#c2452e / #f08a3c)!
    w.box(-9, -1, -2, 9, 1, 2, 0x6b4a35);       // rich timber body
    w.box(-9,  1, -2, 6, 1, 2, 0x8a6347);       // lit top grain face
    w.box(-9, -1, -2, 9, -1, 2, 0x4f3526);      // shadowed underside
    w.box( 4, -1, -2, 6, 1, 2, 0x3d2a24);       // charred transition collar
    w.box( 6, -1, -2, 8, 1, 2, 0xc2452e, 1);    // glowing ember tip
    w.box( 8, -1, -1, 9, 1, 1, 0xf08a3c, 1);    // bright burning core edge!
    w.box(-4,  2, -2, -1, 3, 2, 0x876045);      // mortise bracket tenon
  } else if (kind === 'eave') {
    // Recognizable upturned cloister eave corner: timber brackets + slate blue-grey tiles + fire-lit amber rim!
    w.box(-5, 0, -5, 5, 1, 5, 0x76523b);
    w.box(-6, 2, -6, 6, 3, 6, 0x4a5568);
    w.box(-6, 3, -6, 6, 3, -5, 0x6c7a92);
    w.box(-6, 2,  5, 6, 3,  6, 0xdc7e40, 1);    // fire-lit eave edge
    w.box(-4, 4, -4, 4, 4, 4, 0x606e84);
  } else if (kind === 'rock') {
    // Ochre-brown rock & earth chunk from the rising pillar (#8e7a62 / #7d6650 / #5e4d40 + pale seam!)
    w.box(-5, -3, -4, 5, 2, 4, 0x7d6650);
    w.box(-4,  2, -3, 5, 3, 3, 0x948066);       // lit upper sandstone face
    w.box(-5, -3, -4, 5, -2, 4, 0x5e4d40);      // shadowed bottom face
    w.box(-5,  0, -4, 5,  0, 4, 0xb8a68a);      // thin pale mineral seam!
  } else {
    // Recognizable sandstone plaster wall & dressed stone block (#b5a78f + bright bevel #cfc2ab + slate cap #4a5568)!
    w.box(-6, -4, -2, 6, 3, 2, 0xb5a78f);       // warm sandstone plaster
    w.box(-6,  2, -2, 6, 3, 2, 0xcfc2ab);       // bright top lit course
    w.box(-6, -4, -2, 6, -3, 2, 0x8c7e6a);      // shadow base course
    w.box(-6, -1,  2, 6, -1, 2, 0x857764);      // recessed mortar joint
    w.box(-6,  4, -3, 6, 5, 3, 0x4a5568);       // slate tile coping
    w.box(-6,  5, -3, 6, 5, -2, 0x6c7a92);      // lit coping rim
  }
  const g = finishVox(w, 1.15);
  g.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = false; });
  g.rotation.set((seed % 3 - 1) * 0.16, ((seed * 7) % 5 - 2) * 0.22, ((seed * 13) % 3 - 1) * 0.14);
  return g;
}

// ------------------------------------------------------------------ 3. Glowing Cracked Fracture Seam Ring + Phase-2 Warm Fire-Crater Rim Glow
function buildFractureSeamRing(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'templeFractureSeam';
  const batch = new VoxelBoxBatch(48, {
    name: 'templeFractureSeamMesh',
    emissive: true,
    shade: false,
    toneMapped: true,
  });
  const x0 = PLAY.x0 - 0.45, x1 = PLAY.x1 + 0.45;
  const z0 = PLAY.z0 - 0.45, z1 = PLAY.z1 + 0.65;
  // Restrained electric-lavender crack seams when the stone slab tears free (hidden once lifted!)
  for (let x = x0; x < x1; x += 3.6) {
    batch.pushBounds(x, -0.16, z0 - 0.20, Math.min(x1, x + 2.2), 0.10, z0 + 0.08, 0x9b92d8, 0xc9c4f0);
    batch.pushBounds(x, -0.16, z1 - 0.08, Math.min(x1, x + 2.2), 0.10, z1 + 0.20, 0x9b92d8, 0xc9c4f0);
  }
  for (let z = z0; z < z1; z += 3.6) {
    batch.pushBounds(x0 - 0.20, -0.16, z, x0 + 0.08, 0.10, Math.min(z1, z + 2.2), 0x9b92d8, 0xc9c4f0);
    batch.pushBounds(x1 - 0.08, -0.16, z, x1 + 0.20, 0.10, Math.min(z1, z + 2.2), 0x9b92d8, 0xc9c4f0);
  }
  batch.commit();
  g.add(batch.mesh);
  g.visible = false;
  return g;
}

/** Subtle warm amber rim bounce reflected up from the wildfire cloud-hole along the outer Phase-2 terrace edge (keeps P2 from reading flat grey-cyan!). */
function buildPhase2WarmRim(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'templePhase2WarmRim';
  const batch = new VoxelBoxBatch(40, {
    name: 'templePhase2WarmRimMesh',
    emissive: true,
    shade: false,
    toneMapped: true,
  });
  const x0 = PLAY.x0 - 0.65, x1 = PLAY.x1 + 0.65;
  const z0 = PLAY.z0 - 0.56, z1 = PLAY.z1 + 0.78;
  // Stepped muted amber-rose glow hugging the outer stone coping lip (N/W/E edges overlooking the cloud fire rifts!)
  batch.pushBounds(x0 - 0.12, -0.18, z0 - 0.24, x1 + 0.12, 0.06, z0 + 0.12, 0xb9714e, 0xd99a5b);
  batch.pushBounds(x0 - 0.22, -0.18, z0, x0 + 0.12, 0.05, z1, 0xa86446, 0xc98856);
  batch.pushBounds(x1 - 0.12, -0.18, z0, x1 + 0.22, 0.05, z1, 0xa86446, 0xc98856);
  batch.pushBounds(x0, -0.22, z1 - 0.06, x1, 0.02, z1 + 0.16, 0x8e5642, 0xb9714e);
  batch.commit();
  g.add(batch.mesh);
  g.visible = false;
  return g;
}

// ------------------------------------------------------------------ 4. Pale Ochre Dust Puffs, Volumetric Cloud Tufts & Discrete Ember Grains (ZERO pole lines, ZERO dark boxes!)
interface RushItem {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  hx: number; hy: number; hz: number;
  age: number; life: number;
  kind: 'ember' | 'dust' | 'puff' | 'rock' | 'rain' | 'pebble';
  col: number;
  topCol: number;
  botCol?: number;
  /** True for the rare larger near-lens cinders rendered with bright core + shaded dark ember shell */
  nearCinder?: boolean;
  /** True for wide blurred near-lens flanking rain streaks */
  nearRain?: boolean;
  /** 0 = low bright molten gold/orange, 1 = high dim burnt orange/crimson */
  altDim?: number;
  seed: number;
}

class AscentRushFX {
  readonly mesh = new THREE.Group();
  private batch: VoxelBoxBatch;
  private emberBatch: VoxelBoxBatch;
  private rainBatch: LightningRibbonBatch;
  private nearRainBatch: LightningRibbonBatch;
  private items: RushItem[] = [];

  constructor() {
    this.mesh.name = 'ascentRushFXGroup';
    const cap = Math.max(120, Math.round(320 * Math.max(0.55, effectLimit(100) / 100)));
    this.batch = new VoxelBoxBatch(cap, {
      name: 'ascentRushFX',
      emissive: false,
      shade: true,
      toneMapped: true,
      renderOrder: 13,
    });
    const emberCap = Math.max(140, Math.round(380 * Math.max(0.55, effectLimit(100) / 100)));
    this.emberBatch = new VoxelBoxBatch(emberCap, {
      name: 'ascentEmberFX',
      emissive: true,
      shade: true,
      toneMapped: false,
      renderOrder: 14,
    });
    // Distant small dense rain streaks
    this.rainBatch = new LightningRibbonBatch(260, {
      name: 'ascentRainStreaks',
      opacity: 0.21,
      renderOrder: 15,
    });
    // Near-lens large soft-blurred flanking rain streaks (high-speed foreground depth cue!)
    this.nearRainBatch = new LightningRibbonBatch(64, {
      name: 'ascentNearRainStreaks',
      additive: true,
      useGlowTex: true,
      opacity: 0.145,
      renderOrder: 15,
    });
    // Push emissive ember cores cleanly into HDR (>2.2) so out-of-focus flying sparks bloom into crisp polygonal bokeh gems!
    (this.emberBatch.mesh.material as THREE.MeshBasicMaterial).color.setRGB(2.45, 1.72, 0.92);
    this.mesh.add(this.batch.mesh, this.emberBatch.mesh, this.rainBatch.mesh, this.nearRainBatch.mesh);
  }

  spawn(kind: RushItem['kind'], at: THREE.Vector3, vy: number, sizeMul = 1.0, outDir?: THREE.Vector3, altDim = 0.0) {
    if (this.items.length >= this.batch.maxBoxes + this.emberBatch.maxBoxes - 10) return;
    const seed = Math.random() * 100;
    if (kind === 'puff') {
      const w = (1.1 + Math.random() * 1.4) * sizeMul;
      const h = (0.45 + Math.random() * 0.55) * sizeMul;
      const d = (0.8 + Math.random() * 1.0) * sizeMul;
      const col = Math.random() < 0.5 ? 0x5c548c : 0x6c649e;
      this.items.push({
        x: at.x, y: at.y, z: at.z,
        vx: (Math.random() - 0.5) * 3.0, vy, vz: 0,
        hx: w, hy: h, hz: d,
        age: 0, life: 0.65, kind, col, topCol: 0x9088c2, botCol: 0x3c3668, seed,
      });
    } else if (kind === 'pebble') {
      // Fine loose terrace gravel/dust specks lifting briefly off the stone slabs & getting whipped past!
      const s = (0.022 + Math.random() * 0.024) * sizeMul;
      const col = Math.random() < 0.5 ? 0x5c5854 : 0x484648;
      this.items.push({
        x: at.x, y: at.y, z: at.z,
        vx: (Math.random() - 0.5) * 1.6, vy, vz: (Math.random() - 0.5) * 1.4,
        hx: s, hy: s * 0.85, hz: s,
        age: 0, life: 0.45 + Math.random() * 0.28, kind, col, topCol: 0x7e7a78, botCol: 0x363438, seed,
      });
    } else if (kind === 'dust') {
      const w = 0.65 + Math.random() * 0.55;
      const h = 0.22 + Math.random() * 0.14;
      const col = Math.random() < 0.5 ? 0x86745e : 0x766652;
      const vx = (outDir?.x ?? (Math.random() - 0.5) * 2) * (1.8 + Math.random() * 2.2);
      const vz = (outDir?.z ?? (Math.random() - 0.5) * 2) * (1.8 + Math.random() * 2.2);
      this.items.push({ x: at.x, y: at.y, z: at.z, vx, vy, vz, hx: w, hy: h, hz: w * 0.85, age: 0, life: 1.15 + Math.random() * 0.40, kind, col, topCol: 0x9c8a72, seed });
    } else if (kind === 'rock') {
      const s = 0.26 + Math.random() * 0.38;
      const isStone = Math.random() < 0.45;
      const col = isStone ? 0x8c7e6a : 0x6e5846;
      const topCol = isStone ? 0xa69882 : 0x866e58;
      this.items.push({ x: at.x, y: at.y, z: at.z, vx: (Math.random() - 0.5) * 1.8, vy, vz: (Math.random() - 0.5) * 1.8, hx: s, hy: s * 0.82, hz: s, age: 0, life: 2.0, kind, col, topCol, seed });
    } else if (kind === 'rain') {
      const nearRain = altDim > 0.5;
      const len = (nearRain ? (0.74 + Math.random() * 0.65) : (0.42 + Math.random() * 0.52)) * sizeMul;
      const th = nearRain ? (0.036 + Math.random() * 0.025) : (0.016 + Math.random() * 0.010);
      const vx = outDir ? outDir.x + (Math.random() - 0.5) * 3.0 : (Math.random() - 0.5) * 1.2;
      const vz = outDir ? outDir.z + (Math.random() - 0.5) * 2.0 : (Math.random() - 0.5) * 1.0;
      this.items.push({
        x: at.x, y: at.y, z: at.z,
        vx, vy, vz,
        hx: th, hy: len, hz: th,
        age: 0, life: nearRain ? (0.28 + Math.random() * 0.14) : (0.44 + Math.random() * 0.22), kind,
        col: 0xb8cef8, topCol: 0xf0f6ff, botCol: 0x7690d4, nearRain, seed,
      });
    } else {
      // Glowing embers: when outDir is provided, flow coherently along one wind-sheared spark stream (thin elongated streaks, NEVER scattered chunky cubes!)
      const nearCinder = sizeMul > 1.15;
      const directed = !!outDir;
      const s = nearCinder
        ? (0.085 + Math.random() * 0.055)
        : directed
          ? (0.018 + Math.random() * 0.018) * Math.min(1.0, sizeMul)
          : (0.036 + Math.random() * 0.048) * Math.min(1.15, sizeMul);
      const speedStretch = directed
        ? Math.min(5.0, 2.4 + Math.abs(vy) / 18.0)
        : Math.min(3.4, 1.35 + Math.abs(vy) / 26.0);
      const d = clamp01(altDim);
      const col = d > 0.65
        ? (Math.random() < 0.5 ? 0x8c2e14 : 0x6e2010)
        : d > 0.32
          ? (Math.random() < 0.5 ? 0xc84e18 : 0x9e3214)
          : (Math.random() < 0.45 ? 0xf28c28 : 0xd85a1c);
      const topCol = d > 0.65 ? 0xc25222 : d > 0.32 ? 0xf2a43c : 0xffdf78;
      const botCol = d > 0.50 ? 0x42120a : 0x6c1e10;
      this.items.push({
        x: at.x, y: at.y, z: at.z,
        vx: directed ? outDir!.x + (Math.random() - 0.5) * 1.4 : (Math.random() - 0.5) * 3.8,
        vy,
        vz: directed ? outDir!.z + (Math.random() - 0.5) * 1.0 : (Math.random() - 0.5) * 1.8,
        hx: s, hy: s * (nearCinder ? 1.2 : speedStretch), hz: s,
        age: 0, life: directed ? (0.55 + Math.random() * 0.32) : (0.72 + Math.random() * 0.45), kind, col, topCol, botCol, nearCinder, altDim: d, seed,
      });
    }
  }

  /** Darken unlit dust/rock/puff voxels smoothly with the storm interior environment (and lift only on cloud lightning flash). */
  setEnvTint(r: number, g: number, b: number) {
    (this.batch.mesh.material as THREE.MeshBasicMaterial).color.setRGB(r, g, b);
  }

  /** Clear lingering cloud tufts & rain when exiting cloud punch into the clean Hero Hold frame. */
  clearWisps() {
    this.items = this.items.filter(it => it.kind !== 'puff' && it.kind !== 'rain' && it.kind !== 'pebble' && !(it.kind === 'ember' && it.nearCinder));
  }

  clear() {
    this.items.length = 0;
    this.batch.reset();
    this.batch.commit();
    this.emberBatch.reset();
    this.emberBatch.commit();
    this.rainBatch.reset();
    this.rainBatch.commit();
    this.nearRainBatch.reset();
    this.nearRainBatch.commit();
  }

  update(dt: number) {
    this.batch.reset();
    this.emberBatch.reset();
    this.rainBatch.reset();
    this.nearRainBatch.reset();
    const camPos = worldCamera.position;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.age += dt;
      it.x += it.vx * dt;
      it.y += it.vy * dt;
      it.z += it.vz * dt;
      if (it.kind === 'rock') it.vy -= 22 * dt;
      if (it.kind === 'pebble') {
        // Brief upward float/tremor off the accelerating terrace, then whipped downward by the downdraft!
        it.vy += (it.age < 0.24 ? 1.8 : -10.5) * dt;
        it.x += Math.sin(it.age * 16.0 + it.seed) * 0.9 * dt;
      }
      if (it.kind === 'dust') {
        it.vx *= Math.max(0, 1 - dt * 1.8);
        it.vz *= Math.max(0, 1 - dt * 1.8);
      }
      if (it.kind === 'ember') {
        it.x += Math.sin(it.age * 11.0 + it.seed) * 1.8 * dt;
      }
      if (it.age >= it.life || it.y < -85) {
        this.items.splice(i, 1);
        continue;
      }
      let scale = 1.0;
      const u = it.age / it.life;
      if (it.kind === 'rain') {
        scale = 1.0 - u * 0.25;
      } else if (it.kind === 'pebble') {
        scale = u < 0.20 ? 0.6 + u * 2.0 : Math.max(0.15, 1.0 - (u - 0.20) * 0.85);
      } else if (it.kind === 'dust') {
        scale = u < 0.22 ? (0.55 + (u / 0.22) * 0.55) : Math.max(0.08, 1.10 * (1 - (u - 0.22) / 0.78));
      } else if (it.kind === 'puff') {
        scale = u < 0.18 ? (0.55 + (u / 0.18) * 0.45) : Math.max(0.15, 1.0 - (u - 0.18) * 0.75);
      } else if (it.kind === 'ember') {
        const flick = 0.78 + 0.22 * Math.sin(Math.floor(it.age * 12) * 2.1 + it.seed);
        scale = (1.0 - u * 0.55) * flick;
      }
      if (it.kind !== 'rain') {
        const dxC = it.x - camPos.x, dyC = it.y - camPos.y, dzC = it.z - camPos.z;
        if (dxC * dxC + dyC * dyC + dzC * dzC < 6.25) continue;
      }
      if (it.kind === 'puff') {
        const sx = it.hx * scale, sy = it.hy * scale, sz = it.hz * scale;
        const ox = Math.sin(it.seed) * sx * 0.42;
        this.batch.push(it.x, it.y, it.z, sx, sy * 0.65, sz, it.col, it.topCol, it.botCol);
        this.batch.push(it.x + ox, it.y + sy * 0.68, it.z, sx * 0.62, sy * 0.55, sz * 0.72, it.topCol, 0xa8a0d4, it.col);
        this.batch.push(it.x - ox * 0.9, it.y + sy * 0.25, it.z + sz * 0.2, sx * 0.55, sy * 0.48, sz * 0.68, it.col, it.topCol, it.botCol);
      } else if (it.kind === 'ember') {
        const sx = it.hx * scale, sy = it.hy * scale, sz = it.hz * scale;
        if (it.nearCinder) {
          // Near-lens glowing cinder: darker charred-crimson outer crust + bright hot molten-gold inner core!
          this.emberBatch.push(it.x, it.y, it.z, sx, sy * 0.85, sz, 0x822410, 0xd85e1e, 0x3a0e08);
          this.emberBatch.push(it.x - sx * 0.25, it.y + sy * 0.22, it.z + sz * 0.42, sx * 0.52, sy * 0.52, sz * 0.52, it.topCol, 0xfff0a8, it.col);
        } else {
          this.emberBatch.push(it.x, it.y, it.z, sx, sy, sz, it.col, it.topCol, it.botCol);
        }
      } else if (it.kind === 'rain') {
        const dxC = it.x - camPos.x, dzC = it.z - camPos.z;
        const dist2 = dxC * dxC + dzC * dzC;
        const spd = Math.hypot(it.vx, it.vy, it.vz) || 1;
        const ux = it.vx / spd, uy = it.vy / spd, uz = it.vz / spd;
        if (it.nearRain) {
          if (dist2 < 2.2) continue;
          const halfL = it.hy * scale * 0.95;
          const w = it.hx * scale;
          const alpha = (1 - u) * 0.62;
          this.nearRainBatch.pushSeg(
            it.x - ux * halfL, it.y - uy * halfL, it.z - uz * halfL,
            it.x + ux * halfL, it.y + uy * halfL, it.z + uz * halfL,
            w * 0.45, w, 0xb6d6f6, alpha,
          );
        } else {
          if (dist2 < 12.0) continue;
          const halfL = it.hy * scale * 0.92;
          const w = 0.030 * scale;
          const alpha = (1 - u) * 0.90;
          this.rainBatch.pushSeg(
            it.x - ux * halfL, it.y - uy * halfL, it.z - uz * halfL,
            it.x + ux * halfL, it.y + uy * halfL, it.z + uz * halfL,
            w * 0.35, w, 0xb0d0f2, alpha,
          );
        }
      } else {
        this.batch.push(it.x, it.y, it.z, it.hx * scale, it.hy * scale, it.hz * scale, it.col, it.topCol, it.botCol);
      }
    }
    this.batch.commit();
    this.emberBatch.commit();
    this.rainBatch.commit();
    this.nearRainBatch.commit();
  }

  dispose() {
    this.batch.dispose();
    this.emberBatch.dispose();
    this.rainBatch.dispose();
    this.nearRainBatch.dispose();
    this.items.length = 0;
  }
}

// ------------------------------------------------------------------ 5. 16 Wind-Sheared Fire-Tracking Smoke Plumes
function buildWheatfieldSmokePlumes(): { field: SmokePlumeField; specs: SmokeEmitterSpec[] } {
  // 16 wind-sheared low-to-mid smoke plumes drifting diagonally off the burning wheatfield plain;
  // LivingFireSea dynamically migrates specs[i].x/z and windX/windZ to track the fiercest live fire fronts!
  const specs: SmokeEmitterSpec[] = [
    { x: -42, y: TEMPLE_VALLEY_Y + 1.0, z: -34, baseW: 0.90, ceilingH: 11.0, windX: 4.2, windZ: -0.6, puffs: 11 },
    { x: -16, y: TEMPLE_VALLEY_Y + 1.1, z: -32, baseW: 0.95, ceilingH: 12.0, windX: 4.5, windZ: -0.5, puffs: 11 },
    { x:  14, y: TEMPLE_VALLEY_Y + 1.0, z: -35, baseW: 0.90, ceilingH: 11.5, windX: 4.1, windZ: -0.6, puffs: 11 },
    { x: -28, y: TEMPLE_VALLEY_Y + 1.1, z: -48, baseW: 1.05, ceilingH: 13.5, windX: 4.8, windZ: -0.6, puffs: 12 },
    { x:   6, y: TEMPLE_VALLEY_Y + 1.1, z: -46, baseW: 1.10, ceilingH: 14.0, windX: 5.0, windZ: -0.5, puffs: 12 },
    { x:  40, y: TEMPLE_VALLEY_Y + 1.2, z: -50, baseW: 1.05, ceilingH: 13.0, windX: 4.9, windZ: -0.6, puffs: 11 },
    { x:  74, y: TEMPLE_VALLEY_Y + 1.0, z: -46, baseW: 1.00, ceilingH: 12.5, windX: 4.4, windZ: -0.7, puffs: 10 },
    { x: -72, y: TEMPLE_VALLEY_Y + 1.2, z: -66, baseW: 1.20, ceilingH: 15.0, windX: 5.2, windZ: -0.6, puffs: 11 },
    { x: -34, y: TEMPLE_VALLEY_Y + 1.2, z: -65, baseW: 1.25, ceilingH: 15.5, windX: 5.5, windZ: -0.5, puffs: 11 },
    { x:  -4, y: TEMPLE_VALLEY_Y + 1.1, z: -68, baseW: 1.15, ceilingH: 15.0, windX: 5.1, windZ: -0.6, puffs: 11 },
    { x:  30, y: TEMPLE_VALLEY_Y + 1.2, z: -64, baseW: 1.15, ceilingH: 14.5, windX: 4.9, windZ: -0.6, puffs: 11 },
    { x: -52, y: TEMPLE_VALLEY_Y + 1.2, z: -88, baseW: 1.35, ceilingH: 17.0, windX: 5.8, windZ: -0.6, puffs: 10 },
    { x:  18, y: TEMPLE_VALLEY_Y + 1.2, z: -86, baseW: 1.40, ceilingH: 17.5, windX: 5.7, windZ: -0.6, puffs: 10 },
    { x:  78, y: TEMPLE_VALLEY_Y + 1.2, z: -90, baseW: 1.35, ceilingH: 16.5, windX: 5.5, windZ: -0.6, puffs: 10 },
    { x: -16, y: TEMPLE_VALLEY_Y + 1.2, z: -116, baseW: 1.55, ceilingH: 19.0, windX: 6.2, windZ: -0.7, puffs: 10 },
    { x:  52, y: TEMPLE_VALLEY_Y + 1.2, z: -142, baseW: 1.65, ceilingH: 20.0, windX: 6.4, windZ: -0.7, puffs: 10 },
  ];
  return { field: new SmokePlumeField(specs, { name: 'templeWheatSmokePlumes', natural: true }), specs };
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

/** 28d: 岩柱破土钻出的深黑地洞 + 翻起来的夯土与断砖圈（紧贴庭院外圈裂口，零发光地面、杜绝任何露底白缝或岩浆地面） */
function buildPillarCraterAndRim(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'templePillarCrater';

  // 1) 深黑无底地洞井壁与坑底（y = -18 .. -0.32m，纯黑深渊，不发光，完全盖住下方谷地与白缝）
  const pitMat = new THREE.MeshBasicMaterial({ color: 0x050609, fog: true });
  const pitFloor = new THREE.Mesh(new THREE.BoxGeometry(31.2, 1.0, 32.0), pitMat);
  pitFloor.position.set(0, -16.8, 0.5);
  pitFloor.frustumCulled = false;
  pitFloor.userData.noBatch = true;
  g.add(pitFloor);

  // 四周垂落黑岩井壁（从地面 -0.25m 一直扎进 -16.8m 深坑）
  const wallGeoWE = new THREE.BoxGeometry(1.4, 16.6, 32.0);
  const wallGeoNS = new THREE.BoxGeometry(31.2, 16.6, 1.4);
  for (const sx of [-1, 1] as const) {
    const m = new THREE.Mesh(wallGeoWE, pitMat);
    m.position.set(sx * 14.9, -8.55, 0.5);
    m.frustumCulled = false;
    m.userData.noBatch = true;
    g.add(m);
  }
  for (const [pz] of [[-14.8], [15.8]] as const) {
    const m = new THREE.Mesh(wallGeoNS, pitMat);
    m.position.set(0, -8.55, pz);
    m.frustumCulled = false;
    m.userData.noBatch = true;
    g.add(m);
  }

  // 2) 地洞边缘：翻起来的夯土垄、崩断的青灰地砖块与裸露暗石断口（正交大块体素，横平竖直，零碎点）
  const w = new VoxWorld(RIM_CELL, true);
  const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  const C2 = (m: number) => Math.round(m / RIM_CELL);
  const EARTH_A = 0x4c3a2b;
  const EARTH_B = 0x3b2d21;
  const EARTH_C = 0x5c4734;
  const BRICK_A = 0x625b50;
  const BRICK_B = 0x4d4841;
  const BRICK_C = 0x746c5f;
  const ROCK_DK = 0x1c2229;

  // 在地洞井口内侧（-4..-1m）加一圈参差深暗岩坎，强化深洞纵深层次
  const addPitLedge = (x0: number, x1: number, z0: number, z1: number, yTopM: number, dropM: number) => {
    B(C2(x0), C2(yTopM - dropM), C2(z0), C2(x1), C2(yTopM), C2(z1), ROCK_DK);
  };
  addPitLedge(-14.2, -12.6, -12.0,  6.0, -0.5, 4.2);
  addPitLedge( 12.6,  14.2, -12.0,  6.0, -0.5, 4.2);
  addPitLedge(-12.6,  -5.2,   5.2, 14.2, -0.6, 4.5);
  addPitLedge(  5.2,  12.6,   5.2, 14.2, -0.6, 4.5);
  addPitLedge(-12.4,  12.4, -14.2, -12.8, -0.6, 4.2);

  // 翻起来的夯土垄 + 翘起断砖堆（绕地洞西/东/南/北外缘分布，绝不挡战斗走位与韩越墙）
  const addEarthAndBrickMound = (mx: number, mz: number, hxM: number, hzM: number, hM: number, seed: number) => {
    const cx = C2(mx), cz = C2(mz);
    const hx = Math.max(2, C2(hxM)), hz = Math.max(2, C2(hzM)), h = Math.max(1, C2(hM));
    const cEarth = seed % 3 === 0 ? EARTH_A : seed % 3 === 1 ? EARTH_B : EARTH_C;
    B(cx - hx, -3, cz - hz, cx + hx, h, cz + hz, cEarth);
    // 顶部翻拱夯土脊
    B(cx - Math.max(1, hx - 1), h + 1, cz - Math.max(1, hz - 1), cx + Math.max(1, hx - 1), h + 1, cz + Math.max(1, hz - 1), EARTH_C);
    // 嵌在翻土上的断砖与碎方砖大块（横平竖直错落）
    const bx = cx + ((seed & 1) ? 1 : -1);
    const bz = cz + ((seed & 2) ? 1 : -1);
    B(bx - 2, h + 1, bz - 1, bx + 1, h + 2, bz + 1, (seed & 4) ? BRICK_A : BRICK_C);
    B(cx - ((seed & 1) ? 2 : 0), h, cz - ((seed & 2) ? 2 : 0), cx + 1, h + 1, cz + 1, BRICK_B);
  };

  // 西/东地洞沿（留在回廊塌屋与石台裂口之间，严格避开方案 A 外沿裂离石板 |x|<=12.6, z<=4.6）
  addEarthAndBrickMound(-14.0,  2.2, 1.1, 1.7, 0.70, 1);
  addEarthAndBrickMound(-13.8, -1.2, 1.1, 1.5, 0.58, 2);
  addEarthAndBrickMound(-13.4,  6.4, 1.4, 1.5, 0.78, 3);
  addEarthAndBrickMound(-12.2,  9.2, 1.8, 1.6, 0.76, 4);
  addEarthAndBrickMound( 14.0,  2.4, 1.1, 1.7, 0.70, 5);
  addEarthAndBrickMound( 13.8, -1.0, 1.1, 1.5, 0.58, 6);
  addEarthAndBrickMound( 13.4,  6.5, 1.4, 1.5, 0.78, 7);
  addEarthAndBrickMound( 12.2,  9.4, 1.8, 1.6, 0.74, 8);
  // 南侧地洞外沿（环抱西南/东南两个可见黑洞）
  addEarthAndBrickMound(-8.6, 13.4, 2.2, 1.3, 0.78, 9);
  addEarthAndBrickMound(-5.4, 14.0, 1.5, 1.2, 0.62, 10);
  addEarthAndBrickMound( 8.6, 13.4, 2.2, 1.3, 0.78, 11);
  addEarthAndBrickMound( 5.4, 14.0, 1.5, 1.2, 0.62, 12);
  // 北侧地洞沿（大殿塌顶与石台裂口之间）
  addEarthAndBrickMound(-8.4, -12.4, 1.7, 1.1, 0.68, 13);
  addEarthAndBrickMound(-1.8, -13.6, 2.0, 1.0, 0.60, 14);
  addEarthAndBrickMound( 3.4, -13.4, 1.8, 1.0, 0.64, 15);

  // 28j: 补齐地洞外圈（|x| = 14.2..20.6, z = -15.2..18.2 与南外沿 z = 14.6..18.2）的连续暗湿废墟大地与散落断砖，
  // 严格避开 P2_TEMPLE_CLIFF_LAYOUT.dryRects（降落后与庭院石台 0 重叠），确保第③段地面低机位下方 1/3 全程是扎实地面！
  const addRuinsApron = (x0: number, x1: number, z0: number, z1: number) => {
    B(C2(x0), C2(-0.84), C2(z0), C2(x1), C2(-0.14), C2(z1), EARTH_B);
    B(C2(x0 + 0.2), C2(-0.14), C2(z0 + 0.2), C2(x1 - 0.2), C2(-0.14), C2(z1 - 0.2), EARTH_A);
  };
  addRuinsApron(-20.8, -14.2, -15.2, 18.2);
  addRuinsApron( 14.2,  20.8, -15.2, 18.2);
  addRuinsApron(-14.2,  14.2,  14.6, 18.2);
  addRuinsApron(-14.2,  -5.0,   6.0, 14.6);
  addRuinsApron(  5.0,  14.2,   6.0, 14.6);
  // 西南/东南地面前景翻起土垄与碎砖堆（第③段低机位仰拍前景细节）
  addEarthAndBrickMound(-16.2,  7.6, 1.7, 1.5, 0.56, 16);
  addEarthAndBrickMound(-15.4, 11.8, 1.8, 1.4, 0.48, 17);
  addEarthAndBrickMound( 16.2,  7.6, 1.7, 1.5, 0.56, 18);
  addEarthAndBrickMound( 15.4, 11.8, 1.8, 1.4, 0.48, 19);
  addEarthAndBrickMound(-10.8,  9.8, 1.6, 1.4, 0.62, 20);
  addEarthAndBrickMound( 10.8,  9.8, 1.6, 1.4, 0.62, 21);
  // 28j: 院外西南/东南废墟地面散落的焦黑断梁与椽木（承托第③段下方三分之一可见的零星木火，绝不让火浮在光秃泥土上）
  const addFallenTimber = (cx: number, cz: number, lenX: number, lenZ: number) => {
    B(C2(cx - lenX), C2(0.0), C2(cz - lenZ), C2(cx + lenX), C2(0.42), C2(cz + lenZ), HC.char);
    B(C2(cx - lenX * 0.7), C2(0.42), C2(cz - lenZ * 0.6), C2(cx + lenX * 0.7), TIMBER_TOP, C2(cz + lenZ * 0.6), HC.woodD);
  };
  for (const b of RIM_TIMBERS) addFallenTimber(b.x, b.z, b.lenX, b.lenZ);

  const rim = finishVox(w, 1.0);
  rim.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = false; o.receiveShadow = true; } });
  g.add(rim);
  g.visible = false;
  return g;
}

/** 28d/28j: 雨中只烧在倒塌木头上的独立簇状木火（大殿塌顶、木梁、东西回廊柱子与椽子，一簇一簇而非一整片，地面绝不发光！） */
interface BurntBeam {
  x: number; top: number; z: number;
  scale: number; phase: number; start: number;
}
function finishRafters(w: VoxWorld, fires: TimberFire[], beams: BurntBeam[]) {
  // 焦木露在檐口，受力断开后跟各自的瓦段一起翻滚。格坐标与火根共用。
  for (const { x, top, z } of beams) {
    w.box(x - 4, top - 1, z - 1, x + 4, top, z + 1, HC.char);
    w.box(x - 2, top, z, x + 3, top, z + 1, HC.charL);
  }
  const g = finishVox(w);
  for (const b of beams) {
    const local = V3((b.x + 0.5) * w.s, (b.top + 1) * w.s - 0.06, (b.z + 0.5) * w.s);
    fires.push(new TimberFire(g, local, b.scale, b.phase, b.start));
  }
  return g;
}
const FIRE_TONGUES = [
  [ 0.00,  0.00, 0.22, 1.00],
  [-0.32,  0.14, 0.16, 0.72],
  [ 0.30, -0.12, 0.17, 0.78],
  [ 0.12,  0.26, 0.14, 0.58],
  [-0.18, -0.22, 0.15, 0.64],
] as const;

/** 28i/28k: 大殿两半、东西侧翼与四段回廊的「完好起位 → 残局终位」唯一权威真值表（全部朝外侧分段断裂落地、minY>=0、互不穿插、避开静物与角色，且转阶段结束与降落残局位置/角度差严格 0）。 */
interface RuinPosePair {
  startPos: readonly [number, number, number];
  endPos: readonly [number, number, number];
  endRot: readonly [number, number, number];
}
interface FractureSubPart {
  obj: THREE.Object3D;
  delay: number;
  endOff: readonly [number, number, number];
  endRot: readonly [number, number, number];
  /** 局部空间精确包围盒半尺寸与中心偏移（供每帧穿模审计使用） */
  halfExt: readonly [number, number, number];
  centerOff: readonly [number, number, number];
}
const RUIN_POSES: {
  roofL: RuinPosePair;
  roofR: RuinPosePair;
  wingW: RuinPosePair;
  wingE: RuinPosePair;
  cloisters: readonly [RuinPosePair, RuinPosePair, RuinPosePair, RuinPosePair];
} = {
  roofL: { startPos: [-3.5, 4.2, -14.5], endPos: [-4.5, 0.72, -15.6], endRot: [0.04, -0.06,  0.10] },
  roofR: { startPos: [ 3.5, 4.2, -14.5], endPos: [ 4.5, 0.72, -15.6], endRot: [0.04,  0.06, -0.10] },
  wingW: { startPos: [-10.2, 0.70, -14.5], endPos: [-12.5, 0.55, -15.5], endRot: [0.04,  0.05,  0.10] },
  wingE: { startPos: [ 10.2, 0.70, -14.5], endPos: [ 12.5, 0.55, -15.5], endRot: [0.04, -0.05, -0.10] },
  cloisters: [
    { startPos: [-14.3, 2.95, -7.9], endPos: [-16.2, 0.48, -8.4], endRot: [ 0.04,  0.06,  0.14] },
    { startPos: [-14.3, 2.95, -3.7], endPos: [-16.1, 0.48, -3.2], endRot: [-0.04,  0.06,  0.14] },
    { startPos: [ 14.3, 2.95, -7.9], endPos: [ 16.2, 0.48, -8.4], endRot: [ 0.04, -0.06, -0.14] },
    { startPos: [ 14.3, 2.95, -3.7], endPos: [ 16.1, 0.48, -3.2], endRot: [-0.04, -0.06, -0.14] },
  ],
};

function applyDeterministicTopple(
  obj: THREE.Object3D | null,
  spec: RuinPosePair,
  uRaw: number,
  tiltPower = 2.35,
  dropPower = 2.65,
  xzPower = 1.85,
) {
  if (!obj) return;
  const u = clamp01(uRaw);
  // 先慢后快：前段劈裂微倾、中后段重力加速砸落并在 0.94..1.00 微微落定反弹
  const uXZ = Math.pow(u, xzPower);
  const uRot = Math.pow(u, tiltPower);
  const uY = u < 0.94 ? Math.pow(u / 0.94, dropPower) : 1.0 - 0.04 * Math.sin(((u - 0.94) / 0.06) * Math.PI);
  const settleY = u >= 1.0 ? 1.0 : uY;
  obj.visible = true;
  obj.position.set(
    spec.startPos[0] + (spec.endPos[0] - spec.startPos[0]) * uXZ,
    spec.startPos[1] + (spec.endPos[1] - spec.startPos[1]) * settleY,
    spec.startPos[2] + (spec.endPos[2] - spec.startPos[2]) * uXZ,
  );
  obj.rotation.set(
    spec.endRot[0] * uRot,
    spec.endRot[1] * uRot,
    spec.endRot[2] * uRot,
  );
  // 28k: 同步推进沿梁断裂的各分段子件（每截各自错开翻滚分离，u=1 时严格落定成残局）
  const parts = obj.userData.fractureParts as FractureSubPart[] | undefined;
  if (parts) {
    for (let i = 0; i < parts.length; i++) {
      const fp = parts[i];
      const pu = clamp01((u - fp.delay) / Math.max(0.15, 1.0 - fp.delay));
      const pPos = Math.pow(pu, 1.65);
      const pRot = Math.pow(pu, 1.85);
      fp.obj.position.set(fp.endOff[0] * pPos, fp.endOff[1] * pPos, fp.endOff[2] * pPos);
      fp.obj.rotation.set(fp.endRot[0] * pRot, fp.endRot[1] * pRot, fp.endRot[2] * pRot);
    }
  }
}

/** 28c: 破庙东北侧幸存完好砖墙（立于大殿东侧翼与东回廊前外沿 x=7.4..12.2, z=-12.4..-11.6, 顶高 2.28m），一阶段即存在、转阶段留在地面不被劈塌、打完落回地面后供韩越真正翻墙登场！ */
function buildHanYueStandingWall(): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  const cx = (m: number) => Math.round(m / HALL_VOX);
  const cz = (m: number) => Math.round(m / HALL_VOX);
  const x0 = cx(7.4), x1 = cx(12.2);
  const z0 = cz(-12.4), z1 = cz(-11.6);
  // 石砌墙基 + 夯土灰砖墙身 + 青灰汉瓦墙帽（顶高 16 * 0.14 = 2.24m ~ 2.28m）
  bx(x0, 0, z0, x1, 3, z1, HC.stoneD);
  bx(x0, 4, z0, x1, 13, z1, HC.earth);
  for (let y = 6; y <= 12; y += 3) bx(x0, y, z1, x1, y, z1, HC.earthD);
  bx(x0, 4, z0, x0 + 2, 13, z1, HC.stone);
  bx(x1 - 2, 4, z0, x1, 13, z1, HC.stone);
  bx(x0 - 1, 14, z0 - 1, x1 + 1, 15, z1 + 1, HC.tile);
  for (let x = x0; x <= x1; x += 3) bx(x, 15, z0 - 1, x, 15, z1 + 1, HC.tileL);
  bx(x0, 16, Math.round((z0 + z1) * 0.5), x1, 16, Math.round((z0 + z1) * 0.5), HC.tileD);
  const g = finishVox(w, 1.0);
  g.name = 'templeHanYueWall';
  return g;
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
    // 敞开中开间雷劈破口（含最外侧 oz+17 下檐挑瓦与横梁，令大殿中央无头神像与断颈上的石雷零遮挡）
    w.box(ox + 7, oy, oz - 18, ox + 25, oy + 36, oz + 18, null);
    w.box(ox + 1, oy + 8, oz - 14, ox + 7, oy + 28, oz + 10, null);
    for (const rz of [-8, -2, 4]) bx(ox + 1, oy + 18, oz + rz, ox + 8, oy + 19, oz + rz + 1, HC.char);
    bx(ox + 4, oy + 3, oz + 6, ox + 8, oy + 4, oz + 8, HC.char);
    bx(ox, oy + 8, oz - 10, ox + 1, oy + 27, oz + 7, HC.char);
    bx(ox + 6, oy + 2, oz - 12, ox + 24, oy + 3, oz - 9, HC.charL);
  } else {
    w.box(ox - 25, oy, oz - 18, ox - 7, oy + 36, oz + 18, null);
    for (const rz of [-6, 1, 7]) bx(ox - 10, oy + 18, oz + rz, ox - 5, oy + 19, oz + rz + 1, HC.char);
    bx(ox - 7, oy + 6, oz - 11, ox - 6, oy + 28, oz + 6, HC.char);
    bx(ox - 24, oy + 4, oz - 12, ox - 7, oy + 5, oz - 9, HC.charL);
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
  bx(h0 - 1, oy + 9, oz - 12, h0 - 1, oy + 20, oz - 11, HC.charL);
  bx(h1 + 1, oy + 9, oz - 12, h1 + 1, oy + 20, oz - 11, HC.charL);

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
    bx(ox + 8, oy + 14, oz - 14, ox + 22, oy + 15, oz - 11, HC.charL);
  }
}

/** 28k: 大殿半边双檐顶按承重檩梁分成 3 截独立可断裂体素子件（下檐+梁头 / 夹层木构 / 上檐正脊），u=0 严丝合缝，塌落时沿梁断裂各自翻滚分离！ */
function buildMainRoofHalf(side: -1 | 1, fires: TimberFire[]): THREE.Group {
  const root = new THREE.Group();
  root.position.set(side * 3.5, 4.2, -14.5);
  root.name = side < 0 ? 'templeRoofL' : 'templeRoofR';

  const makeBx = (w: VoxWorld) => (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const hw = 25;

  // 子件 1：下檐瓦坡 + 折断横梁梁头（oy = 0..10）
  const wLow = new VoxWorld(HALL_VOX, true);
  const bL = makeBx(wLow);
  bL(-hw, 0, -15, hw, 2, -11, HC.woodD);
  bL(-hw, 0,  10, hw, 2,  14, HC.woodD);
  bL(-hw, 1,  14, hw, 1,  14, HC.redD);
  for (let x = -hw + 4; x <= hw - 4; x += 12) bL(x - 1, 0, -14, x + 1, 2, 13, HC.wood);
  const lowTiers: ReadonlyArray<readonly [number, number, number, number]> = [[0, 3, 17, 3], [2, 6, 13, 3], [4, 9, 10, 2]];
  for (let ti = 0; ti < lowTiers.length; ti++) {
    const [ins, yb, zh, th] = lowTiers[ti];
    const x0 = side < 0 ? -hw + ins : -hw;
    const x1 = side > 0 ? hw - ins : hw;
    bL(x0, yb, -zh, x1, yb + th - 1, zh, ti % 2 === 0 ? HC.tile : HC.tileD);
    for (let x = x0 + 2; x <= x1 - 2; x += 3) bL(x, yb + th - 1, -zh, x, yb + th - 1, zh, HC.tileL);
  }
  // 焦黑梁头断裂处
  if (side < 0) bL(1, 2, -12, 24, 4, 8, HC.char);
  else bL(-24, 2, -12, -9, 5, 6, HC.char);
  const lowerEave = finishRafters(wLow, fires, side < 0 ? [
    { x: -13, top: 6, z: 16, scale: 1.08, phase: 0.4, start: 1.17 },
    { x:   7, top: 9, z: 12, scale: 0.76, phase: 1.9, start: 1.46 },
  ] : [
    { x:   4, top: 6, z: 16, scale: 1.05, phase: 3.1, start: 1.15 },
    { x: -17, top: 9, z: 12, scale: 0.66, phase: 3.8, start: 1.65 },
  ]);
  lowerEave.name = side < 0 ? 'roofL_lowerEave' : 'roofR_lowerEave';

  // 子件 2：中层夹壁木构与断裂檩条（oy = 11..19）
  const wMid = new VoxWorld(HALL_VOX, true);
  const bM = makeBx(wMid);
  const ux0 = side < 0 ? -hw + 6 : -hw;
  const ux1 = side > 0 ? hw - 6 : hw;
  bM(ux0, 11, -9, ux1, 18, 9, HC.earthD);
  bM(ux0, 11,  9, ux1, 18, 9, HC.redD);
  for (let x = ux0 + 2; x <= ux1 - 2; x += 8) {
    bM(x, 11,  9, x + 1, 18, 10, HC.woodD);
    bM(x, 11, -10, x + 1, 18, -9, HC.woodD);
  }
  bM(ux0 - 1, 18, -10, ux1 + 1, 19, 10, HC.woodD);
  const midFrame = finishVox(wMid);
  midFrame.name = side < 0 ? 'roofL_midFrame' : 'roofR_midFrame';

  // 子件 3：上檐重脊与吻兽（oy = 20..39，受雷劈最先断裂往后外侧滑翻！）
  const wUp = new VoxWorld(HALL_VOX, true);
  const bU = makeBx(wUp);
  const upTiers: ReadonlyArray<readonly [number, number, number, number]> = [[4, 20, 13, 3], [7, 23, 10, 3], [10, 26, 7, 3], [13, 29, 4, 3]];
  for (let ti = 0; ti < upTiers.length; ti++) {
    const [ins, yb, zh, th] = upTiers[ti];
    const x0 = side < 0 ? -hw + ins : -hw;
    const x1 = side > 0 ? hw - ins : hw;
    bU(x0, yb, -zh, x1, yb + th - 1, zh, ti % 2 === 0 ? HC.tile : HC.tileD);
    for (let x = x0 + 2; x <= x1 - 2; x += 3) bU(x, yb + th - 1, -zh, x, yb + th - 1, zh, HC.tileL);
  }
  const rx0 = side < 0 ? -hw + 13 : -hw;
  const rx1 = side > 0 ? hw - 13 : hw;
  bU(rx0, 32, -1, rx1, 34, 1, HC.tileD);
  bU(rx0, 35,  0, rx1, 35, 0, HC.tileL);
  const finX = side < 0 ? rx0 : rx1 - 2;
  bU(finX, 33, -2, finX + 2, 39, 2, HC.tileD);
  bU(finX, 39, -1, finX + 2, 39, 1, HC.stoneL);
  const upperRidge = finishVox(wUp);
  upperRidge.name = side < 0 ? 'roofL_upperRidge' : 'roofR_upperRidge';

  root.add(lowerEave, midFrame, upperRidge);
  const parts: FractureSubPart[] = [
    {
      obj: lowerEave,
      delay: 0.14,
      endOff: [side * 0.30, 0.02, -0.35],
      endRot: [-0.04, side * -0.05, side * -0.08],
      halfExt: [3.2, 0.75, 2.0],
      centerOff: [0, 0.78, 0],
    },
    {
      obj: midFrame,
      delay: 0.08,
      endOff: [side * 0.55, -0.42, -0.38],
      endRot: [-0.08, side * 0.08, side * -0.14],
      halfExt: [2.6, 0.65, 1.3],
      centerOff: [0, 2.1, 0],
    },
    {
      obj: upperRidge,
      delay: 0.0,
      endOff: [side * 1.15, -1.65, -2.55],
      endRot: [-0.14, side * -0.12, side * -0.16],
      halfExt: [2.4, 1.1, 1.5],
      centerOff: [0, 3.8, 0],
    },
  ];
  root.userData.fractureParts = parts;
  return root;
}

function buildHallWing(side: -1 | 1, fires: TimberFire[]): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  stampHallWing(w, 0, 0, 0, side);
  const g = finishRafters(w, fires, side < 0 ? [
    { x: 14, top: 31, z: 13, scale: 0.86, phase: 4.5, start: 1.83 },
  ] : []);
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

/** 28k: 每段回廊屋顶沿檩条断成 3 截独立体素段落（北/中/南三截，含折断椽头与筒瓦垄），塌落时依次错开往外侧翻落，绝不整块往内插进石灯/人物！ */
function buildCloisterRoofHalf(side: -1 | 1, zCenter: number, fires: TimberFire[]): THREE.Group {
  const root = new THREE.Group();
  root.position.set(side * 14.3, 2.95, zCenter);
  const spans: ReadonlyArray<readonly [number, number, number, number, number]> = [
    // [z0, z1, delay, dzEnd, dxEnd]
    [-15, -6, 0.00, -0.45, side * 0.65],
    [ -5,  5, 0.14,  0.00, side * 0.45],
    [  6, 15, 0.28,  0.48, side * 0.72],
  ];
  const parts: FractureSubPart[] = [];
  for (let i = 0; i < spans.length; i++) {
    const [z0, z1, delay, dzEnd, dxEnd] = spans[i];
    const w = new VoxWorld(HALL_VOX, true);
    const bx = (x0: number, y0: number, za: number, x1: number, y1: number, zb: number, col: number) => {
      w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(za, zb), Math.max(x0, x1), Math.max(y0, y1), Math.max(za, zb), col);
    };
    bx(-8, 0, z0, 8, 2, z1, HC.woodD);
    // 断口处裸露焦黑折断梁头
    bx(-6, 0, z0, 6, 1, z0, HC.char);
    bx(-6, 0, z1, 6, 1, z1, HC.char);
    bx(-10, 3, z0, 10, 5, z1, HC.tile);
    for (let z = z0 + 1; z <= z1 - 1; z += 3) bx(-10, 5, z, 10, 5, z, HC.tileL);
    const hi0 = side < 0 ? -10 : -1, hi1 = side < 0 ? 1 : 10;
    bx(hi0, 6, z0, hi1, 8, z1, HC.tileD);
    const south = zCenter > -5;
    const beams: BurntBeam[] = [];
    if (i === 1 || (i === 2 && south)) {
      beams.push({
        x: -side * 6, top: 6, z: i === 1 ? (side < 0 ? -2 : 2) : 13,
        scale: i === 2 ? 0.72 : south ? 0.84 : 0.95,
        phase: i * 1.7 + side * 0.8 + (south ? 2 : 0),
        start: (south ? 3.16 : 2.73) + (i - 1) * 0.29 + side * 0.08,
      });
    }
    const seg = finishRafters(w, fires, beams);
    seg.name = `cloisterSeg_${side < 0 ? 'W' : 'E'}_${i}`;
    root.add(seg);
    const zMid = ((z0 + z1) * 0.5) * HALL_VOX;
    const zHalf = ((z1 - z0 + 1) * 0.5) * HALL_VOX;
    parts.push({
      obj: seg,
      delay,
      endOff: [dxEnd, 0.06 * i, dzEnd],
      endRot: [(i - 1) * 0.08, side * (0.06 - i * 0.05), side * (0.10 + i * 0.04)],
      halfExt: [1.22, 0.62, zHalf],
      centerOff: [0, 0.58, zMid],
    });
  }
  root.userData.fractureParts = parts;
  return root;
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
const _heroAscentWork = createZeroPose();
const _bossChannelWork = createZeroPose();

/** Shot 4 (4.20..5.15s) terrace vertical lurch reaction: knees absorb dip -> real half-step back-left -> arms flare for balance -> solid boot plant. */
const HERO_LURCH_TRACK: CineTrack = {
  stagger: {
    root: 0,
    legs: 0,
    torso: 0.036,
    head: -0.020,
    armL: 0.055,
    armR: 0.055,
    foreL: 0.080,
    foreR: 0.085,
  },
  keys: [
    {
      t: 0.00,
      tension: 0.35,
      pose: {
        yaw: Math.PI * 0.88,
        ground: { hipDrop: 0.20, hipZ: 0.0, footLZ: 0.22, footRZ: -0.20, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0, -0.14, 0],
          spine: [0.24, -0.10, 0],
          chest: [0.08, -0.10, 0],
          neck: [-0.10, 0.08, 0],
          head: [-0.12, 0.10, 0],
          armL: [-0.42, -0.16, 0.24],
          foreL: [-0.82, 0, 0],
          armR: [0.30, 0.16, -0.32],
          foreR: [-0.52, 0, 0],
        },
        bladeAim: [-0.50, -0.58, 0],
      },
    },
    {
      t: 0.24,
      tension: 0.25,
      pose: {
        yaw: Math.PI * 0.80,
        bodyPos: [-0.16, 0, 0.14],
        bodyRot: [0.06, 0, -0.11],
        ground: { hipDrop: 0.34, hipZ: -0.06, footLZ: 0.18, footRZ: -0.32, liftR: 0.09, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0, -0.24, -0.06],
          spine: [0.42, -0.22, 0.08],
          chest: [0.16, -0.24, 0],
          neck: [-0.16, 0.20, 0],
          head: [-0.16, 0.24, 0.06],
          armL: [-0.58, -0.24, 0.74],
          foreL: [-0.52, 0, 0],
          armR: [0.44, 0.16, -0.56],
          foreR: [-0.44, 0, 0],
        },
        bladeAim: [-0.40, -1.25, 0.04],
      },
    },
    {
      t: 0.56,
      tension: 0.30,
      pose: {
        yaw: Math.PI * 0.86,
        bodyPos: [-0.08, 0, 0.06],
        bodyRot: [0.03, 0, -0.04],
        ground: { hipDrop: 0.26, hipZ: 0.02, footLZ: 0.28, footRZ: -0.26, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0, -0.16, 0],
          spine: [0.30, -0.12, 0.02],
          chest: [0.10, -0.14, 0],
          neck: [-0.12, 0.12, 0],
          head: [-0.14, 0.14, 0],
          armL: [-0.52, -0.20, 0.42],
          foreL: [-0.76, 0, 0],
          armR: [0.36, 0.14, -0.40],
          foreR: [-0.48, 0, 0],
        },
        bladeAim: [-0.48, -0.92, 0],
      },
    },
    {
      t: 1.00,
      tension: 0.40,
      pose: {
        yaw: Math.PI * 0.90,
        bodyPos: [0, 0, 0],
        ground: { hipDrop: 0.18, hipZ: 0.0, footLZ: 0.22, footRZ: -0.20, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0, -0.14, 0],
          spine: [0.22, -0.08, 0],
          chest: [0.08, -0.10, 0],
          neck: [-0.10, 0.08, 0],
          head: [-0.12, 0.10, 0],
          armL: [-0.48, -0.18, 0.26],
          foreL: [-0.88, 0, 0],
          armR: [0.34, 0.14, -0.34],
          foreR: [-0.46, 0, 0],
        },
        bladeAim: [-0.52, -0.72, 0],
      },
    },
  ],
};

function applyHeroAscentPose(a: BattleActor, shiftT: number, ctrl: CineActorController) {
  const exitWeight = shiftT > 10.46 ? 1 - smooth((shiftT - 10.46) / 0.14) : 1;

  if (shiftT < 2.45) {
    // Omen & Cleave (0.00..2.45s): grounded combat guard listening to Shi Lei's shout then overhead roof crack!
    const quake = shiftT > 1.60 ? clamp01((shiftT - 1.60) / 0.55) : 0;
    const listenRoar = (shiftT > 0.10 && shiftT < 1.35) ? Math.sin(clamp01((shiftT - 0.10) / 1.25) * Math.PI) : 0;
    const listenRoof = shiftT > 1.55 ? smooth(clamp01((shiftT - 1.55) / 0.50)) : 0;
    const pose = resolvePoseInput(a, {
      yaw: Math.PI,
      ground: { hipDrop: 0.12 + 0.06 * quake, hipZ: 0, footLZ: 0.20, footRZ: -0.18, splayL: 0.12, splayR: -0.12 },
      rot: {
        hips: [0, -0.14, 0],
        spine: [0.14 + 0.06 * quake, -0.08, 0],
        chest: [0.06, -0.14, 0],
        neck: [-0.06, 0.10, 0],
        head: [-0.08, 0.12, 0],
        // Left hand poised naturally near waist/scabbard; right hand resting firmly on sword hilt (ZERO hat touching!)
        armL: [-0.36, -0.16, 0.20],
        foreL: [-0.86, 0, 0],
        armR: [-0.32, 0.28, -0.20],
        foreR: [-0.94, 0, 0],
      },
      bladeAim: [-0.52, -0.28, 0],
    }, _heroAscentWork);
    applyBreathOverlay(pose, shiftT, {
      period: 2.7,
      amp: 1.0,
      sway: 0.48,
      deckShake: 0.008 + 0.020 * quake,
      listenHead: [-0.14 * listenRoof - 0.06 * listenRoar, -0.12 * listenRoar + 0.24 * listenRoof, 0.04 * listenRoof],
    });
    ctrl.apply(a, 'idle_omen', pose, shiftT, {
      blendDur: 0.09,
      clothEnv: { wind: V3(-0.85, 0, 0.45), updraft: 0.25 * quake, gustAmp: 0.22 },
    });
    return;
  }

  if (shiftT < 4.20) {
    // Liftoff (2.45..4.20s): braced stance absorbing platform tear-off & listening to NW sliding roof (NO hat-holding!)
    const preRoof = shiftT < 3.15;
    const pose = resolvePoseInput(a, {
      yaw: preRoof ? 0.36 : Math.PI * 0.86,
      ground: { hipDrop: 0.22, hipZ: 0.02, footLZ: 0.24, footRZ: -0.22, splayL: 0.15, splayR: -0.15 },
      rot: {
        hips: [0, preRoof ? -0.22 : -0.14, 0],
        spine: [0.28, preRoof ? -0.16 : -0.08, 0],
        chest: [0.12, preRoof ? -0.22 : -0.12, 0],
        neck: [-0.10, preRoof ? 0.22 : 0.08, 0],
        head: [-0.14, preRoof ? 0.34 : 0.12, preRoof ? -0.05 : 0],
        // Left arm braced low-out for balance on shaking terrace; right hand on hilt ready to burst out!
        armL: [-0.46, -0.22, 0.36],
        foreL: [-0.82, 0, 0],
        armR: [0.26, 0.18, -0.32],
        foreR: [-0.58, 0, 0],
      },
      bladeAim: [-0.48, -0.78, 0],
    }, _heroAscentWork);
    applyBreathOverlay(pose, shiftT, {
      period: 2.4,
      amp: 0.95,
      sway: 0.52,
      deckShake: 0.028,
      listenHead: [Math.sin(shiftT * 1.4) * 0.05, Math.sin(shiftT * 1.1) * 0.10, 0],
    });
    ctrl.apply(a, preRoof ? 'idle_liftoff_a' : 'idle_liftoff_b', pose, shiftT, {
      blendDur: 0.09,
      clothEnv: { wind: V3(-1.05, 0, 0.60), updraft: 0.85, gustAmp: 0.25 },
    });
    return;
  }

  if (shiftT < 5.15) {
    // Shot 4 Terrace Lurch (4.20..5.15s): multi-key lurch-step balance catch
    const u = clamp01((shiftT - 4.20) / 0.95);
    const pose = sampleCineTrack(a, HERO_LURCH_TRACK, u, _heroAscentWork);
    applyBreathOverlay(pose, shiftT, { period: 2.3, amp: 0.9, sway: 0.35, deckShake: 0.026 });
    ctrl.apply(a, 'idle_lurch', pose, shiftT, {
      blendDur: 0.08,
      clothEnv: { wind: V3(-1.10, 0, 0.65), updraft: 1.05, gustAmp: 0.26 },
    });
    return;
  }

  if (shiftT < 6.55) {
    // Shot 5 Beat 2 Approach & Post-Jump Ascent (5.15..6.55s): faces East-South-East (+X) listening to oncoming beam!
    const listenBeam = shiftT < 5.55 ? smooth(clamp01((shiftT - 5.15) / 0.22)) : Math.max(0, 1 - (shiftT - 5.90) / 0.50);
    const pose = resolvePoseInput(a, {
      yaw: Math.PI * 0.44,
      ground: { hipDrop: 0.18, hipZ: 0.0, footLZ: 0.22, footRZ: -0.20, splayL: 0.14, splayR: -0.14 },
      rot: {
        hips: [0, -0.16, 0],
        spine: [0.22, -0.08, 0],
        chest: [0.08, -0.10, 0],
        neck: [-0.08, 0.08, 0],
        head: [-0.10, 0.12, 0],
        armL: [-0.56, -0.18, 0.28],
        foreL: [-0.84, 0, 0],
        armR: [0.36, 0.14, -0.34],
        foreR: [-0.46, 0, 0],
      },
      bladeAim: [-0.50, -0.88, 0],
    }, _heroAscentWork);
    applyBreathOverlay(pose, shiftT, {
      period: 2.3,
      amp: 1.0,
      sway: 0.50,
      deckShake: 0.024,
      listenHead: [-0.06 * listenBeam, 0.18 * listenBeam, -0.04 * listenBeam],
    });
    ctrl.apply(a, 'idle_beat2', pose, shiftT, {
      blendDur: 0.09,
      clothEnv: { wind: V3(-1.20, 0, 0.30), updraft: 1.15, gustAmp: 0.25 },
    });
    return;
  }

  if (shiftT < 7.75) {
    // Shot 6 Cloud Punch (6.55..7.75s): upright poised storm stance, head tilted UP listening to overhead thunder!
    const scan = Math.sin((shiftT - 6.55) * 2.2) * 0.14;
    const pose = resolvePoseInput(a, {
      yaw: Math.PI,
      ground: { hipDrop: 0.14, hipZ: 0, footLZ: 0.20, footRZ: -0.18, splayL: 0.14, splayR: -0.14 },
      rot: {
        hips: [0, -0.14, 0],
        spine: [0.14, -0.08, 0],
        chest: [0.04, -0.16, 0],
        neck: [-0.14, 0.08, 0],
        head: [-0.26, 0.12, 0.06],
        armL: [-0.50, 0.28, 0.18],
        foreL: [-1.06, 0, 0],
        armR: [-0.30, 0.48, -0.22],
        foreR: [-1.18, 0, 0],
      },
      bladeAim: [-0.36, 0.72, -0.06],
    }, _heroAscentWork);
    applyBreathOverlay(pose, shiftT, {
      period: 2.5,
      amp: 0.95,
      sway: 0.45,
      deckShake: 0.022,
      listenHead: [-0.08, scan, 0.04],
    });
    ctrl.apply(a, 'idle_cloud', pose, shiftT, {
      blendDur: 0.09,
      clothEnv: { wind: V3(-1.15, 0, 0.60), updraft: 1.25, gustAmp: 0.26 },
    });
    return;
  }

  if (shiftT < 8.85) {
    // Beat 4 Standoff & Brake (7.75..8.85s): low coiled stance listening to Shi Lei's roar!
    const settle = smooth(clamp01((shiftT - 8.40) / 0.45));
    const pose = resolvePoseInput(a, {
      yaw: Math.PI,
      ground: { hipDrop: 0.24 - 0.10 * settle, hipZ: 0.03 * (1 - settle), footLZ: 0.24 - 0.04 * settle, footRZ: -0.22 + 0.04 * settle, splayL: 0.15, splayR: -0.15 },
      rot: {
        hips: [0, -0.20 + 0.06 * settle, 0],
        spine: [0.32 - 0.18 * settle, -0.14 + 0.08 * settle, 0],
        chest: [0.12 - 0.08 * settle, -0.20 + 0.04 * settle, 0],
        neck: [-0.12 + 0.06 * settle, 0.12, 0],
        head: [-0.14 + 0.08 * settle, 0.16, 0],
        armL: [-0.52 + 0.34 * settle, 0.22 - 0.34 * settle, 0.20],
        foreL: [-1.02 + 0.42 * settle, 0, 0],
        armR: [-0.22 + 0.42 * settle, 0.36 - 0.22 * settle, -0.24],
        foreR: [-0.94 + 0.62 * settle, 0, 0],
      },
      bladeAim: [-0.42 - 0.20 * settle, 0.45 - 0.77 * settle, 0],
    }, _heroAscentWork);
    applyBreathOverlay(pose, shiftT, {
      period: 2.8,
      amp: 0.9,
      sway: 0.38,
      deckShake: 0.018 * (1 - settle),
    });
    ctrl.apply(a, 'idle_standoff', pose, shiftT, {
      blendDur: 0.09,
      clothEnv: { wind: V3(-1.15, 0.04, 0.60), updraft: 0.65 * (1 - settle), gustAmp: 0.26 },
    });
    return;
  }

  // Hero Hold (8.85..10.60s — 定格那一镜):
  // Calm lethal stance (NO hat touching!), clear breathing in chest/shoulders, fading blade-tip micro-tremor -> stillness,
  // wind-driven ribbons & ponytail, and seamless exit blend into normal combat idle over 10.46..10.60s!
  const holdAge = Math.max(0, shiftT - 8.85);
  const bladeTrem = holdAge < 0.75 ? 0.022 * Math.exp(-holdAge * 3.0) : 0;
  const pose = resolvePoseInput(a, {
    yaw: Math.PI,
    ground: { hipDrop: 0.11, hipZ: 0, footLZ: 0.18, footRZ: -0.18, splayL: 0.11, splayR: -0.11 },
    rot: {
      hips: [0, -0.14, 0],
      spine: [0.09, -0.04, 0],
      chest: [0.03, -0.16, 0],
      neck: [-0.04, 0.10, 0],
      head: [-0.05, 0.14, -0.02],
      // Natural relaxed swordsman arms (NEVER touching hat brim!)
      armL: [-0.10, -0.10, 0.16],
      foreL: [-0.46, 0, 0],
      armR: [0.18, 0.12, -0.22],
      foreR: [-0.24, 0, 0],
    },
    bladeAim: [-0.62, -0.30, 0],
  }, _heroAscentWork);
  applyBreathOverlay(pose, shiftT, {
    period: 2.6,
    amp: 1.35,
    sway: 0.34,
    bladeTremor: bladeTrem,
  });
  ctrl.apply(a, 'idle_hold', pose, shiftT, {
    blendDur: 0.10,
    exitWeight,
    clothEnv: { wind: V3(-0.72, 0.02, 0.28), updraft: 0.12, gustAmp: 0.26 },
  });
}

// ── Shi Lei (石雷) Multi-Stage Acting Tracks ──

/** Roar 1 (0.00..1.25s 「苍天已死」): inhale back-arch anticipation -> forward roar thrust, wide jaw & heaving shoulders -> weight settle. */
const BOSS_ROAR1_TRACK: CineTrack = {
  stagger: { root: 0, legs: 0, torso: 0.032, head: 0.048, armL: 0.052, armR: 0.058, foreL: 0.078, foreR: 0.092 },
  keys: [
    {
      t: 0.00,
      tension: 0.35,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.14, hipZ: -0.04, footLZ: 0.18, footRZ: -0.18, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0, -0.10, 0],
          spine: [-0.14, -0.12, 0],
          chest: [-0.10, -0.14, 0],
          neck: [-0.08, 0.08, 0],
          head: [-0.16, 0.10, 0],
          jaw: [0.02, 0, 0],
          armL: [-0.72, 0.18, 0.34],
          foreL: [-0.88, 0, 0],
          armR: [-0.85, 0.12, -0.26],
          foreR: [-0.52, 0, 0],
          weapon: [-0.12, 0, 0],
        },
      },
    },
    {
      t: 0.22,
      tension: 0.30,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.22, hipZ: -0.10, footLZ: 0.18, footRZ: -0.24, splayL: 0.20, splayR: -0.20 },
        rot: {
          // Deep inhale back-arch anticipation!
          hips: [0, -0.18, 0],
          spine: [-0.28, -0.16, 0],
          chest: [-0.22, -0.18, 0],
          neck: [-0.18, 0.06, 0],
          head: [-0.34, 0.08, 0],
          jaw: [0.04, 0, 0],
          shL: [0, 0.06, -0.04],
          shR: [0, -0.06, 0.04],
          armL: [-1.12, 0.18, 0.36],
          foreL: [-1.05, 0, 0],
          armR: [-1.75, 0.14, -0.32],
          foreR: [-0.46, 0, 0],
          weapon: [-0.28, 0, 0.10],
        },
      },
    },
    {
      t: 0.44,
      tension: 0.25,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.12, hipZ: 0.10, footLZ: 0.28, footRZ: -0.22, toeR: 0.14, splayL: 0.22, splayR: -0.22 },
        rot: {
          // Forward roar thrust! Jaw snaps wide open, halberd punches skyward, shoulders surge!
          hips: [0, 0.08, 0],
          spine: [0.22, 0.10, 0],
          chest: [0.16, 0.14, 0],
          neck: [-0.14, -0.04, 0],
          head: [-0.24, -0.06, 0],
          jaw: [0.44, 0, 0],
          shL: [-0.08, 0.12, -0.08],
          shR: [-0.08, -0.12, 0.08],
          armL: [-1.56, -0.04, 0.44],
          foreL: [-0.46, 0, 0],
          armR: [-2.70, 0.10, -0.32],
          foreR: [-0.18, 0, 0],
          weapon: [0.16, 0, -0.08],
        },
      },
    },
    {
      t: 0.86,
      tension: 0.35,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.16, hipZ: 0.06, footLZ: 0.26, footRZ: -0.22, splayL: 0.21, splayR: -0.21 },
        rot: {
          hips: [0, 0.04, 0],
          spine: [0.16, 0.06, 0],
          chest: [0.10, 0.08, 0],
          neck: [-0.14, -0.02, 0],
          head: [-0.22, -0.04, 0],
          jaw: [0.34, 0, 0],
          shL: [-0.04, 0.08, -0.06],
          shR: [-0.04, -0.08, 0.06],
          armL: [-1.46, -0.04, 0.42],
          foreL: [-0.52, 0, 0],
          armR: [-2.62, 0.12, -0.30],
          foreR: [-0.22, 0, 0],
          weapon: [0.08, 0, -0.04],
        },
      },
    },
    {
      t: 1.25,
      tension: 0.40,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.14, hipZ: 0.0, footLZ: 0.22, footRZ: -0.20, splayL: 0.19, splayR: -0.19 },
        rot: {
          hips: [0, -0.08, 0],
          spine: [-0.08, -0.10, 0],
          chest: [-0.06, -0.12, 0],
          neck: [-0.10, 0.06, 0],
          head: [-0.16, 0.08, 0],
          jaw: [0.06, 0, 0],
          armL: [-1.36, -0.06, 0.40],
          foreL: [-0.62, 0, 0],
          armR: [-2.58, 0.12, -0.28],
          foreR: [-0.24, 0, 0],
          weapon: [0.0, 0, 0],
        },
      },
    },
  ],
};

/** Halberd Slam (1.25..1.72s): overhead wind-up twist -> heavy hip-led slam at 1.62s -> impact compression & rebound. */
const BOSS_SLAM_TRACK: CineTrack = {
  stagger: { root: 0, legs: 0, torso: 0.025, head: 0.032, armL: 0.042, armR: 0.040, foreL: 0.062, foreR: 0.072 },
  keys: [
    {
      t: 0.00,
      tension: 0.30,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.12, hipZ: -0.08, footLZ: 0.20, footRZ: -0.22, splayL: 0.19, splayR: -0.19 },
        rot: {
          hips: [0, -0.24, 0],
          spine: [-0.24, -0.20, 0],
          chest: [-0.16, -0.20, 0],
          neck: [-0.12, 0.14, 0],
          head: [-0.20, 0.16, 0],
          jaw: [0.10, 0, 0],
          shL: [-0.04, 0.08, -0.06],
          armL: [-1.52, -0.06, 0.40],
          foreL: [-0.66, 0, 0],
          armR: [-2.88, 0.18, -0.32],
          foreR: [-0.22, 0, 0],
          weapon: [-0.24, 0, 0],
        },
      },
    },
    {
      t: 0.32,
      tension: 0.25,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.30, hipZ: 0.10, footLZ: 0.30, footRZ: -0.24, splayL: 0.22, splayR: -0.22 },
        rot: {
          // Slam impact right at shiftT ~= 1.62s!
          hips: [0, 0.20, 0],
          spine: [0.36, 0.22, 0],
          chest: [0.24, 0.26, 0],
          neck: [0.06, -0.14, 0],
          head: [0.12, -0.14, 0],
          jaw: [0.24, 0, 0],
          shL: [-0.06, 0.08, -0.08],
          armL: [-0.66, -0.02, 0.42],
          foreL: [-0.74, 0, 0],
          armR: [-0.36, 0.06, -0.16],
          foreR: [-0.58, 0, 0],
          weapon: [0.34, 0, 0],
        },
      },
    },
    {
      t: 0.47,
      tension: 0.35,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.20, hipZ: 0.04, footLZ: 0.24, footRZ: -0.20, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0, 0.08, 0],
          spine: [0.16, 0.08, 0],
          chest: [0.10, 0.10, 0],
          neck: [-0.04, -0.06, 0],
          head: [-0.06, -0.06, 0],
          jaw: [0.08, 0, 0],
          armL: [-0.76, 0.04, 0.44],
          foreL: [-0.82, 0, 0],
          armR: [-0.72, 0.08, -0.22],
          foreR: [-0.46, 0, 0],
          weapon: [0.14, 0, 0],
        },
      },
    },
  ],
};

/** Beat 2 Lateral Beam Sweep (5.20..6.55s): coil far right -> hip-led explosive sweep left -> overshoot -> grounded settle. */
const BOSS_SWEEP_TRACK: CineTrack = {
  stagger: { root: 0, legs: 0, torso: 0.036, head: -0.020, armL: 0.054, armR: 0.058, foreL: 0.082, foreR: 0.098 },
  keys: [
    {
      t: 0.00,
      tension: 0.30,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.22, hipZ: -0.06, footLZ: 0.22, footRZ: -0.24, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0, -0.48, 0],
          spine: [0.14, -0.38, 0],
          chest: [0.10, -0.44, 0],
          neck: [-0.06, 0.28, 0],
          head: [-0.10, 0.32, 0],
          shL: [-0.06, 0.06, -0.08],
          shR: [-0.06, -0.10, 0.10],
          armL: [-1.22, -0.22, 0.42],
          foreL: [-0.52, 0, 0],
          armR: [-1.68, -0.34, -0.44],
          foreR: [-0.38, 0, 0],
          weapon: [-0.28, 0, -0.26],
        },
      },
    },
    {
      t: 0.28,
      tension: 0.25,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.16, hipZ: 0.10, footLZ: 0.30, footRZ: -0.22, toeR: 0.18, splayL: 0.22, splayR: -0.22 },
        rot: {
          hips: [0, 0.38, 0],
          spine: [0.18, 0.42, 0.04],
          chest: [0.12, 0.56, 0],
          neck: [-0.08, -0.24, 0],
          head: [-0.12, -0.28, 0],
          jaw: [0.22, 0, 0],
          shL: [-0.06, 0.10, -0.08],
          armL: [-1.42, 0.46, 0.44],
          foreL: [-0.34, 0, 0],
          armR: [-1.54, 0.48, -0.36],
          foreR: [-0.26, 0, 0],
          weapon: [0.32, 0, 0.24],
        },
      },
    },
    {
      t: 0.56,
      tension: 0.35,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.22, hipZ: 0.06, footLZ: 0.26, footRZ: -0.22, splayL: 0.21, splayR: -0.21 },
        rot: {
          hips: [0, 0.44, 0],
          spine: [0.16, 0.48, 0.02],
          chest: [0.10, 0.62, 0],
          neck: [-0.08, -0.26, 0],
          head: [-0.12, -0.30, 0],
          jaw: [0.12, 0, 0],
          shL: [-0.06, 0.10, -0.08],
          armL: [-1.36, 0.48, 0.42],
          foreL: [-0.38, 0, 0],
          armR: [-1.62, 0.52, -0.34],
          foreR: [-0.30, 0, 0],
          weapon: [0.36, 0, 0.20],
        },
      },
    },
    {
      t: 1.35,
      tension: 0.40,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.16, hipZ: 0.0, footLZ: 0.22, footRZ: -0.20, splayL: 0.19, splayR: -0.19 },
        rot: {
          hips: [0, 0.10, 0],
          spine: [0.08, 0.10, 0],
          chest: [0.04, 0.12, 0],
          neck: [-0.06, -0.06, 0],
          head: [-0.10, -0.08, 0],
          jaw: [0.04, 0, 0],
          armL: [-1.18, 0.16, 0.44],
          foreL: [-0.62, 0, 0],
          armR: [-2.05, 0.16, -0.32],
          foreR: [-0.32, 0, 0],
          weapon: [0.06, 0, 0],
        },
      },
    },
  ],
};

/** Beat 3 Raise Halberd & Summon Lightning (6.55..7.75s):
 *  pull body back & trace small summoning arc with halberd tip -> lock poised -> surge whole body forward releasing bolt -> settle. */
const BOSS_SUMMON_TRACK: CineTrack = {
  stagger: { root: 0, legs: 0, torso: 0.030, head: -0.015, armL: 0.048, armR: 0.052, foreL: 0.075, foreR: 0.095 },
  keys: [
    {
      t: 0.00,
      tension: 0.35,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.16, hipZ: -0.06, footLZ: 0.20, footRZ: -0.22, splayL: 0.19, splayR: -0.19 },
        rot: {
          hips: [0, -0.20, 0],
          spine: [-0.16, -0.18, 0],
          chest: [-0.12, -0.20, 0],
          neck: [-0.12, 0.10, 0],
          head: [-0.22, 0.12, 0],
          armL: [-1.42, 0.24, 0.38],
          foreL: [-0.74, 0, 0],
          armR: [-2.35, 0.28, -0.38],
          foreR: [-0.36, 0, 0],
          weapon: [-0.32, 0, -0.28],
        },
      },
    },
    {
      t: 0.22,
      tension: 0.30,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.22, hipZ: -0.12, footLZ: 0.18, footRZ: -0.26, splayL: 0.20, splayR: -0.20 },
        rot: {
          // Body drawn back while halberd tip sweeps overhead in a crisp summoning arc!
          hips: [0, -0.26, 0],
          spine: [-0.26, -0.22, -0.04],
          chest: [-0.18, -0.24, 0],
          neck: [-0.16, 0.12, 0],
          head: [-0.28, 0.14, 0],
          armL: [-1.72, 0.16, 0.34],
          foreL: [-0.62, 0, 0],
          armR: [-2.82, -0.18, -0.26],
          foreR: [-0.22, 0, 0],
          weapon: [-0.18, 0, 0.26],
        },
      },
    },
    {
      t: 0.44,
      tension: 0.40,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.20, hipZ: -0.10, footLZ: 0.20, footRZ: -0.26, splayL: 0.20, splayR: -0.20 },
        rot: {
          // Poised lock right before release!
          hips: [0, -0.22, 0],
          spine: [-0.22, -0.18, 0],
          chest: [-0.16, -0.18, 0],
          neck: [-0.14, 0.10, 0],
          head: [-0.22, 0.10, 0],
          armL: [-1.68, 0.18, 0.36],
          foreL: [-0.52, 0, 0],
          armR: [-2.74, 0.12, -0.22],
          foreR: [-0.20, 0, 0],
          weapon: [0.04, 0, 0.04],
        },
      },
    },
    {
      t: 0.72,
      tension: 0.25,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.24, hipZ: 0.16, footLZ: 0.34, footRZ: -0.22, toeR: 0.24, splayL: 0.22, splayR: -0.22 },
        rot: {
          // Whole body surges forward driving lightning down onto Liu Bai!
          hips: [0, 0.16, 0],
          spine: [0.28, 0.16, 0],
          chest: [0.18, 0.20, 0],
          neck: [-0.04, -0.10, 0],
          head: [0.06, -0.10, 0],
          jaw: [0.24, 0, 0],
          armL: [-1.12, 0.14, 0.36],
          foreL: [-0.24, 0, 0],
          armR: [-1.22, 0.18, -0.22],
          foreR: [-0.26, 0, 0],
          weapon: [0.34, 0, 0],
        },
      },
    },
    {
      t: 1.20,
      tension: 0.40,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.18, hipZ: 0.06, footLZ: 0.26, footRZ: -0.20, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0, 0.06, 0],
          spine: [0.16, 0.06, 0],
          chest: [0.10, 0.08, 0],
          neck: [-0.06, -0.04, 0],
          head: [-0.06, -0.04, 0],
          jaw: [0.08, 0, 0],
          armL: [-1.24, 0.14, 0.38],
          foreL: [-0.36, 0, 0],
          armR: [-1.52, 0.16, -0.24],
          foreR: [-0.28, 0, 0],
          weapon: [0.18, 0, 0],
        },
      },
    },
  ],
};

/** Beat 3 Split-Bolt Shock Recoil (beat3ShockAge 0..0.72s): chest jolts back FIRST -> head & shielding left arm fly up late -> back-step catch -> recover. */
const BOSS_SHOCK_TRACK: CineTrack = {
  stagger: { torso: 0, root: 0.024, legs: 0.036, head: 0.052, armL: 0.056, armR: 0.072, foreL: 0.078, foreR: 0.100 },
  keys: [
    {
      t: 0.00,
      tension: 0.25,
      pose: {
        yaw: 0,
        bodyPos: [0, 0, 0],
        ground: { hipDrop: 0.16, hipZ: 0, footLZ: 0.22, footRZ: -0.20, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0, -0.14, 0],
          spine: [-0.26, -0.22, 0],
          chest: [-0.22, -0.30, 0],
          neck: [-0.14, 0.14, 0],
          head: [-0.26, 0.18, 0],
          jaw: [0.22, 0, 0],
          armL: [-1.25, 0.22, 0.38],
          foreL: [-0.92, 0, 0],
          armR: [-1.42, -0.12, -0.34],
          foreR: [-0.36, 0, 0],
        },
      },
    },
    {
      t: 0.18,
      tension: 0.25,
      pose: {
        yaw: 0,
        bodyPos: [0, 0, -0.48],
        bodyRot: [-0.06, 0, 0.04],
        ground: { hipDrop: 0.26, hipZ: -0.08, footLZ: 0.24, footRZ: -0.34, splayL: 0.22, splayR: -0.22 },
        rot: {
          hips: [0, -0.22, 0],
          spine: [-0.38, -0.26, 0.06],
          chest: [-0.24, -0.36, 0],
          neck: [-0.20, 0.18, 0],
          head: [-0.42, 0.26, 0.06],
          jaw: [0.34, 0, 0],
          // Left arm flies up to shield eyes from blinding split lightning; halberd dips off-guard with shoulder tucked flush!
          shR: [-0.08, -0.10, 0.10],
          armL: [-2.18, 0.40, 0.28],
          foreL: [-1.62, 0, 0],
          armR: [-0.78, -0.12, -0.44],
          foreR: [-0.46, 0, 0],
          weapon: [0.42, 0, -0.28],
        },
      },
    },
    {
      t: 0.46,
      tension: 0.35,
      pose: {
        yaw: 0,
        bodyPos: [0, 0, -0.36],
        ground: { hipDrop: 0.20, hipZ: -0.04, footLZ: 0.22, footRZ: -0.28, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0, -0.12, 0],
          spine: [-0.18, -0.14, 0.02],
          chest: [-0.10, -0.18, 0],
          neck: [-0.12, 0.10, 0],
          head: [-0.22, 0.14, 0],
          jaw: [0.16, 0, 0],
          armL: [-1.72, 0.32, 0.34],
          foreL: [-1.18, 0, 0],
          armR: [-1.18, -0.08, -0.44],
          foreR: [-0.38, 0, 0],
          weapon: [0.16, 0, -0.08],
        },
      },
    },
    {
      t: 0.72,
      tension: 0.40,
      pose: {
        yaw: 0,
        bodyPos: [0, 0, 0],
        ground: { hipDrop: 0.16, hipZ: 0, footLZ: 0.20, footRZ: -0.20, splayL: 0.19, splayR: -0.19 },
        rot: {
          hips: [0, -0.08, 0],
          spine: [-0.08, -0.08, 0],
          chest: [-0.04, -0.08, 0],
          neck: [-0.08, 0.04, 0],
          head: [-0.14, 0.06, 0],
          jaw: [0.04, 0, 0],
          armL: [-1.32, 0.10, 0.38],
          foreL: [-0.62, 0, 0],
          armR: [-1.85, 0.08, -0.30],
          foreR: [-0.30, 0, 0],
          weapon: [0, 0, 0],
        },
      },
    },
  ],
};

/** Beat 4 Standoff & Roar 2 (7.75..10.60s 「黄天当立」 when not staggered):
 *  inhale back-arch -> forward-thrusting two-handed roar -> super-bolt release lunge -> heavy panting -> stand into P2 combat. */
const BOSS_ROAR2_TRACK: CineTrack = {
  stagger: { root: 0, legs: 0, torso: 0.032, head: 0.046, armL: 0.052, armR: 0.058, foreL: 0.080, foreR: 0.095 },
  keys: [
    {
      t: 0.00,
      tension: 0.30,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.22, hipZ: -0.10, footLZ: 0.18, footRZ: -0.26, splayL: 0.20, splayR: -0.20 },
        rot: {
          // Deep inhale back-arch anticipation
          hips: [0, -0.14, 0],
          spine: [-0.28, -0.14, 0],
          chest: [-0.20, -0.16, 0],
          neck: [-0.18, 0.06, 0],
          head: [-0.36, 0.08, 0],
          jaw: [0.06, 0, 0],
          shL: [0, 0.06, -0.06],
          shR: [0, -0.06, 0.06],
          armL: [-1.92, -0.04, 0.38],
          foreL: [-0.52, 0, 0],
          armR: [-2.42, 0.20, -0.34],
          foreR: [-0.28, 0, 0],
          weapon: [-0.26, 0, 0.16],
        },
      },
    },
    {
      t: 0.36,
      tension: 0.25,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.14, hipZ: 0.10, footLZ: 0.28, footRZ: -0.22, toeR: 0.16, splayL: 0.22, splayR: -0.22 },
        rot: {
          // Forward roar thrust「黄天当立」! Both arms heave halberd skyward, jaw wide open!
          hips: [0, 0.08, 0],
          spine: [0.22, 0.08, 0],
          chest: [0.16, 0.12, 0],
          neck: [-0.14, -0.04, 0],
          head: [-0.26, -0.04, 0],
          jaw: [0.46, 0, 0],
          shL: [-0.08, 0.10, -0.08],
          shR: [-0.08, -0.10, 0.08],
          armL: [-2.52, -0.06, 0.40],
          foreL: [-0.28, 0, 0],
          armR: [-2.84, 0.10, -0.28],
          foreR: [-0.16, 0, 0],
          weapon: [0.14, 0, -0.06],
        },
      },
    },
    {
      t: 0.85,
      tension: 0.30,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.24, hipZ: 0.16, footLZ: 0.32, footRZ: -0.22, toeR: 0.22, splayL: 0.22, splayR: -0.22 },
        rot: {
          // Super-bolt release surge forward!
          hips: [0, 0.14, 0],
          spine: [0.30, 0.12, 0],
          chest: [0.20, 0.14, 0],
          neck: [-0.06, -0.06, 0],
          head: [0.04, -0.06, 0],
          jaw: [0.26, 0, 0],
          armL: [-1.82, -0.12, 0.44],
          foreL: [-0.36, 0, 0],
          armR: [-1.68, 0.14, -0.24],
          foreR: [-0.26, 0, 0],
          weapon: [0.30, 0, 0],
        },
      },
    },
    {
      t: 1.90,
      tension: 0.40,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.18, hipZ: 0.04, footLZ: 0.24, footRZ: -0.20, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0, 0.04, 0],
          spine: [0.14, 0.04, 0],
          chest: [0.08, 0.04, 0],
          neck: [-0.06, 0, 0],
          head: [-0.10, 0, 0],
          jaw: [0.08, 0, 0],
          armL: [-0.95, 0.04, 0.34],
          foreL: [-0.52, 0, 0],
          armR: [-1.25, 0.10, -0.26],
          foreR: [-0.34, 0, 0],
          weapon: [0.10, 0, 0],
        },
      },
    },
    {
      t: 2.85,
      tension: 0.40,
      pose: {
        yaw: 0,
        ground: { hipDrop: 0.08, hipZ: 0, footLZ: 0.16, footRZ: -0.16, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0, 0, 0],
          spine: [0.06, 0, 0],
          chest: [0.04, 0, 0],
          neck: [-0.04, 0, 0],
          head: [-0.04, 0, 0],
          jaw: [0, 0, 0],
          armL: [-0.22, 0, 0.22],
          foreL: [-0.36, 0, 0],
          armR: [-0.48, 0.08, -0.22],
          foreR: [-0.42, 0, 0],
          weapon: [0, 0, 0],
        },
      },
    },
  ],
};

function applyBossChannelPose(a: BattleActor, shiftT: number, beat3ShockAge = 0, ctrl?: CineActorController) {
  if (!ctrl) return;
  const exitWeight = shiftT > 10.46 ? 1 - smooth((shiftT - 10.46) / 0.14) : 1;

  // Shocked recoil when Liu Bai cleaves his Beat 3 cloud lightning into 「人」!
  if (beat3ShockAge > 0 && beat3ShockAge < 0.72) {
    const pose = sampleCineTrack(a, BOSS_SHOCK_TRACK, beat3ShockAge, _bossChannelWork);
    applyBreathOverlay(pose, shiftT, { period: 1.3, amp: 1.2 });
    ctrl.apply(a, 'boss_shock', pose, shiftT, {
      blendDur: 0.05,
      clothEnv: { wind: V3(-1.15, 0.08, 0.75), updraft: 0.90, gustAmp: 0.28 },
    });
    return;
  }

  if (shiftT < 1.25) {
    const pose = sampleCineTrack(a, BOSS_ROAR1_TRACK, shiftT, _bossChannelWork);
    // Vocal effort shoulder heave during peak shout (0.34..1.05s) — low-frequency muscular pulse, not sine jitter!
    const roarEnv = (shiftT > 0.34 && shiftT < 1.08) ? Math.sin(clamp01((shiftT - 0.34) / 0.74) * Math.PI) : 0;
    if (roarEnv > 0.01) {
      const heave = Math.sin(shiftT * 11.0) * 0.045 * roarEnv;
      pose.rot.shL[0] += heave;
      pose.rot.shR[0] += heave;
      pose.rot.jaw[0] += Math.sin(shiftT * 13.0) * 0.07 * roarEnv;
    }
    applyBreathOverlay(pose, shiftT, { period: 1.6, amp: 1.3 });
    ctrl.apply(a, 'boss_roar1', pose, shiftT, {
      blendDur: 0.08,
      clothEnv: { wind: V3(-0.85, 0, 0.48), updraft: 0.20, gustAmp: 0.24 },
    });
    return;
  }

  if (shiftT < 1.72) {
    const pose = sampleCineTrack(a, BOSS_SLAM_TRACK, shiftT - 1.25, _bossChannelWork);
    applyBreathOverlay(pose, shiftT, { period: 1.8, amp: 0.8 });
    ctrl.apply(a, 'boss_slam', pose, shiftT, {
      blendDur: 0.06,
      clothEnv: { wind: V3(-0.95, 0, 0.55), updraft: 0.35, gustAmp: 0.25 },
    });
    return;
  }

  if (shiftT < 5.20) {
    // Active channeling while hauling the terrace skyward: halberd traces a slow summoning figure-8 overhead + grounded weight shift!
    const chT = shiftT - 1.72;
    const up = smooth(clamp01(chT / 0.48));
    const arcX = Math.sin(chT * 1.9) * 0.14 * up;
    const arcZ = Math.cos(chT * 1.9) * 0.12 * up;
    const pose = resolvePoseInput(a, {
      yaw: 0,
      ground: { hipDrop: 0.15, hipZ: 0.02 * Math.sin(chT * 1.4), footLZ: 0.22, footRZ: -0.20, splayL: 0.19, splayR: -0.19 },
      rot: {
        hips: [0, -0.10 + 0.08 * Math.sin(chT * 1.2), 0],
        spine: [-0.14 * up, -0.10 + 0.08 * Math.sin(chT * 1.2 - 0.3), 0],
        chest: [-0.10 * up, -0.12 + 0.10 * Math.sin(chT * 1.2 - 0.5), 0],
        neck: [-0.10 * up, 0.06, 0],
        head: [-0.22 * up, 0.08 * Math.cos(chT * 1.1), 0],
        // Halberd held aloft tracing a living summoning arc instead of a frozen stick!
        armR: [-0.72 - 1.96 * up + arcX, 0.12 + arcZ * 1.2, -0.28 * up + arcZ * 0.6],
        foreR: [-0.24 + arcX * 0.4, 0, 0],
        weapon: [-arcX * 0.9, 0, -arcZ * 1.1],
        // Left hand forming Taoist thunder seal
        armL: [-1.24 * up - arcX * 0.5, 0.30, 0.38 * up],
        foreL: [-1.02 * up, 0, 0],
      },
    }, _bossChannelWork);
    applyBreathOverlay(pose, shiftT, { period: 2.1, amp: 1.25, sway: 0.52, deckShake: 0.020 });
    ctrl.apply(a, 'boss_channel', pose, shiftT, {
      blendDur: 0.10,
      clothEnv: { wind: V3(-1.05, 0, 0.60), updraft: shiftT > 2.4 ? 1.05 : 0.40, gustAmp: 0.28 },
    });
    return;
  }

  if (shiftT < 6.55) {
    const pose = sampleCineTrack(a, BOSS_SWEEP_TRACK, shiftT - 5.20, _bossChannelWork);
    applyBreathOverlay(pose, shiftT, { period: 1.8, amp: 1.1, deckShake: 0.018 });
    ctrl.apply(a, 'boss_sweep', pose, shiftT, {
      blendDur: 0.07,
      clothEnv: { wind: V3(-1.20, 0, 0.55), updraft: 1.10, gustAmp: 0.26 },
    });
    return;
  }

  if (shiftT < 7.75) {
    const pose = sampleCineTrack(a, BOSS_SUMMON_TRACK, shiftT - 6.55, _bossChannelWork);
    applyBreathOverlay(pose, shiftT, { period: 1.9, amp: 1.1, deckShake: 0.018 });
    ctrl.apply(a, 'boss_summon', pose, shiftT, {
      blendDur: 0.08,
      clothEnv: { wind: V3(-1.15, 0, 0.62), updraft: 1.15, gustAmp: 0.26 },
    });
    return;
  }

  // 7.75..10.60s: Beat 4 Standoff · Shout「黄天当立」& Super-Bolt Release & Panting Recovery
  const r2T = shiftT - 7.75;
  const pose = sampleCineTrack(a, BOSS_ROAR2_TRACK, r2T, _bossChannelWork);
  const roar2Env = (r2T > 0.25 && r2T < 0.90) ? Math.sin(clamp01((r2T - 0.25) / 0.65) * Math.PI) : 0;
  if (roar2Env > 0.01) {
    const heave = Math.sin(shiftT * 12.0) * 0.05 * roar2Env;
    pose.rot.shL[0] += heave;
    pose.rot.shR[0] += heave;
    pose.rot.jaw[0] += Math.sin(shiftT * 14.0) * 0.08 * roar2Env;
  }
  const pantK = r2T > 1.0 ? smooth(clamp01((r2T - 1.0) / 0.35)) * (1 - clamp01((r2T - 2.2) / 0.65)) : 0;
  applyBreathOverlay(pose, shiftT, { period: pantK > 0.3 ? 1.05 : 1.9, amp: 1.1 + 1.4 * pantK });
  ctrl.apply(a, 'boss_roar2', pose, shiftT, {
    blendDur: 0.08,
    exitWeight,
    clothEnv: { wind: V3(-1.10, 0.04, 0.58), updraft: 0.55 * Math.max(0, 1 - r2T / 1.2), gustAmp: 0.26 },
  });
}

/**
 * Expressive choreography for Yellow Turban minions on the rising terrace during the setpiece:
 * they stagger, drop onto hands/knees, clutch the flagstones through liftoff/accel/cloud-punch,
 * bounce on the brake jolt, and scramble back up smoothly before Phase-2 combat resumes.
 * Zero changes to minion count, HP, AI state, or logical positions!
 */
function applyMinionSetpiecePose(a: BattleActor, shiftT: number, uid: number) {
  const b = a.bones;
  for (const k of Object.keys(b)) b[k].rotation.set(0, 0, 0);
  a.body.position.set(0, 0, 0);
  a.body.rotation.set(0, 0, 0);
  const ph = (uid * 1.73) % 6.283;
  const setR = (name: string, rx: number, ry = 0, rz = 0) => {
    const bn = b[name];
    if (bn) bn.rotation.set(rx, ry, rz);
  };

  if (shiftT < 1.62) {
    // Omen: startled stagger, shielding face against sky lightning
    const wob = Math.sin(shiftT * 7.5 + ph) * 0.14;
    a.body.position.y = -0.08;
    a.body.rotation.z = wob * 0.5;
    setR('spine', 0.18 + Math.abs(wob) * 0.4);
    setR('chest', 0.10, wob);
    setR('head', -0.35, wob * 0.8);
    setR('armL', -1.65 + wob, -0.2, -0.45); setR('foreL', -1.15);
    setR('armR', -1.25 - wob, 0.2, 0.45); setR('foreR', -0.95);
    setR('legL', -0.32, 0, 0.18); setR('shinL', 0.52);
    setR('legR', 0.26, 0, -0.18); setR('shinR', 0.42);
  } else if (shiftT < 2.40) {
    // Cleave blast: violently knocked off-balance, arms flailing!
    const u = clamp01((shiftT - 1.62) / 0.78);
    const flail = Math.sin(shiftT * 22 + ph) * 0.35;
    a.body.position.y = -0.16 - 0.18 * u;
    a.body.rotation.x = 0.22 * u;
    a.body.rotation.z = flail * 0.45;
    setR('spine', 0.35 + 0.35 * u);
    setR('armL', -1.3 + flail, 0, -0.85); setR('foreL', -0.65);
    setR('armR', -1.1 - flail, 0, 0.85); setR('foreR', -0.65);
    setR('legL', -0.65, 0, 0.22); setR('shinL', 1.05);
    setR('legR', 0.48, 0, -0.22); setR('shinR', 0.85);
  } else if (shiftT < 4.30) {
    // Liftoff: jolted onto hands & knees / crouching low clutching the trembling flagstones (stays cleanly ABOVE floor y=0!)
    const u = smooth((shiftT - 2.40) / 0.55);
    const quake = Math.sin(shiftT * 34 + ph) * 0.05;
    const sprawl = (uid & 1) === 0 ? 0.72 : 0.54;
    a.body.position.y = -0.14 - 0.14 * u + quake;
    a.body.rotation.x = sprawl * u;
    a.body.rotation.z = Math.sin(shiftT * 18 + ph) * 0.14;
    setR('spine', 0.48);
    setR('head', -0.45 + quake * 2);
    // Both arms reaching down gripping the stone floor!
    setR('armL', -1.55 + quake * 2, 0.15, -0.32); setR('foreL', -0.42);
    setR('armR', -1.62 - quake * 2, -0.15, 0.32); setR('foreR', -0.38);
    setR('legL', -0.98, 0, 0.24); setR('shinL', 1.52);
    setR('legR', -0.72, 0, -0.24); setR('shinR', 1.32);
  } else if (shiftT < 8.30) {
    // Accel & Cloud Punch: crouched/hunkered tight clutching flagstones in fierce updraft (fully visible above floor!)
    const vib = Math.sin(shiftT * 38 + ph) * 0.04;
    const sprawl = (uid & 1) === 0 ? 0.78 : 0.60;
    a.body.position.y = -0.28 + vib;
    a.body.rotation.x = sprawl;
    a.body.rotation.z = Math.cos(shiftT * 24 + ph) * 0.08;
    setR('spine', 0.54);
    setR('head', -0.52);
    setR('armL', -1.68 + vib * 3, 0.18, -0.38); setR('foreL', -0.36);
    setR('armR', -1.68 - vib * 3, -0.18, 0.38); setR('foreR', -0.36);
    setR('legL', -1.08, 0, 0.26); setR('shinL', 1.62);
    setR('legR', -0.84, 0, -0.26); setR('shinR', 1.44);
  } else if (shiftT < 9.70) {
    // Hard Brake + Hero Hold: brief upward jolt at brake (8.30..8.75s), then clutching/kneeling dazed on the stones!
    const joltU = clamp01((shiftT - 8.30) / 0.45);
    const bounce = Math.sin(joltU * Math.PI) * 0.28;
    const recover = smooth((shiftT - 8.75) / 0.90);
    a.body.position.y = -0.26 * (1 - recover * 0.35) + bounce;
    a.body.rotation.x = 0.62 * (1 - recover * 0.52) - bounce * 0.4;
    setR('spine', 0.55 * (1 - recover * 0.35));
    setR('head', -0.45 * (1 - recover * 0.4));
    setR('armL', -1.45 * (1 - recover * 0.35), 0.1, -0.35); setR('foreL', -0.65);
    setR('armR', -1.45 * (1 - recover * 0.35), -0.1, 0.35); setR('foreR', -0.65);
    setR('legL', -0.95 * (1 - recover * 0.3), 0, 0.22); setR('shinL', 1.45 * (1 - recover * 0.3));
    setR('legR', 0.45, 0, -0.22); setR('shinR', 0.95);
  } else {
    // Push-back to combat (9.70..10.60s): smoothly scramble back upright to ready stance!
    const u = smooth((shiftT - 9.70) / 0.85);
    a.body.position.y = -0.34 * (1 - u);
    a.body.rotation.x = 0.36 * (1 - u);
    setR('spine', 0.36 * (1 - u));
    setR('armL', -0.95 * (1 - u), 0, -0.22 * (1 - u)); setR('foreL', -0.65 * (1 - u));
    setR('armR', -0.95 * (1 - u), 0, 0.22 * (1 - u)); setR('foreR', -0.65 * (1 - u));
    setR('legL', -0.65 * (1 - u), 0, 0.16 * (1 - u)); setR('shinL', 1.0 * (1 - u));
    setR('legR', 0.35 * (1 - u), 0, -0.16 * (1 - u)); setR('shinR', 0.65 * (1 - u));
  }
}

/** Build a purely visual tumbling Yellow Turban grunt puppet flung off the terrace rim during Liftoff (zero gameplay impact!). */
function buildFlungGruntVox(): THREE.Group {
  const w = new VoxWorld(0.095, true);
  // Boots & dark trousers (flailing legs)
  w.box(-3, 0, -1, -1, 5, 1, 0x2c2928);
  w.box( 1, 1, -1,  3, 6, 1, 0x2c2928);
  // Weathered brown-ochre Yellow Turban tunic + waist sash
  w.box(-3, 6, -2, 3, 12, 2, 0x6e543c);
  w.box(-3, 6, -2, 3, 7, 2, 0xc8a034); // yellow cloth belt
  // Outstretched flailing arms
  w.box(-7, 10, -1, -4, 12, 1, 0x7d6046);
  w.box( 4, 11, -1,  7, 13, 1, 0x7d6046);
  // Head & unmistakable bright Yellow Turban headscarf (黄巾!)
  w.box(-2, 13, -2, 2, 15, 2, 0xc89a72);
  w.box(-2, 15, -2, 2, 17, 2, 0xe4b83c);
  w.box( 1, 13, -3, 2, 16, -2, 0xd8a830); // trailing yellow bandana tail
  const g = finishVox(w, 1.0);
  g.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = false; });
  g.visible = false;
  return g;
}

/**
 * Build a soft, organic, feather-edged dark-indigo foreground cloud wisp texture (128x128)
 * used ONLY when CineLens is active during Hero Hold to frame corners with dreamy out-of-focus foreground depth!
 */
function buildSoftFgCloudTexture(): THREE.CanvasTexture {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const g = cv.getContext('2d')!;
  const blobs: ReadonlyArray<readonly [number, number, number, number, string]> = [
    [42, 68, 44, 0.55, 'rgba(34, 30, 68, 0.62)'],
    [74, 62, 46, 0.58, 'rgba(42, 38, 82, 0.58)'],
    [56, 46, 38, 0.50, 'rgba(56, 52, 102, 0.48)'],
    [94, 74, 34, 0.46, 'rgba(30, 26, 62, 0.52)'],
    [28, 82, 32, 0.45, 'rgba(26, 22, 54, 0.54)'],
  ];
  for (const [cx, cy, r, a0, col] of blobs) {
    const grad = g.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
    grad.addColorStop(0.0, col);
    grad.addColorStop(0.52, col.replace(/[\d.]+\)$/, (a0 * 0.48).toFixed(2) + ')'));
    grad.addColorStop(1.0, 'rgba(24, 20, 50, 0.0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Build a soft feathered translucent mist-bank texture (128x128) for stage-edge cloud-sea dissolve (ZERO hard edges or dithering!). */
function buildStageEdgeMistTexture(): THREE.CanvasTexture {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const g = cv.getContext('2d')!;
  const blobs: ReadonlyArray<readonly [number, number, number, number]> = [
    [64, 66, 52, 0.34],
    [38, 70, 38, 0.28],
    [90, 68, 38, 0.28],
    [52, 52, 34, 0.24],
    [76, 54, 34, 0.24],
  ];
  for (const [cx, cy, r, a0] of blobs) {
    const grad = g.createRadialGradient(cx, cy, r * 0.06, cx, cy, r);
    grad.addColorStop(0.0, `rgba(218, 232, 246, ${a0.toFixed(3)})`);
    grad.addColorStop(0.45, `rgba(182, 206, 228, ${(a0 * 0.55).toFixed(3)})`);
    grad.addColorStop(0.82, `rgba(140, 170, 202, ${(a0 * 0.14).toFixed(3)})`);
    grad.addColorStop(1.0, 'rgba(120, 150, 184, 0.0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Build a soft atmospheric distant rain-veil texture (128x128): hazy translucent rain curtain hanging under distant storm clouds (NOT discrete lines!). */
function buildDistantRainVeilTexture(): THREE.CanvasTexture {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const g = cv.getContext('2d')!;
  // Soft vertical atmospheric rain shaft envelope
  const vGrad = g.createLinearGradient(0, 0, 0, S);
  vGrad.addColorStop(0.00, 'rgba(148, 134, 132, 0.00)');
  vGrad.addColorStop(0.18, 'rgba(142, 128, 128, 0.24)');
  vGrad.addColorStop(0.58, 'rgba(134, 122, 126, 0.18)');
  vGrad.addColorStop(1.00, 'rgba(124, 114, 120, 0.00)');
  g.fillStyle = vGrad;
  g.fillRect(0, 0, S, S);
  // Subtle wide feathered slanted rain-density swells (atmospheric curtain, zero crisp pixel streaks)
  g.globalCompositeOperation = 'destination-in';
  const hGrad = g.createLinearGradient(0, 0, S, 0);
  hGrad.addColorStop(0.00, 'rgba(255,255,255,0.00)');
  hGrad.addColorStop(0.22, 'rgba(255,255,255,0.72)');
  hGrad.addColorStop(0.48, 'rgba(255,255,255,0.95)');
  hGrad.addColorStop(0.76, 'rgba(255,255,255,0.68)');
  hGrad.addColorStop(1.00, 'rgba(255,255,255,0.00)');
  g.fillStyle = hGrad;
  g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Build a soft radial cold-violet-white glow sprite texture for Hero Hold staff lightning halo! */
function buildLightningGlowTexture(): THREE.CanvasTexture {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const g = cv.getContext('2d')!;
  const grad = g.createRadialGradient(S * 0.5, S * 0.5, 2, S * 0.5, S * 0.5, S * 0.5);
  grad.addColorStop(0.00, 'rgba(225, 222, 255, 0.92)');
  grad.addColorStop(0.24, 'rgba(168, 158, 255, 0.62)');
  grad.addColorStop(0.55, 'rgba(116, 104, 236, 0.26)');
  grad.addColorStop(0.82, 'rgba(76, 68, 192, 0.08)');
  grad.addColorStop(1.00, 'rgba(54, 48, 148, 0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// ------------------------------------------------------------------ 8. Main TempleSetpiece Controller
export class TempleSetpiece {
  private group = new THREE.Group();
  private nearDynamicGroup = new THREE.Group();
  private midDynamicGroup = new THREE.Group();

  private lightning: LightningSystem;
  private clouds: ThundercloudCanopy;
  readonly volClouds: VolumetricCloudSystem;
  readonly skyCards: PixelSkyCardRing;
  private pillarSkirt: THREE.Group;
  private pillarTintMat: THREE.MeshBasicMaterial | null = null;
  private cloudColdRim: THREE.Group;
  private clingGroup = new THREE.Group();
  private clingSlabs: ClingSlab[] = [];
  private clingSpawned = false;
  private fractureRim: THREE.Group;
  private p2WarmRim: THREE.Group;
  private actorRimLight: THREE.PointLight;
  private p2RimLightN: THREE.PointLight;
  private pillarFireUpLightHi: THREE.PointLight;
  private pillarFireUpLightLo: THREE.PointLight;
  private pillarBoltSideLight: THREE.PointLight;
  private rushFx: AscentRushFX;

  readonly fireSea: LivingFireSea;
  private fieldSmoke: SmokePlumeField;
  private smokeSpecs: SmokeEmitterSpec[];
  private fieldSparks: BuoyantSparks;
  private burnWood: BurningWoodSystem;
  private fireLight: SteppedFireLight;

  private hallBase: THREE.Group;
  private hanYueWall: THREE.Group;
  private pillarCrater: THREE.Group;
  private shiftCollapseFx: TempleShiftCollapseFx;
  private p2Riders = new TempleP2RiderSystem();
  private bossIntro = new TempleBossIntroController();
  private headlessStatue: THREE.Group;
  private rainPuddle: ReturnType<typeof buildTempleRainPuddle>;
  private woodFireBatch: VoxelBoxBatch;
  private readonly woodFires: TimberFire[] = [];
  private activeWoodFires = 0;
  private woodFireLightW: THREE.PointLight;
  private woodFireLightE: THREE.PointLight;
  private pitSmoke: SmokePlumeField;
  private pitSparks: BuoyantSparks;
  private pitSparkAcc = 0;
  private hallFireGlows: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; baseS: number; phase: number }> = [];
  private hallFireTex: THREE.CanvasTexture | null = null;
  private hallSmoke: SmokePlumeField;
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
  private p2AltarFireLight: THREE.PointLight | null = null;
  private moodWork: Mood | null = null;
  private lastMoodT = -99;
  private baseMood: Mood | null = null;
  private stormDarkMood: Mood | null = null;
  private cloudInteriorMood: Mood | null = null;
  private phase2CoolMood: Mood | null = null;

  private p1ColSolids: Solid[] = [];
  private hallPieces: Piece[] = [];
  private cloisterPiecesW: Piece[] = [];
  private cloisterPiecesE: Piece[] = [];
  private bellSolid: Solid;
  private sharedPropSolids: Solid[] = [];
  private p2Solids: Solid[] = [];
  private fallChunks: FallChunk[] = [];
  private warnTeles: Tele[] = [];

  private blazeT = 0;
  private sparkAcc = 0;
  private rushAcc = 0;
  private rumbleAcc = 0;
  private p2BoltTimer = 2.8;
  private p2FlashT = 0;
  private p2BaseExp = 1.05;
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

  // 28c: Boss-Death Descent back to Ground (2.45s visible descent down rock pillar, ZERO white flash!)
  descentActive = false;
  descended = false;
  private descentT = 0;
  private readonly descentDur = 2.45;
  private descentStartDist = 110.0;
  private descentTouchedDown = false;
  private groundCracksScarred = false;

  // Timeline event flags
  private omenBoltFired = [false, false, false];
  private perimeterTraced = false;
  private cleaveFired = false;
  private hallDropped = false;
  private resolvedRoofLSpec: RuinPosePair = RUIN_POSES.roofL;
  private resolvedRoofRSpec: RuinPosePair = RUIN_POSES.roofR;
  private roofLXzPower = 1.85;
  private roofRXzPower = 1.85;
  private bellStruck = false;
  private bellSettled = false;
  private bellBounceDone = 0;
  private cloistersDropped = false;
  private rubbleSettled = false;
  private cloudStrobe1 = false;
  private cloudStrobe2 = false;
  private cloudStrobe3 = false;
  private craterStoked = false;
  private brakeThud = false;
  private holdBoltFired = false;
  private holdBolt2Fired = false;
  private holdBolt3Fired = false;
  private holdBolt4Fired = false;
  private liftoffBoltFired = false;
  private qteFired = [false, false, false, false];
  // Setpiece audio timeline flags
  private audioOmenDone = [false, false, false];
  private audioCangtianDone = false;
  private audioSilenceDone = false;
  private audioArcsDone = [false, false, false];
  private audioLiftoffDone = false;
  private audioWindRiseDone = false;
  private audioTearFadeDone = false;
  private audioCloudInDone = false;
  private audioCloudOutDone = false;
  private audioHuangtianDone = false;
  private audioBrakeCutDone = false;
  private audioHoldAmbDone = false;
  private audioMusicBackDone = false;
  private audioAccelModT = 0;
  private activeMoodKey: 'base' | 'omen' | 'cloud' | 'p2' | null = 'base';
  private activeCamShot = -1;
  private pendingCameraCut = false;
  private brakeOvershootY = 0;
  private cineShot = new CineShotPlayer();
  private camHeroAnchor = V3(-2.2, 0, 2.8);
  private camJumpY = 0;
  private beat4SideCutDone = false;
  private bossSteppedForBeat4 = false;
  /** Reusable high-speed QTE prompt chain & temple-specific 4-beat hazard/action choreography. */
  readonly qte: SetpieceQteChain | null = null;
  private qteChoreo: TempleQteChoreo;
  private t2Runner: TempleT2Runner;
  readonly play: TemplePlayController;
  private lastP1StormK = -1;
  private savedP1Grade: { sat: number; exposure: number } | null = null;
  private qteMode: SetpieceQteMode = null;
  /** Soft rushing storm cloud wisps (near large blurred + far small dense) streaming top-to-bottom during 5.20..7.90s ascent! */
  private rushCloudGroup = new THREE.Group();
  private rushCloudWisps: Array<{
    mesh: THREE.Mesh;
    tier: 'near' | 'far';
    side: -1 | 1;
    phase: number;
    speed: number;
    lateral: number;
    depth: number;
    baseOp: number;
  }> = [];
  /** Soft additive ground lightning reflection pools on the wet flagstones during Beats 2 & 3! */
  private groundReflectGroup = new THREE.Group();
  private groundReflectPools: THREE.Mesh[] = [];
  private midExpActive = false;
  /** Soft out-of-focus foreground cloud wisps framed in Hero Hold corners ONLY when CineLens is enabled! */
  private holdFgClouds = new THREE.Group();
  private holdFgCloudTex: THREE.CanvasTexture;
  private holdFgCloudMeshes: THREE.Mesh[] = [];
  /** Hero Hold staff-tip lightning cold-violet-white radial glow halo & lightning-facing pillar bounce highlights! */
  private holdBoltHaloTex: THREE.CanvasTexture;
  private holdBoltHaloCol: THREE.Mesh;
  private holdBoltHaloTip: THREE.Mesh;
  private holdPillarBoltLit: VoxelBoxBatch;
  /** Soft volumetric-look mist veil dissolving terrace perimeter & lower pillar edge into the cloud sea during Hold & Phase 2 */
  private stageEdgeMist = new THREE.Group();
  private stageEdgeMistTex: THREE.CanvasTexture;
  private stageEdgeMistPanels: Array<{ mesh: THREE.Mesh; baseX: number; baseZ: number; phase: number; baseOp: number }> = [];
  /** Subtle hazy atmospheric distant rain curtains beneath Phase-1 storm clouds */
  private distantRainVeil = new THREE.Group();
  private distantRainVeilTex: THREE.CanvasTexture;
  private distantRainVeilMats: THREE.MeshBasicMaterial[] = [];
  /** Visual-only tumbling Yellow Turban grunts flung off terrace edge at Liftoff (zero gameplay impact!). */
  private flungGrunts: Array<{
    mesh: THREE.Group;
    releaseT: number;
    launched: boolean;
    startPos: THREE.Vector3;
    vel: THREE.Vector3;
    rotVel: THREE.Vector3;
  }> = [];

  constructor(private host: TempleHost, playIntro: boolean, mountShiLeiWatcher = false) {
    this.group.name = 'templeSetpiece';
    this.nearDynamicGroup.name = 'templeNearDynamic';
    this.midDynamicGroup.name = 'templeMidDynamic';

    // Capture base mood & build 3-stage natural "Air Colors" (Builder's Journey diorama-atmosphere unity!):
    //   Stage 1 (Phase 1): smoky warm dark amber-umber air
    //   Stage 2 (Cloud Punch): brooding deep lead-blue storm air
    //   Stage 3 (Hold & Phase 2 above clouds): clear moonlit deep blue-cyan air
    const m0 = host.stageMood();
    if (m0) {
      const baseStyle = m0.skyStyle && typeof m0.skyStyle === 'object' ? m0.skyStyle : undefined;
      this.baseMood = {
        ...m0,
        // 28b: 一阶段 100% 血起始为低斜暖黄昏（绝非大晴天正午硬白光！）
        bg: 0x161116, fog: 0x261810, fogD: 0.0024,
        hemiSky: 0x5c4c5c, hemiGround: 0x82441c, hemiI: 0.50,
        moon: 0xffa04a, moonI: 1.48, moonPos: [-16, 7.2, -14],
        key: 0xeba05e, keyI: 0.36,
        skyTop: 0x10101c, skyMid: 0x241a24, skyHor: 0x542c16,
        skyStyle: baseStyle ? { ...baseStyle, voxClouds: 0 } : undefined,
      };
      applyMood(this.baseMood);
      // 雷雨在石台升空前已经落下，穿云后保留同一层薄水膜。
      const rainLook = m0.fieldLook && { ...m0.fieldLook, wet: 0.42, sky: 0x516c88 };
      this.stormDarkMood = {
        ...m0, fieldLook: rainLook,
        // 28b: 一阶段 66% 锁血一压暗至定调帧 A/B 的墨黑暴雨夜（院内暖灯与远火留作唯一暖色）
        bg: 0x010205, fog: 0x020409, fogD: 0.0044,
        hemiSky: 0x18263c, hemiGround: 0x0e141e, hemiI: 0.24,
        key: 0x6c88b2, keyI: 0.12,
        moon: 0x546e96, moonI: 0.14, moonPos: [-14, 11, -18],
        skyTop: 0x010205, skyMid: 0x03060c, skyHor: 0x080c14,
        skyStyle: { ...(baseStyle ?? {}), discKind: 'none', discSize: 0, horGlow: 0x181414, groundCol: 0x080a10, cloudCol: 0x0c1018, cloudTop: 0x1a2230, cloudLit: 0x382820, cloudCover: 0.52, voxClouds: 0 },
      };
      this.cloudInteriorMood = {
        ...m0, fieldLook: rainLook,
        bg: 0x26303d, fog: 0x344152, fogD: 0.0085,
        hemiSky: 0x8a9db6, hemiGround: 0x3b4758, hemiI: 0.94,
        key: 0xd4e0ee, keyI: 0.84,
        moon: 0xb0c4de, moonI: 0.34, moonPos: [-14, 10.75, -17],
        skyTop: 0x1d2633, skyMid: 0x2d3949, skyHor: 0x414f62,
        skyStyle: { ...(baseStyle ?? {}), discKind: 'none', discSize: 0, horGlow: 0x414f62, groundCol: 0x1f2834, cloudCol: 0x323e4e, cloudTop: 0x4b5a6e, cloudLit: 0x6f829a, cloudCover: 0.84, voxClouds: 0 },
      };
      // 28f: Phase 2 cloud-top storm night — cool stormy sky & slightly cooled/darkened ochre courtyard bricks (same flagstones as P1, matching P1 66% brightness!)
      this.phase2CoolMood = {
        ...m0, fieldLook: rainLook,
        bg: 0x060b16, fog: 0x0c1526, fogD: 0.0018,
        hemiSky: 0x4e6280, hemiGround: 0x705134, hemiI: 0.44,
        key: 0xd6b282, keyI: 0.26,
        moon: 0xbab0a0, moonI: 0.72, moonPos: [-14, 10.5, -16],
        skyTop: 0x050a14, skyMid: 0x0c1628, skyHor: 0x182840,
        skyStyle: { ...(baseStyle ?? {}), discKind: 'none', discSize: 0, stars: 0.0, horGlow: 0x1e3048, groundCol: 0x0c1422, cloudCol: 0x142034, cloudTop: 0x3a4d68, cloudLit: 0x584434, cloudCover: 0.28, voxClouds: 0 },
      };
      this.moodWork = { ...this.baseMood, moonPos: [-16, 7.2, -14] };
    }

    // Grab external parallax vista groups built by temple_vista.ts & farHorizon.ts (actual names: farHorizon_hj, farHorizonGlow_hj, farVoxelSmoke!)
    this.vistaNear = host.root.getObjectByName('templeVistaNear') ?? null;
    this.vistaMid  = host.root.getObjectByName('templeVistaMid') ?? null;
    this.vistaFar  = host.root.getObjectByName('templeVistaFar') ?? null;
    host.root.traverse(o => {
      if (o.name && (o.name.startsWith('farHorizon') || o.name === 'farVoxelSmoke')) {
        o.visible = false;
        this.farHorizonObjs.push(o);
      }
    });

    // Shared ElementFx LightningSystem (mounted in setpiece & set active so Shi Lei's spells use it too!)
    this.lightning = new LightningSystem({ parent: this.group, withLight: true, maxBoxes: 820 });
    setActiveLightning(this.lightning);

    // Pixel-quantized volumetric thunderclouds + crisp banded dusk sky (High & Mid tiers; Low falls back to PixelSkyCardRing!)
    this.volClouds = new VolumetricCloudSystem();
    this.volClouds.cfg.moonVis = 0; // 28b: 破庙全流程暴雨无月（对齐定调帧天裂/升/C/D）
    this.volClouds.cfg.stormFlashCap = 1.0; // 28c: 仅在破庙压低云内雷光与泛白上限，公用默认值保持 8409f94 原样
    setVolumetricSky(this.volClouds);

    if (host.uiLayer) {
      this.qte = new SetpieceQteChain(host.uiLayer);
    }
    this.qteChoreo = new TempleQteChoreo(
      this.lightning,
      this.volClouds,
      () => this.host.heroPos(),
      (x, z) => this.host.placeHeroSafe(x, z),
      () => this.host.bossPos(),
      () => {
        this.cineShot.addImpulse({
          kind: 'flare',
          at: this.shiftT,
          dur: 0.18,
          anamorphic: 1.15,
          anamorphicY: 0.54,
          halationBoost: 0.75,
          chroma: 0.28,
        });
      },
      () => this.host.heroActor(),
    );

    // Smooth natural soft-card fallback cloud deck (rendered by VolumetricCloudSystem on Low / WebGL1 tier right after SKY_FS!)
    this.skyCards = new PixelSkyCardRing();
    this.skyCards.flashPeakOpacity = 0.36;
    this.volClouds.lowCloudScene = this.skyCards.lowScene;
    this.skyCards.setLowFallback(!this.volClouds.isVolumetricActive());

    // Old voxel cloud canopy kept disabled on all tiers (replaced by VolumetricCloudSystem + PixelSkyCardRing!)
    this.clouds = new ThundercloudCanopy();
    this.clouds.group.visible = false;
    this.pillarSkirt = buildRockPillarSkirt();
    this.pillarSkirt.traverse(o => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshBasicMaterial) {
        this.pillarTintMat = o.material;
      }
    });
    // Crisp cold-violet lightning edge rim along the upper-left stone terrace lip (visible ONLY during the 7.46-7.58s cloud lightning flash!)
    this.cloudColdRim = new THREE.Group();
    this.cloudColdRim.name = 'templeCloudColdRim';
    const coldRimBatch = new VoxelBoxBatch(6, { name: 'templeCloudColdRimMesh', emissive: true, shade: false, toneMapped: true });
    // West upper stone lip & NW parapet corner facing the upper-left internal lightning at (-32, 14, -48)
    coldRimBatch.pushBounds(PLAY.x0 - 0.82, -0.35, PLAY.z0 - 0.62, PLAY.x0 - 0.18, 0.35, PLAY.z1 + 0.92, 0xc8d2ff, 0xe8eeff, 0xa2b0f8);
    coldRimBatch.pushBounds(PLAY.x0 - 0.78, -0.18, PLAY.z1 + 0.32, PLAY.x0 + 13.5, 0.26, PLAY.z1 + 0.96, 0xb8c4ff, 0xdce4ff, 0x94a2f4);
    coldRimBatch.pushBounds(PLAY.x0 - 0.95, -9.5, PLAY.z1 - 1.2, PLAY.x0 - 0.35, -0.35, PLAY.z1 + 0.85, 0xa0aef8, 0xc4ceff, 0x8290e4);
    coldRimBatch.commit();
    this.cloudColdRim.add(coldRimBatch.mesh);
    this.cloudColdRim.visible = false;
    this.fractureRim = buildFractureSeamRing();
    this.p2WarmRim = buildPhase2WarmRim();
    // Subtle actor rim light (cool lavender-white during ascent so Liu Bai & Shi Lei always read cleanly) + warm amber Phase-2 north fire-hole bounce light!
    this.actorRimLight = new THREE.PointLight(0xd6d2ff, 0.0, 26, 1.4);
    this.actorRimLight.position.set(-1.5, 4.5, 1.5);
    this.p2RimLightN = new THREE.PointLight(0xdc7838, 0.0, 14, 1.8);
    this.p2RimLightN.position.set(0.0, 1.6, PLAY.z0 - 1.6);
    // 28l: 真实点光从下方燃烧破庙向上照亮岩柱与院子底面（暖橙反照）+ 雷闪冷侧光（零雾片、零发光面片）
    this.pillarFireUpLightHi = new THREE.PointLight(0xff7a24, 0.0, 58, 1.12);
    this.pillarFireUpLightHi.position.set(-15.8, -8.5, 4.2);
    this.pillarFireUpLightLo = new THREE.PointLight(0xff6018, 0.0, 78, 1.04);
    this.pillarFireUpLightLo.position.set(-14.5, -26.5, -3.5);
    this.pillarBoltSideLight = new THREE.PointLight(0x9ec8ff, 0.0, 66, 1.12);
    this.pillarBoltSideLight.position.set(-19.5, 8.5, -6.0);
    this.rushFx = new AscentRushFX();

    // Living cellular wildfire map (DataTexture + river reflections + near Blaze + fire-tracking smoke plumes + buoyant sparks!) -> midDynamicGroup
    this.fireSea = new LivingFireSea(202607);
    const smk = buildWheatfieldSmokePlumes();
    this.fieldSmoke = smk.field;
    this.smokeSpecs = smk.specs;
    this.fieldSparks = new BuoyantSparks(200, { wind: [2.6, 0.3], buoyancy: 4.0, name: 'templeWheatSparks' });
    this.burnWood = new BurningWoodSystem(this.fieldSparks, 88);
    this.midDynamicGroup.add(this.fireSea.group, this.fieldSmoke.mesh, this.fieldSparks.mesh);

    // Phase-1 ruined hall & cloisters -> live in nearDynamicGroup (1.0× parallax, stay behind on ground & shear away downward!)
    this.hallBase = buildPermanentHallBase();
    this.hallBase.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = false; });
    this.hanYueWall = buildHanYueStandingWall();
    this.hanYueWall.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = false; });
    this.pillarCrater = buildPillarCraterAndRim();
    for (const b of RIM_TIMBERS) {
      this.woodFires.push(new TimberFire(this.pillarCrater, V3(b.x, TIMBER_FIRE_Y, b.z), b.scale, b.phase));
    }
    this.shiftCollapseFx = new TempleShiftCollapseFx();
    this.woodFireBatch = new VoxelBoxBatch(220, {
      name: 'templeRuinsWoodFires',
      emissive: true,
      shade: false,
      toneMapped: true,
      renderOrder: 7,
    });
    this.woodFireBatch.mesh.visible = false;
    this.woodFireLightW = new THREE.PointLight(0xff842c, 0, 26, 1.45);
    this.woodFireLightW.position.set(-12.2, 3.2, -3.0);
    this.woodFireLightE = new THREE.PointLight(0xff842c, 0, 26, 1.45);
    this.woodFireLightE.position.set(12.2, 3.2, -3.0);
    // 28e: 坑烟只留在大殿后面与远两侧画面外（近镜头一带零烟团；从深坑远处升起，战斗机位下只见上半截深色烟柱、绝不遮盖 PLAY 场地）
    this.pitSmoke = new SmokePlumeField([
      { x:  -9.0, y: -7.5, z: -22.5, baseW: 1.55, ceilingH: 22.0, windX:  0.8, windZ: -1.3, puffs: 11 },
      { x:   0.0, y: -7.5, z: -23.5, baseW: 1.75, ceilingH: 24.0, windX:  1.0, windZ: -1.4, puffs: 12 },
      { x:   9.0, y: -7.5, z: -22.5, baseW: 1.55, ceilingH: 22.0, windX:  0.9, windZ: -1.3, puffs: 11 },
      { x: -23.5, y: -7.5, z: -15.0, baseW: 1.55, ceilingH: 22.0, windX: -1.0, windZ: -1.3, puffs: 10 },
      { x:  23.5, y: -7.5, z: -15.0, baseW: 1.55, ceilingH: 22.0, windX:  1.2, windZ: -1.3, puffs: 10 },
    ], { name: 'templePitSmokePlumes', natural: true });
    this.pitSmoke.mesh.visible = false;
    this.pitSparks = new BuoyantSparks(48, { wind: [0.8, -0.2], buoyancy: 2.2, name: 'templePitSparks' });
    this.pitSparks.mesh.visible = false;
    this.p1Static = buildPhase1StaticHall();
    // Soft feathered organic fire glow puffs (NO blocky red cubes!) riding along the burning Main Hall roof & doorway
    {
      const fc = document.createElement('canvas');
      fc.width = 64; fc.height = 64;
      const fg = fc.getContext('2d');
      if (fg) {
        const gr = fg.createRadialGradient(32, 42, 2, 32, 34, 28);
        gr.addColorStop(0.0, 'rgba(255, 232, 130, 0.92)');
        gr.addColorStop(0.32, 'rgba(255, 132, 28, 0.72)');
        gr.addColorStop(0.68, 'rgba(210, 56, 12, 0.28)');
        gr.addColorStop(1.0, 'rgba(120, 20, 4, 0.0)');
        fg.fillStyle = gr;
        fg.fillRect(0, 0, 64, 64);
      }
      this.hallFireTex = new THREE.CanvasTexture(fc);
      const fireSpots: ReadonlyArray<readonly [number, number, number, number]> = [
        [-9.8, 3.2, -14.2, 2.8], [-5.4, 4.2, -14.2, 3.0], [-4.2, 3.1, -14.4, 2.6],
        [ 4.2, 3.3, -14.4, 2.6], [ 7.2, 3.8, -14.2, 3.0], [10.4, 2.8, -14.4, 2.6],
        [-12.5, 1.9, -6.2, 2.6], [12.5, 1.9, -6.2, 2.6],
      ];
      for (let i = 0; i < fireSpots.length; i++) {
        const [fx, fy, fz, sc] = fireSpots[i];
        const fm = new THREE.Mesh(
          new THREE.PlaneGeometry(sc, sc * 1.15),
          new THREE.MeshBasicMaterial({
            map: this.hallFireTex,
            transparent: true,
            opacity: 0.78,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            fog: false,
            toneMapped: true,
          }),
        );
        fm.position.set(fx, fy, fz);
        fm.frustumCulled = false;
        fm.renderOrder = 6;
        this.nearDynamicGroup.add(fm);
        this.hallFireGlows.push({ mesh: fm, baseX: fx, baseY: fy, baseZ: fz, baseS: sc, phase: i * 1.9 });
      }
    }
    this.hallSmoke = new SmokePlumeField([
      { x: -7.5, y: 4.5, z: -14.8, baseW: 1.8, ceilingH: 20.0, windX: 2.2, windZ: -0.8, puffs: 11 },
      { x: -1.5, y: 5.0, z: -14.4, baseW: 2.2, ceilingH: 25.0, windX: 2.6, windZ: -0.7, puffs: 13 },
      { x:  4.5, y: 4.6, z: -14.6, baseW: 2.1, ceilingH: 23.0, windX: 2.5, windZ: -0.8, puffs: 12 },
      { x:  9.8, y: 4.0, z: -14.6, baseW: 1.9, ceilingH: 21.0, windX: 2.3, windZ: -0.7, puffs: 11 },
    ], { name: 'templeHallSmokePlumes', natural: true });
    this.rubbleGroup = buildPhase2RubbleCovers();
    this.rubbleGroup.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = false; });
    this.nearDynamicGroup.add(
      this.hallBase,
      this.hanYueWall,
      this.pillarCrater,
      this.shiftCollapseFx.group,
      this.woodFireBatch.mesh,
      this.woodFireLightW,
      this.woodFireLightE,
      this.pitSmoke.mesh,
      this.pitSparks.mesh,
      this.p1Static,
      this.burnWood.mesh,
      this.hallSmoke.mesh,
      this.rubbleGroup,
    );

    // Arena-bound objects (stay on the rising stone terrace at y = 0!)
    this.bellGroup = buildGreatBronzeBell();
    this.bellGroup.visible = false; // 28a: 一阶段由悬吊庭院铜钟 (this.play.bellGroup) 取代旧倒钟
    this.fireLight = new SteppedFireLight(V3(-0.6, 3.2, -16.2), 3.4, 22, 1.35);
    // Localized warm altar brazier firelight visible atop the moonlit cloud sea (only kisses altar stone/braziers, never washes characters!)
    this.p2AltarFireLight = new THREE.PointLight(0xff9438, 0, 11.5, 1.6);
    this.p2AltarFireLight.position.set(8.6, 2.2, -8.8);
    this.group.add(this.p2AltarFireLight);

    this.clingGroup.name = 'templePillarClingDebris';
    this.group.add(
      this.nearDynamicGroup,
      this.midDynamicGroup,
      this.clouds.group,
      this.pillarSkirt,
      this.cloudColdRim,
      this.clingGroup,
      this.fractureRim,
      this.p2WarmRim,
      this.actorRimLight,
      this.p2RimLightN,
      this.pillarFireUpLightHi,
      this.pillarFireUpLightLo,
      this.pillarBoltSideLight,
      this.rushFx.mesh,
      this.bellGroup,
      this.fireLight.light,
      this.holdFgClouds,
      this.stageEdgeMist,
      this.distantRainVeil,
      this.qteChoreo.group,
    );
    this.play = new TemplePlayController(this.lightning, {
      getPhase: () => (this.descentActive || this.descended ? 'descent' : this.shiftActive ? 'shift' : this.elevated ? 'p2' : 'p1'),
      getFoes: () => this.host.foes?.() ?? [],
      getHeroPos: () => this.host.heroPos(),
      getBoss: () => this.host.bossFoe?.() ?? null,
      onFlagBlast: (flag, boltFrom) => this.host.onFlagBlast?.(flag, boltFrom),
      onQueStrike: (queId, pos, dmg, fromBoss) => this.host.onQueStrike?.(queId, pos, dmg, fromBoss),
      onSkyCallCatch: (boss, dmg, kneelDur) => this.host.onSkyCallCatch?.(boss, dmg, kneelDur),
      onSkyCallMiss: (pos, r, dmg) => this.host.onSkyCallMiss?.(pos, r, dmg),
      onVolCloudFlash: (x, y, z, pow, rad, life) => this.volClouds.flashAt(x, y, z, pow, rad, life),
    });
    this.group.add(this.play.group);

    this.t2Runner = new TempleT2Runner(
      this.host,
      this.qte,
      this.lightning,
      this.volClouds,
      m => this.setMoodState(m),
      hide => {
        this.nearDynamicGroup.visible = !hide;
        // Keep midDynamicGroup (560m LivingFireSea + smoke plumes) visible so burning valley glows below during ascent & through cloud cracks!
        this.midDynamicGroup.visible = true;
        this.bellGroup.visible = false;
        // 28c: 钟亭、双汉阙、石灯是同一块庭院的共享实物，转阶段与二三阶段始终保留可见！
        this.play.setBellVisible(true);
        this.play.courtyardPropsGroup.visible = true;
        this.play.setLanternIntensity(hide ? 1.0 : 1.0);
        this.rubbleGroup.visible = false;
        this.setGroundBlockPiecesVisible(!hide);
        if (hide) this.pillarSkirt.visible = false;
        this.fractureRim.visible = false;
        this.p2WarmRim.visible = false;
        this.cloudColdRim.visible = false;
        this.stageEdgeMist.visible = false;
        this.distantRainVeil.visible = !hide;
        this.fireLight.light.visible = !hide;
        this.qteChoreo.group.visible = false;
        this.hideHoldBoltGlow();
        if (hide) {
          this.rushFx.mesh.visible = false;
          this.rushCloudGroup.visible = false;
          this.groundReflectGroup.visible = false;
          this.cloudColdRim.visible = false;
          this.fractureRim.visible = false;
          this.pillarFireUpLightHi.intensity = 0;
          this.pillarFireUpLightLo.intensity = 0;
          this.pillarBoltSideLight.intensity = 0;
          resetFireUplight();
          this.clearClingingDebris();
          this.resetFlungGrunts();
          resetStormRim();
    resetFireUplight();
          if (this.midExpActive) {
            this.midExpActive = false;
            GRADE.exposure = 1.0;
          }
        }
        this.clingGroup.visible = !hide;
        this.holdFgClouds.visible = false;
        for (const s of this.p1ColSolids) s.on = !hide;
        this.bellSolid.on = !hide;
        for (const s of this.sharedPropSolids) s.on = !hide;
      },
      s => this.syncT2Rise(s),
    );
    this.group.add(this.t2Runner.group, this.p2Riders.group);
    // Task 4 #1: 大殿中央无头神像（留在地面残殿上，转阶段升空后随废墟沉于下方）+ 殿前青石积水 + 落水放射电弧
    this.headlessStatue = buildTempleHeadlessStatue();
    this.nearDynamicGroup.add(this.headlessStatue);
    if (mountShiLeiWatcher) this.bossIntro.mountPerchWatcher(this.nearDynamicGroup);
    this.rainPuddle = buildTempleRainPuddle();
    this.group.add(this.rainPuddle.group, this.bossIntro.waterArcs.group);
    // Stage-edge cloud-sea mist dissolve: soft feathered translucent mist wisps hugging the terrace edge & lower rock pillar
    // during Hold & Phase 2 so the brick stage merges organically into the moonlit cloud sea!
    this.stageEdgeMist.name = 'templeStageEdgeMist';
    this.stageEdgeMist.visible = false;
    this.stageEdgeMistTex = buildStageEdgeMistTexture();
    {
      // Horizontal/gently sloped mist collars hugging the stone terrace edge (ZERO vertical walls blocking Hero or sky!)
      const mistSpecs: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [
        // [x, y, z, w, h, rotX, op]
        [-11.0, -0.75, PLAY.z0 - 1.6, 20, 7.5, -Math.PI * 0.46, 0.24],
        [  0.0, -0.85, PLAY.z0 - 2.0, 22, 8.2, -Math.PI * 0.46, 0.22],
        [ 11.5, -0.75, PLAY.z0 - 1.6, 20, 7.5, -Math.PI * 0.46, 0.24],
        [PLAY.x0 - 2.0, -0.85, -5.0, 8.0, 18.0, -Math.PI * 0.48, 0.22],
        [PLAY.x0 - 1.9, -0.80,  6.0, 7.5, 16.0, -Math.PI * 0.48, 0.20],
        [PLAY.x1 + 2.0, -0.85, -5.0, 8.0, 18.0, -Math.PI * 0.48, 0.22],
        [PLAY.x1 + 1.9, -0.80,  6.0, 7.5, 16.0, -Math.PI * 0.48, 0.20],
        // Lower pillar skirt collar mist
        [  0.0, -5.5, PLAY.z0 - 4.8, 42, 16.0, -Math.PI * 0.44, 0.30],
      ];
      for (let i = 0; i < mistSpecs.length; i++) {
        const [x, y, z, w, h, rx, op] = mistSpecs[i];
        const m = new THREE.Mesh(
          new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({
            map: this.stageEdgeMistTex,
            color: new THREE.Color(0x6882a8),
            transparent: true,
            opacity: op,
            depthWrite: false,
            side: THREE.DoubleSide,
            fog: false,
            toneMapped: true,
          }),
        );
        m.position.set(x, y, z);
        m.rotation.x = rx;
        m.frustumCulled = false;
        m.renderOrder = 3;
        this.stageEdgeMist.add(m);
        this.stageEdgeMistPanels.push({ mesh: m, baseX: x, baseZ: z, phase: i * 1.17, baseOp: op });
      }
    }
    // Subtle hazy atmospheric distant rain curtains hanging beneath distant Phase-1 storm clouds (NOT discrete lines!)
    this.distantRainVeil.name = 'templeDistantRainVeil';
    this.distantRainVeilTex = buildDistantRainVeilTexture();
    {
      const rainSpecs: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
        [-48, 8.5, -78, 56, 32, 0.22],
        [  8, 9.5, -96, 68, 36, 0.20],
        [ 56, 8.0, -72, 54, 30, 0.22],
      ];
      for (const [x, y, z, w, h, op] of rainSpecs) {
        const mat = new THREE.MeshBasicMaterial({
          map: this.distantRainVeilTex,
          color: new THREE.Color(0x463a2e),
          transparent: true,
          opacity: op,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
          toneMapped: true,
        });
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
        m.position.set(x, y, z);
        m.rotation.z = -0.14;
        m.frustumCulled = false;
        m.renderOrder = -1;
        this.distantRainVeil.add(m);
        this.distantRainVeilMats.push(mat);
      }
    }
    // Hero Hold foreground cloud wisps: TWO big, genuinely soft, feathery dark-indigo out-of-focus cloud wisps
    // registered in POST_DOF_EMISSIVES so they composite cleanly IN FRONT of the volumetric cloud sea in the corners
    // ONLY when CineLens is active (zero blocky stair steps, zero visibility when CineLens is off!)
    this.holdFgClouds.name = 'holdFgClouds';
    this.holdFgClouds.visible = false;
    this.holdFgCloudTex = buildSoftFgCloudTexture();
    {
      const mkFgWisp = (w: number, h: number, x: number, y: number, z: number, rz: number, opacity: number) => {
        const m = new THREE.Mesh(
          new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({
            map: this.holdFgCloudTex,
            color: new THREE.Color(0x28244e),
            transparent: true,
            opacity,
            depthWrite: false,
            depthTest: false,
            fog: false,
            toneMapped: true,
          }),
        );
        m.position.set(x, y, z);
        m.rotation.z = rz;
        m.frustumCulled = false;
        m.renderOrder = 19;
        registerPostDofLayer(m);
        this.holdFgCloudMeshes.push(m);
        return m;
      };
      // Wisp 1 (Lower-Left foreground corner, d ~= 34m): big soft wispy dark-indigo cloud puff framing the lower-left corner!
      this.holdFgClouds.add(mkFgWisp(26, 15, 13.6, 3.6, 196.2, 0.14, 0.86));
      this.holdFgClouds.add(mkFgWisp(19, 12, 17.8, 2.0, 196.5, -0.08, 0.72));
      // Wisp 2 (Upper-Right foreground corner, d ~= 35m): soft hazy cloud tassel tucked cleanly in the upper-right corner!
      this.holdFgClouds.add(mkFgWisp(24, 13, 42.0, 17.8, 194.8, -0.20, 0.78));
    }

    // Hero Hold staff-tip lightning cold-violet-white glow halo (Post-DOF additive soft glow around the bolt column + staff impact!)
    this.holdBoltHaloTex = buildLightningGlowTexture();
    const mkHaloPlane = (w: number, h: number, name: string) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({
          map: this.holdBoltHaloTex,
          color: new THREE.Color(0.76, 0.68, 2.55),
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: false,
          fog: false,
          toneMapped: false,
        }),
      );
      m.name = name;
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 16;
      registerPostDofLayer(m);
      return m;
    };
    this.holdBoltHaloCol = mkHaloPlane(30, 62, 'holdBoltHaloCol');
    this.holdBoltHaloTip = mkHaloPlane(34, 24, 'holdBoltHaloTip');
    // Subtle cold-violet-white lightning-facing face bounce on the upper-left rock pillar & terrace rim during Hero Hold strike!
    this.holdPillarBoltLit = new VoxelBoxBatch(28, {
      name: 'holdPillarBoltLit',
      emissive: true,
      shade: false,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      toneMapped: false,
      renderOrder: 13,
    });
    (this.holdPillarBoltLit.mesh.material as THREE.MeshBasicMaterial).blending = THREE.AdditiveBlending;
    {
      const x0 = PLAY.x0 - 0.72, x1 = PLAY.x1 + 0.72, z0 = PLAY.z0 - 0.58, z1 = PLAY.z1 + 0.90;
      // Terrace top coping & northwest/north parapet catching direct cold lightning bounce
      this.holdPillarBoltLit.pushBounds(x0, -0.05, z0, x1, 0.25, z1, 0x8a88e0, 0xb8b8ff);
      // Upper-left & south-west rock pillar ledges/faces turned toward the upper-left lightning column!
      this.holdPillarBoltLit.pushBounds(x0 - 0.18, -3.8, z0, 4.5, -0.05, z1 + 0.16, 0x7674cc, 0xa8a6f8);
      this.holdPillarBoltLit.pushBounds(x0 - 0.85, -10.5, -2.0, 2.0, -3.8, z1 + 0.45, 0x6260b8, 0x908ee8);
      this.holdPillarBoltLit.pushBounds(x0 + 1.5, -18.5, -2.0, 1.5, -10.5, z1 - 1.2, 0x504ea0, 0x7a78d4);
      this.holdPillarBoltLit.pushBounds(x0 + 2.4, -31.0, -2.0, 2.2, -24.0, z1 - 2.6, 0x4c4a98, 0x7472cc);
      this.holdPillarBoltLit.commit();
      this.holdPillarBoltLit.mesh.visible = false;
    }

    // Visual-only flung Yellow Turban grunts sliding off the terrace edge during Liftoff (zero impact on real foes!)
    const flingSpecs: ReadonlyArray<readonly [number, THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [
      [2.68, V3(12.6, 0.1, 10.8),  V3( 4.8, 3.8, 5.2), V3(3.4, 2.2, -4.6)],
      [3.32, V3(-11.8, 0.1, 11.2), V3(-5.2, 3.2, 4.6), V3(2.8, -3.1, 5.2)],
    ];
    for (const [relT, startPos, vel, rotVel] of flingSpecs) {
      const m = buildFlungGruntVox();
      m.position.copy(startPos);
      this.group.add(m);
      this.flungGrunts.push({ mesh: m, releaseT: relT, launched: false, startPos, vel: vel.clone(), rotVel });
    }

    this.group.add(this.holdBoltHaloCol, this.holdBoltHaloTip, this.holdPillarBoltLit.mesh);

    // Soft rushing storm cloud wisps (near large blurred flanking lens + far small dense behind Hero) for 5.20..7.90s ascent speed cue!
    this.rushCloudGroup.name = 'templeRushCloudWisps';
    this.rushCloudGroup.visible = false;
    {
      const nearSpecs: ReadonlyArray<readonly [-1 | 1, number, number, number, number, number]> = [
        // [side, phase, speed, lateralM, depthM, scale]
        [-1, 0.05, 16.5, 2.45, 2.45, 3.4],
        [ 1, 0.28, 18.0, 2.65, 2.60, 3.6],
        [-1, 0.52, 17.2, 2.05, 2.95, 3.1],
        [ 1, 0.74, 19.0, 2.25, 2.75, 3.4],
        [-1, 0.90, 15.5, 2.95, 2.30, 3.9],
        [ 1, 0.14, 17.5, 2.90, 2.50, 3.7],
        // 28j: 柔和穿云薄云带（半透明擦过镜头上下两侧，清楚呈现“云从上方压来、擦镜落到下面”，绝不白屏遮死！）
        [-1, 0.18, 13.5, 1.15, 3.60, 3.2],
        [ 1, 0.62, 14.2, 1.25, 3.80, 3.4],
        [-1, 0.40, 12.8, 0.65, 4.40, 3.6],
        [ 1, 0.82, 13.2, 0.75, 4.20, 3.5],
      ];
      for (let i = 0; i < nearSpecs.length; i++) {
        const [side, phase, speed, lateral, depth, sc] = nearSpecs[i];
        const isVeil = i >= 6;
        const m = new THREE.Mesh(
          new THREE.PlaneGeometry(isVeil ? sc * 2.15 : sc * 1.75, isVeil ? sc * 0.92 : sc * 1.05),
          new THREE.MeshBasicMaterial({
            map: this.holdFgCloudTex,
            color: new THREE.Color(isVeil ? 0x60748e : 0x52657d),
            transparent: true,
            opacity: isVeil ? 0.34 : 0.48,
            depthWrite: false,
            fog: false,
            toneMapped: true,
          }),
        );
        m.frustumCulled = false;
        m.renderOrder = 15;
        this.rushCloudGroup.add(m);
        this.rushCloudWisps.push({ mesh: m, tier: 'near', side, phase, speed, lateral, depth, baseOp: isVeil ? 0.36 : 0.50 });
      }
      const farSpecs: ReadonlyArray<readonly [-1 | 1, number, number, number, number, number]> = [
        [-1, 0.00, 12.5, 3.8, 9.5, 2.4],
        [ 1, 0.12, 13.8, 4.2, 10.5, 2.6],
        [-1, 0.24, 11.4, 1.4, 12.0, 2.0],
        [ 1, 0.36, 14.2, 1.8, 11.2, 2.2],
        [-1, 0.48, 13.0, 5.5, 13.5, 2.8],
        [ 1, 0.60, 12.2, 5.2, 12.8, 2.7],
        [-1, 0.72, 15.0, 2.6, 8.8, 1.9],
        [ 1, 0.84, 13.4, 3.1, 9.2, 2.1],
        [-1, 0.94, 11.8, 0.5, 14.5, 2.5],
        [ 1, 0.42, 14.6, 6.4, 14.0, 3.0],
      ];
      for (let i = 0; i < farSpecs.length; i++) {
        const [side, phase, speed, lateral, depth, sc] = farSpecs[i];
        const m = new THREE.Mesh(
          new THREE.PlaneGeometry(sc * 1.75, sc * 0.80),
          new THREE.MeshBasicMaterial({
            map: this.holdFgCloudTex,
            color: new THREE.Color(0x52647c),
            transparent: true,
            opacity: 0.44,
            depthWrite: false,
            fog: false,
            toneMapped: true,
          }),
        );
        m.frustumCulled = false;
        m.renderOrder = 12;
        this.rushCloudGroup.add(m);
        this.rushCloudWisps.push({ mesh: m, tier: 'far', side, phase, speed, lateral, depth, baseOp: 0.44 });
      }
    }
    this.group.add(this.rushCloudGroup);

    // Additive soft electric reflection pools on the wet stone flagstones (3 pools: primary + twin Beat 3 ground strikes!)
    this.groundReflectGroup.name = 'templeGroundLightningReflect';
    this.groundReflectGroup.visible = false;
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(1.0, 1.0),
        new THREE.MeshBasicMaterial({
          map: this.holdBoltHaloTex,
          color: new THREE.Color(0.68, 1.18, 2.15),
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
          toneMapped: false,
        }),
      );
      m.rotation.x = -Math.PI * 0.5;
      m.position.y = 0.045;
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 11;
      this.groundReflectGroup.add(m);
      this.groundReflectPools.push(m);
    }
    this.group.add(this.groundReflectGroup);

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
    this.p1ColSolids.push(host.solids.add({
      kind: 'cover', shape: 'box',
      x: TEMPLE_STATUE_POS[0], z: TEMPLE_STATUE_POS[2], hx: 1.9, hz: 1.25, maxY: 4.0, baseY: 0, slam: true,
    }));
    for (const cz of [-9.2, -5.6, -2.4, 3.4]) {
      this.p1ColSolids.push(host.solids.add({ kind: 'cover', shape: 'box', x: -13.6, z: cz, hx: 0.36, hz: 0.36, maxY: 3.0, baseY: 0, slam: true }));
      this.p1ColSolids.push(host.solids.add({ kind: 'cover', shape: 'box', x:  13.6, z: cz, hx: 0.36, hz: 0.36, maxY: 3.0, baseY: 0, slam: true }));
    }
    this.bellSolid = host.solids.add({
      kind: 'cover', shape: 'box',
      x: TEMPLE_BELL_POS[0], z: TEMPLE_BELL_POS[1], hx: 1.65, hz: 1.15, maxY: 3.4, baseY: 0, slam: true,
    });
    // 28c: 一阶段庭院里同步立着双汉阙铜顶与四座石灯的真实碰撞（与二阶段 P2_TEMPLE_CLIFF_LAYOUT.solids 一一对应）
    for (const [qx, qz] of TEMPLE_QUE_POS) {
      this.sharedPropSolids.push(host.solids.add({
        kind: 'cover', shape: 'box', x: qx, z: qz, hx: 1.0, hz: 1.0, maxY: 3.8, baseY: 0, slam: true,
      }));
    }
    for (const [lx, lz] of TEMPLE_LANTERN_POS) {
      this.sharedPropSolids.push(host.solids.add({
        kind: 'cover', shape: 'box', x: lx, z: lz, hx: 0.42, hz: 0.42, maxY: 1.9, baseY: 0, slam: true,
      }));
    }
    host.refreshNav();

    if (playIntro) {
      this.introActive = true;
      this.introT = 0;
    }

    // Pre-decode temple setpiece SFX & Shi Lei's 2 voice shouts in the background upon entering this boss room
    audio.warmPrefix('ub_sp_');
    warmVoiceFile('chulei/sp_temple_cangtian.mp3');
    warmVoiceFile('chulei/sp_temple_huangtian.mp3');
    // 28g: Async-prewarm hidden TempleSetpiece shaders (woodFire, pitSmoke, rubble, stageEdgeMist, t2Runner, etc.)
    // via KHR_parallel_shader_compile so turning them visible mid-fight / at shift never stalls the main thread.
    void prewarmSubtree(this.group);
  }

  /** Returns true once whenever the setpiece switches camera angles so show.ts performs an instant cinematic cut (zero wall clipping!). */
  consumeCameraCut(): boolean {
    if (!this.pendingCameraCut) return false;
    this.pendingCameraCut = false;
    return true;
  }

  /** Spawn layered recognizable architectural & earth debris along the North, West & East rims so slabs slide off & tumble past the near cameras! */
  private spawnClingingDebris() {
    if (this.clingSpawned) return;
    this.clingSpawned = true;
    const x0 = PLAY.x0 - 0.6, x1 = PLAY.x1 + 0.6;
    const z0 = PLAY.z0 - 0.5, z1 = PLAY.z1 + 0.8;
    const specs: ReadonlyArray<readonly ['roof' | 'beam' | 'wall' | 'eave' | 'rock', number, number, number, number, number, number]> = [
      // North rim (directly behind Hero during Beat 1 front-3/4 shot & Beat 3/4!):
      ['roof', -8.5, -0.8, z0 - 1.2, -0.15, -1.0, 2.65],
      ['beam', -2.8, -1.0, z0 - 1.3,  0.10, -1.0, 2.95],
      ['wall',  3.4, -0.9, z0 - 1.2,  0.15, -1.0, 3.25],
      ['eave',  8.6, -1.1, z0 - 1.3,  0.20, -1.0, 3.60],
      ['rock', -5.4, -1.4, z0 - 1.1, -0.10, -1.0, 3.95],
      ['roof',  1.2, -1.2, z0 - 1.3,  0.05, -1.0, 4.40],
      // East cliff rim (right beside the downward rim-glance camera in Segment 4: 4.20..5.20s!):
      ['roof', x1 + 1.2, -0.8,  2.5,  1.0,  0.1, 4.18],
      ['beam', x1 + 1.3, -1.4, -2.2,  1.0, -0.1, 4.28],
      ['wall', x1 + 1.2, -2.0, -6.5,  1.0, -0.2, 4.42],
      ['rock', x1 + 1.4, -1.2,  6.2,  1.0,  0.2, 4.55],
      ['eave', x1 + 1.3, -2.6, -9.8,  1.0, -0.2, 4.70],
      ['rock', x1 + 1.4, -3.4,  0.4,  1.0,  0.0, 4.95],
      // West cliff rim (behind the oncoming sweeping beam in Beat 2: 5.20..6.40s!):
      ['eave', x0 - 1.2, -0.9,  3.2, -1.0,  0.1, 3.10],
      ['roof', x0 - 1.3, -1.1, -1.8, -1.0, -0.1, 5.18],
      ['beam', x0 - 1.2, -1.3,  1.2, -1.0,  0.0, 5.42],
      ['wall', x0 - 1.3, -1.6, -4.6, -1.0, -0.1, 5.75],
      // South rim accents (visible in Segment 8 near-rim Hero Hold):
      ['rock', -6.2, -1.2, z1 + 1.3, -0.1, 1.0, 3.45],
      ['roof',  5.8, -1.4, z1 + 1.4,  0.2, 1.0, 4.10],
    ];
    for (let i = 0; i < specs.length; i++) {
      const [kind, sx, sy, sz, ox, oz, relT] = specs[i];
      const mesh = buildClingSlab(kind, i + 11, 0.92);
      mesh.position.set(sx, sy, sz);
      this.clingGroup.add(mesh);
      this.clingSlabs.push({
        mesh,
        releaseT: relT,
        released: false,
        vel: V3(ox * (2.6 + (i % 3) * 0.7), -2.2, oz * (2.6 + (i % 3) * 0.7)),
        rotVel: V3((oz !== 0 ? oz : 0.4) * 1.1, (i & 1 ? 1 : -1) * 0.75, (ox !== 0 ? -ox : 0.4) * 1.2),
        outDir: V3(ox, 0, oz),
      });
    }
  }

  private clearClingingDebris() {
    for (const s of this.clingSlabs) this.disposeObj(s.mesh);
    this.clingSlabs = [];
    this.clingSpawned = false;
  }

  /** Apply 3-tier vertical parallax displacement to all external world layers (arena stays fixed at y = 0!). */
  private applyRiseOffset(
    dist: number,
    cloudLiftExtra = 0,
    cloudModeOverride?: CloudMode,
    cloudYOverride?: number,
    midYOverride?: number,
  ) {
    this.riseDist = dist;
    const yNear = -dist;
    const yMid  = midYOverride ?? (-dist * 0.90);
    const yFar  = -dist * 0.52;

    this.nearDynamicGroup.position.y = yNear;
    if (this.vistaNear) this.vistaNear.position.y = yNear;

    this.midDynamicGroup.position.y = yMid;
    if (this.vistaMid) this.vistaMid.position.y = yMid;

    if (this.vistaFar) this.vistaFar.position.y = yFar;
    if (this.farHorizonObjs.length === 0) {
      this.host.root.traverse(o => {
        if (o.name && (o.name.startsWith('farHorizon') || o.name === 'farVoxelSmoke')) {
          this.farHorizonObjs.push(o);
        }
      });
    }
    // Always hide generic farHorizon_hj in hj_boss_temple — LivingFireSea + templeVistaMid/Far own the entire 560m valley!
    for (const fh of this.farHorizonObjs) {
      fh.visible = false;
    }

    const mode: CloudMode = cloudModeOverride ?? (dist > 195 && cloudLiftExtra < 10 ? 'p2' : 'p1');
    this.clouds.setMode(mode);
    const useVol = this.volClouds.isVolumetricActive();
    this.clouds.group.visible = false;
    this.skyCards.group.visible = !this.cloudsForcedOff && !this.descended;
    this.skyCards.setLowFallback(!useVol && !this.cloudsForcedOff, mode !== 'p1', mode === 'p2');

    let effCloudY: number;
    if (cloudYOverride != null) {
      effCloudY = cloudYOverride + cloudLiftExtra;
    } else {
      const cloudProgress = clamp01(dist / RISE_TARGET);
      effCloudY = CLOUD_START_Y + (CLOUD_TOP_SETTLE_Y - CLOUD_START_Y) * Math.pow(cloudProgress, 0.92) + cloudLiftExtra;
    }
    this.clouds.group.position.y = effCloudY;

    // Sync VolumetricCloudSystem to exact same vertical parallax & mode!
    const vc = this.volClouds.cfg;
    vc.cloudY = effCloudY;
    vc.mode = mode === 'p2' ? 2 : mode === 'hold' ? 1 : 0;
    vc.fireSeaY = TEMPLE_VALLEY_Y + yMid;
    vc.driftSpeed = mode === 'p2' ? 2.4 : mode === 'hold' ? 1.4 : 1.8;

    this.pillarSkirt.visible = dist > 0.15;
  }

  private hallLandFxDone = false;
  private cloisterLandFxDone = false;
  private hallColumnsCollapsed = false;
  private cloisterColumnsCollapsed = false;

  /** Sync 28i continuous 4-beat collapse/fissure/rise/cloud-punch visuals with TempleT2Runner! */
  private syncT2Rise(s: TempleRiseSyncState) {
    // 1) Perimeter lightning trace racing around the stone platform square (legacy opt-in)
    if (s.perimeterTrace && !this.perimeterTraced) {
      this.perimeterTraced = true;
      const x0 = -6.2, x1 = 6.2, z0 = -6.2, z1 = 5.4;
      this.lightning.spawnPerimeterTrace([[0, z0], [x0, z0], [x0, z1], [0, z1]], { y: 0.09, stepMs: 22, holdS: 1.45, thick: 0.14 });
      this.lightning.spawnPerimeterTrace([[0, z0], [x1, z0], [x1, z1], [0, z1]], { y: 0.09, stepMs: 22, holdS: 1.45, thick: 0.14 });
    }

    // 2) 28i/28j: 确定性先慢后快大殿劈裂 (Beat ①) 与回廊歪倒塌落 (Beat ②)，最终姿态与降落残局 100% 严格一致！
    const hideGroundLayers = s.hideGround ?? (s.cloudMode === 'p2' || s.riseDist >= 106);
    if (s.hallSplit && hideGroundLayers) {
      this.shiftCollapseFx.group.visible = false;
      this.ensureGroundRuinsSettled(false);
    } else if (s.hallCollapseT !== undefined) {
      if (s.hallSplit && this.p1Static) {
        this.activateDynamicPieces();
      }
      if (!this.p1Static) {
        this.hallDropped = s.hallCollapseT > 0;
        const hU = clamp01(s.hallCollapseT);
        // 大殿两半从屋脊正中裂开先慢后快往外倒（若角色正站在大殿檐下则自动向北侧外掀让开角色 0.6m 圆柱！）
        applyDeterministicTopple(this.roofL, this.resolvedRoofLSpec, hU, 2.35, 2.65, this.roofLXzPower);
        applyDeterministicTopple(this.roofR, this.resolvedRoofRSpec, hU, 2.35, 2.65, this.roofRXzPower);
        const wU = clamp01((hU - 0.18) / 0.82);
        applyDeterministicTopple(this.wingW, RUIN_POSES.wingW, wU, 2.1, 2.4);
        applyDeterministicTopple(this.wingE, RUIN_POSES.wingE, wU, 2.1, 2.4);

        if (!this.hallColumnsCollapsed && hU >= 0.22) {
          this.hallColumnsCollapsed = true;
          // 28k: 隐藏原无碰撞直立柱并由 TempleShiftCollapseFx 的真碰撞柱段与折断梁接管，杜绝无碰撞柱块穿模
          for (let i = 0; i < this.hallPieces.length; i++) {
            const p = this.hallPieces[i];
            if (p.state === 'idle') p.g.visible = false;
          }
          fxChips(V3(0, 6.0, -14.2), [HC.tile, HC.tileD, HC.char, HC.wood], 16, { speed: 6.2, up: 3.4, size: 0.14 });
          fxSmoke(V3(0, 3.6, -13.8), 0x766c5e, 10, { r: 3.2, spd: 2.4, up: 1.4, s: 0.85, life: 1.15 });
        }
        if (!this.hallLandFxDone && hU >= 0.94) {
          this.hallLandFxDone = true;
          for (const [lx, lz] of [[-4.4, -14.2], [4.4, -14.2]] as const) {
            fxSmoke(V3(lx, 0.65, lz), 0x766c5e, 12, { r: 2.8, spd: 2.6, up: 1.6, s: 0.92, life: 1.25 });
            fxChips(V3(lx, 0.85, lz), [HC.tile, HC.tileD, HC.char, HC.stone], 14, { speed: 5.2, up: 3.6, size: 0.13 });
          }
          cue('wallSlam', 0.86);
        }

        // Beat ② 两侧回廊沿檩条分段往外侧翻落（绝不向内穿进石灯/石碑/人物）
        const cU = clamp01(s.cloisterCollapseT ?? 0);
        this.cloistersDropped = cU > 0;
        if (this.cloisterRoofs.length >= 4) {
          const cN = clamp01(cU / 0.86);
          const cS = clamp01((cU - 0.14) / 0.86);
          applyDeterministicTopple(this.cloisterRoofs[0], RUIN_POSES.cloisters[0], cN, 2.2, 2.5, 0.55);
          applyDeterministicTopple(this.cloisterRoofs[1], RUIN_POSES.cloisters[1], cS, 2.2, 2.5, 0.55);
          applyDeterministicTopple(this.cloisterRoofs[2], RUIN_POSES.cloisters[2], cN, 2.2, 2.5, 0.55);
          applyDeterministicTopple(this.cloisterRoofs[3], RUIN_POSES.cloisters[3], cS, 2.2, 2.5, 0.55);
        }
        if (!this.cloisterColumnsCollapsed && cU >= 0.08) {
          this.cloisterColumnsCollapsed = true;
          // 28k: 隐藏原回廊红柱，改由带真实碰撞与角色避让的折断柱段接管，彻底消除穿模！
          for (let i = 0; i < this.cloisterPiecesW.length; i++) {
            const pw = this.cloisterPiecesW[i];
            if (pw.state === 'idle') pw.g.visible = false;
          }
          for (let i = 0; i < this.cloisterPiecesE.length; i++) {
            const pe = this.cloisterPiecesE[i];
            if (pe.state === 'idle') pe.g.visible = false;
          }
        }
        if (!this.cloisterLandFxDone && cU >= 0.92) {
          this.cloisterLandFxDone = true;
          for (const [cx, cz] of [[-15.1, -5.8], [15.1, -5.8]] as const) {
            fxSmoke(V3(cx, 0.6, cz), 0x72695c, 10, { r: 2.4, spd: 2.2, up: 1.4, s: 0.82, life: 1.1 });
            fxChips(V3(cx, 0.7, cz), [HC.tile, HC.woodD, HC.char], 12, { speed: 4.6, up: 3.0, size: 0.12 });
          }
        }
      }
      // 28k: 收集大殿/回廊断裂分段的实时包围盒传入穿模审计器
      const archAuditBoxes: DebrisAuditBox[] = [];
      if (!this.p1Static && !hideGroundLayers) {
        this.nearDynamicGroup.updateMatrixWorld(true);
        const addFractureAudit = (root: THREE.Object3D | null) => {
          if (!root || !root.visible) return;
          const parts = root.userData.fractureParts as FractureSubPart[] | undefined;
          if (!parts) return;
          for (const fp of parts) {
            const c = V3(fp.centerOff[0], fp.centerOff[1], fp.centerOff[2]).applyMatrix4(fp.obj.matrixWorld);
            archAuditBoxes.push({
              name: fp.obj.name || root.name,
              minX: c.x - fp.halfExt[0], maxX: c.x + fp.halfExt[0],
              minY: c.y - fp.halfExt[1], maxY: c.y + fp.halfExt[1],
              minZ: c.z - fp.halfExt[2], maxZ: c.z + fp.halfExt[2],
              checkGround: true,
              checkDebrisPair: false,
            });
          }
        };
        if (s.hallCollapseT > 0.05) {
          addFractureAudit(this.roofL);
          addFractureAudit(this.roofR);
        }
        if ((s.cloisterCollapseT ?? 0) > 0.05) {
          for (const cr of this.cloisterRoofs) addFractureAudit(cr);
        }
      }
      // 28k: 步进真碰撞屋瓦滑落/断梁/柱段 + 跑圈黑地裂 + 每帧穿模审计
      this.shiftCollapseFx.update(
        s.shiftT,
        s.crackProgress ?? 0,
        s.riseDist,
        s.dt > 0.002,
        hideGroundLayers,
        this.host.heroPos(),
        this.host.bossPos(),
        archAuditBoxes,
      );
    } else {
      if (s.hallSplit && this.p1Static) {
        this.activateDynamicPieces();
      }
      if (s.hallSplit && !this.hallDropped) {
        this.dropMainHall();
      }
      if (s.hallSplit && !this.cloistersDropped && s.shiftT >= 0.55) {
        this.dropCloisters();
      }
    }
    if (this.clingSlabs.length) {
      this.clearClingingDebris();
    }
    this.fractureRim.visible = s.fractureRimOn;
    this.pillarCrater.visible = s.shiftT >= 2.2;
    this.pillarCrater.position.y = rimOffset(s.shiftT);

    // 28i/28j: 大殿劈倒后在倒塌木头上燃起簇状木火，平滑渐亮照亮废墟地面与拱出的岩柱底侧
    const showWoodFire = !!s.woodFireOn && !hideGroundLayers;
    this.woodFireBatch.mesh.visible = showWoodFire;
    if (showWoodFire) {
      this.rebuildWoodFireClusters(this.blazeT, s.shiftT);
      // 28m: 地面木火点光随离地高度快速衰减，只照亮废墟木火本身，绝不把抬升后的院子石灯/地砖染红
      const wfAtten = 1.0 / (1.0 + Math.pow(Math.max(0, s.riseDist - 1.0) / 3.0, 2.0));
      const fireFill = 2.0 * wfAtten;
      this.woodFireLightW.position.y = 1.6;
      this.woodFireLightE.position.y = 1.6;
      this.woodFireLightW.intensity = fireFill;
      this.woodFireLightE.intensity = fireFill;
    } else {
      this.woodFireLightW.intensity = 0;
      this.woodFireLightE.intensity = 0;
    }

    // 28i/28j: 连续平滑光照混色 + Beat ① 雷闪照亮整庙（0 着色器重编、暗部不死黑、相邻帧亮度/色相不跳变）
    if (s.moodKeyA && s.moodKeyB && s.moodBlendK !== undefined) {
      this.applyShiftBlendedMood(s.moodKeyA, s.moodKeyB, s.moodBlendK, s.lightningFlashAmp ?? 0, s.fogDensityBoost ?? 0);
    }

    // Step tumbling roof/cloister chunks + flung Yellow Turban grunts during liftoff & wildfire climb!
    for (const fc of this.fallChunks) {
      if (fc.done) continue;
      fc.vel.y -= 22.0 * s.dt;
      fc.obj.position.addScaledVector(fc.vel, s.dt);
      fc.obj.rotation.x += fc.rotVel.x * s.dt;
      fc.obj.rotation.y += fc.rotVel.y * s.dt;
      fc.obj.rotation.z += fc.rotVel.z * s.dt;
      if (fc.obj.position.y <= fc.floorY) {
        fc.done = true;
        fc.obj.position.y = fc.floorY;
        const p = fc.obj.position.clone().setY(0.35 + this.nearDynamicGroup.position.y);
        if (s.riseDist < 8.0) {
          fxSmoke(p, 0x766c5e, 8, { r: 2.0, spd: 2.2, up: 1.1, s: 0.68, life: 0.85 });
          fxChips(p, [HC.tile, HC.char, HC.stone], 8, { speed: 4.5, up: 3.0, size: 0.12 });
        }
      }
    }
    for (const fg of this.flungGrunts) {
      if (!fg.launched && s.shiftT >= fg.releaseT && s.shiftT < 7.0) {
        fg.launched = true;
        fg.mesh.visible = true;
        fg.mesh.position.copy(fg.startPos);
        fg.vel.set(fg.startPos.x > 0 ? 4.8 : -5.2, 3.8, 5.2);
      }
      if (fg.launched && fg.mesh.visible) {
        fg.vel.y -= 22.0 * s.dt;
        fg.mesh.position.addScaledVector(fg.vel, s.dt);
        fg.mesh.rotation.x += fg.rotVel.x * s.dt;
        fg.mesh.rotation.y += fg.rotVel.y * s.dt;
        fg.mesh.rotation.z += fg.rotVel.z * s.dt;
        if (fg.mesh.position.y < -65 || s.shiftT >= 7.0) fg.mesh.visible = false;
      }
    }
    if (s.stokeCrater && !this.craterStoked) {
      this.craterStoked = true;
      this.fireSea.stokeCraterFire();
    }

    // 3) 1:1 true-altitude vertical sink for world below (burning hall, walls, wheatfields, villages & river at -riseDist!)
    this.applyRiseOffset(s.riseDist, 0, s.cloudMode, s.cloudY, s.midYOverride ?? -s.riseDist);
    // 28c: 升空前期保持地面残殿与麦田火海真实下沉可见，穿过云层后 (riseDist >= 82 或进入云顶二阶段) 才由云海自然遮没
    this.midDynamicGroup.visible = !hideGroundLayers;
    this.nearDynamicGroup.visible = !hideGroundLayers;
    if (hideGroundLayers) {
      this.rubbleGroup.visible = false;
      this.setGroundBlockPiecesVisible(false);
    } else if (s.riseDist > 0.15) {
      // 尚未倒完的廊柱同步随地面一起下沉，避免在庭院升起时停在半空
      const dy = this.nearDynamicGroup.position.y;
      for (const p of this.hallPieces) if (p.state === 'idle') p.g.position.y = 0.70 + dy;
      for (const p of this.cloisterPiecesW) if (p.state === 'idle') p.g.position.y = dy;
      for (const p of this.cloisterPiecesE) if (p.state === 'idle') p.g.position.y = dy;
    }
    if (this.vistaNear) this.vistaNear.visible = !hideGroundLayers;
    if (this.vistaMid) this.vistaMid.visible = !hideGroundLayers;
    if (this.vistaFar) this.vistaFar.visible = !hideGroundLayers;
    if (this.play) {
      this.play.setBellVisible(true);
      this.play.courtyardPropsGroup.visible = true;
      const lanternI = s.lanternIntensity ?? (s.cloudMode === 'p2' ? 1.0 : s.shiftT >= 1.35 ? 0.55 : 0.72);
      this.play.setLanternIntensity(lanternI);
    }
    // Keep zone4CliffAltar's own rock cliff skirt active during the entire rise (hide legacy pillarSkirt to avoid overlapping skirts!)
    this.pillarSkirt.visible = false;
    const vc = this.volClouds.cfg;
    vc.punchAmt = s.punchAmt;
    vc.breakout = s.breakout;
    vc.skyMood = s.skyMood;
    vc.stars = s.stars;
    vc.fireGlow = s.fireGlow;
    vc.duskRim = s.duskRim;
    vc.moonVis = 0;
    vc.opacity = this.cloudsForcedOff ? 0 : (s.cloudOpacity ?? 1.0);

    this.blazeT += s.dt;
    this.fireSea.update(s.dt, worldCamera.position, this.smokeSpecs);
    // Hide blocky voxel smoke stacks during height shots (4.2s+): smooth soft atmospheric haze & volumetric smoke take over!
    const hideBlockSmoke = s.shiftT >= 4.20;
    this.fieldSmoke.mesh.visible = !hideBlockSmoke;
    this.hallSmoke.mesh.visible = !hideBlockSmoke;
    if (!hideBlockSmoke) {
      this.fieldSmoke.update(s.dt);
      this.hallSmoke.update(s.dt);
    }
    // 28l: 转阶段禁用发光面片 hallFireGlows，全靠真实 3D 体素簇火 woodFireBatch + LivingFireSea + 真实点光表现下方火海！
    for (const hf of this.hallFireGlows) {
      hf.mesh.visible = false;
    }
    this.burnWood.update(s.dt);
    // 28m: 大殿火点光随下沉地面一起下移并按高度衰减，绝不悬停在升起的院子北沿把石灯染红
    this.fireLight.light.position.y = 2.4 - s.riseDist;
    const flAtten = hideGroundLayers ? 0 : (1.0 / (1.0 + Math.pow(Math.max(0, s.riseDist - 1.0) / 3.5, 2.0))) * (1.0 - smooth((s.riseDist - 12.0) / 4.0));
    this.fireLight.setBaseIntensity(2.4 * flAtten);
    this.fireLight.update(s.dt);
    this.sparkAcc += s.dt;
    if (this.sparkAcc >= 0.08) {
      this.sparkAcc = 0;
      const pt = this.fireSea.sampleBurningPoint();
      if (pt) {
        this.fieldSparks.emit(V3(pt[0], TEMPLE_VALLEY_Y + 0.9, pt[1]), { count: 2, spread: 2.8, size: 0.11, life: 2.6, vy0: 2.2 });
      }
    }
    this.fieldSparks.update(s.dt);

    // 4) Sync valley atmospheric perspective (cool smoky blue-grey air between floating platform & distant valley -> visibly hazier & bluer at 8.4s than 5.4s!)
    const sm = vc.skyMood;
    const p1W = clamp01(1.0 - sm);
    const clW = 1.0 - Math.min(1.0, Math.abs(sm - 1.0));
    const topW = clamp01(sm - 1.0);
    const altCool = smooth((s.riseDist - 12.0) / 54.0);
    const hR = (0.024 + 0.032 * altCool) * p1W + 0.024 * clW + 0.024 * topW;
    const hG = (0.022 + 0.048 * altCool) * p1W + 0.032 * clW + 0.036 * topW;
    const hB = (0.026 + 0.072 * altCool) * p1W + 0.046 * clW + 0.056 * topW;
    this.fireSea.setHazeColor(hR, hG, hB);
    const valleyWorldY = TEMPLE_VALLEY_Y + (this.vistaMid ? this.vistaMid.position.y : 0);
    updateTempleVistaAtmos([this.vistaNear, this.vistaMid, this.vistaFar], worldCamera.position, {
      hazeCol: [hR, hG, hB],
      footMistCol: [
        (0.062 + 0.014 * altCool) * p1W + 0.022 * clW + 0.032 * topW,
        (0.040 + 0.034 * altCool) * p1W + 0.030 * clW + 0.048 * topW,
        (0.032 + 0.062 * altCool) * p1W + 0.044 * clW + 0.072 * topW,
      ],
      valleyY: valleyWorldY,
      hazeDensity: (0.0034 + 0.0068 * altCool) * p1W + 0.0140 * clW + 0.0048 * topW,
      footMistAmt: (0.34 + 0.34 * altCool) * p1W + 0.48 * clW + 0.50 * topW,
      keyCol: [
        0.94 * p1W + 0.24 * clW + 0.48 * topW,
        0.68 * p1W + 0.30 * clW + 0.56 * topW,
        0.42 * p1W + 0.40 * clW + 0.68 * topW,
      ],
      ambSky: [
        0.16 * p1W + 0.09 * clW + 0.18 * topW,
        0.15 * p1W + 0.12 * clW + 0.24 * topW,
        0.18 * p1W + 0.18 * clW + 0.36 * topW,
      ],
      ambGround: [
        0.44 * p1W + 0.05 * clW + 0.10 * topW,
        0.22 * p1W + 0.07 * clW + 0.10 * topW,
        0.07 * p1W + 0.09 * clW + 0.12 * topW,
      ],
    });
    // 28l: 转阶段绝不开启平面雾片 stageEdgeMist，统一交由真实体积云 volClouds 渲染云海与穿云！
    this.stageEdgeMist.visible = false;
    const rainVis = this.descended || s.shiftT >= 16.8 ? 0 : clamp01(p1W * (1.0 - s.riseDist / 95.0));
    this.distantRainVeil.visible = rainVis > 0.02;
    if (this.distantRainVeil.visible) {
      this.distantRainVeil.position.y = -s.riseDist * 0.52;
      for (let i = 0; i < this.distantRainVeilMats.length; i++) {
        this.distantRainVeilMats[i].opacity = (0.06 + 0.015 * Math.sin(this.blazeT * 0.6 + i * 1.7)) * rainVis;
      }
    }

    // 5) Rushing downward storm rain, embers, tumbling cliff boulders, lifting pebbles & feathered storm cloud wisps!
    worldCamera.updateMatrixWorld(true);
    const hp = this.host.heroPos();
    const hy = s.heroY ?? hp.y;
    const cp = worldCamera.position;
    if (s.rushAmt > 0.05 && s.dt > 0.0005) {
      this.rushFx.mesh.visible = true;
      const camQ = worldCamera.quaternion;
      const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camQ).normalize();
      const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camQ).normalize();
      const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camQ).normalize();
      const rainCount = Math.round(6 + 14 * s.punchAmt);
      const rainWind = s.punchAmt > 0.25 ? V3(-44 * s.punchAmt, 0, 12 * s.punchAmt) : undefined;
      for (let k = 0; k < rainCount; k++) {
        const ang = Math.random() * Math.PI * 2;
        const r = 3.5 + Math.random() * 12.0;
        this.rushFx.spawn('rain', V3(hp.x + Math.cos(ang) * r + (rainWind ? 4.0 : 0), hy + 6.5 + Math.random() * 7.0, hp.z + Math.sin(ang) * r), -(38 + 30 * s.rushAmt), 1.45, rainWind, 0.0);
      }
      // Near blurred flank rain streaks for subtle storm velocity (kept modest so no single streak slashes a bright vertical bar across frame)
      if (s.punchAmt > 0.25) {
        for (let k = 0; k < 4; k++) {
          const side = Math.random() < 0.5 ? -1 : 1;
          const lat = side * (1.85 + Math.random() * 2.2);
          const dep = 3.2 + Math.random() * 2.2;
          this.rushFx.spawn('rain', V3(cp.x + camFwd.x * dep + camRight.x * lat + 2.0, cp.y + 3.2 + Math.random() * 3.0, cp.z + camFwd.z * dep + camRight.z * lat), -(32 + Math.random() * 14), 0.58, rainWind, 0.72);
        }
      }
      // Directional wind-sheared spark & ember stream (all flowing coherently in ONE direction — NEVER scattered random sky cubes!)
      const emberWind = V3(12.5, -(24 + 22 * s.rushAmt), 3.5);
      for (let k = 0; k < 2; k++) {
        const ang = Math.random() * Math.PI * 2;
        const r = 3.8 + Math.random() * 11.5;
        this.rushFx.spawn(
          'ember',
          V3(hp.x + Math.cos(ang) * r - 3.5, hy + 5.5 + Math.random() * 6.5, hp.z + Math.sin(ang) * r - 1.5),
          emberWind.y,
          0.62,
          emberWind,
          clamp01(0.18 + s.punchAmt * 0.65),
        );
      }
      // Tumbling cliff boulders along outer terrace rim during early liftoff ONLY
      if (s.shiftT >= 1.90 && s.shiftT < 3.60) {
        if (Math.random() < 0.48) {
          const rx = (Math.random() - 0.5) * 24;
          const rz = PLAY.z0 - 1.0;
          this.rushFx.spawn('rock', V3(rx, -0.2 - Math.random() * 4.0, rz), -(14.0 + s.rushAmt * 18.0));
        }
      }
      this.rushFx.update(s.dt);
      // 28l: 绝不启用近景平面雾片 rushCloudGroup，云层穿行全部由真实体积云 volClouds 呈现！
      this.rushCloudGroup.visible = false;
    } else {
      this.rushFx.mesh.visible = false;
      this.rushCloudGroup.visible = false;
    }

    // 28m: 物理高度衰减 + 法线朝向门控的下方火光反照（替代会漫涂朝上面/背光面的强点光）：
    // - 离燃烧地面 3m 内最亮、往上渐弱、15m 以上基本消失；
    // - 只照朝下与朝火面，朝上的地砖/石灯顶/台面一点不加，背光面保持冷灰青暗部；
    // - 院子石板遮挡上方石灯/汉阙，保住与一阶段一致的灰青石材质感。
    const pSide = s.shiftSide ?? -1;
    const fireUp = clamp01(s.fireUpAmp ?? 0);
    const boltSide = clamp01(s.boltSideAmp ?? 0);
    this.pillarFireUpLightHi.intensity = 0;
    this.pillarFireUpLightLo.intensity = 0;
    if (fireUp > 0.01 && !hideGroundLayers && s.cloudMode !== 'p2') {
      const flick = 0.90 + 0.10 * Math.sin(this.blazeT * 9.8);
      const fireDir = V3(pSide * 0.56, -0.74, -0.37).normalize();
      setFireUplight(1.35 * fireUp * flick, -s.riseDist, fireDir, 0xffb65a, -0.35);
    } else {
      resetFireUplight();
    }
    if (boltSide > 0.02) {
      this.pillarBoltSideLight.position.set(pSide * 20.0, 9.0, -5.0);
      this.pillarBoltSideLight.intensity = 28.0 * boltSide;
    } else {
      this.pillarBoltSideLight.intensity = 0;
    }

    // 6) Restrained storm lighting & Freeze Frame moonlight contour rim (Rule 8: edge-only rim highlight, NEVER alters character local colors!)
    if (s.holdGlow > 0.25) {
      const moonDirView = V3(-0.22, 0.24, -0.94).normalize().transformDirection(worldCamera.matrixWorldInverse).normalize();
      setStormRim(0xe2eeff, 0.55, moonDirView, 0.06);
    } else if (s.stormRim > 0.02) {
      const dirView = V3(0.18, 0.92, -0.32).normalize().transformDirection(worldCamera.matrixWorldInverse).normalize();
      setStormRim(0xa8ccf0, Math.min(0.45, s.stormRim * 0.35), dirView, Math.min(0.28, s.stormRim * 0.20));
    } else {
      resetStormRim();
    resetFireUplight();
    }

    if (this.midExpActive) {
      this.midExpActive = false;
      GRADE.exposure = 1.0;
    }

    // Subtle ground lightning reflections inside storm cloud only (never purple/cyan wash!)
    this.groundReflectGroup.visible = false;
    for (const p of this.groundReflectPools) p.visible = false;
    this.cloudColdRim.visible = false;

    // Disable legacy full-screen purple additive halo planes (caused Shi Lei whitewash & saturated purple sky!)
    this.hideHoldBoltGlow();
    const bp = this.host.bossPos() ?? V3(2.6, 0, -1.0);
    if (s.cloudMode === 'p2' && s.holdGlow <= 0.02) {
      // 28f: Do not leak a cold spotlight onto the Phase-2 ochre flagstones after shift completes
      this.actorRimLight.intensity = 0;
      this.p2RimLightN.intensity = 0;
    } else if (s.holdGlow > 0.02) {
      const mx = (hp.x + bp.x) * 0.5;
      const mz = (hp.z + bp.z) * 0.5;
      this.actorRimLight.color.setHex(0xdceaff);
      this.actorRimLight.distance = 26;
      this.actorRimLight.position.set(hp.x - 1.3, hy + 3.0, hp.z - 3.2);
      this.actorRimLight.intensity = 1.45;
      this.p2RimLightN.intensity = 1.1;
      void mx; void mz;
    } else {
      const b3Boost = smooth((s.shiftT - 3.10) / 1.10) * (1.0 - clamp01(s.breakout));
      this.actorRimLight.color.setHex(0xdcc9b2);
      this.actorRimLight.distance = 40;
      this.actorRimLight.position.set(worldCamera.position.x * 0.65, worldCamera.position.y + 3.5, worldCamera.position.z * 0.65);
      this.actorRimLight.intensity = (0.85 + 1.15 * b3Boost) * (1.0 - clamp01(s.breakout));
      this.p2RimLightN.intensity = s.shiftT >= 17.0 ? 1.0 : 0.0;
    }

    // 6b) Only run legacy 21.4s color script outside TempleT2Runner (TempleT2Runner drives setMoodState explicitly!)
    if (!this.t2Runner.active && !this.t2Runner.shifted) {
      this.applyColorScript(s.shiftT);
    }
    if (this.p2AltarFireLight) {
      this.p2AltarFireLight.intensity = s.shiftT >= 17.0 ? 1.65 * smooth((s.shiftT - 17.0) / 0.6) : 0;
    }

    // Hide Phase-1 background minions cleanly during the cinematic setpiece so zero static grunts photobomb close-ups!
    const mins = this.host.minions?.();
    if (mins && mins.length && this.t2Runner.active) {
      for (const m of mins) m.a.root.visible = false;
    }
  }

  private applyColorScript(t: number) {
    if (!this.baseMood || !this.stormDarkMood || !this.cloudInteriorMood || !this.phase2CoolMood || !this.moodWork) return;
    if (Math.abs(t - this.lastMoodT) < 0.04) return;
    this.lastMoodT = t;
    if (t < 2.2) {
      applyMood(this.baseMood);
    } else if (t < 14.6) {
      applyMood(this.baseMood, this.stormDarkMood, smooth((t - 2.2) / 12.4));
    } else if (t < 15.2) {
      applyMood(this.stormDarkMood, this.cloudInteriorMood, smooth((t - 14.6) / 0.6));
    } else if (t < 16.7) {
      applyMood(this.cloudInteriorMood);
    } else if (t < 17.3) {
      applyMood(this.cloudInteriorMood, this.phase2CoolMood, smooth((t - 16.7) / 0.6));
    } else {
      applyMood(this.phase2CoolMood);
    }
  }

  private resolveMoodByKey(key: 'base' | 'omen' | 'cloud' | 'p2'): Mood | null {
    return key === 'base' ? this.baseMood
      : key === 'omen' ? this.stormDarkMood
      : key === 'cloud' ? this.cloudInteriorMood
      : this.phase2CoolMood;
  }

  /** 28i/28j: 连续过渡氛围 + 雷闪瞬时全庙补光（只改 uniform 与已有光源强度，零着色器重编，杜绝帧间色相/亮度跳变）。 */
  private applyShiftBlendedMood(
    keyA: 'base' | 'omen' | 'cloud' | 'p2',
    keyB: 'base' | 'omen' | 'cloud' | 'p2',
    kRaw: number,
    flashAmp: number,
    fogBoost = 0,
  ) {
    const mA = this.resolveMoodByKey(keyA);
    const mB = this.resolveMoodByKey(keyB);
    if (!mA || !mB || !this.moodWork) return;
    this.activeMoodKey = null;
    const k = clamp01(kRaw);
    const cA = new THREE.Color(), cB = new THREE.Color(), cFlash = new THREE.Color(0x3a4d68);
    const lerpHex = (a: number, b: number, t: number) => cA.setHex(a).lerp(cB.setHex(b), t).getHex();
    const lerpNum = (a: number, b: number, t: number) => a + (b - a) * t;
    const w = this.moodWork;
    const fa = clamp01(flashAmp);
    w.bg = lerpHex(lerpHex(mA.bg, mB.bg, k), cFlash.getHex(), fa * 0.45);
    w.fog = lerpHex(lerpHex(mA.fog, mB.fog, k), cFlash.getHex(), fa * 0.42);
    w.fogD = lerpNum(mA.fogD, mB.fogD, k) + Math.max(0, fogBoost);
    w.hemiSky = lerpHex(lerpHex(mA.hemiSky, mB.hemiSky, k), 0xc8dcff, fa * 0.55);
    w.hemiGround = lerpHex(lerpHex(mA.hemiGround, mB.hemiGround, k), 0x5c6878, fa * 0.45);
    w.hemiI = lerpNum(mA.hemiI, mB.hemiI, k) + 0.55 * fa;
    w.key = lerpHex(lerpHex(mA.key, mB.key, k), 0xe6f0ff, fa * 0.65);
    w.keyI = lerpNum(mA.keyI, mB.keyI, k) + 0.95 * fa;
    w.moon = lerpHex(lerpHex(mA.moon, mB.moon, k), 0xdbeaff, fa * 0.65);
    w.moonI = lerpNum(mA.moonI, mB.moonI, k) + 0.85 * fa;
    if (w.moonPos && mA.moonPos && mB.moonPos) {
      for (let i = 0; i < 3; i++) w.moonPos[i] = lerpNum(mA.moonPos[i], mB.moonPos[i], k);
    }
    w.fieldLook = mA.fieldLook;
    w.skyTop = lerpHex(lerpHex(mA.skyTop ?? 0x090c14, mB.skyTop ?? 0x090c14, k), 0x26354d, fa * 0.50);
    w.skyMid = lerpHex(lerpHex(mA.skyMid ?? 0x101622, mB.skyMid ?? 0x101622, k), 0x354966, fa * 0.52);
    w.skyHor = lerpHex(lerpHex(mA.skyHor ?? 0x221a14, mB.skyHor ?? 0x221a14, k), 0x4b5f7a, fa * 0.48);
    w.skyStyle = k < 0.5 ? mA.skyStyle : mB.skyStyle;
    applyMood(w);
  }

  private setMoodState(key: 'base' | 'omen' | 'cloud' | 'p2') {
    if (this.activeMoodKey === key) return;
    this.activeMoodKey = key;
    const m = this.resolveMoodByKey(key);
    if (m) applyMood(m);
  }

  private dynamicPiecesPrewarmed = false;

  /** 28f: 一阶段提前构好大殿/侧翼/回廊塌落块（保持隐藏），避免转阶段 T_HALL_SPLIT 时同步体素构模卡顿 ~1.2s。 */
  private prewarmDynamicPieces() {
    if (this.dynamicPiecesPrewarmed || this.roofL) return;
    this.dynamicPiecesPrewarmed = true;
    this.roofL = buildMainRoofHalf(-1, this.woodFires);
    this.roofR = buildMainRoofHalf(1, this.woodFires);
    this.wingW = buildHallWing(-1, this.woodFires);
    this.wingE = buildHallWing(1, this.woodFires);
    this.cloisterRoofs = [
      buildCloisterRoofHalf(-1, -7.9, this.woodFires),
      buildCloisterRoofHalf(-1, -3.7, this.woodFires),
      buildCloisterRoofHalf(1, -7.9, this.woodFires),
      buildCloisterRoofHalf(1, -3.7, this.woodFires),
    ];
    for (const obj of [this.roofL, this.roofR, this.wingW, this.wingE, ...this.cloisterRoofs]) {
      obj.visible = false;
      obj.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = false; });
      this.nearDynamicGroup.add(obj);
    }
    void prewarmSubtree(this.nearDynamicGroup);
  }

  /** 28k: 依据此刻刘白与石雷的真实站位动态让开大殿屋顶塌落终位（同终位用于降落残局，既保证 0 穿人又守住 ruinsMatchShiftEnd == 0）。 */
  private resolveRoofCollapseTargets() {
    const hp = this.host.heroPos();
    const bp = this.host.bossPos();
    const actors: THREE.Vector3[] = bp ? [hp, bp] : [hp];
    this.resolvedRoofLSpec = RUIN_POSES.roofL;
    this.resolvedRoofRSpec = RUIN_POSES.roofR;
    this.roofLXzPower = 1.85;
    this.roofRXzPower = 1.85;
    for (const ac of actors) {
      if (ac.z < -11.2 && ac.x < 1.2) {
        const safeZ = Math.min(this.resolvedRoofLSpec.endPos[2], ac.z - 4.4);
        this.resolvedRoofLSpec = {
          ...this.resolvedRoofLSpec,
          endPos: [this.resolvedRoofLSpec.endPos[0] - 0.6, this.resolvedRoofLSpec.endPos[1], safeZ],
        };
        this.roofLXzPower = 0.40;
      }
      if (ac.z < -11.2 && ac.x > -1.2) {
        const safeZ = Math.min(this.resolvedRoofRSpec.endPos[2], ac.z - 4.4);
        this.resolvedRoofRSpec = {
          ...this.resolvedRoofRSpec,
          endPos: [this.resolvedRoofRSpec.endPos[0] + 0.6, this.resolvedRoofRSpec.endPos[1], safeZ],
        };
        this.roofRXzPower = 0.40;
      }
    }
  }

  private activateDynamicPieces() {
    if (!this.p1Static) return;
    this.disposeObj(this.p1Static);
    this.p1Static = null;
    for (const s of this.p1ColSolids) s.on = false;
    this.p1ColSolids = [];
    this.shiftCollapseFx.setStaticColliders(this.host.solids.list);
    this.resolveRoofCollapseTargets();

    this.prewarmDynamicPieces();
    for (const obj of [this.roofL, this.roofR, this.wingW, this.wingE, ...this.cloisterRoofs]) {
      if (obj) obj.visible = true;
    }

    const colSpecs: ReadonlyArray<readonly [number, number, boolean]> = [
      [-10.6, 46, false], [-6.2, 46, false], [-2.5, 46, false], [2.5, 46, false],
      [  6.2, 24, true],  [10.6, 18, true],
    ];
    for (const [cx, hv, brk] of colSpecs) {
      const p = this.host.blocks.addMass({ build: buildStandingColumn(hv, brk), x: cx, z: -13.0, y: 0.70, solid: null, sfx: 'none' });
      if (p) this.hallPieces.push(p);
    }
    for (const cz of [-9.2, -5.6, -2.4, 3.4]) {
      const pw = this.host.blocks.addMass({ build: buildStandingColumn(36), x: -13.6, z: cz, y: 0, solid: null, sfx: 'none' });
      if (pw) this.cloisterPiecesW.push(pw);
      const pe = this.host.blocks.addMass({ build: buildStandingColumn(36), x:  13.6, z: cz, y: 0, solid: null, sfx: 'none' });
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
    this.woodFires.length = RIM_TIMBERS.length;
    this.disposeObj(this.roofL); this.roofL = null;
    this.disposeObj(this.roofR); this.roofR = null;
    this.disposeObj(this.wingW); this.wingW = null;
    this.disposeObj(this.wingE); this.wingE = null;
    for (const r of this.cloisterRoofs) this.disposeObj(r);
    this.cloisterRoofs = [];
    this.fallChunks = [];
    this.clearClingingDebris();
  }

  get bossIntroActive(): boolean { return this.bossIntro.active; }
  get active(): boolean { return this.introActive || this.bossIntro.active || this.shiftActive || this.descentActive; }
  get locksInput(): boolean { return this.bossIntro.active || this.shiftActive || this.descentActive; }

  startBossIntro(boss: Foe, repeat: boolean, callbacks?: TempleBossIntroCallbacks) {
    this.introActive = false;
    const ha = this.host.heroActor();
    if (!ha) { callbacks?.onFinish?.(); return; }
    this.bossIntro.start({
      heroPos: this.host.heroPos(),
      heroActor: ha,
      bossPos: boss.pos,
      bossActor: boss.a,
      repeat,
      callbacks: {
        ...callbacks,
        onBoltStrike: (x, z) => {
          this.lightning.strike({
            from: V3(x + 1.1, 22.0, z - 0.5),
            to: V3(x, 0.05, z),
            seed: 4108,
            thickness: 0.22,
            branches: 3,
            restrikes: 2,
          });
          callbacks?.onBoltStrike?.(x, z);
        },
      },
    });
  }

  skipBossIntro() {
    this.bossIntro.finishImmediate();
  }

  bossIntroAudit() {
    return {
      active: this.bossIntro.active,
      t: +this.bossIntro.t.toFixed(3),
      dur: this.bossIntro.dur,
      repeat: this.bossIntro.repeat,
      frames: this.bossIntro.auditFrames,
    };
  }

  skipIntro() {
    if (this.bossIntro.active) this.bossIntro.finishImmediate();
    if (!this.introActive) return;
    this.introActive = false;
  }

  pingBell(x: number, z: number) {
    // Cause-and-effect: whenever Shi Lei calls down lightning on the terrace, ignite a distant patch on the wildfire map below!
    this.fireSea.igniteAt(x * 3.8 + (Math.random() - 0.5) * 40, -45 - Math.random() * 85, 9.0);
  }

  resolveThunderCopper(orig: THREE.Vector3, dmg: number, owner: Foe | null, r: number): boolean {
    const deflected = this.play.resolveThunderCopper(orig, dmg, owner, r);
    this.fireSea.igniteAt(orig.x * 3.8 + (Math.random() - 0.5) * 40, -45 - Math.random() * 85, 9.0);
    return deflected;
  }

  ruleSnapshot(): TempleRuleSnapshot & { shift: ReturnType<TempleT2Runner['measureState']> } {
    return { ...this.play.getRuleSnapshot(), shift: this.t2Runner.measureState() };
  }

  stepBossSpecial(boss: Foe, dt: number): boolean {
    if (this.shiftActive || this.descentActive) return false;
    return this.play.stepBossSpecial(boss, dt);
  }

  postBossActorUpdate(boss: Foe, dt: number) {
    if (this.shiftActive || this.descentActive) return;
    this.play.applyBossPostUpdate(boss, dt);
  }

  isSkyCallActive(): boolean {
    if (this.shiftActive || this.descentActive) return false;
    return this.play.isSkyCallActive();
  }

  isCatchClimaxActive(): boolean {
    return this.play.isCatchClimaxActive();
  }

  tryCatchSkyCall(heroPos: THREE.Vector3): THREE.Vector3 | null {
    return this.play.tryCatchSkyCall(heroPos);
  }

  triggerSkyCall(boss: Foe | null): boolean {
    return this.play.triggerSkyCall(boss);
  }

  resetPlayCooldowns() {
    this.play.resetCooldowns();
  }

  private resetMinionPoses() {
    const mins = this.host.minions?.();
    if (!mins) return;
    for (const m of mins) {
      m.a.body.position.set(0, 0, 0);
      m.a.body.rotation.set(0, 0, 0);
    }
  }

  private resetFlungGrunts() {
    for (const fg of this.flungGrunts) {
      fg.launched = false;
      fg.mesh.visible = false;
      fg.mesh.position.copy(fg.startPos);
      fg.mesh.rotation.set(0, 0, 0);
    }
  }

  private hideHoldBoltGlow() {
    this.holdBoltHaloCol.visible = false;
    this.holdBoltHaloTip.visible = false;
    this.holdPillarBoltLit.mesh.visible = false;
  }

  private hideMidAscentVisuals() {
    this.rushCloudGroup.visible = false;
    this.groundReflectGroup.visible = false;
    for (const p of this.groundReflectPools) p.visible = false;
    resetStormRim();
    resetFireUplight();
    if (this.midExpActive) {
      this.midExpActive = false;
      GRADE.exposure = 1.0;
    }
  }

  /** Drive rushing soft cloud wisps (near large blurred + far small dense), rhythmic cloud-density light pulsing, cold overhead rim lighting & vivid lightning flagstone reflections during 5.20..7.90s. */
  private updateMidAscentVisuals(t: number) {
    if (t < 5.20 || t >= 7.92) {
      this.hideMidAscentVisuals();
      return;
    }
    const edgeIn = clamp01((t - 5.20) / 0.12);
    const edgeOut = clamp01((7.92 - t) / 0.15);
    const env = edgeIn * edgeOut;

    // 1. Soft feathered cloud wisps streaming top-to-bottom across near flanks & far backdrop!
    this.rushCloudGroup.visible = env > 0.02;
    worldCamera.updateMatrixWorld(true);
    const cp = worldCamera.position;
    const camQ = worldCamera.quaternion;
    const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camQ).normalize();
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camQ).normalize();
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camQ).normalize();
    const inCloud = t >= 6.55 ? 1.0 : smooth((t - 5.20) / 1.35);

    for (const w of this.rushCloudWisps) {
      const span = w.tier === 'near' ? 11.0 : 18.0;
      const topY = w.tier === 'near' ? 5.2 : 9.8;
      const frac = ((t * (w.speed / span) + w.phase) % 1.0 + 1.0) % 1.0;
      const yOff = topY - frac * span;
      const fadeY = Math.sin(frac * Math.PI);
      const wx = cp.x + camFwd.x * w.depth + camRight.x * (w.side * w.lateral) + camUp.x * yOff;
      const wy = cp.y + camFwd.y * w.depth + camRight.y * (w.side * w.lateral) + camUp.y * yOff;
      const wz = cp.z + camFwd.z * w.depth + camRight.z * (w.side * w.lateral) + camUp.z * yOff;
      w.mesh.position.set(wx, wy, wz);
      w.mesh.quaternion.copy(camQ);
      const mat = w.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = w.baseOp * env * fadeY * (0.55 + 0.45 * inCloud);
    }

    // 2. Rhythmic thick/thin storm cloud light pulsing (dimmer in thick banks, brighter in thin strata!)
    const beat2Flash = this.qteChoreo.beat2FlashPower();
    const beat3Power = this.qteChoreo.beat3LightPower();
    const strobeK = (t >= 7.45 && t < 7.64)
      ? (t < 7.52 ? 1.0 : Math.max(0, 1.0 - (t - 7.52) / 0.12))
      : 0;
    const lightningFlash = Math.min(1.25, Math.max(beat2Flash, beat3Power, strobeK));
    if (t >= 5.20 && t < 7.82) {
      const cloudWave = 0.5 + 0.5 * Math.sin(t * 5.6 + Math.sin(t * 2.3) * 0.9);
      // Moody dark storm baseline (0.68..0.90) lifting on lightning flashes so the dark slate floor stays rich & dramatic!
      GRADE.exposure = (0.70 + 0.18 * cloudWave + lightningFlash * 0.14);
      this.midExpActive = true;
    } else if (this.midExpActive) {
      this.midExpActive = false;
      GRADE.exposure = 1.0;
    }

    // 3. Saturated cold electric-cyan overhead rim light on Hero, Shi Lei & beam + tight wet-stone specular reflection (LEGO Horizon Adventures 05!)
    const worldDir = t < 6.55
      ? V3(0.62, 0.74, -0.24).normalize() // Beat 2: East-overhead storm light catching oncoming beam face & Hero front-right rim
      : V3(0.10, 0.94, -0.32).normalize(); // Beat 3: Overhead storm bolt rim-lighting hat brim, shoulders, blade & Shi Lei
    const dirView = worldDir.clone().transformDirection(worldCamera.matrixWorldInverse).normalize();
    const rimStr = ((1.05 + 0.42 * inCloud) + lightningFlash * 1.45) * env;
    const floorBoost = (0.14 + lightningFlash * 1.25) * env;
    const rimHex = lightningFlash > 0.40 ? 0x90e2ff : 0x5cc4ff;
    setStormRim(rimHex, rimStr, dirView, floorBoost);

    // 4. Compact saturated electric-cyan reflection pools on the dark stone flagstones strictly under active lightning & beam flash!
    const hp = this.host.heroPos();
    this.groundReflectGroup.visible = env > 0.02;
    for (const p of this.groundReflectPools) p.visible = false;
    const setPool = (idx: number, x: number, z: number, sx: number, sz: number, op: number, colRgb?: [number, number, number]) => {
      const m = this.groundReflectPools[idx];
      if (!m || op <= 0.01) return;
      m.visible = true;
      m.position.set(x, 0.045, z);
      m.scale.set(sx, sz, 1);
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.min(0.84, op);
      if (colRgb) mat.color.setRGB(colRgb[0], colRgb[1], colRgb[2]);
      else mat.color.setRGB(0.24, 0.90, 2.25);
    };

    if (t < 6.55) {
      const bpBeam = this.qteChoreo.beat2BeamPos();
      if (bpBeam) {
        setPool(0, bpBeam.x - 0.85, bpBeam.z, 4.8, 8.2, (0.20 + 0.54 * beat2Flash) * env, [0.26, 0.92, 2.25]);
      }
      setPool(1, hp.x + 0.25, hp.z, 3.4, 3.4, (0.12 + 0.28 * beat2Flash) * env, [0.24, 0.82, 2.00]);
    } else {
      const splitHits = this.qteChoreo.beat3SplitImpacts();
      if (splitHits) {
        const pwr = Math.min(1.0, beat3Power);
        setPool(0, hp.x, hp.z - 0.25, 4.0, 4.0, (0.16 + 0.28 * pwr) * env, [0.28, 0.96, 2.35]);
        setPool(1, splitHits[0].x, splitHits[0].z, 6.2, 6.2, (0.26 + 0.62 * pwr) * env, [0.36, 1.18, 2.65]);
        setPool(2, splitHits[1].x, splitHits[1].z, 6.2, 6.2, (0.26 + 0.62 * pwr) * env, [0.36, 1.18, 2.65]);
      } else {
        const pwr = Math.max(beat3Power, strobeK * 0.85);
        setPool(0, hp.x, hp.z - 0.35, 5.2, 5.2, (0.12 + 0.48 * pwr) * env, [0.26, 0.95, 2.40]);
      }
    }
  }

  private hideHoldFgClouds() {
    this.holdFgClouds.visible = false;
    for (const m of this.holdFgCloudMeshes) m.visible = false;
  }

  setBranchOverride(b: TempleBranchChoice | null) {
    this.t2Runner.setBranchOverride(b);
  }

  startShift(repeat = false) {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.bossIntro.hideWatcher();
    this.shiftActive = true;
    this.shiftT = 0;
    this.hallLandFxDone = false;
    this.cloisterLandFxDone = false;
    this.hallColumnsCollapsed = false;
    this.cloisterColumnsCollapsed = false;
    this.shiftCollapseFx.reset();
    this.shiftCollapseFx.setStaticColliders(this.host.solids.list);
    this.resolveRoofCollapseTargets();
    this.play.clearGameplayMarkersForShift();
    // 28o: 转阶段起势即激活 8 名藏身倒梁/石灯后的黄巾伏兵，随院子一同升起（零浮空、零穿模）
    this.p2Riders.activateForShift(this.host.heroPos(), this.host.bossPos());
    // 28i: 零硬切起步（从当前一阶段俯视镜头平滑拉高拉远）
    this.pendingCameraCut = false;
    this.t2Runner.start(this.qteMode, repeat);
    if (repeat) this.skipShift();
  }

  /** 28o: 二阶段刷怪认领一名藏身碎块后的伏兵；同种耗尽后返回 null，绝不空中/场外硬刷。 */
  claimP2Rider(kind: EKind, elite = false): TempleP2RiderClaim | null {
    return this.p2Riders.claimRider(kind, elite);
  }

  registerP2RiderTrack(claim: TempleP2RiderClaim, uid: number) {
    this.p2Riders.registerClaimTrack(claim, uid);
  }

  recordP2RiderFrame(uid: number, t: number, x: number, y: number, z: number, phase: RiderRisePhase, done = false) {
    this.p2Riders.recordRiderFrame(uid, t, x, y, z, phase, done);
  }

  onBossDefeated(heroPos?: THREE.Vector3 | null): Array<() => THREE.Vector3> {
    return this.p2Riders.onBossDefeated(heroPos);
  }

  p2RiderAudit() {
    return this.p2Riders.auditSnapshot();
  }

  /** Skip straight to the finished post-brake Phase-2 cloud-top Clifftop Sky-Altar state! */
  skipShift() {
    if (!this.shiftActive) return;
    this.t2Runner.skip();
    this.shiftActive = false;
    this.shifted = true;
    this.elevated = true;
    this.p2BoltTimer = 4.2;
    this.play.restoreGameplayMarkersAfterShift();
    this.pendingCameraCut = true;
  }

  /**
   * Build & start the 8-segment near-camera storyboard & CineLens optical timeline:
   *   1. 预兆 (0.00–1.60s): Hero right-rear over-shoulder low angle, rack focus shoulder -> Shi Lei raising staff before hall
   *   2. 劈   (1.60–2.60s): On-terrace SE corner low wide framing whole hall + both actors (>= 8% height)
   *   3. 第一拍·闪避 (2.60–4.20s): Hero front-3/4 low close-up with sliding roof behind her -> whip-pan following her dash
   *   4. 上升 (4.20–5.20s): Hugging east terrace rim, leaning out to glance down flying rock cliff & shrinking fire sea -> tilt back up to Shi Lei & rushing clouds
   *   5. 第二拍·跳 (5.20–6.55s): Floor-hugging low cam facing oncoming beam, hero in mid-shot -> rises with her vault as beam sweeps beneath
   *   6. 第三拍·斩 (6.55–7.75s): Low rear-3/4 upward close-up (>= 33% height), dark thunderclouds pressing down -> overhead bolt split into 「人」
   *   7. 第四拍·藏锋破势 (7.75–8.85s): Standoff foreground crouch vs Shi Lei as sky breaks out -> crisp cut on release to hero side close-up severing bolt
   *   8. 定格 (8.85–10.60s): Near-rim low angle (<= 28m from center), both actors clearly readable (>= 5%), cloud collar wave along bottom, cloud tower + dusk sky behind -> smooth push back to battle cam
   */
  private startShiftCineShot() {
    const H = () => this.camHeroAnchor;
    const B = () => this.host.bossPos() ?? V3(1.8, 0, -6.2);
    const clampIn = (x: number, y: number, z: number): [number, number, number] => [
      Math.max(PLAY.x0 + 1.0, Math.min(PLAY.x1 - 1.0, x)),
      Math.max(0.72, y),
      Math.max(PLAY.z0 + 1.0, Math.min(PLAY.z1 - 0.8, z)),
    ];
    const standoffBasis = () => {
      const h = H();
      const b = B();
      let dx = b.x - h.x;
      let dz = b.z - h.z;
      const len = Math.hypot(dx, dz);
      if (len < 1.0) { dx = 0; dz = -1; }
      else { dx /= len; dz /= len; }
      return { h, b, dx, dz, rx: -dz, rz: dx };
    };
    const shot1Base = (pushAmt: number): [number, number, number] => {
      // Right-rear over-shoulder aligned cleanly along the Boss -> Hero axis so Hero's hat & shoulder sit in foreground-left third!
      const { h, dx, dz, rx, rz } = standoffBasis();
      const backD = 3.15 - 0.35 * pushAmt;
      const sideD = 0.88 - 0.14 * pushAmt;
      return clampIn(
        h.x - dx * backD + rx * sideD,
        1.52 + 0.14 * pushAmt,
        h.z - dz * backD + rz * sideD,
      );
    };
    const shot1Look = (pushAmt: number): [number, number, number] => {
      const { h, b, rx, rz } = standoffBasis();
      return [
        b.x * 0.82 + h.x * 0.18 - rx * (0.45 - 0.25 * pushAmt),
        1.78 + 0.22 * pushAmt,
        b.z * 0.82 + h.z * 0.18 - rz * (0.45 - 0.25 * pushAmt),
      ];
    };
    const shot7Base = (pushAmt: number): [number, number, number] => {
      const { h, dx, dz, rx, rz } = standoffBasis();
      if (this.beat4SideCutDone) {
        // 7B: Hero side close-up (~5.4m to her side, low, looking across her horizontal 一闪 & severed bolt toward staggering Shi Lei!)
        const sideSign = h.x > 3.5 ? -1 : 1;
        return clampIn(
          h.x + rx * 5.25 * sideSign - dx * 0.65,
          1.28,
          h.z + rz * 5.25 * sideSign - dz * 0.65,
        );
      }
      // 7A: Standoff — hero foreground-left 3/4 back in 藏锋 crouch (~50% height!), Shi Lei across terrace with twilight breaking behind him!
      const backD = 5.55 - 0.55 * pushAmt;
      return clampIn(
        h.x - dx * backD + rx * 1.58,
        1.38 - 0.08 * pushAmt,
        h.z - dz * backD + rz * 1.58,
      );
    };
    const shot7Look = (): [number, number, number] => {
      const { h, b, dx, dz, rx, rz } = standoffBasis();
      if (this.beat4SideCutDone) {
        return [h.x + dx * 2.25, 1.45, h.z + dz * 2.25];
      }
      return [
        h.x * 0.36 + b.x * 0.64 + rx * 0.12,
        1.55,
        h.z * 0.36 + b.z * 0.64 + rz * 0.12,
      ];
    };

    const hallAndActorsBox = () => ({ min: [-12.5, -0.4, -16.2] as const, max: [11.5, 9.5, 4.0] as const, margin: 0.08 });
    const beat1SubjectBox = () => {
      const h = H();
      return { min: [h.x - 4.5, -0.2, h.z - 5.2] as const, max: [h.x + 2.8, 4.4, h.z + 2.0] as const, margin: 0.08 };
    };
    const actorsDuoBox = () => {
      const h = H(), b = B();
      return {
        min: [Math.min(h.x, b.x) - 1.6, -0.2, Math.min(h.z, b.z) - 1.6] as const,
        max: [Math.max(h.x, b.x) + 1.6, 3.2, Math.max(h.z, b.z) + 1.6] as const,
        margin: 0.08,
      };
    };
    const beat2SubjectBox = () => {
      const h = H();
      return { min: [h.x - 1.8, -0.2, h.z - 2.6] as const, max: [h.x + 6.4, 3.8, h.z + 2.6] as const, margin: 0.08 };
    };
    const beat3HeroBox = () => {
      const h = H();
      return { min: [h.x - 3.6, -0.2, h.z - 2.2] as const, max: [h.x + 3.6, 3.2, h.z + 1.4] as const, margin: 0.08 };
    };
    const shot8Base = (pushAmt: number): [number, number, number] => {
      // Close low-angle upward hero hold (~9.5m from midpoint -> BOTH Hero & Shi Lei >= 22% screen height, silhouetted cleanly against bright twilight sky & rim lightning!)
      const h = H(), b = B();
      const mx = (h.x + b.x) * 0.5;
      const mz = (h.z + b.z) * 0.5;
      return clampIn(
        mx + 5.2 + 0.55 * pushAmt,
        0.88 + 0.10 * pushAmt,
        mz + 7.2 + 0.55 * pushAmt,
      );
    };
    const shot8Look = (pushAmt: number): [number, number, number] => {
      const h = H(), b = B();
      const mx = (h.x + b.x) * 0.5;
      const mz = (h.z + b.z) * 0.5;
      return [mx - 0.15, 2.05 + 0.14 * pushAmt, mz - 1.2];
    };
    const holdTerraceBox = () => {
      const h = H(), b = B();
      return {
        min: [Math.min(h.x, b.x) - 1.8, -0.2, Math.min(h.z, b.z) - 1.8] as const,
        max: [Math.max(h.x, b.x) + 1.8, 3.6, Math.max(h.z, b.z) + 1.8] as const,
        margin: 0.08,
      };
    };

    const knots: CineShotKnot[] = [
      // ── 1. 预兆 (0.00–1.60s): Hero right-rear over-shoulder low angle; rack focus from her hat/shoulder to Shi Lei raising staff before the hall!
      {
        t: 0.00, cut: true,
        base: () => shot1Base(0.0),
        look: () => shot1Look(0.0),
        fov: 42.0,
        lens: { focusNear: 2.2, focusFar: 4.4, aperture: 0.58, bgScale: 0.54, maxBlur: 10.8, bokehShape: 0.85, bokehRim: 0.60, bokehHighlight: 1.65, nearBoost: 1.24, halation: 0.38, halationThreshold: 1.40, exposure: 1.0, heatHaze: 0.18, speedBlur: 0.0, grain: 0.18, vignette: 0.18, chroma: 0.0, letterbox: 0.0 },
      },
      {
        t: 0.38,
        base: () => shot1Base(0.25),
        look: () => shot1Look(0.25),
        fov: 41.5,
        lens: { focusNear: 2.3, focusFar: 4.6, aperture: 0.59, bgScale: 0.52, nearBoost: 1.28, halation: 0.42, letterbox: 1.0 },
      },
      {
        t: 1.05,
        base: () => shot1Base(0.70),
        look: () => shot1Look(0.70),
        fov: 40.0,
        lens: { focusNear: 9.2, focusFar: 18.0, aperture: 0.61, bgScale: 0.50, nearBoost: 1.30, halation: 0.44, heatHaze: 0.24, letterbox: 1.0 },
      },
      {
        t: 1.60,
        base: () => shot1Base(1.0),
        look: () => shot1Look(1.0),
        fov: 39.0,
        lens: { focusNear: 9.0, focusFar: 18.0, aperture: 0.61, bgScale: 0.50, nearBoost: 1.30, halation: 0.46, letterbox: 1.0 },
      },

      // ── 2. 劈 (1.60–2.60s): On-terrace SE corner low wide framing entire double-eave hall + both characters (>= 8% height!)
      {
        t: 1.60, cut: true,
        base: [10.8, 2.15, 9.8], look: [-0.6, 3.55, -10.8], fov: 48.0,
        lens: { focusBox: hallAndActorsBox, aperture: 0.45, bgScale: 0.42, maxBlur: 10.8, nearBoost: 1.18, halation: 0.48, heatHaze: 0.28, speedBlur: 0.0, grain: 0.20, vignette: 0.18, letterbox: 1.0 },
      },
      {
        t: 2.60,
        base: [9.6, 2.45, 8.6], look: [-0.8, 3.10, -9.8], fov: 46.0,
        lens: { focusBox: hallAndActorsBox, aperture: 0.46, bgScale: 0.42, halation: 0.48, heatHaze: 0.24, letterbox: 1.0 },
      },

      // ── 3. 第一拍 · 闪避 (2.60–4.20s): Hero front-3/4 low close-up; cracking roof chunks & sinking fire horizon behind her; camera smoothly pitches upward as terrace climbs!
      {
        t: 2.60, cut: true,
        base: () => clampIn(H().x + 2.85, 2.02, H().z + 4.95),
        look: () => [H().x - 0.55, 1.05, H().z - 1.15],
        fov: 45.0,
        lens: { focusBox: beat1SubjectBox, aperture: 0.61, bgScale: 0.58, maxBlur: 11.6, nearBoost: 1.18, halation: 0.46, heatHaze: 0.18, speedBlur: 0.0, grain: 0.20, vignette: 0.20, letterbox: 1.0 },
      },
      {
        t: 2.75,
        base: () => clampIn(H().x + 2.75, 1.94, H().z + 4.85),
        look: () => [H().x - 0.45, 1.16, H().z - 1.05],
        fov: 45.0,
        lens: { focusBox: beat1SubjectBox, aperture: 0.61, bgScale: 0.58, halation: 0.48, letterbox: 1.0 },
      },
      {
        t: 3.18,
        base: () => clampIn(H().x + 2.35, 1.72, H().z + 5.65),
        look: () => [H().x - 0.35, 1.44, H().z - 1.15],
        fov: 45.0,
        lens: { focusBox: beat1SubjectBox, aperture: 0.58, bgScale: 0.56, halation: 0.48, speedBlur: 0.12, letterbox: 1.0 },
      },
      {
        t: 4.20,
        base: () => clampIn(H().x + 2.00, 1.54, H().z + 5.85),
        look: () => [H().x - 0.55, 1.66, H().z - 1.25],
        fov: 45.0,
        lens: { focusBox: beat1SubjectBox, aperture: 0.56, bgScale: 0.54, halation: 0.48, speedBlur: 0.16, letterbox: 1.0 },
      },

      // ── 4. 上升 (4.20–5.20s): Hugs Hero inside the terrace rim (shifted slightly West so Hero stays cleanly left-of-center without eclipsing Shi Lei); sweeps past East cliff rim as horizon keeps sinking monotonically!
      {
        t: 4.20, cut: true,
        base: () => clampIn(H().x - 1.85, 1.50, H().z + 4.45),
        look: () => [H().x + 1.45, 1.72, H().z - 2.65],
        fov: 45.0,
        lens: { focusNear: 2.6, focusFar: 7.4, aperture: 0.67, bgScale: 0.66, maxBlur: 12.8, nearBoost: 1.15, halation: 0.48, heatHaze: 0.08, speedBlur: 0.16, speedCenterX: 0.42, speedCenterY: 0.44, grain: 0.20, vignette: 0.20, letterbox: 1.0 },
      },
      {
        t: 4.62,
        base: () => clampIn(H().x - 1.55, 1.46, H().z + 4.35),
        look: () => [H().x + 2.60, 2.06, H().z - 3.90],
        fov: 45.0,
        lens: { focusNear: 2.5, focusFar: 7.0, aperture: 0.70, bgScale: 0.70, maxBlur: 13.5, halation: 0.50, speedBlur: 0.20, letterbox: 1.0 },
      },
      {
        t: 5.20,
        base: () => clampIn(H().x - 0.90, 1.38, H().z + 4.65),
        look: () => [H().x * 0.45 + B().x * 0.55, 2.38, H().z * 0.45 + B().z * 0.55],
        fov: 45.0,
        lens: { focusBox: actorsDuoBox, aperture: 0.58, bgScale: 0.54, speedBlur: 0.14, letterbox: 1.0 },
      },

      // ── 5. 第二拍 · 跳 (5.20–6.55s): Side-front 3/4 mid shot (~42–48% Hero height, feet cleanly above bottom bar, head inside lower 2/3!): Hero center-left facing right (+X), dark beam & white stripes entering from screen right (+X); Shi Lei pushed cleanly off-frame left; camera lifts gently with her vault keeping BOTH beam & boots framed!
      {
        t: 5.20, cut: true,
        base: () => clampIn(H().x - 2.05, 1.48 + this.camJumpY * 0.54, H().z + 5.75),
        look: () => [H().x + 2.55, 1.56 + this.camJumpY * 0.60, H().z - 0.15],
        fov: 46.0,
        lens: { focusBox: beat2SubjectBox, aperture: 0.58, bgScale: 0.54, maxBlur: 12.0, nearBoost: 1.18, halation: 0.46, heatHaze: 0.0, speedBlur: 0.14, speedCenterX: 0.42, speedCenterY: 0.48, grain: 0.20, vignette: 0.18, letterbox: 1.0 },
      },
      {
        t: 5.35,
        base: () => clampIn(H().x - 2.05, 1.48 + this.camJumpY * 0.54, H().z + 5.70),
        look: () => [H().x + 2.50, 1.58 + this.camJumpY * 0.60, H().z - 0.15],
        fov: 46.0,
        lens: { focusBox: beat2SubjectBox, aperture: 0.59, bgScale: 0.54, speedBlur: 0.12, letterbox: 1.0 },
      },
      {
        t: 5.95,
        base: () => clampIn(H().x - 1.95, 1.48 + this.camJumpY * 0.56, H().z + 5.75),
        look: () => [H().x + 2.35, 1.60 + this.camJumpY * 0.62, H().z - 0.15],
        fov: 46.0,
        lens: { focusBox: beat2SubjectBox, aperture: 0.58, bgScale: 0.50, speedBlur: 0.18, letterbox: 1.0 },
      },
      {
        t: 6.55,
        base: () => clampIn(H().x - 1.90, 1.46 + this.camJumpY * 0.54, H().z + 5.75),
        look: () => [H().x + 2.25, 1.60 + this.camJumpY * 0.60, H().z - 0.15],
        fov: 46.0,
        lens: { focusBox: beat2SubjectBox, aperture: 0.58, bgScale: 0.48, speedBlur: 0.18, letterbox: 1.0 },
      },

      // ── 6. 第三拍 · 斩 (6.55–7.75s): Low rear-side medium close-up (~42–48% Hero height in lower 2/3, feet cleanly above bottom bar, generous sky headroom above hat for descending bolt, pitch ONLY ~4–5.5°!)
      {
        t: 6.55, cut: true,
        base: () => clampIn(H().x + 1.85, 1.28, H().z + 5.65),
        look: () => [H().x - 0.12, 1.74, H().z - 0.95],
        fov: 46.0,
        lens: { focusBox: beat3HeroBox, aperture: 0.59, bgScale: 0.46, maxBlur: 11.6, nearBoost: 1.18, halation: 0.44, halationThreshold: 1.48, speedBlur: 0.16, speedCenterX: 0.50, speedCenterY: 0.52, grain: 0.20, vignette: 0.20, letterbox: 1.0 },
      },
      {
        t: 7.05,
        base: () => clampIn(H().x + 1.80, 1.26, H().z + 5.55),
        look: () => [H().x - 0.12, 1.80, H().z - 0.95],
        fov: 46.0,
        lens: { focusBox: beat3HeroBox, aperture: 0.61, bgScale: 0.44, halation: 0.48, halationThreshold: 1.45, speedBlur: 0.12, letterbox: 1.0 },
      },
      {
        t: 7.75,
        base: () => clampIn(H().x + 1.85, 1.28, H().z + 5.65),
        look: () => [H().x - 0.10, 1.74, H().z - 0.95],
        fov: 46.0,
        lens: { focusBox: beat3HeroBox, aperture: 0.59, bgScale: 0.44, halation: 0.46, halationThreshold: 1.48, speedBlur: 0.10, letterbox: 1.0 },
      },

      // ── 7. 第四拍 · 藏锋破势 (7.75–8.85s): Standoff (7A: foreground 3/4 back crouch vs Shi Lei at 5.8–6.4m standoff) -> crisp cut on release (7B: side close-up horizontal 一闪 severing bolt & staggering Shi Lei!)
      {
        t: 7.75, cut: true,
        base: () => shot7Base(0.0),
        look: shot7Look,
        fov: 42.0,
        lens: { focusBox: actorsDuoBox, aperture: 0.58, bgScale: 0.52, maxBlur: 11.6, nearBoost: 1.18, halation: 0.42, halationThreshold: 1.50, speedBlur: 0.0, grain: 0.20, vignette: 0.20, letterbox: 1.0 },
      },
      {
        t: 8.40,
        base: () => shot7Base(1.0),
        look: shot7Look,
        fov: 40.0,
        lens: { focusBox: actorsDuoBox, aperture: 0.61, bgScale: 0.52, halation: 0.44, halationThreshold: 1.55, letterbox: 1.0 },
      },
      {
        t: 8.85,
        base: () => shot7Base(1.0),
        look: shot7Look,
        fov: 42.0,
        lens: { focusBox: actorsDuoBox, aperture: 0.61, bgScale: 0.48, halation: 0.42, halationThreshold: 1.55, letterbox: 1.0 },
      },

      // ── 8. 定格 (8.85–10.60s): Close low-angle upward hero hold (~9.5m from midpoint -> BOTH figures >= 22% screen height, clearly silhouetted against bright twilight sky & backlit rim lightning!) -> smooth push back to combat cam!
      {
        t: 8.85, cut: true,
        base: () => shot8Base(0.0),
        look: () => shot8Look(0.0),
        fov: 40.0, hold: true,
        lens: { focusBox: holdTerraceBox, aperture: 0.54, bgScale: 0.34, maxBlur: 11.2, bokehRim: 0.60, bokehHighlight: 1.65, nearBoost: 1.14, halation: 0.48, halationThreshold: 1.45, exposure: 1.0, speedBlur: 0.0, grain: 0.18, vignette: 0.18, letterbox: 1.0 },
      },
      {
        t: 9.85,
        base: () => shot8Base(1.0),
        look: () => shot8Look(1.0),
        fov: 38.5, hold: true,
        lens: { focusBox: holdTerraceBox, aperture: 0.53, bgScale: 0.34, halation: 0.46, exposure: 1.0, grain: 0.18, vignette: 0.18, letterbox: 1.0 },
      },
      {
        t: 10.60, base: 'normal', look: 'normal', fov: 'normal', hold: true,
        lens: { focusDist: 22, focusNear: 0, focusFar: 0, aperture: 0.0, bgScale: 1.0, halation: 0.0, anamorphic: 0.0, exposure: 1.0, heatHaze: 0.0, speedBlur: 0.0, grain: 0.0, vignette: 0.0, chroma: 0.0, letterbox: 0.0 },
      },
    ];

    // Deterministic optical impulses synchronized on the exact same clock!
    const impulses: CineShotImpulse[] = [
      // Cleave lightning strike (t = 1.62s)
      { kind: 'flare', at: 1.655, dur: 0.11, anamorphic: 1.85, anamorphicY: 0.56, halationBoost: 1.35, chroma: 0.85 },
      { kind: 'shockwave', at: 1.65, dur: 0.34, x: 0.50, y: 0.54, r0: 0.05, r1: 0.98, width: 0.072, amp: 0.028 },
      { kind: 'exposure', at: 1.67, dur: 0.40, target: 0.52, attack: 0.14 },
      // Cloud-interior directional lightning flash (t = 7.46s)
      { kind: 'flare', at: 7.46, dur: 0.14, anamorphic: 0.0, halationBoost: 0.85, chroma: 0.55 },
      { kind: 'exposure', at: 7.50, dur: 0.30, target: 0.72, attack: 0.15 },
      // Cloud-top breakout gentle light bloom right as sky opens behind Shi Lei (finishes before Beat 4 slash so zero whiteout!)
      { kind: 'exposure', at: 7.82, dur: 0.42, target: 1.18, attack: 0.24 },
      // Hard-brake shockwave expanding from terrace rim on Segment 8 Hero Hold arrival (t = 8.88s)!
      { kind: 'shockwave', at: 8.88, dur: 0.42, x: 0.48, y: 0.58, r0: 0.06, r1: 0.96, width: 0.078, amp: 0.026 },
      // Hero Hold staff-tip lightning bolts (if Beat 4 missed)
      { kind: 'flare', at: 9.06, dur: 0.10, anamorphic: 1.35, anamorphicY: 0.58, halationBoost: 0.75, chroma: 0.10 },
    ];

    this.cineShot.start(knots, { impulses, driveLens: true, skipAfter: 0.45 });
  }

  /** 28c: 统一控制挂载在地面 blocks 层的廊柱/殿柱与地面碎块池在云顶二阶段隐藏，杜绝悬空物。 */
  private setGroundBlockPiecesVisible(vis: boolean) {
    for (const p of this.hallPieces) p.g.visible = vis && p.state === 'idle';
    for (const p of this.cloisterPiecesW) p.g.visible = vis && p.state === 'idle';
    for (const p of this.cloisterPiecesE) p.g.visible = vis && p.state === 'idle';
    if (!vis) this.host.blocks.debris.clear();
  }

  /** 28c: 确保转阶段后的地面残局（劈成两半的大殿、塌掉的东西回廊、倒柱与地裂）始终就位且永不复原。 */
  private ensureGroundRuinsSettled(spawnGroundDebris = true) {
    if (this.p1Static) {
      this.activateDynamicPieces();
    }
    this.hallDropped = true;
    this.cloistersDropped = true;
    // 28i/28k: 严格使用与转阶段动画完全相同的 RUIN_POSES 及分段子件终位，确保转阶段结束与降落残局位置/角度差恒为 0
    const settleObj = (obj: THREE.Object3D | null, spec: RuinPosePair) => {
      if (!obj) return;
      const chunk = this.fallChunks.find(c => c.obj === obj);
      if (chunk) chunk.done = true;
      applyDeterministicTopple(obj, spec, 1.0, 2.2, 2.5);
    };
    settleObj(this.roofL, this.resolvedRoofLSpec);
    settleObj(this.roofR, this.resolvedRoofRSpec);
    settleObj(this.wingW, RUIN_POSES.wingW);
    settleObj(this.wingE, RUIN_POSES.wingE);
    if (this.cloisterRoofs.length >= 4) {
      for (let i = 0; i < 4; i++) {
        settleObj(this.cloisterRoofs[i], RUIN_POSES.cloisters[i]);
      }
    }
    for (const p of [...this.hallPieces, ...this.cloisterPiecesW, ...this.cloisterPiecesE]) {
      if (p.state === 'idle') {
        p.g.visible = false;
      }
    }
    if (spawnGroundDebris) {
      this.shiftCollapseFx.settleAllToRuins(this.host.heroPos(), this.host.bossPos());
    } else {
      this.host.blocks.debris.clear();
    }
    if (spawnGroundDebris && !this.groundCracksScarred) {
      this.groundCracksScarred = true;
      // 庭院地裂与塌落焦痕（留在地表永久可见）
      for (const [sx, sz, sr] of [
        [-5.2, -10.4, 1.8], [5.4, -10.4, 1.8],
        [-10.2, -4.4, 1.6], [10.2, -4.4, 1.6],
        [-6.8, 3.6, 1.5], [6.8, 3.6, 1.5],
        [0.0, -9.8, 1.7],
      ] as const) {
        this.host.blocks.scar(sx, sz, 'slam', { r: sr });
      }
    }
    this.hanYueWall.visible = true;
    this.pillarCrater.visible = true;
    this.pillarCrater.position.y = 0;
    this.shiftCollapseFx.group.visible = false;
    this.rubbleGroup.visible = spawnGroundDebris;
    this.rubbleSettled = spawnGroundDebris;
  }

  private setVistaGlowVisible(vis: boolean) {
    for (const g of [this.vistaNear, this.vistaMid, this.vistaFar]) {
      if (!g) continue;
      g.traverse(o => {
        if (o.name.endsWith('_glow')) o.visible = vis;
      });
    }
  }

  private vistaHasGlowVisible(): boolean {
    let any = false;
    for (const g of [this.vistaNear, this.vistaMid, this.vistaFar]) {
      if (!g || !g.visible) continue;
      g.traverse(o => {
        if (o.name.endsWith('_glow') && o.visible) any = true;
      });
    }
    return any;
  }

  private rebuildWoodFireClusters(t: number, shiftT = Infinity) {
    this.woodFireBatch.reset();
    const step = Math.floor(t * 12);
    const offset = this.pillarCrater.position.y;
    const ignition = timberIgnition(this.pillarCrater.visible, offset);
    this.activeWoodFires = 0;
    for (const c of this.woodFires) {
      const sc = c.scale * (c.owner === this.pillarCrater ? ignition : smooth((shiftT - c.start) / 0.32));
      c.active = sc > 0 && c.locate(this.nearDynamicGroup);
      if (!c.active) continue;
      this.activeWoodFires++;
      const { x, y, z } = c.pos;
      for (let k = 0; k < FIRE_TONGUES.length; k++) {
        const [ox, oz, hw, hK] = FIRE_TONGUES[k];
        const ph = step * 0.78 + c.phase + k * 1.45;
        const flick = 0.72 + 0.36 * (0.5 + 0.5 * Math.sin(ph));
        const h = (0.52 + 0.42 * hK) * sc * flick;
        const bx = x + ox * sc;
        const bz = z + oz * sc;
        // 底部焦红炭火层
        this.woodFireBatch.pushBounds(bx - hw * sc, y, bz - hw * sc, bx + hw * sc, y + h * 0.34, bz + hw * sc, 0xb83610, 0xd84c14, 0x7c2008);
        // 中段明橙火舌（顺雨风微偏）
        const lean = 0.08 * sc * (0.5 + 0.5 * Math.cos(ph * 0.9));
        this.woodFireBatch.pushBounds(bx - hw * 0.72 * sc + lean, y + h * 0.30, bz - hw * 0.72 * sc, bx + hw * 0.72 * sc + lean, y + h * 0.78, bz + hw * 0.72 * sc, 0xf0781c, 0xffa634, 0xc84612);
        // 尖端亮黄火花芯
        if (k < 3) {
          this.woodFireBatch.pushBounds(bx - hw * 0.40 * sc + lean * 1.4, y + h * 0.74, bz - hw * 0.40 * sc, bx + hw * 0.40 * sc + lean * 1.4, y + h, bz + hw * 0.40 * sc, 0xffd258, 0xfff0a0, 0xf08824);
        }
      }
    }
    this.woodFireBatch.commit();
  }

  /**
   * 28c/28d: 打完石雷后，石台顺着粗岩柱稳稳降回地面（2.45s 肉眼可见下降速度，无白闪切场），
   * 周围始终保持转阶段后的残破原貌（深黑地洞+翻土断砖、火只烧在倒塌木头上、地面绝不发光）。
   */
  startDescent() {
    if (!this.elevated && !this.shiftActive) {
      this.snapToGround();
      return;
    }
    if (this.shiftActive) this.skipShift();
    this.ensureGroundRuinsSettled(false);
    this.rubbleGroup.visible = true;
    this.rubbleSettled = true;
    this.shiftCollapseFx.group.visible = false;
    this.descentActive = true;
    this.descentT = 0;
    this.descentStartDist = Math.max(85.0, this.riseDist || 110.0);
    this.descentTouchedDown = false;
    this.lightning.clear();
    // 28d: 暴雨压灭荒野地火——彻底关闭周围谷地发光岩浆效果，只留深黑地洞与倒塌木头上的簇状木火！
    this.fireSea.setGroundGlow(0);
    this.setVistaGlowVisible(false);
    // 立即显露下方的深黑地洞与残破地面，让石台顺着粗岩柱一路降下来贴回地洞！
    this.nearDynamicGroup.visible = true;
    this.midDynamicGroup.visible = true;
    if (this.vistaNear) this.vistaNear.visible = true;
    if (this.vistaMid) this.vistaMid.visible = true;
    if (this.vistaFar) this.vistaFar.visible = true;
    this.fireLight.light.visible = true;
    this.fireLight.light.position.set(-12.0, 2.0, -5.8);
    this.fireLight.setBaseIntensity(2.4);
    this.woodFireLightW.position.y = 3.2;
    this.woodFireLightE.position.y = 3.2;
    this.woodFireLightW.intensity = 2.8;
    this.woodFireLightE.intensity = 2.4;
    this.woodFireBatch.mesh.visible = true;
    this.rebuildWoodFireClusters(this.blazeT);
    this.hallSmoke.mesh.visible = true;
    this.pitSmoke.mesh.visible = true;
    this.pitSparks.mesh.visible = true;
    this.fieldSmoke.mesh.visible = false;
    for (const hf of this.hallFireGlows) hf.mesh.visible = false;
    this.play.setRainIntensity(0.22);
    this.play.setLanternIntensity(0.82);
    this.applyRiseOffset(this.descentStartDist, 0, 'p1');
    audio.stopLoop('high_wind', 0.55);
    audio.stopLoop('firesea', 0.55);
    cue('spRockDescend', 0.92);
  }

  /** 落地定格（仅收尾状态，绝不销毁已劈裂的大殿/回廊，也不把场地恢复成一阶段完好原样；地面绝不发光）。 */
  snapToGround() {
    if (this.shifted) {
      this.ensureGroundRuinsSettled();
    }
    this.t2Runner.restoreGroundForDescent();
    this.fireSea.setGroundGlow(0);
    this.setVistaGlowVisible(false);
    this.pillarCrater.visible = true;
    this.pillarCrater.position.y = 0;
    this.shiftCollapseFx.group.visible = false;
    this.nearDynamicGroup.visible = true;
    this.midDynamicGroup.visible = true;
    if (this.vistaNear) this.vistaNear.visible = true;
    if (this.vistaMid) this.vistaMid.visible = true;
    if (this.vistaFar) this.vistaFar.visible = true;
    this.bellGroup.visible = false;
    this.play.setBellVisible(true);
    this.play.courtyardPropsGroup.visible = true;
    this.play.setLanternIntensity(0.88);
    this.play.setRainIntensity(0.10);
    this.fireLight.light.visible = true;
    this.fireLight.light.position.set(-12.0, 2.0, -5.8);
    this.fireLight.setBaseIntensity(2.3);
    this.woodFireLightW.position.y = 3.2;
    this.woodFireLightE.position.y = 3.2;
    this.woodFireLightW.intensity = 2.8;
    this.woodFireLightE.intensity = 2.4;
    this.woodFireBatch.mesh.visible = true;
    this.rebuildWoodFireClusters(this.blazeT);
    this.hallSmoke.mesh.visible = true;
    this.pitSmoke.mesh.visible = true;
    this.pitSparks.mesh.visible = true;
    this.fieldSmoke.mesh.visible = false;
    for (const hf of this.hallFireGlows) hf.mesh.visible = false;
    this.descentActive = false;
    this.descended = true;
    this.elevated = false;
    this.shiftActive = false;
    this.shifted = true;
    this.hideHoldFgClouds();
    this.hideHoldBoltGlow();
    this.hideMidAscentVisuals();
    this.resetFlungGrunts();
    this.resetMinionPoses();
    this.qte?.stop();
    this.qteChoreo.reset();
    this.cineShot.stop();
    CINE_LENS.reset();
    this.host.setHeroScriptPose(null);
    this.host.hideBossBanner?.();
    audio.hum(0);
    audio.stopLoop('high_wind', 0.25);
    audio.stopLoop('firesea', 0.25);
    audio.setSetpieceMusicGain(1.0, 0.35);
    bindSetpieceAudioClock(null);
    this.rushFx.clear();
    this.lightning.clear();

    for (const s of this.p1ColSolids) s.on = false;
    this.p1ColSolids = [];
    this.shiftCollapseFx.setStaticColliders(this.host.solids.list);
    this.resolveRoofCollapseTargets();
    this.clearClingingDebris();
    this.rubbleGroup.visible = true;
    this.rubbleSettled = true;

    // 落定地面 (y = 0)，云层散去，保留裂开的残殿、倒塌回廊、燃烧火海与地裂！
    this.applyRiseOffset(0, 30, 'p1');
    this.clouds.group.visible = false;
    this.skyCards.group.visible = false;
    this.volClouds.cfg.opacity = 0;
    this.volClouds.cfg.punchAmt = 0;
    this.volClouds.cfg.breakout = 0;
    this.volClouds.cfg.skyMood = 0;
    this.volClouds.cfg.stars = 0.25;
    this.pillarSkirt.visible = false;
    this.cloudColdRim.visible = false;
    this.pillarTintMat?.color.setHex(0xffffff);
    this.rushFx.setEnvTint(1, 1, 1);
    this.qteChoreo.setEnvTint(1, 1, 1);
    // 28c: 地裂靠地面真实碎裂焦痕 (blocks.scar) 与崩塌残垣表现，不亮白条边
    this.fractureRim.visible = false;
    this.p2WarmRim.visible = false;
    this.actorRimLight.intensity = 0;
    this.p2RimLightN.intensity = 0;
    this.fireLight.setBaseIntensity(4.6);
    this.setMoodState('base');
    if (this.p2FlashT > 0) {
      this.p2FlashT = 0;
      GRADE.exposure = this.p2BaseExp;
    }
    GRADE.flash = 0;
    GRADE.impact = 0;
  }

  private clearWarns() {
    for (const t of this.warnTeles) t.dispose();
    this.warnTeles = [];
  }

  private fireCleaveLightning() {
    this.cleaveFired = true;
    this.volClouds.flashAt(0.0, this.volClouds.cfg.cloudY + 14.0, -32.0, 2.3, 58.0, 0.34);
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
      sound: false,
      shakeAmt: 0.65,
      groundArcs: true,
      groundArcCount: 5,
      groundArcReach: 4.8,
      conduct: true,
      charWood: false, // roof collapses 0.26s later so don't leave a static char pad floating in mid-air at y=4.4!
      lightIntensity: 16.0,
    });
    // Loudest hit of the entire setpiece on the exact flash-white frame: thunder_near (primary) + layered arc_zap!
    audio.playSetpiece('ub_sp_thunder_near_', { gain: 1.08, pickIdx: 0, tag: 'cleave_thunder', note: 'cleave_flash_peak' });
    audio.playSetpiece('ub_sp_arc_zap_', { gain: 0.56, pickIdx: 0, note: 'cleave_flash_arc' });
    shake(0.65 * TUNE.shake);
    // Trigger wood burning collapse on the split hall rafters (char -> sag -> snap glowing ember chunks!)
    this.burnWood.spawnBeam(-2.4, 5.2, -13.6, 2.2, 0.24, 0.28, 0.4);
    this.burnWood.spawnBeam( 2.4, 5.2, -13.6, 2.2, 0.24, 0.28, 0.4);
    const burstN = Math.max(8, Math.round(effectLimit(18)));
    this.host.blocks.debris.burst(V3(0, 6.2, -14.2), [HC.tile, HC.tileD, HC.char, HC.wood, 0xffa828], {
      n: burstN, big: 6, speed: 6.2, up: 4.8, spread: 2.0, size: 0.14, floor: 0,
    });
  }

  private dropMainHall() {
    this.hallDropped = true;
    this.activateDynamicPieces();
    this.clearWarns();
    shake(0.46 * TUNE.shake);

    if (this.roofL && this.roofR && this.wingW && this.wingE) {
      // 28c: 劈开的重檐大殿与东西侧翼真实按重力砸落到残殿台基与地面上（绝不悬在半空），打完落回地面后仍保持劈裂塌落状态！
      this.fallChunks.push(
        { obj: this.roofL, vel: V3(-3.35, 0.75, 0.40), rotVel: V3(0.30, -0.14,  0.74), floorY: 0.72, done: false, scars: [-5.2, -10.6] },
        { obj: this.roofR, vel: V3( 3.35, 0.75, 0.40), rotVel: V3(0.30,  0.14, -0.74), floorY: 0.72, done: false, scars: [ 5.4, -10.4] },
        { obj: this.wingW, vel: V3(-0.85, 0.20, 0.16), rotVel: V3(0.14,  0.06,  0.26), floorY: 0.35, done: false },
        { obj: this.wingE, vel: V3( 0.85, 0.20, 0.16), rotVel: V3(0.14, -0.06, -0.26), floorY: 0.35, done: false },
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
    cue('bell', 0.72);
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
    if (this.cloisterRoofs.length >= 4) {
      this.fallChunks.push(
        { obj: this.cloisterRoofs[0], vel: V3( 2.2, 0.5, -0.3), rotVel: V3( 0.45,  0.25, -1.65), floorY: 0.38, done: false },
        { obj: this.cloisterRoofs[1], vel: V3( 2.6, 0.4,  0.4), rotVel: V3(-0.35,  0.20, -1.55), floorY: 0.38, done: false, scars: [-10.6, -4.4] },
        { obj: this.cloisterRoofs[2], vel: V3(-2.2, 0.5, -0.3), rotVel: V3( 0.45, -0.25,  1.65), floorY: 0.38, done: false },
        { obj: this.cloisterRoofs[3], vel: V3(-2.6, 0.4,  0.4), rotVel: V3(-0.35, -0.20,  1.55), floorY: 0.38, done: false, scars: [ 10.6, -4.4] },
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

  setQteMode(mode: SetpieceQteMode) {
    this.qteMode = mode;
    this.qte?.setDebugMode(mode);
  }

  qteHudState(): SetpieceQteHudState | null {
    if (this.t2Runner.active) return this.t2Runner.qteHudState();
    return this.shiftActive && this.qte?.active ? this.qte.hudState() : null;
  }

  renderQteOverlay(btnAnchors: Record<BtnName, { x: number; y: number; size: number }>) {
    this.qte?.renderOverlay(btnAnchors);
  }

  update(realDt: number, skipPressed: boolean, qteInput?: SetpieceQteInputSnap) {
    if (this.t2Runner.active) {
      const prevT = this.t2Runner.shiftT;
      this.t2Runner.step(realDt, qteInput);
      const dtEff = Math.max(0.001, this.t2Runner.shiftT - prevT);
      const wasShifted = this.shifted;
      this.shiftT = this.t2Runner.shiftT;
      this.shiftActive = this.t2Runner.active;
      this.shifted = this.t2Runner.shifted;
      this.elevated = this.t2Runner.shifted;
      if (!wasShifted && this.shifted) {
        this.p2BoltTimer = 4.2;
        this.play.restoreGameplayMarkersAfterShift();
      }
      this.p2Riders.step(dtEff, {
        shiftActive: this.shiftActive,
        shiftT: this.shiftT,
        elevated: this.elevated,
        descended: this.descended,
      });
      if (this.t2Runner.pendingCameraCut) {
        this.pendingCameraCut = true;
        this.t2Runner.pendingCameraCut = false;
      }
      this.lightning.update(dtEff);
      this.volClouds.update(dtEff);
      const useVolNow = this.volClouds.isVolumetricActive();
      this.clouds.group.visible = false;
      this.skyCards.group.visible = !this.cloudsForcedOff && !this.descended;
      this.skyCards.setLowFallback(!useVolNow && !this.cloudsForcedOff && !this.descended, this.volClouds.cfg.mode > 0.5, this.volClouds.cfg.mode > 1.5);
      this.skyCards.setSkyMood(this.volClouds.cfg.skyMood);
      const cardBaseY = this.volClouds.cfg.mode > 1.5 ? -36.0 : (this.volClouds.cfg.mode > 0.5 ? -8.0 : -this.riseDist * 0.92);
      this.skyCards.update(dtEff, cardBaseY, this.volClouds.cfg.punchAmt, worldCamera.position);
      return;
    }
    // Shared single clock: when QTE chain is active during the ascent, EVERYTHING (camera spline, CineLens,
    // clouds, wildfire sea, smoke, sparks, lightning, debris & hero actions) slows to 0.15x / freezes 0.06s in unison!
    let dt = realDt;
    if (this.shiftActive && this.frozenShiftT == null && this.qte?.active && qteInput) {
      const step = this.qte.step(realDt, this.shiftT, qteInput);
      if (step.skipped) {
        this.skipShift();
        return;
      }
      dt = step.simDt;
    }
    this.blazeT += dt;
    if (!this.shifted && !this.shiftActive) {
      this.t2Runner.recordPreShiftActors();
    }
    if (!this.shifted && !this.shiftActive && this.blazeT > 0.35) {
      this.t2Runner.prewarmGeometry();
    }
    if (!this.shifted && !this.shiftActive && this.blazeT > 0.70) {
      this.prewarmDynamicPieces();
    }
    this.fireSea.update(dt, worldCamera.position, this.smokeSpecs);
    this.fieldSmoke.update(dt);
    this.burnWood.update(dt);
    this.volClouds.update(dt);
    const useVolNow = this.volClouds.isVolumetricActive();
    this.clouds.group.visible = false;
    this.skyCards.group.visible = !this.cloudsForcedOff && !this.descended;
    this.skyCards.setLowFallback(!useVolNow && !this.cloudsForcedOff && !this.descended, this.volClouds.cfg.mode > 0.5, this.volClouds.cfg.mode > 1.5);
    this.skyCards.setSkyMood(this.volClouds.cfg.skyMood);
    // Horizon card ring drops aggressively during vertical ascent so the distant ridge & orange glow sink steadily off-screen!
    const cardBaseY = this.volClouds.cfg.mode > 1.5 ? -36.0 : (this.volClouds.cfg.mode > 0.5 ? -8.0 : -this.riseDist * 0.92);
    this.skyCards.update(dt, cardBaseY, this.volClouds.cfg.punchAmt, worldCamera.position);
    // Sync continuous atmospheric perspective, valley foot mist, aerial fire haze, stage-edge mist & distant rain veil
    {
      const sm = this.volClouds.cfg.skyMood;
      const p1W = clamp01(1.0 - sm);
      const clW = 1.0 - Math.min(1.0, Math.abs(sm - 1.0));
      const topW = clamp01(sm - 1.0);
      const hR = 0.007 * p1W + 0.015 * clW + 0.028 * topW;
      const hG = 0.008 * p1W + 0.022 * clW + 0.044 * topW;
      const hB = 0.010 * p1W + 0.034 * clW + 0.068 * topW;
      this.fireSea.setHazeColor(hR, hG, hB);
      const wetPost = this.descentActive || this.descended;
      const valleyWorldY = TEMPLE_VALLEY_Y + (this.vistaMid ? this.vistaMid.position.y : 0);
      updateTempleVistaAtmos([this.vistaNear, this.vistaMid, this.vistaFar], worldCamera.position, wetPost ? {
        hazeCol: [0.010, 0.014, 0.022],
        footMistCol: [0.012, 0.016, 0.024],
        valleyY: valleyWorldY,
        hazeDensity: 0.0115,
        footMistAmt: 0.35,
        keyCol: [0.16, 0.20, 0.28],
        ambSky: [0.06, 0.08, 0.12],
        ambGround: [0.018, 0.022, 0.030],
      } : {
        hazeCol: [hR, hG, hB],
        footMistCol: [
          0.056 * p1W + 0.016 * clW + 0.036 * topW,
          0.024 * p1W + 0.024 * clW + 0.056 * topW,
          0.008 * p1W + 0.038 * clW + 0.084 * topW,
        ],
        valleyY: valleyWorldY,
        hazeDensity: 0.0082 * p1W + 0.0120 * clW + 0.0052 * topW,
        footMistAmt: 0.58 * p1W + 0.45 * clW + 0.58 * topW,
        keyCol: [
          0.54 * p1W + 0.18 * clW + 0.48 * topW,
          0.36 * p1W + 0.26 * clW + 0.58 * topW,
          0.20 * p1W + 0.38 * clW + 0.72 * topW,
        ],
        ambSky: [
          0.068 * p1W + 0.08 * clW + 0.20 * topW,
          0.074 * p1W + 0.12 * clW + 0.28 * topW,
          0.092 * p1W + 0.18 * clW + 0.42 * topW,
        ],
        ambGround: [
          0.24 * p1W + 0.04 * clW + 0.12 * topW,
          0.095 * p1W + 0.06 * clW + 0.11 * topW,
          0.020 * p1W + 0.09 * clW + 0.13 * topW,
        ],
      });
      // Stage-edge mist dissolve appears smoothly once above the clouds (dissolves the Clifftop Altar edge organically into the moonlit cloud sea!)
      const mistAmt = this.descended ? 0 : (this.elevated ? 1.0 : smooth((sm - 1.35) / 0.65));
      this.stageEdgeMist.visible = mistAmt > 0.02;
      if (this.stageEdgeMist.visible) {
        for (const sp of this.stageEdgeMistPanels) {
          const drift = Math.sin(this.blazeT * 0.28 + sp.phase) * 2.2;
          sp.mesh.position.x = sp.baseX + drift;
          (sp.mesh.material as THREE.MeshBasicMaterial).opacity = sp.baseOp * mistAmt * (0.86 + 0.14 * Math.sin(this.blazeT * 0.55 + sp.phase));
        }
      }
      // Distant storm rain veil visible during Phase 1 & early liftoff, fading cleanly before cloud punch (subtle so quad border never reads as a straight edge)
      const rainVis = this.descended || this.elevated ? 0 : clamp01(p1W * (1.0 - this.riseDist / 95.0));
      this.distantRainVeil.visible = rainVis > 0.02;
      if (this.distantRainVeil.visible) {
        this.distantRainVeil.position.y = -this.riseDist * 0.52;
        for (let i = 0; i < this.distantRainVeilMats.length; i++) {
          this.distantRainVeilMats[i].opacity = (0.06 + 0.015 * Math.sin(this.blazeT * 0.6 + i * 1.7)) * rainVis;
        }
      }
    }
    this.lightning.update(dt);
    this.fireLight.update(dt);
    const inCombatView = !this.introActive && !this.shiftActive && !this.descentActive && !this.descended;
    this.play.update(dt, inCombatView);
    this.p2Riders.step(dt, {
      shiftActive: this.shiftActive,
      shiftT: this.shiftT,
      elevated: this.elevated,
      descended: this.descended,
    });

    // 28b: 一阶段天色随石雷血量 (100% -> 66%) 从暖低黄昏连续压暗到墨黑暴雨夜（留住院内暖灯与远火）
    if (!this.shifted && !this.shiftActive && !this.introActive && !this.descended && this.baseMood && this.stormDarkMood) {
      if (!this.savedP1Grade) {
        this.savedP1Grade = { sat: GRADE.sat, exposure: GRADE.exposure };
      }
      const sk = this.play.getP1StormProgress();
      if (Math.abs(sk - this.lastP1StormK) > 0.008) {
        this.lastP1StormK = sk;
        this.activeMoodKey = null;
        applyMood(this.baseMood, this.stormDarkMood, Math.pow(sk, 1.25));
        GRADE.sat = this.savedP1Grade.sat * (0.94 - sk * 0.28);
        GRADE.exposure = this.savedP1Grade.exposure * (0.96 - sk * 0.08);
        this.volClouds.cfg.opacity = 0.30 + sk * 0.24;
        this.volClouds.cfg.fireGlow = Math.max(0.28, 0.58 - sk * 0.26);
        this.volClouds.cfg.duskRim = Math.max(0.02, 0.48 - sk * 0.45);
        this.volClouds.cfg.cloudY = 23.5 - sk * 5.0;
        this.volClouds.cfg.moonVis = 0;
        // 院内与麦田暖火留作唯一暖色，天越黑越凸显暖光对比
        this.fireLight.setBaseIntensity(2.4 + sk * 1.4);
      }
    } else if (this.savedP1Grade && (this.shifted || this.shiftActive || this.descended)) {
      GRADE.sat = this.savedP1Grade.sat;
      GRADE.exposure = this.savedP1Grade.exposure;
      this.savedP1Grade = null;
    }

    // Emit buoyant rising sparks from live burning cells on the wildfire map!
    this.sparkAcc += dt;
    if (this.sparkAcc >= 0.08) {
      this.sparkAcc = 0;
      const pt = this.fireSea.sampleBurningPoint();
      if (pt) {
        this.fieldSparks.emit(V3(pt[0], TEMPLE_VALLEY_Y + 0.9, pt[1]), { count: 2, spread: 2.8, size: 0.11, life: 2.6, vy0: 2.2 });
      }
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
        }
      }
    }

    // ---------------------------------------------------------------- Intro Reveal & Boss Statue Plunge Intro
    this.bossIntro.updateWatcher(dt, this.host.heroPos());
    this.bossIntro.step(dt, skipPressed);
    this.rainPuddle.setOpacity(this.shiftActive || this.elevated ? 0 : 1);
    this.rainPuddle.setFlash(this.bossIntro.getPuddleFlash());
    if (this.introActive) {
      this.introT += dt;
      if ((skipPressed && this.introT > 0.25) || this.introT >= this.introDur) {
        this.introActive = false;
      }
    }

    // ---------------------------------------------------------------- 10.6s Vertical Ascent Setpiece ("石台拔起，冲进雷云")
    if (this.shiftActive) {
      const wasZero = this.shiftT === 0;
      if (this.frozenShiftT != null) this.shiftT = this.frozenShiftT;
      else this.shiftT += dt;
      if (wasZero && this.shiftT > 0) syncSetpieceAudioEpoch(this.shiftT);
      this.host.setHeroInv(30);
      // When QTE chain is active, single taps are QTE inputs (only long-press skip via qte.step skips!).
      if (!this.qte?.active && skipPressed && this.shiftT > 0.45) {
        this.skipShift();
        return;
      }

      const t = this.shiftT;
      this.cineShot.setTime(t);
      if (this.cineShot.pollCut()) {
        this.pendingCameraCut = true;
        this.camHeroAnchor.copy(this.host.heroPos());
      }
      this.qteChoreo.update(dt, t);
      // Smoothly whip-pan camera anchor to follow Hero's Beat-1 dash & track Beat-2 jump height!
      const liveHero = this.host.heroPos();
      const followRate = (t >= 2.60 && t < 4.20) ? 22.0 : 20.0;
      const alphaH = this.pendingCameraCut ? 1.0 : Math.min(1.0, dt * followRate);
      this.camHeroAnchor.lerp(liveHero, alphaH);
      const targetJumpY = this.qteChoreo.heroJumpY();
      this.camJumpY += (targetJumpY - this.camJumpY) * Math.min(1.0, dt * 16.0);
      // On cut into Shot 7 Standoff (t >= 7.75s), step Shi Lei forward from the far north steps (-8.8) into crisp 5.8–6.4m standoff spacing (4–7m rule)!
      if (t >= 7.75 && !this.bossSteppedForBeat4) {
        this.bossSteppedForBeat4 = true;
        const baStep = this.host.bossActor();
        if (baStep) {
          const sx = Math.max(-4.2, Math.min(4.2, liveHero.x - 1.1));
          const sz = Math.max(-8.2, Math.min(-3.4, liveHero.z - 6.1));
          baStep.home.set(sx, 0, sz);
          baStep.root.position.set(sx, 0, sz);
        }
      }
      // Crisp hard cut from Beat-4 Standoff (7A) to Hero Side Close-Up (7B) the exact frame Beat 4 resolves!
      if (t >= 7.75 && t < 8.85 && !this.beat4SideCutDone && this.qteChoreo.isBeat4Resolved()) {
        this.beat4SideCutDone = true;
        this.pendingCameraCut = true;
        this.camHeroAnchor.copy(liveHero);
      }
      // Hide old 230m-camera foreground wisps (near-rim Hero Hold uses live volumetric cloud collar + rim debris!)
      this.hideHoldFgClouds();
      // Keep Shi Lei actively performing throughout the ascent (raising staff, slamming, sweeping, shocked by Beat 3 split, staggering after Beat 4!)
      const ba = this.host.bossActor();
      if (ba && !this.qteChoreo.applyBossStaggerPose(ba, t)) {
        applyBossChannelPose(ba, t, this.qteChoreo.isBeat3Shocking() ? this.qteChoreo.beat3ShockAge() : 0, this.qteChoreo.bossCtrl);
      }
      // Animate every on-terrace humanoid minion stumbling, crouching & gripping the stone slabs,
      // and visually tuck any minion sitting directly between the near camera and Hero out of the sightline cone!
      const mins = this.host.minions?.();
      if (mins && mins.length) {
        const cp = worldCamera.position;
        const segX = liveHero.x - cp.x;
        const segZ = liveHero.z - cp.z;
        const segL2 = segX * segX + segZ * segZ;
        for (const m of mins) {
          applyMinionSetpiecePose(m.a, t, m.id);
          if (segL2 > 1.0) {
            const mx = m.pos.x - cp.x;
            const mz = m.pos.z - cp.z;
            const proj = (mx * segX + mz * segZ) / segL2;
            if (proj > -0.15 && proj < 1.05) {
              const px = cp.x + segX * proj;
              const pz = cp.z + segZ * proj;
              const dist = Math.hypot(m.pos.x - px, m.pos.z - pz);
              if (dist < 2.8) {
                const invL = 1 / Math.sqrt(segL2);
                const rx = -segZ * invL;
                const rz = segX * invL;
                const side = ((m.pos.x - px) * rx + (m.pos.z - pz) * rz) >= 0 ? 1 : -1;
                const push = (2.8 - dist) + 0.8;
                m.a.body.position.x += rx * side * push;
                m.a.body.position.z += rz * side * push;
              }
            }
          }
        }
      }
      // Step 2 visual-only tumbling Yellow Turban grunts flung off the terrace edge during Liftoff!
      for (const fg of this.flungGrunts) {
        if (!fg.launched && t >= fg.releaseT && t < 6.8) {
          fg.launched = true;
          fg.mesh.visible = true;
          fg.mesh.position.copy(fg.startPos);
          fg.vel.set(fg.startPos.x > 0 ? 4.8 : -5.2, 3.6, 5.0);
        }
        if (fg.launched && fg.mesh.visible) {
          fg.vel.y -= 22.0 * dt;
          fg.mesh.position.addScaledVector(fg.vel, dt);
          fg.mesh.rotation.x += fg.rotVel.x * dt;
          fg.mesh.rotation.y += fg.rotVel.y * dt;
          fg.mesh.rotation.z += fg.rotVel.z * dt;
          if (fg.mesh.position.y < -65 || t >= 6.8) fg.mesh.visible = false;
        }
      }
      // Keep Liu Bai & Shi Lei crisply rim-lit in close-up; during 5.20..7.80s keep dark slate contrast with saturated cold electric lights!
      const hp = this.host.heroPos();
      if (t >= 5.20 && t < 6.55) {
        const b2Flash = this.qteChoreo.beat2FlashPower();
        this.actorRimLight.color.setHex(0x64beff);
        this.actorRimLight.distance = 18;
        this.actorRimLight.position.set(hp.x + 2.2, 3.0, hp.z + 1.0);
        this.actorRimLight.intensity = 3.2 + b2Flash * 7.5;
        this.pillarTintMat?.color.setHex(0xffffff);
        this.rushFx.setEnvTint(1, 1, 1);
        this.qteChoreo.setEnvTint(1, 1, 1);
        this.cloudColdRim.visible = false;
        this.hideHoldBoltGlow();
      } else if (t >= 6.55 && t < 7.80) {
        this.actorRimLight.color.setHex(0x6ac2ff);
        this.actorRimLight.distance = 18;
        this.actorRimLight.position.set(hp.x - 1.2, 3.2, hp.z - 1.6);
        const beat3Flash = this.qteChoreo.beat3LightPower();
        const flashK = Math.max(
          beat3Flash,
          (t >= 7.45 && t < 7.60)
            ? (t < 7.52 ? 1.0 : Math.max(0, 1.0 - (t - 7.52) / 0.08))
            : 0.0,
        );
        this.actorRimLight.intensity = 3.6 + flashK * 9.5;
        const silAmt = t < 6.62 ? 0.0
          : t < 6.92 ? smooth((t - 6.62) / 0.30)
          : t < 7.60 ? 1.0
          : 1.0 - smooth((t - 7.60) / 0.20);
        const tr = Math.min(1.0, (1.0 - silAmt * 0.62) + flashK * 0.28);
        const tg = Math.min(1.0, (1.0 - silAmt * 0.58) + flashK * 0.30);
        const tb = Math.min(1.0, (1.0 - silAmt * 0.38) + flashK * 0.40);
        this.pillarTintMat?.color.setRGB(tr, tg, tb);
        this.rushFx.setEnvTint(tr, tg, tb);
        this.qteChoreo.setEnvTint(tr, tg, tb);
        this.cloudColdRim.visible = flashK > 0.20;
        this.hideHoldBoltGlow();
      } else {
        this.pillarTintMat?.color.setHex(0xffffff);
        this.rushFx.setEnvTint(1, 1, 1);
        this.qteChoreo.setEnvTint(1, 1, 1);
        this.cloudColdRim.visible = false;
        // Hero Hold (8.85..10.2s): dramatic backlit rim illumination & storm bolt glow so BOTH Hero & Shi Lei pop sharply in low-angle silhouette!
        const bp = this.host.bossPos() ?? V3(1.0, 0, -5.0);
        let holdGlow = 0;
        if (t >= 8.85 && t < 9.95) {
          for (const st of [8.95, 9.38]) {
            const dtS = t - st;
            if (dtS >= 0 && dtS < 0.36) {
              const gPulse = dtS < 0.08 ? 1.0 : Math.max(0.32, 1.0 - (dtS - 0.08) / 0.28);
              if (gPulse > holdGlow) holdGlow = gPulse;
            }
          }
          if (holdGlow === 0 && t >= 8.85 && t <= 9.85) holdGlow = 0.42;
        }
        if (holdGlow > 0.02) {
          const mx = (hp.x + bp.x) * 0.5;
          const mz = (hp.z + bp.z) * 0.5;
          this.actorRimLight.color.setHex(0xdce6ff);
          this.actorRimLight.distance = 38;
          this.actorRimLight.position.set(mx - 1.2, 4.2, mz - 4.8);
          this.actorRimLight.intensity = 9.0 + holdGlow * 20.0;

          if (!this.qteChoreo.bossStaggered) {
            this.holdBoltHaloCol.visible = true;
            this.holdBoltHaloCol.position.set(bp.x - 4.5, 16.5, bp.z - 4.5);
            this.holdBoltHaloCol.rotation.z = 0.22;
            (this.holdBoltHaloCol.material as THREE.MeshBasicMaterial).opacity = 0.28 * holdGlow;

            this.holdBoltHaloTip.visible = true;
            this.holdBoltHaloTip.position.set(bp.x, 3.0, bp.z - 0.4);
            (this.holdBoltHaloTip.material as THREE.MeshBasicMaterial).opacity = 0.32 * holdGlow;
          } else {
            this.holdBoltHaloCol.visible = false;
            this.holdBoltHaloTip.visible = false;
          }
          this.holdPillarBoltLit.mesh.visible = false;
        } else {
          this.hideHoldBoltGlow();
          this.actorRimLight.color.setHex(0xd6d2ff);
          this.actorRimLight.distance = 26;
          this.actorRimLight.position.set((hp.x + (ba?.root.position.x ?? 1.0)) * 0.5, 4.2, (hp.z + (ba?.root.position.z ?? -6.0)) * 0.5 + 2.5);
          this.actorRimLight.intensity = t < 2.4 ? 1.8 : t < 6.9 ? 3.2 : 3.4;
        }
      }
      this.p2WarmRim.visible = false;
      this.p2RimLightN.intensity = t >= 8.30 ? 3.2 : 0.0;

      // ── PHASE 1: OMEN (0.0 – 1.62s) ──
      // Shi Lei's torn-throat first shout ("苍天已死——！") finishes cleanly before the 0.25s breath of silence!
      if (!this.audioCangtianDone && t >= 0.06) {
        this.audioCangtianDone = true;
        syncSetpieceAudioEpoch(t);
        saySetpieceVoice('chulei', 'sp_temple_cangtian', 0.95);
        this.host.onBossShout?.('cangtian', 1.32);
      }
      // Three far-to-near lightning bolts hitting the wheatfield — silent on flash frame, delayed thunder arrives by distance, louder each bolt!
      if (!this.omenBoltFired[0] && t >= 0.18) {
        this.omenBoltFired[0] = true;
        this.clouds.pulseInternal(17);
        this.volClouds.flashAt(-42, CLOUD_START_Y + 14, -96, 2.1, 52, 0.32);
        this.fireSea.igniteAt(-42, -96, 14.0);
        this.lightning.strike({
          from: V3(-42, CLOUD_START_Y, -98), to: V3(-42, TEMPLE_VALLEY_Y + 0.5, -96),
          seed: 3101, thickness: 0.34, branches: 3, restrikes: 2,
          screenFlash: false, sound: false,
          groundArcs: false, conduct: false, lightIntensity: 0,
        });
      }
      if (!this.omenBoltFired[1] && t >= 0.66) {
        this.omenBoltFired[1] = true;
        this.clouds.pulseInternal(18);
        this.volClouds.flashAt(34, CLOUD_START_Y + 12, -58, 2.2, 50, 0.32);
        this.fireSea.igniteAt(34, -58, 13.0);
        this.lightning.strike({
          from: V3(34, CLOUD_START_Y, -60), to: V3(34, TEMPLE_VALLEY_Y + 0.5, -58),
          seed: 3102, thickness: 0.32, branches: 3, restrikes: 2,
          screenFlash: true, flashStrength: 0.35, sound: false,
          groundArcs: false, conduct: false, lightIntensity: 6.0,
        });
      }
      if (!this.omenBoltFired[2] && t >= 1.12) {
        this.omenBoltFired[2] = true;
        this.clouds.pulseInternal(2);
        this.volClouds.flashAt(-10, CLOUD_START_Y + 10, -30, 2.3, 46, 0.30);
        this.fireSea.igniteAt(-10, -30, 12.0);
        this.lightning.strike({
          from: V3(-10, CLOUD_START_Y, -28), to: V3(-10, TEMPLE_VALLEY_Y + 1.0, -28),
          seed: 3103, thickness: 0.30, branches: 3, restrikes: 2,
          screenFlash: true, flashStrength: 0.18, sound: false,
          groundArcs: true, groundArcCount: 3, groundArcReach: 4.0, conduct: false, lightIntensity: 10.0,
        });
      }
      // Distance-delayed thunder arrivals (far1 +0.72s -> 0.90s, far2 +0.44s -> 1.10s, mid3 +0.16s -> 1.28s; rising gain!)
      if (!this.audioOmenDone[0] && t >= 0.90) {
        this.audioOmenDone[0] = true;
        audio.playSetpiece('ub_sp_thunder_far_', { gain: 0.32, pickIdx: 0, tag: 'omen_thunder', note: 'omen_far_1_delayed' });
        shake(0.18 * TUNE.shake);
      }
      if (!this.audioOmenDone[1] && t >= 1.10) {
        this.audioOmenDone[1] = true;
        audio.playSetpiece('ub_sp_thunder_far_', { gain: 0.44, pickIdx: 1, tag: 'omen_thunder', note: 'omen_far_2_delayed' });
        shake(0.28 * TUNE.shake);
      }
      if (!this.audioOmenDone[2] && t >= 1.28) {
        this.audioOmenDone[2] = true;
        audio.playSetpiece('ub_sp_thunder_mid_', { gain: 0.58, pickIdx: 0, tag: 'omen_thunder', note: 'omen_mid_3_delayed' });
        shake(0.36 * TUNE.shake);
      }
      // 0.25s near-total breath of silence right before the main cleave lightning (1.37s -> 1.62s)!
      if (!this.audioSilenceDone && t >= 1.37) {
        this.audioSilenceDone = true;
        audio.setSetpieceMusicGain(0.0001, 0.04);
        audio.cutSetpieceTag('omen_thunder', 0.045);
      }
      // Creeping orthogonal electric arcs racing around the ENTIRE courtyard stone perimeter!
      if (!this.perimeterTraced && t >= 0.48) {
        this.perimeterTraced = true;
        const x0 = PLAY.x0 + 0.4, x1 = PLAY.x1 - 0.4, z0 = PLAY.z0 + 0.3, z1 = PLAY.z1 - 0.3;
        this.lightning.spawnPerimeterTrace([[0, z0], [x0, z0], [x0, z1], [0, z1]], { y: 0.09, stepMs: 22, holdS: 1.15, thick: 0.12 });
        this.lightning.spawnPerimeterTrace([[0, z0], [x1, z0], [x1, z1], [0, z1]], { y: 0.09, stepMs: 22, holdS: 1.15, thick: 0.12 });
      }

      // ── PHASE 2: CLEAVE (1.62 – 2.40s) ──
      if (!this.cleaveFired && t >= 1.62) this.fireCleaveLightning();
      // 3 sparse light ground electric arcs over the 1s following the main strike (never machine-gunning!)
      if (!this.audioArcsDone[0] && t >= 1.88) {
        this.audioArcsDone[0] = true;
        audio.playSetpiece('ub_sp_arc_zap_', { gain: 0.24, pickIdx: 1, note: 'ground_arc_1' });
      }
      if (!this.audioArcsDone[1] && t >= 2.14) {
        this.audioArcsDone[1] = true;
        audio.playSetpiece('ub_sp_arc_zap_', { gain: 0.20, pickIdx: 2, note: 'ground_arc_2' });
      }
      if (!this.audioArcsDone[2] && t >= 2.38) {
        this.audioArcsDone[2] = true;
        audio.playSetpiece('ub_sp_arc_zap_', { gain: 0.18, pickIdx: 0, note: 'ground_arc_3' });
      }
      if (!this.hallDropped && t >= 1.88) this.dropMainHall();
      if (!this.bellStruck && t >= 1.96) this.strikeBell();
      if (!this.cloistersDropped && t >= 2.04) this.dropCloisters();
      if (t >= 1.92 && t < 3.25) this.fractureRim.visible = true;
      else if (t >= 3.25) this.fractureRim.visible = false;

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

      // ── PHASE 3: ONE-TAKE CONTINUOUS PULL-BACK ASCENT (2.4 – 9.7s -> smooth push-in 9.7 – 10.6s, ZERO hard cuts!) ──
      //   2.40–4.30s: Liftoff — camera pulls south outside south gate & drops nearly level; south rock wall emerges layer-by-layer!
      //   4.30–6.90s: Acceleration — continues pulling back/up; terrace shrinks to ~1/4 width at upper-left third; pillar = vertical axis; wildfire map opens below!
      //   6.90–8.30s: Cloud Punch — cloud belly sweeps down over frame; layered lavender wisps rush down; terrace + pillar silhouette rim-lit by 2 lightning flashes!
      //   8.30–9.70s: Hard Brake + 0.9s Hero Hold — farthest telephoto frame (fov 30), terrace at upper-left third, crater in lower-right, giant cloud peak upper-right!
      //   9.70–10.60s: Smooth ease-in-out push back into Phase-2 combat camera!
      let dist = 0;
      let cloudMode: CloudMode = 'p1';
      let cloudY = CLOUD_START_Y;
      let midYOverride: number | undefined;
      this.brakeOvershootY = 0;
      const vc = this.volClouds.cfg;
      vc.opacity = 1.0;

      // Track 8 near-camera storyboard segments cleanly
      this.activeCamShot = t < 1.60 ? 0 : t < 2.60 ? 1 : t < 4.20 ? 2 : t < 5.20 ? 3 : t < 6.55 ? 4 : t < 7.75 ? 5 : t < 8.85 ? 6 : 7;

      if (t >= 6.55 && this.clingSlabs.length) this.clearClingingDebris();
      if (t < 2.40) {
        cloudY = 20.0;
        vc.punchAmt = 0;
        vc.breakout = 0;
        vc.fireGlow = 0.90;
        vc.duskRim = 0.25;
        vc.skyMood = 0;
        vc.stars = 0.15;
      } else if (t >= 2.40 && t < 4.20) {
        // 3a. LIFTOFF & BEAT 1 (2.40 – 4.20s): terrace tears loose and climbs 54m so the horizon & fire valley visibly drop behind Hero!
        if (!this.clingSpawned) this.spawnClingingDebris();
        const u = (t - 2.40) / 1.80;
        dist = 54.0 * Math.pow(u, 1.38);
        midYOverride = -(4.0 + 58.0 * Math.pow(u, 1.40));
        cloudMode = 'p1';
        cloudY = 20.0 - u * 5.2;
        vc.punchAmt = 0;
        vc.breakout = 0;
        vc.fireGlow = 0.94 - u * 0.30;
        vc.duskRim = 0.25;
        vc.skyMood = 0;
        vc.stars = 0.15;
        if (!this.audioLiftoffDone && t >= 2.55) {
          this.audioLiftoffDone = true;
          audio.playSetpiece('ub_sp_rock_tear_', { gain: 0.25, tag: 'rock_tear', note: 'liftoff_rock_tear' });
          audio.startLoop('rumble', 'ub_sp_rumble_loop_', { gain: 0.11, rate: 0.78, fadeIn: 0.50, followSlow: true });
        }
        if (!this.audioWindRiseDone && t >= 3.00) {
          this.audioWindRiseDone = true;
          audio.startLoop('wind_rise', 'ub_sp_wind_rise_', { gain: 0.13, rate: 0.80, fadeIn: 0.45, followSlow: true, loop: true });
          this.audioAccelModT = t;
        }
        if (!this.audioTearFadeDone && t >= 3.85) {
          this.audioTearFadeDone = true;
          audio.cutSetpieceTag('rock_tear', 0.45);
        }
        if (this.audioWindRiseDone && t - this.audioAccelModT >= 0.20) {
          this.audioAccelModT = t;
          const au = clamp01((t - 3.00) / 3.85);
          const curve = 0.22 * au + 0.78 * au * au;
          audio.modLoop('rumble', { gain: 0.11 + 0.71 * curve, rate: 0.78 + 0.46 * au, ramp: 0.20 });
          audio.modLoop('wind_rise', { gain: 0.13 + 0.82 * curve, rate: 0.80 + 0.32 * au, ramp: 0.20 });
        }
        this.rumbleAcc += dt;
        if (this.rumbleAcc >= 0.30) {
          this.rumbleAcc = 0;
          shake(0.22 * TUNE.shake);
        }
        if (!this.liftoffBoltFired && t >= 3.85) {
          this.liftoffBoltFired = true;
          this.volClouds.flashAt(14.0, cloudY + 12.0, -42.0, 1.85, 30.0, 0.28);
          this.fireSea.igniteAt(14.0, -42.0, 11.0);
          this.lightning.strike({
            from: V3(12.0, cloudY + 14.0, -34.0),
            to: V3(10.0, -14.0, -32.0),
            seed: 4205,
            thickness: 0.42,
            branches: 3,
            restrikes: 2,
            screenFlash: false,
            sound: true,
            soundCue: 'spThunderFar',
            soundVol: 0.34,
            soundHeavy: false,
            soundDelay: 0.24,
            shakeAmt: 0.20,
            groundArcs: false,
            conduct: false,
            lightIntensity: 10.0,
          });
        }
        if (!this.qteFired[0] && t >= 2.75) { this.qteFired[0] = true; this.host.qteHooks?.onQteLiftoff?.(t); }
      } else if (t >= 4.20 && t < 6.55) {
        // 3b. RIM-GLANCE ASCENT & BEAT 2 (4.20 – 6.55s): rocketing from 36m -> 196m! Wildfire sea shrinks rapidly below while storm clouds press down!
        if (!this.audioTearFadeDone && t >= 4.20) {
          this.audioTearFadeDone = true;
          audio.cutSetpieceTag('rock_tear', 0.45);
        }
        if (!this.audioWindRiseDone) {
          this.audioWindRiseDone = true;
          audio.startLoop('wind_rise', 'ub_sp_wind_rise_', { gain: 0.28, rate: 0.90, fadeIn: 0.30, followSlow: true, loop: true });
          this.audioAccelModT = t;
        }
        if (t - this.audioAccelModT >= 0.20) {
          this.audioAccelModT = t;
          const au = clamp01((t - 3.00) / 3.85);
          const curve = 0.22 * au + 0.78 * au * au;
          audio.modLoop('rumble', { gain: 0.11 + 0.71 * curve, rate: 0.78 + 0.46 * au, ramp: 0.20 });
          audio.modLoop('wind_rise', { gain: 0.13 + 0.82 * curve, rate: 0.80 + 0.32 * au, ramp: 0.20 });
        }
        const u = (t - 4.20) / 2.35;
        dist = 54.0 + 162.0 * (0.28 * u + 0.72 * Math.pow(u, 1.55));
        midYOverride = -(62.0 + 195.0 * (0.32 * u + 0.68 * Math.pow(u, 1.48)));
        cloudMode = 'p1';
        cloudY = 14.8 - u * 8.8;
        // Ramp multi-layer vertical-parallax storm clouds smoothly through S4 & S5 so ascent NEVER sits against a flat dark sky!
        vc.punchAmt = u > 0.04 ? (0.18 + smooth((u - 0.04) / 0.96) * 0.72) : 0.14;
        vc.breakout = 0;
        vc.fireGlow = Math.max(0.04, 0.55 * Math.pow(1.0 - u, 1.45));
        vc.duskRim = 0.22 * (1.0 - u * 0.75);
        vc.skyMood = 0.22 + smooth(u) * 0.78;
        vc.stars = 0.04 * (1.0 - u);
        if (t >= 5.15) this.setMoodState('cloud');
        this.rumbleAcc += dt;
        if (this.rumbleAcc >= 0.32) {
          this.rumbleAcc = 0;
          shake((0.10 + 0.16 * u) * TUNE.shake);
        }
        if (t > 5.0 && Math.random() < dt * 1.8) {
          this.clouds.pulseInternal();
          this.volClouds.flashAt((Math.random() - 0.5) * 120, cloudY + 12, -36 - Math.random() * 68, 1.8, 52, 0.28);
        }
        if (!this.qteFired[1] && t >= 5.35) { this.qteFired[1] = true; this.host.qteHooks?.onQteAccel?.(t); }
      } else if (t >= 6.55 && t < 8.15) {
        // 3c. CLOUD PUNCH & BREAKOUT (6.55 – 8.15s):
        //     6.55–7.75s (Beat 3 close-up): plunged deep into dark storm clouds overhead!
        //     7.75–8.15s (Beat 4 Standoff): bursting OUT of the clouds — rose-gold twilight breaks open behind Shi Lei!
        const u = (t - 6.55) / 1.60;
        dist = 216.0 + 9.0 * u;
        midYOverride = -257.0 - 40.0 * Math.min(1, u * 2.2) + (u > 0.65 ? smooth((u - 0.65) / 0.35) * 238.0 : 0);
        const emerged = t >= 8.00;
        cloudMode = emerged ? 'hold' : 'p1';
        if (!emerged) {
          const pu = clamp01((t - 6.55) / 1.45);
          cloudY = pu < 0.25 ? (6.0 - (pu / 0.25) * 10.5) : (-4.5 - ((pu - 0.25) / 0.75) * 16.0);
          vc.punchAmt = pu < 0.16
            ? 0.28 + smooth(pu / 0.16) * 0.72
            : pu < 0.76
              ? 1.00
              : 1.00 - 0.45 * smooth((pu - 0.76) / 0.24);
          vc.breakout = pu > 0.72 ? smooth((pu - 0.72) / 0.28) : 0.0;
          vc.fireGlow = 0.02;
          vc.duskRim = pu > 0.76 ? smooth((pu - 0.76) / 0.24) * 0.65 : 0.0;
          vc.skyMood = pu < 0.14 ? 0.78 + smooth(pu / 0.14) * 0.22 : pu < 0.74 ? 1.0 : 1.0 + smooth((pu - 0.74) / 0.26) * 0.95;
          vc.stars = 0.0;
          this.setMoodState(pu < 0.78 ? 'cloud' : 'p2');
        } else {
          const eu = clamp01((t - 8.00) / 0.15);
          cloudY = -24.5 + (1 - smooth(eu)) * 4.5;
          vc.punchAmt = (1 - eu) * 0.18;
          vc.breakout = (1 - eu) * 0.45;
          vc.fireGlow = 0.78 + 0.14 * eu;
          vc.duskRim = 0.80 + 0.16 * eu;
          vc.skyMood = 1.90 + 0.10 * eu;
          vc.stars = 0.45 + 0.27 * eu;
          this.setMoodState('p2');
          if (!this.craterStoked && t >= 8.05) {
            this.craterStoked = true;
            this.fireSea.stokeCraterFire();
          }
        }
        if (!this.audioHuangtianDone && t >= 6.55) {
          this.audioHuangtianDone = true;
          saySetpieceVoice('chulei', 'sp_temple_huangtian', 0.88);
          this.host.onBossShout?.('huangtian', 2.4);
        }
        if (!this.audioCloudInDone && t >= 6.90) {
          this.audioCloudInDone = true;
          audio.playSetpiece('ub_sp_cloud_in_', { gain: 0.58, tag: 'ascent_air', note: 'enter_cloud_base' });
          audio.modLoop('rumble', { gain: 0.14, ramp: 0.16 });
          audio.modLoop('wind_rise', { gain: 0.14, ramp: 0.16 });
        }
        if (!this.audioCloudOutDone && t >= 7.85) {
          this.audioCloudOutDone = true;
          audio.playSetpiece('ub_sp_cloud_out_', { gain: 0.62, tag: 'ascent_air', note: 'exit_cloud_top' });
          audio.modLoop('rumble', { gain: 0.38, ramp: 0.12 });
          audio.modLoop('wind_rise', { gain: 0.40, ramp: 0.12 });
        }
        if (!this.qteFired[2] && t >= 7.05) { this.qteFired[2] = true; this.host.qteHooks?.onQteCloud?.(t); }
        if (!this.cloudStrobe1 && t >= 7.46) {
          this.cloudStrobe1 = true;
          this.clouds.pulseInternal(6);
          this.volClouds.flashAt(-32.0, 14.0, -48.0, 5.2, 46.0, 0.14);
          this.lightning.strike({
            from: V3(-28.0, 38, -28.0), to: V3(-16.0, -2.0, -14.0),
            seed: 7701, thickness: 0.55, branches: 4, restrikes: 1,
            screenFlash: false,
            sound: false, shakeAmt: 0.24,
            groundArcs: false, conduct: true, lightIntensity: 18.0,
          });
          audio.playSetpiece('ub_sp_thunder_mid_', { gain: 0.34, pickIdx: 0, tag: 'cloud_flash', note: 'cloud_interior_flash' });
          shake(0.24 * TUNE.shake);
        }
        if (!this.cloudStrobe2 && t >= 8.06) {
          this.cloudStrobe2 = true;
          this.clouds.pulseInternal(10);
          this.volClouds.flashAt(118.0, 14.0, -108.0, 2.2, 62.0, 0.16);
        }
      } else if (t >= 8.15) {
        // 3d + 4. BEAT 4 BREAKOUT & HARD BRAKE (8.15–8.85s) + NEAR-RIM HERO HOLD (8.85–9.85s) + PUSH-IN TO COMBAT (9.85–10.60s)
        const inPushBack = t >= 9.85;
        if (t >= 8.35 && t < 9.05) {
          const u = (t - 8.35) / 0.70;
          this.brakeOvershootY = Math.sin(u * Math.PI * 1.45) * (1 - u) * 1.8;
          dist = RISE_TARGET + this.brakeOvershootY;
        } else {
          dist = RISE_TARGET;
        }
        this.setMoodState('p2');
        if (t >= 8.45) this.rushFx.clearWisps();
        this.fireLight.setBaseIntensity(0.4);
        vc.punchAmt = 0;
        vc.breakout = 0;
        vc.fireGlow = 0.92;
        vc.duskRim = 0.96;
        vc.skyMood = 2.0;
        vc.stars = 0.72;
        const NEAR_HOLD_CLOUD_Y = -24.5; // Pushed-up billowing cloud collar crests right along the lower edge of the SE near-rim Hero Hold frame (y ~= -1..0m), leaving terrace & both actors 100% clear!
        if (!inPushBack) {
          cloudMode = 'hold';
          cloudY = NEAR_HOLD_CLOUD_Y - this.brakeOvershootY * 0.35;
          midYOverride = -58.0;
        } else {
          const pu = clamp01((t - 9.85) / (this.shiftDur - 9.85));
          cloudMode = pu < 0.55 ? 'hold' : 'p2';
          cloudY = pu < 0.55
            ? NEAR_HOLD_CLOUD_Y + (CLOUD_TOP_SETTLE_Y - NEAR_HOLD_CLOUD_Y) * smooth(pu / 0.55) * 0.55
            : CLOUD_TOP_SETTLE_Y;
          midYOverride = -58.0 + 14.0 * smooth(pu);
        }
        if (!this.qteFired[3] && t >= 8.40) { this.qteFired[3] = true; this.host.qteHooks?.onQteBrake?.(t); }
        if (!this.audioBrakeCutDone && t >= 8.40) {
          this.audioBrakeCutDone = true;
          audio.stopLoop('rumble', 0.015);
          audio.stopLoop('wind_rise', 0.015);
          audio.cutSetpieceTag('ascent_air', 0.08);
          audio.cutSetpieceTag('cloud_flash', 0.08);
          audio.playSetpiece('ub_sp_brake_', { gain: 0.80, note: 'hard_brake_stop' });
        }
        if (!this.brakeThud && t >= 8.85) {
          this.brakeThud = true;
          shake(0.32 * TUNE.shake);
          for (let ex = -12; ex <= 12; ex += 3.2) {
            this.rushFx.spawn('dust', V3(ex, 0.25, PLAY.z1 + 0.5), -2.5 - Math.random() * 2.0, 1.0, V3(ex * 0.08, 0, 1.0));
            this.rushFx.spawn('rock', V3(ex, 0.2, PLAY.z1 + 0.6), -4.5 - Math.random() * 3.5);
          }
        }
        if (!this.audioHoldAmbDone && t >= 9.20) {
          this.audioHoldAmbDone = true;
          audio.cutSetpieceTag('hold_bolt', 0.22);
          audio.cutSetpieceTag('beat4_miss_thunder', 0.32);
          audio.startLoop('high_wind', 'ub_sp_high_wind_loop_', { gain: 0.14, rate: 1.0, fadeIn: 1.10, followSlow: false });
          audio.startLoop('firesea', 'ub_sp_firesea_loop_', { gain: 0.05, rate: 1.0, fadeIn: 1.20, followSlow: false });
        }
        if (!this.audioMusicBackDone && t >= 9.70) {
          this.audioMusicBackDone = true;
          audio.setSetpieceMusicGain(1.0, 1.20);
          audio.modLoop('high_wind', { gain: 0.12, ramp: 0.90 });
          audio.modLoop('firesea', { gain: 0.05, ramp: 0.90 });
        }
        const bp = this.host.bossPos() ?? V3(1.0, 0, -5.0);
        if (!this.holdBoltFired && t >= 8.95) {
          this.holdBoltFired = true;
          this.clouds.pulseInternal(9);
          this.volClouds.flashAt(-16.0, 26.0, -24.0, 3.6, 44.0, 0.42);
          this.volClouds.flashAt( 48.0, 18.0, -76.0, 3.2, 54.0, 0.46);
          this.fireSea.stokeCraterFire();
          // Always strike a crisp rim-backlighting storm bolt behind the north terrace rim (or directly onto Shi Lei's staff if Beat 4 missed) so both figures pop in silhouette!
          const strikeTo = this.qteChoreo.bossStaggered ? V3(bp.x - 3.5, -1.5, bp.z - 12.5) : V3(bp.x, 2.35, bp.z);
          this.lightning.strike({
            from: V3(bp.x - 7.5, 28.0, bp.z - 11.0),
            to: strikeTo,
            seed: 9999,
            thickness: this.qteChoreo.bossStaggered ? 0.11 : 0.14,
            branches: 3,
            restrikes: 2,
            screenFlash: false,
            sound: false,
            shakeAmt: 0.18,
            groundArcs: !this.qteChoreo.bossStaggered,
            groundArcCount: 3,
            groundArcReach: 3.6,
            conduct: !this.qteChoreo.bossStaggered,
            lightIntensity: 18.0,
          });
          audio.playSetpiece('ub_sp_thunder_far_', { gain: 0.22, pickIdx: 0, tag: 'hold_bolt', note: 'hold_distant_bolt' });
        }
        if (!this.holdBolt2Fired && t >= 9.38) {
          this.holdBolt2Fired = true;
          this.clouds.pulseInternal(10);
          this.volClouds.flashAt(-16.0, 26.0, -24.0, 3.4, 44.0, 0.42);
          this.volClouds.flashAt( 48.0, 18.0, -76.0, 3.0, 54.0, 0.44);
          const strikeTo = this.qteChoreo.bossStaggered ? V3(bp.x + 4.5, -1.5, bp.z - 13.5) : V3(bp.x, 2.35, bp.z);
          this.lightning.strike({
            from: V3(bp.x + 2.0, 28.0, bp.z - 11.5),
            to: strikeTo,
            seed: 9991,
            thickness: this.qteChoreo.bossStaggered ? 0.10 : 0.13,
            branches: 3,
            restrikes: 2,
            screenFlash: false,
            sound: false,
            groundArcs: !this.qteChoreo.bossStaggered,
            groundArcCount: 3,
            groundArcReach: 3.4,
            conduct: !this.qteChoreo.bossStaggered,
            lightIntensity: 16.0,
          });
        }
      }

      // Step clinging midground slabs & fast foreground sweepers + emit pale ochre dust puffs (#cdbb99) when slabs shear loose!
      if (this.clingSlabs.length > 0) {
        for (const s of this.clingSlabs) {
          if (!s.released) {
            if (t >= s.releaseT) {
              s.released = true;
              s.mesh.visible = true;
              if (!s.foreground) {
                const wp = s.mesh.position.clone();
                // Air = soft translucent smoke/dust clouds (NOT square dust cubes!)
                fxSmoke(wp, 0xb8a688, 5, { r: 1.2, spd: 1.8, up: -1.4, s: 0.72, life: 0.95, alpha: 0.36 });
              }
            } else if (!s.foreground) {
              s.mesh.position.x += Math.sin(t * 58 + s.releaseT * 10) * 0.025;
            }
          } else {
            s.vel.y -= (s.foreground ? 18.0 : 24.0) * dt;
            s.mesh.position.addScaledVector(s.vel, dt);
            s.mesh.rotation.x += s.rotVel.x * dt;
            s.mesh.rotation.y += s.rotVel.y * dt;
            s.mesh.rotation.z += s.rotVel.z * dt;
            if (s.mesh.position.y < -70) s.mesh.visible = false;
          }
        }
      }

      this.applyRiseOffset(dist, 0, cloudMode, cloudY, midYOverride);

      // Near-camera relative-motion ascent cues: accelerating vertical rain streaks (near blurred + far dense), rushing cloud wisps, lifting terrace pebbles, embers & cliff rocks!
      this.updateMidAscentVisuals(t);
      this.rushAcc += dt;
      if (this.frozenShiftT == null && t >= 2.40 && t < 9.10 && this.rushAcc >= 0.032) {
        this.rushAcc = 0;
        const hx = this.camHeroAnchor.x;
        const hz = this.camHeroAnchor.z;
        const cp = worldCamera.position;
        const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(worldCamera.quaternion).normalize();
        const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(worldCamera.quaternion).normalize();
        if (t < 4.20) {
          const u = clamp01((t - 2.40) / 1.80);
          for (let k = 0; k < 6; k++) {
            const ang = Math.random() * Math.PI * 2;
            const r = 3.2 + Math.random() * 14.0;
            this.rushFx.spawn('rain', V3(hx + Math.cos(ang) * r, 9.5 + Math.random() * 7.0, hz + Math.sin(ang) * r), -(28 + u * 18 + Math.random() * 10), 0.92 + u * 0.32);
          }
          for (let k = 0; k < 4; k++) {
            const ex = hx + (Math.random() - 0.5) * 26;
            const ez = hz - 6.0 - Math.random() * 16.0;
            this.rushFx.spawn('ember', V3(ex, 6.5 + Math.random() * 8.0, ez), -(18 + u * 14 + Math.random() * 8), 1.0, undefined, 0.14);
          }
          if (Math.random() < 0.55) {
            const rimX = (Math.random() - 0.5) * 24;
            this.rushFx.spawn('rock', V3(rimX, -0.4, PLAY.z0 - 1.1), -(6.0 + u * 6.0));
          }
        } else if (t < 6.55) {
          // Rapid acceleration: denser far rain + near blurred flanking rain streaks + lifting terrace pebbles + embers!
          const u = (t - 4.20) / 2.35;
          for (let k = 0; k < 12; k++) {
            const ang = Math.random() * Math.PI * 2;
            const r = 4.6 + Math.random() * 15.0;
            this.rushFx.spawn('rain', V3(hx + Math.cos(ang) * r, 10.5 + Math.random() * 8.0, hz + Math.sin(ang) * r), -(52 + u * 36), 1.28 + u * 0.55, undefined, 0.0);
          }
          if (t >= 5.20) {
            // Near-lens large blurred rain streaks flanking left/right edges!
            for (let k = 0; k < 3; k++) {
              const side = Math.random() < 0.5 ? -1 : 1;
              const lat = side * (1.25 + Math.random() * 1.9);
              const dep = 2.0 + Math.random() * 1.8;
              const rx = cp.x + camFwd.x * dep + camRight.x * lat;
              const rz = cp.z + camFwd.z * dep + camRight.z * lat;
              this.rushFx.spawn('rain', V3(rx, 4.6 + Math.random() * 3.0, rz), -(42 + u * 18), 1.15, undefined, 1.0);
            }
            // Fine terrace loose stone grit lifting off the flagstones & streaming past!
            if (Math.random() < 0.65) {
              const px = hx + (Math.random() - 0.5) * 6.5;
              const pz = hz + (Math.random() - 0.5) * 5.0;
              this.rushFx.spawn('pebble', V3(px, 0.08 + Math.random() * 0.25, pz), 1.6 + Math.random() * 1.8, 0.9 + Math.random() * 0.5);
            }
          }
          for (let k = 0; k < 5; k++) {
            const ang = Math.random() * Math.PI * 2;
            const r = 4.5 + Math.random() * 17.0;
            const altDim = clamp01(0.18 + u * 0.52);
            this.rushFx.spawn('ember', V3(hx + Math.cos(ang) * r, 8.5 + Math.random() * 10.0, hz + Math.sin(ang) * r), -(32 + u * 28), k === 0 ? 1.18 : 0.88, undefined, altDim);
          }
          // East cliff tumbling boulders & soft dust puffs during Shot 4 over-shoulder glance!
          if (t < 5.20) {
            const rz = (Math.random() - 0.5) * 20;
            if (Math.random() < 0.72) this.rushFx.spawn('rock', V3(PLAY.x1 + 1.3, 0.4 - Math.random() * 8.0, rz), -(16.0 + u * 16.0));
            if (Math.random() < 0.35) fxSmoke(V3(PLAY.x1 + 1.2, -1.5 - Math.random() * 6.0, rz), 0xb8a688, 2, { r: 0.8, spd: 1.5, up: -3.5, s: 0.65, life: 0.65, alpha: 0.32 });
          }
        } else if (t < 8.05) {
          // Beat 3 Cloud Punch: fierce top-to-bottom storm downpour (dense far + large blurred near flanks) + lifting pebbles!
          const u = (t - 6.55) / 1.50;
          for (let k = 0; k < 14; k++) {
            const ang = Math.random() * Math.PI * 2;
            const r = 4.5 + Math.random() * 14.0;
            this.rushFx.spawn('rain', V3(hx + Math.cos(ang) * r, 10.5 + Math.random() * 7.5, hz + Math.sin(ang) * r), -(82 + Math.random() * 24), 1.65, undefined, 0.0);
          }
          for (let k = 0; k < 4; k++) {
            const side = Math.random() < 0.5 ? -1 : 1;
            const lat = side * (1.20 + Math.random() * 1.9);
            const dep = 1.9 + Math.random() * 1.8;
            const rx = cp.x + camFwd.x * dep + camRight.x * lat;
            const rz = cp.z + camFwd.z * dep + camRight.z * lat;
            this.rushFx.spawn('rain', V3(rx, 4.6 + Math.random() * 3.0, rz), -(54 + Math.random() * 16), 1.25, undefined, 1.0);
          }
          if (Math.random() < 0.72) {
            const px = hx + (Math.random() - 0.5) * 6.2;
            const pz = hz + (Math.random() - 0.5) * 4.8;
            this.rushFx.spawn('pebble', V3(px, 0.08 + Math.random() * 0.25, pz), 1.8 + Math.random() * 2.0, 0.85 + Math.random() * 0.5);
          }
          for (let k = 0; k < 3; k++) {
            const ang = Math.random() * Math.PI * 2;
            const r = 4.5 + Math.random() * 14.0;
            this.rushFx.spawn('ember', V3(hx + Math.cos(ang) * r, 7.5 + Math.random() * 8.0, hz + Math.sin(ang) * r), -(48 + Math.random() * 18), 0.82, undefined, 0.62 + u * 0.30);
          }
        } else if (t >= 8.40 && t < 9.10) {
          // Hard brake settling loose stones & soft rim dust
          const rx = (Math.random() - 0.5) * 26;
          if (Math.random() < 0.45) {
            this.rushFx.spawn('rock', V3(rx, -0.4, PLAY.z1 + 1.0), -8.0 - Math.random() * 5.0);
          }
        }
      }
      this.rushFx.update(dt);

      // Finish the 10.6s setpiece cleanly -> enter Phase-2 Cloud-Top Pillar Combat!
      if (this.shiftT >= this.shiftDur) {
        if (this.qte?.active) this.qte.finish(false);
        this.qteChoreo.reset();
        this.cleanupFallenDynamics();
        this.rushFx.clear();
        this.host.setHeroScriptPose(null);
        this.ensureHeroSafe();
        this.applyRiseOffset(RISE_TARGET, 0, 'p2', CLOUD_TOP_SETTLE_Y, -44.0);
        this.fireSea.igniteArcLine(-58, -46,  58, -50,  8.0, -0.2, -0.98);
        this.fireSea.igniteArcLine(-62, -74,  62, -78, -9.0,  0.2, -0.98);
        this.fireSea.igniteArcLine(-74, -18, -32, -38,  6.0, -0.8, -0.60);
        this.fireSea.igniteArcLine( 32, -38,  74, -18, -6.0,  0.8, -0.60);
        this.elevated = true;
        this.fractureRim.visible = false;
        this.p2WarmRim.visible = false;
        this.cloudColdRim.visible = false;
        this.pillarTintMat?.color.setHex(0xffffff);
        this.rushFx.setEnvTint(1, 1, 1);
        this.qteChoreo.setEnvTint(1, 1, 1);
        this.hideHoldBoltGlow();
        this.resetFlungGrunts();
        this.resetMinionPoses();
        this.actorRimLight.intensity = 0.0;
        this.p2RimLightN.intensity = 3.2;
        this.shiftActive = false;
        this.shifted = true;
        this.activeCamShot = -1;
        this.holdFgClouds.visible = false;
        this.cineShot.stop();
        CINE_LENS.reset();
        this.host.setHeroInv(0.75);
        if (!this.audioMusicBackDone) {
          this.audioMusicBackDone = true;
          audio.setSetpieceMusicGain(1.0, 1.20);
        }
        bindSetpieceAudioClock(null);
      }
    }

    // ---------------------------------------------------------------- Phase-2 Ambient Cloud-Top Lightning (visual-only, zero damage!)
    if (this.p2FlashT > 0) {
      this.p2FlashT = Math.max(0, this.p2FlashT - dt);
      if (this.p2FlashT <= 0) GRADE.exposure = this.p2BaseExp;
    }
    if (this.elevated && !this.shiftActive && !this.descentActive) {
      this.p2BoltTimer -= dt;
      if (this.p2BoltTimer <= 0) {
        this.p2BoltTimer = 2.5 + Math.random() * 1.5;
        // Strike directly into the visible billowing cloud sea outside the north/west/east rim — pure atmosphere!
        const angle = (Math.random() - 0.5) * Math.PI * 1.15;
        const r = 18.0 + Math.random() * 10.0;
        const tx = Math.sin(angle) * r;
        const tz = -Math.cos(angle) * r - 4.0;
        this.triggerP2CloudBolt(tx, tz);
      }
    }

    // 28c/28d: 地面可见时更新残殿簇状木火、深洞烟雾与零星上飘火星（一阶段完好时沿用轻火光，大殿塌落后仅在木头上烧簇状木火！）
    if (this.nearDynamicGroup.visible) {
      this.hallSmoke.mesh.visible = true;
      this.hallSmoke.update(dt);
      const showWoodFires = (this.hallDropped || this.descentActive || this.descended) && this.riseDist < 78.0;
      this.woodFireBatch.mesh.visible = showWoodFires;
      if (showWoodFires) {
        this.rebuildWoodFireClusters(this.blazeT);
        const fW = 0.85 + 0.20 * Math.sin(this.blazeT * 9.2);
        const fE = 0.85 + 0.20 * Math.cos(this.blazeT * 8.4 + 1.3);
        this.woodFireLightW.intensity = (this.descentActive || this.descended ? 2.8 : 1.6) * fW;
        this.woodFireLightE.intensity = (this.descentActive || this.descended ? 2.4 : 1.4) * fE;
      } else {
        this.woodFireLightW.intensity = 0;
        this.woodFireLightE.intensity = 0;
      }
      if (this.pillarCrater.visible) {
        this.pitSmoke.mesh.visible = true;
        this.pitSmoke.update(dt);
        this.pitSparks.mesh.visible = true;
        this.pitSparkAcc += dt;
        if (this.pitSparkAcc >= 0.22) {
          this.pitSparkAcc = 0;
          const pitPts: ReadonlyArray<readonly [number, number]> = [
            [-12.2, -5.5], [12.2, -5.5], [-7.5, -13.4], [7.5, -13.4], [0.0, -13.8],
          ];
          const [px, pz] = pitPts[Math.floor(Math.random() * pitPts.length)];
          this.pitSparks.emit(V3(px + (Math.random() - 0.5) * 2.2, -1.2, pz + (Math.random() - 0.5) * 2.2), { count: 1, spread: 1.2, life: 1.6 });
        }
        this.pitSparks.update(dt);
      }
      // 大殿塌落/降落后关闭悬空大橙光球，仅一阶段完好大殿保留柔和暖光
      const showLegacyGlows = !this.hallDropped && !this.descentActive && !this.descended && this.riseDist < 78.0;
      for (const hf of this.hallFireGlows) {
        hf.mesh.visible = showLegacyGlows;
        if (showLegacyGlows) {
          const ph = this.blazeT * 6.5 + hf.phase;
          const flick = 0.86 + 0.20 * Math.sin(ph) + 0.10 * Math.cos(ph * 1.7);
          hf.mesh.position.set(hf.baseX + Math.sin(ph * 0.7) * 0.25, hf.baseY + Math.cos(ph * 0.9) * 0.22, hf.baseZ);
          hf.mesh.scale.set(flick * 0.85, (0.92 + 0.22 * flick) * 0.85, 1);
          hf.mesh.quaternion.copy(worldCamera.quaternion);
          (hf.mesh.material as THREE.MeshBasicMaterial).opacity = 0.56 * (0.85 + 0.15 * Math.sin(ph * 1.3));
        }
      }
    }

    // ---------------------------------------------------------------- Boss-Death Descent back to Ground (2.45s visible descent along rock pillar, ZERO white flash!)
    if (this.descentActive) {
      this.descentT += dt;
      const u = clamp01(this.descentT / this.descentDur);
      // 平滑减速降落：先快降穿过云层，最后 0.6s 沉重坐回地裂（看得清岩柱一节节沉回地面！）
      const easeDown = 1 - Math.pow(1 - u, 1.75);
      const dist = this.descentStartDist * (1 - easeDown);
      const cloudLift = smooth(u) * 32.0;
      this.applyRiseOffset(dist, cloudLift, u < 0.35 ? 'p2' : 'p1');
      this.volClouds.cfg.skyMood = (1 - smooth(u)) * 1.6;
      this.volClouds.cfg.opacity = Math.max(0, 1 - smooth(u * 1.15));
      this.pillarSkirt.visible = false; // 粗岩柱直接焊在 zone4CliffAltar 下方，降落全程实打实可见！

      // 坐回地裂时的沉重顿震与尘烟（绝无白屏闪切！）
      if (!this.descentTouchedDown && u >= 0.94) {
        this.descentTouchedDown = true;
        cue('wallSlam', 0.95);
        shake(0.42 * TUNE.shake);
        fxSmoke(V3(0, 0.35, -11.5), 0x766c5e, 14, { r: 7.5, spd: 3.0, up: 1.3, s: 0.80, life: 1.15 });
        fxSmoke(V3(-9.5, 0.35, 1.5), 0x766c5e, 10, { r: 4.5, spd: 2.5, up: 1.0, s: 0.72, life: 1.0 });
        fxSmoke(V3( 9.5, 0.35, 1.5), 0x766c5e, 10, { r: 4.5, spd: 2.5, up: 1.0, s: 0.72, life: 1.0 });
        fxChips(V3(0, 0.25, -10.5), [HC.stoneD, HC.earthD, HC.slab], 14, { speed: 5.2, up: 3.4, size: 0.13 });
      }
      if (u >= 1) {
        this.snapToGround();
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
    if (this.bossIntro.active) {
      const c = this.bossIntro.camPose(normal);
      if (c) return c;
    }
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
      if (this.t2Runner.active) return this.t2Runner.camPose(normal);
      const t = this.shiftT;
      this.cineShot.setTime(t);
      return this.cineShot.camPose(normal, (cam, ct) => {
        // Close-up calibrated stone-tremor micro-vibration during ascent (never shakes wildly at 4-10m range!)
        const speedVib = ct < 2.20 ? 0.0
          : ct < 4.20 ? 0.028 * smooth((ct - 2.20) / 0.4)
          : ct < 6.55 ? 0.036 + 0.016 * ((ct - 4.20) / 2.35)
          : ct < 8.15 ? 0.044 * (1 - 0.35 * ((ct - 6.55) / 1.60))
          : 0.0;
        if (speedVib > 0.001) {
          cam.base.x += Math.sin(ct * 54.0) * speedVib;
          cam.base.y += Math.cos(ct * 61.0) * speedVib * 0.85;
        }
        // Palpable vertical platform lurch at Shot 4 start (4.20..4.56s: sharp dip down then surge upward!)
        if (ct >= 4.20 && ct < 4.56) {
          const lu = (ct - 4.20) / 0.36;
          const lurch = -Math.sin(lu * Math.PI * 2.0) * (1 - lu) * 0.26;
          cam.base.y += lurch;
          cam.look.y += lurch * 0.65;
        }
        if (Math.abs(this.brakeOvershootY) > 0.01) {
          cam.base.y -= this.brakeOvershootY * 0.24;
          cam.look.y -= this.brakeOvershootY * 0.14;
        }
      });
    }

    if (this.descentActive) {
      // 28c: 降落跟拍镜头——先拉低看粗岩柱带着整块庭院一路沉回劈裂的破庙残垣与燃烧大殿，落地后平稳过渡回地面视角
      const u = clamp01(this.descentT / this.descentDur);
      const pull = smooth(Math.min(1, u / 0.22));
      const settle = smooth(Math.max(0, (u - 0.80) / 0.20));
      const descBaseA = V3(-18.8, 2.8, 21.5);
      const descBaseB = V3(-9.5, 8.2, 17.5);
      const descLookA = V3(0.0, -3.8, -2.0);
      const descLookB = V3(0.0, 1.2, -5.0);
      const midU = smooth(clamp01((u - 0.15) / 0.70));
      const dBase = descBaseA.clone().lerp(descBaseB, midU);
      const dLook = descLookA.clone().lerp(descLookB, midU);
      const vib = u < 0.94 ? 0.045 * (1 - u * 0.5) : 0;
      dBase.x += Math.sin(this.descentT * 46) * vib;
      dBase.y += Math.cos(this.descentT * 53) * vib;
      let base = normal.base.clone().lerp(dBase, pull);
      let look = normal.look.clone().lerp(dLook, pull);
      let fov = normal.fov + (52 - normal.fov) * pull;
      if (settle > 0.001) {
        base = base.lerp(normal.base, settle);
        look = look.lerp(normal.look, settle);
        fov = fov + (normal.fov - fov) * settle;
      }
      return { base, look, fov };
    }

    return null;
  }

  private cloudsForcedOff = false;

  /** QA helper: force volumetric cloud tier ('auto' | 'high' | 'mid' | 'low' | 'off') for tier/aerial captures. */
  setCloudTier(tier: 'auto' | 'high' | 'mid' | 'low' | 'off') {
    if (tier === 'off') {
      this.cloudsForcedOff = true;
      this.volClouds.cfg.tierOverride = 'low';
      this.volClouds.cfg.opacity = 0;
      this.clouds.group.visible = false;
      this.skyCards.group.visible = false;
      return 'off';
    }
    this.cloudsForcedOff = false;
    this.volClouds.cfg.opacity = this.descended ? 0 : 1;
    this.volClouds.cfg.tierOverride = tier;
    const useVol = this.volClouds.isVolumetricActive();
    this.clouds.group.visible = false;
    this.skyCards.group.visible = !this.descended;
    this.skyCards.setLowFallback(!useVol, this.volClouds.cfg.mode > 0.5, this.volClouds.cfg.mode > 1.5);
    return this.volClouds.effectiveTier();
  }

  /** Trigger an outer cloud-sea lightning strike in Phase 2 that illuminates that patch of billowing clouds from INSIDE! */
  triggerP2CloudBolt(tx = -10.5, tz = -22.0) {
    const ty = CLOUD_TOP_SETTLE_Y - 1.2;
    this.clouds.pulseAt(tx, tz);
    this.volClouds.flashAt(tx, CLOUD_TOP_SETTLE_Y + 0.6, tz, 1.45, 14.0, 0.24);
    this.fireSea.igniteAt(tx * 2.8, tz * 4.2, 16.0);
    if (this.p2FlashT <= 0) this.p2BaseExp = GRADE.exposure;
    GRADE.exposure = this.p2BaseExp * 1.18;
    this.p2FlashT = 0.04;
    const dist = Math.hypot(tx, tz);
    const isNear = dist < 24.0;
    const delay = Math.max(0.22, Math.min(1.15, (dist - 14.0) * 0.045 + 0.25));
    this.lightning.strike({
      from: V3(tx + (Math.random() - 0.5) * 3.5, 22.0, tz),
      to: V3(tx, ty, tz),
      thickness: 0.26,
      branches: 2,
      restrikes: 2,
      screenFlash: false,
      sound: true,
      soundCue: isNear ? 'spThunderMid' : 'spThunderFar',
      soundVol: isNear ? 0.34 : 0.24,
      soundHeavy: false,
      soundDelay: delay,
      shakeAmt: 0.14,
      groundArcs: false,
      conduct: false,
      lightIntensity: 18.0,
    });
  }

  /** QA helper: trigger a deterministic internal cloud flash at world (x, y, z) for cloud_flash capture. */
  triggerCloudFlash(x: number, y: number, z: number, power = 2.4, radius = 64.0, life = 0.24) {
    this.volClouds.flashAt(x, y, z, power, radius, life);
  }

  /** QA helper: pause/hold shift timeline at a specific timestamp (or resume with null) for clean multi-tier comparison. */
  freezeShiftAt(t: number | null) {
    this.frozenShiftT = t;
    if (t != null) {
      this.play.clearGameplayMarkersForShift();
      if (!this.p2Riders.auditSnapshot().active) {
        this.p2Riders.activateForShift(this.host.heroPos(), this.host.bossPos());
      }
    }
    this.t2Runner.freezeAt(t, this.qteMode);
    this.shiftActive = this.t2Runner.active;
    this.shiftT = this.t2Runner.shiftT;
    this.shifted = this.t2Runner.shifted;
    this.elevated = this.t2Runner.shifted;
    this.p2Riders.step(0.001, {
      shiftActive: this.shiftActive,
      shiftT: this.shiftT,
      elevated: this.elevated,
      descended: this.descended,
    });
    if (this.t2Runner.pendingCameraCut) {
      this.pendingCameraCut = true;
      this.t2Runner.pendingCameraCut = false;
    }
    this.volClouds.update(0.001);
    const useVolNow = this.volClouds.isVolumetricActive();
    this.clouds.group.visible = false;
    this.skyCards.group.visible = !this.cloudsForcedOff && !this.descended;
    this.skyCards.setLowFallback(!useVolNow && !this.cloudsForcedOff && !this.descended, this.volClouds.cfg.mode > 0.5, this.volClouds.cfg.mode > 1.5);
    this.skyCards.setSkyMood(this.volClouds.cfg.skyMood);
    const cardBaseY = this.volClouds.cfg.mode > 1.5 ? -36.0 : (this.volClouds.cfg.mode > 0.5 ? -8.0 : -this.riseDist * 0.92);
    this.skyCards.update(0.001, cardBaseY, this.volClouds.cfg.punchAmt, worldCamera.position);
  }

  private frozenShiftT: number | null = null;
  private visRay = new THREE.Raycaster();
  private visCamPos = new THREE.Vector3();
  private visDir = new THREE.Vector3();
  private visHits: THREE.Intersection[] = [];
  private visTmpBox = new THREE.Box3();
  private visTmpHit = new THREE.Vector3();

  /** 28l: 收集当前场景内所有可遮挡视线的实体网格（排除雨、雷、云、雾、发光片、粒子与透明特效）。 */
  private collectOcclusionMeshes(): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    const skipObjs = new Set<THREE.Object3D>([
      this.midDynamicGroup,
      this.skyCards.group,
      this.clouds.group,
      this.fireSea.group,
      this.burnWood.mesh,
      this.woodFireBatch.mesh,
      this.pitSmoke.mesh,
      this.hallSmoke.mesh,
      this.fieldSmoke.mesh,
      this.pitSparks.mesh,
      this.fieldSparks.mesh,
      this.lightning.group,
      this.rushFx.mesh,
      this.rainPuddle.group,
      this.bossIntro.waterArcs.group,
    ]);
    const skipNameRe = /rain|bolt|lightning|cloud|smoke|spark|sky|glow|halo|ring|shadow|tele|particle|mist|veil|backdrop|fire|ember|scabbard|aim|arc/i;
    const visit = (o: THREE.Object3D) => {
      if (!o.visible || skipObjs.has(o)) return;
      if (o.name && skipNameRe.test(o.name)) return;
      const m = o as THREE.Mesh & { isInstancedMesh?: boolean };
      if (m.isMesh && !m.isInstancedMesh && m.geometry) {
        const mat = Array.isArray(m.material) ? m.material[0] : m.material;
        const isTransparentFx = !!mat && (
          mat.depthWrite === false ||
          mat.blending === THREE.AdditiveBlending ||
          (mat.transparent && typeof (mat as THREE.MeshBasicMaterial).opacity === 'number' && (mat as THREE.MeshBasicMaterial).opacity < 0.72)
        );
        if (!isTransparentFx) {
          if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
          out.push(m);
        }
      }
      const ch = o.children;
      for (let i = 0; i < ch.length; i++) visit(ch[i]);
    };
    visit(worldScene);
    return out;
  }

  /** 28l: 真实带射线遮挡的角色可见性判定（头/腰/左脚/右脚 4 点中至少 2 点在画框内且未被场景实物挡住，排除角色自身与雨）。 */
  private measureActorVisibility(
    a: BattleActor | null,
    occluders: readonly THREE.Mesh[],
  ): { visible: boolean; pts: number } {
    if (!a || !a.root.visible) return { visible: false, pts: 0 };
    a.root.updateMatrixWorld(true);
    worldCamera.updateMatrixWorld(true);
    worldCamera.getWorldPosition(this.visCamPos);
    const b = a.bones;
    const samplePts: THREE.Vector3[] = [];

    // 1. 头
    const headBone = b.hat ?? b.head;
    if (headBone) {
      const p = new THREE.Vector3();
      headBone.getWorldPosition(p);
      p.y += b.hat ? 0.14 : 0.18;
      samplePts.push(p);
    } else {
      const rp = new THREE.Vector3();
      a.root.getWorldPosition(rp);
      samplePts.push(rp.add(V3(0, 1.65, 0)));
    }
    // 2. 腰
    const waistBone = b.spine ?? b.hips ?? a.body;
    if (waistBone) {
      const p = new THREE.Vector3();
      waistBone.getWorldPosition(p);
      samplePts.push(p);
    } else {
      const rp = new THREE.Vector3();
      a.root.getWorldPosition(rp);
      samplePts.push(rp.add(V3(0, 0.92, 0)));
    }
    // 3. 左脚 & 4. 右脚
    for (const [fBone, sBone, xOff] of [
      [b.footL, b.shinL, 0.14],
      [b.footR, b.shinR, -0.14],
    ] as const) {
      const p = new THREE.Vector3();
      if (fBone) {
        fBone.getWorldPosition(p);
        p.y += 0.04;
      } else if (sBone) {
        sBone.getWorldPosition(p);
        p.y -= 0.26;
      } else {
        a.root.getWorldPosition(p);
        p.x += xOff;
        p.y += 0.12;
      }
      samplePts.push(p);
    }

    const isSelfMesh = (obj: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (cur === a.root) return true;
        cur = cur.parent;
      }
      return false;
    };

    let visPts = 0;
    const ndc = new THREE.Vector3();
    for (let i = 0; i < samplePts.length; i++) {
      const pt = samplePts[i];
      ndc.copy(pt).project(worldCamera);
      if (ndc.z < -1.0 || ndc.z > 1.0 || Math.abs(ndc.x) > 0.99 || Math.abs(ndc.y) > 0.99) {
        continue;
      }
      this.visDir.copy(pt).sub(this.visCamPos);
      const dist = this.visDir.length();
      if (dist <= 0.22) {
        visPts++;
        continue;
      }
      this.visDir.multiplyScalar(1 / dist);
      this.visRay.set(this.visCamPos, this.visDir);
      this.visRay.near = 0.05;
      this.visRay.far = Math.max(0.06, dist - 0.14);

      let blocked = false;
      const maxFarSq = this.visRay.far * this.visRay.far;
      for (let j = 0; j < occluders.length; j++) {
        const mesh = occluders[j];
        if (isSelfMesh(mesh)) continue;
        const bb = mesh.geometry.boundingBox;
        if (bb) {
          this.visTmpBox.copy(bb).applyMatrix4(mesh.matrixWorld);
          if (!this.visRay.ray.intersectBox(this.visTmpBox, this.visTmpHit)) continue;
          if (this.visTmpHit.distanceToSquared(this.visCamPos) > maxFarSq) continue;
        }
        this.visHits.length = 0;
        this.visRay.intersectObject(mesh, false, this.visHits);
        if (this.visHits.length > 0) {
          blocked = true;
          break;
        }
      }
      if (!blocked) visPts++;
    }
    return { visible: visPts >= 2, pts: visPts };
  }

  /** 28l: 计算第④段下方燃烧破庙火光簇在画面里的水平宽度占比 (%)，用于验证「越升越高、破庙越缩越小」。 */
  private measureTempleBelowWidthPct(): number {
    if (!this.nearDynamicGroup.visible || !this.woodFireBatch.mesh.visible) return 0;
    worldCamera.updateMatrixWorld(true);
    const yOff = this.nearDynamicGroup.position.y;
    let minX = Infinity;
    let maxX = -Infinity;
    let count = 0;
    const v = new THREE.Vector3();
    for (const wf of this.woodFires) {
      if (!wf.active) continue;
      v.copy(wf.pos);
      v.y += yOff;
      v.project(worldCamera);
      if (v.z >= -1.0 && v.z <= 1.0 && v.y >= -1.05 && v.y <= 1.05 && v.x >= -1.15 && v.x <= 1.15) {
        const cx = Math.max(-1.0, Math.min(1.0, v.x));
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        count++;
      }
    }
    if (count === 0 || maxX < minX) return 0;
    return +(((maxX - minX) * 0.5) * 100).toFixed(1);
  }

  private measureActorScreenPct(a: BattleActor | null): {
    pct: number;
    topY: number;
    botY: number;
    headPct: number;
    waistPct: number;
    footPct: number;
    inView: boolean;
  } | null {
    if (!a) return null;
    a.root.updateMatrixWorld(true);
    worldCamera.updateMatrixWorld(true);
    const b = a.bones;
    const pts: THREE.Vector3[] = [];
    const headBone = b.hat ?? b.head;
    let headNdcY = -2;
    if (headBone) {
      const p = new THREE.Vector3();
      headBone.getWorldPosition(p);
      // Offset slightly up to crown of hat / top of head (~0.24m above head/hat joint)
      p.y += b.hat ? 0.22 : 0.28;
      pts.push(p);
      headNdcY = p.clone().project(worldCamera).y;
    }
    const waistBone = b.spine ?? b.hips ?? a.body;
    const wp = new THREE.Vector3();
    waistBone.getWorldPosition(wp);
    const waistNdcY = wp.clone().project(worldCamera).y;
    const footBones = [b.footL, b.footR, b.shinL, b.shinR].filter(Boolean);
    if (footBones.length) {
      for (const fb of footBones) {
        const p = new THREE.Vector3();
        fb.getWorldPosition(p);
        if (fb === b.shinL || fb === b.shinR) p.y -= 0.34;
        pts.push(p);
      }
    }
    if (pts.length < 2) {
      const rp = new THREE.Vector3();
      a.root.getWorldPosition(rp);
      pts.push(rp.clone().add(V3(0, 1.82, 0)), rp.clone());
      headNdcY = pts[0].clone().project(worldCamera).y;
    }
    let yMin = Infinity, yMax = -Infinity;
    let xMin = Infinity, xMax = -Infinity;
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
    const toPct = (ndcY: number) => +(((ndcY + 1) * 0.5) * 100).toFixed(1);
    return {
      pct: +pct.toFixed(1),
      topY: +yMax.toFixed(3),
      botY: +yMin.toFixed(3),
      headPct: anyFront ? toPct(headNdcY) : 0,
      waistPct: anyFront ? toPct(waistNdcY) : 0,
      footPct: anyFront ? toPct(yMin) : 0,
      inView,
    };
  }

  /** 28e: 统计当前相机下场地 PLAY 范围内有多少格被任意可见烟雾团在屏幕空间遮盖（要求为 0）。 */
  private countSmokeTilesInPlayArea(): number {
    return this.diagnoseSmokeInPlayArea().total;
  }

  private diagnoseSmokeInPlayArea(): { total: number; byField: Record<string, number> } {
    worldCamera.updateMatrixWorld(true);
    this.group.updateMatrixWorld(true);
    const camInv = worldCamera.matrixWorldInverse;
    const proj = worldCamera.projectionMatrix;
    const fx = proj.elements[0];
    const fy = proj.elements[5];
    if (fx <= 0 || fy <= 0) return { total: 0, byField: {} };

    const isEffectivelyVisible = (o: THREE.Object3D | null): boolean => {
      let cur: THREE.Object3D | null = o;
      while (cur) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    };

    const discs: Array<{ field: string; u: number; v: number; rx: number; ry: number; vz: number; rad: number }> = [];
    const tmpW = new THREE.Vector3();
    const tmpV = new THREE.Vector3();
    const tmpP = new THREE.Vector3();
    const namedFields: ReadonlyArray<[string, SmokePlumeField]> = [
      ['pitSmoke', this.pitSmoke],
      ['hallSmoke', this.hallSmoke],
      ['fieldSmoke', this.fieldSmoke],
    ];
    for (const [fname, field] of namedFields) {
      if (!isEffectivelyVisible(field.mesh)) continue;
      const mw = field.mesh.matrixWorld;
      field.forEachPuff((px, py, pz, size, alpha) => {
        if (alpha < 0.015 || size <= 0.01) return;
        tmpW.set(px, py, pz).applyMatrix4(mw);
        tmpV.copy(tmpW).applyMatrix4(camInv);
        if (tmpV.z >= -0.25) return;
        const depth = -tmpV.z;
        const rad = size * 0.5;
        const rx = (rad * fx) / depth;
        const ry = (rad * fy) / depth;
        tmpP.copy(tmpW).project(worldCamera);
        if (tmpP.x + rx < -1 || tmpP.x - rx > 1 || tmpP.y + ry < -1 || tmpP.y - ry > 1) return;
        discs.push({ field: fname, u: tmpP.x, v: tmpP.y, rx, ry, vz: tmpV.z, rad });
      });
    }
    if (discs.length === 0) return { total: 0, byField: {} };

    let covered = 0;
    const byField: Record<string, number> = { pitSmoke: 0, hallSmoke: 0, fieldSmoke: 0 };
    for (let x = PLAY.x0 + 0.5; x <= PLAY.x1 - 0.5; x += 1.0) {
      for (let z = PLAY.z0 + 0.5; z <= PLAY.z1 - 0.5; z += 1.0) {
        tmpW.set(x, 0.05, z);
        tmpV.copy(tmpW).applyMatrix4(camInv);
        if (tmpV.z >= -0.25) continue;
        tmpP.copy(tmpW).project(worldCamera);
        if (tmpP.x < -1 || tmpP.x > 1 || tmpP.y < -1 || tmpP.y > 1) continue;
        let hitAny = false;
        const hitFields = new Set<string>();
        for (let i = 0; i < discs.length; i++) {
          const d = discs[i];
          // Depth-test parity with WebGL: a puff strictly behind the opaque courtyard floor (vz < tileVz - rad) is occluded
          if (d.vz < tmpV.z - d.rad) continue;
          const du = (tmpP.x - d.u) / d.rx;
          const dv = (tmpP.y - d.v) / d.ry;
          if (du * du + dv * dv <= 1.0) {
            hitAny = true;
            hitFields.add(d.field);
          }
        }
        if (hitAny) {
          covered++;
          for (const hf of hitFields) byField[hf] = (byField[hf] ?? 0) + 1;
        }
      }
    }
    return { total: covered, byField };
  }

  state() {
    const ha = this.host.heroActor();
    const ba = this.host.bossActor();
    const heroBox = this.measureActorScreenPct(ha);
    const bossBox = this.measureActorScreenPct(ba);
    const occluders = this.collectOcclusionMeshes();
    const heroVis = this.measureActorVisibility(ha, occluders);
    const bossVis = this.measureActorVisibility(ba, occluders);
    const templeBelowWidthPct = this.measureTempleBelowWidthPct();
    let heroBossDist = 0;
    if (ha && ba) {
      ha.root.updateMatrixWorld(true);
      ba.root.updateMatrixWorld(true);
      const hpW = new THREE.Vector3();
      const bpW = new THREE.Vector3();
      ha.body.getWorldPosition(hpW);
      ba.body.getWorldPosition(bpW);
      heroBossDist = +Math.hypot(hpW.x - bpW.x, hpW.z - bpW.z).toFixed(2);
    }
    // Projected screen height (% from bottom, 0% = bottom edge, 100% = top edge) of geometric horizon & far burning valley horizon
    worldCamera.updateMatrixWorld(true);
    const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(worldCamera.quaternion).normalize();
    const camPitch = Math.asin(Math.max(-1, Math.min(1, camFwd.y)));
    const halfFovRad = (worldCamera.fov * Math.PI / 180) * 0.5;
    const tanHalf = Math.tan(halfFovRad);
    const geoHorNdc = Math.tan(-camPitch) / Math.max(1e-4, tanHalf);
    const geoHorPct = +(((geoHorNdc + 1) * 0.5) * 100).toFixed(1);
    const farY = TEMPLE_VALLEY_Y + this.midDynamicGroup.position.y;
    const valleyEl = Math.atan2(farY - worldCamera.position.y, 160.0);
    const valHorNdc = Math.tan(valleyEl - camPitch) / Math.max(1e-4, tanHalf);
    const valleyHorPct = +(((valHorNdc + 1) * 0.5) * 100).toFixed(1);
    const snapObj = (o: THREE.Object3D | null) => o ? {
      visible: o.visible && this.nearDynamicGroup.visible,
      pos: [+o.position.x.toFixed(2), +o.position.y.toFixed(2), +o.position.z.toFixed(2)],
      rot: [+o.rotation.x.toFixed(2), +o.rotation.y.toFixed(2), +o.rotation.z.toFixed(2)],
    } : null;
    const smokeDiag = this.diagnoseSmokeInPlayArea();
    const base = {
      introActive: this.introActive,
      introT: +this.introT.toFixed(2),
      shiftActive: this.shiftActive,
      shifted: this.shifted,
      shiftT: +this.shiftT.toFixed(2),
      riseDist: +this.riseDist.toFixed(2),
      platformY: +this.riseDist.toFixed(2),
      cameraY: +(this.riseDist + worldCamera.position.y).toFixed(2),
      cameraLocalY: +worldCamera.position.y.toFixed(2),
      elevated: this.elevated,
      descentActive: this.descentActive,
      descentT: +this.descentT.toFixed(2),
      descentDur: this.descentDur,
      descended: this.descended,
      ruins: {
        p1StaticIntact: !!(this.p1Static && this.p1Static.visible),
        roofL: this.p1Static ? null : snapObj(this.roofL),
        roofR: this.p1Static ? null : snapObj(this.roofR),
        wingW: this.p1Static ? null : snapObj(this.wingW),
        wingE: this.p1Static ? null : snapObj(this.wingE),
        cloisters: this.p1Static ? [] : this.cloisterRoofs.map(c => snapObj(c)),
        hanYueWall: snapObj(this.hanYueWall),
        rubbleVisible: this.rubbleGroup.visible,
        hallFireVisible: (this.woodFireBatch.mesh.visible || this.hallFireGlows.some(h => h.mesh.visible)) && this.nearDynamicGroup.visible,
        woodFireClusters: this.woodFireBatch.mesh.visible && this.nearDynamicGroup.visible ? this.activeWoodFires : 0,
        pitCraterVisible: this.pillarCrater.visible && this.nearDynamicGroup.visible,
        pitSmokeVisible: this.pitSmoke.mesh.visible && this.nearDynamicGroup.visible,
        smokeInPlayAreaGameplayCam: smokeDiag.total,
        smokeInPlayAreaDetail: smokeDiag,
        fireSeaGroundGlow: this.fireSea.getGroundGlow(),
        glowingGroundTiles: (this.fireSea.getGroundGlow() > 0.01 || this.vistaHasGlowVisible() || this.fractureRim.visible || this.p2WarmRim.visible) ? 1 : 0,
        fractureRimVisible: this.fractureRim.visible,
        courtyardPropsVisible: this.play.courtyardPropsGroup.visible,
        bellVisible: this.play.bellGroup.visible,
        ...this.t2Runner.getArenaContinuityInfo(),
      },
      cloudTier: this.volClouds.effectiveTier(),
      camDistOrigin: +worldCamera.position.length().toFixed(1),
      camPitchDeg: +(camPitch * 180 / Math.PI).toFixed(1),
      heroScreenPct: heroBox?.pct ?? 0,
      heroHeadPct: heroBox?.headPct ?? 0,
      heroWaistPct: heroBox?.waistPct ?? 0,
      heroFootPct: heroBox?.footPct ?? 0,
      heroInView: heroBox?.inView ?? false,
      bossScreenPct: bossBox?.pct ?? 0,
      heroVisible: heroVis.visible,
      heroVisiblePts: heroVis.pts,
      bossVisible: bossVis.visible,
      bossVisiblePts: bossVis.pts,
      templeBelowWidthPct,
      gameplayMarkersVisibleDuringShift: this.shiftActive
        ? ((this.host.countGameplayMarkers?.() ?? 0) + this.play.visibleGameplayMarkerCount())
        : 0,
      heroBossDist,
      geoHorPct,
      valleyHorPct,
      qteMode: this.qteMode,
      qte: this.qte ? {
        active: this.qte.active,
        ...this.qte.getResult(),
        hud: this.qte.hudState(),
      } : null,
      bellPos: [
        +this.bellGroup.position.x.toFixed(2),
        +this.bellGroup.position.y.toFixed(2),
        +this.bellGroup.position.z.toFixed(2),
      ],
      debrisMaxPenetrationCm: this.shiftCollapseFx.getPenetrationStats().maxPenetrationCm,
      debrisPenetrationDetail: this.shiftCollapseFx.getPenetrationStats(),
    };
    return this.t2Runner.active || this.t2Runner.shifted
      ? { ...base, ...this.t2Runner.measureState() }
      : { ...base, branch: this.t2Runner.chosenBranch, activeZone: 1 };
  }

  dispose() {
    if (this.savedP1Grade) {
      GRADE.sat = this.savedP1Grade.sat;
      GRADE.exposure = this.savedP1Grade.exposure;
      this.savedP1Grade = null;
    }
    this.play.dispose();
    this.p2Riders.dispose();
    this.bossIntro.dispose();
    this.t2Runner.dispose();
    this.shiftCollapseFx.dispose();
    this.cineShot.stop();
    this.hideMidAscentVisuals();
    this.qte?.dispose();
    this.qteChoreo.dispose();
    this.resetMinionPoses();
    unregisterPostDofLayer(this.holdBoltHaloCol);
    unregisterPostDofLayer(this.holdBoltHaloTip);
    for (const m of this.holdFgCloudMeshes) unregisterPostDofLayer(m);
    this.holdFgCloudTex.dispose();
    this.holdBoltHaloTex.dispose();
    this.stageEdgeMistTex.dispose();
    this.distantRainVeilTex.dispose();
    this.holdPillarBoltLit.dispose();
    CINE_LENS.reset();
    bindSetpieceAudioClock(null);
    audio.hum(0);
    audio.releasePrefix('ub_sp_');
    this.host.hideBossBanner?.();
    if (this.p2FlashT > 0) {
      this.p2FlashT = 0;
      GRADE.exposure = this.p2BaseExp;
    }
    setActiveLightning(null);
    this.host.setHeroScriptPose(null);
    this.clearWarns();
    this.lightning.dispose();
    this.volClouds.dispose();
    this.skyCards.dispose();
    this.clouds.dispose();
    this.rushFx.dispose();
    this.fireSea.dispose();
    this.fieldSmoke.dispose();
    this.hallSmoke.dispose();
    this.pitSmoke.dispose();
    this.pitSparks.dispose();
    this.woodFireBatch.dispose();
    this.hallFireTex?.dispose();
    this.hallFireTex = null;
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
