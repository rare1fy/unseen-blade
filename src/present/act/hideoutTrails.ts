// 断碑古窑无缝拓宽 · 自然分岔山道网（feat/chapter-crossroads）：
//   不再切入额外选关场景、绝不堆砌发光传送门！所有章节入口均为从断碑古窑直接向外自然延展的真实山路、涉水浅滩、焦木船栈与雪关官道：
//   · 南门外 · 嵩南谷口五岔古道（走出古窑南门 z = 10.6 无缝步入）：
//       - 西南偏北（s0 一·颍川残村）：焦黄麦秸车辙土道、倾覆独轮车、黄巾残布里碑；
//       - 西南偏南（s1 二·洛阳余烬）：龟裂焦砖官道、路畔发光熔铜裂痕、朱漆倒伏残柱；
//       - 东侧竹溪（s2 三·下邳寒沼）：直接衔接古窑原有东翼竹溪南延成涉水青石汀步与浮冰浅滩；
//       - 东南渡口（s3 四·锁江乌林）：焦木船板栈道跨暗江水湾、石锚墩斜拉发烫铁链与战船残桅；
//       - 正南偏西（s4 五·许都深雪）：积雪青砖官道、探枝红梅古树与惨白纸灯笼；
//       - 正南偏东（s_gauntlet 终·千里独行）：南线五章全通后清开封路巨石，顺黑金孤刃古道一命连战。
//   · 西翼缺口 · 北出山谷四岔官道（斩断铁链后向西无缝步入）：
//       - 西北（n0 北一·荒驿官道）、正西（n1 北二·毒雾药坞 + 碧毒溪渠与杜五焦炭破袖界碑）、
//         西南（n2 北三·铁甲军寨）、北坡（n3 北四·函谷玄台 + 玄石围棋残局坪）、西北坡（n_gauntlet 终·北道千里）。
//   · 真实环境路障 + 三态里程界碑 + 实时平滑气候过渡：
//       - 院内维持古窑原本暮色/天气；踏出山门走进任意岔路，天光/雾色/天空/微粒/声景在 ~0.75s 内平滑切入对应章节气候，折返进院自动回暖。
//       - 走到畅通岔路尽头的里程路口即原地戴斗笠出发加载该章，全程零切屏弹窗、零传送门框、零前景镜头遮挡。
import * as THREE from 'three';
import { VoxWorld } from '../look/voxkit';
import { CELL } from '../bestiary/kit';
import { M, hash, mix as mixC } from '../scenes/props';
import { applyMood, type Ctx, type Mood } from '../scenes/stage';
import { ambientTick, type Ambient } from '../scenes/cards';
import { GRADE } from '../look/post';
import { K, lantern, stoneCluster } from './hideout_kit';
import { HV, smoke } from '../asm/hanmo/hj_village_kit';
import { oak, deadTree } from '../scenes/flora';
import { grove } from '../asm/ninja/wilds_kit';
import { cue, type Cue } from '../../audio/cues';
import { audio } from '../../audio/audio';
import type { RouteId } from './regionDef';
import type { ChapterState, RunMode } from './chapters';
import type { HideoutSolid } from './hideout';

const C = (m: number) => M(m);

export type TrailDir = 'w' | 'e' | 's' | 'n';

export interface HideoutTrail {
  id: string;
  route: RouteId;
  region: number;
  mode: RunMode;
  dir: TrailDir;
  /** World [x, z] of the weathered roadside milepost & 3D nameplate anchor */
  signPos: [number, number];
  /** World [x, z] & collision half-sizes [hx, hz] of the physical roadblock when locked */
  blockPos: [number, number];
  blockHalf: [number, number];
  /** Walkable road corridor rect (used for grass exclusion, guiding wind & proximity mood) */
  corridor: { x0: number; x1: number; z0: number; z1: number };
  /** Walking into this trail-end rect on an unlocked trail triggers bamboo-hat departure */
  trigger: { x0: number; x1: number; z0: number; z1: number };
  /** Facing yaw for the bamboo-hat departure ceremony */
  departYaw: number;
  title: string;
  boss: string;
  sub: string;
  lockHint: string;
  gateColor: number;
  accentHex: string;
  mood: Mood;
  localParticles: Ambient[];
  screenParticles: Ambient[];
  weatherSound: 'none' | 'rain' | 'storm';
  soundMotif: { cue: Cue; vol: number; minGap: number; maxGap: number };
}

// ------------------------------------------------------------------ Shared authored climate Moods per trail
const TRAIL_MOON_POS: [number, number, number] = [-7, 15, -9];

const MOOD_S0_HUANGJIN: Mood = {
  sky: true, bg: 0x3b2d22, fog: 0x5c4732, fogD: 0.0155,
  hemiSky: 0xcfa46e, hemiGround: 0x3a2e22, hemiI: 1.52,
  moon: 0xffd088, moonI: 2.35, key: 0xffba6a, keyI: 0.72,
  earth: [0x4c3f2c, 0x453826, 0x544530], mist: 0xb68d56, mistA: 0.085,
  skyTop: 0x26212c, skyMid: 0x6c4c34, skyHor: 0xc88a46,
  skyDisc: [-0.45, 0.14, -1], skyDiscCol: [1.35, 0.92, 0.45],
  moonPos: TRAIL_MOON_POS, exposure: 1.24, bloomT: 1.15, glowK: 1.55,
};

const MOOD_S1_LUOYANG: Mood = {
  sky: true, bg: 0x2a1418, fog: 0x4e221e, fogD: 0.0175,
  hemiSky: 0xd87654, hemiGround: 0x321814, hemiI: 1.56,
  moon: 0xff9a58, moonI: 2.55, key: 0xff6e38, keyI: 0.92,
  earth: [0x36221c, 0x2e1c18, 0x3e261e], mist: 0xc25836, mistA: 0.105,
  skyTop: 0x180e1c, skyMid: 0x5c2024, skyHor: 0xd8562a,
  skyDisc: [-0.52, 0.09, -1], skyDiscCol: [1.45, 0.56, 0.24],
  moonPos: TRAIL_MOON_POS, exposure: 1.32, bloomT: 1.05, glowK: 1.65,
};

const MOOD_S2_XIAPI: Mood = {
  sky: true, bg: 0x2c3a44, fog: 0x445664, fogD: 0.0235,
  hemiSky: 0x8ea8bc, hemiGround: 0x26323a, hemiI: 1.48,
  moon: 0xc4ddf0, moonI: 2.05, key: 0x8ec4e2, keyI: 0.62,
  earth: [0x2e3b44, 0x28343c, 0x36444e], mist: 0x7a9cb2, mistA: 0.14,
  skyTop: 0x18242e, skyMid: 0x364a58, skyHor: 0x6c8698,
  skyDisc: [-0.28, 0.26, -1], skyDiscCol: [0.82, 0.96, 1.15],
  moonPos: TRAIL_MOON_POS, exposure: 1.18, bloomT: 1.18, glowK: 1.45,
};

const MOOD_S3_WULIN: Mood = {
  sky: true, bg: 0x161a26, fog: 0x2c2632, fogD: 0.0195,
  hemiSky: 0x8884a8, hemiGround: 0x2a1a1c, hemiI: 1.42,
  moon: 0xd6b09a, moonI: 2.35, key: 0xff8244, keyI: 0.95,
  earth: [0x222630, 0x1c202a, 0x2a2632], mist: 0x624e5e, mistA: 0.115,
  skyTop: 0x0b101e, skyMid: 0x2a243a, skyHor: 0x9c4830,
  skyDisc: [-0.36, 0.20, -1], skyDiscCol: [1.35, 0.72, 0.42],
  moonPos: TRAIL_MOON_POS, exposure: 1.26, bloomT: 1.08, glowK: 1.65,
};

const MOOD_S4_XUDU: Mood = {
  sky: true, bg: 0x263244, fog: 0x42526a, fogD: 0.0175,
  hemiSky: 0xc4d8f0, hemiGround: 0x364256, hemiI: 1.72,
  moon: 0xeaf4ff, moonI: 2.65, key: 0xc8dcf8, keyI: 0.68,
  earth: [0x5c6878, 0x4e5868, 0x687484], mist: 0xa4bce0, mistA: 0.11,
  skyTop: 0x101828, skyMid: 0x2a3c58, skyHor: 0x7a92b4,
  skyDisc: [-0.18, 0.36, -1], skyDiscCol: [1.2, 1.32, 1.48],
  moonPos: TRAIL_MOON_POS, exposure: 1.24, bloomT: 1.32, glowK: 1.45,
};

const MOOD_GAUNTLET: Mood = {
  sky: true, bg: 0x1c141c, fog: 0x3c2428, fogD: 0.0165,
  hemiSky: 0xd29c64, hemiGround: 0x26181c, hemiI: 1.50,
  moon: 0xffd278, moonI: 2.55, key: 0xffaa44, keyI: 0.85,
  earth: [0x2a242c, 0x221e24, 0x322a32], mist: 0x9c6a4a, mistA: 0.095,
  skyTop: 0x100c18, skyMid: 0x3c202c, skyHor: 0xc27038,
  skyDisc: [-0.30, 0.22, -1], skyDiscCol: [1.45, 0.98, 0.42],
  moonPos: TRAIL_MOON_POS, exposure: 1.28, bloomT: 1.12, glowK: 1.65,
};

const MOOD_N0_POST: Mood = {
  sky: true, bg: 0x34322e, fog: 0x545048, fogD: 0.0175,
  hemiSky: 0xb8b09c, hemiGround: 0x34302a, hemiI: 1.46,
  moon: 0xe6dcc2, moonI: 2.15, key: 0xd2c4a2, keyI: 0.60,
  earth: [0x4a463e, 0x403c34, 0x545046], mist: 0x8c8476, mistA: 0.11,
  skyTop: 0x1c2024, skyMid: 0x484642, skyHor: 0x8e8674,
  skyDisc: [-0.42, 0.20, -1], skyDiscCol: [1.05, 0.98, 0.82],
  moonPos: TRAIL_MOON_POS, exposure: 1.20, bloomT: 1.20, glowK: 1.45,
};

const MOOD_N1_VALLEY: Mood = {
  sky: true, bg: 0x182c24, fog: 0x264a3a, fogD: 0.0225,
  hemiSky: 0x76c294, hemiGround: 0x1c3226, hemiI: 1.52,
  moon: 0xaaf2c4, moonI: 2.25, key: 0x5ce28e, keyI: 0.80,
  earth: [0x26382c, 0x203026, 0x2c4234], mist: 0x4eb474, mistA: 0.15,
  skyTop: 0x0c1a16, skyMid: 0x1e4032, skyHor: 0x468860,
  skyDisc: [-0.30, 0.24, -1], skyDiscCol: [0.76, 1.32, 0.94],
  moonPos: TRAIL_MOON_POS, exposure: 1.22, bloomT: 1.12, glowK: 1.65,
};

const MOOD_N2_CAMP: Mood = {
  sky: true, bg: 0x24262e, fog: 0x3c3e48, fogD: 0.0175,
  hemiSky: 0xa6a8ba, hemiGround: 0x282224, hemiI: 1.48,
  moon: 0xe6d4c4, moonI: 2.40, key: 0xf09248, keyI: 0.82,
  earth: [0x32343c, 0x2a2c34, 0x3a3c44], mist: 0x746c72, mistA: 0.10,
  skyTop: 0x12141c, skyMid: 0x30323e, skyHor: 0x826052,
  skyDisc: [-0.35, 0.24, -1], skyDiscCol: [1.24, 0.92, 0.68],
  moonPos: TRAIL_MOON_POS, exposure: 1.24, bloomT: 1.14, glowK: 1.55,
};

const MOOD_N3_HANGU: Mood = {
  sky: true, bg: 0x1c2838, fog: 0x34465e, fogD: 0.0180,
  hemiSky: 0xbad2ee, hemiGround: 0x242c3a, hemiI: 1.64,
  moon: 0xe8f2ff, moonI: 2.65, key: 0x9ec4f2, keyI: 0.72,
  earth: [0x364250, 0x2c3642, 0x424e5e], mist: 0x94b2d8, mistA: 0.125,
  skyTop: 0x0c1424, skyMid: 0x243652, skyHor: 0x6e8ab0,
  skyDisc: [-0.14, 0.38, -1], skyDiscCol: [1.22, 1.34, 1.5],
  moonPos: TRAIL_MOON_POS, exposure: 1.24, bloomT: 1.30, glowK: 1.50,
};

// ------------------------------------------------------------------ 11 Natural Branching Trails (6 South + 5 North)
export const SOUTH_FORK_HUB = { x0: -4.2, x1: 5.0, z0: 11.4, z1: 26.8 };
export const NORTH_FORK_HUB = { x0: -22.4, x1: -15.2, z0: -5.6, z1: 8.6 };

export const HIDEOUT_TRAILS: readonly HideoutTrail[] = [
  // ---- SOUTH VALLEY TRAILS (walk seamlessly out of Hideout South Gate z = 10.6) ----
  {
    id: 's0', route: 'south', region: 0, mode: 'chapter', dir: 'w',
    signPos: [-11.5, 13.7],
    blockPos: [-7.2, 15.8], blockHalf: [0.9, 1.85],
    corridor: { x0: -21.2, x1: -4.0, z0: 14.0, z1: 17.6 },
    trigger: { x0: -22.2, x1: -19.2, z0: 13.8, z1: 17.8 },
    departYaw: -Math.PI * 0.5,
    title: '一 · 颍川残村', boss: '雷公渠帅 · 石雷', sub: '焦土雷雨 · 麦田破庙',
    lockHint: '此路已通', gateColor: 0xffc458, accentHex: '#f0b850',
    mood: MOOD_S0_HUANGJIN,
    localParticles: [
      { kind: 'embers', color: 0xffa640, rate: 2.8, area: { x0: -19.5, z0: 13.2, x1: -8.5, z1: 17.8 }, y: [0.25, 2.0] },
      { kind: 'leaves', color: 0xc89a3a, rate: 2.4, area: { x0: -21.5, z0: 13.0, x1: -5.5, z1: 18.2 } },
    ],
    screenParticles: [
      { kind: 'leaves', color: 0xc89a3a, rate: 3.4, area: { x0: -24, z0: 10, x1: -2, z1: 22 } },
      { kind: 'dust', color: 0xd4b684, rate: 4.0, area: { x0: -24, z0: 10, x1: -2, z1: 22 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'thunder', vol: 0.14, minGap: 7.0, maxGap: 12.0 },
  },
  {
    id: 's1', route: 'south', region: 1, mode: 'chapter', dir: 'w',
    signPos: [-11.5, 22.5],
    blockPos: [-7.2, 24.6], blockHalf: [0.95, 1.85],
    corridor: { x0: -21.2, x1: -4.3, z0: 22.8, z1: 26.4 },
    trigger: { x0: -22.2, x1: -19.2, z0: 22.6, z1: 26.6 },
    departYaw: -Math.PI * 0.5,
    title: '二 · 洛阳余烬', boss: '飞熊铁屠 · 阎虎', sub: '焦柱生烟 · 烈火铸钱',
    lockHint: '先斩石雷 · 开洛阳道', gateColor: 0xff6e38, accentHex: '#ff7a44',
    mood: MOOD_S1_LUOYANG,
    localParticles: [
      { kind: 'embers', color: 0xff6828, rate: 7.2, area: { x0: -20.5, z0: 22.2, x1: -7.0, z1: 26.8 }, y: [0.2, 2.5] },
      { kind: 'embers', color: 0xffbe54, rate: 2.8, area: { x0: -19.5, z0: 22.4, x1: -8.5, z1: 26.4 }, y: [0.35, 2.8] },
    ],
    screenParticles: [
      { kind: 'embers', color: 0xff702c, rate: 9.5, area: { x0: -24, z0: 19, x1: -1, z1: 30 }, y: [0.2, 2.4] },
      { kind: 'dust', color: 0x7c6862, rate: 3.8, area: { x0: -24, z0: 19, x1: -1, z1: 30 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'fire', vol: 0.20, minGap: 4.8, maxGap: 8.5 },
  },
  {
    id: 's2', route: 'south', region: 2, mode: 'chapter', dir: 'e',
    signPos: [11.6, 13.7],
    blockPos: [8.0, 15.8], blockHalf: [0.95, 1.85],
    corridor: { x0: 4.8, x1: 22.4, z0: 14.0, z1: 17.6 },
    trigger: { x0: 20.4, x1: 23.6, z0: 13.8, z1: 17.8 },
    departYaw: Math.PI * 0.5,
    title: '三 · 下邳寒沼', boss: '泣血医官 · 封寒', sub: '泗水灌城 · 冬雾浸骨',
    lockHint: '先斩阎虎 · 开下邳水路', gateColor: 0x86d8f4, accentHex: '#84d8f6',
    mood: MOOD_S2_XIAPI,
    localParticles: [
      { kind: 'dust', color: 0xc2d8e8, rate: 4.8, area: { x0: 9.0, z0: 13.4, x1: 22.0, z1: 18.2 }, y: [0.25, 2.0] },
    ],
    screenParticles: [
      { kind: 'rain', color: 0xc8e0f4, rate: 50, area: { x0: 3, z0: 10, x1: 26, z1: 22 } },
      { kind: 'dust', color: 0xa6c4dc, rate: 3.6, area: { x0: 3, z0: 10, x1: 26, z1: 22 } },
    ],
    weatherSound: 'rain',
    soundMotif: { cue: 'splash', vol: 0.20, minGap: 5.0, maxGap: 9.0 },
  },
  {
    id: 's3', route: 'south', region: 3, mode: 'chapter', dir: 'e',
    signPos: [11.6, 22.5],
    blockPos: [8.0, 24.6], blockHalf: [0.95, 1.85],
    corridor: { x0: 4.8, x1: 22.4, z0: 22.8, z1: 26.4 },
    trigger: { x0: 20.4, x1: 23.6, z0: 22.6, z1: 26.6 },
    departYaw: Math.PI * 0.5,
    title: '四 · 锁江乌林', boss: '水师督军 · 周默', sub: '铁索连环 · 一江烈火',
    lockHint: '先斩封寒 · 开乌林渡口', gateColor: 0xff8c42, accentHex: '#ff9648',
    mood: MOOD_S3_WULIN,
    localParticles: [
      { kind: 'embers', color: 0xff7c30, rate: 5.5, area: { x0: 9.0, z0: 22.2, x1: 22.2, z1: 27.0 }, y: [0.3, 2.4] },
    ],
    screenParticles: [
      { kind: 'embers', color: 0xff8434, rate: 8.2, area: { x0: 3, z0: 19, x1: 26, z1: 31 }, y: [0.25, 2.6] },
      { kind: 'dust', color: 0x9aa0b8, rate: 3.2, area: { x0: 3, z0: 19, x1: 26, z1: 31 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'fire', vol: 0.20, minGap: 5.0, maxGap: 9.0 },
  },
  {
    id: 's4', route: 'south', region: 4, mode: 'chapter', dir: 's',
    signPos: [-4.4, 27.2],
    blockPos: [-2.3, 27.0], blockHalf: [1.9, 0.85],
    corridor: { x0: -4.2, x1: -0.4, z0: 26.4, z1: 30.8 },
    trigger: { x0: -4.4, x1: -0.2, z0: 29.2, z1: 31.4 },
    departYaw: 0,
    title: '五 · 许都深雪', boss: '司空长史 · 崔玄', sub: '深宅落雪 · 终局听刀',
    lockHint: '先斩周默 · 赴许都雪夜', gateColor: 0xd8ecff, accentHex: '#cde4ff',
    mood: MOOD_S4_XUDU,
    localParticles: [
      { kind: 'snow', color: 0xf4f8ff, rate: 16, area: { x0: -6.2, z0: 24.5, x1: 0.6, z1: 31.8 } },
    ],
    screenParticles: [
      { kind: 'snow', color: 0xf4f8ff, rate: 30, area: { x0: -10, z0: 21, x1: 6, z1: 34 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'snowWind', vol: 0.16, minGap: 6.0, maxGap: 10.5 },
  },
  {
    id: 's_gauntlet', route: 'south', region: 0, mode: 'gauntlet', dir: 's',
    signPos: [5.6, 27.2],
    blockPos: [3.6, 27.0], blockHalf: [1.9, 0.85],
    corridor: { x0: 1.8, x1: 5.4, z0: 26.4, z1: 30.8 },
    trigger: { x0: 1.6, x1: 5.6, z0: 29.2, z1: 31.4 },
    departYaw: 0,
    title: '终 · 千里独行', boss: '南道五关 · 一命连战', sub: '孤刃贯五关 · 硬核滚雪球',
    lockHint: '斩尽南道五首领解封', gateColor: 0xffd268, accentHex: '#ffd872',
    mood: MOOD_GAUNTLET,
    localParticles: [
      { kind: 'embers', color: 0xffd268, rate: 4.5, area: { x0: 1.0, z0: 25.0, x1: 6.4, z1: 31.5 }, y: [0.25, 2.6] },
    ],
    screenParticles: [
      { kind: 'embers', color: 0xffc858, rate: 6.5, area: { x0: -2, z0: 21, x1: 11, z1: 34 }, y: [0.2, 2.8] },
      { kind: 'dust', color: 0xd8b888, rate: 3.2, area: { x0: -2, z0: 21, x1: 11, z1: 34 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'exitChime', vol: 0.16, minGap: 7.5, maxGap: 12.0 },
  },

  // ---- NORTH VALLEY TRAILS (walk seamlessly west through Hideout West Fence x = -15.0 once unlocked) ----
  {
    id: 'n0', route: 'north', region: 0, mode: 'chapter', dir: 'w',
    signPos: [-27.6, -5.8],
    blockPos: [-24.4, -3.8], blockHalf: [0.9, 1.6],
    corridor: { x0: -33.2, x1: -22.2, z0: -5.4, z1: -2.2 },
    trigger: { x0: -34.0, x1: -31.2, z0: -5.6, z1: -2.0 },
    departYaw: -Math.PI * 0.5,
    title: '北一 · 荒驿官道', boss: '镇驿百夫长 · 厉锋', sub: '枯苇寒风 · 官军捉夫',
    lockHint: '北道已开', gateColor: 0xe6c888, accentHex: '#e2c480',
    mood: MOOD_N0_POST,
    localParticles: [
      { kind: 'leaves', color: 0xb69c64, rate: 2.6, area: { x0: -33.0, z0: -5.8, x1: -22.5, z1: -1.8 } },
    ],
    screenParticles: [
      { kind: 'dust', color: 0xc2b8a4, rate: 5.5, area: { x0: -36, z0: -9, x1: -18, z1: 1 } },
      { kind: 'leaves', color: 0xb09660, rate: 2.8, area: { x0: -36, z0: -9, x1: -18, z1: 1 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'whoosh', vol: 0.14, minGap: 6.5, maxGap: 10.5 },
  },
  {
    id: 'n1', route: 'north', region: 1, mode: 'chapter', dir: 'w',
    signPos: [-26.2, -0.2],
    blockPos: [-24.4, 1.8], blockHalf: [0.95, 1.6],
    corridor: { x0: -33.2, x1: -22.2, z0: 0.2, z1: 3.4 },
    trigger: { x0: -34.0, x1: -31.2, z0: 0.0, z1: 3.6 },
    departYaw: -Math.PI * 0.5,
    title: '北二 · 毒雾药坞', boss: '鬼药师 · 殷毒', sub: '碧毒翻沼 · 寻踪杜五',
    lockHint: '先斩厉锋 · 探北谷药坞', gateColor: 0x62f098, accentHex: '#68f29c',
    mood: MOOD_N1_VALLEY,
    localParticles: [
      { kind: 'fireflies', color: 0x72f89e, rate: 5.2, area: { x0: -32.8, z0: -0.2, x1: -22.5, z1: 3.8 }, y: [0.25, 2.2] },
      { kind: 'embers', color: 0x4ad878, rate: 3.4, area: { x0: -32.5, z0: 0.0, x1: -23.0, z1: 3.6 }, y: [0.15, 1.6] },
    ],
    screenParticles: [
      { kind: 'fireflies', color: 0x76fa9e, rate: 6.5, area: { x0: -36, z0: -3, x1: -17, z1: 7 }, y: [0.25, 2.4] },
      { kind: 'dust', color: 0x78c894, rate: 4.5, area: { x0: -36, z0: -3, x1: -17, z1: 7 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'poison', vol: 0.18, minGap: 5.2, maxGap: 9.2 },
  },
  {
    id: 'n2', route: 'north', region: 2, mode: 'chapter', dir: 'w',
    signPos: [-26.2, 5.2],
    blockPos: [-24.4, 7.2], blockHalf: [0.95, 1.6],
    corridor: { x0: -33.2, x1: -22.2, z0: 5.6, z1: 8.8 },
    trigger: { x0: -34.0, x1: -31.2, z0: 5.4, z1: 9.0 },
    departYaw: -Math.PI * 0.5,
    title: '北三 · 铁甲军寨', boss: '虎贲校尉 · 铁镇', sub: '虎贲连营 · 寒刃铸兵',
    lockHint: '先斩殷毒 · 破铁甲军寨', gateColor: 0xf2a648, accentHex: '#f4b054',
    mood: MOOD_N2_CAMP,
    localParticles: [
      { kind: 'embers', color: 0xf29838, rate: 4.4, area: { x0: -32.8, z0: 5.2, x1: -23.0, z1: 9.2 }, y: [0.3, 2.3] },
    ],
    screenParticles: [
      { kind: 'embers', color: 0xf4a040, rate: 5.5, area: { x0: -36, z0: 2, x1: -18, z1: 11 }, y: [0.25, 2.5] },
      { kind: 'dust', color: 0xa2a4b4, rate: 3.5, area: { x0: -36, z0: 2, x1: -18, z1: 11 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'bladeRing', vol: 0.14, minGap: 6.5, maxGap: 11.0 },
  },
  {
    id: 'n3', route: 'north', region: 3, mode: 'chapter', dir: 'n',
    signPos: [-16.1, -8.4],
    blockPos: [-18.2, -7.0], blockHalf: [1.65, 0.85],
    corridor: { x0: -19.8, x1: -16.6, z0: -13.6, z1: -5.6 },
    trigger: { x0: -20.0, x1: -16.4, z0: -14.2, z1: -11.8 },
    departYaw: Math.PI,
    title: '北四 · 函谷玄台', boss: '监军太尉 · 谢渊', sub: '雄关雪压 · 黑白棋局',
    lockHint: '先斩铁镇 · 登函谷玄台', gateColor: 0xbadcff, accentHex: '#bedeff',
    mood: MOOD_N3_HANGU,
    localParticles: [
      { kind: 'snow', color: 0xf2f7ff, rate: 16, area: { x0: -20.6, z0: -14.0, x1: -15.8, z1: -5.4 } },
    ],
    screenParticles: [
      { kind: 'snow', color: 0xf2f7ff, rate: 28, area: { x0: -25, z0: -16, x1: -13, z1: -1 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'snowWind', vol: 0.16, minGap: 6.2, maxGap: 10.2 },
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
    mood: MOOD_GAUNTLET,
    localParticles: [
      { kind: 'embers', color: 0xffd268, rate: 4.5, area: { x0: -26.2, z0: -14.0, x1: -21.8, z1: -5.4 }, y: [0.25, 2.6] },
    ],
    screenParticles: [
      { kind: 'embers', color: 0xffc858, rate: 6.0, area: { x0: -30, z0: -16, x1: -19, z1: -1 }, y: [0.2, 2.8] },
      { kind: 'snow', color: 0xdce8f8, rate: 10, area: { x0: -30, z0: -16, x1: -19, z1: -1 } },
    ],
    weatherSound: 'none',
    soundMotif: { cue: 'exitChime', vol: 0.16, minGap: 7.5, maxGap: 12.0 },
  },
];

export const trailById = (id: string) => HIDEOUT_TRAILS.find(t => t.id === id);

/** Whether (x, z) lies inside the South/North branching trail hubs or corridors (keeps grass cards off paved roads). */
export function isOnHideoutTrail(x: number, z: number): boolean {
  if (x >= SOUTH_FORK_HUB.x0 - 0.5 && x <= SOUTH_FORK_HUB.x1 + 0.5 && z >= SOUTH_FORK_HUB.z0 - 0.5 && z <= SOUTH_FORK_HUB.z1 + 0.5) return true;
  if (x >= NORTH_FORK_HUB.x0 - 0.5 && x <= NORTH_FORK_HUB.x1 + 0.5 && z >= NORTH_FORK_HUB.z0 - 0.5 && z <= NORTH_FORK_HUB.z1 + 0.5) return true;
  for (const t of HIDEOUT_TRAILS) {
    if (x >= t.corridor.x0 - 0.6 && x <= t.corridor.x1 + 0.6 && z >= t.corridor.z0 - 0.6 && z <= t.corridor.z1 + 0.6) return true;
  }
  return false;
}

// ------------------------------------------------------------------ Palette & Voxel Terrain Helpers
const PAL = {
  road: 0x7e766a, roadL: 0x92897c, roadD: 0x625b50, roadJ: 0x4c463d,
  hjSoil: 0x846c48, hjSoilD: 0x685436, hjAsh: 0x2e2a28, hjWood: 0x463222, hjWoodL: 0x624630,
  hjCloth: 0xd0a238, hjClothD: 0x9e7424, hjThatch: 0x9c8248,
  lyTile: 0x383234, lyTileL: 0x4c4446, lyRed: 0x7c2620, lyRedD: 0x521814, lyChar: 0x1e1a1c,
  lyLava: 0xe84818, lyLavaL: 0xffa438,
  xpStone: 0x56626c, xpStoneL: 0x707e8a, xpStoneD: 0x3c464e, xpIce: 0xa4cee4, xpIceL: 0xd4eefc, xpWater: 0x243a48,
  wlDeck: 0x382820, wlDeckL: 0x4e382c, wlChar: 0x1c1614, wlIron: 0x2a2c34, wlIronL: 0x484b56, wlHot: 0xd84c1c, wlWater: 0x162436,
  cxMarble: 0x9aa4b4, cxMarbleL: 0xb6c0d0, cxSnow: 0xdce6f2, cxSnowL: 0xf0f6ff, cxSnowD: 0xaab8cc,
  cxWall: 0x282830, cxWallL: 0x3e3e4a, cxRed: 0x6e1e20, cxPlum: 0xb82432, cxPlumL: 0xe24252, cxPaper: 0xe4e8f0,
  n1Dirt: 0x7c6a4e, n1DirtD: 0x64543c, n1Wood: 0x5a4430, n1WoodD: 0x3e2e20, n1Stone: 0x7e7a72, n1Reed: 0x9c8a56,
  n2Slate: 0x38423c, n2SlateL: 0x4a564e, n2Moss: 0x36583a, n2Tox: 0x42c44c, n2ToxL: 0x7ef66c,
  n3Slab: 0x343840, n3SlabL: 0x484e58, n3Iron: 0x262a32, n3IronL: 0x4e5462, n3Gold: 0xc29238, n3Banner: 0x1c1e24,
  n4Obs: 0x262c34, n4ObsL: 0x3c4450, n4ObsD: 0x181c22, n4Go: 0x28363e, n4GoLine: 0x485e68, n4Bronze: 0x866c3c,
  n4White: 0xe8edf4, n4Black: 0x16181e,
  gStone: 0x24222a, gStoneL: 0x3e3a46, gGold: 0xdca842, gGoldL: 0xffd878,
  cliff: 0x545048, cliffD: 0x3c3a34, cliffL: 0x6c685e, moss: 0x4c6438, mossL: 0x627c44,
};

function pave(w: VoxWorld, x0m: number, z0m: number, x1m: number, z1m: number, cols: [number, number, number], joint?: number, stride = 10) {
  const X0 = C(x0m), X1 = C(x1m), Z0 = C(z0m), Z1 = C(z1m);
  for (let x = X0; x <= X1; x++) {
    for (let z = Z0; z <= Z1; z++) {
      const bx = Math.floor((x + 2000) / stride);
      const bz = Math.floor((z + 2000) / stride);
      const ox = (x + 2000 + (bz & 1) * (stride >> 1)) % stride;
      const oz = (z + 2000) % stride;
      if (joint != null && (ox === 0 || oz === 0)) {
        w.set(x, -1, z, joint);
      } else {
        const h = hash(bx, bz, 19);
        w.set(x, -1, z, h < 0.56 ? cols[0] : h < 0.82 ? cols[1] : cols[2]);
      }
    }
  }
}

type BankTheme = 'earth' | 'ash' | 'river' | 'snow' | 'marsh' | 'iron' | 'earthAsh' | 'ashSnow';

function bankPalette(theme: BankTheme, fx: number, fz: number): { base: number; mid: number; top: number; accent: number } {
  const effective: BankTheme =
    theme === 'earthAsh' ? (fz < 0.45 ? 'earth' : 'ash')
    : theme === 'ashSnow' ? (fx < 0.56 ? 'ash' : 'snow')
    : theme;
  switch (effective) {
    case 'earth': return { base: 0x5c4f3d, mid: 0x6f6148, top: 0x646e3c, accent: 0x84764c };
    case 'ash':   return { base: 0x2c282a, mid: 0x3f3a3c, top: 0x4c4648, accent: 0x6e2620 };
    case 'river': return { base: 0x354048, mid: 0x4b5862, top: 0x586872, accent: 0x9ac4da };
    case 'snow':  return { base: 0x363e4a, mid: 0x9aaac0, top: 0xe2ecf8, accent: 0xf4f8ff };
    case 'marsh': return { base: 0x2c3830, mid: 0x38503c, top: 0x3a643c, accent: 0x42c44c };
    case 'iron':  return { base: 0x2a2e36, mid: 0x3c424c, top: 0x4e545e, accent: 0x767c86 };
    default:      return { base: PAL.cliffD, mid: PAL.cliff, top: PAL.moss, accent: PAL.cliffL };
  }
}

/** Build an organic, biome-blended rocky terrain bank / hillside matching a collision footprint.
 *  Every cell in [x0..x1, z0..z1] has visible Y>=0 stone/earth (zero phantom airwalls), while contoured mounds,
 *  irregular stepped ridges & natural boulders avoid any boxy planter-box or grid-dot repetition! */
function terrainBank(
  w: VoxWorld,
  x0m: number, z0m: number, x1m: number, z1m: number,
  maxH = 5,
  theme: BankTheme = 'earth',
  seed = 17,
) {
  const X0 = C(x0m), X1 = C(x1m), Z0 = C(z0m), Z1 = C(z1m);
  const W = Math.max(1, X1 - X0), D = Math.max(1, Z1 - Z0);
  const hCap = Math.max(2, maxH);

  // Pick 4..7 organic mound centers strictly inside the bank (irregular placement, never a repeating grid)
  const lobeCount = Math.max(3, Math.min(8, Math.round((W * D) / 700)));
  const lobes: Array<{ cx: number; cz: number; rx: number; rz: number; peak: number }> = [];
  for (let i = 0; i < lobeCount; i++) {
    const u = (i + 0.2 + hash(i, seed, 11) * 0.6) / lobeCount;
    const v = 0.22 + hash(i, seed, 23) * 0.56;
    lobes.push({
      cx: X0 + Math.round(u * W),
      cz: Z0 + Math.round(v * D),
      rx: Math.max(5, Math.round(6 + hash(i, seed, 37) * 14)),
      rz: Math.max(4, Math.round(5 + hash(i, seed, 53) * 10)),
      peak: Math.max(2, Math.round(hCap * (0.55 + hash(i, seed, 67) * 0.45))),
    });
  }

  // Paint contoured cells in chunky 2x2 macro-blocks for organic voxel stonework without flat rectangles
  for (let x = X0; x <= X1; x += 2) {
    for (let z = Z0; z <= Z1; z += 2) {
      const ex = Math.min(X1, x + 1), ez = Math.min(Z1, z + 1);
      const fx = (x - X0) / W, fz = (z - Z0) / D;
      const edgeX = Math.min(x - X0, X1 - x), edgeZ = Math.min(z - Z0, Z1 - z);
      const edge = Math.min(edgeX, edgeZ);
      const n1 = hash(Math.floor(x / 4), Math.floor(z / 4), seed + 3);
      const n2 = hash(Math.floor(x / 8), Math.floor(z / 8), seed + 9);
      const pal = bankPalette(theme, fx, fz);

      // Compute organic height from overlapping boulder lobes, tapering cleanly to Y=0..1 at the outer edge
      let h = edge <= 1 ? (n1 > 0.62 ? 1 : 0) : edge <= 3 ? 1 + (n1 > 0.55 ? 1 : 0) : 1 + Math.floor(n2 * 2);
      for (const lb of lobes) {
        const dx = (x - lb.cx) / lb.rx, dz = (z - lb.cz) / lb.rz;
        const d2 = dx * dx + dz * dz;
        if (d2 < 1.15) {
          const lift = Math.round((1 - d2 / 1.15) * lb.peak);
          if (lift > h) h = lift;
        }
      }
      // Keep south-facing lip gently lower so camera never clips
      if (fz > 0.78 && h > 3) h = Math.min(h, 3);
      h = Math.min(hCap, Math.max(0, h));

      const topCol = n1 < 0.58 ? pal.top : n1 < 0.86 ? pal.mid : pal.accent;
      w.box(x, 0, z, ex, Math.max(0, h - 1), ez, h <= 1 ? pal.base : pal.mid);
      w.box(x, h, z, ex, h, ez, topCol);
    }
  }
}

/** Build a low weathered Han-Wei roadside stone milepost (里碑, grounded y = 0..15 cells = ~1.05m) beside a trail. */
function milepost(w: VoxWorld, xm: number, zm: number, capCol = PAL.roadL, accentCol?: number) {
  const X = C(xm), Z = C(zm);
  w.box(X - 4, 0, Z - 4, X + 4, 2, Z + 4, PAL.roadD);
  w.box(X - 3, 3, Z - 2, X + 3, 14, Z + 2, PAL.road);
  w.box(X - 4, 15, Z - 3, X + 4, 16, Z + 3, capCol);
  if (accentCol != null) w.box(X - 1, 7, Z + 2, X + 1, 12, Z + 2, accentCol);
}

// ------------------------------------------------------------------ Ground Paving for South & North Branching Roads
export function buildHideoutTrailsGround(c: Ctx) {
  const w = c.w;

  // 1. South Fork Central Crossroads Plaza (嵩南古驿岔口, seamless out of South Gate z = 10.6)
  pave(w, -1.2, 10.6, 2.0, 14.0, [K.pave, K.paveL, K.paveD], K.paveJ, 10);
  pave(w, SOUTH_FORK_HUB.x0, 13.4, SOUTH_FORK_HUB.x1, 26.8, [PAL.road, PAL.roadL, PAL.roadD], PAL.roadJ, 12);
  // Weathered compass stone medallion in center of South Fork Hub (x = 0.4, z = 19.6)
  pave(w, -1.6, 17.8, 2.4, 21.4, [K.paveL, PAL.roadL, K.pave], K.stoneD, 8);

  // s0: 西南麦田乡道 (warm yellow-ochre rutted dirt road continuing off-map to x = -28)
  pave(w, -28.0, 14.0, -4.0, 17.6, [PAL.hjSoil, PAL.hjSoilD, PAL.hjThatch], undefined, 10);
  // Wheel ruts along dirt trail
  for (const rz of [14.9, 16.7]) {
    const Z = C(rz);
    for (let x = C(-28.0); x <= C(-4.4); x++) { w.set(x, -1, Z, PAL.hjSoilD); w.set(x, -1, Z + 1, K.rut); }
  }

  // s1: 西南焦砖官道 (cracked scorched charcoal bricks + organic jagged molten-bronze fissures, NO straight neon lines!)
  pave(w, -28.0, 22.8, -4.0, 26.4, [PAL.lyTile, PAL.lyTileL, PAL.lyChar], PAL.lyChar, 10);
  for (let seg = 0; seg < 11; seg++) {
    const sx = C(-24.8 + seg * 1.9 + hash(seg, 1, 41) * 0.6);
    const sz = C(seg % 2 === 0 ? 23.3 + hash(seg, 2, 41) * 0.55 : 25.4 + hash(seg, 3, 41) * 0.55);
    const len = 4 + Math.floor(hash(seg, 4, 41) * 6);
    for (let k = 0; k < len; k++) {
      const stepZ = k > len * 0.5 ? (seg % 2 === 0 ? 1 : -1) : 0;
      const hot = k === Math.floor(len * 0.45) || k === Math.floor(len * 0.65);
      w.set(sx + k, -1, sz + stepZ, hot ? 0xff9a2e : 0xdc5618, 1);
      if (hot) w.set(sx + k, -1, sz + stepZ + 1, PAL.lyChar);
    }
  }

  // s2: 东侧竹溪浅滩涉水路 (connects directly to Hideout's East Bamboo Stream x = 14.8..15.8!)
  pave(w, 4.8, 14.0, 12.2, 17.6, [PAL.xpStone, PAL.xpStoneL, PAL.xpStoneD], PAL.xpStoneD, 10);
  // Broad shallow flooded winter stream ford (x = 12.2..28.5, z = 13.6..18.0) with walkable stepping stones!
  w.box(C(12.2), -4, C(13.6), C(28.5), -1, C(18.0), null);
  w.box(C(12.2), -5, C(13.6), C(28.5), -4, C(18.0), PAL.xpStoneD);
  c.water(12.2, 13.6, 28.5, 18.0, PAL.xpWater, -0.07);
  // Flush walkable weathered bluestone stepping slabs & causeway planks straight across the icy ford (y = -1)
  pave(w, 12.2, 14.6, 28.5, 17.0, [PAL.xpStoneL, PAL.xpStone, PAL.xpStoneD], PAL.xpStoneD, 9);
  // Shallow frost-ice chunks beside the ford causeway
  for (const [ix, iz] of [[13.8, 13.9], [17.4, 17.5], [20.6, 13.9], [16.0, 14.0]] as const) {
    w.box(C(ix) - 4, -1, C(iz) - 3, C(ix) + 4, 0, C(iz) + 3, PAL.xpIce);
  }

  // s3: 东南暗江焦木船栈 (dark river cove + scorched timber warship boardwalk continuing east to x = 29)
  pave(w, 4.8, 22.8, 11.4, 26.4, [PAL.wlDeck, PAL.wlDeckL, PAL.wlChar], PAL.wlChar, 8);
  // Deep dark Yangtze cove beneath & south of the jetty (x = 11.4..29.5, z = 21.8..32.0)
  w.box(C(11.4), -5, C(21.8), C(29.5), -1, C(32.0), null);
  w.box(C(11.4), -6, C(21.8), C(29.5), -5, C(32.0), PAL.wlChar);
  c.water(11.4, 21.8, 29.5, 32.0, PAL.wlWater, -0.10);
  // Walkable charred timber boarding jetty planks at y = -1 spanning across the dark river (z = 23.0..26.2)
  for (let X = C(11.2); X <= C(29.0); X++) {
    const seam = (X + 1000) % 5 === 0;
    w.box(X, -1, C(23.0), X, -1, C(26.2), seam ? PAL.wlChar : (X % 2 === 0 ? PAL.wlDeck : PAL.wlDeckL));
  }

  // s4: 正南偏西许都深雪大道 (snow-blanketed aristocratic bluestone + natural snowdrift spill into South Fork!)
  pave(w, -4.4, 25.2, -0.2, 36.0, [PAL.cxSnow, PAL.cxSnowL, PAL.cxMarble], PAL.cxMarble, 12);
  pave(w, -3.4, 25.4, -1.2, 36.0, [PAL.cxMarble, PAL.cxMarbleL, PAL.cxSnowD], PAL.cxWallL, 10);
  for (const [dx, dz, rw, rd] of [[-4.1, 24.9, 6, 4], [-2.8, 25.0, 5, 3], [-1.0, 25.2, 4, 3], [-3.8, 26.6, 5, 4]] as const) {
    w.box(C(dx) - rw, -1, C(dz) - rd, C(dx) + rw, -1, C(dz) + rd, PAL.cxSnowL);
  }

  // s_gauntlet: 正南偏东千里独行孤碑道 (dark basalt with subtle gilded mortar continuing south to z = 36)
  pave(w, 1.6, 25.2, 5.6, 36.0, [PAL.gStone, PAL.gStoneL, PAL.n4ObsD], PAL.gGold, 12);

  // 2. North Fork Central Mountain Pass Hub (北谷山路岔口, seamless west of Hideout West Fence x = -15.0)
  pave(w, -22.4, -5.6, -14.2, 8.6, [PAL.road, PAL.roadD, PAL.n1Dirt], PAL.roadJ, 11);
  // Northwest corner junction paving connecting hub cleanly to both n0 (west) and n_gauntlet (north)
  pave(w, -25.6, -5.6, -22.0, -2.2, [PAL.road, PAL.n1Dirt, PAL.roadD], PAL.roadJ, 10);

  // n0: 西北荒驿枯苇道 (packed dirt road continuing west to x = -40, z = -5.4..-2.2)
  pave(w, -40.0, -5.4, -22.2, -2.2, [PAL.n1Dirt, PAL.n1DirtD, PAL.road], undefined, 9);

  // n1: 正西毒雾药坞幽谷小径 (mossy slate + organic sunken bubbling emerald marsh pools, NO straight neon lines!)
  pave(w, -40.0, 0.2, -22.2, 3.4, [PAL.n2Slate, PAL.n2SlateL, PAL.n2Moss], PAL.lyChar, 10);
  for (let p = 0; p < 10; p++) {
    const px = C(-35.2 + p * 1.3 + hash(p, 5, 71) * 0.45);
    const pz = C(p % 2 === 0 ? 0.55 + hash(p, 6, 71) * 0.35 : 2.75 + hash(p, 7, 71) * 0.35);
    const rx = 3 + Math.floor(hash(p, 8, 71) * 4);
    const rz = 1 + (p % 2);
    w.box(px - rx - 1, -1, pz - rz - 1, px + rx + 1, -1, pz + rz + 1, PAL.n2Moss);
    w.box(px - rx, -1, pz - rz, px + rx, -1, pz + rz, PAL.n2Tox, 1);
    w.box(px - Math.max(1, rx - 2), -1, pz, px + Math.max(1, rx - 2), -1, pz, PAL.n2ToxL, 1);
  }

  // n2: 西南铁甲军寨运兵道 (iron-slate slabs continuing west to x = -40, z = 5.6..8.8)
  pave(w, -40.0, 5.6, -22.2, 8.8, [PAL.n3Slab, PAL.n3SlabL, PAL.n3Iron], PAL.n3Iron, 10);

  // n3: 北坡函谷玄台棋路 (snowbound obsidian road climbing north to z = -19 + inlaid Han-Wei Xuan-stone Go board!)
  pave(w, -20.0, -19.0, -16.4, -5.4, [PAL.n4Obs, PAL.n4ObsL, PAL.cxSnowD], PAL.n4ObsD, 10);
  // Crisp inlaid Han-Wei Xuan-stone Go board along the trail stretch (x = -19.6..-16.8, z = -11.6..-7.8)
  const gx0 = C(-19.6), gx1 = C(-16.8), gz0 = C(-11.6), gz1 = C(-7.8);
  for (let x = gx0; x <= gx1; x++) {
    for (let z = gz0; z <= gz1; z++) {
      const border = x <= gx0 + 1 || x >= gx1 - 1 || z <= gz0 + 1 || z >= gz1 - 1;
      const grid = !border && ((x - gx0) % 7 === 0 || (z - gz0) % 7 === 0);
      w.set(x, -1, z, border ? PAL.n4Bronze : grid ? PAL.n4GoLine : PAL.n4Go);
    }
  }

  // n_gauntlet: 西北孤刃雪道 (dark basalt with gilded seams continuing north to z = -19, completely clear of n0!)
  pave(w, -25.8, -19.0, -22.2, -5.6, [PAL.gStone, PAL.gStoneL, PAL.n4ObsD], PAL.gGold, 12);
}

// ------------------------------------------------------------------ Static Trail Landmarks & Natural Rock Embankments (Zero Phantom Airwalls!)
/** Every box returned by hideoutTrailStaticSolids() sits directly over visible Y >= 0 voxels or deep water built here! */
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
    // South Valley separating islands & outer rocky valley banks
    mbox(-23.0, -4.6, 18.0, 22.4, 1.0),   // West island between s0 (Yingchuan) & s1 (Luoyang)
    mbox(5.4, 23.6, 18.0, 22.4, 1.0),     // East island between s2 (Xiapi ford) & s3 (Wulin jetty)
    mbox(-23.0, -4.6, 26.8, 31.6, 0.8),   // South-west rocky ridge framing s1 south & s4 west
    mbox(5.8, 23.6, 26.8, 31.6, 0.8),     // South-east dark Yangtze river water framing s3 south & gauntlet east
    mbox(-0.1, 1.5, 25.8, 31.4, 0.9),     // Central stone divider between s4 (Xudu snow) & s_gauntlet
    // East bank separating Bamboo Herb Garden (z <= 5.5) from Xiapi Ford (z >= 14.0)
    mbox(16.2, 23.8, 6.2, 13.6, 1.0),
    // South-West cliff & rocky ridge separating North Valley (z <= 8.8) from South-West trail s0 (z >= 14.0)
    mbox(-33.8, -15.4, 9.2, 13.6, 1.0),
    // North Valley separating islands & outer mountain cliffs (zero geometric overlap across all 5 North trails!)
    mbox(-33.8, -22.6, -1.8, -0.2, 0.9),  // Between n0 (Post Road) & n1 (Poison Valley)
    mbox(-33.8, -22.6, 3.8, 5.2, 0.9),    // Between n1 (Poison Valley) & n2 (Iron Camp)
    mbox(-33.8, -26.0, -14.0, -5.8, 1.0), // North-West cliff framing n0 north & n_gauntlet west
    mbox(-22.0, -20.2, -14.0, -5.8, 1.0), // Snow-capped obsidian divider between n3 (Hangu Pass) & n_gauntlet
    mbox(-16.2, -15.0, -14.0, -5.8, 1.0), // Cliff shoulder between n3 east & Hideout west fence north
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

export function buildHideoutTrails(c: Ctx, lit: boolean) {
  const w = c.w;

  // 1. Organic biome-blended terrain banks matching EVERY static solid box cleanly (zero phantom airwalls, zero Lego grid boxes!)
  terrainBank(w, -23.0, 18.0, -4.6, 22.4, 5, 'earthAsh', 11);  // West ridge: wheat-earth north (s0) -> charred rubble south (s1)
  terrainBank(w, 5.4, 18.0, 23.6, 22.4, 5, 'river', 19);       // East riverbank: frosted stone north (s2) -> charred cove south (s3)
  terrainBank(w, -23.0, 26.8, -4.6, 31.6, 4, 'ashSnow', 23);   // South-west bank: Luoyang ash west -> Xudu snowdrift east
  // South-east corner (5.8..23.6, 26.8..31.6) has deep river water (x>=11.4, Y=-1 cleared) + dark stone embankment on 5.8..11.2
  terrainBank(w, 5.8, 26.8, 11.2, 31.6, 4, 'iron', 29);
  terrainBank(w, -0.1, 25.8, 1.5, 31.4, 4, 'snow', 31);        // Low snow-dusted stone ridge between s4 & s_gauntlet
  terrainBank(w, 16.2, 6.2, 23.8, 13.6, 6, 'river', 37);       // East bank separating Herb Garden from Xiapi Ford
  terrainBank(w, -33.8, 9.2, -15.4, 13.6, 5, 'earth', 41);     // SW mountain ridge separating North Valley from s0 (low, camera-clear!)
  terrainBank(w, -33.8, -1.8, -22.6, -0.2, 4, 'marsh', 43);    // Mossy boulder ridge between n0 & n1
  terrainBank(w, -33.8, 3.8, -22.6, 5.2, 4, 'iron', 47);       // Dark slate ridge between n1 & n2
  terrainBank(w, -33.8, -14.0, -26.0, -5.8, 8, 'earth', 53);   // Far NW mountain cliff framing n0 & n_gauntlet
  terrainBank(w, -22.0, -14.0, -20.2, -5.8, 6, 'snow', 59);    // Snow-capped obsidian divider (n3 / n_gauntlet)
  terrainBank(w, -16.2, -14.0, -15.0, -5.8, 7, 'snow', 61);    // Snow-dusted cliff shoulder east of n3

  // 2. South Gate Exit Stone Bollards & Crossroads Way-Lantern (嵩南岔口古灯碑, clean open transition out of South Gate!)
  for (const bx of [-1.8, 2.6]) {
    const X = C(bx), Z = C(12.0);
    w.box(X - 3, 0, Z - 3, X + 3, 9, Z + 3, K.stone);
    w.box(X - 4, 10, Z - 4, X + 4, 11, Z + 4, K.stoneL);
    lantern(c, X, 13, Z, lit);
  }
  c.light([0.4, 1.6, 12.6], 0xffc468, lit ? 2.0 : 1.0, 7.5);
  // Central South Fork weathered wooden signpost lantern (on north-west corner of fork hub, out of walk line)
  milepost(w, -3.6, 13.0, K.stoneL);
  lantern(c, C(-3.6), 18, C(13.0), true);

  // 3. Thematic Natural Trail Landmarks (ALL positioned on north/flank edges so camera sightlines stay 100% crisp!)
  // ---- s0: 颍川残村（麦田乡道、焦草垛、破车轮、枯橡树、里碑）----
  milepost(w, -11.5, 13.7, PAL.hjWoodL, PAL.hjCloth);
  // Scorched hay bale + small glowing ember & broken wooden cart wheel on north edge
  w.box(C(-15.5) - 6, 0, C(13.0) - 4, C(-15.5) + 6, 7, C(13.0) + 4, PAL.hjThatch);
  w.box(C(-15.5) - 4, 8, C(13.0) - 3, C(-15.5) + 4, 9, C(13.0) + 3, PAL.hjAsh);
  w.box(C(-15.5) - 2, 10, C(13.0) - 1, C(-15.5) + 2, 10, C(13.0) + 1, PAL.lyLava, 1);
  w.box(C(-13.4) - 4, 0, C(13.2) - 2, C(-13.4) + 4, 5, C(13.2) + 2, PAL.hjWood);
  deadTree(w, -18.8, 12.4, 5.4, PAL.hjAsh, PAL.lyChar, { seed: 101, crow: 0.6, moss: false });
  c.flame?.([-15.5, 0.85, 13.0], 0xff9a38, 0.15);
  smoke(c, [-15.5, 1.05, 13.0], { rate: 0.9, col: 0x625a50 });

  // ---- s1: 洛阳余烬（倒伏朱漆残柱、焦黑双墩小火盆、里碑）----
  milepost(w, -11.5, 22.5, PAL.lyRed, PAL.lyLava);
  // Fallen charred crimson palace column on north island edge
  w.box(C(-15.2) - 11, 0, C(21.6) - 4, C(-15.2) + 11, 6, C(21.6) + 4, PAL.lyRedD);
  w.box(C(-15.2) - 10, 7, C(21.6) - 3, C(-15.2) + 10, 7, C(21.6) + 3, PAL.lyChar);
  // Burnt Han stone road-pier with sculpted iron brazier bowl
  for (const bx of [-18.2, -9.6]) {
    const X = C(bx), Z = C(21.8);
    w.box(X - 4, 0, Z - 4, X + 4, 16, Z + 4, PAL.lyRed);
    w.box(X - 4, 10, Z - 4, X + 4, 12, Z + 4, PAL.lyChar);
    w.box(X - 3, 17, Z - 3, X + 3, 19, Z + 3, PAL.lyChar);
    w.box(X - 2, 20, Z - 2, X + 2, 20, Z + 2, PAL.lyLava, 1);
    c.flame?.([bx, 1.55, 21.8], 0xff5a20, 0.17);
  }
  smoke(c, [-18.2, 1.8, 21.8], { rate: 1.1, col: 0x3a2e2c });

  // ---- s2: 下邳寒沼（涉水汀步、白门旧石桩与垂挂冰棱、里碑）----
  milepost(w, 11.6, 13.7, PAL.xpIce, PAL.xpStoneL);
  // Weathered flooded white-stone bridge piers flanking the icy ford north bank (with icicles!)
  for (const bx of [14.0, 18.8]) {
    const X = C(bx), Z = C(12.8);
    w.box(X - 4, 0, Z - 4, X + 4, 22, Z + 4, PAL.xpStone);
    w.box(X - 4, 0, Z - 4, X + 4, 5, Z + 4, PAL.xpStoneD);
    w.box(X - 5, 23, Z - 5, X + 5, 25, Z + 5, PAL.xpStoneL);
    w.box(X - 4, 26, Z - 4, X + 4, 26, Z + 4, PAL.xpIceL);
    w.box(X - 2, 18, Z + 4, X - 1, 22, Z + 4, PAL.xpIceL);
    w.box(X + 2, 19, Z + 4, X + 3, 22, Z + 4, PAL.xpIce);
  }

  // ---- s3: 锁江乌林（焦木栈桥、战船桅杆锚墩、双道发烫铁索、小火盆、里碑）----
  milepost(w, 11.6, 22.5, PAL.wlIronL, PAL.wlHot);
  // Warship timber mast & scorched red pennant on north bank of river cove (x = 18.2, z = 21.4)
  {
    const mx = C(18.2), mz = C(21.4);
    w.box(mx - 4, 0, mz - 4, mx + 4, 10, mz + 4, PAL.wlDeck);
    w.box(mx - 2, 11, mz - 2, mx + 2, 46, mz + 2, PAL.wlDeckL);
    w.box(mx - 12, 34, mz - 1, mx + 12, 36, mz + 1, PAL.wlChar);
    w.box(mx + 3, 26, mz + 1, mx + 10, 33, mz + 1, PAL.lyRed);
  }
  // Stone mooring bollard + heavy glowing iron chain running along the jetty north edge!
  for (const [ax, az] of [[13.6, 22.2], [19.8, 22.2]] as const) {
    const X = C(ax), Z = C(az);
    w.box(X - 3, 0, Z - 3, X + 3, 12, Z + 3, PAL.wlDeck);
    w.box(X - 4, 6, Z - 4, X + 4, 8, Z + 4, PAL.wlIron);
    w.box(X - 2, 13, Z - 2, X + 2, 14, Z + 2, PAL.wlHot, 1);
    c.flame?.([ax, 1.12, az], 0xff7a28, 0.16);
  }
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const lx = C(13.6 + 6.2 * t), lz = C(22.2);
    const ly = Math.max(4, 11 - Math.round(Math.sin(t * Math.PI) * 5));
    const hot = i % 3 === 1;
    w.box(lx - 1, ly, lz - 1, lx + 1, ly + 1, lz + 1, hot ? PAL.wlHot : PAL.wlIron, hot ? 1 : 0);
  }

  // ---- s4: 许都深雪（凌雪探枝红梅古树、惨白灯笼石柱、积雪堆、里碑）----
  milepost(w, -4.4, 27.2, PAL.cxSnowL, PAL.cxRed);
  // Pale cold white-paper estate lantern beside snowy road (west edge)
  {
    const lx = C(-4.8), lz = C(29.0);
    w.box(lx - 2, 0, lz - 2, lx + 2, 16, lz + 2, PAL.cxWall);
    w.box(lx - 2, 17, lz - 2, lx + 2, 22, lz + 2, PAL.cxPaper, 1);
    w.box(lx - 3, 23, lz - 3, lx + 3, 24, lz + 3, PAL.cxSnowL);
  }
  // Sculpted gnarled crimson winter plum tree (寒梅) right at the NW bend of Xudu snow road (prominently visible from both South Fork & s4!)
  {
    const mx = C(-5.2), mz = C(25.8);
    w.box(mx - 2, 0, mz - 2, mx + 2, 16, mz + 2, PAL.lyChar);
    w.box(mx, 14, mz - 2, mx + 4, 24, mz + 2, PAL.lyChar);
    w.box(mx + 2, 22, mz - 1, mx + 14, 25, mz + 2, PAL.lyChar);
    w.box(mx + 12, 25, mz - 1, mx + 21, 28, mz + 1, PAL.lyChar);
    w.box(mx - 7, 24, mz - 5, mx + 2, 30, mz + 5, PAL.cxPlum);
    w.box(mx - 5, 31, mz - 3, mx, 32, mz + 3, PAL.cxSnowL);
    w.box(mx + 4, 26, mz - 6, mx + 16, 33, mz + 5, PAL.cxPlum);
    w.box(mx + 7, 28, mz - 4, mx + 14, 32, mz + 4, PAL.cxPlumL);
    w.box(mx + 6, 34, mz - 4, mx + 14, 35, mz + 3, PAL.cxSnowL);
    w.box(mx + 15, 28, mz - 4, mx + 24, 33, mz + 3, PAL.cxPlumL);
    w.box(mx + 17, 34, mz - 2, mx + 22, 34, mz + 2, PAL.cxSnowL);
  }
  // Companion snow-dusted red plum sapling on west snowdrift bank
  {
    const mx = C(-8.6), mz = C(27.8);
    w.box(mx - 1, 0, mz - 1, mx + 1, 14, mz + 1, PAL.lyChar);
    w.box(mx - 5, 13, mz - 4, mx + 5, 19, mz + 4, PAL.cxPlum);
    w.box(mx - 3, 15, mz - 2, mx + 3, 18, mz + 2, PAL.cxPlumL);
    w.box(mx - 4, 20, mz - 3, mx + 4, 21, mz + 3, PAL.cxSnowL);
  }

  // ---- s_gauntlet: 终 · 千里独行（黑金孤刃断碑 + 暖金火盆）----
  milepost(w, 5.6, 27.2, PAL.gGold, PAL.gGoldL);
  {
    const sx = C(6.4), sz = C(28.8);
    w.box(sx - 4, 0, sz - 4, sx + 4, 5, sz + 4, PAL.gStone);
    w.box(sx - 2, 6, sz - 2, sx + 2, 32, sz + 2, PAL.gStoneL);
    w.box(sx - 6, 16, sz - 1, sx + 6, 18, sz + 1, PAL.gGold);
    w.box(sx, 19, sz, sx, 31, sz, PAL.gGoldL, 1);
  }

  // ---- North Valley Landmarks ----
  // n0: 荒驿官道（折断里碑 + 倾翻捉夫木轮 + 枯苇）
  milepost(w, -27.6, -5.8, PAL.n1Stone, PAL.n1Reed);
  w.box(C(-30.0) - 5, 0, C(-6.4) - 4, C(-30.0) + 5, 4, C(-6.4) + 4, PAL.n1WoodD);
  for (const [rx, rz] of [[-31.2, -6.2], [-28.8, -6.4], [-32.0, -1.6]] as const) {
    w.box(C(rx), 0, C(rz), C(rx) + 2, 9, C(rz) + 2, PAL.n1Reed);
  }

  // n1: 毒雾药坞（杜五焦炭箭号破袖界碑 + 倾斜晒药竹架 + 碧绿药炉石墩）
  milepost(w, -26.2, -0.2, PAL.n2Moss, PAL.n2ToxL);
  {
    // Du Wu's charcoal-arrow & snagged torn cotton sleeve on weathered trail stone!
    const dx = C(-28.4), dz = C(-0.4);
    w.box(dx - 3, 0, dz - 3, dx + 3, 13, dz + 3, PAL.n1Stone);
    w.box(dx - 1, 7, dz + 3, dx + 1, 10, dz + 3, PAL.lyChar);
    w.box(dx + 3, 5, dz - 1, dx + 7, 8, dz + 2, 0x84725a);
    w.box(dx + 5, 4, dz, dx + 7, 6, dz + 2, PAL.n2Tox);
    // Glowing emerald apothecary brazier beside poison trail
    const px = C(-30.8), pz = C(-0.4);
    w.box(px - 3, 0, pz - 3, px + 3, 9, pz + 3, PAL.n2Slate);
    w.box(px - 2, 10, pz - 2, px + 2, 12, pz + 2, PAL.n2ToxL, 1);
  }

  // n2: 铁甲军寨（虎贲玄铁桩 + 铜金战火 + 寒刃架）
  milepost(w, -26.2, 5.2, PAL.n3Gold, PAL.n3IronL);
  {
    const ix = C(-28.4), iz = C(4.8);
    w.box(ix - 6, 0, iz - 2, ix + 6, 6, iz + 2, PAL.n3Iron);
    for (let x = ix - 4; x <= ix + 4; x += 4) w.box(x, 7, iz - 1, x + 1, 12, iz + 1, PAL.n3Gold);
    const fx = C(-30.8), fz = C(4.8);
    w.box(fx - 3, 0, fz - 3, fx + 3, 14, fz + 3, PAL.n3Iron);
    w.box(fx - 2, 15, fz - 2, fx + 2, 16, fz + 2, PAL.n3Gold, 1);
    c.flame?.([-30.8, 1.25, 4.8], 0xf4a038, 0.16);
  }

  // n3: 函谷玄台（玄石黑白 12 子围棋残局 + 覆雪黑石碑）
  milepost(w, -16.1, -8.4, PAL.cxSnowL, PAL.n4Bronze);
  for (const [gx, gz, white] of [
    [-19.2, -11.0, false], [-18.6, -11.0, true], [-18.6, -10.2, false], [-19.2, -9.4, true],
    [-17.2, -11.0, true], [-17.2, -10.2, false], [-17.8, -9.4, true], [-17.2, -8.6, false],
    [-19.2, -8.4, false], [-18.4, -8.2, true], [-17.2, -8.2, true], [-18.0, -11.0, false],
  ] as const) {
    const X = C(gx), Z = C(gz);
    w.box(X - 1, 0, Z - 1, X + 1, 1, Z + 1, white ? PAL.n4White : PAL.n4Black);
  }

  // n_gauntlet: 终 · 北道千里（西北孤刃断碑）
  milepost(w, -26.0, -9.2, PAL.gGold, PAL.gGoldL);
  {
    const sx = C(-26.8), sz = C(-10.8);
    w.box(sx - 4, 0, sz - 4, sx + 4, 5, sz + 4, PAL.gStone);
    w.box(sx - 2, 6, sz - 2, sx + 2, 30, sz + 2, PAL.gStoneL);
    w.box(sx, 16, sz, sx, 29, sz, PAL.gGoldL, 1);
  }

  // 4. Framing trees & bamboo groves STRICTLY on north/outer mountain backdrops (ZERO south/mid-island camera occlusion!)
  oak(w, -7.8, 12.6, 5.4, { seed: 83, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x8a6c30, leafTop: 0xb08a3e, low: 0.44, width: 0.9, vines: 0 });
  oak(w, 8.2, 12.6, 5.4, { seed: 89, bark: 0x4a3c30, dark: 0x30261e, leaf: 0x74823c, leafTop: 0x94a44c, low: 0.44, width: 0.9, vines: 0 });
  grove(c, 17.4, 6.8, 25.5, 11.8, 24, 28, [4.4, 6.2]);
  grove(c, -33.5, -13.6, -26.8, -7.2, 20, 30, [4.8, 7.2]);
  // Low natural boulder clusters on mid/south dividing ridges (Y<=0.5m, never blocks camera!)
  stoneCluster(c, C(-6.2), C(19.6));
  stoneCluster(c, C(-13.8), C(19.2));
  stoneCluster(c, C(7.4), C(19.8));
  stoneCluster(c, C(-20.4), C(11.4));
  stoneCluster(c, C(-27.2), C(11.2));
}

// ------------------------------------------------------------------ Dynamic 3-State Physical Roadblock & Banner Overlays
function bannerPalette(trailId: string): { cloth: number; trim: number } {
  switch (trailId) {
    case 's0': return { cloth: 0xd0a238, trim: 0x6e4a18 };
    case 's1': return { cloth: 0xa62820, trim: 0xe68838 };
    case 's2': return { cloth: 0x3b5878, trim: 0xa6daf2 };
    case 's3': return { cloth: 0x8e2c1e, trim: 0xdca040 };
    case 's4': return { cloth: 0x262834, trim: 0xdce6f4 };
    case 'n0': return { cloth: 0x8e7246, trim: 0x4a3822 };
    case 'n1': return { cloth: 0x2a6a42, trim: 0x74ee98 };
    case 'n2': return { cloth: 0x20242e, trim: 0xd4a242 };
    case 'n3': return { cloth: 0x1e2632, trim: 0xb0d0ea };
    default:   return { cloth: 0x24202c, trim: 0xf2c85c };
  }
}

/** Build the runtime 3-state physical overlay for one natural trail (NO glowing portal gates!):
 *  - 'locked': realistic environmental roadblock physically blocking the trailhead (fallen charred log, collapsed bridge planks, iron chevaux-de-frise, boulders)
 *  - 'active': road wide open + warm/themed lit lantern atop milepost + tall intact faction banner beside milepost
 *  - 'cleared': road wide open + calm silver-warm lantern + diagonally cleaved banner stump & toppled cloth beside milepost! */
export function buildTrailStateMesh(trail: HideoutTrail, state: ChapterState): THREE.Group {
  const vw = new VoxWorld(CELL);
  const pal = bannerPalette(trail.id);
  const g = new THREE.Group();

  // 1. Realistic biome-matched environmental roadblock at blockPos (ONLY when locked, crisp high-contrast silhouettes!)
  if (state === 'locked') {
    const bx = C(trail.blockPos[0]), bz = C(trail.blockPos[1]);
    const alongZ = trail.dir === 'w' || trail.dir === 'e'; // blocks a W/E road -> obstacle spans Z
    if (trail.mode === 'gauntlet') {
      // Craggy ancient mountain monolith wrapped in bronze sealing chain
      vw.box(bx - 16, 0, bz - 7, bx + 16, 8, bz + 7, PAL.cliffD);
      vw.box(bx - 12, 9, bz - 6, bx + 11, 14, bz + 5, PAL.cliff);
      vw.box(bx - 6, 15, bz - 4, bx + 5, 19, bz + 4, PAL.cliffL);
      vw.box(bx - 13, 7, bz - 7, bx + 13, 8, bz + 7, PAL.gGold);
      vw.box(bx - 1, 10, bz - 6, bx + 1, 18, bz + 6, PAL.gStone);
    } else if (trail.id === 's1') {
      // Fallen charred cedar trunk with ember fissure + tilted broken cart wheel
      vw.box(bx - 5, 0, bz - 22, bx + 5, 8, bz + 22, PAL.lyChar);
      vw.box(bx - 4, 9, bz - 18, bx + 3, 12, bz + 18, PAL.lyRedD);
      vw.box(bx - 2, 10, bz - 6, bx + 1, 12, bz + 4, 0xf06820, 1);
      vw.box(bx + 5, 0, bz - 8, bx + 9, 9, bz + 4, PAL.hjWoodL);
    } else if (trail.id === 's2') {
      // Flood-washed broken bridge timber beams + frosted pale ice slabs
      vw.box(bx - 6, 0, bz - 22, bx + 6, 7, bz + 22, PAL.xpStoneD);
      vw.box(bx - 5, 8, bz - 19, bx + 4, 12, bz + 17, PAL.hjWoodL);
      vw.box(bx - 4, 13, bz - 12, bx + 3, 15, bz + 10, PAL.xpIceL);
    } else if (trail.id === 's3') {
      // Wulin Naval Chain Boom: iron-capped mooring bollards + taut glowing red-hot iron chain + gleaming steel stakes!
      for (const dz of [-18, 18]) {
        vw.box(bx - 4, 0, bz + dz - 4, bx + 4, 14, bz + dz + 4, PAL.wlDeckL);
        vw.box(bx - 5, 9, bz + dz - 5, bx + 5, 11, bz + dz + 5, 0x8a96a6);
      }
      for (let oz = -16; oz <= 16; oz += 2) {
        const sag = Math.round(Math.cos((oz / 16) * Math.PI * 0.5) * 3);
        const hot = Math.abs(oz) % 6 === 0;
        vw.box(bx - 1, 9 - sag, bz + oz - 1, bx + 1, 11 - sag, bz + oz + 1, hot ? 0xff6e24 : 0x5c6472, hot ? 1 : 0);
      }
      for (let oz = -12; oz <= 12; oz += 8) {
        vw.box(bx - 3, 0, bz + oz - 2, bx + 3, 12, bz + oz + 2, PAL.hjWoodL);
        vw.box(bx - 1, 13, bz + oz - 1, bx + 1, 18, bz + oz + 1, 0xa8b4c4);
      }
    } else if (trail.id === 's4' || trail.id === 'n3') {
      // Craggy dark slate snow-drifted boulders + fallen winter pine bough + red-tassel禁行 wooden pole
      vw.box(bx - 18, 0, bz - 6, bx + 18, 7, bz + 6, PAL.cxWallL);
      vw.box(bx - 15, 8, bz - 5, bx - 2, 13, bz + 4, PAL.cxWall);
      vw.box(bx + 1, 8, bz - 5, bx + 14, 11, bz + 5, PAL.cxWallL);
      vw.box(bx - 14, 14, bz - 4, bx - 3, 15, bz + 3, PAL.cxSnowL);
      vw.box(bx + 2, 12, bz - 4, bx + 13, 13, bz + 4, PAL.cxSnowL);
      vw.box(bx - 1, 0, bz - 1, bx + 1, 22, bz + 1, PAL.hjWoodL);
      vw.box(bx + 2, 15, bz - 1, bx + 6, 20, bz + 1, 0xb82424);
    } else if (trail.id === 'n2') {
      // Heavy Han military chevaux-de-frise (拒马): bright oak beam + gleaming steel spear tips + crimson banner
      const rx = alongZ ? 5 : 20, rz = alongZ ? 20 : 5;
      vw.box(bx - rx, 6, bz - rz, bx + rx, 11, bz + rz, PAL.hjWoodL);
      for (let i = -3; i <= 3; i += 2) {
        const ox = alongZ ? 0 : i * 5, oz = alongZ ? i * 5 : 0;
        vw.box(bx + ox - 2, 0, bz + oz - 2, bx + ox + 2, 14, bz + oz + 2, PAL.n3IronL);
        vw.box(bx + ox - 1, 15, bz + oz - 1, bx + ox + 1, 20, bz + oz + 1, 0xa4b2c2);
      }
      vw.box(bx - 2, 7, bz - 5, bx + 3, 13, bz + 5, 0xa8241c);
    } else {
      // Felled moss-draped deadwood trunk + tumbled slate boulders + emerald warning gourd (n1 Poison Valley)
      const rx = alongZ ? 5 : 18, rz = alongZ ? 18 : 5;
      vw.box(bx - rx, 0, bz - rz, bx + rx, 8, bz + rz, PAL.n2SlateL);
      vw.box(bx - rx + 1, 9, bz - rz + 2, bx + rx - 1, 12, bz + rz - 2, PAL.n2Moss);
      vw.box(bx - 2, 13, bz - 2, bx + 2, 15, bz + 2, PAL.n2ToxL, 1);
    }
  }

  // 2. Milepost Lantern + Faction Road-Banner beside signPos
  const sx = C(trail.signPos[0]), sz = C(trail.signPos[1]);
  const fx = sx + (trail.dir === 'w' ? -10 : 10), fz = sz;
  // Lantern atop milepost (lit brightly when active, calm silver-warm when cleared, dark when locked)
  const lanCol = state === 'active' ? trail.gateColor : state === 'cleared' ? 0xd4e2ec : 0x3e3a36;
  vw.box(sx - 2, 17, sz - 2, sx + 2, 22, sz + 2, lanCol, state === 'locked' ? 0 : 1);
  vw.box(sx - 3, 23, sz - 3, sx + 3, 24, sz + 3, 0x2a282c);

  // Small stone socket for roadside faction pennant
  vw.box(fx - 3, 0, fz - 3, fx + 3, 3, fz + 3, K.stoneD);
  if (state === 'cleared') {
    // Battle-scarred cleaved banner stump + red victory tie + fallen banner cloth on the roadside
    vw.box(fx - 1, 4, fz - 1, fx + 1, 11, fz + 1, 0x463424);
    vw.box(fx, 12, fz - 1, fx + 1, 13, fz + 1, 0x9c8260);
    vw.box(fx - 1, 8, fz - 2, fx + 2, 9, fz + 2, 0xb82424);
    vw.box(fx + 4, 0, fz + 2, fx + 14, 1, fz + 4, 0x3c2c1e);
    vw.box(fx + 6, 0, fz + 4, fx + 13, 1, fz + 8, pal.cloth);
    vw.box(fx + 8, 1, fz + 5, fx + 11, 1, fz + 7, pal.trim);
  } else {
    const clothCol = state === 'locked' ? mixC(pal.cloth, 0x26262a, 0.55) : pal.cloth;
    const trimCol = state === 'locked' ? mixC(pal.trim, 0x26262a, 0.55) : pal.trim;
    vw.box(fx - 1, 4, fz - 1, fx + 1, 30, fz + 1, 0x3e2d20);
    vw.box(fx - 5, 27, fz, fx + 5, 29, fz + 1, 0x2e2620);
    vw.box(fx - 4, 14, fz + 1, fx + 4, 26, fz + 1, clothCol);
    vw.box(fx - 4, 14, fz + 1, fx + 4, 16, fz + 1, trimCol);
    vw.box(fx - 1, 18, fz + 2, fx + 1, 23, fz + 2, trimCol);
  }

  for (const m of vw.build({ rim: 0.24, edge: 0.14, ground: true })) {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }

  // Subtle warm/themed point light right at the roadside milepost lantern (NO giant portal glow!)
  if (state !== 'locked') {
    const l = new THREE.PointLight(
      state === 'active' ? trail.gateColor : 0xb8d0e0,
      state === 'active' ? 2.1 : 1.0,
      state === 'active' ? 7.8 : 5.4,
      1.7,
    );
    l.position.set(trail.signPos[0], 1.75, trail.signPos[1] + 0.35);
    g.add(l);
  }

  return g;
}

// ------------------------------------------------------------------ Real-Time Hideout ↔ Trail Dynamic Atmosphere Controller
function blendColors(moods: Mood[], weights: number[], pick: (m: Mood) => number): number {
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < moods.length; i++) {
    const w = weights[i];
    if (w <= 0.0001) continue;
    const c = pick(moods[i]);
    r += ((c >> 16) & 255) * w;
    g += ((c >> 8) & 255) * w;
    b += (c & 255) * w;
  }
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

function blendNum(moods: Mood[], weights: number[], pick: (m: Mood) => number): number {
  let s = 0;
  for (let i = 0; i < moods.length; i++) s += pick(moods[i]) * weights[i];
  return s;
}

function blendVec3(moods: Mood[], weights: number[], pick: (m: Mood) => [number, number, number]): [number, number, number] {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < moods.length; i++) {
    const w = weights[i];
    if (w <= 0.0001) continue;
    const v = pick(moods[i]);
    x += v[0] * w; y += v[1] * w; z += v[2] * w;
  }
  return [x, y, z];
}

function lerpHex(a: number, b: number, k: number): number {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * k) << 16) | (Math.round(ag + (bg - ag) * k) << 8) | Math.round(ab + (bb - ab) * k);
}

function lerpMoodInPlace(cur: Mood, tgt: Mood, k: number) {
  cur.bg = lerpHex(cur.bg, tgt.bg, k);
  cur.fog = lerpHex(cur.fog, tgt.fog, k);
  cur.fogD += (tgt.fogD - cur.fogD) * k;
  cur.hemiSky = lerpHex(cur.hemiSky, tgt.hemiSky, k);
  cur.hemiGround = lerpHex(cur.hemiGround, tgt.hemiGround, k);
  cur.hemiI += (tgt.hemiI - cur.hemiI) * k;
  cur.moon = lerpHex(cur.moon, tgt.moon, k);
  cur.moonI += (tgt.moonI - cur.moonI) * k;
  cur.key = lerpHex(cur.key, tgt.key, k);
  cur.keyI += (tgt.keyI - cur.keyI) * k;
  cur.mist = lerpHex(cur.mist ?? 0x5a5c8c, tgt.mist ?? 0x5a5c8c, k);
  cur.mistA = (cur.mistA ?? 0.08) + ((tgt.mistA ?? 0.08) - (cur.mistA ?? 0.08)) * k;
  cur.skyTop = lerpHex(cur.skyTop ?? 0x0a0a1e, tgt.skyTop ?? 0x0a0a1e, k);
  cur.skyMid = lerpHex(cur.skyMid ?? 0x26204a, tgt.skyMid ?? 0x26204a, k);
  cur.skyHor = lerpHex(cur.skyHor ?? 0x5a4a78, tgt.skyHor ?? 0x5a4a78, k);
  const dA = cur.skyDisc ?? [-0.25, 0.42, -1], dB = tgt.skyDisc ?? [-0.25, 0.42, -1];
  cur.skyDisc = [dA[0] + (dB[0] - dA[0]) * k, dA[1] + (dB[1] - dA[1]) * k, dA[2] + (dB[2] - dA[2]) * k];
  const cA = cur.skyDiscCol ?? [1, 1, 1], cB = tgt.skyDiscCol ?? [1, 1, 1];
  cur.skyDiscCol = [cA[0] + (cB[0] - cA[0]) * k, cA[1] + (cB[1] - cA[1]) * k, cA[2] + (cB[2] - cA[2]) * k];
  cur.exposure = (cur.exposure ?? 1.2) + ((tgt.exposure ?? 1.2) - (cur.exposure ?? 1.2)) * k;
  cur.bloomT = (cur.bloomT ?? 1.15) + ((tgt.bloomT ?? 1.15) - (cur.bloomT ?? 1.15)) * k;
}

function distToRect(x: number, z: number, r: { x0: number; x1: number; z0: number; z1: number }): number {
  const dx = x < r.x0 ? r.x0 - x : x > r.x1 ? x - r.x1 : 0;
  const dz = z < r.z0 ? r.z0 - z : z > r.z1 ? z - r.z1 : 0;
  return Math.hypot(dx, dz);
}

/** Smoothly blends between the Hideout's own kiln mood (inside courtyard) and each natural branching trail's climate (when exploring south/west valleys). */
export class HideoutTrailAtmosphere {
  private baseMood: Mood;
  private curMood: Mood;
  private baseWeather: 'none' | 'rain' | 'storm';
  private lastWeatherSound: 'none' | 'rain' | 'storm';
  private domTrail: HideoutTrail | null = null;
  private lastZoneId = '';
  private motifT = 1.6;
  private appliedTrailMood = false;

  constructor(baseMood: Mood, baseWeather: 'none' | 'rain' | 'storm' = 'none') {
    this.baseMood = {
      ...baseMood,
      earth: [...baseMood.earth],
      skyDisc: baseMood.skyDisc ? [...baseMood.skyDisc] : undefined,
      skyDiscCol: baseMood.skyDiscCol ? [...baseMood.skyDiscCol] : undefined,
      moonPos: baseMood.moonPos ? [...baseMood.moonPos] : TRAIL_MOON_POS,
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

  /** Currently dominant chapter trail when outside the courtyard, or null inside the Hideout courtyard. */
  dominantTrail(): HideoutTrail | null {
    return this.domTrail;
  }

  update(heroX: number, heroZ: number, dt: number, unlockedIds: ReadonlySet<string>, instant = false) {
    // Inside the main courtyard or east garden -> blend smoothly back to Hideout base mood
    const inSouthValley = heroZ > 11.4;
    const inNorthValley = heroX < -15.2 && heroZ < 9.8;
    const outBlend = inSouthValley
      ? Math.max(0, Math.min(1, (heroZ - 11.4) / 3.4))
      : inNorthValley
        ? Math.max(0, Math.min(1, (-15.2 - heroX) / 3.6))
        : 0;

    // Emit localized micro-climate particles on nearby unlocked trails whenever player is in the outer valleys
    if (outBlend > 0.05) {
      for (const t of HIDEOUT_TRAILS) {
        if (!unlockedIds.has(t.id)) continue;
        if (distToRect(heroX, heroZ, t.corridor) > 15) continue;
        if (t.localParticles.length) ambientTick(t.localParticles, dt);
      }
    }

    if (outBlend <= 0.001 && !this.appliedTrailMood) {
      this.domTrail = null;
      return;
    }

    const moods: Mood[] = [this.baseMood];
    const weights: number[] = [1 - outBlend];

    let bestW = 0;
    let bestTrail: HideoutTrail | null = null;
    if (outBlend > 0.001) {
      let trailSum = 0;
      const raw: number[] = [];
      for (const t of HIDEOUT_TRAILS) {
        // Only consider South trails in South valley and North trails in North valley
        if (inSouthValley && t.route !== 'south') { raw.push(0); continue; }
        if (inNorthValley && t.route !== 'north') { raw.push(0); continue; }
        const d = distToRect(heroX, heroZ, t.corridor);
        let w = Math.exp(-(d * d) / (4.4 * 4.4));
        if (!unlockedIds.has(t.id)) w *= 0.55;
        raw.push(w);
        trailSum += w;
      }
      if (trailSum > 1e-5) {
        for (let i = 0; i < HIDEOUT_TRAILS.length; i++) {
          const nw = (raw[i] / trailSum) * outBlend;
          if (nw > 0.0005) {
            moods.push(HIDEOUT_TRAILS[i].mood);
            weights.push(nw);
            if (nw > bestW) { bestW = nw; bestTrail = HIDEOUT_TRAILS[i]; }
          }
        }
      } else {
        weights[0] = 1;
      }
    }

    const tgt: Mood = {
      sky: true,
      bg: blendColors(moods, weights, m => m.bg),
      fog: blendColors(moods, weights, m => m.fog),
      fogD: blendNum(moods, weights, m => m.fogD),
      hemiSky: blendColors(moods, weights, m => m.hemiSky),
      hemiGround: blendColors(moods, weights, m => m.hemiGround),
      hemiI: blendNum(moods, weights, m => m.hemiI),
      moon: blendColors(moods, weights, m => m.moon),
      moonI: blendNum(moods, weights, m => m.moonI),
      key: blendColors(moods, weights, m => m.key),
      keyI: blendNum(moods, weights, m => m.keyI),
      earth: bestTrail && bestW > 0.45 ? bestTrail.mood.earth : this.baseMood.earth,
      mist: blendColors(moods, weights, m => m.mist ?? 0x5a5c8c),
      mistA: blendNum(moods, weights, m => m.mistA ?? 0.08),
      skyTop: blendColors(moods, weights, m => m.skyTop ?? 0x0a0a1e),
      skyMid: blendColors(moods, weights, m => m.skyMid ?? 0x26204a),
      skyHor: blendColors(moods, weights, m => m.skyHor ?? 0x5a4a78),
      skyDisc: blendVec3(moods, weights, m => m.skyDisc ?? [-0.25, 0.42, -1]),
      skyDiscCol: blendVec3(moods, weights, m => m.skyDiscCol ?? [1, 1, 1]),
      moonPos: this.baseMood.moonPos,
      exposure: blendNum(moods, weights, m => m.exposure ?? 1.22),
      bloomT: blendNum(moods, weights, m => m.bloomT ?? 1.18),
    };

    const k = instant ? 1 : Math.min(1, 1 - Math.exp(-dt * 2.8));
    lerpMoodInPlace(this.curMood, tgt, k);
    applyMood(this.curMood);
    GRADE.exposure = this.curMood.exposure ?? 1.22;
    GRADE.bloomThreshold = this.curMood.bloomT ?? 1.18;
    this.appliedTrailMood = outBlend > 0.001 || Math.abs(this.curMood.fogD - this.baseMood.fogD) > 0.0002;
    this.domTrail = bestW > 0.35 ? bestTrail : null;

    // Viewport-wide climate particles for the active dominant trail
    if (bestTrail && bestW > 0.35 && unlockedIds.has(bestTrail.id) && bestTrail.screenParticles.length) {
      const sc = Math.max(0.25, Math.min(1, bestW * 1.3));
      ambientTick(bestTrail.screenParticles.map(p => ({ ...p, rate: p.rate * sc })), dt);
    }

    // Weather sound & spatialized climate motif
    const wantWeather = bestTrail && bestW > 0.45 && unlockedIds.has(bestTrail.id)
      ? bestTrail.weatherSound
      : this.baseWeather;
    if (wantWeather !== this.lastWeatherSound) {
      this.lastWeatherSound = wantWeather;
      audio.setWeatherSound(wantWeather);
    }
    if (bestTrail && bestW > 0.50) {
      if (bestTrail.id !== this.lastZoneId) {
        this.lastZoneId = bestTrail.id;
        this.motifT = 0.6;
      }
      this.motifT -= dt;
      if (this.motifT <= 0) {
        const m = bestTrail.soundMotif;
        cue(m.cue, m.vol * (unlockedIds.has(bestTrail.id) ? 1 : 0.4));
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
