import * as THREE from 'three';
import { modelDef } from '../bestiary/models';
import { modelTemplateSteps } from '../bestiary/modelTemplate';
import { OPT, CAPS } from '../engine/perfOpts';
import { GL, scene, camera, padLights, restoreLights } from '../engine/world';
import { syncBatches } from '../engine/rigidBatch';
import { PartPalette } from '../engine/partPalette';
import { UI3D } from '../look/pixel';
import { EDEFS } from './enemy';
import { guardianLook } from './foes/guardianDetail';
import { Tele } from './tele';
import { compileLoadingBlade } from '../scenes/loadingBlade';
import { blood } from './blood';
import { toon } from '../look/toon';
import { voxToon } from '../look/voxkit';
import { occMaterial } from '../look/occlude';

const effects = new THREE.Scene(), materials = new WeakSet<THREE.Material>();
const uiVariants = new THREE.Scene();
const variantKeys = new Set<string>();
let target: THREE.WebGLRenderTarget | undefined;
export function* prepareFightModels(waves: string[][]) {
  if (!OPT.fightWarmup || !GL.renderer) return;
  const keys = new Set(waves.flat());
  for (const k of keys) {
    const kind = k.replace(/\*$/, ''), d = EDEFS[kind]; if (!d) continue;
    const ids = k.endsWith('*') && d.elite ? [d.elite] : [d.model, ...(d.alt ?? [])];
    for (const id of ids) {
      yield;
      const def = kind.startsWith('pb_') ? guardianLook(kind, id) : modelDef(id);
      const template = yield* modelTemplateSteps(def);
      template.root.traverse(o => {
        if (!(o instanceof THREE.Mesh) || Array.isArray(o.material) || materials.has(o.material)) return;
        const { material, geometry } = o;
        materials.add(material);
        // The compile scene is permanent, mobile model templates are not. Release
        // these references when either half of the source template is evicted.
        const probes: THREE.Mesh[] = [];
        for (const receiveShadow of [false, true]) {
          const mesh = new THREE.Mesh(geometry, material);
          mesh.receiveShadow = receiveShadow;
          probes.push(mesh);
          if (CAPS.boneTex) {
            const skin = new THREE.SkinnedMesh(geometry, material);
            skin.receiveShadow = receiveShadow;
            probes.push(skin);
          }
        }
        effects.add(...probes);
        const forget = () => {
          effects.remove(...probes);
          materials.delete(material);
          material.removeEventListener('dispose', forget);
          geometry.removeEventListener('dispose', forget);
        };
        material.addEventListener('dispose', forget);
        geometry.addEventListener('dispose', forget);
      });
    }
  }
}
export function* prepareFight(sightProbes?: THREE.Scene, asyncLoad = false) {
  const renderer = GL.renderer;
  if (!OPT.fightWarmup || !renderer) return;
  if (!target) {
    target = new THREE.WebGLRenderTarget(1, 1);
    // Keep a reference to each transient program. Disposing the last telegraph or number
    // between swings would otherwise evict it, even after the room had compiled it once.
    effects.add(new Tele({ k: 'circle', ahead: 0, r: 1 }, { low: true }).g);
    const sprite = new THREE.SpriteMaterial({ map: new THREE.Texture(), transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    effects.add(new THREE.Sprite(sprite));
    const plane = new THREE.PlaneGeometry();
    effects.add(new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: sprite.map, transparent: true, depthTest: false, depthWrite: false })));
    // 28g: Pin core toon & voxToon programs in the persistent `effects` scene so transient spawns/disposals
    // (e.g. summoned totem_flag, debris, blade props) never evict & synchronously recompile ~1.5s FXC shaders mid-fight.
    const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    const voxGeo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    const vc = voxGeo.attributes.position.count;
    voxGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(vc * 3).fill(1), 3));
    voxGeo.setAttribute('aVox', new THREE.BufferAttribute(new Float32Array(vc * 2), 2));
    voxGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(vc * 2).fill(1), 2));
    voxGeo.setAttribute('aOpen', new THREE.BufferAttribute(new Float32Array(vc * 4).fill(1), 4));
    voxGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(vc * 4), 4));
    voxGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(vc * 4), 4));
    const pinBone = new THREE.Bone();
    const pinSkel = new THREE.Skeleton([pinBone]);
    // Outlines can become visible for the first time when a crowd closes in.
    effects.add(new THREE.Mesh(voxGeo, occMaterial(1, false)));
    if (CAPS.boneTex) {
      const skin = new THREE.SkinnedMesh(voxGeo, occMaterial(1, true));
      skin.bind(pinSkel);
      effects.add(skin);
    }
    // Combo and reward plates first appear during combat. Pin both palette programs
    // in the UI pass even when no such widget exists at room entry.
    if (CAPS.boneTex && OPT.uiBatch) {
      for (const vertexColors of [false, true]) {
        const palette = new PartPalette(new THREE.MeshBasicMaterial({ vertexColors }), 1);
        const skin = new THREE.SkinnedMesh(voxGeo, palette.material);
        skin.bind(pinSkel);
        uiVariants.add(skin);
      }
    }
    const pinMats = [
      { geo: box, mat: toon(0xffffff) },
      { geo: voxGeo, mat: toon(0xffffff, { vertexColors: true }) },
      { geo: voxGeo, mat: voxToon({ actor: true }) },
      { geo: voxGeo, mat: voxToon({ actor: false }) },
    ];
    for (const { geo, mat } of pinMats) {
      for (const recv of [false, true]) {
        const m = new THREE.Mesh(geo, mat); m.receiveShadow = recv; effects.add(m);
        if (CAPS.boneTex && geo === voxGeo) {
          const sm = new THREE.SkinnedMesh(geo, mat); sm.receiveShadow = recv; sm.bind(pinSkel); effects.add(sm);
        }
      }
    }
    if (__WX__) {
      // The exit plaque uses its painted face for both colour and emissive.
      const plaque = toon(0xffffff, { map: sprite.map });
      plaque.emissiveMap = sprite.map;
      effects.add(new THREE.Mesh(plane, plaque));
      // Card icons fade in after the last wave. Their two UI lights differ
      // from the padded world lights, even for identical voxel materials.
      const src = voxToon(), icon = src.clone();
      icon.onBeforeCompile = src.onBeforeCompile;
      icon.customProgramCacheKey = src.customProgramCacheKey.bind(src);
      icon.transparent = true;
      uiVariants.add(new THREE.Mesh(voxGeo, icon),
        new THREE.Mesh(voxGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true })),
        new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: sprite.map, alphaTest: .5, transparent: true })));
    }
    blood.prepare();
  }
  const passes: [THREE.Scene, THREE.Camera, THREE.Scene][] = [[scene, camera, scene], [effects, camera, scene]];
  if (sightProbes?.children.length) passes.unshift([sightProbes, camera, scene]);
  const ui = UI3D.layer;
  if (ui) {
    ui.scene.traverse(o => {
      const mesh = o as THREE.Mesh, src = mesh.material as THREE.Material;
      if (!mesh.isMesh || !src || Array.isArray(src) || mesh.name === 'rigidBatch') return;
      // Slot icons can become transparent independently, and cards replace the last owner of a program.
      const key = [src.type, src.vertexColors, src.side, src.customProgramCacheKey(), !!(src as THREE.MeshBasicMaterial).map, src.toneMapped].join('|');
      if (variantKeys.has(key)) return;
      variantKeys.add(key);
      for (const transparent of [false, true]) {
        const mat = src.clone(); mat.transparent = transparent; mat.onBeforeCompile = src.onBeforeCompile; mat.customProgramCacheKey = src.customProgramCacheKey.bind(src);
        uiVariants.add(new THREE.Mesh(mesh.geometry, mat));
      }
    });
    passes.push([ui.scene, ui.camera, ui.scene], [uiVariants, ui.camera, ui.scene]);
  }
  syncBatches();
  const compiled = new Set<THREE.Material>();
  if (__WX__) {
    GL.compilePixels?.(compiled);
    compileLoadingBlade(renderer, compiled);
    if (OPT.slicedRoom) yield;
  }
  for (const [objects, view, lights] of passes) {
    if (OPT.slicedRoom) yield;
    const prev = renderer.getRenderTarget();
    // The loading blade renders between passes with the live target and lights.
    padLights();
    try {
      renderer.setRenderTarget(target);
      for (const m of renderer.compile(objects, view, lights)) compiled.add(m);
    } finally { renderer.setRenderTarget(prev); restoreLights(); }
  }
  // The transition can advance while drivers compile in parallel. Non-transition callers
  // use finishBuild synchronously and must never yield a promise.
  if (asyncLoad && renderer.extensions.has('KHR_parallel_shader_compile')) {
    const gl = renderer.getContext();
    const pending = new Set(compiled);
    while (pending.size && !gl.isContextLost()) {
      for (const m of pending) {
        const program = renderer.properties.get(m).currentProgram;
        if (!program || program.isReady()) pending.delete(m);
      }
      if (pending.size) yield new Promise<void>(resolve => setTimeout(resolve, 10));
    }
  }
  // r162 links lazily on the first uniform lookup; probes sharing a program only need to resolve it once.
  const linked = new Set<{ getUniforms(): unknown }>();
  let until = performance.now() + 3;
  for (const m of compiled) {
    const programs = renderer.properties.get(m).programs as Map<string, { getUniforms(): unknown }> | undefined;
    if (!programs) continue;
    for (const program of programs.values()) {
      if (linked.has(program)) continue;
      linked.add(program); program.getUniforms();
      if (OPT.slicedRoom && performance.now() >= until) { yield; until = performance.now() + 3; }
    }
  }
}
