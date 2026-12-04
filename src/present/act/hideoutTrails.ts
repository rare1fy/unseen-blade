// 断碑古窑无缝外拓 · 嵩山南麓山谷大地图（feat/chapter-crossroads v4）：
//   · 野外彻底去「室内地板」：嵩南/嵩西岔口与各条山路采用自然黄土泥地与草皮渐变过渡，仅沿官道中轴零星铺设错落旧青石踏步；
//   · 醒目路间实体地貌分割：拉宽相邻岔路间距至 2.8m–6.2m（成片抬高梯级麦田+木篱、礁石芦苇岬角+渔棚、4.8m 山石分水岭、
//     石岸深涧小溪、夯土军营木栅高坎、4.0m 岩崖山脊，以及南北谷间高耸山石分水脊）；东西河岸修出自然凹凸河湾；
//   · 北谷登山石阶劈开真实 V 形山口峡谷，背后层层垒起高耸嵩山岩峰、苍松与竹海，绝无楼梯撞平墙；
//   · 入口出发光圈 + 醒目封关锁态：所有已开放岔路尽头地面铺设呼吸脉冲的 3D 体素八角出发光圈与上升微粒；
//     未开放岔路满路宽竖起高对比交叉原木拒马栅栏与朱红封关横木，岔口远视即清晰展示未开放锁标与解锁条件。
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
  /** Ground departure ring center when unlocked (metres, clearly visible before triggering!) */
  ringPos: [number, number];
  /** Walkable road segment belonging to this trail */
  corridor: TrailRect;
  /** Trail-end trigger box: walking into the departure ring departs straight into this chapter! */
  trigger: TrailRect;
  departYaw: number;
  title: string;
  boss: string;
  sub: string;
  lockHint: string;
  gateColor: number;
  accentHex: string;
  mistBoost: number;
  warmShift: number;
  localParticles: Ambient[];
  weatherSound: 'none' | 'rain' | 'storm';
  soundMotif: { cue: Cue; vol: number; minGap: number; maxGap: number };
}

// ------------------------------------------------------------------ 11 Well-Separated Natural Roads (6 South + 5 North)
export const SOUTH_FORK_HUB = { x0: -4.8, x1: 5.2, z0: 11.4, z1: 27.6 };
export const NORTH_FORK_HUB = { x0: -23.0, x1: -15.2, z0: -6.4, z1: 10.6 };

export const HIDEOUT_TRAILS: readonly HideoutTrail[] = [
  // ---- SOUTH VALLEY ROADS (walk seamlessly out of Hideout South Gate z = 10.6 into 嵩南古驿岔口) ----
  {
    id: 's0', route: 'south', region: 0, mode: 'chapter', dir: 'w',
    signPos: [-7.2, 13.1],
    blockPos: [-8.4, 15.3], blockHalf: [0.95, 1.85],
    ringPos: [-20.8, 15.3],
    corridor: { x0: -23.5, x1: -4.8, z0: 13.6, z1: 17.0 },
    trigger: { x0: -24.5, x1: -20.0, z0: 13.4, z1: 17.2 },
    departYaw: -Math.PI * 0.5,
    title: '一 · 颍川残村', boss: '雷公渠帅 · 石雷', sub: '焦土雷雨 · 麦田破庙',
    lockHint: '此路已通', gateColor: 0xffd268, accentHex: '#f4c058',
    mistBoost: 0.0, warmShift: 0.04,
    localParticles: [
      { kind: 'leaves', color: 0xd0a852, rate: 2.6, area: { x0: -23.0, z0: 12.8, x1: -5.5, z1: 17.6 } },
      { kind: 'dust', color: 0xd8c292, rate: 3.4, area: { x0: -23.0, z0: 12.8, x1: -5.5, z1: 17.6 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'whoosh', vol: 0.12, minGap: 7.5, maxGap: 12.5 },
  },
  {
    id: 's1', route: 'south', region: 1, mode: 'chapter', dir: 'w',
    signPos: [-6.0, 23.5],
    blockPos: [-8.4, 25.7], blockHalf: [0.95, 1.85],
    ringPos: [-20.8, 25.7],
    corridor: { x0: -23.5, x1: -4.8, z0: 24.0, z1: 27.4 },
    trigger: { x0: -24.5, x1: -20.0, z0: 23.8, z1: 27.6 },
    departYaw: -Math.PI * 0.5,
    title: '二 · 洛阳余烬', boss: '飞熊铁屠 · 阎虎', sub: '焦柱生烟 · 烈火铸钱',
    lockHint: '先斩石雷 · 开洛阳道', gateColor: 0xffa852, accentHex: '#f2a04e',
    mistBoost: 0.01, warmShift: 0.06,
    localParticles: [
      { kind: 'embers', color: 0xff8a38, rate: 2.2, area: { x0: -13.8, z0: 22.8, x1: -9.0, z1: 26.8 }, y: [0.3, 2.2] },
      { kind: 'dust', color: 0xc8b294, rate: 2.8, area: { x0: -23.0, z0: 23.4, x1: -6.0, z1: 27.8 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'fire', vol: 0.14, minGap: 6.8, maxGap: 11.5 },
  },
  {
    id: 's2', route: 'south', region: 2, mode: 'chapter', dir: 'e',
    signPos: [6.4, 13.1],
    blockPos: [8.8, 15.3], blockHalf: [0.95, 1.85],
    ringPos: [21.4, 15.3],
    corridor: { x0: 5.2, x1: 23.6, z0: 13.6, z1: 17.0 },
    trigger: { x0: 20.6, x1: 24.6, z0: 13.4, z1: 17.2 },
    departYaw: Math.PI * 0.5,
    title: '三 · 下邳寒沼', boss: '泣血医官 · 封寒', sub: '泗水灌城 · 冬雾浸骨',
    lockHint: '先斩阎虎 · 开下邳水路', gateColor: 0x9ce2f2, accentHex: '#92d8ea',
    mistBoost: 0.025, warmShift: -0.03,
    localParticles: [
      { kind: 'leaves', color: 0x7ca258, rate: 2.4, area: { x0: 12.0, z0: 12.2, x1: 24.5, z1: 17.8 } },
      { kind: 'fireflies', color: 0xcce8b0, rate: 2.2, area: { x0: 13.0, z0: 12.8, x1: 23.5, z1: 17.6 }, y: [0.25, 1.9] },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'splash', vol: 0.14, minGap: 6.5, maxGap: 11.0 },
  },
  {
    id: 's3', route: 'south', region: 3, mode: 'chapter', dir: 'e',
    signPos: [6.4, 23.5],
    blockPos: [8.8, 25.7], blockHalf: [0.95, 1.85],
    ringPos: [20.4, 25.7],
    corridor: { x0: 5.2, x1: 22.8, z0: 24.0, z1: 27.4 },
    trigger: { x0: 19.6, x1: 23.6, z0: 23.8, z1: 27.6 },
    departYaw: Math.PI * 0.5,
    title: '四 · 锁江乌林', boss: '水师督军 · 周默', sub: '铁索连环 · 一江烈火',
    lockHint: '先斩封寒 · 开乌林渡口', gateColor: 0xffbe68, accentHex: '#f4b460',
    mistBoost: 0.02, warmShift: 0.02,
    localParticles: [
      { kind: 'fireflies', color: 0xe6d496, rate: 2.4, area: { x0: 12.5, z0: 23.5, x1: 23.0, z1: 28.4 }, y: [0.25, 2.0] },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'splash', vol: 0.13, minGap: 7.0, maxGap: 11.5 },
  },
  {
    id: 's4', route: 'south', region: 4, mode: 'chapter', dir: 's',
    signPos: [-6.8, 28.8],
    blockPos: [-4.6, 29.0], blockHalf: [1.9, 0.9],
    ringPos: [-4.6, 31.6],
    corridor: { x0: -6.4, x1: -2.8, z0: 28.0, z1: 33.2 },
    trigger: { x0: -6.6, x1: -2.6, z0: 31.0, z1: 34.2 },
    departYaw: 0,
    title: '五 · 许都深雪', boss: '司空长史 · 崔玄', sub: '深宅落雪 · 终局听刀',
    lockHint: '先斩周默 · 赴许都雪夜', gateColor: 0xeef0e4, accentHex: '#e4e6d8',
    mistBoost: 0.015, warmShift: -0.02,
    localParticles: [
      { kind: 'leaves', color: 0xc8a458, rate: 2.2, area: { x0: -8.2, z0: 27.0, x1: -1.6, z1: 34.0 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'whoosh', vol: 0.12, minGap: 7.5, maxGap: 12.0 },
  },
  {
    id: 's_gauntlet', route: 'south', region: 0, mode: 'gauntlet', dir: 's',
    signPos: [6.8, 28.8],
    blockPos: [4.6, 29.0], blockHalf: [1.9, 0.9],
    ringPos: [4.6, 31.6],
    corridor: { x0: 2.8, x1: 6.4, z0: 28.0, z1: 33.2 },
    trigger: { x0: 2.6, x1: 6.6, z0: 31.0, z1: 34.2 },
    departYaw: 0,
    title: '终 · 千里独行', boss: '南道五关 · 一命连战', sub: '孤刃贯五关 · 硬核滚雪球',
    lockHint: '斩尽南道五首领解封', gateColor: 0xffd86e, accentHex: '#ffdc76',
    mistBoost: 0.01, warmShift: 0.03,
    localParticles: [
      { kind: 'dust', color: 0xe0c48a, rate: 2.6, area: { x0: 2.0, z0: 27.0, x1: 8.0, z1: 34.0 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'exitChime', vol: 0.14, minGap: 8.5, maxGap: 13.0 },
  },

  // ---- NORTH VALLEY ROADS (walk seamlessly west through Hideout West Fence x = -15.0 into 嵩西竹林山谷) ----
  {
    id: 'n0', route: 'north', region: 0, mode: 'chapter', dir: 'w',
    signPos: [-28.8, -6.6],
    blockPos: [-25.2, -4.6], blockHalf: [0.95, 1.65],
    ringPos: [-32.6, -4.6],
    corridor: { x0: -35.0, x1: -23.0, z0: -6.2, z1: -3.0 },
    trigger: { x0: -36.0, x1: -31.8, z0: -6.4, z1: -2.8 },
    departYaw: -Math.PI * 0.5,
    title: '北一 · 荒驿官道', boss: '镇驿百夫长 · 厉锋', sub: '枯苇寒风 · 官军捉夫',
    lockHint: '北道已开', gateColor: 0xf2d084, accentHex: '#ecc87c',
    mistBoost: 0.01, warmShift: 0.0,
    localParticles: [
      { kind: 'leaves', color: 0xb69c64, rate: 2.4, area: { x0: -35.0, z0: -6.6, x1: -23.2, z1: -2.6 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'whoosh', vol: 0.12, minGap: 7.5, maxGap: 12.0 },
  },
  {
    id: 'n1', route: 'north', region: 1, mode: 'chapter', dir: 'w',
    signPos: [-26.8, 0.7],
    blockPos: [-25.2, 2.7], blockHalf: [0.95, 1.6],
    ringPos: [-32.6, 2.7],
    corridor: { x0: -35.0, x1: -23.0, z0: 1.2, z1: 4.2 },
    trigger: { x0: -36.0, x1: -31.8, z0: 1.0, z1: 4.4 },
    departYaw: -Math.PI * 0.5,
    title: '北二 · 毒雾药坞', boss: '鬼药师 · 殷毒', sub: '碧毒翻沼 · 寻踪杜五',
    lockHint: '先斩厉锋 · 探北谷药坞', gateColor: 0x9ce4a8, accentHex: '#94dca0',
    mistBoost: 0.025, warmShift: -0.02,
    localParticles: [
      { kind: 'fireflies', color: 0xa6e098, rate: 2.8, area: { x0: -34.8, z0: 0.4, x1: -23.2, z1: 4.6 }, y: [0.25, 2.0] },
      { kind: 'leaves', color: 0x6c904c, rate: 2.2, area: { x0: -34.8, z0: 0.4, x1: -23.2, z1: 4.6 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'splash', vol: 0.12, minGap: 7.0, maxGap: 11.5 },
  },
  {
    id: 'n2', route: 'north', region: 2, mode: 'chapter', dir: 'w',
    signPos: [-26.8, 7.2],
    blockPos: [-25.2, 9.2], blockHalf: [0.95, 1.5],
    ringPos: [-32.6, 9.2],
    corridor: { x0: -35.0, x1: -23.0, z0: 7.8, z1: 10.6 },
    trigger: { x0: -36.0, x1: -31.8, z0: 7.6, z1: 10.8 },
    departYaw: -Math.PI * 0.5,
    title: '北三 · 铁甲军寨', boss: '虎贲校尉 · 铁镇', sub: '虎贲连营 · 寒刃铸兵',
    lockHint: '先斩殷毒 · 破铁甲军寨', gateColor: 0xf4bc6c, accentHex: '#eeb464',
    mistBoost: 0.01, warmShift: 0.02,
    localParticles: [
      { kind: 'embers', color: 0xee9638, rate: 2.0, area: { x0: -33.6, z0: 6.2, x1: -28.0, z1: 9.8 }, y: [0.3, 2.0] },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'bladeRing', vol: 0.12, minGap: 7.5, maxGap: 12.0 },
  },
  {
    id: 'n3', route: 'north', region: 3, mode: 'chapter', dir: 'n',
    signPos: [-15.9, -8.6],
    blockPos: [-18.2, -7.2], blockHalf: [1.65, 0.85],
    ringPos: [-18.2, -12.4],
    corridor: { x0: -19.8, x1: -16.6, z0: -14.0, z1: -6.4 },
    trigger: { x0: -20.0, x1: -16.4, z0: -14.8, z1: -11.8 },
    departYaw: Math.PI,
    title: '北四 · 函谷玄台', boss: '监军太尉 · 谢渊', sub: '雄关雪压 · 黑白棋局',
    lockHint: '先斩铁镇 · 登函谷玄台', gateColor: 0xd8e4f0, accentHex: '#d0dce8',
    mistBoost: 0.02, warmShift: -0.02,
    localParticles: [
      { kind: 'leaves', color: 0x8ea660, rate: 2.2, area: { x0: -20.8, z0: -14.5, x1: -15.8, z1: -6.0 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'whoosh', vol: 0.12, minGap: 7.5, maxGap: 12.0 },
  },
  {
    id: 'n_gauntlet', route: 'north', region: 0, mode: 'gauntlet', dir: 'n',
    signPos: [-28.0, -9.2],
    blockPos: [-26.0, -7.2], blockHalf: [1.65, 0.85],
    ringPos: [-26.0, -12.4],
    corridor: { x0: -27.6, x1: -24.4, z0: -14.0, z1: -6.4 },
    trigger: { x0: -27.8, x1: -24.2, z0: -14.8, z1: -11.8 },
    departYaw: Math.PI,
    title: '终 · 北道千里', boss: '北境四关 · 一命连战', sub: '寒刃穿北境 · 硬核连战',
    lockHint: '斩尽北道四首领解封', gateColor: 0xffd86e, accentHex: '#ffdc76',
    mistBoost: 0.015, warmShift: 0.01,
    localParticles: [
      { kind: 'leaves', color: 0x708c4a, rate: 2.0, area: { x0: -28.4, z0: -14.5, x1: -23.8, z1: -6.0 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'exitChime', vol: 0.14, minGap: 8.5, maxGap: 13.0 },
  },
];

export const trailById = (id: string) => HIDEOUT_TRAILS.find(t => t.id === id);

/** Whether (x, z) lies inside walkable roads, river, wheat plots, or landmark footprints (keeps stray weeds clean). */
export function isOnHideoutTrail(x: number, z: number): boolean {
  if (x >= SOUTH_FORK_HUB.x0 - 0.5 && x <= SOUTH_FORK_HUB.x1 + 0.5 && z >= SOUTH_FORK_HUB.z0 - 0.5 && z <= SOUTH_FORK_HUB.z1 + 0.5) return true;
  if (x >= NORTH_FORK_HUB.x0 - 0.5 && x <= NORTH_FORK_HUB.x1 + 0.5 && z >= NORTH_FORK_HUB.z0 - 0.5 && z <= NORTH_FORK_HUB.z1 + 0.5) return true;
  if (x >= 12.6 && x <= 30.8 && z >= 12.4) return true; // broad meandering river
  if (x >= -46.0 && x <= -5.0 && z >= 17.2 && z <= 23.8) return true; // standing golden wheat terraces
  if (x >= -46.0 && x <= -23.5 && z >= 11.2 && z <= 40.0) return true; // far-west wheat sea
  if (x >= -11.0 && x <= -7.2 && z >= 28.0 && z <= 32.0) return true; // farewell pavilion footprint
  if (x >= 15.2 && x <= 20.8 && z >= 9.4 && z <= 13.2) return true; // waterwheel mill roof footprint
  if (x >= -13.4 && x <= -10.4 && z >= 22.6 && z <= 28.6) return true; // brick road-arch footprint
  if (x >= -28.4 && x <= -16.0 && z >= -26.0 && z <= -13.0) return true; // Hangu & North Gauntlet cliff stairs
  if (x >= 7.0 && x <= 12.4 && z >= 18.2 && z <= 22.6) return true; // riverside fisherman shed
  for (const t of HIDEOUT_TRAILS) {
    if (x >= t.corridor.x0 - 0.6 && x <= t.corridor.x1 + 0.6 && z >= t.corridor.z0 - 0.6 && z <= t.corridor.z1 + 0.6) return true;
  }
  return false;
}

// ------------------------------------------------------------------ Unified Mount Song Wilderness Palette
const V = {
  pave: K.pave, paveL: K.paveL, paveD: K.paveD, paveJ: K.paveJ,
  stone: K.stone, stoneL: K.stoneL, stoneD: K.stoneD,
  track: HC.track, trackD: HC.trackD, earth: K.earth, earthL: K.earthL, earthD: K.earthD,
  soil: HC.soil, soilD: HC.soilD, ram: HC.ram, ramD: HC.ramD, ramL: HC.ramL,
  cliff: 0x767064, cliffL: 0x8e877a, cliffD: 0x58534a,
  moss: 0x5c683c, mossL: 0x6f7c48, mossD: 0x485430,
  water: 0x386a64, bed: 0x1c3432,
  wood: HC.wood, woodL: HC.woodL, woodD: HC.woodD, plank: HC.plank, post: HC.post,
  goBoard: 0x3b484c, goLine: 0x5c6d72, goTrim: 0x8e7448,
  goWhite: 0xe6e2d6, goBlack: 0x222428,
  gold: 0xc89a44, goldL: 0xe8c068, ember: 0xe86420, emberL: 0xffa842,
};

/** Fast batched voxel prism via flora.plot(w).masses — zero cell-map bloat for towering peaks & +24m horizon scenery! */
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

/** Smooth organic multi-octave field noise (ZERO checkerboard square grid artifacts!). */
function wildNoise(x: number, z: number, seed: number): number {
  const s = seed * 0.73;
  const a = Math.sin(x * 0.048 + s + Math.cos(z * 0.039 - s) * 1.6);
  const b = Math.cos(z * 0.056 - s * 1.3 + Math.sin(x * 0.032 + s) * 1.4);
  const c = Math.sin((x + z) * 0.029 + s * 2.1);
  return (a * 0.48 + b * 0.34 + c * 0.18) * 0.5 + 0.5;
}

/** Natural trodden wilderness earth clearing with organic flowing loess soil & curved grassy edges (ZERO grid/tile patterns!). */
function paveWildEarth(w: VoxWorld, x0m: number, z0m: number, x1m: number, z1m: number, seed = 17) {
  const X0 = C(x0m), X1 = C(x1m), Z0 = C(z0m), Z1 = C(z1m);
  for (let x = X0; x <= X1; x++) {
    for (let z = Z0; z <= Z1; z++) {
      const edge = Math.min(x - X0, X1 - x, z - Z0, Z1 - z);
      const ne = wildNoise(x * 1.6, z * 1.6, seed + 5);
      if (edge < 3 + Math.floor(ne * 8)) continue; // organic curved grass transition
      const n = wildNoise(x, z, seed);
      const col = n < 0.32 ? K.earthD : n < 0.74 ? K.earth : n < 0.90 ? V.track : K.earthL;
      w.set(x, -1, z, col);
    }
  }
}

/** Sparse, weathered earth-blended sandstone stepping slabs along main imperial roads (subtle edges, NEVER harsh tiled squares!). */
function laySteppingStonesZ(w: VoxWorld, xc: number, z0m: number, z1m: number, hw = 7, seed = 11) {
  const Xc = C(xc), Z0 = C(z0m), Z1 = C(z1m);
  const slabA = mixC(V.pave, K.earthL, 0.38);
  const slabB = mixC(V.paveL, K.earthL, 0.32);
  const slabRim = mixC(V.paveD, K.earthD, 0.45);
  let z = Z0;
  let idx = 0;
  while (z <= Z1 - 6) {
    const len = 7 + Math.floor(hash(idx, 1, seed) * 5);
    const gap = 6 + Math.floor(hash(idx, 2, seed) * 6);
    const shiftX = Math.round((hash(idx, 3, seed) - 0.5) * 6);
    const wSlab = Math.max(5, hw + Math.round((hash(idx, 4, seed) - 0.5) * 4));
    const col = hash(idx, 5, seed) < 0.55 ? slabA : slabB;
    for (let sz = z; sz <= Math.min(Z1, z + len); sz++) {
      for (let dx = -wSlab; dx <= wSlab; dx++) {
        const border = sz === z || sz === Math.min(Z1, z + len) || dx === -wSlab || dx === wSlab;
        w.set(Xc + shiftX + dx, -1, sz, border ? slabRim : col);
      }
    }
    z += len + gap;
    idx++;
  }
}

function laySteppingStonesX(w: VoxWorld, zc: number, x0m: number, x1m: number, hd = 6, seed = 23) {
  const Zc = C(zc), X0 = C(x0m), X1 = C(x1m);
  const slabA = mixC(V.pave, K.earthL, 0.38);
  const slabB = mixC(V.paveL, K.earthL, 0.32);
  const slabRim = mixC(V.paveD, K.earthD, 0.45);
  let x = X0;
  let idx = 0;
  while (x <= X1 - 6) {
    const len = 7 + Math.floor(hash(idx, 1, seed) * 5);
    const gap = 6 + Math.floor(hash(idx, 2, seed) * 6);
    const shiftZ = Math.round((hash(idx, 3, seed) - 0.5) * 5);
    const dSlab = Math.max(4, hd + Math.round((hash(idx, 4, seed) - 0.5) * 3));
    const col = hash(idx, 5, seed) < 0.55 ? slabA : slabB;
    for (let sx = x; sx <= Math.min(X1, x + len); sx++) {
      for (let dz = -dSlab; dz <= dSlab; dz++) {
        const border = sx === x || sx === Math.min(X1, x + len) || dz === -dSlab || dz === dSlab;
        w.set(sx, -1, Zc + shiftZ + dz, border ? slabRim : col);
      }
    }
    x += len + gap;
    idx++;
  }
}

/** Packed loess dirt country road with authentic twin cart-wheel ruts & organic curved grassy shoulders (ZERO square grids!). */
function paveDirtRoad(w: VoxWorld, x0m: number, z0m: number, x1m: number, z1m: number, alongX = true, ruts = true) {
  const X0 = C(x0m), X1 = C(x1m), Z0 = C(z0m), Z1 = C(z1m);
  const mid = alongX ? Math.round((Z0 + Z1) / 2) : Math.round((X0 + X1) / 2);
  const hw = alongX ? Math.round((Z1 - Z0) / 2) : Math.round((X1 - X0) / 2);
  for (let x = X0; x <= X1; x++) {
    for (let z = Z0; z <= Z1; z++) {
      const d = Math.abs((alongX ? z : x) - mid);
      const jitter = Math.round((wildNoise(x * 1.4, z * 1.4, 27) - 0.45) * 5);
      if (d > hw - 1 + jitter) continue;
      const n = wildNoise(x, z, 43);
      let col = n < 0.35 ? K.earth : n < 0.80 ? V.track : V.earthL;
      if (d >= hw - 3) col = K.earthD;
      else if (ruts && d >= hw - 8 && d <= hw - 6) col = V.trackD;
      w.set(x, -1, z, col);
    }
  }
}

/** Cut golden wheat stubble rows at y = -1. */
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

/** Smoothly curving organic Mount Song riverbanks (continuous gentle bends — ZERO 90-degree canal steps!). */
export function riverWestX(z: number): number {
  const a = (z - 20.5) / 2.9, b = (z - 25.8) / 2.6;
  const headland = Math.exp(-(a * a)) * 2.2;
  const cove = -Math.exp(-(b * b)) * 1.0;
  const meander = Math.sin((z - 14.0) * 0.22) * 0.65;
  return 13.4 + headland + cove + meander;
}
export function riverEastX(z: number): number {
  const a = (z - 20.8) / 2.8, b = (z - 26.2) / 3.2;
  const promontory = -Math.exp(-(a * a)) * 1.8;
  const bay = Math.exp(-(b * b)) * 1.4;
  const meander = Math.cos((z - 14.0) * 0.20) * 0.75;
  return 28.8 + promontory + bay + meander;
}

/** Substantial stepped Mount Song terrain ridge / headland / field terrace matching a static solid box (ZERO phantom airwalls!). */
function mountBank(
  w: VoxWorld,
  x0m: number, z0m: number, x1m: number, z1m: number,
  maxH = 7,
  style: 'grass' | 'cliff' | 'field' | 'river' | 'camp' = 'grass',
  seed = 17,
) {
  const X0 = C(x0m), X1 = C(x1m), Z0 = C(z0m), Z1 = C(z1m);
  const W = Math.max(1, X1 - X0), D = Math.max(1, Z1 - Z0);
  const hCap = Math.max(2, maxH);

  // Raised golden wheatfield terrace with chunky rammed-earth 田埂 retaining wall!
  if (style === 'field') {
    w.box(X0, 0, Z0, X1, 3, Z1, V.ramD);
    w.box(X0 + 3, 1, Z0 + 3, X1 - 3, 3, Z1 - 3, V.soilD);
    w.box(X0, 4, Z0, X1, 4, Z0 + 2, K.grass[0]);
    w.box(X0, 4, Z1 - 2, X1, 4, Z1, K.grass[0]);
    w.box(X0, 4, Z0, X0 + 2, 4, Z1, K.grass[1]);
    w.box(X1 - 2, 4, Z0, X1, 4, Z1, K.grass[1]);
    return;
  }

  // Military stone-faced rammed-earth parapet ridge between n1 & n2!
  if (style === 'camp') {
    w.box(X0, 0, Z0, X1, 4, Z1, V.stoneD);
    w.box(X0 + 2, 5, Z0 + 2, X1 - 2, 7, Z1 - 2, V.ram);
    w.box(X0 + 3, 8, Z0 + 3, X1 - 3, 8, Z1 - 3, K.grass[1]);
    // Low timber palisade stakes along north crest (clear military divider!)
    for (let x = X0 + 8; x <= X1 - 8; x += 9) {
      w.box(x, 8, Z0 + 3, x + 2, 13, Z0 + 4, V.post);
      w.box(x, 14, Z0 + 3, x + 2, 14, Z0 + 4, V.woodL);
    }
    w.box(X0 + 8, 11, Z0 + 3, X1 - 8, 11, Z0 + 4, V.wood);
    return;
  }

  const base = style === 'cliff' ? V.cliffD : style === 'river' ? V.stoneD : V.ramD;
  const mid = style === 'cliff' ? V.cliff : style === 'river' ? V.stone : V.cliff;
  const top = style === 'cliff' ? V.cliffL : style === 'river' ? K.grass[1] : K.grass[0];
  const topAlt = style === 'cliff' ? K.grass[0] : style === 'river' ? V.moss : K.grass[2];

  const lobeCount = Math.max(3, Math.min(7, Math.round((W * D) / 700)));
  const lobes: Array<{ cx: number; cz: number; rx: number; rz: number; peak: number }> = [];
  for (let i = 0; i < lobeCount; i++) {
    const u = (i + 0.22 + hash(i, seed, 11) * 0.56) / lobeCount;
    const v = 0.25 + hash(i, seed, 23) * 0.50;
    lobes.push({
      cx: X0 + Math.round(u * W),
      cz: Z0 + Math.round(v * D),
      rx: Math.max(8, Math.round(9 + hash(i, seed, 37) * 16)),
      rz: Math.max(6, Math.round(6 + hash(i, seed, 53) * 11)),
      peak: Math.max(3, Math.round(hCap * (0.65 + hash(i, seed, 67) * 0.35))),
    });
  }

  for (let x = X0; x <= X1; x += 4) {
    for (let z = Z0; z <= Z1; z += 4) {
      const ex = Math.min(X1, x + 3), ez = Math.min(Z1, z + 3);
      const fz = (z - Z0) / D;
      const edge = Math.min(x - X0, X1 - ex, z - Z0, Z1 - ez);
      let h = edge <= 2 ? 2 : 3;
      for (const lb of lobes) {
        const dx = (x - lb.cx) / lb.rx, dz = (z - lb.cz) / lb.rz;
        const d2 = dx * dx + dz * dz;
        if (d2 < 1.05) {
          const lift = Math.round((1 - d2 / 1.05) * lb.peak);
          if (lift > h) h = lift;
        }
      }
      h = Math.min(hCap, Math.floor(h / 2) * 2 + 1);
      if (style !== 'cliff' && fz > 0.80 && h > 5) h = 5;
      const n = hash(Math.floor(x / 10), Math.floor(z / 10), seed + 5);
      w.box(x, 0, z, ex, Math.max(0, h - 1), ez, h <= 3 ? base : mid);
      w.box(x, h, z, ex, h, ez, n < 0.62 ? top : topAlt);
    }
  }
}

/** Jagged, sculptural Mount Song stepped granite crag peak (multi-spire silhouette, NEVER flat wide wedding-cake boxes!). */
function buildMountainPeak(w: W, cx: number, cz: number, rx: number, rz: number, baseY: number, peakH: number, seed: number) {
  const spires = [
    { ox: 0, oz: 0, s: 1.0, h: 1.0 },
    { ox: -rx * 0.42, oz: rz * 0.16, s: 0.64, h: 0.72 },
    { ox: rx * 0.44, oz: -rz * 0.12, s: 0.60, h: 0.66 },
  ];
  for (let si = 0; si < spires.length; si++) {
    const sp = spires[si];
    const tiers = 6;
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers;
      const shrink = Math.pow(1 - t * 0.84, 1.15) * sp.s;
      const jx = (hash(i + si * 7, seed, 1) - 0.5) * rx * 0.14;
      const jz = (hash(i + si * 7, seed, 2) - 0.5) * rz * 0.14;
      const y0 = Math.round(baseY + t * peakH * sp.h);
      const y1 = Math.round(baseY + ((i + 1) / tiers) * peakH * sp.h);
      const side = i < 2 ? V.cliffD : i < 4 ? V.cliff : V.cliffL;
      const top = i >= tiers - 2 ? V.cliffL : (i % 2 === 0 ? K.grass[1] : V.moss);
      farMass(
        w,
        cx + sp.ox + jx - rx * shrink, y0, cz + sp.oz + jz - rz * shrink,
        cx + sp.ox + jx + rx * shrink, y1, cz + sp.oz + jz + rz * shrink,
        side, top, V.cliffD, 2,
      );
    }
  }
}

/** Weathered Mount Song mountain-pass stone archway (山关石坊) crowning the summit of a climbing canyon stairway! */
function buildMountainPassArch(w: VoxWorld, cxm: number, zm: number, baseY: number, tiled = true) {
  const X = C(cxm), Z = C(zm);
  for (const dx of [-24, 24]) {
    w.box(X + dx - 4, baseY, Z - 5, X + dx + 4, baseY + 4, Z + 5, V.stoneD);
    w.box(X + dx - 3, baseY + 5, Z - 3, X + dx + 3, baseY + 34, Z + 3, V.stone);
    w.box(X + dx - 3, baseY + 18, Z - 4, X + dx + 3, baseY + 20, Z + 4, V.stoneL);
  }
  // Crossbeam & tiered charcoal-tile pass roof
  w.box(X - 28, baseY + 30, Z - 4, X + 28, baseY + 35, Z + 4, V.woodD);
  w.box(X - 10, baseY + 28, Z + 4, X + 10, baseY + 34, Z + 5, 0x2a2622);
  w.box(X - 6, baseY + 30, Z + 5, X + 6, baseY + 32, Z + 5, V.goldL);
  if (tiled) {
    w.box(X - 33, baseY + 36, Z - 8, X + 33, baseY + 38, Z + 8, HV.tileD);
    w.box(X - 28, baseY + 39, Z - 6, X + 28, baseY + 40, Z + 6, HV.tile);
    w.box(X - 22, baseY + 41, Z - 3, X + 22, baseY + 42, Z + 3, HV.tileL);
  } else {
    w.box(X - 30, baseY + 36, Z - 6, X + 30, baseY + 38, Z + 6, V.stoneL);
    w.box(X - 24, baseY + 39, Z - 4, X + 24, baseY + 40, Z + 4, V.cliffL);
  }
}

function milepost(w: VoxWorld, xm: number, zm: number) {
  const X = C(xm), Z = C(zm);
  w.box(X - 4, 0, Z - 4, X + 4, 2, Z + 4, V.stoneD);
  w.box(X - 3, 3, Z - 2, X + 3, 14, Z + 2, V.stone);
  w.box(X - 4, 15, Z - 3, X + 4, 16, Z + 3, V.stoneL);
}

// ------------------------------------------------------------------ Signature Landmarks
function buildBrickRoadArch(c: Ctx, xCenter: number, zRoad0: number, zRoad1: number) {
  const w = c.w;
  const X = C(xCenter);
  const ZN = C(zRoad0 - 0.55);
  const ZS = C(zRoad1 + 0.55);
  const pw = 6, pt = 5;
  for (const [pz, topH] of [[ZN, 36], [ZS, 32]] as const) {
    w.box(X - pw - 1, 0, pz - pt - 1, X + pw + 1, 3, pz + pt + 1, V.stoneD);
    w.box(X - pw, 4, pz - pt, X + pw, 5, pz + pt, V.stoneL);
    for (let y = 6; y <= topH; y++) for (let x = X - pw; x <= X + pw; x++) for (let z = pz - pt; z <= pz + pt; z++) w.set(x, y, z, brickAt(x + z, y));
  }
  const archZ0 = ZN + pt + 1, archZ1 = ZS - pt - 1;
  for (const [za, zb] of [[archZ0, archZ0 + 6], [archZ1 - 6, archZ1]] as const) {
    for (let y = 24; y <= 27; y++) for (let x = X - pw + 1; x <= X + pw - 1; x++) for (let z = za; z <= zb; z++) w.set(x, y, z, brickAt(x + z, y));
  }
  for (let y = 28; y <= 34; y++) for (let x = X - pw; x <= X + pw; x++) for (let z = ZN - pt; z <= ZS + pt; z++) w.set(x, y, z, brickAt(x + z, y));
  for (let z = ZN - pt + 1; z <= ZS + pt - 6; z++) {
    const ph = z < (ZN + ZS) * 0.5 ? 38 : z < ZS - 10 ? 37 : 35;
    for (let y = 35; y <= ph; y++) for (let x = X - pw + 1; x <= X + pw - 1; x++) w.set(x, y, z, brickAt(x + z, y));
  }
  const zm = Math.round((ZN + ZS) / 2);
  w.box(X - pw - 1, 29, zm - 3, X + pw + 1, 35, zm + 3, V.stoneL);
  w.box(X - pw - 2, 39, ZN - pt - 1, X + pw + 2, 40, zm - 1, HV.tileD);
  w.box(X - pw - 1, 41, ZN - pt, X + pw + 1, 41, zm - 2, HV.tileL);
  w.box(X - pw - 5, 0, ZS + pt + 2, X - pw - 2, 2, ZS + pt + 4, K.brick);
  w.box(X + pw + 2, 0, ZS + pt + 1, X + pw + 5, 1, ZS + pt + 3, K.brickL);
  recolor(w, X - pw - 1, 28, ZN - pt - 1, X + pw + 1, 38, ZS + pt + 1, (x, y, z) => (w.has(x, y + 1, z) ? null : K.brickL));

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

function buildWaterwheelMill(c: Ctx, xm: number, zm: number, lit: boolean) {
  const B = frame(c.w, xm, zm, 0);
  B(-20, -2, -14, 18, 2, 12, V.stoneD);
  ring(B, -20, -14, 18, 12, 2, V.stoneL);
  for (const ax of [-18, 0, 16]) for (const az of [-12, 10]) B(ax - 1, 3, az - 1, ax + 1, 26, az + 1, V.post);
  B(-18, 3, -12, 16, 22, -11, V.wood);
  B(-18, 3, -12, -17, 22, 10, V.woodD);
  B(-16, 3, -10, 14, 3, 9, V.earthD);
  for (const mx of [-8, 4]) {
    B(mx - 3, 4, -4, mx + 3, 7, 2, V.stone);
    B(mx - 1, 8, -2, mx + 1, 8, 0, HC.dark);
    B(mx - 1, 9, -8, mx + 1, 11, 5, V.woodL);
  }
  sack(B, -12, 5, HC.hemp);
  sack(B, -6, 6, HC.hempD, true);
  thatch(B, -24, 22, -17, 16, 27, [[0, 5], [6, 5], [6, 4]]);
  const wx = C(xm) - 24, wz = C(zm) + 6;
  c.w.box(wx - 4, -4, wz - 6, wx + 4, 12, wz - 4, V.stoneD);
  c.w.box(wx - 2, 11, wz - 1, wx + 10, 13, wz + 1, K.iron);
  wheelV(c.w, wx, 12, wz, 16, 'z', V.woodD, V.wood, K.iron, 3, 3);
  if (lit) {
    lantern(c, C(xm) + 16, 22, C(zm) + 12, true);
    c.light([xm + 1.1, 1.6, zm + 1.0], 0xffb860, 1.35, 5.8);
  }
}

/** Rustic thatched riverside fisherman's shed sitting on the protruding headland between s2 bridge & s3 pier (strong visual divider!). */
function buildRiverShed(c: Ctx, xm: number, zm: number) {
  const B = frame(c.w, xm, zm, 0);
  B(-16, 0, -10, 16, 4, 10, V.stoneD);
  for (const ax of [-14, 14]) for (const az of [-8, 8]) B(ax - 1, 5, az - 1, ax + 1, 22, az + 1, V.post);
  B(-14, 5, -8, 14, 18, -7, V.wood);
  B(-12, 5, -6, 12, 5, 6, V.earthD);
  sack(B, -6, 0, HC.hemp);
  sack(B, 4, 2, HC.hempD, true);
  thatch(B, -20, 20, -13, 13, 23, [[0, 4], [5, 4], [5, 3]]);
}

function buildMooredRiverboat(c: Ctx, xm: number, zm: number, scale = 1.0) {
  const w = c.w;
  const X = C(xm), Z = C(zm);
  const hl = Math.round(36 * scale), hw = Math.round(14 * scale);
  w.box(X - hw + 4, -3, Z - hl + 6, X + hw - 4, -1, Z + hl - 6, V.woodD);
  w.box(X - hw + 2, 0, Z - hl + 3, X + hw - 2, 3, Z + hl - 3, V.wood);
  w.box(X - hw, 4, Z - hl, X + hw, 6, Z + hl, V.woodD);
  w.box(X - hw + 3, 6, Z - hl - 5, X + hw - 3, 8, Z - hl + 1, V.woodL);
  w.box(X - hw + 4, 6, Z + hl - 1, X + hw - 4, 8, Z + hl + 4, V.woodL);
  w.box(X - hw + 2, 4, Z - hl + 4, X + hw - 2, 6, Z + hl - 4, null);
  for (let z = Z - hl + 4; z <= Z + hl - 4; z++) w.box(X - hw + 2, 3, z, X + hw - 2, 3, z, z % 4 === 0 ? V.woodD : V.plank);
  const cz0 = Z + 2, cz1 = Z + hl - 8;
  if (cz1 > cz0 + 6) {
    w.box(X - hw + 3, 4, cz0, X + hw - 3, 14, cz1, V.woodD);
    w.box(X - hw + 5, 5, cz0 + 1, X + hw - 5, 13, cz1 - 1, HC.dark);
    w.box(X - hw + 2, 15, cz0 - 1, X + hw - 2, 17, cz1 + 1, HC.thD);
    w.box(X - hw + 5, 18, cz0, X + hw - 5, 19, cz1, HC.th);
  }
  if (scale >= 0.9) {
    const mz = Z - Math.round(hl * 0.28);
    w.box(X - 1, 4, mz - 1, X + 1, 46, mz + 1, V.post);
    w.box(X - 1, 38, mz - 14, X + 1, 40, mz + 14, V.woodD);
    w.box(X - 1, 18, mz - 13, X + 1, 20, mz + 13, V.woodD);
    w.box(X - 2, 21, mz - 12, X - 2, 37, mz + 12, HC.hemp);
    for (const by of [25, 30, 35]) w.box(X - 2, by, mz - 12, X - 1, by, mz + 12, HC.woodL);
    w.box(X - 2, 36, mz - 12, X - 2, 37, mz + 12, HC.white);
  }
}

function buildFarewellPavilion(c: Ctx, xm: number, zm: number, lit: boolean) {
  const B = frame(c.w, xm, zm, 0);
  const hw = 16, hd = 16;
  B(-hw - 2, 0, -hd - 2, hw + 2, 2, hd + 2, V.stoneD);
  B(-hw, 3, -hd, hw, 3, hd, V.stoneL);
  for (const px of [-hw + 2, hw - 3]) for (const pz of [-hd + 2, hd - 3]) B(px, 4, pz, px + 2, 25, pz + 2, V.post);
  B(-hw + 3, 7, -hd + 2, hw - 3, 8, -hd + 4, V.woodL);
  B(-hw + 2, 7, -hd + 3, -hw + 4, 8, hd - 3, V.woodL);
  ring(B, -hw + 2, -hd + 2, hw - 2, hd - 2, 24, V.woodD);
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

function buildFarmCart(w: VoxWorld, xm: number, zm: number) {
  const X = C(xm), Z = C(zm);
  w.box(X - 11, 5, Z - 6, X + 11, 7, Z + 6, V.woodD);
  w.box(X - 11, 8, Z - 6, X + 11, 11, Z - 5, V.wood);
  w.box(X - 11, 8, Z + 5, X + 11, 11, Z + 6, V.wood);
  w.box(X - 9, 8, Z - 4, X + 9, 12, Z + 4, HC.straw);
  w.box(X - 7, 13, Z - 3, X + 7, 14, Z + 3, HC.strawL);
  w.box(X + 12, 3, Z - 4, X + 21, 4, Z - 3, V.woodL);
  w.box(X + 12, 3, Z + 3, X + 21, 4, Z + 4, V.woodL);
  wheelV(w, X, 7, Z - 8, 7, 'z', V.woodD, V.woodL, K.iron, 2, 0);
  wheelV(w, X, 7, Z + 7, 7, 'z', V.woodD, V.woodL, K.iron, 2, 0);
}

// ------------------------------------------------------------------ Natural Earth Wilderness Ground, Meandering River & Roads
export function buildHideoutTrailsGround(c: Ctx) {
  const w = c.w;

  // 1. Central South Crossroads Clearing — NATURAL WARM LOESS EARTH + SPARSE STEPPING STONES (ZERO bathroom-tile floor!)
  paveWildEarth(w, SOUTH_FORK_HUB.x0 - 0.6, 10.6, SOUTH_FORK_HUB.x1 + 0.6, 28.4, 17);
  // Natural earth approach shoulders curving into s4 (SW) and s_gauntlet (SE) around the bold central promontory!
  paveWildEarth(w, -6.6, 26.8, -2.4, 41.0, 29);
  paveWildEarth(w, 2.4, 26.8, 6.6, 41.0, 37);
  // Sparse weathered stepping stones leading naturally out of South Gate & down Xudu post road (authentic countryside feel!)
  laySteppingStonesZ(w, 0.4, 10.6, 25.0, 8, 11);
  laySteppingStonesZ(w, -4.6, 27.6, 39.5, 7, 19);
  laySteppingStonesZ(w, 4.6, 28.0, 39.5, 5, 23);

  // 2. Southwest Harvested Wheat Stubble & Natural Country Roads (s0 dirt cart track + s1 earth & stepping-stone arch road)
  paveStubble(w, -46.0, 28.0, -7.0, 40.5, true);
  paveStubble(w, -46.0, 11.4, -23.8, 13.4, false);
  paveDirtRoad(w, -46.0, 13.6, -4.4, 17.0, true, true);     // s0: rutted loess dirt farm track
  paveDirtRoad(w, -46.0, 24.0, -4.4, 27.4, true, false);    // s1: worn imperial earth post road...
  laySteppingStonesX(w, 25.7, -34.0, -4.8, 6, 31);          // ...accented by weathered stepping stones through the brick arch!

  // 3. Broad Meandering Turquoise Mount Song River (organic curving banks via riverWestX / riverEastX — ZERO straight canal walls!)
  for (let Z = C(12.6); Z <= C(40.5); Z++) {
    const zm = (Z + 0.5) * CELL;
    const x0 = C(riverWestX(zm)), x1 = C(riverEastX(zm));
    w.box(x0, -4, Z, x1, -1, Z, null);
    w.box(x0, -5, Z, x1, -4, Z, V.bed);
  }
  c.water(12.4, 12.6, 30.8, 49.0, V.water, -0.07);

  // s2: 下邳竹溪渡 — worn earth approach + chunky timber plank river bridge + eastern forest dirt trail!
  paveDirtRoad(w, 4.6, 13.6, 13.4, 17.0, true, false);
  laySteppingStonesX(w, 15.3, 5.4, 12.6, 6, 41);
  for (let X = C(12.8); X <= C(29.6); X++) {
    if (X > C(24.0)) continue;
    const seam = (X + 2000) % 5 === 0;
    w.box(X, -1, C(13.9), X, -1, C(16.7), seam ? V.woodD : (X % 2 === 0 ? V.plank : V.woodL));
  }
  // Bridge cross-beams & timber bridge posts
  for (const bz of [C(13.8), C(16.8)]) {
    w.box(C(12.8), 0, bz, C(24.0), 1, bz, V.woodD);
    for (let x = C(13.2); x <= C(23.6); x += 28) {
      w.box(x - 1, -4, bz - 1, x + 1, 6, bz + 1, V.post);
      w.box(x - 1, 7, bz - 1, x + 1, 7, bz + 1, V.woodL);
    }
  }
  // East river bank bridgehead landing & dirt trail vanishing into the eastern bamboo hills!
  w.box(C(23.8), -3, C(13.4), C(30.6), -1, C(17.2), K.earth);
  paveDirtRoad(w, 23.8, 13.8, 42.0, 16.8, true, false);
  laySteppingStonesX(w, 15.3, 24.2, 34.0, 5, 43);
  for (const [rx, rz] of [[15.2, 13.2], [19.4, 17.6], [16.8, 17.8], [22.2, 13.3]] as const) {
    w.box(C(rx) - 4, -4, C(rz) - 3, C(rx) + 4, 0, C(rz) + 3, V.stoneD);
    w.box(C(rx) - 3, 1, C(rz) - 2, C(rx) + 3, 1, C(rz) + 2, V.stoneL);
  }

  // s3: 乌林江渡 — worn riverside path stepping onto 松溪木渡口 (weathered timber ferry pier over the calm cove!)
  paveDirtRoad(w, 4.6, 24.0, 13.0, 27.4, true, false);
  laySteppingStonesX(w, 25.7, 5.4, 12.2, 5, 47);
  for (let X = C(12.4); X <= C(22.4); X++) {
    const seam = (X + 2000) % 5 === 0;
    w.box(X, -1, C(24.2), X, -1, C(27.2), seam ? V.woodD : (X % 2 === 0 ? V.plank : V.woodL));
  }
  for (const pz of [C(24.1), C(27.3)]) {
    for (let x = C(13.2); x <= C(22.2); x += 22) {
      w.box(x - 1, -4, pz - 1, x + 1, 4, pz + 1, V.post);
      w.box(x - 1, 5, pz - 1, x + 1, 5, pz + 1, HC.rope);
    }
  }
  paveStubble(w, 6.8, 28.0, 12.4, 40.5, false);

  // 4. North Valley Natural Mountain Clearing & 5 Widely-Separated Wilderness Trails (ZERO floor tiles!)
  paveWildEarth(w, NORTH_FORK_HUB.x0 - 0.6, -6.6, -14.2, 10.6, 53);
  paveWildEarth(w, -27.8, -6.6, -22.4, -2.8, 59); // smooth earth junction to n0 & n_gauntlet
  laySteppingStonesX(w, -0.7, -21.8, -14.8, 6, 61); // stepping stones out of Hideout West Fence

  // n0: 西北荒驿山道 (rutted loess dirt mountain road continuing west into rolling hills)
  paveDirtRoad(w, -46.0, -6.2, -22.8, -3.0, true, true);

  // Deep Shaded Mount Song Mountain Brook (西谷深涧) cleanly dividing n0 & n1!
  w.box(C(-45.0), -3, C(-1.6), C(-23.4), -1, C(-0.2), null);
  w.box(C(-45.0), -4, C(-1.6), C(-23.4), -3, C(-0.2), V.bed);
  c.water(-45.0, -1.6, -23.4, -0.2, V.water, -0.07);

  // n1: 正西药涧幽径 (mossy mountain earth footpath + sparse natural stepping stones + wooden creek footbridge!)
  paveDirtRoad(w, -46.0, 1.2, -22.8, 4.2, true, false);
  laySteppingStonesX(w, 2.7, -38.0, -23.2, 5, 67);
  for (let Z = C(-1.9); Z <= C(0.1); Z++) w.box(C(-29.2), -1, Z, C(-27.4), -1, Z, Z % 3 === 0 ? V.woodD : V.plank);
  for (const bx of [C(-29.2), C(-27.4)]) w.box(bx, 0, C(-1.8), bx, 3, C(0.0), V.post);

  // n2: 西南军寨运道 (beaten mountain earth inlaid with weathered heavy wooden corduroy planks)
  paveDirtRoad(w, -46.0, 7.8, -22.8, 10.6, true, false);
  for (let X = C(-42.0); X <= C(-23.6); X += 9) {
    w.box(X, -1, C(8.2), X + 3, -1, C(10.2), V.woodD);
    w.box(X + 1, -1, C(8.3), X + 2, -1, C(10.1), V.wood);
  }

  // n3: 北四·函谷山阶 (natural earth mountain approach + Xuan-stone Go lookout terrace + canyon cliff stairway!)
  paveWildEarth(w, -20.0, -14.2, -16.4, -6.2, 71);
  laySteppingStonesZ(w, -18.2, -7.6, -5.8, 6, 73);
  const gx0 = C(-19.6), gx1 = C(-16.8), gz0 = C(-10.8), gz1 = C(-7.8);
  for (let x = gx0; x <= gx1; x++) {
    for (let z = gz0; z <= gz1; z++) {
      const border = x <= gx0 + 1 || x >= gx1 - 1 || z <= gz0 + 1 || z >= gz1 - 1;
      const grid = !border && ((x - gx0) % 7 === 0 || (z - gz0) % 7 === 0);
      w.set(x, -1, z, border ? V.goTrim : grid ? V.goLine : V.goBoard);
    }
  }
  // n_gauntlet: 西北孤岭古道 (mountain dirt + stepping stones leading up into northwest canyon!)
  paveWildEarth(w, -27.8, -14.2, -24.2, -6.2, 79);
  laySteppingStonesZ(w, -26.0, -13.6, -6.0, 5, 83);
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
    // South Valley BOLD Physical Separators (4.8m - 6.2m wide!)
    mbox(-24.0, -5.2, 17.4, 23.6, 1.2),   // 6.2m raised golden wheatfield terrace between s0 & s1
    mbox(5.6, 23.8, 17.4, 23.6, 1.2),     // 6.2m rocky river headland + fisherman shed + river bay between s2 & s3
    mbox(-24.0, -6.8, 27.8, 34.0, 1.0),   // Farewell pavilion bank & south harvested wheatfields (s1 south / s4 west)
    mbox(6.8, 23.8, 27.8, 34.0, 0.9),     // Solitary blade stele ridge & turquoise river cove (s3 south / s_gauntlet east)
    mbox(-2.4, 2.4, 27.8, 34.0, 1.0),     // 4.8m bold Mount Song rocky promontory splitting s4 & s_gauntlet!
    mbox(16.4, 23.8, 6.2, 13.0, 1.2),     // Waterwheel Mill & north bamboo riverbank separating Herb Garden from s2 bridge
    // Sculpted limestone hillside wall separating North Valley (z <= 10.6) from South Wheatfields (z >= 13.6)
    mbox(-35.8, -15.4, 11.0, 13.2, 1.2),
    // North Valley BOLD Physical Separators (2.8m - 4.0m wide!)
    mbox(-35.4, -23.4, -2.6, 0.8, 1.0),   // 3.4m rushing mountain brook & high mossy stone banks between n0 & n1
    mbox(-35.4, -23.4, 4.6, 7.4, 1.1),    // 2.8m elevated stone-faced military earthwork & timber palisade between n1 & n2
    mbox(-35.8, -28.0, -14.4, -6.6, 1.4), // Towering NW Mount Song cliff framing n0 north & n_gauntlet west
    mbox(-24.0, -20.2, -14.4, -6.6, 1.4), // 4.0m towering Mount Song Limestone Spur between n3 & n_gauntlet!
    mbox(-16.2, -15.0, -14.4, -6.6, 1.4), // Towering cliff shoulder east of n3 stairs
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
      maxY: 1.8,
    });
  }
  return out;
}

// ------------------------------------------------------------------ Full Unified Mount Song Valley Build + Real Mountain Passes + Anti-Void Ring
export function buildHideoutTrails(c: Ctx, lit: boolean) {
  const w = c.w;
  const goldCrop = cropOf('summer', 0);
  const warmCrop = cropOf('summer', 1);

  // 1. BOLD Physical Terrain Dividers Matching Every Static Solid Box (ZERO phantom airwalls!)
  mountBank(w, -24.0, 17.4, -5.2, 23.6, 4, 'field', 11);       // 6.2m raised golden wheatfield terrace between s0 & s1
  mountBank(w, 5.6, 17.4, 14.6, 23.6, 8, 'river', 19);         // 6.2m protruding rocky headland between s2 & s3!
  mountBank(w, -24.0, 27.8, -6.8, 34.0, 4, 'grass', 23);       // SW pavilion bank & wheat stubble
  mountBank(w, 6.8, 27.8, 13.4, 34.0, 5, 'river', 29);         // SE stele river-cove bank
  mountBank(w, -2.4, 27.8, 2.4, 34.0, 8, 'grass', 31);         // 4.8m lush mossy hillside island dividing s4 & s_gauntlet!
  mountBank(w, 16.4, 6.2, 23.8, 13.0, 6, 'river', 37);         // North riverbank hosting Waterwheel Mill
  mountBank(w, -35.8, 11.0, -15.4, 13.2, 10, 'cliff', 41);     // Solid limestone ridge wall cleanly dividing North & South valleys!
  // North Valley physical dividers (brook + banks, military palisade ridge, towering 4m limestone cliff spur!)
  mountBank(w, -35.4, -2.6, -23.4, -1.7, 7, 'river', 43);      // High mossy north bank of mountain brook
  mountBank(w, -35.4, -0.1, -23.4, 0.8, 6, 'river', 44);       // Mossy south bank of mountain brook
  mountBank(w, -35.4, 4.6, -23.4, 7.4, 8, 'camp', 47);         // Elevated military stone-faced earthwork & wooden palisade (n1/n2)
  mountBank(w, -35.8, -14.4, -28.0, -6.6, 18, 'cliff', 53);    // Towering NW Mount Song cliff wall
  mountBank(w, -24.0, -14.4, -20.2, -6.6, 20, 'cliff', 59);    // 4.0m towering limestone mountain spur splitting n3 & n_gauntlet!
  mountBank(w, -16.2, -14.4, -15.0, -6.6, 16, 'cliff', 61);    // Cliff shoulder east of n3

  // Scenic wayside shrine, lantern, wild bushes & wooden crossroads fingerpost crowning the 4.8m wooded divider between s4 & s_gauntlet!
  {
    const px = C(0.0), pz = C(28.6);
    // Low drystone retaining curb on north nose of the mossy island
    w.box(px - 22, 0, pz - 4, px + 22, 4, pz - 2, V.stoneD);
    w.box(px - 20, 5, pz - 4, px + 20, 5, pz - 2, V.stoneL);
    // Chunky wooden crossroads fingerpost pointing West (许都) & East (千里独行)
    w.box(px - 1, 5, pz + 4, px + 1, 24, pz + 6, V.post);
    w.box(px - 12, 19, pz + 4, px - 1, 22, pz + 6, V.woodL);
    w.box(px + 1, 16, pz + 4, px + 12, 19, pz + 6, V.wood);
    // Stone wayside lantern shrine & lush green mountain bushes (zero camera occlusion, warm scenic focal point!)
    const sx = C(0.0), sz = C(31.2);
    w.box(sx - 5, 5, sz - 5, sx + 5, 8, sz + 5, V.stoneD);
    w.box(sx - 3, 9, sz - 3, sx + 3, 18, sz + 3, V.stone);
    w.box(sx - 2, 19, sz - 2, sx + 2, 23, sz + 2, 0xffd280, 1);
    w.box(sx - 6, 24, sz - 6, sx + 6, 26, sz + 6, HV.tileD);
    w.box(sx - 4, 27, sz - 4, sx + 4, 28, sz + 4, HV.tileL);
    c.light([0.0, 1.85, 31.2], 0xffbe68, 1.35, 6.5);
    for (const [bx, bz, r2] of [[-1.5, 30.2, 6], [1.6, 29.8, 6], [-1.2, 32.6, 5], [1.4, 32.4, 5]] as const) {
      const BX = C(bx), BZ = C(bz);
      w.box(BX - r2, 4, BZ - r2, BX + r2, 8, BZ + r2, 0x4b6232);
      w.box(BX - r2 + 2, 9, BZ - r2 + 2, BX + r2 - 2, 11, BZ + r2 - 2, 0x627c40);
    }
    stoneCluster(c, C(-1.6), C(28.8));
    stoneCluster(c, C(1.7), C(31.4));
  }

  // 2. REAL SWAYING GOLDEN WHEATFIELDS (between s0 & s1 — full 6.2m wide towering golden sea!)
  wheatBed(c, C(-23.2), C(18.0), C(-14.6), C(22.9), 11, goldCrop, ['+z', '+x', '-x'], 4);
  wheatBed(c, C(-13.8), C(18.0), C(-5.8), C(22.9), 10, warmCrop, ['+z', '+x', '-x'], 4);
  // Continuous sturdy wooden split-rail farm fence along north edge of wheat terrace (y=0..8)
  for (let x = C(-23.4); x <= C(-5.6); x += 14) w.box(x, 4, C(17.5), x + 1, 10, C(17.5), V.post);
  w.box(C(-23.4), 7, C(17.5), C(-5.6), 7, C(17.5), V.woodL);
  w.box(C(-23.4), 9, C(17.5), C(-5.6), 9, C(17.5), V.wood);
  // North farmyard along s0 (straw rick, stooks, sacks & wooden ox-cart)
  rick(frame(c.w, -15.2, 12.1, 0), 0, 0, 15, 8, 20);
  stook(frame(c.w, -18.8, 12.4, 0), 0, 0, goldCrop);
  buildFarmCart(w, -11.8, 12.0);
  sack(frame(c.w, -13.4, 12.7, 0), 0, 0, HC.hemp);

  // 3. Central South Crossroads Landmark (嵩南古驿岔口: Twin Blooming Oaks + Warm Hanging Lantern + Gate Bollards)
  for (const bx of [-1.8, 2.6]) {
    const X = C(bx), Z = C(12.0);
    w.box(X - 3, 0, Z - 3, X + 3, 9, Z + 3, V.stone);
    w.box(X - 4, 10, Z - 4, X + 4, 11, Z + 4, V.stoneL);
    lantern(c, X, 13, Z, lit);
  }
  c.light([0.4, 1.7, 12.8], 0xffc470, lit ? 2.0 : 1.0, 8.0);
  oak(w, 4.7, 12.5, 5.4, { seed: 89, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x6f7c34, leafTop: 0x98a248, low: 0.44, width: 0.95, vines: 0 });
  oak(w, -6.4, 12.4, 5.3, { seed: 83, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x8e6f2e, leafTop: 0xb6903e, low: 0.44, width: 0.92, vines: 0 });
  {
    const lx = C(-3.0), lz = C(12.8);
    w.box(lx - 2, 0, lz - 2, lx + 2, 2, lz + 2, V.stoneD);
    w.box(lx - 1, 3, lz - 1, lx + 1, 28, lz + 1, V.post);
    w.box(lx, 26, lz - 1, lx + 9, 27, lz + 1, V.woodD);
    lantern(c, lx + 8, 22, lz, true);
    c.light([-2.4, 1.9, 12.9], 0xffb858, 1.55, 6.8);
  }

  // 4. Signature Valley Landmarks
  milepost(w, -7.2, 13.1);
  buildBrickRoadArch(c, -12.0, 24.0, 27.4);
  milepost(w, -6.0, 23.5);
  buildWaterwheelMill(c, 18.0, 11.2, lit);
  milepost(w, 6.4, 13.1);
  // Protruding rocky headland between s2 bridge & s3 pier: rustic fisherman shed, golden stooks & mossy boulders!
  buildRiverShed(c, 9.6, 20.2);
  stook(frame(c.w, 6.8, 20.8, 0), 0, 0, goldCrop);
  stoneCluster(c, C(13.2), C(20.6));
  // s3: 松溪木渡口 lanterns, coiled ropes, gangplank + moored Han wooden riverboat!
  milepost(w, 6.4, 23.5);
  for (const [lx, lz] of [[15.2, 23.8], [20.6, 23.8]] as const) {
    const X = C(lx), Z = C(lz);
    w.box(X - 1, 0, Z - 1, X + 1, 24, Z + 1, V.post);
    w.box(X - 1, 22, Z, X + 1, 23, Z + 5, V.woodD);
    lantern(c, X, 18, Z + 4, true);
    c.light([lx, 1.6, lz + 0.4], 0xffb858, 1.25, 5.5);
  }
  for (const [cx, cz] of [[14.0, 23.8], [17.8, 23.8]] as const) {
    w.box(C(cx) - 3, 0, C(cz) - 3, C(cx) + 3, 2, C(cz) + 3, HC.rope);
    w.box(C(cx) - 1, 1, C(cz) - 1, C(cx) + 1, 2, C(cz) + 1, V.woodD);
  }
  w.box(C(22.0), 1, C(25.2), C(23.8), 2, C(26.2), V.plank);
  w.box(C(22.0), 2, C(24.2), C(23.6), 2, C(24.4), HC.rope);
  buildMooredRiverboat(c, 24.8, 26.2, 1.0);
  buildMooredRiverboat(c, 26.2, 35.0, 0.72);
  // s4: Open Wooden Roadside Farewell Pavilion (送客长亭) & milepost
  buildFarewellPavilion(c, -9.2, 30.0, lit);
  milepost(w, -6.8, 28.8);
  // s_gauntlet: Solitary Sword-Scarred Stone Monument (孤刃古碑) & milepost
  milepost(w, 6.8, 28.8);
  {
    const sx = C(8.4), sz = C(30.2);
    w.box(sx - 5, 0, sz - 5, sx + 5, 4, sz + 5, V.stoneD);
    w.box(sx - 3, 5, sz - 2, sx + 3, 28, sz + 2, V.stone);
    w.box(sx - 2, 29, sz - 2, sx + 2, 30, sz + 2, V.stoneL);
    w.box(sx, 11, sz + 2, sx, 25, sz + 2, V.goldL);
    stoneCluster(c, C(10.2), C(30.6));
  }

  // 5. North Valley Landmarks + REAL V-SHAPED MOUNTAIN CANYON STAIRS & TOWERING MOUNT SONG PEAKS BEHIND THEM!
  {
    const lx = C(-17.8), lz = C(-4.8);
    w.box(lx - 1, 0, lz - 1, lx + 1, 25, lz + 1, V.post);
    w.box(lx - 6, 23, lz - 1, lx, 24, lz + 1, V.woodD);
    lantern(c, lx - 5, 19, lz, true);
    c.light([-18.2, 1.75, -4.8], 0xffbc68, 1.4, 6.4);
  }
  // n0: Post road milepost & split-rail fence
  milepost(w, -28.8, -6.6);
  for (let x = C(-34.6); x <= C(-29.8); x += 12) w.box(x, 0, C(-6.6), x + 1, 6, C(-6.6), V.post);
  w.box(C(-34.6), 4, C(-6.6), C(-29.8), 4, C(-6.6), V.wood);
  // n1: Bamboo creek path — milepost + Du Wu's stacked stone cairn with charcoal arrow & torn sleeve + herbal stone mortar!
  milepost(w, -26.8, 0.7);
  {
    const dx = C(-29.8), dz = C(0.4);
    w.box(dx - 3, 5, dz - 3, dx + 3, 9, dz + 3, V.stoneD);
    w.box(dx - 2, 10, dz - 2, dx + 2, 14, dz + 2, V.stone);
    w.box(dx - 1, 15, dz - 1, dx + 1, 17, dz + 1, V.stoneL);
    w.box(dx - 1, 11, dz + 2, dx + 1, 13, dz + 2, HC.char);
    w.box(dx + 2, 10, dz - 1, dx + 6, 12, dz + 1, 0x9c886c);
    const mx = C(-32.2), mz = C(0.4);
    w.box(mx - 3, 5, mz - 3, mx + 3, 10, mz + 3, V.stone);
    w.box(mx - 2, 9, mz - 2, mx + 2, 10, mz + 2, null);
    w.box(mx, 9, mz, mx + 1, 14, mz + 1, V.woodL);
  }
  // n2: Military camp road — milepost, stacked timber logs & warm iron beacon brazier atop camp ridge
  milepost(w, -26.8, 7.2);
  {
    const lx = C(-29.6), lz = C(6.4);
    w.box(lx - 8, 7, lz - 3, lx + 8, 11, lz + 3, V.woodD);
    w.box(lx - 7, 12, lz - 2, lx + 7, 14, lz + 2, V.wood);
    const fx = C(-31.8), fz = C(6.4);
    w.box(fx - 3, 7, fz - 3, fx + 3, 18, fz + 3, V.stoneD);
    w.box(fx - 2, 19, fz - 2, fx + 2, 20, fz + 2, V.ember, 1);
    c.flame?.([-31.8, 1.58, 6.4], 0xff9438, 0.15);
  }
  // n3: Hangu Cliff Lookout Terrace (Go board) + 14-step GRAND CANYON STAIRWAY climbing DEEP into the carved mountain gorge!
  milepost(w, -15.9, -8.6);
  for (const [gx, gz, white] of [
    [-19.2, -10.3, false], [-18.6, -10.3, true], [-18.6, -9.6, false], [-19.2, -9.0, true],
    [-17.2, -10.3, true], [-17.2, -9.6, false], [-17.8, -9.0, true], [-17.2, -8.4, false],
    [-19.2, -8.2, false], [-18.4, -8.1, true], [-17.2, -8.1, true], [-18.0, -10.3, false],
  ] as const) {
    const X = C(gx), Z = C(gz);
    w.box(X - 1, 0, Z - 1, X + 1, 1, Z + 1, white ? V.goWhite : V.goBlack);
  }
  // 14 broad climbing stone steps rising smoothly UP the carved gorge from z = -13.8 to z = -24.6 (Y=0..42, ZERO flat wall!)
  for (let st = 0; st < 14; st++) {
    const z0 = C(-13.8 - st * 0.78), z1 = C(-13.8 - (st + 1) * 0.78);
    const topY = st * 3 + 2;
    w.box(C(-19.8), 0, z1, C(-16.6), topY, z0, V.stone);
    w.box(C(-19.8), topY, z1, C(-16.6), topY, z0, V.stoneL);
    w.box(C(-20.2), topY, z1, C(-19.8), topY + 5, z0, V.stoneD);
    w.box(C(-16.6), topY, z1, C(-16.2), topY + 5, z0, V.stoneD);
  }
  // n_gauntlet: Lone Mountain Pine + Ancient Blade Stele + 14-step canyon ridge stairs climbing into NW mountain pass!
  milepost(w, -28.0, -9.2);
  pine(w, -29.2, -10.4, 7.2, 0x46382c, 0x324c32, 0x486a44, { seed: 51 });
  // Towering pine perched proudly atop the 4.0m limestone cliff spur between n3 & n_gauntlet!
  pine(w, -22.2, -11.2, 7.4, 0x46382c, 0x304a30, 0x466842, { seed: 57 });
  {
    const sx = C(-28.4), sz = C(-12.4);
    w.box(sx - 4, 0, sz - 4, sx + 4, 4, sz + 4, V.stoneD);
    w.box(sx - 2, 5, sz - 2, sx + 2, 27, sz + 2, V.stone);
    w.box(sx, 12, sz + 2, sx, 24, sz + 2, V.goldL);
  }
  for (let st = 0; st < 14; st++) {
    const z0 = C(-13.8 - st * 0.78), z1 = C(-13.8 - (st + 1) * 0.78);
    const topY = st * 3 + 2;
    w.box(C(-27.6), 0, z1, C(-24.4), topY, z0, V.stoneD);
    w.box(C(-27.6), topY, z1, C(-24.4), topY, z0, V.stone);
    w.box(C(-28.0), topY, z1, C(-27.6), topY + 4, z0, V.cliffD);
    w.box(C(-24.4), topY, z1, C(-24.0), topY + 4, z0, V.cliffD);
  }

  // Summit mountain-pass stone archways crowning the TOP of both 14-step canyon stairways (Y=42, z=-24.8)!
  buildMountainPassArch(w, -18.2, -24.8, 41, true);
  buildMountainPassArch(w, -26.0, -24.8, 41, false);

  // TOWERING JAGGED MOUNT SONG PEAKS — strictly flanking the two open canyon stairways (x∈[-28,-24] & [-20.2,-16.2] stay 100% OPEN!) and soaring high BEHIND z <= -27.5!
  buildMountainPeak(w, -22.1, -20.5, 1.5, 4.2, 24, 58, 101);  // narrow jagged central cliff pinnacle strictly between n3 & n_gauntlet!
  buildMountainPeak(w, -33.6, -21.0, 4.4, 5.4, 24, 78, 103);  // towering NW crag wall strictly west of n_gauntlet (x <= -28.4)!
  buildMountainPeak(w, -11.2, -21.8, 3.8, 5.0, 24, 70, 113);  // eastern shoulder crag strictly east of n3 (x >= -15.6)!
  buildMountainPeak(w, -18.2, -33.2, 7.6, 5.4, 42, 92, 107);  // majestic distant Mount Song summit soaring BEHIND n3 pass archway!
  buildMountainPeak(w, -27.4, -33.8, 7.6, 5.4, 42, 96, 109);  // majestic distant summit soaring BEHIND n_gauntlet archway!
  buildMountainPeak(w, -42.5, -18.5, 6.2, 6.8, 18, 76, 117);  // far-west jagged mountain range!
  // Alpine pines & highland bamboo crowning the cliff rims flanking the carved canyon gorges (zero overhang over stairs!)
  pine(w, -22.1, -17.6, 7.8, 0x46382c, 0x2e482e, 0x446440, { seed: 121 });
  pine(w, -22.1, -24.2, 8.6, 0x46382c, 0x2a442a, 0x40603c, { seed: 125 });
  pine(w, -30.4, -17.4, 8.6, 0x46382c, 0x2c462c, 0x42623e, { seed: 123 });
  pine(w, -13.8, -19.5, 8.2, 0x46382c, 0x324c32, 0x486a44, { seed: 127 });
  grove(c, -23.5, -23.0, -20.8, -15.0, 14, 35, [5.6, 8.4]);
  grove(c, -35.8, -22.5, -28.8, -14.8, 28, 36, [5.8, 8.8]);

  // 6. OUTER +22m ANTI-VOID HORIZON RING (ZERO Map Edges EVER!)
  // ---- A. Far-East Organic Wooded Riverbank (steps cleanly behind smooth riverEastX without 90° Lego corners!) ----
  farMass(w, 30.8, -2, 6.0, 54.0, 2, 48.0, V.stoneD, K.grass[0], V.cliffD, 2);
  farMass(w, 33.8, 3, 6.0, 54.0, 8, 46.0, V.ramD, K.grass[1], V.stoneD, 2);
  farMass(w, 39.0, 9, 6.0, 54.0, 16, 42.0, V.cliff, K.grass[2], V.cliffD, 3);
  // Smoothly tapered rocky shoreline shelves following the eastern river meander
  for (let z = 14.0; z <= 40.0; z += 2.2) {
    const ex = riverEastX(z);
    farMass(w, ex + 0.1, -2, z - 1.2, ex + 3.2, 1 + (Math.round(z) % 2), z + 1.2, V.stoneD, K.grass[1], V.cliffD, 2);
  }
  grove(c, 30.0, 18.0, 44.0, 39.0, 72, 41, [5.4, 8.6]);
  grove(c, 30.0, 6.5, 44.0, 13.4, 38, 42, [5.0, 7.8]);
  grove(c, 17.6, 6.6, 28.5, 11.4, 26, 28, [4.6, 6.6]);
  oak(w, 32.2, 11.0, 7.2, { seed: 91, bark: 0x4a3c30, dark: 0x30261e, leaf: 0xb2842e, leafTop: 0xd8a640, low: 0.42, width: 1.15, vines: 0 });
  oak(w, 34.5, 22.8, 7.0, { seed: 92, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x647a36, leafTop: 0x869e48, low: 0.42, width: 1.1, vines: 0 });
  oak(w, 33.8, 35.2, 6.6, { seed: 93, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x9c7630, leafTop: 0xc29842, low: 0.42, width: 1.05, vines: 0 });

  // ---- B. Far-West & Southwest Endless Terraced Golden Wheat Sea ----
  farMass(w, -56.0, -2, 11.0, -45.5, 0, 46.0, V.earthD, K.grass[0], V.earthD, 1);
  wheatBed(c, C(-44.5), C(17.8), C(-34.0), C(23.0), 11, goldCrop, ['+z', '+x'], 2);
  wheatBed(c, C(-33.0), C(17.8), C(-24.4), C(23.0), 10, warmCrop, ['+z', '+x'], 2);
  wheatBed(c, C(-44.5), C(11.4), C(-34.2), C(13.2), 9, warmCrop, ['+z', '+x'], 1);
  wheatBed(c, C(-33.2), C(11.4), C(-24.4), C(13.2), 8, goldCrop, ['+z', '+x'], 1);
  wheatBed(c, C(-44.5), C(28.4), C(-33.0), C(33.5), 7, goldCrop, ['+z', '+x'], 0);
  wheatBed(c, C(-31.8), C(28.4), C(-24.0), C(33.5), 7, warmCrop, ['+z', '+x'], 0);
  wheatBed(c, C(-22.8), C(34.2), C(-11.0), C(39.0), 6, goldCrop, ['+z', '+x'], 0);
  farMass(w, -56.0, -2, 40.4, 13.0, -1, 52.0, HC.earthD, STUBBLE.summer[0], HC.earthD, 1);
  farMass(w, -56.0, 0, 9.0, -45.5, 10, 28.0, V.ramD, K.grass[1], V.earthD, 2);
  oak(w, -36.5, 11.2, 6.4, { seed: 94, bark: 0x4a3c30, dark: 0x30261e, leaf: 0xa27c30, leafTop: 0xc89e40, low: 0.42, width: 1.05, vines: 0 });
  rick(frame(c.w, -28.6, 20.4, 0), 0, 0, 14, 8, 20);

  // ---- C. Far-West Mount Song Bamboo Foothills ----
  farMass(w, -56.0, -2, -26.0, -45.5, 0, 12.0, V.cliffD, K.grass[0], V.cliffD, 1);
  farMass(w, -56.0, 0, -26.0, -37.0, 12, -6.6, V.cliff, K.grass[1], V.cliffD, 3);
  farMass(w, -56.0, 0, -26.0, -44.0, 18, 4.0, V.cliff, K.grass[0], V.cliffD, 3);
  grove(c, -45.5, -14.8, -28.6, -7.0, 44, 30, [5.0, 8.2]);
  grove(c, -45.5, -5.8, -36.5, 10.5, 42, 31, [5.0, 8.0]);
  oak(w, -37.0, -8.5, 6.8, { seed: 95, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x8e6e2c, leafTop: 0xb6923c, low: 0.42, width: 1.05, vines: 0 });
  pine(w, -41.0, -13.0, 7.8, 0x46382c, 0x324c32, 0x486a44, { seed: 96 });
  stoneCluster(c, C(-20.4), C(12.0));
  stoneCluster(c, C(-28.0), C(12.0));
}

// ------------------------------------------------------------------ Dynamic 3-State Physical Barricades, Departure Rings & Banners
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

/** Build a crisp pure-voxel 3D Ground Departure Ring (入口出发光圈, zero smooth blurry decals!) at an unlocked trailhead. */
function buildDepartureRing(trail: HideoutTrail, state: 'active' | 'cleared'): THREE.Group {
  const grp = new THREE.Group();
  const rw = new VoxWorld(CELL);
  const rx = C(trail.ringPos[0]), rz = C(trail.ringPos[1]);
  // Distinct vivid palette: rich amber-gold for active main quest, luminous jade-teal for cleared replay!
  const outerCol = state === 'active' ? 0xe89c28 : 0x3ea8b8;
  const mainCol = state === 'active' ? 0xffd868 : 0x76dce8;
  const innerCol = state === 'active' ? 0xfff6c8 : 0xc8f6fa;

  // Pixel-crisp double octagonal ground ring (radius ~1.19m = 17 cells, dark-rimmed vibrant outer ring + bright inner rune ring!)
  const R = 17;
  for (let dx = -R; dx <= R; dx++) {
    for (let dz = -R; dz <= R; dz++) {
      const oct = Math.max(Math.abs(dx), Math.abs(dz), Math.round((Math.abs(dx) + Math.abs(dz)) * 0.72));
      if (oct === R) {
        rw.set(rx + dx, 0, rz + dz, outerCol, 1);
      } else if (oct === R - 1) {
        rw.set(rx + dx, 0, rz + dz, mainCol, 1);
      } else if (oct === R - 2) {
        rw.set(rx + dx, 0, rz + dz, innerCol, 1);
      } else if (oct === R - 5 && ((dx + dz) & 1) === 0) {
        rw.set(rx + dx, 0, rz + dz, outerCol, 1);
      }
    }
  }
  // Directional 3-step departure chevron inside ring pointing outward down the road!
  const dvx = trail.dir === 'w' ? -1 : trail.dir === 'e' ? 1 : 0;
  const dvz = trail.dir === 'n' ? -1 : trail.dir === 's' ? 1 : 0;
  const pvx = -dvz, pvz = dvx;
  for (let k = -5; k <= 5; k++) {
    const fwd = 5 - Math.abs(k);
    rw.set(rx + dvx * fwd + pvx * k, 0, rz + dvz * fwd + pvz * k, innerCol, 1);
    rw.set(rx + dvx * (fwd - 1) + pvx * k, 0, rz + dvz * (fwd - 1) + pvz * k, mainCol, 1);
    rw.set(rx + dvx * (fwd - 2) + pvx * k, 0, rz + dvz * (fwd - 2) + pvz * k, outerCol, 1);
  }

  for (const m of rw.build({ glow: state === 'active' ? 2.8 : 2.1, rim: 0.15, edge: 0.08 })) {
    m.scale.y = 0.32;
    m.position.y = 0.018;
    m.userData.ringMesh = true;
    grp.add(m);
  }

  // Warm breathing ground light centered over the departure ring
  const pl = new THREE.PointLight(mainCol, state === 'active' ? 2.6 : 1.7, state === 'active' ? 8.0 : 6.0, 1.6);
  pl.position.set(trail.ringPos[0], 0.95, trail.ringPos[1]);
  pl.userData.baseIntensity = pl.intensity;
  grp.add(pl);
  grp.userData.isDepartureRing = true;
  return grp;
}

/** Build the runtime 3-state physical overlay for one natural trail:
 *  - 'locked': Unmistakable high-contrast full-width crossed timber barricade + cinnabar-red official seal crossbeam + piled rocks/logs (NO departure ring!)
 *  - 'active': Open road + luminous pulsing voxel Ground Departure Ring (入口光圈) + warm lit milepost lantern + standing faction banner
 *  - 'cleared': Open road + calm silver-jade Ground Departure Ring + warm lantern + diagonally cleaved banner stump & fallen cloth! */
export function buildTrailStateMesh(trail: HideoutTrail, state: ChapterState): THREE.Group {
  const vw = new VoxWorld(CELL);
  const pal = bannerPalette(trail.id);
  const g = new THREE.Group();

  // 1. UNMISTAKABLE High-Contrast Full-Width Road-Closure Barricade (ONLY when locked!)
  if (state === 'locked') {
    const bx = C(trail.blockPos[0]), bz = C(trail.blockPos[1]);
    const alongZ = trail.dir === 'w' || trail.dir === 'e';
    const span = alongZ ? 23 : 22;

    // Twin stout end gate-posts spanning full road width (Y = 0..22 = 1.54m tall -> impossible to miss!)
    for (const s of [-1, 1]) {
      const px = alongZ ? bx : bx + s * (span - 2);
      const pz = alongZ ? bz + s * (span - 2) : bz;
      vw.box(px - 3, 0, pz - 3, px + 3, 4, pz + 3, V.stoneD);
      vw.box(px - 2, 5, pz - 2, px + 2, 22, pz + 2, V.post);
      vw.box(px - 2, 23, pz - 2, px + 2, 23, pz + 2, V.woodL);
    }

    // Two bright pale-timber horizontal crossbeams lashed with cream hemp rope
    const rx = alongZ ? 2 : span, rz = alongZ ? span : 2;
    vw.box(bx - rx, 7, bz - rz, bx + rx, 9, bz + rz, V.woodL);
    vw.box(bx - rx, 15, bz - rz, bx + rx, 17, bz + rz, V.woodL);

    // Bold high-contrast CINNABAR-RED wooden封关横木 (prohibition seal plaque centered across the barricade!)
    const srx = alongZ ? 3 : 11, srz = alongZ ? 11 : 3;
    vw.box(bx - srx, 10, bz - srz, bx + srx, 15, bz + srz, 0xb82c22);
    vw.box(bx - (alongZ ? 3 : 6), 12, bz - (alongZ ? 6 : 3), bx + (alongZ ? 3 : 6), 13, bz + (alongZ ? 6 : 3), 0xf2dba4);

    // Sturdy military chevaux-de-frise stakes (拒马尖桩) with bright steel tips + cream hemp rope lashings!
    for (let i = -3; i <= 3; i += 2) {
      const ox = alongZ ? 0 : i * 5, oz = alongZ ? i * 5 : 0;
      vw.box(bx + ox - 2, 0, bz + oz - 2, bx + ox + 2, 18, bz + oz + 2, V.wood);
      vw.box(bx + ox - 2, 15, bz + oz - 2, bx + ox + 2, 16, bz + oz + 2, HC.hemp);
      vw.box(bx + ox - 1, 19, bz + oz - 1, bx + ox + 1, 22, bz + oz + 1, 0xc2ccd6);
    }

    // Grounded boulders / crates piled at the foot of the barricade
    const frx = alongZ ? 6 : 16, frz = alongZ ? 16 : 6;
    vw.box(bx - frx, 0, bz - frz, bx + frx, 5, bz + frz, trail.id === 's3' ? V.woodD : V.cliffD);
    vw.box(bx - frx + 3, 6, bz - frz + 3, bx + frx - 3, 7, bz + frz - 3, trail.id === 's3' ? HC.hemp : V.cliffL);
  }

  // 2. Roadside Milepost Lantern + Faction Banner beside signPos
  const sx = C(trail.signPos[0]), sz = C(trail.signPos[1]);
  const fx = sx + (trail.dir === 'w' ? -10 : 10), fz = sz;
  const lanCol = state === 'active' ? 0xffd888 : state === 'cleared' ? 0xded8c8 : 0x423d38;
  vw.box(sx - 2, 17, sz - 2, sx + 2, 22, sz + 2, lanCol, state === 'locked' ? 0 : 1);
  vw.box(sx - 3, 23, sz - 3, sx + 3, 24, sz + 3, V.woodD);

  vw.box(fx - 3, 0, fz - 3, fx + 3, 3, fz + 3, V.stoneD);
  if (state === 'cleared') {
    vw.box(fx - 1, 4, fz - 1, fx + 1, 11, fz + 1, V.woodD);
    vw.box(fx, 12, fz - 1, fx + 1, 13, fz + 1, V.woodL);
    vw.box(fx - 1, 8, fz - 2, fx + 2, 9, fz + 2, 0xa82a24);
    vw.box(fx + 4, 0, fz + 2, fx + 14, 1, fz + 4, V.woodD);
    vw.box(fx + 6, 0, fz + 4, fx + 13, 1, fz + 8, pal.cloth);
    vw.box(fx + 8, 1, fz + 5, fx + 11, 1, fz + 7, pal.trim);
  } else {
    const clothCol = state === 'locked' ? mixC(pal.cloth, 0x36322e, 0.65) : pal.cloth;
    const trimCol = state === 'locked' ? mixC(pal.trim, 0x36322e, 0.65) : pal.trim;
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

  // 3. When UNLOCKED ('active' or 'cleared'): mount luminous pure-voxel Ground Departure Ring (入口光圈) + warm milepost light!
  if (state !== 'locked') {
    const l = new THREE.PointLight(
      state === 'active' ? 0xffc670 : 0xdec89c,
      state === 'active' ? 1.65 : 0.85,
      state === 'active' ? 7.2 : 4.8,
      1.7,
    );
    l.position.set(trail.signPos[0], 1.75, trail.signPos[1] + 0.35);
    g.add(l);
    g.add(buildDepartureRing(trail, state));
  }

  return g;
}

/** Gentle pulse tick for all active Ground Departure Rings (入口光圈). */
export function tickTrailMeshes(meshes: THREE.Object3D[], timeSec: number) {
  const pulse = 0.85 + 0.25 * Math.sin(timeSec * 3.0);
  for (const root of meshes) {
    for (const child of root.children) {
      if (!child.userData.isDepartureRing) continue;
      for (const sub of child.children) {
        if (sub instanceof THREE.PointLight && typeof sub.userData.baseIntensity === 'number') {
          sub.intensity = sub.userData.baseIntensity * pulse;
        } else if (sub.userData.ringMesh) {
          sub.position.y = 0.015 + 0.014 * Math.sin(timeSec * 2.6);
        }
      }
    }
  }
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
    const inNorthValley = heroX < -15.2 && heroZ < 11.0;
    const outBlend = inSouthValley
      ? Math.max(0, Math.min(1, (heroZ - 11.4) / 3.2))
      : inNorthValley
        ? Math.max(0, Math.min(1, (-15.2 - heroX) / 3.4))
        : 0;

    // Gentle valley micro-life particles + soft rising light motes from unlocked Ground Departure Rings!
    if (outBlend > 0.05) {
      for (const t of HIDEOUT_TRAILS) {
        if (distToRect(heroX, heroZ, t.corridor) > 16) continue;
        if (t.localParticles.length) ambientTick(t.localParticles, dt);
        if (unlockedIds.has(t.id)) {
          ambientTick([{
            kind: 'embers',
            color: t.gateColor,
            rate: 4.2,
            area: { x0: t.ringPos[0] - 0.95, z0: t.ringPos[1] - 0.95, x1: t.ringPos[0] + 0.95, z1: t.ringPos[1] + 0.95 },
            y: [0.15, 1.9],
          }], dt);
        }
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
