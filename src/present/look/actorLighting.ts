import * as THREE from 'three';
import { lightFocus, scenePointLights } from '../engine/world';
import { QUALITY } from './quality';
import type { TerrainLight } from '../scenes/terrainLight';

// Shared by the atlas, vertex-colour and animated face materials. Packed RGBA
// shadows and the baked terrain height field use the same texture unit.
const lampPos = [new THREE.Vector4(), new THREE.Vector4()];
const lampCol = [new THREE.Vector4(), new THREE.Vector4()];
const bakedMatrix = new THREE.Matrix4();
export const ACTOR_ENV = {
  uCelKey: { value: new THREE.Vector4(0, 0, 0, 0) },
  uCelSky: { value: new THREE.Vector3() },
  uCelGround: { value: new THREE.Vector3() },
  uCelLampPos: { value: lampPos },
  uCelLampCol: { value: lampCol },
  uCelDepth: { value: null as THREE.Texture | null },
  uCelProjection: { value: bakedMatrix },
  uCelShadow: { value: new THREE.Vector3() },
};

const keyDir = new THREE.Vector3(), target = new THREE.Vector3(), pos = new THREE.Vector3();
const previous: Array<THREE.PointLight | null> = [null, null];
const candidates: Array<THREE.PointLight | null> = [null, null];

function syncLamps(enabled: boolean) {
  candidates[0] = candidates[1] = null;
  let top = 0, second = 0;
  // Retain the previous pair through small fluctuations in neighbouring flames.
  if (enabled) for (const l of scenePointLights) {
    if (!l.visible || l.intensity < 0.001) continue;
    l.getWorldPosition(pos);
    const d = Math.max(1, pos.distanceTo(lightFocus) - 1.5);
    const fade = l.distance > 0 ? Math.max(0, 1 - (d / l.distance) ** 4) : 1;
    const score = l.intensity * fade * fade / (d ** l.decay + 1)
      * ((l === previous[0] || l === previous[1]) ? 1.35 : 1);
    if (score > top) {
      second = top; candidates[1] = candidates[0];
      top = score; candidates[0] = l;
    } else if (score > second) { second = score; candidates[1] = l; }
  }
  for (let i = 0; i < 2; i++) {
    const l = previous[i] = candidates[i];
    if (!l) { lampCol[i].set(0, 0, 0, 0); continue; }
    l.getWorldPosition(pos);
    lampPos[i].set(pos.x, pos.y, pos.z, l.distance > 0 ? 1 / (l.distance * l.distance) : 0);
    // Match the source decay at 4 m so the fragment shader only needs squared distance.
    lampCol[i].set(l.color.r, l.color.g, l.color.b, l.intensity * 4 ** (2 - l.decay));
  }
}

export function syncCelEnvironment(scene: THREE.Scene, key: THREE.DirectionalLight | null,
  hemi: THREE.HemisphereLight | null, dir: THREE.Vector3, amount: number) {
  const env = ACTOR_ENV;
  env.uCelShadow.value.set(0, 0, 0);
  env.uCelDepth.value = null;
  env.uCelKey.value.set(0, 0, 0, 0);
  syncLamps(amount > 0);
  if (amount <= 0 || (!key && !hemi && !candidates[0])) return;
  if (key) {
    key.getWorldPosition(keyDir).sub(key.target.getWorldPosition(target));
    // Keep a little front fill for the blindfold and expression in backlight.
    if (keyDir.lengthSq() > 1e-6) dir.lerp(keyDir.normalize(), 0.70 * amount).normalize();
    const c = key.color, gain = Math.min(1.65, 0.38 + key.intensity * 0.19);
    env.uCelKey.value.set(c.r * gain, c.g * gain, c.b * gain, amount);
  } else env.uCelKey.value.w = amount;
  const sky = env.uCelSky.value, ground = env.uCelGround.value;
  if (hemi) {
    const s = hemi.color, g = hemi.groundColor;
    sky.set(s.r, s.g, s.b).multiplyScalar(Math.min(2, hemi.intensity));
    ground.set(g.r, g.g, g.b).multiplyScalar(Math.min(2, hemi.intensity));
  } else { sky.set(0, 0, 0); ground.set(0, 0, 0); }

  if (key?.castShadow && key.shadow.map && (QUALITY.tier === 'high' || QUALITY.tier === 'ultra')) {
    // Three updates this matrix and texture before drawing the colour pass.
    env.uCelDepth.value = key.shadow.map.texture;
    env.uCelProjection.value = key.shadow.matrix;
    env.uCelShadow.value.set(1, 1 / key.shadow.map.width, key.shadow.bias - 0.00065);
  } else {
    const baked = scene.userData.actorTerrainLight as { tex: THREE.DataTexture; field: TerrainLight } | undefined;
    if (!baked) return;
    const f = baked.field, k = 1 / (f.step * f.size);
    // Project onto the room's sun-aligned grid and compare normalised heights.
    bakedMatrix.set(
      k, -k * f.dx, 0, -k * f.left,
      0, -k * f.dz, k, -k * f.back,
      0, 254 / (255 * f.height), 0, (1 - f.bottom * 254 / f.height) / 255,
      0, 0, 0, 1);
    env.uCelProjection.value = bakedMatrix;
    env.uCelDepth.value = baked.tex;
    env.uCelShadow.value.set(2, 1 / f.size, f.height * 255 / 254);
  }
}

export const CEL_ENV_GLSL = /* glsl */ `
  #include <packing>
  uniform vec4 uCelKey, uCelLampPos[2], uCelLampCol[2];
  uniform vec3 uCelSky, uCelGround, uCelShadow;
  uniform mat4 uCelProjection;
  uniform sampler2D uCelDepth;
  varying vec3 vCelWorld;

  float celOcclusion() {
    if (uCelShadow.x < 0.5) return 0.0;
    vec3 p = (uCelProjection * vec4(vCelWorld, 1.0)).xyz;
    vec2 border = min(p.xy, 1.0 - p.xy);
    float fade = smoothstep(0.0, 0.035, min(border.x, border.y));
    if (fade <= 0.0) return 0.0;
    if (uCelShadow.x > 1.5) {
      float h = texture2D(uCelDepth, p.xy).r;
      return fade * step(0.002, h) * smoothstep(0.12, 0.36, (h - p.z) * uCelShadow.z);
    }
    if (p.z <= 0.0 || p.z >= 1.0) return 0.0;
    vec2 d = vec2(0.60 * uCelShadow.y, 0.0);
    vec4 depth = vec4(unpackRGBAToDepth(texture2D(uCelDepth, p.xy + d.xy)),
                      unpackRGBAToDepth(texture2D(uCelDepth, p.xy - d.xy)),
                      unpackRGBAToDepth(texture2D(uCelDepth, p.xy + d.yx)),
                      unpackRGBAToDepth(texture2D(uCelDepth, p.xy - d.yx)));
    return fade * dot(step(depth, vec4(p.z + uCelShadow.z)), vec4(0.25));
  }

  vec3 celEnvironment(vec3 base, vec3 albedo, vec3 N, float ndl, float facing, float ao, float skin) {
    if (uCelKey.w < 0.001) return base;
    float edge = 1.0 - max(0.0, facing);
    float rim = smoothstep(0.43, 0.87, edge) * mix(1.0, 0.54, skin);
    float key = smoothstep(0.12, 0.74, ndl);
    float shade = celOcclusion();
    vec3 lit = base * (1.0 - shade * vec3(0.32, 0.26, 0.19));
    lit += (albedo * 0.13 + rim * 0.14) * uCelKey.rgb * (key * (1.0 - shade));
    vec3 bounce = mix(uCelGround, uCelSky, smoothstep(-0.65, 0.66, N.y));
    lit += (0.10 * albedo + vec3(0.015)) * bounce * (1.0 - key * 0.78) * ao;
    for (int i = 0; i < 2; i++) {
      vec4 lamp = uCelLampCol[i];
      if (lamp.w <= 0.0) continue;
      vec3 toLamp = uCelLampPos[i].xyz - vCelWorld;
      float d2 = max(dot(toLamp, toLamp), 0.01);
      float q = d2 * uCelLampPos[i].w;
      float cutoff = max(0.0, 1.0 - q * q);
      float intensity = cutoff * cutoff * lamp.w / (lamp.w + 1.4 * d2 + 1.0);
      float hit = smoothstep(-0.12, 0.68, dot(N, toLamp * inversesqrt(d2)));
      lit += lamp.rgb * (intensity * hit * ao) * (0.48 * albedo + vec3(0.046 + rim * 0.34));
    }
    return mix(base, lit, uCelKey.w);
  }
`;
