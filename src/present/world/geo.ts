// 大地图的网格拼装：直接写四边形和方块（不走体素格子），顶点色 + 方块材质（voxToon）的倒角和明暗。
// 地形、房子、树都用它：一块地 / 一间房一个网格，一次绘制。
import * as THREE from 'three';
import { voxToon } from '../look/voxkit';

type V = [number, number, number];
const tmp = new THREE.Color();

export class Geo {
  P: number[] = []; N: number[] = []; C: number[] = []; U: number[] = []; S: number[] = []; E: number[] = []; I: number[] = [];
  get quads() { return this.P.length / 12; }
  /** a quad a-b-c-d (any winding), its normal n; su × sv = its size in bevel units (edge a-b runs along u); open = which edges
   *  get the bevel line [a-d, b-c, a-b, d-c]; shade = per-corner brightness */
  quad(a: V, b: V, c: V, d: V, n: V, col: number, su: number, sv: number, open: [number, number, number, number] = [1, 1, 1, 1], shade: [number, number, number, number] = [1, 1, 1, 1]) {
    const base = this.P.length / 3;
    tmp.set(col);
    const uv: Array<[number, number]> = [[0, 0], [su, 0], [su, sv], [0, sv]];
    [a, b, c, d].forEach((p, i) => {
      this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]);
      const s = shade[i]; this.C.push(tmp.r * s, tmp.g * s, tmp.b * s);
      this.U.push(uv[i][0], uv[i][1]); this.S.push(su, sv); this.E.push(open[0], open[1], open[2], open[3]);
    });
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], fx = c[0] - a[0], fy = c[1] - a[1], fz = c[2] - a[2];
    const dot = (ey * fz - ez * fy) * n[0] + (ez * fx - ex * fz) * n[1] + (ex * fy - ey * fx) * n[2];
    if (dot >= 0) this.I.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else this.I.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  /** an axis-aligned box in metres; unit = metres per bevel unit; top = another colour for the top face; base = no bottom face */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, o: { top?: number; unit?: number; bottom?: boolean; foot?: number } = {}) {
    if (x1 < x0) [x0, x1] = [x1, x0]; if (y1 < y0) [y0, y1] = [y1, y0]; if (z1 < z0) [z0, z1] = [z1, z0];
    const u = o.unit ?? 0.25, sx = (x1 - x0) / u, sy = (y1 - y0) / u, sz = (z1 - z0) / u, f = o.foot ?? 0.82, sh: [number, number, number, number] = [f, f, 1, 1];
    this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], o.top ?? col, sx, sz);
    if (o.bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col, sx, sz);
    // sides: u runs along the ground, v up (the foot a little darker)
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col, sx, sy, [1, 1, 1, 1], sh);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col, sx, sy, [1, 1, 1, 1], sh);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col, sz, sy, [1, 1, 1, 1], sh);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col, sz, sy, [1, 1, 1, 1], sh);
  }
  mesh(o: { shadow?: boolean; hole?: boolean; glow?: boolean } = {}): THREE.Mesh | null {
    if (!this.I.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('aVox', new THREE.Float32BufferAttribute(this.U, 2));
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(this.S, 2));
    g.setAttribute('aOpen', new THREE.Float32BufferAttribute(this.E, 4));
    g.setIndex(this.P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    const m = new THREE.Mesh(g, o.glow ? GLOW : voxToon({ rim: 0.35, self: 0.03, edge: 0.16, hole: !!o.hole }));
    m.castShadow = !o.glow && o.shadow !== false; m.receiveShadow = !o.glow; m.matrixAutoUpdate = false; m.updateMatrix();
    return m;
  }
}
const GLOW = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.4, 2.4, 2.4), toneMapped: false });
