import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { padLights, restoreLights, scene } from '../src/present/engine/world';
import { QUALITY } from '../src/present/look/quality';
import { OPT } from '../src/present/engine/perfOpts';
import { VoxChar, VoxWorld } from '../src/present/look/voxkit';
import { bakeTerrainLight } from '../src/present/scenes/terrainLight';
import { makeCanvas, markPersistentCanvas, canvasPoolStats } from '../src/platform/index';
import { boonAtlasIcon3D, moveAtlasIcon3D, relicAtlasIcon3D } from '../src/present/act/atlasIcon3d';

function surface(meshes: THREE.Mesh[]) {
  const a = new THREE.Vector3(), b = a.clone(), c = a.clone();
  let area = 0, triangles = 0;
  for (const m of meshes) {
    const g = m.geometry, p = g.attributes.position, idx = g.index!;
    for (let i = 0; i < idx.count; i += 3) {
      a.fromBufferAttribute(p, idx.getX(i)); b.fromBufferAttribute(p, idx.getX(i+1)); c.fromBufferAttribute(p, idx.getX(i+2));
      area += b.sub(a).cross(c.sub(a)).length() / 2; triangles++;
    }
  }
  return { area, triangles };
}

describe('mobile room rendering', () => {
  it('joins exposed faces without losing surface area on a two-colour actor', () => {
    const actor = new VoxChar(0.035);
    actor.box(-4,0,-3,4,6,3,0x452b11).box(-1,4,-3,1,6,3,0xc4a281);
    const saved = OPT.greedyActors;
    try {
      OPT.greedyActors = false; const original = surface(actor.build({ jitter: 0 }).meshes);
      OPT.greedyActors = true; const merged = surface(actor.build({ jitter: 0 }).meshes);
      expect(merged.area).toBeCloseTo(original.area, 6);
      expect(merged.triangles).toBeLessThan(original.triangles);
    } finally { OPT.greedyActors = saved; }
  });

  it('keeps all real lamps on high and restores lamps after the mobile pass', () => {
    const lights = Array.from({ length: 21 }, () => new THREE.PointLight());
    const oldTier = QUALITY.tier;
    scene.add(...lights);
    try {
      QUALITY.tier = 'high'; padLights();
      expect(lights.filter(l => l.visible)).toHaveLength(21);
      restoreLights(); QUALITY.tier = 'mid'; padLights();
      expect(lights.filter(l => l.visible)).toHaveLength(2);
      restoreLights(); expect(lights.every(l => l.visible)).toBe(true);
    } finally { restoreLights(); QUALITY.tier = oldTier; scene.remove(...lights); }
  });

  it('bakes the permanent roof over the floor and excludes a removable prop', () => {
    const floor = new THREE.Mesh(new THREE.BoxGeometry(10, 0.2, 10));
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2, 0.2, 2).translate(-2, 3, 0));
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(2, 0.5, 0));
    const empty = bakeTerrainLight([floor, roof], [0,1,0])!;
    const withCrate = bakeTerrainLight([floor, roof, crate], [0,1,0])!;
    const at = (x: number) => Math.floor(-empty.back/empty.step)*empty.size + Math.floor((x-empty.left)/empty.step);
    expect(empty.depth[at(-2)]).toBe(255);
    expect(empty.depth[at(2)]).toBe(empty.depth[at(0)]);
    expect(withCrate.depth[at(2)]).toBeGreaterThan(empty.depth[at(2)]);
    expect(bakeTerrainLight([])).toBeNull();
  });

  it('merges constant-AO wall-base strips in VoxWorld and culls unseen north/ground faces', () => {
    const w = new VoxWorld(0.07);
    // 12-cell-long floor + 12-cell-long wall creating a 12-cell AO strip along the base
    w.box(0, 0, 0, 11, 0, 3, 0x808080);
    w.box(0, 1, 0, 11, 3, 0, 0x606060);
    const full = w.build({ ground: false, cullNorth: false });
    const culled = w.build({ ground: true, cullNorth: true });
    const fullStats = surface(full), culledStats = surface(culled);
    // Without constant-AO merging, the 12-cell wall-base floor & wall seams would emit 24 separate quads (48+ tris) alone.
    // With constant-AO strip merging, the entire L-wall builds in well under 40 triangles!
    expect(fullStats.triangles).toBeLessThan(40);
    expect(culledStats.triangles).toBeLessThan(fullStats.triangles);
  });

  it('recycles transient makeCanvas instances on Texture.dispose and protects persistent canvases', () => {
    const FakeCanvas = class {
      width = 0;
      height = 0;
      getContext() { return { clearRect() {} }; }
    };
    const g = globalThis as any;
    const prevDoc = g.document;
    g.document = { createElement: () => new FakeCanvas() };
    try {
      const baseCreated = canvasPoolStats.created;
      const baseReused = canvasPoolStats.reused;
      const c1 = makeCanvas(256, 128) as any;
      expect(c1.width).toBe(256);
      expect(canvasPoolStats.created).toBe(baseCreated + 1);
      const tex = new THREE.CanvasTexture(c1);
      tex.dispose();
      // Immediately shrunk to 1x1 and returned to reuse pool
      expect(c1.width).toBe(1);
      expect(c1.height).toBe(1);
      const c2 = makeCanvas(64, 64) as any;
      expect(c2).toBe(c1);
      expect(c2.width).toBe(64);
      expect(canvasPoolStats.reused).toBe(baseReused + 1);

      // Persistent UI slot canvases are never shrunk on intermediate texture replacement
      const cPersist = markPersistentCanvas(makeCanvas(320, 180) as any);
      const pTex = new THREE.CanvasTexture(cPersist);
      pTex.dispose();
      expect(cPersist.width).toBe(320);
      expect(cPersist.height).toBe(180);
    } finally {
      g.document = prevDoc;
    }
  });

  it('builds pure flat 2D icons across boons, moves, and relics with zero 3D wobble', () => {
    const boon = boonAtlasIcon3D('bleed', true)!;
    const move = moveAtlasIcon3D('chase')!;
    const relic = relicAtlasIcon3D('cauldron')!;
    for (const ico of [boon, move, relic]) {
      expect(ico).toBeTruthy();
      expect(ico.userData.flat2D).toBe(true);
      expect(ico.userData.noTilt).toBe(true);
      ico.idle(12.34, 0.25, 0.8);
      expect(ico.pivot.rotation.x).toBe(0);
      expect(ico.pivot.rotation.y).toBe(0);
      expect(ico.pivot.rotation.z).toBe(0);
      ico.dispose();
    }
  });
});
