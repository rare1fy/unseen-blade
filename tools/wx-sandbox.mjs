// Boot a WeChat build in a dedicated worker without a browser DOM.
// node tools/wx-sandbox.mjs <wxProjectDir> <outDir> [worker JS to evaluate after boot, promises allowed]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './cdp.mjs';

const [, , PROJ, OUT, EV = ''] = process.argv;
if (!PROJ || !OUT) throw Error('usage: node tools/wx-sandbox.mjs <wxProjectDir> <outDir> [eval]');
const ROOT = fs.realpathSync(PROJ);
const SB = fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'wechat', 'sandbox'));
const timeout = Number(process.env.WX_SANDBOX_TIMEOUT_MS || 90000);
if (!Number.isFinite(timeout) || timeout <= 0) throw Error('Invalid WX_SANDBOX_TIMEOUT_MS');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.json': 'application/json', '.mp3': 'audio/mpeg', '.ttf': 'font/ttf', '.bin': 'application/octet-stream' };
function resolveFile(url) {
  const p = decodeURIComponent(new URL(url, 'http://localhost').pathname);
  const project = p.startsWith('/proj/');
  if (!project && p !== '/sandbox.html' && p !== '/worker.js') return;
  const name = p.slice(project ? 6 : 1);
  if (/[\\:\x00]/.test(name) || name.split('/').some(part => !part || part.startsWith('.'))) return;
  if (project && !/^(game\.js(on)?|(?:assets|audio\d+|engine|fonts|i18n|scenery\d+)\/.+)$/.test(name)) return;
  const root = project ? ROOT : SB;
  const file = fs.realpathSync(path.resolve(root, name));
  const rel = path.relative(root, file);
  if (path.isAbsolute(rel) || rel.split(path.sep)[0] === '..' || !fs.statSync(file).isFile()) return;
  return file;
}

const srv = http.createServer((req, res) => {
  let file;
  if (req.method === 'GET' && req.headers.host === '127.0.0.1:' + srv.address().port) {
    try { file = resolveFile(req.url); } catch { /* malformed URL or unknown file */ }
  }
  if (!file) { res.writeHead(404); return res.end(); }
  res.writeHead(200, {
    'Content-Type': types[path.extname(file)] || 'application/octet-stream',
    'Cache-Control': 'no-store',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; connect-src 'self'",
  });
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
});

fs.mkdirSync(OUT, { recursive: true });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const host = 'http://127.0.0.1:' + srv.address().port;
const log = [];
let br, page;
try {
  br = await launch();
  page = await br.newPage();
  await page.viewport(844, 390, 1, false);
  await page.goto(host + '/sandbox.html', 'window.sb');
  const boot = await page.eval(`sb.boot({gameJs:'game.js',base:'${host}/proj/',w:844,h:390,dpr:2,api:'wx',timeout:${timeout}})`, timeout + 5000);
  log.push('boot ' + JSON.stringify(boot));
  if (!boot?.booted) throw Error(boot?.err || 'Startup failed');
  if (Object.values(boot.before).some(v => v !== 'undefined')) throw Error('Worker unexpectedly exposes DOM APIs');
  const run = code => page.eval('sb.eval(' + JSON.stringify(code) + ')', timeout);
  await sleep(1000);
  if (EV) {
    log.push('eval ' + JSON.stringify(await run(EV)));
    await sleep(500);
  }
  const state = await run(`({
    ready: self.__dhready ?? self.__booted, frames: __dh.frames?.(),
    stats: __dh.stats(), q: __dh.quality?.(), b: __dh.batchStats?.(),
    err: self.__bootError || null, errors: self.__simErrors, loaded: self.__simSubs,
    badShaders: __dh.gfx?.()?.renderer?.info?.programs?.filter(p => p.diagnostics?.runnable === false).length
  })`);
  log.push('stats ' + JSON.stringify(state));
  const png = await page.eval("sb.show(844,390).then(() => document.getElementById('view').toDataURL('image/png'))", timeout);
  if (!png?.startsWith('data:image/png')) throw Error('Snapshot failed');
  fs.writeFileSync(path.join(OUT, 'wx.png'), Buffer.from(png.split(',')[1], 'base64'));
  if (!state.ready || state.err || state.errors.length || state.badShaders) throw Error('Sandbox reported runtime errors');
} catch (e) {
  log.push('ERR ' + (e?.stack || e));
  process.exitCode = 1;
} finally {
  if (page) {
    log.push(...page.logs.slice(-20));
    await page.close();
  }
  await br?.close();
  srv.close();
  srv.closeAllConnections();
  const report = log.join('\n') + '\n';
  fs.writeFileSync(path.join(OUT, 'log.txt'), report);
  // The shared CDP helper leaves deadline timers alive after successful evaluations.
  process.stdout.write(report, () => process.exit(process.exitCode || 0));
}
