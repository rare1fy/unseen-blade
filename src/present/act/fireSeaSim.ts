// Living Cellular Wildfire Sea Simulation + Shader Map + Dynamic Blaze / Smoke Tracking (WebGL1 / GLSL ES 1.00 compatible)
// Covers a 560m x 480m Han agricultural valley around hj_boss_temple on a 256x256 DataTexture:
//   - Terrain fuels: Mature Wheat (fast), Harvested Stubble (medium), Field Bunds (slow), Dirt Roads (very slow),
//     Winding River & Branching Irrigation Canals (non-flammable firebreaks with bridges/sluice gaps!), Village footprints.
//   - 12 Hz cellular fire spread with slowly rotating wind direction, burnout (fire -> glowing embers -> warm dark-umber char),
//     and real-time lightning ignition (igniteAt(wx, wz, r)).
//   - Ground ShaderMaterial renders color-script ochre-gold parcels, glowing thin wildfire rings, 12-fps ember flicker,
//     and broken pixel-art fire reflections dancing on the winding river surface!
import * as THREE from 'three';
import { TEMPLE_VALLEY_Y } from '../asm/hanmo/temple_vista';
import { effectLimit } from '../look/quality';
import { Blaze } from './title';
import type { SmokeEmitterSpec } from './elementFx';

export const FIRE_GRID_W = 256;
export const FIRE_GRID_H = 256;
export const FIRE_WORLD_X0 = -260;
export const FIRE_WORLD_X1 = 300;
export const FIRE_WORLD_Z0 = -380;
export const FIRE_WORLD_Z1 = 100;

export const TERRAIN_WATER = 0;
export const TERRAIN_WHEAT = 1;
export const TERRAIN_STUBBLE = 2;
export const TERRAIN_BUND = 3;
export const TERRAIN_ROAD = 4;
export const TERRAIN_VILLAGE = 5;

export interface VillageSite {
  x: number;
  z: number;
  hw: number;
  hd: number;
  h: number;
  kind: 'cottage' | 'watchtower' | 'windmill';
  state: 'lit' | 'burning' | 'collapsed';
  haze: number;
}

/** Deterministic winding river centerline X(z) meandering from NW -> central valley -> SE (visible from ground & Hero Hold crater!). */
export function riverCenterX(z: number): number {
  // Passes right across z = -66 at x = +16 (visible from ground bluff), curves into Hero Hold lower-right crater (x = +62, z = -10)!
  return 54.0 + Math.sin(z * 0.0155 + 0.55) * 46.0 + Math.cos(z * 0.0082 - 0.9) * 28.0 - (z + 80.0) * 0.22;
}

/** Deterministic river half-width at z (7..11m, slightly wider in the lower-right basin). */
export function riverHalfWidth(z: number): number {
  return 6.2 + 2.4 * Math.sin(z * 0.028 + 1.2) + (z > -60 && z < 40 ? 1.8 : 0.0);
}

/** Riverside & roadside village landmarks (compact realistic Han scale: wall ~1.5m + roof ~0.7m = ~2.2m total, so 5.4s <= 1/6 Hero & 8.4s <= 1/12 Hero!) */
export const TEMPLE_VILLAGE_SITES: ReadonlyArray<VillageSite> = [
  // NW / West-Valley hamlets directly visible in North Promontory height shots (distinct tiny roofs + crisp warm lantern dots!)
  { x: -24, z: -26, hw: 1.8, hd: 1.3, h: 1.5, kind: 'cottage', state: 'lit', haze: 0.00 },
  { x: -31, z: -22, hw: 1.7, hd: 1.2, h: 1.4, kind: 'cottage', state: 'lit', haze: 0.00 },
  { x: -36, z: -30, hw: 1.9, hd: 1.3, h: 1.5, kind: 'cottage', state: 'lit', haze: 0.02 },
  { x: -43, z: -26, hw: 1.8, hd: 1.2, h: 1.4, kind: 'cottage', state: 'burning', haze: 0.03 },
  { x: -49, z: -34, hw: 1.9, hd: 1.3, h: 1.5, kind: 'cottage', state: 'lit', haze: 0.04 },
  { x: -56, z: -28, hw: 1.7, hd: 1.2, h: 1.4, kind: 'cottage', state: 'lit', haze: 0.05 },
  { x: -34, z: -42, hw: 1.8, hd: 1.3, h: 1.5, kind: 'cottage', state: 'lit', haze: 0.05 },
  { x: -46, z: -44, hw: 1.9, hd: 1.3, h: 1.5, kind: 'cottage', state: 'burning', haze: 0.06 },
  { x: -62, z: -40, hw: 1.8, hd: 1.3, h: 1.5, kind: 'cottage', state: 'lit', haze: 0.08 },
  { x: -72, z: -48, hw: 1.9, hd: 1.3, h: 1.5, kind: 'cottage', state: 'lit', haze: 0.10 },
  { x: -84, z: -54, hw: 1.8, hd: 1.3, h: 1.5, kind: 'cottage', state: 'lit', haze: 0.14 },
  { x: -58, z: -58, hw: 1.8, hd: 1.2, h: 1.4, kind: 'cottage', state: 'burning', haze: 0.12 },
  // Near East-valley hamlets
  { x:  22, z: -26, hw: 1.8, hd: 1.3, h: 1.5, kind: 'cottage', state: 'lit', haze: 0.00 },
  { x:  29, z: -22, hw: 1.7, hd: 1.2, h: 1.4, kind: 'cottage', state: 'lit', haze: 0.00 },
  { x:  36, z: -28, hw: 1.9, hd: 1.3, h: 1.5, kind: 'cottage', state: 'lit', haze: 0.02 },
  { x:  26, z: -36, hw: 1.8, hd: 1.2, h: 1.5, kind: 'cottage', state: 'lit', haze: 0.03 },
  { x:  39, z: -34, hw: 1.8, hd: 1.2, h: 1.4, kind: 'cottage', state: 'collapsed', haze: 0.04 },
  // Central & mid-plain hamlets
  { x: -18, z: -52, hw: 1.9, hd: 1.3, h: 1.5, kind: 'cottage', state: 'lit', haze: 0.08 },
  { x:  24, z: -48, hw: 1.8, hd: 1.3, h: 1.5, kind: 'cottage', state: 'lit', haze: 0.09 },
  { x:  32, z: -52, hw: 1.7, hd: 1.2, h: 1.4, kind: 'cottage', state: 'burning', haze: 0.10 },
  { x: -18, z: -72, hw: 2.0, hd: 1.4, h: 1.5, kind: 'cottage', state: 'burning', haze: 0.16 },
  { x: -68, z: -76, hw: 2.0, hd: 1.4, h: 1.5, kind: 'cottage', state: 'collapsed', haze: 0.18 },
  { x:  74, z: -20, hw: 1.9, hd: 1.3, h: 1.5, kind: 'cottage', state: 'lit', haze: 0.08 },
  { x:  82, z: -16, hw: 1.8, hd: 1.2, h: 1.4, kind: 'cottage', state: 'burning', haze: 0.08 },
  { x:  66, z: -86, hw: 2.0, hd: 1.4, h: 1.5, kind: 'cottage', state: 'burning', haze: 0.22 },
  // Watchtowers & windmills as crisp vertical scale markers
  { x: -26, z: -48, hw: 1.0, hd: 1.0, h: 4.4, kind: 'watchtower', state: 'lit', haze: 0.08 },
  { x: -54, z: -46, hw: 1.0, hd: 1.0, h: 4.6, kind: 'watchtower', state: 'burning', haze: 0.10 },
  { x:  18, z: -66, hw: 1.0, hd: 1.0, h: 4.8, kind: 'watchtower', state: 'collapsed', haze: 0.14 },
  { x:  56, z: -74, hw: 1.0, hd: 1.0, h: 4.8, kind: 'watchtower', state: 'burning', haze: 0.18 },
  { x: -40, z: -36, hw: 1.0, hd: 1.0, h: 4.2, kind: 'windmill', state: 'lit', haze: 0.05 },
  { x:  32, z: -38, hw: 1.0, hd: 1.0, h: 4.2, kind: 'windmill', state: 'lit', haze: 0.05 },
  { x: -34, z: -66, hw: 1.0, hd: 1.0, h: 4.4, kind: 'windmill', state: 'burning', haze: 0.16 },
];

function makeRng(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  if (s === 0) s = 0x9e3779b9;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const FIRE_MAP_VS = `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// WebGL1 (GLSL ES 1.00) Living Wildfire Sea Ground Shader (Natural Aerial Light Edition)
// Cellular simulation logic in the 256x256 DataTexture is unchanged:
//   R: terrain kind (0=water, 1=wheat, 2=stubble, 3=bund, 4=road, 5=village)
//   G: remaining fuel (0..1)
//   B: fire intensity (0..1 -> embers, flame, blazing front)
//   A: low nibble = parcel/cell tone variation, high nibble = scorched/charred history
// From altitude/distance, renders as continuous luminous wildfire ribbons + soft radial warm glow halo +
// dimly lit drifting smoke haze over dark earth (ZERO Bayer dither, ZERO 4-band quantization, ZERO 12-fps stepping).
const FIRE_MAP_FS = `
precision highp float;

uniform sampler2D uFireTex;
uniform vec2 uGridRes;
uniform float uStepTime;
uniform vec3 uCamPos;
uniform vec3 uHazeCol;
uniform float uGroundGlow;

varying vec2 vUv;
varying vec3 vWorld;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}

float vnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec2 tx = 1.0 / uGridRes;
  vec2 cellCoord = floor(vUv * uGridRes);
  vec2 snapUv = (cellCoord + 0.5) / uGridRes;
  vec4 st = texture2D(uFireTex, snapUv);

  float kind = floor(st.r * 255.0 + 0.5);
  float fire = st.b;
  float aByte = floor(st.a * 255.0 + 0.5);
  float varN = mod(aByte, 16.0) / 15.0;
  float charAmt = floor(aByte / 16.0) / 15.0;

  // Smooth bilinear interpolation of fire intensity across cells (zero blocky heatmap steps!)
  vec2 gf = vUv * uGridRes - 0.5;
  vec2 gi = floor(gf);
  vec2 fr = fract(gf);
  vec2 sm = fr * fr * (3.0 - 2.0 * fr);
  vec2 uv00 = clamp((gi + 0.5) * tx, vec2(0.0), vec2(1.0));
  vec2 uv10 = clamp((gi + vec2(1.5, 0.5)) * tx, vec2(0.0), vec2(1.0));
  vec2 uv01 = clamp((gi + vec2(0.5, 1.5)) * tx, vec2(0.0), vec2(1.0));
  vec2 uv11 = clamp((gi + vec2(1.5, 1.5)) * tx, vec2(0.0), vec2(1.0));
  float fSmooth = mix(
    mix(texture2D(uFireTex, uv00).b, texture2D(uFireTex, uv10).b, sm.x),
    mix(texture2D(uFireTex, uv01).b, texture2D(uFireTex, uv11).b, sm.x),
    sm.y
  );

  // Soft 8-tap wide radial glow halo around active wildfire ribbons (illuminates dark ground & rising smoke!)
  float haloNear = 0.25 * (
    texture2D(uFireTex, clamp(vUv + vec2( tx.x * 2.0,  0.0), vec2(0.0), vec2(1.0))).b +
    texture2D(uFireTex, clamp(vUv + vec2(-tx.x * 2.0,  0.0), vec2(0.0), vec2(1.0))).b +
    texture2D(uFireTex, clamp(vUv + vec2( 0.0,  tx.y * 2.0), vec2(0.0), vec2(1.0))).b +
    texture2D(uFireTex, clamp(vUv + vec2( 0.0, -tx.y * 2.0), vec2(0.0), vec2(1.0))).b
  );
  float haloWide = 0.25 * (
    texture2D(uFireTex, clamp(vUv + vec2( tx.x * 5.0,  tx.y * 4.0), vec2(0.0), vec2(1.0))).b +
    texture2D(uFireTex, clamp(vUv + vec2(-tx.x * 5.0,  tx.y * 4.0), vec2(0.0), vec2(1.0))).b +
    texture2D(uFireTex, clamp(vUv + vec2( tx.x * 5.0, -tx.y * 4.0), vec2(0.0), vec2(1.0))).b +
    texture2D(uFireTex, clamp(vUv + vec2(-tx.x * 5.0, -tx.y * 4.0), vec2(0.0), vec2(1.0))).b
  );
  float fireHalo = clamp(haloNear * 0.62 + haloWide * 0.48, 0.0, 1.0);

  // Continuous distance & altitude factors for atmospheric perspective (visibly paler & cooler blue-grey at 8.4s than 5.4s!)
  float camDist = length(vWorld - uCamPos);
  float aerialK = smoothstep(32.0, 118.0, camDist);
  float farHaze = 1.0 - exp(-max(0.0, camDist - 26.0) * 0.0086);
  farHaze = clamp(farHaze, 0.0, 0.80);

  // Smooth drifting valley smoke & heat-haze veil illuminated warmly near fire lines, cooling to blue-grey air further out
  vec2 smkUv = vWorld.xz * 0.032 + vec2(-uStepTime * 0.16, uStepTime * 0.05);
  float smkN = vnoise2(smkUv) * 0.62 + vnoise2(smkUv * 2.3 + vec2(5.1, -3.7)) * 0.38;

  // ── 1. RIVER (kind == 0): Truly dark night water with sparse broken warm-amber fire reflections ──
  if (kind < 0.5) {
    float rip1 = vnoise2(vec2(vWorld.x * 0.28 + uStepTime * 0.35, vWorld.z * 0.72 - uStepTime * 0.18));
    float rip2 = vnoise2(vec2(vWorld.x * 0.65 - uStepTime * 0.22, vWorld.z * 1.45 + uStepTime * 0.40));
    vec3 wDeep = vec3(0.006, 0.011, 0.020);
    vec3 wHi   = vec3(0.014, 0.024, 0.042);
    vec3 col = mix(wDeep, wHi, rip1 * 0.65 + rip2 * 0.35);

    float nearFire = smoothstep(0.22, 0.78, fireHalo) * uGroundGlow;
    float glint = smoothstep(0.58, 0.88, rip1 * 0.45 + rip2 * 0.55);
    vec3 refCol = mix(vec3(0.32, 0.10, 0.012), vec3(0.95, 0.40, 0.055), glint);
    col = mix(col, refCol, nearFire * (0.08 + 0.48 * glint));
    col = mix(col, uHazeCol, farHaze * 0.78);
    gl_FragColor = vec4(col, 1.0);
    return;
  }

  // ── 2. LAND BASE COLOR: Fine rows of golden wheat + charred black wake behind fire lines (NEVER lava grid squares!) ──
  float grain = vnoise2(vWorld.xz * 0.55);
  float rowDir = step(0.5, fract(varN * 3.7));
  float rowCoord = mix(vWorld.x * 2.8 + vWorld.z * 0.25, vWorld.z * 2.8 - vWorld.x * 0.25, rowDir);
  float furrow = 0.76 + 0.24 * (0.5 + 0.5 * sin(rowCoord));
  vec3 baseCol;
  if (kind < 1.5) {
    // Natural nocturnal golden wheat rows: clearly golden & structured in parallel rows without glowing like lava!
    baseCol = mix(vec3(0.24, 0.165, 0.042), vec3(0.42, 0.285, 0.072), varN * 0.70 + grain * 0.30) * furrow;
  } else if (kind < 2.5) {
    // Harvested stubble strips: earthy ochre-brown with faint harvest rows
    baseCol = mix(vec3(0.11, 0.078, 0.032), vec3(0.17, 0.122, 0.048), varN * 0.65 + grain * 0.35) * (0.86 + 0.14 * furrow);
  } else if (kind < 3.5) {
    // Subtle dark earth field bunds (narrow & organic, never a thick black chessboard grid)
    baseCol = vec3(0.042, 0.034, 0.024) * (0.88 + 0.22 * grain);
  } else if (kind < 4.5) {
    baseCol = vec3(0.095, 0.074, 0.050) * (0.90 + 0.18 * grain);
  } else {
    baseCol = vec3(0.072, 0.056, 0.042);
  }

  // Deep charred-black scorched earth BEHIND advancing fire lines (stark contrast vs golden wheat AHEAD of fire lines!)
  vec3 charCol = mix(vec3(0.012, 0.010, 0.009), vec3(0.026, 0.019, 0.015), 0.35 + 0.65 * grain);
  vec3 col = mix(baseCol, charCol, smoothstep(0.08, 0.72, charAmt));
  col *= mix(1.0, 0.82, aerialK);
  // 28d: When rain extinguishes ground fire (uGroundGlow -> 0), wet night earth stays dark charcoal/mud — ZERO glowing lava tiles!
  col = mix(mix(col * 0.22, vec3(0.016, 0.020, 0.026), 0.52), col, uGroundGlow);

  // Localized warm ground bounce & glowing smoke ONLY close to active fire lines (zero giant yellow floor blotches!)
  float glowEnv = smoothstep(0.10, 0.78, fireHalo) * uGroundGlow;
  col += vec3(0.32, 0.095, 0.018) * glowEnv * (0.34 + 0.28 * aerialK);
  col += vec3(0.16, 0.068, 0.026) * glowEnv * smoothstep(0.34, 0.82, smkN) * (0.30 + 0.40 * aerialK);

  // ── 3. RAZOR-THIN LUMINOUS WILDFIRE FRONTS (thin curved fire lines across wheat — NO giant blocky lava squares!) ──
  float flicker = 0.90 + 0.10 * sin(uStepTime * 6.0 + vWorld.x * 0.27 + vWorld.z * 0.23);
  float fVal = clamp(mix(fire, fSmooth, 0.72 + 0.22 * aerialK) * flicker, 0.0, 1.0) * uGroundGlow;
  if (fVal > 0.16) {
    float tEdge = smoothstep(0.16, 0.44, fVal);
    float tFlame = smoothstep(0.40, 0.68, fVal);
    float tCore = smoothstep(0.66, 0.88, fVal);
    vec3 cEmber  = vec3(0.36, 0.062, 0.014);
    vec3 cFlame  = vec3(1.42, 0.340, 0.036);
    vec3 cAmber  = vec3(2.45, 1.020, 0.140);
    vec3 cCore   = vec3(3.40, 2.250, 0.560);
    vec3 fireCol = mix(cEmber, cFlame, tFlame);
    fireCol = mix(fireCol, cAmber, smoothstep(0.54, 0.78, fVal));
    fireCol = mix(fireCol, cCore, tCore);
    col = mix(col, fireCol, tEdge);
  } else if (uGroundGlow > 0.02) {
    // Crisp pinpoint village lantern warmth & sparse glowing embers on charred earth
    vec2 subFrac = fract(vUv * uGridRes) - 0.5;
    float r2 = dot(subFrac, subFrac);
    if (kind > 4.5 && charAmt < 0.42) {
      float vRnd = hash21(cellCoord + vec2(3.7, 9.1));
      if (vRnd > 0.54) {
        col += vec3(2.85, 1.92, 0.58) * exp(-r2 * 16.0) * uGroundGlow;
      }
    } else if (charAmt > 0.58) {
      float cellRnd = hash21(cellCoord);
      if (cellRnd > 0.89) {
        float pulse = 0.5 + 0.5 * sin(uStepTime * 3.2 + cellRnd * 45.0);
        col += vec3(1.15, 0.30, 0.05) * pulse * exp(-r2 * 18.0) * uGroundGlow;
      }
    }
  }

  // Soft smoke-and-heat atmospheric air veil between platform & valley: gets noticeably paler & more blue-grey with altitude/distance!
  float firePierce = smoothstep(0.45, 0.88, fVal);
  float edgeFade = smoothstep(135.0, 225.0, camDist);
  float veilMix = clamp(max(farHaze * (1.0 - firePierce * 0.55) + smkN * 0.12 * aerialK, edgeFade), 0.0, 0.92);
  col = mix(col, uHazeCol, veilMix);

  gl_FragColor = vec4(col, 1.0);
}
`;

export class LivingFireSea {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;
  readonly tex: THREE.DataTexture;
  readonly blaze: Blaze;

  private readonly W = FIRE_GRID_W;
  private readonly H = FIRE_GRID_H;
  /** Packed RGBA texture buffer uploaded at 12 Hz */
  private data: Uint8Array;
  /** Scratch buffer for double-buffered cellular step */
  private nextFire: Uint8Array;
  private nextFuel: Uint8Array;
  private nextChar: Uint8Array;

  private mat: THREE.ShaderMaterial;
  private simT = 0;
  private stepAcc = 0;
  private stepCount = 0;
  private rng = makeRng(202607);
  private blazeT = 0;
  private blazeRefreshAcc = 0;
  private blazeVents: Array<{ x: number; y: number; z: number; w: number; d: number; h: number; n: number }> = [];
  private blazeMeshes: THREE.Object3D[] = [];
  private nearFireGroup = new THREE.Group();

  /** Current wind direction (slowly rotates every ~14s!) */
  windX = 0.82;
  windZ = 0.42;

  constructor(seed = 202607) {
    this.group.name = 'livingFireSea';
    this.nearFireGroup.name = 'livingFireNearBlaze';
    this.rng = makeRng(seed);

    const n = this.W * this.H;
    this.data = new Uint8Array(n * 4);
    this.nextFire = new Uint8Array(n);
    this.nextFuel = new Uint8Array(n);
    this.nextChar = new Uint8Array(n);

    this.generateLandscape(seed);
    this.seedInitialFires();
    // Pre-warm ~24 cellular steps (~2.0s) so Frame 0 already has 6 crisp advancing fire ribbons with ordered orange->red->char wakes!
    for (let i = 0; i < 24; i++) this.stepSimulation();

    this.tex = new THREE.DataTexture(this.data, this.W, this.H, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.tex.minFilter = THREE.NearestFilter;
    this.tex.magFilter = THREE.NearestFilter;
    this.tex.wrapS = THREE.ClampToEdgeWrapping;
    this.tex.wrapT = THREE.ClampToEdgeWrapping;
    this.tex.generateMipmaps = false;
    this.tex.needsUpdate = true;

    // Gently undulating ground plane covering x = [-260..+300], z = [-380..+100] at TEMPLE_VALLEY_Y
    const worldW = FIRE_WORLD_X1 - FIRE_WORLD_X0;
    const worldD = FIRE_WORLD_Z1 - FIRE_WORLD_Z0;
    const geo = new THREE.PlaneGeometry(worldW, worldD, 48, 40);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const cx = (FIRE_WORLD_X0 + FIRE_WORLD_X1) * 0.5;
    const cz = (FIRE_WORLD_Z0 + FIRE_WORLD_Z1) * 0.5;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + cx;
      const wz = pos.getZ(i) + cz;
      // Flatten river channel slightly (-0.45m) so river sits subtly recessed below wheatfields!
      const rx = riverCenterX(wz);
      const rw = riverHalfWidth(wz);
      const inRiv = Math.abs(wx - rx) < rw + 2.5 ? -0.42 : 0.0;
      const swell = Math.sin(wx * 0.045 + wz * 0.025) * 0.36 + Math.cos(wx * 0.026 - wz * 0.038) * 0.24;
      pos.setY(i, Math.round((swell + inRiv) / 0.14) * 0.14);
    }
    geo.computeVertexNormals();

    this.mat = new THREE.ShaderMaterial({
      vertexShader: FIRE_MAP_VS,
      fragmentShader: FIRE_MAP_FS,
      fog: false,
      toneMapped: false,
      uniforms: {
        uFireTex: { value: this.tex },
        uGridRes: { value: new THREE.Vector2(this.W, this.H) },
        uStepTime: { value: 0 },
        uCamPos: { value: new THREE.Vector3(0, 12, 20) },
        uHazeCol: { value: new THREE.Vector3(0.095, 0.042, 0.022) },
        uGroundGlow: { value: 1.0 },
      },
    });

    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.name = 'livingFireSeaMesh';
    this.mesh.position.set(cx, TEMPLE_VALLEY_Y + 0.16, cz);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.group.add(this.mesh);

    // Build initial near-field Blaze flames (restrained scale so thin ground fire lines dominate, never oversized yellow blocks!)
    this.blaze = this.buildNearBlaze();
    this.blaze.g.scale.set(0.62, 0.58, 0.62);
    this.nearFireGroup.add(this.blaze.g);
    this.group.add(this.nearFireGroup);
  }

  worldToGrid(wx: number, wz: number): [number, number] {
    const u = (wx - FIRE_WORLD_X0) / (FIRE_WORLD_X1 - FIRE_WORLD_X0);
    // PlaneGeometry rotated -PI/2 maps uv.y = 1 at zMin (-380), uv.y = 0 at zMax (+100)
    const v = 1.0 - (wz - FIRE_WORLD_Z0) / (FIRE_WORLD_Z1 - FIRE_WORLD_Z0);
    const gx = Math.max(0, Math.min(this.W - 1, Math.floor(u * this.W)));
    const gy = Math.max(0, Math.min(this.H - 1, Math.floor(v * this.H)));
    return [gx, gy];
  }

  gridToWorld(gx: number, gy: number): [number, number] {
    const u = (gx + 0.5) / this.W;
    const v = (gy + 0.5) / this.H;
    const wx = FIRE_WORLD_X0 + u * (FIRE_WORLD_X1 - FIRE_WORLD_X0);
    const wz = FIRE_WORLD_Z0 + (1.0 - v) * (FIRE_WORLD_Z1 - FIRE_WORLD_Z0);
    return [wx, wz];
  }

  private generateLandscape(seed: number) {
    const W = this.W, H = this.H;
    const h2 = (x: number, y: number) => {
      const n = Math.sin(x * 127.1 + y * 311.7 + seed * 19.3) * 43758.5453;
      return n - Math.floor(n);
    };

    for (let gy = 0; gy < H; gy++) {
      for (let gx = 0; gx < W; gx++) {
        const [wx, wz] = this.gridToWorld(gx, gy);
        const idx = gy * W + gx;
        const o = idx * 4;

        // 1) Compact realistic Han farm strips (18m x 15m staggered parcels with narrow earth bunds -> reads as real farmland, NOT giant lava tiles!)
        const px = Math.floor((wx + 300) / 18.0);
        const pz = Math.floor((wz + 400 + (px & 1 ? 7.0 : 0.0)) / 15.0);
        const lx = ((wx + 300) % 18.0 + 18.0) % 18.0;
        const lz = ((wz + 400 + (px & 1 ? 7.0 : 0.0)) % 15.0 + 15.0) % 15.0;
        const parcelRnd = h2(px, pz);

        let kind = parcelRnd < 0.74 ? TERRAIN_WHEAT : TERRAIN_STUBBLE;
        if (lx < 1.3 || lz < 1.2) kind = TERRAIN_BUND;

        // 2) Winding dirt roads connecting temple cliff staircase -> riverside hamlets & bridges
        const road1X = -4.0 + Math.sin(wz * 0.022) * 24.0;
        const road2Z = -52.0 + Math.sin(wx * 0.018 + 0.8) * 14.0;
        const road3Z = -112.0 + Math.cos(wx * 0.016) * 16.0;
        const onRoad = Math.abs(wx - road1X) < 2.6 || Math.abs(wz - road2Z) < 2.5 || Math.abs(wz - road3Z) < 2.6;
        if (onRoad) kind = TERRAIN_ROAD;

        // 3) Main winding river (non-flammable dark-water firebreak; omit thin 1-cell stray canals that read as flat lines!)
        const rx = riverCenterX(wz);
        const rw = riverHalfWidth(wz);
        const inMainRiver = Math.abs(wx - rx) < rw;

        // Wooden bridge crossings across main river at road2Z & road3Z allow fire to creep across slowly!
        const isBridge = inMainRiver && (Math.abs(wz - road2Z) < 2.8 || Math.abs(wz - road3Z) < 2.8);
        if (inMainRiver && !isBridge) {
          kind = TERRAIN_WATER;
        } else if (isBridge) {
          kind = TERRAIN_ROAD;
        }

        // 4) Village footprints
        for (let vi = 0; vi < TEMPLE_VILLAGE_SITES.length; vi++) {
          const v = TEMPLE_VILLAGE_SITES[vi];
          if (Math.abs(wx - v.x) < v.hw + 2.4 && Math.abs(wz - v.z) < v.hd + 2.4) {
            if (kind !== TERRAIN_WATER) kind = TERRAIN_VILLAGE;
            break;
          }
        }

        // Assign realistic fuel load per terrain kind
        let fuel = 0;
        if (kind === TERRAIN_WHEAT) fuel = 205 + Math.floor(h2(gx, gy) * 50);
        else if (kind === TERRAIN_STUBBLE) fuel = 125 + Math.floor(h2(gx, gy) * 45);
        else if (kind === TERRAIN_BUND) fuel = 85 + Math.floor(h2(gx, gy) * 30);
        else if (kind === TERRAIN_ROAD) fuel = 42 + Math.floor(h2(gx, gy) * 22);
        else if (kind === TERRAIN_VILLAGE) fuel = 235 + Math.floor(h2(gx, gy) * 20);

        const varNibble = Math.floor(parcelRnd * 12 + h2(gx, gy) * 3.99) & 15;
        this.data[o] = kind;
        this.data[o + 1] = fuel;
        this.data[o + 2] = 0;
        this.data[o + 3] = varNibble; // char nibble = 0 initially
      }
    }
  }

  /** Ignite an organic curved advancing fire front line with a pre-charred & ember wake on its upwind side! */
  igniteArcLine(x0: number, z0: number, x1: number, z1: number, bend: number, wakeDirX: number, wakeDirZ: number) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(8, Math.round(len / 2.2));
    const nx = -(z1 - z0) / Math.max(1, len);
    const nz = (x1 - x0) / Math.max(1, len);
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const arch = Math.sin(u * Math.PI) * bend + Math.sin(u * Math.PI * 3.0) * (bend * 0.22);
      const wx = x0 + (x1 - x0) * u + nx * arch;
      const wz = z0 + (z1 - z0) * u + nz * arch;

      // Paint razor-thin advancing wildfire line (1 cell bright flame front -> narrow ember edge -> broad charred black wake behind, golden wheat ahead!)
      for (let w = -10; w <= 0; w++) {
        const px = wx + wakeDirX * w * 2.0;
        const pz = wz + wakeDirZ * w * 2.0;
        const [gx, gy] = this.worldToGrid(px, pz);
        if (gy < 1 || gy >= this.H - 1 || gx < 1 || gx >= this.W - 1) continue;
        const rad = w === 0 ? 0 : 1;
        for (let oy = -rad; oy <= rad; oy++) {
          const y = gy + oy;
          if (y < 1 || y >= this.H - 1) continue;
          for (let ox = -rad; ox <= rad; ox++) {
            const x = gx + ox;
            if (x < 1 || x >= this.W - 1) continue;
            const o = (y * this.W + x) * 4;
            if (this.data[o] === TERRAIN_WATER) continue;
            if (w === 0) {
              // Razor-thin leading wildfire line!
              this.data[o + 1] = Math.max(this.data[o + 1], 215);
              this.data[o + 2] = Math.max(this.data[o + 2], 248);
              this.data[o + 3] = (this.data[o + 3] & 15) | (11 << 4);
            } else if (w === -1) {
              // Thin crimson-amber ember lip directly behind flame line
              if (this.data[o + 2] < 210) {
                this.data[o + 1] = Math.min(this.data[o + 1], 92);
                this.data[o + 2] = Math.max(this.data[o + 2], 145);
                this.data[o + 3] = (this.data[o + 3] & 15) | (14 << 4);
              }
            } else {
              // Broad dark charred-black scorched earth behind the advancing fire line!
              if (this.data[o + 2] < 110) {
                this.data[o + 1] = 0;
                this.data[o + 2] = w >= -3 ? Math.max(this.data[o + 2], 42) : 0;
                this.data[o + 3] = (this.data[o + 3] & 15) | (15 << 4);
              }
            }
          }
        }
      }
    }
    if (this.tex) this.tex.needsUpdate = true;
  }

  private seedInitialFires() {
    // Six long, sweeping wildfire front lines across the valley (golden wheat ahead, bright yellow-white line, ordered orange->red trail, dark-umber wake!)
    this.igniteArcLine(-96,  -30,  -12,  -38,  8.0, -0.3, -0.95); // Line 1: Near-West (visible straight from temple & Liftoff!)
    this.igniteArcLine(-84,   -6,  -34,  -18,  6.5, -0.4, -0.90); // Line 1b: West valley flank beside compact temple bluff
    this.igniteArcLine( 16,  -32,   98,  -46, -9.0,  0.2, -0.98); // Line 2: Near-East riverside (vivid river reflections!)
    this.igniteArcLine(-136, -68,  -28,  -62, 11.0, -0.4, -0.92); // Line 3: Mid-West hitting irrigation canal 1!
    this.igniteArcLine(  8,  -76,  124,  -86, -10.0, 0.3, -0.95); // Line 4: Mid-East sweeping across golden wheat parcels!
    this.igniteArcLine(-158, -124, -36, -112, 12.0, -0.3, -0.95); // Line 5: Far-West aerial vista line!
    this.igniteArcLine( 26,  -132, 152, -118, -12.0, 0.25, -0.96); // Line 6: Far-East aerial vista line!
    // Lower-right Hero Hold crater fire fronts sweeping right beside the winding river (vivid warm focal pit!)
    this.igniteArcLine( 34,  -22,  106,   10,  9.0, -0.7, -0.7);
    this.igniteArcLine( 48,   28,  112,  -14, -8.0,  0.5, -0.86);

    // Ignite burning cottages & pre-char collapsed cottages
    for (const v of TEMPLE_VILLAGE_SITES) {
      if (v.state === 'burning') this.igniteAt(v.x, v.z, 4.2);
      else if (v.state === 'collapsed') this.scorchCircle(v.x, v.z, 5.5);
    }
  }

  /** Called right when the stone platform starts rising: ensures 6 roaring active fire lines fill the valley below during Liftoff & Accel! */
  escalateForRise() {
    this.igniteArcLine(-92,  -34,  -14,  -44,  9.0, -0.3, -0.95);
    this.igniteArcLine(-82,   -4,  -34,  -16,  6.5, -0.4, -0.90);
    this.igniteArcLine( 18,  -36,  102,  -52, -8.5,  0.2, -0.98);
    this.igniteArcLine(-132, -74,  -22,  -66, 10.5, -0.35, -0.93);
    this.igniteArcLine( 12,  -82,  128,  -92, -10.0, 0.25, -0.96);
    this.igniteArcLine(-148, -130, -32, -118, 12.0, -0.3, -0.95);
    this.igniteArcLine( 30,  -138, 154, -124, -11.0, 0.25, -0.96);
    this.igniteArcLine( 38,  -20,  108,   14,  8.5, -0.7, -0.7);
    this.igniteArcLine( 50,   32,  114,  -12, -8.0,  0.5, -0.86);
  }

  /** Re-stoke vivid blazing wildfire ribbons directly inside the lower-right Hero Hold cloud crater floor (projected through crater at (74,-52,-6) onto fireSea at y=-80.8m -> x=42..155, z=-160..-35)! */
  stokeCraterFire() {
    this.igniteArcLine( 46, -148, 148,  -96,  11.0, -0.45, -0.89);
    this.igniteArcLine( 48, -118, 144,  -62,  11.0, -0.55, -0.83);
    this.igniteArcLine( 56,  -46, 146, -104,  -9.5,  0.48, -0.88);
    this.igniteArcLine( 42,  -78, 134,  -32,   9.0, -0.35, -0.94);
    this.igniteArcLine( 62,  -96, 140,  -42,  -8.0,  0.40, -0.92);
    this.igniteAt( 88, -104, 14.0);
    this.igniteAt(112,  -82, 13.0);
  }

  private scorchCircle(wx: number, wz: number, radiusM: number) {
    const [cx, cy] = this.worldToGrid(wx, wz);
    const rCells = Math.max(1, Math.round(radiusM / 2.0));
    for (let dy = -rCells; dy <= rCells; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= this.H) continue;
      for (let dx = -rCells; dx <= rCells; dx++) {
        const x = cx + dx;
        if (x < 0 || x >= this.W || dx * dx + dy * dy > rCells * rCells) continue;
        const o = (y * this.W + x) * 4;
        if (this.data[o] === TERRAIN_WATER) continue;
        this.data[o + 1] = 0;
        this.data[o + 2] = Math.floor(35 + this.rng() * 55); // smoldering embers
        this.data[o + 3] = (this.data[o + 3] & 15) | (15 << 4);
      }
    }
  }

  /** Ignite a circular wildfire ring immediately at world (wx, wz) — called whenever lightning strikes the field or temple! */
  igniteAt(wx: number, wz: number, radiusM = 9.0) {
    const [cx, cy] = this.worldToGrid(wx, wz);
    const rCells = Math.max(2, Math.round(radiusM / 2.0));
    const r2 = rCells * rCells;
    for (let dy = -rCells; dy <= rCells; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= this.H) continue;
      for (let dx = -rCells; dx <= rCells; dx++) {
        const x = cx + dx;
        if (x < 0 || x >= this.W) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const o = (y * this.W + x) * 4;
        if (this.data[o] === TERRAIN_WATER) continue;
        // Re-supply fuel on lightning blast so a bolt ALWAYS ignites a lasting expanding fire ring even on partly scorched ground!
        if (this.data[o + 1] < 165) this.data[o + 1] = 185;
        const coreK = 1.0 - Math.sqrt(d2) / (rCells + 0.5);
        const nextF = Math.min(255, Math.max(this.data[o + 2], Math.round(175 + coreK * 80)));
        this.data[o + 2] = nextF;
        this.data[o + 3] = (this.data[o + 3] & 15) | (Math.max(this.data[o + 3] >> 4, 9) << 4);
      }
    }
    if (this.tex) this.tex.needsUpdate = true;
  }

  /** Advance one cellular step (1/12 s). Super cheap (~0.5ms on CPU for 65k cells). */
  stepSimulation() {
    this.stepCount++;
    this.simT += 1 / 12;

    // Slowly rotate wind direction every ~14 seconds!
    const wAng = 0.45 + Math.sin(this.simT * 0.19) * 0.95 + Math.cos(this.simT * 0.08) * 0.35;
    this.windX = Math.cos(wAng);
    this.windZ = Math.sin(wAng);
    // Note: in grid space, +gx is +wx (East), +gy is -wz (North!)
    const gWindX = this.windX;
    const gWindY = -this.windZ;

    const W = this.W, H = this.H;
    const d = this.data;
    const nFire = this.nextFire;
    const nFuel = this.nextFuel;
    const nChar = this.nextChar;
    const rng = this.rng;

    // Copy current state into scratch buffers
    for (let i = 0; i < W * H; i++) {
      const o = i * 4;
      nFuel[i] = d[o + 1];
      nFire[i] = d[o + 2];
      nChar[i] = d[o + 3] >> 4;
    }

    // 8-neighbor offsets + precomputed wind dot bias
    const nbDx = [-1, 1, 0, 0, -1, 1, -1, 1];
    const nbDy = [0, 0, -1, 1, -1, -1, 1, 1];
    const nbWind = new Float32Array(8);
    for (let k = 0; k < 8; k++) {
      const invLen = k < 4 ? 1.0 : 0.7071;
      const dot = (nbDx[k] * gWindX + nbDy[k] * gWindY) * invLen;
      // Downwind spreads much faster (up to ~2.4x), upwind crawls (~0.4x)
      nbWind[k] = Math.max(0.28, 1.0 + dot * 1.15) * (k < 4 ? 1.0 : 0.68);
    }

    // Carefully tuned fuel spread rates (~1.4 m/s downwind on wheat -> crisp advancing wildfire ribbons lasting 90+ seconds!)
    // Bunds & roads noticeably slow fronts; Water = 0 (impassable firebreak forcing fire around sluice gaps!)
    const spreadMul = [0.0, 0.036, 0.022, 0.007, 0.003, 0.038];

    for (let gy = 1; gy < H - 1; gy++) {
      const row = gy * W;
      for (let gx = 1; gx < W - 1; gx++) {
        const idx = row + gx;
        const o = idx * 4;
        const f = d[o + 2];
        if (f === 0) continue;

        const kind = d[o];
        if (kind === TERRAIN_WATER) {
          nFire[idx] = 0;
          continue;
        }

        const fuel = d[o + 1];

        // Active blazing fire spreads to neighbors!
        if (f >= 135) {
          const str = (f - 115) / 140;
          for (let k = 0; k < 8; k++) {
            const ni = idx + nbDy[k] * W + nbDx[k];
            if (nFire[ni] >= 165) continue;
            const no = ni * 4;
            const nKind = d[no];
            if (nKind === TERRAIN_WATER) continue; // Water strictly stops fire!
            const nFl = d[no + 1];
            if (nFl <= 10) continue;
            const prob = spreadMul[nKind] * nbWind[k] * str;
            if (rng() < prob) {
              nFire[ni] = Math.min(255, Math.max(nFire[ni], 195 + Math.floor(rng() * 60)));
              if (nChar[ni] < 6) nChar[ni] = 6;
            }
          }
          // Occasional downwind 2-cell ember jump across narrow 1-cell bunds/roads (NEVER across water!)
          if (f >= 210 && rng() < 0.006) {
            const jx = gx + Math.round(gWindX * 2.0);
            const jy = gy + Math.round(gWindY * 2.0);
            const mx = gx + Math.round(gWindX);
            const my = gy + Math.round(gWindY);
            if (jx > 0 && jx < W - 1 && jy > 0 && jy < H - 1) {
              const mi = my * W + mx;
              const ji = jy * W + jx;
              if (d[mi * 4] !== TERRAIN_WATER && d[ji * 4] !== TERRAIN_WATER && d[ji * 4 + 1] > 40 && nFire[ji] < 120) {
                nFire[ji] = 205;
              }
            }
          }
        }

        // Orderly monotonic burnout: 1-2 cell bright yellow-white leading line -> 2-3 cell vivid orange -> crimson -> dark red -> dark-umber scorched earth!
        if (fuel > 0) {
          const drain = kind === TERRAIN_VILLAGE ? 2 : 2;
          const rem = Math.max(0, fuel - drain);
          nFuel[idx] = rem;
          nChar[idx] = Math.min(15, nChar[idx] + 1);
          if (rem > 172) {
            // Leading 1-2 cells: razor-bright yellow-white fire line!
            nFire[idx] = 248;
          } else if (rem > 112) {
            // Vivid amber-orange flame band directly behind front
            const u = (rem - 112) / 60;
            nFire[idx] = Math.round(154 + u * 64);
          } else if (rem > 48) {
            // Crimson -> dark ember red band
            const u = (rem - 48) / 64;
            nFire[idx] = Math.round(92 + u * 60);
          } else {
            // Smoldering dark red trailing edge into scorched umber
            const u = rem / 48;
            nFire[idx] = Math.round(46 + u * 44);
          }
        } else {
          const cool = f > 60 ? 4 : 2;
          nFire[idx] = Math.max(0, f - cool);
          nChar[idx] = 15;
        }
      }
    }

    // Write back into texture RGBA buffer
    for (let i = 0; i < W * H; i++) {
      const o = i * 4;
      d[o + 1] = nFuel[i];
      d[o + 2] = nFire[i];
      d[o + 3] = (d[o + 3] & 15) | ((nChar[i] & 15) << 4);
    }

    // Periodically keep very far fire ecology alive if a whole sector burns out during long fights
    if (this.stepCount % 160 === 0) {
      const rx = -140 + this.rng() * 320;
      const rz = -220 + this.rng() * 210;
      this.igniteAt(rx, rz, 8.0);
    }

    if (this.tex) this.tex.needsUpdate = true;
  }

  /** Fast-forward fire simulation by N seconds (used for Phase-2 fire escalation & fire_map.jpg capture!). */
  advanceSeconds(sec: number) {
    const steps = Math.max(1, Math.round(sec * 12));
    for (let i = 0; i < steps; i++) this.stepSimulation();
  }

  /** Find up to `count` currently blazing centers in the valley so smoke plumes track live fire lines! */
  sampleActiveFireSpots(count: number, maxDistFromOrigin = 170): Array<[number, number]> {
    const candidates: Array<[number, number, number]> = [];
    const stride = 6;
    for (let gy = 8; gy < this.H - 8; gy += stride) {
      for (let gx = 8; gx < this.W - 8; gx += stride) {
        const f = this.data[(gy * this.W + gx) * 4 + 2];
        if (f < 165) continue;
        const [wx, wz] = this.gridToWorld(gx, gy);
        if (wz > -24 && Math.abs(wx) < 24) continue; // skip terrace footprint
        if (Math.hypot(wx, wz) > maxDistFromOrigin) continue;
        candidates.push([wx, wz, f]);
      }
    }
    // Deterministically pick well-spaced hot spots
    const out: Array<[number, number]> = [];
    for (const [wx, wz] of candidates) {
      if (out.length >= count) break;
      if (out.every(([ox, oz]) => Math.hypot(wx - ox, wz - oz) > 22.0)) {
        out.push([wx, wz]);
      }
    }
    return out;
  }

  /** Sample random burning cell within 150m for buoyant spark emission. */
  sampleBurningPoint(): [number, number] | null {
    for (let tries = 0; tries < 24; tries++) {
      const gx = 20 + Math.floor(Math.random() * (this.W - 40));
      const gy = 20 + Math.floor(Math.random() * (this.H - 40));
      if (this.data[(gy * this.W + gx) * 4 + 2] >= 150) {
        return this.gridToWorld(gx, gy);
      }
    }
    return null;
  }

  /** Build near-camera Blaze flame tongues strictly on active burning cells within ~72m of temple! */
  private buildNearBlaze(): Blaze {
    const qRatio = Math.max(0.55, Math.min(1.0, effectLimit(100) / 100));
    const maxVents = Math.round(38 * qRatio);
    const vents: Array<{ x: number; y: number; z: number; w: number; d: number; h: number; n: number }> = [];

    // 1) Bluff-base flames directly behind the ruined hall breaches (ground eye-level drama!)
    for (const [bx, by, bz, bh, bw] of [
      [-7.4, -2.2, -21.5, 2.7, 2.8],
      [-3.8, -2.0, -22.0, 3.2, 3.0],
      [-0.8, -1.9, -22.2, 3.4, 3.2],
      [ 2.2, -2.0, -22.0, 3.1, 3.0],
      [ 5.6, -2.2, -21.5, 2.7, 2.8],
    ] as const) {
      vents.push({ x: bx, y: by, z: bz, w: bw, d: 1.1, h: bh, n: 9 });
    }

    // 2) Active blazing grid cells within 75m of the temple (only near fire gets 3D Blaze tongues; far fire is crisp glowing map pixels!)
    for (let gy = 4; gy < this.H - 4 && vents.length < maxVents; gy += 3) {
      for (let gx = 4; gx < this.W - 4 && vents.length < maxVents; gx += 3) {
        const f = this.data[(gy * this.W + gx) * 4 + 2];
        if (f < 175) continue;
        const [wx, wz] = this.gridToWorld(gx, gy);
        if (wz > -23 || wz < -84 || Math.abs(wx) > 76) continue;
        if (vents.some(v => Math.hypot(v.x - wx, v.z - wz) < 5.2)) continue;
        const h = 2.4 + (f / 255) * 1.8;
        vents.push({ x: wx, y: TEMPLE_VALLEY_Y + 0.25, z: wz, w: 3.4, d: 1.2, h, n: 8 });
      }
    }

    const blaze = new Blaze(vents, 0.72, [], [-80, 80, -88, -22], 0);
    blaze.g.name = 'livingFireNearBlazeMesh';
    blaze.g.traverse(o => { o.userData.noBatch = true; });
    blaze.update(0.016, 0);
    this.blazeVents = vents;
    return blaze;
  }

  /** Sync distant valley atmospheric haze tint (linear RGB) with the active stage air color. */
  setHazeColor(r: number, g: number, b: number) {
    (this.mat.uniforms.uHazeCol.value as THREE.Vector3).set(r, g, b);
  }

  /** 28d: Control ground fire glow (0 = rain-drenched dark night ground with zero glowing lava tiles). */
  setGroundGlow(v: number) {
    const c = Math.max(0, Math.min(1, v));
    this.mat.uniforms.uGroundGlow.value = c;
    this.nearFireGroup.visible = c > 0.05;
  }

  getGroundGlow(): number {
    return (this.mat.uniforms.uGroundGlow.value as number) ?? 1;
  }

  /** Periodically sync Blaze flame visibility/altitude & return updated smoke emitter targets. */
  update(dt: number, camPos: THREE.Vector3, smokeSpecs?: SmokeEmitterSpec[]) {
    this.blazeT += dt;
    this.blaze.update(dt, this.blazeT);

    this.stepAcc += dt;
    if (this.stepAcc >= 1 / 12) {
      this.stepAcc -= 1 / 12;
      if (this.stepAcc > 0.25) this.stepAcc = 0;
      this.stepSimulation();
    }

    this.mat.uniforms.uStepTime.value = this.blazeT;
    (this.mat.uniforms.uCamPos.value as THREE.Vector3).copy(camPos);

    // Hide near-field 3D Blaze tongues once camera is > 110m away OR ground fire glow is extinguished by rain!
    const camAlt = Math.abs(camPos.y - (TEMPLE_VALLEY_Y + this.group.parent!.position.y));
    this.nearFireGroup.visible = camAlt < 68 && this.getGroundGlow() > 0.05;

    // Smoothly migrate smoke plumes to follow the fiercest live fire fronts every 0.6s!
    if (smokeSpecs && smokeSpecs.length > 0) {
      this.blazeRefreshAcc += dt;
      if (this.blazeRefreshAcc >= 0.60) {
        this.blazeRefreshAcc = 0;
        const hot = this.sampleActiveFireSpots(smokeSpecs.length, 165);
        for (let i = 0; i < Math.min(hot.length, smokeSpecs.length); i++) {
          const sp = smokeSpecs[i];
          // Smoothly drift emitter toward nearest active fire front + sync wind direction!
          sp.x += (hot[i][0] - sp.x) * 0.12;
          sp.z += (hot[i][1] - sp.z) * 0.12;
          sp.windX = this.windX * 2.8;
          sp.windZ = this.windZ * 1.4;
        }
      }
    }
  }

  dispose() {
    this.tex.dispose();
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.blaze.dispose();
    this.group.parent?.remove(this.group);
    this.blazeVents = [];
    this.blazeMeshes = [];
  }
}
