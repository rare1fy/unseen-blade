// 12-05 破坏系统「积木件」：体素能切、能塌、能倒、能陷（用户：「体素最大的杀手锏就是破坏感和像积木一样的变化自如感」）。
// 场地本体是预烘的静态网格，动不了；会动的东西都登记成「件」（一堆体素格子 + 位置朝向 + 可选的碰撞 / 地面格子）：
//   slice    沿一个平面切成两块：下半截留在原地，上半截顺着切面滑下去、倒下、落地碎开（一闪切景用的就是它）
//   collapse 就地塌成几大块刚体，落地再碎
//   topple   绕着脚根倒下去砸一条地（先在地上亮预警）
//   sink     一块地面先抖、亮预警，再陷下去，那几格变成坑（要求这块地面下面本来就是烘好的坑：水、沟、熔铜、毒沼）
// 另：scar 重招在地上留下翘起的地砖块；debris 是全场共用的碎块池（debris.ts）。
// 用法和上限见 docs/art_overhaul/destruction.md。
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { VoxWorld, voxToon } from '../look/voxkit';
import { CELL } from '../bestiary/kit';
import { cutCells, cellsGeometry, recordCells, type VCell, type CutSide } from './voxCut';
import { DebrisPool } from './debris';
import { fxSmoke, fxSparks } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { dirtyRange } from '../engine/uploads';
import { effectLimit, QUALITY } from '../look/quality';
import { OPT } from '../engine/perfOpts';
import { Tele } from './tele';
import type { Solids, Solid } from './solids';
import { FLOOR, type FloorGrid, type PitKind } from '../asm/roomShape';

export type { VCell } from './voxCut';
export { recordCells } from './voxCut';

/** what the game lends the pieces */
export interface BlocksHost {
  /** the stage's root (pieces are parented here so they go with the room) */
  root(): THREE.Object3D | null;
  groundAt(x: number, z: number): number;
  grid(): FloorGrid | null;
  solids(): Solids;
  /** a piece's collision or the floor changed: the foes' ways round are found again */
  refreshNav(): void;
  /** something heavy came down on a strip (from (x, z) along yaw, len × w): hurt who stands in it */
  hurt(o: HurtStrip): void;
  /** the floor under a rect just became a pit: whoever stands there falls in (the game's own pit rule) */
  sunk(r: { x0: number; x1: number; z0: number; z1: number }): void;
}
export interface HurtStrip { x: number; z: number; yaw: number; len: number; w: number; dmgFoe: number; dmgHero: number; down?: number }

const MAT = () => voxToon({ rim: 0.3, self: 0.03, edge: 0.16 });
const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const hex = (r: number, g: number, b: number) => (Math.round(Math.min(1, r) * 255) << 16) | (Math.round(Math.min(1, g) * 255) << 8) | Math.round(Math.min(1, b) * 255);
const shadeHex = (c: number, k: number) => hex(((c >> 16) & 255) / 255 * k, ((c >> 8) & 255) / 255 * k, (c & 255) / 255 * k);
/** the raw inside of a block of colour c: paler and a little warmer (fresh wood, split bamboo, broken stone) */
export const coreOf = (c: number, to = 0xe8dcc0, k = 0.62) => { const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255; return hex((r + (((to >> 16) & 255) - r) * k) / 255, (g + (((to >> 8) & 255) - g) * k) / 255, (b + ((to & 255) - b) * k) / 255); };

// ------------------------------------------------------------------ a cut-off part on its way down
interface Fall {
  mesh: THREE.Mesh; cells: VCell[]; s: number;
  /** its centre of mass (world), its turn, the same point in its own frame */ com: THREE.Vector3; q: THREE.Quaternion; comL: THREE.Vector3; min: THREE.Vector3; max: THREE.Vector3;
  phase: 'wait' | 'slide' | 'slip' | 'hang' | 'perch' | 'drop' | 'tip' | 'lie'; delay: number; t: number;
  /** 一刀两断: it steps this far down the cut and stops (m), hangs there this long (s), then goes over this way */ slip?: number; hang?: number; fall?: THREE.Vector3;
  /** how far its bits are thrown when it breaks (×) */ scatter?: number;
  sdir: THREE.Vector3; sv: number; slid: number; slideLen: number;
  vel: THREE.Vector3; axis: THREE.Vector3; w: number; pivot: THREE.Vector3; floor: number;
  fate: 'shatter' | 'rest'; light?: (c: number) => boolean; heavy: number; max0: number;
  seam?: { at: THREE.Vector3; q: THREE.Quaternion; len: number };
  /** its turn about its own height as it comes away (rad/s) */ spin?: number;
  onLand?: (at: THREE.Vector3, dir: THREE.Vector3, len: number) => void; sfx: 'wood' | 'stone' | 'bamboo' | 'cloth' | 'none';
}
interface Seam { mesh: THREE.Mesh; t: number; len: number }

// ------------------------------------------------------------------ a registered piece
export interface Piece {
  id: number; kind: 'mass' | 'floor'; cells: VCell[]; s: number; g: THREE.Group; mesh: THREE.Mesh;
  solid: Solid | null; rect: { x0: number; x1: number; z0: number; z1: number } | null; pit: PitKind;
  state: 'idle' | 'warn' | 'going' | 'gone'; core?: (c: number) => number; sfx: Fall['sfx'];
  /** local bounds (m) */ min: THREE.Vector3; max: THREE.Vector3;
  /** timers of what it is doing */ t: number; warn: number; tele: Tele | null; then: (() => void) | null; vy: number; jx: number;
  /** optional sink polish: dramatic slab tumble, splash blocks & custom warning tint */ tumble?: [number, number]; splash?: number[]; quietWarn?: boolean; warnCol?: number; splashed?: boolean;
}

// ------------------------------------------------------------------ scars: raised floor tiles where a heavy blow landed
interface Slab { x: number; y: number; z: number; hx: number; hz: number; h: number; r: number; g: number; b: number; age: number; out: number }
const SCAR_MAX = 44, SCAR_POP = 0.1;

export class Blocks {
  readonly debris = new DebrisPool();
  private falls: Fall[] = []; private seams: Seam[] = []; private rests: THREE.Mesh[] = [];
  private pieces: Piece[] = []; private nextId = 1;
  private slabs: Slab[] = []; private scarMesh: THREE.Mesh | null = null; private scarDirty = false;
  private seamGeo = new THREE.BoxGeometry(1, 1, 1); private seamMat = new THREE.MeshBasicMaterial({ color: 0xfff6e2, toneMapped: false });
  constructor(private host: BlocksHost) {
    this.debris.floorAt = (x, z) => { const g = host.grid(); return g && g.pitAt(x, z) ? -0.7 : host.groundAt(x, z); };
  }

  /** a new room: everything goes */
  reset() {
    for (const f of this.falls) { f.mesh.parent?.remove(f.mesh); f.mesh.geometry.dispose(); } this.falls = [];
    for (const s of this.seams) s.mesh.parent?.remove(s.mesh); this.seams = [];
    for (const m of this.rests) { m.parent?.remove(m); m.geometry.dispose(); } this.rests = [];
    for (const p of this.pieces) { p.tele?.dispose(); p.g.parent?.remove(p.g); p.mesh.geometry.dispose(); } this.pieces = [];
    this.slabs = []; this.scarDirty = true; this.debris.clear();
    if (this.scarMesh) { this.scarMesh.parent?.remove(this.scarMesh); this.scarMesh.geometry.dispose(); this.scarMesh = null; }
  }
  get busy() { return this.falls.length + this.debris.count; }
  stats() { return { falls: this.falls.length, debris: this.debris.count, rests: this.rests.length, pieces: this.pieces.length, slabs: this.slabs.length }; }

  // ================================================================ slice
  /**
   * Cut a block of cells standing at pos (turned yaw about y) by the plane through `at` with normal n (world; n.y > 0).
   * The lower part comes back as a mesh in the block's own frame (the caller puts it where the block stood); the upper part slides
   * off along `slide` (default: straight down the plane), drops, tips over and breaks up (fate 'shatter') or stays lying ('rest').
   * Returns null when the plane misses (nothing above it, or nothing below).
   */
  sliceCells(o: {
    cells: VCell[]; s?: number; pos: THREE.Vector3; yaw: number; n: THREE.Vector3; at: THREE.Vector3; slide?: THREE.Vector3;
    delay?: number; core?: (c: number) => number; fate?: 'shatter' | 'rest'; light?: (c: number) => boolean; heavy?: number; sfx?: Fall['sfx'];
    /** how far it slides before it lets go (m); default from its footprint */ slideLen?: number; maxBits?: number;
    /** 一刀两断 (instead of sliding off): a short step down the cut (m), a still moment with the cut showing (s), then it goes over this way (level) */
    slip?: number; hang?: number; fall?: THREE.Vector3; scatter?: number;
    onLand?: Fall['onLand'];
  }): { stump: THREE.Mesh | null; lo: CutSide | null; cutY: number } | null {
    const s = o.s ?? CELL, n = o.n.clone().normalize();
    // the plane in the block's frame
    _q.setFromAxisAngle(UP, -o.yaw); const nl = n.clone().applyQuaternion(_q), h = n.dot(_a.copy(o.at).sub(o.pos));
    const { lo, hi } = cutCells(o.cells, s, [nl.x, nl.y, nl.z], h, { core: o.core ?? (c => coreOf(c)) });
    if (!hi || hi.cells.length + hi.edge.length < 2) { lo?.geo.dispose(); hi?.geo.dispose(); return null; }
    const root = this.host.root(); if (!root) { lo?.geo.dispose(); hi.geo.dispose(); return null; }
    const mat = MAT(), q0 = new THREE.Quaternion().setFromAxisAngle(UP, o.yaw);
    let stump: THREE.Mesh | null = null;
    if (lo) { stump = new THREE.Mesh(lo.geo, mat); stump.castShadow = true; stump.receiveShadow = true; stump.userData.noBatch = true; }
    const mesh = new THREE.Mesh(hi.geo, mat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.noBatch = true; mesh.frustumCulled = false;
    mesh.position.copy(o.pos); mesh.quaternion.copy(q0); root.add(mesh);
    // straight down the plane, unless told
    let sdir = o.slide ? o.slide.clone() : V3(0, -1, 0);
    sdir.addScaledVector(n, -sdir.dot(n)); if (sdir.lengthSq() < 1e-6) sdir.set(n.y, 0, 0).addScaledVector(n, -n.x * n.y); sdir.normalize();
    const sh = _a.set(sdir.x, 0, sdir.z); const axis = sh.lengthSq() > 1e-6 ? new THREE.Vector3(sh.z, 0, -sh.x).normalize() : new THREE.Vector3(1, 0, 0);
    // the footprint along the slide (how far until it has cleared what it sat on)
    const ext = (min: THREE.Vector3, max: THREE.Vector3) => { const d = _b.copy(sdir).applyQuaternion(_q.copy(q0).invert()); return Math.abs(d.x) * (max.x - min.x) + Math.abs(d.z) * (max.z - min.z); };
    const foot = lo ? ext(lo.min, lo.max) : ext(hi.min, hi.max);
    const com = hi.com.clone().applyQuaternion(q0).add(o.pos);
    // the cut itself: the cells the plane went through (their span is the white line's)
    const e0 = V3(Infinity, Infinity, Infinity), e1 = V3(-Infinity, -Infinity, -Infinity);
    for (const c of hi.edge) { e0.min(_a.set(c.x * s, c.y * s, c.z * s)); e1.max(_a.set((c.x + 1) * s, (c.y + 1) * s, (c.z + 1) * s)); }
    if (!hi.edge.length) { e0.copy(hi.min); e1.copy(hi.max); e1.y = e0.y; }
    const capC = _a.copy(e0).add(e1).multiplyScalar(0.5).clone(); capC.y = (h - nl.x * capC.x - nl.z * capC.z) / Math.max(0.2, nl.y);
    const seamAt = capC.applyQuaternion(q0).add(o.pos);
    // the white line of the cut: a hair lying in the plane, as long as what it went through — along the plane's level line (the
    // blade's way), or, for a cut that slants the way the blade went (一刀两断), down the slant: seen from the side, the slash itself
    const bd = o.slip ? sdir.clone() : V3(-n.z, 0, n.x); if (bd.lengthSq() < 1e-5) bd.set(sdir.z, 0, -sdir.x); bd.normalize();
    const bl = _b.copy(bd).applyQuaternion(_q.copy(q0).invert()), seamLen = Math.abs(bl.x) * (e1.x - e0.x) + Math.abs(bl.y) * (e1.y - e0.y) + Math.abs(bl.z) * (e1.z - e0.z) + 0.3;
    const sq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(bd, n, _b.crossVectors(bd, n).normalize().clone()));
    const tall = hi.max.y - hi.min.y;
    this.falls.push({ mesh, cells: hi.cells.concat(hi.edge), s, com, q: q0.clone(), comL: hi.com.clone(), min: hi.min, max: hi.max,
      phase: 'wait', delay: o.delay ?? 0, t: 0, sdir, sv: 0, slid: 0, slideLen: o.slideLen ?? Math.min(0.5, Math.max(0.16, foot * 0.62 + 0.04)),
      vel: V3(), axis, w: 0, pivot: V3(), floor: this.host.groundAt(o.pos.x, o.pos.z), fate: o.fate ?? 'shatter', light: o.light, heavy: o.heavy ?? Math.min(1, tall / 2.4),
      max0: o.maxBits ?? 20, seam: { at: seamAt, q: sq, len: seamLen }, spin: o.slip ? (Math.random() - 0.5) * 0.5 : (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.9) * (tall > 1.2 ? 1 : 1.6),
      slip: o.slip, hang: o.hang ?? 0.2, fall: o.fall ? o.fall.clone().setY(0).normalize() : undefined, scatter: o.scatter, onLand: o.onLand, sfx: o.sfx ?? 'wood' });
    return { stump, lo, cutY: lo ? lo.max.y : 0 };
  }

  private seamFx(f: Fall) {
    const root = this.host.root(), sm = f.seam; if (!root || !sm) return;
    const m = new THREE.Mesh(this.seamGeo, this.seamMat); m.position.copy(sm.at); m.quaternion.copy(sm.q); m.scale.set(sm.len, 0.028, 0.05); m.renderOrder = 6; m.userData.noBatch = true;
    root.add(m); this.seams.push({ mesh: m, t: 0, len: sm.len });
    fxSparks(sm.at, 0xfff2d8, 3, 2.4, { life: 0.22, size: 0.05 });
    if (f.sfx !== 'none') cue(f.sfx === 'stone' ? 'stoneCarve' : 'ropeSnap', f.sfx === 'stone' ? 0.6 : 0.4);
  }

  /** where the block's box is lowest now (world), and that height */
  private lowest(f: Fall, out: THREE.Vector3) {
    let y = Infinity; const o = _a.copy(f.com).sub(_b.copy(f.comL).applyQuaternion(f.q));
    for (let i = 0; i < 8; i++) {
      _b.set(i & 1 ? f.max.x : f.min.x, i & 2 ? f.max.y : f.min.y, i & 4 ? f.max.z : f.min.z).applyQuaternion(f.q).add(o);
      if (_b.y < y) { y = _b.y; out.copy(_b); }
    }
    return y;
  }
  private land(f: Fall, i: number) {
    const lean = Math.acos(Math.max(-1, Math.min(1, _a.copy(UP).applyQuaternion(f.q).y)));
    const len = f.max.y - f.min.y, dir = _a.set(f.sdir.x, 0, f.sdir.z).normalize().clone(), at = f.com.clone(); at.y = f.floor;
    // the thump: dust along where it lies, weight by its size
    const n = Math.max(1, Math.round(len / 0.6));
    for (let k = 0; k < n; k++) { const p = f.pivot.lengthSq() ? f.pivot.clone().addScaledVector(dir, (k + 0.5) / n * len * Math.sin(lean)) : at.clone(); p.y = f.floor + 0.15; fxSmoke(p, f.sfx === 'stone' ? 0x9a968e : 0x8a7a66, 2, { r: 0.25, spd: 1.2, up: 0.4, s: 0.28, life: 0.5, alpha: 0.4 }); }
    shake(0.05 + 0.16 * f.heavy);
    if (f.sfx !== 'none') {
      cue(f.sfx === 'stone' ? 'wallSlam' : f.sfx === 'bamboo' ? 'crateBreak' : f.sfx === 'cloth' ? 'hayBurst' : 'crateBreak', 0.35 + 0.45 * f.heavy);
      if (f.heavy > 0.55) cue('land', 0.5);
    }
    f.onLand?.(at, dir, len);
    if (f.fate === 'rest') {
      // stays where it fell, lying flat (a felled pillar's drum)
      f.phase = 'lie'; this.falls.splice(i, 1); this.rests.push(f.mesh);
      return;
    }
    f.mesh.updateMatrixWorld(true);
    const ang = f.phase === 'tip' ? f.axis.clone().multiplyScalar(f.w) : undefined;
    this.debris.shatter(f.cells, f.s, f.mesh.matrixWorld, { vel: f.vel, ang, pivot: f.pivot, kick: (0.9 + 1.1 * f.heavy) * (f.scatter ?? 1), up: (1.1 + 1.2 * f.heavy) * (f.scatter ?? 1), max: f.max0, floor: f.floor, light: f.light, dir });
    f.mesh.parent?.remove(f.mesh); f.mesh.geometry.dispose(); this.falls.splice(i, 1);
  }

  // ================================================================ pieces
  /** a standing block of voxels (a wall stretch, a dais, a statue): build = its cells with the foot's centre at the origin */
  addMass(o: { build?: (w: VoxWorld) => void; cells?: VCell[]; x: number; z: number; y?: number; yaw?: number; solid?: { hx: number; hz: number; maxY?: number } | null; core?: (c: number) => number; sfx?: Fall['sfx'] }): Piece | null {
    const root = this.host.root(); if (!root) return null;
    const cells = o.cells ?? recordCells(o.build!, CELL), geo = cellsGeometry(cells, CELL); if (!geo) return null;
    const mesh = new THREE.Mesh(geo, MAT()); mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.noBatch = true;
    const g = new THREE.Group(), y = o.y ?? this.host.groundAt(o.x, o.z); g.position.set(o.x, y, o.z); g.rotation.y = o.yaw ?? 0; g.add(mesh); root.add(g);
    const min = V3(Infinity, Infinity, Infinity), max = V3(-Infinity, -Infinity, -Infinity);
    for (const c of cells) { min.min(_a.set(c.x * CELL, c.y * CELL, c.z * CELL)); max.max(_a.set((c.x + 1) * CELL, (c.y + 1) * CELL, (c.z + 1) * CELL)); }
    const solid = o.solid === null ? null : this.host.solids().add({ kind: 'cover', shape: 'box', x: o.x, z: o.z, hx: o.solid?.hx ?? (max.x - min.x) / 2, hz: o.solid?.hz ?? (max.z - min.z) / 2, maxY: o.solid?.maxY ?? max.y, baseY: y, slam: true });
    const p: Piece = { id: this.nextId++, kind: 'mass', cells, s: CELL, g, mesh, solid, rect: null, pit: 'ditch', state: 'idle', core: o.core, sfx: o.sfx ?? 'stone', min, max, t: 0, warn: 0, tele: null, then: null, vy: 0, jx: 0 };
    this.pieces.push(p); if (solid) this.host.refreshNav();
    return p;
  }
  /**
   * A slab of floor laid over a pit (the pit must be there in the baked place: water, a gully, molten copper). While it lies there
   * its cells are floor; sink() drops it and they are the pit again. top = the colour of a top cell (ix, iz from the slab's corner).
   */
  addFloor(o: { rect: { x0: number; x1: number; z0: number; z1: number }; pit?: PitKind; thick?: number; top?: number | ((ix: number, iz: number) => number); side?: number; y?: number }): Piece | null {
    const root = this.host.root(); if (!root) return null;
    const r = o.rect, nx = Math.max(1, Math.round((r.x1 - r.x0) / CELL)), nz = Math.max(1, Math.round((r.z1 - r.z0) / CELL)), th = o.thick ?? 5;
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, base = typeof o.top === 'number' ? o.top : this.floorColor(cx, cz) ?? 0x8a7c68;
    const top = typeof o.top === 'function' ? o.top : () => base, side = o.side ?? shadeHex(base, 0.72);
    const cells: VCell[] = [], x0 = -Math.floor(nx / 2), z0 = -Math.floor(nz / 2);
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) for (let j = 0; j < th; j++) {
      if (j && j < th - 1 && i > 0 && i < nx - 1 && k > 0 && k < nz - 1) continue;   // (hollow: only the shell is ever seen)
      cells.push({ x: x0 + i, y: -1 - j, z: z0 + k, c: j === 0 ? top(i, k) : side });
    }
    const geo = cellsGeometry(cells, CELL); if (!geo) return null;
    const mesh = new THREE.Mesh(geo, MAT()); mesh.castShadow = false; mesh.receiveShadow = true; mesh.userData.noBatch = true;
    const g = new THREE.Group(), y = o.y ?? this.host.groundAt(cx, cz); g.position.set(cx, y + 0.002, cz); g.add(mesh); root.add(g);
    const p: Piece = { id: this.nextId++, kind: 'floor', cells, s: CELL, g, mesh, solid: null, rect: { ...r }, pit: o.pit ?? 'ditch', state: 'idle', sfx: 'stone',
      min: V3(x0 * CELL, -th * CELL, z0 * CELL), max: V3((x0 + nx) * CELL, 0, (z0 + nz) * CELL), t: 0, warn: 0, tele: null, then: null, vy: 0, jx: 0 };
    this.pieces.push(p);
    const grid = this.host.grid(); if (grid) { grid.set(r, FLOOR); this.host.refreshNav(); }
    return p;
  }
  /** 地面陷下去: the slab shivers under a warning for `warn` seconds, then drops into its pit (who stands on it falls in) */
  sink(p: Piece, o: { warn?: number; delay?: number; tumble?: boolean; splash?: number[]; quietWarn?: boolean; warnCol?: number } = {}) {
    if (p.state !== 'idle' || p.kind !== 'floor' || !p.rect) return;
    const r = p.rect, warn = o.warn ?? 0.9;
    p.state = 'warn'; p.t = -(o.delay ?? 0); p.warn = warn;
    p.quietWarn = !!o.quietWarn;
    p.warnCol = o.warnCol;
    p.splash = o.splash;
    p.splashed = false;
    if (o.tumble) {
      const sA = (p.id & 1) ? 1 : -1;
      const sB = (p.id & 2) ? 1 : -1;
      p.tumble = [sA * (2.6 + (p.id % 3) * 0.65), sB * (2.1 + ((p.id >> 1) % 3) * 0.55)];
    }
    p.then = () => {
      p.state = 'going'; p.t = 0; p.vy = o.tumble ? 1.15 : 0;
      const grid = this.host.grid(); if (grid) { grid.setPit(r, p.pit); this.host.refreshNav(); }
      this.host.sunk(r);
      const c = V3((r.x0 + r.x1) / 2, p.g.position.y, (r.z0 + r.z1) / 2);
      this.debris.burst(c.clone().setY(c.y + 0.05), [this.topCol(p), shadeHex(this.topCol(p), 0.75)], { n: 6, big: 2, speed: 1.8, up: 2.6, spread: Math.min(r.x1 - r.x0, r.z1 - r.z0) * 0.4, size: 0.07, floor: -0.7 });
      fxSmoke(c.setY(c.y + 0.1), 0x6a6e76, 3, { r: 0.45, spd: 1.2, up: 0.5, s: 0.28, life: 0.45, alpha: 0.32 }); if (p.sfx !== 'none') cue('wallSlam', 0.45); shake(0.08);
    };
  }
  private topCol(p: Piece) { let c = 0x8a7c68, y = -Infinity; for (const k of p.cells) if (k.y > y) { y = k.y; c = k.c; } return c; }
  /** 一段墙 / 一座台子塌掉: breaks where it stands into a few big rigid chunks (each falls, lands and breaks up) and loose bits */
  collapse(p: Piece, o: { dir?: [number, number]; chunks?: number } = {}) {
    if (p.state === 'going' || p.state === 'gone') return;
    const root = this.host.root(); if (!root) return;
    p.state = 'gone'; p.tele?.dispose(); p.tele = null;
    if (p.solid) { p.solid.on = false; this.host.refreshNav(); }
    if (p.kind === 'floor' && p.rect) { const grid = this.host.grid(); if (grid) { grid.setPit(p.rect, p.pit); this.host.refreshNav(); } this.host.sunk(p.rect); }
    p.g.updateMatrixWorld(true);
    const want = o.chunks ?? 8, sx = p.max.x - p.min.x, sy = p.max.y - p.min.y, sz = p.max.z - p.min.z, vol = Math.max(1e-3, sx * sy * sz);
    // big uneven blocks: a coarse grid whose cells are about vol / want each, cut lower along y so the top goes first
    const e = Math.cbrt(vol / want), gx = Math.max(2, Math.round(Math.max(e, sx / 4) / p.s)), gy = Math.max(2, Math.round(Math.max(e, sy / 4) / p.s)), gz = Math.max(2, Math.round(Math.max(e, sz / 4) / p.s));
    const groups = new Map<string, VCell[]>();
    for (const c of p.cells) { const k = `${Math.floor((c.x + (Math.floor(c.y / gy) & 1) * (gx >> 1)) / gx)},${Math.floor(c.y / gy)},${Math.floor((c.z + (Math.floor(c.y / gy) & 1) * (gz >> 1)) / gz)}`; let l = groups.get(k); if (!l) groups.set(k, l = []); l.push(c); }
    const q0 = p.g.getWorldQuaternion(new THREE.Quaternion()), pos = p.g.getWorldPosition(V3()), mat = MAT();
    const dir = o.dir ? V3(o.dir[0], 0, o.dir[1]).normalize() : null, floor = this.host.groundAt(pos.x, pos.z);
    const mid = _a.copy(p.min).add(p.max).multiplyScalar(0.5).clone();
    let n = 0;
    for (const cells of groups.values()) {
      if (cells.length < 4 || n >= 14) { this.debris.shatter(cells, p.s, p.g.matrixWorld, { kick: 1.4, up: 1.5, max: 3, floor, dir: dir ?? undefined }); continue; }
      const geo = cellsGeometry(cells, p.s); if (!geo) continue;
      const mn = V3(Infinity, Infinity, Infinity), mx = V3(-Infinity, -Infinity, -Infinity), cl = V3();
      for (const c of cells) { mn.min(_b.set(c.x * p.s, c.y * p.s, c.z * p.s)); mx.max(_b.set((c.x + 1) * p.s, (c.y + 1) * p.s, (c.z + 1) * p.s)); cl.x += (c.x + 0.5) * p.s; cl.y += (c.y + 0.5) * p.s; cl.z += (c.z + 0.5) * p.s; }
      cl.multiplyScalar(1 / cells.length);
      const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.noBatch = true; mesh.frustumCulled = false; mesh.position.copy(pos); mesh.quaternion.copy(q0); root.add(mesh);
      // outwards from the middle (and along dir), the higher the later and the farther
      const out = cl.clone().sub(mid).setY(0); if (out.lengthSq() < 1e-4) out.set(Math.random() - 0.5, 0, Math.random() - 0.5); out.normalize().applyQuaternion(q0);
      const hk = (cl.y - p.min.y) / Math.max(0.01, sy), sp = 0.7 + 1.6 * hk + Math.random() * 0.5;
      const vel = out.multiplyScalar(sp); if (dir) vel.addScaledVector(dir, 1.6 + 1.4 * hk); vel.y = 0.6 + 1.2 * Math.random();
      const axis = V3(vel.z, 0, -vel.x); if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0); axis.normalize();
      this.falls.push({ mesh, cells, s: p.s, com: cl.clone().applyQuaternion(q0).add(pos), q: q0.clone(), comL: cl, min: mn, max: mx, phase: 'drop', delay: 0, t: 0,
        sdir: V3(vel.x, 0, vel.z).normalize(), sv: 0, slid: 0, slideLen: 0, vel, axis, w: 1.2 + Math.random() * 2.2, pivot: V3(), floor, fate: 'shatter', heavy: 0.6, max0: 7, sfx: p.sfx });
      n++;
    }
    const at = pos.clone(); at.y += sy * 0.4;
    fxSmoke(at, p.sfx === 'stone' ? 0x9a968e : 0x8a7a66, 9, { r: Math.max(sx, sz) * 0.5, spd: 1.8, up: 0.9, s: 0.5, life: 0.9, alpha: 0.45 });
    shake(0.3); if (p.sfx !== 'none') { cue('pillarFall', 0.7); cue('wallSlam', 0.9); }
    p.g.parent?.remove(p.g); p.mesh.geometry.dispose();
  }
  /** 大件倒下砸人: a warning strip on the ground for `warn` seconds, then it goes over about its foot along dir and comes down on it */
  topple(p: Piece, o: { dir: [number, number]; warn?: number; dmgFoe?: number; dmgHero?: number; then?: 'rest' | 'shatter'; w?: number }) {
    if (p.state !== 'idle' || p.kind !== 'mass') return;
    const pos = p.g.getWorldPosition(V3()), d = V3(o.dir[0], 0, o.dir[1]).normalize(), yaw = Math.atan2(d.x, d.z), len = p.max.y - p.min.y;
    const wid = o.w ?? Math.max(0.6, Math.max(p.max.x - p.min.x, p.max.z - p.min.z));
    p.state = 'warn'; p.t = 0; p.warn = o.warn ?? 0.85;
    p.tele = new Tele({ k: 'rect', len: len + 0.3, w: wid + 0.3 }); p.tele.g.position.y = pos.y + 0.05; p.tele.set(pos.x, pos.z, yaw, 0.01, p.warn);
    p.then = () => {
      const root = this.host.root(); if (!root) return;
      p.state = 'gone'; p.tele?.flash();
      if (p.solid) { p.solid.on = false; this.host.refreshNav(); }
      const q0 = p.g.getWorldQuaternion(new THREE.Quaternion()), cl = V3(), mesh = p.mesh;
      for (const c of p.cells) { cl.x += (c.x + 0.5) * p.s; cl.y += (c.y + 0.5) * p.s; cl.z += (c.z + 0.5) * p.s; } cl.multiplyScalar(1 / Math.max(1, p.cells.length));
      p.g.remove(mesh); mesh.position.copy(pos); mesh.quaternion.copy(q0); mesh.frustumCulled = false; root.add(mesh); p.g.parent?.remove(p.g);
      // the foot's edge on the side it falls to
      const half = (Math.abs(_a.copy(d).applyQuaternion(_q.copy(q0).invert()).x) * (p.max.x - p.min.x) + Math.abs(_a.z) * (p.max.z - p.min.z)) / 2;
      const pivot = pos.clone().addScaledVector(d, half), then = o.then ?? 'shatter';
      this.falls.push({ mesh, cells: p.cells, s: p.s, com: cl.clone().applyQuaternion(q0).add(pos), q: q0.clone(), comL: cl, min: p.min, max: p.max, phase: 'tip', delay: 0, t: 0,
        sdir: d.clone(), sv: 0, slid: 0, slideLen: 0, vel: V3(), axis: V3(d.z, 0, -d.x), w: 0.35, pivot, floor: pos.y, fate: then, heavy: 1, max0: 26, sfx: p.sfx,
        onLand: () => { this.host.hurt({ x: pos.x, z: pos.z, yaw, len, w: wid, dmgFoe: o.dmgFoe ?? 40, dmgHero: o.dmgHero ?? 12, down: 1.0 }); this.scar(pos.x + d.x * len * 0.55, pos.z + d.z * len * 0.55, 'line', { dir: [d.x, d.z], len: len * 0.9 }); shake(0.35); } });
      if (p.sfx !== 'none') cue('pillarFall', 1);
    };
  }
  /** 把一个大件沿平面切成两块: the lower part stays as the piece, the upper slides off (see sliceCells) */
  slice(p: Piece, o: { n: THREE.Vector3; at: THREE.Vector3; slide?: THREE.Vector3; fate?: 'shatter' | 'rest'; delay?: number }) {
    if (p.state !== 'idle') return false;
    const pos = p.g.getWorldPosition(V3()), r = this.sliceCells({ cells: p.cells, s: p.s, pos, yaw: p.g.rotation.y, n: o.n, at: o.at, slide: o.slide, delay: o.delay, core: p.core, fate: o.fate, sfx: p.sfx, heavy: 0.9, maxBits: 26 });
    if (!r || !r.stump || !r.lo) return false;
    p.g.remove(p.mesh); p.mesh.geometry.dispose(); p.mesh = r.stump; p.g.add(r.stump);
    p.cells = r.lo.cells.concat(r.lo.edge); p.max.y = r.lo.max.y;
    if (p.solid) p.solid.maxY = r.lo.max.y;
    return true;
  }
  removePiece(p: Piece) { p.tele?.dispose(); p.g.parent?.remove(p.g); p.mesh.geometry.dispose(); if (p.solid) { p.solid.on = false; this.host.refreshNav(); } p.state = 'gone'; }

  // ================================================================ scars
  /** the colour of the floor's top face under (x, z), read from the place's terrain (null when nothing is found) */
  floorColor(x: number, z: number): number | null {
    const root = this.host.root(); if (!root) return null;
    const gy = this.host.groundAt(x, z); let best: number | null = null, by = -Infinity;
    for (const o of root.children) {
      if (!o.userData.stageTerrain) continue;
      const g = (o as THREE.Mesh).geometry, P = g.attributes.position?.array as Float32Array, N = g.attributes.normal?.array as Float32Array, C = g.attributes.color?.array as Float32Array;
      if (!P || !N || !C) continue;
      for (let v = 0; v + 3 < P.length / 3; v += 4) {
        if (N[v * 3 + 1] < 0.9) continue;
        const y = P[v * 3 + 1]; if (y > gy + 0.1 || y < gy - 0.2 || y < by) continue;
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (let k = 0; k < 4; k++) { const px = P[(v + k) * 3], pz = P[(v + k) * 3 + 2]; if (px < x0) x0 = px; if (px > x1) x1 = px; if (pz < z0) z0 = pz; if (pz > z1) z1 = pz; }
        if (x < x0 || x > x1 || z < z0 || z > z1) continue;
        // (the mean of its corners: what the floor looks like there, shade and all)
        let r = 0, gg = 0, b = 0; for (let k = 0; k < 4; k++) { r += C[(v + k) * 3] / 4; gg += C[(v + k) * 3 + 1] / 4; b += C[(v + k) * 3 + 2] / 4; }
        best = hex(r, gg, b); by = y;
      }
    }
    return best;
  }
  /**
   * 重招留痕: low blocks of the floor's own colour heaved up where a heavy blow landed — a broken ring for a slam, two rows along a
   * line for a cleave. Flat and square to the grid (横平竖直), one or two cells high, no collision; the oldest go when there are too many.
   */
  scar(x: number, z: number, kind: 'slam' | 'line', o: { r?: number; dir?: [number, number]; len?: number } = {}) {
    const grid = this.host.grid(), ok = (px: number, pz: number) => !grid || (grid.at(px, pz) === FLOOR && !grid.pitAt(px, pz));
    if (!ok(x, z)) return;
    const snap = (v: number) => Math.round(v / CELL) * CELL, seed = Math.abs(Math.round(x * 131 + z * 71));
    const put = (px: number, pz: number, lx: number, lz: number, h: number, k: number) => {
      px = snap(px); pz = snap(pz); if (!ok(px, pz) || !ok(px + lx * CELL / 2, pz + lz * CELL / 2) || !ok(px - lx * CELL / 2, pz - lz * CELL / 2)) return;
      const gy = this.host.groundAt(px, pz), col = this.floorColor(px, pz) ?? 0x8a7c68, c = shadeHex(col, k);
      this.slabs.push({ x: px, y: gy, z: pz, hx: lx * CELL / 2, hz: lz * CELL / 2, h: h * CELL, r: ((c >> 16) & 255) / 255, g: ((c >> 8) & 255) / 255, b: (c & 255) / 255, age: 0, out: -1 });
    };
    if (kind === 'slam') {
      // a broken ring: slabs whose long side lies across the push, alternately big and small, one of them two cells high
      const R = o.r ?? 1.3, n = 6, a0 = (seed % 6) * 0.35;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * Math.PI * 2, big = i % 2 === 0, d = R * (big ? 0.62 : 0.86), ca = Math.cos(a), sa = Math.sin(a);
        const long = big ? 6 : 4, short = big ? 3 : 2, alongX = Math.abs(sa) > Math.abs(ca);
        put(x + ca * d, z + sa * d, alongX ? long : short, alongX ? short : long, i === (seed % n) ? 2 : 1, big ? 1.04 : 0.9);
      }
    } else {
      // a fissure: two rows of slabs either side of the line, shrinking toward its end
      const d = o.dir ?? [0, 1], L = o.len ?? 2.4, dl = Math.hypot(d[0], d[1]) || 1, dx = d[0] / dl, dz = d[1] / dl, alongX = Math.abs(dx) > Math.abs(dz), n = Math.max(2, Math.min(5, Math.round(L / 0.75)));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n - 0.5, k = 1 - Math.abs(t) * 0.9, long = Math.max(3, Math.round(6 * k)), side = i % 2 ? 1 : -1, off = 0.22 + 0.05 * (i % 3);
        put(x + dx * t * L - dz * off * side, z + dz * t * L + dx * off * side, alongX ? long : 2, alongX ? 2 : long, i === (seed % n) ? 2 : 1, i % 2 ? 0.9 : 1.04);
        if (i % 2 === 0) put(x + dx * t * L + dz * (off + 0.2) * side, z + dz * t * L - dx * (off + 0.2) * side, 2, 2, 1, 0.85);
      }
    }
    const cap = Math.min(SCAR_MAX, effectLimit(SCAR_MAX));
    let live = 0; for (const s of this.slabs) if (s.out < 0) live++;
    for (const s of this.slabs) { if (live <= cap) break; if (s.out < 0) { s.out = 0; live--; } }
    this.scarDirty = true;
  }
  private scarStep(dt: number) {
    let moving = this.scarDirty;
    for (let i = this.slabs.length - 1; i >= 0; i--) {
      const s = this.slabs[i]; if (s.age < SCAR_POP + 0.1) moving = true; s.age += dt;
      if (s.out >= 0) { s.out += dt; moving = true; if (s.out > 0.4) this.slabs.splice(i, 1); }
    }
    if (!moving) return;
    this.scarDirty = false;
    const root = this.host.root(); if (!root) return;
    if (!this.scarMesh) {
      const g = new THREE.BufferGeometry(), N = (SCAR_MAX + 12) * 24;   // 5 faces a slab (never its underside) + the dark gap round its foot
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
      g.setAttribute('aVox', new THREE.BufferAttribute(new Float32Array(N * 2), 2)); g.setAttribute('aOpen', new THREE.BufferAttribute(new Float32Array(N * 4).fill(1), 4)); g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(N * 2), 2));
      const I = new Uint16Array(N / 4 * 6); for (let q = 0; q < N / 4; q++) I.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6);
      g.setIndex(new THREE.BufferAttribute(I, 1));
      const m = this.scarMesh = new THREE.Mesh(g, MAT()); m.frustumCulled = false; m.receiveShadow = true; m.castShadow = false; m.userData.noBatch = true; m.name = 'scars';
    }
    if (this.scarMesh.parent !== root) root.add(this.scarMesh);
    const g = this.scarMesh.geometry, P = g.attributes.position.array as Float32Array, Nn = g.attributes.normal.array as Float32Array, C = g.attributes.color.array as Float32Array, U = g.attributes.aVox.array as Float32Array, S = g.attributes.aSize.array as Float32Array;
    let v = 0; const lim = P.length / 3;
    const face = (c: number[][], n: number[], su: number, sv: number, r: number, gr: number, b: number) => {
      if (v + 4 > lim) return;
      for (let k = 0; k < 4; k++) { P.set(c[k], (v + k) * 3); Nn.set(n, (v + k) * 3); C[(v + k) * 3] = r; C[(v + k) * 3 + 1] = gr; C[(v + k) * 3 + 2] = b; S[(v + k) * 2] = su; S[(v + k) * 2 + 1] = sv; }
      U[v * 2] = 0; U[v * 2 + 1] = 0; U[v * 2 + 2] = su; U[v * 2 + 3] = 0; U[v * 2 + 4] = su; U[v * 2 + 5] = sv; U[v * 2 + 6] = 0; U[v * 2 + 7] = sv; v += 4;
    };
    for (const s of this.slabs) {
      // pops up a touch too high and settles; shrinks back into the floor when it is retired
      const k = Math.min(1, s.age / SCAR_POP), pop = s.out >= 0 ? Math.max(0, 1 - s.out / 0.4) : k < 1 ? k * 1.25 : 1 + 0.25 * Math.max(0, 1 - (s.age - SCAR_POP) / 0.1);
      const h = s.h * pop, x0 = s.x - s.hx, x1 = s.x + s.hx, z0 = s.z - s.hz, z1 = s.z + s.hz, y0 = s.y, y1 = s.y + h, cu = s.hx * 2 / CELL, cv = s.hz * 2 / CELL, ch = Math.max(0.2, h / CELL);
      // the gap it was heaved out of: a dark square edge round its foot, half a cell wide (what makes it read on a floor of its own colour)
      const e = CELL / 2 * Math.min(1, pop), yg = s.y + 0.006, dr = s.r * 0.36, dg = s.g * 0.36, db = s.b * 0.38;
      face([[x0 - e, yg, z0 - e], [x0 - e, yg, z1 + e], [x1 + e, yg, z1 + e], [x1 + e, yg, z0 - e]], [0, 1, 0], cv + 1, cu + 1, dr, dg, db);
      const sr = s.r * 0.74, sg = s.g * 0.74, sb = s.b * 0.76;
      face([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [0, 1, 0], cv, cu, s.r, s.g, s.b);
      face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0], ch, cv, sr, sg, sb);
      face([[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]], [-1, 0, 0], ch, cv, sr, sg, sb);
      face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], cu, ch, sr, sg, sb);
      face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], cu, ch, sr, sg, sb);
    }
    g.setDrawRange(0, v / 4 * 6); this.scarMesh.visible = v > 0;
    for (const name of ['position', 'normal', 'color', 'aVox', 'aSize']) { const a = g.attributes[name] as THREE.BufferAttribute; dirtyRange(a, 0, v * a.itemSize); }
  }

  // ================================================================ the frame
  update(dt: number) {
    this.debris.update(dt);
    this.scarStep(dt);
    // the white line of the cut: a hair-thin bright slab in the plane, gone in a blink
    for (let i = this.seams.length - 1; i >= 0; i--) {
      const s = this.seams[i]; s.t += dt; const k = s.t / 0.12;
      if (k >= 1) { s.mesh.parent?.remove(s.mesh); this.seams.splice(i, 1); continue; }
      // full at once, then it draws out along the blade and thins away
      s.mesh.scale.set(s.len * (1 + 0.5 * k), 0.028 * (1 - k * 0.7), 0.05 * (1 - k * 0.7));
    }
    for (let i = this.falls.length - 1; i >= 0; i--) {
      const f = this.falls[i];
      if (f.phase === 'wait') {
        f.delay -= dt; if (f.delay > 0) continue;
        f.phase = f.slip ? 'slip' : 'slide'; f.t = 0; this.seamFx(f);
      }
      f.t += dt;
      if (f.phase === 'slip') {
        // 一刀两断: one quick step down the cut, and it stops dead — the slant of the cut and the pale core show
        const k = Math.min(1, f.t / 0.07), d = f.slip! * (1 - (1 - k) * (1 - k)) - f.slid; f.com.addScaledVector(f.sdir, d); f.slid += d;
        if (k >= 1) { f.phase = 'hang'; f.t = 0; }
      } else if (f.phase === 'hang') {
        if (f.t >= (f.hang ?? 0.2)) {
          // then it goes over about its foot, the way the blade went
          const d = f.fall ?? _a.set(f.sdir.x, 0, f.sdir.z).normalize();
          f.phase = 'perch'; f.t = 0; f.w = 0.55; f.axis.set(d.z, 0, -d.x); f.sdir.set(d.x, 0, d.z); this.lowest(f, f.pivot);
        }
      } else if (f.phase === 'perch') {
        const lean = Math.acos(Math.max(-1, Math.min(1, _a.copy(UP).applyQuaternion(f.q).y)));
        f.w += 12 * Math.max(0.1, Math.sin(lean)) * dt;
        const dq = _q.setFromAxisAngle(f.axis, f.w * dt); f.q.premultiply(dq); f.com.sub(f.pivot).applyQuaternion(dq).add(f.pivot);
        // past a good lean its foot leaves the stump: it falls the rest of the way, still turning
        if (lean >= 0.8) { f.phase = 'drop'; f.vel.copy(_a.copy(f.com).sub(f.pivot)).cross(f.axis).multiplyScalar(-f.w); f.pivot.set(0, 0, 0); }
      }
      else if (f.phase === 'slide') {
        // sticks for a breath, then lets go: slow, then fast (先慢后快)
        f.sv += (f.t < 0.07 ? 0.8 : 12) * dt; const d = f.sv * dt; f.com.addScaledVector(f.sdir, d); f.slid += d;
        if (f.spin && f.t > 0.07) f.q.multiply(_q.setFromAxisAngle(UP, f.spin * dt));
        if (f.slid >= f.slideLen) { f.phase = 'drop'; f.vel.copy(f.sdir).multiplyScalar(f.sv); f.w = 0.7; }
      } else if (f.phase === 'drop') {
        f.vel.y -= 19 * dt; f.com.addScaledVector(f.vel, dt); f.w += 1.6 * dt;
        f.q.premultiply(_q.setFromAxisAngle(f.axis, f.w * dt)); if (f.spin) f.q.multiply(_q.setFromAxisAngle(UP, f.spin * dt));
        const low = V3(), y = this.lowest(f, low);
        if (y <= f.floor) {
          f.com.y += f.floor - y;
          const lean = Math.acos(Math.max(-1, Math.min(1, _a.copy(UP).applyQuaternion(f.q).y)));
          if (f.max.y - f.min.y < 0.8 || lean > 1.0) { this.land(f, i); continue; }
          // its foot is down: it goes over about that point
          f.phase = 'tip'; f.pivot.copy(low).setY(f.floor); f.w = Math.max(f.w, 1.1); f.vel.set(0, 0, 0);
          fxSmoke(f.pivot.clone().setY(f.floor + 0.1), 0x8a7a66, 2, { r: 0.2, spd: 0.9, up: 0.3, s: 0.22, life: 0.4, alpha: 0.35 }); cue('land', 0.3 + 0.3 * f.heavy);
        }
      } else if (f.phase === 'tip') {
        const lean = Math.acos(Math.max(-1, Math.min(1, _a.copy(UP).applyQuaternion(f.q).y)));
        f.w += 13 * Math.max(0.12, Math.sin(lean)) * dt;
        const dq = _q.setFromAxisAngle(f.axis, f.w * dt); f.q.premultiply(dq);
        f.com.sub(f.pivot).applyQuaternion(dq).add(f.pivot);
        // (for the bits' send-off: the centre's speed about the foot)
        f.vel.copy(_a.copy(f.com).sub(f.pivot)).cross(f.axis).multiplyScalar(-f.w);
        if (lean + f.w * dt >= 1.52) {
          // flat on the floor
          const over = lean + f.w * dt - Math.PI / 2; if (over > -0.05) { const back = _q.setFromAxisAngle(f.axis, -(over + 0.0)); f.q.premultiply(back); f.com.sub(f.pivot).applyQuaternion(back).add(f.pivot); }
          const low = V3(), y = this.lowest(f, low); f.com.y += f.floor - y;
          f.mesh.position.copy(f.com).sub(_a.copy(f.comL).applyQuaternion(f.q)); f.mesh.quaternion.copy(f.q);
          this.land(f, i); continue;
        }
      }
      f.mesh.position.copy(f.com).sub(_a.copy(f.comL).applyQuaternion(f.q)); f.mesh.quaternion.copy(f.q);
    }
    for (const p of this.pieces) {
      if (p.state === 'warn') {
        p.t += dt; if (p.t < 0) continue;
        if (p.kind === 'floor' && p.rect) {
          if (!p.tele) { const r = p.rect; p.tele = new Tele({ k: 'rect', len: r.z1 - r.z0, w: r.x1 - r.x0 }, { quiet: p.quietWarn, col: p.warnCol }); p.tele.g.position.y = p.g.position.y + 0.03; p.tele.set((r.x0 + r.x1) / 2, r.z0, 0, 0.01, p.warn); cue('crateBreak', 0.28); }
          // shivers on the grid: a cell's worth of jolt, a few times a second, harder toward the end
          const k = p.t / p.warn, step = Math.floor(p.t * (10 + 14 * k)); p.mesh.position.set((step % 2 ? 1 : -1) * 0.012 * (0.4 + k), -((step % 3) === 0 ? 0.016 : 0) * k, 0);
        }
        if (p.tele) { const k = Math.min(1, p.t / p.warn); const g = p.tele.g; p.tele.set(g.position.x, g.position.z, g.rotation.y, k, p.quietWarn ? undefined : p.warn - p.t); p.tele.update(dt); }
        if (p.t >= p.warn) { const f = p.then; p.then = null; if (p.kind === 'floor') { if (p.quietWarn) { p.tele?.dispose(); p.tele = null; } else p.tele?.flash(); } f?.(); }
      } else if (p.state === 'going') {
        // the thick slab kicks up slightly, tumbles/flips on edge into the molten pit, and splashes orange voxel cubes on impact!
        p.t += dt; p.vy -= (p.tumble ? 12.8 : 16) * dt; p.g.position.y += p.vy * dt;
        if (p.tumble) {
          p.g.rotation.x += dt * p.tumble[0];
          p.g.rotation.z += dt * p.tumble[1];
        } else {
          p.g.rotation.z += dt * 0.5 * ((p.id & 1) ? 1 : -1);
        }
        if (!p.splashed && p.splash && p.rect && p.g.position.y < -0.42) {
          p.splashed = true;
          const c = V3((p.rect.x0 + p.rect.x1) * 0.5, -0.50, (p.rect.z0 + p.rect.z1) * 0.5);
          this.debris.burst(c, p.splash, { n: 12, big: 4, speed: 3.6, up: 5.4, spread: Math.max(0.55, (p.rect.x1 - p.rect.x0) * 0.36), size: 0.12, floor: -0.68 });
        }
        p.tele?.update(dt);
        if (p.g.position.y < -2.4) { p.state = 'gone'; p.g.parent?.remove(p.g); p.mesh.geometry.dispose(); p.tele?.dispose(); p.tele = null; }
      } else if (p.tele) { p.tele.update(dt); if (p.tele.done) p.tele = null; }
    }
    if (this.pieces.length > 24) this.pieces = this.pieces.filter(p => p.state !== 'gone' || p.tele);
    void QUALITY; void OPT;
  }
}
