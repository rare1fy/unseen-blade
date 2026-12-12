import { addTerrainCasters, bakeTerrainLight, bakeTerrainLightSteps, stageLighting, type TerrainLight } from './terrainLight';
import { readStagePack, unpackStage, evictStagePack, type BakedOccGrid } from './packedStage';
import { isSteamEdition } from '../../platform/edition';
import { bladeWorking } from './loadingBlade';
import { finishBuild } from '../engine/buildSteps';
import { OPT } from '../engine/perfOpts';
// Stage manager: builds one chapter scene at a time (voxel geometry + its lights, fog, sky, mist, flames, water, runes) and tears
// it down when another is shown. Global lights are shared and re-tinted per scene. Returns an Env-compatible handle (phase2).
import * as THREE from 'three';
import { scene, camera, V3, onUpdate, canvasTex, stageUpdates } from '../engine/world';
import { clock } from '../engine/clock';
import { VoxWorld } from '../look/voxkit';
import { CELL } from '../bestiary/kit';
import { glow } from '../look/toon';
import { toon } from '../look/toon';
import { buildSky, noiseTex, runeTex } from '../look/env';
import { buildPixelSkyRig, type SkyRig, type SkyStyle } from '../look/skyDome';
import { AREA, PLAY } from './props';
import { GRADE } from '../look/post';
import { bindStageWaterShoreMaps, createWaterMesh, WATERU } from '../look/water';
import { Cards, ambientTick, prewarmAmbient, shaft, type Ambient } from './cards';
import { clearVoxelWeather, updateVoxelWeather } from './weatherFx';
import { PALPHA } from '../engine/particles';
import { quietBattleGlow } from './battleGlow';
import { mobileTargets, isTapMini, recoverWorldResolution } from '../look/quality';
import { setFieldMood, type FieldLook } from '../look/fieldLight';

export interface Mood {
  sky: boolean; bg: number; fog: number; fogD: number; hemiSky: number; hemiGround: number; hemiI: number; moon: number; moonI: number; key: number; keyI: number;
  /** the flat ground beyond the built stage */
  earth: number[]; mist?: number; mistA?: number;
  /** optional sky gradient (zenith / middle / horizon) and sun-or-moon disc direction; unset = the chapter-1 night sky */
  skyTop?: number; skyMid?: number; skyHor?: number; skyDisc?: [number, number, number]; skyDiscCol?: [number, number, number];
  /** sky style: default 'classic' (original smooth gradient + soft glowing disc); set `{ mode: 'pixel', ... }` to opt into the banded pixel dome */
  skyStyle?: 'classic' | SkyStyle;
  /** act-266: a user-locked screen (title, opening, cold open, prologue, hideout) — the Dunhuang rig uses main's 12-05 weights for it (look/styleRig.ts DUNHUANG_LOCKED) */
  rigLocked?: boolean;
  fieldLook?: FieldLook;
  /** optional frame exposure (default 1.6, tuned for the chapter-1 night) */
  exposure?: number;
  /** optional bloom threshold for this scene (bright snow or noon light must not bloom; only real glows should) */
  bloomT?: number;
  /** optional strength of glowing cells (default 2.6; the battle uses 1.35) */
  glowK?: number;
  /** optional position of the shadow-casting directional light (default [-6, 14, -10]) */
  moonPos?: [number, number, number];
}
export interface Ctx {
  w: VoxWorld;
  light(p: [number, number, number], color: number, intensity?: number, dist?: number): void;
  flame(p: [number, number, number], color: number, size?: number): void;
  /** a water plane over [x0..x1] × [z0..z1]; y = its height (default −0.05, flush with the floor) */
  water(x0: number, z0: number, x1: number, z1: number, color: number, y?: number): void;
  /** 11-18 屋子形态: the flat ground beyond the stage (at −2 cells) has a hole here, so a pit dug deeper than that shows its depth */
  earthHole?(x0: number, z0: number, x1: number, z1: number): void;
  rune(x: number, y: number, z: number, r: number): void;
  onPhase(f: (k: number) => void): void;
  /** add a ready-made object (e.g. a prebuilt voxel arena mesh) to the stage */
  add(o: THREE.Object3D): void;
  /** dressing cards (grass, vines, webs, decals) collected during build, instanced after it */
  cards: Cards;
  /** the cutaway layer: roofs, ceilings, front walls and the near tops of side walls — everything that would stand between the
   *  camera and the room. Built like w (same cells, same look), but the camera hides it while it looks into the room from above
   *  (every battle view) and shows it again from far away or from below the eaves (exterior shots). Nothing here casts shadow
   *  into the room while hidden. */
  cut: VoxWorld;
  /** per-row cutaway voxel world (row index i along roof ridge); meshed into cutRoot/cutRow<i> with userData.cutRow & userData.box */
  cutRow(i: number): VoxWorld;
  /** the eaves height (metres) of the cutaway: below it the camera is "inside" and the roof stays visible (default 3.5) */
  cutEaves(h: number): void;
  /** drifting ambient particles while this stage is up */
  ambient(a: Ambient): void;
  /** a soft light shaft from above */
  shaft(x: number, z: number, o?: { w?: number; h?: number; color?: number; tilt?: number; yaw?: number; a?: number }): void;
}
export interface SceneDef { id: string; name: string; group: '普通' | '首领' | '节点'; kind: '户外' | '室内' | '地牢' | '洞穴'; blurb: string; mood: Mood; build(c: Ctx): void; buildSteps?(c: Ctx): Generator<void>; pack?: string; report?: object; decorate?(c: Ctx): void; foes?: string[] }

// ------------------------------------------------------------------ shared lights, sky and mist (created once)
const MOON_BASE = new THREE.Vector3();
/** act-19 (user: 「更多不同的天气效果和光影效果」): a lightning flash on a rainy night — the sky light and the moon jump up and fall
 *  back over a few frames (call tickSkyFlash every frame) */
let FLASH = 0, FLASH_BASE: [number, number] | null = null;
export function flashSky(k = 1) { if (!G) return; if (!FLASH_BASE) FLASH_BASE = [G.hemi.intensity, G.moon.intensity]; FLASH = Math.max(FLASH, k); }
export function tickSkyFlash(dt: number) {
  if (!G || !FLASH_BASE) return; FLASH = Math.max(0, FLASH - dt * 4.5); const f = FLASH * FLASH;
  G.hemi.intensity = FLASH_BASE[0] * (1 + 2.6 * f); G.moon.intensity = FLASH_BASE[1] * (1 + 1.6 * f);
  if (FLASH <= 0) { G.hemi.intensity = FLASH_BASE[0]; G.moon.intensity = FLASH_BASE[1]; FLASH_BASE = null; }
}
/** act-19 (2x stage): the moon's shadow box (26 m) follows the view instead of sitting on the origin; snapped to whole shadow texels
 *  so the shadows don't crawl as it moves */
export function followShadow(x: number, z: number, y = 0) {
  if (!G) return; const m = G.moon, step = 26 / m.shadow.mapSize.x * 4, sx = Math.round(x / step) * step, sz = Math.round(z / step) * step, sy = Math.round(y);
  m.position.set(MOON_BASE.x + sx, MOON_BASE.y + sy, MOON_BASE.z + sz); m.target.position.set(sx, sy, sz);
}
/** the shared sky dome (11-20 大地图: it follows the camera there — the map is far bigger than its 180 m) */
export const skyDome = () => globals().sky;
/** True only when a mood explicitly opts into the banded pixel sky dome (`skyStyle.mode === 'pixel'`). Default is classic sky. */
export function isPixelSkyStyle(style?: Mood['skyStyle']): boolean {
  return typeof style === 'object' && style !== null && style.mode === 'pixel';
}
let G: { hemi: THREE.HemisphereLight; moon: THREE.DirectionalLight; key: THREE.DirectionalLight; sky: THREE.Mesh; skyMat: THREE.ShaderMaterial; classicSky: THREE.Mesh; classicSkyMat: THREE.ShaderMaterial; skyRig: SkyRig | null; mist: THREE.Mesh[] } | null = null;
function globals() {
  if (G) return G;
  const hemi = new THREE.HemisphereLight(0x5a6098, 0x1a1418, 0.95); scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xb8c4ff, 2.6); moon.position.set(-6, 14, -10); moon.castShadow = true;
  // phones (touch and no fine pointer at all): half the shadow map — the shadow pass is a big share of a phone's frame (act-17)
  let phone = false; try { const n = globalThis.navigator as Navigator | undefined; phone = !!n && (n.maxTouchPoints ?? 0) > 0 && !(globalThis.matchMedia?.('(any-pointer: fine)').matches ?? true); } catch { /* old browsers: a computer */ }
  moon.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048); Object.assign(moon.shadow.camera, { left: -13, right: 13, top: 14, bottom: -12, near: 1, far: 50 }); moon.shadow.bias = phone ? -0.0012 : -0.0006; moon.shadow.normalBias = phone ? 0.045 : 0.02;
  scene.add(moon); scene.add(moon.target); MOON_BASE.copy(moon.position);
  const key = new THREE.DirectionalLight(0xffd2a8, 0.9); key.position.set(5, 8, 10); scene.add(key);
  const classicSkyMat = buildSky(), classicSky = scene.children.find(o => (o as THREE.Mesh).material === classicSkyMat) as THREE.Mesh;
  classicSky.name = 'classicSkyDome';
  const nt = noiseTex(), mist: THREE.Mesh[] = [];
  // the ground mist thins out over the battle floor and thickens toward the edges (sized 84×84 to cover W/L/XL stages seamlessly)
  const clearCentre = canvasTex(64, 64, g => { const gr = g.createRadialGradient(32, 32 + 64 * (2 / 84), 0, 32, 32 + 64 * (2 / 84), 32); gr.addColorStop(0, '#404040'); gr.addColorStop(0.24, '#404040'); gr.addColorStop(0.55, '#ffffff'); gr.addColorStop(1, '#ffffff'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
  for (let i = 0; i < 3; i++) {
    const m = new THREE.MeshBasicMaterial({ map: nt.clone(), alphaMap: clearCentre, color: 0x5a5c8c, transparent: true, opacity: 0.08, depthWrite: false, fog: true });
    (m.map as THREE.Texture).wrapS = (m.map as THREE.Texture).wrapT = THREE.RepeatWrapping; (m.map as THREE.Texture).repeat.set(3 + i, 3 + i); (m.map as THREE.Texture).needsUpdate = true;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(84, 84), m); p.rotation.x = -Math.PI / 2; p.position.set(0, 0.2 + i * 0.25, -2); p.renderOrder = 3; scene.add(p); mist.push(p);
  }
  onUpdate((_dt, rdt) => mist.forEach((p, i) => { const map = (p.material as THREE.MeshBasicMaterial).map!; map.offset.x += rdt * (0.006 + i * 0.003); map.offset.y += rdt * 0.003 * (i % 2 ? 1 : -1); }));
  return (G = { hemi, moon, key, sky: classicSky, skyMat: classicSkyMat, classicSky, classicSkyMat, skyRig: null, mist });
}

function earthTex(cols: number[]) {
  const S = 64, c = cols.map(x => '#' + new THREE.Color(x).getHexString());
  const t = canvasTex(S, S, g => { for (let y = 0; y < S; y += 8) for (let x = 0; x < S; x += 8) { const r = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1; g.fillStyle = c[r < 0.6 ? 0 : r < 0.85 ? 1 % c.length : 2 % c.length]; g.fillRect(x, y, 8, 8); } });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.repeat.set(140 / (64 * CELL), 140 / (64 * CELL));
  return t;
}

export interface Stage {
  def: SceneDef; root: THREE.Group; phase2(k: number): void; dispose(): void;
  /** the stage's own point lights (scene transitions fade them) and a multiplier on all of them (1 = as built) */
  lights: THREE.Light[]; dim: number;
  /** ordered per-row cutaway groups under cutRoot (each carries userData.cutRow and userData.box) */
  readonly cutRows: THREE.Group[];
  /** Fast 64×64 static-occluder heightmap query: true when a wall/tree/pillar stands between (x,y,z) and camera. */
  isOccluded?(x: number, y: number, z: number, camX: number, camY: number, camZ: number): boolean;
  /** Fast 64×64 static-occluder height query (metres): returns tallest static terrain/flora voxel at (wx, wz) for cutscene camera clarity. */
  occHeightAt?(wx: number, wz: number): number;
  /** the same heightmap read directly: the tallest static scenery (m, 0 = none above knee height) around (x, z) — a staged
   *  camera checks its own sightline with it (A19 大招收招镜头); same query as occHeightAt */
  occHeight?(x: number, z: number): number;
  /** 28n: Lazy read-only query of real solid ground height (m) at (wx, wz) from built stage geometry + earthHoles; null = pit/water/cliff/void. */
  entryGroundAt?(wx: number, wz: number): number | null;
  /** 28n: Lazy read-only query of real built static wall/masonry top height (m) at (wx, wz) from stageTerrain meshes (excludes flora/trees/water). */
  entryWallHeightAt?(wx: number, wz: number): number;
}

const OCC_N = 64;
export function bakeOccGridData(meshes: THREE.Mesh[]): BakedOccGrid | null {
  const cX0 = PLAY.x0 - 8, cX1 = PLAY.x1 + 8, cZ0 = PLAY.z0 - 8, cZ1 = PLAY.z1 + 8;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const m of meshes) {
    const p = m.geometry.getAttribute('position');
    if (!p || !p.count) continue;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y <= 0.65) continue;
      const x = p.getX(i), z = p.getZ(i);
      if (x < cX0 || x > cX1 || z < cZ0 || z > cZ1) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
  }
  if (!Number.isFinite(x0)) return null;
  const pad = 1.0;
  x0 -= pad; x1 += pad; z0 -= pad; z1 += pad;
  const invX = (OCC_N - 1) / Math.max(1, x1 - x0);
  const invZ = (OCC_N - 1) / Math.max(1, z1 - z0);
  const grid = new Uint8Array(OCC_N * OCC_N);
  for (const m of meshes) {
    const g = m.geometry, p = g.getAttribute('position'), idx = g.index;
    if (!p || !idx) continue;
    const arr = idx.array;
    for (let i = 0; i < arr.length; i += 3) {
      const a = arr[i], b = arr[i + 1], c = arr[i + 2];
      const maxY = Math.max(p.getY(a), p.getY(b), p.getY(c));
      if (maxY <= 0.65) continue;
      const ax = p.getX(a), bx = p.getX(b), cx = p.getX(c);
      const az = p.getZ(a), bz = p.getZ(b), cz = p.getZ(c);
      if (Math.max(ax, bx, cx) < x0 || Math.min(ax, bx, cx) > x1 || Math.max(az, bz, cz) < z0 || Math.min(az, bz, cz) > z1) continue;
      const q = Math.min(255, Math.ceil(maxY * 20));
      const gx0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) * invX));
      const gx1 = Math.min(OCC_N - 1, Math.ceil((Math.max(ax, bx, cx) - x0) * invX));
      const gz0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) * invZ));
      const gz1 = Math.min(OCC_N - 1, Math.ceil((Math.max(az, bz, cz) - z0) * invZ));
      for (let gz = gz0; gz <= gz1; gz++) {
        const row = gz * OCC_N;
        for (let gx = gx0; gx <= gx1; gx++) {
          if (q > grid[row + gx]) grid[row + gx] = q;
        }
      }
    }
  }
  return { n: OCC_N, x0, z0, invX, invZ, grid };
}
function makeOccQuery(data: BakedOccGrid) {
  const { n, x0, z0, invX, invZ, grid } = data;
  const sampleMax = (wx: number, wz: number) => {
    const gx = Math.round((wx - x0) * invX), gz = Math.round((wz - z0) * invZ);
    if (gx < 0 || gx >= n || gz < 0 || gz >= n) return 0;
    let best = grid[gz * n + gx];
    if (gx > 0) best = Math.max(best, grid[gz * n + gx - 1]);
    if (gx + 1 < n) best = Math.max(best, grid[gz * n + gx + 1]);
    if (gz > 0) best = Math.max(best, grid[(gz - 1) * n + gx]);
    if (gz + 1 < n) best = Math.max(best, grid[(gz + 1) * n + gx]);
    return best * 0.05;
  };
  const isOccluded = (x: number, y: number, z: number, camX: number, camY: number, camZ: number) => {
    const dx = camX - x, dy = camY - (y + 1.05), dz = camZ - z;
    // Sample 9 points from ~0.5m to ~11m toward the camera (covers walls, pillars, trees, and south eaves)
    for (let s = 1; s <= 9; s++) {
      const t = s * 0.075;
      const h = sampleMax(x + dx * t, z + dz * t);
      if (h > y + 0.55 && h >= y + 1.05 + dy * t - 1.15) return true;
    }
    return false;
  };
  return { isOccluded, heightAt: sampleMax };
}
function buildOccQuery(meshes: THREE.Mesh[]) {
  const data = bakeOccGridData(meshes);
  return data ? makeOccQuery(data) : null;
}

interface EntrySurfaceQuery {
  groundAt(wx: number, wz: number): number | null;
  wallHeightAt(wx: number, wz: number): number;
}

/** 28n: Build a fast lazy 0.25m-resolution ground & wall height grid strictly from built static terrain meshes + earthHoles. */
function buildEntrySurfaceQuery(
  root: THREE.Group,
  surfaces: THREE.Mesh[],
  holes: ReadonlyArray<readonly [number, number, number, number]>,
): EntrySurfaceQuery {
  const STEP = 0.25;
  const x0 = PLAY.x0 - 6.0;
  const x1 = PLAY.x1 + 6.0;
  const z0 = PLAY.z0 - 6.0;
  const z1 = PLAY.z1 + 6.0;
  const nx = Math.max(8, Math.ceil((x1 - x0) / STEP) + 1);
  const nz = Math.max(8, Math.ceil((z1 - z0) / STEP) + 1);
  const inv = 1 / STEP;
  const groundTop = new Float32Array(nx * nz).fill(Number.NaN);
  const wallTop = new Float32Array(nx * nz).fill(0);

  root.updateMatrixWorld(true);
  const groundMeshes: THREE.Mesh[] = [];
  const terrainSet = new Set<THREE.Object3D>(surfaces);
  root.traverse(obj => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    if (m.name === 'earth' || m.name === 'shadowTile' || m.name === 'flora' || m.name === 'cards') return;
    if (m.userData?.stageFlora || m.userData?.isWater) return;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (!mat) return;
    if ((mat as THREE.Material).transparent) return;
    if ((mat as THREE.ShaderMaterial).isShaderMaterial) return;
    const isVistaLand = (
      /^(templeVista|mintVista|baimenVista|nr1YardVista|nr2KilnVista|cxHallVista)/i.test(m.name)
      || /^(templeVista|mintVista|baimenVista|nr1YardVista|nr2KilnVista|cxHallVista)/i.test(m.parent?.name ?? '')
    ) && !/(Water|Float|Glow|Fire|Torches|Peaks|Refl|Lights)/i.test(m.name);
    if (terrainSet.has(m) || isVistaLand) {
      groundMeshes.push(m);
    }
  });

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const nm = new THREE.Vector3();

  const rasterMesh = (m: THREE.Mesh, recordWalls: boolean) => {
    const g = m.geometry;
    const p = g.getAttribute('position');
    if (!p || !p.count) return;
    const idx = g.index;
    const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(p.count / 3);
    const mw = m.matrixWorld;
    for (let t = 0; t < triCount; t++) {
      const ia = idx ? idx.getX(t * 3) : t * 3;
      const ib = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const ic = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      vA.fromBufferAttribute(p, ia).applyMatrix4(mw);
      vB.fromBufferAttribute(p, ib).applyMatrix4(mw);
      vC.fromBufferAttribute(p, ic).applyMatrix4(mw);
      const minX = Math.min(vA.x, vB.x, vC.x), maxX = Math.max(vA.x, vB.x, vC.x);
      const minZ = Math.min(vA.z, vB.z, vC.z), maxZ = Math.max(vA.z, vB.z, vC.z);
      if (maxX < x0 || minX > x1 || maxZ < z0 || minZ > z1) continue;
      const minY = Math.min(vA.y, vB.y, vC.y), maxY = Math.max(vA.y, vB.y, vC.y);
      if (maxY < -0.36 || minY > 5.4) continue;

      e1.subVectors(vB, vA);
      e2.subVectors(vC, vA);
      nm.crossVectors(e1, e2);
      const nLen = nm.length();
      if (nLen < 1e-6) continue;
      const ny = nm.y / nLen;

      const gx0 = Math.max(0, Math.floor((minX - x0) * inv));
      const gx1 = Math.min(nx - 1, Math.floor((maxX - x0) * inv));
      const gz0 = Math.max(0, Math.floor((minZ - z0) * inv));
      const gz1 = Math.min(nz - 1, Math.floor((maxZ - z0) * inv));

      // Upward-facing horizontal ground / deck / platform surfaces
      if (ny > 0.70 && maxY >= -0.34 && maxY <= 1.65) {
        const ySurf = Math.abs(maxY) < 0.10 ? 0 : maxY;
        for (let gz = gz0; gz <= gz1; gz++) {
          const row = gz * nx;
          for (let gx = gx0; gx <= gx1; gx++) {
            const cur = groundTop[row + gx];
            if (Number.isNaN(cur) || ySurf > cur) groundTop[row + gx] = ySurf;
          }
        }
      }
      // Solid masonry/timber wall surfaces (vertical sides or horizontal caps within wall height band)
      if (recordWalls && maxY >= 0.40 && maxY <= 5.05) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const row = gz * nx;
          for (let gx = gx0; gx <= gx1; gx++) {
            if (maxY > wallTop[row + gx]) wallTop[row + gx] = maxY;
          }
        }
      }
    }
  };

  for (const m of groundMeshes) {
    rasterMesh(m, terrainSet.has(m));
  }

  const inEarthHole = (wx: number, wz: number) =>
    holes.some(([hx0, hz0, hx1, hz1]) => wx > hx0 && wx < hx1 && wz > hz0 && wz < hz1);

  const groundAt = (wx: number, wz: number): number | null => {
    const gx = Math.floor((wx - x0) * inv);
    const gz = Math.floor((wz - z0) * inv);
    if (gx >= 0 && gx < nx && gz >= 0 && gz < nz) {
      const direct = groundTop[gz * nx + gx];
      if (!Number.isNaN(direct)) return direct;
    }
    if (wx > -68 && wx < 68 && wz > -68 && wz < 68 && !inEarthHole(wx, wz)) {
      return 0;
    }
    return null;
  };

  const wallHeightAt = (wx: number, wz: number): number => {
    const gx = Math.floor((wx - x0) * inv);
    const gz = Math.floor((wz - z0) * inv);
    if (gx < 0 || gx >= nx || gz < 0 || gz >= nz) return 0;
    return wallTop[gz * nx + gx];
  };

  return { groundAt, wallHeightAt };
}
/** scene transitions (scenes/transition.ts): hold = keep the shown stage alive when the next one is built (the transition disposes
 *  it when it is done with it); built = called with every new stage right after it is built, before its first frame */
export const STAGE_HOOK: { hold: boolean; held: Stage[]; built: ((st: Stage) => void) | null } = { hold: false, held: [], built: null };
/** chunk = cells per voxel-wave column (scenes/transVox.ts sets it under ?trans=vox; 0 = plain greedy merging) */
export const STAGE_OPTS = { chunk: 0 };
/** the stage on show */
export const currentStage = (): Stage | null => current;
/** the shared mood (sky, fog, light colours, mist): a scene sets it when it is shown; transitions blend between two of them */
export function applyMood(md: Mood, to?: Mood, k = 0) {
  const g = globals(), c = new THREE.Color(), m = (a: number, b: number | undefined) => (to && b != null ? c.set(a).lerp(new THREE.Color(b), k) : c.set(a));
  const n = (a: number, b: number | undefined) => (to && b != null ? a + (b - a) * k : a);
  scene.background = (scene.background as THREE.Color | null)?.isColor ? (scene.background as THREE.Color).copy(m(md.bg, to?.bg)) : m(md.bg, to?.bg).clone();
  const f = scene.fog as THREE.FogExp2 | null;
  if (f?.isFogExp2) { f.color.copy(m(md.fog, to?.fog)); f.density = n(md.fogD, to?.fogD); } else scene.fog = new THREE.FogExp2(m(md.fog, to?.fog).getHex(), n(md.fogD, to?.fogD));
  scene.userData.rigLocked = !!(to && k >= 0.5 ? to.rigLocked : md.rigLocked);
  const skyOn = to ? (k < 0.5 ? md.sky : to.sky) : md.sky;
  const usePixelSky = isPixelSkyStyle(to && k >= 0.5 ? to.skyStyle : md.skyStyle);
  g.hemi.color.copy(m(md.hemiSky, to?.hemiSky)); g.hemi.groundColor.copy(m(md.hemiGround, to?.hemiGround)); g.hemi.intensity = n(md.hemiI, to?.hemiI);
  g.moon.color.copy(m(md.moon, to?.moon)); g.moon.intensity = n(md.moonI, to?.moonI); g.key.color.copy(m(md.key, to?.key)); g.key.intensity = n(md.keyI, to?.keyI);
  const mistLite = mobileTargets();
  for (let i = 0; i < g.mist.length; i++) {
    const p = g.mist[i];
    p.visible = !mistLite || i === 0;
    const mm = p.material as THREE.MeshBasicMaterial;
    mm.color.copy(m(md.mist ?? 0x5a5c8c, to ? to.mist ?? 0x5a5c8c : undefined));
    const baseA = n(md.mistA ?? 0.08, to ? to.mistA ?? 0.08 : undefined);
    mm.opacity = mistLite && i === 0 ? Math.min(0.22, baseA * 1.65) : baseA;
  }
  const v3 = (a: [number, number, number], b: [number, number, number] | undefined) => (to && b ? [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * k) as [number, number, number] : a);
  if (usePixelSky) {
    if (!g.skyRig) g.skyRig = buildPixelSkyRig();
    g.classicSky.visible = false;
    g.skyRig.apply(md, to, k);
    g.skyRig.setVisible(skyOn);
    g.sky = g.skyRig.dome;
    g.skyMat = g.skyRig.domeMat;
  } else {
    g.skyRig?.setVisible(false);
    g.classicSky.visible = skyOn;
    g.sky = g.classicSky;
    g.skyMat = g.classicSkyMat;
    // Original classic sky (smooth gradient + soft glowing sun/moon disc + mist band, matching origin/main)
    const u = g.classicSkyMat.uniforms, D = { top: 0x0a0a1e, mid: 0x26204a, hor: 0x5a4a78 };
    (u.uTint.value as THREE.Color).setRGB(1, 1, 1);
    (u.uTop.value as THREE.Color).copy(m(md.skyTop ?? D.top, to ? to.skyTop ?? D.top : undefined));
    (u.uMid.value as THREE.Color).copy(m(md.skyMid ?? D.mid, to ? to.skyMid ?? D.mid : undefined));
    (u.uHor.value as THREE.Color).copy(m(md.skyHor ?? D.hor, to ? to.skyHor ?? D.hor : undefined));
    const DISC: [number, number, number] = [-0.25, 0.42, -1], DCOL: [number, number, number] = [1.2, 1.15, 1.3];
    (u.uMoonDir.value as THREE.Vector3).set(...v3(md.skyDisc ?? DISC, to ? to.skyDisc ?? DISC : undefined)).normalize();
    (u.uMoonCol.value as THREE.Color).setRGB(...v3(md.skyDiscCol ?? DCOL, to ? to.skyDiscCol ?? DCOL : undefined));
  }
  const MOON: [number, number, number] = [-6, 14, -10];
  const dir = v3(md.moonPos ?? MOON, to ? to.moonPos ?? MOON : undefined);
  setFieldMood(md, to, k, dir);
  // Follow the light's translated target, never the target of the previous room.
  // The locked screens retain their original shadow framing and director overrides.
  MOON_BASE.set(...(scene.userData.rigLocked ? MOON : dir));
  g.moon.position.set(...dir);
  if (!scene.userData.rigLocked) g.moon.position.add(g.moon.target.position);
  g.moon.shadow.radius = scene.userData.rigLocked ? 1 : 1.6;
  const sun = WATERU.uWaterSun.value;
  sun.set(...dir).normalize();
  if (scene.userData.rigLocked) sun.set(0, 0, 0);
}
/** the shared sky dome's material (transitions tint it toward the fog) */
export const skyMaterial = () => globals().skyMat;
/** how the cutaway layer behaves: 'auto' = the camera decides, 'show' / 'hide' = forced (scene browser toggle) */
export const CUT = { mode: 'auto' as 'auto' | 'show' | 'hide', far: 30, focus: V3(0, 0, -3) };

let current: Stage | null = null;
/** a place built off the live scene (act-34): attach() puts it up in one cheap step, drop() throws it away unseen */
export interface PreparedStage { def: SceneDef; root: THREE.Group; attach(): Stage; drop(): void }
/** act-34 (用户：「现在转场的时候有点卡」「开场那个一砍变成两半的效果……卡住半天才揭开」): the heavy part of showing a place — filling
 *  the cells and meshing them — touches nothing live (no mood, no lights in the scene, no updater), so it can run ahead of time
 *  (the title builds the first room of a new game while it loads) and the swap itself is only attach() */
export function prepareStage(def: SceneDef, options: { combat?: boolean } = {}): PreparedStage {
  return finishBuild(prepareStageSteps(def, options));
}
type StageOptions = { combat?: boolean; procedural?: boolean; background?: boolean };
export function* prepareStageSteps(def: SceneDef, options: StageOptions = {}): Generator<void | Promise<void>, PreparedStage> {
  const g = globals(), root = new THREE.Group(), updates = stageUpdates();
  const steps = stageSteps(def, options, g, root, updates);
  let complete = false;
  try {
    for (;;) {
      const step = updates.during(() => steps.next());
      if (step.done) { complete = true; return step.value; }
      yield step.value;
    }
  } finally {
    if (!complete) {
      steps.return(undefined as never);
      updates.clear();
      root.traverse(o => (o as THREE.Mesh).geometry?.dispose());
    }
  }
}
function* stageSteps(def: SceneDef, options: StageOptions, g: ReturnType<typeof globals>, root: THREE.Group, updates: ReturnType<typeof stageUpdates>): Generator<void | Promise<void>, PreparedStage> {
  const md = def.mood, lights: THREE.Light[] = [], flames: Array<{ m: THREE.Mesh; l?: THREE.PointLight; base: number; s: number }> = [], phase: Array<(k: number) => void> = [];
  // the ground beyond the stage
  const earth: THREE.Mesh = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), toon(0xffffff, { map: earthTex(md.earth) })); earth.rotation.x = -Math.PI / 2; earth.position.y = -2 * CELL; earth.receiveShadow = true; earth.userData.earth = true; root.add(earth);
  const w = new VoxWorld(CELL, true), cut = new VoxWorld(CELL, true), cutRowWorlds = new Map<number, VoxWorld>(), cards = new Cards(), amb: Ambient[] = [], cutRoot = new THREE.Group(); let eaves = 3.5;
  const holes: Array<[number, number, number, number]> = [];
  root.add(cutRoot);
  const ctx: Ctx = {
    cards, cut,
    cutRow(i: number) {
      let rw = cutRowWorlds.get(i);
      if (!rw) { rw = new VoxWorld(CELL, true); cutRowWorlds.set(i, rw); }
      return rw;
    },
    cutEaves(h) { eaves = h; },
    ambient(a) {
      // FIX6 §5: in a fight the cyan fireflies stay up the path (never over the HUD band) and turn a pale warm green, dimmer
      if (options.combat && a.kind === 'fireflies') { const ar = a.area ?? { x0: -9, z0: -11, x1: 9, z1: 6 }; a = { ...a, color: 0xb8d89a, rate: a.rate * 0.6, area: { ...ar, z1: Math.min(ar.z1, -0.5) } }; }
      amb.push(a);
    },
    shaft(x, z, o) { shaft(root, x, z, { color: md.moon, ...o }); },
    w,
    light(p, color, intensity = 5, dist = 7) {
      const cyan = ((color>>>8)&255) > ((color>>>16)&255)*1.2 && (color&255) > ((color>>>16)&255)*1.2;
      if(options.combat && cyan) { if(p[2]>-0.5 || (p[0]>4 && p[2]>-5)) return; intensity=Math.min(1.35,intensity); color=0x66a68d; }
      const l = new THREE.PointLight(color, intensity, dist, 1.8); l.position.set(...p); lights.push(l);   // (into the scene at attach)
    },
    flame(p, color, size = 0.12) { const m = new THREE.Mesh(new THREE.BoxGeometry(size, size * 1.4, size), glow(color, 3)); m.position.set(...p); root.add(m); flames.push({ m, base: size, s: Math.random() * 10 }); },
    water(x0, z0, x1, z1, color, y = -0.05) {
      const m = createWaterMesh(x1 - x0, z1 - z0, color, { kind: 'water', opacity: 0.86 });
      m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); root.add(m);
    },
    earthHole(x0, z0, x1, z1) { holes.push([x0, z0, x1, z1]); },
    rune(x, y, z, r) {
      const mat = new THREE.MeshBasicMaterial({ map: runeTex(), color: new THREE.Color(0.35, 1.6, 0.9), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); root.add(m);
      flames.push({ m, base: -1, s: 0 });
      phase.push(k => mat.color.setRGB(0.35 + 0.4 * k, 1.6 + 1.2 * k, 0.9));
    },
    onPhase(f) { phase.push(f); },
    add(o) { root.add(o); },
  };
  let packed: Uint8Array | null = null;
  const wantPack = (__WX__ || isSteamEdition()) && OPT.roomPacks && def.pack && !options.procedural && STAGE_OPTS.chunk === 0 && (bladeWorking() || options.background);
  if (wantPack) {
    yield readStagePack(def.pack!).then(data => { packed = data; });
  }
  let field: TerrainLight | null = null;
  let bakedOcc: BakedOccGrid | null = null;
  if (packed) {
    try {
      const skipTiles = !options.combat && def.pack === 'title-snow' && isTapMini();
      field = yield* unpackStage(packed, ctx, root, cutRoot, def.report, {
        ...(skipTiles ? { skipTiles: true } : {}),
        onOccGrid: g => { bakedOcc = g; },
      });
      if (__WX__ && def.pack) evictStagePack(def.pack);
      packed = null;
    } catch (error) {
      console.warn('[stage] invalid scenery pack', def.pack, error);
      root.traverse(object => (object as THREE.Mesh).geometry?.dispose());
      updates.clear();
      return yield* prepareStageSteps(def, { ...options, procedural: true });
    }
  } else if (def.buildSteps) yield* def.buildSteps(ctx); else def.build(ctx);
  def.decorate?.(ctx);
  yield;
  // Exact 2D rectangle-union subtraction for earthHole (handles touching/overlapping pit holes & full-flood cutouts cleanly without Earcut failures)
  if (holes.length) {
    const uniq = (vals: number[]) => {
      vals.sort((a, b) => a - b);
      const out: number[] = [];
      for (const v of vals) if (!out.length || v - out[out.length - 1] > 1e-4) out.push(v);
      return out;
    };
    const clamp70 = (v: number) => Math.max(-70, Math.min(70, v));
    const xs = uniq([-70, 70, ...holes.flatMap(h => [clamp70(h[0]), clamp70(h[2])])]);
    const zs = uniq([-70, 70, ...holes.flatMap(h => [clamp70(h[1]), clamp70(h[3])])]);
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j < zs.length - 1; j++) {
      const z0 = zs[j], z1 = zs[j + 1], mz = (z0 + z1) * 0.5;
      const ly0 = -z1, ly1 = -z0;
      for (let i = 0; i < xs.length - 1; i++) {
        const x0 = xs[i], x1 = xs[i + 1], mx = (x0 + x1) * 0.5;
        if (holes.some(([hx0, hz0, hx1, hz1]) => mx > hx0 && mx < hx1 && mz > hz0 && mz < hz1)) continue;
        const base = pos.length / 3;
        pos.push(x0, ly0, 0, x1, ly0, 0, x1, ly1, 0, x0, ly1, 0);
        nrm.push(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1);
        uv.push((x0 + 70) / 140, (ly0 + 70) / 140, (x1 + 70) / 140, (ly0 + 70) / 140, (x1 + 70) / 140, (ly1 + 70) / 140, (x0 + 70) / 140, (ly1 + 70) / 140);
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    sg.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    sg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    sg.setIndex(idx);
    sg.computeBoundingSphere();
    earth.geometry.dispose(); earth.geometry = sg;
  }
  const staticStart = root.children.length;
  if (!packed && options.combat) quietBattleGlow(w);
  if (!packed) for (const m of yield* w.buildSteps({ glow: options.combat ? 1.35 : md.glowK ?? 2.6, chunk: STAGE_OPTS.chunk, cullNorth: !!options.combat })) { if (m.name !== 'shadowTile' && (m.material as THREE.MeshToonMaterial).isMeshToonMaterial) m.userData.stageTerrain = true; root.add(m); }
  w.cells.clear();   // (the cells are meshed; a prepared place can wait a while, it should not hold two million of them)
  cards.build(root);
  const noCutShadow = def.kind === '室内';
  if (cut.cells.size) for (const m of yield* cut.buildSteps({ glow: 2.6, chunk: STAGE_OPTS.chunk })) {
    if (noCutShadow) {
      if (m.name === 'shadowTile') { m.geometry.dispose(); continue; }
      m.castShadow = false; m.receiveShadow = false; m.userData.shadowTiled = false;
    }
    cutRoot.add(m);
  }
  cut.cells.clear();
  if (cutRowWorlds.size) {
    const rowIds = [...cutRowWorlds.keys()].sort((a, b) => a - b);
    for (const ri of rowIds) {
      const rw = cutRowWorlds.get(ri)!;
      if (!rw.cells.size) continue;
      const g = new THREE.Group();
      g.name = 'cutRow' + ri;
      g.userData.cutRow = ri;
      for (const m of yield* rw.buildSteps({ glow: 2.6, chunk: STAGE_OPTS.chunk })) {
        if (noCutShadow) {
          if (m.name === 'shadowTile') { m.geometry.dispose(); continue; }
          m.castShadow = false; m.receiveShadow = false; m.userData.shadowTiled = false;
        }
        g.add(m);
      }
      rw.cells.clear();
      if (g.children.length) {
        g.updateMatrixWorld(true);
        g.userData.box = new THREE.Box3().setFromObject(g);
        cutRoot.add(g);
      }
    }
    cutRowWorlds.clear();
  }
  const cutRows = (cutRoot.children.filter(o => typeof o.userData.cutRow === 'number') as THREE.Group[])
    .sort((a, b) => (a.userData.cutRow as number) - (b.userData.cutRow as number));
  // Positive list: baked voxels, their shadow tiles, instanced grass/cards, the ground and non-row roof.
  // Cutaway row groups keep matrixAutoUpdate enabled so roof reveal transitions can animate them cleanly.
  const fixed = [earth, ...root.children.slice(staticStart), ...root.children.filter(o => o.userData.packedStatic), ...cutRoot.children.filter(o => typeof o.userData.cutRow !== 'number')];
  let frozen = false;
  const check = __DEV__ ? fixed.map(o => ({ p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() })) : [];
  const syncStatic = () => {
    if (frozen !== OPT.staticMatrices) {
      frozen = OPT.staticMatrices;
      for (const o of fixed) { o.updateMatrix(); o.matrixAutoUpdate = !frozen; }
    }
    if (__DEV__ && frozen) for (let i = 0; i < fixed.length; i++) {
      const o = fixed[i], c = check[i];
      if (!o.position.equals(c.p) || !o.quaternion.equals(c.q) || !o.scale.equals(c.s)) {
        console.warn('[staticMatrices] scenery moved', def.id, o.name, o.id);
        o.updateMatrix(); c.p.copy(o.position); c.q.copy(o.quaternion); c.s.copy(o.scale);
      }
    }
  };
  const surfaces = root.children.filter(o => o.userData.stageTerrain) as THREE.Mesh[];
  if (def.id.startsWith('hideout_')) for (const m of surfaces) m.userData.hideoutTerrain = true;
  const floraMeshes = root.children.filter(o => o.userData.stageFlora || o.name === 'flora') as THREE.Mesh[];
  bindStageWaterShoreMaps(root, surfaces);
  // A shared pack may be reused for another time of day. Only reuse its baked
  // depth when its projection still agrees with the room's actual sun.
  const sun = md.moonPos;
  if (field && !md.rigLocked && sun && (Math.abs(field.dx * sun[1] - sun[0]) > 0.001 || Math.abs(field.dz * sun[1] - sun[2]) > 0.001)) field = null;
  if (!field) {
    const casters = md.rigLocked || !floraMeshes.length ? surfaces : [...surfaces, ...floraMeshes];
    field = OPT.slicedRoom ? yield* bakeTerrainLightSteps(casters, sun) : bakeTerrainLight(casters, sun);
  } else if (!md.rigLocked && floraMeshes.length) {
    yield* addTerrainCasters(field, floraMeshes);
  }
  const lighting = stageLighting(surfaces, earth, field, floraMeshes, !md.rigLocked);
  let occQuery: ReturnType<typeof buildOccQuery> | undefined = bakedOcc ? makeOccQuery(bakedOcc) : undefined;
  const ensureOcc = () => {
    if (occQuery === undefined) occQuery = buildOccQuery([...surfaces, ...floraMeshes]);
    return occQuery;
  };
  const isOccluded = (x: number, y: number, z: number, camX: number, camY: number, camZ: number) => {
    const q = ensureOcc();
    return q ? q.isOccluded(x, y, z, camX, camY, camZ) : false;
  };
  const occHeightAt = (wx: number, wz: number) => {
    const q = ensureOcc();
    return q ? q.heightAt(wx, wz) : 0;
  };
  let entrySurface: EntrySurfaceQuery | null = null;
  const ensureEntrySurface = () => {
    if (!entrySurface) entrySurface = buildEntrySurfaceQuery(root, surfaces, holes);
    return entrySurface;
  };
  const entryGroundAt = (wx: number, wz: number) => ensureEntrySurface().groundAt(wx, wz);
  const entryWallHeightAt = (wx: number, wz: number) => ensureEntrySurface().wallHeightAt(wx, wz);
  lighting.sync(); syncStatic();
  let used = false;
  const freeAll = () => {
    updates.clear(); lighting.dispose();
    (root.userData.waterShoreTex as THREE.Texture | undefined)?.dispose();
    root.traverse(o => {
      const m = o as THREE.Mesh;
      const disp = m.userData?.disposeNaturalWater as (() => void) | undefined;
      if (disp) {
        disp();
      } else {
        const nd = m.userData?.naturalRiverData as { shoreTex?: THREE.Texture } | undefined;
        nd?.shoreTex?.dispose();
        if (m.isMesh) m.geometry.dispose();
      }
    });
    fixed.length = check.length = 0;
  };
  return {
    def, root,
    drop() { if (used) return; used = true; freeAll(); },
    attach() {
      if (used) throw new Error('[stage] a prepared place can be shown once');
      used = true;
      if (STAGE_HOOK.hold && current) { STAGE_HOOK.held.push(current); current = null; } else current?.dispose();
      if (options.combat && !STAGE_HOOK.hold) recoverWorldResolution();
      scene.add(root);
      // the night is dark in colour, not in exposure: lift the whole frame and ease the vignette so characters and props read
      GRADE.exposure = md.exposure ?? 1.6; GRADE.vig = 0.32;
      if (md.bloomT != null) GRADE.bloomThreshold = md.bloomT;
      // mood: sky or void, fog, light colours
      applyMood(md);
      scene.userData.actorTerrainLight = md.rigLocked ? undefined : lighting.receiver;
      for (const l of lights) scene.add(l);
      if (!STAGE_HOOK.hold) { PALPHA?.clear(); clearVoxelWeather(); }
      let warmed = false;
      const unsubscribe = onUpdate((dt, rdt) => {
        updates.tick(dt, rdt);
        lighting.sync(); syncStatic(); const t = clock.rtime;
        if (!warmed) { warmed = true; prewarmAmbient(amb); }
        ambientTick(amb, rdt);
        updateVoxelWeather(rdt);
        cutRoot.visible = CUT.mode === 'show' || (CUT.mode === 'auto' && (camera.position.y < eaves || camera.position.distanceTo(CUT.focus) > CUT.far));
        for (const f of flames) {
          if (f.base < 0) { f.m.rotation.z += rdt * 0.08; ((f.m.material as THREE.MeshBasicMaterial).opacity = 0.45 + Math.sin(t * 1.6) * 0.12); continue; }
          const s = 1 + Math.sin(t * 9 + f.s) * 0.15 + Math.sin(t * 23 + f.s) * 0.08; f.m.scale.set(s, s * 1.3, s); f.m.rotation.y += dt * 2;
        }
        lights.forEach((l, i) => { if ((l as THREE.PointLight).isPointLight) (l as THREE.PointLight).intensity = (l.userData.base ??= (l as THREE.PointLight).intensity) * st.dim * (1 + Math.sin(t * 8 + i * 3) * 0.12 + Math.sin(t * 19 + i) * 0.06); });
      });
      const st: Stage = {
        def, root, lights, dim: 1, cutRows,
        isOccluded,
        occHeightAt,
        occHeight: occHeightAt,
        entryGroundAt,
        entryWallHeightAt,
        phase2(k: number) {
          (g.skyMat.uniforms.uTint.value as THREE.Color).setRGB(1 - 0.25 * k, 1 + 0.15 * k, 1 - 0.2 * k);
          const f = scene.fog as THREE.FogExp2; f.density = md.fogD * (1 + 0.4 * k); f.color.set(md.fog).lerp(new THREE.Color(0x1a3a2c), 0.5 * k);
          g.hemi.color.set(md.hemiSky).lerp(new THREE.Color(0x3a8a5a), 0.4 * k);
          for (const p of phase) p(k);
        },
        dispose() { unsubscribe(); scene.remove(root); freeAll(); for (const l of lights) scene.remove(l); if (current === st) { current = null; scene.userData.actorTerrainLight = undefined; } },
      };
      current = st;
      STAGE_HOOK.built?.(st);
      return st;
    },
  };
}
export function showStage(def: SceneDef, options: { combat?: boolean } = {}): Stage { return prepareStage(def, options).attach(); }
export const AREA_RECT = AREA;
void V3;
