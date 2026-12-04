// 断碑古窑无缝外拓 · 三翼均衡山谷大地图（嵩南陆道 + 东翼药田水路 + 西翼北出山谷）与像素山雾遮罩：
//   · 东翼药田水路（wing: 'east'）：打开药圃东侧竹篱，跨过竹溪木桥穿药田直抵嵩溪东河岸，分设水碓跨河桥（s2 下邳寒沼）与松溪木渡口帆船（s3 锁江乌林），
//     中隔 5.6m 礁石芦苇岬角与草顶渔棚；卢昭竹溪南出弯折东汇入宽河；
//   · 嵩南陆道（wing: 'south'）：卸压为 4 条清朗陆路，首章 s0 颍川残村大幅拉近至南门外左侧麦田近道（约 9–10m，出门即入画），原东南河区化作静谧嵩南竹丘农田；
//   · 西翼北出山谷（wing: 'north'）：保留深涧小溪、军营木栅、4m 岩崖山脊、双 14 级峡谷登山石阶与嵩山峰林；
//   · 像素山雾锁道（TrailMistVeil）：未解锁支路用 4×4 Bayer 有序抖动多层像素云雾严密遮蔽整段路段与后景地标，取消刺眼朱红封关牌与远景锁标，
//     仅走近雾边（<3.5m）轻语提示「浓雾锁道」；所有已开放岔路统一复用游戏原生 GateGlow 切图光幕。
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
export type TrailWing = 'south' | 'east' | 'north';

export interface HideoutTrail {
  id: string;
  route: RouteId;
  wing: TrailWing;
  region: number;
  mode: RunMode;
  dir: 'w' | 'e' | 's' | 'n';
  /** Roadside stone milepost & lantern position (metres) */
  signPos: [number, number];
  /** Physical mist-edge blocker center when locked (metres) */
  blockPos: [number, number];
  blockHalf: [number, number];
  /** Full valley mist footprint covering road + landmarks so locked content stays hidden until unlocked */
  mistBounds: TrailRect;
  /** Native GateGlow departure threshold center & width when unlocked (metres, reuses gates.ts GateGlow!) */
  exitPos: [number, number];
  exitWidth: number;
  /** Walkable road segment belonging to this trail */
  corridor: TrailRect;
  /** Trail-end trigger box: walking into the departure glow departs straight into this chapter! */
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

// ------------------------------------------------------------------ 11 Well-Balanced Roads across 3 Wings (4 South + 2 East Waterway + 5 North)
export const SOUTH_FORK_HUB = { x0: -4.4, x1: 5.0, z0: 11.4, z1: 25.0 };
export const EAST_FORK_HUB  = { x0: 23.6, x1: 27.6, z0: -6.8, z1: 6.6 };
export const NORTH_FORK_HUB = { x0: -23.0, x1: -15.2, z0: -6.4, z1: 10.6 };

export const HIDEOUT_TRAILS: readonly HideoutTrail[] = [
  // ---- SOUTH LAND VALLEY (walk seamlessly out of South Gate z = 10.6 into spacious 嵩南陆道; Ch1 right outside!) ----
  {
    id: 's0', route: 'south', wing: 'south', region: 0, mode: 'chapter', dir: 'w',
    signPos: [-4.6, 12.1],
    blockPos: [-5.6, 14.2], blockHalf: [0.85, 1.75],
    mistBounds: { x0: -13.0, x1: -4.8, z0: 12.2, z1: 16.2 },
    exitPos: [-7.2, 14.2], exitWidth: 3.0,
    corridor: { x0: -9.2, x1: -4.4, z0: 12.6, z1: 15.8 },
    trigger: { x0: -9.6, x1: -5.8, z0: 12.4, z1: 16.0 },
    departYaw: -Math.PI * 0.5,
    title: '一 · 颍川残村', boss: '雷公渠帅 · 石雷', sub: '焦土雷雨 · 麦田破庙',
    lockHint: '此路已通', gateColor: 0xffd268, accentHex: '#f4c058',
    mistBoost: 0.0, warmShift: 0.04,
    localParticles: [
      { kind: 'leaves', color: 0xd0a852, rate: 2.6, area: { x0: -11.5, z0: 12.2, x1: -4.4, z1: 16.4 } },
      { kind: 'dust', color: 0xd8c292, rate: 3.2, area: { x0: -11.5, z0: 12.2, x1: -4.4, z1: 16.4 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'whoosh', vol: 0.12, minGap: 7.5, maxGap: 12.5 },
  },
  {
    id: 's1', route: 'south', wing: 'south', region: 1, mode: 'chapter', dir: 'w',
    signPos: [-5.8, 21.2],
    blockPos: [-7.6, 23.4], blockHalf: [0.95, 1.75],
    mistBounds: { x0: -23.5, x1: -6.8, z0: 21.2, z1: 26.0 },
    exitPos: [-20.2, 23.4], exitWidth: 3.0,
    corridor: { x0: -21.8, x1: -4.4, z0: 21.8, z1: 25.0 },
    trigger: { x0: -22.6, x1: -18.6, z0: 21.6, z1: 25.2 },
    departYaw: -Math.PI * 0.5,
    title: '二 · 洛阳余烬', boss: '飞熊铁屠 · 阎虎', sub: '焦柱生烟 · 烈火铸钱',
    lockHint: '先斩石雷 · 开洛阳道', gateColor: 0xffa852, accentHex: '#f2a04e',
    mistBoost: 0.01, warmShift: 0.06,
    localParticles: [
      { kind: 'embers', color: 0xff8a38, rate: 2.2, area: { x0: -13.8, z0: 20.8, x1: -9.0, z1: 24.8 }, y: [0.3, 2.2] },
      { kind: 'dust', color: 0xc8b294, rate: 2.8, area: { x0: -21.8, z0: 21.4, x1: -5.6, z1: 25.4 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'fire', vol: 0.14, minGap: 6.8, maxGap: 11.5 },
  },

  // ---- EAST HERB-GARDEN WATERWAY (cross Bamboo Stream Bridge -> through Herb Garden -> East Gateway x=23.5 -> East River!) ----
  {
    id: 's2', route: 'south', wing: 'east', region: 2, mode: 'chapter', dir: 'e',
    signPos: [27.4, -7.0],
    blockPos: [29.0, -4.8], blockHalf: [0.95, 1.75],
    mistBounds: { x0: 27.8, x1: 42.6, z0: -11.4, z1: -2.8 },
    exitPos: [35.6, -4.8], exitWidth: 2.8,
    corridor: { x0: 27.6, x1: 37.0, z0: -6.4, z1: -3.2 },
    trigger: { x0: 33.8, x1: 37.4, z0: -6.6, z1: -3.0 },
    departYaw: Math.PI * 0.5,
    title: '三 · 下邳寒沼', boss: '泣血医官 · 封寒', sub: '泗水灌城 · 冬雾浸骨',
    lockHint: '先斩阎虎 · 开下邳水路', gateColor: 0x9ce2f2, accentHex: '#92d8ea',
    mistBoost: 0.025, warmShift: -0.03,
    localParticles: [
      { kind: 'leaves', color: 0x7ca258, rate: 2.4, area: { x0: 26.8, z0: -7.2, x1: 37.5, z1: -2.4 } },
      { kind: 'fireflies', color: 0xcce8b0, rate: 2.2, area: { x0: 27.5, z0: -6.8, x1: 37.2, z1: -2.6 }, y: [0.25, 1.9] },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'splash', vol: 0.14, minGap: 6.5, maxGap: 11.0 },
  },
  {
    id: 's3', route: 'south', wing: 'east', region: 3, mode: 'chapter', dir: 'e',
    signPos: [27.4, 2.5],
    blockPos: [29.0, 4.8], blockHalf: [0.95, 1.75],
    mistBounds: { x0: 28.0, x1: 42.2, z0: 2.9, z1: 10.6 },
    exitPos: [34.8, 4.8], exitWidth: 2.8,
    corridor: { x0: 27.6, x1: 36.2, z0: 3.2, z1: 6.4 },
    trigger: { x0: 33.0, x1: 36.8, z0: 3.0, z1: 6.6 },
    departYaw: Math.PI * 0.5,
    title: '四 · 锁江乌林', boss: '水师督军 · 周默', sub: '铁索连环 · 一江烈火',
    lockHint: '先斩封寒 · 开乌林渡口', gateColor: 0xffbe68, accentHex: '#f4b460',
    mistBoost: 0.02, warmShift: 0.02,
    localParticles: [
      { kind: 'fireflies', color: 0xe6d496, rate: 2.4, area: { x0: 27.5, z0: 2.8, x1: 37.2, z1: 7.4 }, y: [0.25, 2.0] },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'splash', vol: 0.13, minGap: 7.0, maxGap: 11.5 },
  },

  // ---- DEEP SOUTH VALLEY ENDGAME ROADS (flanking the 4.8m mossy lantern island) ----
  {
    id: 's4', route: 'south', wing: 'south', region: 4, mode: 'chapter', dir: 's',
    signPos: [-6.8, 26.2],
    blockPos: [-4.6, 26.6], blockHalf: [1.85, 0.9],
    mistBounds: { x0: -11.6, x1: -2.4, z0: 25.8, z1: 33.2 },
    exitPos: [-4.6, 29.8], exitWidth: 3.1,
    corridor: { x0: -6.4, x1: -2.8, z0: 25.4, z1: 30.6 },
    trigger: { x0: -6.6, x1: -2.6, z0: 28.4, z1: 31.2 },
    departYaw: 0,
    title: '五 · 许都深雪', boss: '司空长史 · 崔玄', sub: '深宅落雪 · 终局听刀',
    lockHint: '先斩周默 · 赴许都雪夜', gateColor: 0xeef0e4, accentHex: '#e4e6d8',
    mistBoost: 0.015, warmShift: -0.02,
    localParticles: [
      { kind: 'leaves', color: 0xc8a458, rate: 2.2, area: { x0: -8.2, z0: 24.8, x1: -1.6, z1: 31.4 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'whoosh', vol: 0.12, minGap: 7.5, maxGap: 12.0 },
  },
  {
    id: 's_gauntlet', route: 'south', wing: 'south', region: 0, mode: 'gauntlet', dir: 's',
    signPos: [6.8, 26.2],
    blockPos: [4.6, 26.6], blockHalf: [1.85, 0.9],
    mistBounds: { x0: 2.4, x1: 11.0, z0: 25.8, z1: 33.2 },
    exitPos: [4.6, 29.8], exitWidth: 3.1,
    corridor: { x0: 2.8, x1: 6.4, z0: 25.4, z1: 30.6 },
    trigger: { x0: 2.6, x1: 6.6, z0: 28.4, z1: 31.2 },
    departYaw: 0,
    title: '终 · 千里独行', boss: '南道五关 · 一命连战', sub: '孤刃贯五关 · 硬核滚雪球',
    lockHint: '斩尽南道五首领解封', gateColor: 0xffd86e, accentHex: '#ffdc76',
    mistBoost: 0.01, warmShift: 0.03,
    localParticles: [
      { kind: 'dust', color: 0xe0c48a, rate: 2.6, area: { x0: 2.0, z0: 24.8, x1: 8.0, z1: 31.4 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'exitChime', vol: 0.14, minGap: 8.5, maxGap: 13.0 },
  },

  // ---- WEST NORTH-VALLEY ROADS (walk seamlessly west through Hideout West Fence x = -15.0 into 嵩西竹林山谷) ----
  {
    id: 'n0', route: 'north', wing: 'north', region: 0, mode: 'chapter', dir: 'w',
    signPos: [-28.8, -6.6],
    blockPos: [-25.2, -4.6], blockHalf: [0.95, 1.65],
    mistBounds: { x0: -37.0, x1: -23.6, z0: -6.8, z1: -2.4 },
    exitPos: [-33.6, -4.6], exitWidth: 3.0,
    corridor: { x0: -35.0, x1: -23.0, z0: -6.2, z1: -3.0 },
    trigger: { x0: -36.0, x1: -32.0, z0: -6.4, z1: -2.8 },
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
    id: 'n1', route: 'north', wing: 'north', region: 1, mode: 'chapter', dir: 'w',
    signPos: [-26.8, 0.7],
    blockPos: [-25.2, 2.7], blockHalf: [0.95, 1.6],
    mistBounds: { x0: -37.0, x1: -24.4, z0: 0.7, z1: 4.8 },
    exitPos: [-33.6, 2.7], exitWidth: 2.8,
    corridor: { x0: -35.0, x1: -23.0, z0: 1.2, z1: 4.2 },
    trigger: { x0: -36.0, x1: -32.0, z0: 1.0, z1: 4.4 },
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
    id: 'n2', route: 'north', wing: 'north', region: 2, mode: 'chapter', dir: 'w',
    signPos: [-26.8, 7.2],
    blockPos: [-25.2, 9.2], blockHalf: [0.95, 1.5],
    mistBounds: { x0: -37.0, x1: -23.6, z0: 5.8, z1: 11.2 },
    exitPos: [-33.6, 9.2], exitWidth: 2.6,
    corridor: { x0: -35.0, x1: -23.0, z0: 7.8, z1: 10.6 },
    trigger: { x0: -36.0, x1: -32.0, z0: 7.6, z1: 10.8 },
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
    id: 'n3', route: 'north', wing: 'north', region: 3, mode: 'chapter', dir: 'n',
    signPos: [-15.9, -8.6],
    blockPos: [-18.2, -7.2], blockHalf: [1.65, 0.85],
    mistBounds: { x0: -20.6, x1: -15.8, z0: -25.4, z1: -6.4 },
    exitPos: [-18.2, -13.6], exitWidth: 3.1,
    corridor: { x0: -19.8, x1: -16.6, z0: -14.0, z1: -6.4 },
    trigger: { x0: -20.0, x1: -16.4, z0: -14.8, z1: -11.9 },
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
    id: 'n_gauntlet', route: 'north', wing: 'north', region: 0, mode: 'gauntlet', dir: 'n',
    signPos: [-28.0, -9.2],
    blockPos: [-26.0, -7.2], blockHalf: [1.65, 0.85],
    mistBounds: { x0: -28.6, x1: -23.6, z0: -25.4, z1: -6.4 },
    exitPos: [-26.0, -13.6], exitWidth: 3.1,
    corridor: { x0: -27.6, x1: -24.4, z0: -14.0, z1: -6.4 },
    trigger: { x0: -27.8, x1: -24.2, z0: -14.8, z1: -11.9 },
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

/** Smoothly curving organic East Waterway riverbanks (east of Herb Garden, with central headland jutting to x≈31.5 at z=0!). */
export function eastRiverWestX(z: number): number {
  const a = z / 2.2, b = (z - 5.0) / 2.8;
  const headland = Math.exp(-(a * a)) * 3.8;
  const cove = -Math.exp(-(b * b)) * 0.45;
  const meander = Math.sin((z + 4.0) * 0.17) * 0.55;
  return 27.4 + headland + cove + meander;
}
export function eastRiverEastX(z: number): number {
  const a = z / 3.0, b = (z - 5.2) / 3.4;
  const promontory = -Math.exp(-(a * a)) * 1.3;
  const bay = Math.exp(-(b * b)) * 1.5;
  const meander = Math.cos((z + 4.0) * 0.15) * 0.7;
  return 41.8 + promontory + bay + meander;
}
/** Smoothly curving brook center Z connecting Hideout Bamboo Channel (x=15.3, z=7.4) east into the East Waterway River (x=27.6, z=8.6). */
export function brookCenterZ(x: number): number {
  const t = Math.max(0, Math.min(1, (x - 15.0) / 13.0));
  return 7.6 + t * 1.1 + Math.sin(t * Math.PI) * 0.65;
}

/** Whether (x, z) lies inside walkable roads, river, brook, wheat plots, or landmark footprints (keeps stray weeds clean). */
export function isOnHideoutTrail(x: number, z: number): boolean {
  if (x >= SOUTH_FORK_HUB.x0 - 0.5 && x <= SOUTH_FORK_HUB.x1 + 0.5 && z >= SOUTH_FORK_HUB.z0 - 0.5 && z <= SOUTH_FORK_HUB.z1 + 0.5) return true;
  if (x >= EAST_FORK_HUB.x0 - 0.5 && x <= EAST_FORK_HUB.x1 + 0.5 && z >= EAST_FORK_HUB.z0 - 0.5 && z <= EAST_FORK_HUB.z1 + 0.5) return true;
  if (x >= NORTH_FORK_HUB.x0 - 0.5 && x <= NORTH_FORK_HUB.x1 + 0.5 && z >= NORTH_FORK_HUB.z0 - 0.5 && z <= NORTH_FORK_HUB.z1 + 0.5) return true;
  if (x >= 26.8 && x <= 44.0 && z >= -18.0 && z <= 28.0) return true; // broad meandering East Waterway River & banks
  if (x >= 14.4 && x <= 28.5 && z >= 6.8 && z <= 10.6) return true;   // bamboo stream confluence brook
  if (x >= -46.0 && x <= -4.6 && z >= 16.0 && z <= 21.6) return true; // standing golden wheat terraces
  if (x >= -46.0 && x <= -11.4 && z >= 11.4 && z <= 16.2) return true; // far-west wheatfield continuation along s0
  if (x >= -46.0 && x <= -22.0 && z >= 21.0 && z <= 38.0) return true; // far-west wheat sea
  if (x >= -11.4 && x <= -7.0 && z >= 25.8 && z <= 30.8) return true; // farewell pavilion footprint
  if (x >= -13.4 && x <= -10.4 && z >= 20.6 && z <= 26.2) return true; // brick road-arch footprint
  if (x >= -28.4 && x <= -16.0 && z >= -26.0 && z <= -13.0) return true; // Hangu & North Gauntlet cliff stairs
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

/** Fast batched voxel prism via flora.plot(w).masses — zero cell-map bloat for towering peaks & horizon scenery! */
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
      if (edge < 3 + Math.floor(ne * 8)) continue;
      const n = wildNoise(x, z, seed);
      const col = n < 0.32 ? K.earthD : n < 0.74 ? K.earth : n < 0.90 ? V.track : K.earthL;
      w.set(x, -1, z, col);
    }
  }
}

/** Sparse, weathered earth-blended sandstone stepping slabs along main roads. */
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

/** Packed loess dirt country road with authentic twin cart-wheel ruts & organic curved grassy shoulders. */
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

  if (style === 'field') {
    w.box(X0, 0, Z0, X1, 3, Z1, V.ramD);
    w.box(X0 + 3, 1, Z0 + 3, X1 - 3, 3, Z1 - 3, V.soilD);
    w.box(X0, 4, Z0, X1, 4, Z0 + 2, K.grass[0]);
    w.box(X0, 4, Z1 - 2, X1, 4, Z1, K.grass[0]);
    w.box(X0, 4, Z0, X0 + 2, 4, Z1, K.grass[1]);
    w.box(X1 - 2, 4, Z0, X1, 4, Z1, K.grass[1]);
    return;
  }

  if (style === 'camp') {
    w.box(X0, 0, Z0, X1, 4, Z1, V.stoneD);
    w.box(X0 + 2, 5, Z0 + 2, X1 - 2, 7, Z1 - 2, V.ram);
    w.box(X0 + 3, 8, Z0 + 3, X1 - 3, 8, Z1 - 3, K.grass[1]);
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

/** Jagged, sculptural Mount Song stepped granite crag peak. */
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
  // Timber waterwheel turning directly in the East Waterway river beside the mill!
  const wx = C(xm) + 22, wz = C(zm) + 4;
  c.w.box(wx - 4, -4, wz - 6, wx + 4, 12, wz - 4, V.stoneD);
  c.w.box(wx - 10, 11, wz - 1, wx + 2, 13, wz + 1, K.iron);
  wheelV(c.w, wx, 12, wz, 16, 'z', V.woodD, V.wood, K.iron, 3, 3);
  if (lit) {
    lantern(c, C(xm) - 16, 22, C(zm) + 12, true);
    c.light([xm - 1.1, 1.6, zm + 1.0], 0xffb860, 1.35, 5.8);
  }
}

/** Rustic thatched riverside fisherman's shed sitting on the protruding rocky headland between s2 bridge & s3 pier. */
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

// ------------------------------------------------------------------ Natural Earth Ground, East Waterway River & Three-Wing Roads
export function buildHideoutTrailsGround(c: Ctx) {
  const w = c.w;

  // 1. Central South Land Valley Clearing (嵩南陆道 — spacious 4-road layout, Ch1 right outside South Gate!)
  paveWildEarth(w, SOUTH_FORK_HUB.x0 - 0.6, 10.6, SOUTH_FORK_HUB.x1 + 0.6, 26.0, 17);
  paveWildEarth(w, -6.6, 24.4, -2.4, 38.5, 29);
  paveWildEarth(w, 2.4, 24.4, 6.6, 38.5, 37);
  laySteppingStonesZ(w, 0.4, 10.6, 23.8, 8, 11);
  laySteppingStonesZ(w, -4.6, 25.0, 36.5, 7, 19);
  laySteppingStonesZ(w, 4.6, 25.2, 36.5, 5, 23);

  // 2. Southwest Harvested Wheat Stubble & Natural Country Roads (close s0 wheatfield cart track + s1 imperial brick-arch road)
  paveStubble(w, -46.0, 25.6, -7.0, 39.0, true);
  paveStubble(w, -46.0, 11.2, -16.0, 12.6, false);
  paveDirtRoad(w, -46.0, 12.6, -4.2, 15.8, true, true);      // s0: close golden wheatfield dirt track!
  paveDirtRoad(w, -46.0, 21.8, -4.2, 25.0, true, false);     // s1: worn earth post road...
  laySteppingStonesX(w, 23.4, -34.0, -4.6, 6, 31);           // ...accented by stepping stones through the brick arch!
  // Quiet SE harvested farm plots tucked along the southern hillside (replaces old SE river!)
  paveStubble(w, 6.8, 25.8, 21.0, 38.5, false);

  // 3. EAST HERB-GARDEN WATERWAY (cross Herb Garden -> East Riverbank -> Broad Meandering Turquoise River -> s2 Bridge & s3 Ferry Pier!)
  // Natural earth walkway continuing straight out of Herb Garden East Gateway (x=23.5) onto the broad East Riverbank
  paveWildEarth(w, 22.8, -7.2, 28.2, 7.0, 61);
  laySteppingStonesX(w, 0.4, 20.2, 26.8, 6, 63);
  laySteppingStonesZ(w, 25.6, -5.6, 5.6, 6, 65);

  // Curving natural hillside brook feeding east from Hideout Bamboo Channel (x=15.3, z=7.4) straight into the East River!
  // Carved 5 voxels deep (bed top = -0.28m < water SDF solidY - 0.12 = -0.23m) so water gets crisp shoreline foam ONLY at real banks!
  for (let X = C(14.8); X <= C(28.4); X++) {
    const xm = (X + 0.5) * CELL;
    const cz = brookCenterZ(xm);
    const z0 = C(cz - 0.85), z1 = C(cz + 0.85);
    w.box(X, -5, z0, X, -1, z1, null);
    w.box(X, -6, z0, X, -5, z1, V.bed);
  }
  c.water(14.6, 6.8, 27.2, 10.6, V.water, -0.07);

  // Broad Meandering Turquoise East Waterway River (z = -17.5..+28.0, deep bed -6..-5 so water reads deep teal with crisp shore ripples!)
  for (let Z = C(-17.5); Z <= C(28.0); Z++) {
    const zm = (Z + 0.5) * CELL;
    const x0 = C(eastRiverWestX(zm)), x1 = C(eastRiverEastX(zm));
    w.box(x0, -5, Z, x1, -1, Z, null);
    w.box(x0, -6, Z, x1, -5, Z, V.bed);
  }
  c.water(27.2, -17.5, 44.5, 29.0, V.water, -0.07);

  // s2 (East Waterway North Branch): Waterwheel Timber River Bridge spanning x = 27.0..42.8, z = -6.2..-3.4!
  paveDirtRoad(w, 25.2, -6.4, 27.8, -3.2, true, false);
  for (let X = C(27.0); X <= C(42.8); X++) {
    const seam = (X + 2000) % 5 === 0;
    w.box(X, -1, C(-6.1), X, -1, C(-3.5), seam ? V.woodD : (X % 2 === 0 ? V.plank : V.woodL));
  }
  for (const bz of [C(-6.2), C(-3.4)]) {
    w.box(C(27.0), 0, bz, C(42.8), 1, bz, V.woodD);
    for (let x = C(27.4); x <= C(42.4); x += 28) {
      w.box(x - 1, -4, bz - 1, x + 1, 6, bz + 1, V.post);
      w.box(x - 1, 7, bz - 1, x + 1, 7, bz + 1, V.woodL);
    }
  }
  // Far-east bridgehead landing & dirt trail disappearing into the eastern bamboo hills!
  w.box(C(42.2), -3, C(-6.6), C(46.0), -1, C(-3.0), K.earth);
  paveDirtRoad(w, 42.4, -6.2, 55.0, -3.4, true, false);
  laySteppingStonesX(w, -4.8, 42.8, 50.0, 5, 43);
  for (const [rx, rz] of [[29.2, -6.8], [33.4, -2.8], [31.2, -2.7], [36.2, -6.8]] as const) {
    w.box(C(rx) - 4, -4, C(rz) - 3, C(rx) + 4, 0, C(rz) + 3, V.stoneD);
    w.box(C(rx) - 3, 1, C(rz) - 2, C(rx) + 3, 1, C(rz) + 2, V.stoneL);
  }

  // s3 (East Waterway South Branch): 松溪木渡口 weathered timber ferry pier over the calm southern cove (x = 27.0..36.4, z = 3.4..6.2)!
  paveDirtRoad(w, 25.2, 3.2, 27.6, 6.4, true, false);
  for (let X = C(27.0); X <= C(36.4); X++) {
    const seam = (X + 2000) % 5 === 0;
    w.box(X, -1, C(3.4), X, -1, C(6.2), seam ? V.woodD : (X % 2 === 0 ? V.plank : V.woodL));
  }
  for (const pz of [C(3.3), C(6.3)]) {
    for (let x = C(27.6); x <= C(36.2); x += 22) {
      w.box(x - 1, -4, pz - 1, x + 1, 4, pz + 1, V.post);
      w.box(x - 1, 5, pz - 1, x + 1, 5, pz + 1, HC.rope);
    }
  }

  // 4. North Valley Natural Mountain Clearing & 5 Widely-Separated Wilderness Trails
  paveWildEarth(w, NORTH_FORK_HUB.x0 - 0.6, -6.6, -14.2, 10.6, 53);
  paveWildEarth(w, -27.8, -6.6, -22.4, -2.8, 59);
  laySteppingStonesX(w, -0.7, -21.8, -14.8, 6, 61);

  paveDirtRoad(w, -46.0, -6.2, -22.8, -3.0, true, true);

  // Deep Shaded Mount Song Mountain Brook (西谷深涧) cleanly dividing n0 & n1
  w.box(C(-45.0), -3, C(-1.6), C(-23.4), -1, C(-0.2), null);
  w.box(C(-45.0), -4, C(-1.6), C(-23.4), -3, C(-0.2), V.bed);
  c.water(-45.0, -1.6, -23.4, -0.2, V.water, -0.07);

  paveDirtRoad(w, -46.0, 1.2, -22.8, 4.2, true, false);
  laySteppingStonesX(w, 2.7, -38.0, -23.2, 5, 67);
  for (let Z = C(-1.9); Z <= C(0.1); Z++) w.box(C(-29.2), -1, Z, C(-27.4), -1, Z, Z % 3 === 0 ? V.woodD : V.plank);
  for (const bx of [C(-29.2), C(-27.4)]) w.box(bx, 0, C(-1.8), bx, 3, C(0.0), V.post);

  paveDirtRoad(w, -46.0, 7.8, -22.8, 10.6, true, false);
  for (let X = C(-42.0); X <= C(-23.6); X += 9) {
    w.box(X, -1, C(8.2), X + 3, -1, C(10.2), V.woodD);
    w.box(X + 1, -1, C(8.3), X + 2, -1, C(10.1), V.wood);
  }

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
  paveWildEarth(w, -27.8, -14.2, -24.2, -6.2, 79);
  laySteppingStonesZ(w, -26.0, -13.6, -6.0, 5, 83);
}

// ------------------------------------------------------------------ Static Solids (100% Backed by Visible Voxels or Real Carved Water!)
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
    // South Land Valley BOLD Physical Separators
    mbox(-24.0, -4.8, 16.2, 21.4, 1.2),   // 5.2m raised golden wheatfield terrace between close s0 & s1
    mbox(5.4, 24.5, 11.4, 24.4, 1.2),     // Serene SE Mount Song bamboo/oak foothills framing right side of South Valley!
    mbox(-24.0, -6.8, 25.4, 32.0, 1.0),   // Farewell pavilion bank & south harvested wheatfields (s1 south / s4 west)
    mbox(6.8, 24.5, 25.4, 32.0, 1.0),     // Solitary blade stele ridge & SE harvested terraces (s_gauntlet east)
    mbox(-2.4, 2.4, 25.4, 32.0, 1.0),     // 4.8m lush mossy hillside island splitting s4 & s_gauntlet!
    // East Herb-Garden Waterway BOLD Physical Separators
    mbox(16.4, 23.6, 6.0, 11.2, 1.2),     // Mossy bamboo-stream confluence brook bank sealing south edge of Herb Garden
    mbox(23.8, 37.4, -14.0, -6.8, 1.2),   // North East-Riverbank & Waterwheel Mill bounding s2 bridge north
    mbox(27.8, 37.4, -2.8, 2.8, 1.2),     // 5.6m rocky reed headland + Fisherman Shed + river bay dividing s2 bridge & s3 pier!
    mbox(23.8, 37.4, 6.8, 13.6, 1.2),     // South East-Riverbank & brook mouth bounding s3 ferry pier south
    // Sculpted limestone ridge wall separating North Valley (z <= 10.6) from South Wheatfields (z >= 12.6)
    mbox(-35.8, -15.4, 11.0, 12.2, 1.2),
    // North Valley BOLD Physical Separators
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

// ------------------------------------------------------------------ Full Unified Mount Song Three-Wing Valley Build + Anti-Void Ring
export function buildHideoutTrails(c: Ctx, lit: boolean) {
  const w = c.w;
  const goldCrop = cropOf('summer', 0);
  const warmCrop = cropOf('summer', 1);

  // 1. BOLD Physical Terrain Dividers Matching Every Static Solid Box (ZERO phantom airwalls!)
  mountBank(w, -24.0, 16.2, -4.8, 21.4, 4, 'field', 11);       // 5.2m raised golden wheatfield terrace between s0 & s1
  mountBank(w, 5.4, 11.4, 24.5, 24.4, 7, 'grass', 19);         // Serene SE Mount Song bamboo/oak foothills!
  mountBank(w, -24.0, 25.4, -6.8, 32.0, 4, 'grass', 23);       // SW pavilion bank & wheat stubble
  mountBank(w, 6.8, 25.4, 24.5, 32.0, 6, 'grass', 29);         // SE blade stele ridge & terraced hillside
  mountBank(w, -2.4, 25.4, 2.4, 32.0, 8, 'grass', 31);         // 4.8m lush mossy hillside island dividing s4 & s_gauntlet!
  // East Herb-Garden Waterway banks & central fisherman headland
  mountBank(w, 16.4, 6.0, 23.6, 7.2, 5, 'river', 33);          // North bank of bamboo-stream confluence brook
  mountBank(w, 16.4, 9.6, 23.6, 11.2, 6, 'river', 34);         // South bank of bamboo-stream confluence brook
  mountBank(w, 23.8, -14.0, 27.6, -6.8, 6, 'river', 37);       // North bank hosting Waterwheel Mill approach
  mountBank(w, 27.8, -12.6, 33.4, -7.2, 5, 'river', 39);       // Mill riverbank plinth
  mountBank(w, 27.8, -2.8, 31.2, 2.8, 7, 'river', 35);         // 5.6m protruding rocky headland between s2 bridge & s3 pier!
  mountBank(w, 23.8, 6.8, 27.4, 7.8, 5, 'river', 38);          // South bank west of brook mouth
  mountBank(w, 23.8, 10.2, 27.4, 13.6, 6, 'river', 40);        // South bank south of brook mouth
  // North/South valley limestone ridge wall & North Valley dividers
  mountBank(w, -35.8, 11.0, -15.4, 12.2, 10, 'cliff', 41);
  mountBank(w, -35.4, -2.6, -23.4, -1.7, 7, 'river', 43);
  mountBank(w, -35.4, -0.1, -23.4, 0.8, 6, 'river', 44);
  mountBank(w, -35.4, 4.6, -23.4, 7.4, 8, 'camp', 47);
  mountBank(w, -35.8, -14.4, -28.0, -6.6, 18, 'cliff', 53);
  mountBank(w, -24.0, -14.4, -20.2, -6.6, 20, 'cliff', 59);
  mountBank(w, -16.2, -14.4, -15.0, -6.6, 16, 'cliff', 61);

  // Scenic wayside lantern shrine, bushes & crossroads fingerpost crowning the 4.8m island between s4 & s_gauntlet
  {
    const px = C(0.0), pz = C(26.2);
    w.box(px - 22, 0, pz - 4, px + 22, 4, pz - 2, V.stoneD);
    w.box(px - 20, 5, pz - 4, px + 20, 5, pz - 2, V.stoneL);
    w.box(px - 1, 5, pz + 4, px + 1, 24, pz + 6, V.post);
    w.box(px - 12, 19, pz + 4, px - 1, 22, pz + 6, V.woodL);
    w.box(px + 1, 16, pz + 4, px + 12, 19, pz + 6, V.wood);
    const sx = C(0.0), sz = C(28.8);
    w.box(sx - 5, 5, sz - 5, sx + 5, 8, sz + 5, V.stoneD);
    w.box(sx - 3, 9, sz - 3, sx + 3, 18, sz + 3, V.stone);
    w.box(sx - 2, 19, sz - 2, sx + 2, 23, sz + 2, 0xffd280, 1);
    w.box(sx - 6, 24, sz - 6, sx + 6, 26, sz + 6, HV.tileD);
    w.box(sx - 4, 27, sz - 4, sx + 4, 28, sz + 4, HV.tileL);
    c.light([0.0, 1.85, 28.8], 0xffbe68, 1.35, 6.5);
    for (const [bx, bz, r2] of [[-1.5, 27.8, 6], [1.6, 27.4, 6], [-1.2, 30.2, 5], [1.4, 30.0, 5]] as const) {
      const BX = C(bx), BZ = C(bz);
      w.box(BX - r2, 4, BZ - r2, BX + r2, 8, BZ + r2, 0x4b6232);
      w.box(BX - r2 + 2, 9, BZ - r2 + 2, BX + r2 - 2, 11, BZ + r2 - 2, 0x627c40);
    }
    stoneCluster(c, C(-1.6), C(26.4));
    stoneCluster(c, C(1.7), C(29.0));
  }

  // 2. REAL SWAYING GOLDEN WHEATFIELDS (between close s0 & s1 — golden hillside sea right outside South Gate!)
  wheatBed(c, C(-23.2), C(16.7), C(-14.2), C(20.9), 11, goldCrop, ['+z', '+x', '-x'], 4);
  wheatBed(c, C(-13.4), C(16.7), C(-5.4), C(20.9), 10, warmCrop, ['+z', '+x', '-x'], 4);
  for (let x = C(-23.4); x <= C(-5.2); x += 14) w.box(x, 4, C(16.3), x + 1, 10, C(16.3), V.post);
  w.box(C(-23.4), 7, C(16.3), C(-5.2), 7, C(16.3), V.woodL);
  w.box(C(-23.4), 9, C(16.3), C(-5.2), 9, C(16.3), V.wood);
  // North farmyard dressing along close s0 road (cart, straw rick, golden stooks, grain sacks)
  buildFarmCart(w, -13.0, 11.7);
  rick(frame(c.w, -17.2, 11.8, 0), 0, 0, 15, 8, 20);
  stook(frame(c.w, -20.8, 12.1, 0), 0, 0, goldCrop);
  sack(frame(c.w, -10.8, 11.9, 0), 0, 0, HC.hemp);

  // 3. Central South Gate Crossroads & Serene SE Bamboo/Oak Foothills
  for (const bx of [-1.8, 2.6]) {
    const X = C(bx), Z = C(12.0);
    w.box(X - 3, 0, Z - 3, X + 3, 9, Z + 3, V.stone);
    w.box(X - 4, 10, Z - 4, X + 4, 11, Z + 4, V.stoneL);
    lantern(c, X, 13, Z, lit);
  }
  c.light([0.4, 1.7, 12.8], 0xffc470, lit ? 2.0 : 1.0, 8.0);
  oak(w, 6.2, 13.0, 5.6, { seed: 89, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x6f7c34, leafTop: 0x98a248, low: 0.44, width: 0.98, vines: 0 });
  oak(w, 12.8, 16.5, 6.6, { seed: 97, bark: 0x4a3c30, dark: 0x30261e, leaf: 0xa47a2e, leafTop: 0xc89a3e, low: 0.42, width: 1.08, vines: 0 });
  oak(w, 18.6, 21.8, 6.2, { seed: 98, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x687e38, leafTop: 0x8aa24a, low: 0.42, width: 1.0, vines: 0 });
  grove(c, 7.6, 12.2, 23.5, 23.6, 54, 44, [5.0, 7.8]);
  oak(w, -7.8, 11.7, 5.1, { seed: 83, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x8e6f2e, leafTop: 0xb6903e, low: 0.44, width: 0.90, vines: 0 });
  {
    const lx = C(-3.0), lz = C(12.6);
    w.box(lx - 2, 0, lz - 2, lx + 2, 2, lz + 2, V.stoneD);
    w.box(lx - 1, 3, lz - 1, lx + 1, 28, lz + 1, V.post);
    w.box(lx, 26, lz - 1, lx + 9, 27, lz + 1, V.woodD);
    lantern(c, lx + 8, 22, lz, true);
    c.light([-2.4, 1.9, 12.7], 0xffb858, 1.55, 6.8);
  }

  // 4. South Valley Landmarks
  milepost(w, -4.6, 12.1);
  buildBrickRoadArch(c, -12.0, 21.8, 25.0);
  milepost(w, -5.8, 21.2);
  buildFarewellPavilion(c, -9.2, 28.0, lit);
  milepost(w, -6.8, 26.2);
  milepost(w, 6.8, 26.2);
  {
    const sx = C(8.4), sz = C(28.2);
    w.box(sx - 5, 0, sz - 5, sx + 5, 4, sz + 5, V.stoneD);
    w.box(sx - 3, 5, sz - 2, sx + 3, 28, sz + 2, V.stone);
    w.box(sx - 2, 29, sz - 2, sx + 2, 30, sz + 2, V.stoneL);
    w.box(sx, 11, sz + 2, sx, 25, sz + 2, V.goldL);
    stoneCluster(c, C(10.2), C(28.6));
  }

  // 5. EAST HERB-GARDEN WATERWAY LANDMARKS (Waterwheel Mill + s2 Bridge / Rocky Headland + Fisherman Shed / s3 Ferry Pier + Han Sailboat!)
  // Warm riverside lamp welcoming players stepping out of the Herb Garden East Gateway
  {
    const lx = C(25.8), lz = C(-2.2);
    w.box(lx - 2, 0, lz - 2, lx + 2, 2, lz + 2, V.stoneD);
    w.box(lx - 1, 3, lz - 1, lx + 1, 25, lz + 1, V.post);
    w.box(lx, 23, lz - 1, lx + 7, 24, lz + 1, V.woodD);
    lantern(c, lx + 6, 19, lz, true);
    c.light([26.2, 1.75, -2.2], 0xffbe68, 1.35, 6.2);
  }
  // s2: Waterwheel Mill & Milepost overlooking the Timber River Bridge
  buildWaterwheelMill(c, 30.8, -9.2, lit);
  milepost(w, 27.4, -7.0);
  // Central rocky headland separating s2 bridge & s3 pier: thatched Fisherman Shed, golden stooks & mossy river boulders!
  buildRiverShed(c, 29.4, 0.0);
  stook(frame(c.w, 28.0, -1.7, 0), 0, 0, goldCrop);
  stoneCluster(c, C(31.2), C(1.4));
  stoneCluster(c, C(28.4), C(1.9));
  // s3: 松溪木渡口 milepost, pier lanterns, coiled ropes, gangplank + Moored Han Wooden Sailboat & downstream skiff!
  milepost(w, 27.4, 2.5);
  for (const [lx, lz] of [[30.0, 2.9], [34.4, 2.9]] as const) {
    const X = C(lx), Z = C(lz);
    w.box(X - 1, 0, Z - 1, X + 1, 24, Z + 1, V.post);
    w.box(X - 1, 22, Z, X + 1, 23, Z + 5, V.woodD);
    lantern(c, X, 18, Z + 4, true);
    c.light([lx, 1.6, lz + 0.4], 0xffb858, 1.25, 5.5);
  }
  for (const [cx, cz] of [[28.8, 3.0], [32.2, 3.0]] as const) {
    w.box(C(cx) - 3, 0, C(cz) - 3, C(cx) + 3, 2, C(cz) + 3, HC.rope);
    w.box(C(cx) - 1, 1, C(cz) - 1, C(cx) + 1, 2, C(cz) + 1, V.woodD);
  }
  w.box(C(36.0), 1, C(4.3), C(37.6), 2, C(5.3), V.plank);
  w.box(C(36.0), 2, C(3.4), C(37.4), 2, C(3.6), HC.rope);
  buildMooredRiverboat(c, 38.6, 5.2, 1.0);
  buildMooredRiverboat(c, 36.8, 14.2, 0.72);
  // River-mouth mossy boulders & oaks framing north & south banks of the East Waterway
  oak(w, 25.0, -9.6, 6.2, { seed: 61, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x62783a, leafTop: 0x829c4c, low: 0.40, width: 0.98, vines: 0 });
  oak(w, 24.8, 11.4, 6.0, { seed: 47, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x7c6834, leafTop: 0xa28842, low: 0.42, width: 0.94, vines: 0 });
  stoneCluster(c, C(25.2), C(7.4));
  stoneCluster(c, C(19.6), C(7.1));
  stoneCluster(c, C(22.2), C(10.0));

  // 6. North Valley Landmarks + REAL V-SHAPED MOUNTAIN CANYON STAIRS & TOWERING MOUNT SONG PEAKS
  {
    const lx = C(-17.8), lz = C(-4.8);
    w.box(lx - 1, 0, lz - 1, lx + 1, 25, lz + 1, V.post);
    w.box(lx - 6, 23, lz - 1, lx, 24, lz + 1, V.woodD);
    lantern(c, lx - 5, 19, lz, true);
    c.light([-18.2, 1.75, -4.8], 0xffbc68, 1.4, 6.4);
  }
  milepost(w, -28.8, -6.6);
  for (let x = C(-34.6); x <= C(-29.8); x += 12) w.box(x, 0, C(-6.6), x + 1, 6, C(-6.6), V.post);
  w.box(C(-34.6), 4, C(-6.6), C(-29.8), 4, C(-6.6), V.wood);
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
  milepost(w, -15.9, -8.6);
  for (const [gx, gz, white] of [
    [-19.2, -10.3, false], [-18.6, -10.3, true], [-18.6, -9.6, false], [-19.2, -9.0, true],
    [-17.2, -10.3, true], [-17.2, -9.6, false], [-17.8, -9.0, true], [-17.2, -8.4, false],
    [-19.2, -8.2, false], [-18.4, -8.1, true], [-17.2, -8.1, true], [-18.0, -10.3, false],
  ] as const) {
    const X = C(gx), Z = C(gz);
    w.box(X - 1, 0, Z - 1, X + 1, 1, Z + 1, white ? V.goWhite : V.goBlack);
  }
  for (let st = 0; st < 14; st++) {
    const z0 = C(-13.8 - st * 0.78), z1 = C(-13.8 - (st + 1) * 0.78);
    const topY = st * 3 + 2;
    w.box(C(-19.8), 0, z1, C(-16.6), topY, z0, V.stone);
    w.box(C(-19.8), topY, z1, C(-16.6), topY, z0, V.stoneL);
    w.box(C(-20.2), topY, z1, C(-19.8), topY + 5, z0, V.stoneD);
    w.box(C(-16.6), topY, z1, C(-16.2), topY + 5, z0, V.stoneD);
  }
  milepost(w, -28.0, -9.2);
  pine(w, -29.2, -10.4, 7.2, 0x46382c, 0x324c32, 0x486a44, { seed: 51 });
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
  buildMountainPassArch(w, -18.2, -24.8, 41, true);
  buildMountainPassArch(w, -26.0, -24.8, 41, false);

  buildMountainPeak(w, -22.1, -20.5, 1.5, 4.2, 24, 58, 101);
  buildMountainPeak(w, -33.6, -21.0, 4.4, 5.4, 24, 78, 103);
  buildMountainPeak(w, -11.2, -21.8, 3.8, 5.0, 24, 70, 113);
  buildMountainPeak(w, -18.2, -33.2, 7.6, 5.4, 42, 92, 107);
  buildMountainPeak(w, -27.4, -33.8, 7.6, 5.4, 42, 96, 109);
  buildMountainPeak(w, -42.5, -18.5, 6.2, 6.8, 18, 76, 117);
  pine(w, -22.1, -17.6, 7.8, 0x46382c, 0x2e482e, 0x446440, { seed: 121 });
  pine(w, -22.1, -24.2, 8.6, 0x46382c, 0x2a442a, 0x40603c, { seed: 125 });
  pine(w, -30.4, -17.4, 8.6, 0x46382c, 0x2c462c, 0x42623e, { seed: 123 });
  pine(w, -13.8, -19.5, 8.2, 0x46382c, 0x324c32, 0x486a44, { seed: 127 });
  grove(c, -23.5, -23.0, -20.8, -15.0, 14, 35, [5.6, 8.4]);
  grove(c, -35.8, -22.5, -28.8, -14.8, 28, 36, [5.8, 8.8]);

  // 7. OUTER +24m ANTI-VOID HORIZON RING (ZERO Map Edges EVER from any wing!)
  // ---- A. Far-East Organic Wooded Riverbank & Hills (x = 42.5..64.0, z = -22..+38) ----
  farMass(w, 43.2, -2, -22.0, 66.0, 2, 38.0, V.stoneD, K.grass[0], V.cliffD, 2);
  farMass(w, 46.8, 3, -22.0, 66.0, 9, 36.0, V.ramD, K.grass[1], V.stoneD, 2);
  farMass(w, 52.0, 10, -22.0, 66.0, 18, 34.0, V.cliff, K.grass[2], V.cliffD, 3);
  for (let z = -15.5; z <= 27.0; z += 2.2) {
    if (z > -6.6 && z < -3.0) continue; // keep s2 bridge landing clear!
    const ex = eastRiverEastX(z);
    farMass(w, ex + 0.1, -2, z - 1.2, ex + 3.2, 1 + (Math.abs(Math.round(z)) % 2), z + 1.2, V.stoneD, K.grass[1], V.cliffD, 2);
  }
  grove(c, 44.0, -16.0, 56.0, -7.2, 46, 41, [5.4, 8.6]);
  grove(c, 44.0, -2.4, 56.0, 26.0, 82, 42, [5.4, 8.8]);
  oak(w, 45.4, -8.8, 7.2, { seed: 91, bark: 0x4a3c30, dark: 0x30261e, leaf: 0xb2842e, leafTop: 0xd8a640, low: 0.42, width: 1.15, vines: 0 });
  oak(w, 46.5, 1.8, 7.0, { seed: 92, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x647a36, leafTop: 0x869e48, low: 0.42, width: 1.1, vines: 0 });
  oak(w, 46.8, 13.5, 6.8, { seed: 93, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x9c7630, leafTop: 0xc29842, low: 0.42, width: 1.05, vines: 0 });
  // Southern horizon grassy hills extending behind s4 / s_gauntlet & SE foothills
  farMass(w, -56.0, -2, 38.5, 58.0, -1, 52.0, HC.earthD, STUBBLE.summer[0], HC.earthD, 1);

  // ---- B. Far-West & Southwest Endless Terraced Golden Wheat Sea ----
  farMass(w, -56.0, -2, 11.0, -45.5, 0, 46.0, V.earthD, K.grass[0], V.earthD, 1);
  wheatBed(c, C(-44.5), C(16.6), C(-34.0), C(21.2), 11, goldCrop, ['+z', '+x'], 2);
  wheatBed(c, C(-33.0), C(16.6), C(-24.4), C(21.2), 10, warmCrop, ['+z', '+x'], 2);
  wheatBed(c, C(-44.5), C(11.2), C(-34.2), C(12.5), 9, warmCrop, ['+z', '+x'], 1);
  wheatBed(c, C(-33.2), C(11.2), C(-24.4), C(12.5), 8, goldCrop, ['+z', '+x'], 1);
  wheatBed(c, C(-44.5), C(26.2), C(-33.0), C(31.5), 7, goldCrop, ['+z', '+x'], 0);
  wheatBed(c, C(-31.8), C(26.2), C(-24.0), C(31.5), 7, warmCrop, ['+z', '+x'], 0);
  wheatBed(c, C(-22.8), C(32.2), C(-11.0), C(37.5), 6, goldCrop, ['+z', '+x'], 0);
  farMass(w, -56.0, 0, 9.0, -45.5, 10, 28.0, V.ramD, K.grass[1], V.earthD, 2);
  oak(w, -36.5, 11.2, 6.4, { seed: 94, bark: 0x4a3c30, dark: 0x30261e, leaf: 0xa27c30, leafTop: 0xc89e40, low: 0.42, width: 1.05, vines: 0 });
  rick(frame(c.w, -28.6, 18.8, 0), 0, 0, 14, 8, 20);

  // ---- C. Far-West Mount Song Bamboo Foothills ----
  farMass(w, -56.0, -2, -26.0, -45.5, 0, 12.0, V.cliffD, K.grass[0], V.cliffD, 1);
  farMass(w, -56.0, 0, -26.0, -37.0, 12, -6.6, V.cliff, K.grass[1], V.cliffD, 3);
  farMass(w, -56.0, 0, -26.0, -44.0, 18, 4.0, V.cliff, K.grass[0], V.cliffD, 3);
  grove(c, -45.5, -14.8, -28.6, -7.0, 44, 30, [5.0, 8.2]);
  grove(c, -45.5, -5.8, -36.5, 10.5, 42, 31, [5.0, 8.0]);
  oak(w, -37.0, -8.5, 6.8, { seed: 95, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x8e6e2c, leafTop: 0xb6923c, low: 0.42, width: 1.05, vines: 0 });
  pine(w, -41.0, -13.0, 7.8, 0x46382c, 0x324c32, 0x486a44, { seed: 96 });
  stoneCluster(c, C(-20.4), C(11.6));
  stoneCluster(c, C(-28.0), C(11.6));
}

// ------------------------------------------------------------------ Mount Song Ink-Wash Mountain Mist Veil v2 (WebGL1-Safe!)
// Sculpted 3D smoky cloud-bank core (depthWrite: true -> eliminates ghost ink outlines of hidden landmarks!)
// + 5 airy drifting 4×4 Bayer pixel-dithered mist strata hovering across the trail mouth & ridges (twilight ink-wash palette, NEVER loud white!)
const MIST_VS = `
varying vec3 vW;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

// Sculpted billowing 3D mist-core vertex shader: raises interior into soft voxel-stepped rolling cloud domes (y = 0..2.7m)
const MIST_CORE_VS = `
uniform vec2 uMin;
uniform vec2 uMax;
uniform vec2 uDir;
uniform float uT;
uniform float uSeed;
uniform float uMaxH;
varying vec3 vW;
varying float vDome;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float dxL = wp.x - uMin.x;
  float dxR = uMax.x - wp.x;
  float dzT = wp.z - uMin.y;
  float dzB = uMax.y - wp.z;
  float inMouth = (uDir.x < -0.5) ? dxR : (uDir.x > 0.5) ? dxL : (uDir.y > 0.5) ? dzT : dzB;
  float side = min((abs(uDir.x) > 0.5) ? min(dzT, dzB) : min(dxL, dxR), 3.0);
  float farE = (uDir.x < -0.5) ? dxL : (uDir.x > 0.5) ? dxR : (uDir.y > 0.5) ? dzB : dzT;
  float mask = smoothstep(0.35, 1.9, inMouth) * smoothstep(-0.35, 0.85, side) * smoothstep(-0.4, 0.9, farE);
  float b1 = sin(wp.x * 0.62 + uT * 0.14 + uSeed) * cos(wp.z * 0.58 - uT * 0.11 - uSeed);
  float b2 = sin((wp.x - wp.z) * 0.85 - uT * 0.10 + uSeed * 1.7) * 0.45;
  float billow = clamp((b1 * 0.65 + b2 * 0.35) * 0.5 + 0.5, 0.0, 1.0);
  float h = mask * (0.78 + billow * 0.28) * uMaxH;
  // Quantize cloud crest height onto subtle 0.14m voxel-art elevation bands!
  wp.y = max(0.05, floor(h / 0.14) * 0.14);
  vDome = clamp(mask * (0.50 + billow * 0.55), 0.0, 1.0);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const MIST_CORE_FS = `
uniform vec3 uCol;
uniform vec3 uShade;
uniform vec3 uHi;
uniform vec2 uMin;
uniform vec2 uMax;
uniform vec2 uDir;
uniform float uT;
uniform float uSeed;
varying vec3 vW;
varying float vDome;

float cloudWave(vec2 p, float t, float seed) {
  vec2 a = p * 0.45 + vec2(t * 0.12, -t * 0.08) + seed * 2.7;
  vec2 b = p * 0.92 + vec2(-t * 0.09, t * 0.07) - seed * 1.4;
  float w1 = sin(a.x + cos(a.y * 1.1) * 1.3) * cos(a.y - sin(a.x * 0.85) * 1.1);
  float w2 = sin(b.x - b.y * 0.9) * 0.45;
  return (w1 * 0.65 + w2 * 0.35) * 0.5 + 0.5;
}

void main() {
  vec2 wp = (floor(vW.xz / 0.18) + 0.5) * 0.18;
  float dxL = wp.x - uMin.x;
  float dxR = uMax.x - wp.x;
  float dzT = wp.y - uMin.y;
  float dzB = uMax.y - wp.y;
  float inMouth = (uDir.x < -0.5) ? dxR : (uDir.x > 0.5) ? dxL : (uDir.y > 0.5) ? dzT : dzB;
  float side = (abs(uDir.x) > 0.5) ? min(dzT, dzB) : min(dxL, dxR);
  float farE = (uDir.x < -0.5) ? dxL : (uDir.x > 0.5) ? dxR : (uDir.y > 0.5) ? dzB : dzT;
  float cw = cloudWave(wp, uT, uSeed);
  // Smooth contoured outer clip (NO scattered single-pixel Bayer dots on the depth-writing core -> clean zero-noise depth!)
  float edge = smoothstep(0.95, 2.2, inMouth + (cw - 0.5) * 1.1) * smoothstep(-0.25, 0.9, side + (cw - 0.5) * 0.9) * smoothstep(-0.35, 0.8, farE + (cw - 0.5) * 0.8);
  if (edge < 0.45) discard;

  // Gentle 4-step Mount Song twilight ink-wash cloud shading (recessive smoky slate -> mist -> soft warm ridge)
  float toneK = clamp(vDome * 0.62 + cw * 0.46, 0.0, 1.0);
  vec3 c1 = mix(uShade, uCol, smoothstep(0.18, 0.55, toneK));
  vec3 col = mix(c1, uHi, smoothstep(0.58, 0.92, toneK));
  gl_FragColor = vec4(col, 1.0);
}`;

// Pure WebGL1 GLSL ES 1.00 — fine 0.14m pixel blocks + exact 4x4 Bayer ordered dithering for airy drifting mist wisps!
const MIST_WISP_FS = `
uniform vec3 uCol;
uniform vec3 uShade;
uniform vec3 uHi;
uniform vec2 uMin;
uniform vec2 uMax;
uniform vec2 uDir;
uniform float uT;
uniform float uSeed;
uniform float uLayer;
uniform float uAlpha;
varying vec3 vW;
varying vec2 vUv;

float bayer4(vec2 p) {
  vec2 q = mod(floor(p), 4.0);
  float b0 = mod(q.x, 2.0) * 2.0 + mod(q.y, 2.0);
  float b1 = floor(q.x * 0.5) * 2.0 + floor(q.y * 0.5);
  float m0 = (b0 < 0.5) ? 0.0 : (b0 < 1.5) ? 3.0 : (b0 < 2.5) ? 2.0 : 1.0;
  float m1 = (b1 < 0.5) ? 0.0 : (b1 < 1.5) ? 3.0 : (b1 < 2.5) ? 2.0 : 1.0;
  return (m0 * 4.0 + m1 + 0.5) / 16.0;
}

float cloudWave(vec2 p, float t, float seed) {
  vec2 a = p * 0.52 + vec2(t * 0.20, -t * 0.13) + seed * 3.1;
  vec2 b = p * 1.04 + vec2(-t * 0.15, t * 0.11) - seed * 1.7;
  float w1 = sin(a.x + cos(a.y * 1.15) * 1.35) * cos(a.y - sin(a.x * 0.9) * 1.15);
  float w2 = sin(b.x * 1.05 - b.y * 0.9) * 0.5;
  return (w1 * 0.65 + w2 * 0.35) * 0.5 + 0.5;
}

void main() {
  vec2 pixIdx = floor(vW.xz / 0.14);
  vec2 wp = (pixIdx + 0.5) * 0.14;

  float dxL = wp.x - uMin.x;
  float dxR = uMax.x - wp.x;
  float dzT = wp.y - uMin.y;
  float dzB = uMax.y - wp.y;

  float inMouth = (uDir.x < -0.5) ? dxR : (uDir.x > 0.5) ? dxL : (uDir.y > 0.5) ? dzT : dzB;
  float sideA = (abs(uDir.x) > 0.5) ? dzT : dxL;
  float sideB = (abs(uDir.x) > 0.5) ? dzB : dxR;
  float farEnd = (uDir.x < -0.5) ? dxL : (uDir.x > 0.5) ? dxR : (uDir.y > 0.5) ? dzB : dzT;

  float cw = cloudWave(wp, uT, uSeed + uLayer * 1.43);
  float cw2 = cloudWave(wp * 0.62 + vec2(1.9, -2.4), uT * 0.72, uSeed + 4.2);

  float mouthFeather = smoothstep(-0.25, 2.3 + uLayer * 0.45, inMouth + (cw - 0.5) * 1.55);
  float sideFeather = smoothstep(-0.55, 1.35, min(sideA, sideB) + (cw2 - 0.5) * 1.25);
  float farFeather = smoothstep(-0.65, 1.1, farEnd + (cw - 0.5) * 1.0);
  float shape = mouthFeather * sideFeather * farFeather;

  float dens = clamp(shape * (0.42 + cw * 0.56 + cw2 * 0.22), 0.0, 1.05);
  if (dens < bayer4(pixIdx)) discard;

  float crest = clamp(uLayer * 0.48 + cw * 0.42 + cw2 * 0.16, 0.0, 1.0);
  vec3 col = mix(mix(uShade, uCol, smoothstep(0.15, 0.55, crest)), uHi, smoothstep(0.55, 0.92, crest));
  gl_FragColor = vec4(col, uAlpha);
}`;

const MIST_CURTAIN_FS = `
uniform vec3 uCol;
uniform vec3 uShade;
uniform vec3 uHi;
uniform float uT;
uniform float uSeed;
uniform float uAlpha;
uniform float uSolidCore;
varying vec3 vW;
varying vec2 vUv;

float bayer4(vec2 p) {
  vec2 q = mod(floor(p), 4.0);
  float b0 = mod(q.x, 2.0) * 2.0 + mod(q.y, 2.0);
  float b1 = floor(q.x * 0.5) * 2.0 + floor(q.y * 0.5);
  float m0 = (b0 < 0.5) ? 0.0 : (b0 < 1.5) ? 3.0 : (b0 < 2.5) ? 2.0 : 1.0;
  float m1 = (b1 < 0.5) ? 0.0 : (b1 < 1.5) ? 3.0 : (b1 < 2.5) ? 2.0 : 1.0;
  return (m0 * 4.0 + m1 + 0.5) / 16.0;
}

void main() {
  vec2 pix = floor(vec2((vW.x + vW.z) / 0.15, vW.y / 0.15));
  vec2 qUv = (floor(vUv * vec2(32.0, 20.0)) + 0.5) / vec2(32.0, 20.0);
  float w = sin(qUv.x * 8.5 + uT * 0.36 + uSeed) * cos(qUv.y * 4.5 - uT * 0.22 - uSeed) * 0.5 + 0.5;
  float side = smoothstep(0.0, 0.24, qUv.x) * (1.0 - smoothstep(0.76, 1.0, qUv.x));
  float topFade = 1.0 - smoothstep(0.42, 0.96, qUv.y + (w - 0.5) * 0.28);
  float dens = clamp(side * topFade * (0.85 + w * 0.42), 0.0, 1.15);
  if (uSolidCore > 0.5) {
    if (dens < 0.48) discard;
  } else {
    if (dens < bayer4(pix)) discard;
  }
  vec3 col = mix(mix(uShade, uCol, smoothstep(0.12, 0.52, qUv.y)), uHi, smoothstep(0.55, 0.92, qUv.y));
  gl_FragColor = vec4(col, uAlpha);
}`;

/** Multi-layer Mount Song ink-wash pixel mountain mist blanketing a locked trail & its landmarks.
 *  Combines a sculpted depth-writing smoky cloud core (zero ghost outlines!) with 5 drifting 4×4 Bayer translucent mist wisps. */
export class TrailMistVeil {
  root = new THREE.Group();
  private mats: THREE.ShaderMaterial[] = [];
  private geos: THREE.BufferGeometry[] = [];
  private t = 0;

  constructor(parent: THREE.Object3D, trail: HideoutTrail, fogHex: number) {
    const b = trail.mistBounds;
    const pad = 0.7;
    const w = (b.x1 - b.x0) + pad * 2;
    const d = (b.z1 - b.z0) + pad * 2;
    const cx = (b.x0 + b.x1) * 0.5;
    const cz = (b.z0 + b.z1) * 0.5;
    const dir = trail.dir === 'w' ? new THREE.Vector2(-1, 0)
      : trail.dir === 'e' ? new THREE.Vector2(1, 0)
      : trail.dir === 's' ? new THREE.Vector2(0, 1)
      : new THREE.Vector2(0, -1);

    // Calm, moody twilight ink-wash mountain haze (anchored directly to hideout dusk fog — recessive, NEVER blinding white!)
    const fogC = new THREE.Color(fogHex);
    const isWater = trail.wing === 'east';
    const midCol = fogC.clone().lerp(new THREE.Color(isWater ? 0x768e92 : 0x86847d), 0.44);
    const shadeCol = fogC.clone().lerp(new THREE.Color(isWater ? 0x3b5056 : 0x4b4c4e), 0.42);
    const hiCol = fogC.clone().lerp(new THREE.Color(isWater ? 0xa6b8ba : 0xadaaa2), 0.48);
    const seed = trail.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 0.37, 0);

    // 1. Sculpted 3D depth-writing smoky cloud bank core (fully conceals tall brick arch, pavilion, mill & sailboat + zero ghost ink outlines!)
    const coreH = trail.id === 's3' ? 3.65 : trail.id === 's1' ? 3.55 : (trail.id === 's2' || trail.id === 's4') ? 3.25 : (trail.id === 'n3' || trail.id === 'n_gauntlet') ? 3.05 : 2.65;
    const coreGeo = new THREE.PlaneGeometry(w, d, 18, 18);
    coreGeo.rotateX(-Math.PI / 2);
    this.geos.push(coreGeo);
    const coreMat = new THREE.ShaderMaterial({
      vertexShader: MIST_CORE_VS,
      fragmentShader: MIST_CORE_FS,
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        uCol: { value: midCol.clone() },
        uShade: { value: shadeCol.clone() },
        uHi: { value: hiCol.clone() },
        uMin: { value: new THREE.Vector2(b.x0, b.z0) },
        uMax: { value: new THREE.Vector2(b.x1, b.z1) },
        uDir: { value: dir.clone() },
        uT: { value: 0 },
        uSeed: { value: seed },
        uMaxH: { value: coreH },
      },
    });
    this.mats.push(coreMat);
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.position.set(cx, 0, cz);
    coreMesh.renderOrder = 2;
    this.root.add(coreMesh);

    // 2. Four airy drifting 4×4 Bayer pixel-dithered mist strata hovering gracefully across mouth & rolling over the cloud bank!
    const heights = [0.28, 0.92, 1.65, 2.45];
    const alphas  = [0.46, 0.42, 0.38, 0.34];
    const wispGeo = new THREE.PlaneGeometry(w + 0.6, d + 0.6, 1, 1);
    wispGeo.rotateX(-Math.PI / 2);
    this.geos.push(wispGeo);
    for (let i = 0; i < heights.length; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: MIST_VS,
        fragmentShader: MIST_WISP_FS,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        uniforms: {
          uCol: { value: midCol.clone() },
          uShade: { value: shadeCol.clone() },
          uHi: { value: hiCol.clone() },
          uMin: { value: new THREE.Vector2(b.x0, b.z0) },
          uMax: { value: new THREE.Vector2(b.x1, b.z1) },
          uDir: { value: dir.clone() },
          uT: { value: 0 },
          uSeed: { value: seed },
          uLayer: { value: i / (heights.length - 1) },
          uAlpha: { value: alphas[i] },
        },
      });
      this.mats.push(mat);
      const mesh = new THREE.Mesh(wispGeo, mat);
      mesh.position.set(cx, heights[i], cz);
      mesh.renderOrder = 7 + i;
      this.root.add(mesh);
    }

    // 3. Two staggered entrance curtains: front airy Bayer wisp curtain + recessed depth-blocking mist wall sealing oblique sightlines!
    const alongZ = trail.dir === 'w' || trail.dir === 'e';
    const mouthW = (alongZ ? (b.z1 - b.z0) : (b.x1 - b.x0)) + 1.0;
    const curtainH = Math.min(2.85, coreH);
    const curGeo = new THREE.PlaneGeometry(mouthW, curtainH, 1, 1);
    this.geos.push(curGeo);
    for (let k = 0; k < 2; k++) {
      const isCore = k === 1;
      const off = isCore ? 1.85 : 0.45;
      const mat = new THREE.ShaderMaterial({
        vertexShader: MIST_VS,
        fragmentShader: MIST_CURTAIN_FS,
        transparent: !isCore,
        depthWrite: isCore,
        side: THREE.DoubleSide,
        fog: false,
        uniforms: {
          uCol: { value: midCol.clone() },
          uShade: { value: shadeCol.clone() },
          uHi: { value: hiCol.clone() },
          uT: { value: 0 },
          uSeed: { value: seed + k * 3.7 },
          uAlpha: { value: isCore ? 1.0 : 0.44 },
          uSolidCore: { value: isCore ? 1.0 : 0.0 },
        },
      });
      this.mats.push(mat);
      const cur = new THREE.Mesh(curGeo, mat);
      const px = alongZ ? (trail.blockPos[0] + dir.x * off) : cx;
      const pz = alongZ ? cz : (trail.blockPos[1] + dir.y * off);
      cur.position.set(px, curtainH * 0.5, pz);
      cur.rotation.y = alongZ ? Math.PI * 0.5 : 0;
      cur.renderOrder = isCore ? 2 : 8;
      this.root.add(cur);
    }

    parent.add(this.root);
  }

  update(dt: number) {
    this.t += dt;
    for (const m of this.mats) m.uniforms.uT.value = this.t;
  }

  dispose() {
    for (const m of this.mats) m.dispose();
    for (const g of this.geos) g.dispose();
    this.mats = [];
    this.geos = [];
    this.root.parent?.remove(this.root);
  }
}

// ------------------------------------------------------------------ Dynamic 3-State Roadside Banners, Lanterns & Calm Mist-Edge Stones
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

/** Build the runtime 3-state physical overlay for one natural trail:
 *  - 'locked': Quiet, low natural mossy stones/driftwood tucked inside the TrailMistVeil mouth (ZERO loud red barricades or tall attention-grabbing banners!)
 *  - 'active': Open road (native GateGlow mounted in show.ts) + warm lit milepost lantern + standing faction banner
 *  - 'cleared': Open road (native GateGlow mounted in show.ts) + warm lantern + diagonally cleaved banner stump & fallen cloth! */
export function buildTrailStateMesh(trail: HideoutTrail, state: ChapterState): THREE.Group {
  const vw = new VoxWorld(CELL);
  const pal = bannerPalette(trail.id);
  const g = new THREE.Group();

  if (state === 'locked') {
    // Low, natural, understated weathered boulders / river driftwood resting quietly inside the mountain mist edge
    const bx = C(trail.blockPos[0]), bz = C(trail.blockPos[1]);
    const alongZ = trail.dir === 'w' || trail.dir === 'e';
    const isWater = trail.wing === 'east';
    for (const off of [-12, 0, 11]) {
      const ox = alongZ ? 0 : off, oz = alongZ ? off : 0;
      const h = off === 0 ? 6 : 4;
      vw.box(bx + ox - 4, 0, bz + oz - 4, bx + ox + 4, h, bz + oz + 4, isWater ? V.woodD : V.cliffD);
      vw.box(bx + ox - 3, h + 1, bz + oz - 3, bx + ox + 3, h + 1, bz + oz + 3, isWater ? V.wood : V.moss);
    }
    // Weathered unlit stone cap on milepost (recessive, never draws player's eye away from active road)
    const sx = C(trail.signPos[0]), sz = C(trail.signPos[1]);
    vw.box(sx - 2, 17, sz - 2, sx + 2, 19, sz + 2, V.stoneD);
  } else {
    // Unlocked ('active' or 'cleared'): warm lit milepost lantern + standing or cleaved faction banner
    const sx = C(trail.signPos[0]), sz = C(trail.signPos[1]);
    const fx = sx + (trail.dir === 'w' ? -10 : 10), fz = sz;
    const lanCol = state === 'active' ? 0xffd888 : 0xded8c8;
    vw.box(sx - 2, 17, sz - 2, sx + 2, 22, sz + 2, lanCol, 1);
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
      vw.box(fx - 1, 4, fz - 1, fx + 1, 29, fz + 1, V.post);
      vw.box(fx - 5, 26, fz, fx + 5, 28, fz + 1, V.woodD);
      vw.box(fx - 4, 14, fz + 1, fx + 4, 25, fz + 1, pal.cloth);
      vw.box(fx - 4, 14, fz + 1, fx + 4, 16, fz + 1, pal.trim);
      vw.box(fx - 1, 18, fz + 2, fx + 1, 22, fz + 2, pal.trim);
    }
  }

  for (const m of vw.build({ rim: 0.22, edge: 0.14, ground: true })) {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }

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

// ------------------------------------------------------------------ Cohesive 3-Wing Valley Atmosphere Controller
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
    const inEastValley = heroX > 23.2 && heroZ > -8.6 && heroZ < 8.6;
    const inNorthValley = heroX < -15.2 && heroZ < 11.0;
    const outBlend = inSouthValley
      ? Math.max(0, Math.min(1, (heroZ - 11.4) / 3.2))
      : inEastValley
        ? Math.max(0, Math.min(1, (heroX - 23.2) / 3.2))
        : inNorthValley
          ? Math.max(0, Math.min(1, (-15.2 - heroX) / 3.4))
          : 0;

    if (outBlend > 0.05) {
      for (const t of HIDEOUT_TRAILS) {
        if (distToRect(heroX, heroZ, t.corridor) > 16) continue;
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
      const wing: TrailWing = inNorthValley ? 'north' : inEastValley ? 'east' : 'south';
      let sum = 0;
      const raw: number[] = [];
      for (const t of HIDEOUT_TRAILS) {
        if (t.wing !== wing) { raw.push(0); continue; }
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
        cue(m.cue, m.vol * (unlockedIds.has(bestTrail.id) ? 1 : 0.45));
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
