import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { realpathSync, readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

const ROOT = realpathSync.native(path.dirname(fileURLToPath(import.meta.url)));
const PXUI = path.resolve(ROOT, 'src/vendor/pxui');

const voxBytes = (): Plugin => ({
  name: 'vox-bytes',
  enforce: 'pre',
  load(id) {
    const f = id.split('?')[0];
    if (!f.endsWith('.vox')) return null;
    return `export default ${JSON.stringify(readFileSync(f).toString('base64'))};`;
  },
});

export default defineConfig({
  root: ROOT,
  cacheDir: path.resolve(ROOT, '.vite-iconlab'),
  resolve: {
    alias: [{ find: /^pxui\//, replacement: PXUI + '/' }],
    dedupe: ['three'],
  },
  define: {
    __DEV__: JSON.stringify(false),
    __BUILD__: JSON.stringify('icon-lab'),
    __WX__: JSON.stringify(false),
    __CG__: JSON.stringify(false),
    __STEAM__: JSON.stringify(false),
    __CLOUD_SAVE_URL__: JSON.stringify(''),
    __LANG__: JSON.stringify('zh'),
    __DEBUG_UI__: JSON.stringify(true),
  },
  plugins: [voxBytes(), viteSingleFile()],
  build: {
    outDir: 'dist-iconlab',
    emptyOutDir: true,
    target: 'es2020',
    assetsInlineLimit: 100_000_000,
    chunkSizeWarningLimit: 8000,
    reportCompressedSize: false,
    rollupOptions: {
      input: path.resolve(ROOT, 'icon-lab.html'),
    },
  },
});
