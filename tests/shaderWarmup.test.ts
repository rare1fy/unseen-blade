import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { toon } from '../src/present/look/toon';
import { GL, precompile, scene, camera } from '../src/present/engine/world';
import { compilePixelSwitch, compileWarmup } from '../src/present/engine/shaderWarmup';

afterEach(() => { vi.useRealTimers(); });

function warmup() {
  vi.useFakeTimers();
  const root = new THREE.Scene(), camera = new THREE.Camera(), scene = new THREE.Scene();
  const old = new THREE.Material(), live = new THREE.Material();
  const disposed = vi.fn(() => false), compiling = vi.fn(() => false);
  const entries = new Map([[old, { isReady: disposed }], [live, { isReady: compiling }]]);
  old.addEventListener('dispose', () => entries.delete(old));
  const isContextLost = vi.fn(() => false);
  const compile = vi.fn(() => new Set(entries.keys()));
  const renderer = {
    compile, getContext: () => ({ isContextLost }),
    properties: { get: (mat: THREE.Material) => ({ currentProgram: entries.get(mat) }) },
  } as unknown as THREE.WebGLRenderer;
  const ready = compileWarmup(renderer, root, camera, scene);
  expect(compile).toHaveBeenCalledWith(root, camera, scene);
  return { old, disposed, compiling, ready, isContextLost };
}

it('快速切章时跳过已释放的材质，仍异步等待其他材质', async () => {
  const { old, disposed, compiling, ready } = warmup();
  old.dispose();
  await vi.advanceTimersByTimeAsync(10);
  expect(disposed).toHaveBeenCalledTimes(1);
  expect(compiling).toHaveBeenCalledTimes(2);
  compiling.mockReturnValue(true);
  await vi.advanceTimersByTimeAsync(10);
  await ready;
  expect(compiling).toHaveBeenCalledTimes(3);
  expect(vi.getTimerCount()).toBe(0);
});

it('WebGL 上下文丢失后停止轮询', async () => {
  const { compiling, isContextLost, ready } = warmup();
  isContextLost.mockReturnValue(true);
  await vi.advanceTimersByTimeAsync(10);
  await ready;
  expect(compiling).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

it('剧情像素密度切换预热直出与中间画面，编译失败也还原材质和目标', () => {
  const before = new THREE.WebGLRenderTarget(), lo = new THREE.WebGLRenderTarget();
  let target: THREE.WebGLRenderTarget | null = before;
  const base = new THREE.ShaderMaterial(), matPx = new THREE.ShaderMaterial(), blit = new THREE.ShaderMaterial();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(), base);
  const p = { pixel: 1, lo, quad, qs: new THREE.Scene(), bs: new THREE.Scene(), cam: new THREE.OrthographicCamera(), matPx };
  const calls: string[] = [];
  let fail = false;
  const r = {
    getRenderTarget: () => target,
    setRenderTarget: (v: THREE.WebGLRenderTarget | null) => { target = v; },
    compile(scene: THREE.Scene) {
      expect(quad.material).toBe(matPx);
      const src = scene === p.bs ? 'blit' : 'pixel';
      calls.push(src + (target === lo ? '/linear' : '/screen'));
      if (target === lo && fail) throw Error('link');
      return new Set([scene === p.bs ? blit : matPx]);
    },
  } as unknown as THREE.WebGLRenderer;
  const compiled = new Set<THREE.Material>();
  compilePixelSwitch(r, p, compiled);
  expect(calls).toEqual(['pixel/screen','blit/screen','pixel/linear']);
  expect(compiled).toEqual(new Set([matPx, blit]));
  expect(target).toBe(before);
  expect(quad.material).toBe(base);
  fail = true;
  expect(() => compilePixelSwitch(r, p, compiled)).toThrow('link');
  expect(target).toBe(before);
  expect(quad.material).toBe(base);
  p.pixel = 0;
  calls.length = 0;
  compilePixelSwitch(r, p, compiled);
  expect(calls).toHaveLength(0);
});

it('启动预热使用世界实际输出目标，保留原目标并在编译失败时还原', () => {
  const prev = { ...GL }, screen = new THREE.WebGLRenderTarget(), world = new THREE.WebGLRenderTarget();
  let current: THREE.WebGLRenderTarget | null = screen;
  const seen: unknown[] = [];
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    GL.worldRt = world;
    GL.renderer = {
      getRenderTarget: () => current,
      setRenderTarget: (v: THREE.WebGLRenderTarget | null) => { current = v; },
      compile(root: THREE.Scene, view: THREE.Camera) {
        seen.push([current === world, root === scene, view === camera]);
        throw new Error('test');
      },
    } as unknown as THREE.WebGLRenderer;
    precompile();
    expect(seen).toEqual([[true, true, true]]);
    expect(current).toBe(screen);
    expect(warn).toHaveBeenCalledOnce();
  } finally { Object.assign(GL, prev); warn.mockRestore(); }
});

it('单循环保留所有点光与方向光阴影，两盏以内、WebGL1 或点光阴影沿用原版', () => {
  const material = toon(0xffffff);
  const shader = (isWebGL2: boolean, numPointLightShadows: number, numPointLights = 18) => {
    const s = { ...THREE.ShaderLib.toon, uniforms: {}, isWebGL2, numPointLights, numPointLightShadows };
    material.onBeforeCompile(s as Parameters<typeof material.onBeforeCompile>[0], {} as THREE.WebGLRenderer);
    return s.fragmentShader;
  };
  const loop = shader(true, 0);
  expect(loop).toContain('for (int i = 0; i < NUM_POINT_LIGHTS; ++i)');
  expect(loop).toContain('getPointLightInfo(pointLight, geometryPosition, directLight)');
  expect(loop).toContain('getShadow( directionalShadowMap');
  expect(shader(true, 0, 6)).toContain('getPointLightInfo(pointLight, geometryPosition, directLight)');
  for (const src of [shader(false, 0), shader(true, 1), shader(true, 0, 2), shader(true, 0, 1)]) expect(src).toContain('#include <lights_fragment_begin>');
});
