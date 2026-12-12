import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { compileWarmup } from '../src/present/engine/shaderWarmup';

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
