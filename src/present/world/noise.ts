// 大地图用的定死噪声：整数哈希 + 值噪声 + 分形叠加。同一个坐标永远算出同一个数（不随机、不看时间），地图每次都一样。
export function hash2(x: number, z: number, s = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const fade = (t: number) => t * t * (3 - 2 * t);
/** value noise in 0..1 (one lattice per unit) */
export function vnoise(x: number, z: number, s = 0) {
  const xi = Math.floor(x), zi = Math.floor(z), fx = fade(x - xi), fz = fade(z - zi);
  const a = hash2(xi, zi, s), b = hash2(xi + 1, zi, s), c = hash2(xi, zi + 1, s), d = hash2(xi + 1, zi + 1, s);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}
/** fractal sum in −1..1 */
export function fbm(x: number, z: number, oct = 3, s = 0) {
  let v = 0, amp = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { v += (vnoise(x * f, z * f, s + i * 17) * 2 - 1) * amp; n += amp; amp *= 0.5; f *= 2.03; }
  return v / n;
}
export const smooth = (e0: number, e1: number, x: number) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
