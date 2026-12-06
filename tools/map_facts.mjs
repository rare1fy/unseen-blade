// Print factual one-line summaries for maps in src/present/asm/roomMaps.ts.
// Usage:
//   node tools/map_facts.mjs          # all maps
//   node tools/map_facts.mjs <id>     # single map (also prints levelRules check when available)
//   node tools/map_facts.mjs --apply  # rewrite comments above fight/calm entries in roomMaps.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { checkLevelRules } from '../src/present/asm/levelRules.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const MAPS_PATH = resolve(ROOT, 'src/present/asm/roomMaps.ts');

const MARK_ORDER = ['^', '+', '/', ':', '?', 'X', '!', 'b', 'P', 'W', 'r', 'R', '$', '-', 'w', 'u', 'H', 'D', 'G', 'L', 'a', 'm'];
const PIT_CHARS = new Set(['~', '=', '-', ':', 'w', 'R', 'u', 'H']);

export function loadMaps(src = readFileSync(MAPS_PATH, 'utf8')) {
  const m = src.match(/export const ROOM_MAPS:\s*RoomMap\[\]\s*=\s*(\[[\s\S]*?\n\]);/);
  if (!m) throw new Error('Could not locate ROOM_MAPS in roomMaps.ts');
  return new Function('return ' + m[1])();
}

export function formatMapFacts(m) {
  const rows = m.rows;
  const H = rows.length;
  const W = rows[0].length;
  const counts = Object.create(null);
  let hasPit = false;
  const exits = { 北: 0, 西: 0, 东: 0 };

  for (let r = 0; r < H; r++) {
    const row = rows[r];
    for (let c = 0; c < W; c++) {
      const ch = row[c];
      if (PIT_CHARS.has(ch)) hasPit = true;
      counts[ch] = (counts[ch] || 0) + 1;
      if (ch === 'E') {
        if (r === 0) exits['北']++;
        else if (c === 0) exits['西']++;
        else if (c === W - 1) exits['东']++;
      }
    }
  }

  const pitStr = hasPit
    ? `坑:${m.pit ?? 'water'}`
    : (m.pit ? `坑:无(声明${m.pit})` : '坑:无');

  const markParts = [];
  for (const ch of MARK_ORDER) {
    if (counts[ch]) markParts.push(`${ch}×${counts[ch]}`);
  }
  const marksStr = markParts.length ? markParts.join(' ') : '无记号';

  const exitParts = [];
  for (const side of ['北', '西', '东']) {
    if (exits[side] === 1) exitParts.push(side);
    else if (exits[side] > 1) exitParts.push(`${side}×${exits[side]}`);
  }
  const exitStr = exitParts.length ? `出口:${exitParts.join('/')}` : '出口:无';

  return `${m.id}（${m.name}）| ${W}×${H} | ${m.stages}段 | ${pitStr} | ${marksStr} | ${exitStr}`;
}

function applyComments() {
  const src = readFileSync(MAPS_PATH, 'utf8');
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  const maps = loadMaps(src);
  const byId = new Map(maps.map(m => [m.id, m]));
  const lines = src.split(/\r?\n/);

  const startIdx = lines.findIndex(l => l.startsWith('export const ROOM_MAPS:'));
  const endIdx = lines.findIndex(l => l.startsWith('export const MAP_BY_ID:'));
  if (startIdx < 0 || endIdx < 0) throw new Error('Could not locate ROOM_MAPS block');

  const out = lines.slice(0, startIdx);
  let i = startIdx;
  while (i < endIdx) {
    if (lines[i] === '  {') {
      // Collect comment lines right after '  {' up to the '    id:' line
      let j = i + 1;
      while (j < endIdx && /^\s*\/\//.test(lines[j])) j++;
      const idMatch = lines[j] && lines[j].match(/^\s*id:\s*'([^']+)'/);
      if (idMatch) {
        const m = byId.get(idMatch[1]);
        if (m && (m.kind === 'fight' || m.kind === 'calm')) {
          out.push(lines[i]);
          out.push(`    // ${formatMapFacts(m)}`);
          i = j;
          continue;
        }
      }
    }
    out.push(lines[i]);
    i++;
  }
  out.push(...lines.slice(endIdx));
  writeFileSync(MAPS_PATH, out.join(eol), 'utf8');
}

// CLI entry
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2];
  if (arg === '--apply') {
    applyComments();
    console.log('Updated fight/calm comments in src/present/asm/roomMaps.ts');
  } else if (arg) {
    const maps = loadMaps();
    const m = maps.find(x => x.id === arg);
    if (!m) {
      console.error(`Map not found: ${arg}`);
      process.exit(1);
    }
    console.log(formatMapFacts(m));
    const rep = checkLevelRules(m);
    const fmt = (ok, detail) => (ok ? 'PASS' : `FAIL(${detail})`);
    console.log(
      `rules: R5=${fmt(rep.r5.pass, `${rep.r5.violations.length}处`)} ` +
      `R6=${fmt(rep.r6.pass, `${rep.r6.violations.length}片`)} ` +
      `R7=${fmt(rep.r7.pass, `${rep.r7.mirrored}/${rep.r7.total}=${Math.round(rep.r7.ratio * 100)}%`)}`
    );
  } else {
    const maps = loadMaps();
    for (const m of maps) console.log(formatMapFacts(m));
  }
}
