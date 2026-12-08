import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';
import { CINE_LENS, CINE_DEFAULTS, POST_DOF_EMISSIVES, registerPostDofLayer, unregisterPostDofLayer } from '../src/present/look/cineLens';
import { CineShotPlayer, sampleCineSpline, evalCineLensTimeline, type CineShotKnot, type CineShotImpulse } from '../src/present/act/cineShot';

describe('CineLens & CineShot', () => {
  beforeEach(() => {
    CINE_LENS.debugSet(null);
  });

  it('defaults to completely off with zero active effects', () => {
    expect(CINE_LENS.cfg.enabled).toBe(false);
    expect(CINE_LENS.isActive()).toBe(false);
    expect(CINE_LENS.cfg.aperture).toBe(0);
    expect(CINE_LENS.cfg.exposure).toBe(1.0);
    expect(CINE_LENS.cfg.letterbox).toBe(0);
  });

  it('supports __dh.cine debug override, forceOff(false), and reset(null)', () => {
    CINE_LENS.debugSet({ aperture: 0.8, halation: 0.6 });
    expect(CINE_LENS.isActive()).toBe(true);
    expect(CINE_LENS.effective().aperture).toBeCloseTo(0.8);

    // Force-off overrides scripted enabled state
    CINE_LENS.apply({ enabled: true, aperture: 0.7 });
    CINE_LENS.debugSet(false);
    expect(CINE_LENS.isActive()).toBe(false);

    // Null clears override & resets cleanly
    CINE_LENS.debugSet(null);
    expect(CINE_LENS.isActive()).toBe(false);
    expect(CINE_LENS.cfg).toEqual(CINE_DEFAULTS);
  });

  it('falls back to low tier when WebGL1 lacks WEBGL_depth_texture', () => {
    const fakeWebGL1 = {
      capabilities: { isWebGL2: false },
      extensions: { has: () => false },
    } as unknown as THREE.WebGLRenderer;
    expect(CINE_LENS.effectiveTier(fakeWebGL1)).toBe('low');

    const fakeWebGL2 = {
      capabilities: { isWebGL2: true },
      extensions: { has: () => true },
    } as unknown as THREE.WebGLRenderer;
    CINE_LENS.debugSet({ tierOverride: 'high' });
    expect(CINE_LENS.effectiveTier(fakeWebGL2)).toBe('high');
  });

  it('interpolates CineShot spline smoothly with zero overshoot at hold knots', () => {
    const start = { base: new THREE.Vector3(0, 10, 20), look: new THREE.Vector3(0, 0, 0), fov: 45 };
    const normal = { base: new THREE.Vector3(0, 14, 18), look: new THREE.Vector3(0, 0, -2), fov: 42 };
    const knots: CineShotKnot[] = [
      { t: 0, base: 'start', look: 'start', fov: 'start', hold: true },
      { t: 2, base: [10, 20, 80], look: [0, -5, -4], fov: 32, hold: true },
      { t: 3, base: [10, 20, 80], look: [0, -5, -4], fov: 32, hold: true },
      { t: 4, base: 'normal', look: 'normal', fov: 'normal', hold: true },
    ];
    const p0 = sampleCineSpline(knots, 0, start, normal);
    expect(p0.base.z).toBeCloseTo(20);
    // During hold [2..3] stays rock steady
    const pHold = sampleCineSpline(knots, 2.5, start, normal);
    expect(pHold.base.z).toBeCloseTo(80);
    expect(pHold.fov).toBeCloseTo(32);
    // Mid-return [3..4] eases smoothly toward normal
    const pRet = sampleCineSpline(knots, 3.5, start, normal);
    expect(pRet.base.z).toBeGreaterThan(18);
    expect(pRet.base.z).toBeLessThan(80);
    // At end matches normal exactly
    const pEnd = sampleCineSpline(knots, 4.0, start, normal);
    expect(pEnd.base.z).toBeCloseTo(18);
    expect(pEnd.fov).toBeCloseTo(42);
  });

  it('drives CineLens on same clock, fires impulses deterministically, and zeroes on skip/finish', () => {
    const start = { base: new THREE.Vector3(0, 10, 20), look: new THREE.Vector3(0, 0, 0), fov: 45 };
    const knots: CineShotKnot[] = [
      { t: 0, base: [0, 5, 25], look: [0, 2, -10], fov: 40, hold: true, lens: { focusDist: 30, aperture: 0.8, letterbox: 1 } },
      { t: 2, base: 'normal', look: 'normal', fov: 'normal', hold: true, lens: { focusDist: 20, aperture: 0, letterbox: 0 } },
    ];
    const impulses: CineShotImpulse[] = [
      { kind: 'shockwave', at: 0.5, dur: 0.4, x: 0.5, y: 0.5, amp: 0.02 },
      { kind: 'exposure', at: 0.5, dur: 0.4, target: 0.55 },
      { kind: 'flare', at: 0.5, dur: 0.12, anamorphic: 1.5, chroma: 0.8 },
    ];

    const evalMid = evalCineLensTimeline(knots, impulses, 0.55, start);
    expect(evalMid.shockAmp).toBeGreaterThan(0.005);
    expect(evalMid.exposure).toBeLessThan(0.8);
    expect(evalMid.anamorphic).toBeGreaterThan(0.8);
    expect(evalMid.chroma).toBeGreaterThan(0.5);

    const player = new CineShotPlayer();
    let skippedFlag: boolean | null = null;
    player.start(knots, { impulses, skipAfter: 0.2, onFinish: s => { skippedFlag = s; } });
    expect(player.active).toBe(true);
    player.update(0.3, false);
    player.camPose(start);
    expect(CINE_LENS.isActive()).toBe(true);

    // Skipping resets CineLens cleanly to off
    player.update(0.1, true);
    expect(player.active).toBe(false);
    expect(skippedFlag).toBe(true);
    expect(CINE_LENS.isActive()).toBe(false);
  });

  it('projects focusBox into a padded [focusNear, focusFar] sharp subject range and tracks bgScale + post-DOF layers', () => {
    const cam = { base: new THREE.Vector3(0, 10, 60), look: new THREE.Vector3(0, 0, 0), fov: 42 };
    const knots: CineShotKnot[] = [
      {
        t: 0, base: [0, 10, 60], look: [0, 0, 0], fov: 42, hold: true,
        lens: {
          focusBox: () => ({ min: [-15, -20, -15], max: [15, 4, 15], margin: 0.10 }),
          aperture: 0.8,
          bgScale: 0.0,
        },
      },
    ];
    const res = evalCineLensTimeline(knots, [], 0, cam);
    expect(res.focusNear!).toBeGreaterThan(20);
    expect(res.focusNear!).toBeLessThan(46);
    expect(res.focusFar!).toBeGreaterThan(74);
    expect(res.bgScale).toBeCloseTo(0);

    const dummy = new THREE.Object3D();
    registerPostDofLayer(dummy);
    expect(POST_DOF_EMISSIVES.has(dummy)).toBe(true);
    unregisterPostDofLayer(dummy);
    expect(POST_DOF_EMISSIVES.has(dummy)).toBe(false);
  });

  it('isolates hard-cut segments (cut: true), resolves dynamic () => Vec3 targets, and signals pollCut() once per boundary', () => {
    const start = { base: new THREE.Vector3(0, 10, 20), look: new THREE.Vector3(0, 0, 0), fov: 45 };
    let heroX = 2.0;
    const knots: CineShotKnot[] = [
      { t: 0, base: [0, 2, 6], look: [0, 1, -2], fov: 42, hold: true, lens: { aperture: 0.7, letterbox: 1 } },
      { t: 1, base: [0, 2, 5], look: [0, 1, -2], fov: 40, hold: true, lens: { aperture: 0.7, letterbox: 1 } },
      { t: 1.5, cut: true, base: () => [heroX + 3, 1.5, 4], look: () => [heroX, 1.2, 0], fov: 48, hold: true, lens: { aperture: 0.25, letterbox: 1 } },
      { t: 2.5, base: () => [heroX + 3, 1.5, 3], look: () => [heroX, 1.2, 0], fov: 46, hold: true, lens: { aperture: 0.25, letterbox: 1 } },
    ];

    // Before cut stays inside segment 0 (no blend toward cut knot at t=1.5)
    const beforeCut = sampleCineSpline(knots, 1.25, start, start);
    expect(beforeCut.base.x).toBeCloseTo(0);
    expect(beforeCut.base.z).toBeCloseTo(5);
    expect(beforeCut.fov).toBeCloseTo(40);
    const lensBefore = evalCineLensTimeline(knots, [], 1.25, start);
    expect(lensBefore.aperture).toBeCloseTo(0.7);

    // At/after cut resolves dynamic () => Vec3 live and jumps cleanly without cross-segment blend
    heroX = 5.0;
    const afterCut = sampleCineSpline(knots, 1.5, start, start);
    expect(afterCut.base.x).toBeCloseTo(8.0);
    expect(afterCut.look.x).toBeCloseTo(5.0);
    expect(afterCut.fov).toBeCloseTo(48);
    const lensAfter = evalCineLensTimeline(knots, [], 1.5, start);
    expect(lensAfter.aperture).toBeCloseTo(0.25);

    // CineShotPlayer signals pollCut() once when crossing the cut boundary
    const player = new CineShotPlayer();
    player.start(knots, { impulses: [] });
    player.setTime(0.5);
    expect(player.pollCut()).toBe(false);
    player.setTime(1.55);
    expect(player.pollCut()).toBe(true);
    expect(player.pollCut()).toBe(false);
  });
});
