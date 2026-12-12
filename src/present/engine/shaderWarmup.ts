import type * as THREE from 'three';

/**
 * Only for KHR_parallel_shader_compile. Like Three's compileAsync, submit while
 * the caller's render target is bound, then yield between GPU readiness checks.
 * A room swap can dispose a material during that wait. Three's timer reads
 * currentProgram unconditionally, so catching the returned promise isn't enough.
 */
export async function compileWarmup(renderer: THREE.WebGLRenderer, root: THREE.Object3D,
  camera: THREE.Camera, target?: THREE.Scene) {
  const pending = renderer.compile(root, camera, target);
  while (pending.size && !renderer.getContext().isContextLost()) {
    for (const material of pending) {
      // Re-read the renderer's live entry every time. Disposal removes it.
      const program = renderer.properties.get(material).currentProgram;
      if (!program || program.isReady()) pending.delete(material);
    }
    if (pending.size) await new Promise<void>(resolve => setTimeout(resolve, 10));
  }
}

/** Pixel density changes can switch between a direct draw and an offscreen
 * colour pass followed by a screen blit. Three keys them on output space.
 * Compile both without drawing a frame or changing the live art resolution. */
export function compilePixelSwitch(r: THREE.WebGLRenderer,
  p: Pick<import('../look/post').Post, 'pixel'|'lo'|'quad'|'qs'|'cam'|'matPx'|'bs'>,
  compiled: Set<THREE.Material>) {
  if (p.pixel <= 0) return;
  const target = r.getRenderTarget(), material = p.quad.material;
  try {
    p.quad.material = p.matPx;
    r.setRenderTarget(null);
    for (const m of r.compile(p.qs, p.cam)) compiled.add(m);
    for (const m of r.compile(p.bs, p.cam)) compiled.add(m);
    r.setRenderTarget(p.lo);
    for (const m of r.compile(p.qs, p.cam)) compiled.add(m);
  } finally {
    p.quad.material = material;
    r.setRenderTarget(target);
  }
}
