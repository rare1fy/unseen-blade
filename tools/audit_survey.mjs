// 场景 / 地图 / 关卡巡检：每张定死的屋子重开页面，拍三张——
//   <id>_a 开打 4 秒后的游戏镜头（出生点）  <id>_n 把她挪到北三分之一处的游戏镜头（看北墙和远景）  <id>_t 俯视全图（去雾，带场外一圈）
//   <id>.json：场地、出口、机关件、敌人数、绘制次数和三角面、时段天气
// 用法：node tools/audit_survey.mjs <baseUrl> <outDir> <id,id,...|@all|@shard:i/n> [force]
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';

const [, , base = 'http://127.0.0.1:5311/', outDir = 'out/audit', which = '@all', ...flags] = process.argv;
const force = flags.includes('force');
const src = readFileSync(new URL('../src/present/asm/roomMaps.ts', import.meta.url), 'utf8');
const maps = [...src.matchAll(/id: '([a-z0-9_]+)', name: '([^']+)', locale: '([a-z0-9_]+)', kind: '(fight|boss|calm)'/g)].map(m => ({ id: m[1], name: m[2], locale: m[3], kind: m[4] }));
let ids = maps.map(m => m.id);
const sh = /^@shard:(\d+)\/(\d+)$/.exec(which);
if (sh) ids = ids.filter((_, i) => i % +sh[2] === +sh[1]); else if (which !== '@all') ids = which.split(',');
mkdirSync(outDir, { recursive: true });
const seed = `(()=>{let s=20261205;Math.random=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296};return 1})()`;
const info = `(()=>{const a=__dh.act(),h=a.hero,st=__dh.stats?__dh.stats():null,sp=a.arena&&a.arena.shape;let pz=[];try{pz=(__dh.puzzle()||[]).map(p=>({kind:p.kind,state:p.state,x:p.x!=null?+(+p.x).toFixed(1):undefined,z:p.z!=null?+(+p.z).toFixed(1):undefined}))}catch(e){pz=['ERR '+e.message]}
  return {phase:a.phase,region:a.region,room:a.room,locale:a.locale,time:a.spec&&a.spec.time,weather:a.spec&&a.spec.weather,exits:a.spec&&a.spec.exits,box:sp&&sp.box,hero:h?[+h.pos.x.toFixed(2),+h.pos.z.toFixed(2)]:null,foes:a.foes?a.foes.map(f=>f.d&&f.d.id||f.id||'?'):[],puzzle:pz,stats:st}})()`;
// 俯视：相机在场地正上方略偏南，去雾、拉远裁面；HUD 关掉
const topCam = `(()=>{const a=__dh.act(),b=a.arena.shape.box,cx=(b.x0+b.x1)/2,cz=(b.z0+b.z1)/2,dx=b.x1-b.x0,dz=b.z1-b.z0;
  const H=Math.max((dz+15)/0.536,(dx+12)/0.953);const g=__dh.gfx();window.__auditFog=()=>{const s=__dh.worldScene();if(s&&s.fog){if(s.fog.density!=null)s.fog.density=0;if(s.fog.far!=null){s.fog.near=9e4;s.fog.far=9e5}}};
  __auditFog();a.hud.on=false;__dh.cam([cx,H,cz+H*0.10],[cx,0,cz],30);return {H:+H.toFixed(1),dx:+dx.toFixed(1),dz:+dz.toFixed(1)}})()`;
for (const id of ids) {
  const m = maps.find(q => q.id === id); if (!m) { console.log('unknown', id); continue; }
  if (!force && existsSync(`${outDir}/${id}_t.png`)) { console.log('skip', id); continue; }
  const ready = m.kind === 'calm' ? `!!__dh.act().hero && !!__dh.act().arena && __dh.act().phase!=='leaving'` : `__dh.act().phase==='fight' && __dh.act().foes && __dh.act().foes.length>0`;
  const acts = [{ waitFor: 'window.__dhready && window.__dh', ms: 120000 }, { wait: 400 }, { eval: seed },
    { eval: `(()=>{const a=__dh.act();a.god=true;return JSON.stringify(__dh.room('${id}'))})()` },
    { waitFor: ready, ms: 90000 },
    { eval: `(()=>{const a=__dh.act();a.hero.inv=9999;if(a.duel)a.duel.arrowRoomN=9;return 1})()` }, { wait: 4200 }, { shot: `${id}_a` }, { json: info, file: `${id}.json` },
    // 北三分之一：找一个能站的格子（从北 30% 处往南找），挪过去
    { eval: `(()=>{const a=__dh.act(),b=a.arena.shape.box,g=a.grid;const cx=(b.x0+b.x1)/2;let best=null;for(let k=0.28;k<0.7&&!best;k+=0.04){const z=b.z0+(b.z1-b.z0)*k;for(const dx of [0,2,-2,4,-4,6,-6,8,-8]){const x=cx+dx;try{if(!g||g.walkable?g.walkable(x,z):(g.isFloor?g.isFloor(x,z):true)){best=[x,z];break}}catch(e){best=[x,z];break}}}
      if(!best)best=[cx,b.z0+(b.z1-b.z0)*0.35];a.hero.pos.set(best[0],0,best[1]);if(a.hero.a&&a.hero.a.place)a.hero.a.place(a.hero.pos,a.hero.a.yaw);if(a.cam&&a.cam.set)a.cam.set(best[0],0,best[1]);return best})()` },
    { wait: 1800 }, { shot: `${id}_n` },
    { eval: topCam }, { wait: 500 }, { eval: `(()=>{window.__auditFog&&__auditFog();return 1})()` }, { wait: 120 }, { shot: `${id}_t` }];
  const f = `${outDir}/_${id}.actions.json`; writeFileSync(f, JSON.stringify(acts));
  const r = spawnSync(process.execPath, ['tools/cap.mjs', base, `${outDir}/_log_${id}`, f, '1280x720', '1', 'vt'], { encoding: 'utf8', env: { ...process.env } });
  for (const suf of ['_a.png', '_n.png', '_t.png', '.json']) { const p = `${outDir}/_log_${id}/${id}${suf}`; if (existsSync(p)) writeFileSync(`${outDir}/${id}${suf}`, readFileSync(p)); }
  let lg = ''; try { lg = readFileSync(`${outDir}/_log_${id}/log.txt`, 'utf8'); } catch { /* */ }
  const bad = lg.split('\n').filter(l => /EXCEPTION|console\.error|EVAL ERROR|error/i.test(l) && !/favicon/.test(l)).map(l => l.slice(0, 240));
  if (bad.length) writeFileSync(`${outDir}/${id}.errors.txt`, bad.join('\n'));
  console.log(id, existsSync(`${outDir}/${id}_t.png`) ? 'ok' : 'FAILED', bad.length ? `(${bad.length} log lines flagged)` : '');
}
