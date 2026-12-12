import { describe, expect, it } from 'vitest';
import { HANSHAN_RAIDERS, sampleHanshanExit } from '../src/present/act/hanshanExit';
import { compoundTitleDefinition } from '../src/present/act/title';
import { HANMO_LOCALES } from '../src/present/asm/hanmo';
import { addLocales } from '../src/present/asm/registry';
import { CELL } from '../src/present/bestiary/kit';
import { VoxWorld } from '../src/present/look/voxkit';
import { WorldGrid } from '../src/present/look/worldGrid';
import { Cards } from '../src/present/scenes/cards';
import type { Ctx } from '../src/present/scenes/stage';

describe('寒山坞撤退', () => {
  it('五人错峰出北门，转身不跳帧，绕到殿后才收起', () => {
    const fps = 60, times: number[] = [];
    let closest = Infinity, maxError = 0, maxTurn = 0;
    for (const [i, r] of HANSHAN_RAIDERS.entries()) {
      let prev = sampleHanshanExit(i, 0);
      for (let f = 1; f <= 10 * fps && prev.visible; f++) {
        const t = f / fps, p = sampleHanshanExit(i, t);
        if (prev.z > -13.05 && p.z <= -13.05) times.push(t);
        if (p.visible) {
          const speed = Math.hypot(p.x - prev.x, p.z - prev.z) * fps;
          maxError = Math.max(maxError, Math.abs(speed - r.spd));
          maxTurn = Math.max(maxTurn, Math.abs(p.yaw - prev.yaw));
          for (let k = 0; k < i; k++) {
            const q = sampleHanshanExit(k, t);
            if (q.visible) closest = Math.min(closest, Math.hypot(p.x - q.x, p.z - q.z));
          }
        }
        prev = p;
      }
      expect(prev.visible).toBe(false);
      expect(prev.z).toBeLessThan(-21);
      expect(Math.abs(prev.x)).toBeLessThan(4);
    }
    expect(times).toHaveLength(5);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThan(.45);
    expect(closest).toBeGreaterThan(2);
    expect(maxError).toBeLessThan(.005);
    expect(maxTurn).toBeLessThan(.07);
  });

  it('按火场实际体素检查肩宽、落脚和火盆的位置', () => {
    addLocales(HANMO_LOCALES);
    const def = compoundTitleDefinition(), w = new VoxWorld(CELL, true);
    const cut = new VoxWorld(CELL, true), noop = () => {};
    const lights: number[][] = [];
    const ctx: Ctx = {
      w, cut, cutRow: () => cut, cards: new Cards(), light: p => lights.push(p),
      flame: noop, water: noop, rune: noop, onPhase: noop, add: noop,
      cutEaves: noop, ambient: noop, shaft: noop,
    };
    for (const _ of def.buildSteps!(ctx)) { /* build the dressed compound */ }
    const occupied = (w.cells as WorldGrid).occupancy()!.occ;
    const cell = (v: number) => Math.floor(v / CELL);
    const bowls = lights.filter(([x,, z]) => Math.abs(x) < 2.1 && z > -17 && z < -15);
    expect(bowls).toHaveLength(2);
    for (const [x, y, z] of bowls) expect(w.get(cell(x), cell(y) - 7, cell(z))?.g).toBe(1);

    for (const [i] of HANSHAN_RAIDERS.entries()) {
      for (let f = 0; f < 300; f++) {
        const p = sampleHanshanExit(i, f / 30);
        if (!p.visible) break;
        if (!occupied(cell(p.x), -1, cell(p.z))) throw new Error(`悬空 #${i} @ ${f}`);
        // Include shoulder pads and torch. One-cell debris only needs boot clearance.
        for (let x = cell(p.x - .65); x <= cell(p.x + .65); x++) {
          for (let z = cell(p.z - .65); z <= cell(p.z + .65); z++) {
            const dx = Math.max(0, Math.abs((x + .5) * CELL - p.x) - CELL / 2);
            const dz = Math.max(0, Math.abs((z + .5) * CELL - p.z) - CELL / 2);
            if (dx * dx + dz * dz > .65 * .65) continue;
            const feet = dx * dx + dz * dz <= .30 * .30;
            for (let y = feet ? 0 : 1; y < 32; y++) {
              if (occupied(x, y, z)) throw new Error(`穿模 #${i} @ ${f}，体素 ${x},${y},${z}`);
            }
          }
        }
      }
    }
  }, 60000);
});
