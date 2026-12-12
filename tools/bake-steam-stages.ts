// Offline GPU-ready stage baker for Steam / PC (`UBK3` uncompressed 4-byte aligned TypedArrays + pre-baked occGrid).
// Run by tools/build-steam.mjs through vite-node using the exact same room definitions as the game.
// Supports UB_STAGE_OUT (default dist-steam/assets/stages) and UB_STAGE_ONLY=title-snow,yard,... for targeted baking.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { bakeTerrainLight } from '../src/present/scenes/terrainLight';
import { STAGE_PACK_MAGIC_V3 } from '../src/present/scenes/packedStage';

// The HUD allocates a measurement canvas when imported. Baking never draws UI.
Object.assign(globalThis, {
  OffscreenCanvas: class {
    getContext() {
      return {};
    }
  },
});

const { roomDefinition, PRO_ROOM_IN, PRO_BRIDGE_IN, PRO_OUTER_IN, PRO_BOSS_IN } = await import('../src/present/act/show');
const { titleDefinition, compoundTitleDefinition } = await import('../src/present/act/title');
const { bakeOccGridData } = await import('../src/present/scenes/stage');
import { ROOM_MAPS } from '../src/present/asm/roomMaps';
import { REGIONS, NORTH_REGIONS } from '../src/present/act/regions';
import { shadowBake, type ShadowLayout } from '../src/present/engine/shadowTiles';
import { ASM_QA } from '../src/present/asm/assemble';
import { VoxWorld } from '../src/present/look/voxkit';
import { quietBattleGlow } from '../src/present/scenes/battleGlow';
import { Cards } from '../src/present/scenes/cards';
import { CELL } from '../src/present/bestiary/kit';
import { finishBuild } from '../src/present/engine/buildSteps';
import type { SceneDef, Ctx } from '../src/present/scenes/stage';

const out = process.env.UB_STAGE_OUT || path.resolve('dist-steam/assets/stages');
fs.mkdirSync(out, { recursive: true });
ASM_QA.floating = false;

const CORE_STAGE_KEYS = ['title-snow', 'compound-snow', 'yard', 'pro-village', 'pro-bridge', 'pro-outer', 'pro-boss'] as const;
const manifestPath = path.join(out, 'manifest.json');
const onlySet = process.env.UB_STAGE_ONLY
  ? new Set(
      process.env.UB_STAGE_ONLY
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
        .flatMap(s => (s === 'core' ? [...CORE_STAGE_KEYS] : [s])),
    )
  : null;
const wantPack = (key: string) => !onlySet || onlySet.has(key);

const manifest: Record<string, string> = {};
if (onlySet && fs.existsSync(manifestPath)) {
  try {
    Object.assign(manifest, JSON.parse(fs.readFileSync(manifestPath, 'utf8')));
  } catch { /* fresh manifest */ }
}

const ZERO_PAD = Buffer.alloc(4);
// Some set pieces contain live parallax groups or shaders with no UBK3 representation.
class LiveStageRequired extends Error {}

function serializePlainMaterial(mat: THREE.Material) {
  const json = mat.toJSON() as { userData?: { waterMeta?: Record<string, unknown> } };
  const wm = json.userData?.waterMeta;
  if (wm && typeof wm === 'object') {
    json.userData = {
      ...json.userData,
      waterMeta: { kind: wm.kind, width: wm.width, depth: wm.depth, ...(wm.flow ? { flow: wm.flow } : {}) },
    };
  }
  return json;
}

function bakeSteamV3(def: SceneDef, combat: boolean, report?: any) {
  const chunks: Buffer[] = [];
  const ops: unknown[][] = [];
  const meshes: object[] = [];
  let size = 0;
  const terrain: THREE.Mesh[] = [];
  const flora: THREE.Mesh[] = [];
  const shadows = new WeakMap<THREE.Mesh, ShadowLayout>();
  shadowBake.capture = (mesh, layout) => shadows.set(mesh, layout);

  function pushAligned(raw: Buffer | Uint8Array): { start: number; bytes: number } {
    const pad = (4 - (size & 3)) & 3;
    if (pad) {
      chunks.push(ZERO_PAD.subarray(0, pad));
      size += pad;
    }
    const start = size;
    const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
    chunks.push(buf);
    size += buf.byteLength;
    return { start, bytes: buf.byteLength };
  }

  function rawAttribute(name: string, array: Float32Array | Uint16Array | Uint32Array | Int32Array, itemSize: number) {
    const span = pushAligned(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
    return {
      name,
      type: array.constructor.name as 'Float32Array' | 'Uint16Array' | 'Uint32Array' | 'Int32Array',
      itemSize,
      count: array.length,
      start: span.start,
      bytes: span.bytes,
    };
  }

  function add(obj: THREE.Object3D, source = 'plain', cut = false, cutRow?: number) {
    if (obj.userData.stageEffect) {
      ops.push(obj.userData.stageEffect);
      return;
    }
    if (!(obj as THREE.Mesh).isMesh || obj.children.length)
      throw new LiveStageRequired('Unregistered stage effect in ' + def.id + ' ' + obj.type);
    const mesh = obj as THREE.Mesh;
    const mat = mesh.material as THREE.Material;
    const geo = mesh.geometry;
    if (mesh.name === 'shadowTile') {
      geo.dispose();
      return;
    }
    const material = mesh.name === 'flora' ? 'flora' : source;
    if (!cut && material === 'terrain') terrain.push(mesh);
    if (!cut && material === 'flora') flora.push(mesh);
    if (material === 'plain' && !['MeshLambertMaterial', 'MeshStandardMaterial', 'MeshBasicMaterial'].includes(mat.type))
      throw new LiveStageRequired('Unregistered scenery material ' + mat.type);
    mesh.updateMatrix();
    const noShadow = cut && def.kind === '室内';
    const layout = noShadow ? undefined : shadows.get(mesh);
    const rawAttrs = Object.entries(geo.attributes).map(([k, v]) => {
      const ba = v as THREE.BufferAttribute;
      const arr = ba.array;
      if (!(arr instanceof Float32Array || arr instanceof Uint16Array || arr instanceof Uint32Array || arr instanceof Int32Array)) {
        throw Error(`Unsupported geometry attribute type ${arr.constructor.name} for ${k}`);
      }
      return rawAttribute(k, arr, ba.itemSize);
    });
    if (geo.index) {
      const arr = geo.index.array;
      if (!(arr instanceof Uint16Array || arr instanceof Uint32Array)) {
        throw Error(`Unsupported index array type ${arr.constructor.name}`);
      }
      rawAttrs.push(rawAttribute('index', arr, 1));
    }
    const tiles = layout && layout.order && layout.groupOf && layout.groups
      ? {
          tiles: layout.tiles,
          groups: layout.groups,
          order: rawAttribute('order', layout.order, 1),
          groupOf: rawAttribute('groupOf', layout.groupOf, 1),
          partner: rawAttribute('partner', layout.partner, 1),
        }
      : undefined;
    meshes.push({
      tiles,
      material,
      plain: material === 'plain' ? serializePlainMaterial(mat) : undefined,
      glow: cut ? 2.6 : combat ? 1.35 : (def.mood.glowK ?? 2.6),
      cut,
      ...(cutRow != null ? { cutRow } : {}),
      shadow: noShadow ? false : (mesh.castShadow || !!mesh.userData.shadowTiled),
      receive: noShadow ? false : mesh.receiveShadow,
      order: mesh.renderOrder,
      name: mesh.name,
      matrix: mesh.matrix.toArray(),
      rawAttrs,
    });
    if (!terrain.includes(mesh) && !flora.includes(mesh)) geo.dispose();
  }

  const w = new VoxWorld(CELL, true);
  const cut = new VoxWorld(CELL, true);
  const cutRowWorlds = new Map<number, VoxWorld>();
  const cards = new Cards();
  const addCard = cards.add.bind(cards);
  cards.add = (...args) => {
    ops.push(['card', ...args]);
    return addCard(...args);
  };
  const record = (name: string) => (...args: unknown[]) => { ops.push([name, ...args]); };
  const ctx: Ctx = {
    w,
    cut,
    cutRow(i: number) {
      let rw = cutRowWorlds.get(i);
      if (!rw) { rw = new VoxWorld(CELL, true); cutRowWorlds.set(i, rw); }
      return rw;
    },
    cards,
    light: record('light'),
    flame: record('flame'),
    water: record('water'),
    earthHole: record('earthHole'),
    rune: record('rune'),
    cutEaves: record('cutEaves'),
    ambient: record('ambient'),
    shaft: record('shaft'),
    add: o => add(o),
    onPhase() { throw new LiveStageRequired('Unregistered phase effect in ' + def.id); },
  };
  if (def.buildSteps) finishBuild(def.buildSteps(ctx));
  else def.build(ctx);
  if (combat) quietBattleGlow(w);
  for (const [world, isCut] of [[w, false], [cut, true]] as const) {
    if (!world.cells.size) continue;
    for (const m of world.build({ glow: isCut ? 2.6 : combat ? 1.35 : (def.mood.glowK ?? 2.6), cullNorth: combat && !isCut }))
      add(m, (m.material as THREE.MeshBasicMaterial).isMeshBasicMaterial ? 'glow' : 'terrain', isCut);
    world.cells.clear();
  }
  for (const ri of [...cutRowWorlds.keys()].sort((a, b) => a - b)) {
    const rw = cutRowWorlds.get(ri)!;
    if (!rw.cells.size) continue;
    for (const m of rw.build({ glow: 2.6, cullNorth: false }))
      add(m, (m.material as THREE.MeshBasicMaterial).isMeshBasicMaterial ? 'glow' : 'terrain', true, ri);
    rw.cells.clear();
  }
  const details = report
    ? { placed: report.placed, rejected: report.rejected, empty: report.empty, warnings: report.warnings, lights: report.lights }
    : undefined;
  const field = bakeTerrainLight(terrain, def.mood.moonPos);
  const occData = bakeOccGridData([...terrain, ...flora]);
  for (const mesh of terrain) mesh.geometry.dispose();
  for (const mesh of flora) mesh.geometry.dispose();
  shadowBake.capture = undefined;

  let light;
  if (field) {
    const { depth, ...projection } = field;
    const span = pushAligned(depth);
    light = { ...projection, start: span.start, length: span.bytes };
  }
  let occGrid;
  if (occData) {
    const { grid, ...og } = occData;
    const span = pushAligned(grid);
    occGrid = { ...og, start: span.start, length: span.bytes };
  }

  const metaBuf = Buffer.from(JSON.stringify({ version: 3, ops, meshes, light, occGrid, report: details }), 'utf8');
  const metaPad = (4 - ((8 + metaBuf.length) & 3)) & 3;
  const header = Buffer.alloc(8);
  header.writeUInt32LE(STAGE_PACK_MAGIC_V3, 0);
  header.writeUInt32LE(metaBuf.length, 4);
  const parts = metaPad ? [header, metaBuf, ZERO_PAD.subarray(0, metaPad), ...chunks] : [header, metaBuf, ...chunks];
  const bytes = Buffer.concat(parts);
  const fileName = `${def.pack}.bin`;
  fs.writeFileSync(path.join(out, fileName), bytes);
  manifest[def.pack!] = `./assets/stages/${fileName}`;
  console.log(`  [UBK3] ${def.pack} ${(bytes.length / 1048576).toFixed(2)} MB${occGrid ? ' (+occGrid)' : ''}`);
}

const t0 = Date.now();
console.log(`[steam:bake] Baking GPU-ready UBK3 stages -> ${out}`);

if (wantPack('title-snow')) bakeSteamV3(titleDefinition(1), false);
if (wantPack('compound-snow')) bakeSteamV3(compoundTitleDefinition(), false);

const baseArgs = { isYard: false, room: 0, recent: [], nextRooms: [], viewSpec: null, forceSpec: null, noArena: false } as const;
if (wantPack('yard')) {
  const yard = roomDefinition({ ...baseArgs, isYard: true, recent: [], nextRooms: [], locale: 'ninja_wilds', plan: null });
  bakeSteamV3(yard.def, true);
}
if (wantPack('pro-village')) {
  const proVillage = roomDefinition(PRO_ROOM_IN);
  bakeSteamV3(proVillage.def, true, proVillage.report);
}
if (wantPack('pro-bridge')) {
  const proBridge = roomDefinition(PRO_BRIDGE_IN);
  bakeSteamV3(proBridge.def, true, proBridge.report);
}
if (wantPack('pro-outer')) {
  const proOuter = roomDefinition(PRO_OUTER_IN);
  bakeSteamV3(proOuter.def, true, proOuter.report);
}
if (wantPack('pro-boss')) {
  const proBoss = roomDefinition(PRO_BOSS_IN);
  bakeSteamV3(proBoss.def, true, proBoss.report);
}

const written = new Set<string>();
if (!onlySet || [...onlySet].some(k => k.startsWith('map-'))) {
  for (const [route, list] of [['south', REGIONS], ['north', NORTH_REGIONS]] as const) {
    for (const [region, rg] of list.entries()) {
      for (const m of ROOM_MAPS.filter(map => map.kind === 'boss' ? rg.bossLocale === map.locale : rg.locales.includes(map.locale))) {
        if (onlySet && ![...onlySet].some(key => key.startsWith(`map-${m.id}-`))) continue;
        const plan = { type: m.kind === 'calm' ? 'rest' : m.kind, locale: m.locale, reward: null, waves: [] } as const;
        // Story bosses end the chapter. In the gauntlet only the final boss has no onward gate.
        const exitCounts = m.kind === 'boss' ? (region === list.length - 1 ? [0] : [0, 1]) : [1, 2];
        for (const count of exitCounts) {
          const r = roomDefinition({
            ...baseArgs,
            recent: [],
            nextRooms: Array(count).fill(plan),
            locale: m.locale,
            map: m.id,
            seed: m.seed,
            region,
            route,
            plan: { ...plan, waves: [] },
            regionSpec: rg.spec,
          });
          if (!r.def.pack) throw Error('Missing stage key for ' + m.id);
          if (!wantPack(r.def.pack) || written.has(r.def.pack)) continue;
          try {
            bakeSteamV3(r.def, true, r.report);
          } catch (error) {
            if (!(error instanceof LiveStageRequired)) throw error;
            // Missing manifest keys trigger the same procedural build as the web version.
            shadowBake.capture = undefined;
            delete manifest[r.def.pack];
            console.warn(`  [live] ${r.def.pack}: ${error.message}`);
          }
          written.add(r.def.pack);
        }
      }
    }
  }
}

fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
console.log(`[steam:bake] Done: ${Object.keys(manifest).length} stages in manifest (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
