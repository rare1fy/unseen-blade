import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { ActShow } from '../src/present/act/show';
import { makeSign } from '../src/present/act/yard';

it('keeps the selected road but does not start an unbaked map on the playable hideout frame', () => {
  const show: ActShow = Object.assign(Object.create(ActShow.prototype), {
    phase: 'yard', room: -1, ahead: [], aheadTurn: 0,
  });
  show['queueAhead'](true);
  const [job] = show['ahead'];
  expect(job.plan.map).toBeTruthy();
  const next = vi.spyOn(job.steps, 'next');
  show['workAhead']();
  expect(next).not.toHaveBeenCalled();
  expect(show['ahead'][0]).toBe(job);
  show['dropAhead']();
});

it('batches five wood panels while keeping lettering on the front of the same board', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ fillRect() {} }) }) });
  try {
    const root = makeSign('嵩南古道');
    const board = root.children[1] as THREE.Mesh<THREE.BoxGeometry, THREE.MeshLambertMaterial[]>;
    const g = board.geometry;
    expect(g.groups).toHaveLength(2);
    const front = g.groups.find(group => board.material[group.materialIndex!].map)!;
    const normals = Array.from(g.index!.array, i => g.attributes.normal.getZ(i));
    expect(normals.slice(front.start, front.start + front.count)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(normals.filter(z => z === 1)).toHaveLength(6);
  } finally {
    vi.unstubAllGlobals();
  }
});
