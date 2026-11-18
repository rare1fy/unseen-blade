#!/usr/bin/env node
// 11-18 微信帧率: the same fixed fight room measured under several option sets (__dh.opt / __dh.quality), for tools/cap.mjs:
//   node tools/perf-ab.mjs '[{"opt":{"batch":false}},{"opt":{"batch":true}},{"eval":"__dh.quality(\"mid\")"}]' > out/ab.json
//   node tools/cap.mjs "http://127.0.0.1:<port>/?run" out/ab out/ab.json 844x390 3      → out/ab/ab.json: __dh.perf(150) per set
const sets = JSON.parse(process.argv[2] || '[{}]');
const steps = [{ waitFor: 'window.__dhready', ms: 90000 }, { eval: "window.addEventListener('visibilitychange', e => e.stopImmediatePropagation(), true); 1" }, { wait: 2500 },
  { eval: "__dh.shape('cloister','hj_village',7)" }, { wait: 4000 }];
const js = `(async () => { const out = []; for (const o of ${JSON.stringify(sets)}) { __dh.opt(o.opt || {}); if (o.eval) eval(o.eval); await new Promise(r => setTimeout(r, 600)); const r = await __dh.perf(150); out.push({ set: o, r, stats: __dh.stats() }); } return out; })()`;
steps.push({ json: js, file: 'ab.json' }, { shot: 'ab' });
process.stdout.write(JSON.stringify(steps));
