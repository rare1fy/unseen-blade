// Pure natural-water wave math, presets, and ripple pool logic (zero Three.js or DOM dependencies).
// Shared between the GPU shader (look/waterNatural.ts), splash/drift gameplay FX (act/waterFx.ts), and unit tests.
import { NATURAL_WATER_Y } from '../asm/riverBankLogic';

export type NaturalWaterPreset = 'calm' | 'swift' | 'windy';

export interface NaturalWaveTrain {
  /** Normalized propagation direction in XZ. */
  dx: number;
  dz: number;
  /** Wavelength (m). */
  wavelength: number;
  /** Phase speed (m/s). */
  speed: number;
  /** Relative amplitude weight (all 5 sum to 1.0). */
  ampWeight: number;
}

export interface NaturalWaterPresetDef {
  id: NaturalWaterPreset;
  cn: string;
  /** Sum of peak half-amplitudes across all 5 wave trains in mid-river (m). Peak-to-trough = 2 * halfAmp. */
  halfAmp: number;
  /** Multiplier on river base flow speed (m/s). */
  flowScale: number;
  /** Wave-crest sun/moon sparkle intensity multiplier. */
  glintStr: number;
  /** Bank/wake/fleck foam visibility multiplier. */
  foamStr: number;
  /** Mid-river crest whitecap intensity. */
  whitecapStr: number;
  /** Micro-ripple normal perturbation strength. */
  detailStr: number;
}

/** 5 multi-directional traveling wave trains (mainly downstream +X with oblique cross-chop).
 *  High uses all 5, Mid uses first 3, Low uses first 2. Sum of ampWeight = 1.00. */
export const NATURAL_WAVES: readonly NaturalWaveTrain[] = [
  { dx: 0.955, dz: 0.296, wavelength: 3.60, speed: 1.62, ampWeight: 0.34 },
  { dx: 0.912, dz: -0.410, wavelength: 2.45, speed: 1.42, ampWeight: 0.27 },
  { dx: 0.760, dz: 0.650, wavelength: 1.62, speed: 1.24, ampWeight: 0.17 },
  { dx: 0.680, dz: -0.733, wavelength: 1.12, speed: 1.08, ampWeight: 0.13 },
  { dx: 0.970, dz: 0.243, wavelength: 0.76, speed: 1.85, ampWeight: 0.09 },
];

export const NATURAL_PRESETS: Record<NaturalWaterPreset, NaturalWaterPresetDef> = {
  calm: {
    id: 'calm',
    cn: '静深',
    halfAmp: 0.038, // ~7.6 cm peak-to-trough: deep, slow, mirror-quiet river
    flowScale: 0.62,
    glintStr: 0.72,
    foamStr: 0.34,
    whitecapStr: 0.0,
    detailStr: 0.50,
  },
  swift: {
    id: 'swift',
    cn: '急流',
    halfAmp: 0.050, // ~10.0 cm peak-to-trough (default: brisk, deep, clearly flowing river)
    flowScale: 1.05,
    glintStr: 1.15,
    foamStr: 0.84,
    whitecapStr: 0.24,
    detailStr: 0.96,
  },
  windy: {
    id: 'windy',
    cn: '风浪',
    halfAmp: 0.068, // ~13.6 cm peak-to-trough: steep wind-chopped swells & crest whitecaps
    flowScale: 1.32,
    glintStr: 1.48,
    foamStr: 1.28,
    whitecapStr: 1.15,
    detailStr: 1.42,
  },
};

export const DEFAULT_NATURAL_PRESET: NaturalWaterPreset = 'swift';
export const NATURAL_PRESET_LIST: readonly NaturalWaterPreset[] = ['calm', 'swift', 'windy'];

/** Resolve English or Chinese preset names cleanly (returns null if unknown). */
export function resolveNaturalPreset(name: string | null | undefined): NaturalWaterPreset | null {
  if (!name) return null;
  const s = name.trim().toLowerCase();
  if (s === 'calm' || s === '静深') return 'calm';
  if (s === 'swift' || s === '急流') return 'swift';
  if (s === 'windy' || s === '风浪') return 'windy';
  return null;
}

/** Max vertical ripple displacement contributed by the ripple pool (m). */
export const MAX_RIPPLE_AMP = 0.022;

/** Smoothstep helper matching GLSL. */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Near-bank wave amplitude damping (reduces near shore, NEVER drops to zero so water laps on bank steps). */
export function bankWaveDamp(shoreDist: number): number {
  return 0.44 + 0.56 * smoothstep(0.0, 1.35, Math.max(0, shoreDist));
}

/**
 * Evaluate exact vertical wave displacement (m) relative to base waterY at world (x, z, t).
 * Matches the GLSL vertex shader in look/waterNatural.ts term-for-term.
 */
export function naturalWaveHeight(
  x: number,
  z: number,
  t: number,
  preset: NaturalWaterPreset = DEFAULT_NATURAL_PRESET,
  shoreDist = 2.0,
  tier: 'high' | 'mid' | 'low' = 'high',
): number {
  const p = NATURAL_PRESETS[preset];
  const damp = bankWaveDamp(shoreDist);
  const count = tier === 'high' ? 5 : tier === 'mid' ? 3 : 2;
  // Normalize weight sum for lower tiers so low/mid still keep strong visible wave height!
  const weightNorm = tier === 'high' ? 1.0 : tier === 'mid' ? 1.0 / 0.78 : 1.0 / 0.61;
  let h = 0;
  for (let i = 0; i < count; i++) {
    const w = NATURAL_WAVES[i];
    const k = (Math.PI * 2) / w.wavelength;
    const phase = (x * w.dx + z * w.dz) * k - t * w.speed * p.flowScale * k;
    h += Math.sin(phase) * w.ampWeight * weightNorm;
  }
  return h * p.halfAmp * damp;
}

/** Strict analytical upper bound on world surface Y (m) for a given preset (including ripple headroom). */
export function naturalWaveMaxWorldY(
  preset: NaturalWaterPreset = DEFAULT_NATURAL_PRESET,
  baseWaterY = NATURAL_WATER_Y,
  includeRipples = true,
): number {
  const p = NATURAL_PRESETS[preset];
  return baseWaterY + p.halfAmp + (includeRipples ? MAX_RIPPLE_AMP : 0);
}

// ================================================================== Ripple Pool (pure logic, unit-tested)
export interface WaterRippleEntry {
  x: number;
  z: number;
  startTime: number;
  strength: number;
  duration: number;
}

export const RIPPLE_POOL_CAP = 16;

/**
 * Fixed-capacity ring-ripple pool for water splashes, drifting foes, and falling projectiles.
 * When full, evicts the slot with the lowest remaining energy (remainingLifeFrac * strength; oldest breaks ties).
 */
export class WaterRipplePool {
  readonly capacity: number;
  private items: WaterRippleEntry[] = [];

  constructor(capacity = RIPPLE_POOL_CAP) {
    this.capacity = Math.max(1, capacity);
  }

  get count(): number {
    return this.items.length;
  }

  clear() {
    this.items.length = 0;
  }

  /** Remove all ripples whose age >= duration (or startTime > now due to virtual-clock reset). */
  prune(now: number) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const r = this.items[i];
      const age = now - r.startTime;
      if (age < -0.05 || age >= r.duration) {
        this.items.splice(i, 1);
      }
    }
  }

  /** Add a ripple at world (x, z). Evicts weakest/oldest active ripple if pool is full. */
  add(x: number, z: number, strength: number, now: number, duration?: number): WaterRippleEntry {
    this.prune(now);
    const s = Math.max(0.1, Math.min(2.0, strength));
    const dur = duration ?? (2.1 + Math.min(0.8, s * 0.6)); // 2.2..2.9 s
    const entry: WaterRippleEntry = { x, z, startTime: now, strength: s, duration: dur };
    if (this.items.length >= this.capacity) {
      let evictIdx = 0;
      let minScore = Infinity;
      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        const rem = Math.max(0, 1 - (now - it.startTime) / it.duration);
        const score = rem * it.strength;
        if (score < minScore - 1e-6 || (Math.abs(score - minScore) <= 1e-6 && it.startTime < this.items[evictIdx].startTime)) {
          minScore = score;
          evictIdx = i;
        }
      }
      this.items[evictIdx] = entry;
    } else {
      this.items.push(entry);
    }
    return entry;
  }

  /** Snapshot active ripples (pruned against `now`), sorted newest/strongest first so lower tiers keep the most visible ones. */
  active(now: number): WaterRippleEntry[] {
    this.prune(now);
    return this.items.slice().sort((a, b) => b.startTime - a.startTime);
  }
}
