// T4 场景观感：同一页里对一间屋连续换几组 mood（__dh.mood(patch)）各拍一张，调光用。
// 用法：node tools/scene_tune.mjs <baseUrl> <outDir> <roomId|yard> <patches.json> [south] [x,z]
//   patches.json = [{ "name": "v1", "mood": { ...Partial<Mood> } }, ...]；第一张 t_base 是不改的原样。
//   可选 [x,z]：把她挪到这个位置再拍（看某个角落）。
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
const [, , base, outDir, id, patchFile, ...rest] = process.argv;
const south = rest.includes('south'), at = rest.find(a => /^-?[\d.]+,-?[\d.]+$/.test(a));
const patches = JSON.parse(readFileSync(patchFile, 'utf8'));
mkdirSync(outDir, { recursive: true });
const seed = `(()=>{let s=20261205;Math.random=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296};return 1})()`;
const acts = [{ waitFor: 'window.__dhready && window.__dh', ms: 120000 }, { wait: 400 }, { eval: seed }];
if (id === 'yard') acts.push({ eval: `(()=>{__dh.yard();return 1})()` }, { waitFor: `__dh.act().phase==='yard' && !!__dh.act().hero`, ms: 60000 }, { wait: 2500 });
else acts.push({ eval: `(()=>{const a=__dh.act();a.god=true;return JSON.stringify(__dh.room('${id}'))})()` },
  { waitFor: `__dh.act().phase==='fight' && __dh.act().foes && __dh.act().foes.length>0`, ms: 90000 },
  { eval: `(()=>{const a=__dh.act();a.hero.inv=9999;if(a.duel)a.duel.arrowRoomN=9;return 1})()` }, { wait: 3600 });
if (at) acts.push({ eval: `(()=>{const a=__dh.act(),[x,z]=[${at}];a.hero.pos.set(x,0,z);a.cam.set(x,0,z);return 1})()` }, { wait: 1200 });
if (south) acts.push({ eval: `(()=>{__dh.stick(0,1,9);return 1})()` }, { wait: 3200 });
acts.push({ shot: `${id}_t_base` }, { json: `JSON.stringify(__dh.mood())`, file: `${id}_mood.json` });
for (const p of patches) acts.push({ eval: `(()=>{__dh.mood(${JSON.stringify(p.mood)});return 1})()` }, { wait: 500 }, { shot: `${id}_t_${p.name}` });
const f = `${outDir}/_${id}.tune.json`; writeFileSync(f, JSON.stringify(acts));
const r = spawnSync(process.execPath, ['tools/cap.mjs', base, outDir, f, '1280x720', '1', 'vt'], { encoding: 'utf8' });
console.log((r.stdout || '').split('\n').filter(l => /EXCEPTION|console\.error|HARNESS|EVAL ERROR|shot/.test(l)).map(l => l.slice(0, 200)).join('\n'));
