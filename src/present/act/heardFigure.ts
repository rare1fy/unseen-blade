// 伏兵与声影共用骨架和体素几何。原人仍在墙外，仅借各骨当前的姿态，
// 不换实战材质、蒙皮和阴影。地面回声消退后，从靴子向上被墙遮住。
import * as THREE from 'three';
import type { BattleActor } from '../bestiary/battle';
import { batchActor, releaseActorBatch } from '../engine/rigidBatch';

export function heardFigure(actor: BattleActor, x: number, z: number, yaw: number) {
  const root = new THREE.Group();
  root.name = 'heardFigure';
  root.position.set(x, 0, z);
  root.rotation.y = yaw;
  root.scale.setScalar(1.24);
  root.visible = false;
  const state = new THREE.Vector3();
  const mat = new THREE.ShaderMaterial({
    uniforms: { uVoice: { value: state } },
    depthFunc: THREE.AlwaysDepth, depthWrite: true, toneMapped: false,
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      varying float vHeight, vFace;
      void main() {
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        vec3 n = normalize(normalMatrix * objectNormal);
        vFace = .62 + .52 * max(0., dot(n, vec3(-.64, .64, .42))) + .24 * (1. - abs(n.z));
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 world = modelMatrix * vec4(transformed, 1.0);
        vHeight = world.y;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform vec3 uVoice;
      varying float vHeight, vFace;
      void main() {
        if (vHeight > uVoice.x || vHeight < uVoice.y) discard;
        // Warmth gathers in the chest, leaving the hem and boots in dried red.
        float heat = 1.0 - smoothstep(.08, .94, abs(vHeight - 1.44));
        vec3 dye = mix(vec3(.20, .025, .016), vec3(.66, .115, .052), heat);
        gl_FragColor = vec4(dye * uVoice.z * vFace, .92);
      }`,
  });
  const parts = actor.meshes.map(source => {
    const copy = new THREE.Mesh(source.geometry, mat);
    copy.matrixAutoUpdate = false;
    copy.frustumCulled = false;
    copy.renderOrder = 9998;
    root.add(copy);
    return { source, copy };
  });
  batchActor(root);
  const inverse = new THREE.Matrix4();
  function update(age: number, covered: number, dt: number) {
    const breath = Math.exp(-age * 5.5);
    const beat = age < .18 ? 0 : .56 * Math.exp(-9 * (age - .18));
    state.set(3.5 * THREE.MathUtils.smoothstep(age, -.025, .23), covered,
      .52 + .78 * breath + beat + .055 * Math.sin(age * 4.5));
    // Sample the actual actor while his normal pass stays hidden.
    const wasVisible = actor.root.visible;
    actor.root.visible = true;
    actor.update(dt);
    actor.root.visible = wasVisible;
    actor.root.updateWorldMatrix(true, true);
    inverse.copy(actor.root.matrixWorld).invert();
    for (const { source, copy } of parts) {
      let visible = source.visible;
      for (let p = source.parent; visible && p && p !== actor.root; p = p.parent) visible = p.visible;
      copy.visible = visible;
      if (visible) copy.matrix.multiplyMatrices(inverse, source.matrixWorld);
    }
    root.visible = true;
  }
  return { root, update, dispose() {
    releaseActorBatch(root);
    root.removeFromParent();
    mat.dispose();
  } };
}
