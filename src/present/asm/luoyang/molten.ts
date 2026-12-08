import * as THREE from 'three';
import { CELL } from '../../bestiary/kit';
import { fxEmbers, fxRing } from '../../fx/fx';
import { hash, M } from '../../scenes/props';
import type { Ctx } from '../../scenes/stage';
import type { Rect } from '../types';
import { LY } from './ly_kit';

export const COPPER_Y = -9 * CELL;
const PIT_LIGHTS = new WeakMap<Ctx['w'], number>();
const MAX_PIT_LIGHTS = 3;

// Centres as fractions of a wide crucible; nominal width and depth in metres (scaled/skipped dynamically for smaller pits).
const RAFTS: ReadonlyArray<readonly [number, number, number, number]> = [
  [0.14, 0.28, 1.8, 2.2], [0.18, 0.69, 2.4, 1.4], [0.36, 0.22, 2.0, 1.5],
  [0.45, 0.52, 2.7, 2.0], [0.59, 0.76, 2.6, 1.4], [0.62, 0.32, 1.6, 2.5],
  [0.85, 0.24, 2.1, 1.3], [0.84, 0.64, 2.2, 2.0],
];

/** Dynamic slag-crust rim width scaled to each pit's actual width & depth (never chokes narrow 1-cell canals). */
function crustOf(p: Rect) {
  const w = p.x1 - p.x0, d = p.z1 - p.z0;
  return Math.min(0.98, Math.min(w, d) * 0.16);
}

/** Dynamic refractory kerb width scaled to the pit's narrowest axis. */
function wallWOf(p: Rect) {
  const w = p.x1 - p.x0, d = p.z1 - p.z0;
  return Math.min(0.28, Math.min(w, d) * 0.12);
}

/** Floating slag rafts scaled & clamped strictly inside the pit crust (skipped in narrow canals so rafts NEVER pierce pit walls). */
function rafts(p: Rect): Rect[] {
  const w = p.x1 - p.x0, d = p.z1 - p.z0, minSpan = Math.min(w, d);
  const crust = crustOf(p), pad = crust + 0.28;
  const iw = w - 2 * pad, id = d - 2 * pad;
  if (minSpan < 3.4 || iw < 1.2 || id < 1.2) return [];
  const scale = Math.min(1, minSpan / 10.5);
  const limit = minSpan < 5.5 ? 3 : minSpan < 8.5 ? 5 : RAFTS.length;
  const out: Rect[] = [];
  for (let i = 0; i < limit; i++) {
    const [u, v, rw, rd] = RAFTS[i];
    const sw = Math.min(rw * scale, iw * 0.44);
    const sd = Math.min(rd * scale, id * 0.44);
    if (sw < 0.7 || sd < 0.7) continue;
    const cx = p.x0 + pad + sw * 0.5 + u * Math.max(0, iw - sw);
    const cz = p.z0 + pad + sd * 0.5 + v * Math.max(0, id - sd);
    const q: Rect = {
      x0: Math.max(p.x0 + pad, cx - sw * 0.5),
      x1: Math.min(p.x1 - pad, cx + sw * 0.5),
      z0: Math.max(p.z0 + pad, cz - sd * 0.5),
      z1: Math.min(p.z1 - pad, cz + sd * 0.5),
    };
    if (q.x1 - q.x0 < 0.7 || q.z1 - q.z0 < 0.7) continue;
    if (out.some(o => q.x0 < o.x1 + 0.35 && q.x1 > o.x0 - 0.35 && q.z0 < o.z1 + 0.35 && q.z1 > o.z0 - 0.35)) continue;
    out.push(q);
  }
  return out;
}

/** Furnace refractory, cooled slag shelf and irregular stepped dark-slag plates all share the static room batch.
 *  When `allPits` contains touching molten pits (e.g., collapsible slabs next to an open canal), shared internal seams omit kerbs. */
export function castPit(c: Ctx, p: Rect, room: Rect, allPits?: Rect[]) {
  const crust = crustOf(p), wallW = wallWOf(p);
  const peers = (allPits ?? []).filter(o => o !== p);
  const eps = 0.08;
  // Check whether a point just outside an edge of `p` lies inside another molten pit rect
  const hasPit = (x: number, z: number) => peers.some(o => x > o.x0 - eps && x < o.x1 + eps && z > o.z0 - eps && z < o.z1 + eps);
  const layer = (x0: number, z0: number, x1: number, z1: number, bottom: number, top: number, color: number) => {
    const ix0 = M(x0), iz0 = M(z0), ix1 = M(x1) - 1, iz1 = M(z1) - 1;
    if (ix1 < ix0 || iz1 < iz0) return;
    c.w.box(ix0, bottom, iz0, ix1, top, iz1, color);
  };
  const segSpan = (a0: number, a1: number, fixed: number, alongX: boolean, outDir: number, fn: (s0: number, s1: number) => void) => {
    if (!peers.length) { fn(a0, a1); return; }
    const step = 0.49;
    let runStart: number | null = null;
    for (let a = a0; a < a1 - 1e-4; a += step) {
      const mid = Math.min(a1, a + step * 0.5);
      const sx = alongX ? mid : fixed + outDir * 0.25;
      const sz = alongX ? fixed + outDir * 0.25 : mid;
      const open = !hasPit(sx, sz);
      if (open && runStart === null) runStart = a;
      if (!open && runStart !== null) { fn(runStart, a); runStart = null; }
    }
    if (runStart !== null) fn(runStart, a1);
  };
  const band = (inset: number, width: number, bottom: number, top: number, color: number) => {
    const x0 = p.x0 + inset, z0 = p.z0 + inset, x1 = p.x1 - inset, z1 = p.z1 - inset;
    if (x1 <= x0 || z1 <= z0) return;
    segSpan(x0, x1, p.z0, true, -1, (s0, s1) => layer(s0, z0, s1, Math.min(z1, z0 + width), bottom, top, color));
    segSpan(x0, x1, p.z1, true, 1, (s0, s1) => layer(s0, Math.max(z0, z1 - width), s1, z1, bottom, top, color));
    segSpan(z0 + width, z1 - width, p.x0, false, -1, (s0, s1) => layer(x0, s0, Math.min(x1, x0 + width), s1, bottom, top, color));
    segSpan(z0 + width, z1 - width, p.x1, false, 1, (s0, s1) => layer(Math.max(x0, x1 - width), s0, x1, s1, bottom, top, color));
  };
  // Deep ember crucible bed + cooled dark-charcoal slag rim + heated firebrick pit wall + crisp dark stone coping lip
  layer(p.x0, p.z0, p.x1, p.z1, -11, -11, 0x7c2a08);
  band(0, crust, -10, -9, 0x261510);
  band(Math.max(0, crust - 0.14), 0.14, -10, -10, 0x5c220a);
  band(0, wallW, -9, -2, 0x8a3e14);
  band(0, wallW, -2, -1, 0x2a2f36);

  // Irregular stepped dark-slag plates (strictly inside pit crust, axis-aligned notched silhouettes)
  for (const [i, q] of rafts(p).entries()) {
    const rw = q.x1 - q.x0, rd = q.z1 - q.z0;
    const baseC = i % 2 ? 0x2c1914 : 0x221410;
    const capC = i % 2 ? 0x261612 : 0x361e16;
    // Lower ember-rimmed submerged foot + main stepped plate body
    layer(q.x0, q.z0, q.x1, q.z1, -10, -10, 0x6c280a);
    layer(q.x0 + 0.07, q.z0 + 0.07, q.x1 - 0.07, q.z1 - 0.07, -9, -8, baseC);
    // Asymmetric stepped second crust ridge (irregular natural slag plate without diagonals)
    const ox0 = q.x0 + (i % 2 ? 0.14 : 0.28), ox1 = q.x1 - (i % 2 ? 0.28 : 0.14);
    const oz0 = q.z0 + (i % 3 === 0 ? 0.14 : 0.21), oz1 = q.z1 - (i % 3 === 0 ? 0.28 : 0.14);
    if (ox1 - ox0 >= 0.28 && oz1 - oz0 >= 0.28) {
      layer(ox0, oz0, ox1, oz1, -7, -7, capC);
    }
    if (rw >= 1.8 && rd >= 1.5) {
      layer(q.x0 + rw * 0.25, q.z0 + rd * 0.25, q.x1 - rw * 0.35, q.z1 - rd * 0.3, -6, -6, 0x1c1210);
    }
  }

  // Crisp dark stone coping kerb framing every island lip (no muddy khaki floor staining in Phase 1!)
  const warm = (x: number, y: number, z: number, strength: number) => {
    const cell = c.w.get(x, y, z);
    if (!cell || cell.g) return;
    const col = cell.c;
    const red = Math.min(255, (col >>> 16) + Math.round(52 * strength));
    const green = Math.min(255, ((col >>> 8) & 255) + Math.round(24 * strength));
    cell.c = (red << 16) | (green << 8) | Math.round((col & 255) * (1 - 0.36 * strength));
  };
  for (let x = M(p.x0 - 0.35); x < M(p.x1 + 0.35); x++) for (let z = M(p.z0 - 0.35); z < M(p.z1 + 0.35); z++) {
    const px = (x + 0.5) * CELL, pz = (z + 0.5) * CELL;
    const distance = Math.max(p.x0 - px, px - p.x1, p.z0 - pz, pz - p.z1);
    if (distance > 0 && distance < 0.24) {
      // Dark stone kerb outline right at every island lip so island boundaries & jump gaps read razor-sharp in Phase 2
      const cell = c.w.get(x, -1, z);
      if (cell && !cell.g) cell.c = 0x22272f;
    }
  }
  for (const x of [M(room.x0) - 1, M(room.x1)]) {
    for (let z = M(p.z0); z < M(p.z1); z++) for (let y = 0; y < 16; y++)
      warm(x, y, z, y < 7 ? 0.68 : 0.32);
  }

  // Strictly bounded molten pit point lights (<= 3 per room, rich molten orange rim lighting on islands, colossus & fighters!)
  const dx = p.x1 - p.x0, dz = p.z1 - p.z0;
  const used = PIT_LIGHTS.get(c.w) ?? 0;
  if (dx >= 9 && dz >= 5) {
    if (used < MAX_PIT_LIGHTS) {
      c.light([p.x0 + dx * 0.24, 0.72, p.z1 - 0.5], 0xff7c14, 7.6, 14.5);
      PIT_LIGHTS.set(c.w, used + 1);
    }
    if (used + 1 < MAX_PIT_LIGHTS) {
      c.light([p.x0 + dx * 0.76, 0.72, p.z0 + 0.5], 0xff8a1c, 7.6, 14.5);
      PIT_LIGHTS.set(c.w, used + 2);
    }
  } else if (used < MAX_PIT_LIGHTS) {
    c.light([(p.x0 + p.x1) * 0.5, 0.72, (p.z0 + p.z1) * 0.5], 0xff7e14, 6.8, 14);
    PIT_LIGHTS.set(c.w, used + 1);
  }
  c.ambient({ kind: 'embers', area: p, y: [COPPER_Y + 0.1, -0.15], rate: dx * dz > 40 ? 4 : 2.2, color: 0xffa824 });
}

// 3-tier molten copper + dark floating slag crust palette (calibrated post-ACES+grade: base H ~21°, flow H ~31°, core H ~44°, zero red/pink!)
const COPPER_PAL = {
  crustDark: new THREE.Color(0x1a110d),  // near-black dark-umber floating slag plate interior
  crustEdge: new THREE.Color(0x4a220a),  // heated burnt-orange slag plate bevel rim
  base:      new THREE.Color(0xd26808),  // Tier 1: wide deep dark burnt-orange molten bath (post H ~20°–23°)
  flow:      new THREE.Color(0xff9810),  // Tier 2: vivid bright molten orange orthogonal flow band (post H ~30°–35°)
  core:      new THREE.Color(0xffd236),  // Tier 3: small incandescent molten-gold core (< 10% area, post H ~42°–47°)
  flareCore: new THREE.Color(0xffe978),  // Climax flare peak golden-white highlight
};

/** Orthogonal floating dark slag crust plates over 3-band stepped-voxel molten copper with grid-beat flowing fissures & flare trigger. */
export class LiquidCopper {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly positions: THREE.Float32BufferAttribute;
  private readonly colors: THREE.Float32BufferAttribute;
  private readonly tileCount: number;
  // Tile kind: 0 = crust dark, 1 = crust edge, 2 = molten base, 3 = molten fissure flow, 4 = hot fissure core
  private readonly tileKind: Uint8Array;
  private readonly tileGX: Int16Array;
  private readonly tileGZ: Int16Array;
  private readonly tileFlowAxis: Uint8Array; // 0 = along X, 1 = along Z
  private readonly blocked: Rect[];
  private bubbleIn = 1.4;
  private sequence = 0;
  private readonly pits: Rect[];
  private readonly canBubble?: (x: number, z: number) => boolean;
  private lastBeat = -1;
  private flare = 0;
  private lastFlareStep = -1;
  private rise = 0;
  private crack = 0;
  private lastCrackStep = -1;
  private lastWaveStep = -1;

  constructor(
    private pit: Rect,
    bridges: Rect[],
    private seed: number,
    opts: { extraPits?: Rect[]; allPits?: Rect[]; name?: string; canBubble?: (x: number, z: number) => boolean } = {},
  ) {
    this.pits = opts.extraPits ? [pit, ...opts.extraPits] : [pit];
    this.canBubble = opts.canBubble;
    const allPeers = opts.allPits ?? this.pits;
    const plates = this.pits.flatMap(q => rafts(q));
    this.blocked = [...plates, ...bridges];

    const tilePlans: Array<{ p: Rect; sx0: number; sz0: number; stepX: number; stepZ: number; nx: number; nz: number; wallW: number }> = [];
    let total = 0;
    for (const q of this.pits) {
      const wallW = wallWOf(q);
      const sx0 = q.x0 + (allPeers.length > 1 ? 0.02 : wallW * 0.5);
      const sx1 = q.x1 - (allPeers.length > 1 ? 0.02 : wallW * 0.5);
      const sz0 = q.z0 + (allPeers.length > 1 ? 0.02 : wallW * 0.5);
      const sz1 = q.z1 - (allPeers.length > 1 ? 0.02 : wallW * 0.5);
      const sw = Math.max(0.4, sx1 - sx0), sd = Math.max(0.4, sz1 - sz0);
      // Crisp 0.49m (= 7 voxels) orthogonal voxel tiles
      const nx = Math.max(2, Math.min(48, Math.round(sw / 0.49)));
      const nz = Math.max(2, Math.min(32, Math.round(sd / 0.49)));
      tilePlans.push({ p: q, sx0, sz0, stepX: sw / nx, stepZ: sd / nz, nx, nz, wallW });
      total += nx * nz;
    }

    this.tileCount = total;
    this.tileKind = new Uint8Array(total);
    this.tileGX = new Int16Array(total);
    this.tileGZ = new Int16Array(total);
    this.tileFlowAxis = new Uint8Array(total);

    const xyz = new Float32Array(total * 4 * 3);
    const rgb = new Float32Array(total * 4 * 3);
    const indices = total * 4 > 65535 ? new Uint32Array(total * 6) : new Uint16Array(total * 6);
    const inAnyPeer = (x: number, z: number, self: Rect) =>
      allPeers.some(o => o !== self && x > o.x0 - 0.08 && x < o.x1 + 0.08 && z > o.z0 - 0.08 && z < o.z1 + 0.08);

    // Deterministic macro-grid tectonic slag plates (chunky 4x3..5x4 dark crimson-black crust plates separated by glowing 2-tile fissures)
    const crustAt = (gx: number, gz: number): number => {
      // Macro cell: 7 tiles wide × 6 tiles deep, brick-staggered every other macro row
      const mz = Math.floor(gz / 6);
      const xShift = (mz & 1) ? 3 : 0;
      const gxS = gx + xShift;
      const mx = Math.floor(gxS / 7);
      const lx = ((gxS % 7) + 7) % 7;
      const lz = ((gz % 6) + 6) % 6;
      const h0 = hash(mx * 17 + seed, mz * 29 + 3, 41);
      const h1 = hash(mx * 23 + seed, mz * 13 + 7, 73);
      // Plate footprint inside the 7×6 macro cell: big square-ish dark plates with crisp glowing fissures between them
      const pw = h0 < 0.4 ? 4 : 5;
      const pd = h1 < 0.45 ? 3 : 4;
      const ox = h0 < 0.5 ? 1 : 2;
      const oz = 1;
      const inX = lx >= ox && lx < ox + pw;
      const inZ = lz >= oz && lz < oz + pd;
      if (!inX || !inZ) return 0; // open glowing fissure!
      // Interior vs 1-tile heated bevel rim of the floating dark crust plate
      const inner = lx > ox && lx < ox + pw - 1 && lz > oz && lz < oz + pd - 1;
      return inner ? 2 : 1;
    };

    let ti = 0;
    for (const plan of tilePlans) {
      const { p, sx0, sz0, stepX, stepZ, nx, nz } = plan;
      const spanX = p.x1 - p.x0, spanZ = p.z1 - p.z0;
      const narrowZ = spanZ < 2.6 && spanX > 4.0;
      for (let j = 0; j < nz; j++) {
        const z0 = sz0 + j * stepZ, z1 = z0 + stepZ, tz = (z0 + z1) * 0.5;
        for (let i = 0; i < nx; i++) {
          const x0 = sx0 + i * stepX, x1 = x0 + stepX, tx = (x0 + x1) * 0.5;
          const gx = Math.round(tx / 0.49);
          const gz = Math.round(tz / 0.49);
          this.tileGX[ti] = gx;
          this.tileGZ[ti] = gz;

          // Distance to outer solid shore (ignoring internal edges adjoining other molten pits)
          const dW = inAnyPeer(p.x0 - 0.25, tz, p) ? 9 : tx - p.x0;
          const dE = inAnyPeer(p.x1 + 0.25, tz, p) ? 9 : p.x1 - tx;
          const dN = inAnyPeer(tx, p.z0 - 0.25, p) ? 9 : tz - p.z0;
          const dS = inAnyPeer(tx, p.z1 + 0.25, p) ? 9 : p.z1 - tz;
          const edgeD = Math.min(dW, dE, dN, dS);

          let kind = 2; // molten base (dark red-orange)
          let flowAxis = 0; // along X
          if (narrowZ) {
            // Crisp Phase-1 molten trough: cooled dark red-orange banks, continuous bright orange flow band down center, subtle shore crust!
            const isEdgeRow = j === 0 || j === nz - 1;
            const shoreCrust = isEdgeRow && ((((gx + 1000) % 7) < 2));
            if (shoreCrust) kind = 1;
            else if (!isEdgeRow) kind = 3; // continuous bright orange flow band down the center
            else kind = 2;
            flowAxis = 0;
          } else if (edgeD < 0.36) {
            // Immediate shore edge: deep dark red-orange molten margin framing every island cleanly
            kind = 2;
            flowAxis = (Math.min(dN, dS) < Math.min(dW, dE)) ? 0 : 1;
          } else {
            const c = crustAt(gx, gz);
            if (c === 2) {
              kind = 0; // dark crust plate interior
            } else if (c === 1) {
              kind = 1; // dark crust plate heated edge
            } else {
              // Glowing fissure between floating crust plates (crust occupies lz=1..4, so lz=0/5 is the horizontal channel!)
              const mz = Math.floor(gz / 6);
              const lz = ((gz % 6) + 6) % 6;
              const gxS = gx + ((mz & 1) ? 3 : 0);
              const lx = ((gxS % 7) + 7) % 7;
              const inHorizCore = lz === 0 || lz === 5;
              const inVertCore = lx === 0;
              if (inHorizCore && inVertCore) {
                kind = 4; // rare glowing gold fissure junction (< 5% area!)
                flowAxis = 0;
              } else if (inHorizCore || inVertCore) {
                kind = 3; // crisp bright orange orthogonal flow vein between plates
                flowAxis = inHorizCore ? 0 : 1;
              } else {
                kind = 2; // wide dark red-orange molten copper bath framing the flow vein
                flowAxis = spanX >= spanZ ? 0 : 1;
              }
            }
          }

          this.tileKind[ti] = kind;
          this.tileFlowAxis[ti] = flowAxis;

          const vBase = ti * 4;
          const pOff = vBase * 3;
          xyz[pOff] = x0; xyz[pOff + 1] = COPPER_Y; xyz[pOff + 2] = z0;
          xyz[pOff + 3] = x0; xyz[pOff + 4] = COPPER_Y; xyz[pOff + 5] = z1;
          xyz[pOff + 6] = x1; xyz[pOff + 7] = COPPER_Y; xyz[pOff + 8] = z1;
          xyz[pOff + 9] = x1; xyz[pOff + 10] = COPPER_Y; xyz[pOff + 11] = z0;

          const iOff = ti * 6;
          indices[iOff] = vBase; indices[iOff + 1] = vBase + 1; indices[iOff + 2] = vBase + 2;
          indices[iOff + 3] = vBase; indices[iOff + 4] = vBase + 2; indices[iOff + 5] = vBase + 3;
          ti++;
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    this.positions = new THREE.Float32BufferAttribute(xyz, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.positions);
    this.colors = new THREE.Float32BufferAttribute(rgb, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('color', this.colors);
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    this.mesh.name = opts.name ?? 'moltenSurface';
    this.paint(0, 0, 0);
  }

  /** Surge the whole molten sea bright orange-gold once (used at the climax of Phase-2 arena collapse!). */
  triggerFlare(strength = 1.0) {
    this.flare = Math.max(this.flare, strength);
    this.lastBeat = -1;
  }

  /**
   * Drive whole-sheet viscous rise (`rise`: -0.6..+1.0, where 0 = normal COPPER_Y, +1 = swollen +0.44m right up to island lip)
   * and stepped crust-fissure cracking (`crack`: 0..1, splits dark slag crust edges open cell-by-cell into glowing fissures!).
   */
  setSurfaceState(rise: number, crack: number) {
    const r = Math.max(-0.6, Math.min(1.0, rise));
    const c = Math.max(0, Math.min(1.0, crack));
    if (Math.abs(r - this.rise) > 0.002) {
      this.rise = r;
      this.lastWaveStep = -1;
    }
    if (Math.abs(c - this.crack) > 0.005) {
      this.crack = c;
      this.lastCrackStep = -1;
    }
  }

  private updateElevation(time: number) {
    const pos = this.positions.array as Float32Array;
    const baseLift = this.rise * 0.44;
    // Broad, slow viscous metal swells (wavelength ~7.5m, slow 1.5 rad/s — thick liquid copper, NEVER choppy water!)
    const swellAmp = Math.abs(this.rise) > 0.02 || this.crack > 0.05 ? 0.065 + 0.055 * Math.max(0, this.rise) : 0;
    for (let i = 0; i < this.tileCount; i++) {
      const pOff = i * 12;
      let y = COPPER_Y + baseLift;
      if (swellAmp > 0.001) {
        const cx = (pos[pOff] + pos[pOff + 6]) * 0.5;
        const cz = (pos[pOff + 2] + pos[pOff + 5]) * 0.5;
        const wave = Math.sin(cx * 0.42 + time * 1.45) * 0.6 + Math.cos(cz * 0.48 - time * 1.15) * 0.4;
        // Dark crust plates float slightly higher (+0.04m) than open molten fissures!
        const crustBump = this.tileKind[i] <= 1 ? 0.04 : 0;
        y += wave * swellAmp + crustBump;
      }
      pos[pOff + 1] = y;
      pos[pOff + 4] = y;
      pos[pOff + 7] = y;
      pos[pOff + 10] = y;
    }
    this.positions.needsUpdate = true;
  }

  private paint(beat: number, flare: number, crack: number) {
    const arr = this.colors.array as Float32Array;
    const f = Math.max(0, Math.min(1, flare));
    const ck = Math.max(0, Math.min(1, crack));
    for (let i = 0; i < this.tileCount; i++) {
      const kind = this.tileKind[i];
      const gx = this.tileGX[i];
      const gz = this.tileGZ[i];
      const axis = this.tileFlowAxis[i];
      // Quantized tile-by-tile drift along orthogonal fissures (stepped beat, zero smooth sine smear!)
      const coord = axis === 0 ? gx : gz;
      const drift = (((coord - beat) % 8) + 8) % 8;
      // Stepped cell-by-cell crust crack threshold (splits ONLY narrow fissure lines so dark slag plates stay dramatic!)
      const cellHash = hash(gx * 19 + this.seed, gz * 31 + 5, 83);
      const splitEdge = kind === 1 && ck > 0.12 && cellHash < ck * 0.42;
      const splitInner = kind === 0 && ck > 0.72 && cellHash < (ck - 0.72) * 0.25;

      let c: THREE.Color;
      let boost = 1.0;
      if (splitInner) {
        c = COPPER_PAL.base;
        boost = 1.02 + f * 0.12;
      } else if (splitEdge) {
        c = ck > 0.75 && drift < 2 ? COPPER_PAL.flow : COPPER_PAL.base;
        boost = 1.02 + f * 0.14;
      } else if (kind === 0) {
        c = COPPER_PAL.crustDark;
        boost = 1.0 + f * 0.15;
      } else if (kind === 1) {
        c = (f > 0.55 || ck > 0.65) ? COPPER_PAL.base : COPPER_PAL.crustEdge;
        boost = 1.0 + f * 0.18 + ck * 0.08;
      } else if (kind === 2) {
        // Wide deep dark burnt-orange molten bath (never washes out into flat yellow!)
        c = f > 0.55 ? COPPER_PAL.flow : COPPER_PAL.base;
        boost = 1.0 + f * 0.16;
      } else if (kind === 3) {
        // Orthogonal glowing flow vein: vivid orange with sparse golden core pulse (< 10% total area!)
        if (f > 0.45) {
          c = drift < 2 ? COPPER_PAL.core : COPPER_PAL.flow;
          boost = 1.04 + f * 0.14;
        } else if (drift === 0) {
          c = COPPER_PAL.core;
          boost = 1.02;
        } else if (drift <= 3) {
          c = COPPER_PAL.flow;
          boost = 1.0;
        } else {
          c = COPPER_PAL.base;
          boost = 1.02;
        }
      } else {
        // Fissure junction hotspot: incandescent gold core (strictly tiny total area!)
        c = f > 0.35 ? COPPER_PAL.flareCore : (drift < 2 ? COPPER_PAL.core : COPPER_PAL.flow);
        boost = f > 0.35 ? 1.15 : 1.04;
      }

      const r = c.r * boost;
      const g = c.g * boost;
      const b = c.b * boost;
      const base = i * 12;
      arr[base] = r; arr[base + 1] = g; arr[base + 2] = b;
      arr[base + 3] = r; arr[base + 4] = g; arr[base + 5] = b;
      arr[base + 6] = r; arr[base + 7] = g; arr[base + 8] = b;
      arr[base + 9] = r; arr[base + 10] = g; arr[base + 11] = b;
    }
    this.colors.needsUpdate = true;
  }

  update(time: number, dt: number) {
    if (this.flare > 0) this.flare = Math.max(0, this.flare - dt * 0.92);
    // Crisp stepped pixel-beat flow: shifts 1 grid cell every ~0.26s (~3.8 fps)
    const beat = Math.floor(time * 3.8);
    const flareStep = Math.round(this.flare * 10);
    const crackStep = Math.round(this.crack * 16);
    if (beat !== this.lastBeat || flareStep !== this.lastFlareStep || crackStep !== this.lastCrackStep) {
      this.lastBeat = beat;
      this.lastFlareStep = flareStep;
      this.lastCrackStep = crackStep;
      this.paint(beat, this.flare, this.crack);
    }
    const waveStep = Math.floor(time * 15);
    if (this.lastWaveStep === -1 || ((Math.abs(this.rise) > 0.01 || this.crack > 0.02) && waveStep !== this.lastWaveStep)) {
      this.lastWaveStep = waveStep;
      this.updateElevation(time);
    }

    this.bubbleIn -= dt;
    if (this.bubbleIn > 0) return;
    const rnd = () => hash(this.seed, ++this.sequence, 61);
    this.bubbleIn = 1.1 + rnd() * 0.9;
    const p = this.pits[Math.floor(rnd() * this.pits.length) % this.pits.length], w = p.x1 - p.x0, d = p.z1 - p.z0;
    const crust = crustOf(p);
    const margin = Math.min(crust + 0.35, Math.max(0.22, Math.min(w, d) * 0.34));
    const spanX = Math.max(0.05, w - 2 * margin), spanZ = Math.max(0.05, d - 2 * margin);
    const clearPad = Math.min(0.4, Math.min(w, d) * 0.14);
    for (let i = 0; i < 32; i++) {
      const x = p.x0 + margin + rnd() * spanX;
      const z = p.z0 + margin + rnd() * spanZ;
      if (this.canBubble && !this.canBubble(x, z)) continue;
      if (this.blocked.some(q => x > q.x0 - clearPad && x < q.x1 + clearPad && z > q.z0 - clearPad && z < q.z1 + clearPad)) continue;
      const at = new THREE.Vector3(x, COPPER_Y + 0.05, z);
      fxRing(at, 0xff9a18, 0.38, { life: 0.36, width: 0.2, fill: 0.05 });
      fxEmbers(at, 0xffb824, 5, { r: 0.12, up: 1.6, life: 0.55 });
      break;
    }
  }
}
