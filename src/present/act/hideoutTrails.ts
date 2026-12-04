// 断碑古窑无缝外拓 · 嵩山南麓山谷大地图（feat/chapter-crossroads）：
//   彻底摒弃同屏硬切多气候色块与发光传送门！严格遵循《不见刀》关卡实景水准与定稿设定图，
//   将断碑古窑向外自然拓宽为一整张统一暖暮色调的「嵩山南麓山谷」——有山、有河、有成片麦田、有竹林、有 11 条自然向外延伸的官道与渡口，
//   并在四周铺足 +22m 远景缓冲带（叠嶂远山、无尽梯级麦田、对岸翠竹河滩），任何走位镜头都绝不穿帮露地图边缘。
//   · 南门外 · 嵩南古驿岔口（老橡树 + 暖灯指路牌为枢纽，向西南/东/南自然分出 6 条去路）：
//       - s0 一·颍川麦田道：车辙黄土大车道穿成片梯级金色麦田（实装 wheatBed + 田埂 + 麦秸垛 + 旧木车）向西延伸；
//       - s1 二·洛阳古官道：磨损青石古官道穿过半塌青砖「残驿石阙」（旁置克制暖火铜盆）向西南延伸；
//       - s2 三·下邳竹溪渡：古窑东翼竹溪向南自然拓宽成青绿山河，架设跨河实木平桥 + 涉水石滩，北侧紧邻实木水碓水轮磨坊；
//       - s3 四·乌林江渡：河湾伸出松溪木渡口（木栈桥、缆桩、盘绳、暖黄挂灯）+ 河面停泊汉式木帆渡船，对岸连绵翠竹河滩；
//       - s4 五·许都青石官道：宽阔青石官道笔直南下经木构「送客长亭」，穿收割麦茬地延伸至南山远景；
//       - s_gauntlet 终·千里独行道：长亭东侧分出山石岭径经「孤刃古碑」通向远岭。
//   · 西翼缺口 · 嵩西竹林山谷（北线解封后穿西围栏隘口无缝步入，分出 5 条去路）：
//       - n0 北一·荒驿山道、n1 北二·药涧幽径（山涧小木桥 + 杜五炭号破袖石堆 + 石药臼）、
//         n2 北三·军寨运道（夯土枕木运兵道）、n3 北四·函谷山阶（登崖青石长阶 + 山崖围棋残局坪）、n_gauntlet 终·北道孤岭（孤松古碑）。
import * as THREE from 'three';
import { VoxWorld } from '../look/voxkit';
import { CELL } from '../bestiary/kit';
import { M, hash, mix as mixC, type W } from '../scenes/props';
import { applyMood, type Ctx, type Mood } from '../scenes/stage';
import { ambientTick, type Ambient } from '../scenes/cards';
import { GRADE } from '../look/post';
import { K, lantern, stoneCluster, brickAt, recolor } from './hideout_kit';
import { HV, smoke } from '../asm/hanmo/hj_village_kit';
import { HC, STUBBLE, cropOf, wheatBed, rick, stook, thatch, sack, wheelV, frame, ring } from '../asm/hanmo/hj_field_kit';
import { oak, pine, plot, tone, type Mass } from '../scenes/flora';
import { grove } from '../asm/ninja/wilds_kit';
import { cue, type Cue } from '../../audio/cues';
import { audio } from '../../audio/audio';
import type { RouteId } from './regionDef';
import type { ChapterState, RunMode } from './chapters';
import type { HideoutSolid } from './hideout';

const C = (m: number) => M(m);

export interface TrailRect { x0: number; x1: number; z0: number; z1: number }

export interface HideoutTrail {
  id: string;
  route: RouteId;
  region: number;
  mode: RunMode;
  dir: 'w' | 'e' | 's' | 'n';
  /** Roadside stone milepost & lantern position (metres) */
  signPos: [number, number];
  /** Physical environmental roadblock center when locked (metres) */
  blockPos: [number, number];
  blockHalf: [number, number];
  /** Walkable road segment belonging to this trail (used for proximity plaque & subtle local ambient) */
  corridor: TrailRect;
  /** Trail-end trigger box: walking here when unlocked departs straight into this chapter! */
  trigger: TrailRect;
  departYaw: number;
  title: string;
  boss: string;
  sub: string;
  lockHint: string;
  gateColor: number;
  accentHex: string;
  /** Subtle cohesive valley tint (NEVER wrenches sky/ground into clashing biome swatches!) */
  mistBoost: number;
  warmShift: number;
  localParticles: Ambient[];
  weatherSound: 'none' | 'rain' | 'storm';
  soundMotif: { cue: Cue; vol: number; minGap: number; maxGap: number };
}

// ------------------------------------------------------------------ 11 Natural Branching Roads (6 South + 5 North)
export const SOUTH_FORK_HUB = { x0: -4.2, x1: 5.0, z0: 11.4, z1: 26.6 };
export const NORTH_FORK_HUB = { x0: -22.4, x1: -15.2, z0: -5.6, z1: 8.6 };

export const HIDEOUT_TRAILS: readonly HideoutTrail[] = [
  // ---- SOUTH VALLEY ROADS (walk seamlessly out of Hideout South Gate z = 10.6 into 嵩南古驿岔口) ----
  {
    id: 's0', route: 'south', region: 0, mode: 'chapter', dir: 'w',
    signPos: [-10.8, 13.5],
    blockPos: [-7.2, 15.8], blockHalf: [0.9, 1.85],
    corridor: { x0: -22.4, x1: -4.2, z0: 14.0, z1: 17.6 },
    trigger: { x0: -23.4, x1: -19.8, z0: 13.8, z1: 17.8 },
    departYaw: -Math.PI * 0.5,
    title: '一 · 颍川残村', boss: '雷公渠帅 · 石雷', sub: '焦土雷雨 · 麦田破庙',
    lockHint: '此路已通', gateColor: 0xf4c468, accentHex: '#f0b850',
    mistBoost: 0.0, warmShift: 0.04,
    localParticles: [
      { kind: 'leaves', color: 0xd0a852, rate: 2.6, area: { x0: -22.0, z0: 13.0, x1: -5.5, z1: 18.2 } },
      { kind: 'dust', color: 0xd8c292, rate: 3.4, area: { x0: -22.0, z0: 13.0, x1: -5.5, z1: 18.2 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'whoosh', vol: 0.12, minGap: 7.5, maxGap: 12.5 },
  },
  {
    id: 's1', route: 'south', region: 1, mode: 'chapter', dir: 'w',
    signPos: [-14.2, 22.4],
    blockPos: [-7.4, 24.6], blockHalf: [0.95, 1.85],
    corridor: { x0: -22.4, x1: -4.3, z0: 22.8, z1: 26.4 },
    trigger: { x0: -23.4, x1: -19.8, z0: 22.6, z1: 26.6 },
    departYaw: -Math.PI * 0.5,
    title: '二 · 洛阳余烬', boss: '飞熊铁屠 · 阎虎', sub: '焦柱生烟 · 烈火铸钱',
    lockHint: '先斩石雷 · 开洛阳道', gateColor: 0xf0a054, accentHex: '#ee9a50',
    mistBoost: 0.01, warmShift: 0.06,
    localParticles: [
      { kind: 'embers', color: 0xff8a38, rate: 2.2, area: { x0: -13.5, z0: 21.6, x1: -8.8, z1: 25.5 }, y: [0.3, 2.2] },
      { kind: 'dust', color: 0xc8b294, rate: 2.8, area: { x0: -22.0, z0: 22.2, x1: -6.0, z1: 26.8 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'fire', vol: 0.14, minGap: 6.8, maxGap: 11.5 },
  },
  {
    id: 's2', route: 'south', region: 2, mode: 'chapter', dir: 'e',
    signPos: [10.4, 13.5],
    blockPos: [8.0, 15.8], blockHalf: [0.95, 1.85],
    corridor: { x0: 5.0, x1: 23.2, z0: 14.0, z1: 17.6 },
    trigger: { x0: 20.6, x1: 24.0, z0: 13.8, z1: 17.8 },
    departYaw: Math.PI * 0.5,
    title: '三 · 下邳寒沼', boss: '泣血医官 · 封寒', sub: '泗水灌城 · 冬雾浸骨',
    lockHint: '先斩阎虎 · 开下邳水路', gateColor: 0x98d8e8, accentHex: '#92d4e4',
    mistBoost: 0.025, warmShift: -0.03,
    localParticles: [
      { kind: 'leaves', color: 0x7ca258, rate: 2.4, area: { x0: 12.0, z0: 12.5, x1: 24.5, z1: 18.4 } },
      { kind: 'fireflies', color: 0xcce8b0, rate: 2.2, area: { x0: 13.0, z0: 13.2, x1: 23.5, z1: 18.2 }, y: [0.25, 1.9] },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'splash', vol: 0.14, minGap: 6.5, maxGap: 11.0 },
  },
  {
    id: 's3', route: 'south', region: 3, mode: 'chapter', dir: 'e',
    signPos: [10.4, 22.4],
    blockPos: [8.0, 24.6], blockHalf: [0.95, 1.85],
    corridor: { x0: 5.0, x1: 22.4, z0: 22.8, z1: 26.4 },
    trigger: { x0: 19.6, x1: 23.4, z0: 22.6, z1: 26.6 },
    departYaw: Math.PI * 0.5,
    title: '四 · 锁江乌林', boss: '水师督军 · 周默', sub: '铁索连环 · 一江烈火',
    lockHint: '先斩封寒 · 开乌林渡口', gateColor: 0xf4b668, accentHex: '#f0b060',
    mistBoost: 0.02, warmShift: 0.02,
    localParticles: [
      { kind: 'fireflies', color: 0xe6d496, rate: 2.4, area: { x0: 12.5, z0: 22.4, x1: 23.0, z1: 27.5 }, y: [0.25, 2.0] },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'splash', vol: 0.13, minGap: 7.0, maxGap: 11.5 },
  },
  {
    id: 's4', route: 'south', region: 4, mode: 'chapter', dir: 's',
    signPos: [-4.5, 27.4],
    blockPos: [-2.3, 27.2], blockHalf: [1.9, 0.85],
    corridor: { x0: -4.2, x1: -0.4, z0: 26.4, z1: 30.8 },
    trigger: { x0: -4.4, x1: -0.2, z0: 29.2, z1: 31.6 },
    departYaw: 0,
    title: '五 · 许都深雪', boss: '司空长史 · 崔玄', sub: '深宅落雪 · 终局听刀',
    lockHint: '先斩周默 · 赴许都雪夜', gateColor: 0xe4dcc8, accentHex: '#dfd6be',
    mistBoost: 0.015, warmShift: -0.02,
    localParticles: [
      { kind: 'leaves', color: 0xc8a458, rate: 2.2, area: { x0: -6.0, z0: 25.0, x1: 0.8, z1: 32.0 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'whoosh', vol: 0.12, minGap: 7.5, maxGap: 12.0 },
  },
  {
    id: 's_gauntlet', route: 'south', region: 0, mode: 'gauntlet', dir: 's',
    signPos: [5.6, 27.4],
    blockPos: [3.6, 27.2], blockHalf: [1.85, 0.85],
    corridor: { x0: 1.8, x1: 5.4, z0: 26.4, z1: 30.8 },
    trigger: { x0: 1.6, x1: 5.6, z0: 29.2, z1: 31.6 },
    departYaw: 0,
    title: '终 · 千里独行', boss: '南道五关 · 一命连战', sub: '孤刃贯五关 · 硬核滚雪球',
    lockHint: '斩尽南道五首领解封', gateColor: 0xffd268, accentHex: '#ffd872',
    mistBoost: 0.01, warmShift: 0.03,
    localParticles: [
      { kind: 'dust', color: 0xe0c48a, rate: 2.6, area: { x0: 1.2, z0: 25.2, x1: 6.4, z1: 31.8 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'exitChime', vol: 0.14, minGap: 8.5, maxGap: 13.0 },
  },

  // ---- NORTH VALLEY ROADS (walk seamlessly west through Hideout West Fence x = -15.0 into 嵩西竹林山谷) ----
  {
    id: 'n0', route: 'north', region: 0, mode: 'chapter', dir: 'w',
    signPos: [-27.6, -5.8],
    blockPos: [-24.4, -3.8], blockHalf: [0.9, 1.6],
    corridor: { x0: -33.2, x1: -22.2, z0: -5.4, z1: -2.2 },
    trigger: { x0: -34.0, x1: -31.2, z0: -5.6, z1: -2.0 },
    departYaw: -Math.PI * 0.5,
    title: '北一 · 荒驿官道', boss: '镇驿百夫长 · 厉锋', sub: '枯苇寒风 · 官军捉夫',
    lockHint: '北道已开', gateColor: 0xe6c888, accentHex: '#e2c480',
    mistBoost: 0.01, warmShift: 0.0,
    localParticles: [
      { kind: 'leaves', color: 0xb69c64, rate: 2.4, area: { x0: -33.0, z0: -5.8, x1: -22.5, z1: -1.8 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'whoosh', vol: 0.12, minGap: 7.5, maxGap: 12.0 },
  },
  {
    id: 'n1', route: 'north', region: 1, mode: 'chapter', dir: 'w',
    signPos: [-26.2, -0.2],
    blockPos: [-24.4, 1.8], blockHalf: [0.95, 1.6],
    corridor: { x0: -33.2, x1: -22.2, z0: 0.2, z1: 3.4 },
    trigger: { x0: -34.0, x1: -31.2, z0: 0.0, z1: 3.6 },
    departYaw: -Math.PI * 0.5,
    title: '北二 · 毒雾药坞', boss: '鬼药师 · 殷毒', sub: '碧毒翻沼 · 寻踪杜五',
    lockHint: '先斩厉锋 · 探北谷药坞', gateColor: 0x9ad8a4, accentHex: '#92d49c',
    mistBoost: 0.025, warmShift: -0.02,
    localParticles: [
      { kind: 'fireflies', color: 0xa6e098, rate: 2.8, area: { x0: -32.8, z0: -0.4, x1: -22.5, z1: 3.8 }, y: [0.25, 2.0] },
      { kind: 'leaves', color: 0x6c904c, rate: 2.2, area: { x0: -32.8, z0: -0.4, x1: -22.5, z1: 3.8 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'splash', vol: 0.12, minGap: 7.0, maxGap: 11.5 },
  },
  {
    id: 'n2', route: 'north', region: 2, mode: 'chapter', dir: 'w',
    signPos: [-26.2, 5.2],
    blockPos: [-24.4, 7.2], blockHalf: [0.95, 1.6],
    corridor: { x0: -33.2, x1: -22.2, z0: 5.6, z1: 8.8 },
    trigger: { x0: -34.0, x1: -31.2, z0: 5.4, z1: 9.0 },
    departYaw: -Math.PI * 0.5,
    title: '北三 · 铁甲军寨', boss: '虎贲校尉 · 铁镇', sub: '虎贲连营 · 寒刃铸兵',
    lockHint: '先斩殷毒 · 破铁甲军寨', gateColor: 0xe8b468, accentHex: '#e4ae60',
    mistBoost: 0.01, warmShift: 0.02,
    localParticles: [
      { kind: 'embers', color: 0xee9638, rate: 2.0, area: { x0: -32.2, z0: 4.4, x1: -28.0, z1: 7.6 }, y: [0.3, 2.0] },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'bladeRing', vol: 0.12, minGap: 7.5, maxGap: 12.0 },
  },
  {
    id: 'n3', route: 'north', region: 3, mode: 'chapter', dir: 'n',
    signPos: [-16.1, -8.4],
    blockPos: [-18.2, -7.0], blockHalf: [1.65, 0.85],
    corridor: { x0: -19.8, x1: -16.6, z0: -13.6, z1: -5.6 },
    trigger: { x0: -20.0, x1: -16.4, z0: -14.2, z1: -11.8 },
    departYaw: Math.PI,
    title: '北四 · 函谷玄台', boss: '监军太尉 · 谢渊', sub: '雄关雪压 · 黑白棋局',
    lockHint: '先斩铁镇 · 登函谷玄台', gateColor: 0xd0d8e0, accentHex: '#c8d2dc',
    mistBoost: 0.02, warmShift: -0.02,
    localParticles: [
      { kind: 'leaves', color: 0x8ea660, rate: 2.2, area: { x0: -20.8, z0: -14.0, x1: -15.8, z1: -5.4 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'whoosh', vol: 0.12, minGap: 7.5, maxGap: 12.0 },
  },
  {
    id: 'n_gauntlet', route: 'north', region: 0, mode: 'gauntlet', dir: 'n',
    signPos: [-26.0, -9.2],
    blockPos: [-24.0, -7.0], blockHalf: [1.65, 0.85],
    corridor: { x0: -25.6, x1: -22.4, z0: -13.6, z1: -5.6 },
    trigger: { x0: -25.8, x1: -22.2, z0: -14.2, z1: -11.8 },
    departYaw: Math.PI,
    title: '终 · 北道千里', boss: '北境四关 · 一命连战', sub: '寒刃穿北境 · 硬核连战',
    lockHint: '斩尽北道四首领解封', gateColor: 0xffd268, accentHex: '#ffd872',
    mistBoost: 0.015, warmShift: 0.01,
    localParticles: [
      { kind: 'leaves', color: 0x708c4a, rate: 2.0, area: { x0: -26.4, z0: -14.0, x1: -21.8, z1: -5.4 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'exitChime', vol: 0.14, minGap: 8.5, maxGap: 13.0 },
  },
];

export const trailById = (id: string) => HIDEOUT_TRAILS.find(t => t.id === id);

/** Whether (x, z) lies inside the South/North branching hubs, roads, river, or wheat plots (keeps stray grass cards clean). */
export function isOnHideoutTrail(x: number, z: number): boolean {
  if (x >= SOUTH_FORK_HUB.x0 - 0.6 && x <= SOUTH_FORK_HUB.x1 + 0.6 && z >= SOUTH_FORK_HUB.z0 - 0.6 && z <= SOUTH_FORK_HUB.z1 + 0.6) return true;
  if (x >= NORTH_FORK_HUB.x0 - 0.6 && x <= NORTH_FORK_HUB.x1 + 0.6 && z >= NORTH_FORK_HUB.z0 - 0.6 && z <= NORTH_FORK_HUB.z1 + 0.6) return true;
  if (x >= 12.6 && x <= 30.2 && z >= 12.4) return true; // broad east turquoise mountain river
  if (x >= -46.0 && x <= -4.6 && z >= 17.8 && z <= 22.6) return true; // standing golden wheat terraces
  if (x >= -46.0 && x <= -22.4 && z >= 11.2 && z <= 38.0) return true; // far-west wheat sea
  if (x >= -7.8 && x <= -4.2 && z >= 25.8 && z <= 29.4) return true; // roadside farewell pavilion footprint
  if (x >= 15.4 && x <= 20.8 && z >= 9.6 && z <= 13.4) return true;  // waterwheel mill thatched roof footprint
  if (x >= -12.8 && x <= -10.2 && z >= 21.4 && z <= 27.8) return true; // brick road-arch footprint
  if (x >= -26.2 && x <= -16.0 && z >= -20.5 && z <= -13.0) return true; // Hangu & North Gauntlet stone cliff stairs
  for (const t of HIDEOUT_TRAILS) {
    if (x >= t.corridor.x0 - 0.6 && x <= t.corridor.x1 + 0.6 && z >= t.corridor.z0 - 0.6 && z <= t.corridor.z1 + 0.6) return true;
  }
  return false;
}

// ------------------------------------------------------------------ Unified Mount Song Foothills Palette (Zero Patchwork!)
const V = {
  // Warm mountain sandstone & brick matching Hideout courtyard seamlessly
  pave: K.pave, paveL: K.paveL, paveD: K.paveD, paveJ: K.paveJ,
  stone: K.stone, stoneL: K.stoneL, stoneD: K.stoneD,
  // Loess dirt roads & field ridges (matching hj_field)
  track: HC.track, trackD: HC.trackD, earth: K.earth, earthL: K.earthL, earthD: K.earthD,
  soil: HC.soil, soilD: HC.soilD, ram: HC.ram, ramD: HC.ramD, ramL: HC.ramL,
  // Mount Song mountain cliffs & mossy grass banks
  cliff: 0x767064, cliffL: 0x8e877a, cliffD: 0x58534a,
  moss: 0x5c683c, mossL: 0x6f7c48, mossD: 0x485430,
  // Turquoise mountain river & dark riverbed
  water: 0x386a64, bed: 0x1c3432,
  // Timber bridges, docks, boats, pavilion
  wood: HC.wood, woodL: HC.woodL, woodD: HC.woodD, plank: HC.plank, post: HC.post,
  // Go terrace stones (quiet dark slate matching Hideout stone)
  goBoard: 0x3b484c, goLine: 0x5c6d72, goTrim: 0x8e7448,
  goWhite: 0xe6e2d6, goBlack: 0x222428,
  // Warm brass / ember highlights (restrained, never neon)
  gold: 0xc89a44, goldL: 0xe8c068, ember: 0xe86420, emberL: 0xffa842,
};

const RIVER_X0 = 13.0;
const RIVER_X1 = 29.8;

/** Fast batched voxel prism via flora.plot(w).masses — zero cell-map bloat for far +24m anti-void scenery! */
function farMass(w: W, x0m: number, y0: number, z0m: number, x1m: number, y1: number, z1m: number, side: number, top?: number, low?: number, band = 2) {
  const m: Mass = {
    x0: C(Math.min(x0m, x1m)), x1: C(Math.max(x0m, x1m)),
    y0: Math.min(y0, y1), y1: Math.max(y0, y1),
    z0: C(Math.min(z0m, z1m)), z1: C(Math.max(z0m, z1m)),
    cx: 0, cz: 0,
    top: top ?? tone(side, 1.1), side, low: low ?? tone(side, 0.78), band,
  };
  plot(w).masses.push(m);
}

/** Staggered Han weathered sandstone flagstones with soft irregular worn earth edges (zero ruler-straight stripes). */
function paveStone(w: VoxWorld, x0m: number, z0m: number, x1m: number, z1m: number, stride = 11, softEdges = true) {
  const X0 = C(x0m), X1 = C(x1m), Z0 = C(z0m), Z1 = C(z1m);
  for (let x = X0; x <= X1; x++) {
    for (let z = Z0; z <= Z1; z++) {
      if (softEdges) {
        const edge = Math.min(x - X0, X1 - x, z - Z0, Z1 - z);
        if (edge <= 1 && hash(x >> 2, z >> 2, 31) < 0.48) continue;
      }
      const bx = Math.floor((x + 2000) / stride);
      const bz = Math.floor((z + 2000) / stride);
      const ox = (x + 2000 + (bz & 1) * (stride >> 1)) % stride;
      const oz = (z + 2000) % stride;
      if (ox === 0 || oz === 0) {
        w.set(x, -1, z, V.paveJ);
      } else {
        const h = hash(bx, bz, 19);
        w.set(x, -1, z, h < 0.52 ? V.pave : h < 0.80 ? V.paveL : V.paveD);
      }
    }
  }
}

/** Packed loess dirt country road with twin wheel ruts & worn grassy verges (matching hj_field.ts). */
function paveDirtRoad(w: VoxWorld, x0m: number, z0m: number, x1m: number, z1m: number, alongX = true) {
  const X0 = C(x0m), X1 = C(x1m), Z0 = C(z0m), Z1 = C(z1m);
  const mid = alongX ? Math.round((Z0 + Z1) / 2) : Math.round((X0 + X1) / 2);
  const hw = alongX ? Math.round((Z1 - Z0) / 2) : Math.round((X1 - X0) / 2);
  for (let x = X0; x <= X1; x++) {
    for (let z = Z0; z <= Z1; z++) {
      const d = Math.abs((alongX ? z : x) - mid);
      const jitter = hash(Math.floor(x / 5), Math.floor(z / 5), 27) > 0.55 ? 1 : 0;
      if (d > hw - 1 + jitter) continue;
      let col = V.track;
      if (d >= hw - 3) col = K.earth;
      else if (d >= hw - 8 && d <= hw - 6) col = V.trackD; // authentic wagon wheel ruts
      else if (hash(Math.floor(x / 8), Math.floor(z / 8), 43) < 0.35) col = V.earthL;
      w.set(x, -1, z, col);
    }
  }
}

/** Cut golden wheat stubble rows at y = -1 (matching hj_field.ts calm harvested plots). */
function paveStubble(w: VoxWorld, x0m: number, z0m: number, x1m: number, z1m: number, rowsZ = true) {
  const X0 = C(x0m), X1 = C(x1m), Z0 = C(z0m), Z1 = C(z1m);
  const S = STUBBLE.summer;
  for (let x = X0; x <= X1; x++) {
    for (let z = Z0; z <= Z1; z++) {
      const border = x <= X0 + 2 || x >= X1 - 2 || z <= Z0 + 2 || z >= Z1 - 2;
      if (border) { w.set(x, -1, z, K.grass[1]); continue; }
      const u = rowsZ ? x : z;
      w.set(x, -1, z, (((u % 6) + 6) % 6) < 2 ? S[1] : S[0]);
    }
  }
}

/** Build a natural Mount Song terraced grass/earth/stone ridge matching a static solid footprint (zero boxy grids, zero phantom airwalls!). */
function mountBank(w: VoxWorld, x0m: number, z0m: number, x1m: number, z1m: number, maxH = 5, style: 'grass' | 'cliff' | 'field' | 'river' = 'grass', seed = 17) {
  const X0 = C(x0m), X1 = C(x1m), Z0 = C(z0m), Z1 = C(z1m);
  const W = Math.max(1, X1 - X0), D = Math.max(1, Z1 - Z0);
  const hCap = Math.max(2, maxH);

  // Field terrace: raised earthen ridge (田埂) framing flat tilled dark earth ready to hold standing golden wheatBed!
  if (style === 'field') {
    w.box(X0, 0, Z0, X1, 1, Z1, V.soilD);
    w.box(X0, 0, Z0, X1, 1, Z0 + 2, V.ramD);
    w.box(X0, 0, Z1 - 2, X1, 1, Z1, V.ramD);
    w.box(X0, 0, Z0, X0 + 2, 1, Z1, V.ramD);
    w.box(X1 - 2, 0, Z0, X1, 1, Z1, V.ramD);
    w.box(X0 + 1, 2, Z0, X1 - 1, 2, Z0 + 1, K.grass[0]);
    w.box(X0 + 1, 2, Z1 - 1, X1 - 1, 2, Z1, K.grass[0]);
    return;
  }

  const base = style === 'cliff' ? V.cliffD : style === 'river' ? V.stoneD : V.earthD;
  const mid = style === 'cliff' ? V.cliff : style === 'river' ? V.stone : V.ramD;
  const top = style === 'cliff' ? V.cliffL : style === 'river' ? K.grass[1] : K.grass[0];
  const topAlt = style === 'cliff' ? K.grass[0] : style === 'river' ? V.moss : K.grass[2];

  // 3..6 broad smooth terrace lobes (chunky stepped contours, never scattered dots)
  const lobeCount = Math.max(2, Math.min(6, Math.round((W * D) / 900)));
  const lobes: Array<{ cx: number; cz: number; rx: number; rz: number; peak: number }> = [];
  for (let i = 0; i < lobeCount; i++) {
    const u = (i + 0.25 + hash(i, seed, 11) * 0.5) / lobeCount;
    const v = 0.28 + hash(i, seed, 23) * 0.44;
    lobes.push({
      cx: X0 + Math.round(u * W),
      cz: Z0 + Math.round(v * D),
      rx: Math.max(8, Math.round(9 + hash(i, seed, 37) * 18)),
      rz: Math.max(6, Math.round(6 + hash(i, seed, 53) * 12)),
      peak: Math.max(2, Math.round(hCap * (0.62 + hash(i, seed, 67) * 0.38))),
    });
  }

  // Broad 4x4 stepped tiers (matches《不见刀》chunky horizontal-vertical terrace aesthetic!)
  for (let x = X0; x <= X1; x += 4) {
    for (let z = Z0; z <= Z1; z += 4) {
      const ex = Math.min(X1, x + 3), ez = Math.min(Z1, z + 3);
      const fz = (z - Z0) / D;
      const edge = Math.min(x - X0, X1 - ex, z - Z0, Z1 - ez);
      let h = edge <= 2 ? 0 : 1;
      for (const lb of lobes) {
        const dx = (x - lb.cx) / lb.rx, dz = (z - lb.cz) / lb.rz;
        const d2 = dx * dx + dz * dz;
        if (d2 < 1.0) {
          const lift = Math.round((1 - d2) * lb.peak);
          if (lift > h) h = lift;
        }
      }
      // Quantize heights to 2-cell wide terraces (never 1-cell diagonal staircases!)
      h = Math.min(hCap, Math.floor(h / 2) * 2 + (h > 0 ? 1 : 0));
      if (fz > 0.75 && h > 3) h = 3; // low camera-side shoulder
      const n = hash(Math.floor(x / 10), Math.floor(z / 10), seed + 5);
      if (h > 0) w.box(x, 0, z, ex, h - 1, ez, h <= 1 ? base : mid);
      w.box(x, h, z, ex, h, ez, n < 0.65 ? top : topAlt);
    }
  }
}

/** Low weathered Han roadside stone milepost (里碑, grounded y = 0..15 cells = ~1.05m). */
function milepost(w: VoxWorld, xm: number, zm: number) {
  const X = C(xm), Z = C(zm);
  w.box(X - 4, 0, Z - 4, X + 4, 2, Z + 4, V.stoneD);
  w.box(X - 3, 3, Z - 2, X + 3, 14, Z + 2, V.stone);
  w.box(X - 4, 15, Z - 3, X + 4, 16, Z + 3, V.stoneL);
}

// ------------------------------------------------------------------ Signature Landmarks (Straight from Approved Concept Art!)
/** Half-collapsed Han blue-grey brick road-arch (残驿石阙) spanning s1 Luoyang Post Road cleanly without blocking traffic! */
function buildBrickRoadArch(c: Ctx, xCenter: number, zRoad0: number, zRoad1: number) {
  const w = c.w;
  const X = C(xCenter);
  const ZN = C(zRoad0 - 0.55); // strictly north of road
  const ZS = C(zRoad1 + 0.55); // strictly south of road
  const pw = 6;                // arch depth along X (0.9m)
  const pt = 5;                // pier thickness along Z

  // North pier (full ruined height Y=0..36) & South pier (weathered shorter height Y=0..30)
  for (const [pz, topH] of [[ZN, 36], [ZS, 32]] as const) {
    w.box(X - pw - 1, 0, pz - pt - 1, X + pw + 1, 3, pz + pt + 1, V.stoneD);
    w.box(X - pw, 4, pz - pt, X + pw, 5, pz + pt, V.stoneL);
    for (let y = 6; y <= topH; y++) {
      for (let x = X - pw; x <= X + pw; x++) {
        for (let z = pz - pt; z <= pz + pt; z++) {
          w.set(x, y, z, brickAt(x + z, y));
        }
      }
    }
  }
  // Stepped chunky brick arch span overhead (Y=28..38, hero height is 26 cells -> clean walk-through!)
  const archZ0 = ZN + pt + 1, archZ1 = ZS - pt - 1;
  // Inner haunch brackets (two wide horizontal steps, zero 1-cell staircase!)
  for (const [za, zb] of [[archZ0, archZ0 + 6], [archZ1 - 6, archZ1]] as const) {
    for (let y = 24; y <= 27; y++) for (let x = X - pw + 1; x <= X + pw - 1; x++) for (let z = za; z <= zb; z++) {
      w.set(x, y, z, brickAt(x + z, y));
    }
  }
  // Main arch crown lintel spanning full road
  for (let y = 28; y <= 34; y++) {
    for (let x = X - pw; x <= X + pw; x++) {
      for (let z = ZN - pt; z <= ZS + pt; z++) {
        w.set(x, y, z, brickAt(x + z, y));
      }
    }
  }
  // Weathered asymmetric broken parapet along the arch top (higher toward north, stepped lower toward south)
  for (let z = ZN - pt + 1; z <= ZS + pt - 6; z++) {
    const ph = z < (ZN + ZS) * 0.5 ? 39 : z < ZS - 10 ? 37 : 35;
    for (let y = 35; y <= ph; y++) {
      for (let x = X - pw + 1; x <= X + pw - 1; x++) w.set(x, y, z, brickAt(x + z, y));
    }
  }
  // Stone keystone at arch mid-span, charcoal tile coping on intact north half & crisp fresh breaks on weathered south half!
  const zm = Math.round((ZN + ZS) / 2);
  w.box(X - pw - 1, 29, zm - 3, X + pw + 1, 35, zm + 3, V.stoneL);
  // Intact Han charcoal-tile roof coping along the northern half of the arch crown
  w.box(X - pw - 2, 39, ZN - pt - 1, X + pw + 2, 40, zm - 1, HV.tileD);
  w.box(X - pw - 1, 41, ZN - pt, X + pw + 1, 41, zm - 2, HV.tileL);
  // Fallen blue-brick rubble scattered beside south pier footing
  w.box(X - pw - 5, 0, ZS + pt + 2, X - pw - 2, 2, ZS + pt + 4, K.brick);
  w.box(X + pw + 2, 0, ZS + pt + 1, X + pw + 5, 1, ZS + pt + 3, K.brickL);
  recolor(w, X - pw - 1, 28, ZN - pt - 1, X + pw + 1, 38, ZS + pt + 1, (x, y, z) => (w.has(x, y + 1, z) ? null : K.brickL));

  // Warm iron roadside brazier beside the north pier (restrained narrative warmth of Luoyang)
  const bx = X + pw + 9, bz = ZN + 2;
  w.box(bx - 4, 0, bz - 4, bx + 4, 2, bz + 4, V.stoneD);
  w.box(bx - 3, 3, bz - 3, bx + 3, 10, bz + 3, K.iron);
  w.box(bx - 4, 10, bz - 4, bx + 4, 11, bz + 4, K.ironL);
  w.box(bx - 2, 11, bz - 2, bx + 2, 12, bz + 2, V.ember, 1);
  w.box(bx - 1, 13, bz - 1, bx + 1, 13, bz + 1, V.emberL, 1);
  c.flame?.([(bx + 0.5) * CELL, 1.02, (bz + 0.5) * CELL], 0xff8a30, 0.16);
  smoke(c, [(bx + 0.5) * CELL, 1.2, (bz + 0.5) * CELL], { rate: 0.7, col: 0x7e766e });
  c.light([(bx + 0.5) * CELL, 1.4, (bz + 0.5) * CELL], 0xff9a44, 1.45, 6.2);
}

/** Rustic Han timber Waterwheel Mill (水碓磨坊) beside the widened Bamboo Stream bridge! */
function buildWaterwheelMill(c: Ctx, xm: number, zm: number, lit: boolean) {
  const B = frame(c.w, xm, zm, 0);
  // Stone waterside plinth & open timber mill-house (2.8m x 2.0m)
  B(-20, -2, -14, 18, 2, 12, V.stoneD);
  ring(B, -20, -14, 18, 12, 2, V.stoneL);
  for (const ax of [-18, 0, 16]) {
    for (const az of [-12, 10]) B(ax - 1, 3, az - 1, ax + 1, 26, az + 1, V.post);
  }
  // Back & side wooden plank walls (open front toward the stream & bridge)
  B(-18, 3, -12, 16, 22, -11, V.wood);
  B(-18, 3, -12, -17, 22, 10, V.woodD);
  B(-16, 3, -10, 14, 3, 9, V.earthD);
  // Two interior trip-hammer stone mortars & grain sacks
  for (const mx of [-8, 4]) {
    B(mx - 3, 4, -4, mx + 3, 7, 2, V.stone);
    B(mx - 1, 8, -2, mx + 1, 8, 0, HC.dark);
    B(mx - 1, 9, -8, mx + 1, 11, 5, V.woodL);
  }
  sack(B, -12, 5, HC.hemp);
  sack(B, -6, 6, HC.hempD, true);
  // Wide-slab thatched roof (authentic hj_field_kit thatch!)
  thatch(B, -24, 22, -17, 16, 27, [[0, 5], [6, 5], [6, 4]]);
  // Chunky vertical wooden paddle waterwheel on the WEST side facing the camera (axle='z'), dipped right into the rushing stream!
  const wx = C(xm) - 24, wz = C(zm) + 6;
  c.w.box(wx - 4, -4, wz - 6, wx + 4, 12, wz - 4, V.stoneD);
  c.w.box(wx - 2, 11, wz - 1, wx + 10, 13, wz + 1, K.iron);
  wheelV(c.w, wx, 12, wz, 16, 'z', V.woodD, V.wood, K.iron, 3, 3);
  if (lit) {
    lantern(c, C(xm) + 16, 22, C(zm) + 12, true);
    c.light([xm + 1.1, 1.6, zm + 1.0], 0xffb860, 1.35, 5.8);
  }
}

/** Moored Han flat-bottomed wooden riverboat with arched bamboo cabin & furled canvas sail (汉式木帆渡船). */
function buildMooredRiverboat(c: Ctx, xm: number, zm: number, scale = 1.0) {
  const w = c.w;
  const X = C(xm), Z = C(zm);
  const hl = Math.round(36 * scale); // half-length along Z (~2.5m -> 5m boat)
  const hw = Math.round(14 * scale); // half-width along X (~1m -> 2m wide)

  // Stepped chunky hull seated in the water (y = -3..6)
  w.box(X - hw + 4, -3, Z - hl + 6, X + hw - 4, -1, Z + hl - 6, V.woodD);
  w.box(X - hw + 2, 0, Z - hl + 3, X + hw - 2, 3, Z + hl - 3, V.wood);
  w.box(X - hw, 4, Z - hl, X + hw, 6, Z + hl, V.woodD);
  // Raised prow & stern decks (classic Chinese flat-bottomed sampan profile!)
  w.box(X - hw + 3, 6, Z - hl - 5, X + hw - 3, 8, Z - hl + 1, V.woodL);
  w.box(X - hw + 4, 6, Z + hl - 1, X + hw - 4, 8, Z + hl + 4, V.woodL);
  // Recessed planked interior deck
  w.box(X - hw + 2, 4, Z - hl + 4, X + hw - 2, 6, Z + hl - 4, null);
  for (let z = Z - hl + 4; z <= Z + hl - 4; z++) {
    w.box(X - hw + 2, 3, z, X + hw - 2, 3, z, z % 4 === 0 ? V.woodD : V.plank);
  }
  // Low arched woven-bamboo river cabin (乌篷船舱) in stern half
  const cz0 = Z + 2, cz1 = Z + hl - 8;
  if (cz1 > cz0 + 6) {
    w.box(X - hw + 3, 4, cz0, X + hw - 3, 14, cz1, V.woodD);
    w.box(X - hw + 5, 5, cz0 + 1, X + hw - 5, 13, cz1 - 1, HC.dark);
    w.box(X - hw + 2, 15, cz0 - 1, X + hw - 2, 17, cz1 + 1, HC.thD);
    w.box(X - hw + 5, 18, cz0, X + hw - 5, 19, cz1, HC.th);
  }
  // Mast & crisp square Han canvas sail (only on primary moored ferry boat)
  if (scale >= 0.9) {
    const mz = Z - Math.round(hl * 0.28);
    w.box(X - 1, 4, mz - 1, X + 1, 46, mz + 1, V.post);
    w.box(X - 1, 38, mz - 14, X + 1, 40, mz + 14, V.woodD);
    w.box(X - 1, 18, mz - 13, X + 1, 20, mz + 13, V.woodD);
    // Clean pale linen sail cloth with horizontal bamboo battens (Chinese lugsail!)
    w.box(X - 2, 21, mz - 12, X - 2, 37, mz + 12, HC.hemp);
    for (const by of [25, 30, 35]) w.box(X - 2, by, mz - 12, X - 1, by, mz + 12, HC.woodL);
    w.box(X - 2, 36, mz - 12, X - 2, 37, mz + 12, HC.white);
  }
}

/** Open four-pillar Han wooden Roadside Farewell Pavilion (送客长亭) beside s4 Xudu stone road! */
function buildFarewellPavilion(c: Ctx, xm: number, zm: number, lit: boolean) {
  const B = frame(c.w, xm, zm, 0);
  const hw = 16, hd = 16; // ~2.25m × 2.25m footprint, grounded cleanly west of s4!
  // Dressed sandstone plinth
  B(-hw - 2, 0, -hd - 2, hw + 2, 2, hd + 2, V.stoneD);
  B(-hw, 3, -hd, hw, 3, hd, V.stoneL);
  // Four corner timber columns + low resting railings / benches
  for (const px of [-hw + 2, hw - 3]) {
    for (const pz of [-hd + 2, hd - 3]) B(px, 4, pz, px + 2, 25, pz + 2, V.post);
  }
  B(-hw + 3, 7, -hd + 2, hw - 3, 8, -hd + 4, V.woodL); // north seat bench
  B(-hw + 2, 7, -hd + 3, -hw + 4, 8, hd - 3, V.woodL); // west seat bench
  ring(B, -hw + 2, -hd + 2, hw - 2, hd - 2, 24, V.woodD);
  // Crisp tiered charcoal-tile hipped pavilion roof (wide horizontal slabs, zero 1-cell stairs!)
  B(-hw - 5, 26, -hd - 5, hw + 5, 27, hd + 5, HV.tileD);
  B(-hw - 2, 28, -hd - 2, hw + 2, 29, hd + 2, HV.tile);
  B(-hw + 3, 30, -hd + 3, hw - 3, 31, hd - 3, HV.tileL);
  B(-4, 32, -4, 4, 34, 4, HV.tileD);
  B(-2, 35, -2, 2, 36, 2, V.stoneL);
  if (lit) {
    lantern(c, C(xm) + hw - 2, 22, C(zm) + hd - 2, true);
    c.light([xm + 0.9, 1.65, zm + 0.9], 0xffba60, 1.35, 6.0);
  }
}

/** Rustic wooden ox-cart parked beside Yingchuan wheatfields. */
function buildFarmCart(w: VoxWorld, xm: number, zm: number) {
  const X = C(xm), Z = C(zm);
  // Timber cart bed & golden straw load
  w.box(X - 11, 5, Z - 6, X + 11, 7, Z + 6, V.woodD);
  w.box(X - 11, 8, Z - 6, X + 11, 11, Z - 5, V.wood);
  w.box(X - 11, 8, Z + 5, X + 11, 11, Z + 6, V.wood);
  w.box(X - 9, 8, Z - 4, X + 9, 12, Z + 4, HC.straw);
  w.box(X - 7, 13, Z - 3, X + 7, 14, Z + 3, HC.strawL);
  // Shaft poles resting forward
  w.box(X + 12, 3, Z - 4, X + 21, 4, Z - 3, V.woodL);
  w.box(X + 12, 3, Z + 3, X + 21, 4, Z + 4, V.woodL);
  // Two chunky spoked wheels
  wheelV(w, X, 7, Z - 8, 7, 'z', V.woodD, V.woodL, K.iron, 2, 0);
  wheelV(w, X, 7, Z + 7, 7, 'z', V.woodD, V.woodL, K.iron, 2, 0);
}

// ------------------------------------------------------------------ Ground Paving & Seamless River / Wheatfields
export function buildHideoutTrailsGround(c: Ctx) {
  const w = c.w;

  // 1. Central South Crossroads Plaza (嵩南古驿岔口, seamless sandstone continuation out of Hideout South Gate!)
  paveStone(w, -1.3, 10.6, 2.1, 14.2, 10, false);
  paveStone(w, SOUTH_FORK_HUB.x0, 13.2, SOUTH_FORK_HUB.x1, 26.8, 12, true);
  // Warm dressed sandstone compass apron at fork center
  paveStone(w, -1.6, 17.6, 2.4, 21.4, 9, false);

  // 2. Southwest Harvested Wheat Stubble & Golden Farm Roads (s0 颍川麦田道 + s1 洛阳古官道)
  paveStubble(w, -46.0, 26.8, -4.6, 39.0, true);  // harvested wheatfield stubble south of s1 (low, camera-clear!)
  paveStubble(w, -46.0, 11.4, -22.8, 13.8, false); // far-west stubble north of s0
  // s0: Rutted packed loess dirt farm track winding west through wheatfields all the way to x = -46
  paveDirtRoad(w, -46.0, 14.0, -4.0, 17.6, true);
  // s1: Weathered Han sandstone flagstone post road continuing west through brick road-arch to x = -46
  paveStone(w, -46.0, 22.8, -4.0, 26.4, 11, true);

  // 3. Broad Shimmering Turquoise Mount Song River (嵩溪宽河: opens naturally from Hideout East Bamboo Stream at z = 12.6!)
  // Carve riverbed down to y = -4 inside VoxWorld (z = 12.6..39.5) and lay continuous water plane all the way to z = 48.0!
  w.box(C(RIVER_X0), -4, C(12.6), C(RIVER_X1), -1, C(39.5), null);
  w.box(C(RIVER_X0), -5, C(12.6), C(RIVER_X1), -4, C(39.5), V.bed);
  // Subtle meandering bank taper where narrow stream widens into river (z = 12.6..14.0)
  w.box(C(RIVER_X0), -1, C(12.6), C(14.5), -1, C(13.6), K.grass[1]);
  w.box(C(16.2), -1, C(12.6), C(RIVER_X1), -1, C(13.4), K.grass[0]);
  c.water(RIVER_X0, 12.6, RIVER_X1, 48.5, V.water, -0.07);

  // s2: 下邳竹溪渡 — stone approach + chunky timber plank bridge spanning cleanly across the turquoise river + east forest road!
  paveStone(w, 4.8, 14.0, 13.2, 17.6, 10, true);
  for (let X = C(12.8); X <= C(23.8); X++) {
    const seam = (X + 2000) % 5 === 0;
    w.box(X, -1, C(14.4), X, -1, C(17.2), seam ? V.woodD : (X % 2 === 0 ? V.plank : V.woodL));
  }
  // Bridge cross-beams & low timber curbs along north & south edges
  for (const bz of [C(14.3), C(17.3)]) {
    w.box(C(12.8), 0, bz, C(23.8), 1, bz, V.woodD);
    for (let x = C(13.2); x <= C(23.4); x += 28) {
      w.box(x - 1, -4, bz - 1, x + 1, 6, bz + 1, V.post);
      w.box(x - 1, 7, bz - 1, x + 1, 7, bz + 1, V.woodL);
    }
  }
  // East bank stone trail continuing off the bridge into the lush eastern bamboo shore (x = 23.6..42.0)
  paveStone(w, 23.6, 14.2, 42.0, 17.4, 10, true);
  // Mossy river boulders & stepping stones poking out of the shallow water beside the bridge
  for (const [rx, rz] of [[15.2, 13.6], [19.4, 18.0], [16.8, 18.2], [22.2, 13.7]] as const) {
    w.box(C(rx) - 4, -4, C(rz) - 3, C(rx) + 4, 0, C(rz) + 3, V.stoneD);
    w.box(C(rx) - 3, 1, C(rz) - 2, C(rx) + 3, 1, C(rz) + 2, V.stoneL);
  }

  // s3: 乌林江渡 — riverside stone approach stepping onto 松溪木渡口 (weathered timber ferry pier over the calm cove!)
  paveStone(w, 4.8, 22.8, 12.8, 26.4, 10, true);
  for (let X = C(12.4); X <= C(22.2); X++) {
    const seam = (X + 2000) % 5 === 0;
    w.box(X, -1, C(23.0), X, -1, C(26.2), seam ? V.woodD : (X % 2 === 0 ? V.plank : V.woodL));
  }
  // Sturdy dock pilings standing in the river under the pier edges
  for (const pz of [C(22.9), C(26.3)]) {
    for (let x = C(13.2); x <= C(22.0); x += 22) {
      w.box(x - 1, -4, pz - 1, x + 1, 4, pz + 1, V.post);
      w.box(x - 1, 5, pz - 1, x + 1, 5, pz + 1, HC.rope);
    }
  }

  // 4. Straight South Main Post Road (s4 许都青石官道) & SE Ridge Path (s_gauntlet 千里独行道) extending far south to z = 39.5!
  paveStone(w, -4.2, 26.2, -0.4, 39.5, 11, true);
  paveStone(w, 1.8, 26.2, 5.4, 39.5, 10, true);
  paveStubble(w, 5.8, 26.8, 12.6, 39.0, false); // calm golden grass/stubble along west river cove bank

  // 5. North Valley Mountain Clearing & 5 Disjoint Mountain Roads (嵩西竹林山谷, seamless west of Hideout West Fence!)
  paveStone(w, -22.4, -5.6, -14.2, 8.6, 11, true);
  paveStone(w, -25.6, -5.6, -22.0, -2.2, 10, true); // smooth NW corner junction connecting hub to n0 & n_gauntlet

  // n0: 西北荒驿山道 (loess dirt mountain road continuing west to x = -46)
  paveDirtRoad(w, -46.0, -5.4, -22.2, -2.2, true);

  // Shaded Mountain Brook (西谷山涧) trickling along the north side of n1 between n0 & n1!
  w.box(C(-44.0), -3, C(-1.3), C(-23.2), -1, C(-0.5), null);
  w.box(C(-44.0), -4, C(-1.3), C(-23.2), -3, C(-0.5), V.bed);
  c.water(-44.0, -1.3, -23.2, -0.5, V.water, -0.07);

  // n1: 正西药涧幽径 (moss-verged mountain stepping flagstones beside the brook, continuing west to x = -46)
  paveStone(w, -46.0, 0.2, -22.2, 3.4, 10, true);
  // Small charming wooden footbridge crossing the mountain brook at x = -28.0
  for (let Z = C(-1.6); Z <= C(-0.2); Z++) w.box(C(-28.8), -1, Z, C(-27.2), -1, Z, Z % 3 === 0 ? V.woodD : V.plank);
  for (const bx of [C(-28.8), C(-27.2)]) w.box(bx, 0, C(-1.5), bx, 2, C(-0.3), V.post);

  // n2: 西南军寨运道 (packed mountain earth inlaid with heavy cross-timber corduroy planks continuing west to x = -46)
  paveDirtRoad(w, -46.0, 5.6, -22.2, 8.8, true);
  for (let X = C(-42.0); X <= C(-23.2); X += 9) {
    w.box(X, -1, C(6.1), X + 3, -1, C(8.3), V.woodD);
    w.box(X + 1, -1, C(6.2), X + 2, -1, C(8.2), V.wood);
  }

  // n3: 北四·函谷山阶 (weathered sandstone mountain road + Han-Wei Xuan-stone Go lookout terrace + ascending cliff stairs!)
  paveStone(w, -20.0, -14.2, -16.4, -5.4, 10, false);
  // Quiet Han-Wei Xuan-stone Go board inlaid cleanly in the cliff lookout terrace (x = -19.6..-16.8, z = -11.6..-7.8)
  const gx0 = C(-19.6), gx1 = C(-16.8), gz0 = C(-11.6), gz1 = C(-7.8);
  for (let x = gx0; x <= gx1; x++) {
    for (let z = gz0; z <= gz1; z++) {
      const border = x <= gx0 + 1 || x >= gx1 - 1 || z <= gz0 + 1 || z >= gz1 - 1;
      const grid = !border && ((x - gx0) % 7 === 0 || (z - gz0) % 7 === 0);
      w.set(x, -1, z, border ? V.goTrim : grid ? V.goLine : V.goBoard);
    }
  }
  // n_gauntlet: 西北孤岭古道 (weathered mountain flagstones continuing north to z = -14.2)
  paveStone(w, -25.8, -14.2, -22.2, -5.6, 10, false);
}

// ------------------------------------------------------------------ Static Solids (100% Backed by Visible Voxels or Real Water!)
export function hideoutTrailStaticSolids(): HideoutSolid[] {
  const mbox = (x0: number, x1: number, z0: number, z1: number, maxY?: number): HideoutSolid => ({
    shape: 'box',
    x: Math.round(((x0 + x1) / 2) * 1000) / 1000,
    z: Math.round(((z0 + z1) / 2) * 1000) / 1000,
    hx: Math.round(((x1 - x0) / 2) * 1000) / 1000,
    hz: Math.round(((z1 - z0) / 2) * 1000) / 1000,
    ...(maxY != null ? { maxY } : {}),
  });
  return [
    // South Valley terraced wheatfield plot, river meadow, farewell pavilion bank, & river cove boundaries
    mbox(-23.0, -4.6, 18.0, 22.4, 1.1),   // Raised golden wheatfield terrace between s0 (Yingchuan) & s1 (Luoyang)
    mbox(5.4, 23.6, 18.0, 22.4, 1.0),     // Riverside reed/stook bank + broad turquoise river water between s2 & s3
    mbox(-23.0, -4.6, 26.8, 31.6, 0.9),   // Farewell pavilion plinth & south harvested wheatfield ridge (s1 south / s4 west)
    mbox(5.8, 23.6, 26.8, 31.6, 0.8),     // South-east stele ridge & turquoise river water (s3 south / s_gauntlet east)
    mbox(-0.1, 1.5, 25.8, 31.4, 0.8),     // Low grassy earthen verge between s4 & s_gauntlet
    mbox(16.2, 23.8, 6.2, 13.6, 1.2),     // Waterwheel Mill & north bamboo riverbank separating Herb Garden from s2 bridge
    // Wide mountain ridge separating North Valley (z <= 8.8) from South Wheatfields (z >= 14.0)
    mbox(-33.8, -15.4, 9.2, 13.6, 1.0),
    // North Valley mountain banks & cliff walls (zero crossing!)
    mbox(-33.8, -22.6, -1.8, -0.2, 0.9),  // Mountain brook & mossy stone bank between n0 & n1
    mbox(-33.8, -22.6, 3.8, 5.2, 0.9),    // Low rocky hill bank between n1 & n2
    mbox(-33.8, -26.0, -14.0, -5.8, 1.2), // NW Mount Song cliff framing n0 north & n_gauntlet west
    mbox(-22.0, -20.2, -14.0, -5.8, 1.2), // Limestone cliff spine between n3 (Hangu stairs) & n_gauntlet
    mbox(-16.2, -15.0, -14.0, -5.8, 1.2), // Limestone cliff shoulder east of n3 stairs
  ];
}

export function hideoutTrailLockSolids(lockedIds: ReadonlySet<string>): HideoutSolid[] {
  const out: HideoutSolid[] = [];
  for (const t of HIDEOUT_TRAILS) {
    if (!lockedIds.has(t.id)) continue;
    out.push({
      shape: 'box',
      x: t.blockPos[0],
      z: t.blockPos[1],
      hx: t.blockHalf[0],
      hz: t.blockHalf[1],
      maxY: 1.5,
    });
  }
  return out;
}

// ------------------------------------------------------------------ Full Unified Mount Song Valley Build + Anti-Void Horizon Ring
export function buildHideoutTrails(c: Ctx, lit: boolean) {
  const w = c.w;
  const goldCrop = cropOf('summer', 0);
  const warmCrop = cropOf('summer', 1);

  // 1. Natural Mount Song Terraces, Wheatfield Plots & Riverbanks Matching Every Static Solid Box (ZERO phantom airwalls!)
  mountBank(w, -23.0, 18.0, -4.6, 22.4, 2, 'field', 11);       // Raised terraced wheatfield bed between s0 & s1
  mountBank(w, 5.4, 18.0, 12.8, 22.4, 4, 'river', 19);         // West grassy riverbank between s2 & s3 (x>=13.0 is deep carved river!)
  mountBank(w, -23.0, 26.8, -4.6, 31.6, 3, 'grass', 23);       // South-west gentle low grassy bank (Pavilion sits on east end!)
  mountBank(w, 5.8, 26.8, 12.8, 31.6, 3, 'river', 29);         // South-east grassy river-cove bank (x>=13.0 is carved turquoise river!)
  mountBank(w, -0.1, 25.8, 1.5, 31.4, 3, 'grass', 31);         // Low grassy field verge between s4 & s_gauntlet
  mountBank(w, 16.5, 6.2, 23.8, 13.0, 5, 'river', 37);         // North riverbank hosting Waterwheel Mill & bamboo behind s2 bridge (west edge x=16.5 leaves stream mouth open for waterwheel!)
  mountBank(w, -33.8, 9.2, -15.4, 13.6, 5, 'grass', 41);       // Low mountain shoulder between North Valley & South wheatfields
  mountBank(w, -33.8, -1.8, -22.6, -1.4, 3, 'river', 43);      // North bank of mountain brook (z=-1.3..-0.5 is carved brook water!)
  mountBank(w, -33.8, 3.8, -22.6, 5.2, 4, 'grass', 47);        // Mossy rocky divide between n1 & n2
  mountBank(w, -33.8, -14.0, -26.0, -5.8, 12, 'cliff', 53);    // Towering NW Mount Song limestone cliff
  mountBank(w, -22.0, -14.0, -20.2, -5.8, 10, 'cliff', 59);    // Limestone cliff spine framing n3 Hangu stairs & n_gauntlet
  mountBank(w, -16.2, -14.0, -15.0, -5.8, 11, 'cliff', 61);    // Limestone cliff shoulder east of n3 stairs

  // 2. REAL SWAYING GOLDEN WHEATFIELDS (hj_field_kit wheatBed + low split-rail farm fence + straw ricks + ox-cart!)
  // Standing golden wheat filling the raised terrace between s0 (Yingchuan) & s1 (Luoyang)
  wheatBed(c, C(-22.2), C(18.5), C(-14.2), C(21.7), 9, goldCrop, ['+z', '+x', '-x'], 2);
  wheatBed(c, C(-13.2), C(18.5), C(-5.4), C(21.7), 8, warmCrop, ['+z', '+x', '-x'], 2);
  // Low wooden split-rail farm fence along south edge of s0 farm track (y=0..5, authentic & zero camera clipping)
  for (let x = C(-22.0); x <= C(-5.6); x += 14) w.box(x, 0, C(17.9), x + 1, 5, C(17.9), V.post);
  w.box(C(-22.0), 3, C(17.9), C(-5.6), 3, C(17.9), V.woodL);

  // North farmyard dressing along s0 Yingchuan road (straw rick, stooks, sacks & wooden ox-cart — straight from concept art!)
  rick(frame(c.w, -14.8, 12.1, 0), 0, 0, 16, 9, 22);
  stook(frame(c.w, -18.2, 12.6, 0), 0, 0, goldCrop);
  buildFarmCart(w, -11.4, 12.2);
  sack(frame(c.w, -13.1, 13.0, 0), 0, 0, HC.hemp);
  sack(frame(c.w, -12.6, 13.2, 0), 0, 0, HC.hempD, true);

  // 3. Central South Crossroads Landmark (嵩南古驿岔口: Old Twisted Oak + Warm Crossroads Hanging Lantern + Stone Gate Bollards)
  for (const bx of [-1.8, 2.6]) {
    const X = C(bx), Z = C(12.0);
    w.box(X - 3, 0, Z - 3, X + 3, 9, Z + 3, V.stone);
    w.box(X - 4, 10, Z - 4, X + 4, 11, Z + 4, V.stoneL);
    lantern(c, X, 13, Z, lit);
  }
  c.light([0.4, 1.7, 12.8], 0xffc470, lit ? 2.0 : 1.0, 8.0);
  // Old gnarled crossroads oaks framing South Gate & Crossroads (positioned cleanly so Du Wu at x=7.9, z=7.4 stays 100% unobstructed!)
  oak(w, 4.7, 12.6, 5.4, { seed: 89, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x6f7c34, leafTop: 0x98a248, low: 0.44, width: 0.95, vines: 0 });
  oak(w, -6.4, 12.5, 5.3, { seed: 83, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x8e6f2e, leafTop: 0xb6903e, low: 0.44, width: 0.92, vines: 0 });
  // Tall wooden roadside lantern post at NW fork corner (warm pool of dusk light on flagstones!)
  {
    const lx = C(-3.0), lz = C(12.9);
    w.box(lx - 2, 0, lz - 2, lx + 2, 2, lz + 2, V.stoneD);
    w.box(lx - 1, 3, lz - 1, lx + 1, 28, lz + 1, V.post);
    w.box(lx, 26, lz - 1, lx + 9, 27, lz + 1, V.woodD);
    lantern(c, lx + 8, 22, lz, true);
    c.light([-2.4, 1.9, 13.0], 0xffb858, 1.55, 6.8);
  }

  // 4. Signature Valley Architecture Straight From Approved Concept Art!
  // s0 milepost
  milepost(w, -10.8, 13.5);
  // s1: Weathered Half-Collapsed Blue-Brick Road-Arch (残驿石阙) + warm brazier + milepost
  buildBrickRoadArch(c, -11.5, 22.8, 26.4);
  milepost(w, -14.2, 22.4);
  // s2: Waterwheel Mill (水碓磨坊) north of timber river bridge with camera-facing waterwheel over stream mouth + milepost
  buildWaterwheelMill(c, 18.0, 11.4, lit);
  milepost(w, 10.4, 13.5);
  // Riverside meadow stooks & mossy stones between s2 bridge and s3 ferry pier
  stook(frame(c.w, 8.2, 19.6, 0), 0, 0, goldCrop);
  stook(frame(c.w, 10.4, 20.6, 0), 0, 0, warmCrop);
  stoneCluster(c, C(6.4), C(20.6));
  // s3: 松溪木渡口 lanterns, coiled ropes, crates + Moored Han Wooden Riverboat (汉式木帆渡船) + distant sampan!
  milepost(w, 10.4, 22.4);
  for (const [lx, lz] of [[15.2, 22.7], [20.6, 22.7]] as const) {
    const X = C(lx), Z = C(lz);
    w.box(X - 1, 0, Z - 1, X + 1, 24, Z + 1, V.post);
    w.box(X - 1, 22, Z, X + 1, 23, Z + 5, V.woodD);
    lantern(c, X, 18, Z + 4, true);
    c.light([lx, 1.6, lz + 0.4], 0xffb858, 1.25, 5.5);
  }
  // Coiled mooring rope & hemp sacks on dock apron
  for (const [cx, cz] of [[14.0, 22.7], [17.8, 22.7]] as const) {
    w.box(C(cx) - 3, 0, C(cz) - 3, C(cx) + 3, 2, C(cz) + 3, HC.rope);
    w.box(C(cx) - 1, 1, C(cz) - 1, C(cx) + 1, 2, C(cz) + 1, V.woodD);
  }
  // Wooden boarding gangplank & mooring line tying the pier end directly to the moored Han riverboat!
  w.box(C(21.8), 1, C(24.1), C(23.6), 2, C(25.1), V.plank);
  w.box(C(21.8), 2, C(23.1), C(23.4), 2, C(23.3), HC.rope);
  buildMooredRiverboat(c, 24.4, 25.0, 1.0);
  buildMooredRiverboat(c, 26.4, 33.8, 0.72);
  // s4: Open Wooden Roadside Farewell Pavilion (送客长亭) + milepost
  buildFarewellPavilion(c, -6.2, 27.8, lit);
  milepost(w, -4.5, 27.4);
  // s_gauntlet: Solitary Sword-Scarred Stone Monument (孤刃古碑) overlooking the river cove + milepost
  milepost(w, 5.6, 27.4);
  {
    const sx = C(6.8), sz = C(28.0);
    w.box(sx - 5, 0, sz - 5, sx + 5, 4, sz + 5, V.stoneD);
    w.box(sx - 3, 5, sz - 2, sx + 3, 27, sz + 2, V.stone);
    w.box(sx - 2, 28, sz - 2, sx + 2, 29, sz + 2, V.stoneL);
    w.box(sx, 11, sz + 2, sx, 24, sz + 2, V.goldL);
    stoneCluster(c, C(8.8), C(28.4));
  }

  // 5. North Valley Landmarks (嵩西竹林山谷: unified serene bamboo hills, brook, cairn, military crates, grand cliff stairs!)
  // Warm mountain pass lantern post at North Fork Clearing
  {
    const lx = C(-17.8), lz = C(-4.4);
    w.box(lx - 1, 0, lz - 1, lx + 1, 25, lz + 1, V.post);
    w.box(lx - 6, 23, lz - 1, lx, 24, lz + 1, V.woodD);
    lantern(c, lx - 5, 19, lz, true);
    c.light([-18.2, 1.75, -4.4], 0xffbc68, 1.4, 6.4);
  }
  // n0: Post road milepost, low weathered timber rail & overturned cart wheel
  milepost(w, -27.6, -5.8);
  for (let x = C(-33.0); x <= C(-28.4); x += 12) w.box(x, 0, C(-5.8), x + 1, 6, C(-5.8), V.post);
  w.box(C(-33.0), 4, C(-5.8), C(-28.4), 4, C(-5.8), V.wood);
  // n1: Bamboo creek path — milepost + Du Wu's stacked stone cairn with charcoal arrow & snagged torn sleeve + herbal stone mortar!
  milepost(w, -26.2, -0.2);
  {
    const dx = C(-29.2), dz = C(-1.7);
    w.box(dx - 3, 0, dz - 3, dx + 3, 4, dz + 3, V.stoneD);
    w.box(dx - 2, 5, dz - 2, dx + 2, 9, dz + 2, V.stone);
    w.box(dx - 1, 10, dz - 1, dx + 1, 12, dz + 1, V.stoneL);
    w.box(dx - 1, 6, dz + 2, dx + 1, 8, dz + 2, HC.char);        // Du Wu's charcoal arrow
    w.box(dx + 2, 5, dz - 1, dx + 6, 7, dz + 1, 0x9c886c);       // snagged torn hemp sleeve
    // Stone herbal mortar beside path
    const mx = C(-31.2), mz = C(-1.6);
    w.box(mx - 3, 0, mz - 3, mx + 3, 5, mz + 3, V.stone);
    w.box(mx - 2, 4, mz - 2, mx + 2, 5, mz + 2, null);
    w.box(mx, 4, mz, mx + 1, 9, mz + 1, V.woodL);
  }
  // n2: Military supply road — milepost, stacked pine log pile, supply crates & warm iron beacon brazier
  milepost(w, -26.2, 5.2);
  {
    const lx = C(-28.8), lz = C(4.6);
    w.box(lx - 8, 0, lz - 3, lx + 8, 4, lz + 3, V.woodD);
    w.box(lx - 7, 5, lz - 2, lx + 7, 7, lz + 2, V.wood);
    const fx = C(-31.0), fz = C(4.6);
    w.box(fx - 3, 0, fz - 3, fx + 3, 12, fz + 3, V.stoneD);
    w.box(fx - 2, 13, fz - 2, fx + 2, 14, fz + 2, V.ember, 1);
    c.flame?.([-31.0, 1.15, 4.6], 0xff9438, 0.15);
  }
  // n3: Hangu Cliff Stairway — milepost + 12 black/white Go stones on lookout terrace + grand ascending stone cliff stairs!
  milepost(w, -16.1, -8.4);
  for (const [gx, gz, white] of [
    [-19.2, -11.0, false], [-18.6, -11.0, true], [-18.6, -10.2, false], [-19.2, -9.4, true],
    [-17.2, -11.0, true], [-17.2, -10.2, false], [-17.8, -9.4, true], [-17.2, -8.6, false],
    [-19.2, -8.4, false], [-18.4, -8.2, true], [-17.2, -8.2, true], [-18.0, -11.0, false],
  ] as const) {
    const X = C(gx), Z = C(gz);
    w.box(X - 1, 0, Z - 1, X + 1, 1, Z + 1, white ? V.goWhite : V.goBlack);
  }
  // Grand ascending Mount Song cliff stone stairs climbing north out of n3 (z = -13.6..-19.8, rising cleanly into northern bamboo pass!)
  for (let st = 0; st < 8; st++) {
    const z0 = C(-13.6 - st * 0.78), z1 = C(-13.6 - (st + 1) * 0.78);
    const topY = st * 3 + 2;
    w.box(C(-19.9), 0, z1, C(-16.5), topY, z0, V.stone);
    w.box(C(-19.9), topY, z1, C(-16.5), topY, z0, V.stoneL);
    // Flanking stone stair parapets
    w.box(C(-20.2), topY, z1, C(-19.9), topY + 4, z0, V.stoneD);
    w.box(C(-16.5), topY, z1, C(-16.2), topY + 4, z0, V.stoneD);
  }
  // n_gauntlet: Lone Mountain Pine + Ancient North Ridge Blade Stele + ascending ridge steps
  milepost(w, -26.0, -9.2);
  pine(w, -27.6, -10.6, 6.4, 0x46382c, 0x324c32, 0x486a44, { seed: 51 });
  {
    const sx = C(-26.8), sz = C(-12.2);
    w.box(sx - 4, 0, sz - 4, sx + 4, 4, sz + 4, V.stoneD);
    w.box(sx - 2, 5, sz - 2, sx + 2, 26, sz + 2, V.stone);
    w.box(sx, 12, sz + 2, sx, 23, sz + 2, V.goldL);
  }
  for (let st = 0; st < 7; st++) {
    const z0 = C(-13.6 - st * 0.8), z1 = C(-13.6 - (st + 1) * 0.8);
    const topY = st * 3 + 2;
    w.box(C(-25.6), 0, z1, C(-22.4), topY, z0, V.stoneD);
    w.box(C(-25.6), topY, z1, C(-22.4), topY, z0, V.stone);
  }

  // 6. OUTER +22m ANTI-VOID HORIZON RING (Fast plot(w).masses + wheatBed + Bamboo Groves + Oaks + Cliffs — ZERO Map Edges EVER!)
  // ---- A. Far-East Wooded Riverbank Across the Turquoise River (x = 29.8..54.0, z = 6.0..46.0) ----
  farMass(w, 29.8, -2, 6.0, 54.0, 2, 46.0, V.stoneD, K.grass[0], V.cliffD, 2);
  farMass(w, 33.5, 3, 6.0, 54.0, 7, 44.0, V.ramD, K.grass[1], V.stoneD, 2);
  farMass(w, 39.0, 8, 6.0, 54.0, 14, 40.0, V.cliff, K.grass[2], V.cliffD, 3);
  // Dense lush bamboo forest & autumn golden oaks blanketing the entire opposite riverbank right down to the water's edge!
  grove(c, 30.1, 18.2, 43.0, 38.0, 68, 41, [5.2, 8.4]);
  grove(c, 30.1, 6.5, 43.0, 13.4, 38, 42, [5.0, 7.6]);
  grove(c, 17.6, 6.6, 28.5, 11.6, 26, 28, [4.6, 6.6]);
  oak(w, 32.5, 11.2, 7.2, { seed: 91, bark: 0x4a3c30, dark: 0x30261e, leaf: 0xb2842e, leafTop: 0xd8a640, low: 0.42, width: 1.15, vines: 0 });
  oak(w, 35.8, 23.0, 6.8, { seed: 92, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x647a36, leafTop: 0x869e48, low: 0.42, width: 1.1, vines: 0 });
  oak(w, 34.0, 34.5, 6.4, { seed: 93, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x9c7630, leafTop: 0xc29842, low: 0.42, width: 1.05, vines: 0 });

  // ---- B. Far-West & Southwest Endless Terraced Golden Wheat Sea (x = -56.0..-23.0, z = 11.0..44.0) ----
  farMass(w, -56.0, -2, 11.0, -45.5, 0, 44.0, V.earthD, K.grass[0], V.earthD, 1);
  // Stepped golden wheat terraces extending all the way past the left/bottom-left camera frustum!
  wheatBed(c, C(-44.0), C(18.4), C(-33.5), C(22.0), 10, goldCrop, ['+z', '+x'], 1);
  wheatBed(c, C(-32.4), C(18.4), C(-23.6), C(22.0), 9, warmCrop, ['+z', '+x'], 1);
  wheatBed(c, C(-44.0), C(11.4), C(-34.0), C(13.6), 9, warmCrop, ['+z', '+x'], 1);
  wheatBed(c, C(-33.0), C(11.4), C(-23.8), C(13.6), 8, goldCrop, ['+z', '+x'], 1);
  wheatBed(c, C(-44.0), C(27.4), C(-32.5), C(32.0), 7, goldCrop, ['+z', '+x'], 0);
  wheatBed(c, C(-31.2), C(27.4), C(-23.5), C(32.0), 7, warmCrop, ['+z', '+x'], 0);
  wheatBed(c, C(-22.0), C(32.4), C(-11.0), C(37.5), 6, goldCrop, ['+z', '+x'], 0);
  // Subtle low wheat stubble continuation south of Pavilion & Xudu Road (y <= 4, NEVER clips camera!)
  farMass(w, -56.0, -2, 39.2, 12.8, -1, 50.0, HC.earthD, STUBBLE.summer[0], HC.earthD, 1);
  // Distant western hillside behind wheatfields
  farMass(w, -56.0, 0, 9.0, -45.5, 9, 28.0, V.ramD, K.grass[1], V.earthD, 2);
  oak(w, -36.5, 11.0, 6.4, { seed: 94, bark: 0x4a3c30, dark: 0x30261e, leaf: 0xa27c30, leafTop: 0xc89e40, low: 0.42, width: 1.05, vines: 0 });
  rick(frame(c.w, -28.0, 20.2, 0), 0, 0, 14, 8, 20);

  // ---- C. Far-West & Northwest Mount Song Bamboo Foothills (x = -56.0..-33.8, z = -26.0..12.0) ----
  farMass(w, -56.0, -2, -26.0, -45.5, 0, 12.0, V.cliffD, K.grass[0], V.cliffD, 1);
  farMass(w, -56.0, 0, -26.0, -37.0, 11, -5.8, V.cliff, K.grass[1], V.cliffD, 3);
  farMass(w, -56.0, 0, -26.0, -44.0, 16, 4.0, V.cliff, K.grass[0], V.cliffD, 3);
  // Dense northern & far-west bamboo forest framing North Valley (strictly north/west of walkable roads -> ZERO occlusion!)
  grove(c, -45.0, -15.5, -26.8, -6.4, 44, 30, [5.0, 8.2]);
  grove(c, -45.5, -5.0, -35.5, 9.5, 36, 31, [4.8, 7.6]);
  oak(w, -36.0, -8.5, 6.8, { seed: 95, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x8e6e2c, leafTop: 0xb6923c, low: 0.42, width: 1.05, vines: 0 });
  pine(w, -40.5, -13.0, 7.6, 0x46382c, 0x324c32, 0x486a44, { seed: 96 });
  // Low natural boulders on dividing shoulders (never blocks camera!)
  stoneCluster(c, C(-20.4), C(11.4));
  stoneCluster(c, C(-27.2), C(11.2));
}

// ------------------------------------------------------------------ Dynamic 3-State Physical Roadblock & Banner Overlays
function bannerPalette(trailId: string): { cloth: number; trim: number } {
  switch (trailId) {
    case 's0': return { cloth: 0xc89a38, trim: 0x6e4a18 };
    case 's1': return { cloth: 0x9c3228, trim: 0xdca048 };
    case 's2': return { cloth: 0x4a6678, trim: 0xb6d0d8 };
    case 's3': return { cloth: 0x8c3a28, trim: 0xd4a450 };
    case 's4': return { cloth: 0x3a404c, trim: 0xd8d2c2 };
    case 'n0': return { cloth: 0x8c724a, trim: 0x4a3822 };
    case 'n1': return { cloth: 0x3a6444, trim: 0x98c494 };
    case 'n2': return { cloth: 0x32363e, trim: 0xc89c46 };
    case 'n3': return { cloth: 0x34404c, trim: 0xc4ccd4 };
    default:   return { cloth: 0x342f2a, trim: 0xe6be60 };
  }
}

/** Build the runtime 3-state physical overlay for one natural trail (NO glowing portals!):
 *  - 'locked': realistic Mount Song valley physical obstacle (overturned wooden farm cart, fallen arch bricks, broken bridge planks,
 *              moored dock rope-and-crate barrier, military timber barricade, or fallen mountain cliff boulders)
 *  - 'active': road open + warm lit roadside milepost lantern + weathered faction banner
 *  - 'cleared': road open + calm warm lantern + diagonally cleaved banner stump & fallen cloth! */
export function buildTrailStateMesh(trail: HideoutTrail, state: ChapterState): THREE.Group {
  const vw = new VoxWorld(CELL);
  const pal = bannerPalette(trail.id);
  const g = new THREE.Group();

  // 1. Valley-authentic physical roadblock at blockPos (ONLY when locked)
  if (state === 'locked') {
    const bx = C(trail.blockPos[0]), bz = C(trail.blockPos[1]);
    const alongZ = trail.dir === 'w' || trail.dir === 'e';
    if (trail.mode === 'gauntlet' || trail.id === 's4' || trail.id === 'n3') {
      // Craggy weathered Mount Song limestone landslide boulders + wooden prohibition post
      vw.box(bx - 18, 0, bz - 6, bx + 18, 7, bz + 6, V.cliffD);
      vw.box(bx - 14, 8, bz - 5, bx - 1, 13, bz + 4, V.cliff);
      vw.box(bx + 2, 8, bz - 4, bx + 14, 11, bz + 4, V.cliffL);
      vw.box(bx - 11, 14, bz - 3, bx - 3, 15, bz + 2, K.grass[0]);
      vw.box(bx - 1, 0, bz - 1, bx + 1, 21, bz + 1, V.woodL);
      vw.box(bx + 2, 14, bz - 1, bx + 6, 19, bz + 1, 0xa82e24);
    } else if (trail.id === 's1') {
      // Fallen weathered blue-brick masonry & charred roof timber blocking Luoyang arch road
      vw.box(bx - 5, 0, bz - 22, bx + 5, 8, bz + 22, K.brick);
      vw.box(bx - 4, 9, bz - 18, bx + 4, 12, bz + 16, K.brickL);
      vw.box(bx - 2, 13, bz - 12, bx + 3, 15, bz + 10, V.woodD);
    } else if (trail.id === 's2') {
      // Washed-out bridge repair timbers & piled river stones before the Bamboo Stream bridge
      vw.box(bx - 5, 0, bz - 22, bx + 5, 6, bz + 22, V.stoneD);
      vw.box(bx - 4, 7, bz - 20, bx + 4, 12, bz + 18, V.plank);
      vw.box(bx - 3, 13, bz - 12, bx + 2, 15, bz + 12, V.woodL);
    } else if (trail.id === 's3') {
      // River dock wooden rope-barrier posts, hemp cargo crates & taut mooring boom
      for (const dz of [-18, 18]) {
        vw.box(bx - 3, 0, bz + dz - 3, bx + 3, 14, bz + dz + 3, V.post);
        vw.box(bx - 4, 9, bz + dz - 4, bx + 4, 11, bz + dz + 4, HC.rope);
      }
      vw.box(bx - 1, 9, bz - 16, bx + 1, 11, bz + 16, HC.rope);
      vw.box(bx - 4, 0, bz - 10, bx + 4, 7, bz - 2, V.wood);
      vw.box(bx - 3, 0, bz + 2, bx + 4, 8, bz + 10, HC.hemp);
    } else if (trail.id === 'n2') {
      // Han wooden military chevaux-de-frise (拒马) with timber beam & iron tips
      const rx = alongZ ? 5 : 19, rz = alongZ ? 19 : 5;
      vw.box(bx - rx, 6, bz - rz, bx + rx, 11, bz + rz, V.woodL);
      for (let i = -3; i <= 3; i += 2) {
        const ox = alongZ ? 0 : i * 5, oz = alongZ ? i * 5 : 0;
        vw.box(bx + ox - 2, 0, bz + oz - 2, bx + ox + 2, 15, bz + oz + 2, V.post);
        vw.box(bx + ox - 1, 16, bz + oz - 1, bx + ox + 1, 20, bz + oz + 1, 0x9aa4b0);
      }
      vw.box(bx - 2, 7, bz - 5, bx + 3, 13, bz + 5, 0x9c2e24);
    } else {
      // Felled mountain cedar & moss-draped rocks (n1 Poison glen etc.)
      const rx = alongZ ? 5 : 18, rz = alongZ ? 18 : 5;
      vw.box(bx - rx, 0, bz - rz, bx + rx, 7, bz + rz, V.stoneD);
      vw.box(bx - rx + 1, 8, bz - rz + 2, bx + rx - 1, 12, bz + rz - 2, V.wood);
      vw.box(bx - 3, 13, bz - 6, bx + 3, 14, bz + 6, V.moss);
    }
  }

  // 2. Roadside Milepost Lantern + Faction Banner beside signPos
  const sx = C(trail.signPos[0]), sz = C(trail.signPos[1]);
  const fx = sx + (trail.dir === 'w' ? -10 : 10), fz = sz;
  // Warm paper-lantern cap atop stone milepost (unified warm glow when active, soft ivory when cleared, unlit when locked)
  const lanCol = state === 'active' ? 0xffd888 : state === 'cleared' ? 0xded8c8 : 0x504a42;
  vw.box(sx - 2, 17, sz - 2, sx + 2, 22, sz + 2, lanCol, state === 'locked' ? 0 : 1);
  vw.box(sx - 3, 23, sz - 3, sx + 3, 24, sz + 3, V.woodD);

  // Stone banner socket & 3-state cloth banner
  vw.box(fx - 3, 0, fz - 3, fx + 3, 3, fz + 3, V.stoneD);
  if (state === 'cleared') {
    vw.box(fx - 1, 4, fz - 1, fx + 1, 11, fz + 1, V.woodD);
    vw.box(fx, 12, fz - 1, fx + 1, 13, fz + 1, V.woodL);
    vw.box(fx - 1, 8, fz - 2, fx + 2, 9, fz + 2, 0xa82a24);
    vw.box(fx + 4, 0, fz + 2, fx + 14, 1, fz + 4, V.woodD);
    vw.box(fx + 6, 0, fz + 4, fx + 13, 1, fz + 8, pal.cloth);
    vw.box(fx + 8, 1, fz + 5, fx + 11, 1, fz + 7, pal.trim);
  } else {
    const clothCol = state === 'locked' ? mixC(pal.cloth, 0x3e3a34, 0.55) : pal.cloth;
    const trimCol = state === 'locked' ? mixC(pal.trim, 0x3e3a34, 0.55) : pal.trim;
    vw.box(fx - 1, 4, fz - 1, fx + 1, 29, fz + 1, V.post);
    vw.box(fx - 5, 26, fz, fx + 5, 28, fz + 1, V.woodD);
    vw.box(fx - 4, 14, fz + 1, fx + 4, 25, fz + 1, clothCol);
    vw.box(fx - 4, 14, fz + 1, fx + 4, 16, fz + 1, trimCol);
    vw.box(fx - 1, 18, fz + 2, fx + 1, 22, fz + 2, trimCol);
  }

  for (const m of vw.build({ rim: 0.22, edge: 0.14, ground: true })) {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }

  // Restrained warm dusk lantern pool at open mileposts
  if (state !== 'locked') {
    const l = new THREE.PointLight(
      state === 'active' ? 0xffc670 : 0xdec89c,
      state === 'active' ? 1.65 : 0.85,
      state === 'active' ? 7.2 : 4.8,
      1.7,
    );
    l.position.set(trail.signPos[0], 1.75, trail.signPos[1] + 0.35);
    g.add(l);
  }

  return g;
}

// ------------------------------------------------------------------ Cohesive Valley Atmosphere & Subtle Local Life Controller
function lerpHex(a: number, b: number, k: number): number {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * k) << 16) | (Math.round(ag + (bg - ag) * k) << 8) | Math.round(ab + (bb - ab) * k);
}

function distToRect(x: number, z: number, r: TrailRect): number {
  const dx = Math.max(r.x0 - x, 0, x - r.x1);
  const dz = Math.max(r.z0 - z, 0, z - r.z1);
  return Math.hypot(dx, dz);
}

/** Keeps the entire expanded Hideout Valley in ONE cohesive Mount Song atmosphere (zero jarring biome lighting whiplash!),
 *  while tracking the active trail, drifting gentle valley micro-life particles (wheat dust, bamboo leaves, river fireflies),
 *  and playing restrained spatial nature cues. */
export class HideoutTrailAtmosphere {
  private baseMood: Mood;
  private curMood: Mood;
  private baseWeather: 'none' | 'rain' | 'storm';
  private lastWeatherSound: 'none' | 'rain' | 'storm';
  private domTrail: HideoutTrail | null = null;
  private lastZoneId = '';
  private motifT = 2.0;
  private appliedSubtle = false;

  constructor(baseMood: Mood, baseWeather: 'none' | 'rain' | 'storm' = 'none') {
    this.baseMood = {
      ...baseMood,
      earth: [...baseMood.earth],
      skyDisc: baseMood.skyDisc ? [...baseMood.skyDisc] : undefined,
      skyDiscCol: baseMood.skyDiscCol ? [...baseMood.skyDiscCol] : undefined,
      moonPos: baseMood.moonPos ? [...baseMood.moonPos] : undefined,
    };
    this.curMood = {
      ...this.baseMood,
      earth: [...this.baseMood.earth],
      skyDisc: this.baseMood.skyDisc ? [...this.baseMood.skyDisc] : undefined,
      skyDiscCol: this.baseMood.skyDiscCol ? [...this.baseMood.skyDiscCol] : undefined,
    };
    this.baseWeather = baseWeather;
    this.lastWeatherSound = baseWeather;
  }

  dominantTrail(): HideoutTrail | null {
    return this.domTrail;
  }

  update(heroX: number, heroZ: number, dt: number, unlockedIds: ReadonlySet<string>, instant = false) {
    const inSouthValley = heroZ > 11.4;
    const inNorthValley = heroX < -15.2 && heroZ < 9.8;
    const outBlend = inSouthValley
      ? Math.max(0, Math.min(1, (heroZ - 11.4) / 3.2))
      : inNorthValley
        ? Math.max(0, Math.min(1, (-15.2 - heroX) / 3.4))
        : 0;

    // Gentle valley micro-life particles near nearby trails (wheat dust, bamboo leaves, river fireflies)
    if (outBlend > 0.05) {
      for (const t of HIDEOUT_TRAILS) {
        if (distToRect(heroX, heroZ, t.corridor) > 14) continue;
        if (t.localParticles.length) ambientTick(t.localParticles, dt);
      }
    }

    if (outBlend <= 0.001 && !this.appliedSubtle) {
      this.domTrail = null;
      return;
    }

    let bestW = 0;
    let bestTrail: HideoutTrail | null = null;
    if (outBlend > 0.001) {
      let sum = 0;
      const raw: number[] = [];
      for (const t of HIDEOUT_TRAILS) {
        if (inSouthValley && t.route !== 'south') { raw.push(0); continue; }
        if (inNorthValley && t.route !== 'north') { raw.push(0); continue; }
        const d = distToRect(heroX, heroZ, t.corridor);
        const w = Math.exp(-(d * d) / (4.4 * 4.4));
        raw.push(w);
        sum += w;
      }
      if (sum > 1e-5) {
        for (let i = 0; i < HIDEOUT_TRAILS.length; i++) {
          const nw = (raw[i] / sum) * outBlend;
          if (nw > bestW) { bestW = nw; bestTrail = HIDEOUT_TRAILS[i]; }
        }
      }
    }

    // Subtle poetic valley breath (<= 5% gentle warmth/mist nudge around baseMood — NEVER a hard style switch!)
    const mistAdd = bestTrail ? bestTrail.mistBoost * bestW : 0;
    const warm = bestTrail ? bestTrail.warmShift * bestW : 0;
    const tgtMistA = (this.baseMood.mistA ?? 0.08) + mistAdd;
    const tgtFog = warm > 0
      ? lerpHex(this.baseMood.fog, 0x9c7450, warm)
      : lerpHex(this.baseMood.fog, 0x5c727a, -warm);

    const k = instant ? 1 : Math.min(1, 1 - Math.exp(-dt * 2.5));
    this.curMood.fog = lerpHex(this.curMood.fog, tgtFog, k);
    this.curMood.mistA = (this.curMood.mistA ?? 0.08) + (tgtMistA - (this.curMood.mistA ?? 0.08)) * k;
    applyMood(this.curMood);
    GRADE.exposure = this.curMood.exposure ?? 1.22;
    GRADE.bloomThreshold = this.curMood.bloomT ?? 1.18;
    this.appliedSubtle = outBlend > 0.001 || Math.abs((this.curMood.mistA ?? 0.08) - (this.baseMood.mistA ?? 0.08)) > 0.0005;
    this.domTrail = bestW > 0.35 ? bestTrail : null;

    if (bestTrail && bestW > 0.50) {
      if (bestTrail.id !== this.lastZoneId) {
        this.lastZoneId = bestTrail.id;
        this.motifT = 1.0;
      }
      this.motifT -= dt;
      if (this.motifT <= 0) {
        const m = bestTrail.soundMotif;
        cue(m.cue, m.vol * (unlockedIds.has(bestTrail.id) ? 1 : 0.5));
        this.motifT = m.minGap + Math.random() * (m.maxGap - m.minGap);
      }
    } else {
      this.lastZoneId = '';
    }
  }

  dispose() {
    if (this.lastWeatherSound !== this.baseWeather) {
      this.lastWeatherSound = this.baseWeather;
      audio.setWeatherSound(this.baseWeather);
    }
  }
}
