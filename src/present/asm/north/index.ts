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
    // T4（12-05 返工）：风沙天灰白黄土驿道——偏骨白/浅驼、低饱和，阴灰冷天长影，深褐木构驿站与拒马在浅地上极清楚（一眼北边、干、冷、荒）
    if (ez && ez.corner(x, z, 3)) return 0xd4cec2;
    if (ez && ez.band(x, z, 1, 2, 7)) return 0x8e8c78;
    const onPost = onPath(f.layout, x, z) || (Math.abs(x - cxM) <= 3.0 && z >= PLAY.z0 - 1 && z <= PLAY.z1 + 1);
    if (onPost) {
      // 官道双道车辙（14 厘米宽、横平竖直，首领场不加）
      if (ez && Math.abs(Math.abs(x - cxM) - 1.45) <= 0.08 && z >= PLAY.z0 + 0.5 && z <= PLAY.z1 - 0.5) return 0x827c70;
      return flagstone(X, Z, 28, 22, 0xc5beb1, 0xa7a093, 0xbdb6a9);
    }
    if (x < PLAY.x0 - 0.8 || x > PLAY.x1 + 0.8 || z < PLAY.z0 - 0.8 || z > PLAY.z1 + 1.0) {
      return 0x948e81;
    }
    // Windblown pale bone-camel frontier loess (very low saturation, broad calm patches)
    const px = Math.floor(X / 36), pz = Math.floor(Z / 36);
    return (((px * 73 + pz * 37) & 3) === 0) ? 0xb0a798 : 0xb9b0a1;
  });
  // 墙角最里一格风积灰白沙堆高一格（仅非首领战斗屋，不挡路）
  if (ez && f.arena?.shape) {
    const w = c.w, b = f.arena.shape.box;
    for (let X = M(b.x0); X <= M(b.x1); X++) for (let Z = M(b.z0); Z <= M(b.z1); Z++) {
      const x = (X + 0.5) * 0.07, z = (Z + 0.5) * 0.07;
      if (ez.wall(x, z) !== 1 || !ez.corner(x, z, 3) || w.has(X, 0, Z) || !w.has(X, -1, Z)) continue;
      if (!ez.wall(x - 0.28, z) || !ez.wall(x + 0.28, z) || !ez.wall(x, z - 0.28) || !ez.wall(x, z + 0.28)) w.set(X, 0, Z, 0xd4cec2);
    }
  }
}

// ------------------------------------------------------------------ 1b. 北一首领场 · 捉夫囚营（压暗偏冷偏灰的土黄与灰褐大块，绝不与黄巾同色；暖橙只留黄昏天际与火墙）
function nr1YardFloor(c: Ctx, f: FloorArg) {
  const cxM = (PLAY.x0 + PLAY.x1) * 0.5;
  paintGround(c, (X, Z, x, z) => {
    if (x < PLAY.x0 - 0.8 || x > PLAY.x1 + 0.8 || z < PLAY.z0 - 0.8 || z > PLAY.z1 + 1.0) {
      return 0x383632;
    }
    // Broad darkened cool ash-ochre & grey-brown slabs (cool/desaturated vs warm Yellow Turban!) so raw timber watchtower, logs, hero, Li Feng, and orange fire pop!
    const px = Math.floor(X / 44), pz = Math.floor(Z / 44);
    const broad = ((px * 53 + pz * 29) & 3);
    if (onPath(f.layout, x, z) || Math.abs(x - cxM) <= 2.6) {
      return flagstone(X, Z, 32, 26, 0x4f4d47, 0x3b3a35, 0x56544e);
    }
    if (broad === 0) return flagstone(X, Z, 36, 30, 0x43423d, 0x33322e, 0x4a4843);
    return flagstone(X, Z, 36, 30, 0x4a4842, 0x383733, 0x514f49);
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

// ------------------------------------------------------------------ 2b. 北二首领场 · 百草丹炉台（冷暗青石台面，绿只留给毒池、炉火与殷毒招式）
function nr2KilnFloor(c: Ctx, f: FloorArg) {
  const cxM = (PLAY.x0 + PLAY.x1) * 0.5;
  const czM = (PLAY.z0 + PLAY.z1) * 0.5 - 2.2;
  paintGround(c, (X, Z, x, z) => {
    if (x < PLAY.x0 - 0.8 || x > PLAY.x1 + 0.8 || z < PLAY.z0 - 0.8 || z > PLAY.z1 + 1.0) {
      return 0x202730;
    }
    // Cool dark bluestone terrace (暗青石): neutral-cold dark slate so emerald poison pool, bronze furnace, Yin Du, and hero read with crisp contrast!
    const dx = Math.abs(x - cxM), dz = Math.abs(z - czM);
    const ringDist = Math.max(dx, dz);
    // Subtle dark-bronze inlaid alchemy border frame ringing the outer edge of the central basin (orthogonal!)
    if (ringDist > 7.45 && ringDist < 7.75 && dx <= 7.85 && dz <= 7.85) return 0x4b5356;
    if (onPath(f.layout, x, z)) {
      return flagstone(X, Z, 28, 22, 0x414b57, 0x2d3540, 0x485360);
    }
    return flagstone(X, Z, 28, 24, 0x39434e, 0x283039, 0x3f4a56);
  });
}
function nr3Floor(c: Ctx, f: FloorArg) {
  const cxM = (PLAY.x0 + PLAY.x1) * 0.5, ez = zonesOf(f);
  // T4（12-05）：玄铁校场石面提亮到中亮枪铁灰（原来 0x3d414c 只有两成半亮，重甲兵融在地里），墙外保持暗炭铁色衬出层次
  paintGround(c, (X, Z, x, z) => {
    // 墙根：铁屑和锈水渍成一带褐锈，墙角堆着煤渣
    if (ez && ez.corner(x, z, 3)) return 0x34363d;
    if (ez && ez.band(x, z, 1, 2, 7)) return 0x6c513e;
    if (onPath(f.layout, x, z)) {
      if (ez && Math.abs(Math.abs(x - cxM) - 1.45) <= 0.08 && z >= PLAY.z0 + 0.5 && z <= PLAY.z1 - 0.5) return 0x484e5b;
      return flagstone(X, Z, 28, 22, 0x686e7d, 0x555b69, 0x6e7585);
    }
    if (x < PLAY.x0 - 0.8 || x > PLAY.x1 + 0.8 || z < PLAY.z0 - 0.8 || z > PLAY.z1 + 1.0) {
      return 0x333742;
    }
    // Subtle weathered brass parade lines along combat yard (muted so combat telegraphs dominate)
    if (Math.abs(Math.abs(x - cxM) - 4.4) <= 0.10) return 0x8e7442;
    // Calm mid-bright forged gunmetal drill courtyard (dark armor reads >= 2 value steps darker!)
    return flagstone(X, Z, 28, 24, 0x585f6e, 0x494f5c, 0x5e6575);
  });
  if (ez && f.arena?.shape) {
    const w = c.w, b = f.arena.shape.box;
    for (let X = M(b.x0); X <= M(b.x1); X++) for (let Z = M(b.z0); Z <= M(b.z1); Z++) {
      const x = (X + 0.5) * 0.07, z = (Z + 0.5) * 0.07;
      if (ez.wall(x, z) !== 1 || !ez.corner(x, z, 3) || w.has(X, 0, Z) || !w.has(X, -1, Z)) continue;
      if (!ez.wall(x - 0.28, z) || !ez.wall(x + 0.28, z) || !ez.wall(x, z - 0.28) || !ez.wall(x, z + 0.28)) w.set(X, 0, Z, 0x34363d);
    }
  }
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

      // 墙根：雪被风吹到墙脚积成带、墙角堆宽，外面一圈是踩薄了的残雪；黑沟边上一圈霜（高寒月夜深靛雪关，和下邳青灰湿石分开）
      if (ez) {
        if (ez.band(x, z, 1, 2, 7) || ez.corner(x, z, 3)) return 0xc4d4ec;
        if (ez.band(x, z, 2, 3, 7, 3) || ez.pit(x, z) === 1) return 0x7c8cb2;
      }
      // 函谷雪关：月夜深靛玄石关坪 + 银霜中轴关道
      if (onPath(f.layout, x, z) || (Math.abs(x - cxM) <= 3.0 && z >= PLAY.z0 - 0.8 && z <= PLAY.z1 + 1.0)) {
        return flagstone(X, Z, 28, 22, 0x525c82, 0x404968, 0x58638a);
      }
      if (x < PLAY.x0 - 0.8 || x > PLAY.x1 + 0.8 || z < PLAY.z0 - 0.8 || z > PLAY.z1 + 1.0) {
        return 0x8c9ab8;
      }
      return flagstone(X, Z, 28, 24, 0x465072, 0x38405c, 0x4c567a);
    });
    if (ez && f.arena?.shape) {
      const w = c.w, b = f.arena.shape.box;
      for (let X = M(b.x0); X <= M(b.x1); X++) for (let Z = M(b.z0); Z <= M(b.z1); Z++) {
        const x = (X + 0.5) * 0.07, z = (Z + 0.5) * 0.07;
        if (ez.wall(x, z) !== 1 || ez.doorway(x, z) || w.has(X, 0, Z) || !w.has(X, -1, Z)) continue;
        if (!ez.wall(x - 0.28, z) || !ez.wall(x + 0.28, z) || !ez.wall(x, z - 0.28) || !ez.wall(x, z + 0.28)) w.set(X, 0, Z, 0xc4d4ec);
      }
    }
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

const mN1 = moodFor('overcast', 'autumn', 'mist');
const mN2 = moodFor('night', 'autumn', 'mist');
const mN3 = moodFor('night', 'autumn', 'clear');
const mN4 = moodFor('night', 'winter', 'snow');

export const nr1Post: Locale = {
  id: 'nr1_post', name: '荒驿官道', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N1_LANDMARKS, groups: N1_GROUPS, filler: N1_FILLER,
  seasons: ['autumn'], times: ['overcast'], weathers: ['mist'],
  mood: {
    ...mN1,
    bg: 0x5c646e, fog: 0x848b92, fogD: 0.015,
    skyTop: 0x565a5c, skyMid: 0x848278, skyHor: 0xb8ac94, skyDisc: [-0.38, 0.19, -1], skyDiscCol: [0.92, 0.84, 0.66],
    skyStyle: {
      horGlow: 0xd6c8a8, groundCol: 0x8e8676,
      cloudCol: 0x888276, cloudTop: 0xa69e90, cloudLit: 0xcabca0,
      stars: 0, cloudCover: 0.80, discKind: 'haze', discSize: 0.034, glowAz: -0.36, glowFocus: 0.24, drift: 1.4,
    },
    earth: [0x8b867b, 0x837e73, 0x7a756a], mist: 0x9aa0a6, mistA: 0.11,
    hemiSky: 0xa6b2be, hemiGround: 0x7a766c, hemiI: 1.55,
    moon: 0xd8dce2, moonI: 2.35, key: 0xbec6ce, keyI: 0.95,
    moonPos: [-22, 7.0, -9], exposure: 1.12,
  },
  floor: nr1Floor, far: nr1Far(false), dress: nr1Dress, infill: northInfill('n1'),
};

export const nr1Yard: Locale = {
  id: 'nr1_yard', name: '捉夫囚营', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N1_LANDMARKS, groups: N1_GROUPS, filler: N1_FILLER,
  seasons: ['autumn'], times: ['dusk'], weathers: ['mist'],
  mood: {
    // Dusk golden-orange ONLY in sky & distant Loess Plateau vista; cool twilight fill + crisp directional key makes raw timber, hero, and Li Feng pop over darkened ash-ochre floor!
    ...moodFor('dusk', 'autumn', 'mist'),
    bg: 0x4c403c, fog: 0x6a554a, fogD: 0.0088, mistA: 0.0,
    skyTop: 0x262a3c, skyMid: 0x624d50, skyHor: 0xd98a4a,
    skyDisc: [0.06, 0.14, -1], skyDiscCol: [1.05, 0.72, 0.36],
    skyStyle: {
      horGlow: 0xee9a4e, groundCol: 0x52453b,
      cloudCol: 0x5e4a4a, cloudTop: 0x8e6754, cloudLit: 0xe69c58,
      stars: 0.08, cloudCover: 0.56, discKind: 'haze', discSize: 0.052, glowAz: 0.06, glowFocus: 0.34, drift: 1.2,
    },
    earth: [0x44423d, 0x3c3a35, 0x35332f],
    hemiSky: 0x94a8c2, hemiGround: 0x3f3e3a, hemiI: 1.90,
    moon: 0xe6c8a8, moonI: 1.95, key: 0xf4dec4, keyI: 2.95,
    moonPos: [-18, 8.5, -14], exposure: 1.15,
  },
  floor: noZones(nr1YardFloor), far: nr1Far(true), dress: nr1Dress, infill: northInfill('n1'),
};

export const nr2Mire: Locale = {
  id: 'nr2_mire', name: '毒雾药谷', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N2_LANDMARKS, groups: N2_GROUPS, filler: N2_FILLER,
  seasons: ['autumn'], times: ['night'], weathers: ['mist'],
  noSnow: true,
  mood: {
    ...mN2, bg: 0x13221b, fog: 0x1b3326, fogD: 0.016, mistA: 0.3, hemiSky: 0x8cc4a2, hemiGround: 0x46604e, hemiI: 2.3, moon: 0xb8ecd0, moonI: 1.8, key: 0xd4f0da, keyI: 3.0, exposure: 1.2,
    skyTop: 0x081410, skyMid: 0x142e23, skyHor: 0x265440, skyDisc: [-0.28, 0.20, -1], skyDiscCol: [0.68, 0.92, 0.76],
    skyStyle: {
      horGlow: 0x3e8860, groundCol: 0x182b22,
      cloudCol: 0x1a382c, cloudTop: 0x2c5644, cloudLit: 0x4ea070,
      stars: 0.14, cloudCover: 0.78, discKind: 'haze', discSize: 0.032, glowAz: -0.25, glowFocus: 0.22, drift: 0.85,
    },
  },
  floor: nr2Floor, far: nr2Far(false), dress: nr2Dress, infill: northInfill('n2'),
};

export const nr2Kiln: Locale = {
  id: 'nr2_kiln', name: '百草丹炉台', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N2_LANDMARKS, groups: N2_GROUPS, filler: N2_FILLER,
  seasons: ['autumn'], times: ['night'], weathers: ['mist'],
  noSnow: true,
  mood: {
    // Phase 1 starts cloaked in dense poison valley mist (fogD 0.0175); Phase 2 blast clears it to crisp starry night (fogD 0.0046)!
    // Crisp moonlight + warm-neutral key keeps hero, Yin Du, and the Bronze Furnace readable 1-2 stops above the cool dark bluestone floor.
    ...mN2, bg: 0x0e1c18, fog: 0x162e26, fogD: 0.0175, mistA: 0.0,
    hemiSky: 0x9ab8d4, hemiGround: 0x32424e, hemiI: 2.35,
    moon: 0xd0e4fa, moonI: 2.35, key: 0xffe6c8, keyI: 3.35, exposure: 1.24,
    skyTop: 0x060e1c, skyMid: 0x11243c, skyHor: 0x224654, skyDisc: [-0.28, 0.25, -1], skyDiscCol: [0.88, 0.98, 1.08],
    skyStyle: {
      horGlow: 0x2f6b5e, groundCol: 0x12222a,
      cloudCol: 0x182f42, cloudTop: 0x2b4b64, cloudLit: 0x467e78,
      stars: 0.65, cloudCover: 0.48, discKind: 'moon', discSize: 0.038, glowAz: -0.26, glowFocus: 0.24, drift: 0.85,
    },
  },
  floor: noZones(nr2KilnFloor), far: nr2Far(true), dress: nr2Dress, infill: northInfill('n2'),
};

// ------------------------------------------------------------------ 3. 北三 · 铁甲军寨 & 虎贲点将台

export const nr3Camp: Locale = {
  id: 'nr3_camp', name: '铁甲军寨', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N3_LANDMARKS, groups: N3_GROUPS, filler: N3_FILLER,
  seasons: ['autumn'], times: ['night'], weathers: ['clear'],
  // (T4 场景观感 12-05: 原来整屏藏青，深色铠甲的敌人融在地面里。军寨的主光是炉火和火把：暖的正面光（key）提到 4.4，
  //  天光换成中性的铁灰，地面读成玄铁色而不是蓝，人物有暖色的受光面)
  mood: {
    ...mN3, bg: 0x1a1616, fog: 0x2a2424, fogD: 0.014, hemiSky: 0xa8a4a8, hemiGround: 0x7a5038, hemiI: 2.1, moon: 0xd0d4e4, moonI: 1.5, key: 0xffa050, keyI: 4.4, exposure: 1.25,
    skyTop: 0x090b12, skyMid: 0x1b1e2a, skyHor: 0x4e2c24, skyDisc: [0.34, 0.21, -1], skyDiscCol: [0.88, 0.90, 0.98],
    skyStyle: {
      horGlow: 0xce5024, groundCol: 0x242226,
      cloudCol: 0x222632, cloudTop: 0x363a4a, cloudLit: 0xc25228,
      stars: 0.45, cloudCover: 0.70, discKind: 'moon', discSize: 0.032, glowAz: -0.15, glowFocus: 0.42, drift: 1.1,
    },
  },
  floor: nr3Floor, far: nr3Far(false), dress: nr3Dress, infill: northInfill('n3'),
};

export const nr3Forge: Locale = {
  id: 'nr3_forge', name: '虎贲点将台', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N3_LANDMARKS, groups: N3_GROUPS, filler: N3_FILLER,
  seasons: ['autumn'], times: ['night'], weathers: ['clear'],
  mood: {
    ...mN3, bg: 0x1c1514, fog: 0x2e2220, fogD: 0.014, hemiSky: 0xa8a0a2, hemiGround: 0x84502e, hemiI: 2.1, moon: 0xd0d4e4, moonI: 1.4, key: 0xff9440, keyI: 4.8, exposure: 1.25,
    skyTop: 0x0a0b12, skyMid: 0x1e1d28, skyHor: 0x562c22, skyDisc: [0.38, 0.26, -1], skyDiscCol: [0.90, 0.92, 1.0],
    skyStyle: {
      horGlow: 0xd85424, groundCol: 0x262224,
      cloudCol: 0x242632, cloudTop: 0x383a48, cloudLit: 0xe06228,
      stars: 0.42, cloudCover: 0.74, discKind: 'moon', discSize: 0.042, glowAz: -0.15, glowFocus: 0.44, drift: 1.15,
    },
  },
  floor: noZones(nr3Floor), far: nr3Far(true), dress: nr3Dress, infill: northInfill('n3'),
};

export const nr4Pass: Locale = {
  id: 'nr4_pass', name: '函谷雪关', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N4_LANDMARKS, groups: N4_GROUPS, filler: N4_FILLER,
  seasons: ['winter'], times: ['night'], weathers: ['snow'],
  mood: {
    ...mN4, bg: 0x0d1226, fog: 0x17203c, fogD: 0.014, hemiSky: 0x5c72c0, hemiGround: 0x262e54, hemiI: 1.35, moon: 0xa4beff, moonI: 1.55, key: 0x90a8f0, keyI: 2.05, exposure: 1.12,
    skyTop: 0x0d1e42, skyMid: 0x224074, skyHor: 0x5e82b4, skyDisc: [-0.28, 0.20, -1], skyDiscCol: [0.98, 1.06, 1.16],
    skyStyle: {
      horGlow: 0xb6d0ee, groundCol: 0x465874,
      cloudCol: 0x3c5884, cloudTop: 0x7a9cc8, cloudLit: 0x9cbbe0,
      stars: 0.42, cloudCover: 0.44, discKind: 'moon', discSize: 0.034, glowAz: -0.22, glowFocus: 0.25, drift: 0.95,
    },
  },
  floor: nr4Floor(false), far: nr4Far(false), dress: nr4Dress(false), infill: northInfill('n4'),
};

export const nr4Board: Locale = {
  id: 'nr4_board', name: '函谷玄台', theme: 'north',
  layouts: ['axis', 'offset', 'garden'],
  landmarks: N4_LANDMARKS, groups: N4_GROUPS, filler: N4_FILLER,
  seasons: ['winter'], times: ['night'], weathers: ['snow'],
  noSnow: true,
  mood: {
    ...mN4, bg: 0x0b1022, fog: 0x141c36, fogD: 0.013, hemiSky: 0x6278c4, hemiGround: 0x283056, hemiI: 1.4, moon: 0xb0c8ff, moonI: 1.65, key: 0xffd292, keyI: 2.15, exposure: 1.14,
    skyTop: 0x0b1c3e, skyMid: 0x1e3c70, skyHor: 0x587cb0, skyDisc: [-0.32, 0.24, -1], skyDiscCol: [1.02, 1.10, 1.20],
    skyStyle: {
      horGlow: 0xb2ccec, groundCol: 0x425470,
      cloudCol: 0x385480, cloudTop: 0x7496c2, cloudLit: 0xacc6e6,
      stars: 0.45, cloudCover: 0.46, discKind: 'moon', discSize: 0.048, glowAz: -0.22, glowFocus: 0.25, drift: 0.95,
    },
  },
  floor: nr4Floor(true), far: nr4Far(true), dress: nr4Dress(true), infill: northInfill('n4'),
};

export const NORTH_LOCALES: Locale[] = [
  nr1Post, nr1Yard, nr2Mire, nr2Kiln, nr3Camp, nr3Forge, nr4Pass, nr4Board,
];
