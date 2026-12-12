// Each tile stores 8 × 8 rows of 32 voxels. The row masks double as an
// occupancy index for the mesher. Cells stay mutable for in-place painters.
export const VOX_BASE = 2048;
export const VOX_STRIDE = 4096;
export const VOX_STRIDE2 = VOX_STRIDE * VOX_STRIDE;
export const voxKey = (x: number, y: number, z: number) =>
  ((x + VOX_BASE) * VOX_STRIDE + (y + VOX_BASE)) * VOX_STRIDE + (z + VOX_BASE);
export const voxX = (k: number) => Math.floor(k / VOX_STRIDE2) - VOX_BASE;
export const voxY = (k: number) => (Math.floor(k / VOX_STRIDE) % VOX_STRIDE) - VOX_BASE;
export const voxZ = (k: number) => (k % VOX_STRIDE) - VOX_BASE;
export const voxCol = (x: number, z: number) => (x + VOX_BASE) * VOX_STRIDE + (z + VOX_BASE);
export const voxColX = (ck: number) => Math.floor(ck / VOX_STRIDE) - VOX_BASE;
export const voxColZ = (ck: number) => (ck % VOX_STRIDE) - VOX_BASE;

type Cell = { c: number; g: number };
type Tile = { x: number; y: number; z: number; rows: Uint32Array; data: Cell[] };
const tileKey = (x: number, y: number, z: number) => ((x + 512) * 1024 + (y + 512)) * 256 + (z + 128);
export class WorldGrid {
  private tiles = new Map<number, Tile>();
  size = 0;
  private tile(x: number, y: number, z: number, create: boolean) {
    const k = tileKey(x, y, z);
    let t = this.tiles.get(k);
    if (!t && create) {
      t = { x, y, z, rows: new Uint32Array(64), data: new Array<Cell>(2048) };
      this.tiles.set(k, t);
    }
    return t;
  }
  get(k: number) {
    const x = voxX(k),
      y = voxY(k),
      z = voxZ(k);
    return this.tile(x >> 3, y >> 3, z >> 5, false)?.data[((x & 7) * 8 + (y & 7)) * 32 + (z & 31)];
  }
  has(k: number) {
    return this.get(k) !== undefined;
  }
  set(k: number, value: Cell) {
    const x = voxX(k),
      y = voxY(k),
      z = voxZ(k);
    const t = this.tile(x >> 3, y >> 3, z >> 5, true)!;
    const row = (x & 7) * 8 + (y & 7),
      offset = row * 32 + (z & 31);
    if (!t.data[offset]) {
      this.size++;
      t.rows[row] |= 1 << (z & 31);
    }
    t.data[offset] = value;
    return this;
  }
  delete(k: number) {
    const x = voxX(k),
      y = voxY(k),
      z = voxZ(k);
    const t = this.tile(x >> 3, y >> 3, z >> 5, false);
    const row = (x & 7) * 8 + (y & 7),
      offset = row * 32 + (z & 31);
    if (!t?.data[offset]) return false;
    delete t.data[offset];
    t.rows[row] &= ~(1 << (z & 31));
    this.size--;
    return true;
  }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number | null, g: number) {
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const row = (x & 7) * 8 + (y & 7);
        for (let z = z0; z <= z1;) {
          const last = Math.min(z1, z | 31),
            t = this.tile(x >> 3, y >> 3, z >> 5, c !== null);
          if (t) {
            const mask = (-1 << (z & 31)) & (0xffffffff >>> (31 - (last & 31))),
              prev = t.rows[row];
            t.rows[row] = c === null ? prev & ~mask : prev | mask;
            let changed = prev ^ t.rows[row];
            while (changed) {
              this.size += c === null ? -1 : 1;
              changed &= changed - 1;
            }
            for (let i = row * 32 + (z & 31), end = row * 32 + (last & 31); i <= end; i++) {
              if (c === null) delete t.data[i];
              else t.data[i] = { c, g };
            }
          }
          z = last + 1;
        }
      }
  }
  clear() {
    this.tiles.clear();
    this.size = 0;
  }
  occupancy() {
    if (!this.size) return null;
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (const t of this.tiles.values()) {
      x0 = Math.min(x0, t.x * 8 - 1);
      y0 = Math.min(y0, t.y * 8 - 1);
      z0 = Math.min(z0, (t.z - 1) * 32);
      x1 = Math.max(x1, t.x * 8 + 8);
      y1 = Math.max(y1, t.y * 8 + 8);
      z1 = Math.max(z1, (t.z + 2) * 32 - 1);
    }
    const nx = x1 - x0 + 1,
      ny = y1 - y0 + 1,
      nz = z1 - z0 + 1;
    if (nx * ny * nz > 400e6) return null;
    const b = new Uint32Array(nx * ny * (nz / 32));
    const at = (x: number, y: number, z: number) => ((x - x0) * ny + y - y0) * nz + z - z0;
    for (const t of this.tiles.values())
      for (let row = 0; row < 64; row++) {
        b[at(t.x * 8 + (row >> 3), t.y * 8 + (row & 7), t.z * 32) >>> 5] = t.rows[row];
      }
    const occ = (x: number, y: number, z: number) => {
      if (x < x0 || y < y0 || z < z0 || x > x1 || y > y1 || z > z1) return false;
      const i = at(x, y, z);
      return ((b[i >>> 5] >>> (i & 31)) & 1) !== 0;
    };
    return { b, at, occ, ny, nz };
  }
  // Snow needs the highest voxel of each column. Keep first-visit order (snow can
  // create new tiles), but probe the map only once per column in each 8-high tile.
  columnTops(minY: number) {
    const top = new Map<number, number>();
    for (const t of this.tiles.values()) {
      const bottom = t.y * 8;
      for (let x = 0; x < 8; x++) {
        let seen = 0;
        for (let y = Math.max(0, minY - bottom); y < 8; y++) {
          let mask = t.rows[x * 8 + y] & ~seen;
          seen |= mask;
          while (mask) {
            const bit = mask & -mask;
            let h = 7;
            while (h > y && !(t.rows[x * 8 + h] & bit)) h--;
            const col = voxCol(t.x * 8 + x, t.z * 32 + 31 - Math.clz32(bit));
            if ((top.get(col) ?? -Infinity) < bottom + h) top.set(col, bottom + h);
            mask &= mask - 1;
          }
        }
      }
    }
    return top;
  }
  *entries(bits?: NonNullable<ReturnType<WorldGrid['occupancy']>>, { ground = false, cullNorth = false, glowOnly = false } = {}): Generator<[number, Cell]> {
    for (const t of this.tiles.values())
      for (let row = 0; row < 64; row++) {
        let mask = t.rows[row];
        if (!mask) continue;
        const x = t.x * 8 + (row >> 3),
          y = t.y * 8 + (row & 7),
          z = t.z * 32;
        if (bits) {
          const i = bits.at(x, y, z) >>> 5,
            b = bits.b,
            dy = bits.nz >>> 5,
            dx = bits.ny * dy;
          const left = (mask << 1) | (b[i - 1] >>> 31),
            right = (mask >>> 1) | (b[i + 1] << 31);
          // Match VoxWorld's existing face exclusions before allocating a tuple for the cell.
          const below = ground && y <= 0 ? -1 : b[i - dy];
          mask &= ~((cullNorth ? -1 : left) & right & b[i - dx] & b[i + dx] & below & b[i + dy]);
        }
        const first = voxKey(x, y, z);
        while (mask) {
          const bit = 31 - Math.clz32(mask & -mask);
          const cell = t.data[row * 32 + bit];
          if (cell && (!glowOnly || cell.g)) yield [first + bit, cell];
          mask &= mask - 1;
        }
      }
  }
  [Symbol.iterator]() {
    return this.entries();
  }
  *keys() {
    for (const t of this.tiles.values()) for (let row = 0; row < 64; row++) {
      const first = voxKey(t.x * 8 + (row >> 3), t.y * 8 + (row & 7), t.z * 32);
      for (let mask = t.rows[row]; mask; mask &= mask - 1) yield first + 31 - Math.clz32(mask & -mask);
    }
  }
  *values() {
    for (const t of this.tiles.values()) for (let row = 0; row < 64; row++) {
      for (let mask = t.rows[row]; mask; mask &= mask - 1) yield t.data[row * 32 + 31 - Math.clz32(mask & -mask)];
    }
  }
}
