import type { VoxChar } from '../look/voxkit';

// 行旅。沿用 fine_hat 的竹笠缺口、原肩腔、髋部球窝和分节发带。
const camel = 0xa16d49, camelL = 0xd6a16c, camelD = 0x6d412f, lining = 0x492b26;
const ink = 0x292837, inkD = 0x191927, inkL = 0x484354;
const ox = 0x5d382d, oxD = 0x352126, oxL = 0x91563a;
const brass = 0xb77942, gleam = 0xf1c57e, red = 0xae2826, redL = 0xe14b35;

const straw = new Map([
  [0x281f19, 0x342321], [0x3d3027, 0x563728], [0x5c4a3c, 0x815438],
  [0x8e6f52, 0xb78350], [0x383432, 0x48332a], [0x5a5658, brass], [0xc8c2ba, gleam],
]);
const cloth = new Map([
  [0x6a5c52, camel], [0x857569, camelL], [0x463c36, camelD],
  [0x33323a, ink], [0x201f26, inkD], [0x4b4955, inkL],
  [0x4e3b2f, ox], [0x6a5242, oxL], [0x2e221b, oxD],
  [0x8e8882, brass], [0xc8c2ba, gleam], [0x383432, lining],
]);

export function sculptTravel(v: VoxChar): void {
  // 仅在尚存的竹篾上缠线，保留缺口负形和三十八格外径。
  for (const [k, q] of v.cells) {
    const { x, y, z, part } = q;
    if (part === 'hat') {
      const bind = y <= 51 && x <= -12 && (z === 3 || z === 4 || z === 10 || z === 11);
      if (bind && Math.hypot(x + 0.5, z + 0.5) >= 14.2) q.c = y === 49 ? 0x791c1b : z === 4 || z === 10 ? redL : red;
      else q.c = straw.get(q.c) ?? q.c;
    } else if (/^(chest|spine|hips|leg[LR]|arm[LR]|fore[LR])$/.test(part)) {
      q.c = cloth.get(q.c) ?? q.c;
      // 袍内藏裤，前开衩在膝上。只收内缘，不碰原髋关节。
      if (part.startsWith('leg') && y >= 13 && y <= 17) {
        const u = Math.abs(x + 0.5);
        if (u < (y <= 14 ? 2 : 1)) v.cells.delete(k);
        else if (u < 3 || y === 13) q.c = inkD;
        else if (u >= 6) q.c = ink;
      }
    } else if (part.startsWith('shin')) {
      q.c = y >= 10 ? inkD : y <= 4 ? oxD : y === 5 || y === 8 ? 0x947461 : 0xcfb293;
    } else if (part.startsWith('foot')) {
      q.c = y === 0 ? 0x281e21 : y === 3 ? oxL : z >= 4 ? oxD : ox;
    }
  }

  // 正面以一片斜搭短披压住暗色内襟，铜扣开口朝外。
  v.part('chest').box(-7, 33, 4, -5, 34, 4, camel).box(-5, 32, 4, -2, 33, 4, camel)
    .box(-5, 31, 4, -2, 31, 4, camelD).box(-4, 30, 4, -3, 30, 4, lining)
    .box(-4, 34, 4, -1, 35, 4, camelL).box(-1, 35, 4, 1, 36, 4, camel)
    .box(1, 35, 4, 3, 37, 4, lining).box(1, 37, 5, 3, 37, 5, gleam)
    .box(1, 35, 5, 1, 36, 5, brass).box(2, 35, 5, 3, 35, 5, brass);
  // 短披后幅挂在已有 cape 骨上，给背后的白发、两条红绸留出三格摆动空间。
  v.part('cape').box(-6, 32, -6, 5, 35, -6, camel).box(-5, 30, -6, 4, 31, -6, camel)
    .box(-4, 29, -6, 4, 29, -6, camelD).box(-4, 28, -6, -2, 28, -6, lining)
    .symBox(4, 32, -6, 4, 35, -6, camelL).symBox(2, 30, -6, 2, 33, -6, camelD);
  v.part('spine').box(-4, 28, -4, 3, 28, -4, red).box(-4, 27, -4, 3, 27, -4, ox)
    .box(-3, 26, -4, 2, 26, -4, red).box(-3, 26, -5, -2, 27, -5, brass)
    .box(-4, 28, 3, -1, 28, 3, redL).box(-4, 26, 3, -1, 26, 3, red);
  v.part('hips').box(-5, 21, -4, -3, 24, -4, oxD).box(-5, 23, -5, -3, 24, -5, oxL)
    .set(-4, 22, -5, brass).box(-5, 21, 3, -4, 23, 3, inkL);

  for (const side of ['L', 'R'] as const) {
    const left = side === 'L', a = left ? 3 : -6, b = left ? 5 : -4;
    // 叠片不跨中线，前侧避开腰绦和手，随各自大腿分开。
    v.part('leg' + side).box(a, 14, 4, b, 18, 4, ink).box(a, 14, 4, b, 14, 4, inkD)
      .box(a, 14, -4, b, 18, -4, ink).box(a, 14, -4, b, 14, -4, inkD)
      .box(left ? a : b, 15, 4, left ? a : b, 18, 4, inkL);
    const lo = left ? 2 : -6, hi = left ? 5 : -3;
    v.part('shin' + side).box(lo, 4, 2, hi, 4, 2, oxL)
      .box(lo, 9, 1, hi, 9, 1, ox).set(left ? hi : lo, 9, 1, brass);
    v.part('foot' + side).box(lo, 2, 3, hi, 2, 3, oxL).set(left ? hi : lo, 2, 3, brass);
  }
}
