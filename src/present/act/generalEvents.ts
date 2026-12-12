// 三国四大名将奇遇试炼系统（act-132，11-21 用户拍板「守 × 斗 × 猎 × 谋」+ Breeze TTS 2 全语音）：
//   参考《燕云十六声》奇遇多样化设计，四位名将立场各异、玩法完全不同，每关专精训练《不见刀》一项核心操作：
//     0 · 第一关 赵云「断后护民」（并肩友军 · 阵地守卫）：护 3 名受伤乡民顶住 3 拍扑犬/冷箭/刀手，练走位拉扯、弹箭救场、穿风截杀
//     1 · 第二关 吕布「三合试锋」（敌对切磋 · 1v1 卸势决斗）：纯单挑 gen_lubu，平砍刮不动重甲，靠藏锋破势/完美闪避/拼刀赢 3 次认可（打输不死）
//     2 · 第三关 夏侯惇「雾巷听弦」（亦敌亦友 · 雾巷反猎）：弹箭反毁 4 架连弩 + 听青白声纹锁雾中真身、飞镖钉针接「追影」破隐 3 次
//     3 · 第四关 陆逊「借风引火」（智谋合作 · 机关破盾）：破除守闸/守桩重盾兵，关西闸 + 断东绳落油桥，劈爆引火油坛连环焚舰
//   全部采用纯 3D 体素模型与横平竖直方形声纹，零软锁、支持键盘/手柄/触屏全输入。
import * as THREE from 'three';
import { VoxWorld } from '../look/voxkit';
import { CELL } from '../bestiary/kit';
import { V3 } from '../engine/world';
import { BattleActor } from '../bestiary/battle';
import { ROSTER } from '../bestiary/models';
import { fxRing, fxSparks, fxSmoke, fxEmbers, fxFlare } from '../fx/fx';
import { addBlock } from '../fx/blocks';
import { shake, hitstop, after } from '../engine/clock';
import { cue } from '../../audio/cues';
import { sayEventVoice } from '../../audio/voice';
import { trimShadows, type Foe } from './enemy';
import { AllyGeneral } from './foes/generals_ai';
import { PLAY } from '../scenes/props';
import type { Solid } from './solids';
import type { Strike } from './puzzles';
import type { KeepsakeId } from './keepsakes';
import './foes/generals_models';
import './foes/generals_pose';

export type GeneralBlessingId = 'zhaoyun' | 'lubu' | 'xiahoudun' | 'luxun';

export interface GeneralEventMeta {
  region: number;
  id: GeneralBlessingId;
  keepsake: KeepsakeId;
  name: string;
  eventTitle: string;
  boardTitle: string;
  objective: string;
  blessingName: string;
  blessingDesc: string;
  intro: Array<{ who: string; text: string }>;
  outro: Array<{ who: string; text: string }>;
}

export const GENERAL_EVENTS: GeneralEventMeta[] = [
  {
    region: 0,
    id: 'zhaoyun',
    keepsake: 'zhaoyun',
    name: '常山 · 赵云',
    eventTitle: '死守村口',
    boardTitle: '赵云奇遇',
    objective: '与赵云卡住村口隘口，拦截远处涌来的黄巾贼兵，掩护 4 名乡民全部撤离',
    blessingName: '常山枪意',
    blessingDesc: '本局穿风斩与凌空招式伤害 +35%，回气加快',
    intro: [
      { who: 'zhaoyun', text: '来得正好！村里老小还没撤完，帮我把这道口子死死掐住！' },
      { who: 'zhaoyun', text: '外头贼兵正往这儿涌——漏进一个，后头就全完了！' },
    ],
    outro: [
      { who: 'zhaoyun', text: '都撤出去了……方才若非你顶在口上，我一人绝护不住这许多性命。' },
      { who: 'zhaoyun', text: '这枚银穗你收着，往后路上保重。常山赵云，记你这一刀。' },
    ],
  },
  {
    region: 1,
    id: 'lubu',
    keepsake: 'lubu',
    name: '温侯 · 吕布',
    eventTitle: '三合试锋',
    boardTitle: '吕布奇遇',
    objective: '1v1 单挑吕布：以藏锋破势、完美闪避或拼刀赢得 3 次试锋认可（平砍难破重甲）',
    blessingName: '无双破势',
    blessingDesc: '本局全招削减架势 +45%，破甲追伤 +25%',
    intro: [
      { who: 'lubu', text: '哼，一个蒙眼盲女，也敢提刀闯本侯的地界？' },
      { who: 'lubu', text: '少废话！接住我三合戟势不退，本侯便认你这把刀！' },
    ],
    outro: [
      { who: 'lubu', text: '哈哈哈哈！好俊的卸势破招！本侯认你这把盲刀了！' },
      { who: 'lubu', text: '这缕赤兔红鬃拿去，再去铸钱场把阎虎那蠢物宰了！' },
    ],
  },
  {
    region: 2,
    id: 'xiahoudun',
    keepsake: 'xiahoudun',
    name: '独眼猛将 · 夏侯惇',
    eventTitle: '雾巷听弦',
    boardTitle: '夏侯惇奇遇',
    objective: '弹箭反毁高台连弩，循青白声纹甩镖钉住雾中真身、按斩「追影」破隐 3 次',
    blessingName: '啖睛孤刃',
    blessingDesc: '本局弹箭与破势反击伤害翻倍，受击后下刀必暴回血',
    intro: [
      { who: 'xiahoudun', text: '雾巷连弩暗伏，曹某左目新伤，偏要试你一试！' },
      { who: 'xiahoudun', text: '我藏身雾影之中——听声甩镖追影破我三回，便算你赢！' },
      { who: 'jiangjin', text: '暗处，归我。' },
    ],
    outro: [
      { who: 'xiahoudun', text: '好俊的听弦追影……你我同在暗处挥刀，曹某服你了。' },
      { who: 'xiahoudun', text: '这幅玄铁眼带留给你，白门楼的账你自己去算！' },
    ],
  },
  {
    region: 3,
    id: 'luxun',
    keepsake: 'luxun',
    name: '江东 · 陆逊',
    eventTitle: '借风引火',
    boardTitle: '陆逊奇遇',
    objective: '破盾关西侧水闸、断东侧绳桩落桥，劈爆引火油坛连环焚舰',
    blessingName: '连营火势',
    blessingDesc: '本局击杀敌人触发体素火爆，火油与撞墙伤害翻倍',
    intro: [
      { who: 'luxun', text: '江东陆逊。水闸与油桥皆有重盾曹兵把守，正面硬拼只会吃亏。' },
      { who: 'luxun', text: '姑娘善借地势——破盾关闸、断绳落桥，再劈爆引火油坛连环焚舰！' },
    ],
    outro: [
      { who: 'luxun', text: '火借江风、连营成势！好利落的身手，陆某佩服！' },
      { who: 'luxun', text: '这枚江东火折赠予姑娘，周默困在楼船已走不脱了。' },
    ],
  },
];

export interface EventBolt {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  turretIdx: number;
  reflected: boolean;
  mesh: THREE.Group;
  life: number;
}

export interface EventOutcome {
  won: boolean;
  bonusCoins?: number;
  customOutro?: Array<{ who: string; text: string }>;
}

export interface EventHost {
  heroPos: () => THREE.Vector3;
  hurtHero: (dmg: number, from: THREE.Vector3) => void;
  bark: (at: () => THREE.Vector3, text: string) => void;
  banner: (title: string, sub: string, dur?: number, col?: string) => void;
  pop: (text: string, at: THREE.Vector3, col?: string, accent?: string) => void;
  spawnFoe: (kind: string, x: number, z: number, elite?: boolean) => Foe;
  /** Spawn a raider outside the stage perimeter sprinting in along an approach road (never pops out of thin air) */
  spawnApproachFoe: (kind: string, fromX: number, fromZ: number, toX: number, toZ: number, elite?: boolean) => Foe;
  addSolid: (x: number, z: number, hx: number, hz: number) => Solid;
  removeSolid: (s: Solid) => void;
  foes: () => Foe[];
  hitFoe: (f: Foe, dmg: number, from: THREE.Vector3, col: number) => void;
  clamp: (p: THREE.Vector3, r: number) => void;
  addOilJar: (x: number, z: number) => void;
  grantChaseMove: (on: boolean) => void;
  onSolved: (meta: GeneralEventMeta, outcome: EventOutcome) => void;
}

// Square axis-aligned soundwave geometry (横平竖直 3D voxel aesthetic)
const SQ_RING_GEO = (() => {
  const g = new THREE.BufferGeometry(), o = 1, i = 0.84;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    -o, 0, -o, o, 0, -o, o, 0, o, -o, 0, o,
    -i, 0, -i, i, 0, -i, i, 0, i, -i, 0, i,
  ]), 3));
  g.setIndex([0, 5, 1, 0, 4, 5, 1, 6, 2, 1, 5, 6, 2, 7, 3, 2, 6, 7, 3, 4, 0, 3, 7, 4]);
  return g;
})();

function makeVoxGroup(draw: (w: VoxWorld) => void): THREE.Group {
  const w = new VoxWorld(CELL);
  draw(w);
  const g = new THREE.Group();
  for (const m of w.build({ rim: 0.25, edge: 0.14, ground: false })) {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

function makeSqRing(col: number, x: number, z: number, scale = 1.1): THREE.Mesh {
  const m = new THREE.Mesh(
    SQ_RING_GEO,
    new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }),
  );
  m.position.set(x, 0.06, z);
  m.scale.set(scale, 1, scale);
  return m;
}

function segDist2(ax: number, az: number, bx: number, bz: number, px: number, pz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  if (l2 < 1e-6) return (px - ax) ** 2 + (pz - az) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
  const cx = ax + dx * t, cz = az + dz * t;
  return (px - cx) ** 2 + (pz - cz) ** 2;
}

function strikeHits(s: Strike, x: number, z: number, radius: number): boolean {
  if (s.k === 'seg') return segDist2(s.ax, s.az, s.bx, s.bz, x, z) <= (s.r + radius) ** 2;
  if (s.k === 'circle') return (x - s.x) ** 2 + (z - s.z) ** 2 <= (s.r + radius) ** 2;
  const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz);
  if (d > s.range + radius) return false;
  if (d < radius + 0.5) return true;
  let ang = Math.atan2(dx, dz) - s.yaw;
  while (ang > Math.PI) ang -= Math.PI * 2;
  while (ang < -Math.PI) ang += Math.PI * 2;
  return Math.abs(ang) <= s.half + 0.28;
}

function burstVoxels(pos: THREE.Vector3, colA: number, colB: number, count = 14) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const spd = 2.0 + Math.random() * 3.4;
    addBlock(pos.clone().add(V3((Math.random() - 0.5) * 0.5, 0.5 + Math.random() * 0.7, (Math.random() - 0.5) * 0.5)), {
      size: 0.09 + Math.random() * 0.07,
      v: V3(Math.cos(a) * spd, 2.2 + Math.random() * 2.4, Math.sin(a) * spd),
      col: i % 2 ? colA : colB, bright: 1.4, life: 0.42 + Math.random() * 0.22, shrink: 0.5, drag: 1.5, grav: 7.5,
    });
  }
}

// ------------------------------------------------------------------ 3D Voxel Models for Event Set-Pieces

/** 胯下分两足，包袱的惯性落后于胸口。步相由本帧实际位移推动，不改变疏散路线。 */
function buildVillagerModel(variant: number) {
  const mesh = new THREE.Group();
  const coat = [0x6b5a46, 0x526470, 0x745848, 0x5c6852][variant];
  const cloth = 0xdcd2be, skin = 0xe2b898;
  const torso = makeVoxGroup(w => {
    w.box(-3, 0, -2, 3, 6, 2, coat);
    w.box(-3, 1, -2, 3, 1, 2, 0x44332b);
    for (const s of [-1, 1]) {
      w.box(2*s, 4, 2, 2*s, 6, 2, cloth);
      w.box(4*s, 2, -1, 4*s, 5, 2, coat);
      w.box(Math.min(2*s,4*s), 3, 3, Math.max(2*s,4*s), 4, 3, coat);
      w.box(2*s, 4, 3, 2*s, 5, 3, skin);
    }
  });
  const head = makeVoxGroup(w => {
    w.box(-2, 0, -2, 2, 3, 2, skin);
    w.box(-2, 1, -2, 2, 3, -1, 0x39312c);
    for (const s of [-1, 1]) w.box(s, 2, 2, s, 2, 2, 0x372723);
    if (variant === 1) {
      w.box(-4, 4, -4, 4, 4, 4, 0xc8a45e);
      w.box(-2, 5, -2, 2, 5, 2, 0xd8b66e);
    } else w.box(-2, 4, -2, 2, 4, 2, variant === 0 ? 0x484440 : variant === 2 ? 0x64483a : 0x847e74);
  });
  const pack = makeVoxGroup(w => {
    w.box(-2, -4, -2, 2, 0, -1, variant % 2 === 0 ? 0x9c8664 : 0x7a6a54);
    w.box(-2, -2, -2, 2, -2, -1, cloth);
    w.box(0, -4, -2, 0, 0, -1, cloth);
  });
  const legs = [-1, 1].map(s => {
    const leg = makeVoxGroup(w => {
      w.box(-1, -5, -1, 0, -1, 1, 0x3b322a);
      w.box(-1, -5, -1, 0, -5, 2, 0x251f1d);
    });
    leg.position.x = (s * 1.5 + 0.5) * CELL;
    return leg;
  });
  mesh.add(torso, ...legs);
  torso.add(head, pack);
  head.position.y = 7 * CELL;
  pack.position.set(0, 5 * CELL, -2 * CELL);
  let phase = variant * 1.7, pace = 0, fear = 0;
  function pose(dt: number, t: number, moved: number, danger: boolean, hurt: number) {
    phase += moved * Math.PI * 2 / (1.14 + 0.055 * variant);
    pace += ((moved > 0 ? 1 : 0) - pace) * (1 - Math.exp(-dt * 14));
    fear += (Number(danger) - fear) * (1 - Math.exp(-dt * 9));
    const step = Math.sin(phase) * pace, br = Math.sin(3.4 * t + variant * 2.1);
    const recoil = Math.min(1, Math.max(0, (hurt - 0.78) / 0.42));
    const trem = fear * Math.sin(23 * t + variant);
    const look = Math.max(0, Math.sin(t * 1.45 + variant * 2.5)) ** 5 * (variant % 2 ? -1 : 1);
    torso.position.y = 5 * CELL - 0.056 * step * step;
    torso.rotation.set(0.08 + 0.24*pace + 0.21*fear + 0.03*br, -0.1*step, 0.04*trem + 0.09*recoil);
    head.rotation.set(-0.08 - 0.18*pace + 0.2*recoil, look * (0.44 + 0.3*pace) + 0.06*trem, -0.045*step);
    pack.rotation.x = 0.05 + pace * (0.08 + 0.08*Math.cos(2*phase - 0.8));
    pack.position.y = 5 * CELL + 0.024 * pace * Math.sin(2*phase - 0.65);
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? 1 : -1;
      const advance = side * step;
      const lift = pace * Math.max(0, side * Math.cos(phase)) ** 2;
      const leg = legs[i];
      leg.rotation.x = -0.64 * advance;
      leg.position.y = CELL * (5 * Math.cos(leg.rotation.x) + (advance > 0 ? 1 : 3) * Math.abs(Math.sin(leg.rotation.x))) + 0.08 * lift;
    }
  }
  pose(0, 0, 0, false, 0);
  return { mesh, pose };
}

/** Pure 3D voxel village chokepoint palisade + sandbags + cheval-de-frise spikes (grounded at y = 0) */
function buildBarricadeSegment(widthM: number): THREE.Group {
  return makeVoxGroup(w => {
    const WD = 0x462e1e, WM = 0x64442c, WL = 0x825c3c;
    const BAG = 0x9a8868, BAG_D = 0x76664c;
    const ST = 0x6e6a62;
    const hw = Math.max(8, Math.round((widthM * 0.5) / CELL));
    // Solid timber & earth curb footing
    w.box(-hw, 0, -3, hw, 2, 3, ST);
    // Palisade upright log posts spaced every 4 cells
    for (let x = -hw + 1; x <= hw - 1; x += 4) {
      const top = 15 + ((Math.abs(x) * 3) % 3);
      w.box(x - 1, 2, -2, x, top, 1, (Math.abs(x) % 8 === 0) ? WD : WM);
      w.box(x - 1, top, -1, x, top, 0, WL);
    }
    // Dual horizontal lashed cross-beams binding the barricade
    w.box(-hw, 5, -3, hw, 6, 2, WD);
    w.box(-hw, 11, -3, hw, 12, 2, WL);
    // Stacked sandbags & crates bracing the front face
    for (let x = -hw + 3; x <= hw - 4; x += 9) {
      w.box(x - 2, 0, 2, x + 2, 3, 5, BAG_D);
      w.box(x - 1, 4, 2, x + 1, 5, 4, BAG);
      // Protruding cheval-de-frise defense stake
      w.box(x, 6, 2, x, 7, 5, WD);
      w.box(x, 7, 5, x, 8, 6, WL);
    }
  });
}

/** Tall village gate timber pillar + blazing brazier framing the 4.6m chokepoint gap */
function buildGatePostModel(): THREE.Group {
  return makeVoxGroup(w => {
    w.box(-4, 0, -4, 4, 3, 4, 0x5c5852);
    w.box(-3, 4, -3, 3, 5, 3, 0x78746c);
    w.box(-2, 6, -2, 2, 24, 2, 0x483020);
    w.box(-3, 18, -3, 3, 20, 3, 0x6a4830);
    // Iron brazier basket + glowing flames
    w.box(-4, 25, -4, 4, 27, 4, 0x343238);
    w.box(-3, 28, -3, 3, 29, 3, 0xd87a24);
    w.box(-2, 30, -2, 2, 32, 2, 0xffa030);
    w.box(-1, 33, -1, 1, 33, 1, 0xffe880);
  });
}

/** Laden refugee handcart parked inside the village refuge */
function buildEvacCartModel(): THREE.Group {
  return makeVoxGroup(w => {
    const WD = 0x483020, WM = 0x6c4c32, WL = 0x8c6844;
    // Wooden wheels
    w.box(-10, 0, -4, -9, 6, 4, WD);
    w.box(9, 0, -4, 10, 6, 4, WD);
    w.box(-10, 2, -2, -9, 4, 2, WL);
    w.box(9, 2, -2, 10, 4, 2, WL);
    // Cart bed & side rails
    w.box(-8, 3, -7, 8, 5, 7, WM);
    w.box(-8, 6, -7, -7, 10, 7, WD);
    w.box(7, 6, -7, 8, 10, 7, WD);
    w.box(-8, 6, -7, 8, 10, -6, WD);
    // Pulling shafts
    w.box(-6, 4, 8, -5, 5, 16, WL);
    w.box(5, 4, 8, 6, 5, 16, WL);
    // Piled sacks & villager bundles
    w.box(-6, 6, -5, 0, 12, 4, 0x9c8864);
    w.box(1, 6, -4, 6, 11, 3, 0x7e6a50);
    w.box(-3, 12, -3, 3, 14, 1, 0x5c6878);
  });
}

function buildRefugeWellModel(): THREE.Group {
  return makeVoxGroup(w => {
    const ST = 0x7a766e, STL = 0x98938a, STD = 0x58544e, WD = 0x4a301e;
    // Village stone well inside the safe perimeter
    w.box(-9, 0, -9, 9, 8, 9, STD);
    w.box(-9, 9, -9, 9, 9, 9, STL);
    w.box(-7, 10, -7, 7, 10, 7, ST);
    w.box(-5, 10, -5, 5, 10, 5, 0x1e2228);
    for (const x of [-7, 6]) w.box(x, 10, -1, x + 1, 22, 0, WD);
    w.box(-9, 23, -3, 9, 24, 2, 0x3a3e46);
  });
}

function buildBrazierPostModel(): THREE.Group {
  return makeVoxGroup(w => {
    w.box(-3, 0, -3, 3, 3, 3, 0x56524e);
    w.box(-2, 4, -2, 2, 14, 2, 0x782820);
    w.box(-4, 15, -4, 4, 17, 4, 0x383438);
    w.box(-3, 18, -3, 3, 19, 3, 0xd09234);
    w.box(-2, 20, -2, 2, 22, 2, 0xff7828);
    w.box(-1, 23, -1, 1, 24, 1, 0xffe478);
  });
}

function buildCrossbowTurretModel(): THREE.Group {
  return makeVoxGroup(w => {
    w.box(-5, 0, -5, 5, 3, 5, 0x5a5652);
    w.box(-4, 4, -4, 4, 15, 4, 0x4a3220);
    w.box(-5, 16, -5, 5, 17, 5, 0x6c4c30);
    w.box(-2, 18, -5, 2, 20, 6, 0x3a2618);
    w.box(-7, 19, 3, 7, 20, 4, 0x7c5838);
    w.box(-1, 21, 0, 1, 21, 6, 0xd8dce4);
    w.box(-2, 18, 5, 2, 20, 6, 0xc89238);
  });
}

function buildFogDecoyModel(): THREE.Group {
  return makeVoxGroup(w => {
    // Dark smoky cloaked warrior silhouette matching Xiahou Dun's stature
    w.box(-4, 0, -3, 4, 7, 3, 0x261e30);
    w.box(-5, 8, -3, 5, 18, 3, 0x342640);
    w.box(-6, 15, -2, 6, 19, 2, 0x463052);
    w.box(-3, 20, -3, 3, 25, 3, 0x2a2034);
    w.box(-3, 22, 3, 3, 23, 3, 0x9c48b8);
    // Smoky blade
    w.box(5, 12, 1, 6, 14, 12, 0x583c6a);
  });
}

function buildBoltModel(): THREE.Group {
  return makeVoxGroup(w => {
    w.box(-1, -1, -5, 0, 0, 5, 0xffe880);
    w.box(-1, -1, 5, 0, 0, 7, 0xff4838);
  });
}

function buildSluiceModel(closed: boolean): THREE.Group {
  return makeVoxGroup(w => {
    w.box(-6, 0, -5, 6, 4, 5, 0x585c62);
    w.box(-5, 5, -2, -3, 18, 2, 0x463020);
    w.box(3, 5, -2, 5, 18, 2, 0x463020);
    w.box(-6, 17, -2, 6, 19, 2, 0x66462c);
    const gy = closed ? 4 : 11;
    w.box(-3, gy, -1, 3, gy + 7, 1, 0x3c4452);
    w.box(-2, 19, -2, 2, 21, 2, closed ? 0x62e898 : 0x58c4f8);
  });
}

function buildWaterStreamModel(): THREE.Group {
  return makeVoxGroup(w => {
    w.box(-18, 0, -6, 18, 2, 6, 0x3684c8);
    w.box(-18, 3, -5, 18, 3, 5, 0x68bcf8);
  });
}

function buildRopePostModel(cut: boolean): THREE.Group {
  return makeVoxGroup(w => {
    w.box(-3, 0, -3, 3, 15, 3, 0x523622);
    if (!cut) {
      w.box(-4, 10, -4, 4, 13, 4, 0xd8b262);
      w.box(-1, 14, -4, 1, 24, -2, 0xd8b262);
    } else {
      w.box(-4, 10, -4, 4, 11, 4, 0x866838);
    }
  });
}

function buildPowderKegModel(starter: boolean): THREE.Group {
  return makeVoxGroup(w => {
    const body = starter ? 0xd23828 : 0xa62c22;
    w.box(-4, 0, -4, 4, 10, 4, body);
    w.box(-4, 4, -4, 4, 5, 4, 0xe8b842);
    w.box(-3, 11, -3, 3, 12, 3, starter ? 0xffd054 : 0xd8a238);
  });
}

function buildWarshipProwModel(): THREE.Group {
  return makeVoxGroup(w => {
    w.box(-16, 0, -8, 16, 10, 8, 0x483020);
    w.box(-14, 11, -6, 14, 13, 6, 0x64442c);
    w.box(-2, 14, -2, 2, 34, 2, 0x3e281a);
    w.box(-10, 20, -1, 10, 30, 0, 0x9c2420);
    w.box(-8, 22, 0, 8, 28, 1, 0xb83028);
  });
}

// ------------------------------------------------------------------ Event Runner

const FOG_SPOTS: Array<[number, number]> = [
  [-4.2, -2.0], [4.2, -2.0], [0, -4.4],
  [-3.8, 2.0], [3.8, 2.0], [0, 2.4],
];

// Act 0 · 赵云「死守村口」 chokepoint geometry & continuous far-edge raider schedule
const ZHAO_BARRICADE_Z = -3.8;
const ZHAO_GAP_HALF = 2.3;
const ZHAO_SAFE_Z = -11.2;

interface ZhaoSpawnBeat {
  at: number;
  lane: 'south' | 'southL' | 'southR' | 'west' | 'east';
  kind: string;
  elite?: boolean;
  bark?: [string, string];
  horn?: boolean;
}

const ZHAO_SCHEDULE: ZhaoSpawnBeat[] = [
  // Vanguard charging up the south road right after dialogue ends
  { at: 0.25, lane: 'south', kind: 'hj_peasant', horn: true },
  { at: 0.65, lane: 'southL', kind: 'hj_hound' },
  { at: 1.15, lane: 'southR', kind: 'hj_peasant' },
  // Second pressure surge from flanks + south
  { at: 3.8, lane: 'west', kind: 'hj_blade', bark: ['外头又压上来了，别放进缺口！', 'ev1_bark_rush'] },
  { at: 4.3, lane: 'southR', kind: 'hj_hound' },
  { at: 5.1, lane: 'east', kind: 'hj_peasant' },
  // Distant archers arrive on the south ridge while foot raiders rush the gap
  { at: 7.6, lane: 'southL', kind: 'hj_archer', bark: ['远坡有弓手，留神冷箭！', 'ev1_bark_arrow'] },
  { at: 8.1, lane: 'southR', kind: 'hj_archer' },
  { at: 8.6, lane: 'south', kind: 'hj_blade' },
  { at: 9.2, lane: 'west', kind: 'hj_peasant' },
  // Mid-assault pincer push
  { at: 12.0, lane: 'east', kind: 'hj_blade' },
  { at: 12.5, lane: 'southL', kind: 'hj_hound' },
  { at: 13.1, lane: 'south', kind: 'hj_peasant' },
  // Heavy breach attempt (brute + raiders)
  { at: 15.8, lane: 'south', kind: 'hj_brute', horn: true },
  { at: 16.4, lane: 'west', kind: 'hj_hound' },
  { at: 17.0, lane: 'east', kind: 'hj_peasant' },
  // Final desperate surge as the last two villagers dash to safety
  { at: 19.6, lane: 'south', kind: 'hj_blade', elite: true, bark: ['最后几人快撤完了，顶住！', 'ev1_bark_final'] },
  { at: 20.1, lane: 'southL', kind: 'hj_hound' },
  { at: 20.6, lane: 'southR', kind: 'hj_blade' },
];

export class GeneralEventRunner {
  readonly meta: GeneralEventMeta;
  readonly root = new THREE.Group();
  readonly actor: BattleActor;
  private host: EventHost;
  private active = false;
  private solved = false;
  private t = 0;

  // Shared pulse rings
  private rings: Array<{ m: THREE.Mesh; base: number; speed: number; phase: number; on: boolean }> = [];

  // Act 0 · 赵云「死守村口」 (Chokepoint Defense + Continuous Far-Edge Raider Assault + Villager Evacuation)
  private zhaoAlly: AllyGeneral | null = null;
  private zhaoSolids: Solid[] = [];
  private gapRing: THREE.Mesh | null = null;
  private villagers: Array<{
    x: number; z: number; hp: number; maxHp: number;
    state: 'wait' | 'flee' | 'safe' | 'hurt_out';
    evacAt: number; mesh: THREE.Group; bar: THREE.Mesh; hurtCd: number; cryCd: number;
    pose: ReturnType<typeof buildVillagerModel>['pose'];
  }> = [];
  private defElapsed = 0;
  private defSpawnIdx = 0;
  private defFoes: Foe[] = [];
  private raiderAggro = new WeakMap<Foe, number>();
  private breachBarkCd = 0;
  private evacuatedCount = 0;

  // Act 1 · 吕布「三合试锋」 (1v1 Parry/Dodge Duel)
  private lubuFoe: Foe | null = null;
  private duelScore = 0;
  private duelArmorHits = 0;
  private duelArmorWarned = false;
  private duelScoreCd = 0;

  // Act 2 · 夏侯惇「雾巷听弦」 (Fog Dart-Chase + Crossbow Deflect)
  private turrets: Array<{ x: number; z: number; alive: boolean; cd: number; mesh: THREE.Group; ring: THREE.Mesh }> = [];
  private bolts: EventBolt[] = [];
  private fogFoe: Foe | null = null;
  private fogDecoys: Array<{ x: number; z: number; alive: boolean; mesh: THREE.Group; ring: THREE.Mesh }> = [];
  private fogTrueRing: THREE.Mesh | null = null;
  private fogExposeCount = 0;
  private fogShiftT = 0;
  private fogStunT = 0;

  // Act 3 · 陆逊「借风引火」 (Mechanism + Shield Guards)
  private sluiceHits = 0;
  private sluiceClosed = false;
  private sluiceMesh: THREE.Group | null = null;
  private streamMesh: THREE.Group | null = null;
  private ropeCut = false;
  private ropeMesh: THREE.Group | null = null;
  private bridgeOilMesh: THREE.Group | null = null;
  private kegs: Array<{ x: number; z: number; starter: boolean; alive: boolean; mesh: THREE.Group; ring: THREE.Mesh }> = [];
  private ships: THREE.Group[] = [];
  private luxunGuards: Foe[] = [];
  private chainActive = false;

  constructor(parent: THREE.Group, regionIdx: number, host: EventHost) {
    this.meta = GENERAL_EVENTS[Math.max(0, Math.min(GENERAL_EVENTS.length - 1, regionIdx))];
    this.host = host;
    parent.add(this.root);

    const modelKey = 'gen_' + this.meta.id;
    const def = ROSTER.find(m => m.id === modelKey);
    if (!def) throw new Error('missing general model: ' + modelKey);
    this.actor = new BattleActor(def);
    trimShadows(this.actor.root, 4);
    const gx = this.meta.id === 'luxun' ? 3.8 : this.meta.id === 'zhaoyun' ? 1.35 : 0;
    const gz = this.meta.id === 'zhaoyun' ? ZHAO_BARRICADE_Z + 1.05 : this.meta.id === 'luxun' ? 2.6 : -4.6;
    this.actor.place(V3(gx, 0, gz), 0);
    this.root.add(this.actor.root);

    if (this.meta.id === 'zhaoyun') this.buildZhaoYun();
    else if (this.meta.id === 'lubu') this.buildLuBu();
    else if (this.meta.id === 'xiahoudun') this.buildXiahouDun();
    else this.buildLuXun();
  }

  private addRing(col: number, x: number, z: number, scale: number, speed = 2.4, phase = 0): THREE.Mesh {
    const m = makeSqRing(col, x, z, scale);
    this.root.add(m);
    this.rings.push({ m, base: scale, speed, phase, on: true });
    return m;
  }

  private setRing(m: THREE.Mesh, on: boolean, col?: number) {
    const r = this.rings.find(x => x.m === m);
    if (r) r.on = on;
    m.visible = on;
    if (col !== undefined) (m.material as THREE.MeshBasicMaterial).color.setHex(col);
  }

  private buildZhaoYun() {
    // 1) East & West 3D voxel timber barricades spanning the full stage width, leaving a clear 4.6m village chokepoint gap!
    const xL0 = PLAY.x0, xL1 = -ZHAO_GAP_HALF;
    const xR0 = ZHAO_GAP_HALF, xR1 = PLAY.x1;
    const wL = Math.max(2.2, xL1 - xL0), wR = Math.max(2.2, xR1 - xR0);

    const barL = buildBarricadeSegment(wL);
    barL.position.set((xL0 + xL1) * 0.5, 0, ZHAO_BARRICADE_Z);
    this.root.add(barL);
    this.zhaoSolids.push(this.host.addSolid((xL0 + xL1) * 0.5, ZHAO_BARRICADE_Z, wL * 0.5, 0.52));

    const barR = buildBarricadeSegment(wR);
    barR.position.set((xR0 + xR1) * 0.5, 0, ZHAO_BARRICADE_Z);
    this.root.add(barR);
    this.zhaoSolids.push(this.host.addSolid((xR0 + xR1) * 0.5, ZHAO_BARRICADE_Z, wR * 0.5, 0.52));

    // Twin flaming timber gate pillars framing the chokepoint gap
    for (const gx of [-ZHAO_GAP_HALF, ZHAO_GAP_HALF]) {
      const post = buildGatePostModel();
      post.position.set(gx, 0, ZHAO_BARRICADE_Z);
      this.root.add(post);
    }

    // Ground chokepoint alert ring: hidden in normal play (pure diegetic barricade!), pulses crimson ONLY when a raider breaches north!
    this.gapRing = this.addRing(0xff4838, 0, ZHAO_BARRICADE_Z + 0.1, 2.05, 3.8, 0);
    this.setRing(this.gapRing, false);

    // 2) Inside the village refuge behind the barricade: refugee handcart, stone well & 4 evacuating villagers
    const cart = buildEvacCartModel();
    cart.position.set(-4.6, 0, ZHAO_BARRICADE_Z - 2.6);
    cart.rotation.y = 0.25;
    this.root.add(cart);

    const well = buildRefugeWellModel();
    well.position.set(4.5, 0, ZHAO_BARRICADE_Z - 2.6);
    this.root.add(well);

    const spots: Array<[number, number, number]> = [
      [-1.5, ZHAO_BARRICADE_Z - 2.1, 6.2],
      [1.4, ZHAO_BARRICADE_Z - 2.2, 12.6],
      [-0.8, ZHAO_BARRICADE_Z - 3.3, 18.8],
      [0.9, ZHAO_BARRICADE_Z - 3.4, 20.4],
    ];
    spots.forEach(([x, z, evacAt], i) => {
      const { mesh, pose } = buildVillagerModel(i);
      mesh.position.set(x, 0, z);
      mesh.rotation.y = Math.PI * 0.08 * (i % 2 ? -1 : 1);
      this.root.add(mesh);
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.1, 0.1),
        new THREE.MeshBasicMaterial({ color: 0x62e898 }),
      );
      bar.position.set(x, 1.78, z);
      bar.visible = false; // only show overhead bar when injured/threatened so scene stays clean!
      this.root.add(bar);
      this.villagers.push({ x, z, hp: 100, maxHp: 100, state: 'wait', evacAt, mesh, pose, bar, hurtCd: 0, cryCd: 0 });
    });
  }

  private buildLuBu() {
    // 4 blazing bronze brazier posts framing the 1v1 Trial Arena
    for (const [x, z] of [[-5.4, -4.8], [5.4, -4.8], [-5.4, 3.8], [5.4, 3.8]] as const) {
      const p = buildBrazierPostModel();
      p.position.set(x, 0, z);
      this.root.add(p);
    }
    this.addRing(0xffc848, 0, -0.5, 4.8, 1.6, 0);
  }

  private buildXiahouDun() {
    const coords: Array<[number, number]> = [
      [-6.0, -3.6], [6.0, -3.6],
      [-6.0, 3.0], [6.0, 3.0],
    ];
    coords.forEach(([x, z], i) => {
      const mesh = buildCrossbowTurretModel();
      mesh.position.set(x, 0, z);
      mesh.rotation.y = Math.atan2(-x, -z);
      this.root.add(mesh);
      const ring = this.addRing(0xff5242, x, z, 1.05, 3.0, i * 0.9);
      this.turrets.push({ x, z, alive: true, cd: 1.8 + i * 0.85, mesh, ring });
    });
  }

  private buildLuXun() {
    for (const sx of [-2.8, 2.8]) {
      const ship = buildWarshipProwModel();
      ship.position.set(sx, 0, -6.6);
      this.root.add(ship);
      this.ships.push(ship);
    }
    this.sluiceMesh = buildSluiceModel(false);
    this.sluiceMesh.position.set(-5.2, 0, -1.2);
    this.root.add(this.sluiceMesh);
    this.addRing(0x58c4f8, -5.2, -1.2, 1.25, 2.8, 0);

    this.streamMesh = buildWaterStreamModel();
    this.streamMesh.position.set(0, 0.02, -1.2);
    this.root.add(this.streamMesh);

    this.ropeMesh = buildRopePostModel(false);
    this.ropeMesh.position.set(5.2, 0, -1.2);
    this.root.add(this.ropeMesh);
    this.addRing(0x70e8c8, 5.2, -1.2, 1.15, 2.8, 1.4);

    this.bridgeOilMesh = buildPowderKegModel(false);
    this.bridgeOilMesh.position.set(0, 2.9, -4.4);
    this.root.add(this.bridgeOilMesh);

    const kpts: Array<[number, number, boolean]> = [
      [0, 2.2, true],
      [0, 0.2, false],
      [0, -2.6, false],
      [-1.8, -5.0, false],
      [1.8, -5.0, false],
    ];
    kpts.forEach(([x, z, starter], i) => {
      const mesh = buildPowderKegModel(starter);
      mesh.position.set(x, 0, z);
      this.root.add(mesh);
      const ring = this.addRing(starter ? 0xffd054 : 0xff6232, x, z, starter ? 1.15 : 0.72, starter ? 3.2 : 1.8, i * 0.6);
      if (!starter) this.setRing(ring, false);
      this.kegs.push({ x, z, starter, alive: true, mesh, ring });
    });
  }

  /** Activate the trial right after the intro cutscene & voiced dialogue finish */
  begin() {
    this.active = true;
    this.host.banner(this.meta.eventTitle, this.meta.objective, 3.2, '#ffd868');

    if (this.meta.id === 'zhaoyun') {
      this.actor.root.visible = false;
      this.zhaoAlly = new AllyGeneral('zhaoyun', V3(1.35, 0, ZHAO_BARRICADE_Z + 1.05), 0);
      this.defElapsed = 0;
      this.defSpawnIdx = 0;
      this.defFoes = [];
      this.evacuatedCount = 0;
      this.breachBarkCd = 0;
    } else if (this.meta.id === 'lubu') {
      this.actor.root.visible = false;
      this.lubuFoe = this.host.spawnFoe('gen_lubu', 0, -4.2, false);
      this.lubuFoe.st = 'move';
      this.duelScore = 0;
      this.host.pop('藏锋破势 / 完美闪避 0/3', V3(0, 2.2, -4.2), '#ffe082', '#ff8832');
    } else if (this.meta.id === 'xiahoudun') {
      this.actor.root.visible = false;
      this.host.grantChaseMove(true);
      this.fogFoe = this.host.spawnFoe('gen_xiahoudun', 0, -4.4, false);
      this.fogExposeCount = 0;
      this.shuffleFogPositions();
    } else if (this.meta.id === 'luxun') {
      // Spawn 2 shielded Cao heavy guards defending the west sluice & east rope post + 2 tactical oil jars nearby
      const gW = this.host.spawnFoe('wl_shield', -4.2, 0.4, false); gW.st = 'move';
      const gE = this.host.spawnFoe('wl_shield', 4.2, 0.4, false); gE.st = 'move';
      this.luxunGuards = [gW, gE];
      this.host.addOilJar(-5.5, 1.8);
      this.host.addOilJar(5.5, 1.8);
    }
  }

  private spawnZhaoBeat(beat: ZhaoSpawnBeat) {
    // Compute distant off-floor approach coordinates so raiders visibly sprint in from afar instead of popping in!
    const zSouth = PLAY.z1 + 2.8;
    let fromX = 0, fromZ = zSouth, toX = 0, toZ = PLAY.z1 - 1.6;
    if (beat.lane === 'south') {
      const jitter = (Math.random() - 0.5) * 2.4;
      fromX = jitter; fromZ = zSouth;
      toX = jitter * 0.8; toZ = PLAY.z1 - 1.5;
    } else if (beat.lane === 'southL') {
      fromX = Math.max(PLAY.x0 + 1.5, -5.2) + (Math.random() - 0.5) * 1.6; fromZ = zSouth;
      toX = fromX * 0.9; toZ = beat.kind === 'hj_archer' ? Math.min(PLAY.z1 - 2.0, 6.2) : PLAY.z1 - 1.8;
    } else if (beat.lane === 'southR') {
      fromX = Math.min(PLAY.x1 - 1.5, 5.2) + (Math.random() - 0.5) * 1.6; fromZ = zSouth;
      toX = fromX * 0.9; toZ = beat.kind === 'hj_archer' ? Math.min(PLAY.z1 - 2.0, 6.2) : PLAY.z1 - 1.8;
    } else if (beat.lane === 'west') {
      fromX = PLAY.x0 - 2.4; fromZ = 4.2 + Math.random() * 3.0;
      toX = PLAY.x0 + 1.6; toZ = fromZ - 0.8;
    } else {
      fromX = PLAY.x1 + 2.4; fromZ = 4.2 + Math.random() * 3.0;
      toX = PLAY.x1 - 1.6; toZ = fromZ - 0.8;
    }
    fxSmoke(V3(fromX, 0.35, fromZ), 0x9c8c74, 8, { r: 0.9, spd: 1.4, up: 0.7, s: 0.45, life: 0.7 });
    const f = this.host.spawnApproachFoe(beat.kind, fromX, fromZ, toX, toZ, !!beat.elite);
    this.defFoes.push(f);
    if (beat.horn) cue('warHorn', 0.48);
    if (beat.bark) this.zhaoBark(beat.bark[0], beat.bark[1]);
  }

  private damageVillager(v: GeneralEventRunner['villagers'][number], dmg: number) {
    if ((v.state !== 'wait' && v.state !== 'flee') || v.hurtCd > 0) return;
    v.hurtCd = 1.2;
    v.hp = Math.max(0, v.hp - dmg);
    v.bar.visible = true;
    fxSparks(V3(v.x, 0.95, v.z), 0xff4a3a, 9, 3.4);
    const ratio = v.hp / v.maxHp;
    v.bar.scale.x = Math.max(0.05, ratio);
    (v.bar.material as THREE.MeshBasicMaterial).color.setHex(ratio > 0.5 ? 0x62e898 : ratio > 0.25 ? 0xffd054 : 0xff4a3a);
    if (v.cryCd <= 0) {
      v.cryCd = 4.5;
      this.host.bark(() => V3(v.x, 1.55, v.z), v.hp <= 45 ? '快撑不住了！' : '贼兵冲进来了！');
    }
    if (v.hp <= 0) {
      v.state = 'hurt_out';
      v.mesh.visible = false;
      v.bar.visible = false;
      fxSmoke(V3(v.x, 0.7, v.z), 0xd8c8b0, 10, { r: 0.6, spd: 1.0, up: 0.8, s: 0.35, life: 0.5 });
      this.host.pop('乡民负伤退避', V3(v.x, 1.5, v.z), '#ff8a7a', '#ff3a2a');
    }
  }

  /** Provide chokepoint/villager target for un-aggro'd Zhao Yun raiders so they truly storm the gap & villagers! */
  raiderTarget(f: Foe): { pos: THREE.Vector3; onHit: (dmg: number) => void } | null {
    if (!this.active || this.solved || this.meta.id !== 'zhaoyun') return null;
    if (!this.defFoes.includes(f) || f.kind === 'hj_archer') return null;
    // If hero recently hit this raider or stands right in its path, it turns to fight hero!
    const aggro = this.raiderAggro.get(f) ?? 0;
    const hp = this.host.heroPos();
    if (aggro > 0 || f.pos.distanceTo(hp) < 2.25) return null;
    const activeV = this.villagers.filter(v => v.state === 'wait' || v.state === 'flee');
    if (!activeV.length) return null;
    // South of the barricade -> funnel straight toward the 4.6m village gap!
    if (f.pos.z > ZHAO_BARRICADE_Z + 0.35) {
      const gx = Math.max(-ZHAO_GAP_HALF + 0.85, Math.min(ZHAO_GAP_HALF - 0.85, f.pos.x * 0.45));
      return { pos: V3(gx, 0, ZHAO_BARRICADE_Z - 0.55), onHit: () => { /* approaching gap */ } };
    }
    // Breached north of the barricade -> rush the nearest villager and actually strike them!
    let near = activeV[0], best = Math.hypot(f.pos.x - near.x, f.pos.z - near.z);
    for (let i = 1; i < activeV.length; i++) {
      const d = Math.hypot(f.pos.x - activeV[i].x, f.pos.z - activeV[i].z);
      if (d < best) { best = d; near = activeV[i]; }
    }
    return {
      pos: V3(near.x, 0, near.z),
      onHit: (dmg: number) => this.damageVillager(near, Math.max(14, Math.min(24, dmg))),
    };
  }

  private zhaoBark(text: string, voiceId: string) {
    const at = () => this.zhaoAlly ? this.zhaoAlly.a.head() : this.actor.head();
    this.host.bark(at, text);
    sayEventVoice('zhaoyun', voiceId);
  }

  // ------------------------------------------------------------------ Xiahou Dun Fog Stealth helpers
  private clearFogDecoys() {
    for (const d of this.fogDecoys) {
      this.root.remove(d.mesh);
      this.root.remove(d.ring);
      this.rings = this.rings.filter(r => r.m !== d.ring);
    }
    this.fogDecoys = [];
    if (this.fogTrueRing) {
      this.root.remove(this.fogTrueRing);
      this.rings = this.rings.filter(r => r.m !== this.fogTrueRing);
      this.fogTrueRing = null;
    }
  }

  private shuffleFogPositions() {
    if (!this.fogFoe) return;
    this.clearFogDecoys();
    const hp = this.host.heroPos();
    // Pick 3 spots not right on top of the hero
    const pool = [...FOG_SPOTS].sort((a, b) => Math.hypot(b[0] - hp.x, b[1] - hp.z) - Math.hypot(a[0] - hp.x, a[1] - hp.z));
    const chosen = pool.slice(0, 4).sort(() => Math.random() - 0.5).slice(0, 3);
    const [tx, tz] = chosen[0];
    this.fogFoe.pos.set(tx, 0, tz);
    this.fogFoe.vel.set(0, 0, 0);
    this.fogFoe.st = 'stagger';
    this.fogFoe.t = 0;
    this.fogFoe.dur = 99;
    this.fogFoe.cd = 99;
    this.fogFoe.a.place(this.fogFoe.pos, Math.atan2(hp.x - tx, hp.z - tz));
    fxSmoke(V3(tx, 0.8, tz), 0x82e8ff, 12, { r: 0.7, spd: 1.4, up: 0.9, s: 0.45, life: 0.55 });
    // True Xiahou Dun emits bright cyan blind-listening square ring!
    this.fogTrueRing = this.addRing(0x82f2ff, tx, tz, 1.35, 3.6, 0);

    for (let i = 1; i < chosen.length; i++) {
      const [dx, dz] = chosen[i];
      const mesh = buildFogDecoyModel();
      mesh.position.set(dx, 0, dz);
      mesh.rotation.y = Math.atan2(hp.x - dx, hp.z - dz);
      this.root.add(mesh);
      fxSmoke(V3(dx, 0.8, dz), 0x482c62, 10, { r: 0.65, spd: 1.2, up: 0.8, s: 0.42, life: 0.5 });
      const ring = this.addRing(0x8a3898, dx, dz, 1.05, 1.9, i * 1.1);
      this.fogDecoys.push({ x: dx, z: dz, alive: true, mesh, ring });
    }
    this.fogShiftT = 7.5;
  }

  private exposeXiahouDun(viaChase: boolean) {
    if (!this.active || this.solved || this.meta.id !== 'xiahoudun' || !this.fogFoe || this.fogStunT > 0) return;
    this.fogExposeCount++;
    this.fogStunT = 1.05;
    const pos = this.fogFoe.pos.clone();
    hitstop(viaChase ? 0.14 : 0.09);
    shake(viaChase ? 0.34 : 0.22);
    cue('parry', 0.95);
    cue('bladeRing', 0.9);
    fxRing(pos.clone().setY(0.9), 0x82f2ff, 2.6, { life: 0.45 } as never);
    burstVoxels(pos, 0x82f2ff, 0xffd878, 16);
    this.host.pop(
      viaChase ? `追影破隐！${this.fogExposeCount}/3` : `破隐！${this.fogExposeCount}/3`,
      pos.clone().add(V3(0, 1.9, 0)),
      '#b8f4ff', '#ffd868',
    );
    this.host.bark(() => this.fogFoe!.a.head(), '好利落的追影！竟真听出我藏在哪！');
    sayEventVoice('xiahoudun', 'ev3_bark_expose');
    this.fogFoe.dartMarkT = 0;

    if (this.fogExposeCount >= 3) {
      this.clearFogDecoys();
      for (const tu of this.turrets) if (tu.alive) {
        tu.alive = false;
        this.root.remove(tu.mesh);
        this.setRing(tu.ring, false);
        burstVoxels(V3(tu.x, 1.0, tu.z), 0xd8a852, 0x624832, 10);
      }
      this.clearBolts();
      this.complete({ won: true });
    } else {
      after(0.85, () => {
        if (!this.solved && this.active && this.meta.id === 'xiahoudun') {
          this.fogStunT = 0;
          this.shuffleFogPositions();
        }
      });
    }
  }

  // ------------------------------------------------------------------ Hooks called by show.ts

  /** True if `f` is our Act 2 Lu Bu duel foe (reduces mindless light-attack HP spam) */
  isDuelFoe(f: Foe): boolean {
    return this.active && !this.solved && this.meta.id === 'lubu' && this.lubuFoe === f;
  }

  /** True if `f` is our Act 3 Xiahou Dun fog foe (never dies; hit/chase breaks stealth!) */
  isFogFoe(f: Foe): boolean {
    return this.active && !this.solved && this.meta.id === 'xiahoudun' && this.fogFoe === f;
  }

  /** Called when hero lands a normal melee hit on an event foe */
  onFoeHit(f: Foe, kind: string) {
    if (!this.active || this.solved) return;
    if (this.meta.id === 'zhaoyun' && this.defFoes.includes(f)) {
      // Striking a raider pulls its aggro off the villagers for 3.6s!
      this.raiderAggro.set(f, 3.6);
      return;
    }
    if (this.isDuelFoe(f)) {
      if (kind !== 'parry' && kind !== 'counter' && kind !== 'chase') {
        this.duelArmorHits++;
        if (this.duelArmorHits >= 2 && !this.duelArmorWarned) {
          this.duelArmorWarned = true;
          this.host.bark(() => f.a.head(), '光靠平砍可破不了本侯重甲！藏锋破势试试！');
          sayEventVoice('lubu', 'ev2_bark_armor');
          this.host.pop('请用藏锋破势 / 完美闪避！', f.pos.clone().add(V3(0, 2.2, 0)), '#ffd868', '#ff5a38');
        }
      }
      if (kind === 'counter') this.scoreLuBuDuel('回锋反击');
    } else if (this.isFogFoe(f)) {
      if (kind === 'dart') {
        // Dart sticks in true Xiahou Dun -> immediately highlight Chase prompt!
        f.dartMarkT = 3.2;
        fxRing(f.pos.clone().setY(1.0), 0x9ad8ff, 1.8, { life: 0.5 } as never);
        this.host.pop('影针锁真！按斩追影！', f.pos.clone().add(V3(0, 2.1, 0)), '#a8e8ff', '#62b8ff');
      } else {
        this.exposeXiahouDun(kind === 'chase');
      }
    }
  }

  /** Called when hero performs 追影 blink-strike on a foe */
  onHeroChase(f: Foe) {
    if (this.isFogFoe(f)) this.exposeXiahouDun(true);
  }

  /** Called when hero parries (藏锋破势) */
  onHeroParry(attacker: Foe | null) {
    if (!this.active || this.solved) return;
    if (this.meta.id === 'lubu' && (!attacker || attacker === this.lubuFoe)) {
      this.scoreLuBuDuel('卸势破招');
    }
  }

  /** Called when hero triggers Perfect Dodge */
  onHeroPerfectDodge() {
    if (!this.active || this.solved) return;
    if (this.meta.id === 'lubu') this.scoreLuBuDuel('身法闪避');
  }

  /** Called when hero wins a Clash QTE */
  onHeroClashWin() {
    if (!this.active || this.solved) return;
    if (this.meta.id === 'lubu') this.scoreLuBuDuel('拼刀胜出');
  }

  /** Called when hero breaks a foe's poise */
  onFoePoiseBreak(f: Foe) {
    if (!this.active || this.solved) return;
    if (this.isDuelFoe(f)) this.scoreLuBuDuel('破甲重创');
  }

  private scoreLuBuDuel(reason: string) {
    if (!this.lubuFoe || this.solved || this.duelScoreCd > 0) return;
    this.duelScoreCd = 0.65;
    this.duelScore++;
    const p = this.lubuFoe.pos.clone();
    this.lubuFoe.poise = Math.max(0, this.lubuFoe.poise - Math.round((this.lubuFoe.d.poise || 58) * 0.38));
    fxRing(p.clone().setY(1.0), 0xffe078, 2.4, { life: 0.42 } as never);
    this.host.pop(`${reason} · 认可 ${this.duelScore}/3`, p.clone().add(V3(0, 2.2, 0)), '#fff0a0', '#ff9838');
    if (this.duelScore >= 3) {
      this.complete({ won: true });
    } else {
      this.host.bark(() => this.lubuFoe!.a.head(), '好胆！再来一合！');
      sayEventVoice('lubu', 'ev2_bark_parry');
    }
  }

  /** Called right before hero would die — returns true if trial intercepts lethality (Act 2 Lu Bu) */
  onHeroWouldDie(): boolean {
    if (!this.active || this.solved || this.meta.id !== 'lubu') return false;
    this.complete({
      won: false,
      customOutro: [{ who: 'lubu', text: '火候还差三分！留你一命，练好破势再来见本侯！' }],
    });
    return true;
  }

  /** Called by show.ts when any foe dies inside an event room */
  onFoeKilled(_f: Foe) {
    if (!this.active || this.solved) return;
    // Zhao Yun defense completion is checked cleanly in update() once all raiders & evacuating villagers finish
  }

  /** Provide targetable world coordinates for darts / auto-aim */
  aimTargets(): Array<{ x: number; z: number; r: number }> {
    if (!this.active || this.solved) return [];
    const out: Array<{ x: number; z: number; r: number }> = [];
    if (this.meta.id === 'xiahoudun') {
      for (const tu of this.turrets) if (tu.alive) out.push({ x: tu.x, z: tu.z, r: 0.9 });
      for (const d of this.fogDecoys) if (d.alive) out.push({ x: d.x, z: d.z, r: 0.7 });
    } else if (this.meta.id === 'luxun') {
      if (!this.sluiceClosed) out.push({ x: -5.2, z: -1.2, r: 0.9 });
      if (!this.ropeCut) out.push({ x: 5.2, z: -1.2, r: 0.85 });
      const starter = this.kegs.find(k => k.starter && k.alive);
      if (starter) out.push({ x: starter.x, z: starter.z, r: 0.85 });
    }
    return out;
  }

  /** Process dart projectile collision against puzzle set-pieces */
  hitByDart(x: number, z: number, r = 0.55): boolean {
    return this.strike({ k: 'circle', x, z, r });
  }

  /** Process player melee swing, dash-cut, or dart hit against puzzle set-pieces */
  strike(s: Strike): boolean {
    if (!this.active || this.solved) return false;
    let hit = false;

    if (this.meta.id === 'xiahoudun') {
      for (const tu of this.turrets) {
        if (!tu.alive || !strikeHits(s, tu.x, tu.z, 0.95)) continue;
        this.destroyTurret(tu);
        hit = true;
      }
      for (const d of this.fogDecoys) {
        if (!d.alive || !strikeHits(s, d.x, d.z, 0.85)) continue;
        d.alive = false;
        this.root.remove(d.mesh);
        this.setRing(d.ring, false);
        fxSmoke(V3(d.x, 0.9, d.z), 0x6a3288, 14, { r: 0.8, spd: 1.5, up: 1.0, s: 0.5, life: 0.6 });
        cue('swish', 0.85);
        this.host.bark(() => (this.fogFoe ? this.fogFoe.a.head() : this.actor.head()), '斩空了！那是假影，听清青白声纹！');
        sayEventVoice('xiahoudun', 'ev3_bark_decoy');
        hit = true;
      }
    } else if (this.meta.id === 'luxun') {
      if (!this.sluiceClosed && strikeHits(s, -5.2, -1.2, 1.05)) {
        this.sluiceHits++;
        cue('hitHeavy', 0.85); shake(0.16);
        burstVoxels(V3(-5.2, 1.0, -1.2), 0x58c4f8, 0x98a4b2, 10);
        if (this.sluiceHits >= 2) {
          this.sluiceClosed = true;
          if (this.sluiceMesh) this.root.remove(this.sluiceMesh);
          this.sluiceMesh = buildSluiceModel(true);
          this.sluiceMesh.position.set(-5.2, 0, -1.2);
          this.root.add(this.sluiceMesh);
          if (this.streamMesh) { this.root.remove(this.streamMesh); this.streamMesh = null; }
          fxSmoke(V3(0, 0.4, -1.2), 0x8cd4f8, 16, { r: 1.8, spd: 1.4, up: 1.0, s: 0.5, life: 0.7 });
          this.checkLuXunReady();
        }
        hit = true;
      }
      if (!this.ropeCut && strikeHits(s, 5.2, -1.2, 0.95)) {
        this.ropeCut = true;
        cue('bladeRing', 0.9); shake(0.18);
        if (this.ropeMesh) this.root.remove(this.ropeMesh);
        this.ropeMesh = buildRopePostModel(true);
        this.ropeMesh.position.set(5.2, 0, -1.2);
        this.root.add(this.ropeMesh);
        burstVoxels(V3(5.2, 1.1, -1.2), 0xe8c468, 0x6c4830, 12);
        if (this.bridgeOilMesh) {
          this.bridgeOilMesh.position.set(0, 0, -4.4);
          shake(0.24);
          fxRing(V3(0, 0.08, -4.4), 0xffb848, 2.0, { life: 0.45 } as never);
        }
        this.checkLuXunReady();
        hit = true;
      }
      const starter = this.kegs.find(k => k.starter && k.alive);
      if (starter && strikeHits(s, starter.x, starter.z, 0.95)) {
        if (!this.sluiceClosed || !this.ropeCut) {
          cue('hitHeavy', 0.75);
          fxEmbers(V3(starter.x, 0.6, starter.z), 12);
          this.host.bark(() => this.actor.head(), '火路未通！先关西闸再斩东绳，陆某重备油坛！');
        } else if (!this.chainActive) {
          this.triggerLuXunChain();
        }
        hit = true;
      }
    }
    return hit;
  }

  private checkLuXunReady() {
    if (this.sluiceClosed && this.ropeCut) {
      this.host.bark(() => this.actor.head(), '水退桥落、火路已成！快劈开引火油坛！');
      sayEventVoice('luxun', 'ev4_bark_ready');
      cue('exitChime', 0.85);
    } else {
      this.host.bark(() => this.actor.head(), this.sluiceClosed ? '水闸已闭！再去斩断东侧绳桩落桥！' : '油桥已落！再去关闭西侧逆流水闸！');
    }
  }

  private triggerLuXunChain() {
    this.chainActive = true;
    // Also blast any surviving shield guards caught in the inferno!
    const blow = (idx: number) => {
      if (idx >= this.kegs.length) {
        if (this.bridgeOilMesh) { this.root.remove(this.bridgeOilMesh); this.bridgeOilMesh = null; }
        for (const ship of this.ships) {
          const sp = ship.position.clone();
          fxFlare(sp.clone().add(V3(0, 1.4, 0)), 0xff7824, 3.8, { life: 0.75 } as never);
          fxEmbers(sp.clone().add(V3(0, 1.2, 0)), 28);
          burstVoxels(sp.clone().add(V3(0, 1.0, 0)), 0xff5a20, 0x3a281c, 22);
          this.root.remove(ship);
        }
        this.ships = [];
        for (const g of this.luxunGuards) if (g.st !== 'dead') this.host.hitFoe(g, 999, V3(0, 0, -2), 0xff6820);
        hitstop(0.16); shake(0.55); cue('boom', 1); cue('win', 0.7);
        after(0.55, () => this.complete({ won: true }));
        return;
      }
      const k = this.kegs[idx];
      if (k.alive) {
        k.alive = false;
        this.root.remove(k.mesh);
        this.setRing(k.ring, false);
        const p = V3(k.x, 0.5, k.z);
        fxFlare(p, 0xff8828, 2.4, { life: 0.55 } as never);
        fxEmbers(p, 16);
        burstVoxels(p, 0xff7224, 0xffe068, 14);
        cue('boom', 0.85);
        shake(0.24);
      }
      after(0.18, () => blow(idx + 1));
    };
    blow(0);
  }

  /** Deflect crossbow bolts back into their turrets during Act 3 Xiahou Dun trial */
  deflectBolts(heroPos: THREE.Vector3, heroYaw: number, range = 2.6, wide = false): boolean {
    if (!this.active || this.solved || this.meta.id !== 'xiahoudun') return false;
    let reflected = false;
    for (const b of this.bolts) {
      if (b.reflected) continue;
      const d = Math.hypot(b.pos.x - heroPos.x, b.pos.z - heroPos.z);
      if (d > range) continue;
      if (!wide) {
        let ang = Math.atan2(b.pos.x - heroPos.x, b.pos.z - heroPos.z) - heroYaw;
        while (ang > Math.PI) ang -= Math.PI * 2;
        while (ang < -Math.PI) ang += Math.PI * 2;
        if (Math.abs(ang) > 1.35) continue;
      }
      b.reflected = true;
      const tu = this.turrets[b.turretIdx];
      if (tu && tu.alive) {
        const dx = tu.x - b.pos.x, dz = tu.z - b.pos.z, l = Math.max(0.01, Math.hypot(dx, dz));
        b.vel.set((dx / l) * 19, 0, (dz / l) * 19);
        b.mesh.rotation.y = Math.atan2(b.vel.x, b.vel.z);
      } else {
        b.vel.multiplyScalar(-1.6);
      }
      b.life = 1.6;
      hitstop(0.08); shake(0.22); cue('parry', 0.95);
      fxSparks(b.pos.clone(), 0xffe898, 14, 5.5, { hot: true });
      reflected = true;
    }
    return reflected;
  }

  private destroyTurret(tu: { x: number; z: number; alive: boolean; mesh: THREE.Group; ring: THREE.Mesh }) {
    if (!tu.alive) return;
    tu.alive = false;
    this.root.remove(tu.mesh);
    this.setRing(tu.ring, false);
    const p = V3(tu.x, 1.1, tu.z);
    burstVoxels(p, 0xffd068, 0x624630, 16);
    fxRing(V3(tu.x, 0.08, tu.z), 0xffb848, 2.0, { life: 0.45 } as never);
    hitstop(0.08); shake(0.25); cue('boom', 0.72);
    this.host.pop('破弩！', p.clone().add(V3(0, 0.8, 0)), '#ffe082', '#ff8832');
  }

  /** Debug instant-solve helper (`__dh.solveEvent()`) */
  forceSolve() {
    if (this.solved) return;
    this.active = true;
    if (this.meta.id === 'luxun' && !this.chainActive) {
      this.sluiceClosed = true;
      this.ropeCut = true;
      if (this.streamMesh) { this.root.remove(this.streamMesh); this.streamMesh = null; }
      this.triggerLuXunChain();
      return;
    }
    this.complete({ won: true });
  }

  private complete(outcome: EventOutcome) {
    if (this.solved) return;
    this.solved = true;
    this.active = false;
    this.clearBolts();
    this.clearFogDecoys();
    if (this.meta.id === 'xiahoudun') this.host.grantChaseMove(false);

    // Restore clean cutscene actor at general's final position for outro salute/dialogue
    if (this.zhaoAlly) {
      this.actor.place(this.zhaoAlly.pos.clone(), 0);
      this.zhaoAlly.dispose();
      this.zhaoAlly = null;
      this.actor.root.visible = true;
    }
    if (this.lubuFoe) {
      this.actor.place(this.lubuFoe.pos.clone(), Math.atan2(this.host.heroPos().x - this.lubuFoe.pos.x, this.host.heroPos().z - this.lubuFoe.pos.z));
      this.lubuFoe.st = 'dead';
      this.lubuFoe.a.root.visible = false;
      this.actor.root.visible = true;
    }
    if (this.fogFoe) {
      this.actor.place(this.fogFoe.pos.clone(), Math.atan2(this.host.heroPos().x - this.fogFoe.pos.x, this.host.heroPos().z - this.fogFoe.pos.z));
      this.fogFoe.st = 'dead';
      this.fogFoe.a.root.visible = false;
      this.actor.root.visible = true;
    }
    for (const s of this.zhaoSolids) this.host.removeSolid(s);
    this.zhaoSolids.length = 0;
    for (const f of [...this.defFoes, ...this.luxunGuards]) {
      if (f.st !== 'dead') { f.st = 'dead'; f.a.root.visible = false; }
    }
    for (const r of this.rings) { r.on = false; r.m.visible = false; }

    hitstop(0.12);
    cue(outcome.won ? 'win' : 'parry', 0.8);
    this.host.onSolved(this.meta, outcome);
  }

  update(dt: number) {
    this.t += dt;
    if (this.duelScoreCd > 0) this.duelScoreCd = Math.max(0, this.duelScoreCd - dt);
    const hp = this.host.heroPos();
    if (this.actor.root.visible) {
      this.actor.yaw = Math.atan2(hp.x - this.actor.home.x, hp.z - this.actor.home.z);
      this.actor.update(dt);
    }

    // Pulse all active square soundwave rings
    for (const r of this.rings) {
      if (!r.on) continue;
      const p = 0.5 + 0.5 * Math.sin(this.t * r.speed + r.phase);
      const s = r.base * (0.94 + p * 0.16);
      r.m.scale.set(s, 1, s);
      (r.m.material as THREE.MeshBasicMaterial).opacity = 0.35 + p * 0.52;
    }

    if (!this.active || this.solved) return;

    // Act 0 · 赵云「死守村口」: continuous far-edge raider assault + chokepoint guard + villager evacuation
    if (this.meta.id === 'zhaoyun') {
      this.defElapsed += dt;
      if (this.breachBarkCd > 0) this.breachBarkCd = Math.max(0, this.breachBarkCd - dt);
      const liveFoes = this.defFoes.filter(f => f.st !== 'dead');
      for (const f of liveFoes) {
        const a = this.raiderAggro.get(f) ?? 0;
        if (a > 0) this.raiderAggro.set(f, Math.max(0, a - dt));
      }

      if (this.zhaoAlly) {
        this.zhaoAlly.update(dt, {
          foes: this.host.foes(),
          heroPos: hp,
          clamp: (p, r) => this.host.clamp(p, r),
          hitFoe: (f, dmg, from, col) => this.host.hitFoe(f, dmg, from, col),
          say: (head, line) => this.host.bark(head, line),
          guard: { x: 1.35, z: ZHAO_BARRICADE_Z + 1.05, maxDist: 6.4, breachZ: ZHAO_BARRICADE_Z + 0.6, silent: true },
        });
      }

      // Stream scheduled far-edge raiders continuously (capped at 6 live so combat stays readable & crisp)
      while (this.defSpawnIdx < ZHAO_SCHEDULE.length) {
        const next = ZHAO_SCHEDULE[this.defSpawnIdx];
        if (this.defElapsed < next.at) break;
        if (liveFoes.length >= 6 && this.defElapsed < next.at + 4.0) break;
        this.defSpawnIdx++;
        this.spawnZhaoBeat(next);
      }

      const allSpawned = this.defSpawnIdx >= ZHAO_SCHEDULE.length;
      const breaching = liveFoes.some(f => f.pos.z <= ZHAO_BARRICADE_Z - 0.1);
      if (this.gapRing) this.setRing(this.gapRing, breaching, 0xff4838);
      if (breaching && this.breachBarkCd <= 0 && this.villagers.some(v => v.state === 'wait' || v.state === 'flee')) {
        this.breachBarkCd = 6.8;
        this.zhaoBark('缺口漏人了，截住他！', 'ev1_bark_breach');
      }

      // Animate & evacuate the 4 villagers in 3 real batches toward the safe north village exit
      const hurry = allSpawned && liveFoes.length === 0;
      for (const v of this.villagers) {
        if (v.state === 'safe' || v.state === 'hurt_out') continue;
        if (v.hurtCd > 0) v.hurtCd -= dt;
        if (v.cryCd > 0) v.cryCd -= dt;

        // Check close raider contact damage (fallback in case a hound lunges past gap without standard swing)
        let dangerClose = false;
        for (const f of liveFoes) {
          const d = Math.hypot(f.pos.x - v.x, f.pos.z - v.z);
          if (d < 2.3) dangerClose = true;
          if (d < 1.35 && v.hurtCd <= 0) this.damageVillager(v, 16);
        }
        if (v.state !== 'wait' && v.state !== 'flee') continue;

        if (v.state === 'wait' && (this.defElapsed >= v.evacAt || hurry)) {
          v.state = 'flee';
        }
        if (v.state === 'flee') {
          // 先回身跟向出口。只转模型，保留原来的疏散时刻、速度和碰撞位置。
          const target = v.mesh.rotation.y < 0 ? -Math.PI : Math.PI;
          v.mesh.rotation.y += (target - v.mesh.rotation.y) * (1 - Math.exp(-dt * 15));
        }
        const x0 = v.x, z0 = v.z;
        if (v.state === 'flee' && !dangerClose) {
          const spd = hurry ? 4.4 : 2.15;
          const dx = -v.x * 0.45;
          v.x += Math.max(-1.2, Math.min(1.2, dx)) * dt;
          v.z -= spd * dt;
          v.mesh.position.set(v.x, 0, v.z);
          v.bar.position.set(v.x, 1.78, v.z);
          if (v.z <= ZHAO_SAFE_Z) {
            v.state = 'safe';
            v.mesh.visible = false;
            v.bar.visible = false;
            this.evacuatedCount++;
            fxRing(V3(v.x, 0.08, v.z), 0x70f0a8, 1.7, { life: 0.55 } as never);
            fxSmoke(V3(v.x, 0.65, v.z), 0xd8f0d8, 8, { r: 0.6, spd: 1.0, up: 0.8, s: 0.35, life: 0.55 });
            cue('exitChime', 0.6);
            const txt = this.evacuatedCount >= this.villagers.length ? '全员脱险！' : `乡民脱险 ${this.evacuatedCount}/${this.villagers.length}`;
            this.host.pop(txt, V3(v.x, 1.8, Math.max(v.z, PLAY.z0 + 1.4)), '#90ffb8', '#48c880');
          }
        } else {
          v.mesh.position.set(v.x, 0, v.z);
          v.bar.position.set(v.x, 1.78, v.z);
        }
        v.pose(dt, this.t, Math.hypot(v.x - x0, v.z - z0), dangerClose, v.hurtCd);
      }

      // Complete once all villagers have left the refuge AND all scheduled raiders are cleared
      const villagersDone = this.villagers.every(v => v.state === 'safe' || v.state === 'hurt_out');
      if (allSpawned && liveFoes.length === 0 && villagersDone) {
        const saved = this.villagers.filter(v => v.state === 'safe').length;
        this.complete({
          won: saved > 0,
          bonusCoins: saved === this.villagers.length ? 60 : 0,
          customOutro: saved === 0 ? [{ who: 'zhaoyun', text: '乡民伤得不轻……所幸人还活着，你也辛苦了。' }] : undefined,
        });
      }
    }

    // Act 1 · 吕布「三合试锋」: clamp HP floor at 20% so Lu Bu is won via skill (parry/dodge/clash/poise)
    if (this.meta.id === 'lubu' && this.lubuFoe && this.lubuFoe.st !== 'dead') {
      const floor = Math.ceil(this.lubuFoe.maxHp * 0.22);
      if (this.lubuFoe.hp < floor) this.lubuFoe.hp = floor;
    }

    // Act 2 · 夏侯惇「雾巷听弦」: fog stealth cycling + crossbow bolts
    if (this.meta.id === 'xiahoudun') {
      if (this.fogFoe && this.fogFoe.st !== 'dead') {
        const floor = Math.ceil(this.fogFoe.maxHp * 0.35);
        if (this.fogFoe.hp < floor) this.fogFoe.hp = floor;
        if (this.fogStunT <= 0) {
          this.fogFoe.st = 'stagger';
          this.fogFoe.t = 0;
          this.fogFoe.dur = 99;
          this.fogFoe.vel.set(0, 0, 0);
          this.fogFoe.a.yaw = Math.atan2(hp.x - this.fogFoe.pos.x, hp.z - this.fogFoe.pos.z);
          this.fogShiftT -= dt;
          if (this.fogShiftT <= 0 && (this.fogFoe.dartMarkT ?? 0) <= 0) {
            this.shuffleFogPositions();
          }
        }
      }

      for (let i = 0; i < this.turrets.length; i++) {
        const tu = this.turrets[i];
        if (!tu.alive) continue;
        tu.mesh.rotation.y = Math.atan2(hp.x - tu.x, hp.z - tu.z);
        tu.cd -= dt;
        if (tu.cd <= 0) {
          tu.cd = 2.75 + Math.random() * 0.8;
          const dx = hp.x - tu.x, dz = hp.z - tu.z, l = Math.max(0.01, Math.hypot(dx, dz));
          const spd = 11.2;
          const bMesh = buildBoltModel();
          bMesh.position.set(tu.x, 1.35, tu.z);
          bMesh.rotation.y = Math.atan2(dx, dz);
          this.root.add(bMesh);
          this.bolts.push({ pos: V3(tu.x, 1.35, tu.z), vel: V3((dx / l) * spd, 0, (dz / l) * spd), turretIdx: i, reflected: false, mesh: bMesh, life: 2.8 });
          cue('arrow', 0.65);
        }
      }
      for (let i = this.bolts.length - 1; i >= 0; i--) {
        const b = this.bolts[i];
        b.life -= dt;
        b.pos.addScaledVector(b.vel, dt);
        b.mesh.position.copy(b.pos);
        if (b.reflected) {
          const tu = this.turrets[b.turretIdx];
          if (tu && tu.alive && Math.hypot(b.pos.x - tu.x, b.pos.z - tu.z) < 1.15) {
            this.destroyTurret(tu);
            this.removeBolt(i);
            continue;
          }
        } else {
          if (Math.hypot(b.pos.x - hp.x, b.pos.z - hp.z) < 0.72) {
            this.host.hurtHero(10, b.pos.clone());
            this.removeBolt(i);
            continue;
          }
        }
        if (b.life <= 0 || Math.abs(b.pos.x) > 10 || Math.abs(b.pos.z) > 10) this.removeBolt(i);
      }
    }
  }

  private removeBolt(idx: number) {
    const b = this.bolts[idx];
    this.root.remove(b.mesh);
    this.bolts.splice(idx, 1);
  }

  private clearBolts() {
    for (const b of this.bolts) this.root.remove(b.mesh);
    this.bolts.length = 0;
  }

  dispose() {
    this.clearBolts();
    this.clearFogDecoys();
    for (const s of this.zhaoSolids) this.host.removeSolid(s);
    this.zhaoSolids.length = 0;
    if (this.zhaoAlly) { this.zhaoAlly.dispose(); this.zhaoAlly = null; }
    if (this.meta.id === 'xiahoudun') this.host.grantChaseMove(false);
    this.actor.dispose();
    this.root.parent?.remove(this.root);
  }
}
