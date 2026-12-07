// Luoyang Mint M2 — 1-World Continuous 4-Zone Foundry Traversal & Brand-New Permanent Phase-2 Battlefield ("地心环形熔铜炉心")
//   Zone 1 (z = +8..+24, y = 0..+3.8m):   Tilted 15m Armored Bronze Colossus Ramp leading out of South Foundry Gatehouse up to the Upper Smelting Catwalk
//   Zone 2 (z = +22..+38, y = +3.8m):     14m × 10m Upper Smelting Iron Catwalk with 2 Breakable Glowing Forged-Iron Anchor-Chain Locks (TRUE FREE-CONTROL!)
//   Zone 3 (z = +38..+124, y = +3.8..0m): Inclined Iron Winch-Chain Chute -> Rolling Bronze Head Molten Cascade Chasm -> Lower Foundry Truss Bridge
//   Zone 4 (centered at P2_MINT_OFFSET_Z = +138.0, y = 0m): BRAND-NEW Permanent Phase-2 Battlefield ("地心环形熔铜炉心")
//     - Hollow Octagonal Cast-Iron Furnace Ring surrounding a central boiling molten bronze caldera
//     - Crossed Suspended Cast-Iron Smelting Bridges (N-S & E-W) meeting at a Central Crucible Anvil Hub
//     - Permanently Embedded Cracked Giant Bronze Colossus Head & 5-Finger Open Palm on North Rim + 4 Diagonal Pouring Troughs
// Pure 0.14m Luoyang (`LY`) voxel craft + 1-DC WebGL1 animated boiling molten bronze lake (ZERO roomMaps.ts edits!).
import * as THREE from 'three';
import { VoxWorld } from '../look/voxkit';
import { LY } from '../asm/luoyang/ly_kit';
import type { Rect } from '../asm/types';

export const P2_MINT_OFFSET_Z = 138.0;
export const CATWALK_Y = 3.80;

export interface MintP2SolidSpec {
  x: number;
  z: number;
  hx: number;
  hz: number;
  maxY: number;
}

export interface MintP2Layout {
  dryRects: Rect[];
  solids: MintP2SolidSpec[];
  foeDryAnchors: ReadonlyArray<readonly [number, number]>;
  heroStand: readonly [number, number];
  bossStand: readonly [number, number];
}

// Single source of truth for the structurally brand-new Phase-2 Battlefield ("地心环形熔铜炉心")!
// Completely transformed from Phase 1's 4 rectangular corner slabs:
//   - Hollow octagonal outer cast-iron furnace ring
//   - Huge boiling central molten bronze caldera
//   - Crossed suspended N-S & E-W iron bridges + central crucible anvil hub
//   - Embedded cracked giant bronze head + 5-finger palm on the North rim
export const P2_MINT_CRUCIBLE_LAYOUT: MintP2Layout = {
  dryRects: [
    // Outer Octagonal Furnace Ring — North, South, West, East main arcs
    { x0: -12.0, x1:  12.0, z0: -15.4, z1: -10.8 }, // North Furnace Rim
    { x0: -12.0, x1:  12.0, z0:  10.8, z1:  15.4 }, // South Furnace Rim
    { x0: -16.8, x1: -11.6, z0: -11.2, z1:  11.2 }, // West Furnace Rim
    { x0:  11.6, x1:  16.8, z0: -11.2, z1:  11.2 }, // East Furnace Rim
    // 4 Diagonal Chamfer Decks forming a crisp octagonal furnace ring silhouette!
    { x0: -15.4, x1:  -9.6, z0: -14.2, z1:  -8.8 }, // NW chamfer deck
    { x0:   9.6, x1:  15.4, z0: -14.2, z1:  -8.8 }, // NE chamfer deck
    { x0: -15.4, x1:  -9.6, z0:   8.8, z1:  14.2 }, // SW chamfer deck
    { x0:   9.6, x1:  15.4, z0:   8.8, z1:  14.2 }, // SE chamfer deck
    // Crossed Suspended Cast-Iron Smelting Bridges (4.8m wide!) + Central Crucible Anvil Hub (9.2m x 9.2m!)
    { x0:  -2.5, x1:   2.5, z0: -11.2, z1:  11.2 }, // North-South Iron Bridge
    { x0: -12.0, x1:  12.0, z0:  -2.5, z1:   2.5 }, // East-West Iron Bridge
    { x0:  -4.6, x1:   4.6, z0:  -4.6, z1:   4.6 }, // Central Molten-Anvil Crucible Hub
  ],
  solids: [
    // 4 Corner Pouring-Trough Blast Piers (tactical cover around outer furnace ring!)
    { x: -13.6, z: -12.2, hx: 1.35, hz: 1.35, maxY: 4.8 },
    { x:  13.6, z: -12.2, hx: 1.35, hz: 1.35, maxY: 4.8 },
    { x: -13.6, z:  12.2, hx: 1.35, hz: 1.35, maxY: 4.8 },
    { x:  13.6, z:  12.2, hx: 1.35, hz: 1.35, maxY: 4.8 },
    // North Rim Embedded Giant Bronze Head (East-North) & 5-Finger Open Palm (West-North)
    { x:   5.2, z: -14.0, hx: 1.40, hz: 1.30, maxY: 3.1 },
    { x:  -5.4, z: -13.8, hx: 1.80, hz: 1.15, maxY: 0.72 },
    // Outer East/West Crucible Bollards
    { x: -15.4, z:   0.0, hx: 0.95, hz: 1.15, maxY: 2.2 },
    { x:  15.4, z:   0.0, hx: 0.95, hz: 1.15, maxY: 2.2 },
  ],
  foeDryAnchors: [
    [  0.0,  -0.4],
    [  3.0,   0.0],
    [ -3.0,   0.0],
    [  0.0, -12.4],
    [  0.0,  12.6],
    [-13.8,   0.0],
    [ 13.8,   0.0],
    [ -8.2, -12.4],
    [  8.2, -12.4],
    [ -8.2,  12.6],
    [  8.2,  12.6],
  ],
  heroStand: [-2.6, 0.4],
  bossStand: [ 2.6, -0.4],
};

// Free-control catwalk anchor lock world coordinates (on Zone 2 Catwalk at y = CATWALK_Y = +3.8m)
export const CATWALK_LOCKS: ReadonlyArray<{ id: 'left' | 'right'; x: number; y: number; z: number }> = [
  { id: 'left',  x: -4.2, y: CATWALK_Y, z: 28.4 },
  { id: 'right', x:  4.2, y: CATWALK_Y, z: 31.6 },
];

export interface MintLockVisual {
  root: THREE.Group;
  coreMesh: THREE.Group;
  ringMesh: THREE.Mesh;
  pipsGroup: THREE.Group;
  pips: THREE.Mesh[];
  x: number;
  y: number;
  z: number;
}

export interface ContinuousMintWorld {
  root: THREE.Group;
  zone1Ramp: THREE.Group;
  zone2Catwalk: THREE.Group;
  zone3Foundry: THREE.Group;
  zone4Crucible: THREE.Group;
  northDistantCity: THREE.Group;
  locks: MintLockVisual[];
  moltenLakeMat: THREE.ShaderMaterial;
  moltenLakeMesh: THREE.Mesh;
  crucibleLight: THREE.PointLight;
  dispose: () => void;
}

const BZ = {
  deep:   0x1b2421,
  dark:   0x283630,
  body:   0x384c42,
  lit:    0x4d6658,
  patina: 0x3b6a58,
  trim:   0x9c7b3b,
  baked:  0x5e3418,
  cut1:   0xc84e0a,
  cut2:   0xf47a10,
  cut3:   0xffca34,
};

function finishStageVox(w: VoxWorld, glowStrength = 1.45, castShadow = true): THREE.Group {
  const g = new THREE.Group();
  for (const m of w.build({ glow: glowStrength })) {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

/** Animated WebGL1 boiling molten bronze shader covering the continuous subterranean foundry & annular crucible! */
function buildMoltenLake(): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const mat = new THREE.ShaderMaterial({
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform float uTime;
      uniform float uSurge;
      varying vec3 vWorld;
      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.345);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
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
        // Stepped crisp voxel-craft molten bronze crust & blazing lava veins (zero smooth oil slick!)
        vec2 cell = floor(vWorld.xz * 2.8) / 2.8;
        float t = uTime * 0.42;
        float n0 = vnoise(cell * 0.24 + vec2(0.0, -t * 0.65));
        float n1 = vnoise(cell * 0.56 + vec2(t * 0.42, t * 0.30));
        float f = n0 * 0.62 + n1 * 0.38;
        float crack = smoothstep(0.38, 0.64, f + uSurge * 0.14);
        float hot = smoothstep(0.62, 0.86, f + uSurge * 0.18);
        vec3 crust = vec3(0.14, 0.055, 0.030);
        vec3 magma = vec3(0.88, 0.28, 0.035);
        vec3 core  = vec3(1.18, 0.72, 0.16);
        vec3 col = mix(crust, magma, crack);
        col = mix(col, core, hot);
        // Subtle radial crucible heat boost near center of Zone 4 caldera
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    uniforms: {
      uTime: { value: 0 },
      uSurge: { value: 0.2 },
    },
    fog: false,
    toneMapped: false,
  });
  const geo = new THREE.PlaneGeometry(150, 210);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, -0.46, 98.0);
  mesh.name = 'mintChaseMoltenLake';
  mesh.renderOrder = 1;
  return { mesh, mat };
}

/** Build one destructible Glowing Forged-Iron Anchor-Chain Lock for the Zone 2 Free-Control Micro-Objective! */
function buildAnchorChainLock(spec: { id: 'left' | 'right'; x: number; y: number; z: number }): MintLockVisual {
  const root = new THREE.Group();
  root.position.set(spec.x, spec.y, spec.z);
  root.name = `mintAnchorLock_${spec.id}`;

  // Core sculpted iron winch & glowing red-hot lock cylinder (0.10m voxel craft)
  const w = new VoxWorld(0.10, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  // Heavy riveted iron pedestal base
  bx(-8, 0, -8, 8, 3, 8, LY.iron);
  bx(-7, 4, -7, 7, 5, 7, LY.ironL);
  // Twin iron yoke jaws clamping the glowing molten bronze core!
  bx(-7, 6, -4, -4, 17, 4, LY.iron);
  bx( 4, 6, -4,  7, 17, 4, LY.iron);
  bx(-6, 17, -3, 6, 19, 3, LY.ironL);
  // Blazing glowing lock-pin core (unmistakable slash target!)
  bx(-3, 7, -3, 3, 15, 3, 0xff7818, 1);
  bx(-2, 9, -4, 2, 13, 4, 0xffd24a, 1);
  // Heavy anchor chain rising diagonally out of the lock up to the overhead crucible truss
  for (let i = 0; i < 12; i++) {
    const cx = spec.id === 'left' ? -i : i;
    bx(cx - 1, 19 + i * 2, -1, cx + 1, 21 + i * 2, 1, (i & 1) ? LY.ironL : LY.iron);
  }
  const coreMesh = finishStageVox(w, 1.75, true);
  root.add(coreMesh);

  // Diegetic ground target ring pulsing golden-orange around the lock base
  const ringGeo = new THREE.RingGeometry(1.18, 1.52, 8);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffc848,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.y = 0.08;
  root.add(ringMesh);

  // 3 floating crisp voxel diamond HP pips right above the lock (ZERO text! Shrinks 3 -> 2 -> 1 -> 0 as you slash!)
  const pipsGroup = new THREE.Group();
  pipsGroup.position.set(0, 2.55, 0);
  const pips: THREE.Mesh[] = [];
  const pipGeo = new THREE.OctahedronGeometry(0.18, 0);
  for (let i = 0; i < 3; i++) {
    const pm = new THREE.Mesh(
      pipGeo,
      new THREE.MeshBasicMaterial({ color: 0xffe066, toneMapped: false }),
    );
    pm.position.set((i - 1) * 0.46, 0, 0);
    pipsGroup.add(pm);
    pips.push(pm);
  }
  root.add(pipsGroup);

  return { root, coreMesh, ringMesh, pipsGroup, pips, x: spec.x, y: spec.y, z: spec.z };
}

/** Build Zone 1: Shattered South Foundry Gate & Tilted 15m Armored Bronze Colossus Ramp rising from y=0 -> y=+3.8m! */
function buildZone1ColossusRamp(): THREE.Group {
  const C = 0.14;
  const w = new VoxWorld(C, true);
  const toC = (m: number) => Math.round(m / C);
  const boxM = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(
      Math.min(toC(x0), toC(x1)), Math.min(toC(y0), toC(y1)), Math.min(toC(z0), toC(z1)),
      Math.max(toC(x0), toC(x1)), Math.max(toC(y0), toC(y1)), Math.max(toC(z0), toC(z1)),
      col, glow,
    );
  };

  // Shattered South Foundry Gate piers framing the breach at z = +10..+14
  for (const sx of [-6.8, 6.8]) {
    boxM(sx - 1.6, -0.5, 9.6, sx + 1.6, 6.6, 12.8, LY.brickD);
    boxM(sx - 1.4,  0.4, 9.8, sx + 1.4, 3.2, 12.6, LY.redD);
    boxM(sx - 1.8,  6.4, 9.4, sx + 1.8, 7.0, 13.0, LY.tileD);
    // Hanging iron foundry braziers glowing warm orange
    boxM(sx + (sx < 0 ? 1.8 : -2.4), 3.6, 10.6, sx + (sx < 0 ? 2.4 : -1.8), 4.4, 11.4, LY.flame, 1);
  }

  // Stepped Tilted 15m Armored Bronze Colossus Arm & Lamellar Torso Ramp (z = +8.0 -> +22.4, y = 0.0 -> +3.80m!)
  const steps = 16;
  for (let i = 0; i < steps; i++) {
    const u0 = i / steps;
    const u1 = (i + 1) / steps;
    const z0 = 8.0 + u0 * 14.4;
    const z1 = 8.0 + u1 * 14.4 + 0.14;
    const topY = u1 * CATWALK_Y;
    const halfW = i < 6 ? 2.6 : (i < 12 ? 3.4 : 4.2); // widens from forearm -> shoulder -> armored chest!
    // Solid dark bronze body & stepped golden lamellar plates
    boxM(-halfW, Math.max(-0.5, topY - 1.8), z0, halfW, topY - 0.14, z1, (i & 1) ? BZ.body : BZ.dark);
    boxM(-halfW + 0.28, topY - 0.14, z0, halfW - 0.28, topY, z1, (i % 3 === 0) ? BZ.lit : BZ.body);
    // Oxidized patina outer armor trim + molten under-glow along underside
    boxM(-halfW - 0.28, topY - 0.56, z0, -halfW, topY + 0.28, z1, BZ.patina);
    boxM( halfW,        topY - 0.56, z0,  halfW + 0.28, topY + 0.28, z1, BZ.patina);
    if (i % 3 === 1) {
      boxM(-halfW + 0.4, Math.max(-0.4, topY - 1.5), z0, halfW - 0.4, topY - 1.1, z1, BZ.cut2, 1);
    }
  }

  // Flanking furnace brick walls & molten spillover troughs flanking the Colossus Ramp (z = +11..+23)
  for (const side of [-1, 1]) {
    const wx = side * 8.4;
    boxM(wx - 1.4, -0.6, 11.5, wx + 1.4, 8.2, 23.0, LY.brickD);
    boxM(wx - 1.1,  1.2, 12.2, wx + 1.1, 4.4, 22.0, LY.redD);
    // Molten copper overflow waterfall pouring from high furnace slot!
    const fx = side * 6.8;
    boxM(fx - 0.45, -0.4, 15.8, fx + 0.45, 5.4, 17.2, LY.molten, 1);
    boxM(fx - 0.22,  0.0, 16.0, fx + 0.22, 5.2, 16.9, LY.moltenL, 1);
  }

  const g = finishStageVox(w, 1.50, true);
  g.name = 'mintZone1ColossusRamp';
  return g;
}

/** Build Zone 2: 14m × 10m Upper Smelting Iron Catwalk (y = +3.8m, z = +22..+38) for TRUE FREE-CONTROL! */
function buildZone2Catwalk(): THREE.Group {
  const C = 0.14;
  const w = new VoxWorld(C, true);
  const toC = (m: number) => Math.round(m / C);
  const boxM = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(
      Math.min(toC(x0), toC(x1)), Math.min(toC(y0), toC(y1)), Math.min(toC(z0), toC(z1)),
      Math.max(toC(x0), toC(x1)), Math.max(toC(y0), toC(y1)), Math.max(toC(z0), toC(z1)),
      col, glow,
    );
  };

  const Y = CATWALK_Y;
  // Main cast-iron smelting platform deck (x = -7.4..+7.4, z = +22.0..+37.4)
  boxM(-7.4, Y - 0.70, 22.0, 7.4, Y - 0.14, 37.4, LY.iron);
  boxM(-7.2, Y - 0.14, 22.2, 7.2, Y,        37.2, LY.stoneD);
  // Crisp iron floor ribs & glowing slag grates underneath so deck reads industrial!
  for (let gz = 23.0; gz <= 36.5; gz += 2.8) {
    boxM(-7.2, Y - 0.08, gz, 7.2, Y + 0.02, gz + 0.24, LY.ironL);
  }
  for (const gx of [-4.6, 0.0, 4.6]) {
    boxM(gx - 0.14, Y - 0.08, 22.4, gx + 0.14, Y + 0.02, 37.0, LY.ironL);
  }
  // Glowing molten drainage slots flanking the far outer edges
  for (const side of [-1, 1]) {
    boxM(side * 6.8, Y - 0.20, 22.6, side * 7.2, Y - 0.02, 36.8, LY.molten, 1);
    // Low cast-iron parapet guardrails (0.55m high so camera stays 100% clear!)
    boxM(side * 7.4, Y, 22.2, side * 7.8, Y + 0.55, 37.2, LY.iron);
    // Massive dark furnace support columns rising down into the glowing abyss below
    for (const pz of [23.2, 30.0, 36.4]) {
      boxM(side * 7.0, -0.6, pz - 0.8, side * 8.4, Y + 0.8, pz + 0.8, LY.brickD);
      // Tall foundry gantry towers with suspended molten copper cauldrons!
      boxM(side * 7.4, Y + 0.8, pz - 0.55, side * 8.4, Y + 6.4, pz + 0.55, LY.iron);
    }
    // Overhead crane gantry beam spanning far above (y = Y + 6.0m -> zero camera occlusion!)
    boxM(side * 7.4, Y + 5.8, 22.8, side * 8.4, Y + 6.6, 36.8, LY.ironL);
  }
  // Two overhead cross-gantry crane beams at z = 25.0 & z = 34.0 (high at y = Y + 6.2m!)
  for (const gz of [25.0, 34.0]) {
    boxM(-8.2, Y + 6.0, gz - 0.45, 8.2, Y + 6.7, gz + 0.45, LY.iron);
    // Warm hanging foundry cauldron embers
    boxM(-5.2, Y + 4.9, gz - 0.4, -4.4, Y + 5.7, gz + 0.4, LY.flame, 1);
    boxM( 4.4, Y + 4.9, gz - 0.4,  5.2, Y + 5.7, gz + 0.4, LY.flame, 1);
  }
  // South launch lip (narrow forged-iron crane nose at z = 37.2..39.2)
  boxM(-2.8, Y - 0.56, 37.2, 2.8, Y, 39.2, LY.ironL);

  const g = finishStageVox(w, 1.50, true);
  g.name = 'mintZone2Catwalk';
  return g;
}

/** Build Zone 3: Inclined Iron Chain Chute -> Molten Cascade Chasm -> Lower Foundry Truss Bridge (z = +38..+124, y = +3.8 -> 0m)! */
function buildZone3FoundryChute(): THREE.Group {
  const C = 0.14;
  const w = new VoxWorld(C, true);
  const toC = (m: number) => Math.round(m / C);
  const boxM = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(
      Math.min(toC(x0), toC(x1)), Math.min(toC(y0), toC(y1)), Math.min(toC(z0), toC(z1)),
      Math.max(toC(x0), toC(x1)), Math.max(toC(y0), toC(y1)), Math.max(toC(z0), toC(z1)),
      col, glow,
    );
  };

  // Part 3A: Inclined Forged-Iron Winch-Chain Slide & Sloped Slag Trough (z = +39..+70, y = +3.8m -> +0.4m)
  const slideSteps = 20;
  for (let i = 0; i < slideSteps; i++) {
    const u0 = i / slideSteps;
    const u1 = (i + 1) / slideSteps;
    const z0 = 39.0 + u0 * 31.0;
    const z1 = 39.0 + u1 * 31.0 + 0.18;
    const ty = CATWALK_Y * (1 - u1) + 0.40 * u1;
    // Center taut forged-iron heavy chain rail (hero grinds straight down!)
    boxM(-0.85, ty - 0.42, z0, 0.85, ty, z1, (i & 1) ? LY.ironL : LY.iron);
    // Flanking iron trough rails + glowing copper slag streams beside the chute
    boxM(-2.6, ty - 0.70, z0, -1.6, ty + 0.14, z1, LY.iron);
    boxM( 1.6, ty - 0.70, z0,  2.6, ty + 0.14, z1, LY.iron);
    if (i % 2 === 0) {
      boxM(-1.6, ty - 0.56, z0, -0.95, ty - 0.34, z1, LY.molten, 1);
      boxM( 0.95, ty - 0.56, z0,  1.6, ty - 0.34, z1, LY.molten, 1);
    }
  }
  // Launch pier before the 14m Molten Cascade Chasm (z = +69..+73, y = +0.4m)
  boxM(-3.2, -0.5, 69.0, 3.2, 0.40, 73.2, LY.ironL);

  // Part 3B: 14m Molten Cascade Chasm (z = +73..+87) — wide boiling pit spanned by pouring molten copper waterfalls on BOTH sides!
  // Hero vaults straight OFF THE ROLLING GIANT BRONZE HEAD right over this chasm!
  for (const side of [-1, 1]) {
    boxM(side * 6.8, -0.6, 72.0, side * 10.6, 9.0, 88.0, LY.brickD);
    // Dramatic pouring molten copper cascades flanking the chasm!
    boxM(side * 6.0, -0.5, 76.5, side * 7.2, 7.6, 79.0, LY.molten, 1);
    boxM(side * 6.2, -0.4, 77.0, side * 6.9, 7.4, 78.5, LY.moltenL, 1);
    boxM(side * 6.0, -0.5, 82.0, side * 7.2, 6.8, 84.2, LY.molten, 1);
  }

  // Part 3C: Lower Foundry Cast-Iron Truss Bridge (z = +87..+123, y = 0.0m) -> Open Shattered Crucible Gate into Zone 4!
  boxM(-4.2, -0.56, 87.0, 4.2, 0.0, 122.8, LY.stoneD);
  for (let bz = 88.0; bz <= 122.0; bz += 3.6) {
    boxM(-4.2, -0.04, bz, 4.2, 0.04, bz + 0.28, LY.ironL);
  }
  // Industrial iron gantry ribs & flanking burning furnace arches lining the corridor (open top so camera NEVER clips!)
  for (let az = 44.0; az <= 118.0; az += 9.5) {
    for (const side of [-1, 1]) {
      boxM(side * 5.6, -0.6, az - 0.8, side * 7.2, 7.8, az + 0.8, LY.brickD);
      boxM(side * 5.2,  0.4, az - 0.6, side * 5.8, 6.2, az + 0.6, LY.iron);
      // Warm iron furnace lanterns mounted on piers
      boxM(side * 4.7,  3.2, az - 0.3, side * 5.3, 4.0, az + 0.3, LY.flame, 1);
    }
    // Tall open gantry cross-tie at y = 7.4m (well above camera!)
    if (az >= 88 && az <= 116) {
      boxM(-7.0, 7.2, az - 0.38, 7.0, 7.9, az + 0.38, LY.iron);
    }
  }
  // Open Shattered Foundry Gate piers at z = 121.0..123.5 opening straight onto the Annular Crucible!
  for (const side of [-1, 1]) {
    boxM(side * 3.8, -0.5, 121.0, side * 6.8, 5.4, 123.6, LY.brickD);
    boxM(side * 4.0,  0.4, 121.2, side * 6.6, 2.8, 123.4, LY.redD);
    boxM(side * 3.6,  5.2, 120.8, side * 7.0, 5.8, 123.8, LY.ironL);
    boxM(side * 3.2,  2.8, 121.6, side * 3.8, 3.6, 122.4, LY.flameL, 1);
  }

  const g = finishStageVox(w, 1.55, true);
  g.name = 'mintZone3FoundryChute';
  return g;
}

/** Build Zone 4: BRAND-NEW Permanent Phase-2 Battlefield ("地心环形熔铜炉心") centered at (0, 0, P2_MINT_OFFSET_Z)! */
function buildZone4AnnularCrucible(): THREE.Group {
  const C = 0.14;
  const w = new VoxWorld(C, true);
  const toC = (m: number) => Math.round(m / C);
  const Z = P2_MINT_OFFSET_Z;
  const boxM = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(
      Math.min(toC(x0), toC(x1)), Math.min(toC(y0), toC(y1)), Math.min(toC(z0), toC(z1)),
      Math.max(toC(x0), toC(x1)), Math.max(toC(y0), toC(y1)), Math.max(toC(z0), toC(z1)),
      col, glow,
    );
  };

  // 1) All Walkable Dry Cast-Iron & Forged-Stone Decks matching P2_MINT_CRUCIBLE_LAYOUT.dryRects 1:1!
  for (let i = 0; i < P2_MINT_CRUCIBLE_LAYOUT.dryRects.length; i++) {
    const r = P2_MINT_CRUCIBLE_LAYOUT.dryRects[i];
    const isHub = i === 10;
    const isBridge = i === 8 || i === 9;
    const topCol = isHub ? LY.stone : (isBridge ? LY.ironL : LY.stoneD);
    boxM(r.x0, -0.68, Z + r.z0, r.x1, -0.14, Z + r.z1, LY.iron);
    boxM(r.x0 + 0.14, -0.14, Z + r.z0 + 0.14, r.x1 - 0.14, 0.0, Z + r.z1 - 0.14, topCol);
    // Warm forged-bronze curb trim along deck borders for crisp readability against boiling molten caldera!
    boxM(r.x0, -0.12, Z + r.z0, r.x1, 0.03, Z + r.z0 + 0.24, LY.ironL);
    boxM(r.x0, -0.12, Z + r.z1 - 0.24, r.x1, 0.03, Z + r.z1, LY.ironL);
    boxM(r.x0, -0.12, Z + r.z0, r.x0 + 0.24, 0.03, Z + r.z1, LY.ironL);
    boxM(r.x1 - 0.24, -0.12, Z + r.z0, r.x1, 0.03, Z + r.z1, LY.ironL);
  }

  // 2) Central Crucible Anvil Hub inlaid bronze casting ring & glowing runnel emblem!
  boxM(-3.8, 0.01, Z - 3.8, 3.8, 0.04, Z + 3.8, LY.stoneD);
  boxM(-2.8, 0.02, Z - 2.8, 2.8, 0.05, Z + 2.8, LY.stone);
  for (const s of [-3.6, 3.6]) {
    boxM(-3.6, 0.02, Z + s - 0.14, 3.6, 0.06, Z + s + 0.14, BZ.trim);
    boxM(s - 0.14, 0.02, Z - 3.6, s + 0.14, 0.06, Z + 3.6, BZ.trim);
  }
  // Glowing molten coin-mould cross-channels recessed into the iron bridges
  for (const gz of [-8.2, -5.8, 5.8, 8.2]) {
    boxM(-0.42, 0.01, Z + gz - 0.42, 0.42, 0.05, Z + gz + 0.42, LY.molten, 1);
  }
  for (const gx of [-8.2, -5.8, 5.8, 8.2]) {
    boxM(gx - 0.42, 0.01, Z - 0.42, gx + 0.42, 0.05, Z + 0.42, LY.molten, 1);
  }

  // 3) 4 Diagonal Corner Blast-Bellows & Pouring-Trough Piers (matching P2_MINT_CRUCIBLE_LAYOUT.solids[0..3]!)
  const corners: ReadonlyArray<readonly [number, number]> = [
    [-13.6, -12.2], [13.6, -12.2], [-13.6, 12.2], [13.6, 12.2],
  ];
  for (const [cx, cz] of corners) {
    boxM(cx - 1.35, 0.0, Z + cz - 1.35, cx + 1.35, 0.85, Z + cz + 1.35, LY.stoneD);
    boxM(cx - 1.15, 0.85, Z + cz - 1.15, cx + 1.15, 4.4, Z + cz + 1.15, LY.brickD);
    boxM(cx - 1.25, 1.8, Z + cz - 1.25, cx + 1.25, 2.2, Z + cz + 1.25, LY.ironL);
    boxM(cx - 1.30, 4.4, Z + cz - 1.30, cx + 1.30, 4.85, Z + cz + 1.30, LY.iron);
    // Glowing molten pouring spout spilling inward toward the central caldera!
    const ix = cx > 0 ? -1.4 : 1.4;
    const iz = cz > 0 ? -1.4 : 1.4;
    boxM(cx + ix * 0.5 - 0.35, 2.4, Z + cz + iz * 0.5 - 0.35, cx + ix * 0.5 + 0.35, 3.0, Z + cz + iz * 0.5 + 0.35, LY.ironL);
    boxM(cx + ix * 0.8 - 0.24, -0.45, Z + cz + iz * 0.8 - 0.24, cx + ix * 0.8 + 0.24, 2.8, Z + cz + iz * 0.8 + 0.24, LY.molten, 1);
    boxM(cx + ix * 0.8 - 0.12, -0.40, Z + cz + iz * 0.8 - 0.12, cx + ix * 0.8 + 0.12, 2.7, Z + cz + iz * 0.8 + 0.12, LY.moltenL, 1);
    // Crown brazier fire atop pier
    boxM(cx - 0.55, 4.85, Z + cz - 0.55, cx + 0.55, 5.45, Z + cz + 0.55, LY.flame, 1);
  }

  // 4) Outer East & West Cast-Iron Anvil Bollards (matching solids[6..7]!)
  for (const sx of [-15.4, 15.4]) {
    boxM(sx - 0.90, 0.0, Z - 1.10, sx + 0.90, 1.85, Z + 1.10, LY.iron);
    boxM(sx - 0.72, 1.85, Z - 0.85, sx + 0.72, 2.15, Z + 0.85, LY.ironL);
    boxM(sx - 0.42, 2.15, Z - 0.42, sx + 0.42, 2.65, Z + 0.42, LY.flame, 1);
  }

  // 5) North Rim Embedded Cracked Giant Bronze Colossus Head (x = +5.2, z = -14.0) — Permanent Phase-2 Landmark!
  {
    const hx = 5.2, hz = Z - 14.0;
    boxM(hx - 1.35, 0.0, hz - 1.15, hx + 1.35, 2.45, hz + 1.15, BZ.body);
    boxM(hx - 1.15, 0.35, hz + 1.15, hx + 1.15, 2.15, hz + 1.35, BZ.lit);  // sculpted face plane facing South!
    boxM(hx - 0.85, 1.45, hz + 1.25, hx - 0.28, 1.62, hz + 1.38, BZ.deep); // closed left eye slit
    boxM(hx + 0.28, 1.45, hz + 1.25, hx + 0.85, 1.62, hz + 1.38, BZ.deep); // closed right eye slit
    boxM(hx - 0.20, 0.95, hz + 1.30, hx + 0.20, 1.68, hz + 1.50, BZ.lit);  // Han nose bridge
    boxM(hx - 1.05, 1.72, hz + 1.28, hx + 1.05, 1.92, hz + 1.48, BZ.trim); // brow ridge
    boxM(hx - 0.90, 2.45, hz - 0.85, hx + 0.90, 3.05, hz + 0.85, BZ.dark); // Han topknot & coronet
    boxM(hx - 1.25, 2.70, hz - 0.16, hx + 1.25, 2.86, hz + 0.16, BZ.trim); // bronze hairpin
    // Glowing molten fracture crack splitting the bronze cheek!
    boxM(hx - 0.72, 0.10, hz + 1.28, hx - 0.42, 1.35, hz + 1.42, BZ.cut2, 1);
  }

  // 6) North Rim Embedded Giant Upward-Facing 5-Finger Bronze Palm (x = -5.4, z = -13.8) — Permanent Phase-2 Landmark!
  {
    const px = -5.4, pz = Z - 13.8;
    boxM(px - 1.65, 0.0, pz - 1.05, px + 1.65, 0.65, pz + 1.05, BZ.dark);
    boxM(px - 1.40, 0.65, pz - 0.85, px + 1.40, 0.78, pz + 0.85, BZ.body);
    boxM(px - 0.80, 0.62, pz - 0.35, px + 0.80, 0.70, pz + 0.35, BZ.patina);
    // 5 curled bronze fingers rising along the outer rim
    for (let f = 0; f < 4; f++) {
      const fx = px - 1.45 + f * 0.92;
      boxM(fx - 0.22, 0.50, pz - 1.75, fx + 0.22, 1.35 + (f === 1 ? 0.28 : 0), pz - 1.05, BZ.dark);
      boxM(fx - 0.18, 1.30, pz - 1.72, fx + 0.18, 1.50 + (f === 1 ? 0.28 : 0), pz - 1.40, BZ.lit);
    }
    // Cupped thumb jutting East
    boxM(px + 1.65, 0.28, pz + 0.25, px + 2.35, 1.15, pz + 0.85, BZ.dark);
  }

  // 7) Outer Low Cast-Iron Rim Curbs + Distant Foundry Outer Ring Pillars (strictly outside 19m radius -> open sightlines!)
  for (let a = 0; a < 12; a++) {
    const ang = (a / 12) * Math.PI * 2 + 0.26;
    const rx = Math.cos(ang) * 23.5;
    const rz = Math.sin(ang) * 21.5;
    // Leave wide clear north view corridor (z < -16, |x| < 12) so burning Luoyang & Task B volumetric smoke shine unobstructed!
    if (rz < -14 && Math.abs(rx) < 13) continue;
    const h = 5.5 + (a % 3) * 2.2;
    boxM(rx - 1.4, -2.0, Z + rz - 1.4, rx + 1.4, h, Z + rz + 1.4, LY.brickD);
    boxM(rx - 1.2, h, Z + rz - 1.2, rx + 1.2, h + 0.55, Z + rz + 1.2, LY.iron);
    if (a % 2 === 0) {
      boxM(rx - 0.5, h + 0.55, Z + rz - 0.5, rx + 0.5, h + 1.25, Z + rz + 0.5, LY.flame, 1);
    }
  }

  const g = finishStageVox(w, 1.55, true);
  g.name = 'mintZone4AnnularCrucible';
  return g;
}

/** Build distant burning Luoyang palace silhouettes North of the new Phase-2 Crucible (z = P2_MINT_OFFSET_Z - 58..-72) so Freeze Frame & P2 combat look straight out at burning Luoyang! */
function buildNorthDistantLuoyang(): THREE.Group {
  const C = 0.55;
  const w = new VoxWorld(C, true);
  const toC = (m: number) => Math.round(m / C);
  const Z = P2_MINT_OFFSET_Z;
  const boxM = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(
      Math.min(toC(x0), toC(x1)), Math.min(toC(y0), toC(y1)), Math.min(toC(z0), toC(z1)),
      Math.max(toC(x0), toC(x1)), Math.max(toC(y0), toC(y1)), Math.max(toC(z0), toC(z1)),
      col, glow,
    );
  };
  // Burning distant Han palace silhouettes & twin gate-towers across the molten valley
  for (const [px, pz, hw, h, fire] of [
    [-32, Z - 54, 7.5, 11.0, true],
    [-16, Z - 62, 6.0, 14.5, false],
    [  0, Z - 68, 9.5, 18.0, true],  // Burning Nanggong Palace silhouette dead North!
    [ 18, Z - 60, 6.5, 13.5, true],
    [ 34, Z - 52, 7.5, 10.5, false],
  ] as const) {
    boxM(px - hw, -9.0, pz - 4.0, px + hw, h, pz + 4.0, 0x1b161a);
    boxM(px - hw - 1.2, h, pz - 4.8, px + hw + 1.2, h + 1.6, pz + 4.8, 0x241d22);
    boxM(px - hw * 0.65, h + 1.6, pz - 3.2, px + hw * 0.65, h + 4.2, pz + 3.2, 0x181317);
    if (fire) {
      boxM(px - hw * 0.45, h - 1.5, pz + 3.6, px + hw * 0.45, h + 1.2, pz + 4.8, LY.flame, 1);
      boxM(px - hw * 0.25, h + 0.5, pz + 3.8, px + hw * 0.25, h + 2.6, pz + 4.6, LY.flameL, 1);
    }
  }
  const g = finishStageVox(w, 1.75, false);
  g.name = 'mintNorthDistantLuoyang';
  return g;
}

export function buildContinuousMintChaseWorld(): ContinuousMintWorld {
  const root = new THREE.Group();
  root.name = 'mintContinuousChaseWorld';
  root.visible = false;

  const zone1Ramp = buildZone1ColossusRamp();
  const zone2Catwalk = buildZone2Catwalk();
  const zone3Foundry = buildZone3FoundryChute();
  const zone4Crucible = buildZone4AnnularCrucible();
  const northDistantCity = buildNorthDistantLuoyang();

  const locks = CATWALK_LOCKS.map(spec => buildAnchorChainLock(spec));
  for (const lk of locks) zone2Catwalk.add(lk.root);

  const { mesh: moltenLakeMesh, mat: moltenLakeMat } = buildMoltenLake();

  const crucibleLight = new THREE.PointLight(0xff7818, 0, 32, 1.35);
  crucibleLight.position.set(0, 2.4, P2_MINT_OFFSET_Z);

  root.add(zone1Ramp, zone2Catwalk, zone3Foundry, zone4Crucible, northDistantCity, moltenLakeMesh, crucibleLight);

  return {
    root,
    zone1Ramp,
    zone2Catwalk,
    zone3Foundry,
    zone4Crucible,
    northDistantCity,
    locks,
    moltenLakeMat,
    moltenLakeMesh,
    crucibleLight,
    dispose() {
      root.traverse(o => {
        if (o instanceof THREE.Mesh) {
          o.geometry?.dispose();
          const m = o.material;
          if (Array.isArray(m)) m.forEach(x => x.dispose());
          else m?.dispose();
        }
      });
      root.parent?.remove(root);
    },
  };
}
