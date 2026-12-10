// 28a · 破庙 · 石雷 转阶段（3.60 秒纯观赏演出，无按键提示、无一闪、无黑底白人、无跑酷跳跃）
//   镜头 1 · 天裂 (0.00..1.45s)：低机位黑天大远景，雷劈裂大殿，残殿塌落露出火海，石台震裂离地；
//   镜头 2 · 升   (1.45..2.95s)：低机位宽广侧仰拍，刘白脚踏断裂石台、石雷立于高耸岩柱冲入云层，残垣雨丝视差下掠；
//   收尾交还     (2.95..3.60s)：穿出云层落至云上崖顶，镜头平滑抬回俯视战斗视角，无缝交回操作。
import * as THREE from 'three';
import { V3, scene as worldScene, camera as worldCamera, lightFocus, prewarmSubtree } from '../engine/world';
import { FLOOR } from '../asm/roomShape';
import type { Solid } from './solids';
import type { BattleActor } from '../bestiary/battle';
import { CineShotPlayer, type CineShotKnot, type CineShotPose } from './cineShot';
import { CINE_LENS, registerPostDofLayer, unregisterPostDofLayer } from '../look/cineLens';
import { setActorCelOverride } from '../look/actorFace';
import { GRADE } from '../look/post';
import type {
  SetpieceQteChain,
  SetpieceQteHudState,
  SetpieceQteInputSnap,
  SetpieceQteMode,
} from './setpieceQte';
import { LightningRibbonBatch, buildJaggedBoltSegs, type LightningSystem } from './elementFx';
import type { VolumetricCloudSystem } from '../look/volumetricClouds';
import {
  buildContinuousTempleChaseWorld,
  P2_TEMPLE_OFFSET_Y,
  P2_TEMPLE_OFFSET_Z,
  P2_TEMPLE_CLIFF_LAYOUT,
  type ContinuousTempleWorld,
} from './templeChaseStages';
import {
  buildSpiralDebrisPlatform,
  buildAmbientTempleFragment,
} from './templeV3Props';
import { VoxWorld } from '../look/voxkit';
import { toon } from '../look/toon';
import { HC } from '../asm/hanmo/hj_temple_kit';
import { fxChips, fxSmoke } from '../fx/fx';
import {
  CineActorController,
  applyBreathOverlay,
  createZeroPose,
  sampleCineTrack,
  type CinePose,
  type CineTrack,
} from './cineActing';
import { followShadow } from '../scenes/stage';
import { shake } from '../engine/clock';
import { cue, bindSetpieceAudioClock, syncSetpieceAudioEpoch } from '../../audio/cues';
import { audio } from '../../audio/audio';
import { TUNE } from './tune';
import type { TempleHost } from './templeSetpiece';

export type TempleBranchChoice = 'left' | 'right';

export interface TempleRiseSyncState {
  shiftT: number;
  riseDist: number;
  heroY?: number;
  midYOverride?: number;
  brakeOvershootY: number;
  hallSplit: boolean;
  perimeterTrace: boolean;
  fractureRimOn: boolean;
  stokeCrater: boolean;
  punchAmt: number;
  breakout: number;
  skyMood: number;
  stars: number;
  fireGlow: number;
  duskRim: number;
  cloudMode: 'p1' | 'hold' | 'p2';
  cloudY: number;
  cloudOpacity?: number;
  rushAmt: number;
  stormRim: number;
  groundReflectAmt: number;
  coldRimOn: boolean;
  holdGlow: number;
  dt: number;
}

/** 转阶段总时长：3.85 秒（严格满足 3~4 秒、只看不按、≤ 4 秒门禁，留足两跳每跳 ≥0.35s 清晰读秒）。 */
export const T2_SHIFT_DUR = 3.85;
/** 28f: 转阶段硬保底时长（超过 4.5 秒无论任何异常都强制收尾并打印控制台警告，绝不卡死）。 */
export const T2_SHIFT_WATCHDOG_SEC = 4.5;
const T_HALL_SPLIT = 0.18;
const T_LIFTOFF = 0.65;
const T_CUT_ASCENT = 1.12;
const T_CLIFF_ARRIVE = 3.25;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 刘白藏锋立姿（纯前向 FK，刀在鞘内，零手臂 IK）。 */
const HERO_POISE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.08, hipZ: 0.02, footLZ: 0.24, footRZ: -0.22, splayL: 0.10, splayR: -0.10 },
        rot: {
          hips: [0.06, -0.22, 0], spine: [0.08, 0.28, 0], chest: [0.06, 0.24, 0], head: [-0.10, -0.22, 0],
          armR: [0.16, 0.28, -0.14], foreR: [-0.92, 0, 0],
          armL: [-0.08, 0.20, 0.14], foreL: [-0.58, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.13, hipZ: 0.04, footLZ: 0.28, footRZ: -0.26, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0.08, -0.26, 0], spine: [0.12, 0.34, 0], chest: [0.08, 0.28, 0], head: [-0.14, -0.26, 0],
          armR: [0.18, 0.30, -0.12], foreR: [-0.98, 0, 0],
          armL: [-0.06, 0.22, 0.12], foreL: [-0.62, 0, 0],
        },
        bladeAim: [-0.28, 2.42, -1.20],
      },
    },
  ],
};

/** 石雷单手高举铜头戟召雷立姿（大轮廓动作，纯前向 FK，零手臂 IK）。 */
const SHILEI_SUMMON_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyPos: [0, -0.02, 0],
        rot: {
          hips: [0.02, -0.14, 0], spine: [-0.08, -0.10, 0], chest: [-0.08, -0.08, 0], head: [-0.16, 0.10, 0],
          legL: [-0.22, 0, 0.14], shinL: [0.26, 0, 0], legR: [0.18, 0, -0.14], shinR: [0.22, 0, 0],
          armR: [-2.48, 0.10, -0.16], foreR: [-0.18, 0, 0],
          armL: [-0.42, 0.16, 0.36], foreL: [-0.46, 0, 0],
        },
      },
    },
    {
      t: 0.55,
      pose: {
        bodyPos: [0, 0.0, 0],
        rot: {
          hips: [-0.06, 0.08, 0], spine: [-0.14, 0.06, 0], chest: [-0.10, 0.04, 0], head: [-0.22, -0.06, 0],
          legL: [-0.20, 0, 0.14], shinL: [0.24, 0, 0], legR: [0.16, 0, -0.14], shinR: [0.20, 0, 0],
          armR: [-2.70, 0.06, -0.14], foreR: [-0.14, 0, 0],
          armL: [-0.60, 0.18, 0.44], foreL: [-0.42, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        bodyPos: [0, -0.04, 0],
        rot: {
          hips: [0.04, -0.06, 0], spine: [-0.08, -0.04, 0], chest: [-0.06, -0.04, 0], head: [-0.14, 0.06, 0],
          legL: [-0.24, 0, 0.14], shinL: [0.28, 0, 0], legR: [0.20, 0, -0.14], shinR: [0.24, 0, 0],
          armR: [-2.56, 0.08, -0.16], foreR: [-0.16, 0, 0],
          armL: [-0.46, 0.16, 0.38], foreL: [-0.44, 0, 0],
        },
      },
    },
  ],
};

interface SeamRest {
  l0: number; l1: number; l2: number;
  r0: number; r1: number; r2: number;
}

function captureRestSeams(a: BattleActor | null): SeamRest | null {
  if (!a) return null;
  a.root.updateMatrixWorld(true);
  const dist = (p?: THREE.Object3D, c?: THREE.Object3D) => {
    if (!p || !c) return 0;
    const wp = new THREE.Vector3(), wc = new THREE.Vector3();
    p.getWorldPosition(wp); c.getWorldPosition(wc);
    return wp.distanceTo(wc);
  };
  const b = a.bones;
  return {
    l0: dist(b.chest, b.armL), l1: dist(b.armL, b.foreL), l2: dist(b.foreL, b.handL),
    r0: dist(b.chest, b.armR), r1: dist(b.armR, b.foreR), r2: dist(b.foreR, b.handR),
  };
}

function measureMaxSeamErrCm(a: BattleActor | null, rest: SeamRest | null): number {
  if (!a || !rest) return 0;
  const cur = captureRestSeams(a);
  if (!cur) return 0;
  const m = Math.max(
    Math.abs(cur.l0 - rest.l0), Math.abs(cur.l1 - rest.l1), Math.abs(cur.l2 - rest.l2),
    Math.abs(cur.r0 - rest.r0), Math.abs(cur.r1 - rest.r1), Math.abs(cur.r2 - rest.r2),
  );
  return +(m * 100).toFixed(2);
}

/** 刘白踩下落碎石腾空跃起姿（纯前向 FK，刀在鞘内，零手臂 IK）。 */
const HERO_LEAP_POSE: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyPos: [0, -0.14, 0],
        rot: {
          hips: [0.24, -0.10, 0], spine: [0.30, 0.08, 0], chest: [0.14, 0.06, 0], head: [-0.26, 0.04, 0],
          legL: [-0.92, 0, 0.12], shinL: [1.32, 0, 0], legR: [0.36, 0, -0.10], shinR: [0.82, 0, 0],
          armR: [0.32, 0.22, -0.26], foreR: [-0.94, 0, 0],
          armL: [-0.46, 0.16, 0.34], foreL: [-0.72, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 0.5,
      pose: {
        bodyPos: [0, 0.02, 0],
        rot: {
          hips: [0.16, 0.06, 0], spine: [0.22, -0.06, 0], chest: [0.10, -0.04, 0], head: [-0.20, 0.02, 0],
          legL: [-1.14, 0, 0.14], shinL: [1.46, 0, 0], legR: [-0.52, 0, -0.12], shinR: [1.10, 0, 0],
          armR: [0.24, 0.26, -0.18], foreR: [-0.98, 0, 0],
          armL: [-0.74, 0.14, 0.44], foreL: [-0.54, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 1.0,
      pose: {
        bodyPos: [0, -0.04, 0],
        rot: {
          hips: [0.12, -0.08, 0], spine: [0.18, 0.08, 0], chest: [0.08, 0.06, 0], head: [-0.14, 0.0, 0],
          legL: [-0.56, 0, 0.12], shinL: [0.48, 0, 0], legR: [0.26, 0, -0.10], shinR: [0.64, 0, 0],
          armR: [0.20, 0.28, -0.16], foreR: [-0.92, 0, 0],
          armL: [-0.36, 0.20, 0.30], foreL: [-0.66, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
  ],
};

/** 28c: 制作岩柱剥落土石块（横平竖直体素大块，纯重力下坠）。 */
function buildFallingRockClod(seed: number): THREE.Group {
  const w = new VoxWorld(0.14, true);
  const hx = 3 + (seed % 3);
  const hy = 2 + ((seed >> 2) % 3);
  const hz = 3 + ((seed >> 4) % 3);
  w.box(-hx, -hy, -hz, hx, hy, hz, seed & 1 ? HC.stoneD : HC.earthD);
  w.box(-hx + 1, hy, -hz + 1, hx - 1, hy + 1, hz - 1, seed & 2 ? HC.slab : HC.stone);
  const g = new THREE.Group();
  g.name = `templeFallingRockClod_${seed}`;
  for (const m of w.build({ glow: 1.0 })) {
    m.castShadow = false;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

interface SteppingChunkSpec {
  mesh: THREE.Group;
  x: number;
  z: number;
  y0: number;
  releaseT: number;
  kickT: number;
  vy0: number;
  g: number;
  kickVy: number;
  vxPost: number;
  vzPost: number;
  rotVel: [number, number, number];
  kickBurstDone: boolean;
  lastY: number;
  lastVy: number;
}

interface GravityDebrisSpec {
  mesh: THREE.Group;
  x0: number;
  y0: number;
  z0: number;
  vx: number;
  vy0: number;
  vz: number;
  g: number;
  releaseT: number;
  rot0: [number, number, number];
  rotVel: [number, number, number];
  lastY: number;
  lastVy: number;
}

function evalSteppingChunk(sc: SteppingChunkSpec, t: number): { visible: boolean; x: number; y: number; z: number; vy: number; rx: number; ry: number; rz: number } {
  if (t < sc.releaseT) {
    return { visible: false, x: sc.x, y: sc.y0, z: sc.z, vy: 0, rx: 0, ry: 0, rz: 0 };
  }
  const age = t - sc.releaseT;
  let y = sc.y0 + sc.vy0 * age - 0.5 * sc.g * age * age;
  let vy = sc.vy0 - sc.g * age;
  let x = sc.x;
  let z = sc.z;
  let rx = 0.05 * age;
  let ry = 0.08 * age;
  let rz = -0.06 * age;
  if (t > sc.kickT) {
    const ka = t - sc.kickT;
    y += sc.kickVy * ka;
    vy += sc.kickVy;
    x += sc.vxPost * ka;
    z += sc.vzPost * ka;
    rx += sc.rotVel[0] * ka;
    ry += sc.rotVel[1] * ka;
    rz += sc.rotVel[2] * ka;
  }
  const visible = y > -44.0;
  return { visible, x, y, z, vy, rx, ry, rz };
}

export function evalAltarRiseDist(t: number): number {
  if (t <= T_LIFTOFF) return 0;
  if (t < T_CUT_ASCENT) {
    const u = (t - T_LIFTOFF) / (T_CUT_ASCENT - T_LIFTOFF);
    return 4.2 * u * u;
  }
  if (t < 2.75) {
    // 升镜前中段匀速稳升（4.2m -> 46m），让下方燃烧大殿与西廊火光肉眼可见地一帧帧往下退！
    const u = (t - T_CUT_ASCENT) / (2.75 - T_CUT_ASCENT);
    return 4.2 + 41.8 * Math.pow(u, 1.15);
  }
  if (t < T_CLIFF_ARRIVE) {
    const u = (t - 2.75) / (T_CLIFF_ARRIVE - 2.75);
    return 46.0 + 64.0 * smooth(u);
  }
  return 110.0;
}

export class TempleT2Runner {
  readonly group = new THREE.Group();
  active = false;
  shifted = false;
  shiftT = 0;
  pendingCameraCut = false;
  chosenBranch: TempleBranchChoice = 'left';

  private chaseWorld: ContinuousTempleWorld | null = null;
  private ascentGroup = new THREE.Group();
  // 28c: 零稳稳悬空浮台！只有崩裂下落的3块踩脚碎石 + 沿岩柱/台沿重力下坠的建筑与土石碎块（全程 vy < 0 加速下坠直至出画）
  private steppingChunks: SteppingChunkSpec[] = [];
  private gravityDebris: GravityDebrisSpec[] = [];
  private baseSceneryRoots: Array<{ obj: THREE.Object3D; baseY: number }> = [];
  private p1ArenaSolids: Solid[] = [];
  private p2ArenaSolids: Solid[] = [];
  private p2TopologyApplied = false;
  private clifftopLockedInShift = false;
  private heroScabbard: THREE.Group | null = null;
  private maxStationaryFloatObserved = 0;

  // 28b/28d: 转阶段专属粗雷（天裂 & 远雷剪影闪光）+ 冷灰暴雨丝 + 柔和远云雷光背板（零硬边，照出刘白剪影）
  private shiftBoltHalo: LightningRibbonBatch;
  private shiftBoltCore: LightningRibbonBatch;
  private shiftRainBatch: LightningRibbonBatch;
  private shiftRainDrops: Array<{ rx: number; ry: number; rz: number; len: number; w: number; spd: number }> = [];
  private cloudBackdropMesh: THREE.Mesh | null = null;
  private cloudBackdropTex: THREE.CanvasTexture | null = null;
  private savedShiftLights = new Map<THREE.Light, number>();
  private shiftLightsDimmed = false;
  private shiftCelApplied = false;
  private savedGrade: { sat: number; exposure: number; vig: number } | null = null;

  private cineShot = new CineShotPlayer();
  private heroCtrl = new CineActorController();
  private bossCtrl = new CineActorController();
  private heroWork: CinePose = createZeroPose();
  private bossWork: CinePose = createZeroPose();
  private heroRestSeams: SeamRest | null = null;
  private bossRestSeams: SeamRest | null = null;

  private frozenShiftT: number | null = null;
  private shiftWallStartMs = 0;
  private lastStepWallMs = 0;
  private shiftWallElapsedSec = 0;
  private watchdogTriggered = false;
  private lastShotId = -1;
  private firedCleave = false;
  private firedCleave2 = false;
  private firedJumpFlash1 = false;
  private firedJumpFlash2 = false;
  private firedJumpFlash3 = false;
  private lastHeroPos = V3(-2.1, 0, 2.2);
  private lastBossPos = V3(2.4, 0, -2.5);

  constructor(
    private host: TempleHost,
    private qte: SetpieceQteChain | null,
    private lightning: LightningSystem,
    private volClouds: VolumetricCloudSystem,
    private setMoodState: (m: 'base' | 'omen' | 'cloud' | 'p2') => void,
    private hideP1TempleExtras: (hide: boolean) => void,
    private syncRiseVisuals: (s: TempleRiseSyncState) => void,
  ) {
    this.group.name = 'templeT2Runner';
    this.ascentGroup.name = 'templeShiftAscentProps';
    this.ascentGroup.visible = false;
    this.group.add(this.ascentGroup);

    this.shiftBoltHalo = new LightningRibbonBatch(520, {
      name: 'templeShiftBoltHalo',
      additive: true,
      useGlowTex: true,
      opacity: 0.78,
      renderOrder: 22,
    });
    this.shiftBoltCore = new LightningRibbonBatch(520, {
      name: 'templeShiftBoltCore',
      additive: true,
      useGlowTex: false,
      opacity: 0.98,
      renderOrder: 23,
    });
    this.shiftRainBatch = new LightningRibbonBatch(260, {
      name: 'templeShiftRain',
      additive: true,
      useGlowTex: false,
      opacity: 0.34,
      renderOrder: 20,
    });
    this.shiftBoltHalo.mesh.userData.cineHdrBoost = [1.05, 1.22, 1.85];
    this.shiftBoltCore.mesh.userData.cineHdrBoost = [1.85, 2.05, 2.55];
    this.shiftRainBatch.mesh.userData.cineHdrBoost = [0.85, 0.95, 1.15];
    registerPostDofLayer(this.shiftBoltHalo.mesh);
    registerPostDofLayer(this.shiftBoltCore.mesh);
    registerPostDofLayer(this.shiftRainBatch.mesh);
    this.group.add(this.shiftBoltHalo.mesh, this.shiftBoltCore.mesh, this.shiftRainBatch.mesh);

    let rs = 28203;
    const rng = () => {
      rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0;
      return rs / 4294967296;
    };
    for (let i = 0; i < 220; i++) {
      this.shiftRainDrops.push({
        rx: (rng() - 0.5) * 34,
        ry: rng() * 18 - 4,
        rz: (rng() - 0.5) * 24,
        len: 1.5 + rng() * 1.9,
        w: 0.015 + rng() * 0.012,
        spd: 22 + rng() * 10,
      });
    }
    void this.qte;
  }

  private dimCourtyardLightsForShot1(on: boolean) {
    if (on) {
      if (this.shiftLightsDimmed) return;
      this.shiftLightsDimmed = true;
      this.savedShiftLights.clear();
      worldScene.traverse(o => {
        if (!(o as THREE.Light).isLight) return;
        const lt = o as THREE.Light;
        if ((lt as THREE.PointLight).isPointLight) {
          this.savedShiftLights.set(lt, lt.intensity);
          lt.intensity *= 0.16;
        }
      });
    } else if (this.shiftLightsDimmed) {
      this.shiftLightsDimmed = false;
      for (const [lt, base] of this.savedShiftLights) {
        lt.intensity = base;
      }
      this.savedShiftLights.clear();
    }
  }

  private clearShiftFx() {
    this.shiftBoltHalo.reset();
    this.shiftBoltHalo.commit();
    this.shiftBoltCore.reset();
    this.shiftBoltCore.commit();
    this.shiftRainBatch.reset();
    this.shiftRainBatch.commit();
    if (this.cloudBackdropMesh) this.cloudBackdropMesh.visible = false;
    this.dimCourtyardLightsForShot1(false);
    if (this.shiftCelApplied) {
      setActorCelOverride(null);
      this.shiftCelApplied = false;
    }
    if (this.savedGrade) {
      GRADE.sat = this.savedGrade.sat;
      GRADE.exposure = this.savedGrade.exposure;
      GRADE.vig = this.savedGrade.vig;
      this.savedGrade = null;
    }
  }

  setBranchOverride(b: TempleBranchChoice | null) {
    if (b) this.chosenBranch = b;
  }

  private p1RefsCaptured = false;

  /** 28f: 在一阶段提前构好云顶断崖与下落碎石几何，避免转阶段首帧同步卡顿。 */
  prewarmGeometry() {
    this.ensureGeometryBuilt();
  }

  private ensureGeometryBuilt() {
    if (this.chaseWorld) return;
    this.chaseWorld = buildContinuousTempleChaseWorld();
    this.group.add(this.chaseWorld.root);

    // 28d: 柔和远云雷光背板（多团水平展布的积雨云柔光贴图，杜绝圆形聚光球感！每次落脚随远雷照亮整片云层，挑出刘白剪影）
    if (typeof document !== 'undefined') {
      const cv = document.createElement('canvas');
      cv.width = 256; cv.height = 128;
      const g2 = cv.getContext('2d');
      if (g2) {
        const lobes: ReadonlyArray<readonly [number, number, number, number, number]> = [
          [ 62, 68, 56, 32, 0.58],
          [116, 56, 68, 40, 0.72],
          [176, 66, 62, 34, 0.62],
          [214, 76, 40, 26, 0.42],
          [ 34, 78, 34, 22, 0.36],
          [138, 80, 74, 28, 0.46],
        ];
        for (const [cxL, cyL, rxL, ryL, alpha] of lobes) {
          g2.save();
          g2.translate(cxL, cyL);
          g2.scale(rxL, ryL);
          const gr = g2.createRadialGradient(0, 0, 0.08, 0, 0, 1.0);
          gr.addColorStop(0.00, `rgba(210, 224, 240, ${alpha})`);
          gr.addColorStop(0.45, `rgba(155, 172, 194, ${alpha * 0.55})`);
          gr.addColorStop(0.80, `rgba(104, 120, 140, ${alpha * 0.16})`);
          gr.addColorStop(1.00, 'rgba(60, 74, 92, 0.00)');
          g2.fillStyle = gr;
          g2.beginPath();
          g2.arc(0, 0, 1.0, 0, Math.PI * 2);
          g2.fill();
          g2.restore();
        }
      }
      this.cloudBackdropTex = new THREE.CanvasTexture(cv);
      const bm = new THREE.Mesh(
        new THREE.PlaneGeometry(58, 24),
        new THREE.MeshBasicMaterial({
          map: this.cloudBackdropTex,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
          toneMapped: true,
        }),
      );
      bm.name = 'templeShiftCloudFlashBackdrop';
      bm.visible = false;
      bm.frustumCulled = false;
      bm.renderOrder = 18;
      registerPostDofLayer(bm);
      this.ascentGroup.add(bm);
      this.cloudBackdropMesh = bm;
    }

    // 28d: 2 块比刘白更大的崩裂下落大石块（~4.4m×4.8m，放在西汉阙外侧纯净亮云背景下，严格重力下坠 vy < -1.4，每跳落脚清晰停留 ≥0.36s）
    const stepDefs: ReadonlyArray<{
      kind: 'slab' | 'pavilion' | 'roof';
      x: number; z: number; y0: number;
      releaseT: number; kickT: number; vy0: number; g: number;
      kickVy: number; vxPost: number; vzPost: number;
      rotVel: [number, number, number]; scale: number;
    }> = [
      { kind: 'slab',     x: -15.4, z: 5.8, y0: 1.55, releaseT: 1.06, kickT: 1.48, vy0: -1.5, g: 7.8, kickVy: -6.4, vxPost: -1.8, vzPost: 1.3, rotVel: [ 0.65,  0.40,  0.85], scale: 1.45 },
      { kind: 'pavilion', x: -12.0, z: 5.0, y0: 2.55, releaseT: 1.52, kickT: 2.20, vy0: -1.5, g: 8.0, kickVy: -6.4, vxPost: -1.5, vzPost: 1.1, rotVel: [-0.60,  0.48,  0.90], scale: 1.38 },
    ];
    for (let i = 0; i < stepDefs.length; i++) {
      const sd = stepDefs[i];
      const mesh = buildSpiralDebrisPlatform(sd.kind, 20 + i);
      mesh.scale.setScalar(sd.scale);
      mesh.visible = false;
      this.ascentGroup.add(mesh);
      this.steppingChunks.push({
        mesh,
        x: sd.x, z: sd.z, y0: sd.y0,
        releaseT: sd.releaseT, kickT: sd.kickT,
        vy0: sd.vy0, g: sd.g, kickVy: sd.kickVy,
        vxPost: sd.vxPost, vzPost: sd.vzPost,
        rotVel: sd.rotVel, kickBurstDone: false,
        lastY: sd.y0, lastVy: 0,
      });
    }

    // 28c: 12 块从粗岩柱侧面与石台外圈崩落的碎砖/残檐/断梁/土石块，全部按真实重力加速下坠到看不见为止（0 悬空静止！）
    const debSpecs: ReadonlyArray<readonly [boolean, number, number, number, number, number, number, number, number, number]> = [
      // [isArch, archOrSeed, x0, y0, z0, vx, vy0, vz, g, releaseT]
      [true,  0,  11.4, -0.4,  2.4,  2.2, -1.6,  0.8, 20.0, 0.92],
      [true,  1, -11.6, -0.3, -1.8, -2.5, -1.8, -0.4, 21.0, 1.04],
      [true,  2,   9.6, -0.5, -9.2,  1.8, -1.4, -1.6, 22.0, 1.18],
      [true,  3, -10.8, -0.4,  4.8, -2.1, -1.5,  1.5, 20.0, 1.38],
      [true,  0,   8.2, -0.6,  5.2,  2.4, -2.0,  1.8, 22.0, 1.54],
      [true,  1,  -6.4, -0.5, -11.2,-1.6, -1.8, -1.9, 23.0, 1.72],
      [false, 11, -8.8, -2.6,  5.0, -1.8, -2.4,  1.6, 24.0, 1.36],
      [false, 17, -3.4, -4.2,  6.2, -0.8, -2.8,  2.1, 25.0, 1.46],
      [false, 23,  4.6, -3.5,  5.8,  1.6, -2.6,  1.8, 24.0, 1.62],
      [false, 31, -9.2, -6.5,  0.8, -2.2, -3.0,  0.6, 25.0, 1.82],
      [false, 37,  7.4, -5.2,  3.2,  2.1, -2.8,  1.4, 24.0, 2.02],
      [false, 43, -4.8, -3.8,  5.4, -1.4, -2.5,  1.9, 25.0, 2.22],
    ];
    for (let i = 0; i < debSpecs.length; i++) {
      const [isArch, key, x0, y0, z0, vx, vy0, vz, g, releaseT] = debSpecs[i];
      const mesh = isArch ? buildAmbientTempleFragment(key) : buildFallingRockClod(key);
      if (isArch) mesh.scale.setScalar(0.72);
      mesh.visible = false;
      this.ascentGroup.add(mesh);
      this.gravityDebris.push({
        mesh,
        x0, y0, z0, vx, vy0, vz, g, releaseT,
        rot0: [0.08 * (i % 3 - 1), i * 0.7, 0.06 * (i % 2 ? 1 : -1)],
        rotVel: [(i % 2 ? 1 : -1) * 1.15, (i % 3 - 1) * 0.85, (i % 2 ? -1 : 1) * 1.35],
        lastY: y0, lastVy: 0,
      });
    }
    void prewarmSubtree(this.group);
  }

  private ensureWorldBuilt() {
    this.ensureGeometryBuilt();
    if (this.p1RefsCaptured) return;
    this.p1RefsCaptured = true;
    for (const ch of this.host.root.children) {
      if (ch.name === 'templeSetpiece') continue;
      if ((ch as THREE.Light).isLight) continue;
      if (ch.name.startsWith('templeVista') || ch.name.startsWith('farHorizon') || ch.name === 'farVoxelSmoke') continue;
      this.baseSceneryRoots.push({ obj: ch, baseY: ch.position.y });
    }
    for (const s of this.host.solids.list) {
      if (s.on) this.p1ArenaSolids.push(s);
    }
  }

  private ensureHeroScabbard(hero: BattleActor) {
    if (this.heroScabbard) return;
    const hips = hero.bones.hips;
    if (!hips) return;
    const sc = new THREE.Group();
    sc.name = 'templeShiftTempScabbard';
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.72), toon(0x1b191d));
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.095, 0.07), toon(0xb88c3e));
    mouth.position.z = 0.34;
    sc.add(body, mouth);
    sc.position.set(0.24, 0.04, -0.18);
    sc.rotation.set(0.22, 0.08, 0);
    sc.userData.noBatch = true;
    hips.add(sc);
    this.heroScabbard = sc;
  }

  private restoreHeroBladeAndScabbard() {
    const ha = this.host.heroActor();
    if (ha) {
      const b = ha.bones as Record<string, THREE.Object3D | undefined>;
      if (b.blade) b.blade.visible = true;
      if (b.weapon) b.weapon.visible = true;
    }
    if (this.heroScabbard) {
      this.heroScabbard.parent?.remove(this.heroScabbard);
      this.heroScabbard.traverse(o => {
        if (o instanceof THREE.Mesh) {
          o.geometry?.dispose();
          (o.material as THREE.Material)?.dispose();
        }
      });
      this.heroScabbard = null;
    }
  }

  private resetArmBonePositions(a: BattleActor) {
    const b = a.bones;
    for (const k of ['shL', 'armL', 'foreL', 'handL', 'shR', 'armR', 'foreR', 'handR'] as const) {
      const bn = b[k];
      if (bn?.rest) bn.position.copy(bn.rest.p);
    }
  }

  private buildCineKnots(): CineShotKnot[] {
    return [
      // 镜头 1 · 天裂与破土顶起 (0.00..1.35s)：院内极低机位大广角仰拍，三道粗雷劈裂大殿，0.72s 起粗岩柱顶起同一块院子！
      {
        t: 0.0,
        base: [0.0, 0.78, 13.4],
        look: [0.0, 5.6, -12.5],
        fov: 58,
        lens: { aperture: 0, halation: 0.34, anamorphic: 0.14, grain: 0.08, vignette: 0.24, letterbox: 0.10 },
      },
      {
        t: T_CUT_ASCENT - 0.02,
        base: [0.0, 1.05, 13.8],
        look: [0.0, 5.2, -12.5],
        fov: 59,
        lens: { aperture: 0, halation: 0.36, anamorphic: 0.15, grain: 0.09, vignette: 0.25, letterbox: 0.10 },
      },
      // 镜头 2 · 升 (1.12..3.25s)：西南低广角（远景不拉中景），左侧亮云天空专门留给刘白踩两块下落巨石凌空两跳（彻底避开汉阙重叠），
      // 右中为分层湿岩柱顶起整块庭院，左下可见燃烧塌廊与主殿火光随上升一帧帧往下退！
      {
        t: T_CUT_ASCENT,
        cut: true,
        base: [-22.8, -2.4, 21.4],
        look: [-5.2, -1.6, 0.2],
        fov: 50,
        lens: { aperture: 0, halation: 0.16, anamorphic: 0.05, grain: 0.05, vignette: 0.12, letterbox: 0.10 },
      },
      {
        t: T_CLIFF_ARRIVE - 0.02,
        base: [-19.8, 0.8, 19.6],
        look: [-3.2, 0.2, -0.6],
        fov: 48,
        lens: { aperture: 0, halation: 0.15, anamorphic: 0.05, grain: 0.05, vignette: 0.10, letterbox: 0.10 },
      },
      // 镜头 3 · 云上交还 (3.00..3.60s)：同一块院子已冲破云层，平滑切回俯视战斗视角（零换景！）
      {
        t: T_CLIFF_ARRIVE,
        cut: true,
        base: [0.0, 5.6, 17.8],
        look: [0.0, 1.6, -1.2],
        fov: 48,
        lens: { aperture: 0, halation: 0.16, anamorphic: 0.05, grain: 0.04, vignette: 0.10, letterbox: 0.04 },
      },
      {
        t: T2_SHIFT_DUR,
        base: 'normal',
        look: 'normal',
        fov: 'normal',
        lens: { aperture: 0, halation: 0, anamorphic: 0, grain: 0, vignette: 0, letterbox: 0 },
      },
    ];
  }

  start(_qteMode: SetpieceQteMode = null) {
    if (this.active || this.shifted) return;
    this.ensureWorldBuilt();
    this.active = true;
    this.shiftT = 0;
    const now0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.shiftWallStartMs = now0;
    this.lastStepWallMs = now0;
    this.shiftWallElapsedSec = 0;
    this.watchdogTriggered = false;
    this.frozenShiftT = null;
    this.clifftopLockedInShift = false;
    this.lastShotId = -1;
    this.firedCleave = false;
    this.firedCleave2 = false;
    this.firedJumpFlash1 = false;
    this.firedJumpFlash2 = false;
    this.firedJumpFlash3 = false;
    this.maxStationaryFloatObserved = 0;
    for (const sc of this.steppingChunks) {
      sc.kickBurstDone = false;
      sc.mesh.visible = false;
      sc.lastVy = 0;
    }
    for (const gd of this.gravityDebris) {
      gd.mesh.visible = false;
      gd.lastVy = 0;
    }
    this.pendingCameraCut = true;
    this.heroCtrl.reset();
    this.bossCtrl.reset();
    const ha0 = this.host.heroActor();
    const ba0 = this.host.bossActor();
    if (ha0) { ha0.body.scale.set(1, 1, 1); this.resetArmBonePositions(ha0); }
    if (ba0) { ba0.body.scale.set(1, 1, 1); this.resetArmBonePositions(ba0); }
    this.heroRestSeams = captureRestSeams(ha0);
    this.bossRestSeams = captureRestSeams(ba0);

    GRADE.flash = 0;
    GRADE.flashHold = false;
    GRADE.impact = 0;
    GRADE.setpieceHdr = false;

    this.host.onShiftStart?.();
    this.host.setHeroInv(10);
    this.host.setHeroScriptPose(() => {});
    this.hideP1TempleExtras(false);
    this.ascentGroup.visible = false;
    if (this.chaseWorld) this.chaseWorld.root.visible = false;

    syncSetpieceAudioEpoch();
    bindSetpieceAudioClock(() => this.shiftT);
    audio.startLoop('rumble', 'ub_sp_rumble_loop_', { gain: 0.22, rate: 0.95, fadeIn: 0.35, followSlow: false });
    audio.startLoop('wind_rise', 'ub_sp_wind_rise_loop_', { gain: 0.14, rate: 1.0, fadeIn: 0.45, followSlow: false });

    this.cineShot.start(this.buildCineKnots());
    this.updateVisuals(0, 0.016);
  }

  private resolveShotId(t: number): number {
    if (t < T_CUT_ASCENT) return 0;
    if (t < T_CLIFF_ARRIVE) return 1;
    return 2;
  }

  /** 28c: 将同一块破庙庭院石台（带崩裂岩边与下方粗岩柱）摆在 y=0 处并隐藏外围原地表，零换景无缝衔接！ */
  private showElevatedCourtyardPlatform() {
    this.ensureWorldBuilt();
    const cw = this.chaseWorld!;
    for (const rec of this.baseSceneryRoots) {
      rec.obj.visible = false;
      rec.obj.position.y = rec.baseY;
      if (!rec.obj.matrixAutoUpdate) rec.obj.updateMatrix();
    }
    cw.root.visible = true;
    cw.root.position.set(0, -P2_TEMPLE_OFFSET_Y, -P2_TEMPLE_OFFSET_Z);
    cw.zone1Ascent.visible = false;
    cw.zone2Branches.visible = false;
    cw.zone3CloudSteps.visible = false;
    cw.zone4CliffAltar.rotation.z = 0;
    cw.zone4CliffAltar.visible = true;
    cw.zone4CloudPeaks.visible = false;
    cw.sweepingBeam.visible = false;
    for (const ch of cw.zone4CliffAltar.children) {
      if (ch.name === 'shadowTile' || ch === cw.forkChevrons || ch === cw.bianzhongRack || cw.bianzhongBells.includes(ch as THREE.Group)) {
        ch.visible = false;
      } else {
        ch.visible = true;
      }
    }
  }

  /** 28c: 步进所有崩裂踩脚碎石与岩柱/台沿碎块（全部严格受重力加速下落，0 悬空静止！）。 */
  private stepGravityChunks(t: number, allowFx: boolean) {
    let stationaryCount = 0;
    for (const sc of this.steppingChunks) {
      const st = evalSteppingChunk(sc, t);
      sc.mesh.visible = st.visible;
      sc.lastY = st.y;
      sc.lastVy = st.vy;
      if (st.visible) {
        sc.mesh.position.set(st.x, st.y, st.z);
        sc.mesh.rotation.set(st.rx, st.ry, st.rz);
        if (Math.abs(st.vy) < 0.5) stationaryCount++;
      }
      if (allowFx && !sc.kickBurstDone && t >= sc.kickT) {
        sc.kickBurstDone = true;
        fxChips(V3(st.x, st.y + 0.15, st.z), [HC.slab, HC.stoneD, HC.earthD], 9, { speed: 4.2, up: 1.4, size: 0.11 });
        fxSmoke(V3(st.x, st.y + 0.1, st.z), 0x6f685e, 4, { r: 0.8, spd: 1.5, up: 0.4, s: 0.42, life: 0.55 });
      }
    }
    for (const gd of this.gravityDebris) {
      if (t < gd.releaseT) {
        gd.mesh.visible = false;
        gd.lastVy = 0;
        continue;
      }
      const age = t - gd.releaseT;
      const y = gd.y0 + gd.vy0 * age - 0.5 * gd.g * age * age;
      const vy = gd.vy0 - gd.g * age;
      gd.lastY = y;
      gd.lastVy = vy;
      if (y <= -44.0) {
        gd.mesh.visible = false;
        continue;
      }
      gd.mesh.visible = true;
      gd.mesh.position.set(gd.x0 + gd.vx * age, y, gd.z0 + gd.vz * age);
      gd.mesh.rotation.set(
        gd.rot0[0] + gd.rotVel[0] * age,
        gd.rot0[1] + gd.rotVel[1] * age,
        gd.rot0[2] + gd.rotVel[2] * age,
      );
      if (Math.abs(vy) < 0.5) stationaryCount++;
    }
    if (stationaryCount > this.maxStationaryFloatObserved) {
      this.maxStationaryFloatObserved = stationaryCount;
    }
  }

  private updateVisuals(t: number, dt: number) {
    const shotId = this.resolveShotId(t);
    if (shotId !== this.lastShotId) {
      this.lastShotId = shotId;
      this.pendingCameraCut = true;
    }

    // 绝对禁一闪 / 禁黑底白人 / 禁定格
    GRADE.flash = 0;
    GRADE.flashHold = false;
    GRADE.impact = 0;

    const riseDist = evalAltarRiseDist(t);
    const [hxEnd, hzEnd] = P2_TEMPLE_CLIFF_LAYOUT.heroStand;
    const [bxEnd, bzEnd] = P2_TEMPLE_CLIFF_LAYOUT.bossStand;
    let heroPoseKind: 'poise' | 'leap' = 'poise';
    let heroLeapU = 0;
    let heroAirborne = false;

    if (t < T_CUT_ASCENT) {
      // ── 镜头 1 · 天裂与破土顶起 (0.00..1.35s)：三道雷劈裂大殿，0.72s 地面裂开、粗岩柱顶起同一块院子！ ──
      if (!this.savedGrade) {
        this.savedGrade = { sat: GRADE.sat, exposure: GRADE.exposure, vig: GRADE.vig };
      }
      GRADE.sat = 0.46;
      GRADE.exposure = 0.84;
      GRADE.vig = 0.68;

      this.hideP1TempleExtras(false);
      if (this.cloudBackdropMesh) this.cloudBackdropMesh.visible = false;
      this.ascentGroup.visible = t >= T_LIFTOFF;
      if (t >= T_LIFTOFF) {
        // 0.72s 起外圈地皮崩断，同一块院子连同下方粗岩柱破土拔升（地面与碎殿向下相对沉退）
        this.showElevatedCourtyardPlatform();
        this.stepGravityChunks(t, this.frozenShiftT == null);
      } else {
        if (this.chaseWorld) this.chaseWorld.root.visible = false;
        for (const rec of this.baseSceneryRoots) {
          rec.obj.visible = true;
          rec.obj.position.y = rec.baseY;
        }
      }
      this.dimCourtyardLightsForShot1(true);
      setActorCelOverride({
        tint: [0.16, 0.20, 0.28],
        dir: [0.0, 0.65, -0.75],
        shadow: [0.07, 0.09, 0.15],
        weight: 0.90,
      });
      this.shiftCelApplied = true;

      if (!this.firedCleave && t >= T_HALL_SPLIT) {
        this.firedCleave = true;
        this.volClouds.flashAt(0.0, 22.0, -24.0, 0.80, 32.0, 0.30);
        cue('spThunderNear', 0.92, 0);
        cue('boom', 0.95);
        shake(0.46 * TUNE.shake);
      }
      if (!this.firedCleave2 && t >= T_LIFTOFF) {
        this.firedCleave2 = true;
        cue('spThunderMid', 0.82, 0);
        cue('wallSlam', 0.78);
        shake(0.36 * TUNE.shake);
      }

      // 持续绘制三道锐利贯天雷齐劈大殿正脊与左右檐（对齐 定调_破庙_1_天裂.jpg）
      this.shiftBoltHalo.reset();
      this.shiftBoltCore.reset();
      this.shiftRainBatch.reset();
      if (t >= 0.12) {
        const pulsePhase = Math.floor((t - 0.12) / 0.34);
        const inPulse = ((t - 0.12) % 0.34) / 0.34;
        const env = inPulse < 0.72 ? (1.0 - inPulse * 0.25) : Math.max(0.42, 1.0 - (inPulse - 0.72) * 2.0);
        const bolts: ReadonlyArray<readonly [THREE.Vector3, THREE.Vector3, number, number]> = [
          [V3(-0.4, 37.0, -14.2), V3( 0.0, 4.6 - riseDist, -13.6), 0.125, 28101 + pulsePhase * 31],
          [V3(-5.6, 35.0, -14.8), V3(-4.2, 4.4 - riseDist, -13.8), 0.088, 28109 + pulsePhase * 37],
          [V3( 5.8, 35.0, -14.8), V3( 4.3, 4.4 - riseDist, -13.8), 0.088, 28117 + pulsePhase * 41],
        ];
        for (const [from, to, cwBase, seed] of bolts) {
          const segs = buildJaggedBoltSegs(from, to, seed, 3);
          for (const s of segs) {
            const tw = s.tier === 0 ? 1.05 : s.tier === 1 ? 0.78 : s.tier === 2 ? 0.56 : 0.34;
            const cw = cwBase * tw * (0.82 + 0.18 * env);
            this.shiftBoltHalo.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, cw * 3.6, cw * 3.2, 0x7c9eff, 0.72 * env);
            this.shiftBoltCore.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, cw, cw * 0.88, 0xffffff, 2.05 * env);
          }
        }
      }
      this.shiftBoltHalo.commit();
      this.shiftBoltCore.commit();
      this.shiftRainBatch.commit();

      const trembleY = t >= T_HALL_SPLIT ? Math.sin(t * 42) * 0.04 : 0;
      this.lastHeroPos.set(-1.6, trembleY, 1.8);
      this.lastBossPos.set(bxEnd, trembleY, bzEnd);

      this.syncRiseVisuals({
        shiftT: t,
        riseDist,
        heroY: 0,
        midYOverride: -riseDist,
        brakeOvershootY: 0,
        hallSplit: t >= T_HALL_SPLIT,
        perimeterTrace: false,
        fractureRimOn: false,
        stokeCrater: false,
        punchAmt: 0,
        breakout: 0,
        skyMood: 0.0,
        stars: 0,
        fireGlow: 0.08,
        duskRim: 0.0,
        cloudMode: 'p1',
        cloudY: 22.0 - riseDist * 0.45,
        cloudOpacity: 0.20,
        rushAmt: 0,
        stormRim: 0.14,
        groundReflectAmt: 0,
        coldRimOn: false,
        holdGlow: 0,
        dt,
      });
      this.setMoodState('omen');
    } else if (t < T_CLIFF_ARRIVE) {
      // ── 镜头 2 · 升 (1.12..3.25s)：分层湿岩柱顶起同一块院子，燃烧残殿在下方越退越远，刘白踩两大块下落碎石两跳回台，远雷照亮云面挑出剪影！ ──
      const u = clamp01((t - T_CUT_ASCENT) / (T_CLIFF_ARRIVE - T_CUT_ASCENT));
      if (!this.savedGrade) {
        this.savedGrade = { sat: GRADE.sat, exposure: GRADE.exposure, vig: GRADE.vig };
      }

      // 每次落脚配一道远雷闪光（落脚 1: 1.12..1.48s, 落脚 2: 1.84..2.20s, 上台落脚 3: 2.58..2.94s）
      const flashPulse = (tStart: number, dur = 0.36) => {
        const dtF = t - tStart;
        if (dtF < 0 || dtF > dur) return 0;
        const p = dtF / dur;
        return p < 0.18 ? (p / 0.18) : Math.pow(1 - (p - 0.18) / 0.82, 1.35);
      };
      const f1 = flashPulse(1.12, 0.36);
      const f2 = flashPulse(1.84, 0.36);
      const f3 = flashPulse(2.58, 0.36);
      const flashAmp = Math.max(f1, f2, f3);

      // 亮度照着定调帧「升」（mean ~48.8）抬高一档，暗部不死黑，远雷落脚瞬间再轻提亮
      GRADE.sat = 0.26;
      GRADE.exposure = 1.24 + 0.18 * flashAmp;
      GRADE.vig = 0.18;

      this.dimCourtyardLightsForShot1(false);
      this.hideP1TempleExtras(false);
      this.showElevatedCourtyardPlatform();
      this.ascentGroup.visible = true;
      this.stepGravityChunks(t, this.frozenShiftT == null);

      // 刘白与石雷采用暗剪影人物光（在被远雷照亮的雾灰云前轮廓一眼读出！）
      setActorCelOverride({
        tint: [0.22, 0.26, 0.32],
        dir: [-0.45, 0.60, 0.65],
        shadow: [0.10, 0.12, 0.16],
        weight: 0.86,
      });
      this.shiftCelApplied = true;

      // 石雷始终稳立在升起的同一块庭院石台上（二阶段站位旁）
      this.lastBossPos.set(bxEnd, 0, bzEnd);

      // 刘白两跳：每块下落碎石都比她大（~4.4m），每跳落脚清晰停留 0.36s！
      const c1 = evalSteppingChunk(this.steppingChunks[0], t);
      const c2 = evalSteppingChunk(this.steppingChunks[1], t);
      const c1Kick = evalSteppingChunk(this.steppingChunks[0], 1.48);
      const c2Land = evalSteppingChunk(this.steppingChunks[1], 1.84);
      const c2Kick = evalSteppingChunk(this.steppingChunks[1], 2.20);

      if (t < 1.48) {
        // 1.12..1.48s (0.36s)：踏在正在下坠的大石块 #1 上蓄力助跑（剪影清晰立于远雷亮云前）
        this.lastHeroPos.set(c1.x, c1.y, c1.z);
        heroPoseKind = 'leap';
        heroLeapU = 0.06 + 0.12 * clamp01((t - T_CUT_ASCENT) / 0.36);
      } else if (t < 1.84) {
        // 1.48..1.84s (0.36s)：第一跃（腾空大弧度跃向正在下坠的大石块 #2）
        const lu = (t - 1.48) / 0.36;
        const arc = 4 * 2.25 * lu * (1 - lu);
        this.lastHeroPos.set(lerp(c1Kick.x, c2Land.x, lu), lerp(c1Kick.y, c2Land.y, lu) + arc, lerp(c1Kick.z, c2Land.z, lu));
        heroPoseKind = 'leap';
        heroLeapU = 0.18 + 0.72 * lu;
        heroAirborne = true;
      } else if (t < 2.20) {
        // 1.84..2.20s (0.36s)：稳踏正在下坠的大石块 #2 缓冲发力（随石块下沉 0.36s，清晰可读！）
        this.lastHeroPos.set(c2.x, c2.y, c2.z);
        heroPoseKind = 'leap';
        heroLeapU = 0.04 + 0.14 * clamp01((t - 1.84) / 0.36);
      } else if (t < 2.60) {
        // 2.20..2.60s (0.40s)：第二跃（高高跃过撕裂崖沿，落回升起的庭院地砖上！）
        const lu = (t - 2.20) / 0.40;
        const arc = 4 * 2.65 * lu * (1 - lu);
        this.lastHeroPos.set(lerp(c2Kick.x, -4.0, lu), lerp(c2Kick.y, 0.0, lu) + arc, lerp(c2Kick.z, 1.1, lu));
        heroPoseKind = 'leap';
        heroLeapU = 0.18 + 0.76 * lu;
        heroAirborne = true;
      } else {
        // 2.60..3.25s (0.65s)：落地缓冲滑步至二阶段站位，与石雷隔空对峙
        const su = smooth((t - 2.60) / 0.42);
        this.lastHeroPos.set(lerp(-4.0, hxEnd, su), 0, lerp(1.1, hzEnd, su));
        heroPoseKind = 'poise';
      }

      // 每次落脚触发对应位置的远雷体积云闪光 + 柔和远云光晕背板（把刘白剪影牢牢托在亮云前面！）
      if (!this.firedJumpFlash1 && t >= 1.12) {
        this.firedJumpFlash1 = true;
        this.volClouds.flashAt(-5.0, 10.0, -18.0, 1.45, 44.0, 0.42);
        cue('spThunderFar', 0.72, 0);
      }
      if (!this.firedJumpFlash2 && t >= 1.84) {
        this.firedJumpFlash2 = true;
        this.volClouds.flashAt(-2.0, 11.0, -20.0, 1.55, 46.0, 0.42);
        cue('spThunderMid', 0.78, 1);
      }
      if (!this.firedJumpFlash3 && t >= 2.58) {
        this.firedJumpFlash3 = true;
        this.volClouds.flashAt(2.5, 11.5, -20.0, 1.40, 44.0, 0.40);
        cue('spThunderFar', 0.68, 2);
      }

      if (this.cloudBackdropMesh) {
        this.cloudBackdropMesh.visible = true;
        // 宽幅多瓣积雨云雷光层放在远云背景处（绝不形成圆球，整片云随远雷一起亮起！）
        const bx = lerp(-9.5, -2.5, u);
        const by = lerp(4.6, 6.4, u);
        const bz = -25.0;
        this.cloudBackdropMesh.position.set(bx, by, bz);
        this.cloudBackdropMesh.quaternion.copy(worldCamera.quaternion);
        const sMul = 1.0 + 0.22 * flashAmp;
        this.cloudBackdropMesh.scale.set(sMul, sMul * 0.96, 1);
        (this.cloudBackdropMesh.material as THREE.MeshBasicMaterial).opacity = 0.34 + 0.40 * flashAmp;
      }

      // 镜头 2 远雷闪电（藏在远云背景中，随三次落脚闪亮）+ 冷灰斜暴雨丝（对齐 定调_破庙_2_升.jpg）
      this.shiftBoltHalo.reset();
      this.shiftBoltCore.reset();
      this.shiftRainBatch.reset();
      const pushDistantBolt = (amp: number, bx: number, seedBase: number) => {
        if (amp <= 0.08) return;
        const segs = buildJaggedBoltSegs(V3(bx - 1.2, 24.0, -26.0), V3(bx + 1.4, -2.0, -26.0), seedBase, 2);
        for (const s of segs) {
          const tw = s.tier === 0 ? 1.0 : s.tier === 1 ? 0.68 : 0.42;
          const cw = 0.095 * tw * (0.65 + 0.35 * amp);
          this.shiftBoltHalo.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, cw * 5.2, cw * 4.6, 0xa8c2e8, 0.58 * amp);
          this.shiftBoltCore.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, cw, cw * 0.85, 0xf2f7ff, 1.35 * amp);
        }
      };
      pushDistantBolt(f1, -13.5, 28401);
      pushDistantBolt(f2,  -9.0, 28417);
      pushDistantBolt(f3,  -1.5, 28431);

      for (const rd of this.shiftRainDrops) {
        rd.ry -= rd.spd * dt;
        rd.rx -= 0.34 * rd.spd * dt;
        if (rd.ry < -10) {
          rd.ry += 22;
          rd.rx = ((rd.rx + 17) % 34 + 34) % 34 - 17;
        }
        const wx = rd.rx - 4.0;
        const wy = rd.ry + 3.0;
        const wz = rd.rz + 3.0;
        this.shiftRainBatch.pushSeg(
          wx, wy, wz,
          wx - 0.34 * rd.len, wy - rd.len, wz + 0.05 * rd.len,
          rd.w * 1.15, rd.w * 0.8, 0xd8e2ee, 0.44 + 0.14 * flashAmp,
        );
      }
      this.shiftBoltHalo.commit();
      this.shiftBoltCore.commit();
      this.shiftRainBatch.commit();

      this.syncRiseVisuals({
        shiftT: t,
        riseDist,
        heroY: 0,
        midYOverride: -riseDist,
        brakeOvershootY: 0,
        hallSplit: true,
        perimeterTrace: false,
        fractureRimOn: false,
        stokeCrater: false,
        punchAmt: lerp(0.12, 0.24, Math.sin(u * Math.PI)),
        breakout: 0.0,
        skyMood: lerp(0.65, 1.45, u),
        stars: 0,
        fireGlow: Math.max(0.06, 0.24 * (1 - u * 0.9)),
        duskRim: 0.0,
        cloudMode: u < 0.82 ? 'p1' : 'p2',
        cloudY: lerp(15.0, -5.8, smooth(u)),
        cloudOpacity: lerp(0.56, 0.90, u),
        rushAmt: 0,
        stormRim: 0.28 + 0.16 * flashAmp,
        groundReflectAmt: 0,
        coldRimOn: false,
        holdGlow: 0,
        dt,
      });
      // 全段保持雾灰冷调 cloudInteriorMood（对齐定调帧「升」，绝不在中途掉进死黑）
      this.setMoodState('cloud');
    } else {
      // ── 镜头 3 · 云上交还 + 平滑抬回俯视战斗镜头 (3.00..3.60s，同一块院子零换景！) ──
      this.clearShiftFx();
      this.stepGravityChunks(t, false);
      if (!this.clifftopLockedInShift) {
        this.clifftopLockedInShift = true;
        this.lockPermanentPhase2Arena();
      }
      this.lastHeroPos.set(hxEnd, 0, hzEnd);
      this.lastBossPos.set(bxEnd, 0, bzEnd);
    }

    // 同步角色纯 FK 站姿/连跳姿（零 IK、接缝误差 0 cm、刀在鞘里）
    const ha = this.host.heroActor();
    const ba = this.host.bossActor();
    const faceYaw = Math.atan2(this.lastBossPos.x - this.lastHeroPos.x, this.lastBossPos.z - this.lastHeroPos.z);
    const bossYaw = Math.atan2(this.lastHeroPos.x - this.lastBossPos.x, this.lastHeroPos.z - this.lastBossPos.z);

    const hp = this.host.heroPos();
    hp.copy(this.lastHeroPos);
    if (ha) {
      if (ha.act) { ha.act.cancel(); ha.act = null; }
      ha.body.scale.set(1, 1, 1);
      ha.off.set(0, 0, 0);
      ha.root.visible = true;
      ha.home.copy(this.lastHeroPos);
      ha.root.position.copy(this.lastHeroPos);
      ha.yaw = t < T_CUT_ASCENT ? Math.PI + 0.18 : faceYaw;
      ha.root.rotation.y = ha.yaw;
      this.resetArmBonePositions(ha);
      if (heroPoseKind === 'leap') {
        sampleCineTrack(ha, HERO_LEAP_POSE, clamp01(heroLeapU), this.heroWork);
      } else {
        sampleCineTrack(ha, HERO_POISE_TRACK, clamp01(t / T2_SHIFT_DUR), this.heroWork);
      }
      this.heroWork.yaw = ha.yaw;
      applyBreathOverlay(this.heroWork, t, { amp: heroAirborne ? 0.25 : 0.75, sway: heroAirborne ? 0.02 : 0.08 });
      const exitWeight = t < T_CLIFF_ARRIVE ? 1.0 : 1.0 - smooth((t - T_CLIFF_ARRIVE) / (T2_SHIFT_DUR - T_CLIFF_ARRIVE));
      this.heroCtrl.apply(ha, heroPoseKind === 'leap' ? 'shift_leap' : 'shift_poise', this.heroWork, t, {
        blendDur: 0.05,
        exitWeight,
        instant: this.frozenShiftT !== null,
        clothEnv: { wind: V3(1.8, -3.2, 2.8), updraft: t >= T_CUT_ASCENT && t < T_CLIFF_ARRIVE ? 3.6 : 0.8, airborne: heroAirborne, gustAmp: 2.2 },
      });
      // 刀一直在鞘里
      this.ensureHeroScabbard(ha);
      const hb = ha.bones as Record<string, THREE.Object3D | undefined>;
      if (hb.blade) hb.blade.visible = false;
      if (hb.weapon) hb.weapon.visible = false;
    }

    const bp = this.host.bossPos();
    if (bp) bp.copy(this.lastBossPos);
    if (ba) {
      if (ba.act) { ba.act.cancel(); ba.act = null; }
      ba.body.scale.set(1, 1, 1);
      ba.off.set(0, 0, 0);
      ba.root.visible = true;
      ba.home.copy(this.lastBossPos);
      ba.root.position.copy(this.lastBossPos);
      ba.yaw = bossYaw;
      ba.root.rotation.y = bossYaw;
      this.resetArmBonePositions(ba);
      sampleCineTrack(ba, SHILEI_SUMMON_TRACK, clamp01(t / T2_SHIFT_DUR), this.bossWork);
      this.bossWork.yaw = bossYaw;
      applyBreathOverlay(this.bossWork, t + 0.3, { amp: 0.65 });
      const exitWeight = t < T_CLIFF_ARRIVE ? 1.0 : 1.0 - smooth((t - T_CLIFF_ARRIVE) / (T2_SHIFT_DUR - T_CLIFF_ARRIVE));
      this.bossCtrl.apply(ba, 'shift_summon', this.bossWork, t, {
        blendDur: 0.05, exitWeight, instant: this.frozenShiftT !== null,
      });
    }

    followShadow(this.lastHeroPos.x, this.lastHeroPos.z);
    lightFocus.set(this.lastHeroPos.x, this.lastHeroPos.y, this.lastHeroPos.z);
  }

  lockPermanentPhase2Arena() {
    this.ensureWorldBuilt();
    const cw = this.chaseWorld!;
    for (const rec of this.baseSceneryRoots) {
      rec.obj.visible = false;
      rec.obj.position.y = rec.baseY;
      if (!rec.obj.matrixAutoUpdate) rec.obj.updateMatrix();
    }
    this.hideP1TempleExtras(true);
    this.ascentGroup.visible = false;

    for (const s of this.p1ArenaSolids) s.on = false;
    if (!this.p2TopologyApplied) {
      this.p2TopologyApplied = true;
      for (const sp of P2_TEMPLE_CLIFF_LAYOUT.solids) {
        this.p2ArenaSolids.push(this.host.solids.add({
          kind: 'cover', shape: 'box',
          x: sp.x, z: sp.z, hx: sp.hx, hz: sp.hz, maxY: sp.maxY, baseY: 0, slam: true,
        }));
      }
    } else {
      for (const s of this.p2ArenaSolids) s.on = true;
    }

    this.host.grid.setPit(this.host.sp.box, 'ditch');
    for (const r of P2_TEMPLE_CLIFF_LAYOUT.dryRects) {
      this.host.grid.set(r, FLOOR);
    }

    cw.root.visible = true;
    cw.root.position.set(0, -P2_TEMPLE_OFFSET_Y, -P2_TEMPLE_OFFSET_Z);
    cw.zone1Ascent.visible = false;
    cw.zone2Branches.visible = false;
    cw.zone3CloudSteps.visible = false;
    cw.zone4CliffAltar.rotation.z = 0;
    cw.zone4CliffAltar.visible = true;
    cw.zone4CloudPeaks.visible = false; // 28a: 隐藏外围漂浮尖峰，保持干净云海暴雨视野
    cw.sweepingBeam.visible = false;
    for (const ch of cw.zone4CliffAltar.children) {
      if (ch.name === 'shadowTile' || ch === cw.forkChevrons || ch === cw.bianzhongRack || cw.bianzhongBells.includes(ch as THREE.Group)) {
        ch.visible = false;
      } else {
        ch.visible = true;
      }
    }
    cw.altarLight.intensity = 0.0;
    this.volClouds.clearBolts();

    this.syncRiseVisuals({
      shiftT: T2_SHIFT_DUR,
      riseDist: 110.0,
      heroY: 0,
      midYOverride: -110.0,
      brakeOvershootY: 0,
      hallSplit: true,
      perimeterTrace: false,
      fractureRimOn: false,
      stokeCrater: false,
      punchAmt: 0,
      breakout: 0,
      skyMood: 1.85,
      stars: 0,
      fireGlow: 0.0,
      duskRim: 0.06,
      cloudMode: 'p2',
      cloudY: -6.2,
      rushAmt: 0,
      stormRim: 0,
      groundReflectAmt: 0,
      coldRimOn: false,
      holdGlow: 0,
      dt: 0.001,
    });
    this.setMoodState('p2');
    followShadow(0, 0);
    lightFocus.set(0, 0, 0);
  }

  /** 28c: 降落回地面时保留同一块破庙庭院（含崩裂岩边）与当前已崩塌的周围残垣，绝不把外圈与大殿恢复成完好如初！ */
  restoreGroundForDescent() {
    this.ascentGroup.visible = false;
    if (this.shifted || this.p2TopologyApplied) {
      this.ensureWorldBuilt();
      const cw = this.chaseWorld!;
      for (const rec of this.baseSceneryRoots) {
        rec.obj.visible = false;
        rec.obj.position.y = rec.baseY;
        if (!rec.obj.matrixAutoUpdate) rec.obj.updateMatrix();
      }
      cw.root.visible = true;
      cw.root.position.set(0, -P2_TEMPLE_OFFSET_Y, -P2_TEMPLE_OFFSET_Z);
      cw.zone1Ascent.visible = false;
      cw.zone2Branches.visible = false;
      cw.zone3CloudSteps.visible = false;
      cw.zone4CliffAltar.visible = true;
      cw.zone4CloudPeaks.visible = false;
      cw.sweepingBeam.visible = false;
      for (const s of this.p1ArenaSolids) s.on = false;
      for (const s of this.p2ArenaSolids) s.on = true;
    } else {
      if (this.chaseWorld) this.chaseWorld.root.visible = false;
      for (const s of this.p2ArenaSolids) s.on = false;
      for (const s of this.p1ArenaSolids) s.on = true;
      for (const rec of this.baseSceneryRoots) {
        rec.obj.visible = true;
        rec.obj.position.y = rec.baseY;
        if (!rec.obj.matrixAutoUpdate) rec.obj.updateMatrix();
      }
    }
    this.host.grid.set(this.host.sp.box, FLOOR);
    this.host.refreshNav();
  }

  /** 28c: 返回庭院地板切换状态（供 gates.json 核验降落后未恢复原样）。 */
  getArenaContinuityInfo() {
    const baseVisible = this.baseSceneryRoots.filter(r => r.obj.visible).length;
    return {
      zone4AltarVisible: !!(this.chaseWorld?.root.visible && this.chaseWorld?.zone4CliffAltar.visible),
      baseSceneryTotal: this.baseSceneryRoots.length,
      baseSceneryVisible: baseVisible,
      maxStationaryFloatObserved: this.maxStationaryFloatObserved,
    };
  }

  step(realDt: number, qteInput?: SetpieceQteInputSnap): boolean {
    if (!this.active) return false;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const baseDt = Math.min(0.05, Math.max(0, realDt));
    let simDt = baseDt;

    if (this.frozenShiftT != null) {
      this.shiftT = this.frozenShiftT;
      simDt = 0;
    } else {
      if (qteInput?.skipHeld && this.shiftT > 0.45) {
        this.skip();
        return true;
      }
      if (this.shiftWallStartMs > 0) {
        this.shiftWallElapsedSec = (nowMs - this.shiftWallStartMs) / 1000;
      }
      if (this.shiftWallElapsedSec >= T2_SHIFT_WATCHDOG_SEC) {
        console.warn(
          `[TempleT2Runner] Shift exceeded ${T2_SHIFT_WATCHDOG_SEC}s watchdog (shiftT=${this.shiftT.toFixed(2)}s, wall=${this.shiftWallElapsedSec.toFixed(2)}s); forcing finishClean.`,
        );
        this.watchdogTriggered = true;
        this.finishClean(false);
        return true;
      }
      const prevT = this.shiftT;
      if (baseDt > 0) {
        const nextT = this.shiftWallStartMs > 0
          ? Math.max(prevT + baseDt, Math.min(T2_SHIFT_DUR, this.shiftWallElapsedSec))
          : prevT + baseDt;
        simDt = Math.max(baseDt, nextT - prevT);
        this.shiftT = nextT;
      }
    }

    if (this.frozenShiftT == null && this.shiftT >= T2_SHIFT_DUR) {
      this.finishClean(false);
      return true;
    }

    this.lastStepWallMs = nowMs;
    this.host.setHeroInv(10);
    this.cineShot.setTime(this.shiftT);
    this.updateVisuals(this.shiftT, Math.max(0.001, simDt));
    return false;
  }

  private finishClean(skipped: boolean) {
    audio.stopLoop('rumble', 0.12);
    audio.stopLoop('wind_rise', 0.12);
    audio.startLoop('high_wind', 'ub_sp_high_wind_loop_', { gain: 0.12, rate: 1.0, fadeIn: 0.8, followSlow: false });
    bindSetpieceAudioClock(null);
    this.clearShiftFx();
    this.cineShot.stop();
    CINE_LENS.reset();
    GRADE.flash = 0;
    GRADE.flashHold = false;
    GRADE.impact = 0;
    GRADE.setpieceHdr = false;
    this.restoreHeroBladeAndScabbard();
    this.host.setHeroScriptPose(null);
    this.heroCtrl.reset();
    this.bossCtrl.reset();

    this.lockPermanentPhase2Arena();
    this.host.refreshNav();
    const [hx, hz] = P2_TEMPLE_CLIFF_LAYOUT.heroStand;
    const [bx, bz] = P2_TEMPLE_CLIFF_LAYOUT.bossStand;
    this.host.placeHeroSafe(hx, hz);
    const ha = this.host.heroActor();
    if (ha) ha.body.position.set(0, 0, 0);
    const bp = this.host.bossPos();
    if (bp) bp.set(bx, 0, bz);
    const ba = this.host.bossActor();
    if (ba) {
      const yaw = Math.atan2(hx - bx, hz - bz);
      ba.home.set(bx, 0, bz);
      ba.root.position.set(bx, 0, bz);
      ba.yaw = yaw;
      ba.root.rotation.y = yaw;
    }

    this.active = false;
    this.shifted = true;
    this.frozenShiftT = null;
    this.pendingCameraCut = skipped;
    this.host.onShiftEnd?.();
    this.host.setHeroInv(0);
  }

  skip() {
    if (!this.active) return;
    this.finishClean(true);
  }

  freezeAt(t: number | null, _qteMode: SetpieceQteMode) {
    const prevT = this.shiftT;
    if (t != null) {
      if (!this.active) {
        this.shifted = false;
        this.start(null);
      }
      this.frozenShiftT = t;
      if (Math.abs(t - prevT) > 0.18) this.pendingCameraCut = true;
      this.shiftT = Math.max(0, Math.min(T2_SHIFT_DUR - 0.02, t));
      this.cineShot.setTime(this.shiftT);
      this.updateVisuals(this.shiftT, 0.001);
      this.cineShot.syncLensNow();
    } else {
      this.frozenShiftT = null;
    }
  }

  camPose(normal: CineShotPose): CineShotPose | null {
    if (!this.active) return null;
    let normalForShot = normal;
    if (this.shiftT >= T_CLIFF_ARRIVE - 0.05) {
      const [ex, ez] = P2_TEMPLE_CLIFF_LAYOUT.heroStand;
      const dy = normal.base.y - normal.look.y;
      const dz = normal.base.z - normal.look.z;
      const ly = normal.look.y;
      normalForShot = {
        base: V3(ex, ly + dy, ez - 0.8 + dz),
        look: V3(ex, ly, ez - 0.8),
        fov: normal.fov,
      };
    }
    return this.cineShot.camPose(normalForShot, (cam, ct) => {
      if (ct >= T_HALL_SPLIT && ct < T_CUT_ASCENT) {
        const vib = 0.055 * (1 - (ct - T_HALL_SPLIT) / (T_CUT_ASCENT - T_HALL_SPLIT));
        cam.base.x += Math.sin(ct * 54) * vib;
        cam.base.y += Math.cos(ct * 61) * vib;
      } else if (ct >= T_CUT_ASCENT && ct < T_CLIFF_ARRIVE) {
        cam.base.x += Math.sin(ct * 46) * 0.025;
        cam.base.y += Math.cos(ct * 53) * 0.020;
      }
    });
  }

  /** 28a: 转阶段只看不按，永不弹出提示按钮。 */
  qteHudState(): SetpieceQteHudState | null {
    return null;
  }

  measureState() {
    const ha = this.host.heroActor();
    const ba = this.host.bossActor();
    let heroBossTorsoDist = 0;
    let heroMaxSeamCm = 0;
    let bossMaxSeamCm = 0;
    if (ha && ba) {
      ha.root.updateMatrixWorld(true);
      ba.root.updateMatrixWorld(true);
      heroMaxSeamCm = measureMaxSeamErrCm(ha, this.heroRestSeams);
      bossMaxSeamCm = measureMaxSeamErrCm(ba, this.bossRestSeams);
      const hc = new THREE.Vector3(), bc = new THREE.Vector3();
      (ha.bones.chest ?? ha.body).getWorldPosition(hc);
      (ba.bones.chest ?? ba.body).getWorldPosition(bc);
      heroBossTorsoDist = +hc.distanceTo(bc).toFixed(3);
    }
    const activeFalling = [
      ...this.steppingChunks.filter(c => c.mesh.visible).map(c => ({ y: +c.lastY.toFixed(2), vy: +c.lastVy.toFixed(2) })),
      ...this.gravityDebris.filter(c => c.mesh.visible).map(c => ({ y: +c.lastY.toFixed(2), vy: +c.lastVy.toFixed(2) })),
    ];
    const stationaryFloatingNow = activeFalling.filter(c => Math.abs(c.vy) < 0.5).length;
    return {
      shiftActive: this.active,
      shifted: this.shifted,
      shiftT: +this.shiftT.toFixed(2),
      shiftTExact: this.shiftT,
      shiftDur: T2_SHIFT_DUR,
      shiftWallSec: +this.shiftWallElapsedSec.toFixed(2),
      watchdogTriggered: this.watchdogTriggered,
      platformY: +evalAltarRiseDist(this.shiftT).toFixed(2),
      activeZone: this.shiftT < T_CUT_ASCENT ? 1 : this.shiftT < T_CLIFF_ARRIVE ? 2 : 4,
      branch: 'v3_physics_pillar',
      heroPos: [+this.lastHeroPos.x.toFixed(3), +this.lastHeroPos.y.toFixed(3), +this.lastHeroPos.z.toFixed(3)],
      bossPos: [+this.lastBossPos.x.toFixed(3), +this.lastBossPos.y.toFixed(3), +this.lastBossPos.z.toFixed(3)],
      heroBossTorsoDist,
      heroMaxSeamCm,
      bossMaxSeamCm,
      stationaryFloatingNow,
      maxStationaryFloatObserved: this.maxStationaryFloatObserved,
      activeFallingCount: activeFalling.length,
      qtePrompts: [] as Array<{ id: string; at: number }>,
    };
  }

  dispose() {
    this.clearShiftFx();
    unregisterPostDofLayer(this.shiftBoltHalo.mesh);
    unregisterPostDofLayer(this.shiftBoltCore.mesh);
    unregisterPostDofLayer(this.shiftRainBatch.mesh);
    if (this.cloudBackdropMesh) unregisterPostDofLayer(this.cloudBackdropMesh);
    this.shiftBoltHalo.dispose();
    this.shiftBoltCore.dispose();
    this.shiftRainBatch.dispose();
    this.cloudBackdropTex?.dispose();
    this.cloudBackdropTex = null;
    this.cloudBackdropMesh = null;
    this.cineShot.stop();
    CINE_LENS.reset();
    GRADE.flash = 0;
    GRADE.flashHold = false;
    GRADE.impact = 0;
    GRADE.setpieceHdr = false;
    this.restoreHeroBladeAndScabbard();
    this.chaseWorld?.dispose();
    this.chaseWorld = null;
    this.ascentGroup.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry?.dispose();
        const m = o.material;
        if (Array.isArray(m)) m.forEach(x => x.dispose());
        else m?.dispose();
      }
    });
    this.steppingChunks = [];
    this.gravityDebris = [];
    for (const s of this.p2ArenaSolids) s.on = false;
    this.volClouds.worldOffset.set(0, 0, 0);
  }
}
