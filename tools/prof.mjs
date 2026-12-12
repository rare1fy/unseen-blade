// CPU profile of a fight room: self time per function (top N), over a few seconds with the bot fighting
// usage: node tools/prof.mjs <url> <outFile.json> [seconds=8] [WxH=844x390] [dpr=3]   (11-18 微信帧率: where a frame's JS goes)
// The room: ?run, then __dh.shape('cloister','hj_village',7) with the bot fighting (god mode). rows = self time per function, files = per source file.
import fs from 'node:fs';
import { launch, sleep } from './cdp.mjs';
const [, , URL, OUT, SEC = '8', SIZE = '844x390', DPR = '3'] = process.argv;
const [W, H] = SIZE.split('x').map(Number);
const br = await launch({ width: W + 20, height: H + 40 });
try {
  const p = await br.newPage(); await p.viewport(W, H, +DPR, false);
  await p.goto(URL, 'window.__dhready', 90000);
  await p.eval(`window.addEventListener('visibilitychange', e => e.stopImmediatePropagation(), true); 1`);
  await sleep(2500);
  await p.eval(`__dh.shape('cloister','hj_village',7); __dh.act().god = true; __dh.bot(true); 1`);
  await sleep(5000);
  await p.send('Profiler.enable'); await p.send('Profiler.setSamplingInterval', { interval: 200 });
  await p.send('Profiler.start'); const f0 = await p.eval('__dh.frames()');
  await sleep(+SEC * 1000);
  const r = await p.send('Profiler.stop'); const f1 = await p.eval('__dh.frames()');
  const prof = r.result.profile, nodes = new Map(prof.nodes.map(n => [n.id, n]));
  const dt = []; for (let i = 0; i < prof.timeDeltas.length; i++) dt.push(prof.timeDeltas[i]);
  const self = new Map();
  prof.samples.forEach((id, i) => { const n = nodes.get(id); const cf = n.callFrame; const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').slice(-2).join('/').split('?')[0]}:${cf.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + (dt[i] || 0)); });
  const total = [...self.values()].reduce((a, b) => a + b, 0), frames = f1 - f0;
  const rows = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([k, us]) => ({ k, msPerFrame: +(us / 1000 / frames).toFixed(3), pct: +(us / total * 100).toFixed(1) }));
  // per-file totals
  const byFile = new Map(); for (const [k, us] of self) { const f = k.split(' ')[1]?.split(':')[0] || '?'; byFile.set(f, (byFile.get(f) || 0) + us); }
  const files = [...byFile.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([f, us]) => ({ f, msPerFrame: +(us / 1000 / frames).toFixed(3), pct: +(us / total * 100).toFixed(1) }));
  const stats = await p.eval('__dh.stats()');
  fs.writeFileSync(OUT, JSON.stringify({ frames, totalMsPerFrame: +(total / 1000 / frames).toFixed(2), stats, files, rows }, null, 1));
  console.log('frames', frames, 'total ms/frame', (total / 1000 / frames).toFixed(2), JSON.stringify(stats));
} finally { await br.close(); }
