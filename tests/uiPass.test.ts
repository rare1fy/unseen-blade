import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { UiPass } from '../src/present/look/uiPass';

it.each([true, false])('shares the live UI render targets without cloning them (HDR %s)', hdr => {
  const pass = new UiPass({} as THREE.WebGLRenderer, 0, hdr);
  const bloom = new THREE.WebGLRenderTarget(4, 4);
  pass.mat.uniforms.tBloom.value = bloom.texture;
  const warn = vi.spyOn(console, 'warn');
  try {
    pass['initRects']();
    const tile = (pass['rs'].children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material;
    expect(warn.mock.calls.flat().join(' ')).not.toContain('Textures of render targets cannot be cloned');
    expect(tile).not.toBe(pass.mat);
    expect(tile.uniforms).toBe(pass.mat.uniforms);
    expect([tile.depthTest, tile.depthWrite, tile.depthFunc]).toEqual([true, true, THREE.LessDepth]);
    expect([pass.mat.depthTest, pass.mat.depthWrite]).toEqual([false, false]);
    for (const key of ['vertexShader', 'fragmentShader', 'transparent', 'blending', 'blendSrc', 'blendDst',
      'blendSrcAlpha', 'blendDstAlpha'] as const) expect(tile[key]).toBe(pass.mat[key]);
    pass.setSize(844, 390);
    expect(tile.uniforms.uRes.value.toArray()).toEqual([844, 390]);
    expect(tile.uniforms.tColor.value).toBe(pass.rt.texture);
    expect(tile.uniforms.tDepth.value).toBe(pass.rt.depthTexture);
    expect(tile.uniforms.tBloom.value).toBe(bloom.texture);
  } finally {
    warn.mockRestore();
    bloom.dispose();
    pass.rt.dispose();
  }
});
