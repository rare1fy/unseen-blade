import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { finishBuild } from '../src/present/engine/buildSteps';
import { OPT } from '../src/present/engine/perfOpts';
import { shadowBake, shadowTiles, restoreShadowTiles, updateStageTiles, type ShadowLayout } from '../src/present/engine/shadowTiles';
import { QUALITY } from '../src/present/look/quality';

function tile(x: number, count: number) {
  return {
    box: [x, 0, 0, x + count, 1, 0], sphere: [x + count / 2, 0.5, 0, 2],
    ends: [0, count * 6, count * 6, count * 6, count * 6, count * 6],
  };
}

// Two adjacent faces can merge at a distance. The third face belongs to a distant tile.
// The last face stays near the first two and uses the other AO diagonal.
function terrain(ordered: boolean) {
  const geometry = new THREE.BufferGeometry();
  const points = [-2, -1, 90, 1].flatMap(x => [x, 0, 0, x+1, 0, 0, x+1, 1, 0, x, 1, 0]);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(Array(16).fill([0, 0, 1]).flat(), 3));
  const layout: ShadowLayout = {
    tiles: [tile(-2, 2), tile(90, 1), tile(1, 1)], partner: new Int32Array([2, -1, 0, 0]),
  };
  if (ordered) {
    // V1/V3 store arbitrary face order per tile. Sorting by tile would change the draw order.
    layout.tiles.reverse();
    layout.order = new Uint32Array([3, 2, 0, 1]);
  }
  const indices = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11, 13, 14, 15, 13, 15, 12];
  const data = ordered ? new Uint32Array(indices) : new Uint16Array(indices);
  geometry.setIndex(new THREE.BufferAttribute(data, 1));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  mesh.userData.stageTerrain = true;
  new THREE.Scene().add(new THREE.Group().add(mesh));
  const shadows = finishBuild(restoreShadowTiles(mesh, layout));
  return { mesh, geometry, indices, dispose() {
    for (const t of shadows) t.geometry.dispose();
    geometry.dispose();
    mesh.material.dispose();
  } };
}

describe('camera tile index rebuilds', () => {
  it('reuses the hideout index within its padded frustum and refreshes before a new face can appear', () => {
    const { mesh, geometry, indices, dispose } = terrain(true);
    const camera = new THREE.OrthographicCamera(-4, 4, 3, -3, 1, 80);
    const draw = (x: number) => {
      camera.position.set(x, 0, 40);
      camera.updateMatrixWorld(true);
      updateStageTiles(camera);
      return Array.from(geometry.index!.array.subarray(0, geometry.drawRange.count));
    };
    try {
      mesh.userData.hideoutTerrain = true;
      expect(draw(83.5)).toEqual([]);
      const version = geometry.index!.version;
      for (let i = 1; i <= 12; i++) draw(83.5 + i * 0.1);
      expect(geometry.index!.version).toBe(version);
      expect(draw(86.1)).toEqual(indices.slice(12, 18));
      expect(draw(76)).toEqual([]);
      camera.zoom = 0.25;
      camera.updateProjectionMatrix();
      expect(draw(76)).toEqual(indices.slice(12, 18));
      mesh.position.x = -70;
      expect(draw(76)).toEqual([]);
    } finally { dispose(); }
  });

  it.each([false, true])('keeps original order, partner corners and upload ranges (explicit order = %s)', ordered => {
    const tier = QUALITY.tier, cameraTiles = OPT.cameraTiles, shadowTiles = OPT.shadowTiles;
    const { geometry, indices, dispose } = terrain(ordered);
    const camera = new THREE.OrthographicCamera(-4, 4, 3, -3, 1, 80);
    const index = geometry.index!;
    const draw = (x: number) => {
      camera.position.set(x, 0, 40);
      camera.updateMatrixWorld(true);
      updateStageTiles(camera);
      return Array.from(index.array.subarray(0, geometry.drawRange.count));
    };
    try {
      OPT.cameraTiles = OPT.shadowTiles = true;
      QUALITY.tier = 'mid';
      const merged = [0, 5, 6, 0, 6, 3, ...indices.slice(18)];
      expect(draw(0)).toEqual(merged);
      expect(index.updateRanges).toEqual([{ start: 0, count: merged.length }]);
      const version = index.version;
      draw(0);
      expect(index.version).toBe(version);
      QUALITY.tier = 'high';
      expect(draw(0)).toEqual([...indices.slice(0, 12), ...indices.slice(18)]);
      expect(draw(90)).toEqual(indices.slice(12, 18));
      expect(draw(45)).toEqual([]);
      expect(index.updateRanges).toEqual([]);
      OPT.cameraTiles = false;
      expect(draw(45)).toEqual(indices);
      OPT.cameraTiles = true;
      QUALITY.tier = 'mid';
      expect(draw(0)).toEqual(merged);
    } finally {
      QUALITY.tier = tier;
      OPT.cameraTiles = cameraTiles;
      OPT.shadowTiles = shadowTiles;
      dispose();
    }
  });
});

it('matches both endpoints and the last identical edge even on a hash collision', () => {
  const old = OPT.edgeLookup, capture = shadowBake.capture;
  const build = (fast: boolean) => {
    OPT.edgeLookup = fast;
    const g = new THREE.BufferGeometry();
    // Duplicate, nearby unequal start, unequal end, different colour, distant tile.
    const xs = [0, 1, 1, 1.00001, 1, 1, 85];
    const pos = xs.flatMap((x,i) => [x,0,0, x+1,0,0, x+1,1,0, x,i === 4 ? 1.00001 : 1,0]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(xs.flatMap(() => Array(4).fill([0,0,1]).flat()), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(xs.flatMap((_,i) => Array(12).fill(i === 5 ? 1 : 0)), 3));
    g.setIndex(xs.flatMap((_,i) => [0,1,2,0,2,3].map(k => i*4+k)));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
    let partners: number[] = [];
    shadowBake.capture = (_, layout) => { partners = Array.from(layout.partner); };
    for (const t of shadowTiles(m)) t.geometry.dispose();
    g.dispose(); m.material.dispose();
    return partners;
  };
  try {
    expect(build(false)[0]).toBe(3);
    expect(build(true)).toEqual(build(false));
  } finally { OPT.edgeLookup = old; shadowBake.capture = capture; }
});
