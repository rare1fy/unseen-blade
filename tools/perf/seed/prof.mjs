// analyze a .cpuprofile: self time top-N, inclusive time for chosen functions, and callers of a named function
import { readFileSync } from 'node:fs';
const [, , file, topN = '40', focus = ''] = process.argv;
const p = JSON.parse(readFileSync(file, 'utf8'));
const nodes = new Map(p.nodes.map(n => [n.id, n]));
const parent = new Map(); for (const n of p.nodes) for (const c of n.children || []) parent.set(c, n.id);
const self = new Map(); const dts = p.timeDeltas; let total = 0;
for (let i = 0; i < p.samples.length; i++) { const dt = dts[i] || 0; total += dt; self.set(p.samples[i], (self.get(p.samples[i]) || 0) + dt); }
const name = n => { const f = n.callFrame; return (f.functionName || '(anon)') + (f.lineNumber >= 0 ? ':' + (f.lineNumber + 1) : ''); };
const bySelf = new Map(), byIncl = new Map();
for (const [id, t] of self) {
  const n = nodes.get(id); const k = name(n); bySelf.set(k, (bySelf.get(k) || 0) + t);
  const seen = new Set(); let cur = id;
  while (cur != null) { const kk = name(nodes.get(cur)); if (!seen.has(kk)) { seen.add(kk); byIncl.set(kk, (byIncl.get(kk) || 0) + t); } cur = parent.get(cur); }
}
const ms = t => (t / 1000).toFixed(0).padStart(7), pc = t => (100 * t / total).toFixed(1).padStart(5) + '%';
const idle = (bySelf.get('(idle)') || 0), prog = (bySelf.get('(program)') || 0), gc = (bySelf.get('(garbage collector)') || 0);
console.log(`total ${ms(total)} ms | idle ${pc(idle)} | (program) ${pc(prog)} | GC ${pc(gc)} | busy JS ${pc(total - idle - prog)}`);
console.log('--- SELF top');
for (const [k, t] of [...bySelf].sort((a, b) => b[1] - a[1]).slice(0, +topN)) console.log(ms(t), pc(t), k);
console.log('--- INCLUSIVE top');
for (const [k, t] of [...byIncl].sort((a, b) => b[1] - a[1]).slice(0, +topN)) console.log(ms(t), pc(t), k);
if (focus) { console.log('--- callers of', focus);
  const callers = new Map();
  for (const [id, t] of self) { let cur = id, hit = false; const chain = []; while (cur != null) { const kk = name(nodes.get(cur)); if (hit) { chain.push(kk); if (chain.length >= 6) break; } else if (kk.startsWith(focus)) hit = true; cur = parent.get(cur); } if (hit) { const k = chain.join(' < '); callers.set(k, (callers.get(k) || 0) + t); } }
  for (const [k, t] of [...callers].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(ms(t), pc(t), k);
}
