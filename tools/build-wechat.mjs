#!/usr/bin/env node
// 11-18 微信小游戏打包（用户：「我们后续开发什么的都放在一个工程下面做，以微信小游戏这个为准」）: the WeChat mini-game project, from
// this repository, in one command:
//   npm run wx -- [--out <dir>] [--tag act-NN] [--scenes-from <UB_STAGE_OUT> | --reuse-scenes] [--zip <file.zip>] [--no-ios-hp] [--no-ios-hp-plus]
// Default out: Desktop\不见刀_微信小游戏 (no zip by default; pass --zip <file.zip> if a zip archive is needed). An existing project.config.json in
// the out folder keeps its appid (the user's own AppID for scanning on a phone).
//   game.js        'use strict' + wechat/adapter.js (pxui's shims three.js needs) + wechat/glue.js (localStorage, atob, fetch of
//                  package files, image elements, the WebAudio context) + the game bundle (vite build --mode wechat)
//   assets/        body fonts and portraits (main package)
//   audio1…/       the sounds and voice lines in subpackages of ~3.8 MB, each with an empty game.js; loaded on first use
//   game.json      landscape, no status bar, the subpackages, iOS high-performance mode (JIT on iPhone; --no-ios-hp turns it off) and
//                  high-performance+ (11-19 用户：「我们把高性能+做了吧」: rendering back in WeChat's process, WebGL2 on every iOS — WeChat
//                  ≥ 8.0.45, older clients fall back to plain high-performance; --no-ios-hp-plus turns it off)
import { build } from 'vite';
import { deflateRawSync } from 'node:zlib';
import { inflateSync } from 'three/examples/jsm/libs/fflate.module.js';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const A = process.argv.slice(2), arg = k => { const i = A.indexOf(k); return i >= 0 ? A[i + 1] : undefined; };
const DESK = path.join(os.homedir(), 'Desktop');
const OUT = path.resolve(arg('--out') ?? path.join(DESK, '不见刀_微信小游戏'));
let TAG = arg('--tag'); if (!TAG) { try { TAG = execFileSync('git', ['describe', '--tags', '--abbrev=0'], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { TAG = 'dev'; } }
const ZIP = arg('--zip') ?? null;
const CLOUD_URL = (arg('--cloud-url') ?? process.env.VITE_CLOUD_SAVE_URL ?? '').trim().replace(/\/+$/, '');
if (CLOUD_URL) process.env.VITE_CLOUD_SAVE_URL = CLOUD_URL;
const REUSE_SCENES = A.includes('--reuse-scenes');
const HP = !A.includes('--no-ios-hp'), HP_PLUS = HP && !A.includes('--no-ios-hp-plus');
const kb = n => (n / 1024 / 1024).toFixed(2) + ' MB';
const size = d => { let n = 0; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); n += e.isDirectory() ? size(p) : fs.statSync(p).size; } return n; };

// 1. the bundle
process.env.UB_WX_PACK_EN = '1';
await build({ root: ROOT, configFile: path.join(ROOT, 'vite.config.ts'), mode: 'wechat', logLevel: 'warn' });
const DW = path.join(ROOT, 'dist-wx'), bundle = fs.readFileSync(path.join(DW, 'game.js'), 'utf8'), assets = JSON.parse(fs.readFileSync(path.join(DW, 'wx-assets.json'), 'utf8'));
// --scenes-from reads a fresh, complete UB_STAGE_OUT directory without ever writing to it.
// --reuse-scenes can only reuse scenes that survived the last budget cut in this same OUT.
const BOSS_IDS = new Set([
  'hj_boss_temple', 'mint', 'baimen', 'wl_flagship', 'cx_hall',
  'nr1_boss_yard', 'nr2_boss_kiln', 'nr3_boss_forge', 'nr4_boss_board',
]);
function readBins(dir) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(e => e.isFile() && e.name.endsWith('.bin'))
    .map(({ name }) => ({ name, data: fs.readFileSync(path.join(dir, name)) }));
}
function usableScenes(bins) {
  const keys = new Set(bins.map(b => b.name));
  // Reject a legacy two-exit-only pack or a partial bake before clearing the project.
  return keys.has('title-snow.bin') && keys.has('yard.bin') &&
    bins.some(b => /^map-.+-1\.bin$/.test(b.name)) &&
    bins.some(b => /^map-nr[1-4]_/.test(b.name));
}
function loadBins() {
  if (A.includes('--scenes-from')) {
    const source = arg('--scenes-from');
    if (!source || source.startsWith('--') || REUSE_SCENES) throw Error('请单独指定 --scenes-from <全量预烘焙目录>，不要与 --reuse-scenes 混用');
    const dir = path.resolve(source);
    const rel = path.relative(OUT, dir);
    if (!rel || (!path.isAbsolute(rel) && rel.split(path.sep)[0] !== '..')) throw Error('预烘焙目录不能放在微信输出目录内');
    const bins = readBins(dir);
    if (!usableScenes(bins)) throw Error('预烘焙目录不完整或来自旧版，请在新的 UB_STAGE_OUT 目录全量预烘焙：' + dir);
    console.log('  读取全量预烘焙场景 ' + bins.length + ' 个：' + dir);
    return bins;
  }
  if (REUSE_SCENES && fs.existsSync(OUT)) {
    const bins = fs.readdirSync(OUT, { withFileTypes: true })
      .filter(e => e.isDirectory() && /^scenery\d+$/.test(e.name))
      .flatMap(e => readBins(path.join(OUT, e.name)));
    if (usableScenes(bins)) {
      console.log('  复用输出目录内的场景 ' + bins.length + ' 个（--reuse-scenes）');
      return bins;
    }
    console.warn('  输出目录没有可复用的南北双线场景，重新预烘焙');
  }
  const bakeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ub-wechat-scenes-'));
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'node_modules/vite-node/vite-node.mjs'), 'tools/bake-wechat-stages.ts'], {
      cwd: ROOT, env: { ...process.env, UB_STAGE_OUT: bakeDir }, stdio: 'inherit',
    });
    return readBins(bakeDir);
  } finally {
    fs.rmSync(bakeDir, { recursive: true, force: true });
  }
}
const rawBins = loadBins();

const subsetFontPy = `
import io, json, pathlib, re, sys
from fontTools import subset
from fontTools.ttLib import TTFont
root, src = pathlib.Path(sys.argv[1]), sys.argv[2]
f = TTFont(src, recalcTimestamp=False)
try:
    chars = set(''.join(chr(c) for c in range(32, 127)) + '，。、；：？！“”‘’（）《》【】「」『』…—～·％＋－×÷＝＜＞０１２３４５６７８９　←↑→↓★☆●○■□▲△▼▽◀▶◆◇ⅠⅡⅢ一二三四五六七八九十百千万亿零年月日时分秒')
    skip_parts = {'icon-lab', 'compare-demo', 'concept-demo', 'crossroads-demo', 'face-demo', 'side-demo', 'liubai-preview', 'polyfork-liubai', 'polyfork-stage1', 'stage1-showcase'}
    skip_files = {'castStudy.ts', 'castGroups.ts', 'moveLab.ts', 'moveLabEntry.ts', 'fightMoves.ts', 'lab.ts', 'tunePanel.ts', 'animPreview.ts', 'movesPreview.ts'}
    def walk_json(v):
        if isinstance(v, str): chars.update(v)
        elif isinstance(v, list):
            for x in v: walk_json(x)
        elif isinstance(v, dict):
            for k, x in v.items(): chars.update(k); walk_json(x)
    def strip_comments(code):
        out, i, n = [], 0, len(code)
        while i < n:
            c = code[i]
            if c in ("'", '"', '\`'):
                q = c; out.append(c); i += 1
                while i < n:
                    ch = code[i]; out.append(ch)
                    if ch == '\\\\' and i + 1 < n: out.append(code[i + 1]); i += 2; continue
                    i += 1
                    if ch == q: break
            elif c == '/' and i + 1 < n and code[i + 1] == '/':
                i += 2
                while i < n and code[i] != '\\n': i += 1
            elif c == '/' and i + 1 < n and code[i + 1] == '*':
                i += 2
                while i + 1 < n and not (code[i] == '*' and code[i + 1] == '/'): i += 1
                i += 2
            else: out.append(c); i += 1
        return ''.join(out)
    for p in (root / 'src').rglob('*'):
        if not p.is_file() or p.name in skip_files or any(part in skip_parts or part.endswith('-demo') for part in p.parts): continue
        if p.suffix == '.json':
            walk_json(json.loads(p.read_text(encoding='utf-8')))
        elif p.suffix in ('.ts', '.js'):
            txt = strip_comments(p.read_text(encoding='utf-8', errors='ignore'))
            txt = re.sub(r'\\\\u\\{([0-9a-fA-F]+)\\}', lambda m: chr(int(m.group(1), 16)), txt)
            txt = re.sub(r'\\\\u([0-9a-fA-F]{4})', lambda m: chr(int(m.group(1), 16)), txt)
            for ch in txt:
                if ord(ch) > 0x7e: chars.add(ch)
    cmap = f.getBestCmap() or {}
    keep = [cp for cp in cmap if chr(cp) in chars]
    opt = subset.Options(); opt.hinting = True; opt.layout_features = ['*']; opt.name_IDs = ['*']; opt.notdef_outline = True
    s = subset.Subsetter(opt); s.populate(unicodes=keep); s.subset(f)
    # Give the TTF a clean single-word ASCII family name ("UBWenKai") so wx.loadFont & Canvas2D match identically on iOS/Android/DevTools
    for rec in f['name'].names:
        if rec.nameID in (1, 4, 6):
            rec.string = 'UBWenKai'.encode(rec.getEncoding())
except Exception as e:
    raise RuntimeError('font subset failed: ' + str(e)) from e
f.flavor = None
out = io.BytesIO()
f.save(out)
sys.stdout.buffer.write(out.getvalue())
`;
// Fail before touching OUT if the font toolchain is missing or conversion produced a non-TTF.
// Python emits the exact file bytes so package selection includes the real subset size.
const converted = new Map();
let assetBytes = 0, voiceCount = 0, voiceSaved = 0;
for (const [to, from] of Object.entries(assets)) {
  if (/\.ttf$/i.test(to) && /\.woff2$/i.test(from)) {
    let ttf;
    try {
      ttf = execFileSync('python', ['-B', '-c', subsetFontPy, ROOT, from], { stdio: 'pipe', maxBuffer: 16 * 1024 * 1024 });
    } catch (e) {
      const detail = String(e.stderr || e.message).trim().slice(-500);
      throw Error('微信字体转换失败 ' + path.basename(from) + '，请检查 Python、fontTools 与 Brotli：' + detail);
    }
    if (ttf.length < 12 || ttf.readUInt32BE(0) !== 0x00010000) throw Error('字体不是有效的 TrueType 文件：' + to);
    converted.set(to, ttf);
  } else if (/^audio\d+\/voice\/.+\.bin$/.test(to)) {
    // Validate with the same decoder as the mini-game, before touching OUT.
    const mp3 = fs.readFileSync(from), packed = deflateRawSync(mp3, { level: 9 });
    if (!mp3.equals(inflateSync(packed))) throw Error('对白还原失败：' + to);
    converted.set(to, packed);
    voiceCount++;
    voiceSaved += mp3.length - packed.length;
  } else if (to === 'i18n/en.bin') {
    const json = Buffer.from(JSON.stringify(JSON.parse(fs.readFileSync(from, 'utf8'))));
    const packed = deflateRawSync(json, { level: 9 });
    if (!json.equals(inflateSync(packed))) throw Error('English pack failed round-trip validation');
    converted.set(to, packed);
    console.log('  英文词表无损压缩节省 ' + kb(json.length - packed.length));
  } else if (/\.json$/i.test(to)) {
    converted.set(to, Buffer.from(JSON.stringify(JSON.parse(fs.readFileSync(from, 'utf8')))));
  }
  assetBytes += converted.get(to)?.length ?? fs.statSync(from).size;
}

console.log('  已逐条还原校验 ' + voiceCount + ' 条对白，节省 ' + kb(voiceSaved));
const rd = f => fs.readFileSync(path.join(ROOT, 'wechat', f), 'utf8');
// (--no-diag: no native error dialog — wechat/glue.js shows the first error in one while the mini-game is still being brought up)
// Split the main bundle into the `engine` code subpackage so the root main package stays tiny (< 0.3 MB, well under WeChat's 4 MB cap).
const makeBoot = stageFiles => `'use strict';\n${A.includes('--no-diag') ? 'var __UB_NO_DIAG = true;\n' : ''}${rd('adapter.js')}\n${rd('glue.js')}\nGameGlobal.__ubStageFiles = ${JSON.stringify(stageFiles)};\nwx.loadSubpackage({\n  name: 'engine',\n  fail: function (e) {\n    console.error('[boot] loadSubpackage engine failed', e);\n    if (wx.showModal) wx.showModal({ title: '加载失败', content: '主程序分包加载失败，请重启小游戏：' + String(e && (e.errMsg || e.message) || e), showCancel: false });\n  }\n});\n`;
const engineGameJs = `'use strict';\nvar __e = GameGlobal.__ubEnv || {};\nvar document = __e.document || GameGlobal.document;\nvar WebGL2RenderingContext = __e.WebGL2RenderingContext || GameGlobal.WebGL2RenderingContext;\nvar self = __e.self || GameGlobal.self || GameGlobal;\nvar navigator = __e.navigator || GameGlobal.navigator;\nvar performance = __e.performance || GameGlobal.performance;\nvar localStorage = __e.localStorage || GameGlobal.localStorage;\nvar atob = __e.atob || GameGlobal.atob;\nvar fetch = __e.fetch || GameGlobal.fetch;\n${bundle}`;

// Work with actual compressed asset sizes before writing OUT. Keep the title, hideout and
// every encodable boss arena. One-exit story rooms take priority over gauntlet-only forks.
// Every chapter uses its camp twice. Within a tier keep small rooms first to fit more maps.
const MB = 1024 * 1024, MAX_SC_PKG = 3.6 * MB;
function priority(key) {
  if (key === 'title-snow' || key === 'yard' || BOSS_IDS.has(key.split('-')[1])) return 0;
  if (/^map-(crossroads|nr1_cartway|yard_[1-5]|nr[1-4]_calm)-/.test(key)) return 1;
  return key.endsWith('-1') ? 2 : 3;
}
const scenes = new Map(), dropped = [], packedBosses = new Set();
const candidates = rawBins.map(({ name, data }) => {
  if (data.length < 8 || data.readUInt32LE(0) !== 0x314b4255 || data.readUInt32LE(4) > data.length - 8)
    throw Error('预烘焙文件格式异常：' + name);
  const key = name.slice(0, -4);
  return { name, data, key, rank: priority(key) };
}).sort((a,b) => a.rank - b.rank || a.data.length - b.data.length || a.name.localeCompare(b.name));
// Reserve 0.2 MiB for upload headroom plus 4 KiB for manifests, package stubs and the blank PNG.
let remaining = Math.floor(29.8 * MB) - 4096 - assetBytes - Buffer.byteLength(engineGameJs) - Buffer.byteLength(makeBoot({}));
let scIdx = 1, scBytes = 0;
for (const { name, data, key, rank } of candidates) {
  if (data.length > MAX_SC_PKG) {
    if (rank === 0) throw Error('关键场景超过预烘焙分包上限：' + name);
    dropped.push(key);
    continue;
  }
  const title = key === 'title-snow';
  const idx = title ? 0 : scBytes + data.length > MAX_SC_PKG ? scIdx + 1 : scIdx;
  const to = 'scenery' + idx + '/' + name;
  const cost = data.length + Buffer.byteLength(JSON.stringify({ [key]: to })) - (scenes.size ? 1 : 2);
  if (remaining < cost) {
    if (rank === 0) throw Error('微信包无法容纳全部关键场景，需精简其它资源：' + name);
    dropped.push(key);
    continue;
  }
  if (!title) {
    scBytes = idx === scIdx ? scBytes + data.length : data.length;
    scIdx = idx;
  }
  remaining -= cost;
  scenes.set(key, { to, data });
  const id = key.split('-')[1];
  if (BOSS_IDS.has(id)) packedBosses.add(id);
}
console.log('  保留预烘焙场景 ' + scenes.size + '/' + rawBins.length + '，其中首领场：' + [...packedBosses].sort().join('、'));
const missingBosses = [...BOSS_IDS].filter(id => !packedBosses.has(id));
if (missingBosses.length) console.warn('  无预烘焙文件，运行时现场拼的首领场：' + missingBosses.join('、'));
if (dropped.length) console.log('  为控制总包体积，' + dropped.length + ' 张地图改为后台分帧生成：' + dropped.join('、'));
const stageFiles = Object.fromEntries([...scenes].map(([key, file]) => [key, file.to]));
const bootGameJs = makeBoot(stageFiles);
// 11-18: the upload refused game.js for a `?.` (「invalid file: game.js, 122:12 SyntaxError: Unexpected token .」): every JS file must be
// ES2015 (vite's wechat target is es2015; wechat/*.js are written by hand) — parse both scripts and stop before touching the project
// folder if either isn't (--no-syntax-check to skip)
if (!A.includes('--no-syntax-check')) {
  const { parse } = await import('acorn');
  for (const [label, src] of [['game.js', bootGameJs], ['engine/game.js', engineGameJs]]) {
    try { parse(src, { ecmaVersion: 2015, sourceType: 'script', allowReturnOutsideFunction: true }); }
    catch (e) {
      const ln = src.split('\n')[(e.loc ? e.loc.line : 1) - 1] || '', c = e.loc ? e.loc.column : 0;
      console.error(`${label} 不是 ES2015（微信上传会拒）：${e.message}\n  …${ln.slice(Math.max(0, c - 80), c + 80)}…`); process.exit(1);
    }
  }
  console.log('  game.js + engine/game.js 按 ES2015 解析通过');
}

// 2. the project folder (the old appid survives)
let appid = 'touristappid';
try { appid = JSON.parse(fs.readFileSync(path.join(OUT, 'project.config.json'), 'utf8')).appid || appid; } catch { /* a new folder */ }
// (11-18: the folder may be open in the WeChat devtools — Windows won't remove an open directory (EPERM): clear what's inside instead,
// best effort, and write over it; the devtools pick the new files up)
fs.mkdirSync(OUT, { recursive: true });
for (const e of fs.readdirSync(OUT)) { if (e === 'project.config.json' || e === 'project.private.config.json') continue; try { fs.rmSync(path.join(OUT, e), { recursive: true, force: true }); } catch (err) { console.log(`  （没删掉 ${e}：${err.code}，直接覆盖）`); } }
fs.writeFileSync(path.join(OUT, 'game.js'), bootGameJs);
fs.mkdirSync(path.join(OUT, 'engine'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'engine', 'game.js'), engineGameJs);
// act-179: 1x1 transparent PNG (67 bytes) for WeChat wx.createGameClubButton transparent hitbox overlay (avoids Android rgba black-box bug)
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
try { fs.rmSync(path.join(OUT, 'assets', 'vox'), { recursive: true, force: true }); } catch { /* best effort */ }
try { fs.rmSync(path.join(OUT, 'assets', 'portraits'), { recursive: true, force: true }); } catch { /* best effort */ }
fs.writeFileSync(path.join(OUT, 'assets', 'px_blank.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIAAAUAAeImBZsAAAAASUVORK5CYII=', 'base64'));
const subs = new Set(['engine']);
for (const { to, data } of scenes.values()) {
  const dst = path.join(OUT, to);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, data);
  if (!to.startsWith('assets/')) subs.add(to.split('/')[0]);
}
for (const [to, from] of Object.entries(assets)) {
  const dst = path.join(OUT, to); fs.mkdirSync(path.dirname(dst), { recursive: true });
  if (converted.has(to)) fs.writeFileSync(dst, converted.get(to));
  else fs.copyFileSync(from, dst);
  const top = to.split('/')[0]; if (/^audio\d+$/.test(top) || top === 'fonts' || top === 'i18n' || top === 'engine') subs.add(top);   // (everything but assets/ is a subpackage)
}
const subpackages = [...subs].sort().map(n => ({ name: n, root: n + '/' }));
for (const s of subpackages) if (s.name !== 'engine') fs.writeFileSync(path.join(OUT, s.name, 'game.js'), `'use strict';\n`);
fs.writeFileSync(path.join(OUT, 'game.json'), JSON.stringify({ deviceOrientation: 'landscape', showStatusBar: false, ...(HP ? { iOSHighPerformance: true } : {}), ...(HP_PLUS ? { 'iOSHighPerformance+': true } : {}), subpackages }, null, 2) + '\n');
fs.writeFileSync(path.join(OUT, 'project.config.json'), JSON.stringify({
  description: `不见刀 · ${TAG} 微信小游戏试玩`, projectname: 'unseen-blade-wechat', compileType: 'game', appid, libVersion: '3.9.0',
  setting: { es6: false, minified: false, postcss: false, enhance: false, uploadWithSourceMap: false },
  packOptions: { ignore: [{ type: 'file', value: '试玩说明.txt' }] },
}, null, 2) + '\n');
fs.writeFileSync(path.join(OUT, '试玩说明.txt'), [
  `不见刀 · 微信小游戏试玩包（${TAG}）`, '',
  '微信开发者工具 → 小游戏 → 导入项目，选择本目录。',
  '本地编译可使用测试号。手机扫码预览时请填入你有开发权限的微信小游戏 AppID（填过的下次打包会保留）。',
  '进入战斗后，砍中敌人、见切和受击会请求手机震动。也可在暂停菜单「设置」点「试一下震动」。',
  '暂停菜单「设置」里有「画质」：自动 / 高 / 中 / 低。自动按机型选，帧率一直偏低会自己降一档。',
  '音频随包提供，按需加载各分包。微信版使用原生音频节点，房间混响取决于运行时支持；自定义正文不支持时用设备字体。', '',
].join('\r\n'));

// 3. sizes (the main package is everything outside the subpackages)
let main = 0; for (const e of fs.readdirSync(OUT, { withFileTypes: true })) { const p = path.join(OUT, e.name); if (subs.has(e.name)) continue; main += e.isDirectory() ? size(p) : fs.statSync(p).size; }
console.log(`微信小游戏工程：${OUT}`);
console.log(`  主包 ${kb(main)}（game.js ${kb(fs.statSync(path.join(OUT, 'game.js')).size)}）`);
for (const s of subpackages) console.log(`  分包 ${s.name} ${kb(size(path.join(OUT, s.name)))}`);
console.log(`  合计 ${kb(size(OUT))}；appid ${appid}；iOS 高性能模式 ${HP ? '开' : '关'}，高性能+ ${HP_PLUS ? '开' : '关'}；云存档 ${CLOUD_URL || '默认 (https://save.sanplay.asia)'}`);
// (11-18: the upload's limits as Cocos 3.8 / the community put them: main package ≤ 4 MB, all packages ≤ 30 MB — over them, stop here
// rather than at the upload; the project folder is already written so it can still be opened and looked at)
{ const total = size(OUT) - (fs.existsSync(path.join(OUT, 'project.private.config.json')) ? fs.statSync(path.join(OUT, 'project.private.config.json')).size : 0);
  const over = [main > 4 * MB && `主包 ${kb(main)} 超过 4 MB`, total > 30 * MB && `合计 ${kb(total)} 超过 30 MB`].filter(Boolean);
  if (over.length) { console.error(`  ⚠ 上传会被拒：${over.join('；')}——把资源挪进分包（tools/wxAssets.ts）`); process.exitCode = 1; } }

// 4. the zip (Python's zipfile writes UTF-8 names with the flag set, so the Chinese folder name survives on any unzip)
if (ZIP) {
  const py = `import zipfile,os,sys\nsrc,dst=sys.argv[1],sys.argv[2]\nbase=os.path.dirname(src)\nwith zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED) as z:\n  for d,_,fs in os.walk(src):\n    for f in fs:\n      if f=='project.private.config.json': continue\n      p=os.path.join(d,f); z.write(p,os.path.relpath(p,base))\n`;   // (the devtools' own per-machine settings stay out)
  try { fs.rmSync(ZIP, { force: true }); execFileSync('python', ['-c', py, OUT, ZIP], { stdio: 'inherit' }); console.log(`  压缩包 ${ZIP}（${kb(fs.statSync(ZIP).size)}）`); }
  catch (e) { console.log('  （没打压缩包：' + (e && e.message) + '）'); }
}
