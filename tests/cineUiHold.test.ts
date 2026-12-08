import { describe, it, expect, beforeEach } from 'vitest';
import { CINE_LENS } from '../src/present/look/cineLens';
import { CineShotPlayer, type CineShotKnot } from '../src/present/act/cineShot';
import { holdCineUi, cineUiHeld, resetCineUi } from '../src/present/act/cineUiHold';

const KNOTS: CineShotKnot[] = [
  { t: 0, base: [0, 3, 20], look: [0, 2, 0], fov: 40, hold: true },
  { t: 1, base: 'normal', look: 'normal', fov: 'normal', hold: true },
];

describe('cinematic overlay hold', () => {
  beforeEach(() => {
    resetCineUi();
    CINE_LENS.debugSet(null);
  });

  it('counts manual holds and each release only works once', () => {
    expect(cineUiHeld()).toBe(false);
    const a = holdCineUi(), b = holdCineUi();
    expect(cineUiHeld()).toBe(true);
    a(); a();
    expect(cineUiHeld()).toBe(true);
    b();
    expect(cineUiHeld()).toBe(false);
  });

  it('a shot holds the overlays hidden from start until it finishes', () => {
    const shot = new CineShotPlayer();
    shot.start(KNOTS);
    expect(cineUiHeld()).toBe(true);
    shot.update(0.5);
    expect(cineUiHeld()).toBe(true);
    shot.update(0.6);
    expect(shot.active).toBe(false);
    expect(cineUiHeld()).toBe(false);
  });

  it('skip and stop both release; holdUi: false never holds; restarting does not double-count', () => {
    const shot = new CineShotPlayer();
    shot.start(KNOTS, { skipAfter: 0 });
    shot.update(0.1, true);
    expect(cineUiHeld()).toBe(false);

    shot.start(KNOTS);
    shot.start(KNOTS);
    shot.stop();
    expect(cineUiHeld()).toBe(false);

    shot.start(KNOTS, { holdUi: false });
    expect(cineUiHeld()).toBe(false);
    shot.stop();
  });

  it('a hold dropped by resetCineUi cannot eat a newer hold', () => {
    const stale = holdCineUi();
    resetCineUi();
    expect(cineUiHeld()).toBe(false);
    const fresh = holdCineUi();
    stale();
    expect(cineUiHeld()).toBe(true);
    fresh();
    expect(cineUiHeld()).toBe(false);
  });
});
