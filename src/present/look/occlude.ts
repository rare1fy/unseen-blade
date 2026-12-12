// Occluded-character silhouette outline mask:
// Foe bodies precede the hero mask, so a nearby enemy can hide only the overlapping part of the hero.
// Just before that (renderOrder 7 for foes, 8 for hero / allies / NPCs), a companion GreaterDepth pass writes ONLY the
// alpha channel of post.rt (RGB untouched via CustomBlending): 0.0 for hero/ally/NPC, 0.50 for foes (unoccluded world = 1.0).
// post.ts detects the silhouette boundary in screen space (zero extra render targets, zero self-occlusion, WebGL1 + WebGL2 safe).
import * as THREE from 'three';
import { OPT, CAPS } from '../engine/perfOpts';

export type OccKind = 0 | 1 | 2;
export const OCC_ORDER = { foe: 7, foeBody: 7.5, hero: 8, body: 9 } as const;

/** Cheap candidate check for the hero's GreaterDepth pass. The GPU resolves the actual overlap.
 *  Use a broad capsule around the camera ray to avoid flicker at the tips of moving limbs. */
export function nearHeroRay(eye: THREE.Vector3, hero: THREE.Vector3, foe: THREE.Vector3, radius: number, height: number) {
  const dx = eye.x - hero.x, dy = eye.y - hero.y - 1, dz = eye.z - hero.z;
  const fx = foe.x - hero.x, fy = foe.y + height * 0.5 - hero.y - 1, fz = foe.z - hero.z;
  const t = Math.max(0, Math.min(1, (dx * fx + dy * fy + dz * fz) / Math.max(1e-6, dx * dx + dy * dy + dz * dz)));
  return (fx - t * dx) ** 2 + (fz - t * dz) ** 2 < (1.1 + radius) ** 2 && Math.abs(fy - t * dy) < height * 0.5 + 1.2;
}

const OCC_VS = `
#include <skinning_pars_vertex>
varying float vWorldY;
void main() {
  #include <begin_vertex>
  #include <skinbase_vertex>
  #include <skinning_vertex>
  vWorldY = (modelMatrix * vec4(transformed, 1.0)).y;
  #include <project_vertex>
  // Slight depth bias suppresses grazing z-fights with nearby floor slabs while keeping real wall/pillar/tree occlusion crisp
  gl_Position.z += 0.0004 * gl_Position.w;
}
`;

const OCC_FS = `
precision mediump float;
uniform float uOcc;
varying float vWorldY;
void main() {
  // Never outline ground-contact soles/hems dipping slightly into floor geometry
  if (vWorldY < 0.24) discard;
  gl_FragColor = vec4(0.0, 0.0, 0.0, uOcc);
}
`;

const cache = new Map<string, THREE.ShaderMaterial>();

export function occMaterial(kind: 1 | 2, skinned: boolean): THREE.ShaderMaterial {
  const key = `${kind}|${skinned ? 1 : 0}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.ShaderMaterial({
      vertexShader: OCC_VS,
      fragmentShader: OCC_FS,
      uniforms: { uOcc: { value: kind === 1 ? 0.0 : 0.55 } },
      transparent: false,
      depthTest: true,
      depthWrite: false,
      depthFunc: THREE.GreaterDepth,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.OneFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.ZeroFactor,
      fog: false,
      toneMapped: false,
    });
    cache.set(key, m);
  }
  return m;
}

const unbatchedClones = new WeakMap<THREE.Object3D, THREE.Mesh[]>();

/** Tag an actor root for occluded-silhouette outlining (0 = off, 1 = hero/ally/NPC, 2 = foe). */
export function setActorOcc(root: THREE.Object3D, kind: OccKind) {
  const prev = (root.userData.occ as OccKind | undefined) ?? 0;
  root.userData.occ = kind;
  // Batched actors (RigidBatch) read root.userData.occ each frame in RigidBatch.sync().
  // Fallback for WebGL1 without float vertex textures or when OPT.batch is disabled:
  if (CAPS.boneTex && OPT.batch) {
    const old = unbatchedClones.get(root);
    if (old) { for (const c of old) c.visible = false; }
    return;
  }
  let list = unbatchedClones.get(root);
  if (!list && kind !== 0) {
    const k = kind;
    list = [];
    root.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as THREE.SkinnedMesh).isSkinnedMesh || m.userData.isOcc) return;
      const mat = m.material as THREE.Material;
      if (!mat || Array.isArray(mat) || mat.transparent) return;
      const c = new THREE.Mesh(m.geometry, occMaterial(k, false));
      c.userData.noBatch = true; c.userData.isOcc = true; c.userData.noTilt = true;
      c.castShadow = false; c.receiveShadow = false; c.frustumCulled = false;
      c.renderOrder = k === 1 ? OCC_ORDER.hero : OCC_ORDER.foe;
      m.add(c);
      list!.push(c);
    });
    unbatchedClones.set(root, list);
  }
  if (list && (prev !== kind || kind !== 0)) {
    const mat = kind !== 0 ? occMaterial(kind, false) : null;
    const order = kind === 1 ? OCC_ORDER.hero : OCC_ORDER.foe;
    for (const c of list) {
      if (mat && c.material !== mat) c.material = mat;
      c.renderOrder = order;
      const p = c.parent as THREE.Mesh | null;
      const pMat = p?.material as THREE.Material | undefined;
      c.visible = kind !== 0 && !!p?.visible && !!pMat && !pMat.transparent;
    }
  }
}

const propClones = new WeakMap<THREE.Object3D, THREE.Mesh[]>();
const isOpaqueMat = (mat: THREE.Material | THREE.Material[] | undefined) =>
  !!mat && (Array.isArray(mat) ? mat.every(x => !x.transparent) : !mat.transparent);

/** Tag an interactive 3D prop (stele, merchant stall, campfire, scroll altar, signboards, etc.) for occluded-silhouette outlining
 *  whenever buildings / walls / roofs / trees block it (works independently of RigidBatch). */
export function setPropOcc(root: THREE.Object3D | null | undefined, kind: OccKind) {
  if (!root) return;
  const prev = (root.userData.propOcc as OccKind | undefined) ?? 0;
  root.userData.propOcc = kind;
  let list = propClones.get(root);
  if (!list && kind !== 0) {
    const k = kind;
    list = [];
    root.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as THREE.SkinnedMesh).isSkinnedMesh || m.userData.isOcc) return;
      if (!isOpaqueMat(m.material)) return;
      const c = new THREE.Mesh(m.geometry, occMaterial(k, false));
      c.userData.noBatch = true; c.userData.isOcc = true; c.userData.noTilt = true;
      c.castShadow = false; c.receiveShadow = false; c.frustumCulled = false;
      c.renderOrder = k === 1 ? OCC_ORDER.hero : OCC_ORDER.foe;
      m.renderOrder = OCC_ORDER.body;
      m.add(c);
      list!.push(c);
    });
    propClones.set(root, list);
  }
  if (list && (prev !== kind || kind !== 0)) {
    const mat = kind !== 0 ? occMaterial(kind, false) : null;
    const order = kind === 1 ? OCC_ORDER.hero : OCC_ORDER.foe;
    for (const c of list) {
      if (mat && c.material !== mat) c.material = mat;
      c.renderOrder = order;
      const p = c.parent as THREE.Mesh | null;
      if (p) p.renderOrder = kind !== 0 ? OCC_ORDER.body : 0;
      c.visible = kind !== 0 && !!p?.visible && isOpaqueMat(p?.material);
    }
  }
}
