import { afterEach, expect, test, vi } from 'vitest';
import { deflateSync } from 'three/examples/jsm/libs/fflate.module.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock('../src/present/act/en.json');
  vi.resetModules();
});

for (const packed of [true, false]) {
  test('loads the English mini-game dictionary on demand from ' + (packed ? 'DEFLATE' : 'JSON'), async () => {
    const path = packed ? 'i18n/en.bin' : 'i18n/en.json';
    const text = JSON.stringify({ '三鼓齐，撞阵！': 'On the third beat, charge!' });
    vi.doMock('../src/present/act/en.json', () => ({ default: path }));
    const readFile = vi.fn((opts: { encoding?: string; success: (res: { data: ArrayBufferLike | string }) => void }) => {
      opts.success({ data: packed ? deflateSync(new TextEncoder().encode(text)).buffer : text });
    });
    vi.stubGlobal('wx', {
      getFileSystemManager: () => ({ readFile }),
      loadSubpackage: ({ success }: { success: () => void }) => success(),
    });
    const { t, setLanguage } = await import('../src/present/act/i18n');
    const line = '三鼓齐，撞阵！';
    expect(readFile).not.toHaveBeenCalled();
    setLanguage('en');
    expect(readFile).toHaveBeenCalledWith(expect.objectContaining({ filePath: path }));
    expect(readFile.mock.calls[0][0].encoding).toBe(packed ? undefined : 'utf8');
    expect(t(line)).toBe('On the third beat, charge!');
    setLanguage('zh');
    expect(t(line)).toBe(line);
    setLanguage('en');
    expect(readFile).toHaveBeenCalledTimes(1);
  });
}
