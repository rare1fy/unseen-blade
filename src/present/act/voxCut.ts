// 12-05 破坏系统：把一块体素沿一个平面切成两块（一闪切景、积木件的「切开」）。
// 切口是真正的平面（不是按格子分出来的阶梯）：完全在平面一侧的格子照常合面（VoxWorld），被平面穿过的格子逐格按平面裁开、
// 补上切面（芯色）。相邻的被裁格子共用同一个裁口多边形，所以切面是一整片平的。纯几何，不碰场景。
import * as THREE from 'three';
import { VoxWorld } from '../look/voxkit';
import { voxX, voxY, voxZ } from '../look/worldGrid';

/** one cell of a voxel piece (integer cell coords; the cell fills [x, x+1] × [y, y+1] × [z, z+1] cells) */
export interface VCell { x: number; y: number; z: number; c: number }
/** one side of a cut */
export interface CutSide {
  /** merged geometry (voxToon attributes), local metres; null when this side is empty */
  geo: THREE.BufferGeometry;
  /** the cells wholly on this side (for cutting / breaking it again) and the cells the plane went through (counted on both sides) */
  cells: VCell[]; edge: VCell[];
  min: THREE.Vector3; max: THREE.Vector3; com: THREE.Vector3;
}

/** the cells a builder puts into a VoxWorld (prop models are written as builders) */
export function recordCells(build: (w: VoxWorld) => void, cell: number): VCell[] {
  const w = new VoxWorld(cell); build(w);
  const out: VCell[] = [];
  for (const [k, v] of w.cells as Map<number, { c: number; g: number }>) out.push({ x: voxX(k), y: voxY(k), z: voxZ(k), c: v.c });
  return out;
}

const DIRS: Array<[number, number, number]> = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const TAN: Array<[[number, number, number], [number, number, number]]> = [[[0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0]], [[1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 1, 0]]];
const CORNER: Array<[number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const EDGES: Array<[number, number]> = [[0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
const key = (x: number, y: number, z: number) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);

type Buf = { P: number[]; N: number[]; C: number[]; U: number[]; E: number[]; S: number[]; I: number[] };
const buf = (): Buf => ({ P: [], N: [], C: [], U: [], E: [], S: [], I: [] });
const _col = new THREE.Color();

/** a convex polygon (≥ 3 points, metres) as a fan; flip = reverse the winding */
function poly(b: Buf, pts: number[][], n: number[], col: number, shade: number, flip: boolean) {
  if (pts.length < 3) return;
  const base = b.P.length / 3; _col.set(col);
  for (const p of pts) { b.P.push(p[0], p[1], p[2]); b.N.push(n[0], n[1], n[2]); b.C.push(_col.r * shade, _col.g * shade, _col.b * shade); b.U.push(0.5, 0.5); b.E.push(0, 0, 0, 0); b.S.push(1, 1); }
  for (let i = 1; i + 1 < pts.length; i++) { if (flip) b.I.push(base, base + i + 1, base + i); else b.I.push(base, base + i, base + i + 1); }
}

/** Sutherland–Hodgman against one half-space: keep the part where sign · f ≥ 0 */
function clip(pts: number[][], f: number[], sign: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length, fa = f[i] * sign, fb = f[j] * sign, a = pts[i], c = pts[j];
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t]); }
  }
  return out;
}

export interface CutOpts {
  /** the colour of the cut face for a cell of colour c (the core of the material: pale bamboo, raw wood, fresh stone) */
  core?: (c: number) => number;
  rim?: number; edge?: number;
}

/**
 * Cut `cells` (cell size s metres, local frame) by the plane n · p = h (p in local metres; n unit). Returns the two sides:
 * lo = the part with n · p < h (what stays standing when n points up), hi = the part above it. A side with nothing in it is null.
 */
export function cutCells(cells: VCell[], s: number, n: [number, number, number], h: number, o: CutOpts = {}): { lo: CutSide | null; hi: CutSide | null } {
  const all = new Set<number>(); for (const c of cells) all.add(key(c.x, c.y, c.z));
  const f = (x: number, y: number, z: number) => { const v = n[0] * x * s + n[1] * y * s + n[2] * z * s - h; return Math.abs(v) < 1e-6 ? 1e-6 : v; };
  const lo: VCell[] = [], hi: VCell[] = [], mid: VCell[] = [];
  for (const c of cells) {
    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < 8; i++) { const v = f(c.x + (i & 1), c.y + ((i >> 1) & 1), c.z + ((i >> 2) & 1)); if (v < mn) mn = v; if (v > mx) mx = v; }
    if (mx <= 0) lo.push(c); else if (mn >= 0) hi.push(c); else mid.push(c);
  }
  const core = o.core ?? ((c: number) => c);
  // the cells the plane goes through: each cube clipped to its part on either side, plus its piece of the cut face
  const bl = buf(), bh = buf();
  // an in-plane basis for ordering the cut polygon's points
  const nv = new THREE.Vector3(n[0], n[1], n[2]), u = new THREE.Vector3(1, 0, 0); if (Math.abs(nv.x) > 0.9) u.set(0, 0, 1);
  u.addScaledVector(nv, -u.dot(nv)).normalize(); const v = new THREE.Vector3().crossVectors(nv, u);
  for (const c of mid) {
    const fc: number[] = [], pc: number[][] = [];
    for (let i = 0; i < 8; i++) { const x = c.x + (i & 1), y = c.y + ((i >> 1) & 1), z = c.z + ((i >> 2) & 1); fc.push(f(x, y, z)); pc.push([x * s, y * s, z * s]); }
    for (let d = 0; d < 6; d++) {
      const [dx, dy, dz] = DIRS[d]; if (all.has(key(c.x + dx, c.y + dy, c.z + dz))) continue;   // shared with a neighbour: inside the piece
      const [t1, t2] = TAN[d], cx = c.x + 0.5 + dx * 0.5, cy = c.y + 0.5 + dy * 0.5, cz = c.z + 0.5 + dz * 0.5;
      const pts: number[][] = [], fs: number[] = [];
      for (const [s1, s2] of CORNER) { const x = cx + (t1[0] * s1 + t2[0] * s2) * 0.5, y = cy + (t1[1] * s1 + t2[1] * s2) * 0.5, z = cz + (t1[2] * s1 + t2[2] * s2) * 0.5; pts.push([x * s, y * s, z * s]); fs.push(f(x, y, z)); }
      const pos = dx + dy + dz > 0;
      poly(bl, clip(pts, fs, -1), DIRS[d], c.c, 1, !pos);
      poly(bh, clip(pts, fs, 1), DIRS[d], c.c, 1, !pos);
    }
    // the cut face: where the plane crosses the cube's edges, in order round the normal
    const cut: number[][] = [];
    for (const [a, b] of EDGES) { const fa = fc[a], fb = fc[b]; if ((fa > 0) === (fb > 0)) continue; const t = fa / (fa - fb), A = pc[a], B = pc[b]; cut.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]); }
    if (cut.length >= 3) {
      let mx = 0, my = 0, mz = 0; for (const p of cut) { mx += p[0]; my += p[1]; mz += p[2]; } mx /= cut.length; my /= cut.length; mz /= cut.length;
      const ang = (p: number[]) => Math.atan2((p[0] - mx) * v.x + (p[1] - my) * v.y + (p[2] - mz) * v.z, (p[0] - mx) * u.x + (p[1] - my) * u.y + (p[2] - mz) * u.z);
      cut.sort((p, q) => ang(p) - ang(q));
      const cc = core(c.c);
      poly(bl, cut, n, cc, 1, false);                       // the standing part's cut face looks along +n
      poly(bh, cut, [-n[0], -n[1], -n[2]], cc, 0.9, true);   // the cut-off part's looks back along −n
    }
  }
  const side = (full: VCell[], b: Buf): CutSide | null => {
    if (!full.length && !b.I.length) return null;
    let base: THREE.BufferGeometry | null = null;
    if (full.length) { const w = new VoxWorld(s); for (const c of full) w.set(c.x, c.y, c.z, c.c); const ms = w.build({ rim: o.rim ?? 0.3, edge: o.edge ?? 0.16 }); base = ms[0]?.geometry ?? null; for (let i = 1; i < ms.length; i++) ms[i].geometry.dispose(); }
    const geo = join(base, b); base?.dispose();
    const min = new THREE.Vector3(Infinity, Infinity, Infinity), max = new THREE.Vector3(-Infinity, -Infinity, -Infinity), com = new THREE.Vector3(); let m = 0;
    for (const c of full) { min.min(_v.set(c.x * s, c.y * s, c.z * s)); max.max(_v.set((c.x + 1) * s, (c.y + 1) * s, (c.z + 1) * s)); com.x += (c.x + 0.5) * s; com.y += (c.y + 0.5) * s; com.z += (c.z + 0.5) * s; m++; }
    for (let i = 0; i < b.P.length; i += 3) { _v.set(b.P[i], b.P[i + 1], b.P[i + 2]); min.min(_v); max.max(_v); }
    if (m) com.multiplyScalar(1 / m); else com.copy(min).add(max).multiplyScalar(0.5);
    return { geo, cells: full, edge: mid, min, max, com };
  };
  return { lo: side(lo, bl), hi: side(hi, bh) };
}
const _v = new THREE.Vector3();

/** the greedy mesh of the whole cells and the clipped cells' polygons in one geometry (one draw) */
function join(base: THREE.BufferGeometry | null, b: Buf): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const names: Array<[string, keyof Buf, number]> = [['position', 'P', 3], ['normal', 'N', 3], ['color', 'C', 3], ['aVox', 'U', 2], ['aOpen', 'E', 4], ['aSize', 'S', 2]];
  const n0 = base ? base.attributes.position.count : 0, n1 = b.P.length / 3;
  for (const [name, k, w] of names) {
    const arr = new Float32Array((n0 + n1) * w);
    if (base) arr.set(base.attributes[name].array as Float32Array, 0);
    arr.set(b[k], n0 * w);
    g.setAttribute(name, new THREE.BufferAttribute(arr, w));
  }
  const i0 = base?.index ? base.index.array : null, ni = (i0 ? i0.length : 0) + b.I.length;
  const idx = n0 + n1 > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  if (i0) idx.set(i0 as ArrayLike<number>, 0);
  for (let i = 0, o = i0 ? i0.length : 0; i < b.I.length; i++) idx[o + i] = b.I[i] + n0;
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
  return g;
}

/** a piece's cells as one geometry (no cut) */
export function cellsGeometry(cells: VCell[], s: number, o: { rim?: number; edge?: number } = {}): THREE.BufferGeometry | null {
  if (!cells.length) return null;
  const w = new VoxWorld(s); for (const c of cells) w.set(c.x, c.y, c.z, c.c);
  const ms = w.build({ rim: o.rim ?? 0.3, edge: o.edge ?? 0.16 }); for (let i = 1; i < ms.length; i++) ms[i].geometry.dispose();
  return ms[0]?.geometry ?? null;
}
