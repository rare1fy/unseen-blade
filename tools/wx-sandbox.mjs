// 11-18 微信小游戏: boot a built WeChat project (game.js as-is) the way a PHONE runs it — no DOM at all, in a Web Worker with a fake wx
// (wechat/sandbox, copied from pxui's test/sandbox) — and screenshot the canvas. The devtools (a real, read-only document) are
// tools/wx-devtools-sim.mjs. usage: node tools/wx-sandbox.mjs <wxProjectDir> <outDir> [js to eval after boot (may return a promise)]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './cdp.mjs';

const [, , PROJ, OUT, EV = ''] = process.argv;
const SB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'wechat', 'sandbox');
fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = p.startsWith('/proj/') ? path.join(PROJ, p.slice(6)) : path.join(SB, path.basename(p));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  const ext = path.extname(f); res.writeHead(200, { 'Content-Type': { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.json': 'application/json' }[ext] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const host = `http://127.0.0.1:${srv.address().port}`;
const br = await launch();
const log = [];
try {
  const p = await br.newPage(); await p.viewport(844, 390, 1, false); await p.goto(host + '/sandbox.html', 'window.sb');
  const boot = await p.eval(`sb.boot({ gameJs: '${host}/proj/game.js', base: '${host}/proj/', w: 844, h: 390, dpr: 2, api: 'wx' })`, 60000);
  log.push('boot ' + JSON.stringify(boot).slice(0, 600));
  await sleep(6000);
  if (EV) { log.push('eval ' + JSON.stringify(await p.eval(`sb.eval(${JSON.stringify(EV)})`, 30000)).slice(0, 600)); await sleep(5000); }
  log.push('stats ' + JSON.stringify(await p.eval(`sb.eval("JSON.stringify({stats: __dh.stats(), q: __dh.quality(), b: __dh.batchStats(), err: self.__bootError || null})")`, 20000)));
  const png = await p.eval(`sb.show(844, 390).then(() => document.getElementById('view').toDataURL('image/png'))`, 30000);
  if (typeof png === 'string' && png.startsWith('data:image/png')) fs.writeFileSync(path.join(OUT, 'wx.png'), Buffer.from(png.split(',')[1], 'base64'));
  else log.push('snapshot ' + String(png).slice(0, 300));
  log.push('console ' + JSON.stringify((await p.eval('window.__sbLog || null')) ?? null).slice(0, 2000));
} catch (e) { log.push('ERR ' + (e && e.stack || e)); }
finally { await br.close(); srv.close(); fs.writeFileSync(path.join(OUT, 'log.txt'), log.join('\n')); console.log(log.join('\n')); }
