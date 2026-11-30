// Each input is one bone and one material. Moving joints retain the faces between them.
// Joins coplanar faces with uniform colour into 2D rectangles, AND joins faces with 1D-invariant
// corner AO/colour (`canW` or `canH`) into exact bilinear-AO strips, keeping every exposed bevel intact.
const packCol = (c: number[], a: number) => {
  const r = Math.min(511, Math.max(0, (c[a] * 256 + 0.5) | 0));
  const g = Math.min(511, Math.max(0, (c[a + 1] * 256 + 0.5) | 0));
  const b = Math.min(511, Math.max(0, (c[a + 2] * 256 + 0.5) | 0));
  return (r << 18) | (g << 9) | b;
};

export function mergeActorFaces(arrays: number[][], cell: number) {
  const [p, n, c, uv, indices, edges, sizes] = arrays, count = indices.length / 6;
  const uniPlanes = new Map<number, Map<number, number>>();
  const stripPlanes = new Map<string, Map<number, number>>();
  const keys = new Int32Array(count);
  const flags = new Uint8Array(count); // bit 0: canW (constant along u), bit 1: canH (constant along v)
  const visited = new Uint8Array(count);
  const planeOf: Array<Map<number, number> | undefined> = new Array(count);

  for (let q = 0; q < count; q++) {
    const i = q * 12;
    // Corner layout: 0:(0,0), 1:(1,0), 2:(1,1), 3:(0,1) where u = step 0->1, v = step 0->3
    const c0 = packCol(c, i), c1 = packCol(c, i + 3), c2 = packCol(c, i + 6), c3 = packCol(c, i + 9);
    const canW = c0 === c1 && c3 === c2;
    const canH = c0 === c3 && c1 === c2;
    if (!canW && !canH) continue;
    flags[q] = (canW ? 1 : 0) | (canH ? 2 : 0);
    const axis = n[i] ? 0 : n[i + 1] ? 1 : 2, u = (axis + 1) % 3, v = (axis + 2) % 3;
    const sign = n[i + axis] > 0 ? 1 : 0;
    const diag = (indices[q * 6] - q * 4) & 3;
    const slice = (Math.round(p[i + axis] / cell) + 2048) & 4095;
    const planeId = ((axis * 2 + sign) * 4 + diag) * 4096 + slice;
    let cells: Map<number, number> | undefined;
    if (canW && canH) {
      const uKey = planeId * 134217728 + c0; // 17 + 27 = 44 bits (< 2^53 safe integer)
      cells = uniPlanes.get(uKey);
      if (!cells) uniPlanes.set(uKey, (cells = new Map()));
    } else {
      const sKey = `${planeId}:${c0}:${c1}:${c2}:${c3}`;
      cells = stripPlanes.get(sKey);
      if (!cells) stripPlanes.set(sKey, (cells = new Map()));
    }
    const key = Math.round(p[i + u] / cell) * 4096 + Math.round(p[i + v] / cell);
    keys[q] = key; cells.set(key, q); planeOf[q] = cells;
  }

  const out: number[][] = [[], [], [], [], [], [], []];
  const [P, N, C, U, I, E, S] = out;
  for (let q = 0; q < count; q++) {
    if (visited[q]) continue;
    const cells = planeOf[q], key = keys[q], edge = q * 16, fl = flags[q];
    let w = 1, h = 1, right = q, upper = q, corner = q;
    if (cells) {
      if (fl & 1) {
        while (!edges[right * 16 + 1]) {
          const next = cells.get(key + w * 4096);
          if (next === undefined || visited[next] || !(flags[next] & 1) || edges[next * 16] ||
              edges[next * 16 + 2] !== edges[edge + 2] || edges[next * 16 + 3] !== edges[edge + 3]) break;
          w++; right = next;
        }
      }
      corner = right;
      if ((fl & 2) && !edges[edge + 3]) rows: for (;;) {
        const first = cells.get(key + h), last = cells.get(key + (w - 1) * 4096 + h);
        if (first === undefined || last === undefined) break;
        for (let x = 0; x < w; x++) {
          const next = cells.get(key + x * 4096 + h);
          if (next === undefined || visited[next] || !(flags[next] & 2) || edges[next * 16 + 2] ||
              edges[next * 16] !== (x === 0 ? edges[edge] : 0) ||
              edges[next * 16 + 1] !== (x === w - 1 ? edges[right * 16 + 1] : 0) ||
              edges[next * 16 + 3] !== edges[first * 16 + 3]) break rows;
        }
        h++; upper = first; corner = last;
        if (edges[first * 16 + 3]) break;
      }
      for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) visited[cells.get(key + x * 4096 + y)!] = 1;
    }
    const base = P.length / 3;
    for (let k = 0; k < 4; k++) {
      const from = (k === 0 ? q : k === 1 ? right : k === 2 ? corner : upper) * 12 + k * 3;
      P.push(p[from], p[from + 1], p[from + 2]); N.push(n[from], n[from + 1], n[from + 2]); C.push(c[from], c[from + 1], c[from + 2]);
      U.push(uv[q * 8 + k * 2] * w, uv[q * 8 + k * 2 + 1] * h); S.push(sizes[q * 8] * w, sizes[q * 8 + 1] * h);
      E.push(edges[edge], edges[right * 16 + 1], edges[edge + 2], edges[upper * 16 + 3]);
    }
    for (let k = 0; k < 6; k++) I.push(indices[q * 6 + k] - q * 4 + base);
  }
  return out;
}
