// Wet-stone sheen & slender edge-runoff rivulet controller for natural-water drainable causeways ('wwww', e.g. ly_canal).
// Single draw call, 100% WebGL1 (GLSL ES 1.00) compatible: zero dFdx/dFdy, zero float textures, Uint16 indices.
// Choreography over the 1.5 s drain (k = 0..1) + 2.4 s post-drain drying (dry01 = 0..1):
//   - Early (k ~ 0.16..0.42): wet north & south stone curbs emerge first while a thin glossy water lens covers the center.
//   - Mid   (k ~ 0.26..0.85): slender flow-aligned rivulets (细流) stream outward from the slab center toward both edges
//                             (biased southward with canal flow) and trickle down the north & south vertical masonry faces.
//   - Late  (k ~ 0.80..1.00): runoff stops, flagstones gleam dark & wet under night moon/lantern light.
//   - Post  (dry01 = 0..1):   wet sheen gradually eases off a little while joints retain subtle dampness.
import * as THREE from 'three';
import { CRAFTU } from './craft';
import { WATERU } from './water';
import type { Rect } from '../asm/types';

export interface CausewayRunoffRig {
  readonly mesh: THREE.Mesh;
  /** Update drain progress k in [0..1], post-drain dry progress dry01 in [0..1], and current deck top Y (m). */
  update(k: number, dry01: number, deckTopY: number): void;
  dispose(): void;
}

/**
 * Build one merged BufferGeometry containing:
 *   - Top wet-sheen & rivulet surface slightly above stone top (y = +0.008 m, aFace = 0)
 *   - North vertical side runoff curtain draping down z = z0 - 0.014 m (y = 0..-0.38 m, aFace = 1)
 *   - South vertical side runoff curtain draping down z = z1 + 0.014 m (y = 0..-0.38 m, aFace = 2)
 */
function buildRunoffGeometry(w: number, d: number, sideDrop = 0.38): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const faceAttr: number[] = [];
  const idx: number[] = [];
  let base = 0;

  const nx = Math.max(12, Math.round(w / 0.32));
  const nz = Math.max(8, Math.round(d / 0.24));
  const ny = 4;

  // 1) Top surface (y = +0.009 m above local y = 0 stone top)
  for (let j = 0; j <= nz; j++) {
    const v = j / nz;
    const z = v * d;
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      pos.push(u * w, 0.009, z);
      uv.push(u, v);
      faceAttr.push(0);
    }
  }
  const cols = nx + 1;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = base + j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d0 = c + 1;
      idx.push(a, c, b, b, c, d0);
    }
  }
  base += (nx + 1) * (nz + 1);

  // 2) North vertical side curtain (facing -Z, z = -0.014, v: 0 at top edge -> 1 at bottom)
  for (let j = 0; j <= ny; j++) {
    const v = j / ny;
    const y = 0.004 - v * sideDrop;
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      pos.push(u * w, y, -0.014);
      uv.push(u, v);
      faceAttr.push(1);
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = base + j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d0 = c + 1;
      idx.push(a, b, c, b, d0, c);
    }
  }
  base += (nx + 1) * (ny + 1);

  // 3) South vertical side curtain (facing +Z, z = d + 0.014, v: 0 at top edge -> 1 at bottom)
  for (let j = 0; j <= ny; j++) {
    const v = j / ny;
    const y = 0.004 - v * sideDrop;
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      pos.push(u * w, y, d + 0.014);
      uv.push(u, v);
      faceAttr.push(2);
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = base + j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d0 = c + 1;
      idx.push(a, c, b, b, c, d0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aFace', new THREE.Float32BufferAttribute(faceAttr, 1));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1));
  geo.computeBoundingSphere();
  return geo;
}

export function createCausewayRunoff(rect: Rect, waterLevelY: number): CausewayRunoffRig {
  const w = Math.max(0.5, rect.x1 - rect.x0);
  const d = Math.max(0.5, rect.z1 - rect.z0);
  const geo = buildRunoffGeometry(w, d, 0.42);

  const uDrain01 = { value: 0.0 };
  const uDry01 = { value: 0.0 };
  const uWaterY = { value: waterLevelY };
  const uSize = { value: new THREE.Vector2(w, d) };

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: CRAFTU.uCraftTime,
      uSkyCol: WATERU.uWaterSkyCol,
      uDayK: WATERU.uWaterDayK,
      uDrain01,
      uDry01,
      uWaterY,
      uSize,
    },
    vertexShader: /* glsl */ `
      attribute float aFace;
      varying vec2 vUv;
      varying vec3 vWPos;
      varying float vFace;
      void main() {
        vUv = uv;
        vFace = aFace;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWPos;
      varying float vFace;
      uniform float uTime, uDayK, uDrain01, uDry01, uWaterY;
      uniform vec2 uSize;
      uniform vec3 uSkyCol;

      float crHash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.53);
        return fract(p.x * p.y);
      }
      float crNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(crHash(i), crHash(i + vec2(1.0, 0.0)), u.x),
          mix(crHash(i + vec2(0.0, 1.0)), crHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float crFbm(vec2 p) {
        float v = crNoise(p) * 0.64;
        p = mat2(0.80, -0.60, 0.60, 0.80) * p * 2.03 + vec2(13.1, 7.9);
        v += crNoise(p) * 0.36;
        return v;
      }

      void main() {
        // Clip cleanly right at the canal water surface so curtains never render underwater
        if (vWPos.y < uWaterY - 0.015) discard;

        float t = uTime;
        float k = clamp(uDrain01, 0.0, 1.0);
        float dry = clamp(uDry01, 0.0, 1.0);
        float dayK = clamp(uDayK, 0.0, 1.0);

        float lx = vUv.x * uSize.x; // 0..w across canal
        float lz = vUv.y * uSize.y; // 0..d along canal (0 = north/upstream, d = south/downstream)

        // Subtle ashlar stone slab joint pattern matching 12-voxel (0.84 m) slabs in puzzles.ts
        float slabPhase = fract(lx / 0.84);
        float jointMask = smoothstep(0.08, 0.0, min(slabPhase, 1.0 - slabPhase));

        // Restrained linear-space palette matching waterNaturalBody.ts night/day luminance (zero milky teal veil!)
        vec3 vDir = normalize(cameraPosition - vWPos);
        vec3 lDir = normalize(vec3(-0.22, 0.62, -0.75));
        vec3 hDir = normalize(lDir + vDir);
        vec3 foamTint = mix(vec3(0.17, 0.23, 0.29), vec3(0.54, 0.58, 0.60), smoothstep(0.08, 0.88, dayK));
        vec3 streamCol = mix(vec3(0.012, 0.026, 0.036), vec3(0.045, 0.085, 0.095), smoothstep(0.08, 0.88, dayK));

        if (vFace < 0.5) {
          // --- TOP FLAGSTONE SURFACE ---
          // Distance from centerline (0 = middle of slab, 1 = north or south curb edge)
          float fromMid = abs(vUv.y - 0.5) * 2.0;
          // Outward flow direction: water drains off BOTH sides (-Z north, +Z south), slightly stronger southward (+Z)
          float southSide = smoothstep(0.35, 0.65, vUv.y);
          float outCoord = mix(1.0 - vUv.y, vUv.y, southSide) * uSize.y;

          // 1) Wet-stone darkening & glossy moon/lantern sheen:
          //    Stone breaks surface DARK & WET immediately (k=0.12..0.24), gleams richly after emergence,
          //    then gradually dries a little over dry=0..1 while joints & outer rims stay damp longer!
          float emerged = smoothstep(0.10, 0.24, k);
          float localDry = clamp(dry * (1.15 - jointMask * 0.52 - smoothstep(0.72, 1.0, fromMid) * 0.24), 0.0, 1.0);
          float wetness = emerged * mix(1.0, 0.22, smoothstep(0.0, 1.0, localDry));

          // Organic wet-film patches & subtle moon/sky specular sheen (dark wet stone, NEVER pastel/milky!)
          float wetPatch = crFbm(vec2(lx * 1.05 + 1.7, lz * 1.25));
          float sheenNoise = crFbm(vec2(lx * 2.2, lz * 2.2) + vec2(0.0, -t * 0.14 * (1.0 - smoothstep(0.65, 1.0, k))));
          vec3 wetN = normalize(vec3((sheenNoise - 0.5) * 0.16, 1.0, (wetPatch - 0.5) * 0.16));
          float ndh = max(dot(wetN, hDir), 0.0);
          float ndv = clamp(dot(wetN, vDir), 0.0, 1.0);
          float fres = 0.05 + 0.95 * pow(max(1.0 - ndv, 0.0001), 3.2);

          // Dark wet stone glaze + restrained cool moonlight/sky gloss
          vec3 wetBase = vec3(0.008, 0.012, 0.017);
          vec3 skyGlint = uSkyCol * (0.09 + 0.18 * fres) + vec3(0.20, 0.26, 0.34) * pow(ndh, 48.0) * 0.42;
          vec3 wetCol = mix(wetBase, skyGlint, 0.22 + 0.26 * smoothstep(0.32, 0.80, wetPatch));
          float wetAlpha = wetness * (0.48 + 0.20 * jointMask + 0.16 * smoothstep(0.36, 0.78, wetPatch));

          // 2) Thin dark receding water lens over the slab center during early emergence (k ~ 0.18..0.52):
          //    Outer stone curbs (fromMid > 0.66) clear FIRST so dark wet stone edges visibly emerge first!
          float sheetEnv = smoothstep(0.16, 0.28, k) * (1.0 - smoothstep(0.34, 0.60, k));
          float shrinkSpan = mix(0.76, 0.16, smoothstep(0.20, 0.58, k));
          float edgeWobble = (crNoise(vec2(lx * 2.0 + 0.5, t * 1.3)) - 0.5) * 0.18;
          float centerSheet = smoothstep(shrinkSpan + 0.14, shrinkSpan - 0.12, fromMid + edgeWobble) * sheetEnv;

          // 3) Slender organic draining rivulets (细流) streaming outward to BOTH edges (k ~ 0.22..0.78):
          //    Irregular domain-warped filaments (~8-14 cm thin across X, long along flow Z), zero regular stripes!
          float runEnv = smoothstep(0.20, 0.34, k) * (1.0 - smoothstep(0.54, 0.80, k));
          float flowSpd = mix(1.40, 2.00, southSide);
          float meander = (crFbm(vec2(lx * 0.95 + 2.1, outCoord * 0.75 - t * flowSpd * 0.6)) - 0.5) * 0.34;
          float streamX = lx + meander;
          float r1 = crFbm(vec2(streamX * 4.4, outCoord * 0.80 - t * flowSpd * 1.55));
          float r2 = crNoise(vec2(streamX * 10.5 + 4.3, outCoord * 1.45 - t * flowSpd * 2.15));
          // Cluster mask so rivulets form organic groups rather than uniform comb teeth
          float cluster = smoothstep(0.36, 0.72, crNoise(vec2(lx * 1.65 + 3.2, southSide * 4.0 + t * 0.18)));
          float thread = smoothstep(0.62, 0.88, r1 * 0.56 + r2 * 0.52 + jointMask * 0.12) * (0.35 + 0.65 * cluster);
          float slopeBand = smoothstep(0.14, 0.46, fromMid) * (0.68 + 0.42 * southSide);
          float rivulet = thread * slopeBand * runEnv;
          // Delicate frothy spill lip where rivulets tip over the north & south edges
          float lipFoam = smoothstep(0.84, 0.99, fromMid) * smoothstep(0.50, 0.84, r1 * 0.58 + r2 * 0.50) * (0.30 + 0.70 * cluster) * runEnv * (0.50 + 0.50 * southSide);

          vec3 col = wetCol;
          float alpha = wetAlpha;
          if (centerSheet > 0.005) {
            vec3 shCol = mix(streamCol, skyGlint, 0.24);
            col = mix(col, shCol, clamp(centerSheet * 0.62, 0.0, 0.68));
            alpha = max(alpha, centerSheet * 0.56);
          }
          if (rivulet > 0.005 || lipFoam > 0.005) {
            vec3 rivCol = mix(streamCol * 1.8 + vec3(0.03, 0.05, 0.07), foamTint, clamp(0.42 + lipFoam * 0.65, 0.0, 1.0));
            float rivMix = clamp(rivulet * 0.72 + lipFoam * 0.55, 0.0, 0.78);
            col = mix(col, rivCol, rivMix);
            alpha = max(alpha, rivMix * 0.70);
          }

          float bankFeather = smoothstep(0.0, 0.03, vUv.x) * smoothstep(1.0, 0.97, vUv.x);
          gl_FragColor = vec4(col, clamp(alpha * bankFeather, 0.0, 0.86));
        } else {
          // --- NORTH / SOUTH VERTICAL STONE SIDE RUNOFF CURTAINS (vFace = 1 north, 2 south) ---
          float isSouth = step(1.5, vFace);
          float fallEnv = smoothstep(0.24, 0.38, k) * (1.0 - smoothstep(0.52, 0.76, k));
          if (fallEnv <= 0.004) discard;

          float fallY = vUv.y; // 0 at stone lip, 1 at bottom
          float fallSpd = mix(2.1, 2.7, isSouth);
          float meander = (crFbm(vec2(lx * 0.95 + 2.1, -t * 0.45)) - 0.5) * 0.34;
          float sx = lx + meander;
          float cluster = smoothstep(0.38, 0.74, crNoise(vec2(lx * 1.65 + 3.2, isSouth * 4.0 + t * 0.18)));
          float f1 = crFbm(vec2(sx * 4.4, fallY * 1.05 - t * fallSpd));
          float f2 = crNoise(vec2(sx * 10.5 + 4.3, fallY * 1.75 - t * fallSpd * 1.30));
          float fallThread = smoothstep(0.60, 0.88, f1 * 0.56 + f2 * 0.52 + jointMask * 0.12) * (0.30 + 0.70 * cluster);
          float hAboveWater = clamp((vWPos.y - uWaterY) / 0.34, 0.0, 1.0);
          float vFade = smoothstep(0.0, 0.14, fallY) * smoothstep(1.0, 0.62, fallY) * smoothstep(0.0, 0.16, hAboveWater);
          float splashLip = smoothstep(0.14, 0.0, hAboveWater) * smoothstep(0.54, 0.86, f1) * cluster;
          float str = (fallThread * vFade * 0.62 + splashLip * 0.34) * fallEnv * (0.65 + 0.35 * isSouth);
          if (str <= 0.008) discard;

          vec3 col = mix(streamCol * 1.8 + vec3(0.03, 0.05, 0.07), foamTint, clamp(0.45 + splashLip * 0.50, 0.0, 1.0));
          float bankFeather = smoothstep(0.0, 0.03, vUv.x) * smoothstep(1.0, 0.97, vUv.x);
          gl_FragColor = vec4(col, clamp(str * bankFeather * 0.72, 0.0, 0.72));
        }
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(rect.x0, waterLevelY - 0.12, rect.z0);
  mesh.renderOrder = 3;
  mesh.visible = false;
  mesh.name = 'causewayRunoffOverlay';

  return {
    mesh,
    update(k: number, dry01: number, deckTopY: number) {
      uDrain01.value = Math.max(0, Math.min(1, k));
      uDry01.value = Math.max(0, Math.min(1, dry01));
      mesh.position.y = deckTopY;
      mesh.visible = k > 0.12;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
