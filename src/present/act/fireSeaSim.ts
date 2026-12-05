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

/** Riverside & roadside village landmarks (some warm-lit intact, some burning, some already collapsed!) */
export const TEMPLE_VILLAGE_SITES: ReadonlyArray<VillageSite> = [
  // Near bluff & west-bank riverside hamlets (clearly visible from ground eye-level & Liftoff!)
  { x: -30, z: -27, hw: 2.8, hd: 1.9, h: 2.1, kind: 'cottage', state: 'burning', haze: 0.00 },
  { x: -37, z: -30, hw: 2.3, hd: 1.6, h: 1.8, kind: 'cottage', state: 'lit', haze: 0.02 },
  { x:  28, z: -28, hw: 3.0, hd: 2.0, h: 2.2, kind: 'cottage', state: 'collapsed', haze: 0.00 },
  // Central river-bend village (lit lanterns right beside the shimmering river!)
  { x: -46, z: -44, hw: 2.6, hd: 1.8, h: 2.0, kind: 'cottage', state: 'burning', haze: 0.06 },
  { x: -39, z: -46, hw: 2.2, hd: 1.6, h: 1.7, kind: 'cottage', state: 'collapsed', haze: 0.06 },
  { x:  24, z: -48, hw: 2.6, hd: 1.8, h: 2.0, kind: 'cottage', state: 'lit', haze: 0.09 },
  { x:  31, z: -50, hw: 2.4, hd: 1.7, h: 1.9, kind: 'cottage', state: 'lit', haze: 0.10 },
  { x:  42, z: -54, hw: 2.8, hd: 1.9, h: 2.1, kind: 'cottage', state: 'burning', haze: 0.12 },
  // Mid-plain hamlets & lower-right Hero Hold crater riverside village!
  { x: -18, z: -72, hw: 2.9, hd: 1.9, h: 2.1, kind: 'cottage', state: 'burning', haze: 0.16 },
  { x: -68, z: -78, hw: 3.0, hd: 2.0, h: 2.2, kind: 'cottage', state: 'collapsed', haze: 0.18 },
  { x:  74, z: -18, hw: 2.8, hd: 1.9, h: 2.1, kind: 'cottage', state: 'lit', haze: 0.08 },
  { x:  82, z: -14, hw: 2.5, hd: 1.8, h: 2.0, kind: 'cottage', state: 'burning', haze: 0.08 },
  { x:  52, z:  16, hw: 2.7, hd: 1.8, h: 2.0, kind: 'cottage', state: 'collapsed', haze: 0.06 },
  { x:  66, z: -86, hw: 3.1, hd: 2.0, h: 2.2, kind: 'cottage', state: 'burning', haze: 0.22 },
  // Watchtowers & windmills as crisp vertical scale markers
  { x: -22, z: -50, hw: 1.2, hd: 1.2, h: 5.6, kind: 'watchtower', state: 'burning', haze: 0.08 },
  { x:  18, z: -66, hw: 1.2, hd: 1.2, h: 6.0, kind: 'watchtower', state: 'collapsed', haze: 0.14 },
  { x:  56, z: -74, hw: 1.2, hd: 1.2, h: 6.2, kind: 'watchtower', state: 'burning', haze: 0.18 },
  { x: -56, z: -92, hw: 1.2, hd: 1.2, h: 6.6, kind: 'watchtower', state: 'lit', haze: 0.24 },
  { x:  32, z: -38, hw: 1.2, hd: 1.2, h: 5.4, kind: 'windmill', state: 'lit', haze: 0.05 },
  { x: -34, z: -66, hw: 1.2, hd: 1.2, h: 5.6, kind: 'windmill', state: 'burning', haze: 0.16 },
  { x:  86, z: -36, hw: 1.2, hd: 1.2, h: 5.6, kind: 'windmill', state: 'lit', haze: 0.14 },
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

// WebGL1 (GLSL ES 1.00) Living Wildfire Sea Ground Shader
// Reads the 256x256 NearestFilter simulation DataTexture:
//   R: terrain kind (0=water, 1=wheat, 2=stubble, 3=bund, 4=road, 5=village)
//   G: remaining fuel (0..1)
//   B: fire intensity (0..1 -> 0..0.38 embers, 0.38..0.72 orange flame, 0.72..1.0 gold blazing front)
//   A: low nibble = parcel/cell tone variation, high nibble = scorched/charred history
const FIRE_MAP_FS = `
precision highp float;

uniform sampler2D uFireTex;
uniform vec2 uGridRes;
uniform float uStepTime;
uniform vec3 uCamPos;

varying vec2 vUv;
varying vec3 vWorld;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}

void main() {
  vec2 cellCoord = floor(vUv * uGridRes);
  vec2 snapUv = (cellCoord + 0.5) / uGridRes;
  vec4 st = texture2D(uFireTex, snapUv);

  float kind = floor(st.r * 255.0 + 0.5);
  float fuel = st.g;
  float fire = st.b;
  float aByte = floor(st.a * 255.0 + 0.5);
  float varN = mod(aByte, 16.0) / 15.0;
  float charAmt = floor(aByte / 16.0) / 15.0;

  // Fine sub-cell pixel furrow detail (gives wheat parcels crisp woven grain instead of flat squares!)
  vec2 subPx = floor(vUv * uGridRes * 3.0);
  float furrow = mod(subPx.y + floor(varN * 3.0), 2.0);
  float grain = hash21(subPx);

  // Distance to camera for subtle cool twilight aerial perspective (NEVER fog haze!)
  float camDist = length(vWorld - uCamPos);
  float farCool = smoothstep(140.0, 420.0, camDist) * 0.28;
  vec3 coolTint = vec3(0.055, 0.048, 0.138);

  // ── 1. RIVER & IRRIGATION CANALS (kind == 0): Deep twilight indigo river + vivid broken 12-fps pixel fire reflections! ──
  if (kind < 0.5) {
    vec2 rippleCell = vec2(floor(subPx.x * 0.5), subPx.y);
    float rip = hash21(rippleCell + vec2(floor(uStepTime * 4.0) * 0.37, 0.0));
    vec3 wDeep = vec3(0.022, 0.034, 0.096); // rich twilight indigo river (reads clearly against dark umber!)
    vec3 wMid  = vec3(0.038, 0.056, 0.142);
    vec3 wHi   = vec3(0.072, 0.098, 0.205);
    vec3 col = rip > 0.76 ? wHi : (rip > 0.34 ? wMid : wDeep);

    // Sample nearby banks (6 taps up to 10 cells away) to catch real-time wildfire reflections on the water!
    vec2 tx = 1.0 / uGridRes;
    float fNear = 0.0;
    fNear = max(fNear, texture2D(uFireTex, snapUv + vec2( tx.x * 3.0,  tx.y * 2.0)).b);
    fNear = max(fNear, texture2D(uFireTex, snapUv + vec2(-tx.x * 3.0,  tx.y * 2.0)).b);
    fNear = max(fNear, texture2D(uFireTex, snapUv + vec2( tx.x * 5.0, -tx.y * 4.0)).b);
    fNear = max(fNear, texture2D(uFireTex, snapUv + vec2(-tx.x * 5.0, -tx.y * 4.0)).b);
    fNear = max(fNear, texture2D(uFireTex, snapUv + vec2( tx.x * 9.0, -tx.y * 7.0)).b * 0.85);
    fNear = max(fNear, texture2D(uFireTex, snapUv + vec2(-tx.x * 9.0, -tx.y * 7.0)).b * 0.85);

    // Broken horizontal pixel shimmer reflections (碎的像素倒影!)
    if (fNear > 0.10) {
      float streak = hash21(vec2(floor(subPx.x * 0.32), subPx.y + floor(uStepTime * 12.0) * 1.3));
      float refMask = step(1.0 - min(0.92, fNear * 1.15), streak);
      vec3 refGold  = vec3(1.65, 0.86, 0.24);
      vec3 refAmber = vec3(0.98, 0.34, 0.10);
      vec3 refCol = (fNear > 0.48 && streak > 0.62) ? refGold : refAmber;
      col = mix(col, refCol, refMask * 0.94);
    }

    col = mix(col, coolTint, farCool * 0.65);
    gl_FragColor = vec4(col, 1.0);
    return;
  }

  // ── 2. LAND BASE COLOR (Unburned -> Progressively Scorched Warm Dark Umber #2e2420 -> #46332a!) ──
  // Calibrated in linear space for ACES + Dunhuang grade:
  vec3 baseCol;
  if (kind < 1.5) {
    // Mature Autumn Wheat (#b8923e / #d1aa52 muted ochre-gold, NEVER neon lemon yellow!)
    vec3 wA = vec3(0.320, 0.185, 0.044);
    vec3 wB = vec3(0.420, 0.255, 0.062);
    vec3 wRow = vec3(0.220, 0.128, 0.032);
    baseCol = mix(wA, wB, varN);
    baseCol = mix(baseCol, wRow, furrow * 0.36);
  } else if (kind < 2.5) {
    // Harvested Stubble (darker muted ochre-tan straw)
    vec3 sA = vec3(0.165, 0.105, 0.038);
    vec3 sB = vec3(0.225, 0.142, 0.050);
    baseCol = mix(sA, sB, varN) * (0.86 + 0.14 * furrow);
  } else if (kind < 3.5) {
    // Field Bund / Plot Ridge (warm packed earth divider between wheat parcels!)
    baseCol = vec3(0.088, 0.056, 0.034) * (0.88 + 0.22 * varN);
  } else if (kind < 4.5) {
    // Dirt Road (lighter warm loess dust road winding between villages & river bridges)
    baseCol = vec3(0.145, 0.098, 0.062) * (0.90 + 0.16 * grain);
  } else {
    // Village Footprint (dark compacted courtyard earth)
    baseCol = vec3(0.068, 0.048, 0.038);
  }

  // Warm dark-umber scorched earth (#2e2420 -> #46332a post-ACES — NEVER pure black!)
  vec3 charDark = vec3(0.028, 0.017, 0.014);
  vec3 charWarm = vec3(0.054, 0.030, 0.021);
  vec3 charCol = mix(charDark, charWarm, 0.35 + 0.65 * grain * (0.5 + 0.5 * varN));
  vec3 col = mix(baseCol, charCol, smoothstep(0.05, 0.85, charAmt));

  // Subtle warm ground glow radiating 1-2 cells ahead of an active fire line (illuminates adjacent golden wheat & dark ash!)
  vec2 tx = 1.0 / uGridRes;
  float nbFire = max(
    max(texture2D(uFireTex, snapUv + vec2(tx.x, 0.0)).b, texture2D(uFireTex, snapUv - vec2(tx.x, 0.0)).b),
    max(texture2D(uFireTex, snapUv + vec2(0.0, tx.y)).b, texture2D(uFireTex, snapUv - vec2(0.0, tx.y)).b)
  );
  if (nbFire > 0.35 && fire < 0.15) {
    col += vec3(0.24, 0.085, 0.022) * (nbFire - 0.35);
  }

  // ── 3. LIVE WILDFIRE FRONT & FLICKERING EMBER GLOW (12 fps stepped!) ──
  // Thin razor-sharp luminous fire ribbons over large warm dark-umber scorched plains -> authentic night wildfire!
  if (fire > 0.04) {
    float flick = hash21(cellCoord + vec2(floor(uStepTime * 12.0) * 1.7, 3.1));
    float fEff = clamp(fire + (flick - 0.5) * 0.12, 0.0, 1.0);

    vec3 cEmber = vec3(0.56, 0.095, 0.036); // #c2452e glowing crimson embers
    vec3 cFlame = vec3(1.32, 0.380, 0.065); // #f08a3c vivid amber-orange flame wall
    vec3 cCore  = vec3(1.98, 1.080, 0.220); // #ffd27a thin molten-gold leading core

    if (fEff > 0.82) {
      col = mix(cFlame, cCore, step(0.32, grain + (fEff - 0.82) * 2.2));
    } else if (fEff > 0.50) {
      col = mix(cEmber, cFlame, smoothstep(0.50, 0.78, fEff));
    } else {
      // Sparse glowing embers speckled over warm dark-umber scorched earth (large dark area, small glowing area!)
      float emberDot = step(0.46 - fEff * 0.65, grain);
      col = mix(col, cEmber * (0.72 + 0.50 * flick), emberDot * smoothstep(0.04, 0.34, fEff));
    }
  } else {
    // Cool aerial perspective strictly on non-emissive ground
    col = mix(col, coolTint, farCool);
  }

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
    // Pre-warm ~28 cellular steps (~2.3s) so Frame 0 has crisp curved wildfire fronts with 70%+ golden wheat still ahead to burn over 60+ seconds!
    for (let i = 0; i < 28; i++) this.stepSimulation();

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
      },
    });

    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.name = 'livingFireSeaMesh';
    this.mesh.position.set(cx, TEMPLE_VALLEY_Y + 0.16, cz);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.group.add(this.mesh);

    // Build initial near-field Blaze flames (strictly on burning cells within ~72m of temple/camera!)
    this.blaze = this.buildNearBlaze();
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

        // 1) Irregular Han farm plots (24..46m parcels separated by 1-cell bunds!)
        const px = Math.floor((wx + 300) / 34.0);
        const pz = Math.floor((wz + 400 + (px & 1 ? 13.0 : 0.0)) / 28.0);
        const lx = ((wx + 300) % 34.0 + 34.0) % 34.0;
        const lz = ((wz + 400 + (px & 1 ? 13.0 : 0.0)) % 28.0 + 28.0) % 28.0;
        const parcelRnd = h2(px, pz);

        let kind = parcelRnd < 0.72 ? TERRAIN_WHEAT : TERRAIN_STUBBLE;
        if (lx < 2.2 || lz < 2.0) kind = TERRAIN_BUND;

        // 2) Winding dirt roads connecting temple cliff staircase -> riverside hamlets & bridges
        const road1X = -4.0 + Math.sin(wz * 0.022) * 24.0;
        const road2Z = -52.0 + Math.sin(wx * 0.018 + 0.8) * 14.0;
        const road3Z = -112.0 + Math.cos(wx * 0.016) * 16.0;
        const onRoad = Math.abs(wx - road1X) < 2.6 || Math.abs(wz - road2Z) < 2.5 || Math.abs(wz - road3Z) < 2.6;
        if (onRoad) kind = TERRAIN_ROAD;

        // 3) Main winding river (non-flammable firebreak!) + 3 branching irrigation canals with intentional sluice gaps!
        const rx = riverCenterX(wz);
        const rw = riverHalfWidth(wz);
        const inMainRiver = Math.abs(wx - rx) < rw;

        // Branching irrigation canals (west & east off the main river) with narrow dry sluice gaps where fire squeezes through!
        const canal1 = Math.abs(wz - (-42.0 + Math.sin(wx * 0.03) * 4.5)) < 2.7 && wx < rx && wx > -165 && Math.abs(wx - (-58)) > 5.5 && Math.abs(wx - (-122)) > 5.5;
        const canal2 = Math.abs(wz - (-86.0 + Math.cos(wx * 0.026) * 5.0)) < 2.9 && wx > -185 && wx < 220 && Math.abs(wx - (-28)) > 6.0 && Math.abs(wx - 94) > 6.5;
        const canal3 = Math.abs(wz - (-14.0 + Math.sin(wx * 0.032) * 5.5)) < 2.8 && wx > 10 && wx < 185 && Math.abs(wx - 78) > 6.5;
        const canal4 = Math.abs(wx - (-78.0 + Math.sin(wz * 0.028) * 6.0)) < 2.6 && wz < -34 && wz > -175 && Math.abs(wz - (-105)) > 6.5;

        // Wooden bridge crossings across main river at road2Z & road3Z allow fire to creep across slowly!
        const isBridge = inMainRiver && (Math.abs(wz - road2Z) < 2.8 || Math.abs(wz - road3Z) < 2.8);
        if ((inMainRiver && !isBridge) || canal1 || canal2 || canal3 || canal4) {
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

  private seedInitialFires() {
    // Well-spaced organic ignition fronts leaving large golden wheatfields intact so fire visibly advances & wraps around canals for 60+ seconds!
    const seeds: ReadonlyArray<readonly [number, number, number]> = [
      // Near valley (visible straight out of ruined temple on ground level!)
      [-52, -32, 6], [-10, -34, 6],
      // Mid valley west & east of river (will visibly slam into canals & wrap around sluice gaps!)
      [-98, -68, 7], [12, -74, 7], [96, -78, 7],
      // Lower-right Hero Hold crater (x = +35..+115, z = -30..+30) — river cuts right through it!
      [44, -22, 6], [96, 8, 6],
      // Far northern plain (visible from 200m altitude!)
      [-136, -134, 8], [-24, -142, 8], [108, -138, 8],
      [-68, -206, 9], [64, -214, 9],
    ];
    for (const [wx, wz, rad] of seeds) {
      this.igniteAt(wx, wz, rad);
    }
    // Ignite burning cottages & pre-char collapsed cottages
    for (const v of TEMPLE_VILLAGE_SITES) {
      if (v.state === 'burning') this.igniteAt(v.x, v.z, 3.8);
      else if (v.state === 'collapsed') this.scorchCircle(v.x, v.z, 5.5);
    }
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

    // Carefully tuned fuel spread rates (~1.2 m/s downwind on wheat -> crisp advancing wildfire rings lasting 90+ seconds!)
    // Bunds & roads noticeably slow fronts; Water = 0 (impassable firebreak forcing fire around sluice gaps!)
    const spreadMul = [0.0, 0.028, 0.017, 0.006, 0.003, 0.032];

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

        // Burnout lifecycle: thin crisp blazing gold-orange leading ribbon (~3.5s) -> glowing crimson ember wake (~6s) -> warm dark-umber scorched earth!
        if (fuel > 0) {
          const drain = kind === TERRAIN_VILLAGE ? 2 : (kind === TERRAIN_WHEAT ? 3 : 3);
          const rem = Math.max(0, fuel - drain);
          nFuel[idx] = rem;
          nChar[idx] = Math.min(15, nChar[idx] + 1);
          if (rem > 145) {
            // Leading thin molten-gold front!
            nFire[idx] = Math.min(255, Math.max(218, f + (rng() < 0.5 ? 10 : -6)));
          } else if (rem > 65) {
            // Orange active flame band behind the front
            nFire[idx] = Math.max(142, Math.min(196, f - 4));
          } else {
            // Dropping into crimson ember wake
            nFire[idx] = Math.min(f, 125);
          }
        } else {
          const cool = f > 80 ? 3 : 1;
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

    this.mat.uniforms.uStepTime.value = Math.floor(this.simT * 12) / 12;
    (this.mat.uniforms.uCamPos.value as THREE.Vector3).copy(camPos);

    // Hide near-field 3D Blaze tongues once camera is > 110m away (far aerial map reads purely as crisp glowing pixel fire lines!)
    const camAlt = Math.abs(camPos.y - (TEMPLE_VALLEY_Y + this.group.parent!.position.y));
    this.nearFireGroup.visible = camAlt < 68;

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
