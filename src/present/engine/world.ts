// The shared 3D world: one scene, the main camera, the renderer, and the per-frame update hooks. Created once at boot (gfx.ts);
// presentation modules import these handles instead of passing them around.
import * as THREE from 'three';
import { compileWarmup } from './shaderWarmup';
import { makeCanvas, recycleCanvas } from '../../platform/index';
import { QUALITY, tierNow } from '../look/quality';
import { OPT } from './perfOpts';
import { syncBatches } from './rigidBatch';

// Automatically shrink & return transient offscreen canvases (pixfont, ironUi, barks, actorFace, cards, rewardFeed)
// back to the bounded pool whenever their Three.js Texture is disposed — prevents wx.createCanvas() IOSurface leaks on iOS!
{
  const proto = THREE.Texture.prototype as THREE.Texture & { __ubPoolPatched?: boolean };
  if (!proto.__ubPoolPatched) {
    proto.__ubPoolPatched = true;
    const origDispose = proto.dispose;
    proto.dispose = function (this: THREE.Texture) {
      const img = this.image as { __ubOffscreen?: boolean; __ubPersistent?: boolean } | null | undefined;
      origDispose.call(this);
      if (img && img.__ubOffscreen && !img.__ubPersistent) {
        this.image = null;
        recycleCanvas(img);
      }
    };
  }
}

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 400);
export const view = { w: 1, h: 1, dpr: 1 };
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const C = (c: THREE.ColorRepresentation) => new THREE.Color(c);
export const WHITE = new THREE.Color(1, 1, 1);
export const TAU = Math.PI * 2;
export const R = (a: number, b: number) => a + Math.random() * (b - a);   // presentation-only randomness (never in rules)
export const RI = (a: number, b: number) => Math.floor(R(a, b + 1));
/** the renderer, once gfx.ts has made it (act-34: transitions precompile the new scene's shaders behind the cover) */
export const GL: { renderer: THREE.WebGLRenderer | null; worldRt: THREE.WebGLRenderTarget | null; compilePixels?: (compiled: Set<THREE.Material>) => void } = { renderer: null, worldRt: null };
/** act-34: three.js builds every lit shader for the exact number of point lights in view, so a new place with a different count
 *  (a lantern more, a campfire less) recompiled every lit material in its first frame — 19 programs, 1.9 s on the title's cut. The
 *  scene now always holds the same number: zero-intensity filler lights make up the difference every frame (counted before render).
 *  Each tier keeps its light count fixed while rendering and restores the real lights afterwards. */
export const lightFocus = V3();
const pads: THREE.PointLight[] = [], real: THREE.PointLight[] = [], muted: THREE.PointLight[] = [];
/** The cel pass reads this same list after the style rig, including lights nested inside set pieces. */
export const scenePointLights: readonly THREE.PointLight[] = real;
const lightPos = V3(), influence = new Map<THREE.PointLight, number>();
let lockedPointSlots = 0;
export function padLights() {
  const rawBudget = OPT.pointLights ? tierNow().pointLights : 18;
  const budget = OPT.pointLights && QUALITY.phone && QUALITY.tier === 'high' ? Math.min(rawBudget, 6) : rawBudget;
  real.length = 0;
  scene.traverseVisible(o => { const l = o as THREE.PointLight; if (l.isPointLight && !l.userData.pad && l.layers.test(camera.layers)) real.push(l); });
  // Desktop high quality keeps every real lamp, including rooms with more than the prewarmed eighteen;
  // phones cap high to 6 nearby lamps so fragment shaders never loop over 18 point lights per pixel.
  let activeReal = real.length;
  if (OPT.pointLights && ((QUALITY.tier !== 'high' && QUALITY.tier !== 'ultra') || QUALITY.phone) && real.length > budget) {
    // Score the patch around the look target, including a lamp just beyond its centre.
    for (const l of real) {
      const d = Math.max(1, l.getWorldPosition(lightPos).distanceTo(lightFocus) - 3);
      const cutoff = l.distance > 0 ? Math.max(0, 1 - (d / l.distance) ** 4) ** 2 : 1;
      influence.set(l, l.intensity * (0.2126 * l.color.r + 0.7152 * l.color.g + 0.0722 * l.color.b) * cutoff / d ** l.decay);
    }
    real.sort((a,b) => influence.get(b)! - influence.get(a)! || a.id - b.id);
    for (let i = budget; i < real.length; i++) { muted.push(real[i]); real[i].visible = false; }
    activeReal = budget;
    influence.clear();
  }
  // Never shrink NUM_POINT_LIGHTS below a slot count already compiled this session, so auto-quality
  // tier drops (high -> mid -> low) mute extra real lamps without triggering a 19-shader FXC recompile.
  if (OPT.pointLights) lockedPointSlots = Math.max(lockedPointSlots, budget);
  const padTarget = OPT.pointLights ? Math.max(budget, lockedPointSlots) : budget;
  const want = Math.max(0, padTarget - activeReal);
  while (pads.length < want) { const l = new THREE.PointLight(0x000000, 0, 0.01, 2); l.userData.pad = true; l.position.set(0, -400, 0); scene.add(l); pads.push(l); }
  for (let i = 0; i < pads.length; i++) pads[i].visible = i < want;
}
export function restoreLights() { for (const l of muted) l.visible = true; muted.length = 0; }
/** compile every material the scene now holds, so the first frames after a scene swap do not stall on shader compiles */
export function precompile() {
  const r = GL.renderer;
  if (!r) return;
  const target = r.getRenderTarget();
  padLights();
  try {
    syncBatches();
    // The world always renders offscreen. The default framebuffer would compile
    // another sRGB variant for every material, then miss the actual first draw.
    if (OPT.warmWorld) r.setRenderTarget(GL.worldRt);
    r.compile(scene, camera);
  } catch (e) { console.warn('[precompile]', e); }
  finally { r.setRenderTarget(target); restoreLights(); }
}
/** Precompile all materials in a subtree (including currently-hidden visible=false branches) against the live
 *  scene's lights, fog and world RT. Uses KHR_parallel_shader_compile when available so it never
 *  stalls the main thread; falls back to sync compile only when `sync` is explicitly requested (e.g. behind loading blade). */
export function prewarmSubtree(root: THREE.Object3D, opts?: { sync?: boolean; targetRt?: THREE.WebGLRenderTarget | null }): Promise<void> | void {
  const r = GL.renderer;
  if (!r) return;
  const hasParallel = r.extensions.has('KHR_parallel_shader_compile');
  if (!hasParallel && !opts?.sync) return;
  const probe = new THREE.Scene();
  const seen = new Set<string>();
  root.traverse(o => {
    const anyO = o as THREE.Mesh & THREE.InstancedMesh & THREE.SkinnedMesh & THREE.Points & THREE.Line & THREE.Sprite;
    const rawMat = anyO.material as THREE.Material | THREE.Material[] | undefined;
    if (!rawMat) return;
    const mats = Array.isArray(rawMat) ? rawMat : [rawMat];
    const kind = anyO.isInstancedMesh ? 'I' : anyO.isSkinnedMesh ? 'S' : anyO.isMesh ? 'M' : anyO.isPoints ? 'P' : anyO.isLine ? 'L' : anyO.isSprite ? 'R' : '';
    if (!kind) return;
    const recv = o.receiveShadow ? 1 : 0;
    for (const mat of mats) {
      if (!mat) continue;
      const key = `${mat.uuid}|${kind}|${recv}`;
      if (seen.has(key)) continue;
      seen.add(key);
      let p: THREE.Object3D | null = null;
      if (kind === 'I' && anyO.geometry) {
        p = new THREE.InstancedMesh(anyO.geometry, mat, 1);
      } else if (kind === 'S' && anyO.geometry && anyO.skeleton) {
        const sm = new THREE.SkinnedMesh(anyO.geometry, mat);
        sm.bind(anyO.skeleton, anyO.bindMatrix);
        p = sm;
      } else if (kind === 'M' && anyO.geometry) {
        p = new THREE.Mesh(anyO.geometry, mat);
      } else if (kind === 'P' && anyO.geometry) {
        p = new THREE.Points(anyO.geometry, mat);
      } else if (kind === 'L' && anyO.geometry) {
        p = (o as unknown as THREE.LineSegments).isLineSegments ? new THREE.LineSegments(anyO.geometry, mat) : new THREE.Line(anyO.geometry, mat);
      } else if (kind === 'R') {
        p = new THREE.Sprite(mat as THREE.SpriteMaterial);
      }
      if (p) {
        p.receiveShadow = o.receiveShadow;
        p.frustumCulled = false;
        probe.add(p);
      }
    }
  });
  if (probe.children.length === 0) return;
  padLights();
  const prev = r.getRenderTarget();
  let job: Promise<unknown> | undefined;
  try {
    syncBatches();
    r.setRenderTarget(opts?.targetRt !== undefined ? opts.targetRt : GL.worldRt);
    if (hasParallel) job = compileWarmup(r, probe, camera, scene);
    else r.compile(probe, camera, scene);
  } catch (e) {
    console.warn('[prewarmSubtree]', e);
  } finally {
    r.setRenderTarget(prev);
    restoreLights();
  }
  if (job) return job.then(() => undefined, () => undefined);
}
/** upload a group's meshes to the GPU ahead of its first real frame (act-34): it joins the scene for one render into a tiny
 *  target with culling off, then leaves again (the scene's own picture is untouched; its shadow map is redrawn next frame anyway) */
export function warm(root: THREE.Object3D) {
  const r = GL.renderer; if (!r || root.parent) return;
  const rt = new THREE.WebGLRenderTarget(4, 4), culled: Array<[THREE.Object3D, boolean]> = [];
  root.traverse(o => { culled.push([o, o.frustumCulled]); o.frustumCulled = false; });
  scene.add(root); padLights();
  const prev = r.getRenderTarget();
  try { r.setRenderTarget(rt); r.render(scene, camera); } catch (e) { console.warn('[warm]', e); } finally { restoreLights(); }
  r.setRenderTarget(prev); scene.remove(root);
  for (const [o, f] of culled) o.frustumCulled = f;
  rt.dispose();
}
/** resolve after n real frames */
export const frames = (n: number) => new Promise<void>(res => { const f = () => (--n <= 0 ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); });

type Hook = (dt: number, rdt: number) => void;
const updaters = new Set<Hook>(), lateUpdaters: Hook[] = [];
let target = updaters;
export const onUpdate = (fn: Hook) => { const set = target; set.add(fn); return () => set.delete(fn); };
/** Effects created on a detached stage start ticking when it is attached and die with it. */
export function stageUpdates() {
  const hooks = new Set<Hook>();
  return {
    during<T>(build: () => T) {
      const previous = target;
      target = hooks;
      try { return build(); } finally { target = previous; }
    },
    tick(dt: number, rdt: number) { for (const fn of hooks) fn(dt, rdt); },
    clear() { hooks.clear(); },
  };
}
export const onLateUpdate = (fn: Hook) => { lateUpdaters.push(fn); };
export function runUpdaters(dt: number, rdt: number) { for (const f of updaters) f(dt, rdt); }
export function runLateUpdaters(dt: number, rdt: number) { for (const f of lateUpdaters) f(dt, rdt); }
/** real-time UI (the pause menu): called every frame with the real step, paused or not */
const realUpdaters: Array<(rdt: number) => void> = [];
export const onRealUpdate = (fn: (rdt: number) => void) => { realUpdaters.push(fn); };
export function runRealUpdaters(rdt: number) { for (const f of realUpdaters) f(rdt); }

/** A texture painted with a 2D canvas (procedural: dice faces, particle tiles, decals). */
export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, cv: any) => void, o: { nearest?: boolean } = {}) {
  const cv = makeCanvas(w, h), g = cv.getContext('2d') as CanvasRenderingContext2D;
  draw(g, cv);
  const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
  if (o.nearest) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; }
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.canvas = cv;
  return t;
}
