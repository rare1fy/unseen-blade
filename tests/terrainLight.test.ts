import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { OPT } from '../src/present/engine/perfOpts';
import { QUALITY } from '../src/present/look/quality';
import { addTerrainCasters, bakeTerrainLight, stageLighting } from '../src/present/scenes/terrainLight';

describe('room light and terrain receivers', () => {
  it('adds tall foliage to a packed depth map on the shadow side and saturates heights above the pack range', () => {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(14, 0.1, 8));
    const field = bakeTerrainLight([deck], [8, 16, -6])!;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1, 0.2, 1).translate(0, 4, 0).toNonIndexed());
    const at = (x: number, z: number) => field.depth[Math.floor((z - field.back) / field.step) * field.size + Math.floor((x - field.left) / field.step)];
    const open = at(-2, 1.5);
    for (const _ of addTerrainCasters(field, [canopy])) { /* exhaust the incremental bake */ }
    expect(at(-2, 1.5)).toBe(255);
    expect(at(2, 1.5)).toBe(open);
  });

  it('preserves surface shader hooks on quality changes and leaves the locked shared material untouched', () => {
    const original = new THREE.MeshToonMaterial();
    original.onBeforeCompile = shader => { shader.uniforms.uRoomTint = { value: 1 }; };
    const floor = new THREE.Mesh(new THREE.BoxGeometry(6, 0.1, 6), original);
    const earth = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), original);
    const field = bakeTerrainLight([floor])!;
    const previous = QUALITY.tier, baked = OPT.bakedShadows;
    const lighting = stageLighting([floor], earth, field, [], true);
    function compile() {
      const shader = { ...THREE.ShaderLib.toon, uniforms: {} as Record<string, THREE.IUniform> };
      floor.material.onBeforeCompile(shader as Parameters<THREE.Material['onBeforeCompile']>[0], {} as THREE.WebGLRenderer);
      expect(shader.uniforms.uRoomTint.value).toBe(1);
      return shader;
    }
    try {
      OPT.bakedShadows = true;
      QUALITY.tier = 'high'; lighting.sync();
      const high = compile();
      expect(high.fragmentShader).toContain('mix(1.0, getShadow( directionalShadowMap');
      expect(high.uniforms.terrainDepth).toBeUndefined();
      QUALITY.tier = 'mid'; lighting.sync();
      const mid = compile();
      expect(mid.uniforms.terrainDepth.value).toBe(lighting.receiver!.tex);
      expect(mid.fragmentShader).toContain('vec4 occluded');
      expect(mid.fragmentShader).toContain('mix(1.0, getShadow( directionalShadowMap');
      QUALITY.tier = 'high'; lighting.sync();
      expect(compile().uniforms.terrainDepth).toBeUndefined();
      const locked = stageLighting([floor], earth, field);
      locked.dispose();
      expect(original.customProgramCacheKey()).not.toContain('field-shadow');
    } finally {
      lighting.dispose();
      OPT.bakedShadows = baked; QUALITY.tier = previous;
    }
  });
});
