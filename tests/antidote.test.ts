import { describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { Arrow, type FoeWorld } from '../src/present/act/enemy';
import { ActShow } from '../src/present/act/show';
import { PoisonPatch } from '../src/present/act/regions/northFoes';
import { newPerks } from '../src/present/act/boons';

// Exercise the real damage pipeline down to the final hero animation.
function withMedicine(hp: number) {
  const hurt = vi.fn(() => false);
  const g: ActShow = Object.assign(Object.create(ActShow.prototype), {
    northBuffs: new Set(['huatuo']), huatuoPoisonSave: true, phase: 'fight',
    perks: newPerks(), duel: { shields: false },
    hero: { hp, alive: true, st: 'free', inv: 0, hurt, incomingDamage: (n: number) => n },
  });
  const w = {
    heroPos: new Vector3(), heroAlive: true, heroR: .38, heroY: 0,
    hurtHero: g['hurtHero'].bind(g), foes: [], clamp() {},
  } as unknown as FoeWorld;
  return { g, w, hurt };
}

describe('华佗青囊只挡毒伤', () => {
  it.each([undefined, 'poison'] as const)('飞行物抵达时按来源结算 %s', element => {
    const { w, hurt } = withMedicine(100);
    const a = new Arrow(new Vector3(0, 1, 0), 0, 10, 1, true);
    a.element = element;
    try {
      a.update(1 / 60, w);
      expect(hurt).toHaveBeenCalledWith(element ? 4 : 10, expect.any(Vector3), true);
    } finally { a.kill(); }
  });
  it('毒雾预警满 0.85 秒后减免 60% 伤害', () => {
    const { w, hurt } = withMedicine(100);
    const zone = new PoisonPatch(new Vector3(), 2.35, 5.2, 10, .85);
    try {
      zone.update(.84, w);
      expect(hurt).not.toHaveBeenCalled();
      zone.update(.02, w);
      expect(hurt).toHaveBeenCalledWith(4, expect.any(Vector3), true);
    } finally { zone.kill(); }
  });
  it.each([undefined, 'hazard'] as const)('无近身攻击者的致命伤仍然结算，保留护心次数 %s', source => {
    const { g, hurt } = withMedicine(2);
    g['hurtHero'](10, new Vector3(), undefined, source);
    expect(hurt).toHaveBeenCalledWith(10, expect.any(Vector3), true);
    expect(g['huatuoPoisonSave']).toBe(true);
  });
});
