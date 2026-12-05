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
    if (onPath(f.layout, x, z) || (Math.abs(x - cxM) <= 3.0 && z >= PLAY.z0 - 1 && z <= PLAY.z1 + 1)) {
      return flagstone(X, Z, 28, 22, 0xa88f64, 0x8e7650, 0xa2885e);
    }
    if (x < PLAY.x0 - 0.8 || x > PLAY.x1 + 0.8 || z < PLAY.z0 - 0.8 || z > PLAY.z1 + 1.0) {
      return 0x745f42;
    }
    // Matte compacted frontier loess earth (zero busy grid lines on the combat floor!)
    const px = Math.floor(X / 24), pz = Math.floor(Z / 24);
    return (((px * 73 + pz * 37) & 7) === 0) ? 0x917850 : 0x977e55;
  });
}

// ------------------------------------------------------------------ 2. 北二 · 毒雾药谷 & 百草丹炉台
function nr2Floor(c: Ctx, f: FloorArg) {
  const cxM = (PLAY.x0 + PLAY.x1) * 0.5;
  const edgeSpan = Math.max(4.5, (PLAY.x1 - PLAY.x0) * 0.36);
  paintGround(c, (X, Z, x, z) => {
    if (onPath(f.layout, x, z)) {
      return flagstone(X, Z, 26, 20, 0x3b4b44, 0x2f3d37, 0x3f5048);
    }
    if (x < PLAY.x0 - 0.8 || x > PLAY.x1 + 0.8 || z < PLAY.z0 - 0.8 || z > PLAY.z1 + 1.0) {
      return 0x26312c;
    }
    const edgeGlow = Math.abs(Math.abs(x - cxM) - edgeSpan) < 0.16 && ((Z & 15) < 4);
    if (edgeGlow) return 0x245238;
    // Calm low-contrast damp slate courtyard (<= 5% delta so emerald poison canals & combat silhouettes read cleanly)
    return flagstone(X, Z, 28, 24, 0x33413b, 0x293631, 0x374640);
  });
}

// ------------------------------------------------------------------ 3. 北三 · 铁甲军寨 & 虎贲点将台
function nr3Floor(c: Ctx, f: FloorArg) {
  const cxM = (PLAY.x0 + PLAY.x1) * 0.5;
  paintGround(c, (X, Z, x, z) => {
    if (onPath(f.layout, x, z)) {
      return flagstone(X, Z, 28, 22, 0x454a56, 0x383c47, 0x494f5c);
    }
    if (x < PLAY.x0 - 0.8 || x > PLAY.x1 + 0.8 || z < PLAY.z0 - 0.8 || z > PLAY.z1 + 1.0) {
      return 0x2d3039;
    }
    // Subtle weathered brass parade lines along combat yard (muted so combat telegraphs dominate)
    if (Math.abs(Math.abs(x - cxM) - 4.4) <= 0.10) return 0x6f5932;
    // Calm low-contrast ironstone drill courtyard (zero harsh checkerboard!)
    return flagstone(X, Z, 28, 24, 0x3d414c, 0x323640, 0x414652);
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
    const border = 7;
    const starX = Math.max(2, colsHalf - 3) * step;
    const starZ = Math.max(2, rowsHalf - 3) * step;
    const mod = (v: number, n: number) => ((v % n) + n) % n;

    paintGround(c, (X, Z, x, z) => {
      if (boss) {
        const dx = X - CX;
        const dz = Z - CZ;
        const adx = Math.abs(dx);
        const adz = Math.abs(dz);
        // 1) 中式汉魏玄石围棋坪：统一沉稳深青玄石底面 + 细刻温润金石棋线 + 天元/八星位铜钉（彻底告别刺眼黑白国际象棋格！）
        if (adx <= hW && adz <= hD) {
          // 天元（正中微金石刻星位）
          if (adx <= 1 && adz <= 1) return 0xc9ab62;
          if (adx <= 2 && adz <= 2) return 0x8d7644;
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
            return isStarCenter ? 0xc2a45d : 0x7e6b40;
          }
          // 棋坪外沿古铜金边
          if (adx === hW || adz === hD) return 0x867248;
          // 细刻 1 格温润石刻纵横棋线（一眼辨识围棋格，绝不抢角色与预警框视觉焦点）
          if (mod(dx, step) === 0 || mod(dz, step) === 0) return 0x525763;
          // 统一沉稳玄青石面（仅 ~3% 极轻微石材肌理，零花眼对比）
          const gx = Math.floor((dx + hW) / step);
          const gz = Math.floor((dz + hD) / step);
          return (((gx * 19 + gz * 31) & 3) === 0) ? 0x2f3542 : 0x2b313d;
        }
        // 2) 素雅玄石围棋坪边框（低反差冷灰石框，不再刺眼亮白）
        if (adx <= hW + border && adz <= hD + border) {
          if (adx >= hW + border - 1 || adz >= hD + border - 1) return 0x4d5668;
          if (adx <= hW + 2 || adz <= hD + 2) return 0x5c6578;
          if (adx > hW + 2 && adz > hD + 2) return 0x7d6b42;
          return 0x222732;
        }
        if (x < PLAY.x0 - 0.8 || x > PLAY.x1 + 0.8 || z < PLAY.z0 - 0.8 || z > PLAY.z1 + 1.0) {
          return onPath(f.layout, x, z) ? flagstone(X, Z, 26, 22, 0x4c5669, 0x3e4758, 0x515c70) : 0x8d9aae;
        }
        return flagstone(X, Z, 28, 24, 0x323947, 0x282e3a, 0x363e4d);
      }

      // 函谷雪关：沉静低反差青灰关城石坪 + 淡霜中轴关道（彻底告别蓝白大棋盘！）
      if (onPath(f.layout, x, z) || (Math.abs(x - cxM) <= 3.0 && z >= PLAY.z0 - 0.8 && z <= PLAY.z1 + 1.0)) {
        return flagstone(X, Z, 28, 22, 0x566174, 0x475162, 0x5b677a);
      }
      if (x < PLAY.x0 - 0.8 || x > PLAY.x1 + 0.8 || z < PLAY.z0 - 0.8 || z > PLAY.z1 + 1.0) {
        return 0x919eb2;
      }
      return flagstone(X, Z, 28, 24, 0x495467, 0x3d4758, 0x4e5a6e);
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
  mood: { ...mN1, bg: 0x443022, fog: 0x644832, fogD: 0.012, hemiSky: 0xc4986c, hemiGround: 0x543c28, hemiI: 1.38, moon: 0xffc680, moonI: 1.98, key: 0xff9a52, keyI: 0.74, exposure: 0.98 },
  floor: nr1Floor, far: nr1Far(false), dress: nr1Dress, infill: northInfill('n1'),
};

export const nr1Yard: Locale = {
  id: 'nr1_yard', name: '捉夫囚营', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N1_LANDMARKS, groups: N1_GROUPS, filler: N1_FILLER,
  seasons: ['autumn'], times: ['dusk'], weathers: ['mist'],
  mood: { ...mN1, bg: 0x3c291e, fog: 0x5a3e2c, fogD: 0.013, hemiSky: 0xbc9066, hemiGround: 0x4c3624, hemiI: 1.36, moon: 0xffbc76, moonI: 1.92, key: 0xff904a, keyI: 0.72, exposure: 0.98 },
  floor: nr1Floor, far: nr1Far(true), dress: nr1Dress, infill: northInfill('n1'),
};

export const nr2Mire: Locale = {
  id: 'nr2_mire', name: '毒雾药谷', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N2_LANDMARKS, groups: N2_GROUPS, filler: N2_FILLER,
  seasons: ['autumn'], times: ['night'], weathers: ['mist'],
  noSnow: true,
  mood: { ...mN2, bg: 0x162d20, fog: 0x224a32, fogD: 0.015, mist: 0x44885c, mistA: 0.22, hemiSky: 0x76d694, hemiGround: 0x3a6446, hemiI: 1.72, moon: 0x98f4b2, moonI: 2.05, key: 0xb6ff96, keyI: 0.82, exposure: 1.50, bloomT: 1.24 },
  floor: nr2Floor, far: nr2Far(false), dress: nr2Dress, infill: northInfill('n2'),
};

export const nr2Kiln: Locale = {
  id: 'nr2_kiln', name: '百草丹炉台', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N2_LANDMARKS, groups: N2_GROUPS, filler: N2_FILLER,
  seasons: ['autumn'], times: ['night'], weathers: ['mist'],
  noSnow: true,
  mood: { ...mN2, bg: 0x152b1f, fog: 0x204630, fogD: 0.014, mist: 0x488c60, mistA: 0.20, hemiSky: 0x7eda9a, hemiGround: 0x3e684a, hemiI: 1.74, moon: 0xa4f6bc, moonI: 2.10, key: 0xbcffa0, keyI: 0.85, exposure: 1.52, bloomT: 1.24 },
  floor: nr2Floor, far: nr2Far(true), dress: nr2Dress, infill: northInfill('n2'),
};

export const nr3Camp: Locale = {
  id: 'nr3_camp', name: '铁甲军寨', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N3_LANDMARKS, groups: N3_GROUPS, filler: N3_FILLER,
  seasons: ['autumn'], times: ['night'], weathers: ['clear'],
  mood: { ...mN3, bg: 0x261c20, fog: 0x422c26, fogD: 0.012, hemiSky: 0xa2887e, hemiGround: 0x76482c, hemiI: 1.84, moon: 0xffc688, moonI: 2.35, key: 0xff8c38, keyI: 1.30, exposure: 1.72, bloomT: 1.26 },
  floor: nr3Floor, far: nr3Far(false), dress: nr3Dress, infill: northInfill('n3'),
};

export const nr3Forge: Locale = {
  id: 'nr3_forge', name: '虎贲点将台', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N3_LANDMARKS, groups: N3_GROUPS, filler: N3_FILLER,
  seasons: ['autumn'], times: ['night'], weathers: ['clear'],
  mood: { ...mN3, bg: 0x2a1c1e, fog: 0x482a24, fogD: 0.012, hemiSky: 0xaa8a7e, hemiGround: 0x804c2c, hemiI: 1.86, moon: 0xffbe7e, moonI: 2.30, key: 0xff8632, keyI: 1.36, exposure: 1.74, bloomT: 1.24 },
  floor: nr3Floor, far: nr3Far(true), dress: nr3Dress, infill: northInfill('n3'),
};

export const nr4Pass: Locale = {
  id: 'nr4_pass', name: '函谷雪关', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N4_LANDMARKS, groups: N4_GROUPS, filler: N4_FILLER,
  seasons: ['winter'], times: ['night'], weathers: ['snow'],
  mood: { ...mN4, bg: 0x1d2336, fog: 0x303a54, fogD: 0.011, hemiSky: 0xbcccef, hemiGround: 0x606a86, hemiI: 1.76, moon: 0xf0f6ff, moonI: 2.45, key: 0xd0e2ff, keyI: 0.90, exposure: 1.54, bloomT: 1.34 },
  floor: nr4Floor(false), far: nr4Far(false), dress: nr4Dress(false), infill: northInfill('n4'),
};

export const nr4Board: Locale = {
  id: 'nr4_board', name: '函谷玄台', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N4_LANDMARKS, groups: N4_GROUPS, filler: N4_FILLER,
  seasons: ['winter'], times: ['night'], weathers: ['snow'],
  noSnow: true,
  mood: { ...mN4, bg: 0x1c2034, fog: 0x2e3652, fogD: 0.011, hemiSky: 0xc2d0f2, hemiGround: 0x646884, hemiI: 1.80, moon: 0xf4f6ff, moonI: 2.45, key: 0xffd896, keyI: 1.02, exposure: 1.58, bloomT: 1.32 },
  floor: nr4Floor(true), far: nr4Far(true), dress: nr4Dress(true), infill: northInfill('n4'),
};

export const NORTH_LOCALES: Locale[] = [
  nr1Post, nr1Yard, nr2Mire, nr2Kiln, nr3Camp, nr3Forge, nr4Pass, nr4Board,
];
