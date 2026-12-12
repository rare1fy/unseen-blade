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
