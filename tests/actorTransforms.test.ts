import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, SkinnedMesh } from 'three';
import { expect, it } from 'vitest';
import { BattleActor } from '../src/present/bestiary/battle';
import { OPT } from '../src/present/engine/perfOpts';
import { batchActor, releaseActorBatch, syncBatches } from '../src/present/engine/rigidBatch';
import { prepareActorFaceModel, buildSmoothCelRig } from '../src/present/look/actorFace';
import { FINE_WHITE } from '../src/present/act/heroineFine';
import '../src/present/act/ninjaAct';
import '../src/present/act/foes/hj_models';
import '../src/present/act/foes/hj_poses';

it('keeps the same pose without walking unrelated branches for each joint query', () => {
  const { poseMatrices, poseLod } = OPT;
  OPT.poseLod = false;
  try {
    for (const id of [FINE_WHITE, 'hj_archer', 'hj_brute', 'hj_taoist']) {
      const pair = [new BattleActor(id), new BattleActor(id)];
      const visits = [0, 0];
      let posing = false;
      try {
        pair.forEach((actor, i) => {
          actor.t = 1;
          actor.root.scale.set(1.1, 0.86, 1.05);
          const sibling = new Group();
          actor.bones.root.add(sibling);
          sibling.updateMatrixWorld = () => { if (posing) visits[i]++; };
          actor.attack(1);
        });
        for (let frame = 0; frame < 30; frame++) {
          posing = true;
          pair.forEach((actor, i) => {
            OPT.poseMatrices = i === 1;
            actor.home.x += 0.02;
            actor.yaw += 0.05;
            actor.update(1 / 30);
          });
          const [a, b] = pair;
          // The renderer performs one final propagation for both actors.
          posing = false;
          a.root.updateMatrixWorld(true);
          b.root.updateMatrixWorld(true);
          for (const [name, bone] of Object.entries(a.bones)) {
            expect(bone.matrixWorld.equals(b.bones[name].matrixWorld), a.def.id + '/' + name).toBe(true);
          }
        }
        expect(visits[0]).toBeGreaterThan(0);
        expect(visits[1]).toBe(0);
      } finally { for (const actor of pair) actor.dispose(); }
    }
  } finally { OPT.poseMatrices = poseMatrices; OPT.poseLod = poseLod; }
});

it.each([256, 257])('keeps all four rigid vertex influences exact with %i parts', count => {
  const root = new Group(), parent = new Group();
  const geo = new PlaneGeometry(), mat = new MeshBasicMaterial();
  parent.add(root);
  for (let i = 0; i < count; i++) root.add(new Mesh(geo, mat));
  batchActor(root);
  try {
    syncBatches();
    const batch = root.getObjectByName('rigidBatch') as SkinnedMesh;
    const { skinIndex, skinWeight } = batch.geometry.attributes;
    expect(skinIndex.array.BYTES_PER_ELEMENT).toBe(count <= 256 ? 1 : 2);
    expect(skinWeight.array.BYTES_PER_ELEMENT).toBe(1);
    for (let i = 0; i < count; i++) {
      const v = i * geo.attributes.position.count;
      expect([skinIndex.getX(v), skinIndex.getY(v), skinIndex.getZ(v), skinIndex.getW(v)]).toEqual([i, 0, 0, 0]);
      expect([skinWeight.getX(v), skinWeight.getY(v), skinWeight.getZ(v), skinWeight.getW(v)]).toEqual([1, 0, 0, 0]);
    }
  } finally { releaseActorBatch(root); geo.dispose(); mat.dispose(); }
});

it('keeps every face normal and boundary corner when retaining only the face plane', () => {
  const saved = OPT.actorScratch;
  function faceNormals(compact: boolean) {
    OPT.actorScratch = compact;
    const vc = FINE_WHITE.build();
    const rig = buildSmoothCelRig(vc, prepareActorFaceModel(vc, FINE_WHITE.id));
    const normals = rig.faceGeo!.attributes.aSmoothN.array;
    for (const mesh of rig.meshes) mesh.geometry.dispose();
    rig.faceGeo!.dispose();
    rig.material?.dispose();
    for (const texture of rig.textures ?? []) texture.dispose();
    return normals;
  }
  try { expect(faceNormals(true)).toEqual(faceNormals(false)); }
  finally { OPT.actorScratch = saved; }
});
