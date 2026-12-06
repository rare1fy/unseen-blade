import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import {
  HEARD_PERIOD_FAR,
  HEARD_PERIOD_NEAR,
  HEARD_ORIGIN_SPACING,
  HEARD_POOL_SIZE,
  HEARD_MAX_ACTIVE_RINGS,
  cadencePeriod,
  actorPhaseOffset,
  sampleHeardCadence,
  heardRingOrigins,
  HeardSourceRenderer,
  type HeardSource,
} from '../src/present/act/heardSources';

vi.mock('../src/audio/cues', () => ({ cue: vi.fn() }));

describe('heardSources (generic ground sound-ring cadence & pooled renderer)', () => {
  it('shrinks cadence period smoothly from 2.4 s (far) to 0.9 s (near)', () => {
    expect(cadencePeriod(0)).toBeCloseTo(HEARD_PERIOD_FAR, 5);
    expect(cadencePeriod(1)).toBeCloseTo(HEARD_PERIOD_NEAR, 5);
    expect(cadencePeriod(0.5)).toBeCloseTo(1.65, 5);
    expect(cadencePeriod(-1)).toBeCloseTo(HEARD_PERIOD_FAR, 5);
    expect(cadencePeriod(2)).toBeCloseTo(HEARD_PERIOD_NEAR, 5);
  });

  it('emits 1 slow breath (1.6 m, 1.0 s) + 2 short steps (0.7 m, 0.3 s) per cycle, staggered across actors', () => {
    const level = 0.5;
    const period = cadencePeriod(level);

    // Actor 0 at t = 0.25 -> inside breath pulse
    const b = sampleHeardCadence(0.25, level, 0);
    expect(b.active).toBe(true);
    expect(b.kind).toBe('breath');
    expect(b.maxRadius).toBeCloseTo(1.6, 5);
    expect(b.life).toBeCloseTo(1.0, 5);

    // Actor 0 at t = 0.55 * period -> inside first step pulse
    const s1 = sampleHeardCadence(period * 0.55, level, 0);
    expect(s1.active).toBe(true);
    expect(s1.kind).toBe('step');
    expect(s1.maxRadius).toBeCloseTo(0.7, 5);
    expect(s1.life).toBeCloseTo(0.3, 5);

    // Actor 0 at t = 0.73 * period -> inside second step pulse
    const s2 = sampleHeardCadence(period * 0.73, level, 0);
    expect(s2.active).toBe(true);
    expect(s2.kind).toBe('step');

    // Stronger intensity produces higher opacity at the same phase
    const weak = sampleHeardCadence(0.3 * cadencePeriod(0.2), 0.2, 0);
    const strong = sampleHeardCadence(0.3 * cadencePeriod(0.9), 0.9, 0);
    expect(strong.opacity).toBeGreaterThan(weak.opacity);

    // Staggered phase offsets: actors 0, 1, 2 are never synchronized
    const p0 = actorPhaseOffset(0);
    const p1 = actorPhaseOffset(1);
    const p2 = actorPhaseOffset(2);
    expect(Math.abs(p1 - p0)).toBeGreaterThan(0.2);
    expect(Math.abs(p2 - p1)).toBeGreaterThan(0.2);
    expect(Math.abs(p2 - p0)).toBeGreaterThan(0.2);
  });

  it('lays out 1 center per hidden actor along the wall base spaced by ~1.6 m', () => {
    const o1 = heardRingOrigins({ x: 0, z: 0, dirX: 0, dirZ: 1, halfLen: 2.94, count: 1 });
    expect(o1).toHaveLength(1);
    expect(o1[0][0]).toBeCloseTo(0, 4);

    const o2 = heardRingOrigins({ x: 0, z: 0, dirX: 0, dirZ: 1, halfLen: 2.94, count: 2 });
    expect(o2).toHaveLength(2);
    expect(Math.hypot(o2[1][0] - o2[0][0], o2[1][1] - o2[0][1])).toBeCloseTo(HEARD_ORIGIN_SPACING, 4);

    const o3 = heardRingOrigins({ x: 10, z: 5, dirX: -1, dirZ: 0, halfLen: 2.94, count: 3 });
    expect(o3).toHaveLength(3);
    expect(Math.hypot(o3[1][0] - o3[0][0], o3[1][1] - o3[0][1])).toBeCloseTo(HEARD_ORIGIN_SPACING, 4);
    expect(Math.hypot(o3[2][0] - o3[1][0], o3[2][1] - o3[1][1])).toBeCloseTo(HEARD_ORIGIN_SPACING, 4);
    // Nudged strictly into the open corridor (-x direction)
    for (const [ox] of o3) expect(ox).toBeLessThan(10);
  });

  it('stays strictly within pool/draw-call budgets and switches cleanly between heard, warn, and off', () => {
    const parent = new THREE.Group();
    const renderer = new HeardSourceRenderer(parent, false);
    expect(HEARD_POOL_SIZE).toBeLessThanOrEqual(24);
    expect(HEARD_MAX_ACTIVE_RINGS).toBeLessThanOrEqual(12);

    const sources: HeardSource[] = [
      { id: 's0', x: 10, z: 6, dirX: -1, dirZ: 0, halfLen: 2.94, count: 3, dist: 1.5, level: 0.75, discovered: true, mode: 'heard' },
      { id: 's1', x: 0, z: -2, dirX: 0, dirZ: 1, halfLen: 2.94, count: 3, dist: 2.0, level: 0.66, discovered: true, mode: 'heard' },
    ];
    renderer.update(0.2, sources);
    expect(renderer.visibleRingCount).toBeGreaterThan(0);
    expect(renderer.visibleRingCount).toBeLessThanOrEqual(HEARD_MAX_ACTIVE_RINGS);
    expect(renderer.drawCallCount).toBeLessThanOrEqual(12);

    // Switch s0 to 'warn' -> white rings disappear for s0, Tele takes over
    sources[0].mode = 'warn';
    sources[0].warnProgress = 0.5;
    sources[0].warnLeft = 0.35;
    sources[1].mode = 'off';
    renderer.update(0.1, sources);
    expect(renderer.visibleRingCount).toBe(0);
    expect(renderer.drawCallCount).toBe(4); // 1 standard Tele

    // Dispose cleans everything up cleanly
    renderer.dispose();
    expect(parent.children).toHaveLength(0);
  });
});
