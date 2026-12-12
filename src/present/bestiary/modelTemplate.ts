import * as THREE from 'three';
import type { ModelDef } from './models';
import type { Bone } from '../actors/rig';
import { templateGeometry } from '../engine/rigidBatch';
import { finishBuild } from '../engine/buildSteps';
import { VoxChar } from '../look/voxkit';
import { OPT } from '../engine/perfOpts';
import { mobileMemorySaverEnabled } from '../../platform/edition';
import { prepareActorFaceModel, buildSmoothCelRig, buildSmoothCelRigSteps, type FaceFactory } from '../look/actorFace';

function build(def: ModelDef) { return finishBuild(buildSteps(def)); }
function* buildSteps(def: ModelDef) {
  const v = def.build(), lv = v as typeof v & { u?: number; p?: number; k?: number; extent?: { top: number; width: number } };
  const cx = lv.u ?? lv.k ?? v.s, cy = lv.p ?? lv.k ?? v.s;
  const options = { glow: def.glow ?? 1.35, jitter: 0, self: (def.self ?? 0.06) + 0.1, rim: 1.1, edge: 0.13 };
  // Some roster models supply their own rig builder. They keep their pivots and unit conversion.
  // Fine 3.5 cm humanoids (heroine, NPCs, generals, bosses, soldiers) use the 100% smooth-normal cel pipeline + 2× animated faces.
  // Static props/totems (totem_flag, totem_cauldron) stay on greedy VoxChar.
  const isFineHumanoid = def.kind === 'biped' && v.s < 0.05 && v.build === VoxChar.prototype.build && v.bonesAbs.has('head') && !def.id.startsWith('totem_');
  const rig: {
    bones: Record<string, Bone>;
    meshes: THREE.Mesh[];
    root: Bone;
    faceFactory?: FaceFactory;
    faceGeo?: THREE.BufferGeometry;
    textures?: THREE.Texture[];
    material?: THREE.Material;
  } = isFineHumanoid
    ? (OPT.slicedRoom ? yield* buildSmoothCelRigSteps(v, prepareActorFaceModel(v, def.id, def.previousLook), { glow: options.glow }) : buildSmoothCelRig(v, prepareActorFaceModel(v, def.id, def.previousLook), { glow: options.glow }))
    : (OPT.slicedRoom && v.build === VoxChar.prototype.build ? yield* v.buildSteps(options) : v.build(options));
  let top = lv.extent?.top ?? 0, width = lv.extent?.width ?? 0;
  if (top <= 0) for (const c of v.cells.values()) {
    top = Math.max(top, (c.y + 1) * cy); width = Math.max(width, (Math.abs(c.x + 0.5) + 0.5) * 2 * cx);
  }
  const sc = def.scale ?? 1;
  if (sc !== 1) rig.root.scale.setScalar(sc);
  return { ...rig, cx, cy, top: top * sc, width: width * sc };
}

type Rig = ReturnType<typeof build>;
const cache = new Map<ModelDef, { builder: ModelDef['build']; glow?: number; self?: number; greedy: boolean; atlas: boolean; rig: Rig }>();
// voxEdit installs a new builder when an edited .vox is loaded. Code-only comparison models have separate definitions.
export function modelTemplate(def: ModelDef) { return finishBuild(modelTemplateSteps(def)); }
export function* modelTemplateSteps(def: ModelDef) {
  const prev = cache.get(def);
  if (prev && prev.builder === def.build && prev.glow === def.glow && prev.self === def.self && prev.greedy === OPT.greedyActors && prev.atlas === OPT.atlasActors) return prev.rig;
  if (prev) disposeRig(prev.rig);
  const rig = yield* buildSteps(def);
  rig.root.traverse(o => { if (o instanceof THREE.Mesh) templateGeometry.add(o.geometry); });
  cache.set(def, { builder: def.build, glow: def.glow, self: def.self, greedy: OPT.greedyActors, atlas: OPT.atlasActors, rig });
  return rig;
}

function disposeRig(rig: Rig) {
  rig.root.traverse(o => {
    if (o instanceof THREE.Mesh) {
      templateGeometry.delete(o.geometry);
      o.geometry.dispose();
    }
  });
  rig.faceGeo?.dispose();
  rig.material?.dispose();
  if (rig.textures) for (const t of rig.textures) t.dispose();
}

/** Evict cached voxel character templates not needed in the current chapter/scene so 70+ ROSTER models don't accumulate in VRAM!
 *  Disabled on Steam/PC (`!mobileMemorySaverEnabled()`) so every enemy/boss mesh stays resident in VRAM for zero-stutter spawns. */
export function pruneModelTemplates(keepPrefixes?: ReadonlyArray<string>, keepExact?: ReadonlySet<string>) {
  if (!mobileMemorySaverEnabled()) return;
  for (const [def, entry] of [...cache.entries()]) {
    if (def.id === 'rogue' || def.id === 'ronin_iai' || def.id === 'hj_blade') continue;
    if (keepExact?.has(def.id)) continue;
    if (keepPrefixes?.some(p => def.id.startsWith(p))) continue;
    disposeRig(entry.rig);
    cache.delete(def);
  }
}
export function actorModel(def: ModelDef): Rig {
  if (!OPT.fightWarmup) return build(def);
  const t = modelTemplate(def), root = t.root.clone(true), copy = new Map<THREE.Object3D, THREE.Object3D>();
  const pair = (a: THREE.Object3D, b: THREE.Object3D) => {
    copy.set(a,b);
    for (let i = 0; i < a.children.length; i++) pair(a.children[i], b.children[i]);
  };
  pair(t.root, root);
  const bones: Record<string, Bone> = {};
  for (const [name, original] of Object.entries(t.bones)) {
    const b = bones[name] = copy.get(original)! as Bone;
    if (original.rest) b.rest = { p: original.rest.p.clone(), r: original.rest.r.clone(), s: original.rest.s.clone() };
  }
  return { ...t, root, bones, meshes: t.meshes.map(m => copy.get(m)! as THREE.Mesh) };
}
