// 剑门关大地图的运行：地形块按镜头分帧建（每帧限时）、走远了卸掉；远处粗面一直在；手工地点按距离显隐；
// 地面高度和碰撞（台阶一步最多 1.2 米，再高就是墙；建筑的碰撞方块）；灯笼的暖光只点最近几盏；天空跟着镜头。
import * as THREE from 'three';
import { scene, onUpdate, camera } from '../engine/world';
import { applyMood, skyDome, followShadow, type Mood } from '../scenes/stage';
import { moodFor } from '../asm/sky';
import { GRADE } from '../look/post';
import { buildChunk, buildFar, treeAt, CH, FAR, FAR_CUT, type Chunk } from './terrain';
import { buildSites, type Built } from './sites';
import { cellAt, BOUNDS, roadX, regionAt } from './jianmen';
import { Geo } from './geo';
import type { Box } from './buildings';

const NEAR_R = 3;          // chunks within 3 (≈ 100 m) round the camera's focus stay built
const BUDGET_MS = 6;       // building work per frame
const STEP_UP = 1.2;

export class OpenWorld {
  readonly root = new THREE.Group();
  private chunks = new Map<number, Chunk | 'pending'>();
  private queue: Array<{ k: number; gen: Generator<void, Chunk> }> = [];
  private built: Built;
  private buckets = new Map<number, Box[]>();
  private lamps: THREE.PointLight[] = [];
  private stop: () => void;
  private focus = new THREE.Vector3();
  stats = { chunks: 0, built: 0, buildMs: 0 };
  readonly mood: Mood;
  constructor(readonly spawn = { x: roadX(470), z: 470 }) {
    scene.add(this.root);
    this.mood = { ...moodFor('dusk', 'autumn', 'clear'), fogD: 0.006, exposure: 1.2, bloomT: 1.2, moonPos: [-14, 22, -10] };
    applyMood(this.mood); GRADE.exposure = this.mood.exposure!; GRADE.vig = 0.3; GRADE.bloomThreshold = this.mood.bloomT!;
    // the far: the whole map in 256 m pieces, 8 m a point
    for (let fz = Math.floor(BOUNDS.z0 / FAR) - 1; fz <= Math.floor(BOUNDS.z1 / FAR); fz++) for (let fx = Math.floor(BOUNDS.x0 / FAR) - 1; fx <= Math.floor(BOUNDS.x1 / FAR); fx++) this.root.add(buildFar(fx, fz));
    this.built = buildSites();
    for (const b of this.built.hits) for (let bz = Math.floor(b.z0 / 16); bz <= Math.floor(b.z1 / 16); bz++) for (let bx = Math.floor(b.x0 / 16); bx <= Math.floor(b.x1 / 16); bx++) { const k = (bx + 4096) * 8192 + bz + 4096; let l = this.buckets.get(k); if (!l) this.buckets.set(k, (l = [])); l.push(b); }
    for (const s of this.built.sites) this.root.add(s.mesh);
    // the lamps: small glowing blocks at every lamp point (one mesh), a few real lights moved to the nearest
    const lg = new Geo(); for (const [x, y, z] of this.built.lamps) lg.box(x - 0.18, y - 0.25, z - 0.18, x + 0.18, y + 0.25, z + 0.18, 0xffa040);
    const lm = lg.mesh({ glow: true }); if (lm) this.root.add(lm);
    for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffa050, 6, 11, 1.8); this.lamps.push(l); this.root.add(l); }
    this.stop = onUpdate((_dt, rdt) => this.tick(rdt));
    this.focus.set(spawn.x, 0, spawn.z);
    this.warm(spawn.x, spawn.z);
  }
  /** build the chunks round a point right now (start, teleport) */
  warm(x: number, z: number) {
    this.focus.set(x, 0, z); this.want();
    while (this.queue.length) { const j = this.queue.shift()!; let r = j.gen.next(); while (!r.done) r = j.gen.next(); this.put(j.k, r.value); }
  }
  private key = (cx: number, cz: number) => (cx + 1000) * 4096 + (cz + 1000);
  private want() {
    const fx = Math.floor(this.focus.x / CH), fz = Math.floor(this.focus.z / CH), need = new Set<number>(), list: Array<[number, number, number]> = [];
    for (let dz = -NEAR_R; dz <= NEAR_R; dz++) for (let dx = -NEAR_R; dx <= NEAR_R; dx++) {
      if (dx * dx + dz * dz > NEAR_R * NEAR_R + 2) continue;
      const cx = fx + dx, cz = fz + dz; if ((cx + 1) * CH < BOUNDS.x0 - 32 || cx * CH > BOUNDS.x1 + 32 || (cz + 1) * CH < BOUNDS.z0 - 32 || cz * CH > BOUNDS.z1 + 32) continue;
      const k = this.key(cx, cz); need.add(k); if (!this.chunks.has(k)) list.push([cx, cz, dx * dx + dz * dz + (dz < 0 ? -0.5 : 0)]);
    }
    list.sort((a, b) => a[2] - b[2]);
    for (const [cx, cz] of list) { const k = this.key(cx, cz); this.chunks.set(k, 'pending'); this.queue.push({ k, gen: buildChunk(cx, cz) }); }
    // drop the far-away ones (a margin of one ring so walking back and forth doesn't rebuild)
    for (const [k, c] of this.chunks) {
      if (c === 'pending' || need.has(k)) continue;
      const d = Math.max(Math.abs(c.cx - fx), Math.abs(c.cz - fz)); if (d <= NEAR_R + 1) continue;
      for (const m of [c.mesh, c.water]) if (m) { this.root.remove(m); if (m !== c.water) m.geometry.dispose(); else m.geometry.dispose(); }
      this.chunks.delete(k);
    }
  }
  private put(k: number, c: Chunk) {
    if (this.chunks.get(k) !== 'pending') { c.mesh?.geometry.dispose(); c.water?.geometry.dispose(); return; }
    this.chunks.set(k, c); if (c.mesh) this.root.add(c.mesh); if (c.water) this.root.add(c.water); this.stats.built++;
  }
  /** the camera's focus (the hero, a little ahead) */
  setFocus(x: number, z: number) {
    const moved = Math.abs(x - this.focus.x) > 8 || Math.abs(z - this.focus.z) > 8;
    if (moved) { this.focus.set(x, 0, z); this.want(); }
  }
  private tick(rdt: number) {
    const t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < BUDGET_MS) {
      const j = this.queue[0], r = j.gen.next();
      if (r.done) { this.queue.shift(); this.put(j.k, r.value); }
    }
    this.stats.buildMs = performance.now() - t0; this.stats.chunks = [...this.chunks.values()].filter(c => c !== 'pending').length;
    // the far is cut away inside the ring of built chunks (round the focus they were built for, a little inside their edge)
    { let r = NEAR_R * CH; const fx = Math.floor(this.focus.x / CH), fz = Math.floor(this.focus.z / CH);
      for (let d = 0; d <= NEAR_R; d++) { let ok = true; for (let a = -d; a <= d && ok; a++) for (const [x, z] of [[fx + a, fz - d], [fx + a, fz + d], [fx - d, fz + a], [fx + d, fz + a]]) { const c = this.chunks.get(this.key(x, z)); if (!c || c === 'pending') { ok = false; break; } } if (!ok) { r = Math.max(0, d * CH - CH * 0.5); break; } }
      FAR_CUT.value.set(this.focus.x, this.focus.z, r); }
    // sites far from the camera are not drawn (the far surface stands in for them)
    const cp = camera.position;
    for (const s of this.built.sites) s.mesh.visible = Math.hypot(s.cx - cp.x, s.cz - cp.z) < s.r + 150;
    // the sky goes with the camera; the nearest lamps get the real lights
    const sky = skyDome(); sky.position.set(cp.x, 0, cp.z);
    const near = this.built.lamps.map(p => ({ p, d: (p[0] - this.focus.x) ** 2 + (p[2] - this.focus.z) ** 2 })).sort((a, b) => a.d - b.d);
    this.lamps.forEach((l, i) => { const n = near[i]; l.visible = !!n && n.d < 40 * 40; if (n) l.position.set(n.p[0], n.p[1] + 0.3, n.p[2] + 0.4); l.intensity = 6 * (1 + Math.sin(performance.now() / 120 + i * 3) * 0.08); });
    void rdt;
  }
  /** where she stands now: the shadow box goes with the camera's focus at the ground's height */
  shadowAt(x: number, z: number) { followShadow(x, z, this.ground(x, z)); }
  /** the ground under a point (the sites' floors: the bridge deck, the plank road, the pass's stair and court are in the ground itself) */
  ground(x: number, z: number) { return cellAt(Math.floor(x), Math.floor(z)).h; }
  region(x: number, z: number) { return regionAt(x, z); }
  /** hold a body (radius r) out of the walls: a step up more than STEP_UP from where it was, the map's edge, the buildings' blocks.
   *  `from` = the ground height it stood on. Returns the push normal when it was held (a wall), or null */
  clamp(p: THREE.Vector3, r: number, fromY: number): { nx: number; nz: number } | null {
    let push: { nx: number; nz: number } | null = null;
    const bx = Math.max(BOUNDS.x0 + 2, Math.min(BOUNDS.x1 - 2, p.x)), bz = Math.max(BOUNDS.z0 + 2, Math.min(BOUNDS.z1 - 2, p.z));
    if (bx !== p.x || bz !== p.z) { push = { nx: Math.sign(bx - p.x), nz: Math.sign(bz - p.z) }; p.x = bx; p.z = bz; }
    // the terrain: test the four points at the body's edge; any that is a wall pushes it back off that column
    for (let it = 0; it < 2; it++) for (const [ox, oz] of [[r, 0], [-r, 0], [0, r], [0, -r]] as const) {
      const qx = p.x + ox, qz = p.z + oz, h = this.ground(qx, qz);
      if (h - fromY <= STEP_UP) continue;
      if (ox) { const edge = ox > 0 ? Math.floor(qx) : Math.floor(qx) + 1; p.x = edge - ox - Math.sign(ox) * 0.001; push = { nx: -Math.sign(ox), nz: 0 }; }
      else { const edge = oz > 0 ? Math.floor(qz) : Math.floor(qz) + 1; p.z = edge - oz - Math.sign(oz) * 0.001; push = { nx: 0, nz: -Math.sign(oz) }; }
    }
    // the buildings (their 16 m buckets), then the trees and rocks round her (their 4 m blocks)
    const hits: Box[] = [];
    for (let bz = Math.floor((p.z - r) / 16); bz <= Math.floor((p.z + r) / 16); bz++) for (let bx2 = Math.floor((p.x - r) / 16); bx2 <= Math.floor((p.x + r) / 16); bx2++) { const l = this.buckets.get((bx2 + 4096) * 8192 + bz + 4096); if (l) hits.push(...l); }
    for (let gz = Math.floor((p.z - 4) / 4) * 4; gz <= p.z + 2; gz += 4) for (let gx = Math.floor((p.x - 4) / 4) * 4; gx <= p.x + 2; gx += 4) {
      const t = treeAt(gx, gz); if (t) hits.push({ x0: t.x - t.r, z0: t.z - t.r, x1: t.x + t.r, z1: t.z + t.r });
    }
    for (const b of hits) {
      if (p.x < b.x0 - r || p.x > b.x1 + r || p.z < b.z0 - r || p.z > b.z1 + r) continue;
      const cx = Math.max(b.x0, Math.min(b.x1, p.x)), cz = Math.max(b.z0, Math.min(b.z1, p.z)), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d > 1e-4) { p.x = cx + dx / d * r; p.z = cz + dz / d * r; push = { nx: dx / d, nz: dz / d }; }
      else { const l = p.x - b.x0, rr = b.x1 - p.x, f = p.z - b.z0, k = b.z1 - p.z, m = Math.min(l, rr, f, k);
        if (m === l) { p.x = b.x0 - r; push = { nx: -1, nz: 0 }; } else if (m === rr) { p.x = b.x1 + r; push = { nx: 1, nz: 0 }; } else if (m === f) { p.z = b.z0 - r; push = { nx: 0, nz: -1 }; } else { p.z = b.z1 + r; push = { nx: 0, nz: 1 }; } }
    }
    return push;
  }
  dispose() { this.stop(); scene.remove(this.root); this.root.traverse(o => (o as THREE.Mesh).geometry?.dispose()); skyDome().position.set(0, 0, 0); }
}
