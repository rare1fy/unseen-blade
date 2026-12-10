// 28a · 破庙 · 石雷 转阶段（3.60 秒纯观赏演出，无按键提示、无一闪、无黑底白人、无跑酷跳跃）
//   镜头 1 · 天裂 (0.00..1.45s)：低机位黑天大远景，雷劈裂大殿，残殿塌落露出火海，石台震裂离地；
//   镜头 2 · 升   (1.45..2.95s)：低机位宽广侧仰拍，刘白脚踏断裂石台、石雷立于高耸岩柱冲入云层，残垣雨丝视差下掠；
//   收尾交还     (2.95..3.60s)：穿出云层落至云上崖顶，镜头平滑抬回俯视战斗视角，无缝交回操作。
import * as THREE from 'three';
import { V3, scene as worldScene, camera as worldCamera, lightFocus } from '../engine/world';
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
  buildShiLeiRockSpire,
} from './templeV3Props';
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

/** 转阶段总时长：3.60 秒（严格满足 3~4 秒、只看不按、≤ 4 秒门禁）。 */
export const T2_SHIFT_DUR = 3.60;
const T_HALL_SPLIT = 0.22;
const T_CUT_ASCENT = 1.35;
const T_CLOUD_PUNCH = 1.85;
const T_CLIFF_ARRIVE = 3.00;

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

export function evalAltarRiseDist(t: number): number {
  if (t <= T_HALL_SPLIT) return 0;
  if (t < T_CUT_ASCENT) {
    const u = (t - T_HALL_SPLIT) / (T_CUT_ASCENT - T_HALL_SPLIT);
    return 4.5 * u * u;
  }
  if (t < T_CLIFF_ARRIVE) {
    const u = (t - T_CUT_ASCENT) / (T_CLIFF_ARRIVE - T_CUT_ASCENT);
    return 4.5 + 105.5 * Math.pow(u, 1.15);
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
  private heroSlab: THREE.Group | null = null;
  private shileiSpire: THREE.Group | null = null;
  private ambientFrags: Array<{ mesh: THREE.Group; base: [number, number, number]; fallSpd: number; rot: [number, number, number] }> = [];
  private baseSceneryRoots: Array<{ obj: THREE.Object3D; baseY: number }> = [];
  private p1ArenaSolids: Solid[] = [];
  private p2ArenaSolids: Solid[] = [];
  private p2TopologyApplied = false;
  private clifftopLockedInShift = false;
  private heroScabbard: THREE.Group | null = null;

  // 28b: 转阶段专属三道粗雷（天裂）+ 冷灰暴雨丝（升）+ 场景暖灯与调色压暗恢复记录
  private shiftBoltHalo: LightningRibbonBatch;
  private shiftBoltCore: LightningRibbonBatch;
  private shiftRainBatch: LightningRibbonBatch;
  private shiftRainDrops: Array<{ rx: number; ry: number; rz: number; len: number; w: number; spd: number }> = [];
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
  private lastShotId = -1;
  private firedCleave = false;
  private firedCleave2 = false;
  private firedCloudBolt = false;
  private firedCloudBolt2 = false;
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

  private ensureWorldBuilt() {
    if (this.chaseWorld) return;
    this.chaseWorld = buildContinuousTempleChaseWorld();
    this.group.add(this.chaseWorld.root);

    // 刘白脚下升空的碎石台 + 石雷脚下高耸岩柱（对齐 定调_破庙_2_升.jpg）
    this.heroSlab = buildSpiralDebrisPlatform('slab', 1);
    this.shileiSpire = buildShiLeiRockSpire();
    this.ascentGroup.add(this.heroSlab, this.shileiSpire);

    // 4 块大型汉式残殿建筑块（屋檐、红柱、残墙）在镜头右侧与远景视差下坠（对齐 定调_破庙_2_升.jpg）
    const fragSpecs: ReadonlyArray<readonly [number, number, number, number]> = [
      [  9.8, 28, -2.8, 12],
      [  8.4, 16, -4.5, 10],
      [ 11.4, 34, -7.2, 15],
      [ -9.8, 30, -8.5, 13],
    ];
    for (let i = 0; i < fragSpecs.length; i++) {
      const [fx, fy, fz, spd] = fragSpecs[i];
      const m = buildAmbientTempleFragment(i);
      this.ascentGroup.add(m);
      this.ambientFrags.push({
        mesh: m,
        base: [fx, fy, fz],
        fallSpd: spd,
        rot: [0.12 * (i % 2 ? 1 : -1), i * 0.85, 0.08 * (i % 3 - 1)],
      });
    }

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
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.72), new THREE.MeshLambertMaterial({ color: 0x1b191d }));
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.095, 0.07), new THREE.MeshLambertMaterial({ color: 0xb88c3e }));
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
      // 镜头 1 · 天裂 (0.00..1.35s)：院内极低机位大广角仰拍（z<=13.6 绝不穿南门横梁！），人小居底，墨黑夜空，三道粗雷劈裂殿顶！
      {
        t: 0.0,
        base: [0.0, 0.72, 13.4],
        look: [0.0, 6.0, -12.5],
        fov: 58,
        lens: { aperture: 0, halation: 0.34, anamorphic: 0.14, grain: 0.08, vignette: 0.24, letterbox: 0.10 },
      },
      {
        t: T_CUT_ASCENT - 0.02,
        base: [0.0, 0.80, 13.8],
        look: [0.0, 6.5, -12.5],
        fov: 59,
        lens: { aperture: 0, halation: 0.38, anamorphic: 0.16, grain: 0.09, vignette: 0.26, letterbox: 0.10 },
      },
      // 镜头 2 · 升 (1.35..3.00s)：冷灰雾雨低广角，左浮石台刘白 + 右高岩柱石雷 + 右侧残垣，无月无白纸云！
      {
        t: T_CUT_ASCENT,
        cut: true,
        base: () => V3(0.4, this.lastHeroPos.y + 0.55, 17.6),
        look: () => V3(0.2, this.lastHeroPos.y + 2.6, -2.0),
        fov: 50,
        lens: { aperture: 0, halation: 0.22, anamorphic: 0.08, grain: 0.08, vignette: 0.26, letterbox: 0.10 },
      },
      {
        t: T_CLIFF_ARRIVE - 0.02,
        base: () => V3(0.2, this.lastHeroPos.y + 0.75, 17.2),
        look: () => V3(0.2, this.lastHeroPos.y + 2.4, -2.0),
        fov: 49,
        lens: { aperture: 0, halation: 0.24, anamorphic: 0.10, grain: 0.08, vignette: 0.24, letterbox: 0.10 },
      },
      {
        t: T_CLIFF_ARRIVE,
        cut: true,
        base: [0.0, 2.2, 18.5],
        look: [0.0, 2.6, -2.0],
        fov: 48,
        lens: { aperture: 0, halation: 0.18, anamorphic: 0.06, grain: 0.04, vignette: 0.12, letterbox: 0.05 },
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
    this.frozenShiftT = null;
    this.clifftopLockedInShift = false;
    this.lastShotId = -1;
    this.firedCleave = false;
    this.firedCleave2 = false;
    this.firedCloudBolt = false;
    this.firedCloudBolt2 = false;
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

    if (t < T_CUT_ASCENT) {
      // ── 镜头 1 · 天裂 (0.00..1.35s)：低机位、人小、墨黑天、三道粗雷同时劈裂殿顶！ ──
      if (!this.savedGrade) {
        this.savedGrade = { sat: GRADE.sat, exposure: GRADE.exposure, vig: GRADE.vig };
      }
      GRADE.sat = 0.46;
      GRADE.exposure = 0.84;
      GRADE.vig = 0.68;

      this.hideP1TempleExtras(false);
      this.ascentGroup.visible = false;
      if (this.chaseWorld) this.chaseWorld.root.visible = false;
      for (const rec of this.baseSceneryRoots) {
        rec.obj.visible = true;
        rec.obj.position.y = rec.baseY;
      }
      this.dimCourtyardLightsForShot1(true);
      setActorCelOverride({
        tint: [0.14, 0.18, 0.25],
        dir: [0.0, 0.65, -0.75],
        shadow: [0.06, 0.08, 0.14],
        weight: 0.92,
      });
      this.shiftCelApplied = true;

      if (!this.firedCleave && t >= T_HALL_SPLIT) {
        this.firedCleave = true;
        this.volClouds.flashAt(0.0, 22.0, -24.0, 0.80, 32.0, 0.30);
        cue('spThunderNear', 0.92, 0);
        cue('boom', 0.95);
        shake(0.46 * TUNE.shake);
      }
      if (!this.firedCleave2 && t >= 0.72) {
        this.firedCleave2 = true;
        cue('spThunderMid', 0.82, 0);
        shake(0.28 * TUNE.shake);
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
          [V3(-0.4, 37.0, -14.2), V3( 0.0, 4.6, -13.6), 0.125, 28101 + pulsePhase * 31],
          [V3(-5.6, 35.0, -14.8), V3(-4.2, 4.4, -13.8), 0.088, 28109 + pulsePhase * 37],
          [V3( 5.8, 35.0, -14.8), V3( 4.3, 4.4, -13.8), 0.088, 28117 + pulsePhase * 41],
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
      this.lastHeroPos.set(-0.65, trembleY, -1.2);
      this.lastBossPos.set(2.45, trembleY, -2.0);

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
        fireGlow: 0.06,
        duskRim: 0.0,
        cloudMode: 'p1',
        cloudY: 22.0,
        cloudOpacity: 0.16,
        rushAmt: 0,
        stormRim: 0.12,
        groundReflectAmt: 0,
        coldRimOn: false,
        holdGlow: 0,
        dt,
      });
      this.setMoodState('omen');
    } else if (t < T_CLIFF_ARRIVE) {
      // ── 镜头 2 · 升 (1.35..3.00s)：冷灰有雾、无月亮、暗云，左浮台刘白 + 右岩柱石雷 + 斜雨丝（对齐 定调_破庙_2_升.jpg） ──
      const u = clamp01((t - T_CUT_ASCENT) / (T_CLIFF_ARRIVE - T_CUT_ASCENT));
      if (!this.savedGrade) {
        this.savedGrade = { sat: GRADE.sat, exposure: GRADE.exposure, vig: GRADE.vig };
      }
      GRADE.sat = 0.22;
      GRADE.exposure = 0.92;
      GRADE.vig = 0.56;

      this.dimCourtyardLightsForShot1(false);
      this.hideP1TempleExtras(true);
      for (const rec of this.baseSceneryRoots) rec.obj.visible = false;
      if (this.chaseWorld) this.chaseWorld.root.visible = false;
      this.ascentGroup.visible = true;
      setActorCelOverride({
        tint: [0.36, 0.40, 0.46],
        dir: [0.55, 0.65, 0.50],
        shadow: [0.16, 0.19, 0.23],
        weight: 0.78,
      });
      this.shiftCelApplied = true;

      const heroY = lerp(5.0, 44.0, Math.pow(u, 1.06));
      const bossY = heroY + lerp(3.4, 2.4, smooth(u));
      this.lastHeroPos.set(-4.4, heroY, -1.2);
      this.lastBossPos.set(2.6, bossY, -2.6);

      if (this.heroSlab) {
        this.heroSlab.position.set(this.lastHeroPos.x, this.lastHeroPos.y, this.lastHeroPos.z);
        this.heroSlab.rotation.set(0.02 * Math.sin(t * 2.4), 0.12, -0.03 * Math.cos(t * 2.1));
      }
      if (this.shileiSpire) {
        this.shileiSpire.position.set(this.lastBossPos.x, this.lastBossPos.y, this.lastBossPos.z);
        this.shileiSpire.rotation.y = Math.sin(t * 0.5) * 0.04;
      }
      for (let i = 0; i < this.ambientFrags.length; i++) {
        const f = this.ambientFrags[i];
        const fy = heroY + (f.base[1] - 24) - (t - T_CUT_ASCENT) * f.fallSpd * 0.42;
        f.mesh.position.set(f.base[0], fy, f.base[2]);
        f.mesh.rotation.set(f.rot[0] + u * 0.22, f.rot[1] + u * 0.16, f.rot[2] - u * 0.15);
      }

      if (!this.firedCloudBolt && t >= T_CLOUD_PUNCH) {
        this.firedCloudBolt = true;
        // 雷闪克制在浅灰，绝不把体积云照成大白片
        this.volClouds.flashAt(-6.0, heroY + 12.0, -24.0, 0.75, 30.0, 0.28);
        cue('spThunderFar', 0.75, 0);
      }
      if (!this.firedCloudBolt2 && t >= 2.42) {
        this.firedCloudBolt2 = true;
        this.volClouds.flashAt(8.0, heroY + 10.0, -22.0, 0.72, 28.0, 0.28);
        cue('spThunderMid', 0.65, 1);
      }

      // 镜头 2 冷灰细雨丝（对齐 定调_破庙_2_升.jpg）
      this.shiftBoltHalo.reset();
      this.shiftBoltCore.reset();
      this.shiftRainBatch.reset();
      for (const rd of this.shiftRainDrops) {
        rd.ry -= rd.spd * dt;
        rd.rx -= 0.34 * rd.spd * dt;
        if (rd.ry < -6) {
          rd.ry += 18;
          rd.rx = ((rd.rx + 17) % 34 + 34) % 34 - 17;
        }
        const wx = rd.rx;
        const wy = heroY + rd.ry + 2.0;
        const wz = rd.rz + 3.0;
        this.shiftRainBatch.pushSeg(
          wx, wy, wz,
          wx - 0.34 * rd.len, wy - rd.len, wz + 0.05 * rd.len,
          rd.w, rd.w * 0.7, 0xc8d2de, 0.38,
        );
      }
      this.shiftBoltHalo.commit();
      this.shiftBoltCore.commit();
      this.shiftRainBatch.commit();

      this.syncRiseVisuals({
        shiftT: t,
        riseDist: Math.max(riseDist, 140),
        heroY,
        midYOverride: -180,
        brakeOvershootY: 0,
        hallSplit: true,
        perimeterTrace: false,
        fractureRimOn: false,
        stokeCrater: false,
        punchAmt: 0.08,
        breakout: 0.0,
        skyMood: lerp(0.55, 0.78, u),
        stars: 0,
        fireGlow: 0.0,
        duskRim: 0.0,
        cloudMode: 'p1',
        cloudY: heroY + lerp(11.0, 5.0, u),
        cloudOpacity: 0.56,
        rushAmt: 0,
        stormRim: 0.18,
        groundReflectAmt: 0,
        coldRimOn: false,
        holdGlow: 0,
        dt,
      });
      this.setMoodState('cloud');
    } else {
      // ── 云上崖顶落位 + 平滑抬回俯视战斗镜头 (3.00..3.60s) ──
      this.clearShiftFx();
      if (!this.clifftopLockedInShift) {
        this.clifftopLockedInShift = true;
        this.lockPermanentPhase2Arena();
      }
      this.lastHeroPos.set(hxEnd, 0, hzEnd);
      this.lastBossPos.set(bxEnd, 0, bzEnd);
    }

    // 同步角色纯 FK 站姿（零 IK、接缝误差 0 cm、刀在鞘里）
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
      sampleCineTrack(ha, HERO_POISE_TRACK, clamp01(t / T2_SHIFT_DUR), this.heroWork);
      this.heroWork.yaw = ha.yaw;
      applyBreathOverlay(this.heroWork, t, { amp: 0.75, sway: 0.08 });
      const exitWeight = t < T_CLIFF_ARRIVE ? 1.0 : 1.0 - smooth((t - T_CLIFF_ARRIVE) / (T2_SHIFT_DUR - T_CLIFF_ARRIVE));
      this.heroCtrl.apply(ha, 'shift_poise', this.heroWork, t, {
        blendDur: 0.05,
        exitWeight,
        instant: this.frozenShiftT !== null,
        clothEnv: { wind: V3(1.6, -2.8, 2.8), updraft: t >= T_CUT_ASCENT && t < T_CLIFF_ARRIVE ? 3.2 : 0.8, airborne: false, gustAmp: 2.0 },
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
    cw.altarLight.intensity = 1.6;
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

  restoreGroundForDescent() {
    this.ascentGroup.visible = false;
    if (this.chaseWorld) this.chaseWorld.root.visible = false;
    for (const s of this.p2ArenaSolids) s.on = false;
    for (const s of this.p1ArenaSolids) s.on = true;
    this.host.grid.set(this.host.sp.box, FLOOR);
    for (const rec of this.baseSceneryRoots) {
      rec.obj.visible = true;
      rec.obj.position.y = rec.baseY;
      if (!rec.obj.matrixAutoUpdate) rec.obj.updateMatrix();
    }
    this.host.refreshNav();
  }

  step(realDt: number, qteInput?: SetpieceQteInputSnap): boolean {
    if (!this.active) return false;
    const dt = Math.min(0.05, Math.max(0, realDt));
    let simDt = dt;

    if (this.frozenShiftT != null) {
      this.shiftT = this.frozenShiftT;
      simDt = 0;
    } else {
      if (qteInput?.skipHeld && this.shiftT > 0.45) {
        this.skip();
        return true;
      }
      this.shiftT += simDt;
    }

    this.host.setHeroInv(10);
    this.cineShot.setTime(this.shiftT);
    this.updateVisuals(this.shiftT, Math.max(0.001, simDt));

    if (this.frozenShiftT == null && this.shiftT >= T2_SHIFT_DUR) {
      this.finishClean(false);
      return true;
    }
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
    return {
      shiftActive: this.active,
      shifted: this.shifted,
      shiftT: +this.shiftT.toFixed(2),
      shiftTExact: this.shiftT,
      shiftDur: T2_SHIFT_DUR,
      platformY: +evalAltarRiseDist(this.shiftT).toFixed(2),
      activeZone: this.shiftT < T_CUT_ASCENT ? 1 : this.shiftT < T_CLIFF_ARRIVE ? 2 : 4,
      branch: 'v3_watch_only',
      heroPos: [+this.lastHeroPos.x.toFixed(3), +this.lastHeroPos.y.toFixed(3), +this.lastHeroPos.z.toFixed(3)],
      bossPos: [+this.lastBossPos.x.toFixed(3), +this.lastBossPos.y.toFixed(3), +this.lastBossPos.z.toFixed(3)],
      heroBossTorsoDist,
      heroMaxSeamCm,
      bossMaxSeamCm,
      qtePrompts: [] as Array<{ id: string; at: number }>,
    };
  }

  dispose() {
    this.clearShiftFx();
    unregisterPostDofLayer(this.shiftBoltHalo.mesh);
    unregisterPostDofLayer(this.shiftBoltCore.mesh);
    unregisterPostDofLayer(this.shiftRainBatch.mesh);
    this.shiftBoltHalo.dispose();
    this.shiftBoltCore.dispose();
    this.shiftRainBatch.dispose();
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
    this.ambientFrags = [];
    this.heroSlab = null;
    this.shileiSpire = null;
    for (const s of this.p2ArenaSolids) s.on = false;
    this.volClouds.worldOffset.set(0, 0, 0);
  }
}
