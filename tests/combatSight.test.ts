import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CombatSight, SEE_HOLES, voxToon } from '../src/present/look/voxkit';

function compile(m: THREE.Material) {
  const sh = { ...THREE.ShaderLib.toon, uniforms: {} } as Parameters<typeof m.onBeforeCompile>[0];
  m.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
  return sh;
}
function makeWorld() {
  const root = new THREE.Group();
  const geo = new THREE.BufferGeometry().setAttribute('aVox', new THREE.Float32BufferAttribute([0, 0], 2));
  const base = voxToon({ rim: 0.35, self: 0.03, edge: 0.16, hole: false });
  const live = new THREE.Mesh(geo, base), packed = new THREE.Mesh(geo, base), other = new THREE.Mesh(geo, base);
  live.userData.stageTerrain = packed.userData.stageTerrain = true;
  packed.userData.packedStatic = true;
  root.add(live, packed, other);
  return { root, base, live, packed, other, occHeightAt: () => 3.5 };
}

const sight = new CombatSight();
const feet = new THREE.Vector3();
const camera = new THREE.Vector3(0, 8, 12);
afterEach(() => { sight.begin(); sight.finish(); });

describe('战斗剖口', () => {
  it('在进房时准备地形和门楼的真实材质，首次遮挡直接复用，且不改写可见物体', () => {
    const stage = makeWorld();
    const gate = new THREE.Group();
    const top = new THREE.Mesh(stage.live.geometry, voxToon({ rim: 0.83 }));
    gate.add(top);
    const gates = [{ g: gate, kind: 'door', open: true, rect: { x0:-1, x1:1, z0:1, z1:2 } }];
    const probes = sight.warmup(stage, gates);
    expect(probes.children).toHaveLength(2);
    expect(stage.live.material).toBe(stage.base);
    expect(stage.other.parent).toBe(stage.root);
    expect(top.parent).toBe(gate);
    const warmed = probes.children.map(p => (p as THREE.Mesh).material);
    sight.begin();
    sight.add(stage, gates, camera, feet, 1.5);
    sight.finish(stage);
    expect(stage.live.material).toBe(warmed[0]);
    expect(top.material).toBe(warmed[1]);
  });
  it('同材质的预烘和现建地形共用一个剖口程序，未遮挡和非战斗帧还原不带 discard 的原材质', () => {
    const stage = makeWorld();
    sight.begin();
    sight.add(stage, [], camera, feet, 1.5);
    sight.finish(stage);
    const cut = stage.live.material;
    expect(cut).not.toBe(stage.base);
    expect(cut).toBe(stage.packed.material);
    expect(stage.other.material).toBe(stage.base);
    expect(compile(stage.base).fragmentShader).not.toContain('discard;');
    const sh = compile(cut);
    expect(sh.uniforms.uHole).toBe(SEE_HOLES);
    expect(sh.fragmentShader).toContain('void voxHole()');
    expect(sh.fragmentShader).toContain('voxHole();');
    expect(sh.fragmentShader).toContain('vWP.y < 0.42');
    expect(sh.fragmentShader).toContain('vWP.y < 1.16');
    expect(sh.fragmentShader).not.toContain('voxB4');
    expect(cut.customProgramCacheKey()).not.toBe(stage.base.customProgramCacheKey());
    sight.begin();
    sight.add({ ...stage, occHeightAt: () => 1.12 }, [], camera, feet, 1.5);
    sight.finish(stage);
    expect(stage.live.material).toBe(stage.base);
    sight.begin();
    sight.add(stage, [], camera, feet, 1.5);
    sight.finish(stage);
    expect(stage.live.material).toBe(cut);
    sight.begin();
    sight.finish();
    expect(stage.live.material).toBe(stage.base);
    expect(SEE_HOLES.value.every(h => h.w === 0)).toBe(true);
  });

  it('所有相机方位只碰朝向镜头的墙，直上及角色后方不触发', () => {
    const stage = makeWorld();
    for (let i = 0; i < 8; i++) {
      const x = Math.cos(i * Math.PI / 4), z = Math.sin(i * Math.PI / 4);
      const cam = new THREE.Vector3(x * 12, 8, z * 12);
      for (const side of [-1, 1]) {
        sight.begin();
        sight.add({ ...stage, occHeightAt: (a, b) => Math.abs(a*x + b*z - side*3) < 0.38 ? 3.5 : 0 }, [], cam, feet, 1.5);
        sight.finish(stage);
        expect(stage.live.material === stage.base).toBe(side === -1);
        if (side === 1) {
          const axis = compile(stage.live.material).uniforms.uSightAxis.value[0];
          expect(axis.x).toBeCloseTo(x, 6);
          expect(axis.y).toBeCloseTo(z, 6);
          expect(axis.z).toBeCloseTo(8/12, 6);
        }
      }
    }
    sight.begin();
    sight.add(stage, [], new THREE.Vector3(0, 12, 0), feet, 1.5);
    sight.finish(stage);
    expect(stage.live.material).toBe(stage.base);
  });

  it('过门后只剖开前景门楣，未开的门封闭如常，场景切换回收旧门材质', () => {
    const stage = { ...makeWorld(), occHeightAt: () => 0 };
    const g = new THREE.Group(), lintel = stage.other;
    g.add(lintel);
    const gate = { kind: 'door', g, rect: { x0: -2, x1: 2, z0: 2, z1: 2.3 }, open: false };
    for (const open of [false, true]) {
      sight.begin();
      sight.add(stage, [{ ...gate, open }], camera, feet, 1.5);
      sight.finish(stage);
      expect(lintel.material === stage.base).toBe(!open);
      expect(stage.live.material).toBe(stage.base);
    }
    sight.begin();
    sight.finish(makeWorld());
    expect(lintel.material).toBe(stage.base);
  });

  it('烘焙材质切换后保留原光照注入和释放链，最多保护四人', () => {
    const stage = makeWorld(), baked = stage.base.clone();
    baked.onBeforeCompile = (sh, r) => {
      stage.base.onBeforeCompile(sh, r);
      sh.uniforms.terrainDepth = { value: 1 };
    };
    sight.begin();
    sight.add(stage, [], camera, feet, 1.5);
    sight.finish(stage);
    const first = stage.packed.material;
    stage.packed.material = baked;
    sight.begin();
    for (let i = 0; i < 6; i++) sight.add(stage, [], camera, new THREE.Vector3(i, 0, 0), 1.5);
    sight.finish(stage);
    const cut = stage.packed.material;
    expect(cut).not.toBe(first);
    expect(compile(cut).uniforms.terrainDepth.value).toBe(1);
    expect(SEE_HOLES.value.map(h => h.x)).toEqual([0, 1, 2, 3]);
    sight.begin();
    sight.finish();
    expect(stage.packed.material).toBe(baked);
    const disposed = vi.fn();
    cut.addEventListener('dispose', disposed);
    baked.dispose();
    expect(disposed).toHaveBeenCalledOnce();
  });
});
