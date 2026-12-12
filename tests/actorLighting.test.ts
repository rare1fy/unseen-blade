import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { padLights, restoreLights, scene } from '../src/present/engine/world';
import { ACTOR_CEL_LIGHT, ACTOR_CEL_TINT, createActorCelMaterial, setActorCelOverride, syncActorCelLight } from '../src/present/look/actorFace';
import { ACTOR_ENV } from '../src/present/look/actorLighting';
import { QUALITY } from '../src/present/look/quality';

const tier = QUALITY.tier;
afterEach(() => {
  QUALITY.tier = tier;
  setActorCelOverride(null);
  syncActorCelLight(new THREE.Scene());
});

describe('world-space cel light', () => {
  it('tracks the sun direction independently of the camera-following shadow box and honours locked shots', () => {
    const room = new THREE.Scene();
    const sun = new THREE.DirectionalLight(0xffddb0, 2);
    sun.castShadow = true;
    sun.position.set(-7, 10, -6);
    room.add(sun, sun.target);
    syncActorCelLight(room);
    const initial = ACTOR_CEL_LIGHT.value.clone();
    expect(initial.x).toBeLessThan(0);
    sun.position.x += 12;
    sun.target.position.x += 12;
    syncActorCelLight(room);
    expect(ACTOR_CEL_LIGHT.value.distanceTo(initial)).toBeLessThan(1e-6);
    room.userData.rigLocked = true;
    syncActorCelLight(room);
    expect(ACTOR_CEL_LIGHT.value.x).toBeGreaterThan(0);
    expect(ACTOR_ENV.uCelKey.value.w).toBe(0);
    room.userData.rigLocked = false;
    setActorCelOverride({ dir: [0, 1, 0], tint: [0.4, 0.5, 0.9] });
    syncActorCelLight(room);
    expect(ACTOR_CEL_LIGHT.value.toArray()).toEqual([0, 1, 0]);
    expect(ACTOR_CEL_TINT.value.toArray()).toEqual([0.4, 0.5, 0.9]);
    expect(ACTOR_ENV.uCelKey.value.w).toBe(0);
  });

  it('receives the current shadow texture or the correct baked height projection after a tier change', () => {
    const room = new THREE.Scene(), sun = new THREE.DirectionalLight();
    sun.castShadow = true;
    sun.shadow.map = new THREE.WebGLRenderTarget(32, 32);
    room.add(sun);
    const tex = new THREE.DataTexture();
    room.userData.actorTerrainLight = { tex, field: { size: 64, step: 0.25, left: -8, back: -8, dx: 0.5, dz: -0.5, height: 8, bottom: -2 } };
    QUALITY.tier = 'high';
    syncActorCelLight(room);
    expect(ACTOR_ENV.uCelDepth.value).toBe(sun.shadow.map.texture);
    QUALITY.tier = 'low';
    syncActorCelLight(room);
    expect(ACTOR_ENV.uCelDepth.value).toBe(tex);
    const p = new THREE.Vector3(1, 2, -1).applyMatrix4(ACTOR_ENV.uCelProjection.value);
    expect(p.x).toBeCloseTo(0.5);
    expect(p.y).toBeCloseTo(0.5);
    expect(p.z).toBeCloseTo(128 / 255);
    syncActorCelLight(new THREE.Scene());
    expect(ACTOR_ENV.uCelDepth.value).toBeNull();
    tex.dispose();
    sun.shadow.map.dispose();
  });

  it('uses the lamp budget and nested light transforms without exposing padding or stale slots', () => {
    const lantern = new THREE.Group(), fire = new THREE.PointLight(0xff9933, 5, 8);
    lantern.position.set(1, 2, 0); lantern.add(fire); scene.add(lantern);
    const mat = createActorCelMaterial();
    try {
      padLights();
      syncActorCelLight(scene);
      expect(mat.uniforms.uCelLampPos.value[0].toArray()).toEqual([1, 2, 0, 1 / 64]);
      expect(mat.uniforms.uCelLampCol.value[0].w).toBe(5);
      expect(mat.uniforms.uCelLampCol.value[1].w).toBe(0);
      restoreLights(); lantern.visible = false;
      padLights(); syncActorCelLight(scene);
      expect(mat.uniforms.uCelLampCol.value[0].w).toBe(0);
    } finally {
      restoreLights(); scene.remove(lantern); mat.dispose();
    }
  });
});
