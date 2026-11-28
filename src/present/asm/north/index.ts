// 北出官道（第二入口）8 个全新专属场景地点注册（与南门 5 关地貌、色调、建筑、灯光全面拉开差距）：
//   北一：nr1_post（荒驿官道）、nr1_yard（捉夫囚营 · 首领场）
//   北二：nr2_mire（毒雾药谷）、nr2_kiln（百草丹炉台 · 首领场）
//   北三：nr3_camp（铁甲军寨）、nr3_forge（虎贲点将台 · 首领场）
//   北四：nr4_pass（函谷雪关）、nr4_board（函谷玄台大棋盘 · 首领场）
import { CELL } from '../../bestiary/kit';
import { PLAY } from '../../scenes/props';
import type { Ctx } from '../../scenes/stage';
import { moodFor } from '../sky';
import type { Locale } from '../types';
import { ARENA_LOOK } from '../arena';
import {
  NR, makeFrame, paintGround, flagstone, northInfill,
  buildBeaconTower, buildPrisonCage, buildBannerPole,
  buildAlchemyCauldron, buildHerbRack,
  buildBaipiRack, buildWarDrum,
  buildGoStonePillar,
} from './north_kit';

// ------------------------------------------------------------------ 1. 北一 · 荒驿官道 & 捉夫囚营
function nr1Floor(c: Ctx) {
  paintGround(c, (X, Z, x, z) => {
    const inRoad = Math.abs(x) <= 3.6;
    if (inRoad) return flagstone(X, Z, 22, 18, NR.ochreL, NR.ochreD, NR.ochre);
    if (x < PLAY.x0 - 1 || x > PLAY.x1 + 1 || z < PLAY.z0 - 1 || z > PLAY.z1 + 1) return NR.earthD;
    return flagstone(X, Z, 26, 26, NR.ochre, NR.earthD, NR.earthW);
  });
}

function nr1Far(boss: boolean) {
  return (c: Ctx) => {
    const zBack = PLAY.z0 - 4.2;
    const B = makeFrame(c.w, 0, zBack);
    // 塞北官驿夯土长墙 + 双烽火台 + 捉夫营牌楼
    B(-180, 0, -18, 180, 26, 6, NR.earthW);
    B(-180, 0, -18, 180, 5, 6, NR.earthD);
    B(-180, 27, -18, 180, 28, 6, NR.ochreL);
    // 中央官驿木牌楼与猩红捉夫令旗
    for (const s of [-1, 1]) {
      B(s * 24 - 2, 0, 8, s * 24 + 2, 42, 12, NR.postWoodD);
      buildBannerPole(B, s * 38, 10, NR.flagRed, NR.gold, 44);
      buildBeaconTower(c, B, s * 86, -4, 0, zBack, true);
    }
    B(-32, 34, 7, 32, 39, 13, NR.postWood);
    B(-36, 40, 6, 36, 43, 14, NR.flagRedD);
    B(-34, 44, 7, 34, 45, 13, NR.ochreL);
    if (boss) {
      // 捉夫囚营专属：两侧关押流民木囚笼 + 熊熊火盆
      for (const s of [-1, 1]) {
        buildPrisonCage(B, s * 56, 12);
        B(s * 18 - 3, 0, 14, s * 18 + 3, 5, 20, NR.ironD);
        B(s * 18 - 2, 6, 15, s * 18 + 2, 9, 19, NR.fire, 1);
        c.light([s * 18 * CELL, 11 * CELL, zBack + 17 * CELL], 0xff983c, 3.4, 9.0);
      }
    }
    // 两侧官驿箭楼远景
    for (const side of [-1, 1]) {
      const lx = side < 0 ? PLAY.x0 - 4.4 : PLAY.x1 + 4.4;
      const S = makeFrame(c.w, lx, -2);
      buildPrisonCage(S, 0, -34);
      buildBannerPole(S, 0, 12, NR.flagRed, NR.gold, 38);
    }
  };
}

// ------------------------------------------------------------------ 2. 北二 · 毒雾药谷 & 百草丹炉台
function nr2Floor(c: Ctx) {
  paintGround(c, (X, Z, x, z) => {
    if (x < PLAY.x0 - 1 || x > PLAY.x1 + 1 || z < PLAY.z0 - 1 || z > PLAY.z1 + 1) return NR.mireStoneD;
    const edgeGlow = Math.abs(Math.abs(x) - 10.5) < 0.25 && ((Z & 7) < 3);
    if (edgeGlow) return NR.venomD;
    return flagstone(X, Z, 20, 20, NR.mireStone, NR.mireStoneD, NR.mireStoneL);
  });
}

function nr2Far(boss: boolean) {
  return (c: Ctx) => {
    const zBack = PLAY.z0 - 4.6;
    const B = makeFrame(c.w, 0, zBack);
    // 阴森青灰药谷石崖背墙
    B(-190, 0, -24, 190, 34, 4, NR.mireStoneD);
    B(-190, 22, -22, 190, 36, 5, NR.mireStone);
    // 巨型青铜炼丹毒炉阵（正中巨鼎 + 两侧副炉 + 晾药竹棚）
    buildAlchemyCauldron(c, B, 0, 10, 0, zBack, true);
    for (const s of [-1, 1]) {
      buildAlchemyCauldron(c, B, s * 62, 8, 0, zBack, boss);
      buildHerbRack(B, s * 34, 12);
    }
    if (boss) {
      // 百草丹炉高台：高耸黑青石坛 + 碧绿毒焰灯柱
      B(-46, 0, -6, 46, 14, 20, NR.mireStoneD);
      B(-44, 15, -4, 44, 16, 18, NR.mireStoneL);
      for (const s of [-1, 1]) {
        B(s * 42 - 2, 17, 14, s * 42 + 2, 34, 18, NR.bronzeD);
        B(s * 42 - 2, 35, 14, s * 42 + 2, 38, 18, NR.venomL, 1);
        c.light([s * 42 * CELL, 40 * CELL, zBack + 16 * CELL], 0x52f084, 3.6, 10.0);
      }
    }
    // 全场幽绿毒雾微粒氛围
    c.ambient({ kind: 'dust', color: 0x5ae87e, rate: 4.5, area: { x0: PLAY.x0 - 3, x1: PLAY.x1 + 3, z0: PLAY.z0 - 3, z1: PLAY.z1 + 3 }, y: [0.15, 2.2] });
  };
}

// ------------------------------------------------------------------ 3. 北三 · 铁甲军寨 & 虎贲点将台
function nr3Floor(c: Ctx) {
  paintGround(c, (X, Z, x, z) => {
    if (x < PLAY.x0 - 1 || x > PLAY.x1 + 1 || z < PLAY.z0 - 1 || z > PLAY.z1 + 1) return NR.ironStoneD;
    // 演武场中央鎏金中轴线与方阵地砖
    if (Math.abs(x) <= 0.22 || Math.abs(Math.abs(x) - 4.4) <= 0.14) return NR.goldD;
    return flagstone(X, Z, 22, 22, NR.ironStone, NR.ironStoneD, NR.ironStoneL);
  });
}

function nr3Far(boss: boolean) {
  return (c: Ctx) => {
    const zBack = PLAY.z0 - 4.5;
    const B = makeFrame(c.w, 0, zBack);
    // 玄铁重甲军寨辕门城垣
    B(-190, 0, -20, 190, 32, 6, NR.ironStoneD);
    B(-190, 28, -20, 190, 32, 7, NR.iron);
    B(-190, 33, -20, 190, 34, 7, NR.goldD);
    // 寒山百辟刀兵架 + 虎贲黑金大纛
    for (const s of [-1, 1]) {
      buildBaipiRack(B, s * 34, 14);
      buildBannerPole(B, s * 56, 12, NR.ironD, NR.gold, 48);
      buildWarDrum(B, s * 78, 12);
    }
    if (boss) {
      // 虎贲点将台：黑铁鎏金三层帅台 + 双烈焰铁炬
      B(-36, 0, -6, 36, 18, 16, NR.ironD);
      B(-34, 19, -4, 34, 20, 14, NR.gold);
      B(-22, 21, -2, 22, 36, 10, NR.iron);
      B(-26, 37, -4, 26, 40, 12, NR.goldD);
      for (const s of [-1, 1]) {
        B(s * 24 - 2, 21, 12, s * 24 + 2, 34, 16, NR.ironL);
        B(s * 24 - 2, 35, 12, s * 24 + 2, 38, 16, NR.fire, 1);
        c.light([s * 24 * CELL, 40 * CELL, zBack + 14 * CELL], 0xffa642, 4.2, 11.0);
      }
    }
  };
}

// ------------------------------------------------------------------ 4. 北四 · 函谷雪关 & 函谷玄台大棋盘
function nr4Floor(boss: boolean) {
  return (c: Ctx) => {
    paintGround(c, (X, Z, x, z) => {
      if (x < PLAY.x0 - 0.8 || x > PLAY.x1 + 0.8 || z < PLAY.z0 - 0.8 || z > PLAY.z1 + 1.2) return NR.snowD;
      if (boss) {
        // 函谷玄台大棋盘：2.2m 宏大黑白大理石纵横格 + 中央鎏金楚河线 + 星位金点！
        const cell = 28;
        const bx = Math.floor((X + 512) / cell), bz = Math.floor((Z + 512) / cell);
        const ox = ((X + 512) % cell), oz = ((Z + 512) % cell);
        if (Math.abs(Z) <= 2) return NR.gold; // 楚河金线
        if (ox === 0 || oz === 0) return NR.goldD;
        // 星位金点
        if (Math.abs(ox - 14) <= 1 && Math.abs(oz - 14) <= 1 && ((bx + bz) % 2 === 0)) return NR.gold;
        return ((bx + bz) & 1) === 0 ? 0x161822 : 0xe4eaf4;
      }
      // 雪压函谷雄关黑石坪
      const isAisle = Math.abs(x) <= 3.2;
      if (isAisle) return flagstone(X, Z, 24, 20, NR.marbleD, NR.obsL, NR.obs);
      return flagstone(X, Z, 28, 28, NR.obsL, NR.obsD, NR.snowD);
    });
  };
}

function nr4Far(boss: boolean) {
  return (c: Ctx) => {
    const zBack = PLAY.z0 - 4.8;
    const B = makeFrame(c.w, 0, zBack);
    // 函谷雄关雪压黑曜石长垣与雉堞
    B(-200, 0, -24, 200, 38, 6, NR.obs);
    B(-200, 39, -24, 200, 41, 6, NR.snow);
    for (let x = -180; x <= 180; x += 22) {
      B(x, 42, 0, x + 10, 48, 6, NR.obsL);
      B(x, 49, 0, x + 10, 50, 6, NR.snow);
    }
    // 四尊黑白巨石棋子柱 + 鎏金玄台主阙
    buildGoStonePillar(c, B, -74, 12, 0, zBack, false);
    buildGoStonePillar(c, B, -36, 14, 0, zBack, true);
    buildGoStonePillar(c, B, 36, 14, 0, zBack, false);
    buildGoStonePillar(c, B, 74, 12, 0, zBack, true);
    if (boss) {
      // 太尉玄台天子棋案高阙
      B(-26, 0, -6, 26, 46, 10, NR.obsD);
      B(-28, 36, -8, 28, 39, 12, NR.gold);
      B(-24, 47, -8, 24, 52, 12, NR.obsL);
      B(-26, 53, -8, 26, 55, 12, NR.snow);
      // 殿门暖金龙灯
      for (const s of [-1, 1]) {
        B(s * 16 - 2, 10, 12, s * 16 + 2, 22, 15, NR.goldD);
        B(s * 16 - 1, 23, 12, s * 16 + 1, 27, 15, NR.fireL, 1);
        c.light([s * 16 * CELL, 28 * CELL, zBack + 14 * CELL], 0xffd28a, 4.0, 12.0);
      }
    }
  };
}

// ------------------------------------------------------------------ Register Arena Styles & 8 Brand-New Locales
ARENA_LOOK.nr1_post  = { style: 'earth',    covers: ['cart', 'trough', 'stones'], smalls: ['crate', 'sack', 'pot'], banners: 0, lamps: 1, oil: 2, pillars: 0, fences: 2, racks: 1 };
ARENA_LOOK.nr1_yard  = { style: 'stockade', covers: ['cart', 'barrels', 'stones'], smalls: ['crate', 'sack'], banners: 0, lamps: 2, oil: 1, pillars: 0, fences: 2, racks: 1 };
ARENA_LOOK.nr2_mire  = { style: 'sandbag',  covers: ['stones', 'basin', 'barrels'], smalls: ['pot', 'basket'], banners: 0, lamps: 0, oil: 1, pillars: 0, fences: 0, racks: 0 };
ARENA_LOOK.nr2_kiln  = { style: 'brick',    covers: ['ding', 'basin', 'stones'], smalls: ['pot', 'basket'], banners: 0, lamps: 0, oil: 1, pillars: 0, fences: 0, racks: 0 };
ARENA_LOOK.nr3_camp  = { style: 'stockade', covers: ['barrels', 'chains', 'bollard'], smalls: ['crate', 'pot'], banners: 0, lamps: 2, oil: 2, pillars: 0, fences: 1, racks: 2 };
ARENA_LOOK.nr3_forge = { style: 'palace',   covers: ['ding', 'bollard', 'chains'], smalls: ['crate', 'pot'], banners: 0, lamps: 2, oil: 1, pillars: 0, fences: 0, racks: 2 };
ARENA_LOOK.nr4_pass  = { style: 'plaster',  covers: ['stele', 'rockery', 'basin'], smalls: ['pot', 'crate'], banners: 0, lamps: 2, oil: 1, pillars: 0, fences: 0, racks: 0 };
ARENA_LOOK.nr4_board = { style: 'plaster',  covers: ['stele', 'ding'], smalls: ['pot'], banners: 0, lamps: 2, oil: 0, pillars: 0, fences: 0, racks: 0 };

const mN1 = moodFor('dusk', 'autumn', 'mist');
const mN2 = moodFor('night', 'winter', 'mist');
const mN3 = moodFor('night', 'autumn', 'clear');
const mN4 = moodFor('night', 'winter', 'snow');

export const nr1Post: Locale = {
  id: 'nr1_post', name: '荒驿官道', theme: 'north',
  layouts: ['axis'], landmarks: [], groups: [],
  seasons: ['autumn'], times: ['dusk'], weathers: ['mist'],
  mood: { ...mN1, bg: 0x3b2d22, fog: 0x523f2e, fogD: 0.013, hemiSky: 0xdcb486, hemiGround: 0x6a4e36, key: 0xffb874, keyI: 1.05, exposure: 1.15 },
  floor: nr1Floor, far: nr1Far(false), infill: northInfill('n1'),
};
export const nr1Yard: Locale = {
  id: 'nr1_yard', name: '捉夫囚营', theme: 'north',
  layouts: ['axis'], landmarks: [], groups: [],
  seasons: ['autumn'], times: ['dusk'], weathers: ['mist'],
  mood: { ...mN1, bg: 0x32241c, fog: 0x483428, fogD: 0.014, hemiSky: 0xd4a474, hemiGround: 0x5c402c, key: 0xffa860, keyI: 1.0, exposure: 1.14 },
  floor: nr1Floor, far: nr1Far(true), infill: northInfill('n1'),
};
export const nr2Mire: Locale = {
  id: 'nr2_mire', name: '毒雾药谷', theme: 'north',
  layouts: ['axis'], landmarks: [], groups: [],
  seasons: ['winter'], times: ['night'], weathers: ['mist'],
  mood: { ...mN2, bg: 0x13221b, fog: 0x1b3326, fogD: 0.018, mistA: 0.34, hemiSky: 0x76b492, hemiGround: 0x2a4236, moon: 0x90e0b0, moonI: 0.9, key: 0x7ce6a0, keyI: 0.55, exposure: 1.18 },
  floor: nr2Floor, far: nr2Far(false), infill: northInfill('n2'),
};
export const nr2Kiln: Locale = {
  id: 'nr2_kiln', name: '百草丹炉台', theme: 'north',
  layouts: ['axis'], landmarks: [], groups: [],
  seasons: ['winter'], times: ['night'], weathers: ['snow'],
  mood: { ...mN2, bg: 0x12201b, fog: 0x192e24, fogD: 0.016, mistA: 0.28, hemiSky: 0x7cb89a, hemiGround: 0x2c4238, moon: 0xa6e4c4, moonI: 0.95, key: 0x80e8a8, keyI: 0.6, exposure: 1.2 },
  floor: nr2Floor, far: nr2Far(true), infill: northInfill('n2'),
};
export const nr3Camp: Locale = {
  id: 'nr3_camp', name: '铁甲军寨', theme: 'north',
  layouts: ['axis'], landmarks: [], groups: [],
  seasons: ['autumn'], times: ['night'], weathers: ['clear'],
  mood: { ...mN3, bg: 0x181924, fog: 0x242230, fogD: 0.014, hemiSky: 0x8c96b4, hemiGround: 0x483834, moon: 0xc2d0ee, moonI: 0.85, key: 0xffa652, keyI: 0.85, exposure: 1.18 },
  floor: nr3Floor, far: nr3Far(false), infill: northInfill('n3'),
};
export const nr3Forge: Locale = {
  id: 'nr3_forge', name: '虎贲点将台', theme: 'north',
  layouts: ['axis'], landmarks: [], groups: [],
  seasons: ['autumn'], times: ['night'], weathers: ['clear'],
  mood: { ...mN3, bg: 0x1a1620, fog: 0x2a1f28, fogD: 0.014, hemiSky: 0x9896b2, hemiGround: 0x56382e, moon: 0xcad4ee, moonI: 0.8, key: 0xff9840, keyI: 0.95, exposure: 1.2 },
  floor: nr3Floor, far: nr3Far(true), infill: northInfill('n3'),
};
export const nr4Pass: Locale = {
  id: 'nr4_pass', name: '函谷雪关', theme: 'north',
  layouts: ['axis'], landmarks: [], groups: [],
  seasons: ['winter'], times: ['night'], weathers: ['snow'],
  mood: { ...mN4, bg: 0x141a28, fog: 0x1e2638, fogD: 0.013, hemiSky: 0x9ab4dc, hemiGround: 0x4a5264, moon: 0xd8e8ff, moonI: 1.15, key: 0xbcd4ff, keyI: 0.72, exposure: 1.2 },
  floor: nr4Floor(false), far: nr4Far(false), infill: northInfill('n4'),
};
export const nr4Board: Locale = {
  id: 'nr4_board', name: '函谷玄台', theme: 'north',
  layouts: ['axis'], landmarks: [], groups: [],
  seasons: ['autumn'], times: ['night'], weathers: ['snow'],
  mood: { ...mN4, bg: 0x111522, fog: 0x1b2134, fogD: 0.012, hemiSky: 0xa4bce2, hemiGround: 0x464e62, moon: 0xe6f0ff, moonI: 1.2, key: 0xffd292, keyI: 0.78, exposure: 1.22 },
  floor: nr4Floor(true), far: nr4Far(true), infill: northInfill('n4'),
};

export const NORTH_LOCALES: Locale[] = [
  nr1Post, nr1Yard, nr2Mire, nr2Kiln, nr3Camp, nr3Forge, nr4Pass, nr4Board,
];
