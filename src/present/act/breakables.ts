import { batchActor } from '../engine/rigidBatch';
import type { ContactBatch } from '../engine/contactBatch';
import { OPT } from '../engine/perfOpts';
// 可破坏物件的表现（act-19，用户：「希望场景中有各种可破坏的场景物件，也可以对敌人造成伤害那种」）：
// 陶罐 / 木箱 / 草垛 / 火油坛 / 立柱的体素模型、挨打晃一下、碎裂飞碎块、火油坛引线冒火星 → 爆炸、地上烧一片火、立柱顺刀势倒下。
// 规则全在 breakLogic.ts（纯逻辑，有测试）；这里只把它的事件变成画面，并维护碰撞（solids.ts）。
import * as THREE from 'three';
import type { Strike } from './puzzles';
import { VoxWorld } from '../look/voxkit';
import { CELL } from '../bestiary/kit';
import { V3 } from '../engine/world';
import { fxChips, fxSmoke, fxSparks, fxEmbers, fxGlow, fxRing, fxImpact } from '../fx/fx';
import { addBlock } from '../fx/blocks';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { BreakLogic, BTUNE, type BEvent, type BProp, type BTarget, type BDamage, type BSrc, type BKind } from './breakLogic';
import type { Solids, Solid } from './solids';
import { coverVox, type ArenaPlan, type PropKind, type Cover, type CoverKind } from '../asm/arena';
import { coreOf, recordCells, type Blocks, type VCell } from './blocks';

// ------------------------------------------------------------------ models (cells of 7 cm; origin = the foot's centre)
const COL = {
  clay: 0x9a5a3a, clayD: 0x74402a, clayL: 0xb47450, wood: 0x7e6044, woodD: 0x4a3622, woodL: 0x9a7a58,
  straw: 0xccb06a, strawD: 0xa08850, strawL: 0xe0c886, rope: 0x6a5434, oil: 0xa04a2c, oilD: 0x6e3020, oilL: 0xbc6440, seal: 0x2a2220, cloth: 0xb8302a,
  post: 0x5a4430, postD: 0x3e2e20, postL: 0x7a5e44, stone: 0x7a7670, stoneL: 0x9a968e,
};
type W = VoxWorld;
/** a notched square ring (round-reading without stair-steps): half size h, y0..y1 */
const nsq = (w: W, h: number, y0: number, y1: number, c: number) => { w.box(-h + 1, y0, -h, h - 1, y1, h, c); w.box(-h, y0, -h + 1, h, y1, h - 1, c); };
// act-20 more breakables: a fence length (along x, 1.6 m), a weapon rack, a 黄巾 banner on its pole, a basket, a grain sack, a lantern post
const CUTC = { cane: 0x86a650, caneD: 0x4e6e30, caneL: 0xa6c268, leaf: 0x5e9040, leafL: 0x7eae52, leafD: 0x487434, snow: 0xe8eef2,
  bark: 0x3a2c2a, barkL: 0x56423a, bloom: 0xc23a40, bloomL: 0xe4686c, bloomD: 0x8e2430,
  stone: 0x8e9098, stoneD: 0x6e7078, stoneL: 0xa8aab0, tile: 0x4a4c54, tileL: 0x62646c, flame: 0xffb860,
  flag: 0xa83428, flagD: 0x5e1c1a, flagL: 0xd8b470, char: 0x2c2826, charD: 0x1e1a1a, charL: 0x4c4642, ember: 0xc8562a };
const MORE = { yellow: 0xd8b030, yellowD: 0xa8841c, red: 0xa8302a, iron: 0x6a6e78, ironL: 0x9aa0aa, glow: 0xffc070, sack: 0xc8b48a, sackD: 0x9a8662, wicker: 0xa07a44, wickerD: 0x7a5a30 };
const BUILD = {
  palaceColumn: (w: W) => {
    w.box(-7, 0, -7, 6, 2, 6, COL.stone);
    w.box(-6, 3, -6, 5, 5, 5, COL.stoneL);
    w.box(-4, 6, -4, 4, 39, 4, 0x963c2a);
    w.box(-4, 6, -4, -4, 39, 4, 0x6a2c22);
    w.box(-5, 39, -5, 5, 42, 5, 0x773020);
    w.box(-8, 43, -3, 8, 45, 3, 0x543328);
    w.box(-3, 46, -7, 3, 48, 7, 0x392c28);
  },
  palaceStump: (w: W) => {
    w.box(-7, 0, -7, 6, 2, 6, COL.stone);
    w.box(-6, 3, -6, 5, 5, 5, COL.stoneL);
    w.box(-4, 6, -4, 4, 9, 4, 0x963c2a);
    w.box(-4, 10, -4, 1, 11, 3, 0x9c7653);
  },
  fence: w => { for (let x = -11; x <= 11; x += 5) w.box(x, 0, -1, x + 1, 13, 0, COL.postD); w.box(-12, 4, -1, 12, 5, 0, COL.wood); w.box(-12, 10, -1, 12, 11, 0, COL.wood); w.box(-12, 11, -1, 12, 11, 0, COL.woodL); },
  rack: w => { w.box(-7, 0, -1, -6, 18, 0, COL.postD); w.box(6, 0, -1, 7, 18, 0, COL.postD); w.box(-7, 16, -1, 7, 17, 0, COL.wood); w.box(-7, 5, -1, 7, 6, 0, COL.wood);
    for (const x of [-4, 0, 4]) { w.box(x, 1, 1, x, 20, 1, COL.post); w.box(x - 1, 21, 1, x + 1, 24, 1, MORE.iron); w.box(x, 25, 1, x, 26, 1, MORE.ironL); } },
  banner: w => {
    w.box(-3, 0, -3, 2, 2, 2, COL.stone); w.box(-2, 3, -2, 1, 3, 1, COL.stoneL);
    w.box(-1, 0, -1, 0, 36, 0, COL.postD); w.box(1, 35, -1, 10, 35, 0, COL.postD);
    w.box(1, 14, 0, 9, 34, 0, MORE.yellow); w.box(1, 32, 0, 9, 34, 0, MORE.yellowD);
    w.box(5, 16, 0, 5, 31, 0, MORE.yellowD); w.box(7, 14, 0, 9, 17, 0, null);
    w.box(3, 22, 0, 6, 27, 0, MORE.red);
  },
  basket: w => { nsq(w, 4, 0, 6, MORE.wicker); for (let y = 1; y <= 6; y += 2) nsq(w, 4, y, y, MORE.wickerD); nsq(w, 3, 7, 7, MORE.sack); w.box(-1, 8, -1, 0, 8, 0, MORE.sackD); },
  sack: w => { nsq(w, 4, 0, 5, MORE.sack); nsq(w, 3, 6, 8, MORE.sack); w.box(-1, 9, -1, 0, 10, 0, MORE.sackD); w.box(-4, 3, -4, 4, 3, 4, MORE.sackD); },
  lamp: w => { w.box(-1, 0, -1, 0, 28, 0, COL.postD); w.box(-1, 27, -1, 6, 28, 0, COL.postD); w.box(4, 18, -2, 7, 25, 1, MORE.red); w.box(5, 19, -1, 6, 24, 0, MORE.glow); w.box(4, 25, -2, 7, 26, 1, COL.postD); w.box(4, 17, -2, 7, 17, 1, COL.postD); w.box(-2, 0, -2, 1, 1, 1, COL.stone); },
  pot: w => {
    // paired earthenware jar + smaller jug tucked tight inside the same footprint
    nsq(w, 3, 0, 1, COL.clayD); nsq(w, 4, 2, 7, COL.clay); w.box(-4, 5, -4, 4, 5, 4, COL.clayD); nsq(w, 3, 8, 8, COL.clay); nsq(w, 2, 9, 10, COL.clayD); nsq(w, 3, 11, 11, COL.clayL);
    w.box(3, 0, 2, 6, 5, 5, COL.clayD); w.box(3, 1, 2, 6, 4, 5, COL.clayL); w.box(4, 6, 3, 5, 6, 4, COL.woodD);
  },
  crate: w => {
    w.box(-5, 0, -5, 5, 9, 5, COL.wood);
    for (const [x, z] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) { w.box(x, 0, z, x, 9, z, COL.woodD); w.box(x, 0, z, x, 1, z, MORE.iron); w.box(x, 8, z, x, 9, z, MORE.iron); }
    w.box(-5, 9, -5, 5, 9, 5, COL.woodL); w.box(-5, 0, -5, 5, 0, 5, COL.woodD); w.box(-5, 4, -5, 5, 5, 5, COL.woodD);
    w.box(-3, 10, -3, 3, 10, 3, COL.wood);
  },
  hay: w => {
    // paired upright bound golden wheat sheaves (aligned with 04-combat-ui.png)
    for (const [ox, h] of [[-4, 12], [4, 10]] as const) {
      w.box(ox - 3, 0, -4, ox + 3, h, 4, COL.straw);
      w.box(ox - 3, 0, -4, ox + 3, 1, 4, COL.strawD);
      w.box(ox - 3, h, -4, ox + 3, h, 4, COL.strawL);
      w.box(ox - 2, h + 1, -3, ox + 2, h + 1, 3, COL.strawL);
      w.box(ox - 3, 4, -4, ox + 3, 4, 4, COL.rope);
      w.box(ox - 3, h - 3, -4, ox + 3, h - 3, 4, COL.rope);
    }
  },
  oil: w => { nsq(w, 4, 0, 1, COL.oilD); nsq(w, 5, 2, 9, COL.oil); w.box(-5, 3, -5, 5, 3, 5, COL.oilD); nsq(w, 4, 10, 10, COL.oilL); nsq(w, 3, 11, 12, COL.oil); nsq(w, 3, 13, 13, COL.cloth); nsq(w, 3, 14, 15, COL.seal); w.box(3, 9, -1, 4, 13, 0, COL.cloth); w.box(-1, 16, -1, 0, 17, 0, COL.seal); },
  pillar: w => { w.box(-4, 0, -4, 4, 2, 4, COL.stone); w.box(-4, 2, -4, 4, 2, 4, COL.stoneL); w.box(-2, 3, -2, 2, 40, 2, COL.post); w.box(-2, 3, -2, -2, 40, 2, COL.postD); w.box(2, 3, -2, 2, 40, -2, COL.postL);
    w.box(-3, 18, -3, 3, 19, 3, COL.rope); w.box(-8, 35, -1, 8, 37, 1, COL.postD); w.box(-3, 41, -3, 3, 42, 3, COL.postD); w.box(6, 30, -1, 7, 34, 0, COL.rope); w.box(5, 26, -2, 8, 29, 1, COL.clay); },
  stump: w => { w.box(-4, 0, -4, 4, 2, 4, COL.stone); w.box(-4, 2, -4, 4, 2, 4, COL.stoneL); w.box(-2, 3, -2, 2, 7, 2, COL.post); w.box(-2, 8, -2, 0, 9, 2, COL.postL); w.box(1, 8, -2, 2, 8, 0, COL.postL); },
  // 12-05 一闪切景: tall slender things for the blade (竹丛 / 覆雪竹丛 / 红梅 / 石灯 / 旗杆 / 焦木) — big straight blocks only
  bamboo: w => bambooVox(w, false),
  bambooSnow: w => bambooVox(w, true),
  plum: w => {
    w.box(-2, 0, -2, 1, 1, 1, CUTC.bark); w.box(-1, 2, -1, 0, 16, 0, CUTC.bark); w.box(-1, 4, -1, -1, 9, 0, CUTC.barkL);
    // three limbs, each out and then up (square turns, like a seal-script stroke)
    w.box(1, 9, -1, 5, 10, 0, CUTC.bark); w.box(4, 11, -1, 5, 17, 0, CUTC.bark); w.box(6, 15, -1, 8, 16, 0, CUTC.bark);
    w.box(-6, 15, -1, -2, 16, 0, CUTC.bark); w.box(-6, 17, -1, -5, 23, 0, CUTC.bark); w.box(-9, 21, -1, -7, 22, 0, CUTC.bark);
    w.box(-1, 17, 1, 0, 18, 5, CUTC.bark); w.box(-1, 19, 4, 0, 23, 5, CUTC.bark);
    w.box(1, 11, -1, 3, 11, 0, CUTC.snow); w.box(-4, 17, -1, -2, 17, 0, CUTC.snow); w.box(-1, 19, 1, 0, 19, 3, CUTC.snow);
    const bloom = (x: number, y: number, z: number, big: boolean) => { w.box(x, y, z, x + (big ? 2 : 1), y + 1, z + (big ? 2 : 1), CUTC.bloom); w.box(x, y + 2, z, x + 1, y + 2, z + 1, CUTC.bloomL); w.box(x + (big ? 2 : 1), y, z, x + (big ? 2 : 1), y, z + 1, CUTC.bloomD); };
    bloom(4, 18, -2, true); bloom(8, 16, -1, false); bloom(7, 13, 0, false);
    bloom(-7, 24, -2, true); bloom(-10, 22, -1, false); bloom(-3, 18, -2, false);
    bloom(-2, 24, 3, true); bloom(1, 20, 5, false); bloom(-1, 17, -1, false);
  },
  stoneLamp: w => {
    w.box(-3, 0, -3, 3, 1, 3, CUTC.stoneD); w.box(-2, 2, -2, 2, 2, 2, CUTC.stone); w.box(-1, 3, -1, 1, 9, 1, CUTC.stone); w.box(-1, 3, -1, -1, 9, 1, CUTC.stoneD);
    w.box(-3, 10, -3, 3, 10, 3, CUTC.stoneL); w.box(-2, 11, -2, 2, 15, 2, CUTC.stone);
    for (const [x0, z0, x1, z1] of [[-2, -1, -2, 1], [2, -1, 2, 1], [-1, -2, 1, -2], [-1, 2, 1, 2]]) w.box(x0, 12, z0, x1, 14, z1, CUTC.flame);
    w.box(-4, 16, -4, 4, 16, 4, CUTC.tile); w.box(-3, 17, -3, 3, 17, 3, CUTC.tileL); w.box(-1, 18, -1, 1, 19, 1, CUTC.tile);
    w.box(-4, 17, -4, 4, 17, -3, CUTC.snow); w.box(-4, 17, 3, -1, 17, 4, CUTC.snow);
  },
  flag: w => {
    w.box(-3, 0, -3, 2, 2, 2, COL.stone); w.box(-2, 3, -2, 1, 3, 1, COL.stoneL);
    w.box(-1, 0, -1, 0, 45, 0, COL.postD); w.box(-1, 44, -1, 0, 45, 0, MORE.iron); w.box(1, 43, -1, 10, 43, 0, COL.postD);
    // the Xiliang army's war flag: dark crimson, black-bordered, its lower edge torn into square tongues
    w.box(1, 20, 0, 9, 42, 0, CUTC.flag); w.box(1, 40, 0, 9, 42, 0, CUTC.flagD); w.box(9, 20, 0, 9, 42, 0, CUTC.flagD); w.box(1, 20, 0, 1, 42, 0, CUTC.flagD);
    w.box(4, 28, 0, 6, 35, 0, CUTC.flagL); w.box(3, 20, 0, 4, 24, 0, null); w.box(7, 20, 0, 9, 22, 0, null);
  },
  snag: w => {
    w.box(-2, 0, -2, 2, 1, 2, CUTC.char); w.box(-1, 2, -1, 1, 22, 1, CUTC.char); w.box(-1, 2, 1, 1, 14, 1, CUTC.charL); w.box(1, 6, -1, 1, 19, 0, CUTC.charD);
    w.box(2, 13, 0, 6, 14, 1, CUTC.char); w.box(5, 15, 0, 6, 20, 1, CUTC.char); w.box(-5, 9, -1, -2, 10, 0, CUTC.char); w.box(-5, 11, -1, -4, 14, 0, CUTC.charD);
    w.box(-1, 23, -1, 0, 27, 0, CUTC.char); w.box(1, 23, 0, 1, 24, 1, CUTC.charD);
    w.box(0, 4, 1, 0, 8, 1, CUTC.ember);   // one glowing crack, low on the camera side
  },
} satisfies Record<PropKind | 'stump' | 'palaceColumn' | 'palaceStump' | 'bambooSnow', (w: W) => void>;
function bambooVox(w: W, snow: boolean) {
  // three canes of unequal height, each a 2×2 shaft with a dark joint and a pale band every 7 cells and a thin tip; the leaves are a
  // few short sprigs near the top, each to one side (never a tier of plates round the cane — that reads as a fir tree)
  const canes: Array<[number, number, number, number]> = [[-3, -2, 46, 0], [2, -3, 39, 1], [0, 2, 32, 2]];
  for (const [x, z, h, k] of canes) {
    w.box(x, 0, z, x + 1, h - 4, z + 1, CUTC.cane); w.box(x, 0, z, x, h - 4, z, CUTC.caneL);
    for (let y = 6; y < h - 4; y += 7) w.box(x, y, z, x + 1, y, z + 1, CUTC.caneD);
    w.box(x, h - 3, z, x, h, z, CUTC.cane);
    // sprigs: [dx, dz, up from the tip] — a short flat blade out from the cane, its far half one cell lower (it droops)
    const sprigs: Array<[number, number, number]> = k === 0 ? [[1, 0, -3], [-1, 0, -8], [0, 1, -13], [0, -1, -6]] : k === 1 ? [[-1, 0, -3], [0, 1, -8], [1, 0, -12]] : [[0, -1, -3], [1, 0, -7], [-1, 0, -11]];
    for (const [dx, dz, up] of sprigs) {
      const y = h + up, c = up > -5 ? CUTC.leafL : up > -10 ? CUTC.leaf : CUTC.leafD, ax = dx !== 0;
      const x0 = dx > 0 ? x + 2 : dx < 0 ? x - 3 : x, z0 = dz > 0 ? z + 2 : dz < 0 ? z - 3 : z;
      w.box(x0, y, z0, x0 + (ax ? 2 : 1), y, z0 + (ax ? 1 : 2), c);
      const x1 = dx > 0 ? x0 + 3 : dx < 0 ? x0 - 3 : x0, z1 = dz > 0 ? z0 + 3 : dz < 0 ? z0 - 3 : z0;
      w.box(x1, y - 1, z1, x1 + (ax ? 2 : 1), y - 1, z1 + (ax ? 1 : 2), c);
      if (snow) w.box(x0, y + 1, z0, x0 + (ax ? 2 : 1), y + 1, z0 + (ax ? 1 : 2), CUTC.snow);
    }
    if (snow) w.box(x, h + 1, z, x, h + 1, z, CUTC.snow);
  }
}
const GEO = new Map<string, THREE.Mesh[]>();
function model(kind: keyof typeof BUILD, rot: 0 | 1 = 0) {
  if (rot) { const g = model(kind, 0); g.rotation.y = Math.PI / 2; const o = new THREE.Group(); o.add(g); return o; }
  if (!GEO.has(kind)) { const w = new VoxWorld(CELL); BUILD[kind](w); const ms = w.build({ rim: 0.3, edge: 0.16 }); for (const m of ms) m.geometry.translate(-CELL / 2 * 0, 0, 0); GEO.set(kind, ms); }
  const g = new THREE.Group(); for (const m of GEO.get(kind)!) { const c = new THREE.Mesh(m.geometry, m.material); c.updateMatrix(); c.matrixAutoUpdate = !OPT.staticMatrices; c.castShadow = m.castShadow; c.receiveShadow = true; g.add(c); } return g;
}
const COVER_GEO = new Map<string, THREE.Mesh[]>();
function coverModel(kind: CoverKind, rot: 0 | 1, rubble: boolean) {
  const key = kind + rot + (rubble ? 'r' : '');
  if (!COVER_GEO.has(key)) { const w = new VoxWorld(CELL); coverVox(w, kind, rot, rubble); COVER_GEO.set(key, w.build({ rim: 0.3, edge: 0.16, ground: true })); }
  const g = new THREE.Group(); for (const m of COVER_GEO.get(key)!) { const c = new THREE.Mesh(m.geometry, m.material); c.updateMatrix(); c.matrixAutoUpdate = !OPT.staticMatrices; c.castShadow = m.castShadow; c.receiveShadow = true; g.add(c); } return g;
}
/** shard colours per kind */
const SHARDS: Record<string, number[]> = { pot: [COL.clay, COL.clayD, COL.clayL], crate: [COL.wood, COL.woodD, COL.woodL], hay: [COL.straw, COL.strawD, COL.strawL], oil: [COL.oil, COL.oilD, COL.seal], pillar: [COL.post, COL.postD, COL.postL],
  fence: [COL.wood, COL.woodD, COL.postD], rack: [COL.wood, COL.postD, 0x6a6e78], banner: [0xd8b030, 0xa8841c, 0xa8302a], basket: [0xa07a44, 0x7a5a30, 0xc8b48a], sack: [0xc8b48a, 0x9a8662, 0xe0d0a0], lamp: [0xa8302a, 0xffc070, COL.postD],
  cover: [COL.stone, COL.stoneL, COL.woodD],
  bamboo: [CUTC.cane, CUTC.caneD, CUTC.leaf], plum: [CUTC.bark, CUTC.bloom, CUTC.bloomL], stoneLamp: [CUTC.stone, CUTC.stoneD, CUTC.tile], flag: [COL.postD, CUTC.flag, CUTC.flagD], snag: [CUTC.char, CUTC.charD, CUTC.charL] };

/** Physical voxel heights (m) of breakable props & covers — waist-high obstacles (< 1.2 m) can be cleanly vaulted over, and flat-topped blocks/plinths can be stood upon! */
const PROP_MAX_Y: Record<PropKind, number> = {
  pot: 0.78, crate: 0.72, hay: 0.88, oil: 0.95, basket: 0.58, sack: 0.68, fence: 0.92,
  rack: 1.28, lamp: 2.05, banner: 2.55, pillar: 2.95,
  bamboo: 3.1, plum: 1.75, stoneLamp: 1.4, flag: 3.2, snag: 1.9,
};
const STEPPABLE_PROP = new Set<PropKind>(['crate', 'hay', 'basket', 'sack']);
const COVER_MAX_Y: Partial<Record<CoverKind, number>> = {
  stones: 0.86, mill: 1.08, cart: 1.15, trough: 0.74, ding: 1.15, bollard: 1.15, chains: 0.96,
  barrels: 1.15, basin: 0.94, vaultChest: 1.06, columnBase: 0.76, columnStub: 0.96, charpile: 0.86,
  mooring: 0.86, bags: 0.92, raft: 0.58, boat: 1.08,
  // Tall architectural covers (well roof, stele slab, rockery spire, spirit screen, bronze camel, bellrack, mint press) stay full-height:
  well: 2.55, stele: 2.65, rockery: 2.05, screen: 2.35, camel: 2.25, streetCamel: 2.25, bellrack: 2.25, beast: 1.95, mintPress: 2.25,
};
const STEPPABLE_COVER = new Set<CoverKind>([
  'stones', 'mill', 'cart', 'trough', 'ding', 'bollard', 'chains', 'barrels', 'basin',
  'vaultChest', 'columnBase', 'columnStub', 'charpile', 'mooring', 'bags', 'raft', 'boat',
]);

interface Vis { p: BProp; g: THREE.Group; tilt: THREE.Group; solid: Solid; baseY: number; wob: { x: number; z: number; vx: number; vz: number }; fall: number; fuseT: number; fuseRing?: THREE.Mesh; fuseDisc?: THREE.Mesh; cover?: Cover; drop?: number; model?: 'palaceColumn' | 'bambooSnow'; stump?: THREE.Group;
  /** the model's own turn about y inside g (a fence / rack laid along z) */ yawIn?: number; /** a blade went through it: what stands is the lower part */ cut?: boolean }
interface FireVis { id: number; x: number; z: number; y: number; r: number; t: number; disc: THREE.Mesh; emit: number }

export interface BombAimTarget { x: number; z: number; prio: number }
const AIM_CHEV_GEO = (() => {
  const g = new THREE.BufferGeometry();
  // Crisp voxel-blocky forward-pointing amber chevron (points toward +z, zero smooth curves!)
  const pos = new Float32Array([
    0, 0, 0.28,  -0.24, 0, -0.04,  -0.12, 0, -0.14,  0, 0, 0.04,
    0.12, 0, -0.14,  0.24, 0, -0.04,
  ]);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex([0, 1, 3, 1, 2, 3, 0, 3, 5, 3, 4, 5]);
  return g;
})();
/** Crisp voxel-style square target frame on the ground (matches puzzles.ts CUE_GEO, strictly flat-edged!) */
const AIM_RING_GEO = (() => {
  const g = new THREE.BufferGeometry(), o = 0.56, i = 0.42;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    -o, 0, -o,  o, 0, -o,  o, 0, o,  -o, 0, o,
    -i, 0, -i,  i, 0, -i,  i, 0, i,  -i, 0, i,
  ]), 3));
  g.setIndex([0, 5, 1, 0, 4, 5, 1, 6, 2, 1, 5, 6, 2, 7, 3, 2, 6, 7, 3, 4, 0, 3, 7, 4]);
  return g;
})();
// ------------------------------------------------------------------ 12-05 一闪切景 / 撞穿
/** how a blade went through the props it felled in one call: its line on the floor (through (ox, oz) along (dx, dz)), its height there,
 *  the lean of its plane, which side of the line the plane falls to (± the line's left), and how fast the cut runs along it (0 = at once) */
interface Blade { dx: number; dz: number; ox: number; oz: number; y: number; tilt: number; side: number; wave: number; /** the still moment before the first of them lets go (s) */ hold: number }
type SliceDef = { sfx: 'wood' | 'stone' | 'bamboo' | 'cloth'; core: number; light?: number[]; /** it lands in this many pieces at most (a few big ones) */ bits?: number; /** falls the way it was hit and stays lying (the pillar) */ along?: boolean; /** cut this high whatever the blade's height */ low?: number };
/** what a blade cuts clean through, and the raw colour of the cut */
const SLICE: Partial<Record<BKind, SliceDef>> = {
  bamboo: { sfx: 'bamboo', core: 0xe6e2a6, light: [CUTC.leaf, CUTC.leafL, CUTC.leafD, CUTC.snow], bits: 9 },
  plum: { sfx: 'wood', core: 0xd8b48c, light: [CUTC.bloom, CUTC.bloomL, CUTC.bloomD, CUTC.snow], bits: 10 },
  stoneLamp: { sfx: 'stone', core: 0xc6c8cc, bits: 9 }, snag: { sfx: 'wood', core: 0x7a6654, bits: 7 },
  flag: { sfx: 'wood', core: 0xd8c098, light: [CUTC.flag, CUTC.flagD, CUTC.flagL], bits: 9 },
  banner: { sfx: 'wood', core: 0xd8c098, light: [MORE.yellow, MORE.yellowD, MORE.red] }, lamp: { sfx: 'wood', core: 0xd8c098 },
  fence: { sfx: 'wood', core: 0xd8c098 }, rack: { sfx: 'wood', core: 0xd8c098 }, crate: { sfx: 'wood', core: 0xdcc8a0 },
  hay: { sfx: 'cloth', core: 0xf0e2a4 }, pillar: { sfx: 'wood', core: 0xd4b088, along: true, low: 0.56 },
};
/** slender things a heavy cut fells at one stroke (the rest take their blows) */
const THIN = new Set<BKind>(['bamboo', 'flag', 'banner', 'lamp', 'plum', 'snag', 'fence', 'rack', 'hay', 'crate']);
/** what a body sent flying goes straight through (撞穿) */
const SOFT = new Set<BKind>(['fence', 'rack', 'banner', 'lamp', 'bamboo', 'flag', 'snag', 'plum', 'hay', 'crate', 'basket', 'sack', 'pot']);
const SOFT_COVER = new Set<CoverKind>(['screen']);
const CELLS = new Map<string, VCell[]>();
const cellsOf = (k: keyof typeof BUILD) => { let c = CELLS.get(k); if (!c) CELLS.set(k, c = recordCells(BUILD[k], CELL)); return c; };

export class Breakables {
  private readonly fallAxis = new THREE.Vector3();
  /** 12-05: the room's block pieces (act/blocks.ts) — with them a blade cuts props through instead of knocking them over */
  blocks: Blocks | null = null;
  private cuts = new WeakMap<BEvent, Blade>(); private through = new WeakMap<BEvent, { dir: [number, number]; sp: number }>();
  private tag(evs: BEvent[], p: BProp, b: Blade) {
    if (!this.blocks || p.stub || !SLICE[p.kind]) return false;
    let hit = false; for (const e of evs) if ((e.k === 'break' || e.k === 'topple') && e.p === p) { this.cuts.set(e, b); hit = true; }
    return hit;
  }
  logic = new BreakLogic(); root = new THREE.Group(); private vis = new Map<number, Vis>(); private fires: FireVis[] = [];
  groundAt: ((x: number, z: number) => number) | null = null;
  slideBlocked: ((x: number, z: number, r: number) => boolean) | null = null;
  /** Optional priority aim-assist targets (sealed barricades prio=2, foes prio=1) for intuitive bowling bomb launches. */
  bombAimTargets: (() => BombAimTarget[]) | null = null;
  /** Optional unpinned pressure-plate targets so chopping a pillar beside a plate snaps cleanly across it. */
  pillarSnapTargets: (() => Array<{ x: number; z: number }>) | null = null;
  private aimGroup: THREE.Group | null = null;
  private aimChevs: THREE.Mesh[] = [];
  private aimRing: THREE.Mesh | null = null;
  private aimT = 0;
  /** IDs of foreground props temporarily hidden during a close cutscene camera shot so banners/lamps/pillars never photobomb dialogue. */
  private cineHidden = new Set<number>();
  /** Active bomb currently showing an aim preview (and whether it is magnetically locked onto a sealed barricade). */
  aimedBomb: { prop: BProp; lockedBarricade: boolean; dir: [number, number] } | null = null;
  constructor(parent: THREE.Object3D, private solids: Solids) { parent.add(this.root); }
  /** Pots never move. Position survives changes to the order of the other props. */
  get brokenPots(): [number, number][] {
    return this.logic.props.filter(p => p.kind === 'pot' && p.state === 'gone').map(p => [p.x, p.z]);
  }
  restoreBrokenPots(spots: [number, number][]) {
    for (const { p, solid, g } of this.vis.values()) {
      if (p.kind !== 'pot' || !spots.some(([x, z]) => p.x === x && p.z === z)) continue;
      p.hp = 0; p.state = 'gone'; solid.on = false; this.root.remove(g);
    }
  }
  /** act-125: spawn an extra breakable prop at runtime (e.g. 陆逊江东火折 extra oil jars) */
  add(kind: PropKind, x: number, z: number) {
    const baseY = this.groundAt ? this.groundAt(x, z) : 0;
    const p = this.logic.add(kind, x, z), tilt = new THREE.Group(), g = new THREE.Group();
    tilt.add(model(kind, 0)); g.add(tilt); g.position.set(p.x, baseY, p.z);
    g.rotation.y = ((p.id * 2654435761) % 4) * (Math.PI / 2);
    this.root.add(g);
    const solid = this.solids.add({ kind: 'prop', shape: 'circle', x: p.x, z: p.z, r: p.r * 0.85, maxY: PROP_MAX_Y[kind], baseY, steppable: STEPPABLE_PROP.has(kind), slam: false, tag: p });
    this.vis.set(p.id, { p, g, tilt, solid, baseY, wob: { x: 0, z: 0, vx: 0, vz: 0 }, fall: -1, fuseT: 0 });
  }
  /** the room's props (from asm/arena.ts arenaPlan) */
  *buildSteps(list: ArenaPlan['props'], covers: Cover[] = [], detached = false) {
    this.clear();
    for (const it of list) {
      yield;
      const baseY = this.groundAt ? this.groundAt(it.x, it.z) : 0;
      const p = this.logic.add(it.kind, it.x, it.z), tilt = new THREE.Group(), g = new THREE.Group(), long = it.kind === 'fence' || it.kind === 'rack';
      tilt.add(model(it.model ?? it.kind, long ? (it.rot ?? 0) : 0)); g.add(tilt); g.position.set(p.x, baseY, p.z); if (!long) g.rotation.y = ((p.id * 2654435761) % 4) * (Math.PI / 2); this.root.add(g);
      // a fence / rack is a thin box along its length; the rest are round
      const maxY = PROP_MAX_Y[it.kind] ?? 1.0, steppable = STEPPABLE_PROP.has(it.kind);
      const solid = long ? this.solids.add({ kind: 'prop', shape: 'box', x: p.x, z: p.z, hx: it.rot ? 0.2 : (it.kind === 'fence' ? 0.85 : 0.5), hz: it.rot ? (it.kind === 'fence' ? 0.85 : 0.5) : 0.2, maxY, baseY, steppable, slam: true, tag: p })
        : this.solids.add({ kind: 'prop', shape: 'circle', x: p.x, z: p.z, r: p.r * 0.85, maxY, baseY, steppable, slam: it.kind === 'pillar', tag: p });
      this.vis.set(p.id, { p, g, tilt, solid, baseY, model: it.model, yawIn: long && it.rot ? Math.PI / 2 : 0, wob: { x: 0, z: 0, vx: 0, vz: 0 }, fall: -1, fuseT: 0 });
    }
    // act-20: the cover pieces break too — a solid box that crumbles to a lower heap after enough blows
    for (const cv of covers) {
      yield;
      const baseY = this.groundAt ? this.groundAt(cv.x, cv.z) : 0;
      const p = this.logic.add('cover', cv.x, cv.z, Math.max(cv.hx, cv.hz)), tilt = new THREE.Group(), g = new THREE.Group();
      tilt.add(coverModel(cv.kind, cv.rot, false)); g.add(tilt); g.position.set(cv.x, baseY, cv.z); this.root.add(g);
      const maxY = COVER_MAX_Y[cv.kind] ?? 1.15;
      const solid = this.solids.add({ kind: 'cover', shape: 'box', x: cv.x, z: cv.z, hx: cv.hx, hz: cv.hz, maxY, baseY, steppable: STEPPABLE_COVER.has(cv.kind), slam: true, tag: p });
      this.vis.set(p.id, { p, g, tilt, solid, baseY, wob: { x: 0, z: 0, vx: 0, vz: 0 }, fall: -1, fuseT: 0, cover: cv });
    }
    // Note: oil jars may slide dynamically when kicked, so keep oil jar matrices dynamic while batching static breakables
    this.root.userData.propBatch = true;
    if (!detached) batchActor(this.root);
  }
  /** Temporarily hide tall foreground breakable props (war banners, lanterns, pillars, tall covers) crossing the camera-to-subject cone during cutscenes. */
  setCutsceneClear(camPos: THREE.Vector3, subjects: THREE.Vector3[]) {
    this.restoreCutsceneClear();
    if (!subjects.length) return;
    for (const [id, v] of this.vis) {
      if (v.p.state !== 'idle' || !v.g.parent || !v.g.visible) continue;
      const maxY = (v.solid.maxY ?? 1.0) + v.baseY;
      if (maxY < 0.78) continue;
      const px = v.g.position.x, pz = v.g.position.z;
      const pr = Math.max(v.solid.r || 0, v.solid.hx || 0, v.solid.hz || 0, 0.35);
      let blocks = false;
      for (const tgt of subjects) {
        const abx = tgt.x - camPos.x, abz = tgt.z - camPos.z;
        const len2 = abx * abx + abz * abz;
        if (len2 < 0.25) continue;
        const u = ((px - camPos.x) * abx + (pz - camPos.z) * abz) / len2;
        if (u < -0.08 || u > 0.92) continue;
        const uc = Math.max(0, Math.min(1, u));
        const qx = camPos.x + abx * uc, qz = camPos.z + abz * uc;
        const lat = Math.hypot(px - qx, pz - qz);
        const rayY = camPos.y + ((tgt.y || 1.05) - camPos.y) * uc;
        // Near-lens foreground gets wider clearance because objects right in front of the camera fill the entire viewport!
        const conePad = pr + (uc < 0.45 ? 1.15 : 0.72);
        if (lat < conePad && maxY >= Math.min(rayY, 1.05) - 0.18) {
          blocks = true;
          break;
        }
      }
      if (blocks) {
        v.g.visible = false;
        this.cineHidden.add(id);
      }
    }
  }
  /** Restore any foreground breakables hidden by setCutsceneClear(). */
  restoreCutsceneClear() {
    if (!this.cineHidden.size) return;
    for (const id of this.cineHidden) {
      const v = this.vis.get(id);
      if (v && v.p.state === 'idle' && v.g.parent) v.g.visible = true;
    }
    this.cineHidden.clear();
  }
  contacts(batch: ContactBatch) {
    for (const v of this.vis.values()) {
      if (!v.g.parent || !v.g.visible) continue;
      const s = v.solid, x = v.g.position.x, z = v.g.position.z;
      const y = v.baseY + 0.028;
      if ((v.fall >= 0 || v.fall === -2) && v.p.fallDir) {
        const reach = Math.sqrt(Math.max(0, 1 - v.tilt.quaternion.w ** 2)) * 2 * v.tilt.quaternion.w * BTUNE.toppleLen / 2;
        batch.add(x + v.p.fallDir[0] * reach, z + v.p.fallDir[1] * reach,
          s.r + Math.abs(v.p.fallDir[0] * reach), s.r + Math.abs(v.p.fallDir[1] * reach), y);
      } else {
        // The old ellipse barely reached the collision boundary, leaving its
        // visible part hidden inside mills and carts. Keep a narrow soft foot.
        const rx = (s.hx || s.r) * 1.28 + 0.13, rz = (s.hz || s.r) * 1.28 + 0.13;
        batch.add(x, z, rx, rz, y);
      }
    }
  }
  private clearFuseVis(v: Vis) {
    if (v.fuseRing) { this.root.remove(v.fuseRing); v.fuseRing.geometry.dispose(); (v.fuseRing.material as THREE.Material).dispose(); v.fuseRing = undefined; }
    if (v.fuseDisc) { this.root.remove(v.fuseDisc); v.fuseDisc.geometry.dispose(); (v.fuseDisc.material as THREE.Material).dispose(); v.fuseDisc = undefined; }
  }
  private clearBombAim() {
    if (this.aimGroup) {
      for (const m of this.aimChevs) (m.material as THREE.Material).dispose();
      if (this.aimRing) (this.aimRing.material as THREE.Material).dispose();
      this.root.remove(this.aimGroup);
      this.aimGroup = null;
      this.aimChevs = [];
      this.aimRing = null;
    }
    this.aimedBomb = null;
  }
  /** Compute intuitive bowling launch direction for an oil jar: blends hero→jar billiard line with hero facing,
   *  then smoothly magnet-snaps onto any sealed wooden barricade (within ±38° & 10.5m) or foe (within ±22° & 9m) with clear sightline! */
  computeBombLaunchDir(p: BProp, heroX: number, heroZ: number, heroYaw: number): { dir: [number, number]; lockedBarricade: boolean; impactDist: number } {
    const fx = Math.sin(heroYaw), fz = Math.cos(heroYaw);
    let dx = p.x - heroX, dz = p.z - heroZ;
    const dl = Math.hypot(dx, dz);
    let bx = fx, bz = fz;
    if (dl > 0.25) {
      dx /= dl; dz /= dl;
      // When hero stands behind/beside the jar looking roughly toward it, blend billiard vector (65%) + facing (35%)!
      if (dx * fx + dz * fz > -0.25) {
        bx = dx * 0.65 + fx * 0.35;
        bz = dz * 0.65 + fz * 0.35;
        const bl = Math.hypot(bx, bz);
        if (bl > 1e-4) { bx /= bl; bz /= bl; } else { bx = fx; bz = fz; }
      }
    }
    let lockedBarricade = false;
    let lockedDist = 7.0;
    const tgts = this.bombAimTargets?.() ?? [];
    let bestScore = Infinity;
    let bestDir: [number, number] | null = null;
    for (const t of tgts) {
      const tx = t.x - p.x, tz = t.z - p.z;
      const dist = Math.hypot(tx, tz);
      const maxD = t.prio >= 2 ? 10.5 : 8.5;
      if (dist < 0.6 || dist > maxD) continue;
      const ux = tx / dist, uz = tz / dist;
      const dot = Math.max(-1, Math.min(1, ux * bx + uz * bz));
      const ang = Math.acos(dot);
      const maxAng = t.prio >= 2 ? 0.68 : 0.38; // ±39° generous snap onto sealed barricades X, ±22° onto foes
      if (ang > maxAng) continue;
      // Ensure clear line of sight up to ~1.4m before target center so we never magnet-snap into a solid room wall
      let blocked = false;
      if (this.slideBlocked && dist > 1.8) {
        const steps = Math.max(2, Math.floor((dist - 1.35) / 0.55));
        for (let i = 1; i <= steps; i++) {
          const u = (i / steps) * (dist - 1.35);
          if (this.slideBlocked(p.x + ux * u, p.z + uz * u, p.r * 0.7)) { blocked = true; break; }
        }
      }
      if (blocked) continue;
      const score = (t.prio >= 2 ? 0 : 100) + ang * 4.5 + dist * 0.25;
      if (score < bestScore) {
        bestScore = score;
        bestDir = [ux, uz];
        lockedBarricade = t.prio >= 2;
        lockedDist = dist;
      }
    }
    const dir: [number, number] = bestDir ?? [bx, bz];
    // Trace actual travel/impact distance for the live ground trajectory preview
    let impactDist = lockedBarricade ? Math.min(7.2, lockedDist) : 7.0;
    if (this.slideBlocked) {
      for (let d = 0.6; d <= 7.2; d += 0.35) {
        if (this.slideBlocked(p.x + dir[0] * d, p.z + dir[1] * d, p.r * 0.85)) {
          impactDist = Math.max(0.8, d);
          break;
        }
      }
    }
    return { dir, lockedBarricade, impactDist };
  }
  /** Live ground aim-arrow & landing ring when standing near an idle oil jar so players immediately know HOW & WHERE a slash launches it! */
  updateBombAim(heroPos: THREE.Vector3, heroYaw: number, dt: number, active: boolean) {
    this.aimT += dt;
    if (!active) {
      if (this.aimGroup) this.aimGroup.visible = false;
      this.aimedBomb = null;
      return;
    }
    let nearestOil: BProp | null = null;
    let bestD = 3.5;
    for (const p of this.logic.props) {
      if (p.kind !== 'oil' || p.state !== 'idle') continue;
      const d = Math.hypot(p.x - heroPos.x, p.z - heroPos.z);
      if (d < bestD) { bestD = d; nearestOil = p; }
    }
    if (!nearestOil) {
      if (this.aimGroup) this.aimGroup.visible = false;
      this.aimedBomb = null;
      return;
    }
    const { dir, lockedBarricade, impactDist } = this.computeBombLaunchDir(nearestOil, heroPos.x, heroPos.z, heroYaw);
    this.aimedBomb = { prop: nearestOil, lockedBarricade, dir };
    if (!this.aimGroup) {
      this.aimGroup = new THREE.Group();
      this.aimChevs = [];
      for (let i = 0; i < 5; i++) {
        const m = new THREE.Mesh(AIM_CHEV_GEO, new THREE.MeshBasicMaterial({ color: 0xffa83c, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
        m.renderOrder = 4;
        this.aimGroup.add(m);
        this.aimChevs.push(m);
      }
      this.aimRing = new THREE.Mesh(AIM_RING_GEO, new THREE.MeshBasicMaterial({ color: 0xffc848, transparent: true, opacity: 0.78, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      this.aimRing.renderOrder = 4;
      this.aimGroup.add(this.aimRing);
      this.root.add(this.aimGroup);
    }
    this.aimGroup.visible = true;
    const yaw = Math.atan2(dir[0], dir[1]);
    const col = lockedBarricade ? 0xffd258 : 0xff9a3c;
    const span = Math.max(1.2, impactDist - 0.35);
    for (let i = 0; i < this.aimChevs.length; i++) {
      const m = this.aimChevs[i];
      const u = ((i / this.aimChevs.length) + this.aimT * 0.95) % 1;
      const d = 0.55 + u * span;
      const px = nearestOil.x + dir[0] * d, pz = nearestOil.z + dir[1] * d;
      const gy = this.groundAt ? this.groundAt(px, pz) : 0;
      m.position.set(px, gy + 0.065, pz);
      m.rotation.y = yaw;
      const fade = Math.sin(u * Math.PI);
      const sc = (lockedBarricade ? 1.15 : 0.92) * (0.75 + 0.35 * fade);
      m.scale.set(sc, 1, sc);
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.setHex(col);
      mat.opacity = Math.min(0.95, 0.25 + 0.7 * fade);
    }
    if (this.aimRing) {
      const rx = nearestOil.x + dir[0] * impactDist, rz = nearestOil.z + dir[1] * impactDist;
      const gy = this.groundAt ? this.groundAt(rx, rz) : 0;
      this.aimRing.position.set(rx, gy + 0.06, rz);
      const pulse = 0.92 + 0.14 * Math.sin(this.aimT * (lockedBarricade ? 8 : 5));
      const baseSc = lockedBarricade ? 1.45 : 1.05;
      this.aimRing.scale.set(baseSc * pulse, 1, baseSc * pulse);
      const rm = this.aimRing.material as THREE.MeshBasicMaterial;
      rm.color.setHex(lockedBarricade ? 0xffe068 : 0xff8a2c);
      rm.opacity = lockedBarricade ? 0.88 : 0.58;
    }
  }
  private snapPillarDir(p: BProp, dir: [number, number]): [number, number] {
    if (p.kind !== 'pillar') return dir;
    const plates = this.pillarSnapTargets?.() ?? [];
    if (!plates.length) return dir;
    const dl = Math.hypot(dir[0], dir[1]) || 1;
    const ux = dir[0] / dl, uz = dir[1] / dl;
    let bestAng = 0.74; // ±42° magnetic topple snap onto an adjacent unpinned pressure plate!
    let snap: [number, number] | null = null;
    for (const pl of plates) {
      const tx = pl.x - p.x, tz = pl.z - p.z;
      const dist = Math.hypot(tx, tz);
      if (dist < 0.4 || dist > BTUNE.toppleLen + 0.55) continue;
      const px = tx / dist, pz = tz / dist;
      const ang = Math.acos(Math.max(-1, Math.min(1, px * ux + pz * uz)));
      if (ang < bestAng) { bestAng = ang; snap = [px, pz]; }
    }
    return snap ?? dir;
  }
  clear() {
    this.cineHidden.clear();
    this.clearBombAim();
    for (const v of this.vis.values()) { this.clearFuseVis(v); this.root.remove(v.g); if (v.stump) { this.root.remove(v.stump); v.stump = undefined; } } this.vis.clear();
    for (const f of this.fires) { this.root.remove(f.disc); (f.disc.material as THREE.Material).dispose(); } this.fires = [];
    this.logic.clear();
  }
  dispose() { this.clear(); this.root.parent?.remove(this.root); }
  /** a blow on every live prop the hero's arc touches (range, half angle about yaw); returns the events and prop damage */
  /** 11-18 定死的屋子: the room's puzzle pieces hear the hero's blows too (act/puzzles.ts — rope posts, hollow walls, bells) */
  onStrike: ((s: Strike) => void) | null = null;
  hitArc(from: THREE.Vector3, yaw: number, range: number, half: number, o: { src: BSrc; heavy?: boolean; cleave?: boolean }, targets: BTarget[]) {
    if (o.src === 'hero') this.onStrike?.({ k: 'arc', x: from.x, z: from.z, yaw, range, half });
    const fx = Math.sin(yaw), fz = Math.cos(yaw), out = { events: [] as BEvent[], damage: [] as BDamage[] };
    // (12-05: a swing's blade travels across her front; what it fells slides off away from her)
    const k = Math.min(range, 1.7) * 0.6, blade: Blade | null = o.src === 'hero' ? { dx: fz, dz: -fx, ox: from.x + fx * k, oz: from.z + fz * k, y: 1.05, tilt: 0.3, side: 1, wave: 0, hold: 0 } : null;
    for (const p of this.logic.near(from.x, from.z, range)) {
      if (p.state !== 'idle') continue;
      const dx = p.x - from.x, dz = p.z - from.z, l = Math.hypot(dx, dz), ang = Math.abs(Math.atan2(dx * fz - dz * fx, dx * fx + dz * fz));
      if (l > p.r + 0.4 && ang > half) continue;
      // Any hero melee slash launches an oil jar cleanly along the intuitive billiard/magnetic-aim vector!
      const slide = o.src === 'hero' && p.kind === 'oil' ? true : undefined;
      const dir: [number, number] = o.src === 'hero' && p.kind === 'oil'
        ? this.computeBombLaunchDir(p, from.x, from.z, yaw).dir
        : this.snapPillarDir(p, [fx, fz]);
      const res = this.logic.hit(p, { src: o.src, heavy: o.heavy, slide, cleave: o.cleave || (!!blade && !!o.heavy && THIN.has(p.kind)), dir }, targets);
      if (blade) this.tag(res.events, p, blade);
      this.merge(out, res);
    }
    return out;
  }
  /** a blow on every live prop inside a circle (a plunge, a kick, a dart, a body slammed/charged into it) */
  hitCircle(x: number, z: number, r: number, o: { src: BSrc; heavy?: boolean; slide?: boolean; crush?: boolean; skipHeavy?: boolean; dir: [number, number] }, targets: BTarget[]) {
    if (o.src === 'hero') this.onStrike?.({ k: 'circle', x, z, r });
    const out = { events: [] as BEvent[], damage: [] as BDamage[] };
    for (const p of this.logic.near(x, z, r)) {
      if (p.state !== 'idle') continue;
      if (o.skipHeavy && (p.kind === 'pillar' || p.kind === 'cover')) continue;
      const slide = o.slide ?? (o.src === 'hero' && p.kind === 'oil' ? true : undefined);
      const yaw = Math.atan2(o.dir[0], o.dir[1]);
      const dir: [number, number] = o.src === 'hero' && p.kind === 'oil'
        ? this.computeBombLaunchDir(p, x, z, yaw).dir
        : this.snapPillarDir(p, o.dir);
      this.merge(out, this.logic.hit(p, { ...o, slide, dir }, targets));
    }
    return out;
  }
  /** a blow on every live prop along a segment (the lunge, 穿风斩) */
  hitSeg(a: THREE.Vector3, b: THREE.Vector3, r: number, o: { src: BSrc; heavy?: boolean; slide?: boolean; /** 12-05 一闪: the blade goes clean through everything but cover */ cleave?: boolean }, targets: BTarget[]) {
    if (o.src === 'hero') this.onStrike?.({ k: 'seg', ax: a.x, az: a.z, bx: b.x, bz: b.z, r });
    const out = { events: [] as BEvent[], damage: [] as BDamage[] }, abx = b.x - a.x, abz = b.z - a.z, L2 = Math.max(1e-4, abx * abx + abz * abz), L = Math.sqrt(L2);
    const segYaw = Math.atan2(abx, abz);
    // (12-05: one plane for the whole stroke — everything it fells is cut along it, one after the other along the blade's way)
    const blade: Blade | null = o.src === 'hero' ? { dx: abx / L, dz: abz / L, ox: a.x, oz: a.z, y: 1.0, tilt: 0.6, side: 1, wave: 14, hold: 0.1 } : null;
    let left = 0, right = 0;
    for (const p of this.logic.props) {
      if (p.state !== 'idle') continue;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.z - a.z) * abz) / L2)), qx = a.x + abx * t, qz = a.z + abz * t;
      if (Math.hypot(p.x - qx, p.z - qz) > r + p.r) continue;
      const dir: [number, number] = o.src === 'hero' && p.kind === 'oil'
        ? this.computeBombLaunchDir(p, a.x, a.z, segYaw).dir
        : this.snapPillarDir(p, [abx / L, abz / L]);
      const res = this.logic.hit(p, { src: o.src, heavy: o.heavy, slide: o.slide ?? (o.src === 'hero' && p.kind === 'oil' ? true : o.heavy), cleave: o.cleave || (!!blade && !!o.heavy && THIN.has(p.kind)), dir }, targets);
      if (blade && this.tag(res.events, p, blade)) { const lat = (p.x - a.x) * -blade.dz + (p.z - a.z) * blade.dx; if (lat > 0.12) left++; else if (lat < -0.12) right++; }
      this.merge(out, res);
    }
    // the tops slide toward her line when everything stood on one side of it; otherwise toward the camera
    if (blade) blade.side = left && !right ? -1 : right && !left ? 1 : blade.dx < -0.2 ? -1 : 1;
    return out;
  }
  /** 12-05 撞穿: a body sent flying goes through what is low and wooden — it breaks at once and its bits are thrown on along the
   *  flight. Returns the events (present them as usual) and whether anything gave way */
  smashThrough(x: number, z: number, r: number, dir: [number, number], sp: number, targets: BTarget[]) {
    const out = { events: [] as BEvent[], damage: [] as BDamage[], broke: false, /** tall or long enough that going through it hurt */ hard: false };
    for (const p of this.logic.near(x, z, r)) {
      if (p.state !== 'idle') continue;
      const v = this.vis.get(p.id), soft = p.kind === 'cover' ? !!v?.cover && SOFT_COVER.has(v.cover.kind) : SOFT.has(p.kind);
      if (!soft) continue;
      if (p.kind === 'cover') p.hp = Math.min(p.hp, 2);
      const res = this.logic.hit(p, { src: 'slam', heavy: true, crush: true, dir }, targets);
      for (const e of res.events) if (e.k === 'break' && e.p === p) { this.through.set(e, { dir, sp }); out.broke = true; if (p.kind === 'cover' || (PROP_MAX_Y[p.kind as PropKind] ?? 0) > 0.9) out.hard = true; }
      this.merge(out, res);
    }
    return out;
  }
  /** is this solid something a flung body goes through? */
  soft(s: Solid) {
    const p = s.tag as BProp | undefined; if (!p || p.state !== 'idle') return false;
    return p.kind === 'cover' ? SOFT_COVER.has(this.vis.get(p.id)?.cover?.kind as CoverKind) : SOFT.has(p.kind);
  }
  /** cut a felled prop along the blade's plane: the lower part stays where it stood (one more blow clears it), the upper slides off */
  private sliceProp(p: BProp, b: Blade, dir: [number, number], topple: boolean): boolean {
    const v = this.vis.get(p.id), S = SLICE[p.kind], blocks = this.blocks; if (!v || !S || !blocks || v.cut || v.cover) return false;
    const key = (v.model ?? p.kind) as keyof typeof BUILD; if (!(key in BUILD)) return false;
    const H = PROP_MAX_Y[p.kind as PropKind] ?? 1, yawIn = v.yawIn ?? 0;
    // a stroke that runs along a line (一闪, 穿风斩): every prop it went through is cut on the same slant — the rising draw-cut, a
    // plane that climbs the way the blade went — at the same height; they all step back down their cuts at the same moment, hang
    // there with the cut showing, and then go over one after the other in the order she passed them: back along her wake and a
    // little out from the row, all alike, so that they lie side by side, clear of the stumps and never on her
    const run = b.wave > 0 && !S.along, lx = -b.dz * b.side, lz = b.dx * b.side;
    // otherwise the plane holds the blade's line and leans to one side of it (a felled pillar: it leans the way the pillar goes)
    const sx = S.along ? dir[0] : run ? -b.dx : lx, sz = S.along ? dir[1] : run ? -b.dz : lz, ct = Math.cos(b.tilt), st = Math.sin(b.tilt);
    const n = V3(sx * st, ct, sz * st);
    // how high the plane meets this prop: kept inside its middle, so there is something to slide off and something to stand
    let cutH = run ? 1.1 : b.y - (n.x * (p.x - b.ox) + n.z * (p.z - b.oz)) / n.y;
    cutH = S.low ?? Math.max(Math.max(0.24, H * 0.3), Math.min(Math.min(H * 0.7, H - 0.22), cutH));
    const along = run ? Math.min(0.6, Math.max(0, ((p.x - b.ox) * b.dx + (p.z - b.oz) * b.dz) / b.wave)) : 0, delay = b.hold;
    const light = S.light ? new Set(S.light) : null;
    const res = blocks.sliceCells({ cells: cellsOf(key), pos: V3(p.x, v.baseY, p.z), yaw: v.g.rotation.y + yawIn, n, at: V3(p.x, v.baseY + cutH, p.z), slide: V3(sx * ct, -st, sz * ct), delay,
      slip: run ? 0.24 : undefined, hang: 0.22 + along, fall: run ? V3(-b.dx * 0.87 + lx * 0.5, 0, -b.dz * 0.87 + lz * 0.5) : undefined, scatter: run ? 0.45 : undefined, maxBits: S.bits,
      core: c => coreOf(c, S.core, 0.72), fate: S.along ? 'rest' : 'shatter', light: light ? c => light.has(c) : undefined, sfx: S.sfx, heavy: S.along ? 1 : undefined });
    if (!res || !res.stump) return false;
    const holder = new THREE.Group(); holder.rotation.y = yawIn; holder.add(res.stump);
    v.tilt.clear(); v.tilt.rotation.set(0, 0, 0); v.tilt.add(holder); v.wob.x = v.wob.z = v.wob.vx = v.wob.vz = 0;
    v.cut = true; v.solid.maxY = res.cutY + 0.02;
    if (topple) { v.fall = -2; v.solid.r = BTUNE.stumpR; v.solid.steppable = true; cue('pillarFall', 0.9); }
    else { p.state = 'idle'; p.hp = 1; p.stub = true; p.fallDir = null; v.solid.steppable = STEPPABLE_PROP.has(p.kind as PropKind); }
    return true;
  }
  /** a flung body went through it: the whole prop breaks into its own blocks, thrown along the flight */
  private burstProp(p: BProp, t: { dir: [number, number]; sp: number }): boolean {
    const v = this.vis.get(p.id), blocks = this.blocks; if (!v || !blocks || v.cover || v.cut) return false;
    const key = (v.model ?? p.kind) as keyof typeof BUILD; if (!(key in BUILD)) return false;
    v.g.updateMatrixWorld(true);
    const m = v.g.matrixWorld.clone().multiply(new THREE.Matrix4().makeRotationY(v.yawIn ?? 0)), S = SLICE[p.kind], light = S?.light ? new Set(S.light) : null;
    blocks.debris.shatter(cellsOf(key), CELL, m, { dir: V3(t.dir[0], 0, t.dir[1]), kick: 2.4 + Math.min(3, t.sp * 0.3), up: 2.2, max: 16, floor: v.baseY, light: light ? c => light.has(c) : undefined });
    fxSmoke(V3(p.x, v.baseY + 0.5, p.z), 0x8a7a66, 4, { r: 0.4, spd: 1.6, up: 0.6, s: 0.32, life: 0.5, alpha: 0.4 });
    this.clearFuseVis(v); this.root.remove(v.g); v.solid.on = false;
    cue(p.kind === 'pot' ? 'potBreak' : p.kind === 'hay' || p.kind === 'sack' || p.kind === 'basket' ? 'hayBurst' : 'crateBreak', 0.9);
    return true;
  }
  private merge(a: { events: BEvent[]; damage: BDamage[] }, b: { events: BEvent[]; damage: BDamage[] }) { a.events.push(...b.events); a.damage.push(...b.damage); }

  /** Return fallen pillar segments [ax, az, bx, bz] for weighting down pressure plates. */
  fallenPillars(): Array<[number, number, number, number]> {
    const out: Array<[number, number, number, number]> = [];
    for (const p of this.logic.props) {
      if (p.kind === 'pillar' && p.state === 'fallen' && p.fallDir) {
        out.push([p.x, p.z, p.x + p.fallDir[0] * BTUNE.toppleLen, p.z + p.fallDir[1] * BTUNE.toppleLen]);
      }
    }
    return out;
  }

  /** Live idle oil jars in the room (for contextual puzzle prompts). */
  liveOils() {
    return this.logic.props.filter(p => p.kind === 'oil' && p.state === 'idle');
  }

  /** True if any non-gone oil jar currently exists within r meters of (x, z). */
  hasOilNear(x: number, z: number, r: number) {
    return this.logic.props.some(p => p.kind === 'oil' && p.state !== 'gone' && Math.hypot(p.x - x, p.z - z) < r);
  }

  /** Intact toppleable pillars still standing in the room (for plate-pinning hints). */
  intactPillars() {
    return this.logic.props.filter(p => p.kind === 'pillar' && p.state === 'idle');
  }

  /** Respawn a fresh backup oil jar at (x, z) so a sealed barricade puzzle can never soft-lock if the jar blew early. */
  spawnOil(x: number, z: number) {
    const baseY = this.groundAt ? this.groundAt(x, z) : 0;
    const p = this.logic.add('oil', x, z), tilt = new THREE.Group(), g = new THREE.Group();
    tilt.add(model('oil', 0)); g.add(tilt); g.position.set(p.x, baseY, p.z);
    g.rotation.y = ((p.id * 2654435761) % 4) * (Math.PI / 2);
    this.root.add(g);
    const maxY = PROP_MAX_Y.oil ?? 1.0;
    const solid = this.solids.add({ kind: 'prop', shape: 'circle', x: p.x, z: p.z, r: p.r * 0.85, maxY, baseY, steppable: false, slam: false, tag: p });
    this.vis.set(p.id, { p, g, tilt, solid, baseY, wob: { x: 0, z: 0, vx: 0, vz: 0 }, fall: -1, fuseT: 0 });
    fxSmoke(V3(x, baseY + 0.35, z), 0xd8c8a8, 6, { r: 0.35, spd: 0.9, up: 0.5, s: 0.25, life: 0.6, alpha: 0.45 });
    fxRing(V3(x, baseY + 0.05, z), 0xff9a3c, 1.1, { life: 0.65, width: 0.05 });
    cue('land', 0.4);
    return p;
  }

  /** advance the logic and the pictures; returns what the game must apply (damage to foes / hero, drops) */
  update(dt: number, targets: BTarget[]) {
    const res = this.logic.update(dt, targets, this.slideBlocked ?? undefined);
    for (const v of this.vis.values()) {
      // the wobble: a stiff damped spring (only for intact standing props; settled fallen pillars stay flat!)
      const o = v.wob; o.vx += (-180 * o.x - 10 * o.vx) * dt; o.vz += (-180 * o.z - 10 * o.vz) * dt; o.x += o.vx * dt; o.z += o.vz * dt;
      if (v.fall === -1) { v.tilt.rotation.x = o.x; v.tilt.rotation.z = o.z; }
      // a lit jar: sparks spit from the seal, it shivers (or arcs & spins along the ground when kicked!), its glow quickens + ground blast ring!
      if (v.p.state === 'fuse') {
        v.fuseT += dt;
        const sliding = Math.hypot(v.p.vx ?? 0, v.p.vz ?? 0) > 0.35;
        if (sliding) {
          const gy = this.groundAt ? this.groundAt(v.p.x, v.p.z) : 0;
          const arcU = Math.min(1, (v.p.slideDist ?? 0) / Math.max(1, v.p.slideMax ?? 5));
          const hopY = Math.sin(arcU * Math.PI) * 0.44;
          v.baseY = gy;
          v.solid.x = v.p.x; v.solid.z = v.p.z; v.solid.on = false;
          v.g.position.set(v.p.x, gy + hopY, v.p.z);
          v.tilt.rotation.x = v.fuseT * 11;
          v.g.updateMatrixWorld(true);
          if (v.fuseRing) { v.fuseRing.position.set(v.p.x, gy + 0.055, v.p.z); v.fuseRing.updateMatrix(); }
          if (v.fuseDisc) { v.fuseDisc.position.set(v.p.x, gy + 0.05, v.p.z); }
        }
        const curY = v.g.position.y;
        const top = V3(v.p.x, curY + 1.15, v.p.z);
        if (Math.random() < dt * (sliding ? 65 : 40)) fxSparks(top, 0xffb040, sliding ? 3 : 2, 2.6, { life: 0.3 } as never);
        if (Math.random() < dt * 8) fxSmoke(top, 0x3a3634, 1, { s: 0.16, up: 1.2, life: 0.6 });
        if (!sliding) v.tilt.rotation.z = Math.sin(v.fuseT * 60) * 0.04;
        fxGlow(top, 0xff7a20, 0.5 + 0.3 * Math.sin(v.fuseT * 30), 0.06, 2);
        const prog = Math.min(1, v.fuseT / Math.max(0.15, BTUNE.fuse));
        if (v.fuseRing) {
          const rm = v.fuseRing.material as THREE.MeshBasicMaterial;
          rm.opacity = 0.55 + 0.35 * Math.sin(v.fuseT * 28);
          rm.color.setHex(prog > 0.72 ? 0xffe066 : 0xff6e28);
        }
        if (v.fuseDisc) {
          v.fuseDisc.scale.setScalar(Math.max(0.08, prog));
          (v.fuseDisc.material as THREE.MeshBasicMaterial).opacity = 0.14 + 0.22 * prog;
        }
      }
      // a falling pillar: rotates about its foot toward its fall direction, slow then fast, with a bounce
      if (v.fall >= 0 && v.p.fallDir) {
        v.fall += dt; const k = Math.min(1, v.fall / 0.55), a = (Math.PI / 2) * (k * k) - (k >= 1 ? Math.sin(Math.min(1, (v.fall - 0.55) / 0.2) * Math.PI) * 0.06 : 0);
        v.tilt.rotation.set(0, 0, 0); v.g.rotation.set(0, 0, 0);
        this.fallAxis.set(v.p.fallDir[1], 0, -v.p.fallDir[0]); v.tilt.quaternion.setFromAxisAngle(this.fallAxis, a);
        if (v.fall >= 0.55 && v.fall - dt < 0.55) {
          const [dx, dz] = v.p.fallDir; for (let s = 0.6; s <= BTUNE.toppleLen; s += 0.7) fxSmoke(V3(v.p.x + dx * s, v.baseY + 0.2, v.p.z + dz * s), 0x8a7a6a, 2, { r: 0.4, spd: 1.6, up: 0.4, s: 0.4, life: 0.7 });
          shake(v.drop != null ? 0.08 : 0.28); cue(v.drop != null ? 'land' : 'wallSlam', v.drop != null ? 0.5 : 1.0);
          if (v.drop == null && !v.stump) {
            const st = model(v.model === 'palaceColumn' ? 'palaceStump' : 'stump');
            st.position.set(v.p.x, v.baseY, v.p.z);
            v.solid.maxY = 0.68; v.solid.steppable = true;
            this.root.add(st); v.stump = st;
          }
        }
        if (v.drop != null && v.fall > v.drop) { this.root.remove(v.g); v.fall = -2; v.drop = undefined; continue; }
        if (v.drop == null && v.fall > 0.85) {
          if (!v.stump) {
            const st = model(v.model === 'palaceColumn' ? 'palaceStump' : 'stump');
            st.position.set(v.p.x, v.baseY, v.p.z);
            v.solid.maxY = 0.68; v.solid.steppable = true;
            this.root.add(st); v.stump = st;
          }
          v.tilt.quaternion.setFromAxisAngle(this.fallAxis, Math.PI / 2);
          v.g.position.y = v.baseY - 0.08;
          v.fall = -2;
        }
      }
    }
    for (const f of [...this.fires]) {
      f.t -= dt; f.emit -= dt;
      const m = f.disc.material as THREE.MeshBasicMaterial; m.opacity = Math.min(1, f.t / 0.6) * (0.32 + 0.08 * Math.sin(f.t * 23));
      if (f.emit <= 0 && f.t > 0.3) { f.emit = 0.05; const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * f.r * 0.85, p = V3(f.x + Math.cos(a) * d, f.y + 0.08, f.z + Math.sin(a) * d); fxEmbers(p, 0xff8a2a, 2, { r: 0.12, up: 1.8, life: 0.7 }); if (Math.random() < 0.35) fxGlow(p.setY(f.y + 0.3), 0xff6a1a, 0.7, 0.25, 2.2); }
    }
    this.present(res.events);
    return res;
  }
  /** turn the logic's events into pictures and sounds (also called for the events a blow returned) */
  present(evs: BEvent[]) {
    for (const e of evs) {
      if ((e.k === 'break' || e.k === 'topple') && this.blocks) {
        const b = this.cuts.get(e); if (b && this.sliceProp(e.p, b, e.dir, e.k === 'topple')) continue;
        const t = e.k === 'break' ? this.through.get(e) : undefined; if (t && this.burstProp(e.p, t)) continue;
      }
      if (e.k === 'hit') { const v = this.vis.get(e.p.id); const by = v?.baseY ?? (this.groundAt ? this.groundAt(e.p.x, e.p.z) : 0); if (v) { const k = e.p.kind === 'cover' ? 1.2 : 5; v.wob.vx += e.dir[1] * k; v.wob.vz -= e.dir[0] * k; } fxChips(V3(e.p.x, by + 0.6, e.p.z), SHARDS[e.p.kind], 4, { dir: V3(e.dir[0], 0.3, e.dir[1]), speed: 3 }); cue(e.p.kind === 'hay' ? 'hayBurst' : 'crateBreak', 0.4); }
      else if (e.k === 'break' && e.p.kind === 'cover') {
        // a cover piece crumbles: the heap replaces it, a burst of blocks and dust, it still stands in the way (smaller)
        const v = this.vis.get(e.p.id); if (!v || !v.cover) continue;
        this.root.remove(v.g); const g = new THREE.Group(), t = new THREE.Group(); t.add(coverModel(v.cover.kind, v.cover.rot, true)); g.add(t); g.position.copy(v.g.position); this.root.add(g); v.g = g; v.tilt = t;
        v.solid.hx *= BTUNE.rubbleK; v.solid.hz *= BTUNE.rubbleK; v.solid.r *= BTUNE.rubbleK; v.solid.maxY = 0.45; v.solid.steppable = true;
        const at = V3(e.p.x, v.baseY + 0.6, e.p.z);
        for (let i = 0; i < 16; i++) { const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 3; addBlock(at.clone().add(V3(Math.cos(a) * 0.3, Math.random() * 0.6, Math.sin(a) * 0.3)), { size: 0.08 + Math.random() * 0.1, v: V3(Math.cos(a) * sp + e.dir[0] * 2, 2 + Math.random() * 3.5, Math.sin(a) * sp + e.dir[1] * 2), col: SHARDS.cover[i % 3], glow: false, debris: true, grav: 14, floor: v.baseY + 0.03, spin: 6, life: 1.8, shrink: 0.5 }); }
        fxSmoke(at, 0x8a7a6a, 10, { r: 0.8, spd: 1.8, up: 0.8, s: 0.5, life: 0.9, alpha: 0.5 }); shake(0.3); cue('pillarFall', 0.7); cue('wallSlam', 0.8);
      }
      else if (e.k === 'break' && !this.vis.get(e.p.id)?.cut && (e.p.kind === 'banner' || e.p.kind === 'lamp' || e.p.kind === 'fence' || e.p.kind === 'rack' || e.p.kind === 'bamboo' || e.p.kind === 'flag' || e.p.kind === 'snag' || e.p.kind === 'plum')) {
        // tall / long things fall over the way they were hit, then go
        const v = this.vis.get(e.p.id); if (!v) continue; v.solid.on = false; e.p.fallDir = e.dir; v.fall = 0; v.drop = 1.6;
        fxChips(V3(e.p.x, v.baseY + 0.8, e.p.z), SHARDS[e.p.kind], 8, { dir: V3(e.dir[0], 0.3, e.dir[1]), speed: 3 }); cue(e.p.kind === 'banner' ? 'swish' : 'crateBreak', 0.8);
      }
      else if (e.k === 'break') {
        const v = this.vis.get(e.p.id); const by = v?.baseY ?? (this.groundAt ? this.groundAt(e.p.x, e.p.z) : 0); if (v) { this.root.remove(v.g); v.solid.on = false; }
        const at = V3(e.p.x, by + 0.4, e.p.z), cols = SHARDS[e.p.kind];
        for (let i = 0; i < (e.p.kind === 'hay' ? 6 : 10); i++) { const a = Math.random() * Math.PI * 2, s = 1.5 + Math.random() * 2.5; addBlock(at.clone().add(V3(Math.cos(a) * 0.15, Math.random() * 0.4, Math.sin(a) * 0.15)), { size: 0.06 + Math.random() * 0.07, v: V3(Math.cos(a) * s + e.dir[0] * 2, 2 + Math.random() * 3, Math.sin(a) * s + e.dir[1] * 2), col: cols[i % cols.length], glow: false, debris: true, grav: 14, floor: by + 0.03, spin: 8, life: 1.4 + Math.random() * 0.6, shrink: 0.4 }); }
        if (e.p.kind === 'hay') { fxSmoke(at, 0xd8c890, 6, { r: 0.5, spd: 1.4, up: 0.8, s: 0.35, life: 0.8, alpha: 0.4 }); fxChips(at, cols, 12, { speed: 3, up: 3, size: 0.05 }); }
        else fxSmoke(at, 0x7a6a5a, 3, { r: 0.3, spd: 1.2, up: 0.5, s: 0.3, life: 0.5 });
        cue(e.p.kind === 'pot' || e.p.kind === 'stoneLamp' ? 'potBreak' : e.p.kind === 'hay' || e.p.kind === 'basket' || e.p.kind === 'sack' ? 'hayBurst' : 'crateBreak', 0.8);
      }
      else if (e.k === 'fuse') {
        const v = this.vis.get(e.p.id);
        if (v) {
          v.fuseT = 0;
          if (e.p.vx || e.p.vz) v.solid.on = false;
          this.clearFuseVis(v);
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(BTUNE.boomR - 0.11, BTUNE.boomR, 32).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0xff6e28, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
          );
          ring.position.set(e.p.x, v.baseY + 0.055, e.p.z); ring.renderOrder = 3; this.root.add(ring); v.fuseRing = ring;
          const disc = new THREE.Mesh(
            new THREE.CircleGeometry(BTUNE.boomR, 28).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0xff5a1a, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
          );
          disc.position.set(e.p.x, v.baseY + 0.05, e.p.z); disc.scale.setScalar(0.1); disc.renderOrder = 2; this.root.add(disc); v.fuseDisc = disc;
        }
        cue('fuse', 0.8);
      }
      else if (e.k === 'boom') {
        const v = this.vis.get(e.p.id); const by = v?.baseY ?? (this.groundAt ? this.groundAt(e.x, e.z) : 0); if (v) { this.clearFuseVis(v); this.root.remove(v.g); v.solid.on = false; }
        const at = V3(e.x, by + 0.6, e.z);
        fxImpact(at, 0xff7a2a, 2.6, { chips: SHARDS.oil, stop: false });
        fxRing(V3(e.x, by + 0.05, e.z), 0xffb060, e.r, { life: 0.45, width: 0.4, bright: 2.2 } as never);
        fxSmoke(at, 0x2e2a28, 10, { r: 1.0, spd: 2.6, up: 1.6, s: 0.6, life: 1.2, alpha: 0.5 });
        fxEmbers(at, 0xff9a3a, 18, { r: 1.2, up: 3, life: 1.2 }); cue('boom', 1); cue('fire', 0.8);
      }
      else if (e.k === 'fire') {
        const fy = this.groundAt ? this.groundAt(e.f.x, e.f.z) : 0;
        const disc = new THREE.Mesh(new THREE.CircleGeometry(e.f.r, 8, Math.PI / 8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
        disc.position.set(e.f.x, fy + 0.04, e.f.z); disc.renderOrder = 2; this.root.add(disc);
        this.fires.push({ id: e.f.id, x: e.f.x, z: e.f.z, y: fy, r: e.f.r, t: e.f.t, disc, emit: 0 });
      }
      else if (e.k === 'fireEnd') { const i = this.fires.findIndex(f => f.id === e.f.id); if (i >= 0) { const f = this.fires[i]; this.root.remove(f.disc); (f.disc.material as THREE.Material).dispose(); f.disc.geometry.dispose(); this.fires.splice(i, 1); } }
      else if (e.k === 'topple') { const v = this.vis.get(e.p.id); if (v) { v.fall = 0; v.solid.r = BTUNE.stumpR; } cue('pillarFall', 1); }
    }
  }
  /** 11-18: a patch of fire set on the floor by a foe (the 纵火兵's jar, 阎虎's molten iron): the same fire as a burst jar's — it burns
   *  her, the foes and lights the oil jars it touches. Returns the logic's fire (its id ends it early) */
  ignite(x: number, z: number, r: number, t: number) {
    const f = this.logic.ignite(x, z, r, t); this.present([{ k: 'fire', f }]); return f;
  }
  /** a lit jar or a burning patch near a point (the bot keeps away from them) */
  danger(x: number, z: number, r: number) { return this.logic.props.some(p => p.state === 'fuse' && Math.hypot(p.x - x, p.z - z) < BTUNE.boomR + r) || this.logic.fires.some(f => Math.hypot(f.x - x, f.z - z) < f.r + r); }
}
