import { describe, it, expect } from 'vitest';
import {
  BOOT_TIMING,
  bootBlocking,
  bootBusy,
  bootCurve,
  bootDemo,
  bootDone,
  bootShow,
  bootState,
  stepBoot,
} from '../src/present/scenes/bootScreen';

function advance(totalSeconds: number, step = 1 / 60) {
  let rem = totalSeconds;
  let last = bootCurve(bootState().state, bootState().clock, bootState().fadeT);
  while (rem > 1e-6) {
    const dt = Math.min(step, rem);
    last = stepBoot(dt);
    rem -= dt;
  }
  return last;
}

describe('bootScreen smooth fade-in, minimum hold, and two-stage fade-out', () => {
  it('starts pure black on frame 0 and smoothly fades in snow/rings and text', () => {
    bootShow();
    expect(bootBusy()).toBe(true);
    expect(bootBlocking()).toBe(true);

    const f0 = stepBoot(0);
    expect(f0.bgAlpha).toBe(1);
    expect(f0.fxAlpha).toBe(0);
    expect(f0.textAlpha).toBe(0);

    const mid = advance(0.25);
    expect(mid.bgAlpha).toBe(1);
    expect(mid.fxAlpha).toBeGreaterThan(0.4);
    expect(mid.fxAlpha).toBeLessThan(0.8);
    expect(mid.textAlpha).toBeGreaterThan(0.05);
    expect(mid.textAlpha).toBeLessThan(0.5);

    const full = advance(0.45);
    expect(full.bgAlpha).toBe(1);
    expect(full.fxAlpha).toBeCloseTo(1, 5);
    expect(full.textAlpha).toBeCloseTo(0.88, 5);
  });

  it('holds cleanly when loading finishes early so the screen never flashes away', () => {
    bootShow();
    advance(0.10); // fast load completes in 100ms
    bootDone();
    expect(bootState().state).toBe('hold');
    expect(bootBusy()).toBe(true);

    // Still holding at 0.75s with text fully visible
    const at75 = advance(0.65);
    expect(bootState().state).toBe('hold');
    expect(at75.bgAlpha).toBe(1);
    expect(at75.textAlpha).toBeCloseTo(0.88, 5);

    // Crosses minHold (0.90s) -> enters fading automatically
    advance(0.20);
    expect(bootState().state).toBe('fading');

    // Foreground content dissolves to 0 before the black curtain finishes lifting
    const afterContent = advance(0.35);
    expect(afterContent.fxAlpha).toBe(0);
    expect(afterContent.textAlpha).toBe(0);
    expect(afterContent.bgAlpha).toBeGreaterThan(0.15);
    expect(afterContent.bgAlpha).toBeLessThan(0.85);

    // Unblocks title input once curtain is sufficiently transparent
    advance(0.20);
    expect(bootBlocking()).toBe(false);

    // Finishes fading out completely
    advance(0.35);
    expect(bootState().state).toBe('off');
    expect(bootBusy()).toBe(false);
    expect(bootBlocking()).toBe(false);
  });

  it('fades out immediately with zero extra hold when loading already exceeded minHold', () => {
    bootShow();
    advance(BOOT_TIMING.minHold + 0.35);
    expect(bootState().state).toBe('on');

    bootDone();
    expect(bootState().state).toBe('fading');

    // Smoothly fades over bgOut1 (~0.80s), not a 60ms hard cut
    const at100ms = advance(0.10);
    expect(bootState().state).toBe('fading');
    expect(at100ms.bgAlpha).toBe(1); // backdrop still solid while foreground begins dissolving
    expect(at100ms.textAlpha).toBeLessThan(0.88);
    expect(at100ms.textAlpha).toBeGreaterThan(0.3);

    const at500ms = advance(0.40);
    expect(at500ms.fxAlpha).toBe(0);
    expect(at500ms.textAlpha).toBe(0);
    expect(at500ms.bgAlpha).toBeGreaterThan(0.2);
    expect(at500ms.bgAlpha).toBeLessThan(0.6);

    advance(0.35);
    expect(bootState().state).toBe('off');
  });

  it('bootDemo(false) triggers immediate smooth fade-out even before minHold', () => {
    bootDemo(true);
    advance(0.30);
    bootDemo(false);
    expect(bootState().state).toBe('fading');
    const mid = advance(0.25);
    expect(mid.bgAlpha).toBeGreaterThan(0.7);
    advance(0.65);
    expect(bootState().state).toBe('off');
  });
});
