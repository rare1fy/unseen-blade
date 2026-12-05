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
  // Deep ember crucible bed + cooled dark-crimson slag rim + heated firebrick pit wall + stone coping lip
  layer(p.x0, p.z0, p.x1, p.z1, -11, -11, 0x8c2414);
  band(0, crust, -10, -9, 0x34211d);
  band(Math.max(0, crust - 0.14), 0.14, -10, -10, 0x6e2414);
  band(0, wallW, -9, -2, 0x9a4224);
  band(0, wallW, -2, -1, LY.stoneD);

  // Irregular stepped dark-slag plates (strictly inside pit crust, axis-aligned notched silhouettes)
  for (const [i, q] of rafts(p).entries()) {
    const rw = q.x1 - q.x0, rd = q.z1 - q.z0;
    const baseC = i % 2 ? 0x482a1e : 0x34221e;
    const capC = i % 2 ? 0x3b2620 : 0x503022;
    // Lower ember-rimmed submerged foot + main stepped plate body
    layer(q.x0, q.z0, q.x1, q.z1, -10, -10, 0x722414);
    layer(q.x0 + 0.07, q.z0 + 0.07, q.x1 - 0.07, q.z1 - 0.07, -9, -8, baseC);
    // Asymmetric stepped second crust ridge (irregular natural slag plate without diagonals)
    const ox0 = q.x0 + (i % 2 ? 0.14 : 0.28), ox1 = q.x1 - (i % 2 ? 0.28 : 0.14);
    const oz0 = q.z0 + (i % 3 === 0 ? 0.14 : 0.21), oz1 = q.z1 - (i % 3 === 0 ? 0.28 : 0.14);
    if (ox1 - ox0 >= 0.28 && oz1 - oz0 >= 0.28) {
      layer(ox0, oz0, ox1, oz1, -7, -7, capC);
    }
    if (rw >= 1.8 && rd >= 1.5) {
      layer(q.x0 + rw * 0.25, q.z0 + rd * 0.25, q.x1 - rw * 0.35, q.z1 - rd * 0.3, -6, -6, 0x2c1e1b);
    }
  }

  // Fire-coloured bounce on adjacent flagstones & facing walls (whole-band distance tint, zero per-cell speckle)
  const warm = (x: number, y: number, z: number, strength: number) => {
    const cell = c.w.get(x, y, z);
    if (!cell || cell.g) return;
    const col = cell.c;
    const red = Math.min(255, (col >>> 16) + Math.round(52 * strength));
    const green = Math.min(255, ((col >>> 8) & 255) + Math.round(12 * strength));
    cell.c = (red << 16) | (green << 8) | Math.round((col & 255) * (1 - 0.22 * strength));
  };
  for (let x = M(p.x0 - 2); x < M(p.x1 + 2); x++) for (let z = M(p.z0 - 2); z < M(p.z1 + 2); z++) {
    const px = (x + 0.5) * CELL, pz = (z + 0.5) * CELL;
    const distance = Math.max(p.x0 - px, px - p.x1, p.z0 - pz, pz - p.z1);
    if (distance > 0) warm(x, -1, z, distance < 0.8 ? 0.9 : 0.4);
  }
  for (const x of [M(room.x0) - 1, M(room.x1)]) {
    for (let z = M(p.z0); z < M(p.z1); z++) for (let y = 0; y < 16; y++)
      warm(x, y, z, y < 7 ? 0.7 : 0.35);
  }

  // Strictly bounded molten pit point lights (<= 3 per room even when a map has multiple lava canals)
  const dx = p.x1 - p.x0, dz = p.z1 - p.z0;
  const used = PIT_LIGHTS.get(c.w) ?? 0;
  if (dx >= 9 && dz >= 5) {
    if (used < MAX_PIT_LIGHTS) {
      c.light([p.x0 + dx * 0.24, 0.48, p.z1 - 0.5], 0xff7426, 6.2, 11);
      PIT_LIGHTS.set(c.w, used + 1);
    }
    if (used + 1 < MAX_PIT_LIGHTS) {
      c.light([p.x0 + dx * 0.76, 0.48, p.z0 + 0.5], 0xff8632, 6.2, 11);
      PIT_LIGHTS.set(c.w, used + 2);
    }
  } else if (used < MAX_PIT_LIGHTS) {
    c.light([(p.x0 + p.x1) * 0.5, 0.46, (p.z0 + p.z1) * 0.5], 0xff7828, 4.8, 9);
    PIT_LIGHTS.set(c.w, used + 1);
  }
  c.ambient({ kind: 'embers', area: p, y: [COPPER_Y + 0.1, -0.15], rate: dx * dz > 40 ? 4 : 2.2, color: 0xffa33a });
}

// Cohesive stepped-voxel multi-band magma palette: deep ember crimson edge -> ember flow -> molten orange -> hot golden core
const MAGMA_BANDS: ReadonlyArray<readonly [number, number, number]> = [
  [0x5e1b11, 0.06, 0.24], // cooled crimson slag crust edge
  [0xa42c15, 0.11, 0.48], // deep ember crimson bath
  [0xdf581c, 0.16, 0.72], // rich molten copper-orange flow
  [0xf6982e, 0.22, 0.88], // bright molten amber veins
  [0xffbe4a, 0.24, 1.01], // pulsing incandescent golden core
];

/** Organic stepped-voxel multi-band molten copper surface with out-of-phase convection glow & bubbling bursts. */
export class LiquidCopper {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly colors: THREE.Float32BufferAttribute;
  private readonly tileCount: number;
  private readonly baseR: Float32Array;
  private readonly baseG: Float32Array;
  private readonly baseB: Float32Array;
  private readonly amp: Float32Array;
  private readonly phase: Float32Array;
  private readonly blocked: Rect[];
  private bubbleIn = 1.4;
  private sequence = 0;
  private readonly pits: Rect[];
  private readonly canBubble?: (x: number, z: number) => boolean;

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

    const tilePlans: Array<{ p: Rect; sx0: number; sz0: number; stepX: number; stepZ: number; nx: number; nz: number; crust: number; wallW: number }> = [];
    let total = 0;
    for (const q of this.pits) {
      const crust = crustOf(q), wallW = wallWOf(q);
      const sx0 = q.x0 + (allPeers.length > 1 ? 0.02 : wallW * 0.5);
      const sx1 = q.x1 - (allPeers.length > 1 ? 0.02 : wallW * 0.5);
      const sz0 = q.z0 + (allPeers.length > 1 ? 0.02 : wallW * 0.5);
      const sz1 = q.z1 - (allPeers.length > 1 ? 0.02 : wallW * 0.5);
      const sw = Math.max(0.4, sx1 - sx0), sd = Math.max(0.4, sz1 - sz0);
      // Axis-aligned stepped-voxel tile grid (~0.49m = 7 voxels per tile, crisp & lightweight on WebGL1)
      const nx = Math.max(2, Math.min(48, Math.round(sw / 0.49)));
      const nz = Math.max(2, Math.min(32, Math.round(sd / 0.49)));
      tilePlans.push({ p: q, sx0, sz0, stepX: sw / nx, stepZ: sd / nz, nx, nz, crust, wallW });
      total += nx * nz;
    }

    this.tileCount = total;
    this.baseR = new Float32Array(total);
    this.baseG = new Float32Array(total);
    this.baseB = new Float32Array(total);
    this.amp = new Float32Array(total);
    this.phase = new Float32Array(total);

    const xyz = new Float32Array(total * 4 * 3);
    const rgb = new Float32Array(total * 4 * 3);
    const indices = total * 4 > 65535 ? new Uint32Array(total * 6) : new Uint16Array(total * 6);
    const tmpCol = new THREE.Color();
    const sOffA = (seed % 97) * 0.17, sOffB = ((seed * 7) % 89) * 0.21;
    const inAnyPeer = (x: number, z: number, self: Rect) =>
      allPeers.some(o => o !== self && x > o.x0 - 0.08 && x < o.x1 + 0.08 && z > o.z0 - 0.08 && z < o.z1 + 0.08);

    let ti = 0;
    for (const plan of tilePlans) {
      const { p, sx0, sz0, stepX, stepZ, nx, nz, crust, wallW } = plan;
      for (let j = 0; j < nz; j++) {
        const z0 = sz0 + j * stepZ, z1 = z0 + stepZ, tz = (z0 + z1) * 0.5;
        for (let i = 0; i < nx; i++) {
          const x0 = sx0 + i * stepX, x1 = x0 + stepX, tx = (x0 + x1) * 0.5;

          // Distance to outer pit rim (ignore edges that adjoin another molten pit so expanded Phase-2 basin flows seamlessly)
          const dW = inAnyPeer(p.x0 - 0.25, tz, p) ? 9 : tx - p.x0;
          const dE = inAnyPeer(p.x1 + 0.25, tz, p) ? 9 : p.x1 - tx;
          const dN = inAnyPeer(tx, p.z0 - 0.25, p) ? 9 : tz - p.z0;
          const dS = inAnyPeer(tx, p.z1 + 0.25, p) ? 9 : p.z1 - tz;
          const edgeD = Math.min(dW, dE, dN, dS);
          const coolSpan = Math.max(0.42, crust * 1.15);
          const edgeFactor = Math.max(0, Math.min(1, (edgeD - wallW * 0.6) / coolSpan));

          // Distance to nearest floating slag plate -> hot molten fissure upwelling around dark plates
          let minRaftD = 99;
          for (let r = 0; r < plates.length; r++) {
            const q = plates[r];
            const dxr = Math.max(q.x0 - tx, 0, tx - q.x1);
            const dzr = Math.max(q.z0 - tz, 0, tz - q.z1);
            const dr = Math.hypot(dxr, dzr);
            if (dr < minRaftD) minRaftD = dr;
          }
          const raftGlow = minRaftD > 0.02 && minRaftD < 0.72 ? (1 - minRaftD / 0.72) * 0.34 : 0;

          // Smooth domain-warped meandering magma rivers & hot convection pools (strictly quantized to stepped grid, zero speckle!)
          const wu = tx * 0.46 + Math.sin(tz * 0.44 + sOffA) * 1.25;
          const wv = tz * 0.50 + Math.cos(tx * 0.40 + sOffB) * 1.25;
          const riverA = Math.pow(Math.max(0, 1 - Math.abs(Math.sin(wu * 0.85 + wv * 0.52))), 2.4);
          const riverB = Math.pow(Math.max(0, 1 - Math.abs(Math.sin(wu * 0.48 - wv * 0.92 + 1.2))), 2.6);
          const pool = 0.5 + 0.5 * Math.sin(wu * 0.38 - wv * 0.56 + sOffA);
          const rawHeat = edgeFactor * (0.28 + 0.30 * pool + 0.42 * Math.max(riverA, riverB * 0.85)) + raftGlow * Math.max(0.35, edgeFactor);
          const heat = Math.max(0, Math.min(1, rawHeat));

          let bandHex = MAGMA_BANDS[0][0], bandAmp = MAGMA_BANDS[0][1];
          for (let b = 0; b < MAGMA_BANDS.length; b++) {
            if (heat < MAGMA_BANDS[b][2]) {
              bandHex = MAGMA_BANDS[b][0];
              bandAmp = MAGMA_BANDS[b][1];
              break;
            }
          }
          tmpCol.setHex(bandHex);
          this.baseR[ti] = tmpCol.r;
          this.baseG[ti] = tmpCol.g;
          this.baseB[ti] = tmpCol.b;
          this.amp[ti] = bandAmp;
          // Out-of-phase convection wave across the bath
          this.phase[ti] = tx * 0.58 + tz * 0.46 + Math.sin(tx * 0.28 - tz * 0.32 + sOffB) * 1.35;

          const vBase = ti * 4;
          const pOff = vBase * 3;
          xyz[pOff] = x0; xyz[pOff + 1] = COPPER_Y; xyz[pOff + 2] = z0;
          xyz[pOff + 3] = x0; xyz[pOff + 4] = COPPER_Y; xyz[pOff + 5] = z1;
          xyz[pOff + 6] = x1; xyz[pOff + 7] = COPPER_Y; xyz[pOff + 8] = z1;
          xyz[pOff + 9] = x1; xyz[pOff + 10] = COPPER_Y; xyz[pOff + 11] = z0;

          for (let k = 0; k < 4; k++) {
            const cOff = (vBase + k) * 3;
            rgb[cOff] = tmpCol.r; rgb[cOff + 1] = tmpCol.g; rgb[cOff + 2] = tmpCol.b;
          }
          const iOff = ti * 6;
          indices[iOff] = vBase; indices[iOff + 1] = vBase + 1; indices[iOff + 2] = vBase + 2;
          indices[iOff + 3] = vBase; indices[iOff + 4] = vBase + 2; indices[iOff + 5] = vBase + 3;
          ti++;
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
    this.colors = new THREE.Float32BufferAttribute(rgb, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('color', this.colors);
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    this.mesh.name = opts.name ?? 'moltenSurface';
  }

  update(time: number, dt: number) {
    const omega = time * 2 * Math.PI / 2.5;
    const arr = this.colors.array as Float32Array;
    for (let i = 0; i < this.tileCount; i++) {
      const wave = Math.sin(omega + this.phase[i]);
      const k = 0.88 + this.amp[i] * wave;
      // Slight hot golden shift at peak pulse so veins visibly breathe from deep orange to incandescent gold
      const r = Math.min(1, this.baseR[i] * k);
      const g = Math.min(1, this.baseG[i] * (k + Math.max(0, wave) * this.amp[i] * 0.35));
      const b = Math.min(1, this.baseB[i] * k);
      const base = i * 12;
      arr[base] = r; arr[base + 1] = g; arr[base + 2] = b;
      arr[base + 3] = r; arr[base + 4] = g; arr[base + 5] = b;
      arr[base + 6] = r; arr[base + 7] = g; arr[base + 8] = b;
      arr[base + 9] = r; arr[base + 10] = g; arr[base + 11] = b;
    }
    this.colors.needsUpdate = true;

    this.bubbleIn -= dt;
    if (this.bubbleIn > 0) return;
    const rnd = () => hash(this.seed, ++this.sequence, 61);
    this.bubbleIn = 1 + rnd();
    const p = this.pits[Math.floor(rnd() * this.pits.length) % this.pits.length], w = p.x1 - p.x0, d = p.z1 - p.z0;
    const crust = crustOf(p);
    const margin = Math.min(crust + 0.45, Math.max(0.22, Math.min(w, d) * 0.36));
    const spanX = Math.max(0.05, w - 2 * margin), spanZ = Math.max(0.05, d - 2 * margin);
    const clearPad = Math.min(0.4, Math.min(w, d) * 0.14);
    for (let i = 0; i < 32; i++) {
      const x = p.x0 + margin + rnd() * spanX;
      const z = p.z0 + margin + rnd() * spanZ;
      if (this.canBubble && !this.canBubble(x, z)) continue;
      if (this.blocked.some(q => x > q.x0 - clearPad && x < q.x1 + clearPad && z > q.z0 - clearPad && z < q.z1 + clearPad)) continue;
      const at = new THREE.Vector3(x, COPPER_Y + 0.05, z);
      fxRing(at, 0xffac42, 0.38, { life: 0.36, width: 0.2, fill: 0.05 });
      fxEmbers(at, 0xffbd50, 5, { r: 0.12, up: 1.6, life: 0.55 });
      break;
    }
  }
}
