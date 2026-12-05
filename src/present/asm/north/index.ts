// 北出官道（第二入口）8 个专属场景地点注册（与南门 5 关地貌、色调、建筑、灯光全面拉开差距）：
//   北一：nr1_post（荒驿官道）、nr1_yard（捉夫囚营 · 首领场）
//   北二：nr2_mire（毒雾药谷）、nr2_kiln（百草丹炉台 · 首领场）
//   北三：nr3_camp（铁甲军寨）、nr3_forge（虎贲点将台 · 首领场）
//   北四：nr4_pass（函谷雪关）、nr4_board（函谷玄台大棋盘 · 首领场）
import { M, PLAY } from '../../scenes/props';
import type { Ctx } from '../../scenes/stage';
import { moodFor } from '../sky';
import type { Layout, Locale, Place } from '../types';
import { ARENA_LOOK, type ArenaPlan } from '../arena';
import { edgeZones, type EdgeZones } from '../groundZones';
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

type FloorArg = { layout: Layout; p: Place; arena?: ArenaPlan };
/** T4（12-05）：画好的战斗屋才有墙根带（按屋形算离墙几格）；首领场不传 arena，地面只跟着改色调 */
const zonesOf = (f: FloorArg): EdgeZones | null => f.arena?.shape ? edgeZones(f.arena.shape, f.arena.gates, f.p.seed) : null;
const noZones = (fn: (c: Ctx, f: FloorArg) => void) => (c: Ctx, f: FloorArg) => fn(c, { layout: f.layout, p: f.p });
const onPath = (layout: Layout, x: number, z: number) =>
  layout.path.some(r => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);

// ------------------------------------------------------------------ 1. 北一 · 荒驿官道 & 捉夫囚营
function nr1Floor(c: Ctx, f: FloorArg) {
  const cxM = (PLAY.x0 + PLAY.x1) * 0.5, ez = zonesOf(f);
  paintGround(c, (X, Z, x, z) => {
    // 墙根：风把浮土吹到墙角堆成浅色的沙，墙根一带是踩不到的枯草色（宽窄一段一变，门口不长）
    if (ez && ez.corner(x, z, 3)) return 0xb09a70;
    if (ez && ez.band(x, z, 1, 2, 7)) return 0x857248;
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
  const ez = zonesOf(f);
  // T4（12-05）：石面整体提一档（原来 0x33413b 只有两成亮，深色衣甲的人融在地里），毒渠仍是全场最亮最艳的；
  // 渠边结一圈灰白的药垢，墙根长一带深苔
  paintGround(c, (X, Z, x, z) => {
    if (ez) {
      if (ez.pit(x, z) === 1) return 0x8a9c88;
      if (ez.band(x, z, 1, 2, 7) || ez.corner(x, z, 3)) return ((Math.floor(X / 14) + Math.floor(Z / 14)) & 3) === 0 ? 0x4e6e4a : 0x466444;
    }
    if (onPath(f.layout, x, z)) {
      return flagstone(X, Z, 26, 20, 0x62746a, 0x4e5f56, 0x687a70);
    }
    if (x < PLAY.x0 - 0.8 || x > PLAY.x1 + 0.8 || z < PLAY.z0 - 0.8 || z > PLAY.z1 + 1.0) {
      return 0x36443c;
    }
    const edgeGlow = Math.abs(Math.abs(x - cxM) - edgeSpan) < 0.16 && ((Z & 15) < 4);
    if (edgeGlow) return 0x2f6a48;
    // Calm low-contrast damp slate courtyard (<= 5% delta so emerald poison canals & combat silhouettes read cleanly)
    return flagstone(X, Z, 28, 24, 0x586a60, 0x47574e, 0x5e7066);
  });
}

// ------------------------------------------------------------------ 3. 北三 · 铁甲军寨 & 虎贲点将台
function nr3Floor(c: Ctx, f: FloorArg) {
  const cxM = (PLAY.x0 + PLAY.x1) * 0.5, ez = zonesOf(f);
  paintGround(c, (X, Z, x, z) => {
    // 墙根：铁屑和锈水渍成一带褐锈，墙角堆着煤渣
    if (ez && ez.corner(x, z, 3)) return 0x2c2d33;
    if (ez && ez.band(x, z, 1, 2, 7)) return 0x5a473a;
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
    const ez = boss ? null : zonesOf(f);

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

      // 墙根：雪被风吹到墙脚积成带、墙角堆宽，外面一圈是踩薄了的残雪；黑沟边上一圈霜
      if (ez) {
        if (ez.band(x, z, 1, 2, 7) || ez.corner(x, z, 3)) return 0xc4cfde;
        if (ez.band(x, z, 2, 3, 7, 3) || ez.pit(x, z) === 1) return 0x7c899d;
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
  mood: { ...mN1, bg: 0x3b2d22, fog: 0x523f2e, fogD: 0.013, hemiSky: 0xdcb486, hemiGround: 0x6a4e36, key: 0xffb874, keyI: 1.05, exposure: 1.15 },
  floor: nr1Floor, far: nr1Far(false), dress: nr1Dress, infill: northInfill('n1'),
};

export const nr1Yard: Locale = {
  id: 'nr1_yard', name: '捉夫囚营', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N1_LANDMARKS, groups: N1_GROUPS, filler: N1_FILLER,
  seasons: ['autumn'], times: ['dusk'], weathers: ['mist'],
  mood: { ...mN1, bg: 0x32241c, fog: 0x483428, fogD: 0.014, hemiSky: 0xd4a474, hemiGround: 0x5c402c, key: 0xffa860, keyI: 1.0, exposure: 1.14 },
  floor: noZones(nr1Floor), far: nr1Far(true), dress: nr1Dress, infill: northInfill('n1'),
};

export const nr2Mire: Locale = {
  id: 'nr2_mire', name: '毒雾药谷', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N2_LANDMARKS, groups: N2_GROUPS, filler: N2_FILLER,
  seasons: ['autumn'], times: ['night'], weathers: ['mist'],
  noSnow: true,
  mood: { ...mN2, bg: 0x13221b, fog: 0x1b3326, fogD: 0.016, mistA: 0.3, hemiSky: 0x8cc4a2, hemiGround: 0x46604e, hemiI: 2.3, moon: 0xb8ecd0, moonI: 1.8, key: 0xd4f0da, keyI: 3.0, exposure: 1.2 },
  floor: nr2Floor, far: nr2Far(false), dress: nr2Dress, infill: northInfill('n2'),
};

export const nr2Kiln: Locale = {
  id: 'nr2_kiln', name: '百草丹炉台', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N2_LANDMARKS, groups: N2_GROUPS, filler: N2_FILLER,
  seasons: ['autumn'], times: ['night'], weathers: ['mist'],
  noSnow: true,
  mood: { ...mN2, bg: 0x12201b, fog: 0x192e24, fogD: 0.015, mistA: 0.26, hemiSky: 0x8cc4a2, hemiGround: 0x46604e, hemiI: 2.3, moon: 0xbcecd4, moonI: 1.8, key: 0xd8f0dc, keyI: 3.0, exposure: 1.2 },
  floor: noZones(nr2Floor), far: nr2Far(true), dress: nr2Dress, infill: northInfill('n2'),
};

export const nr3Camp: Locale = {
  id: 'nr3_camp', name: '铁甲军寨', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N3_LANDMARKS, groups: N3_GROUPS, filler: N3_FILLER,
  seasons: ['autumn'], times: ['night'], weathers: ['clear'],
  // (T4 场景观感 12-05: 原来整屏藏青，深色铠甲的敌人融在地面里。军寨的主光是炉火和火把：暖的正面光（key）提到 4.4，
  //  天光换成中性的铁灰，地面读成玄铁色而不是蓝，人物有暖色的受光面)
  mood: { ...mN3, bg: 0x1a1616, fog: 0x2a2424, fogD: 0.014, hemiSky: 0xa8a4a8, hemiGround: 0x7a5038, hemiI: 2.1, moon: 0xd0d4e4, moonI: 1.5, key: 0xffa050, keyI: 4.4, exposure: 1.25 },
  floor: nr3Floor, far: nr3Far(false), dress: nr3Dress, infill: northInfill('n3'),
};

export const nr3Forge: Locale = {
  id: 'nr3_forge', name: '虎贲点将台', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N3_LANDMARKS, groups: N3_GROUPS, filler: N3_FILLER,
  seasons: ['autumn'], times: ['night'], weathers: ['clear'],
  mood: { ...mN3, bg: 0x1c1514, fog: 0x2e2220, fogD: 0.014, hemiSky: 0xa8a0a2, hemiGround: 0x84502e, hemiI: 2.1, moon: 0xd0d4e4, moonI: 1.4, key: 0xff9440, keyI: 4.8, exposure: 1.25 },
  floor: noZones(nr3Floor), far: nr3Far(true), dress: nr3Dress, infill: northInfill('n3'),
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
