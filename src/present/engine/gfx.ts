import { bladeWorking, drawLoadingBlade, setLoadingWarmup } from '../scenes/loadingBlade';
import { drawBoot, bootBusy } from '../scenes/bootScreen';
// Renderer + frame loop: real dt (capped) → game clock (hitstop / slowmo / speed) → updaters → dice → particles / prims →
// camera rig (base + offset + trauma shake) → 3D render → UI render (pxui shares the WebGL context).
import * as THREE from 'three';
import { scene, camera, view, runUpdaters, runLateUpdaters, runRealUpdaters, V3, GL, padLights, restoreLights, lightFocus, prewarmSubtree } from './world';
import { compilePixelSwitch, compileWarmup } from './shaderWarmup';
import { tick, FX, clock, PAUSE } from './clock';
import { updateParticles } from './particles';
import { updatePrims } from './prims';
import { updateDice } from '../dice/die3d';
import type { Platform } from '../../platform/index';
import { Post } from '../look/post';
import { PX, onPixelChange } from '../look/pixel';
import { frameTimer } from './frameMeter';
import { gpuMeasuring, gpuTimeInit, gpuMark, gpuFrameEnd, gpuCount } from './gpuTime';
import { updateStageTiles, installShadowTiles } from './shadowTiles';
import { syncBatches } from './rigidBatch';
import { OPT, CAPS } from './perfOpts';
import { tierNow, onQualityChange, qualityFrame, resetQualityMonitor, isTapMini, effectiveFpsCap, QUALITY } from '../look/quality';
import { VOLUMETRIC_SKY } from '../look/volumetricClouds';

/** The camera rig: directors write base / look / fov / roll / shift; the loop adds shake and renders. */
export const CAM = { base: V3(0, 12, 12), look: lightFocus, fov: 30, off: V3(), shift: 0, shakeAmt: 0.22,
  /** 11-18 打击感: a push of the whole view (position and aim together, m) and a push-in (share of the distance to the aim) — set every
   *  frame by the game's springs, applied after the director's blend so they are not smoothed away */
  kick: V3(), zoom: 0 };

export interface Gfx { renderer: THREE.WebGLRenderer; post: Post; start(onFrame: (dt: number, rdt: number) => void, afterRender: () => void): void; stats: { calls: number; tris: number; ms: number; logic: number; render: number } }

export function createGfx(platform: Platform, canvas: any, o: { preserve?: boolean; fixedDt?: number | null } = {}): Gfx {
  // (11-18 微信帧率: no MSAA on the canvas itself — the world and the UI layer are drawn in their own targets and only copied onto it)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!o.preserve });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Phones use 1-tap crisp BasicShadowMap; Desktop Ultra uses PCFSoftShadowMap; Desktop High uses PCFShadowMap
  renderer.shadowMap.enabled = !(OPT.bakedShadows && (QUALITY.tier === 'low' || (isTapMini() && QUALITY.tier !== 'high' && QUALITY.tier !== 'ultra')));
  renderer.shadowMap.type = QUALITY.phone ? THREE.BasicShadowMap : QUALITY.tier === 'ultra' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  renderer.info.autoReset = false;
  GL.renderer = renderer; installShadowTiles(renderer); gpuTimeInit(renderer);
  { const cap = renderer.capabilities, ext = renderer.extensions;
    CAPS.gl2 = cap.isWebGL2; CAPS.instancing = cap.isWebGL2 || ext.has('ANGLE_instanced_arrays'); CAPS.boneTex = cap.floatVertexTextures; CAPS.derivatives = cap.isWebGL2 || ext.has('OES_standard_derivatives');
    // no instancing (the devtools simulator): every draw goes through renderBufferDirect (the view, the shadow pass, warm-ups) — an
    // instanced mesh / geometry is skipped there, whenever it was made, instead of failing (and logging) every frame
    if (!CAPS.instancing) { const rbd = renderer.renderBufferDirect.bind(renderer);
      renderer.renderBufferDirect = (cam, sc, geo, mat, obj, grp) => { if ((obj as THREE.InstancedMesh).isInstancedMesh || (geo as THREE.InstancedBufferGeometry).isInstancedBufferGeometry) return; rbd(cam, sc, geo, mat, obj, grp); }; }
    // no derivatives: three's physical (MeshStandardMaterial) shader estimates a geometry roughness from dFdx / dFdy of the normal —
    // without them it doesn't compile (water planes, glass, debris); a flat 0 there instead (it only softens specular on curved faces)
    if (!CAPS.derivatives) THREE.ShaderChunk.lights_physical_fragment = THREE.ShaderChunk.lights_physical_fragment.replace(/vec3 dxy = max\( abs\( dFdx\( nonPerturbedNormal \) \), abs\( dFdy\( nonPerturbedNormal \) \) \);\s*float geometryRoughness = [^;]*;/, 'float geometryRoughness = 0.0;');
    if (!CAPS.instancing || !CAPS.boneTex || !CAPS.derivatives) console.warn('[gfx] WebGL1 without ' + [!CAPS.instancing && 'instancing (particles, blood, leaves, debris are not drawn)', !CAPS.boneTex && 'float vertex textures (no part batching)', !CAPS.derivatives && 'derivatives (no block bevel lines, no flat shading)'].filter(Boolean).join(', ') + ' — the WeChat devtools simulator; phones have them'); }
  const timer = frameTimer(renderer);
  const post = new Post(renderer);
  GL.worldRt = post.rt;
  if (__WX__) GL.compilePixels = compiled => compilePixelSwitch(renderer, post, compiled);
  setLoadingWarmup(async () => {
    // Match the target and light counts of the actual world pass. Restore
    // the screen before awaiting the GPU so the blade can keep rendering.
    padLights(); syncBatches(); shadowTier(renderer, scene);
    const previous = renderer.getRenderTarget();
    let ready: Promise<unknown> | undefined;
    let hiddenReady: Promise<void> | void = undefined;
    let skyReady: Promise<void> | void = undefined;
    let cineReady: Promise<void> | void = undefined;
    try {
      renderer.setRenderTarget(post.rt);
      if (renderer.extensions.has('KHR_parallel_shader_compile')) ready = compileWarmup(renderer, scene, camera);
      else renderer.compile(scene, camera);
      // r162 compile() traverses all materials, including hidden branches.
      // Compiling a second scene of proxy meshes only repeats the same work.
      if (!OPT.warmWorld) hiddenReady = prewarmSubtree(scene, { sync: true, targetRt: post.rt });
      skyReady = VOLUMETRIC_SKY.active?.prewarm?.(renderer, post.rt);
      if (VOLUMETRIC_SKY.active) cineReady = post.prewarmCine(renderer);
    } finally { renderer.setRenderTarget(previous); restoreLights(); }
    if (ready) await ready;
    if (hiddenReady) await hiddenReady;
    if (skyReady) await skyReady;
    if (cineReady) await cineReady;
  });
  const fit = () => {
    // Cap phone canvas DPR at 2; Steam/PC desktop allows native up to 3x DPR for razor-sharp 2K/4K output
    const s = platform.canvasSize(); view.w = s.w; view.h = s.h; view.dpr = Math.min(platform.dpr(), QUALITY.phone ? 2 : (PX.on || QUALITY.tier === 'ultra' ? 3 : 2));
    renderer.setPixelRatio(view.dpr); renderer.setSize(s.w, s.h, false); post.setSize(s.w, s.h, view.dpr);
  };
  platform.onResize(fit);
  // the pixel look (look/pixel.ts): the post pipeline swaps to the low-res art buffer; the canvas and the HUD keep full resolution
  const px = () => { post.pixel = PX.on ? PX.size : 0; fit(); }; px(); onPixelChange(px);
  onQualityChange(() => { fit(); });
  /** ms: the real frame interval; logic / render: CPU time spent in the game update and in issuing the render (smoothed) */
  const stats = { calls: 0, tris: 0, ms: 16, logic: 0, render: 0 };
  const shk = V3(), lk = V3();
  let last = platform.now(), drawnAt = -1e9;
  return {
    renderer, stats, post,
    start(onFrame, afterRender) {
      const frame = () => {
        platform.raf(frame);
        // Frame pacing: 0 = uncapped native VSync (zero micro-stutter on 120/144/165/240Hz PC displays!);
        // positive cap paces cleanly (on WeChat >=60fps, native setPreferredFramesPerSecond handles pacing).
        {
          const now = platform.now(), fps = effectiveFpsCap();
          if (fps > 0 && !(__WX__ && fps >= 60)) {
            const gap = 1000 / fps;
            const minGap = gap - 1.5;
            if (now - drawnAt < minGap) return;
          }
          drawnAt = now;
        }
        if (bladeWorking()) {
          last = platform.now();
          resetQualityMonitor(1800, true);
          drawLoadingBlade(renderer, view.w / Math.max(1, view.h));
          return;
        }
        const now = platform.now(), real = Math.min(0.05, Math.max(0, (now - last) / 1000)); const interval = now - last; stats.ms += ((now - last) - stats.ms) * 0.05; if (!PAUSE.on) qualityFrame(interval); last = now;
        const rdt0 = o.fixedDt != null ? o.fixedDt : real, rdt = PAUSE.on ? 0 : rdt0;   // paused: the world gets a zero step
        const t0 = platform.now(), dt = tick(rdt); PAUSE.rdt = rdt0;
        const fxDt = PAUSE.on && PAUSE.fx ? rdt0 : dt;
        runRealUpdaters(rdt0);
        runUpdaters(dt, rdt);
        onFrame(dt, rdt);
        updateDice(dt, rdt);
        runLateUpdaters(dt, rdt);
        updateParticles(fxDt); updatePrims(fxDt);
        // (11-18: the rumble runs on real time — on game time it stood still through every hit-stop, a frozen offset instead of a shake)
        // (act-43 反馈：「屏震还要再大点」: trauma^1.5 × 0.3 — the old trauma² × 0.22 left every small shake invisible)
        const s = Math.pow(FX.trauma, 1.5) * 0.3, T = clock.rtime;
        shk.set(Math.sin(T * 61.3) * s, Math.sin(T * 67.9 + 0.4) * s, Math.sin(T * 53.1 + 1.1) * s * 0.5);
        camera.fov = CAM.fov; camera.aspect = view.w / Math.max(1, view.h);
        camera.position.copy(CAM.base).sub(CAM.look).multiplyScalar(1 - CAM.zoom).add(CAM.look).add(CAM.off).add(CAM.kick).add(shk);
        camera.lookAt(lk.copy(CAM.look).add(CAM.kick));
        if (CAM.shift) camera.setViewOffset(view.w, view.h, 0, CAM.shift, view.w, view.h); else camera.clearViewOffset();
        camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
        const t1 = platform.now();
        timer.begin(gpuMeasuring()); renderer.info.reset(); updateStageTiles(camera); padLights(); syncBatches(); shadowTier(renderer, scene);
        try { post.render(scene, camera, clock.rtime); } finally { restoreLights(); }
        const beforeText = renderer.info.render.calls;
        gpuMark('text'); afterRender();
        const uiCalls = post.ui.calls + renderer.info.render.calls - beforeText;
        drawLoadingBlade(renderer, view.w / Math.max(1, view.h)); if (bootBusy()) drawBoot(renderer, view.w, view.h, platform.now()); gpuFrameEnd(); gpuCount();
        const t2 = platform.now(); stats.logic += ((t1 - t0) - stats.logic) * 0.05; stats.render += ((t2 - t1) - stats.render) * 0.05;
        stats.calls = renderer.info.render.calls; stats.tris = renderer.info.render.triangles;
        timer.end(interval, t2 - t0, stats.calls, stats.tris, uiCalls);
      };
      platform.raf(frame);
    },
  };
}

/** 11-18 微信帧率: the tier's shadow map size on every shadow-casting light (a phone's 高 stays at 1024, as before), redrawn every
 *  frame or (低) every other frame */
let shadowFrame = 0;
let shadowCompiledOn = false;
const shadowClearedMaps = new WeakSet<THREE.WebGLRenderTarget>();
const shadowClearColor = new THREE.Color();
function shadowTier(r: THREE.WebGLRenderer, sc: THREE.Scene) {
  const wantShadow = !(OPT.bakedShadows && (QUALITY.tier === 'low' || (isTapMini() && QUALITY.tier !== 'high' && QUALITY.tier !== 'ultra')));
  if (!wantShadow) {
    if (shadowCompiledOn) {
      // Mid-session drop to 'low' after shadow shaders were already compiled: keep shadowMap.enabled true
      // so Three.js never strips USE_SHADOWMAP and synchronously recompiles every lit material (~5s stall).
      // Instead pause shadow-map rendering and clear existing shadow depth once (0ms per frame, clean output).
      r.shadowMap.autoUpdate = false;
      r.shadowMap.needsUpdate = false;
      let prev: THREE.WebGLRenderTarget | null | undefined;
      for (const o of sc.children) {
        const l = o as THREE.DirectionalLight;
        if (l.isDirectionalLight && l.castShadow && l.shadow.map && !shadowClearedMaps.has(l.shadow.map)) {
          if (prev === undefined) prev = r.getRenderTarget();
          // r162 stores the tested depth in *RGBA* as well as the depth buffer.
          // Clearing just depth leaves the last actor silhouette frozen in colour.
          const alpha = r.getClearAlpha();
          r.getClearColor(shadowClearColor);
          try {
            r.setRenderTarget(l.shadow.map);
            r.setClearColor(0xffffff, 1);
            r.state.buffers.color.setMask(true);
            r.state.buffers.depth.setMask(true);
            r.clear(true, true, false);
          } finally {
            r.setClearColor(shadowClearColor, alpha);
            r.setRenderTarget(prev);
          }
          shadowClearedMaps.add(l.shadow.map);
        }
      }
    } else {
      r.shadowMap.enabled = false;
    }
    return;
  }
  const wantShadowType = QUALITY.phone ? THREE.BasicShadowMap : QUALITY.tier === 'ultra' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  if (!shadowCompiledOn && r.shadowMap.type !== wantShadowType) {
    r.shadowMap.type = wantShadowType;
    r.shadowMap.needsUpdate = true;
  }
  r.shadowMap.enabled = true;
  shadowCompiledOn = true;
  let redraw = false;
  const T = tierNow(), size = QUALITY.tier === 'high' && QUALITY.phone ? 1024 : T.shadowMap;
  for (const o of sc.children) {
    const l = o as THREE.DirectionalLight; if (!l.isDirectionalLight || !l.castShadow) continue;
    if (l.shadow.map && shadowClearedMaps.delete(l.shadow.map)) redraw = true;
    if (!l.shadow.map || l.shadow.mapSize.x !== size) redraw = true;
    if (l.shadow.mapSize.x !== size) { l.shadow.mapSize.set(size, size); l.shadow.map?.dispose(); (l.shadow as unknown as { map: THREE.WebGLRenderTarget | null }).map = null; }
  }
  shadowFrame++;
  const every = QUALITY.phone && QUALITY.tier === 'high' ? Math.max(2, T.shadowEvery) : T.shadowEvery;
  r.shadowMap.autoUpdate = every <= 1;
  if (!r.shadowMap.autoUpdate) r.shadowMap.needsUpdate = redraw || shadowFrame % every === 0;
}
