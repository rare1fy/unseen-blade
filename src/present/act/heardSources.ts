// 通用「听声源」地面声纹组件（供曲巷、暗区等场景复用）
// 视觉母题：贴地、横平竖直、硬边、冷白偏灰（0xdce6f2）、无泛光外溢、压在人物脚下；
// 预警态（warn）收起白环，直接复用 tele.ts 的标准红色矩形预警。
import * as THREE from 'three';
import { Tele } from './tele';
import { cue } from '../../audio/cues';

export type HeardSourceMode = 'off' | 'heard' | 'warn';
export type HeardPulseKind = 'breath' | 'step';

export interface HeardSource {
  /** Stable identifier for pooling / warn-tele tracking */
  id: string;
  /** World-space midpoint at the base of the barrier */
  x: number;
  z: number;
  /** Outward unit normal pointing into the open floor */
  dirX: number;
  dirZ: number;
  /** Half-length along the barrier (metres); full length = halfLen * 2 */
  halfLen: number;
  /** Number of hidden actors behind this source (1 center per actor) */
  count: number;
  /** Listener distance to this source (metres) */
  dist: number;
  /** Listening intensity 0..1 (0 = far/silent, 1 = close) */
  level: number;
  /** True once the listener has entered hearing range */
  discovered: boolean;
  /** 'off' = hidden, 'heard' = cool-white square ground rings, 'warn' = standard red Tele rect */
  mode: HeardSourceMode;
  /** Progress 0..1 during 'warn' mode */
  warnProgress?: number;
  /** Remaining seconds during 'warn' mode */
  warnLeft?: number;
  /** Optional floor Y height (default 0) */
  groundY?: number;
}

export interface HeardPulseSpec {
  kind: HeardPulseKind;
  /** Normalized cycle phase (0..1) where this pulse triggers */
  triggerAt: number;
  /** Maximum outward reach in metres */
  maxRadius: number;
  /** Pulse lifetime in seconds */
  life: number;
}

export interface HeardCadenceSample {
  active: boolean;
  kind: HeardPulseKind | null;
  progress: number;
  period: number;
  maxRadius: number;
  life: number;
  opacity: number;
  pulses: Array<{ kind: HeardPulseKind; progress: number; radius: number; opacity: number }>;
}

export const HEARD_RING_COLOR = 0xe4edf6;
export const HEARD_RING_EDGE_COLOR = 0x34404e;
export const HEARD_PERIOD_FAR = 2.4;
export const HEARD_PERIOD_NEAR = 0.9;
export const HEARD_ORIGIN_SPACING = 1.6;
export const HEARD_WARN_REACH = 2.0;
export const HEARD_POOL_SIZE = 18;
export const HEARD_MAX_ACTIVE_RINGS = 12;

export const HEARD_PULSE_SPECS: readonly HeardPulseSpec[] = [
  { kind: 'breath', triggerAt: 0.0, maxRadius: 1.6, life: 1.0 },
  { kind: 'step', triggerAt: 0.52, maxRadius: 0.7, life: 0.3 },
  { kind: 'step', triggerAt: 0.70, maxRadius: 0.7, life: 0.3 },
];

const ACTOR_PHASE_STEP = 0.37;

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

/** Cycle period (s): shrinks smoothly from 2.4 s (barely heard) to 0.9 s (close). */
export function cadencePeriod(level: number): number {
  const k = clamp01(level);
  return HEARD_PERIOD_FAR - (HEARD_PERIOD_FAR - HEARD_PERIOD_NEAR) * k;
}

/** Staggered phase offset [0, 1) per actor index so multiple centers never march in lockstep. */
export function actorPhaseOffset(actorIndex: number): number {
  const raw = (actorIndex * ACTOR_PHASE_STEP) % 1;
  return raw < 0 ? raw + 1 : raw;
}

/**
 * Pure rhythm sampler: given elapsed time (s), intensity level (0..1), and actorIndex (0, 1, 2...),
 * returns whether a ring should emit/show at this instant, which kind ('breath' | 'step'),
 * its progress (0..1), radius, and intensity-scaled opacity.
 */
export function sampleHeardCadence(
  time: number,
  level: number,
  actorIndex: number,
): HeardCadenceSample {
  const k = clamp01(level);
  const period = cadencePeriod(k);
  if (k <= 0.001) {
    return { active: false, kind: null, progress: 0, period, maxRadius: 0, life: 0, opacity: 0, pulses: [] };
  }

  const off = actorPhaseOffset(actorIndex);
  const cyc = time / period + off;
  const frac = ((cyc % 1) + 1) % 1;
  const baseAlpha = 0.62 + 0.36 * k;

  const pulses: Array<{ kind: HeardPulseKind; progress: number; radius: number; opacity: number }> = [];
  for (const spec of HEARD_PULSE_SPECS) {
    let du = frac - spec.triggerAt;
    if (du < 0) du += 1;
    const elapsed = du * period;
    if (elapsed >= 0 && elapsed < spec.life) {
      const progress = clamp01(elapsed / spec.life);
      // Fast crisp attack, steady high-contrast fade out so 4 m rings stay legible across their span
      const env = progress < 0.06 ? progress / 0.06 : Math.pow(1 - (progress - 0.06) / 0.94, 0.72);
      const startR = spec.kind === 'breath' ? 0.24 : 0.16;
      const radius = startR + (spec.maxRadius - startR) * (1 - Math.pow(1 - progress, 1.6));
      const kindBoost = spec.kind === 'step' ? 1.08 : 0.96;
      const opacity = Math.min(0.96, baseAlpha * kindBoost * env);
      if (opacity > 0.02) {
        pulses.push({ kind: spec.kind, progress, radius, opacity });
      }
    }
  }

  // Prefer newest/most crisp pulse as primary indicator ('step' over 'breath' when overlapping)
  pulses.sort((a, b) => (a.kind === b.kind ? a.progress - b.progress : a.kind === 'step' ? -1 : 1));
  const primary = pulses[0] ?? null;
  if (!primary) {
    return { active: false, kind: null, progress: 0, period, maxRadius: 0, life: 0, opacity: 0, pulses };
  }
  const spec = primary.kind === 'breath' ? HEARD_PULSE_SPECS[0] : HEARD_PULSE_SPECS[1];
  return {
    active: true,
    kind: primary.kind,
    progress: primary.progress,
    period,
    maxRadius: spec.maxRadius,
    life: spec.life,
    opacity: primary.opacity,
    pulses,
  };
}

/**
 * Pure helper: compute world-space ring origin coordinates along the barrier base,
 * one center per hidden actor, evenly spaced (~1.6 m, centered), nudged slightly into the open floor.
 */
export function heardRingOrigins(src: Pick<HeardSource, 'x' | 'z' | 'dirX' | 'dirZ' | 'halfLen' | 'count'>): Array<[number, number]> {
  const n = Math.max(0, Math.floor(src.count));
  if (n === 0) return [];
  // Tangent along the barrier (perpendicular to outward normal)
  const tx = -src.dirZ;
  const tz = src.dirX;
  const maxSpan = Math.max(0, src.halfLen * 2 - 0.8);
  const spacing = n > 1 ? Math.min(HEARD_ORIGIN_SPACING, maxSpan / (n - 1)) : 0;
  const nudge = 0.08;
  const out: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const off = (i - (n - 1) * 0.5) * spacing;
    out.push([
      src.x + tx * off + src.dirX * nudge,
      src.z + tz * off + src.dirZ * nudge,
    ]);
  }
  return out;
}

/**
 * Single shared hard-edged orthogonal U-shaped half-square ground ring geometry with vertex-colored
 * dark cool-slate hairline contrast border hugging a crisp cool-white core bar.
 * Sits flat on y = 0, spans x in [-1, 1], pushes strictly outward along +z in [0, 1].
 * Zero extra draw calls, zero curved arcs, zero bloom/halo fuzz, high readability at 4 m over bright loess!
 */
function createSquareWaveGeo(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const cCore = new THREE.Color(HEARD_RING_COLOR);
  const cEdge = new THREE.Color(HEARD_RING_EDGE_COLOR);

  const pushRect = (x0: number, z0: number, x1: number, z1: number, y: number, c: THREE.Color) => {
    const base = pos.length / 3;
    pos.push(
      x0, y, z0,
      x1, y, z0,
      x1, y, z1,
      x0, y, z1,
    );
    for (let k = 0; k < 4; k++) col.push(c.r, c.g, c.b);
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  };

  // Subtle hard-edged cool-slate backing border (slightly wider than core bar, 0.002 m underneath)
  const oB = 1.055;
  const iB = 0.705;
  pushRect(-oB, 0, -iB, oB, 0.0, cEdge);
  pushRect(iB, 0, oB, oB, 0.0, cEdge);
  pushRect(-iB, iB, iB, oB, 0.0, cEdge);

  // Crisp cool-white-gray orthogonal U-bracket core bar (0.002 m above border -> clean 1-draw-call contrast!)
  const o = 1.0;
  const i = 0.76;
  pushRect(-o, 0, -i, o, 0.002, cCore);
  pushRect(i, 0, o, o, 0.002, cCore);
  pushRect(-i, i, i, o, 0.002, cCore);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

interface SourceTrack {
  /** Continuous accumulated cycle count so varying level never causes phase jumps */
  cycle: number;
  lastLevel: number;
  lastPulseTag: Map<number, number>;
  tele: Tele | null;
}

/**
 * Pooled ground ring renderer + standard Tele warning bridge for generic HeardSources.
 * Budget: <= 12 active draw calls, <= 18 pooled meshes (<= 24 cap), 1 shared BufferGeometry.
 */
export class HeardSourceRenderer {
  readonly root = new THREE.Group();
  private readonly ringGeo: THREE.BufferGeometry;
  private readonly pool: THREE.Mesh[] = [];
  private readonly tracks = new Map<string, SourceTrack>();
  private readonly flashingTeles: Tele[] = [];
  private activeRings = 0;
  private audioCd = 0;
  private disposed = false;

  constructor(parent: THREE.Object3D, private readonly enableAudio = true) {
    this.root.name = 'heardSources';
    parent.add(this.root);
    this.ringGeo = createSquareWaveGeo();

    for (let i = 0; i < HEARD_POOL_SIZE; i++) {
      // Tone-mapped vertex-colored cool grey-white + dark slate contrast rim -> crisp hard edge, ZERO bloom halo!
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        vertexColors: true,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const m = new THREE.Mesh(this.ringGeo, mat);
      m.visible = false;
      m.renderOrder = 3;
      m.frustumCulled = false;
      this.root.add(m);
      this.pool.push(m);
    }
  }

  /** Number of currently visible ring meshes (for perf instrumentation). */
  get visibleRingCount(): number {
    return this.activeRings;
  }

  /** Approximate total extra draw calls (white rings + active warn Tele meshes). */
  get drawCallCount(): number {
    let teles = this.flashingTeles.length;
    for (const tr of this.tracks.values()) if (tr.tele) teles++;
    return this.activeRings + teles * 4;
  }

  /** Trigger a brief white flash on a source's warning Tele (called when a warn culminates in burst). */
  flashWarn(sourceId: string) {
    const tr = this.tracks.get(sourceId);
    if (!tr?.tele) return;
    tr.tele.flash();
    this.flashingTeles.push(tr.tele);
    tr.tele = null;
  }

  /** Cancel a source's warning Tele immediately without flash (e.g. preemptively broken). */
  cancelWarn(sourceId: string) {
    const tr = this.tracks.get(sourceId);
    if (!tr?.tele) return;
    tr.tele.dispose();
    tr.tele = null;
  }

  update(dt: number, sources: readonly HeardSource[]) {
    if (this.disposed) return;
    const step = Math.max(0, dt);
    if (this.audioCd > 0) this.audioCd = Math.max(0, this.audioCd - step);

    // Tick any flashing/fading warning Teles
    for (let i = this.flashingTeles.length - 1; i >= 0; i--) {
      const tl = this.flashingTeles[i];
      tl.update(step);
      if (tl.done) this.flashingTeles.splice(i, 1);
    }

    // Hide all pooled ring meshes before allocating for this frame
    for (const m of this.pool) m.visible = false;
    let poolCursor = 0;

    const seenIds = new Set<string>();
    const activeSources = sources
      .slice()
      .sort((a, b) => b.level - a.level);

    for (const src of activeSources) {
      seenIds.add(src.id);
      let tr = this.tracks.get(src.id);
      if (!tr) {
        tr = { cycle: 0, lastLevel: src.level, lastPulseTag: new Map(), tele: null };
        this.tracks.set(src.id, tr);
      }

      if (src.mode === 'warn') {
        // Warn mode: hide white rings completely, show standard red Tele rectangle
        if (!tr.tele) {
          tr.tele = new Tele({ k: 'rect', len: HEARD_WARN_REACH, w: src.halfLen * 2 });
        }
        const yaw = Math.atan2(src.dirX, src.dirZ);
        tr.tele.g.position.y = (src.groundY ?? 0) + 0.05;
        tr.tele.set(src.x, src.z, yaw, src.warnProgress ?? 0.5, src.warnLeft);
        tr.tele.update(step);
        continue;
      }

      // Not in warn mode: dispose any lingering non-flashed warning Tele
      if (tr.tele) {
        tr.tele.dispose();
        tr.tele = null;
      }

      if (src.mode !== 'heard' || src.level <= 0.001 || src.count <= 0) {
        continue;
      }

      // Advance continuous cycle phase cleanly even as intensity level changes smoothly
      const period = cadencePeriod(src.level);
      tr.cycle += step / period;
      tr.lastLevel = src.level;
      const synthTime = tr.cycle * period;

      const origins = heardRingOrigins(src);
      const yaw = Math.atan2(src.dirX, src.dirZ);
      const gy = (src.groundY ?? 0) + 0.045;

      for (let ai = 0; ai < origins.length; ai++) {
        const sample = sampleHeardCadence(synthTime, src.level, ai);
        const [ox, oz] = origins[ai];

        // Subtle audio cue on fresh pulse onset (strictly throttled & scaled by intensity)
        if (this.enableAudio && sample.active && sample.progress < 0.14 && this.audioCd <= 0) {
          const cycleInt = Math.floor(tr.cycle + actorPhaseOffset(ai));
          const pulseId = cycleInt * 4 + (sample.kind === 'breath' ? 0 : sample.progress < 0.5 ? 1 : 2);
          if (tr.lastPulseTag.get(ai) !== pulseId) {
            tr.lastPulseTag.set(ai, pulseId);
            const vol = Math.min(0.65, (0.14 + 0.5 * src.level));
            cue(sample.kind === 'breath' ? 'heardBreath' : 'heardStep', vol);
            this.audioCd = 0.28;
          }
        }

        for (const p of sample.pulses) {
          if (poolCursor >= HEARD_MAX_ACTIVE_RINGS || poolCursor >= this.pool.length) break;
          const m = this.pool[poolCursor++];
          m.visible = true;
          m.position.set(ox, gy, oz);
          m.rotation.y = yaw;
          // Crisp orthogonal square wave pushing outward into the corridor
          const rx = p.radius * 0.62;
          const rz = p.radius;
          m.scale.set(rx, 1, rz);
          (m.material as THREE.MeshBasicMaterial).opacity = p.opacity;
        }
      }
    }

    // Clean up tracks for removed sources
    for (const [id, tr] of this.tracks) {
      if (!seenIds.has(id)) {
        if (tr.tele) { tr.tele.dispose(); tr.tele = null; }
        this.tracks.delete(id);
      }
    }

    this.activeRings = poolCursor;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const tr of this.tracks.values()) {
      if (tr.tele) { tr.tele.dispose(); tr.tele = null; }
    }
    this.tracks.clear();
    for (const tl of this.flashingTeles) tl.dispose();
    this.flashingTeles.length = 0;
    for (const m of this.pool) {
      (m.material as THREE.Material).dispose();
    }
    this.pool.length = 0;
    this.ringGeo.dispose();
    this.root.parent?.remove(this.root);
    this.activeRings = 0;
  }
}
