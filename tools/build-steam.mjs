// Steam / PC production build orchestrator:
//   1. Runs `vite build --mode steam` -> dist-steam/ (multi-file native MP3/WOFF2/PNG, zero Base64 audio inlining, __STEAM__=true)
//   2. Runs `tools/bake-steam-stages.ts` -> dist-steam/assets/stages/*.bin + manifest.json (GPU-ready UBK3 packs)
//   3. Audits dist-steam/ JS bundles to guarantee zero Base64 MP3 leaks & prints asset breakdown
//   4. Syncs dist-steam/ -> steam/app/ for immediate `cd steam && npm start` or `electron-builder` packaging
//
// Flags:
//   --skip-bake        Skip offline stage baking (game falls back cleanly to procedural build)
//   --reuse-scenes     Reuse previously baked dist-steam/assets/stages if manifest.json exists
//   --only=a,b         Bake only listed stage keys (passed via UB_STAGE_ONLY)
//   --no-copy-shell    Do not copy dist-steam/ into steam/app/
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const distDir = path.join(root, 'dist-steam');
const stagesDir = path.join(distDir, 'assets', 'stages');
const stageCacheDir = path.join(root, '.cache-steam-stages');
const shellAppDir = path.join(root, 'steam', 'app');

const argv = process.argv.slice(2);
const skipBake = argv.includes('--skip-bake');
const reuseScenes = argv.includes('--reuse-scenes');
const noCopyShell = argv.includes('--no-copy-shell');
const onlyArg = argv.find(a => a.startsWith('--only='))?.slice('--only='.length) ?? process.env.UB_STAGE_ONLY ?? '';

function run(cmd, args, env = {}) {
  const res = spawnSync(cmd, args, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...env },
  });
  if (res.status !== 0) process.exit(res.status ?? 1);
}

// Preserve baked stages across `vite build` emptyOutDir when `--reuse-scenes` is requested
if (reuseScenes && fs.existsSync(path.join(stagesDir, 'manifest.json'))) {
  fs.rmSync(stageCacheDir, { recursive: true, force: true });
  fs.cpSync(stagesDir, stageCacheDir, { recursive: true });
}

console.log('[steam] 1/4 Building Vite Steam bundle (dist-steam/)...');
run('npx', ['vite', 'build', '--mode', 'steam']);

if (skipBake) {
  console.log('[steam] 2/4 Skipping offline stage bake (--skip-bake).');
} else if (reuseScenes && fs.existsSync(path.join(stageCacheDir, 'manifest.json'))) {
  console.log('[steam] 2/4 Reusing cached UBK3 stages (--reuse-scenes)...');
  fs.mkdirSync(stagesDir, { recursive: true });
  fs.cpSync(stageCacheDir, stagesDir, { recursive: true });
  fs.rmSync(stageCacheDir, { recursive: true, force: true });
} else {
  console.log(`[steam] 2/4 Baking GPU-ready UBK3 stages${onlyArg ? ` (only: ${onlyArg})` : ' (all stages)'}...`);
  run('npx', ['vite-node', 'tools/bake-steam-stages.ts'], {
    UB_STAGE_OUT: stagesDir,
    ...(onlyArg ? { UB_STAGE_ONLY: onlyArg } : {}),
  });
}

// 3/4 Audit output size & verify zero Base64 audio inlining in JS chunks
console.log('[steam] 3/4 Auditing dist-steam/ bundle...');
const buckets = { js: 0, audio: 0, fonts: 0, images: 0, stages: 0, other: 0 };
const counts = { js: 0, audio: 0, fonts: 0, images: 0, stages: 0, other: 0 };
let base64AudioHits = 0;

function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) { walk(full); continue; }
    const sz = fs.statSync(full).size;
    const ext = path.extname(ent.name).toLowerCase();
    if (ext === '.js' || ext === '.mjs') {
      buckets.js += sz; counts.js++;
      const txt = fs.readFileSync(full, 'utf8');
      if (txt.includes('data:audio/')) base64AudioHits++;
    } else if (ext === '.mp3' || ext === '.ogg' || ext === '.wav' || ext === '.flac') {
      buckets.audio += sz; counts.audio++;
    } else if (ext === '.woff2' || ext === '.ttf' || ext === '.otf') {
      buckets.fonts += sz; counts.fonts++;
    } else if (ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.webp') {
      buckets.images += sz; counts.images++;
    } else if (ext === '.bin') {
      buckets.stages += sz; counts.stages++;
    } else {
      buckets.other += sz; counts.other++;
    }
  }
}
walk(distDir);

const mb = n => (n / 1048576).toFixed(2) + ' MB';
const total = Object.values(buckets).reduce((a, b) => a + b, 0);
console.log(`  JS chunks   : ${mb(buckets.js)} (${counts.js} files)`);
console.log(`  Native Audio: ${mb(buckets.audio)} (${counts.audio} files)`);
console.log(`  Fonts       : ${mb(buckets.fonts)} (${counts.fonts} files)`);
console.log(`  Images      : ${mb(buckets.images)} (${counts.images} files)`);
console.log(`  UBK3 Stages : ${mb(buckets.stages)} (${counts.stages} files)`);
console.log(`  Other       : ${mb(buckets.other)} (${counts.other} files)`);
console.log(`  TOTAL       : ${mb(total)}`);

if (base64AudioHits > 0) {
  console.error(`[steam] ERROR: Found data:audio/ Base64 inlining in ${base64AudioHits} JS chunk(s)! Check vite.config.ts steamUninline().`);
  process.exit(1);
}
console.log('  [OK] Zero Base64 audio strings in JS bundles.');

if (!noCopyShell && fs.existsSync(path.join(root, 'steam', 'package.json'))) {
  console.log('[steam] 4/4 Syncing dist-steam/ -> steam/app/...');
  fs.rmSync(shellAppDir, { recursive: true, force: true });
  fs.cpSync(distDir, shellAppDir, { recursive: true });
} else {
  console.log('[steam] 4/4 Skipped steam/app/ sync.');
}

console.log('[steam] Build complete!');
