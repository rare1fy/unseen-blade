// 地形分块：32 × 32 米一块，每米一列只存高度（风雨千程的做法），顶面同高同色的合成大矩形，侧面只在比邻居高的地方出；
// 再撒上这块里的树和石头（定死的位置，按坐标哈希），水面一张平面。镜头附近按需分帧建，走远了卸掉；远处用 8 米一点的粗面。
import * as THREE from 'three';
import { Geo } from './geo';
import { cellAt, scatter, ZONES, roadX, PATHS, floorH, type Cell } from './jianmen';
import { pine, broadleaf, rock, C } from './buildings';

export const CH = 32;
export interface Chunk { cx: number; cz: number; mesh: THREE.Mesh | null; water: THREE.Mesh | null }
/** the tree / rock of the 4 m block at (gx, gz) (multiples of 4), or null: fixed by the block's hash, off the road, the places, the
 *  paths, the water, the rock and the open fields. r = the trunk's radius for the collision */
export function treeAt(gx: number, gz: number): { x: number; y: number; z: number; s: number; r: number; kind: 'pine' | 'leaf' | 'rock'; alt: boolean } | null {
  const r0 = scatter(gx, gz, 1), r1 = scatter(gx, gz, 2), r2 = scatter(gx, gz, 3), x = gx + 0.8 + r1 * 2.4, z = gz + 0.8 + r2 * 2.4;
  if (r0 >= 0.55 && r0 <= 0.96) return null;
  const c = cellAt(Math.floor(x), Math.floor(z));
  if (c.kind !== 0 || Math.abs(x - roadX(z)) < 7 || inZone(x, z, 4) || onPath(x, z, 2)) return null;
  const rise = c.h - floorH(z), north = z < -20, dense = rise > 4 ? 0.55 : north ? 0.32 : 0.1;
  if (z > 200 && z < 350 && rise < 2) return null;
  if (r0 < dense) { const s = north || rise > 10 ? 0.9 + r1 * 0.5 : 0.8 + r1 * 0.4; return { x, y: c.h, z, s, r: 0.3 * s, kind: north || rise > 10 ? 'pine' : 'leaf', alt: r2 < 0.5 }; }
  if (r0 > 0.96) { const s = 0.5 + r1 * 0.7; return { x, y: c.h, z, s, r: s * 0.9, kind: 'rock', alt: false }; }
  return null;
}
const waterMat = new THREE.MeshStandardMaterial({ color: 0x3c6a78, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.8, emissive: new THREE.Color(0x0e1c22) });

function inZone(x: number, z: number, pad: number) { for (const zn of ZONES) if (x > zn.x0 - pad && x < zn.x1 + pad && z > zn.z0 - pad && z < zn.z1 + pad) return true; return false; }
function onPath(x: number, z: number, pad: number) {
  for (const p of PATHS) { const vx = p.b[0] - p.a[0], vz = p.b[1] - p.a[1], L2 = vx * vx + vz * vz, t = Math.max(0, Math.min(1, ((x - p.a[0]) * vx + (z - p.a[1]) * vz) / L2)); if (Math.hypot(x - p.a[0] - vx * t, z - p.a[1] - vz * t) < p.w + pad) return true; }
  return false;
}

export function* buildChunk(cx: number, cz: number): Generator<void, Chunk> {
  const N = CH + 2, H = new Int16Array(N * N), cells: Cell[] = new Array(N * N), X0 = cx * CH, Z0 = cz * CH;
  for (let j = 0; j < N; j++) { for (let i = 0; i < N; i++) { const c = cellAt(X0 + i - 1, Z0 + j - 1); cells[j * N + i] = c; H[j * N + i] = c.h; } if ((j & 7) === 7) yield; }
  const g = new Geo(), at = (i: number, j: number) => j * N + i + N + 1;   // (i, j) inside the chunk
  // tops: greedy rectangles of the same height and colour
  const done = new Uint8Array(CH * CH);
  for (let j = 0; j < CH; j++) for (let i = 0; i < CH; i++) {
    if (done[j * CH + i]) continue;
    const c = cells[at(i, j)];
    let w = 1; while (i + w < CH && !done[j * CH + i + w] && cells[at(i + w, j)].h === c.h && cells[at(i + w, j)].col === c.col) w++;
    let d = 1; grow: while (j + d < CH) { for (let k = 0; k < w; k++) { const e = cells[at(i + k, j + d)]; if (done[(j + d) * CH + i + k] || e.h !== c.h || e.col !== c.col) break grow; } d++; }
    for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) done[(j + b) * CH + i + a] = 1;
    const x0 = X0 + i, z0 = Z0 + j, x1 = x0 + w, z1 = z0 + d, y = c.h;
    // a bevel line only where the ground drops away at the rectangle's edge
    const lo = (ii: number, jj: number) => H[at(ii, jj)] < c.h;
    let oW = 0, oE = 0, oN = 0, oS = 0;
    for (let b = 0; b < d; b++) { if (lo(i - 1, j + b)) oW = 1; if (lo(i + w, j + b)) oE = 1; }
    for (let a = 0; a < w; a++) { if (lo(i + a, j - 1)) oN = 1; if (lo(i + a, j + d)) oS = 1; }
    g.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, 1, 0], c.col, w * 2, d * 2, [oW, oE, oN, oS]);
  }
  yield;
  // sides: where a column stands above its neighbour, one wall of the drop, merged along runs of the same height pair
  const side = (i: number, j: number, di: number, dj: number) => { const a = cells[at(i, j)], b = H[at(i + di, j + dj)]; return a.h > b ? a : null; };
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const alongX = dj !== 0;
    for (let line = 0; line < CH; line++) {
      for (let k = 0; k < CH;) {
        const i = alongX ? k : line, j = alongX ? line : k, a = side(i, j, di, dj);
        if (!a) { k++; continue; }
        const lowH = H[at(i + di, j + dj)];
        let n = 1; while (k + n < CH) { const ii = alongX ? k + n : line, jj = alongX ? line : k + n, b = side(ii, jj, di, dj); if (!b || b.h !== a.h || H[at(ii + di, jj + dj)] !== lowH || b.side !== a.side) break; n++; }
        const y0 = lowH, y1 = a.h, s0 = Math.max(0.68, 1 - (y1 - y0) * 0.004);
        // rock faces: dark bands every 6 m (the strata), drawn as separate strips
        const bands = a.kind === 3 || y1 - y0 > 5 ? Math.max(1, Math.round((y1 - y0) / 6)) : 1;
        for (let bi = 0; bi < bands; bi++) {
          const ya = y0 + (y1 - y0) * bi / bands, yb = y0 + (y1 - y0) * (bi + 1) / bands, col = bands > 1 && (bi & 1) ? C.stoneD : a.side;
          if (alongX) {
            const x0 = X0 + k, x1 = x0 + n, z = Z0 + j + (dj > 0 ? 1 : 0);
            g.quad([x0, ya, z], [x1, ya, z], [x1, yb, z], [x0, yb, z], [0, 0, dj], col, n * 2, (yb - ya) * 2, [1, 1, bi === 0 ? 0 : 1, 1], [s0, s0, 1, 1]);
          } else {
            const z0 = Z0 + k, z1 = z0 + n, x = X0 + i + (di > 0 ? 1 : 0);
            g.quad([x, ya, z0], [x, ya, z1], [x, yb, z1], [x, yb, z0], [di, 0, 0], col, n * 2, (yb - ya) * 2, [1, 1, bi === 0 ? 0 : 1, 1], [s0, s0, 1, 1]);
          }
        }
        k += n;
      }
    }
    yield;
  }
  // ground detail: tufts of grass, stones, ruts — small whole blocks (never single-cell speckle on the surface itself)
  for (let j = 0; j < CH; j++) for (let i = 0; i < CH; i++) {
    const c = cells[at(i, j)], x = X0 + i, z = Z0 + j, r = scatter(x, z, 7);
    if (c.kind === 0 && r < 0.05) { const s = scatter(x, z, 8), w = 0.25 + s * 0.3, ox = x + 0.2 + s * 0.5, oz = z + 0.2 + scatter(x, z, 9) * 0.5;
      g.box(ox - w, c.h, oz - w * 0.7, ox + w, c.h + 0.18 + s * 0.22, oz + w * 0.7, s < 0.5 ? 0x55663a : 0x7a8450); }
    else if (c.kind === 0 && r > 0.992) { const s = scatter(x, z, 10); g.box(x + 0.3, c.h - 0.05, z + 0.3, x + 0.6 + s * 0.3, c.h + 0.16, z + 0.55 + s * 0.2, 0x8a8478, { top: 0x9c968a }); }
    else if (c.kind === 1 && r < 0.012) { const s = scatter(x, z, 11); g.box(x + 0.2, c.h, z + 0.3, x + 0.45 + s * 0.2, c.h + 0.1, z + 0.5, 0x6e6450); }
  }
  // trees and rocks: one try per 4 m block (treeAt — the same rule the collision reads)
  for (let bj = 0; bj < CH; bj += 4) for (let bi = 0; bi < CH; bi += 4) {
    const t = treeAt(X0 + bi, Z0 + bj); if (!t) continue;
    if (t.kind === 'pine') pine(g, t.x, t.y, t.z, t.s); else if (t.kind === 'leaf') broadleaf(g, t.x, t.y, t.z, t.s, t.alt ? C.leafB : C.leafA); else rock(g, t.x, t.y, t.z, t.s);
  }
  yield;
  // water: one plane per level over the wet cells' bounds
  let water: THREE.Mesh | null = null;
  { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y = 0, n = 0; for (let j = 0; j < CH; j++) for (let i = 0; i < CH; i++) { const c = cells[at(i, j)]; if (c.water != null) { n++; y += c.water; x0 = Math.min(x0, i); x1 = Math.max(x1, i + 1); z0 = Math.min(z0, j); z1 = Math.max(z1, j + 1); } }
    if (n) { const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), waterMat); m.rotation.x = -Math.PI / 2; m.position.set(X0 + (x0 + x1) / 2, y / n, Z0 + (z0 + z1) / 2); m.renderOrder = 2; m.updateMatrix(); m.matrixAutoUpdate = false; water = m; } }
  const mesh = g.mesh();
  if (mesh) mesh.name = `chunk_${cx}_${cz}`;
  return { cx, cz, mesh, water };
}

// ------------------------------------------------------------------ the far: 8 m blocks, flat tops and their drops (no shadow)
// (it lies 1 m under the real ground and is cut away round the hero, where the built chunks are: world.ts sets FAR_CUT)
export const FAR = 256, FG = 8;
export const FAR_CUT = { value: new THREE.Vector3(0, 0, 0) };
export function buildFar(fx: number, fz: number): THREE.Mesh {
  const n = FAR / FG, X0 = fx * FAR, Z0 = fz * FAR, pos: number[] = [], col: number[] = [], nor: number[] = [], c = new THREE.Color();
  const H = (i: number, j: number) => cellAt(X0 + i * FG + FG / 2, Z0 + j * FG + FG / 2);
  // (its height: the lowest of the block's centre and corners, 1.5 m down — it must never poke up through the real ground)
  const low = (i: number, j: number) => { let m = 1e9; for (const [a, b] of [[4, 4], [0, 0], [7, 0], [0, 7], [7, 7]]) m = Math.min(m, cellAt(X0 + i * FG + a, Z0 + j * FG + b).h); return m - 1.5; };
  const hs = new Float32Array((n + 2) * (n + 2)), cs: number[] = [];
  for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) { const e = H(i, j); hs[(j + 1) * (n + 2) + i + 1] = low(i, j); cs[(j + 1) * (n + 2) + i + 1] = e.water != null ? 0x3c6a78 : e.col; }
  const h = (i: number, j: number) => hs[(j + 1) * (n + 2) + i + 1];
  const quad = (p: number[][], nn: number[], k: number) => { c.set(k).multiplyScalar(0.9); for (const v of [0, 1, 2, 0, 2, 3]) { pos.push(...p[v]); nor.push(...nn); col.push(c.r, c.g, c.b); } };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const y = h(i, j), x0 = X0 + i * FG, z0 = Z0 + j * FG, x1 = x0 + FG, z1 = z0 + FG, k = cs[(j + 1) * (n + 2) + i + 1];
    quad([[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], [0, 1, 0], k);
    const sideK = new THREE.Color(k).multiplyScalar(0.72).getHex();
    const e = h(i + 1, j); if (e < y) quad([[x1, e, z0], [x1, y, z0], [x1, y, z1], [x1, e, z1]], [1, 0, 0], sideK);
    const w = h(i - 1, j); if (w < y) quad([[x0, w, z1], [x0, y, z1], [x0, y, z0], [x0, w, z0]], [-1, 0, 0], sideK);
    const s = h(i, j + 1); if (s < y) quad([[x0, s, z1], [x1, s, z1], [x1, y, z1], [x0, y, z1]], [0, 0, 1], sideK);
    const nn = h(i, j - 1); if (nn < y) quad([[x1, nn, z0], [x0, nn, z0], [x0, y, z0], [x1, y, z0]], [0, 0, -1], sideK);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, farMat); m.name = `far_${fx}_${fz}`; m.matrixAutoUpdate = false; m.updateMatrix();
  return m;
}
const farMat = new THREE.MeshLambertMaterial({ vertexColors: true });
farMat.onBeforeCompile = sh => {
  sh.uniforms.uFarCut = FAR_CUT;
  sh.vertexShader = 'varying vec3 vFarW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vFarW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = 'varying vec3 vFarW; uniform vec3 uFarCut;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (uFarCut.z > 0.0 && length(vFarW.xz - uFarCut.xy) < uFarCut.z) discard;');
};
farMat.customProgramCacheKey = () => 'farcut';
