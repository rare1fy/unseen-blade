// 北出官道（第二入口）8 个专属场景地点注册（与南门 5 关地貌、色调、建筑、灯光全面拉开差距）：
//   北一：nr1_post（荒驿官道）、nr1_yard（捉夫囚营 · 首领场）
//   北二：nr2_mire（毒雾药谷）、nr2_kiln（百草丹炉台 · 首领场）
//   北三：nr3_camp（铁甲军寨）、nr3_forge（虎贲点将台 · 首领场）
//   北四：nr4_pass（函谷雪关）、nr4_board（函谷玄台大棋盘 · 首领场）
import { M, PLAY } from '../../scenes/props';
import type { Ctx } from '../../scenes/stage';
import { moodFor } from '../sky';
import type { Layout, Locale, Place } from '../types';
import { ARENA_LOOK } from '../arena';
import { NR, paintGround, flagstone, northInfill } from './north_kit';
import {
  N1_LANDMARKS, N1_GROUPS, N1_FILLER,
  N2_LANDMARKS, N2_GROUPS, N2_FILLER,
  N3_LANDMARKS, N3_GROUPS, N3_FILLER,
  N4_LANDMARKS, N4_GROUPS, N4_FILLER,
} from './north_groups';
import {
  nr1Far, nr2Far, nr3Far, nr4Far,
  nr1Dress, nr2Dress, nr3Dress, nr4Dress,
} from './north_far';

type FloorArg = { layout: Layout; p: Place };
const onPath = (layout: Layout, x: number, z: number) =>
  layout.path.some(r => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);

// ------------------------------------------------------------------ 1. 北一 · 荒驿官道 & 捉夫囚营
function nr1Floor(c: Ctx, f: FloorArg) {
  const cxM = (PLAY.x0 + PLAY.x1) * 0.5;
  paintGround(c, (X, Z, x, z) => {
    if (onPath(f.layout, x, z) || (Math.abs(x - cxM) <= 3.4 && z >= PLAY.z0 - 1 && z <= PLAY.z1 + 1)) {
      return flagstone(X, Z, 22, 18, NR.ochreL, NR.ochreD, NR.ochre);
    }
    if (x < PLAY.x0 - 0.8 || x > PLAY.x1 + 0.8 || z < PLAY.z0 - 0.8 || z > PLAY.z1 + 1.0) {
      return NR.earthD;
    }
    return flagstone(X, Z, 26, 26, NR.ochre, NR.earthD, NR.earthW);
  });
}

// ------------------------------------------------------------------ 2. 北二 · 毒雾药谷 & 百草丹炉台
function nr2Floor(c: Ctx, f: FloorArg) {
  const cxM = (PLAY.x0 + PLAY.x1) * 0.5;
  const edgeSpan = Math.max(4.5, (PLAY.x1 - PLAY.x0) * 0.36);
  paintGround(c, (X, Z, x, z) => {
    if (onPath(f.layout, x, z)) {
      return flagstone(X, Z, 20, 18, NR.mireStoneL, NR.mireStoneD, NR.mireStone);
    }
    if (x < PLAY.x0 - 0.8 || x > PLAY.x1 + 0.8 || z < PLAY.z0 - 0.8 || z > PLAY.z1 + 1.0) {
      return NR.mireStoneD;
    }
    const edgeGlow = Math.abs(Math.abs(x - cxM) - edgeSpan) < 0.22 && ((Z & 7) < 3);
    if (edgeGlow) return NR.venomD;
    return flagstone(X, Z, 20, 20, NR.mireStone, NR.mireStoneD, NR.mireStoneL);
  });
}

// ------------------------------------------------------------------ 3. 北三 · 铁甲军寨 & 虎贲点将台
function nr3Floor(c: Ctx, f: FloorArg) {
  const cxM = (PLAY.x0 + PLAY.x1) * 0.5;
  paintGround(c, (X, Z, x, z) => {
    if (onPath(f.layout, x, z)) {
      return flagstone(X, Z, 22, 20, NR.ironStoneL, NR.ironStoneD, NR.ironStone);
    }
    if (x < PLAY.x0 - 0.8 || x > PLAY.x1 + 0.8 || z < PLAY.z0 - 0.8 || z > PLAY.z1 + 1.0) {
      return NR.ironStoneD;
    }
    // 演武场中央鎏金中轴线与方阵纵线
    if (Math.abs(x - cxM) <= 0.22 || Math.abs(Math.abs(x - cxM) - 4.4) <= 0.14) return NR.goldD;
    return flagstone(X, Z, 22, 22, NR.ironStone, NR.ironStoneD, NR.ironStoneL);
  });
}

// ------------------------------------------------------------------ 4. 北四 · 函谷雪关 & 函谷玄台大棋盘
function nr4Floor(boss: boolean) {
  return (c: Ctx, f: FloorArg) => {
    const cxM = (PLAY.x0 + PLAY.x1) * 0.5;
    const czM = (PLAY.z0 + PLAY.z1) * 0.5;
    const CX = M(cxM), CZ = M(czM);
    const step = 16; // 1.12m per Go square -> exact 19×19 grid on expanded 19×15 boss arena!
    const colsHalf = Math.min(9, Math.max(3, Math.floor((M(PLAY.x1) - M(PLAY.x0) - 24) / (2 * step))));
    const rowsHalf = Math.min(9, Math.max(3, Math.floor((M(PLAY.z1) - M(PLAY.z0) - 24) / (2 * step))));
    const hW = colsHalf * step;
    const hD = rowsHalf * step;
    const border = 8;
    const starX = Math.max(2, colsHalf - 3) * step;
    const starZ = Math.max(2, rowsHalf - 3) * step;
    const mod = (v: number, n: number) => ((v % n) + n) % n;

    paintGround(c, (X, Z, x, z) => {
      if (boss) {
        const dx = X - CX;
        const dz = Z - CZ;
        const adx = Math.abs(dx);
        const adz = Math.abs(dz);
        // 1) 居中宏大 19×19 玄台黑白大理石围棋盘 + 楚河金线 + 天元 / 八星位！
        if (adx <= hW && adz <= hD) {
          // 天元（棋盘正中）
          if (adx <= 1 && adz <= 1) return NR.goldL;
          if (adx <= 3 && adz <= 3) return NR.gold;
          if (adx <= 4 && adz <= 4) return NR.obsD;
          // 八处经典星位（四隅 + 四边中星）
          const onStar =
            ((Math.abs(adx - starX) <= 1 && Math.abs(adz - starZ) <= 1) ||
             (adx <= 1 && Math.abs(adz - starZ) <= 1) ||
             (Math.abs(adx - starX) <= 1 && adz <= 1));
          if (onStar) {
            const isStarCenter =
              ((adx === starX && adz === starZ) ||
               (adx === 0 && adz === starZ) ||
               (adx === starX && adz === 0));
            return isStarCenter ? NR.goldL : NR.gold;
          }
          // 棋盘外沿金框
          if (adx === hW || adz === hD) return NR.gold;
          // 中央楚河鎏金分界线
          if (adz <= 1) return NR.gold;
          if (adz === 2) return NR.obsD;
          // 清晰金铜纵横棋线
          if (mod(dx, step) === 0 || mod(dz, step) === 0) return NR.goldD;
          // 黑曜与暖白玉方格交替
          const gx = Math.floor((dx + hW) / step);
          const gz = Math.floor((dz + hD) / step);
          return ((gx + gz) & 1) === 0 ? 0x1b1e2a : 0xdbe2ec;
        }
        // 2) 雕花玄石汉白玉棋盘石框
        if (adx <= hW + border && adz <= hD + border) {
          if (adx >= hW + border - 1 || adz >= hD + border - 1) return NR.marbleD;
          if (adx <= hW + 2 || adz <= hD + 2) return NR.marble;
          // 四角鎏金兽面角扣
          if (adx > hW + 2 && adz > hD + 2) return NR.goldD;
          return NR.obsD;
        }
        if (x < PLAY.x0 - 0.8 || x > PLAY.x1 + 0.8 || z < PLAY.z0 - 0.8 || z > PLAY.z1 + 1.0) {
          return onPath(f.layout, x, z) ? flagstone(X, Z, 22, 20, NR.obsL, NR.obsD, NR.obs) : NR.snowD;
        }
        return flagstone(X, Z, 24, 24, NR.obs, NR.obsD, NR.obsL);
      }

      // 函谷雪关：覆雪黑曜石坪 + 汉白玉镶边中轴关道
      if (onPath(f.layout, x, z) || (Math.abs(x - cxM) <= 3.2 && z >= PLAY.z0 - 0.8 && z <= PLAY.z1 + 1.0)) {
        return flagstone(X, Z, 24, 20, NR.marbleD, NR.obsL, NR.obs);
      }
      if (x < PLAY.x0 - 0.8 || x > PLAY.x1 + 0.8 || z < PLAY.z0 - 0.8 || z > PLAY.z1 + 1.0) {
        return NR.snowD;
      }
      return flagstone(X, Z, 28, 28, NR.obsL, NR.obsD, NR.snowD);
    });
  };
}

// ------------------------------------------------------------------ Register Arena Styles (strictly regional, banners: 0!)
ARENA_LOOK.nr1_post  = { style: 'earth',    banners: 0, covers: ['cart', 'stones', 'well'],    smalls: ['crate', 'pot', 'hay', 'sack'], lamps: 1, oil: 2, pillars: 0, fences: 2, racks: 1 };
ARENA_LOOK.nr1_yard  = { style: 'earth',    banners: 0, covers: ['cart', 'stones', 'well'],    smalls: ['crate', 'pot', 'hay', 'sack'], lamps: 2, oil: 1, pillars: 0, fences: 2, racks: 1 };
ARENA_LOOK.nr2_mire  = { style: 'brick',    banners: 0, covers: ['ding', 'stones', 'stele'],   smalls: ['pot', 'crate', 'basket'],      lamps: 0, oil: 1, pillars: 0, fences: 0, racks: 0 };
ARENA_LOOK.nr2_kiln  = { style: 'brick',    banners: 0, covers: ['ding', 'stones', 'stele'],   smalls: ['pot', 'crate', 'basket'],      lamps: 0, oil: 1, pillars: 0, fences: 0, racks: 0 };
ARENA_LOOK.nr3_camp  = { style: 'stockade', banners: 0, covers: ['barrels', 'chains', 'stones'], smalls: ['crate', 'pot', 'sack'],      lamps: 2, oil: 2, pillars: 0, fences: 1, racks: 2 };
ARENA_LOOK.nr3_forge = { style: 'stockade', banners: 0, covers: ['barrels', 'chains', 'stones'], smalls: ['crate', 'pot', 'sack'],      lamps: 2, oil: 1, pillars: 0, fences: 0, racks: 2 };
ARENA_LOOK.nr4_pass  = { style: 'brick',    banners: 0, covers: ['stele', 'stones', 'basin'],  smalls: ['pot', 'crate'],                lamps: 2, oil: 1, pillars: 0, fences: 0, racks: 0 };
ARENA_LOOK.nr4_board = { style: 'brick',    banners: 0, covers: ['stele', 'stones', 'basin'],  smalls: ['pot', 'crate'],                lamps: 2, oil: 0, pillars: 0, fences: 0, racks: 0 };

const mN1 = moodFor('dusk', 'autumn', 'mist');
const mN2 = moodFor('night', 'autumn', 'mist');
const mN3 = moodFor('night', 'autumn', 'clear');
const mN4 = moodFor('night', 'winter', 'snow');

export const nr1Post: Locale = {
  id: 'nr1_post', name: '荒驿官道', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N1_LANDMARKS, groups: N1_GROUPS, filler: N1_FILLER,
  seasons: ['autumn'], times: ['dusk'], weathers: ['mist'],
  mood: { ...mN1, bg: 0x3b2d22, fog: 0x523f2e, fogD: 0.013, hemiSky: 0xdcb486, hemiGround: 0x6a4e36, key: 0xffb874, keyI: 1.05, exposure: 1.15 },
  floor: nr1Floor, far: nr1Far(false), dress: nr1Dress, infill: northInfill('n1'),
};

export const nr1Yard: Locale = {
  id: 'nr1_yard', name: '捉夫囚营', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N1_LANDMARKS, groups: N1_GROUPS, filler: N1_FILLER,
  seasons: ['autumn'], times: ['dusk'], weathers: ['mist'],
  mood: { ...mN1, bg: 0x32241c, fog: 0x483428, fogD: 0.014, hemiSky: 0xd4a474, hemiGround: 0x5c402c, key: 0xffa860, keyI: 1.0, exposure: 1.14 },
  floor: nr1Floor, far: nr1Far(true), dress: nr1Dress, infill: northInfill('n1'),
};

export const nr2Mire: Locale = {
  id: 'nr2_mire', name: '毒雾药谷', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N2_LANDMARKS, groups: N2_GROUPS, filler: N2_FILLER,
  seasons: ['autumn'], times: ['night'], weathers: ['mist'],
  noSnow: true,
  mood: { ...mN2, bg: 0x13221b, fog: 0x1b3326, fogD: 0.018, mistA: 0.34, hemiSky: 0x76b492, hemiGround: 0x2a4236, moon: 0x90e0b0, moonI: 0.9, key: 0x7ce6a0, keyI: 0.55, exposure: 1.18 },
  floor: nr2Floor, far: nr2Far(false), dress: nr2Dress, infill: northInfill('n2'),
};

export const nr2Kiln: Locale = {
  id: 'nr2_kiln', name: '百草丹炉台', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N2_LANDMARKS, groups: N2_GROUPS, filler: N2_FILLER,
  seasons: ['autumn'], times: ['night'], weathers: ['mist'],
  noSnow: true,
  mood: { ...mN2, bg: 0x12201b, fog: 0x192e24, fogD: 0.016, mistA: 0.28, hemiSky: 0x7cb89a, hemiGround: 0x2c4238, moon: 0xa6e4c4, moonI: 0.95, key: 0x80e8a8, keyI: 0.6, exposure: 1.2 },
  floor: nr2Floor, far: nr2Far(true), dress: nr2Dress, infill: northInfill('n2'),
};

export const nr3Camp: Locale = {
  id: 'nr3_camp', name: '铁甲军寨', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N3_LANDMARKS, groups: N3_GROUPS, filler: N3_FILLER,
  seasons: ['autumn'], times: ['night'], weathers: ['clear'],
  mood: { ...mN3, bg: 0x181924, fog: 0x242230, fogD: 0.014, hemiSky: 0x8c96b4, hemiGround: 0x483834, moon: 0xc2d0ee, moonI: 0.85, key: 0xffa652, keyI: 0.85, exposure: 1.18 },
  floor: nr3Floor, far: nr3Far(false), dress: nr3Dress, infill: northInfill('n3'),
};

export const nr3Forge: Locale = {
  id: 'nr3_forge', name: '虎贲点将台', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N3_LANDMARKS, groups: N3_GROUPS, filler: N3_FILLER,
  seasons: ['autumn'], times: ['night'], weathers: ['clear'],
  mood: { ...mN3, bg: 0x1a1620, fog: 0x2a1f28, fogD: 0.014, hemiSky: 0x9896b2, hemiGround: 0x56382e, moon: 0xcad4ee, moonI: 0.8, key: 0xff9840, keyI: 0.95, exposure: 1.2 },
  floor: nr3Floor, far: nr3Far(true), dress: nr3Dress, infill: northInfill('n3'),
};

export const nr4Pass: Locale = {
  id: 'nr4_pass', name: '函谷雪关', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N4_LANDMARKS, groups: N4_GROUPS, filler: N4_FILLER,
  seasons: ['winter'], times: ['night'], weathers: ['snow'],
  mood: { ...mN4, bg: 0x141a28, fog: 0x1e2638, fogD: 0.013, hemiSky: 0x9ab4dc, hemiGround: 0x4a5264, moon: 0xd8e8ff, moonI: 1.15, key: 0xbcd4ff, keyI: 0.72, exposure: 1.2 },
  floor: nr4Floor(false), far: nr4Far(false), dress: nr4Dress(false), infill: northInfill('n4'),
};

export const nr4Board: Locale = {
  id: 'nr4_board', name: '函谷玄台', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N4_LANDMARKS, groups: N4_GROUPS, filler: N4_FILLER,
  seasons: ['winter'], times: ['night'], weathers: ['snow'],
  noSnow: true,
  mood: { ...mN4, bg: 0x111522, fog: 0x1b2134, fogD: 0.012, hemiSky: 0xa4bce2, hemiGround: 0x464e62, moon: 0xe6f0ff, moonI: 1.2, key: 0xffd292, keyI: 0.78, exposure: 1.22 },
  floor: nr4Floor(true), far: nr4Far(true), dress: nr4Dress(true), infill: northInfill('n4'),
};

export const NORTH_LOCALES: Locale[] = [
  nr1Post, nr1Yard, nr2Mire, nr2Kiln, nr3Camp, nr3Forge, nr4Pass, nr4Board,
];
