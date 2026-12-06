import { describe, it, expect, vi } from 'vitest';

const MODULES: Array<[string, () => Promise<Record<string, unknown>>]> = [
  ['asm/indoorShell', () => import('../src/present/asm/indoorShell')],
  ['asm/hanmo/hj_granary_set', () => import('../src/present/asm/hanmo/hj_granary_set')],
  ['asm/shapeBuild', () => import('../src/present/asm/shapeBuild')],
  ['asm/hanmo/hj_infill', () => import('../src/present/asm/hanmo/hj_infill')],
  ['asm/roomMaps', () => import('../src/present/asm/roomMaps')],
  ['act/lamps', () => import('../src/present/act/lamps')],
  ['act/darkness', () => import('../src/present/act/darkness')],
];

describe('indoor modules load order independence', () => {
  for (const [label, loader] of MODULES) {
    it(`loads ${label} cleanly as the first module after vi.resetModules()`, async () => {
      vi.resetModules();
      const mod = await loader();
      expect(mod).toBeDefined();
      expect(Object.keys(mod).length).toBeGreaterThan(0);
    });
  }

  it('resolveIndoorShellPal returns granary palette for known look and warns once + falls back for unknown look', async () => {
    vi.resetModules();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { resolveIndoorShellPal } = await import('../src/present/asm/shapeBuild');
      const known = resolveIndoorShellPal('granary');
      expect(known).toBeDefined();
      expect(warnSpy).not.toHaveBeenCalled();

      const fallback1 = resolveIndoorShellPal('mystery_hall');
      const fallback2 = resolveIndoorShellPal('mystery_hall');
      expect(fallback1).toEqual(known);
      expect(fallback2).toEqual(known);
      expect(warnSpy).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
    }
  });
});
