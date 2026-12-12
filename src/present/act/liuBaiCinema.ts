import type { VoxChar } from '../look/voxkit';

// 左肩斜挂的烟褐旧氅。正面留出腰和双手，背面让银白马尾压在干净的大色面上。
const INK = 0x292329, DEEP = 0x393138, ASH = 0x51474a, DUST = 0x6a5b54, LIGHT = 0x8a7461;
const WINE = 0x5a2027, MADDER = 0x802e2e, WORN = 0xa04a37;

// 每行是同一整幅布的左右界和背面深度，按肩部到下摆的顺序。
// 内侧贴近身体、垂到小腿。外侧被风翻起，旧裂口将飞边分成两片。
const DRAPE: ReadonlyArray<readonly [number, number, number]> = [
  [1, 7, -6], [1, 9, -6], [1, 10, -6], [2, 11, -6], // y35..32
  [2, 12, -6], [3, 13, -6], [4, 15, -7], [5, 17, -7],
  [5, 18, -8], [5, 20, -9], [5, 22, -9], [6, 23, -10],
  [6, 24, -10], [6, 26, -11], [6, 27, -11], [7, 29, -12],
  [7, 30, -12], [7, 32, -13], [8, 32, -13], [8, 29, -14],
  [8, 27, -15], [9, 30, -15], [9, 30, -16], [9, 28, -16],
  [10, 25, -17], [10, 23, -17], [10, 20, -17], [11, 18, -18],
  [11, 15, -18], [12, 14, -18], // y7..6
];

function torn(x: number, y: number): boolean {
  if (y >= 15 && y <= 17 && x >= 23 + (y - 15) * 4) return true;
  return y <= 12 && x >= Math.max(15, 8 + y) && x <= 21;
}

function mantle(v: VoxChar) {
  // 与已有披风动作链共用，关节藏在褶里，布料不随腿骨分开。
  v.bone('clA1', 'chest', 5, 35, -4.5).bone('clA2', 'clA1', 14, 21, -11);
  const depthAt = new Map<number, number>();
  for (const [row, [left, right, baseZ]] of DRAPE.entries()) {
    const y = 35 - row;
    v.part(y >= 21 ? 'clA1' : 'clA2');
    for (let x = left; x <= right; x++) {
      const u = (x - left) / Math.max(12, right - left);
      // 两道宽幅折褶错开受光。后侧凹处收暗，外侧翻起一点绛色衬布。
      const depth = u < 0.13 ? 1 : u < 0.34 ? 0 : u < 0.47 ? 1
        : u < 0.57 ? 0 : u < 0.72 ? -1 : u < 0.84 ? 0 : u < 0.94 ? 1 : 2;
      let z = baseZ + (y > 31 ? 0 : y >= 27 && x <= 5 ? Math.max(0, depth) : depth);
      // 控制相邻两排的落差，让双层折面始终有一格搭接。
      const previous = depthAt.get(x);
      if (previous !== undefined) z = Math.max(previous - 1, Math.min(previous + 1, z));
      depthAt.set(x, z);
      if (torn(x, y)) continue;
      const returnEdge = x >= 18 && (x >= right - 2 || torn(x + 1, y));
      const hem = y < 12 || (y < 17 && x > 19 && torn(x, y - 1));
      const fold = u < 0.12 ? DEEP : u < 0.32 ? ASH : u < 0.44 ? DEEP
        : u < 0.49 ? INK : u < 0.65 ? DUST : u < 0.80 ? ASH : DEEP;
      const outer = returnEdge ? (x === right ? WORN : MADDER) : hem ? DEEP : fold;
      const inside = returnEdge ? MADDER : hem || (u > 0.74 && y < 25) ? WINE
        : u < 0.18 ? ASH : u < 0.38 ? DEEP : u < 0.54 ? ASH : INK;
      // 双层衬里让折面互相搭住。肩口只填空位，保留原有披肩与臂窝。
      if (!v.get(x, y, z)) v.set(x, y, z, outer);
      if (!v.get(x, y, z + 1)) v.set(x, y, z + 1, inside);
    }
  }
}

export function sculptCinema(v: VoxChar): void {
  // 保留宽檐、断口和旧铁顶。弱化同心纹，裂口两侧各留一处旧绛布补缀。
  v.paint(({ x, y, z, c }) => {
    if (y >= 59) return;
    if (x <= -12 && x >= -16 && ((z >= 3 && z <= 4) || (z >= 10 && z <= 11)))
      return y === 49 ? WINE : x === -12 ? WORN : MADDER;
    if (c === 0x8e6f52) return 0x876c51;
    if (c === 0x281f19) return y === 49 ? 0x251f22 : 0x463730;
    if (c === 0x3d3027) return y === 49 ? 0x302626 : 0x514037;
    if (c === 0x5c4a3c) return 0x635044;
  }, 'hat');
  v.paint(({ c, x, y }) => {
    if (c === 0x6a5c52) return x >= 3 ? ASH : DEEP;
    if (c === 0x857569) return y === 37 ? LIGHT : DUST;
    if (c === 0x463c36) return INK;
    if (c === 0xc8c2ba) return 0xd1b180;
    if (c === 0x8e8882) return 0x927251;
  }, 'chest');
  mantle(v);
}
