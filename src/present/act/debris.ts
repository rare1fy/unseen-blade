// 12-05 破坏系统：碎块池。场景里碎出来的方块（切断的竹子落地、撞穿的木栅、塌掉的台子）都走这一个池子：
// 一个网格、一次绘制，顶点在 CPU 上写（不用实例化，WebGL1 没有 ANGLE_instanced_arrays 的机器照样画），和场景同一个体素材质。
// 每块是一个长方体：有重力、落地弹一下、转着停下来放平，停一会儿慢慢缩掉。数量封顶（手机档位自动减量），满了先撤最早的。
import * as THREE from 'three';
import { scene } from '../engine/world';
import { voxToon } from '../look/voxkit';
import { effectLimit, QUALITY } from '../look/quality';
import { OPT } from '../engine/perfOpts';
import { dirtyRange } from '../engine/uploads';
import type { VCell } from './voxCut';

export interface DebrisOpts {
  /** half sizes (m) */ hx: number; hy: number; hz: number; col: number;
  vx?: number; vy?: number; vz?: number;
  /** spin (rad/s, random axis) */ spin?: number;
  /** seconds it lies there before it starts to shrink away (default 1.6–2.4) */ life?: number;
  /** the floor it lands on (m); default = the pool's floorAt */ floor?: number;
  /** a leaf / a petal / a scrap of cloth: drifts down, no bounce */ light?: boolean;
  /** seconds before it appears */ delay?: number;
  q?: THREE.Quaternion;
}
interface Bit {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; hx: number; hy: number; hz: number;
  q: THREE.Quaternion; wx: number; wy: number; wz: number; r: number; g: number; b: number;
  age: number; life: number; floor: number; rest: boolean; tq: THREE.Quaternion | null; light: boolean; delay: number; sway: number; bounces: number;
}

const MAX = 260, SHRINK = 0.45, GRAV = 19;
const FACES: Array<{ n: [number, number, number]; c: Array<[number, number, number]> }> = [
  { n: [1, 0, 0], c: [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]] },
  { n: [-1, 0, 0], c: [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]] },
  { n: [0, 1, 0], c: [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]] },
  { n: [0, -1, 0], c: [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]] },
  { n: [0, 0, 1], c: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  { n: [0, 0, -1], c: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
];
const _c = new THREE.Color(), _q = new THREE.Quaternion(), _ax = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4(), _v = new THREE.Vector3();

export class DebrisPool {
  private bits: Bit[] = []; private mesh: THREE.Mesh | null = null;
  private P!: Float32Array; private N!: Float32Array; private C!: Float32Array;
  /** the floor under (x, z) (m); a pit returns something well below 0 and the block sinks out of sight */
  floorAt: (x: number, z: number) => number = () => 0;
  get count() { return this.bits.length; }
  get limit() { return effectLimit(MAX); }

  private init() {
    if (this.mesh) return;
    const g = new THREE.BufferGeometry();
    this.P = new Float32Array(MAX * 72); this.N = new Float32Array(MAX * 72); this.C = new Float32Array(MAX * 72);
    const U = new Float32Array(MAX * 48), E = new Float32Array(MAX * 96).fill(1), S = new Float32Array(MAX * 48).fill(1), I = new Uint16Array(MAX * 36);
    for (let i = 0; i < MAX; i++) for (let f = 0; f < 6; f++) {
      const v = (i * 6 + f) * 4; U.set([0, 0, 1, 0, 1, 1, 0, 1], v * 2);
      I.set([v, v + 1, v + 2, v, v + 2, v + 3], (i * 6 + f) * 6);
    }
    const dyn = (a: Float32Array, n: number) => { const at = new THREE.BufferAttribute(a, n); at.setUsage(THREE.DynamicDrawUsage); return at; };
    g.setAttribute('position', dyn(this.P, 3)); g.setAttribute('normal', dyn(this.N, 3)); g.setAttribute('color', dyn(this.C, 3));
    g.setAttribute('aVox', new THREE.BufferAttribute(U, 2)); g.setAttribute('aOpen', new THREE.BufferAttribute(E, 4)); g.setAttribute('aSize', new THREE.BufferAttribute(S, 2));
    g.setIndex(new THREE.BufferAttribute(I, 1)); g.setDrawRange(0, 0);
    const m = this.mesh = new THREE.Mesh(g, voxToon({ rim: 0.3, self: 0.03, edge: 0.16 }));
    m.frustumCulled = false; m.receiveShadow = true; m.castShadow = false; m.visible = false; m.name = 'debrisPool'; m.userData.noBatch = true;
    scene.add(m);
  }

  add(x: number, y: number, z: number, o: DebrisOpts) {
    this.init();
    if (this.bits.length >= this.limit) this.bits.shift();
    _c.set(o.col);
    const sp = o.spin ?? 0; _ax.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    this.bits.push({ x, y, z, vx: o.vx ?? 0, vy: o.vy ?? 0, vz: o.vz ?? 0, hx: o.hx, hy: o.hy, hz: o.hz, q: o.q ? o.q.clone() : new THREE.Quaternion(),
      wx: _ax.x * sp, wy: _ax.y * sp, wz: _ax.z * sp, r: _c.r, g: _c.g, b: _c.b, age: 0, life: o.life ?? 1.6 + Math.random() * 0.8,
      floor: o.floor ?? NaN, rest: false, tq: null, light: !!o.light, delay: o.delay ?? 0, sway: Math.random() * 6.28, bounces: 0 });
  }

  /** a loose burst: a few big blocks and a scatter of small ones (主次), thrown along dir */
  burst(at: THREE.Vector3, cols: number[], o: { n?: number; big?: number; dir?: THREE.Vector3; speed?: number; up?: number; spread?: number; size?: number; floor?: number; life?: number } = {}) {
    const n = o.n ?? 10, big = o.big ?? Math.max(1, Math.round(n * 0.25)), sp = o.speed ?? 3.2, sz = o.size ?? 0.07, spread = o.spread ?? 0.25;
    for (let i = 0; i < n; i++) {
      const isBig = i < big, a = Math.random() * Math.PI * 2, k = (isBig ? 0.55 : 1) * sp * (0.45 + Math.random() * 0.75);
      const h = isBig ? sz * (1.5 + Math.random() * 0.9) : sz * (0.45 + Math.random() * 0.5);
      // long and flat pieces as well as cubes, each a whole number of half-cells (so they read as bits of blocks)
      const sh = isBig ? (i % 3 === 0 ? [1.5, 0.6, 0.8] : i % 3 === 1 ? [0.8, 1.3, 0.8] : [1, 1, 1]) : [1, 1, 1];
      this.add(at.x + Math.cos(a) * spread * Math.random(), at.y + Math.random() * spread, at.z + Math.sin(a) * spread * Math.random(), {
        hx: h * sh[0], hy: h * sh[1], hz: h * sh[2], col: cols[i % cols.length],
        vx: Math.cos(a) * k + (o.dir?.x ?? 0) * sp * 0.9, vy: (o.up ?? 3.2) * (0.5 + Math.random() * 0.8) + (o.dir?.y ?? 0) * sp, vz: Math.sin(a) * k + (o.dir?.z ?? 0) * sp * 0.9,
        spin: isBig ? 5 : 11, floor: o.floor, life: (o.life ?? 1.7) + Math.random() * 0.8 });
    }
  }

  /**
   * A rigid voxel piece breaks where it is: its cells are grouped into boxes (long and short runs along its length, so the bits keep the
   * piece's own sections — bamboo joints, a pillar's drums) and each box flies with the piece's motion plus a kick.
   * toWorld = the piece's local-metres → world matrix; vel / ang = its velocity and spin (about pivot) at that moment.
   */
  shatter(cells: VCell[], s: number, toWorld: THREE.Matrix4, o: { vel?: THREE.Vector3; ang?: THREE.Vector3; pivot?: THREE.Vector3; kick?: number; up?: number; max?: number; floor?: number; light?: (c: number) => boolean; dir?: THREE.Vector3 } = {}) {
    if (!cells.length) return;
    const max = Math.max(4, Math.min(o.max ?? 22, this.limit));
    type Box = { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; cols: Map<number, number>; light: boolean };
    const grow = (m: Map<string, Box>, k: string, c: VCell, light: boolean) => {
      let b = m.get(k); if (!b) m.set(k, b = { x0: c.x, y0: c.y, z0: c.z, x1: c.x, y1: c.y, z1: c.z, cols: new Map(), light });
      if (c.x < b.x0) b.x0 = c.x; if (c.x > b.x1) b.x1 = c.x; if (c.y < b.y0) b.y0 = c.y; if (c.y > b.y1) b.y1 = c.y; if (c.z < b.z0) b.z0 = c.z; if (c.z > b.z1) b.z1 = c.z;
      b.cols.set(c.c, (b.cols.get(c.c) ?? 0) + 1);
    };
    // the solid part: each upright member (a cane, a post — a connected patch of the footprint) breaks into runs of uneven length
    const solid: VCell[] = [], thin: VCell[] = []; for (const c of cells) (o.light?.(c.c) ? thin : solid).push(c);
    const foot = new Map<number, number>(), fk = (x: number, z: number) => (x + 512) * 1024 + (z + 512);
    for (const c of solid) foot.set(fk(c.x, c.z), -1);
    let nComp = 0;
    for (const k0 of foot.keys()) {
      if (foot.get(k0)! >= 0) continue;
      const st = [k0]; foot.set(k0, nComp);
      while (st.length) { const k = st.pop()!, x = Math.floor(k / 1024) - 512, z = (k % 1024) - 512; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = fk(x + dx, z + dz); if (foot.get(q) === -1) { foot.set(q, nComp); st.push(q); } } }
      nComp++;
    }
    let y0 = Infinity; for (const c of solid) if (c.y < y0) y0 = c.y;
    const PAT = [5, 3, 7, 4, 9, 3, 6]; let boxes = new Map<string, Box>();
    const maxSolid = thin.length ? Math.max(3, Math.round(max * 0.62)) : max;
    for (let scale = 1, gx = 4; ; scale++, gx += 2) {
      boxes = new Map();
      for (const c of solid) {
        const comp = foot.get(fk(c.x, c.z))!;
        // the run this cell falls in, the pattern starting at a different place for each member
        let y = c.y - y0, i = comp * 3, seg = 0; while (y >= PAT[i % PAT.length] * scale) { y -= PAT[i % PAT.length] * scale; i++; seg++; }
        grow(boxes, `${comp},${Math.floor(c.x / gx)},${seg},${Math.floor(c.z / gx)}`, c, false);
      }
      if (boxes.size <= maxSolid || scale >= 6) break;
    }
    // leaves, petals, cloth: flat plates, a few of them
    const plates = new Map<string, Box>(); for (const c of thin) grow(plates, `${Math.floor(c.x / 4)},${c.y},${Math.floor(c.z / 4)}`, c, true);
    const all = [...boxes.values()].slice(0, maxSolid), pl = [...plates.values()], room = max - all.length, step = Math.max(1, Math.ceil(pl.length / Math.max(1, room)));
    for (let i = 0; i < pl.length; i += step) all.push(pl[i]);
    toWorld.decompose(_v, _q, _ax); const q0 = _q.clone();
    const vel = o.vel, ang = o.ang, pv = o.pivot, kick = o.kick ?? 1.6;
    for (const b of all) {
      let col = 0, best = 0; for (const [c, n] of b.cols) if (n > best) { best = n; col = c; }
      const p = new THREE.Vector3((b.x0 + b.x1 + 1) / 2 * s, (b.y0 + b.y1 + 1) / 2 * s, (b.z0 + b.z1 + 1) / 2 * s).applyMatrix4(toWorld);
      let vx = vel?.x ?? 0, vy = vel?.y ?? 0, vz = vel?.z ?? 0;
      if (ang && pv) { const rx = p.x - pv.x, ry = p.y - pv.y, rz = p.z - pv.z; vx += ang.y * rz - ang.z * ry; vy += ang.z * rx - ang.x * rz; vz += ang.x * ry - ang.y * rx; }
      const a = Math.random() * Math.PI * 2, k = kick * (0.3 + Math.random() * 0.9);
      this.add(p.x, p.y, p.z, { hx: (b.x1 - b.x0 + 1) / 2 * s, hy: (b.y1 - b.y0 + 1) / 2 * s, hz: (b.z1 - b.z0 + 1) / 2 * s, col, q: q0,
        vx: vx * 0.55 + Math.cos(a) * k + (o.dir?.x ?? 0) * kick, vy: Math.max(vy * 0.2, 0) + (o.up ?? 1.6) * (b.light ? 0.3 : 0.4 + Math.random() * 0.9), vz: vz * 0.55 + Math.sin(a) * k + (o.dir?.z ?? 0) * kick,
        spin: b.light ? 2.5 : 3 + Math.random() * 6, floor: o.floor, light: b.light });
    }
  }

  clear() { this.bits.length = 0; if (this.mesh) { this.mesh.geometry.setDrawRange(0, 0); this.mesh.visible = false; } }
  dispose() { this.clear(); if (this.mesh) { scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; } }

  update(dt: number) {
    const m = this.mesh; if (!m) return;
    if (!this.bits.length) { if (m.visible) { m.visible = false; m.geometry.setDrawRange(0, 0); } return; }
    // only bits of broken scenery throw a shadow, and only where the shadow map follows moving things at full rate
    m.castShadow = !(OPT.bakedShadows && QUALITY.tier !== 'high' && QUALITY.tier !== 'ultra');
    const P = this.P, N = this.N, C = this.C; let n = 0;
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i];
      if (b.delay > 0) { b.delay -= dt; continue; }
      b.age += dt;
      if (b.age >= b.life + SHRINK) { this.bits.splice(i, 1); continue; }
      if (!b.rest) {
        if (b.light) {
          // a leaf: slow fall, sideways sway, no bounce
          b.vy = Math.max(b.vy - 5 * dt, -1.3); const d = Math.exp(-2.2 * dt); b.vx *= d; b.vz *= d; b.sway += dt * 5;
          b.x += (b.vx + Math.sin(b.sway) * 0.35) * dt; b.z += (b.vz + Math.cos(b.sway * 0.8) * 0.35) * dt; b.y += b.vy * dt;
        } else { b.vy -= GRAV * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; }
        const wl = Math.hypot(b.wx, b.wy, b.wz);
        if (wl > 1e-3) { _ax.set(b.wx / wl, b.wy / wl, b.wz / wl); _q.setFromAxisAngle(_ax, wl * dt); b.q.premultiply(_q); }
        const lowest = Math.min(b.hx, b.hy, b.hz);
        if (b.y - lowest < (Number.isNaN(b.floor) ? 0.4 : b.floor) + 0.02 && b.vy < 0) {
          if (Number.isNaN(b.floor) || b.bounces === 0) { const f = this.floorAt(b.x, b.z); if (Number.isNaN(b.floor) || f < b.floor) b.floor = f; }
          if (b.y - lowest <= b.floor) {
            b.y = b.floor + lowest; b.bounces++;
            const sp = Math.hypot(b.vx, b.vz);
            if (b.light || (b.vy > -2.6 && sp < 1.6) || b.bounces >= 3) {
              // comes to rest lying flat: the most upright of its axes turns to straight up — a short axis far sooner than a long
              // one (a length of cane lies down, it does not stand on its end)
              b.rest = true; b.vx = b.vy = b.vz = 0; b.wx = b.wy = b.wz = 0;
              _m.makeRotationFromQuaternion(b.q); const e = _m.elements, hs = [b.hx, b.hy, b.hz], hm = Math.max(b.hx, b.hy, b.hz);
              const ys = [e[1], e[5], e[9]].map((v, i) => Math.abs(v) + 1.4 * (1 - hs[i] / hm));
              let k = 0; if (ys[1] > ys[k]) k = 1; if (ys[2] > ys[k]) k = 2;
              _ax.set(e[k * 4], e[k * 4 + 1], e[k * 4 + 2]); if (_ax.y < 0) _ax.negate();
              b.tq = new THREE.Quaternion().setFromUnitVectors(_ax, _up).multiply(b.q);
              const hh = k === 0 ? b.hx : k === 1 ? b.hy : b.hz; b.y = b.floor + hh;
              if (b.floor < -0.3) { b.life = Math.min(b.life, b.age + 0.05); }
            } else { b.vy *= -0.34; b.vx *= 0.62; b.vz *= 0.62; b.wx *= 0.55; b.wy *= 0.55; b.wz *= 0.55; }
          }
        }
      } else if (b.tq) { b.q.slerp(b.tq, 1 - Math.exp(-22 * dt)); if (b.q.angleTo(b.tq) < 0.01) { b.q.copy(b.tq); b.tq = null; } }
    }
    for (const b of this.bits) {
      if (b.delay > 0 || n >= MAX) continue;
      const k = b.age > b.life ? Math.max(0.001, 1 - (b.age - b.life) / SHRINK) : 1;
      _m.makeRotationFromQuaternion(b.q); const e = _m.elements;
      const hx = b.hx * k, hy = b.hy * k, hz = b.hz * k, y = b.rest ? b.y - (1 - k) * Math.min(b.hx, b.hy, b.hz) : b.y;
      let o = n * 72;
      for (const f of FACES) {
        const nx = e[0] * f.n[0] + e[4] * f.n[1] + e[8] * f.n[2], ny = e[1] * f.n[0] + e[5] * f.n[1] + e[9] * f.n[2], nz = e[2] * f.n[0] + e[6] * f.n[1] + e[10] * f.n[2];
        for (const c of f.c) {
          const lx = c[0] * hx, ly = c[1] * hy, lz = c[2] * hz;
          P[o] = b.x + e[0] * lx + e[4] * ly + e[8] * lz; P[o + 1] = y + e[1] * lx + e[5] * ly + e[9] * lz; P[o + 2] = b.z + e[2] * lx + e[6] * ly + e[10] * lz;
          N[o] = nx; N[o + 1] = ny; N[o + 2] = nz; C[o] = b.r; C[o + 1] = b.g; C[o + 2] = b.b; o += 3;
        }
      }
      n++;
    }
    const g = m.geometry; g.setDrawRange(0, n * 36); m.visible = n > 0;
    for (const name of ['position', 'normal', 'color']) dirtyRange(g.attributes[name] as THREE.BufferAttribute, 0, n * 72);
  }
}
