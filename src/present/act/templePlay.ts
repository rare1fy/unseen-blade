// 28a · 破庙 · 石雷 玩法与规则系统（雷认铜、铜钟、雷旗爆炸、阙柱落雷、天公降雷、暴雨与人物可读性光）
// 独立于 show.ts 之外，供 templeSetpiece.ts 与 show.ts 通过清晰接口调用。
import * as THREE from 'three';
import { V3, camera as worldCamera } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { HC } from '../asm/hanmo/hj_temple_kit';
import { registerPostDofLayer, unregisterPostDofLayer } from '../look/cineLens';
import { setActorCelOverride } from '../look/actorFace';
import { setStormRim } from '../look/toon';
import { GRADE } from '../look/post';
import { effectLimit } from '../look/quality';
import { LightningRibbonBatch, buildJaggedBoltSegs, type LightningSystem } from './elementFx';
import { buildSplittableBronzeBell } from './templeV3Props';
import { fxRing, fxSparks, fxSmoke } from '../fx/fx';
import { cue } from '../../audio/cues';
import { shake } from '../engine/clock';
import { TUNE } from './tune';
import { Action, resetPose, rot, mov } from '../actors/rig';
import { Tele } from './tele';
import { dropTeles, type Foe } from './enemy';

export const TEMPLE_BELL_POS: readonly [number, number] = [-4.4, -3.6];
export const TEMPLE_BELL_YAW = 0.30;
export const TEMPLE_BELL_TOP_Y = 2.85;
export const TEMPLE_QUE_POS: ReadonlyArray<readonly [number, number]> = [
  [-8.6, 1.8],
  [ 8.6, 1.8],
];
export const TEMPLE_LANTERN_POS: ReadonlyArray<readonly [number, number]> = [
  [-5.4, -10.2],
  [ 5.4, -10.2],
  [-3.6,   4.4],
  [ 3.6,   4.4],
];

export type CopperKind = 'bell' | 'flag' | 'que' | 'boss_halberd';

export interface CopperEntrySnapshot {
  id: string;
  kind: CopperKind;
  pos: [number, number, number];
  cd: number;
  active: boolean;
}

export interface BoltRuleRecord {
  orig: [number, number];
  actual: [number, number, number];
  target: string;
  deflected: boolean;
  t: number;
}

export interface TempleRuleSnapshot {
  copperRange: number;
  copperCd: number;
  coppers: CopperEntrySnapshot[];
  recentBolts: BoltRuleRecord[];
  skyCall: {
    active: boolean;
    t: number;
    stampsDone: number;
    inWindow: boolean;
    cd: number;
    kneelT: number;
    winStart: number;
    winEnd: number;
    catchRange: number;
  };
}

export interface TemplePlayCallbacks {
  getPhase: () => 'p1' | 'shift' | 'p2' | 'descent';
  getFoes: () => Foe[];
  getHeroPos: () => THREE.Vector3;
  getBoss: () => Foe | null;
  onFlagBlast?: (flag: Foe, boltFrom: THREE.Vector3) => void;
  onQueStrike?: (queId: 'que_w' | 'que_e', pos: THREE.Vector3, dmg: number, fromBoss: boolean) => void;
  onSkyCallCatch?: (boss: Foe, dmg: number, kneelDur: number) => void;
  onSkyCallMiss?: (pos: THREE.Vector3, r: number, dmg: number) => void;
  onVolCloudFlash?: (x: number, y: number, z: number, pow: number, rad: number, life: number) => void;
}

interface ActiveSoundRing {
  cx: number;
  cy: number;
  cz: number;
  r0: number;
  r1: number;
  age: number;
  life: number;
  width: number;
  col: number;
  haloCol: number;
  intensity: number;
}

interface RainDrop {
  rx: number;
  ry: number;
  rz: number;
  len: number;
  w: number;
  spd: number;
  phase: number;
}

function makeRng(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 平台安全的径向冷白电光辉光纹理（纯 DataTexture，零 DOM 依赖，WebGL1/微信通用）。 */
function makeRadialGlowDataTex(size = 64): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.hypot(dx, dy);
      let a = 0;
      let cr = 255, cg = 255, cb = 255;
      if (r < 1.0) {
        const core = Math.exp(-r * r * 11.5);
        const mid = Math.exp(-r * r * 3.4) * 0.72;
        const rim = Math.pow(Math.max(0, 1.0 - r), 2.2) * 0.28;
        a = Math.min(1, core + mid + rim);
        const cool = Math.min(1, r * 1.35);
        cr = Math.round(255 - 92 * cool);
        cg = Math.round(255 - 48 * cool);
        cb = 255;
      }
      const idx = (y * size + x) * 4;
      data[idx] = cr;
      data[idx + 1] = cg;
      data[idx + 2] = cb;
      data[idx + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 庭院铜钟模型（带钟架与悬吊大铜钟；第 6 节升级为汉式小瓦顶钟亭）。
 * 保持横平竖直体素大块，无斜线阶梯、无随机碎点。
 */
export function buildCourtyardBellFrame(opts: { scale?: number } = {}): {
  root: THREE.Group;
  bellPivot: THREE.Group;
} {
  const root = new THREE.Group();
  root.name = 'templeCourtyardBell';
  const sc = opts.scale ?? 0.96;

  // 1) 汉式木构钟架（先建双柱横梁基础架，第 6 节统一重塑为带小瓦顶的汉式钟亭，绝不似鸟居）
  const w = new VoxWorld(0.14, true);
  const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  // 四角石础与四柱小钟亭基座（宽 2.5m × 深 1.9m，横平竖直不出挑鸟居耳）
  for (const sx of [-11, 11]) {
    for (const sz of [-7, 7]) {
      B(sx - 2, 0, sz - 2, sx + 2, 2, sz + 2, HC.stoneD);
      B(sx - 1, 2, sz - 1, sx + 1, 3, sz + 1, HC.stoneL);
      B(sx - 1, 4, sz - 1, sx + 1, 24, sz + 1, HC.woodD);
    }
    // 侧向纵枋连柱
    B(sx - 1, 22, -7, sx + 1, 24, 7, HC.wood);
    B(sx - 1, 5, -6, sx + 1, 7, 6, HC.woodD);
  }
  // 顶承重横梁（严格收在柱框内，不出挑）
  B(-11, 23, -2, 11, 25, 2, HC.woodD);
  B(-10, 24, -1, 10, 26, 1, HC.wood);
  // 汉式小瓦顶（平直三层退台青灰瓦 + 筒瓦垄，绝无日系鸟居感）
  B(-14, 26, -10, 14, 27, 10, HC.tileD);
  B(-14, 27, -10, 14, 27, 10, HC.tile);
  for (let x = -13; x <= 13; x += 3) B(x, 27, -10, x, 27, 10, HC.tileL);
  B(-12, 28, -7, 12, 29, 7, HC.tile);
  for (let x = -11; x <= 11; x += 3) B(x, 29, -7, x, 29, 7, HC.tileL);
  B(-9, 30, -4, 9, 30, 4, HC.tileD);
  B(-9, 31, -1, 9, 31, 1, HC.tileL);
  // 悬钟铁钩与链
  B(-1, 20, -1, 1, 24, 1, 0x2c323c);

  for (const m of w.build({ glow: 1.0 })) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.noBatch = true;
    root.add(m);
  }
  w.cells.clear();

  // 2) 悬吊青铜大钟（以顶部钮为枢轴，被劈时可真实摇晃！）
  const bellPivot = new THREE.Group();
  bellPivot.name = 'templeBellSwingPivot';
  bellPivot.position.set(0, 2.85, 0);
  const bell = buildSplittableBronzeBell();
  bell.root.visible = true;
  bell.root.scale.setScalar(0.84);
  bell.root.position.set(0, -1.25, 0);
  bellPivot.add(bell.root);
  root.add(bellPivot);

  root.scale.setScalar(sc);
  return { root, bellPivot };
}

/**
 * 28c: 庭院共享汉阙（带暖金青铜顶）——一阶段院子里就立着，转阶段连同院子一起被岩柱托起，二三阶段原地接雷，打完再落回地面。
 * 与原二阶段 addHanQuePillar 完全一致的横平竖直汉代石阙形制。
 */
export function buildCourtyardQuePillar(name: string): THREE.Group {
  const root = new THREE.Group();
  root.name = name;
  const w = new VoxWorld(0.14, true);
  const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const hw = 4, hd = 4, h = 22;
  // 阶梯石基与阙身
  B(-hw - 1, 0, -hd - 1, hw + 1, 2, hd + 1, HC.stoneD);
  B(-hw, 3, -hd, hw, 3, hd, HC.stoneL);
  B(-hw, 4, -hd, hw, h, hd, HC.stone);
  for (let y = 8; y < h - 3; y += 5) {
    B(-hw, y, -hd, hw, y, hd, HC.stoneD);
  }
  // 正面浅浮雕框
  B(-2, 9, hd, 2, h - 6, hd, HC.stoneD);
  B(-1, 10, hd, 1, h - 7, hd, HC.stoneL);
  // 斗拱颈部与出挑石斗
  B(-hw - 1, h + 1, -hd - 1, hw + 1, h + 2, hd + 1, HC.stoneDD);
  for (const a of [-3, 0, 3]) {
    B(a, h + 2, -hd - 2, a, h + 3, hd + 2, HC.stoneD);
    B(-hw - 2, h + 2, a, hw + 2, h + 3, a, HC.stoneD);
  }
  // 汉式小瓦顶（两级退台 + 筒瓦垄）
  B(-hw - 3, h + 4, -hd - 3, hw + 3, h + 5, hd + 3, HC.tile);
  for (let x = -hw - 2; x <= hw + 2; x += 3) B(x, h + 5, -hd - 3, x, h + 5, hd + 3, HC.tileL);
  B(-hw - 3, h + 4, -hd - 3, hw + 3, h + 4, -hd - 3, HC.tileD);
  B(-hw - 3, h + 4,  hd + 3, hw + 3, h + 4,  hd + 3, HC.tileD);
  B(-hw - 1, h + 6, -hd - 1, hw + 1, h + 7, hd + 1, HC.tile);
  for (let x = -hw; x <= hw; x += 3) B(x, h + 7, -hd - 1, x, h + 7, hd + 1, HC.tileL);
  // 暖金青铜顶（铜刹顶高 y ≈ 38 * 0.14 = 5.32m，与 quePositions 5.25m 精确对齐）
  B(-3, h + 7, -3, 3, h + 8, 3, 0x8a5f2c);
  B(-2, h + 9, -2, 2, h + 11, 2, 0xc89342);
  B(-2, h + 11, -2, 2, h + 11, 2, 0xe4b862, 1);
  B(-1, h + 12, -1, 1, h + 14, 1, 0xefd080, 1);
  B(0, h + 15, 0, 0, h + 16, 0, 0xffe49c, 1);

  for (const m of w.build({ glow: 1.35 })) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.userData.noBatch = true;
    root.add(m);
  }
  w.cells.clear();
  return root;
}

/**
 * 28c: 庭院共享汉式石灯（横平竖直体素大块，一阶段与二阶段同一批石灯，升起与落回都在原地）。
 */
export function buildCourtyardStoneLantern(name: string): THREE.Group {
  const root = new THREE.Group();
  root.name = name;
  const w = new VoxWorld(0.14, true);
  const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  // 石座与灯柱
  B(-3, 0, -3, 3, 1, 3, HC.stoneD);
  B(-2, 2, -2, 2, 2, 2, HC.stoneL);
  B(-1, 3, -1, 1, 8, 1, HC.stone);
  // 托盘
  B(-3, 9, -3, 3, 9, 3, HC.stoneL);
  // 四角石柱与内嵌暖灯芯
  for (const sx of [-2, 2]) {
    for (const sz of [-2, 2]) {
      B(sx, 10, sz, sx, 12, sz, HC.stoneD);
    }
  }
  B(-1, 10, -1, 1, 12, 1, HC.flame, 1);
  B(0, 11, 0, 0, 12, 0, HC.flameL, 1);
  // 青灰小瓦盖顶
  B(-4, 13, -4, 4, 13, 4, HC.tileD);
  B(-3, 14, -3, 3, 14, 3, HC.tile);
  B(-2, 15, -2, 2, 15, 2, HC.tileL);
  B(-1, 16, -1, 1, 16, 1, HC.stoneL);

  for (const m of w.build({ glow: 1.45 })) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.userData.noBatch = true;
    root.add(m);
  }
  w.cells.clear();
  return root;
}

/**
 * 破庙玩法主控制器：
 *   - 雷认铜规则（铜钟 / 雷旗铜铃 / 阙柱铜顶）+ 最近 10 道雷记录
 *   - 声纹圈扩散渲染（POST_DOF_EMISSIVES，不被体积云天空吃掉）
 *   - 战斗可见暴雨雨丝（POST_DOF_EMISSIVES，一阶段渐强、二三阶段大暴雨）
 *   - 俯视战斗可读性人物光（温和人物光 + 雷劈瞬时照亮）
 */
export class TemplePlayController {
  readonly group = new THREE.Group();
  /** 28c: 庭院共享物件组（钟亭 + 双汉阙铜顶 + 四座石灯），一阶段、转阶段升起、二三阶段云顶、打完降落全程复用同一批物件。 */
  readonly courtyardPropsGroup = new THREE.Group();
  readonly bellGroup: THREE.Group;
  readonly queGroups: THREE.Group[] = [];
  readonly lanternGroups: THREE.Group[] = [];
  private lanternLights: THREE.PointLight[] = [];
  private bellPivot: THREE.Group;
  private bellLight: THREE.PointLight;
  private combatActorLight: THREE.PointLight;
  private lightningFlashLight: THREE.PointLight;
  private climaxDirLight: THREE.DirectionalLight;

  // 28b: 三阶段接雷高潮专属粗雷 + 轮廓冷白辉光 + 身上爬行电弧（全挂 POST_DOF_EMISSIVES，不被天空吃掉、无 0.085 细线封顶）
  private climaxHalo: LightningRibbonBatch;
  private climaxCore: LightningRibbonBatch;
  private climaxGlowTex: THREE.DataTexture;
  private climaxTipGlow: THREE.Sprite;
  private climaxBodyCorona: THREE.Sprite;
  private climaxFx: {
    active: boolean;
    age: number;
    boltDur: number;
    crawlDur: number;
    boss: Foe | null;
    seed: number;
    rumble1Done: boolean;
    rumble2Done: boolean;
    savedExp: number | null;
    suppressIaiFlashT: number;
    flashEnv: number;
  } = {
    active: false,
    age: 0,
    boltDur: 0.38,
    crawlDur: 1.45,
    boss: null,
    seed: 28401,
    rumble1Done: false,
    rumble2Done: false,
    savedExp: null,
    suppressIaiFlashT: 0,
    flashEnv: 0,
  };
  private kneelTotalDur = 2.0;

  // 声纹圈（用于铜钟被劈与三阶段戟杆顿地）
  private ringHalo: LightningRibbonBatch;
  private ringCore: LightningRibbonBatch;
  private soundRings: ActiveSoundRing[] = [];

  // 战斗暴雨雨丝（挂在 POST_DOF_EMISSIVES，确保体积云天空开启时依然清晰可见）
  private rainBatch: LightningRibbonBatch;
  private rainDrops: RainDrop[] = [];
  private rainIntensity = 0;

  // 雷认铜状态与日志
  private bellCd = 0;
  private bellSwayT = 0;
  private bellSwayAmp = 0;
  private queCds: Record<'que_w' | 'que_e', number> = { que_w: 0, que_e: 0 };
  private quePositions: Record<'que_w' | 'que_e', [number, number, number]> = {
    que_w: [-8.6, 5.25, 1.8],
    que_e: [ 8.6, 5.25, 1.8],
  };
  private queAutoTimer = 6.5;
  private queAutoPending: { id: 'que_w' | 'que_e'; t: number; dur: number; sparkT: number } | null = null;
  // 三阶段新招「天公降雷」状态机（顿地三下 + 半拍破势窗口 + 单膝跪地 2 秒）
  private skyCallCd = 4.5;
  private skyCall: {
    active: boolean;
    t: number;
    stampsDone: number;
    warnPos: THREE.Vector3;
    tele: Tele | null;
    sparkT: number;
  } = { active: false, t: 0, stampsDone: 0, warnPos: V3(), tele: null, sparkT: 0 };
  private kneelT = 0;
  private recentBolts: BoltRuleRecord[] = [];
  private clockT = 0;
  private flashDecay = 0;
  private p1StormProgress = 0;
  private celApplied = false;

  constructor(
    private lightning: LightningSystem,
    private cb: TemplePlayCallbacks,
  ) {
    this.group.name = 'templePlayController';

    // 1) 庭院共享物件：钟亭 + 双汉阙铜顶 + 四座汉式石灯（一、二、三阶段与降落全程同一批实物）
    this.courtyardPropsGroup.name = 'templeCourtyardSharedProps';
    const built = buildCourtyardBellFrame({ scale: 0.96 });
    this.bellGroup = built.root;
    this.bellPivot = built.bellPivot;
    this.bellGroup.position.set(TEMPLE_BELL_POS[0], 0, TEMPLE_BELL_POS[1]);
    this.bellGroup.rotation.y = TEMPLE_BELL_YAW;
    this.courtyardPropsGroup.add(this.bellGroup);

    for (let i = 0; i < TEMPLE_QUE_POS.length; i++) {
      const [qx, qz] = TEMPLE_QUE_POS[i];
      const q = buildCourtyardQuePillar(i === 0 ? 'templeCourtyardQueW' : 'templeCourtyardQueE');
      q.position.set(qx, 0, qz);
      this.courtyardPropsGroup.add(q);
      this.queGroups.push(q);
    }

    for (let i = 0; i < TEMPLE_LANTERN_POS.length; i++) {
      const [lx, lz] = TEMPLE_LANTERN_POS[i];
      const lt = buildCourtyardStoneLantern(`templeCourtyardLantern_${i}`);
      lt.position.set(lx, 0, lz);
      this.courtyardPropsGroup.add(lt);
      this.lanternGroups.push(lt);
    }
    // 两盏院内石灯暖光（北对、南对各一盏低开销补光，一阶段黄昏/雨夜作院内暖色，二阶段风暴里转弱）
    const lNorth = new THREE.PointLight(0xff9b44, 1.85, 16, 1.5);
    lNorth.position.set(0, 2.2, -9.8);
    const lSouth = new THREE.PointLight(0xff9b44, 1.55, 15, 1.5);
    lSouth.position.set(0, 2.2, 4.4);
    this.courtyardPropsGroup.add(lNorth, lSouth);
    this.lanternLights.push(lNorth, lSouth);

    this.group.add(this.courtyardPropsGroup);

    this.bellLight = new THREE.PointLight(0xb6d4ff, 0, 18, 1.35);
    this.bellLight.position.set(TEMPLE_BELL_POS[0], 2.5, TEMPLE_BELL_POS[1] + 1.2);
    this.courtyardPropsGroup.add(this.bellLight);

    // 2) 温和的人物可读性补光（照藏刀阁三阶段做法，跟随战场中点，保证俯视战斗人物与预警圈清楚）
    this.combatActorLight = new THREE.PointLight(0xb8c8e2, 0, 26, 1.4);
    this.combatActorLight.position.set(0, 5.2, 1.0);
    this.group.add(this.combatActorLight);

    // 3) 雷劈瞬时照亮全场的冷白电光（点光 + 专属高潮方向补光，实打实打亮地面、阙柱、人物与雨丝，绝不用白屏）
    this.lightningFlashLight = new THREE.PointLight(0xd4e8ff, 0, 76, 0.72);
    this.lightningFlashLight.position.set(0, 9.0, -2.0);
    this.group.add(this.lightningFlashLight);

    this.climaxDirLight = new THREE.DirectionalLight(0xd8ecff, 0);
    this.climaxDirLight.position.set(5, 22, 14);
    this.climaxDirLight.castShadow = false;
    this.group.add(this.climaxDirLight);

    // 3b) 28b: 三阶段接雷高潮专属粗雷 + 轮廓冷白辉光精灵（POST_DOF_EMISSIVES）
    this.climaxHalo = new LightningRibbonBatch(480, {
      name: 'templeClimaxBoltHalo',
      additive: true,
      useGlowTex: true,
      opacity: 0.88,
      renderOrder: 22,
    });
    this.climaxCore = new LightningRibbonBatch(480, {
      name: 'templeClimaxBoltCore',
      additive: true,
      useGlowTex: false,
      opacity: 1.0,
      renderOrder: 23,
    });
    this.climaxHalo.mesh.userData.cineHdrBoost = [1.30, 1.48, 2.20];
    this.climaxCore.mesh.userData.cineHdrBoost = [2.10, 2.30, 2.95];
    registerPostDofLayer(this.climaxHalo.mesh);
    registerPostDofLayer(this.climaxCore.mesh);
    this.group.add(this.climaxHalo.mesh, this.climaxCore.mesh);

    this.climaxGlowTex = makeRadialGlowDataTex(64);
    const makeGlowSprite = (name: string, order: number, col: number) => {
      const mat = new THREE.SpriteMaterial({
        map: this.climaxGlowTex,
        color: col,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthTest: true,
        depthWrite: false,
        toneMapped: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.name = name;
      sp.visible = false;
      sp.renderOrder = order;
      sp.frustumCulled = false;
      registerPostDofLayer(sp);
      return sp;
    };
    this.climaxBodyCorona = makeGlowSprite('templeClimaxBodyCorona', 21, 0xd8ecff);
    this.climaxTipGlow = makeGlowSprite('templeClimaxTipGlow', 24, 0xf4faff);
    this.group.add(this.climaxBodyCorona, this.climaxTipGlow);

    // 4) 声纹扩散圈（POST_DOF_EMISSIVES）
    this.ringHalo = new LightningRibbonBatch(640, {
      name: 'templeSoundRingHalo',
      additive: true,
      useGlowTex: true,
      opacity: 0.56,
      renderOrder: 18,
    });
    this.ringCore = new LightningRibbonBatch(640, {
      name: 'templeSoundRingCore',
      additive: true,
      useGlowTex: false,
      opacity: 0.92,
      renderOrder: 19,
    });
    this.ringHalo.mesh.userData.cineHdrBoost = [0.95, 1.12, 1.50];
    this.ringCore.mesh.userData.cineHdrBoost = [1.45, 1.62, 2.05];
    registerPostDofLayer(this.ringHalo.mesh);
    registerPostDofLayer(this.ringCore.mesh);
    this.group.add(this.ringHalo.mesh, this.ringCore.mesh);

    // 5) 战斗雨丝（POST_DOF_EMISSIVES，按画质缩放密度）
    const qRatio = Math.max(0.45, Math.min(1.0, effectLimit(100) / 100));
    const maxRain = Math.round(280 * qRatio);
    this.rainBatch = new LightningRibbonBatch(maxRain, {
      name: 'templeCombatRain',
      additive: true,
      useGlowTex: false,
      opacity: 0.36,
      renderOrder: 17,
    });
    this.rainBatch.mesh.userData.cineHdrBoost = [0.90, 1.02, 1.24];
    registerPostDofLayer(this.rainBatch.mesh);
    this.group.add(this.rainBatch.mesh);

    const rng = makeRng(28011);
    for (let i = 0; i < maxRain; i++) {
      this.rainDrops.push({
        rx: (rng() - 0.5) * 32,
        ry: rng() * 14,
        rz: (rng() - 0.5) * 28,
        len: 1.05 + rng() * 1.15,
        w: 0.014 + rng() * 0.012,
        spd: 19 + rng() * 9,
        phase: rng(),
      });
    }
  }

  /** 发射一圈从 (x, y, z) 荡开的声纹（用于铜钟被劈 / 石雷顿地三下）。 */
  emitSoundRing(
    x: number, y: number, z: number,
    opts: { r0?: number; r1?: number; life?: number; width?: number; col?: number; haloCol?: number; intensity?: number } = {},
  ) {
    this.soundRings.push({
      cx: x, cy: y, cz: z,
      r0: opts.r0 ?? 0.9,
      r1: opts.r1 ?? 7.8,
      age: 0,
      life: opts.life ?? 0.95,
      width: opts.width ?? 0.032,
      col: opts.col ?? 0xd8ecff,
      haloCol: opts.haloCol ?? 0x6e98f8,
      intensity: opts.intensity ?? 1.15,
    });
  }

  /** 触碰铜钟（或主动引雷劈钟）后的表现：大响、摇晃、4 圈声纹、不伤人、进入 5 秒余音冷却。 */
  strikeBellVisual(origX: number, origZ: number) {
    const bx = TEMPLE_BELL_POS[0], bz = TEMPLE_BELL_POS[1], by = TEMPLE_BELL_TOP_Y;
    const from = V3(origX + (Math.random() - 0.5) * 1.2, 22.0, origZ + (Math.random() - 0.5) * 1.2);
    const bend = V3(origX, 8.6, origZ);
    const aborted = V3(origX, 4.8, origZ);
    const to = V3(bx, by, bz);

    this.lightning.strike({
      from,
      bendAt: bend,
      abortedTo: aborted,
      to,
      groundArcFrom: V3(bx, 0.08, bz),
      thickness: 0.17,
      branches: 3,
      restrikes: 2,
      screenFlash: false,
      sound: true,
      soundVol: 0.72,
      shakeAmt: 0.28,
      groundArcs: true,
      groundArcCount: 3,
      groundArcReach: 3.2,
      conduct: false,
      lightIntensity: 14.0,
    });
    this.cb.onVolCloudFlash?.(bx, 18.0, bz - 2.0, 1.15, 28.0, 0.30);
    this.pulseAreaFlash(bx, 3.2, bz, 16.0);

    // 铜钟大响 + 摇晃 + 4 圈层叠声纹（照定调帧 A）
    this.bellCd = TUNE.templeCopperCd;
    this.bellSwayT = 0;
    this.bellSwayAmp = 0.26;
    this.bellLight.intensity = 15.0;

    cue('bell', 1.0);
    cue('parry', 0.52);
    shake(0.28 * TUNE.shake);

    const ringBaseY = 1.55;
    this.emitSoundRing(bx, ringBaseY, bz, { r0: 1.4, r1: 8.2, life: 1.05, width: 0.036, intensity: 1.28 });
    this.emitSoundRing(bx, ringBaseY, bz, { r0: 1.1, r1: 6.4, life: 0.85, width: 0.028, intensity: 1.02 });
    this.emitSoundRing(bx, ringBaseY, bz, { r0: 0.9, r1: 4.8, life: 0.68, width: 0.024, intensity: 0.88 });
    fxRing(V3(bx, 0.14, bz), 0xb8d8ff, 3.4, { life: 0.52, width: 0.22, fill: 0.05 } as never);
    fxSparks(V3(bx, by, bz), 0xe6f2ff, 18, 6.2, { life: 0.48 });
  }

  /** 瞬时电光照亮全场。 */
  pulseAreaFlash(x: number, y: number, z: number, intensity = 18.0) {
    this.lightningFlashLight.position.set(x, y, z);
    this.lightningFlashLight.intensity = Math.max(this.lightningFlashLight.intensity, intensity);
    this.flashDecay = 1.0;
  }

  private pushBoltRecord(rec: BoltRuleRecord) {
    this.recentBolts.push(rec);
    if (this.recentBolts.length > 10) this.recentBolts.shift();
  }

  /** 记录一道直接落在指定目标（如石雷自己、阙柱自劈）的雷，供 __dh.templeRule() 查询。 */
  recordExternalBolt(orig: [number, number], actual: [number, number, number], target: string, deflected: boolean) {
    this.pushBoltRecord({
      orig: [+orig[0].toFixed(2), +orig[1].toFixed(2)],
      actual: [+actual[0].toFixed(2), +actual[1].toFixed(2), +actual[2].toFixed(2)],
      target,
      deflected,
      t: +this.clockT.toFixed(2),
    });
  }

  /**
   * 雷认铜核心裁决：每当石雷的雷准备落在 `orig` 时调用。
   * 返回 true 表示雷已拐弯劈向某件铜器（调用方跳过默认地面伤害与雷光）；
   * 返回 false 表示附近无可用铜器（记录落点后走原有地面落雷）。
   */
  resolveThunderCopper(orig: THREE.Vector3, dmg: number, owner: Foe | null, _r: number): boolean {
    const phase = this.cb.getPhase();
    const range = TUNE.templeCopperRange;
    type Cand = {
      id: string;
      kind: CopperKind;
      dist: number;
      pos: [number, number, number];
      flag?: Foe;
      queId?: 'que_w' | 'que_e';
    };
    const cands: Cand[] = [];

    // 1) 一阶段铜钟（仅在地面庭院生效，被劈后 5 秒冷却）
    if (phase === 'p1' && this.bellGroup.visible && this.bellCd <= 0) {
      const d = Math.hypot(orig.x - TEMPLE_BELL_POS[0], orig.z - TEMPLE_BELL_POS[1]);
      if (d < range) {
        cands.push({ id: 'bell', kind: 'bell', dist: d, pos: [TEMPLE_BELL_POS[0], TEMPLE_BELL_TOP_Y, TEMPLE_BELL_POS[1]] });
      }
    }

    // 2) 场上存活的雷旗（旗杆顶铜铃，一阶段与二阶段锁血通用同一规则！）
    for (const f of this.cb.getFoes()) {
      if (f.kind !== 'totem_flag' || f.st === 'dead') continue;
      const d = Math.hypot(orig.x - f.pos.x, orig.z - f.pos.z);
      if (d < range) {
        cands.push({ id: `flag_${f.uid}`, kind: 'flag', dist: d, pos: [f.pos.x, 3.1, f.pos.z], flag: f });
      }
    }

    // 3) 二/三阶段崖边双阙柱铜顶（各自独立 5 秒冷却）
    if (phase === 'p2') {
      for (const qid of ['que_w', 'que_e'] as const) {
        if (this.queCds[qid] > 0) continue;
        const qp = this.quePositions[qid];
        const d = Math.hypot(orig.x - qp[0], orig.z - qp[2]);
        if (d < range) {
          cands.push({ id: qid, kind: 'que', dist: d, pos: qp, queId: qid });
        }
      }
    }

    if (cands.length === 0) {
      this.recordExternalBolt([orig.x, orig.z], [orig.x, 0.1, orig.z], 'ground', false);
      // 即便没拐弯，落雷瞬间也照亮全场
      this.pulseAreaFlash(orig.x, 4.5, orig.z, 12.0);
      this.cb.onVolCloudFlash?.(orig.x, 16.0, orig.z - 4.0, 1.5, 32.0, 0.24);
      return false;
    }

    cands.sort((a, b) => a.dist - b.dist);
    const best = cands[0];
    this.recordExternalBolt([orig.x, orig.z], best.pos, best.id, true);

    if (best.kind === 'bell') {
      this.strikeBellVisual(orig.x, orig.z);
      return true;
    }

    if (best.kind === 'flag' && best.flag) {
      const f = best.flag;
      const top = V3(orig.x + (Math.random() - 0.5) * 1.1, 22.0, orig.z + (Math.random() - 0.5) * 1.1);
      const bend = V3(orig.x, 8.8, orig.z);
      const bellTop = V3(f.pos.x, 3.25, f.pos.z);
      this.lightning.strike({
        from: top,
        bendAt: bend,
        abortedTo: V3(orig.x, 5.2, orig.z),
        to: bellTop,
        groundArcFrom: V3(f.pos.x, 0.12, f.pos.z),
        thickness: 0.19,
        branches: 3,
        restrikes: 2,
        screenFlash: false,
        sound: true,
        soundVol: 0.85,
        shakeAmt: 0.36,
        groundArcs: true,
        groundArcCount: 4,
        groundArcReach: 3.6,
        conduct: false,
        charWood: true,
        lightIntensity: 18.0,
      });
      // 沿旗杆泄电到地面
      this.lightning.arcBetween(bellTop, V3(f.pos.x, 0.15, f.pos.z), { thick: 0.08, life: 0.28 });
      this.cb.onVolCloudFlash?.(f.pos.x, 18.0, f.pos.z - 2.0, 1.25, 28.0, 0.30);
      this.pulseAreaFlash(f.pos.x, 3.6, f.pos.z, 18.0);
      this.cb.onFlagBlast?.(f, top);
      return true;
    }

    if (best.kind === 'que' && best.queId) {
      const qp = this.quePositions[best.queId];
      const top = V3(orig.x + (Math.random() - 0.5) * 1.2, 24.0, orig.z + (Math.random() - 0.5) * 1.2);
      const bend = V3(orig.x, 10.5, orig.z);
      const finial = V3(qp[0], qp[1], qp[2]);
      this.queCds[best.queId] = TUNE.templeCopperCd;
      this.lightning.strike({
        from: top,
        bendAt: bend,
        abortedTo: V3(orig.x, 6.0, orig.z),
        to: finial,
        groundArcFrom: V3(qp[0], 0.15, qp[2]),
        thickness: 0.21,
        branches: 4,
        restrikes: 2,
        screenFlash: false,
        sound: true,
        soundVol: 0.85,
        shakeAmt: 0.34,
        groundArcs: true,
        groundArcCount: 4,
        groundArcReach: 3.4,
        conduct: false,
        lightIntensity: 22.0,
      });
      this.lightning.arcBetween(finial, V3(qp[0], 0.16, qp[2]), { thick: 0.09, life: 0.30 });
      fxSparks(finial, 0xffe4a0, 18, 6.8, { life: 0.42 });
      this.cb.onVolCloudFlash?.(qp[0], 14.0, qp[2] - 4.0, 1.15, 26.0, 0.32);
      this.pulseAreaFlash(qp[0], 4.5, qp[2], 22.0);
      this.cb.onQueStrike?.(best.queId, V3(qp[0], 0, qp[2]), dmg, !!owner);
      return true;
    }

    return false;
  }

  /** 二/三阶段天雷自劈单根阙柱（铜顶起电预兆后落雷，柱脚 1.8m 电弧伤人并进入 5 秒冷却）。 */
  private fireQueAutoStrike(qid: 'que_w' | 'que_e') {
    const qp = this.quePositions[qid];
    const finial = V3(qp[0], qp[1], qp[2]);
    const top = V3(qp[0] + (Math.random() - 0.5) * 2.2, 26.0, qp[2] + (Math.random() - 0.5) * 1.8);
    this.queCds[qid] = TUNE.templeCopperCd;
    this.recordExternalBolt([qp[0], qp[2]], [qp[0], qp[1], qp[2]], `${qid}_auto`, false);
    this.lightning.strike({
      from: top,
      to: finial,
      groundArcFrom: V3(qp[0], 0.15, qp[2]),
      thickness: 0.22,
      branches: 4,
      restrikes: 2,
      screenFlash: false,
      sound: true,
      soundVol: 0.88,
      shakeAmt: 0.34,
      groundArcs: true,
      groundArcCount: 4,
      groundArcReach: 3.4,
      conduct: false,
      lightIntensity: 24.0,
    });
    this.lightning.arcBetween(finial, V3(qp[0], 0.16, qp[2]), { thick: 0.10, life: 0.32 });
    fxSparks(finial, 0xffe6a8, 22, 7.2, { life: 0.45 });
    this.cb.onVolCloudFlash?.(qp[0], 15.0, qp[2] - 4.0, 1.20, 26.0, 0.32);
    this.pulseAreaFlash(qp[0], 4.8, qp[2], 24.0);
    const dmg = Math.round(14 * TUNE.enemyDmg);
    this.cb.onQueStrike?.(qid, V3(qp[0], 0, qp[2]), dmg, false);
  }

  private rollQueAutoTimer(): number {
    return TUNE.templeQueAutoMin + Math.random() * Math.max(0.5, TUNE.templeQueAutoMax - TUNE.templeQueAutoMin);
  }

  /** 28a: 立即发起一次三阶段新招「天公降雷」（供战斗循环与 __dh.templeCall 共用）。 */
  triggerSkyCall(boss: Foe | null): boolean {
    if (!boss || boss.st === 'dead') return false;
    this.cancelSkyCall();
    this.kneelT = 0;
    boss.a.body.position.y = 0;
    boss.a.body.rotation.x = 0;
    dropTeles(boss);
    boss.attacking = false;
    boss.lunge = null;
    boss.combo = 0;
    boss.vel.set(0, 0, 0);
    boss.st = 'windup';
    boss.t = 0;
    boss.dur = 2 * TUNE.templeSkyStampGap + TUNE.templeSkyWinEnd + 0.4;
    boss.atk = 'sky_call';
    const hp = this.cb.getHeroPos();
    this.skyCall.active = true;
    this.skyCall.t = 0;
    this.skyCall.stampsDone = 0;
    this.skyCall.warnPos.set(hp.x, 0, hp.z);
    this.skyCall.tele = new Tele({ k: 'circle', ahead: 0, r: TUNE.templeSkyWarnR });
    this.skyCall.tele.set(hp.x, hp.z, 0, 0.01, 2 * TUNE.templeSkyStampGap + TUNE.templeSkyWinEnd);
    this.skyCall.sparkT = 0;
    this.skyCallCd = TUNE.templeSkyCallCd;
    return true;
  }

  private cancelSkyCall() {
    this.skyCall.active = false;
    this.skyCall.tele?.dispose();
    this.skyCall.tele = null;
  }

  /** 是否正处于「天公降雷」三下顿地后的半拍破势接雷窗口。 */
  isSkyCallInWindow(): boolean {
    if (!this.skyCall.active) return false;
    const t3 = 2 * TUNE.templeSkyStampGap;
    return this.skyCall.t >= t3 + TUNE.templeSkyWinStart && this.skyCall.t <= t3 + TUNE.templeSkyWinEnd;
  }

  /** 是否正处于「天公降雷」全过程（从顿第一下到接雷窗口结束，期间藏锋免气且不扣气）。 */
  isSkyCallActive(): boolean {
    return this.skyCall.active;
  }

  /** 是否刚接住三阶段天雷（用于屏蔽普通居合的闪白屏与顿帧，保证纯实战零停顿高潮）。 */
  isCatchClimaxActive(): boolean {
    return this.climaxFx.suppressIaiFlashT > 0;
  }

  /** 是否正处于三阶段接雷高潮电光或单膝跪地期。 */
  isBossKneeling(): boolean {
    return this.kneelT > 0;
  }

  /** 实时读取石雷高举铜头戟与躯干锚点（优先取 weapon 骨骼世界坐标）。 */
  private getBossHalberdAnchors(boss: Foe) {
    boss.a.root.updateMatrixWorld(true);
    const wb = boss.a.bones.weapon;
    const s = boss.a.cx;
    const bx = boss.pos.x, bz = boss.pos.z;
    const tip = wb ? wb.localToWorld(V3(-0.5 * s, 0, 60 * s)) : V3(bx, 3.6, bz);
    const socket = wb ? wb.localToWorld(V3(-0.5 * s, 0, 40 * s)) : V3(bx, 2.9, bz);
    const hand = wb ? wb.localToWorld(V3(-0.5 * s, 0, 4 * s)) : V3(bx, 1.9, bz);
    const chest = boss.a.bones.chest
      ? boss.a.bones.chest.getWorldPosition(V3(0, 0, 0))
      : V3(bx, 1.35, bz);
    const head = boss.a.bones.head
      ? boss.a.bones.head.getWorldPosition(V3(0, 0, 0))
      : V3(bx, 1.95, bz);
    const feet = V3(bx, 0.10, bz);
    return { tip, socket, hand, chest, head, feet };
  }

  /** 28b: 强制把石雷摆到「高举铜头戟受雷」或「单膝跪地、戟杆拄地、低头」纯 FK 姿态（在 f.a.update(dt) 之后调用，绝不被 hurt 覆盖）。 */
  applyBossPostUpdate(boss: Foe, _dt: number) {
    if (boss.st === 'dead' || this.kneelT <= 0) return;
    const b = boss.a.bones;
    resetPose(b);
    boss.a.root.position.set(boss.pos.x, boss.pos.y, boss.pos.z);
    boss.a.root.rotation.set(0, boss.yaw, 0);
    boss.a.body.position.set(0, 0, 0);
    boss.a.body.rotation.set(0, 0, 0);
    boss.a.body.scale.set(1, 1, 1);
    if (b.weapon) b.weapon.visible = true;

    const elapsed = Math.max(0, this.kneelTotalDur - this.kneelT);
    const smooth = (x: number) => {
      const c = Math.max(0, Math.min(1, x));
      return c * c * (3 - 2 * c);
    };

    // 0.00..0.15s: 巨雷灌顶瞬间的僵直触电姿（右手高举铜头戟直指天穹，让粗雷正正劈上戟尖！）
    const shockEnd = 0.15;
    const kneelInEnd = 0.36;
    const standStart = Math.max(kneelInEnd + 0.2, this.kneelTotalDur - 0.28);

    if (elapsed < shockEnd) {
      const vib = Math.sin(elapsed * 85) * 0.04;
      rot(b.hips, -0.05, 0.06, vib * 0.5);
      rot(b.spine, -0.14, 0.04, vib);
      rot(b.chest, -0.10, 0.02, -vib);
      rot(b.neck, -0.12, 0, 0);
      rot(b.head, -0.22, vib * 1.4, 0);
      rot(b.legL, -0.20, 0, 0.14);
      rot(b.shinL, 0.24, 0, 0);
      rot(b.legR, 0.16, 0, -0.14);
      rot(b.shinR, 0.20, 0, 0);
      rot(b.armR, -2.62, 0.04, -0.08);
      rot(b.foreR, -0.14, 0, 0);
      if (b.weapon) rot(b.weapon, 1.24, 0, 0.04);
      rot(b.armL, -0.58, 0.16, 0.48);
      rot(b.foreL, -0.44, 0, 0);
      boss.a.root.updateMatrixWorld(true);
      return;
    }

    // 0.15..0.36s 倒下跪地 -> 0.36..1.72s 稳稳单膝跪地（戟杆拄地、低头喘息） -> 1.72..2.00s 撑戟站起
    const sDown = smooth((elapsed - shockEnd) / (kneelInEnd - shockEnd));
    const sUp = elapsed > standStart ? 1 - smooth((elapsed - standStart) / Math.max(0.05, this.kneelTotalDur - standStart)) : 1;
    const s = Math.min(sDown, sUp);
    const br = Math.sin(elapsed * 3.8);

    // 1) 单膝跪地腿部（左膝着地、右脚踏前支撑，参照 prologue.ts 石雷跪姿，纯 FK 零穿模）
    mov(b.hips, 0, (-0.36 + 0.010 * br) * s, 0.03 * s);
    rot(b.legL, 0.22 * s, 0, 0.06 * s);
    rot(b.shinL, 1.50 * s, 0, 0);
    rot(b.footL, 0.44 * s, 0, 0);
    rot(b.legR, -1.16 * s, 0, -0.08 * s);
    rot(b.shinR, 1.38 * s, 0, 0);
    rot(b.footR, -0.22 * s, 0, 0);

    // 2) 俯身低头（明显塌肩低头，绝非只是受击抖一下）
    const shockMix = 1 - sDown;
    rot(b.spine, (0.34 + 0.035 * br) * s - 0.14 * shockMix, -0.06 * s, 0);
    rot(b.chest, (0.20 - 0.025 * br) * s - 0.10 * shockMix, 0.04 * s, 0);
    rot(b.neck, 0.18 * s - 0.12 * shockMix, 0, 0);
    rot(b.head, (0.42 + 0.045 * br) * s - 0.22 * shockMix, 0.06 * Math.sin(elapsed * 1.4) * s, 0);

    // 3) 右手持戟杆竖直拄地支撑身体（手腕+戟杆累计 X 旋角约 -1.48 rad，微向外倾便于俯视清晰辨认戟杆拄地！）
    rot(b.armR, -0.74 * s - 2.62 * shockMix, 0.16 * s, -0.24 * s);
    rot(b.foreR, -0.28 * s - 0.14 * shockMix, 0, 0);
    if (b.weapon) {
      rot(b.weapon, -1.04 * s + 1.24 * shockMix, 0, -0.14 * s);
    }

    // 4) 左手撑向身侧/膝旁
    rot(b.armL, -0.48 * s - 0.58 * shockMix, -0.18 * s, 0.22 * s + 0.48 * shockMix);
    rot(b.foreL, -0.44 * s - 0.44 * shockMix, 0, 0);
    boss.a.root.updateMatrixWorld(true);
  }

  /** 主角藏锋松手（破势）尝试接住「天公降雷」：窗口内且距离石雷 <= 7m -> 天雷劈到石雷铜头戟上（零停顿零闪白零提示）。 */
  tryCatchSkyCall(heroPos: THREE.Vector3): THREE.Vector3 | null {
    if (!this.isSkyCallInWindow()) return null;
    const boss = this.cb.getBoss();
    if (!boss || boss.st === 'dead') return null;
    const dist = Math.hypot(heroPos.x - boss.pos.x, heroPos.z - boss.pos.z);
    if (dist > TUNE.templeSkyCatchRange) return null;

    const warnX = this.skyCall.warnPos.x, warnZ = this.skyCall.warnPos.z;
    this.cancelSkyCall();
    this.skyCallCd = TUNE.templeSkyCallCd;

    this.kneelTotalDur = TUNE.templeSkyKneelDur;
    this.kneelT = TUNE.templeSkyKneelDur;
    // 立刻将石雷摆到高举铜头戟受雷姿，拿到精确的世界戟尖坐标
    this.applyBossPostUpdate(boss, 0.001);
    const anc = this.getBossHalberdAnchors(boss);
    const bx = boss.pos.x, bz = boss.pos.z;

    // 1) 启动 28b 专属高潮粗雷 + 全场真实电光照亮 + 轮廓冷白辉光 + 爬行电弧（0.38s 粗雷 3 次回闪 + 1.45s 残留电弧）
    if (this.climaxFx.savedExp == null) this.climaxFx.savedExp = GRADE.exposure;
    this.climaxFx.active = true;
    this.climaxFx.age = 0;
    this.climaxFx.boss = boss;
    this.climaxFx.seed = (this.climaxFx.seed + 7919) >>> 0;
    this.climaxFx.rumble1Done = false;
    this.climaxFx.rumble2Done = false;
    this.climaxFx.suppressIaiFlashT = 0.55;
    this.climaxFx.flashEnv = 1.0;

    // 2) 补一套地面电弧与火星爆发（不用 screenFlash 避免白屏，音效由下面最重落雷+长闷雷直接驱动）
    this.lightning.strike({
      from: V3(anc.tip.x - 1.1, anc.tip.y + 19.0, anc.tip.z - 6.0),
      to: anc.tip.clone(),
      groundArcFrom: V3(bx, 0.12, bz),
      thickness: 0.36,
      branches: 4,
      restrikes: 3,
      screenFlash: false,
      sound: false,
      shakeAmt: 0.52,
      groundArcs: true,
      groundArcCount: 6,
      groundArcReach: 5.2,
      conduct: false,
      lightIntensity: 48.0,
    });
    fxSparks(anc.tip, 0xffffff, 48, 10.5, { life: 0.62 });
    fxSparks(anc.chest, 0xd8f0ff, 34, 8.2, { life: 0.54 });
    fxRing(V3(bx, 0.14, bz), 0xeaf6ff, 4.8, { life: 0.58, width: 0.36, fill: 0.12 } as never);
    this.emitSoundRing(bx, 0.28, bz, { r0: 1.2, r1: 11.2, life: 0.82, width: 0.052, col: 0xffffff, haloCol: 0x8cbaff, intensity: 1.68 });
    // 云闪保持克制浅灰（绝不把云照成大白片），亮度主角是下面的全场真实光照与粗雷！
    this.cb.onVolCloudFlash?.(bx, 18.0, bz - 4.0, 1.35, 36.0, 0.38);
    this.pulseAreaFlash(bx, 7.2, bz + 1.5, 64.0);

    // 3) 整场最重一档落雷 + 即将滚过去的长闷雷（spThunderNear 顶档近雷 + spArcZap + boom，0.28s 接 spThunderFar 长闷雷）
    cue('spThunderNear', 1.0, 0);
    cue('spArcZap', 1.0, 0);
    cue('boom', 1.0);
    cue('guardBreak', 0.95);
    cue('parry', 0.90);
    shake(0.54 * TUNE.shake);

    this.recordExternalBolt([warnX, warnZ], [+anc.tip.x.toFixed(2), +anc.tip.y.toFixed(2), +anc.tip.z.toFixed(2)], 'boss_halberd', true);
    const dmg = Math.round(boss.maxHp * TUNE.templeSkyCatchPct);
    this.cb.onSkyCallCatch?.(boss, dmg, TUNE.templeSkyKneelDur);
    // 立刻刷新一帧粗雷几何，确保触发当帧截图就可见最亮高潮！
    this.updateClimaxFx(0.001);
    return boss.pos.clone();
  }

  /** 三阶段石雷特招与跪地硬直帧推进（挂在 enemy.ts stepFoe 的 templeBossSpecialTick）。 */
  stepBossSpecial(boss: Foe, dt: number): boolean {
    if (boss.st === 'dead') {
      if (this.skyCall.active) this.cancelSkyCall();
      this.kneelT = 0;
      boss.a.body.position.y = 0;
      boss.a.body.rotation.x = 0;
      return false;
    }

    // 1) 接雷反劈后的 2 秒单膝跪地破防硬直（可被普通平砍/藏锋正常输出；真正单膝跪地姿态由 applyBossPostUpdate 驱动）
    if (this.kneelT > 0) {
      this.kneelT = Math.max(0, this.kneelT - dt);
      boss.vel.multiplyScalar(Math.exp(-dt * 12));
      boss.brokenT = Math.max(boss.brokenT, this.kneelT);
      boss.st = 'stagger';
      boss.t = 0;
      boss.dur = Math.max(0.1, this.kneelT);
      if (Math.random() < dt * 18) {
        fxSparks(V3(boss.pos.x + (Math.random() - 0.5) * 0.9, 0.9 + Math.random() * 0.9, boss.pos.z), 0xc8e4ff, 3, 3.6, { life: 0.22 });
      }
      if (this.kneelT <= 0) {
        resetPose(boss.a.bones);
        boss.a.body.position.set(0, 0, 0);
        boss.a.body.rotation.set(0, 0, 0);
        boss.st = 'move';
        boss.cd = 0.55;
      }
      return true;
    }

    // 2) 正在释放「天公降雷」
    if (this.skyCall.active) {
      const gap = TUNE.templeSkyStampGap;
      const t3 = 2 * gap;
      const totalDur = t3 + TUNE.templeSkyWinEnd;
      const hp = this.cb.getHeroPos();
      const yawTo = Math.atan2(hp.x - boss.pos.x, hp.z - boss.pos.z);
      let dy = yawTo - boss.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      boss.yaw += dy * Math.min(1, dt * 8);
      boss.vel.multiplyScalar(Math.exp(-dt * 12));

      // 顿地三下：0.00s / 0.55s / 1.10s（每下发出一圈清晰声纹与沉闷顿地声）
      while (this.skyCall.stampsDone < 3 && this.skyCall.t >= this.skyCall.stampsDone * gap) {
        const idx = this.skyCall.stampsDone;
        this.skyCall.stampsDone++;
        const bx = boss.pos.x, bz = boss.pos.z;
        if (idx < 2) {
          boss.a.play(new Action('hjSlam', 0.44, 0.36));
          cue('foeHeavy', 0.92 + idx * 0.04);
          cue('boom', 0.45 + idx * 0.12);
          this.emitSoundRing(bx, 0.26, bz, {
            r0: 0.9, r1: 6.8 + idx * 1.4, life: 0.72, width: 0.036,
            col: 0xffe6a0, haloCol: 0x7ea6ff, intensity: 1.25 + idx * 0.12,
          });
          fxSparks(V3(bx, 0.22, bz), 0xffe498, 14, 5.2, { life: 0.34 });
          shake(0.18 * TUNE.shake);
        } else {
          // 第三下顿地后高举铜头戟向天引雷，预警圈锁定！
          boss.a.play(new Action('hjThunder', 1.25, 0.32));
          cue('foeHeavy', 1.0);
          cue('thunder', 0.68);
          this.emitSoundRing(bx, 0.28, bz, {
            r0: 1.1, r1: 9.4, life: 0.84, width: 0.044,
            col: 0xe8f4ff, haloCol: 0x7ea6ff, intensity: 1.48,
          });
          fxSparks(V3(bx, 3.15, bz), 0xffe8a0, 26, 7.0, { life: 0.45 });
          shake(0.28 * TUNE.shake);
        }
      }

      // 前两拍预警圈柔和跟人，第三拍锁定落点让玩家可冲刺躲开或破势接雷
      if (this.skyCall.stampsDone < 3) {
        this.skyCall.warnPos.x += (hp.x - this.skyCall.warnPos.x) * Math.min(1, dt * 4.5);
        this.skyCall.warnPos.z += (hp.z - this.skyCall.warnPos.z) * Math.min(1, dt * 4.5);
      }
      if (this.skyCall.tele) {
        const p = Math.min(1, this.skyCall.t / Math.max(0.1, totalDur));
        const left = Math.max(0, totalDur - this.skyCall.t);
        this.skyCall.tele.set(this.skyCall.warnPos.x, this.skyCall.warnPos.z, 0, p, left);
        this.skyCall.tele.update(dt);
      }

      // 半拍窗口内：铜头戟尖噼啪吸电，提示天雷即将劈落
      if (this.isSkyCallInWindow()) {
        this.skyCall.sparkT -= dt;
        if (this.skyCall.sparkT <= 0) {
          this.skyCall.sparkT = 0.08;
          const tip = V3(boss.pos.x, 3.25, boss.pos.z);
          fxSparks(tip, 0xffffff, 8, 5.2, { life: 0.22 });
          this.lightning.arcBetween(V3(boss.pos.x + (Math.random() - 0.5) * 1.6, 5.4, boss.pos.z), tip, { thick: 0.06, life: 0.14 });
        }
      }

      this.skyCall.t += dt;
      if (this.skyCall.t >= totalDur) {
        // 没按 / 没接住：巨雷直劈 3.2m 预警圈（1.5 倍单雷伤害，可冲刺闪避）
        const wp = this.skyCall.warnPos.clone();
        this.cancelSkyCall();
        const top = V3(wp.x + (Math.random() - 0.5) * 1.4, 28.0, wp.z - 0.6);
        this.lightning.strike({
          from: top,
          to: V3(wp.x, 0.12, wp.z),
          thickness: 0.28,
          branches: 4,
          restrikes: 2,
          screenFlash: false,
          sound: true,
          soundVol: 1.0,
          shakeAmt: 0.38,
          groundArcs: true,
          groundArcCount: 4,
          groundArcReach: 4.2,
          conduct: false,
          lightIntensity: 26.0,
        });
        this.cb.onVolCloudFlash?.(wp.x, 16.0, wp.z - 4.0, 1.30, 30.0, 0.34);
        this.pulseAreaFlash(wp.x, 4.2, wp.z, 26.0);
        this.recordExternalBolt([wp.x, wp.z], [wp.x, 0.1, wp.z], 'sky_ground', false);
        const dmg = Math.round(14 * TUNE.enemyDmg * TUNE.templeSkyMissMul);
        this.cb.onSkyCallMiss?.(wp, TUNE.templeSkyWarnR, dmg);
        boss.st = 'recover';
        boss.t = 0;
        boss.dur = 0.55;
        boss.cd = 0.8;
        this.skyCallCd = TUNE.templeSkyCallCd;
      }
      return true;
    }

    // 3) 仅三阶段且无护盾时：每隔 ~11 秒穿插一次「天公降雷」（或响应 __dh.templeCall 强制标记）
    const phase = this.cb.getPhase();
    if (boss.mem.skyCallForce) {
      boss.mem.skyCallForce = 0;
      return this.triggerSkyCall(boss);
    }
    if (phase === 'p2' && boss.phase >= 3 && !(boss.mem.barrier > 0)) {
      this.skyCallCd -= dt;
      if (this.skyCallCd <= 0 && boss.st === 'move' && !boss.attacking) {
        return this.triggerSkyCall(boss);
      }
    }
    return false;
  }
  setQueCooldown(qid: 'que_w' | 'que_e', sec = TUNE.templeCopperCd) {
    this.queCds[qid] = Math.max(this.queCds[qid], sec);
  }

  getQueCooldown(qid: 'que_w' | 'que_e'): number {
    return this.queCds[qid];
  }

  getQuePos(qid: 'que_w' | 'que_e'): [number, number, number] {
    return this.quePositions[qid];
  }

  setQuePos(qid: 'que_w' | 'que_e', pos: [number, number, number]) {
    this.quePositions[qid] = pos;
  }

  setRainIntensity(v: number) {
    this.rainIntensity = Math.max(0, Math.min(1, v));
  }

  getP1StormProgress(): number {
    return this.p1StormProgress;
  }

  /** 返回所有铜器位置、冷却，以及最近 10 道雷的原本落点 → 实际劈中谁（供 __dh.templeRule()）。 */
  getRuleSnapshot(): TempleRuleSnapshot {
    const phase = this.cb.getPhase();
    const coppers: CopperEntrySnapshot[] = [];
    coppers.push({
      id: 'bell',
      kind: 'bell',
      pos: [TEMPLE_BELL_POS[0], TEMPLE_BELL_TOP_Y, TEMPLE_BELL_POS[1]],
      cd: +Math.max(0, this.bellCd).toFixed(2),
      active: phase === 'p1' && this.bellGroup.visible,
    });
    for (const f of this.cb.getFoes()) {
      if (f.kind !== 'totem_flag' || f.st === 'dead') continue;
      coppers.push({
        id: `flag_${f.uid}`,
        kind: 'flag',
        pos: [+f.pos.x.toFixed(2), 3.1, +f.pos.z.toFixed(2)],
        cd: 0,
        active: true,
      });
    }
    for (const qid of ['que_w', 'que_e'] as const) {
      const qp = this.quePositions[qid];
      coppers.push({
        id: qid,
        kind: 'que',
        pos: [qp[0], qp[1], qp[2]],
        cd: +Math.max(0, this.queCds[qid]).toFixed(2),
        active: phase === 'p2',
      });
    }
    return {
      copperRange: TUNE.templeCopperRange,
      copperCd: TUNE.templeCopperCd,
      coppers,
      recentBolts: this.recentBolts.slice(),
      skyCall: {
        active: this.skyCall.active,
        t: +this.skyCall.t.toFixed(2),
        stampsDone: this.skyCall.stampsDone,
        inWindow: this.isSkyCallInWindow(),
        cd: +Math.max(0, this.skyCallCd).toFixed(2),
        kneelT: +Math.max(0, this.kneelT).toFixed(2),
        winStart: TUNE.templeSkyWinStart,
        winEnd: TUNE.templeSkyWinEnd,
        catchRange: TUNE.templeSkyCatchRange,
      },
    };
  }

  /** 设置阙柱冷却（用于二阶段随机自劈时同步 5 秒冷却）。 */

  /** 重置铜器冷却（供 __dh.templeJump 切段时清理）。 */
  resetCooldowns() {
    this.bellCd = 0;
    this.queCds.que_w = 0;
    this.queCds.que_e = 0;
    this.queAutoPending = null;
    this.queAutoTimer = this.rollQueAutoTimer();
    this.cancelSkyCall();
    this.kneelT = 0;
    this.clearClimaxFx();
    this.skyCallCd = 4.5;
  }

  private clearClimaxFx() {
    if (this.climaxFx.savedExp != null) {
      GRADE.exposure = this.climaxFx.savedExp;
      this.climaxFx.savedExp = null;
    }
    this.climaxFx.active = false;
    this.climaxFx.age = 0;
    this.climaxFx.boss = null;
    this.climaxFx.flashEnv = 0;
    this.climaxFx.suppressIaiFlashT = 0;
    this.climaxDirLight.intensity = 0;
    this.climaxTipGlow.visible = false;
    this.climaxBodyCorona.visible = false;
    this.climaxHalo.reset();
    this.climaxHalo.commit();
    this.climaxCore.reset();
    this.climaxCore.commit();
    setStormRim(0, 0x8cc8ff);
  }

  /** 28b: 逐帧更新三阶段接雷高潮（0.38s 超粗主雷+3次回闪+全场真实照明+冷白轮廓光，后续 1.45s 身上细电弧爬行+长闷雷）。 */
  private updateClimaxFx(dt: number) {
    const fx = this.climaxFx;
    if (fx.suppressIaiFlashT > 0) fx.suppressIaiFlashT = Math.max(0, fx.suppressIaiFlashT - dt);
    if (!fx.active) return;

    fx.age += dt;
    const t = fx.age;
    // 长闷雷延迟滚过去
    if (!fx.rumble1Done && t >= 0.26) {
      fx.rumble1Done = true;
      cue('spThunderFar', 1.0, 0);
    }
    if (!fx.rumble2Done && t >= 0.68) {
      fx.rumble2Done = true;
      cue('spThunderMid', 0.68, 1);
    }

    if (t >= fx.crawlDur || !fx.boss || fx.boss.st === 'dead') {
      this.clearClimaxFx();
      return;
    }

    const boss = fx.boss;
    const anc = this.getBossHalberdAnchors(boss);
    this.climaxHalo.reset();
    this.climaxCore.reset();

    // 1) 主粗雷 + 3 次回闪（0.00..0.38s，每帧稳定可见、粗度 > 正常雷 2.5 倍！）
    let env = 0;
    let strikeIdx = 0;
    if (t < fx.boltDur) {
      if (t < 0.09) { env = 1.0; strikeIdx = 0; }
      else if (t < 0.13) { env = 0.48; strikeIdx = 0; }
      else if (t < 0.21) { env = 0.92; strikeIdx = 1; }
      else if (t < 0.25) { env = 0.40; strikeIdx = 1; }
      else if (t < 0.32) { env = 0.78; strikeIdx = 2; }
      else { env = 0.56 * Math.max(0, 1 - (t - 0.32) / (fx.boltDur - 0.32)); strikeIdx = 3; }
    }
    fx.flashEnv = env;

    // 2) 全场真实电光照亮（0.00..0.36s：方向光 + 强点光 + 克制曝光提亮 + 轮廓电光，亮而不发白、粗雷更锐利！）
    if (env > 0.01) {
      this.climaxDirLight.intensity = 2.45 * env;
      this.lightningFlashLight.position.set(boss.pos.x, 8.2, boss.pos.z + 2.2);
      this.lightningFlashLight.intensity = Math.max(this.lightningFlashLight.intensity, 46.0 * env);
      this.flashDecay = Math.max(this.flashDecay, env);
      if (fx.savedExp != null) {
        GRADE.exposure = fx.savedExp * (1.0 + 0.36 * env);
      }
      setStormRim(0.95 * env, 0xd8f0ff);
      boss.a.tint(0xf0f8ff, Math.min(1, env * 0.95));
    } else {
      this.climaxDirLight.intensity = 0;
      if (fx.savedExp != null) {
        GRADE.exposure = fx.savedExp;
        fx.savedExp = null;
      }
      const rem = Math.max(0, 1 - (t - fx.boltDur) / 0.35);
      setStormRim(rem * 0.35, 0x9ecaff);
    }

    const tierScale = (tier: number) =>
      tier === 0 ? 1.15 : tier === 1 ? 0.85 : tier === 2 ? 0.62 : tier === 3 ? 0.38 : 0.22;

    if (env > 0.02) {
      const seed = fx.seed + strikeIdx * 131;
      // 顶部直贯画面上沿 -> 铜头戟尖（超粗主雷，略带斜角使折线轮廓极其锐利，比平常雷粗两倍以上！）
      const skyTop = V3(anc.tip.x - 2.4 + (strikeIdx % 2 ? 0.65 : -0.45), anc.tip.y + 19.5, anc.tip.z - 6.8);
      const midPt = V3(anc.tip.x - 0.75 + (strikeIdx % 2 ? 0.3 : -0.2), anc.tip.y + 7.2, anc.tip.z - 2.1);
      const mainSegs = [
        ...buildJaggedBoltSegs(skyTop, midPt, seed, 3),
        ...buildJaggedBoltSegs(midPt, anc.tip, seed + 53, 5),
      ];
      const wMul = 0.74 + 0.26 * env;
      for (const s of mainSegs) {
        const tw = tierScale(s.tier);
        const cw = 0.20 * tw * wMul;
        const hw = cw * 3.7;
        this.climaxHalo.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, hw, hw * 0.88, 0x6caaff, 0.88 * env);
        this.climaxCore.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, cw, cw * 0.88, 0xffffff, 2.35 * env);
      }

      // 辅助分叉雷从上方斜劈入戟尖（对齐 定调_破庙_D_引雷.json）
      const forkTop = V3(anc.tip.x + 2.9, anc.tip.y + 17.0, anc.tip.z - 5.6);
      const forkSegs = buildJaggedBoltSegs(forkTop, anc.tip, seed + 271, 2);
      for (const s of forkSegs) {
        const cw = 0.10 * tierScale(s.tier) * wMul;
        this.climaxHalo.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, cw * 3.6, cw * 3.2, 0x6aa6ff, 0.74 * env);
        this.climaxCore.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, cw, cw * 0.85, 0xf4faff, 1.85 * env);
      }

      // 顺着戟杆劈进石雷全身（tip -> socket -> hand -> chest -> feet）
      const shaftPts = [anc.tip, anc.socket, anc.hand, anc.chest, anc.feet];
      for (let i = 0; i < shaftPts.length - 1; i++) {
        const segs = buildJaggedBoltSegs(shaftPts[i], shaftPts[i + 1], seed + 409 + i * 37, i < 2 ? 2 : 1);
        for (const s of segs) {
          const cw = 0.14 * tierScale(s.tier) * wMul;
          this.climaxHalo.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, cw * 3.8, cw * 3.4, 0x7cb8ff, 0.86 * env);
          this.climaxCore.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, cw, cw * 0.88, 0xffffff, 2.20 * env);
        }
      }

      // 戟尖爆闪光球 + 石雷整身冷白轮廓光晕（吃掉他轮廓一圈）
      this.climaxTipGlow.visible = true;
      this.climaxTipGlow.position.copy(anc.tip);
      this.climaxTipGlow.scale.setScalar(2.65 * (0.75 + 0.30 * env));
      (this.climaxTipGlow.material as THREE.SpriteMaterial).opacity = Math.min(1, 0.90 * env);

      this.climaxBodyCorona.visible = true;
      this.climaxBodyCorona.position.set(anc.chest.x, anc.chest.y + 0.18, anc.chest.z);
      this.climaxBodyCorona.scale.setScalar(3.9 * (0.78 + 0.25 * env));
      (this.climaxBodyCorona.material as THREE.SpriteMaterial).opacity = Math.min(1, 0.82 * env);
    } else {
      this.climaxTipGlow.visible = false;
      const coronaFade = Math.max(0, 1 - (t - fx.boltDur) / 0.22);
      this.climaxBodyCorona.visible = coronaFade > 0.02;
      if (this.climaxBodyCorona.visible) {
        this.climaxBodyCorona.position.set(anc.chest.x, anc.chest.y + 0.12, anc.chest.z);
        this.climaxBodyCorona.scale.setScalar(3.2 * coronaFade);
        (this.climaxBodyCorona.material as THREE.SpriteMaterial).opacity = 0.45 * coronaFade;
      }
    }

    // 3) 身上爬行的细电弧（0..1.45s 始终沿肩、胸、头、戟杆跳动！）
    const crawlFade = t < fx.boltDur ? 1.0 : Math.max(0, 1 - (t - fx.boltDur) / (fx.crawlDur - fx.boltDur));
    if (crawlFade > 0.04) {
      const stepFrame = Math.floor(t * 24);
      const rng = makeRng(fx.seed + stepFrame * 97);
      const arcCount = t < fx.boltDur ? 6 : 4;
      const cx = anc.chest.x, cy = anc.chest.y, cz = anc.chest.z;
      for (let k = 0; k < arcCount; k++) {
        const a0 = rng() * Math.PI * 2;
        const a1 = a0 + 0.8 + rng() * 1.4;
        const r0 = 0.42 + rng() * 0.38;
        const r1 = 0.38 + rng() * 0.42;
        const p0 = k === 0
          ? anc.head.clone().add(V3((rng() - 0.5) * 0.5, 0.15, (rng() - 0.5) * 0.5))
          : V3(cx + Math.cos(a0) * r0, Math.max(0.15, cy - 0.55 + rng() * 1.25), cz + Math.sin(a0) * r0);
        const p1 = k === 1
          ? anc.socket.clone()
          : V3(cx + Math.cos(a1) * r1, Math.max(0.12, cy - 0.65 + rng() * 1.15), cz + Math.sin(a1) * r1);
        const segs = buildJaggedBoltSegs(p0, p1, fx.seed + stepFrame * 41 + k * 29, 0);
        const w = (t < fx.boltDur ? 0.068 : 0.042) * (0.55 + 0.45 * crawlFade);
        for (const s of segs) {
          this.climaxHalo.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, w * 4.2, w * 3.6, 0x8cc2ff, 0.72 * crawlFade);
          this.climaxCore.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, w, w * 0.85, 0xffffff, 1.55 * crawlFade);
        }
      }
    }

    this.climaxHalo.commit();
    this.climaxCore.commit();
  }

  setBellVisible(vis: boolean) {
    this.bellGroup.visible = vis;
    if (!vis) this.bellLight.intensity = 0;
  }

  /** 28c: 同步共享庭院物件（钟亭、双汉阙、石灯）的抬升/降落高度与风暴暖光强度。 */
  setCourtyardPropsY(y: number) {
    this.courtyardPropsGroup.position.y = y;
  }

  setLanternIntensity(scale: number) {
    if (this.lanternLights[0]) this.lanternLights[0].intensity = 1.85 * scale;
    if (this.lanternLights[1]) this.lanternLights[1].intensity = 1.55 * scale;
  }

  /** 28l: 转阶段演出期间彻底隐藏并清空所有玩法圈（铜钟声纹圈、阙柱收缩电圈、天公降雷预警圈、接雷光晕与冻结的战斗雨丝）。 */
  clearGameplayMarkersForShift() {
    this.soundRings.length = 0;
    this.ringHalo.reset();
    this.ringHalo.commit();
    this.ringCore.reset();
    this.ringCore.commit();
    this.ringHalo.mesh.visible = false;
    this.ringCore.mesh.visible = false;
    this.rainBatch.reset();
    this.rainBatch.commit();
    this.rainBatch.mesh.visible = false;
    this.skyCall.tele?.dispose();
    this.skyCall.tele = null;
    this.skyCall.active = false;
    this.queAutoPending = null;
    this.climaxFx.active = false;
    this.climaxHalo.reset();
    this.climaxHalo.commit();
    this.climaxCore.reset();
    this.climaxCore.commit();
    this.climaxTipGlow.visible = false;
    this.climaxBodyCorona.visible = false;
  }

  /** 28l: 转阶段结束交还战斗后恢复玩法声纹圈与战斗雨丝批次的可见性。 */
  restoreGameplayMarkersAfterShift() {
    this.ringHalo.mesh.visible = true;
    this.ringCore.mesh.visible = true;
    this.rainBatch.mesh.visible = true;
  }

  /** 28l: 统计当前仍有几个破庙玩法指示圈/预警可见（转阶段期间必须为 0）。 */
  visibleGameplayMarkerCount(): number {
    let n = 0;
    if (this.soundRings.length > 0 || (this.ringCore.mesh.visible && this.ringCore.mesh.geometry.drawRange.count > 0)) n++;
    if (this.skyCall.tele && this.skyCall.tele.g.visible) n++;
    if (this.climaxTipGlow.visible || this.climaxBodyCorona.visible) n++;
    return n;
  }

  /** 每帧更新：铜器冷却、钟摆与余音、声纹扩散圈、暴雨雨丝、人物可读性光。 */
  update(dt: number, inCombatView: boolean) {
    this.clockT += dt;
    if (this.bellCd > 0) this.bellCd = Math.max(0, this.bellCd - dt);
    if (this.queCds.que_w > 0) this.queCds.que_w = Math.max(0, this.queCds.que_w - dt);
    if (this.queCds.que_e > 0) this.queCds.que_e = Math.max(0, this.queCds.que_e - dt);

    // 铜钟摇晃与余音微光
    if (this.bellSwayAmp > 0.002) {
      this.bellSwayT += dt;
      this.bellSwayAmp *= Math.exp(-dt * 2.1);
      this.bellPivot.rotation.z = Math.sin(this.bellSwayT * 10.5) * this.bellSwayAmp;
      this.bellPivot.rotation.x = Math.cos(this.bellSwayT * 7.8) * this.bellSwayAmp * 0.35;
    } else {
      this.bellPivot.rotation.set(0, 0, 0);
    }
    if (this.bellLight.intensity > 0.05) {
      this.bellLight.intensity *= Math.exp(-dt * 5.2);
    } else if (this.bellCd > 0 && this.bellGroup.visible) {
      // 余音未散微弱冷蓝指示（冷却中不再引雷）
      this.bellLight.intensity = 0.75 + 0.35 * Math.sin(this.clockT * 8.0);
    } else {
      this.bellLight.intensity = 0;
    }

    // 雷劈瞬时全场冷电光衰减
    if (this.flashDecay > 0) {
      this.flashDecay = Math.max(0, this.flashDecay - dt * 4.5);
      this.lightningFlashLight.intensity *= Math.exp(-dt * 7.5);
      if (this.flashDecay <= 0) this.lightningFlashLight.intensity = 0;
    }

    // 一阶段血量 100% -> 66% 驱动天色从暖黄昏一点点压暗到墨黑暴雨夜，雨势同步越下越大
    const phase = this.cb.getPhase();
    const boss = this.cb.getBoss();
    if (phase === 'p1') {
      const hpFrac = boss && boss.maxHp > 0 ? boss.hp / boss.maxHp : 1;
      const targetProg = Math.max(0, Math.min(1, (1.0 - hpFrac) / 0.34));
      this.p1StormProgress += (targetProg - this.p1StormProgress) * Math.min(1, dt * 4.2);
      // 一阶段雨从初落零星细雨连续加重到倾盆暴雨
      this.rainIntensity = 0.06 + Math.pow(this.p1StormProgress, 1.15) * 0.84;
    } else if (phase === 'p2') {
      // 二阶段/三阶段崖顶大暴雨 + 阙柱 6~9 秒随机自劈
      this.rainIntensity = boss && boss.phase >= 3 ? 1.0 : 0.90;
      if (inCombatView && boss && boss.st !== 'dead') {
        if (this.queAutoPending) {
          this.queAutoPending.t += dt;
          this.queAutoPending.sparkT -= dt;
          const qp = this.quePositions[this.queAutoPending.id];
          if (this.queAutoPending.sparkT <= 0) {
            this.queAutoPending.sparkT = 0.14;
            fxSparks(V3(qp[0], qp[1], qp[2]), 0xffe49c, 5, 3.2, { life: 0.22 });
          }
          if (this.queAutoPending.t >= this.queAutoPending.dur) {
            const qid = this.queAutoPending.id;
            this.queAutoPending = null;
            this.queAutoTimer = this.rollQueAutoTimer();
            this.fireQueAutoStrike(qid);
          }
        } else {
          this.queAutoTimer -= dt;
          if (this.queAutoTimer <= 0) {
            const avail = (['que_w', 'que_e'] as const).filter(id => this.queCds[id] <= 0);
            if (avail.length > 0) {
              const pick = avail[Math.floor(Math.random() * avail.length)];
              const qp = this.quePositions[pick];
              this.queAutoPending = { id: pick, t: 0, dur: 0.72, sparkT: 0 };
              // 铜顶聚电 + 柱脚 1.8m 收缩电圈预兆（盲女凭雷声与柱脚电光避让）
              fxRing(V3(qp[0], 0.14, qp[2]), 0xc8e4ff, TUNE.templeQueArcR, { life: 0.72, width: 0.18, fill: 0.08 } as never);
              this.emitSoundRing(qp[0], 0.18, qp[2], { r0: TUNE.templeQueArcR, r1: 0.35, life: 0.72, width: 0.030, col: 0xe6f2ff, haloCol: 0x7aa4ff, intensity: 1.05 });
              fxSparks(V3(qp[0], qp[1], qp[2]), 0xffe49c, 10, 4.2, { life: 0.30 });
              cue('parry', 0.34);
            } else {
              this.queAutoTimer = 0.45;
            }
          }
        }
      } else {
        this.queAutoPending = null;
      }
    } else if (phase === 'descent') {
      this.queAutoPending = null;
      this.rainIntensity = Math.max(0, this.rainIntensity - dt * 1.5);
    }

    // 温和的人物光（俯视战斗时确保人物、预警圈、落点都清楚；一阶段黄昏轻补、暴雨夜渐强，非战斗或收尾下降时清除）
    if (inCombatView && (phase === 'p1' || phase === 'p2')) {
      const hp = this.cb.getHeroPos();
      const bp = boss?.pos ?? hp;
      const mx = (hp.x + bp.x) * 0.5;
      const mz = (hp.z + bp.z) * 0.5;
      const darkWeight = phase === 'p2' ? 0.78 : (0.10 + this.p1StormProgress * 0.68);
      this.combatActorLight.position.set(mx, 5.5, mz + 2.4);
      this.combatActorLight.color.setHex(
        phase === 'p1'
          ? (this.p1StormProgress < 0.35 ? 0xf2d0a8 : 0xcfc2ad)
          : 0xd6c4a8,
      );
      this.combatActorLight.intensity = phase === 'p1' ? (1.1 + this.p1StormProgress * 1.6) : 1.55;
      // 照藏刀阁三阶段做法：温和人物受光，暗雨夜下人、预警圈与落点清晰可读，黄昏下保留暖黄昏质感
      setActorCelOverride({
        tint: phase === 'p1' && this.p1StormProgress < 0.35 ? [0.84, 0.70, 0.56] : [0.58, 0.64, 0.76],
        dir: [0.30, 0.78, 0.54],
        shadow: phase === 'p1' && this.p1StormProgress < 0.35 ? [0.42, 0.34, 0.32] : [0.46, 0.52, 0.66],
        weight: darkWeight * 0.72,
      });
      this.celApplied = true;
    } else if (this.celApplied) {
      setActorCelOverride(null);
      this.combatActorLight.intensity = 0;
      this.celApplied = false;
    }

    this.updateClimaxFx(dt);
    this.updateSoundRings(dt);
    this.updateCombatRain(dt);
  }

  private updateSoundRings(dt: number) {
    this.ringHalo.reset();
    this.ringCore.reset();
    for (let i = this.soundRings.length - 1; i >= 0; i--) {
      const sr = this.soundRings[i];
      sr.age += dt;
      if (sr.age >= sr.life) {
        this.soundRings.splice(i, 1);
        continue;
      }
      const u = sr.age / sr.life;
      const ease = 1 - Math.pow(1 - u, 2.2);
      const r = sr.r0 + (sr.r1 - sr.r0) * ease;
      const fade = Math.sin(Math.min(1, u * 4.5) * Math.PI * 0.5) * Math.pow(1 - u, 1.35);
      const pow = sr.intensity * fade;
      if (pow <= 0.02) continue;
      const segN = Math.max(24, Math.min(44, Math.round(r * 6)));
      for (let k = 0; k < segN; k++) {
        const a0 = (k / segN) * Math.PI * 2;
        const a1 = ((k + 1) / segN) * Math.PI * 2;
        const x0 = sr.cx + Math.cos(a0) * r, z0 = sr.cz + Math.sin(a0) * r;
        const x1 = sr.cx + Math.cos(a1) * r, z1 = sr.cz + Math.sin(a1) * r;
        this.ringHalo.pushSeg(x0, sr.cy, z0, x1, sr.cy, z1, sr.width * 3.6, sr.width * 3.6, sr.haloCol, pow * 0.52);
        this.ringCore.pushSeg(x0, sr.cy, z0, x1, sr.cy, z1, sr.width, sr.width, sr.col, pow);
      }
    }
    this.ringHalo.commit();
    this.ringCore.commit();
  }

  private updateCombatRain(dt: number) {
    this.rainBatch.reset();
    if (this.rainIntensity <= 0.02) {
      this.rainBatch.commit();
      return;
    }
    const hp = this.cb.getHeroPos();
    const activeN = Math.round(this.rainDrops.length * this.rainIntensity);
    const slantX = -0.28;
    const slantZ = 0.06;
    const litPos = this.lightningFlashLight.intensity > 2.0 ? this.lightningFlashLight.position : null;
    const flashBoost = this.lightningFlashLight.intensity > 2.0 ? Math.min(1.0, this.lightningFlashLight.intensity / 18.0) : 0;
    const climaxRain = this.climaxFx.active ? this.climaxFx.flashEnv : 0;

    for (let i = 0; i < activeN; i++) {
      const d = this.rainDrops[i];
      d.ry -= d.spd * dt;
      d.rx += slantX * d.spd * dt * 0.32;
      if (d.ry < 0) {
        d.ry += 14.0;
        d.rx = ((d.rx + 16) % 32 + 32) % 32 - 16;
      }
      const wx = hp.x + d.rx;
      const wy = d.ry;
      const wz = hp.z + d.rz - 2.0;
      const dx = slantX * d.len;
      const dy = -d.len;
      const dz = slantZ * d.len;
      let col = 0x8eaad6;
      let pow = 0.42 + 0.25 * this.rainIntensity;
      if (climaxRain > 0.05) {
        col = 0xe8f4ff;
        pow += climaxRain * 1.15;
      } else if (litPos) {
        const dd = Math.hypot(wx - litPos.x, wz - litPos.z);
        const k = Math.max(0, 1 - dd / 18.0) * flashBoost;
        if (k > 0.15) {
          col = 0xdcecff;
          pow += k * 0.95;
        }
      }
      const clearHero = Math.min(1, 0.32 + (d.rx * d.rx + (d.rz - 2) ** 2) * 0.09);
      this.rainBatch.pushSeg(wx, wy, wz, wx + dx, wy + dy, wz + dz, d.w * 0.78, d.w * 0.38, col, pow * clearHero);
    }
    this.rainBatch.commit();
    void worldCamera;
  }

  /** 清理所有资源与临时人物光覆盖。 */
  dispose() {
    this.cancelSkyCall();
    this.clearClimaxFx();
    if (this.celApplied) {
      setActorCelOverride(null);
      this.celApplied = false;
    }
    unregisterPostDofLayer(this.climaxHalo.mesh);
    unregisterPostDofLayer(this.climaxCore.mesh);
    unregisterPostDofLayer(this.climaxTipGlow);
    unregisterPostDofLayer(this.climaxBodyCorona);
    unregisterPostDofLayer(this.ringHalo.mesh);
    unregisterPostDofLayer(this.ringCore.mesh);
    unregisterPostDofLayer(this.rainBatch.mesh);
    this.climaxHalo.dispose();
    this.climaxCore.dispose();
    (this.climaxTipGlow.material as THREE.Material).dispose();
    (this.climaxBodyCorona.material as THREE.Material).dispose();
    this.climaxGlowTex.dispose();
    this.ringHalo.dispose();
    this.ringCore.dispose();
    this.rainBatch.dispose();
    this.courtyardPropsGroup.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry?.dispose();
        const m = o.material;
        if (Array.isArray(m)) m.forEach(x => x.dispose());
        else m?.dispose();
      }
    });
    this.group.parent?.remove(this.group);
    void fxSmoke;
  }
}
