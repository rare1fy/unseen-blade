// T4 场景观感：按固定脚本逐张拍定死的屋子（每张图重开页面最稳），用来出「改前 / 改后」对照。
// 用法：node tools/scene_survey.mjs <baseUrl> <outDir> <id,id,...|@all|@fight|@boss|@pick> [south] [vt]
//   每张图：种子化 Math.random → 进屋 → 她站在出生点不动（打不死），敌人自己围上来 → 4.2 秒后拍 <id>_a.png；
//   带 south：再让她往南跑到头，拍 <id>_s.png（查南墙挡画面）。据点用 id = yard。
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';

const [, , base = 'http://127.0.0.1:5291/', outDir = 'out/survey', which = '@pick', ...flags] = process.argv;
const south = flags.includes('south'), vt = !flags.includes('real'), force = flags.includes('force');
const src = readFileSync(new URL('../src/present/asm/roomMaps.ts', import.meta.url), 'utf8');
const maps = [...src.matchAll(/id: '([a-z0-9_]+)', name: '([^']+)', locale: '([a-z0-9_]+)', kind: '(fight|boss|calm)'/g)].map(m => ({ id: m[1], name: m[2], locale: m[3], kind: m[4] }));
export const PICK = ['yard', 'crossroads', 'courtyards', 'palace_road', 'ly_kiln', 'xp_barbican', 'xp_ferry', 'wl_chains', 'wl_barracks', 'cx_study', 'cx_garden', 'nr1_post_road', 'nr2_poison_mire', 'nr3_iron_gate', 'nr4_hangu_wall'];
const ids = which === '@all' ? maps.filter(m => m.kind !== 'calm' && !m.id.startsWith('pro_')).map(m => m.id)
  : which === '@fight' ? maps.filter(m => m.kind === 'fight' && !m.id.startsWith('pro_')).map(m => m.id)
  : which === '@boss' ? maps.filter(m => m.kind === 'boss').map(m => m.id)
  : which === '@pick' ? PICK : which.split(',');
mkdirSync(outDir, { recursive: true });
const seed = `(()=>{let s=20261205;Math.random=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296};return 1})()`;
const info = `(()=>{const a=__dh.act(),h=a.hero,st=__dh.stats?__dh.stats():null;return {phase:a.phase,region:a.region,room:a.room,locale:a.locale,time:a.spec?.time,weather:a.spec?.weather,hero:h?[+h.pos.x.toFixed(2),+h.pos.z.toFixed(2)]:null,foes:a.foes?a.foes.length:0,stats:st}})()`;
const WX = {};
for (const id of ids) {
  if (!force && existsSync(`${outDir}/${id}_a.png`) && (!south || existsSync(`${outDir}/${id}_s.png`))) { console.log('skip', id); continue; }
  const acts = [{ waitFor: 'window.__dhready && window.__dh', ms: 120000 }, { wait: 400 }, { eval: seed }];
  if (id === 'yard' || id === 'yardc') {
    // yard = 醒来的草席旁（近景）；yardc = 把人放到院子正中再拍（看整片地面）
    acts.push({ eval: `(()=>{__dh.yard();return 1})()` }, { waitFor: `__dh.act().phase==='yard' && !!__dh.act().hero`, ms: 60000 });
    if (id === 'yardc') acts.push({ wait: 600 }, { eval: `(()=>{const a=__dh.act();a.hero.pos.set(0.4,0,3.6);return 1})()` });
    acts.push({ wait: 3500 }, { shot: `${id}_a` }, { json: info, file: `${id}.json` });
    if (south) acts.push({ eval: `(()=>{__dh.stick(0,1,6);return 1})()` }, { wait: 1400 }, { shot: `${id}_s` });
  } else {
    acts.push({ eval: `(()=>{const a=__dh.act();a.god=true;return JSON.stringify(__dh.room('${id}'))})()` },
      { waitFor: `__dh.act().phase==='fight' && __dh.act().foes && __dh.act().foes.length>0`, ms: 90000 },
      // 没写死天气的图（十字街）每次进去天气随时间戳变：钉成晴，改前改后才比得了
      ...(WX[id] ? [{ wait: 600 }, { eval: `(()=>{__dh.weather('${WX[id]}');return 1})()` }, { wait: 2500 }, { waitFor: `__dh.act().phase==='fight' && __dh.act().foes && __dh.act().foes.length>0`, ms: 90000 }] : []),
      // (inv > 20: 剧情用的无敌，不闪烁——否则会拍到受击闪烁时她消失的那一帧；arrowRoomN: 这一间不再弹「听弦 · 断箭」，免得镜头被 QTE 接走)
      { eval: `(()=>{const a=__dh.act();a.hero.inv=9999;if(a.duel)a.duel.arrowRoomN=9;return 1})()` }, { wait: 4200 }, { shot: `${id}_a` }, { json: info, file: `${id}.json` });
    // _s：出生点再等 3.6 秒（出生点就在南门里 3 米——改前那批的 _s 也是这个位置）；
    // _w0 / _w：真的走到南墙根，先按原来的镜头下限（离南墙 3.2 米）拍一张，再换成现在的下限拍一张（同一个位置、同一套光）
    if (south) acts.push({ wait: 3600 }, { shot: `${id}_s` }, { json: info, file: `${id}_s.json` },
      { eval: `(()=>{if(__dh.camSouth)__dh.camSouth(3.2);__dh.stick(0,-1,2600);return 1})()` }, { wait: 3400 }, { shot: `${id}_w0` },
      { eval: `(()=>{if(__dh.camSouth)__dh.camSouth(7.0);return 1})()` }, { wait: 1600 }, { shot: `${id}_w` }, { json: info, file: `${id}_w.json` });
  }
  const f = `${outDir}/_${id}.actions.json`; writeFileSync(f, JSON.stringify(acts));
  const r = spawnSync(process.execPath, ['tools/cap.mjs', base, `${outDir}/_log_${id}`, f, '1280x720', '1', ...(vt ? ['vt'] : [])], { encoding: 'utf8', env: { ...process.env } });
  // cap.mjs writes shots into its own out dir; move them up
  for (const suf of ['_a.png', '_s.png', '_w0.png', '_w.png', '.json', '_s.json', '_w.json']) { const p = `${outDir}/_log_${id}/${id}${suf}`; if (existsSync(p)) writeFileSync(`${outDir}/${id}${suf}`, readFileSync(p)); }
  const log = (r.stdout || '').split('\n').filter(l => /EXCEPTION|console\.error|HARNESS|EVAL ERROR|waitFor/.test(l)).map(l => l.slice(0, 220)).join('\n  ');
  console.log(id, existsSync(`${outDir}/${id}_a.png`) ? 'ok' : 'FAILED', '\n  ' + log);
}
