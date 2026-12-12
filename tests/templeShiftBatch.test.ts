import * as THREE from 'three';
import { expect, it } from 'vitest';
import { TempleShiftCollapseFx } from '../src/present/act/templeShiftFx';
import { CAPS } from '../src/present/engine/perfOpts';
import { syncBatches } from '../src/present/engine/rigidBatch';

it.each([true, false])('keeps moving temple debris in the correct pose with bone textures = %s', boneTex => {
  const saved = CAPS.boneTex;
  CAPS.boneTex = boneTex;
  const fx = new TempleShiftCollapseFx();
  try {
    const root = new THREE.Group();
    root.position.y = -13;
    root.add(fx.group);
    const piece = fx.group.children.find(o => o.children.some(c =>
      c instanceof THREE.Mesh && c.material instanceof THREE.MeshLambertMaterial))!;
    const box = piece.children[0] as THREE.Mesh;
    piece.visible = true;
    piece.position.set(4, 7, -1);
    piece.rotation.z = 0.8;
    syncBatches();
    root.updateMatrixWorld(true);
    const group = fx.group.children.find((o): o is THREE.SkinnedMesh =>
      o instanceof THREE.SkinnedMesh && o.material === box.material);
    if (!boneTex) {
      expect(group).toBeUndefined();
      expect(box.layers.isEnabled(0)).toBe(true);
      expect(box.geometry.index!.count).toBe(36);
      return;
    }
    expect(group?.visible).toBe(true);
    expect(box.layers.isEnabled(0)).toBe(false);
    const skin = group!.skeleton;
    skin.update();
    const index = skin.bones.findIndex(o => o.id === box.id);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(Array.from(skin.boneMatrices.slice(index * 16, index * 16 + 16)))
      .toEqual(box.matrixWorld.elements.map(Math.fround));
    piece.visible = false;
    syncBatches();
    skin.update();
    expect(skin.boneMatrices[index * 16]).toBe(0);
  } finally {
    fx.dispose();
    CAPS.boneTex = saved;
  }
});
