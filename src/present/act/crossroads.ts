// 山外双选关坪（feat/chapter-crossroads，用户拍板 1A 两坪分立 + 2B 单章 7 间 + 3A 纯 3D 穿门直进）：
//   · 南线 · 嵩南五途古驿坪（crossroads-south）：古窑南门出，南缘低矮石阶进退，北侧 (-Z) 一字排开 5 座正面朝镜的汉魏主题关楼 + 最东端「千里独行」终局黑石门；
//   · 北线 · 北境四关官道坪（crossroads-north）：古窑西门斩铁链后向西直入东端官道，一路向西经北侧 (-Z) 4 座北道关楼 + 最西端「北道千里」黑石门；
//   · 三层动态氛围：各关口专属前院地貌/建筑地标 + 随走位 ~0.7s 平滑插值全局天光/雾色/天空/微粒与听觉声景 + 封关/主线锋芒/伏诛斩旗三态实体演进。
// 铁律：横平竖直大块体素（CELL = 7cm），绝无 1 格斜线阶梯、绝无 2D 地面方块浮片；人物高 26 格（1.82m），门洞净宽 ≥ 34 格、净高 ≥ 36 格，主楼 52–74 格；南缘前景 y ≤ 12 绝不挡镜头。
import * as THREE from 'three';
import { finishBuild } from '../engine/buildSteps';
import { VoxWorld } from '../look/voxkit';
import { CELL } from '../bestiary/kit';
import { M, hash, mix as mixC } from '../scenes/props';
import { applyMood, type Ctx, type Mood, type SceneDef } from '../scenes/stage';
import { ambientTick, type Ambient } from '../scenes/cards';
import { GRADE } from '../look/post';
import { K, lantern, stoneCluster, terrace } from './hideout_kit';
import { HV, smoke } from '../asm/hanmo/hj_village_kit';
import { oak, deadTree } from '../scenes/flora';
import { grove } from '../asm/ninja/wilds_kit';
import { cue, type Cue } from '../../audio/cues';
import { audio } from '../../audio/audio';
import type { RouteId } from './regionDef';
import type { ChapterState, RunMode } from './chapters';
import type { HideoutSolid } from './hideout';

const C = (m: number) => M(m);

export interface CrossroadsSlot {
  id: string;
  route: RouteId;
  /** Region index (0..4 south, 0..3 north; 0 for gauntlet) */
  region: number;
  mode: RunMode;
  /** World X center of gateway; all gateways stand along Z = gateZ facing +Z toward the camera */
  x: number;
  gateZ: number;
  /** Walking north past enterZ within |x - slot.x| < enterHalfW triggers departure */
  enterZ: number;
  enterHalfW: number;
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

export interface CrossroadsLayout {
  route: RouteId;
  name: string;
  bannerSub: string;
  pack: string;
  floor: { x0: number; x1: number; z0: number; z1: number };
  spawn: [number, number, number]; // [x, z, yaw]
  returnZone: { x0: number; x1: number; z0: number; z1: number; signX: number; signZ: number; label: string };
  slots: CrossroadsSlot[];
}

// ------------------------------------------------------------------ Distinct authored Mood presets per chapter
const SHARED_MOON_POS: [number, number, number] = [-8, 15, -9];

const MOOD_S0_HUANGJIN: Mood = {
  // 颍川残村：燥黄暮霭、焦烟麦灰
  sky: true, bg: 0x3b2d22, fog: 0x5c4732, fogD: 0.0155,
  hemiSky: 0xcfa46e, hemiGround: 0x3a2e22, hemiI: 1.52,
  moon: 0xffd088, moonI: 2.35, key: 0xffba6a, keyI: 0.72,
  earth: [0x4c3f2c, 0x453826, 0x544530], mist: 0xb68d56, mistA: 0.085,
  skyTop: 0x26212c, skyMid: 0x6c4c34, skyHor: 0xc88a46,
  skyDisc: [-0.45, 0.14, -1], skyDiscCol: [1.35, 0.92, 0.45],
  moonPos: SHARED_MOON_POS, exposure: 1.24, bloomT: 1.15, glowK: 1.55,
};

const MOOD_S1_LUOYANG: Mood = {
  // 洛阳余烬：灼热暗红烬橙、熔铜火海
  sky: true, bg: 0x2a1418, fog: 0x4e221e, fogD: 0.0175,
  hemiSky: 0xd87654, hemiGround: 0x321814, hemiI: 1.56,
  moon: 0xff9a58, moonI: 2.55, key: 0xff6e38, keyI: 0.92,
  earth: [0x36221c, 0x2e1c18, 0x3e261e], mist: 0xc25836, mistA: 0.105,
  skyTop: 0x180e1c, skyMid: 0x5c2024, skyHor: 0xd8562a,
  skyDisc: [-0.52, 0.09, -1], skyDiscCol: [1.45, 0.56, 0.24],
  moonPos: SHARED_MOON_POS, exposure: 1.32, bloomT: 1.05, glowK: 1.65,
};

const MOOD_S2_XIAPI: Mood = {
  // 下邳寒沼：幽冷灰青冬雾、冷雨湿石
  sky: true, bg: 0x2c3a44, fog: 0x445664, fogD: 0.0235,
  hemiSky: 0x8ea8bc, hemiGround: 0x26323a, hemiI: 1.48,
  moon: 0xb8d4e8, moonI: 1.85, key: 0x98b4c8, keyI: 0.44,
  earth: [0x2a363c, 0x242f36, 0x303c44], mist: 0x8ea8bc, mistA: 0.135,
  skyTop: 0x1c2834, skyMid: 0x3a4c5c, skyHor: 0x748a98,
  skyDisc: [0.18, 0.36, -1], skyDiscCol: [0.55, 0.65, 0.72],
  moonPos: SHARED_MOON_POS, exposure: 1.16, bloomT: 1.25, glowK: 1.45,
};

const MOOD_S3_WULIN: Mood = {
  // 锁江乌林：深夜幽蓝江夜 × 橘红战船火光对撞
  sky: true, bg: 0x101828, fog: 0x22263a, fogD: 0.018,
  hemiSky: 0x6e7ca8, hemiGround: 0x281e1c, hemiI: 1.55,
  moon: 0xaac4ff, moonI: 2.35, key: 0xff8a46, keyI: 0.96,
  earth: [0x1c2432, 0x18202c, 0x222a38], mist: 0x7c5a58, mistA: 0.095,
  skyTop: 0x080c1e, skyMid: 0x1e264a, skyHor: 0x8e4a3c,
  skyDisc: [-0.28, 0.38, -1], skyDiscCol: [1.18, 1.12, 1.25],
  moonPos: SHARED_MOON_POS, exposure: 1.38, bloomT: 1.05, glowK: 1.7,
};

const MOOD_S4_XUDU: Mood = {
  // 许都深雪：万籁俱寂的寒蓝白雪夜
  sky: true, bg: 0x101828, fog: 0x223048, fogD: 0.021,
  hemiSky: 0x7892be, hemiGround: 0x384660, hemiI: 1.18,
  moon: 0xc2d8ff, moonI: 1.85, key: 0x94b2e0, keyI: 0.36,
  earth: [0x6e7b90, 0x647288, 0x78859a], mist: 0x7c92bc, mistA: 0.09,
  skyTop: 0x080e1e, skyMid: 0x182440, skyHor: 0x425678,
  skyDisc: [0.32, 0.24, -1], skyDiscCol: [0.85, 0.92, 1.08],
  moonPos: SHARED_MOON_POS, exposure: 1.08, bloomT: 1.35, glowK: 1.45,
};

const MOOD_GAUNTLET: Mood = {
  // 千里独行：孤峻玄金暮夜
  sky: true, bg: 0x16141e, fog: 0x2a2434, fogD: 0.0185,
  hemiSky: 0x9e92b4, hemiGround: 0x262022, hemiI: 1.45,
  moon: 0xf4dca8, moonI: 2.35, key: 0xffc670, keyI: 0.72,
  earth: [0x2a262c, 0x221e24, 0x322c34], mist: 0x8e7c6c, mistA: 0.085,
  skyTop: 0x0c0a16, skyMid: 0x28203a, skyHor: 0x745848,
  skyDisc: [0.05, 0.32, -1], skyDiscCol: [1.3, 1.12, 0.78],
  moonPos: SHARED_MOON_POS, exposure: 1.28, bloomT: 1.1, glowK: 1.65,
};

const MOOD_N0_POST: Mood = {
  // 北一 荒驿官道：铅灰朔风、枯黄官道
  sky: true, bg: 0x3a3e44, fog: 0x585c60, fogD: 0.017,
  hemiSky: 0xa8a69e, hemiGround: 0x3c362c, hemiI: 1.48,
  moon: 0xdcd4c0, moonI: 2.1, key: 0xc8baa0, keyI: 0.56,
  earth: [0x4c4434, 0x443c2e, 0x544a38], mist: 0x9a9688, mistA: 0.095,
  skyTop: 0x242a32, skyMid: 0x4e5258, skyHor: 0x989080,
  skyDisc: [0.35, 0.25, -1], skyDiscCol: [0.85, 0.8, 0.72],
  moonPos: SHARED_MOON_POS, exposure: 1.18, bloomT: 1.28, glowK: 1.4,
};

const MOOD_N1_VALLEY: Mood = {
  // 北二 毒雾药坞：惨碧阴毒绿瘴
  sky: true, bg: 0x162420, fog: 0x243e32, fogD: 0.0225,
  hemiSky: 0x6ca684, hemiGround: 0x1e2c24, hemiI: 1.46,
  moon: 0x98e0b2, moonI: 1.95, key: 0x78c892, keyI: 0.58,
  earth: [0x26342c, 0x202c24, 0x2c3c32], mist: 0x4ea874, mistA: 0.145,
  skyTop: 0x0c1816, skyMid: 0x1e382e, skyHor: 0x44765a,
  skyDisc: [-0.2, 0.3, -1], skyDiscCol: [0.65, 0.95, 0.75],
  moonPos: SHARED_MOON_POS, exposure: 1.22, bloomT: 1.08, glowK: 1.65,
};

const MOOD_N2_CAMP: Mood = {
  // 北三 铁甲军寨：冷铁青配暗金战火
  sky: true, bg: 0x1e222c, fog: 0x323846, fogD: 0.0175,
  hemiSky: 0x8e98ae, hemiGround: 0x2c2620, hemiI: 1.5,
  moon: 0xd0d8e8, moonI: 2.25, key: 0xefa85a, keyI: 0.84,
  earth: [0x2c2e34, 0x24262c, 0x34363c], mist: 0x767c8a, mistA: 0.09,
  skyTop: 0x121622, skyMid: 0x2c3242, skyHor: 0x7c624a,
  skyDisc: [-0.38, 0.22, -1], skyDiscCol: [1.1, 0.92, 0.68],
  moonPos: SHARED_MOON_POS, exposure: 1.26, bloomT: 1.12, glowK: 1.55,
};

const MOOD_N3_PASS: Mood = {
  // 北四 函谷玄台：墨青高天冷雪、黑白棋局
  sky: true, bg: 0x121a26, fog: 0x243444, fogD: 0.0205,
  hemiSky: 0x809cb8, hemiGround: 0x2e3a48, hemiI: 1.22,
  moon: 0xcce0f8, moonI: 1.95, key: 0xa8c4dc, keyI: 0.42,
  earth: [0x586678, 0x4e5c6e, 0x627082], mist: 0x7a96b2, mistA: 0.1,
  skyTop: 0x080f1a, skyMid: 0x1a2a3e, skyHor: 0x4a647c,
  skyDisc: [0.12, 0.34, -1], skyDiscCol: [0.95, 1.0, 1.12],
  moonPos: SHARED_MOON_POS, exposure: 1.12, bloomT: 1.32, glowK: 1.48,
};

const GATE_Z = -5.2;

export const SOUTH_CROSSROADS: CrossroadsLayout = {
  route: 'south',
  name: '嵩南 · 五途古驿',
  bannerSub: '择道出征 · 逐一清算旧账',
  pack: 'crossroads-south',
  floor: { x0: -22.2, x1: 26.0, z0: -6.2, z1: 6.4 },
  spawn: [-1.6, 4.35, Math.PI],
  returnZone: { x0: -3.2, x1: 0.0, z0: 5.55, z1: 6.6, signX: 0.45, signZ: 5.15, label: '返断碑古窑' },
  slots: [
    {
      id: 's0', route: 'south', region: 0, mode: 'chapter',
      x: -18.0, gateZ: GATE_Z, enterZ: -4.55, enterHalfW: 1.35,
      title: '一 · 颍川残村', boss: '雷公渠帅 · 石雷', sub: '焦土雷雨 · 麦田破庙',
      lockHint: '此路已通', gateColor: 0xffc458, accentHex: '#f0b850',
      mood: MOOD_S0_HUANGJIN,
      localParticles: [
        { kind: 'embers', color: 0xffa640, rate: 3.2, area: { x0: -21.2, z0: -7.5, x1: -14.8, z1: 0.4 }, y: [0.25, 2.4] },
        { kind: 'leaves', color: 0xc89a3a, rate: 2.0, area: { x0: -21.4, z0: -7.5, x1: -14.6, z1: 0.8 } },
      ],
      screenParticles: [
        { kind: 'leaves', color: 0xc89a3a, rate: 3.2, area: { x0: -24, z0: -10, x1: -8, z1: 8 } },
        { kind: 'dust', color: 0xd4b684, rate: 4.5, area: { x0: -24, z0: -10, x1: -8, z1: 8 } },
      ],
      weatherSound: 'none',
      soundMotif: { cue: 'thunder', vol: 0.16, minGap: 6.5, maxGap: 11.0 },
    },
    {
      id: 's1', route: 'south', region: 1, mode: 'chapter',
      x: -9.8, gateZ: GATE_Z, enterZ: -4.55, enterHalfW: 1.35,
      title: '二 · 洛阳余烬', boss: '飞熊铁屠 · 阎虎', sub: '焦柱生烟 · 烈火铸钱',
      lockHint: '先斩石雷 · 开洛阳道', gateColor: 0xff6e38, accentHex: '#ff7a44',
      mood: MOOD_S1_LUOYANG,
      localParticles: [
        { kind: 'embers', color: 0xff6828, rate: 7.5, area: { x0: -13.0, z0: -7.5, x1: -6.6, z1: 0.6 }, y: [0.2, 2.8] },
        { kind: 'embers', color: 0xffbe54, rate: 2.8, area: { x0: -12.6, z0: -7.2, x1: -7.0, z1: 0.2 }, y: [0.4, 3.0] },
      ],
      screenParticles: [
        { kind: 'embers', color: 0xff702c, rate: 10.5, area: { x0: -18, z0: -10, x1: 0, z1: 8 }, y: [0.2, 2.6] },
        { kind: 'dust', color: 0x7c6862, rate: 4.0, area: { x0: -18, z0: -10, x1: 0, z1: 8 } },
      ],
      weatherSound: 'none',
      soundMotif: { cue: 'fire', vol: 0.22, minGap: 4.5, maxGap: 8.0 },
    },
    {
      id: 's2', route: 'south', region: 2, mode: 'chapter',
      x: -1.6, gateZ: GATE_Z, enterZ: -4.55, enterHalfW: 1.35,
      title: '三 · 下邳寒沼', boss: '泣血医官 · 封寒', sub: '泗水灌城 · 冬雾浸骨',
      lockHint: '先斩阎虎 · 开下邳水路', gateColor: 0x86d8f4, accentHex: '#84d8f6',
      mood: MOOD_S2_XIAPI,
      localParticles: [
        { kind: 'dust', color: 0xc2d8e8, rate: 5.0, area: { x0: -4.8, z0: -7.5, x1: 1.6, z1: 0.6 }, y: [0.25, 2.2] },
      ],
      screenParticles: [
        { kind: 'rain', color: 0xc8e0f4, rate: 54, area: { x0: -10, z0: -10, x1: 7, z1: 8 } },
        { kind: 'dust', color: 0xc4d8e6, rate: 5.5, area: { x0: -10, z0: -10, x1: 7, z1: 8 }, y: [0.3, 2.4] },
      ],
      weatherSound: 'rain',
      soundMotif: { cue: 'splash', vol: 0.16, minGap: 5.5, maxGap: 9.5 },
    },
    {
      id: 's3', route: 'south', region: 3, mode: 'chapter',
      x: 6.6, gateZ: GATE_Z, enterZ: -4.55, enterHalfW: 1.35,
      title: '四 · 锁江乌林', boss: '督造少监 · 周默', sub: '铁索连环 · 一江烈火',
      lockHint: '先斩封寒 · 开乌林渡口', gateColor: 0xff9448, accentHex: '#ff9c50',
      mood: MOOD_S3_WULIN,
      localParticles: [
        { kind: 'embers', color: 0xff8234, rate: 6.0, area: { x0: 3.4, z0: -7.5, x1: 9.8, z1: 0.6 }, y: [0.3, 2.8] },
      ],
      screenParticles: [
        { kind: 'embers', color: 0xff8838, rate: 8.5, area: { x0: -1, z0: -10, x1: 16, z1: 8 }, y: [0.25, 2.8] },
        { kind: 'embers', color: 0xffca64, rate: 3.0, area: { x0: -1, z0: -10, x1: 16, z1: 8 }, y: [0.4, 3.0] },
      ],
      weatherSound: 'none',
      soundMotif: { cue: 'ropeSnap', vol: 0.18, minGap: 5.5, maxGap: 9.5 },
    },
    {
      id: 's4', route: 'south', region: 4, mode: 'chapter',
      x: 14.8, gateZ: GATE_Z, enterZ: -4.55, enterHalfW: 1.35,
      title: '五 · 许都深雪', boss: '司空长史 · 崔玄', sub: '深宅落雪 · 终局听刀',
      lockHint: '先斩周默 · 赴许都雪夜', gateColor: 0xb8d4ff, accentHex: '#bad6ff',
      mood: MOOD_S4_XUDU,
      localParticles: [
        { kind: 'snow', color: 0xf4f9ff, rate: 22, area: { x0: 11.4, z0: -8.0, x1: 18.2, z1: 1.0 }, follow: false },
        { kind: 'petals', color: 0xc82832, rate: 1.8, area: { x0: 12.2, z0: -7.2, x1: 17.6, z1: 0.5 } },
      ],
      screenParticles: [
        { kind: 'snow', color: 0xf4f9ff, rate: 48, area: { x0: 6, z0: -10, x1: 24, z1: 8 } },
        { kind: 'petals', color: 0xd0303a, rate: 2.0, area: { x0: 8, z0: -10, x1: 22, z1: 6 } },
      ],
      weatherSound: 'none',
      soundMotif: { cue: 'snowWind', vol: 0.24, minGap: 5.0, maxGap: 8.5 },
    },
    {
      id: 's_gauntlet', route: 'south', region: 0, mode: 'gauntlet',
      x: 22.4, gateZ: GATE_Z, enterZ: -4.55, enterHalfW: 1.25,
      title: '终 · 千里独行', boss: '南道五关 · 一命连战', sub: '孤刃贯五关 · 硬核滚雪球',
      lockHint: '斩尽南道五首领解封', gateColor: 0xffe078, accentHex: '#ffe278',
      mood: MOOD_GAUNTLET,
      localParticles: [
        { kind: 'fireflies', color: 0xffd878, rate: 2.4, area: { x0: 20.0, z0: -7.0, x1: 24.8, z1: 0.2 }, y: [0.4, 2.8] },
      ],
      screenParticles: [
        { kind: 'fireflies', color: 0xffd878, rate: 3.0, area: { x0: 16, z0: -10, x1: 27, z1: 8 }, y: [0.4, 2.8] },
      ],
      weatherSound: 'none',
      soundMotif: { cue: 'bladeRing', vol: 0.2, minGap: 6.5, maxGap: 11.0 },
    },
  ],
};

export const NORTH_CROSSROADS: CrossroadsLayout = {
  route: 'north',
  name: '北境 · 四关官道',
  bannerSub: '循炭号北上 · 破局乱世',
  pack: 'crossroads-north',
  floor: { x0: -24.0, x1: 19.6, z0: -6.2, z1: 6.4 },
  spawn: [17.0, 1.8, -Math.PI * 0.5],
  returnZone: { x0: 18.4, x1: 20.0, z0: -0.8, z1: 4.2, signX: 17.7, signZ: 4.0, label: '返断碑古窑' },
  slots: [
    {
      id: 'n0', route: 'north', region: 0, mode: 'chapter',
      x: 11.6, gateZ: GATE_Z, enterZ: -4.55, enterHalfW: 1.35,
      title: '北一 · 荒驿官道', boss: '镇驿百夫长 · 厉锋', sub: '枯苇寒风 · 官军捉夫',
      lockHint: '北道已开', gateColor: 0xe6c878, accentHex: '#e6c878',
      mood: MOOD_N0_POST,
      localParticles: [
        { kind: 'leaves', color: 0xb89652, rate: 2.8, area: { x0: 8.2, z0: -7.5, x1: 15.0, z1: 0.8 } },
      ],
      screenParticles: [
        { kind: 'leaves', color: 0xb89652, rate: 3.6, area: { x0: 4, z0: -10, x1: 20, z1: 8 } },
        { kind: 'dust', color: 0xc0b49c, rate: 4.5, area: { x0: 4, z0: -10, x1: 20, z1: 8 } },
      ],
      weatherSound: 'none',
      soundMotif: { cue: 'bell', vol: 0.16, minGap: 6.0, maxGap: 10.0 },
    },
    {
      id: 'n1', route: 'north', region: 1, mode: 'chapter',
      x: 3.2, gateZ: GATE_Z, enterZ: -4.55, enterHalfW: 1.35,
      title: '北二 · 毒雾药坞', boss: '鬼药师 · 殷毒', sub: '碧毒翻沼 · 寻踪杜五',
      lockHint: '先斩厉锋 · 探北谷药坞', gateColor: 0x62e894, accentHex: '#66ee98',
      mood: MOOD_N1_VALLEY,
      localParticles: [
        { kind: 'spores', color: 0x56f08c, rate: 6.5, area: { x0: -0.2, z0: -7.5, x1: 6.6, z1: 0.8 }, y: [0.15, 2.4] },
      ],
      screenParticles: [
        { kind: 'spores', color: 0x56f08c, rate: 9.0, area: { x0: -5, z0: -10, x1: 12, z1: 8 }, y: [0.15, 2.6] },
        { kind: 'dust', color: 0x70a888, rate: 4.0, area: { x0: -5, z0: -10, x1: 12, z1: 8 } },
      ],
      weatherSound: 'none',
      soundMotif: { cue: 'poison', vol: 0.16, minGap: 5.5, maxGap: 9.0 },
    },
    {
      id: 'n2', route: 'north', region: 2, mode: 'chapter',
      x: -5.2, gateZ: GATE_Z, enterZ: -4.55, enterHalfW: 1.35,
      title: '北三 · 铁甲军寨', boss: '虎贲校尉 · 铁镇', sub: '虎贲连营 · 寒刃铸兵',
      lockHint: '先斩殷毒 · 破铁甲军寨', gateColor: 0xf2b85c, accentHex: '#f2be66',
      mood: MOOD_N2_CAMP,
      localParticles: [
        { kind: 'embers', color: 0xf0a648, rate: 4.2, area: { x0: -8.6, z0: -7.5, x1: -1.8, z1: 0.6 }, y: [0.25, 2.6] },
      ],
      screenParticles: [
        { kind: 'embers', color: 0xf0a84c, rate: 5.5, area: { x0: -13, z0: -10, x1: 3, z1: 8 }, y: [0.25, 2.6] },
        { kind: 'dust', color: 0x9aa2b0, rate: 3.5, area: { x0: -13, z0: -10, x1: 3, z1: 8 } },
      ],
      weatherSound: 'none',
      soundMotif: { cue: 'warHorn', vol: 0.14, minGap: 7.0, maxGap: 12.0 },
    },
    {
      id: 'n3', route: 'north', region: 3, mode: 'chapter',
      x: -13.6, gateZ: GATE_Z, enterZ: -4.55, enterHalfW: 1.35,
      title: '北四 · 函谷玄台', boss: '监军太尉 · 谢渊', sub: '雄关雪压 · 黑白棋局',
      lockHint: '先斩铁镇 · 登函谷玄台', gateColor: 0xa6d2f8, accentHex: '#a8d6ff',
      mood: MOOD_N3_PASS,
      localParticles: [
        { kind: 'snow', color: 0xf0f6ff, rate: 20, area: { x0: -17.0, z0: -8.0, x1: -10.2, z1: 1.0 }, follow: false },
      ],
      screenParticles: [
        { kind: 'snow', color: 0xf0f6ff, rate: 44, area: { x0: -22, z0: -10, x1: -5, z1: 8 } },
      ],
      weatherSound: 'none',
      soundMotif: { cue: 'snowWind', vol: 0.22, minGap: 5.5, maxGap: 9.0 },
    },
    {
      id: 'n_gauntlet', route: 'north', region: 0, mode: 'gauntlet',
      x: -20.6, gateZ: GATE_Z, enterZ: -4.55, enterHalfW: 1.25,
      title: '终 · 北道千里', boss: '北境四关 · 一命连战', sub: '寒刃穿北境 · 硬核连战',
      lockHint: '斩尽北道四首领解封', gateColor: 0xffe078, accentHex: '#ffe278',
      mood: MOOD_GAUNTLET,
      localParticles: [
        { kind: 'fireflies', color: 0xffd878, rate: 2.2, area: { x0: -23.0, z0: -7.0, x1: -18.2, z1: 0.2 }, y: [0.4, 2.8] },
      ],
      screenParticles: [
        { kind: 'fireflies', color: 0xffd878, rate: 2.8, area: { x0: -25, z0: -10, x1: -14, z1: 8 }, y: [0.4, 2.8] },
      ],
      weatherSound: 'none',
      soundMotif: { cue: 'bladeRing', vol: 0.2, minGap: 6.5, maxGap: 11.0 },
    },
  ],
};

export const crossroadsLayout = (route: RouteId): CrossroadsLayout =>
  route === 'north' ? NORTH_CROSSROADS : SOUTH_CROSSROADS;

// ------------------------------------------------------------------ Collision solids (zero airwalls, solid piers + locked barricades)
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const mbox = (x0: number, x1: number, z0: number, z1: number, maxY?: number): HideoutSolid => ({
  shape: 'box', x: r3((x0 + x1) / 2), z: r3((z0 + z1) / 2),
  hx: r3(Math.abs(x1 - x0) / 2), hz: r3(Math.abs(z1 - z0) / 2),
  ...(maxY != null ? { maxY } : {}),
});

export function crossroadsSolids(route: RouteId, lockedIds: ReadonlySet<string>): HideoutSolid[] {
  const L = crossroadsLayout(route);
  const out: HideoutSolid[] = [];
  // Sort slots left-to-right so we can place piers and solid wall segments between gateways cleanly
  const sorted = [...L.slots].sort((a, b) => a.x - b.x);
  const zBack0 = GATE_Z - 2.6, zBack1 = GATE_Z + 0.55;
  let prevRight = L.floor.x0 - 2.0;
  for (const s of sorted) {
    const gapHalf = s.enterHalfW + 0.12;
    const leftEdge = s.x - gapHalf;
    const rightEdge = s.x + gapHalf;
    if (leftEdge > prevRight + 0.2) {
      out.push(mbox(prevRight, leftEdge, zBack0, zBack1));
    }
    // Locked gateway gets a physical solid barricade across its mouth so player cannot walk through
    if (lockedIds.has(s.id)) {
      out.push(mbox(leftEdge - 0.1, rightEdge + 0.1, GATE_Z - 0.3, GATE_Z + 0.65));
    }
    // Right-flank banner / totem plinth (compact 0.42m footprint, leaves wide clear forecourt)
    out.push({ shape: 'circle', x: r3(s.x + 2.35), z: r3(GATE_Z + 1.45), r: 0.42, maxY: 2.2 });
    prevRight = rightEdge;
  }
  if (L.floor.x1 + 2.0 > prevRight + 0.2) {
    out.push(mbox(prevRight, L.floor.x1 + 2.0, zBack0, zBack1));
  }
  // West & East flanking boundary curbs (leaving East return mouth open on North route)
  out.push(mbox(L.floor.x0 - 2.2, L.floor.x0 - 0.15, L.floor.z0, L.floor.z1 + 1.0, 2.2));
  if (route === 'north') {
    const rz = L.returnZone;
    out.push(mbox(L.floor.x1 + 0.15, L.floor.x1 + 2.2, L.floor.z0, rz.z0 - 0.2, 2.2));
    out.push(mbox(L.floor.x1 + 0.15, L.floor.x1 + 2.2, rz.z1 + 0.2, L.floor.z1 + 1.0, 2.2));
  } else {
    out.push(mbox(L.floor.x1 + 0.15, L.floor.x1 + 2.2, L.floor.z0, L.floor.z1 + 1.0, 2.2));
  }
  // Low south retaining curbs (leaving South return stair mouth open on South route)
  if (route === 'south') {
    const rz = L.returnZone;
    out.push(mbox(L.floor.x0 - 1.0, rz.x0 - 0.15, L.floor.z1 - 0.3, L.floor.z1 + 1.2, 0.9));
    out.push(mbox(rz.x1 + 0.15, L.floor.x1 + 1.0, L.floor.z1 - 0.3, L.floor.z1 + 1.2, 0.9));
  } else {
    out.push(mbox(L.floor.x0 - 1.0, L.floor.x1 + 1.0, L.floor.z1 - 0.3, L.floor.z1 + 1.2, 0.9));
  }
  return out;
}

// ------------------------------------------------------------------ Voxel Architecture Helpers (Strict Han-Wei scale, horizontal-vertical blocks)
const PAL = {
  // Common weathered imperial highway stone
  road: 0x7e766a, roadL: 0x92897c, roadD: 0x625b50, roadJ: 0x4c463d,
  // Yellow Turban scorched earth / timber / yellow cloth
  hjSoil: 0x7c6544, hjSoilD: 0x645034, hjAsh: 0x2e2a28, hjWood: 0x463222, hjWoodL: 0x624630,
  hjCloth: 0xd0a238, hjClothD: 0x9e7424, hjThatch: 0x9c8248,
  // Luoyang scorched crimson palace & molten bronze
  lyTile: 0x383234, lyTileL: 0x4c4446, lyRed: 0x7c2620, lyRedD: 0x521814, lyChar: 0x1e1a1c,
  lyLava: 0xe84818, lyLavaL: 0xffa438, lyRoof: 0x2c2a30, lyRoofL: 0x444048,
  // Xiapi flooded city stone & winter ice
  xpStone: 0x56626c, xpStoneL: 0x707e8a, xpStoneD: 0x3c464e, xpIce: 0xa4cee4, xpIceL: 0xd4eefc,
  xpWater: 0x243a48, xpBanner: 0x3b4d62,
  // Wulin charred warship timber & red-hot chains
  wlDeck: 0x382820, wlDeckL: 0x4e382c, wlChar: 0x1c1614, wlIron: 0x2a2c34, wlIronL: 0x484b56,
  wlHot: 0xd84c1c, wlWater: 0x162436, wlSail: 0x9c8e78,
  // Xudu aristocratic manor snow & crimson plum
  cxMarble: 0x9aa4b4, cxMarbleL: 0xb6c0d0, cxSnow: 0xdce6f2, cxSnowL: 0xf0f6ff, cxSnowD: 0xaab8cc,
  cxWall: 0x282830, cxWallL: 0x3e3e4a, cxRed: 0x6e1e20, cxPlum: 0xb82432, cxPlumL: 0xe24252, cxPaper: 0xe4e8f0,
  // North 1 Post road
  n1Dirt: 0x7c6a4e, n1DirtD: 0x64543c, n1Wood: 0x5a4430, n1WoodD: 0x3e2e20, n1Stone: 0x7e7a72, n1Reed: 0x9c8a56,
  // North 2 Poison valley
  n2Slate: 0x38423c, n2SlateL: 0x4a564e, n2Moss: 0x36583a, n2Tox: 0x34b85e, n2ToxL: 0x72f496, n2Clay: 0x5c3c2a,
  // North 3 Iron camp
  n3Slab: 0x343840, n3SlabL: 0x484e58, n3Iron: 0x262a32, n3IronL: 0x4e5462, n3Gold: 0xc29238, n3Banner: 0x1c1e24,
  // North 4 Hangu pass & Xuan-stone Go board
  n4Obs: 0x262c34, n4ObsL: 0x3c4450, n4ObsD: 0x181c22, n4Go: 0x28363e, n4GoLine: 0x485e68, n4Bronze: 0x866c3c,
  n4White: 0xe8edf4, n4Black: 0x16181e,
  // Gauntlet ancient basalt
  gStone: 0x24222a, gStoneL: 0x3e3a46, gGold: 0xdca842, gGoldL: 0xffd878,
};

function paveRect(w: VoxWorld, x0m: number, z0m: number, x1m: number, z1m: number, cols: [number, number, number], joint?: number, stride = 10) {
  const X0 = C(x0m), X1 = C(x1m), Z0 = C(z0m), Z1 = C(z1m);
  for (let x = X0; x <= X1; x++) {
    for (let z = Z0; z <= Z1; z++) {
      const bx = Math.floor((x + 1000) / stride);
      const bz = Math.floor((z + 1000) / stride);
      const ox = (x + 1000 + (bz & 1) * (stride >> 1)) % stride;
      const oz = (z + 1000) % stride;
      if (joint != null && (ox === 0 || oz === 0)) {
        w.set(x, -1, z, joint);
      } else {
        const h = hash(bx, bz, 17);
        w.set(x, -1, z, h < 0.56 ? cols[0] : h < 0.82 ? cols[1] : cols[2]);
      }
    }
  }
}

/** Draw a monumental multi-tier Han-Wei eave roof (horizontal wide steps, zero 1-cell diagonal stairs). */
function hanRoof(w: VoxWorld, cx: number, cz: number, hw: number, hd: number, yBase: number, col: number, colL: number, colD: number, snowTop = false) {
  // Tier 1: broad overhanging eaves
  w.box(cx - hw, yBase, cz - hd, cx + hw, yBase + 2, cz + hd, col);
  w.box(cx - hw, yBase, cz - hd, cx + hw, yBase, cz + hd, colD);
  w.box(cx - hw, yBase + 2, cz + hd, cx + hw, yBase + 2, cz + hd, colL);
  // Subtle upturned corner finials (2-cell flat step, crisp voxel silhouette)
  for (const sx of [-1, 1]) {
    const ex = cx + sx * hw;
    w.box(ex - (sx > 0 ? 3 : 0), yBase + 3, cz - hd, ex + (sx < 0 ? 3 : 0), yBase + 4, cz + hd, colL);
  }
  // Tier 2: stepped upper body
  const hw2 = Math.max(4, hw - 6), hd2 = Math.max(3, hd - 3);
  w.box(cx - hw2, yBase + 3, cz - hd2, cx + hw2, yBase + 6, cz + hd2, col);
  // Tier 3: ridge beam
  const hw3 = Math.max(3, hw2 - 5), hd3 = Math.max(2, hd2 - 2);
  w.box(cx - hw3, yBase + 7, cz - hd3, cx + hw3, yBase + 9, cz + hd3, snowTop ? PAL.cxSnow : colL);
  w.box(cx - hw3 - 1, yBase + 10, cz - 1, cx + hw3 + 1, yBase + 11, cz + 1, snowTop ? PAL.cxSnowL : colD);
  if (snowTop) {
    w.box(cx - hw + 1, yBase + 3, cz - hd + 1, cx + hw - 1, yBase + 3, cz + hd - 1, PAL.cxSnow);
    w.box(cx - hw2 + 1, yBase + 7, cz - hd2 + 1, cx + hw2 - 1, yBase + 7, cz + hd2 - 1, PAL.cxSnowL);
  }
}

/** Shared flanking connecting wall between adjacent gateway bays (real height 36..44 cells, grounded cleanly). */
function connectWall(w: VoxWorld, x0m: number, x1m: number, zM: number, h: number, stone: number, stoneD: number, stoneL: number, snow = false) {
  const X0 = C(x0m), X1 = C(x1m), Z = C(zM);
  if (X1 <= X0 + 2) return;
  for (let x = X0; x <= X1; x++) {
    for (let z = Z - 5; z <= Z + 3; z++) {
      for (let y = 0; y <= h; y++) {
        const c = y <= 4 ? stoneD : y >= h - 2 ? (snow ? PAL.cxSnow : stoneL) : (((x + z) >> 3) + (y >> 2)) % 4 === 0 ? stoneD : stone;
        w.set(x, y, z, c);
      }
    }
  }
}

/** Build a single South gateway architectural bay (forecourt + monumental gatehouse + distant backdrop). */
function buildSouthBay(c: Ctx, slot: CrossroadsSlot) {
  const w = c.w, cx = C(slot.x), cz = C(slot.gateZ);
  const bx0 = slot.x - 3.9, bx1 = slot.x + 3.9;
  const openHW = 19; // 38 cells = 2.66m clear opening width

  // --- BAY 0: 颍川残村（焦木牌坊 + 残破黄巾幡 + 烧黑麦垛 + 断车轮 + 远景枯树破屋）
  if (slot.id === 's0') {
    paveRect(w, bx0, slot.gateZ - 3.0, bx1, 1.0, [PAL.hjSoil, PAL.hjSoilD, PAL.hjAsh], undefined, 8);
    // Stepping earth-stone flagstones into gate
    paveRect(w, slot.x - 1.5, slot.gateZ - 2.0, slot.x + 1.5, 1.4, [PAL.road, PAL.roadD, PAL.hjSoil], PAL.roadJ, 9);
    // Twin weathered rammed-earth & timber gate piers (clear height 38 cells = 2.66m)
    for (const sx of [-1, 1]) {
      const px = cx + sx * (openHW + 5);
      w.box(px - 5, 0, cz - 5, px + 5, 6, cz + 5, PAL.roadD);
      w.box(px - 4, 7, cz - 4, px + 4, 38, cz + 4, PAL.hjWood);
      w.box(px - 5, 7, cz - 4, px - 4, 38, cz + 4, PAL.hjWoodL);
      w.box(px - 2, 0, cz - 2, px + 2, 46, cz + 2, PAL.hjWood);
    }
    // Double cross-lintel timber arch (y = 38..47) + half-burnt thatch eave on left, broken on right
    w.box(cx - openHW - 11, 38, cz - 4, cx + openHW + 11, 42, cz + 4, PAL.hjWood);
    w.box(cx - openHW - 12, 43, cz - 5, cx + openHW + 12, 46, cz + 5, PAL.hjWoodL);
    w.box(cx - openHW - 14, 47, cz - 8, cx + 8, 50, cz + 8, PAL.hjThatch);
    w.box(cx - openHW - 10, 51, cz - 6, cx + 4, 54, cz + 6, PAL.hjAsh);
    w.box(cx + 9, 47, cz - 5, cx + openHW + 10, 49, cz + 5, PAL.hjAsh); // burnt broken beam end
    // Tattered Yellow Turban cloth strips hanging from lintel corners
    for (const sx of [-1, 1]) {
      const fx = cx + sx * (openHW + 10);
      w.box(fx - 2, 26, cz + 5, fx + 2, 37, cz + 5, PAL.hjCloth);
      w.box(fx - 1, 22, cz + 5, fx + 1, 25, cz + 5, PAL.hjClothD);
    }
    // Scorched hay bale, small glowing hearth ember & broken wooden cart wheel in left forecourt
    w.box(cx - 46, 0, cz + 14, cx - 32, 9, cz + 26, PAL.hjThatch);
    w.box(cx - 44, 10, cz + 16, cx - 34, 12, cz + 24, PAL.hjAsh);
    w.box(cx - 40, 12, cz + 19, cx - 36, 13, cz + 23, PAL.lyLava, 1);
    w.box(cx - 30, 0, cz + 30, cx - 22, 6, cz + 33, PAL.hjWood);
    // Charred dead oak & ruined temple roof silhouette behind
    deadTree(w, slot.x - 2.6, slot.gateZ - 6.8, 6.2, PAL.hjAsh, PAL.lyChar, { seed: 101, crow: 0.7, moss: false });
    w.box(cx - 24, 0, cz - 92, cx + 26, 36, cz - 68, PAL.hjSoilD);
    hanRoof(w, cx, cz - 80, 30, 15, 37, PAL.hjAsh, PAL.hjThatch, PAL.lyChar);
    c.flame([slot.x - 2.65, 1.0, slot.gateZ + 1.5], 0xff9a38, 0.16);
    smoke(c, [slot.x - 2.65, 1.25, slot.gateZ + 1.5], { rate: 1.0, col: 0x625a50 });
    return;
  }

  // --- BAY 1: 洛阳余烬（焦黑朱漆汉阙 + 裂地发光熔铜槽 + 倒伏残柱 + 远景焚宫高柱）
  if (slot.id === 's1') {
    paveRect(w, bx0, slot.gateZ - 3.0, bx1, 1.0, [PAL.lyTile, PAL.lyTileL, PAL.lyChar], PAL.lyChar, 10);
    // Flanking recessed molten bronze fissures (narrow glowing channels along outer forecourt, visually hot, never huge hidden sheets)
    for (const sx of [-1, 1]) {
      const fx = cx + sx * 36;
      w.box(fx - 4, -2, cz + 10, fx + 4, -2, cz + 54, PAL.lyChar);
      w.box(fx - 2, -1, cz + 12, fx + 2, -1, cz + 52, PAL.lyLava, 1);
      w.box(fx - 1, -1, cz + 18, fx + 1, -1, cz + 46, PAL.lyLavaL, 1);
    }
    // Towering twin Han Dynasty Que (汉阙) gate piers — crimson & charred black
    for (const sx of [-1, 1]) {
      const px = cx + sx * (openHW + 7);
      w.box(px - 7, 0, cz - 7, px + 7, 8, cz + 7, PAL.lyRoof);
      w.box(px - 6, 9, cz - 6, px + 6, 44, cz + 6, PAL.lyRed);
      w.box(px - 6, 9, cz - 6, px - 4, 44, cz + 6, PAL.lyRedD);
      w.box(px - 6, 22, cz + 6, px + 6, 26, cz + 6, PAL.lyChar); // scorch band
      w.box(px - 7, 45, cz - 7, px + 7, 48, cz + 7, PAL.lyChar);
      hanRoof(w, px, cz, 12, 10, 49, PAL.lyRoof, PAL.lyRoofL, PAL.lyChar);
    }
    // Heavy Han palace cross-lintel beam, bronze ridge trim & sculpted pier-front iron braziers
    w.box(cx - openHW - 4, 38, cz - 5, cx + openHW + 4, 44, cz + 5, PAL.lyRedD);
    w.box(cx - openHW - 2, 40, cz + 6, cx + openHW + 2, 42, cz + 6, PAL.n3Gold);
    w.box(cx - openHW - 5, 45, cz - 6, cx + openHW + 5, 48, cz + 6, PAL.lyRoofL);
    for (const sx of [-1, 1]) {
      const bx = cx + sx * 29, bz = cz + 8;
      w.box(bx - 3, 30, bz - 2, bx + 3, 34, bz + 3, PAL.lyChar);
      w.box(bx - 2, 35, bz - 1, bx + 2, 36, bz + 2, PAL.lyLava, 1);
    }
    // Fallen charred palace drum column on left
    w.box(cx - 46, 0, cz + 20, cx - 30, 7, cz + 28, PAL.lyRedD);
    w.box(cx - 45, 7, cz + 21, cx - 31, 7, cz + 27, PAL.lyChar);
    // Distant burning imperial hall ruins
    for (const ox of [-26, -10, 10, 26]) w.box(cx + ox - 3, 0, cz - 96, cx + ox + 3, 48 + (ox & 7), cz - 90, PAL.lyRedD);
    w.box(cx - 34, 0, cz - 102, cx + 34, 14, cz - 76, PAL.lyChar);
    w.box(cx - 12, 15, cz - 92, cx + 12, 15, cz - 84, PAL.lyLava, 1);
    c.flame([slot.x - 2.03, 2.75, slot.gateZ + 0.56], 0xff5a20, 0.20);
    c.flame([slot.x + 2.03, 2.75, slot.gateZ + 0.56], 0xff5a20, 0.20);
    smoke(c, [slot.x, 3.8, slot.gateZ - 1.5], { rate: 1.5, col: 0x3a2e2c });
    return;
  }

  // --- BAY 2: 下邳寒沼（浸水青灰白门楼 + 浅冰水池 + 体素冰棱 + 断木闸梁 + 远景寒雾城墙）
  if (slot.id === 's2') {
    paveRect(w, bx0, slot.gateZ - 3.0, bx1, 1.0, [PAL.xpStone, PAL.xpStoneL, PAL.xpStoneD], PAL.xpStoneD, 10);
    // Flanking shallow flooded winter basins (with raised center bridge stone causeway)
    for (const sx of [-1, 1]) {
      const x0 = sx < 0 ? slot.x - 3.6 : slot.x + 1.65;
      const x1 = sx < 0 ? slot.x - 1.65 : slot.x + 3.6;
      w.box(C(x0), -4, C(slot.gateZ + 0.7), C(x1), -1, C(0.6), null);
      w.box(C(x0), -5, C(slot.gateZ + 0.7), C(x1), -4, C(0.6), PAL.xpStoneD);
      c.water(x0, slot.gateZ + 0.7, x1, 0.6, PAL.xpWater, -0.08);
      // Floating frost ice slab chunks in the water
      w.box(C((x0 + x1) * 0.5) - 5, -1, C(slot.gateZ + 2.4), C((x0 + x1) * 0.5) + 4, 0, C(slot.gateZ + 3.4), PAL.xpIce);
    }
    // White-Gate Tower (白门楼) crenellated city-wall gatehouse
    for (const sx of [-1, 1]) {
      const px = cx + sx * (openHW + 7);
      w.box(px - 7, 0, cz - 7, px + 7, 40, cz + 7, PAL.xpStone);
      w.box(px - 7, 0, cz - 7, px + 7, 8, cz + 7, PAL.xpStoneD); // wet waterline base
      w.box(px - 8, 41, cz - 8, px + 8, 44, cz + 8, PAL.xpStoneL);
    }
    // Upper crenellated parapet + gatehouse roof
    w.box(cx - openHW - 12, 38, cz - 7, cx + openHW + 12, 46, cz + 7, PAL.xpStone);
    for (let x = cx - openHW - 10; x <= cx + openHW + 8; x += 8) {
      w.box(x, 47, cz + 5, x + 4, 52, cz + 7, PAL.xpStoneL);
      w.box(x, 53, cz + 5, x + 4, 53, cz + 7, PAL.xpIceL);
    }
    hanRoof(w, cx, cz - 2, 26, 9, 51, PAL.xpStoneD, PAL.xpStoneL, PAL.xpStone, true);
    // Hanging voxel icicles along underside of gate lintel
    for (const ox of [-14, -7, 0, 8, 15]) {
      const len = 3 + (Math.abs(ox) % 4);
      w.box(cx + ox, 38 - len, cz + 6, cx + ox + 1, 37, cz + 6, ox % 2 === 0 ? PAL.xpIceL : PAL.xpIce);
    }
    // Distant flooded city wall ramparts
    w.box(cx - 42, 0, cz - 96, cx + 42, 38, cz - 82, PAL.xpStoneD);
    for (let x = cx - 38; x <= cx + 36; x += 10) w.box(x, 39, cz - 84, x + 5, 44, cz - 82, PAL.xpStone);
    return;
  }

  // --- BAY 3: 锁江乌林（焦黑双船首木阙 + 双道发烫铁索斜拉锚墩 + 船板栈桥跨江面 + 远景战舰桅杆）
  if (slot.id === 's3') {
    paveRect(w, bx0, slot.gateZ - 3.0, bx1, 1.0, [PAL.wlDeck, PAL.wlDeckL, PAL.wlChar], PAL.wlChar, 8);
    // Shallow Yangtze river strips flanking the charred timber boarding planks
    for (const sx of [-1, 1]) {
      const x0 = sx < 0 ? slot.x - 3.7 : slot.x + 1.85;
      const x1 = sx < 0 ? slot.x - 1.85 : slot.x + 3.7;
      w.box(C(x0), -4, C(slot.gateZ + 0.8), C(x1), -1, C(0.4), null);
      w.box(C(x0), -5, C(slot.gateZ + 0.8), C(x1), -4, C(0.4), PAL.wlChar);
      c.water(x0, slot.gateZ + 0.8, x1, 0.4, PAL.wlWater, -0.1);
    }
    // Twin warship-prow timber towers
    for (const sx of [-1, 1]) {
      const px = cx + sx * (openHW + 7);
      w.box(px - 6, 0, cz - 6, px + 6, 44, cz + 6, PAL.wlDeck);
      w.box(px - 7, 0, cz - 7, px + 7, 6, cz + 7, PAL.wlChar);
      // Heavy iron reinforcing bands
      for (const y of [14, 28, 40]) w.box(px - 7, y, cz - 7, px + 7, y + 2, cz + 7, PAL.wlIron);
      // Towering prow mast rising above
      w.box(px - 2, 45, cz - 2, px + 2, 68, cz + 2, PAL.wlDeckL);
      w.box(px - 10, 58, cz - 1, px + 10, 60, cz + 1, PAL.wlChar);
      // Scorched pennant
      w.box(px + sx * 3, 50, cz + 1, px + sx * 9, 57, cz + 1, PAL.lyRed);
    }
    // Cross-beam lintel + TWO heavy forged iron chains running diagonally from piers down to stone anchor bollards in forecourt!
    w.box(cx - openHW - 4, 38, cz - 4, cx + openHW + 4, 43, cz + 4, PAL.wlDeckL);
    w.box(cx - openHW - 4, 40, cz + 5, cx + openHW + 4, 42, cz + 6, PAL.wlIronL);
    for (const sx of [-1, 1]) {
      const ax = cx + sx * 38, az = cz + 58;
      // Stone anchor bollard on the plaza edge
      w.box(ax - 4, 0, az - 4, ax + 4, 9, az + 4, PAL.roadD);
      w.box(ax - 3, 10, az - 3, ax + 3, 12, az + 3, PAL.wlIron);
      // Chunky stepped iron-chain links spanning from pier (y=36) down to bollard (y=10)
      const steps = 10;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const lx = Math.round(cx + sx * (openHW + 7) + (ax - (cx + sx * (openHW + 7))) * t);
        const lz = Math.round(cz + 6 + (az - (cz + 6)) * t);
        const sag = Math.round(Math.sin(t * Math.PI) * 5);
        const ly = Math.round(35 * (1 - t) + 10 * t) - sag;
        const hot = i % 3 === 1;
        w.box(lx - 1, Math.max(2, ly), lz - 1, lx + 1, Math.max(3, ly + 2), lz + 1, hot ? PAL.wlHot : PAL.wlIron, hot ? 1 : 0);
      }
    }
    // Iron warship brazier baskets atop flanking piers + crisp flames
    for (const sx of [-1, 1]) {
      const bx = cx + sx * 29, bz = cz + 8;
      w.box(bx - 3, 32, bz - 2, bx + 3, 36, bz + 3, PAL.wlIron);
      w.box(bx - 2, 37, bz - 1, bx + 2, 38, bz + 2, PAL.wlHot, 1);
    }
    // Distant dark flagship masts & burning hull silhouette
    w.box(cx - 34, 0, cz - 98, cx + 34, 24, cz - 80, PAL.wlChar);
    w.box(cx - 2, 25, cz - 90, cx + 2, 72, cz - 86, PAL.wlDeck);
    w.box(cx - 22, 54, cz - 89, cx + 22, 57, cz - 87, PAL.wlDeckL);
    c.flame([slot.x - 2.03, 2.88, slot.gateZ + 0.56], 0xff7a28, 0.18);
    c.flame([slot.x + 2.03, 2.88, slot.gateZ + 0.56], 0xff7a28, 0.18);
    return;
  }

  // --- BAY 4: 许都深雪 · 崔府（森严朱黑豪门双阙 + 惨白灯笼 + 厚雪台阶 + 探墙红梅古树）
  if (slot.id === 's4') {
    paveRect(w, bx0, slot.gateZ - 3.0, bx1, 1.2, [PAL.cxSnow, PAL.cxSnowL, PAL.cxMarble], PAL.cxMarble, 12);
    // Clean snow-swept dark slate approach stones in center
    paveRect(w, slot.x - 1.45, slot.gateZ - 2.0, slot.x + 1.45, 1.4, [PAL.cxMarble, PAL.cxMarbleL, PAL.cxSnowD], PAL.cxWallL, 10);
    // Imposing black-and-crimson mansion twin gate piers
    for (const sx of [-1, 1]) {
      const px = cx + sx * (openHW + 7);
      w.box(px - 7, 0, cz - 7, px + 7, 8, cz + 7, PAL.cxMarble);
      w.box(px - 6, 9, cz - 6, px + 6, 44, cz + 6, PAL.cxWall);
      w.box(px - 5, 10, cz + 6, px + 5, 42, cz + 6, PAL.cxRed);
      // Hanging pale cold white-paper lantern beneath eave bracket
      w.box(px - sx * 8, 34, cz + 6, px - sx * 6, 35, cz + 8, PAL.cxWallL);
      w.box(px - sx * 8, 28, cz + 6, px - sx * 6, 33, cz + 8, PAL.cxPaper, 1);
    }
    // Grand snowy mansion gate roof
    w.box(cx - openHW - 12, 42, cz - 6, cx + openHW + 12, 47, cz + 6, PAL.cxWall);
    hanRoof(w, cx, cz, openHW + 16, 12, 48, PAL.cxWall, PAL.cxWallL, PAL.lyChar, true);
    // Sculpted snowdrifts against pier bases
    w.box(cx - openHW - 14, 0, cz + 7, cx - openHW - 2, 4, cz + 14, PAL.cxSnow);
    w.box(cx + openHW + 2, 0, cz + 7, cx + openHW + 14, 4, cz + 14, PAL.cxSnowL);
    // Iconic winter plum tree (红梅) leaning gracefully over the left mansion wall with stepped trunk & layered crimson blossom clusters
    const mx = cx - 44, mz = cz + 6;
    w.box(mx - 2, 0, mz - 2, mx + 2, 16, mz + 2, PAL.lyChar);
    w.box(mx, 14, mz - 2, mx + 4, 26, mz + 2, PAL.lyChar);
    // Asymmetric stepped main bough reaching east + secondary upper fork
    w.box(mx + 2, 23, mz - 1, mx + 14, 26, mz + 2, PAL.lyChar);
    w.box(mx + 12, 26, mz - 1, mx + 22, 29, mz + 1, PAL.lyChar);
    w.box(mx - 5, 22, mz - 1, mx + 1, 25, mz + 1, PAL.lyChar);
    // Layered crimson plum blossom clusters with light petal highlights & crisp snow dusting
    w.box(mx - 9, 25, mz - 5, mx + 1, 31, mz + 5, PAL.cxPlum);
    w.box(mx - 7, 32, mz - 3, mx - 1, 33, mz + 3, PAL.cxSnowL);
    w.box(mx + 4, 27, mz - 6, mx + 16, 34, mz + 5, PAL.cxPlum);
    w.box(mx + 7, 29, mz - 4, mx + 14, 33, mz + 4, PAL.cxPlumL);
    w.box(mx + 6, 35, mz - 4, mx + 14, 36, mz + 3, PAL.cxSnowL);
    w.box(mx + 16, 29, mz - 4, mx + 25, 34, mz + 3, PAL.cxPlumL);
    w.box(mx + 18, 35, mz - 2, mx + 23, 35, mz + 2, PAL.cxSnowL);
    // Distant snowy Cui Mansion high hall silhouette
    w.box(cx - 32, 0, cz - 98, cx + 32, 42, cz - 78, PAL.cxWall);
    hanRoof(w, cx, cz - 88, 38, 14, 43, PAL.cxWall, PAL.cxWallL, PAL.lyChar, true);
    return;
  }

  // --- GAUNTLET ARCHWAY: 终 · 千里独行（玄黑古石孤碑拱门 + 鎏金刻槽 + 刃形冠顶）
  buildGauntletBay(c, slot);
}

/** Build a single North gateway architectural bay (forecourt + monumental gatehouse + distant backdrop). */
function buildNorthBay(c: Ctx, slot: CrossroadsSlot) {
  const w = c.w, cx = C(slot.x), cz = C(slot.gateZ);
  const bx0 = slot.x - 3.9, bx1 = slot.x + 3.9;
  const openHW = 19;

  // --- NORTH 0: 荒驿官道（折断里碑 + 木栅驿门 + 倾翻捉夫车轮 + 枯苇）
  if (slot.id === 'n0') {
    paveRect(w, bx0, slot.gateZ - 3.0, bx1, 1.0, [PAL.n1Dirt, PAL.n1DirtD, PAL.road], undefined, 9);
    for (const sx of [-1, 1]) {
      const px = cx + sx * (openHW + 6);
      w.box(px - 5, 0, cz - 5, px + 5, 7, cz + 5, PAL.n1Stone);
      w.box(px - 4, 8, cz - 4, px + 4, 40, cz + 4, PAL.n1Wood);
      w.box(px - 4, 8, cz + 4, px + 4, 40, cz + 4, PAL.n1WoodD);
    }
    w.box(cx - openHW - 12, 38, cz - 5, cx + openHW + 12, 44, cz + 5, PAL.n1WoodD);
    hanRoof(w, cx, cz, openHW + 14, 10, 45, PAL.n1Wood, PAL.n1Reed, PAL.n1WoodD);
    // Broken stone li-post & overturned wooden convict cart wheel on left
    w.box(cx - 42, 0, cz + 22, cx - 36, 13, cz + 28, PAL.n1Stone);
    w.box(cx - 41, 14, cz + 23, cx - 37, 17, cz + 27, PAL.roadL);
    w.box(cx - 32, 0, cz + 34, cx - 22, 4, cz + 42, PAL.n1WoodD);
    // Dry frontier reeds & distant watch-post tower
    for (const [rx, rz] of [[-46, 14], [-40, 38], [38, 22], [44, 34]] as const) {
      w.box(cx + rx, 0, cz + rz, cx + rx + 2, 10, cz + rz + 2, PAL.n1Reed);
    }
    w.box(cx - 20, 0, cz - 92, cx + 20, 40, cz - 74, PAL.n1WoodD);
    hanRoof(w, cx, cz - 83, 25, 13, 41, PAL.n1Wood, PAL.n1Reed, PAL.n1WoodD);
    return;
  }

  // --- NORTH 1: 毒雾药坞（苔石药坊拱门 + 碧绿毒渠 + 碧火药炉 + 杜五焦炭箭号与破袄袖界碑！）
  if (slot.id === 'n1') {
    paveRect(w, bx0, slot.gateZ - 3.0, bx1, 1.0, [PAL.n2Slate, PAL.n2SlateL, PAL.n2Moss], PAL.lyChar, 10);
    // Glowing emerald toxic channels flanking the stone causeway (crisp jade glow framed in mossy channels)
    for (const sx of [-1, 1]) {
      const fx = cx + sx * 35;
      w.box(fx - 4, -2, cz + 8, fx + 4, -2, cz + 56, PAL.n2Slate);
      w.box(fx - 2, -1, cz + 10, fx + 2, -1, cz + 54, PAL.n2Tox, 1);
      w.box(fx - 1, -1, cz + 14, fx + 1, -1, cz + 50, PAL.n2ToxL, 1);
    }
    // Mossy stone apothecary gatehouse
    for (const sx of [-1, 1]) {
      const px = cx + sx * (openHW + 7);
      w.box(px - 7, 0, cz - 6, px + 7, 42, cz + 6, PAL.n2Slate);
      w.box(px - 7, 0, cz + 5, px + 7, 14, cz + 6, PAL.n2Moss);
      // Glowing emerald alchemy brazier bowl atop side plinth
      w.box(px - 4, 43, cz - 4, px + 4, 47, cz + 4, PAL.n2Clay);
      w.box(px - 2, 48, cz - 2, px + 2, 50, cz + 2, PAL.n2ToxL, 1);
    }
    w.box(cx - openHW - 8, 38, cz - 6, cx + openHW + 8, 45, cz + 6, PAL.n2SlateL);
    hanRoof(w, cx, cz, openHW + 12, 11, 46, PAL.n2Slate, PAL.n2Moss, PAL.lyChar);
    // Iconic Du Wu story landmark on left forecourt: stone boundary post with charcoal arrow + torn cotton sleeve!
    const mx = cx - 34, mz = cz + 26;
    w.box(mx - 3, 0, mz - 3, mx + 3, 14, mz + 3, PAL.n1Stone);
    w.box(mx - 1, 8, mz + 3, mx + 1, 11, mz + 3, PAL.lyChar); // charcoal arrow mark
    w.box(mx + 3, 5, mz - 1, mx + 7, 9, mz + 2, 0x84725a); // Du Wu's snagged coarse cotton sleeve
    w.box(mx + 5, 4, mz, mx + 7, 6, mz + 2, PAL.n2Tox); // poison mud stain
    // Distant poison kiln chimney silhouette
    w.box(cx - 12, 0, cz - 96, cx + 12, 58, cz - 80, PAL.n2Slate);
    w.box(cx - 6, 59, cz - 92, cx + 6, 61, cz - 84, PAL.n2Tox, 1);
    smoke(c, [slot.x, 4.4, slot.gateZ - 6.0], { rate: 1.4, col: 0x3a6e4c });
    return;
  }

  // --- NORTH 2: 铁甲军寨（玄铁包边虎贲辕门 + 拒马鹿砦 + 百辟寒刃架 + 暗金战火）
  if (slot.id === 'n2') {
    paveRect(w, bx0, slot.gateZ - 3.0, bx1, 1.0, [PAL.n3Slab, PAL.n3SlabL, PAL.n3Iron], PAL.n3Iron, 10);
    // Twin iron-clad fortress camp gate towers (辕门)
    for (const sx of [-1, 1]) {
      const px = cx + sx * (openHW + 7);
      w.box(px - 7, 0, cz - 7, px + 7, 46, cz + 7, PAL.n3Iron);
      w.box(px - 6, 6, cz + 7, px + 6, 42, cz + 7, PAL.n3SlabL);
      // Bronze boss studs & gold trim bands
      for (const y of [12, 24, 36]) {
        w.box(px - 7, y, cz - 7, px + 7, y + 1, cz + 7, PAL.n3Gold);
      }
      // Tall Tiger-Guard black-and-gold war banner masts
      w.box(px, 47, cz, px + 1, 70, cz + 1, PAL.n3IronL);
      w.box(px + sx * 2, 52, cz, px + sx * 9, 66, cz + 1, PAL.n3Banner);
      w.box(px + sx * 3, 56, cz + 1, px + sx * 8, 62, cz + 1, PAL.n3Gold);
    }
    w.box(cx - openHW - 8, 38, cz - 6, cx + openHW + 8, 46, cz + 6, PAL.n3Iron);
    w.box(cx - openHW - 8, 42, cz + 6, cx + openHW + 8, 44, cz + 7, PAL.n3Gold);
    hanRoof(w, cx, cz, openHW + 15, 11, 47, PAL.n3Iron, PAL.n3IronL, PAL.n4ObsD);
    // Timber chevaux-de-frise (拒马) & Baipi blade rack on left forecourt
    w.box(cx - 46, 0, cz + 22, cx - 28, 7, cz + 26, PAL.n3Iron);
    for (let x = cx - 44; x <= cx - 30; x += 5) w.box(x, 8, cz + 23, x + 1, 13, cz + 25, PAL.n3Gold);
    // Bronze war-brazier bowls flanking Tiger-Guard piers + compact blazing flames
    for (const sx of [-1, 1]) {
      const bx = cx + sx * 30, bz = cz + 8;
      w.box(bx - 3, 33, bz - 2, bx + 3, 37, bz + 3, PAL.n3Iron);
      w.box(bx - 2, 38, bz - 1, bx + 2, 39, bz + 2, PAL.n3Gold, 1);
    }
    // Distant iron palisade & war drum pavilion
    w.box(cx - 38, 0, cz - 94, cx + 38, 34, cz - 82, PAL.n3Iron);
    w.box(cx - 14, 35, cz - 92, cx + 14, 52, cz - 84, PAL.n3Slab);
    c.flame([slot.x - 2.1, 2.95, slot.gateZ + 0.56], 0xf4a038, 0.19);
    c.flame([slot.x + 2.1, 2.95, slot.gateZ + 0.56], 0xf4a038, 0.19);
    return;
  }

  // --- NORTH 3: 函谷玄台（黑曜雄关双阙 + 门前汉魏玄石围棋残局坪 + 落雪高台）
  if (slot.id === 'n3') {
    // Low-contrast Han-Wei Xuan-stone Go board plaza (zero blinding checkerboard, crisp thin grid + bronze border + voxel Go stones!)
    const gx0 = C(slot.x - 3.6), gx1 = C(slot.x + 3.6), gz0 = C(slot.gateZ + 0.8), gz1 = C(1.2);
    for (let x = gx0; x <= gx1; x++) {
      for (let z = gz0; z <= gz1; z++) {
        const border = x <= gx0 + 1 || x >= gx1 - 1 || z <= gz0 + 1 || z >= gz1 - 1;
        const grid = !border && ((x - gx0) % 10 === 0 || (z - gz0) % 10 === 0);
        w.set(x, -1, z, border ? PAL.n4Bronze : grid ? PAL.n4GoLine : PAL.n4Go);
      }
    }
    // Star points (星位) & evocative black/white voxel Go joseki clusters flanking the walkable center strip
    for (const [ox, oz, white] of [
      [-40, 18, false], [-30, 18, true], [-30, 28, false], [-40, 38, true], [-20, 38, false], [-30, 48, true], [-40, 58, false],
      [30, 18, true], [40, 18, false], [30, 28, true], [20, 38, false], [40, 38, true], [30, 48, false], [40, 58, true],
    ] as const) {
      w.box(cx + ox - 2, 0, cz + oz - 2, cx + ox + 2, 1, cz + oz + 2, white ? PAL.n4White : PAL.n4Black);
    }
    // Monumental obsidian Hangu Pass twin monolith towers
    for (const sx of [-1, 1]) {
      const px = cx + sx * (openHW + 8);
      w.box(px - 8, 0, cz - 8, px + 8, 52, cz + 8, PAL.n4Obs);
      w.box(px - 8, 0, cz - 8, px + 8, 6, cz + 8, PAL.n4ObsD);
      w.box(px - 9, 26, cz - 9, px + 9, 28, cz + 9, PAL.n4Bronze);
      w.box(px - 9, 53, cz - 9, px + 9, 56, cz + 9, PAL.n4ObsL);
      w.box(px - 8, 57, cz - 8, px + 8, 58, cz + 8, PAL.cxSnow);
    }
    w.box(cx - openHW - 10, 40, cz - 7, cx + openHW + 10, 49, cz + 7, PAL.n4Obs);
    w.box(cx - openHW - 10, 44, cz + 7, cx + openHW + 10, 46, cz + 8, PAL.n4Bronze);
    hanRoof(w, cx, cz, openHW + 18, 12, 50, PAL.n4Obs, PAL.n4ObsL, PAL.n4ObsD, true);
    // Distant towering Hangu Pass citadel
    w.box(cx - 42, 0, cz - 102, cx + 42, 54, cz - 84, PAL.n4ObsD);
    w.box(cx - 42, 55, cz - 102, cx + 42, 56, cz - 84, PAL.cxSnow);
    return;
  }

  buildGauntletBay(c, slot);
}

/** Shared end-game gauntlet obsidian monolith arch (千里独行 / 北道千里). */
function buildGauntletBay(c: Ctx, slot: CrossroadsSlot) {
  const w = c.w, cx = C(slot.x), cz = C(slot.gateZ);
  const openHW = 17;
  paveRect(w, slot.x - 3.3, slot.gateZ - 2.6, slot.x + 3.3, 1.0, [PAL.gStone, PAL.gStoneL, PAL.n4ObsD], PAL.gGold, 12);
  for (const sx of [-1, 1]) {
    const px = cx + sx * (openHW + 5);
    w.box(px - 5, 0, cz - 5, px + 5, 48, cz + 5, PAL.gStone);
    w.box(px - 6, 0, cz - 6, px + 6, 6, cz + 6, PAL.gStoneL);
    // Vertical gold carved inscription strips on front faces
    w.box(px - 1, 10, cz + 5, px + 1, 42, cz + 5, PAL.gGold, 1);
    w.box(px - 6, 49, cz - 6, px + 6, 52, cz + 6, PAL.gStoneL);
  }
  w.box(cx - openHW - 8, 38, cz - 5, cx + openHW + 8, 46, cz + 5, PAL.gStone);
  w.box(cx - openHW - 6, 41, cz + 5, cx + openHW + 6, 43, cz + 6, PAL.gGold, 1);
  // Iconic solitary upright blade crest atop arch center
  w.box(cx - 1, 47, cz - 1, cx + 1, 66, cz + 1, PAL.gStoneL);
  w.box(cx - 5, 50, cz - 1, cx + 5, 52, cz + 1, PAL.gGold);
  w.box(cx, 53, cz, cx, 65, cz, PAL.gGoldL, 1);
}

// ------------------------------------------------------------------ Full Crossroads Static SceneDef builders
function* buildCrossroads(c: Ctx, route: RouteId) {
  const w = c.w;
  const L = crossroadsLayout(route);
  const x0 = L.floor.x0, x1 = L.floor.x1;

  // 1. Broad surrounding terrain bed & unified imperial highway across the center-south plaza
  const padX0 = x0 - 12, padX1 = x1 + 12, padZ0 = -20, padZ1 = 18;
  for (let x = C(padX0); x <= C(padX1); x++) {
    for (let z = C(padZ0); z <= C(padZ1); z++) {
      const h = hash(Math.floor((x + 1200) / 14), Math.floor((z + 1200) / 14), 31);
      w.set(x, -1, z, h < 0.5 ? K.earth : h < 0.8 ? K.earthD : K.earthL);
    }
  }
  yield;

  // Central paved imperial stone road (z = +0.8..+5.8) linking every gateway cleanly
  paveRect(w, x0 - 0.5, 0.8, x1 + 0.5, 5.8, [PAL.road, PAL.roadL, PAL.roadD], PAL.roadJ, 12);

  // Return-to-Hideout stone passage & lanterns
  const rz = L.returnZone;
  if (route === 'south') {
    paveRect(w, rz.x0 - 0.4, 5.4, rz.x1 + 0.4, 15.5, [K.pave, K.paveL, K.paveD], K.paveJ, 10);
    // Low stone stair piers flanking the return path (y <= 14 -> never blocks camera!)
    for (const px of [C(rz.x0 - 0.6), C(rz.x1 + 0.6)]) {
      w.box(px - 3, 0, C(5.7), px + 3, 10, C(6.6), K.stone);
      w.box(px - 4, 11, C(5.6), px + 4, 12, C(6.7), K.stoneL);
      lantern(c, px, 14, C(6.15), true);
    }
    c.light([(rz.x0 + rz.x1) * 0.5, 1.3, 6.2], 0xffc470, 1.8, 6.5);
  } else {
    // North route: East return pass back into Hideout West Gate
    paveRect(w, 16.5, rz.z0 - 0.4, 27.5, rz.z1 + 0.4, [K.pave, K.paveL, K.paveD], K.paveJ, 10);
    for (const pz of [C(rz.z0 - 0.5), C(rz.z1 + 0.5)]) {
      w.box(C(18.5), 0, pz - 3, C(19.6), 24, pz + 3, K.stone);
      w.box(C(18.4), 25, pz - 4, C(19.7), 27, pz + 4, K.stoneL);
      lantern(c, C(18.2), 21, pz, true);
    }
    w.box(C(18.6), 28, C(rz.z0 - 0.6), C(19.5), 31, C(rz.z1 + 0.6), HV.woodD);
    c.light([18.4, 1.8, (rz.z0 + rz.z1) * 0.5], 0xffc470, 2.0, 7.0);
  }
  yield;

  // 2. Build all gateway architectural bays + seamless connecting mountain walls between bays
  const sorted = [...L.slots].sort((a, b) => a.x - b.x);
  for (let i = 0; i < sorted.length; i++) {
    const slot = sorted[i];
    if (route === 'south') buildSouthBay(c, slot);
    else buildNorthBay(c, slot);
    if (i < sorted.length - 1) {
      const next = sorted[i + 1];
      const snowBridge = slot.id === 's4' || next.id === 's4' || slot.id === 'n3' || next.id === 'n3';
      const st = snowBridge ? PAL.cxWall : route === 'north' ? PAL.n4ObsL : K.stone;
      const stD = snowBridge ? PAL.lyChar : route === 'north' ? PAL.n4ObsD : K.stoneD;
      const stL = snowBridge ? PAL.cxSnow : route === 'north' ? PAL.n1Stone : K.stoneL;
      connectWall(w, slot.x + 2.55, next.x - 2.55, GATE_Z - 0.35, 34, st, stD, stL, snowBridge);
    }
    yield;
  }

  // Outer left & right cliff wings framing the plaza ends cleanly
  const leftEnd = sorted[0].x - 2.55, rightEnd = sorted[sorted.length - 1].x + 2.55;
  connectWall(w, leftEnd - 6.0, leftEnd, GATE_Z - 0.35, 36, K.stone, K.stoneD, K.stoneL);
  connectWall(w, rightEnd, rightEnd + 6.0, GATE_Z - 0.35, 36, K.stone, K.stoneD, K.stoneL);
  terrace(c, C(x0 - 10), C(x1 + 10), C(-19.5), C(-14.5), 24, K.grass, 11);

  // Low south retaining stone parapet (strictly y <= 7 so camera NEVER sees occlusion!)
  const Zs = C(6.05);
  for (let x = C(x0 - 1); x <= C(x1 + 1); x++) {
    if (route === 'south' && x >= C(rz.x0 - 0.3) && x <= C(rz.x1 + 0.3)) continue;
    w.box(x, 0, Zs, x, 4, Zs + 2, K.stoneD);
    w.set(x, 5, Zs, K.stoneL); w.set(x, 5, Zs + 1, K.stoneL); w.set(x, 5, Zs + 2, K.stoneL);
  }
  // Low roadside timber guide posts & boulders along south foreground (y <= 8)
  for (let gx = x0 + 2; gx <= x1 - 2; gx += 6.5) {
    if (route === 'south' && gx > rz.x0 - 1.4 && gx < rz.x1 + 1.4) continue;
    stoneCluster(c, C(gx), C(7.8 + (Math.abs(Math.round(gx)) % 3) * 0.9));
  }
  // Flanking bamboo groves & oaks outside the playable east/west bounds
  grove(c, x0 - 9.5, -10.0, x0 - 2.2, 6.0, 22, 41, [5.0, 7.6]);
  if (route === 'south') grove(c, x1 + 2.2, -10.0, x1 + 9.5, 6.0, 22, 42, [5.0, 7.6]);
  else {
    grove(c, x1 + 2.2, -10.0, x1 + 9.5, -1.6, 12, 43, [4.6, 7.0]);
    grove(c, x1 + 2.2, 5.2, x1 + 9.5, 11.5, 12, 44, [4.2, 6.2]);
  }
  oak(w, x0 - 4.2, -9.2, 6.0, { seed: 71, bark: 0x46382c, dark: 0x2c221a, leaf: 0x866c32, leafTop: 0xaa8a40, low: 0.42, width: 1.0, vines: 0 });
  oak(w, x1 + 4.4, -9.0, 6.0, { seed: 79, bark: 0x46382c, dark: 0x2c221a, leaf: 0x62743c, leafTop: 0x84984c, low: 0.42, width: 1.0, vines: 0 });

  // Soft guiding overhead light shafts along the central imperial road
  c.shaft(sorted[1].x, -2.0, { w: 2.2, h: 7.5, color: 0xffd2a0, a: 0.12 });
  c.shaft(sorted[sorted.length - 2].x, -2.0, { w: 2.2, h: 7.5, color: 0xb8d4ff, a: 0.12 });
  yield;
}

export function crossroadsScene(route: RouteId): SceneDef {
  const L = crossroadsLayout(route);
  const initMood = L.slots[0].mood;
  return {
    id: `crossroads_${route}`,
    name: L.name,
    group: '节点',
    kind: '户外',
    blurb: L.bannerSub,
    mood: initMood,
    pack: L.pack,
    build: c => finishBuild(buildCrossroads(c, route)),
    buildSteps: c => buildCrossroads(c, route),
  };
}

// ------------------------------------------------------------------ Dynamic 3-State Physical Gate Overlays (Locked / Active / Cleared)
function bannerPalette(slotId: string): { cloth: number; trim: number; bar: number } {
  switch (slotId) {
    case 's0': return { cloth: 0xd0a238, trim: 0x6e4a18, bar: 0x583c26 };
    case 's1': return { cloth: 0xa62820, trim: 0xe68838, bar: 0x2a2424 };
    case 's2': return { cloth: 0x3b5878, trim: 0xa6daf2, bar: 0x4a5e6e };
    case 's3': return { cloth: 0x8e2c1e, trim: 0xdca040, bar: 0x2e2e36 };
    case 's4': return { cloth: 0x262834, trim: 0xdce6f4, bar: 0x4c1a1c };
    case 'n0': return { cloth: 0x8e7246, trim: 0x4a3822, bar: 0x4c3a28 };
    case 'n1': return { cloth: 0x2a6a42, trim: 0x74ee98, bar: 0x2e4634 };
    case 'n2': return { cloth: 0x20242e, trim: 0xd4a242, bar: 0x2e323c };
    case 'n3': return { cloth: 0x1e2632, trim: 0xb0d0ea, bar: 0x242a34 };
    default:   return { cloth: 0x24202c, trim: 0xf2c85c, bar: 0x2e2a36 };
  }
}

/** Build the runtime 3-state physical overlay for one gateway (placed at world (slot.x, 0, slot.gateZ)):
 *  - 'locked': heavy voxel barricade physically blocking the gate mouth + dark unlit posts
 *  - 'active': clear mouth + blazing lantern/brazier light + tall intact faction banner on the right flank
 *  - 'cleared': clear mouth + battle-scarred CLEAVED banner stump & toppled upper banner on the right flank + calm silver glow! */
export function buildCrossroadsGateStateMesh(slot: CrossroadsSlot, state: ChapterState): THREE.Group {
  const vw = new VoxWorld(CELL);
  const pal = bannerPalette(slot.id);
  const g = new THREE.Group();
  g.position.set(slot.x, 0, slot.gateZ);

  // 1. Gate mouth barricade (locked only)
  if (state === 'locked') {
    const IRON = 0x2a2d34, IRON_L = 0x444854, SEAL = 0x9e221a;
    // Heavy crossed horizontal timber/iron beams sealing x = -18..+18
    vw.box(-18, 6, -2, 18, 10, 2, pal.bar);
    vw.box(-18, 18, -2, 18, 22, 2, pal.bar);
    // Vertical locking bars & sagged iron chains
    for (const bx of [-10, 0, 10]) vw.box(bx - 1, 0, -2, bx + 1, 28, 2, IRON);
    for (let x = -16; x <= 16; x += 2) {
      const sag = Math.round(Math.cos((x / 16) * Math.PI * 0.5) * 4);
      vw.box(x, 26 - sag, 2, x + 1, 27 - sag, 3, x % 4 === 0 ? IRON_L : IRON);
    }
    // Crimson imperial seal talisman on center crossbar
    vw.box(-3, 12, 2, 3, 17, 3, SEAL);
    vw.box(-2, 13, 3, 2, 16, 3, 0xd04032);
  } else {
    // Glowing threshold lanterns on both inner piers (bright warm/themed when active, calm silver-cool when cleared)
    const lanCol = state === 'active' ? slot.gateColor : 0x9cb4c8;
    for (const sx of [-1, 1]) {
      const lx = sx * 21;
      vw.box(lx - 1, 22, 6, lx + 1, 27, 8, lanCol, 1);
      vw.box(lx - 2, 21, 5, lx + 2, 21, 9, 0x2a282c);
      vw.box(lx - 2, 28, 5, lx + 2, 28, 9, 0x2a282c);
    }
  }

  // 2. Right-flank Faction Totem / Banner Post (x = +2.35m = +34 cells, z = +1.45m = +21 cells)
  const bx = 34, bz = 21;
  // Grounded stone plinth
  vw.box(bx - 4, 0, bz - 4, bx + 4, 3, bz + 4, K.stoneD);
  vw.box(bx - 3, 4, bz - 3, bx + 3, 5, bz + 3, K.stoneL);

  if (state === 'cleared') {
    // BATTLE-SCARRED SLAIN STATE (对标《咩咩启示录》破神像):
    // Cleanly diagonally-sheared wooden pole stump + red silk victory tie + severed top half lying toppled beside it!
    vw.box(bx - 1, 6, bz - 1, bx + 1, 13, bz + 1, 0x463424);
    vw.box(bx, 14, bz - 1, bx + 1, 15, bz + 1, 0x9c8260); // fresh pale wood slash bevel!
    vw.box(bx - 1, 10, bz - 2, bx + 2, 11, bz + 2, 0xb82424); // crimson victory ribbon tied to stump
    // Severed upper banner pole + crumpled tattered banner lying flat on the ground to the right-front
    vw.box(bx + 5, 0, bz + 4, bx + 18, 2, bz + 6, 0x3c2c1e);
    vw.box(bx + 8, 0, bz + 6, bx + 16, 1, bz + 11, pal.cloth);
    vw.box(bx + 10, 1, bz + 7, bx + 14, 1, bz + 10, pal.trim);
  } else {
    // Intact proud enemy banner standard standing tall (dimmed slightly when locked)
    const clothCol = state === 'locked' ? mixC(pal.cloth, 0x26262a, 0.55) : pal.cloth;
    const trimCol = state === 'locked' ? mixC(pal.trim, 0x26262a, 0.55) : pal.trim;
    vw.box(bx - 1, 6, bz - 1, bx + 1, 36, bz + 1, 0x3e2d20);
    vw.box(bx - 6, 33, bz, bx + 6, 35, bz + 1, 0x2e2620); // crossbar
    vw.box(bx - 5, 16, bz + 1, bx + 5, 32, bz + 1, clothCol);
    vw.box(bx - 5, 16, bz + 1, bx + 5, 18, bz + 1, trimCol);
    vw.box(bx - 2, 22, bz + 2, bx + 2, 28, bz + 2, trimCol);
  }

  for (const m of vw.build({ rim: 0.24, edge: 0.14, ground: true })) {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }

  // Dynamic point light for unlocked gates (active target glows vividly; cleared glows calmly)
  if (state !== 'locked') {
    const l = new THREE.PointLight(
      state === 'active' ? slot.gateColor : 0x9ec0d8,
      state === 'active' ? 2.6 : 1.15,
      state === 'active' ? 9.2 : 6.2,
      1.6,
    );
    l.position.set(0, 2.2, 1.4);
    g.add(l);
  }

  return g;
}

// ------------------------------------------------------------------ Real-Time Dynamic Atmosphere & Soundscape Controller
function blendColors(slots: CrossroadsSlot[], weights: number[], pick: (m: Mood) => number): number {
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < slots.length; i++) {
    const w = weights[i];
    if (w <= 0.0001) continue;
    const c = pick(slots[i].mood);
    r += ((c >> 16) & 255) * w;
    g += ((c >> 8) & 255) * w;
    b += (c & 255) * w;
  }
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

function blendNum(slots: CrossroadsSlot[], weights: number[], pick: (m: Mood) => number): number {
  let s = 0;
  for (let i = 0; i < slots.length; i++) s += pick(slots[i].mood) * weights[i];
  return s;
}

function blendVec3(slots: CrossroadsSlot[], weights: number[], pick: (m: Mood) => [number, number, number]): [number, number, number] {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < slots.length; i++) {
    const w = weights[i];
    if (w <= 0.0001) continue;
    const v = pick(slots[i].mood);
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

export class CrossroadsAtmosphere {
  private layout: CrossroadsLayout;
  private curMood: Mood;
  private defaultSlotIdx: number;
  private dominantId: string;
  private lastWeatherSound: 'none' | 'rain' | 'storm' = 'none';
  private motifT = 1.6;
  private lastZoneId = '';
  private weights: number[];

  constructor(route: RouteId, defaultSlotIdx: number) {
    this.layout = crossroadsLayout(route);
    this.defaultSlotIdx = Math.max(0, Math.min(this.layout.slots.length - 1, defaultSlotIdx));
    const init = this.layout.slots[this.defaultSlotIdx];
    this.curMood = { ...init.mood, earth: [...init.mood.earth], skyDisc: init.mood.skyDisc ? [...init.mood.skyDisc] : undefined, skyDiscCol: init.mood.skyDiscCol ? [...init.mood.skyDiscCol] : undefined };
    this.dominantId = init.id;
    this.weights = this.layout.slots.map((_, i) => (i === this.defaultSlotIdx ? 1 : 0));
    applyMood(this.curMood);
    GRADE.exposure = this.curMood.exposure ?? 1.22;
    GRADE.bloomThreshold = this.curMood.bloomT ?? 1.18;
  }

  /** Current dominant gateway slot (used for HUD hints / diagnostics). */
  dominantSlot(): CrossroadsSlot {
    return this.layout.slots.find(s => s.id === this.dominantId) ?? this.layout.slots[this.defaultSlotIdx];
  }

  /** Smoothly interpolate sky, fog, lighting, mist, particles, and spatialized climate cues from hero position. */
  update(heroX: number, heroZ: number, dt: number, unlockedIds: ReadonlySet<string>, instant = false) {
    const slots = this.layout.slots;
    // Distance weights: Gaussian falloff along X (sigma ~4.6m) boosted when stepping north toward the forecourts (z < 2.2)
    const northBias = Math.max(0, Math.min(1, (4.2 - heroZ) / 6.0));
    let sum = 0;
    let bestW = -1;
    let bestIdx = this.defaultSlotIdx;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      const dx = heroX - s.x;
      const dz = Math.max(0, heroZ - (s.gateZ + 2.4));
      const d2 = dx * dx + dz * dz * 0.45;
      let w = Math.exp(-d2 / (4.6 * 4.6));
      // When standing back on the south imperial highway, gently lean toward the active main-target chapter
      if (i === this.defaultSlotIdx) w += (1 - northBias) * 0.55;
      // Locked gateways still whisper their theme when standing right before them, slightly subdued
      if (!unlockedIds.has(s.id)) w *= 0.65;
      this.weights[i] = w;
      sum += w;
      if (w > bestW) { bestW = w; bestIdx = i; }
    }
    if (sum > 1e-6) {
      for (let i = 0; i < slots.length; i++) this.weights[i] /= sum;
    } else {
      for (let i = 0; i < slots.length; i++) this.weights[i] = i === this.defaultSlotIdx ? 1 : 0;
    }

    const tgt: Mood = {
      sky: true,
      bg: blendColors(slots, this.weights, m => m.bg),
      fog: blendColors(slots, this.weights, m => m.fog),
      fogD: blendNum(slots, this.weights, m => m.fogD),
      hemiSky: blendColors(slots, this.weights, m => m.hemiSky),
      hemiGround: blendColors(slots, this.weights, m => m.hemiGround),
      hemiI: blendNum(slots, this.weights, m => m.hemiI),
      moon: blendColors(slots, this.weights, m => m.moon),
      moonI: blendNum(slots, this.weights, m => m.moonI),
      key: blendColors(slots, this.weights, m => m.key),
      keyI: blendNum(slots, this.weights, m => m.keyI),
      earth: slots[bestIdx].mood.earth,
      mist: blendColors(slots, this.weights, m => m.mist ?? 0x5a5c8c),
      mistA: blendNum(slots, this.weights, m => m.mistA ?? 0.08),
      skyTop: blendColors(slots, this.weights, m => m.skyTop ?? 0x0a0a1e),
      skyMid: blendColors(slots, this.weights, m => m.skyMid ?? 0x26204a),
      skyHor: blendColors(slots, this.weights, m => m.skyHor ?? 0x5a4a78),
      skyDisc: blendVec3(slots, this.weights, m => m.skyDisc ?? [-0.25, 0.42, -1]),
      skyDiscCol: blendVec3(slots, this.weights, m => m.skyDiscCol ?? [1, 1, 1]),
      moonPos: SHARED_MOON_POS,
      exposure: blendNum(slots, this.weights, m => m.exposure ?? 1.22),
      bloomT: blendNum(slots, this.weights, m => m.bloomT ?? 1.18),
    };

    const k = instant ? 1 : Math.min(1, 1 - Math.exp(-dt * 2.9));
    lerpMoodInPlace(this.curMood, tgt, k);
    applyMood(this.curMood);
    GRADE.exposure = this.curMood.exposure ?? 1.22;
    GRADE.bloomThreshold = this.curMood.bloomT ?? 1.18;

    const dom = slots[bestIdx];
    this.dominantId = dom.id;

    // Emit localized forecourt micro-climate particles for every nearby unlocked bay (visible even from across the plaza!)
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (!unlockedIds.has(s.id)) continue;
      if (Math.abs(s.x - heroX) > 20) continue;
      if (s.localParticles.length) ambientTick(s.localParticles, dt);
    }
    // Emit wide screen climate particles weighted by proximity to the dominant gateway
    const domScale = Math.max(0.25, Math.min(1, this.weights[bestIdx] * 1.35));
    if (dom.screenParticles.length && unlockedIds.has(dom.id)) {
      ambientTick(dom.screenParticles.map(p => ({ ...p, rate: p.rate * domScale })), dt);
    }

    // Weather sound & blind-blade spatial audio motif when stepping into a gateway zone
    const wantWeather = unlockedIds.has(dom.id) && this.weights[bestIdx] > 0.48 ? dom.weatherSound : 'none';
    if (wantWeather !== this.lastWeatherSound) {
      this.lastWeatherSound = wantWeather;
      audio.setWeatherSound(wantWeather);
    }
    if (dom.id !== this.lastZoneId && this.weights[bestIdx] > 0.56) {
      this.lastZoneId = dom.id;
      this.motifT = 0.55;
    }
    this.motifT -= dt;
    if (this.motifT <= 0 && this.weights[bestIdx] > 0.52) {
      const m = dom.soundMotif;
      cue(m.cue, m.vol * (unlockedIds.has(dom.id) ? 1 : 0.45));
      this.motifT = m.minGap + Math.random() * (m.maxGap - m.minGap);
    }
  }

  dispose() {
    if (this.lastWeatherSound !== 'none') {
      this.lastWeatherSound = 'none';
      audio.setWeatherSound('none');
    }
  }
}
