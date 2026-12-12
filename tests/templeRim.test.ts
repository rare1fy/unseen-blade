import { describe, expect, it } from 'vitest';
import { Group, Vector3 } from 'three';
import {
  RIM_CELL, RIM_TIMBERS, TIMBER_FIRE_Y, TIMBER_TOP, TimberFire, rimOffset, timberIgnition,
} from '../src/present/act/templeRim';

describe('temple foreground', () => {
  it('follows a tumbling roof segment without applying the shared group descent twice', () => {
    const ground = new Group(), roof = new Group(), beam = new Group();
    ground.add(roof);
    roof.add(beam);
    ground.position.y = -32;
    roof.position.set(-3, 4, -14);
    roof.rotation.set(0.04, -0.06, 0.1);
    beam.position.set(0.3, 0.02, -0.35);
    beam.rotation.set(-0.04, 0.05, 0.08);
    const local = new Vector3(1, 1, 2);
    const fire = new TimberFire(beam, local, 1, 0);
    expect(fire.locate(ground)).toBe(true);
    expect(fire.pos.distanceTo(ground.worldToLocal(beam.localToWorld(local.clone())))).toBeLessThan(1e-6);
    roof.visible = false;
    expect(fire.locate(ground)).toBe(false);
    roof.visible = true;
    ground.remove(roof);
    expect(fire.locate(ground)).toBe(false);
  });

  it('keeps the four embers inside the top of the fallen beams', () => {
    expect(RIM_TIMBERS).toHaveLength(4);
    expect(TIMBER_FIRE_Y).toBeGreaterThan(TIMBER_TOP * RIM_CELL);
    expect(TIMBER_FIRE_Y).toBeLessThan((TIMBER_TOP + 1) * RIM_CELL);
    expect(timberIgnition(false, 0)).toBe(0);
    expect(timberIgnition(true, 0)).toBe(1);
  });

  it('reveals the rim continuously, then lights only the exposed wood', () => {
    let previousY = rimOffset(0), previousFire = 0;
    for (let frame = 0; frame <= 360; frame++) {
      const t = frame / 60, y = rimOffset(t), fire = timberIgnition(t >= 2.2, y);
      expect(y - previousY).toBeGreaterThanOrEqual(0);
      expect(y - previousY).toBeLessThan(0.05);
      expect(fire - previousFire).toBeGreaterThanOrEqual(0);
      expect(fire - previousFire).toBeLessThan(0.2);
      if (t <= 3.85 || y + TIMBER_FIRE_Y <= 0) expect(fire).toBe(0);
      previousY = y;
      previousFire = fire;
    }
    expect(previousY).toBe(0);
    expect(previousFire).toBe(1);
  });
});
