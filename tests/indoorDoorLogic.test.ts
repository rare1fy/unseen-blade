import { describe, it, expect } from 'vitest';
import {
  createIndoorDoorState,
  triggerIndoorDoorOpen,
  stepIndoorDoor,
  indoorDoorAngleRad,
  INDOOR_DOOR_OPEN_RAD,
  INDOOR_DOOR_OPEN_DUR,
  INDOOR_DOOR_HOLD_DUR,
  INDOOR_DOOR_CLOSE_DUR,
} from '../src/present/act/indoorDoorLogic';

describe('indoor non-exit double door state machine', () => {
  it('stays closed until triggered even if pending entrants exist', () => {
    const st = createIndoorDoorState();
    expect(st.phase).toBe('closed');
    expect(indoorDoorAngleRad(st)).toBe(0);
    const r = stepIndoorDoor(st, 0.5, true);
    expect(r.justClosed).toBe(false);
    expect(st.phase).toBe('closed');
    expect(st.open01).toBe(0);
  });

  it('opens to 80 deg in 0.22s, stays open while entrants cross, holds 0.45s, then closes in 0.30s', () => {
    const st = createIndoorDoorState();
    expect(triggerIndoorDoorOpen(st)).toBe(true);
    expect(st.phase).toBe('opening');

    // Mid-open
    stepIndoorDoor(st, 0.11, true);
    expect(st.phase).toBe('opening');
    expect(st.open01).toBeGreaterThan(0.5);
    expect(st.open01).toBeLessThan(1);

    // Finish opening at 0.22s
    stepIndoorDoor(st, 0.11, true);
    expect(st.phase).toBe('open');
    expect(st.open01).toBe(1);
    expect(indoorDoorAngleRad(st)).toBeCloseTo(INDOOR_DOOR_OPEN_RAD, 6);

    // Stays open indefinitely while entrants are still crossing
    stepIndoorDoor(st, 1.5, true);
    expect(st.phase).toBe('open');
    expect(st.clearWait).toBe(0);

    // Last entrant crosses threshold: holds for 0.45s
    stepIndoorDoor(st, 0.40, false);
    expect(st.phase).toBe('open');
    expect(st.open01).toBe(1);

    // Past 0.45s -> starts closing
    stepIndoorDoor(st, 0.10, false);
    expect(st.phase).toBe('closing');
    expect(st.open01).toBeLessThan(1);
    expect(st.open01).toBeGreaterThan(0);

    // Finish closing (total close dur = 0.30s, already used 0.05s of closing)
    const res = stepIndoorDoor(st, 0.26, false);
    expect(res.justClosed).toBe(true);
    expect(st.phase).toBe('closed');
    expect(st.open01).toBe(0);
    expect(indoorDoorAngleRad(st)).toBe(0);
  });

  it('re-opens smoothly when triggered mid-close or on a subsequent wave', () => {
    const st = createIndoorDoorState();
    triggerIndoorDoorOpen(st);
    stepIndoorDoor(st, INDOOR_DOOR_OPEN_DUR, false);
    expect(st.phase).toBe('open');

    // Trigger close
    stepIndoorDoor(st, INDOOR_DOOR_HOLD_DUR + INDOOR_DOOR_CLOSE_DUR * 0.5, false);
    expect(st.phase).toBe('closing');
    const midOpen = st.open01;
    expect(midOpen).toBeGreaterThan(0.2);
    expect(midOpen).toBeLessThan(0.8);

    // New wave knocks mid-close -> reverses smoothly without snapping open01 back to 0
    expect(triggerIndoorDoorOpen(st)).toBe(true);
    expect(st.phase).toBe('opening');
    stepIndoorDoor(st, 0.01, true);
    expect(st.open01).toBeGreaterThanOrEqual(midOpen - 1e-4);

    // Complete cycle to closed, then open again for next wave
    stepIndoorDoor(st, INDOOR_DOOR_OPEN_DUR, false);
    stepIndoorDoor(st, INDOOR_DOOR_HOLD_DUR, false);
    const done = stepIndoorDoor(st, INDOOR_DOOR_CLOSE_DUR + 0.01, false);
    expect(done.justClosed).toBe(true);
    expect(st.phase).toBe('closed');

    // Wave 3 knocks again
    expect(triggerIndoorDoorOpen(st)).toBe(true);
    expect(st.phase).toBe('opening');
    stepIndoorDoor(st, INDOOR_DOOR_OPEN_DUR, true);
    expect(st.phase).toBe('open');
  });

  it('does not re-trigger impact if already opening or open', () => {
    const st = createIndoorDoorState();
    expect(triggerIndoorDoorOpen(st)).toBe(true);
    expect(triggerIndoorDoorOpen(st)).toBe(false);
    stepIndoorDoor(st, INDOOR_DOOR_OPEN_DUR, false);
    stepIndoorDoor(st, 0.3, false);
    expect(st.clearWait).toBeCloseTo(0.3, 4);
    expect(triggerIndoorDoorOpen(st)).toBe(false);
    expect(st.clearWait).toBe(0);
  });
});
