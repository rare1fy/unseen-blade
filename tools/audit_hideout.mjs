// 据点 + 岔路巡检：全解锁后，把她挪到一串点位各拍一张游戏镜头，再拍两张俯视（全图 / 主院）。
// 用法：node tools/audit_hideout.mjs <baseUrl> <outDir>
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const [, , base = 'http://127.0.0.1:5311/', outDir = 'out/audit_hideout'] = process.argv;
mkdirSync(outDir, { recursive: true });
const PTS = [['center', 0.4, 3.6], ['forge', 0.5, -7.5], ['west_yard', -9.5, 2.5], ['east_garden', 14.0, -4.5], ['se_stove', 9.0, 7.0],
  ['south_gate', 0.4, 12.6], ['south_hub', 0.4, 18.5], ['s0', -4.9, 14.2], ['s1', -14.0, 23.4], ['s1_end', -17.6, 23.4], ['s4_sg', 0.2, 26.8], ['s4_end', -4.6, 27.4], ['sg_end', 4.6, 27.4],
  ['east_hub', 25.6, 0.2], ['s2', 32.0, -4.8], ['s3', 32.0, 4.8],
  ['north_hub', -19.0, -0.7], ['n0', -30.0, -4.6], ['n1', -30.0, 2.7], ['n2', -30.0, 9.2], ['n3', -18.2, -11.0], ['ng', -26.0, -11.0]];
const fog = `(()=>{const s=__dh.worldScene();if(s&&s.fog){if(s.fog.density!=null)s.fog.density=0;}return 1})()`;
const acts = [{ waitFor: 'window.__dhready && window.__dh', ms: 120000 }, { wait: 400 },
  { eval: `(()=>{__dh.allWeapons(true);return 1})()` },
  { eval: `(()=>{__dh.trails('north',4);return 1})()` }, { waitFor: `__dh.act().phase==='yard' && !!__dh.act().hero`, ms: 60000 }, { wait: 800 },
  { eval: `(()=>{__dh.trails('south',5);return 1})()` }, { wait: 1500 }, { eval: `(()=>{__dh.allWeapons(true);return 1})()` }, { wait: 2500 },
  { json: `(()=>{const a=__dh.act();return {phase:a.phase,atmo:a.yardAtmo,stats:__dh.stats()}})()`, file: 'hideout.json' }];
for (const [n, x, z] of PTS) acts.push({ eval: `(()=>{const a=__dh.act();a.hero.pos.set(${x},0,${z});a.hero.a.place(a.hero.pos,a.hero.a.yaw);a.cam.set(${x},0,${z});return 1})()` }, { wait: 1500 }, { shot: `ho_${n}` });
acts.push({ eval: `(()=>{const a=__dh.act();a.hud.on=false;__dh.cam([2,128,5+13],[2,0,5],30);return 1})()` }, { wait: 400 }, { eval: fog }, { wait: 150 }, { shot: 'ho_top_all' },
  { eval: `(()=>{__dh.cam([3,60,-1+6],[3,0,-1],30);return 1})()` }, { wait: 400 }, { eval: fog }, { wait: 150 }, { shot: 'ho_top_yard' },
  { eval: `(()=>{__dh.cam([0,56,22+6],[0,0,22],30);return 1})()` }, { wait: 400 }, { eval: fog }, { wait: 150 }, { shot: 'ho_top_south' },
  { eval: `(()=>{__dh.cam([-27,56,-3+6],[-27,0,-3],30);return 1})()` }, { wait: 400 }, { eval: fog }, { wait: 150 }, { shot: 'ho_top_north' },
  { eval: `(()=>{__dh.cam([31,50,0+5],[31,0,0],30);return 1})()` }, { wait: 400 }, { eval: fog }, { wait: 150 }, { shot: 'ho_top_east' });
const f = `${outDir}/_hideout.actions.json`; writeFileSync(f, JSON.stringify(acts));
const r = spawnSync(process.execPath, ['tools/cap.mjs', base, outDir, f, '1280x720', '1', 'vt'], { encoding: 'utf8' });
console.log((r.stdout || '').slice(-600), 'done');
