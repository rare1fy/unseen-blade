// Cel-shaded materials: MeshToon with a 4-step ramp, a cool moonlight rim, optional emissive. Ink lines come from the post pass.
// High-craft mode (look/craft.ts, uniform uCraft): smooth sculpted half-Lambert + cool shadow tint + material-aware Blinn-Phong specular.
import * as THREE from 'three';
import { CAPS, OPT } from '../engine/perfOpts';
import { CRAFTU } from './craft';

let ramp: THREE.DataTexture | null = null;
export function toonRamp() {
  if (ramp) return ramp;
  const steps = [0.32, 0.52, 0.78, 1.0], n = 64, data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { const t = i / (n - 1), s = t < 0.22 ? steps[0] : t < 0.45 ? steps[1] : t < 0.75 ? steps[2] : steps[3], v = Math.round(s * 255); data.set([v, v, v, 255], i * 4); }
  ramp = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat); ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  return ramp;
}

export const RIM = { color: new THREE.Color(0x9ab8ff), strength: 0.55, power: 2.6 };
const rimUniforms = { uRimColor: { value: RIM.color }, uRimStrength: { value: RIM.strength }, uRimPow: { value: RIM.power } };
export function setRim(color: THREE.ColorRepresentation, strength: number) { RIM.color.set(color); rimUniforms.uRimStrength.value = strength; }

/** Opt-in directional storm/lightning rim & floor sheen override (strength = 0 everywhere by default -> zero effect on any other scene). */
const stormRimUniforms = {
  uStormRimCol: { value: new THREE.Color(0x98d4ff) },
  uStormRimStr: { value: 0 },
  uStormRimDir: { value: new THREE.Vector3(0, 1, 0) },
  uStormFloor: { value: 0 },
};
export function setStormRim(
  color: THREE.ColorRepresentation,
  strength: number,
  dirView?: THREE.Vector3,
  floorBoost = 0,
) {
  stormRimUniforms.uStormRimCol.value.set(color);
  stormRimUniforms.uStormRimStr.value = strength;
  if (dirView) stormRimUniforms.uStormRimDir.value.copy(dirView);
  stormRimUniforms.uStormFloor.value = floorBoost;
}
export function resetStormRim() {
  stormRimUniforms.uStormRimStr.value = 0;
  stormRimUniforms.uStormFloor.value = 0;
}

/**
 * 28m: Opt-in physically attenuated warm fire uplight from burning ground below (strength = 0 everywhere by default -> zero effect on any other scene).
 * - Attenuates strictly by world height above uFireUpGroundY: brightest <= 3m, smooth monotonic falloff above 3m, virtually 0 above 15m.
 * - Strictly excludes upward-facing surfaces (flagstones, stone lantern tops, terrace tops) and back-facing vertical faces (keeps cool shadow side).
 * - Courtyard slab shields props above uFireUpSlabY so stone lanterns, flagstones, and pillars retain their Phase-1 cool grey-blue stone identity.
 */
const fireUplightUniforms = {
  uFireUpCol: { value: new THREE.Color(0xffb254) },
  uFireUpStr: { value: 0 },
  uFireUpGroundY: { value: 0 },
  uFireUpDir: { value: new THREE.Vector3(-0.56, -0.74, -0.37) },
  uFireUpSlabY: { value: -0.35 },
};
export function setFireUplight(
  strength: number,
  groundY: number,
  dirWorld?: THREE.Vector3,
  color?: THREE.ColorRepresentation,
  slabY = -0.35,
) {
  fireUplightUniforms.uFireUpStr.value = Math.max(0, strength);
  fireUplightUniforms.uFireUpGroundY.value = groundY;
  fireUplightUniforms.uFireUpSlabY.value = slabY;
  if (dirWorld) fireUplightUniforms.uFireUpDir.value.copy(dirWorld).normalize();
  if (color !== undefined) fireUplightUniforms.uFireUpCol.value.set(color);
}
export function resetFireUplight() {
  fireUplightUniforms.uFireUpStr.value = 0;
}

export interface ToonOpts { emissive?: THREE.ColorRepresentation; emissiveIntensity?: number; map?: THREE.Texture | null; vertexColors?: boolean; rim?: number; transparent?: boolean; opacity?: number; side?: THREE.Side; flat?: boolean; /** albedo-proportional self light: lifts dark colours without washing their hue (characters) */ self?: number }
const cache = new Map<string, THREE.MeshToonMaterial>();

// r162 unrolls the full multi-style lighting function up to 24 times per
// fragment shader. A single loop keeps the same accumulation order.
// The two-slot mobile tier compiles faster unrolled. WebGL1 and shadow
// samplers also keep the original chunk with constant indices.
const pointLoop = THREE.ShaderChunk.lights_fragment_begin.replace(
  /#pragma unroll_loop_start\s+for \( int i = 0; i < NUM_POINT_LIGHTS;[\s\S]*?#pragma unroll_loop_end/,
  `for (int i = 0; i < NUM_POINT_LIGHTS; ++i) {
    pointLight = pointLights[i];
    if (pointLight.color == vec3(0.0)) continue;
    getPointLightInfo(pointLight, geometryPosition, directLight);
    if (directLight.visible) {
      RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    }
  }`,
);

/** A shared toon material (cached by its parameters so meshes batch onto the same program). */
export function toon(color: THREE.ColorRepresentation, o: ToonOpts = {}): THREE.MeshToonMaterial {
  const key = !o.map && !o.transparent ? `${new THREE.Color(color).getHexString()}|${o.emissive ?? ''}|${o.emissiveIntensity ?? ''}|${o.vertexColors ? 1 : 0}|${o.rim ?? ''}|${o.side ?? ''}|${o.flat ? 1 : 0}|${o.self ?? 0}` : '';
  if (key && cache.has(key)) return cache.get(key)!;
  const m = new THREE.MeshToonMaterial({ color, gradientMap: toonRamp(), emissive: o.emissive ?? 0x000000, emissiveIntensity: o.emissiveIntensity ?? 1, map: o.map ?? null, vertexColors: !!o.vertexColors, transparent: !!o.transparent, opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide });
  // (11-18 微信小游戏: flat shading needs dFdx / dFdy — where there are none (the devtools' WebGL1) the mesh normals are used; read at compile time)
  if (o.flat) { let want = true; Object.defineProperty(m, 'flatShading', { get: () => want && CAPS.derivatives, set: v => { want = !!v; }, configurable: true }); }
  const rimK = o.rim ?? 1, selfK = o.self ?? 0;
  m.onBeforeCompile = sh => {
    if (OPT.lightLoop && sh.isWebGL2 && sh.numPointLights > 2 && sh.numPointLightShadows === 0) {
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', pointLoop);
    }
    sh.uniforms.uRimColor = rimUniforms.uRimColor; sh.uniforms.uRimStrength = rimUniforms.uRimStrength; sh.uniforms.uRimPow = rimUniforms.uRimPow; sh.uniforms.uRimK = { value: rimK }; sh.uniforms.uSelf = { value: selfK };
    sh.uniforms.uStormRimCol = stormRimUniforms.uStormRimCol; sh.uniforms.uStormRimStr = stormRimUniforms.uStormRimStr; sh.uniforms.uStormRimDir = stormRimUniforms.uStormRimDir; sh.uniforms.uStormFloor = stormRimUniforms.uStormFloor;
    sh.uniforms.uFireUpCol = fireUplightUniforms.uFireUpCol; sh.uniforms.uFireUpStr = fireUplightUniforms.uFireUpStr; sh.uniforms.uFireUpGroundY = fireUplightUniforms.uFireUpGroundY; sh.uniforms.uFireUpDir = fireUplightUniforms.uFireUpDir; sh.uniforms.uFireUpSlabY = fireUplightUniforms.uFireUpSlabY;
    sh.uniforms.uCraft = CRAFTU.uCraft; sh.uniforms.uCraftSpec = CRAFTU.uCraftSpec; sh.uniforms.uPxPolish = CRAFTU.uPxPolish; sh.uniforms.uDhGrade = CRAFTU.uDhGrade;
    sh.vertexShader = 'varying vec4 vFireUp;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec4 fupPos = vec4(transformed, 1.0);
        vec3 fupNrm = objectNormal;
      #ifdef USE_INSTANCING
        fupPos = instanceMatrix * fupPos;
        fupNrm = mat3(instanceMatrix) * fupNrm;
      #endif
        vec3 fupWP = (modelMatrix * fupPos).xyz;
        vec3 fupWN = mat3(modelMatrix) * fupNrm;
        float fupNL = dot(fupWN, fupWN);
        vFireUp = vec4(fupNL > 1e-6 ? fupWN * inversesqrt(fupNL) : vec3(0.0, 1.0, 0.0), fupWP.y); }`);
    sh.fragmentShader = 'varying vec4 vFireUp;\nuniform vec3 uRimColor, uStormRimCol, uStormRimDir, uFireUpCol, uFireUpDir; uniform float uRimStrength, uRimPow, uRimK, uSelf, uStormRimStr, uStormFloor, uFireUpStr, uFireUpGroundY, uFireUpSlabY, uCraft, uCraftSpec, uPxPolish, uDhGrade;\n' + sh.fragmentShader
      .replace('#include <lights_toon_pars_fragment>', `varying vec3 vViewPosition;
struct ToonMaterial { vec3 diffuseColor; };
void RE_Direct_Toon( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
  if (uCraft > 0.5) {
    float ndl = dot( geometryNormal, directLight.direction );
    vec3 dc = material.diffuseColor;
    float cMax = max( dc.r, max( dc.g, dc.b ) );
    float cMin = min( dc.r, min( dc.g, dc.b ) );
    float sat = (cMax - cMin) / max( cMax, 0.001 );
    // mid-tone cool steel/iron & bronze ONLY on characters/weapons (uSelf > 0.04) so flat stone floors & trodden snow NEVER flash like mirrors
    float isActor = step( 0.04, uSelf );
    float isSteel = isActor * step( sat, 0.18 ) * smoothstep( 0.22, 0.36, cMax ) * (1.0 - smoothstep( 0.64, 0.74, cMax ));
    float isBronze = isActor * smoothstep( 0.22, 0.36, sat ) * step( sat, 0.68 ) * smoothstep( 0.32, 0.50, cMax ) * (1.0 - smoothstep( 0.70, 0.82, cMax )) * step( dc.g * 1.08, dc.r ) * step( dc.b * 1.25, dc.g );
    vec3 halfRaw = directLight.direction + geometryViewDir;
    vec3 halfDir = halfRaw * inversesqrt( max( dot( halfRaw, halfRaw ), 1e-6 ) );
    float ndh = max( dot( geometryNormal, halfDir ), 0.0 );
    float ndhSafe = max( ndh, 1e-4 );
    if (uCraft < 1.5) {
      // A · 国风版画: crisp graphic 2-step cel + deep indigo shadow + saturated warm terminator band + sliced anime specular (actors only)
      float cel = smoothstep( 0.06, 0.17, ndl );
      vec3 celIrr = mix( vec3(0.24, 0.28, 0.44), vec3(1.02, 1.00, 0.96), cel );
      float term = exp( -pow( (ndl - 0.115) * 7.5, 2.0 ) );
      celIrr += vec3(0.24, 0.10, 0.03) * term * smoothstep( 0.08, 0.45, cMax ) * (1.0 - smoothstep( 0.62, 0.84, cMax ));
      float slice = smoothstep( 0.85, 0.90, ndh ) * step( 0.05, ndl );
      float specAmt = (0.04 * isActor + 0.55 * isSteel + 0.36 * isBronze) * uCraftSpec;
      vec3 specCol = mix( vec3(1.0, 0.98, 0.94), mix( vec3(1.0, 0.86, 0.54), vec3(0.96, 1.0, 1.08), isSteel ), max( isSteel, isBronze ) );
      reflectedLight.directDiffuse += celIrr * directLight.color * BRDF_Lambert( dc ) + specCol * slice * specAmt * directLight.color;
    } else if (uCraft < 2.5) {
      // B · HD-2D 像素: rich Octopath-style dramatic lighting inside the 2x pixel grid
      float wrap = smoothstep( -0.14, 0.84, ndl );
      vec3 hdIrr = mix( vec3(0.20, 0.24, 0.38), vec3(1.03, 0.99, 0.93), wrap );
      float litMask = smoothstep( -0.02, 0.24, ndl );
      float specPow = mix( 22.0, mix( 32.0, 50.0, isSteel ), max( isSteel, isBronze ) );
      float specAmt = (0.05 * isActor + 0.60 * isSteel + 0.38 * isBronze) * uCraftSpec;
      vec3 specCol = mix( vec3(0.95, 0.96, 1.0), mix( vec3(1.0, 0.86, 0.56), vec3(0.96, 0.99, 1.08), isSteel ), max( isSteel, isBronze ) );
      reflectedLight.directDiffuse += hdIrr * directLight.color * BRDF_Lambert( dc ) + specCol * pow( ndhSafe, specPow ) * specAmt * litMask * directLight.color;
    } else if (uCraft < 3.5) {
      // C · 精致微缩: The Touryst / Tunic airy translucent sky shadows + satin lacquer clearcoat sheen
      float wrap = smoothstep( -0.28, 0.82, ndl );
      vec3 dioIrr = mix( vec3(0.32, 0.39, 0.54), vec3(1.02, 1.00, 0.96), wrap );
      float litMask = smoothstep( -0.06, 0.22, ndl );
      float specPow = mix( 28.0, mix( 36.0, 56.0, isSteel ), max( isSteel, isBronze ) );
      float specAmt = (0.06 + 0.08 * isActor + 0.48 * isSteel + 0.32 * isBronze) * uCraftSpec;
      vec3 specCol = mix( vec3(1.0, 0.99, 0.96), mix( vec3(1.0, 0.88, 0.62), vec3(0.98, 1.0, 1.06), isSteel ), max( isSteel, isBronze ) );
      reflectedLight.directDiffuse += dioIrr * directLight.color * BRDF_Lambert( dc ) + specCol * pow( ndhSafe, specPow ) * specAmt * litMask * directLight.color;
    } else {
      // D · 敦煌壁画 (1x): balanced sculpted matte mineral chiaroscuro (deep lapis shadow -> sunlit ochre highlight)
      float wrap = smoothstep( -0.14, 0.78, ndl );
      vec3 dhIrr = mix( vec3(0.16, 0.22, 0.34), vec3(1.04, 0.99, 0.90), wrap );
      float litMask = smoothstep( -0.02, 0.24, ndl );
      float specPow = mix( 24.0, mix( 30.0, 48.0, isSteel ), max( isSteel, isBronze ) );
      float specAmt = (0.04 * isActor + 0.42 * isSteel + 0.32 * isBronze) * uCraftSpec;
      vec3 specCol = mix( vec3(1.0, 0.92, 0.72), mix( vec3(1.0, 0.84, 0.46), vec3(0.94, 0.96, 1.00), isSteel ), max( isSteel, isBronze ) );
      reflectedLight.directDiffuse += dhIrr * directLight.color * BRDF_Lambert( dc ) + specCol * pow( ndhSafe, specPow ) * specAmt * litMask * directLight.color;
    }
  } else {
    vec3 dc = material.diffuseColor;
    vec3 irr;
    if (uPxPolish > 0.5) {
      // Classic 2x Hue-Shifted 4-step hard cel ramp (balanced lapis chiaroscuro when uDhGrade > 0.5)
      float t = dot( geometryNormal, directLight.direction ) * 0.5 + 0.5;
      if (uDhGrade > 0.5) {
        irr = t < 0.23 ? vec3(0.16, 0.24, 0.35) : t < 0.47 ? vec3(0.37, 0.45, 0.52) : t < 0.74 ? vec3(0.78, 0.75, 0.69) : vec3(1.03, 0.98, 0.88);
      } else {
        irr = t < 0.22 ? vec3(0.27, 0.31, 0.45) : t < 0.45 ? vec3(0.47, 0.51, 0.62) : t < 0.75 ? vec3(0.79, 0.78, 0.76) : vec3(0.99, 0.97, 0.93);
      }
    } else {
      irr = getGradientIrradiance( geometryNormal, directLight.direction );
    }
    vec3 diff = irr * directLight.color * BRDF_Lambert( dc );
    // Subtle metallic specular glint for characters' steel blades & bronze/gold fittings (exclude white hair cMax > 0.72)
    if (uSelf > 0.04) {
      float ndl = dot( geometryNormal, directLight.direction );
      float cMax = max( dc.r, max( dc.g, dc.b ) );
      float cMin = min( dc.r, min( dc.g, dc.b ) );
      float sat = (cMax - cMin) / max( cMax, 0.001 );
      float isSteel = step( sat, 0.18 ) * smoothstep( 0.34, 0.56, cMax ) * (uPxPolish > 0.5 ? (1.0 - smoothstep( 0.66, 0.74, cMax )) : 1.0);
      float isBronze = smoothstep( 0.28, 0.42, sat ) * step( sat, 0.76 ) * smoothstep( 0.42, 0.64, cMax ) * (1.0 - smoothstep( 0.72, 0.84, cMax )) * step( dc.g * 1.06, dc.r ) * step( dc.b * 1.30, dc.g );
      float mMask = max( isSteel, isBronze );
      if (mMask > 0.01 && ndl > 0.02) {
        vec3 halfRaw2 = directLight.direction + geometryViewDir;
        vec3 halfDir = halfRaw2 * inversesqrt( max( dot( halfRaw2, halfRaw2 ), 1e-6 ) );
        float ndh = max( dot( geometryNormal, halfDir ), 1e-4 );
        float specPow = mix( 26.0, 44.0, isSteel );
        float specAmt = 0.34 * isSteel + 0.24 * isBronze;
        vec3 specCol = mix( vec3(1.0, 0.88, 0.58), vec3(0.95, 0.98, 1.06), isSteel );
        diff += specCol * pow( ndh, specPow ) * specAmt * smoothstep( 0.02, 0.24, ndl ) * directLight.color;
      }
    }
    reflectedLight.directDiffuse += diff;
  }
}
void RE_IndirectDiffuse_Toon( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 ind = irradiance;
  if (uCraft > 3.5) {
    ind *= mix( vec3(1.05, 0.97, 0.88), vec3(0.94, 0.98, 1.04), clamp( geometryNormal.y * 0.5 + 0.5, 0.0, 1.0 ) );
  } else if (uCraft > 2.5) {
    // C · 精致微缩: warm tabletop bounce light lifting upward/side undersides
    ind *= mix( vec3(1.08, 0.99, 0.88), vec3(0.95, 1.0, 1.10), clamp( geometryNormal.y * 0.5 + 0.5, 0.0, 1.0 ) );
  }
  reflectedLight.indirectDiffuse += ind * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct RE_Direct_Toon
#define RE_IndirectDiffuse RE_IndirectDiffuse_Toon`)
      .replace('#include <opaque_fragment>',
      `{ float rimK = uRimStrength * uRimK;
        float nLen2 = dot(normal, normal);
        float vLen2 = dot(vViewPosition, vViewPosition);
        if (nLen2 > 1e-6 && vLen2 > 1e-6) {
          float ndv = clamp(dot(normal * inversesqrt(nLen2), vViewPosition * inversesqrt(vLen2)), 0.0, 1.0);
          float invNdv = max(1.0 - ndv, 1e-4);
          if (uCraft > 3.5 && uRimK > 0.001) {
            // D · 敦煌壁画 (1x): burnished antique gold-leaf Fresnel rim (沥粉贴金, NaN-safe)
            float dhFres = pow(invNdv, 2.5);
            float dhLum = dot(max(outgoingLight, vec3(0.0)), vec3(0.299, 0.587, 0.114));
            float dhGate = smoothstep(0.10, 0.48, dhLum);
            float dhK = mix(0.22, 0.44, step(0.04, uSelf)) * max(0.35, uRimK);
            outgoingLight += vec3(0.92, 0.66, 0.18) * dhFres * dhGate * dhK;
          } else if (rimK > 0.001) {
            float rim = pow(invNdv, uRimPow);
            float rimBand = uCraft > 0.5 ? (uCraft < 1.5 ? smoothstep(0.42, 0.54, rim) * 1.05 : smoothstep(0.18, 0.84, rim) * 0.78) : smoothstep(0.35, 0.6, rim);
            float actorBoost = (uCraft < 0.5 && uPxPolish > 0.5 && uSelf > 0.04) ? 1.15 : 1.0;
            vec3 rCol = (uCraft < 0.5 && uPxPolish > 0.5 && uDhGrade > 0.5)
              ? mix(uRimColor, vec3(0.96, 0.78, 0.38), step(0.04, uSelf) * 0.62 + 0.18)
              : uRimColor;
            outgoingLight += rCol * rimBand * rimK * actorBoost * (0.5 + 0.5 * diffuseColor.rgb);
          }
        }
        outgoingLight = max(outgoingLight + diffuseColor.rgb * uSelf, vec3(0.0));
        // non-emissive surfaces roll off smoothly under the bloom threshold (knee 0.76, asymptote 1.07 < 1.12),
        // keeping midtones punchy while preserving snow/stone highlight gradation and preventing white-hair bloom
        if ((uCraft > 0.5 || uPxPolish > 0.5) && dot(totalEmissiveRadiance, vec3(1.0)) < 0.05) {
          vec3 over = max(outgoingLight - vec3(0.76), vec3(0.0));
          outgoingLight = min(outgoingLight, vec3(0.76)) + over / (vec3(1.0) + over * 3.2);
        }
        // Opt-in dramatic storm lightning rim & glossy wet-stone reflection (active only when uStormRimStr > 0)
        if (uStormRimStr > 0.001 && nLen2 > 1e-6 && vLen2 > 1e-6) {
          vec3 sN = normal * inversesqrt(nLen2);
          vec3 sV = vViewPosition * inversesqrt(vLen2);
          float sNdv = clamp(dot(sN, sV), 0.0, 1.0);
          float sFres = pow(max(1.0 - sNdv, 1e-4), 1.45);
          float sDir = clamp(dot(sN, uStormRimDir) * 0.55 + 0.52, 0.0, 1.0);
          float sActor = step(0.04, uSelf);
          // Bold electric rim on characters (hat brim, shoulders, blade, ribbons) & crisp edge catch on beam (zero wash on flat floor!)
          float sNotFloor = 1.0 - smoothstep(0.65, 0.88, sN.y) * (1.0 - sActor);
          float sRim = smoothstep(0.16, 0.68, sFres) * sDir * uStormRimStr * mix(0.40, 1.45, sActor) * sNotFloor;
          float sTop = pow(max(dot(sN, uStormRimDir), 0.0), 2.0) * uStormRimStr * mix(0.14, 0.52, sActor) * sNotFloor;
          outgoingLight += uStormRimCol * (sRim + sTop);
          // Localized glossy specular reflection on wet stone flagstones (NEVER diffuses flat white across the whole floor!)
          if (uStormFloor > 0.001 && sActor < 0.5) {
            vec3 sH = normalize(uStormRimDir + sV);
            float sSpec = pow(max(dot(sN, sH), 0.0), 16.0);
            outgoingLight += uStormRimCol * (sSpec * 0.85) * uStormFloor;
          }
        }
        // 28m: Opt-in height-attenuated, normal-gated warm fire uplight from burning ruins below (active only when uFireUpStr > 0)
        if (uFireUpStr > 0.001) {
          vec3 fN = vFireUp.xyz;
          float fNL = dot(fN, fN);
          if (fNL > 1e-6) {
            fN *= inversesqrt(fNL);
            // Upward-facing surfaces (flagstones, stone lantern tops, terrace tops, wet rock tops) receive ZERO fire uplight
            float notUp = 1.0 - smoothstep(0.05, 0.22, fN.y);
            // Downward undersides & fire-facing vertical facets catch warm light; back-facing facets stay in cool shadow
            float downFace = clamp(-fN.y, 0.0, 1.0);
            float fireDot = max(dot(fN, uFireUpDir), 0.0);
            float facing = max(downFace * 1.05, pow(fireDot, 1.20) * 0.86);
            // Height attenuation above burning ground (<=3m brightest, smooth falloff upward, virtually 0 above 15m)
            float h = max(0.0, vFireUp.w - uFireUpGroundY);
            float hOver = max(0.0, h - 2.5) / 4.3;
            float hAtten = (1.0 / (1.0 + hOver * hOver * 1.12)) * (1.0 - smoothstep(13.0, 17.0, h));
            // Solid courtyard stone slab shields props standing on top (lanterns, Han Que, flagstones) from fire underneath
            float slabShield = mix(1.0, 0.10, smoothstep(uFireUpSlabY - 0.35, uFireUpSlabY + 0.55, vFireUp.w));
            float actorDim = mix(1.0, 0.38, step(0.04, uSelf));
            float fireK = uFireUpStr * notUp * facing * hAtten * slabShield * actorDim;
            // Warm light on cool grey-blue stone: preserves stone albedo/crevices instead of painting flat brick red
            vec3 stoneBase = max(diffuseColor.rgb, vec3(0.04));
            outgoingLight += uFireUpCol * (stoneBase * 0.85 + vec3(0.055)) * fireK;
          }
        } }
#include <opaque_fragment>`);
  };
  // uRimK and uSelf are pure uniforms (identical GLSL for all rim/self values), so all toon
  // materials share one compiled WebGLProgram instead of recompiling per rim/self combination.
  m.customProgramCacheKey = () => OPT.lightLoop ? 'toonrimc-loop' : 'toonrimc';
  if (key) cache.set(key, m);
  return m;
}

/** Unlit glowing material (soul fire, eyes, runes) — values above 1 feed the bloom. */
export function glow(color: THREE.ColorRepresentation, intensity = 2.5, o: { transparent?: boolean; opacity?: number; additive?: boolean } = {}) {
  const c = new THREE.Color(color).multiplyScalar(intensity);
  return new THREE.MeshBasicMaterial({ color: c, transparent: !!o.transparent || !!o.additive, opacity: o.opacity ?? 1, blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: !o.additive, toneMapped: false });
}
