// White Gate Tower (白门楼) Multi-Stage Linear Chase Environments (Stage 2: Flooded Xiapi Market Street, Stage 3: Frozen Si River Gorge).
// Pure voxel-block architecture (VoxWorld greedy-meshed -> 2 DCs per stage) strictly matching Xiapi XP palette,
// with zero slanted non-voxel planes and deterministic disposal / 3-tier parity.
import * as THREE from 'three';
import { VoxWorld } from '../look/voxkit';
import { XP } from '../asm/xiapi/xp_kit';
import { BAIMEN_WATER_LOOK } from './elementFx';

export interface ChaseStageBundle {
  group: THREE.Group;
  dispose: () => void;
}

function finishStageVox(w: VoxWorld, name: string, glowStrength = 1.45, castShadow = false): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  for (const m of w.build({ glow: glowStrength })) {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

function disposeGroupMeshes(root: THREE.Group) {
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    if (m.material) {
      if (Array.isArray(m.material)) m.material.forEach(mat => mat.dispose());
      else m.material.dispose();
    }
  });
}

// ==================================================================
// STAGE 2: 下邳淹城 · 崩塌长街 (76m Straight Flooded Ancient Han Market Avenue)
// ==================================================================
// Hero runs straight North from z = +29.5 -> -28.5 inside |x| <= 1.45m;
// Clear roadway width: 10.4m (x in [-5.2, +5.2]), guaranteeing >= 2.9m camera clearance from all shopfronts!
export function buildXiapiStreetStage(): ChaseStageBundle {
  const group = new THREE.Group();
  group.name = 'baimenStage2Street';
  group.visible = false;

  const C = 0.28; // 28cm architectural macro-voxels -> greedy-meshes 76m street in ~10ms, ~2 DCs!
  const w = new VoxWorld(C, true);
  const bx = (
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    col: number, glow = 0,
  ) => {
    const ax = Math.round(Math.min(x0, x1) / C);
    const bx1 = Math.round(Math.max(x0, x1) / C);
    const ay = Math.round(Math.min(y0, y1) / C);
    const by1 = Math.round(Math.max(y0, y1) / C);
    const az = Math.round(Math.min(z0, z1) / C);
    const bz1 = Math.round(Math.max(z0, z1) / C);
    w.box(ax, ay, az, bx1, by1, bz1, col, glow);
  };

  // 1) Wet slate cobblestone avenue (z = +36 -> -25.8, abrupt broken waterfront cliff edge at z = -25.8!)
  bx(-5.6, -0.56, -25.8,  5.6, -0.28, 36.4, XP.slabW);
  bx(-4.6, -0.28, -25.8,  4.6, -0.28, 36.4, XP.slab);
  // Subtle wet drainage curbs, flush dark flooded puddle bands & transverse stone paving ribs every 4.2m (ZERO z-fighting!)
  bx(-5.3, -0.28, -25.8, -4.7,  0.00, 36.4, XP.kerb);
  bx( 4.7, -0.28, -25.8,  5.3,  0.00, 36.4, XP.kerb);
  for (let z = 34; z >= -24; z -= 4.2) {
    bx(-4.6, -0.28, z - 0.14, 4.6, -0.28, z + 0.14, XP.joint);
    const px = ((Math.abs(Math.round(z)) % 3) - 1) * 1.6;
    bx(px - 1.5, -0.28, z - 1.7, px + 1.5, -0.28, z - 0.4, XP.water);
  }
  // Shattered timber quay pilings & cracked stone edge at z = -25.8..-27.6 dropping into the Si River abyss
  bx(-5.4, -2.50, -26.2, 5.4, -0.56, -25.4, XP.stoneDD);
  for (const px of [-4.4, -2.2, 0.2, 2.5, 4.4]) {
    bx(px - 0.25, -2.8, -26.8, px + 0.25, -0.15, -26.1, XP.woodD);
  }
  bx(-2.8, -0.28, -26.7, -1.0, -0.04, -25.8, XP.plank);
  bx( 0.8, -0.28, -26.9,  2.8, -0.04, -25.8, XP.plankD);

  // 2) Breached South City Wall & Gate Archway behind entry (z = +34..+39)
  bx(-12.0, -0.3, 35.0, -4.8, 9.8, 38.6, XP.brickD);
  bx(  4.8, -0.3, 35.0, 12.0, 9.8, 38.6, XP.brickD);
  bx(-12.0,  6.4, 35.0, 12.0, 10.6, 38.6, XP.brick);
  bx(-12.0, 10.6, 35.0, 12.0, 11.1, 38.6, XP.snow);

  // 3) Flanking 2-Storey Ancient Han Market Street Houses (8 varied bays per side, z = +33 -> -25)
  const bayStarts = [26.0, 18.6, 11.2, 3.8, -3.6, -11.0, -18.4, -25.2];
  const bayHeightsL = [7.6, 9.5, 8.2, 10.4, 7.8, 9.6, 8.4, 9.2];
  const bayHeightsR = [8.6, 7.8, 10.0, 8.4, 9.6, 8.0, 9.8, 8.2];

  for (let i = 0; i < bayStarts.length; i++) {
    const z1 = bayStarts[i] + 6.9;
    const z0 = bayStarts[i] + 0.2;
    const zMid = (z0 + z1) * 0.5;
    for (const side of [-1, 1] as const) {
      const topH = side < 0 ? bayHeightsL[i] : bayHeightsR[i];
      const wxInner = side * 5.45;
      const wxOuter = side * 9.8;
      const xA = Math.min(wxInner, wxOuter);
      const xB = Math.max(wxInner, wxOuter);
      const faceX = side < 0 ? -5.45 : 5.45;
      const stepIn = -side; // points toward street center

      // Ground-floor dark flood-stained stone base & recessed timber shopfront (hollow front facade shell!)
      bx(faceX, -0.3, z0, faceX + side * 0.85, 1.35, z1, XP.dampD);
      bx(faceX, 1.35, z0, faceX + side * 0.85, 1.62, z1, XP.line);
      bx(faceX + side * 0.45, 1.62, z0 + 0.4, faceX + side * 1.10, 3.65, z1 - 0.4, XP.woodD);
      // Warm interior shop window glow slits (subtle amber depth)
      if ((i + (side > 0 ? 1 : 0)) % 2 === 0) {
        bx(faceX + side * 0.35, 1.95, zMid - 1.2, faceX + side * 0.55, 3.05, zMid + 1.2, 0xe88a34, 1);
      }

      // Ground-floor arcade timber columns along street curb (|x| = 5.3)
      for (const cz of [z0 + 0.35, zMid, z1 - 0.35]) {
        bx(faceX + stepIn * 0.14, 0.0, cz - 0.22, faceX + side * 0.32, 3.85, cz + 0.22, XP.woodD);
      }
      // Low stacked barrels/crates strictly hugging the curb (|x| = 4.65..5.25, clear of street center!)
      if (i % 2 === 1) {
        bx(faceX + stepIn * 0.72, 0.0, zMid - 0.85, faceX + stepIn * 0.12, 0.92, zMid + 0.65, XP.plankD);
      }

      // Second-floor cantilevered timber balcony deck & railing (y = 3.7..4.6, high above chase cam!)
      bx(faceX + stepIn * 0.65, 3.65, z0, faceX + side * 0.85, 4.02, z1, XP.wood);
      bx(faceX + stepIn * 0.65, 4.02, z0, faceX + stepIn * 0.38, 4.68, z1, XP.woodD);
      // Crisp white-plaster upper story wall (y = 4.0..topH - 1.4) with dark timber corner framing
      const wallTop = topH - 1.5;
      bx(faceX, 4.0, z0, faceX + side * 0.9, wallTop, z1, XP.plaster);
      bx(faceX + stepIn * 0.08, 4.0, z0, faceX + side * 0.4, wallTop, z0 + 0.36, XP.woodD);
      bx(faceX + stepIn * 0.08, 4.0, z1 - 0.36, faceX + side * 0.4, wallTop, z1, XP.woodD);
      // Warm glowing upper story lattice window
      if (wallTop > 5.8) {
        bx(faceX + stepIn * 0.05, 4.85, zMid - 1.05, faceX + side * 0.25, 6.05, zMid + 1.05, 0xffa846, 1);
        bx(faceX + stepIn * 0.12, 5.38, zMid - 1.05, faceX + stepIn * 0.02, 5.56, zMid + 1.05, XP.woodD);
      }

      // Stepped black-tile Han roof jutting slightly over the street with snow-capped ridge (strictly axis-aligned slabs!)
      const eaveX = faceX + stepIn * 0.95;
      const roofX0 = Math.min(eaveX, wxOuter);
      const roofX1 = Math.max(eaveX, wxOuter);
      bx(roofX0, wallTop, z0 - 0.2, roofX1, wallTop + 0.56, z1 + 0.2, XP.tileD);
      bx(Math.min(faceX + stepIn * 0.35, wxOuter - side * 0.4), wallTop + 0.56, z0, Math.max(faceX + stepIn * 0.35, wxOuter - side * 0.4), wallTop + 1.12, z1, XP.tile);
      bx(xA + 0.4, wallTop + 1.12, z0 + 0.2, xB - 0.4, wallTop + 1.56, z1 - 0.2, XP.tileL);
      // Pale winter snow crown along roof ridge
      bx(xA + 0.6, wallTop + 1.56, z0 + 0.2, xB - 0.6, wallTop + 1.84, z1 - 0.2, XP.snow);

      // Stepped Horse-Head Firewall Gable (马头墙) between every second bay for unmistakable Chinese city skyline!
      if (i % 2 === 0) {
        bx(xA, wallTop - 0.4, z0 - 0.25, xB, wallTop + 2.45, z0 + 0.25, XP.plasterD);
        bx(xA, wallTop + 2.45, z0 - 0.30, xB, wallTop + 2.75, z0 + 0.30, XP.tileD);
      }

      // Glowing Crimson-Gold Hanging Street Lantern + Wind-Whipped Scarlet Shop Banner (high speed-parallax markers!)
      const lX = faceX + stepIn * 0.95;
      bx(Math.min(faceX, lX), 4.85, zMid - 0.14, Math.max(faceX, lX), 5.05, zMid + 0.14, XP.woodD);
      // Warm crimson-amber glowing lantern (y = 3.95..4.75, clearly visible in upper frame thirds, never clips camera!)
      bx(lX - 0.28, 4.02, zMid - 0.28, lX + 0.28, 4.68, zMid + 0.28, 0xff5422, 1);
      bx(lX - 0.16, 4.18, zMid - 0.16, lX + 0.16, 4.52, zMid + 0.16, 0xffc454, 1);
      bx(lX - 0.30, 4.68, zMid - 0.30, lX + 0.30, 4.84, zMid + 0.30, XP.iron);
      // Tall crimson shop banner fluttering beside the lantern
      if (i % 2 === 0) {
        const bZ = zMid + 2.1;
        bx(Math.min(faceX, lX - stepIn * 0.1), 6.20, bZ - 0.12, Math.max(faceX, lX - stepIn * 0.1), 6.38, bZ + 0.12, XP.woodD);
        bx(lX - 0.12, 4.45, bZ - 0.42, lX + 0.12, 6.20, bZ + 0.42, 0xa81e1c);
        bx(lX - 0.14, 4.95, bZ - 0.24, lX + 0.14, 5.65, bZ + 0.24, 0xd8a84e);
      }
    }
  }

  // 4) High overhead timber street arch-braces & hanging red lanterns framing canyon depth (y >= 6.8m -> zero cam clip!)
  for (const bz of [14.5, -0.5, -14.5]) {
    bx(-5.6, 6.85, bz - 0.35, 5.6, 7.45, bz + 0.35, XP.woodD);
    bx(-5.8, 7.45, bz - 0.55, 5.8, 7.85, bz + 0.55, XP.tileD);
    for (const lx of [-2.4, 0.0, 2.4]) {
      bx(lx - 0.28, 5.95, bz - 0.28, lx + 0.28, 6.65, bz + 0.28, 0xff5a24, 1);
      bx(lx - 0.14, 6.12, bz - 0.14, lx + 0.14, 6.48, bz + 0.14, 0xffd068, 1);
    }
  }

  // 5) Distant Waterfront Quay Stone Gate Pylons & Blazing Harbor Braziers at z = -26.2 (clear exit goal!)
  for (const side of [-1, 1] as const) {
    const px = side * 5.6;
    bx(px - 1.1, -2.5, -27.2, px + 1.1, 7.2, -24.8, XP.stoneD);
    bx(px - 1.3,  7.2, -27.4, px + 1.3, 7.8, -24.6, XP.tileD);
    bx(px - 0.65, 7.8, -26.6, px + 0.65, 8.9, -25.4, XP.ember, 1);
    bx(px - 0.38, 8.2, -26.3, px + 0.38, 9.4, -25.7, XP.flameL, 1);
  }

  // 6) Far River Mist Horizon Bluffs visible beyond the shattered quay (z = -56..-62)
  bx(-38, -2.5, -60, -10, 12.0, -54, 0x253240);
  bx(-38, 12.0, -60, -10, 13.0, -54, 0x7c90a0);
  bx(  8, -2.5, -62,  38, 14.5, -55, 0x222f3d);
  bx(  8, 14.5, -62,  38, 15.5, -55, 0x8094a4);

  const voxGrp = finishStageVox(w, 'baimenStreetVox', 1.45, false);
  group.add(voxGrp);

  // Dark river chasm water plane visible straight ahead below the shattered waterfront quay (1 DC)
  const abyssGeo = new THREE.PlaneGeometry(140, 80);
  abyssGeo.rotateX(-Math.PI / 2);
  const abyssMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color().setRGB(...BAIMEN_WATER_LOOK.deepColor),
    fog: true,
  });
  const abyssMesh = new THREE.Mesh(abyssGeo, abyssMat);
  abyssMesh.position.set(0, -2.4, -64);
  abyssMesh.frustumCulled = false;
  abyssMesh.userData.noBatch = true;
  group.add(abyssMesh);

  return {
    group,
    dispose: () => {
      disposeGroupMeshes(group);
      group.parent?.remove(group);
    },
  };
}

// ==================================================================
// STAGE 3: 泗水冰河 · 断桥浮船激流 (76m Wide-Open Frozen River Gorge & Shattered Viaduct)
// ==================================================================
// Hero sprints straight North from z = +29 -> -28 across:
//   - Broken Quay Launch Deck (z = +32..+25.5)
//   - Roaring Rapids Chasm with pitching barge + Giant Glowing Ice Floe (z = +25.5..+11.2)
//   - Main Han Stone Arch Bridge Deck (z = +11.2..-11.4, clear width 7.8m — ★ QTE 3 Boss Ambush!)
//   - Final Shattered River Span with 2 pitching war-barges racing toward White Gate Tower Water-Gate (z = -46)!
export function buildSiRiverGorgeStage(): ChaseStageBundle {
  const group = new THREE.Group();
  group.name = 'baimenStage3River';
  group.visible = false;

  const C = 0.36; // 36cm river-gorge macro-voxels -> greedy-meshes vast gorge + viaduct + White Gate Tower silhouette in 2 DCs!
  const w = new VoxWorld(C, true);
  const bx = (
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    col: number, glow = 0,
  ) => {
    const ax = Math.round(Math.min(x0, x1) / C);
    const bx1 = Math.round(Math.max(x0, x1) / C);
    const ay = Math.round(Math.min(y0, y1) / C);
    const by1 = Math.round(Math.max(y0, y1) / C);
    const az = Math.round(Math.min(z0, z1) / C);
    const bz1 = Math.round(Math.max(z0, z1) / C);
    w.box(ax, ay, az, bx1, by1, bz1, col, glow);
  };

  // 1) Collapsed City Quay Wall behind Stage 3 entry (z = +31..+36) — waterfall plunges down its north face!
  bx(-22.0, -1.5, 31.8, 22.0, 3.6, 36.4, XP.stoneD);
  bx(-22.0,  3.6, 31.8, -5.0, 5.2, 36.4, XP.brickD);
  bx(  5.0,  3.6, 31.8, 22.0, 5.2, 36.4, XP.brickD);
  bx(-22.0,  5.2, 31.8, 22.0, 5.6, 36.4, XP.snow);
  // Broken launch pier apron under hero entry (z = +25.4..+31.8, top at y = 0.0)
  bx(-4.2, -1.6, 25.6, 4.2, -0.36, 31.8, XP.stone);
  bx(-3.8, -0.36, 25.8, 3.8, -0.04, 31.8, XP.slab);
  bx(-4.4,  0.00, 26.2, -3.7, 0.95, 31.4, XP.stoneL);
  bx( 3.7,  0.00, 26.2,  4.4, 0.95, 31.4, XP.stoneL);

  // 2) Main Tilted Han Stone Arch Bridge Deck (z = +11.2 -> -11.4, clear 7.8m roadway, top y = 0.0!)
  // Supported by massive stone piers flanking |x| = 4.6..6.8 (ZERO camera obstruction!)
  bx(-4.0, -0.72, -11.4, 4.0, -0.36, 11.2, XP.stoneD);
  bx(-3.6, -0.36, -11.4, 3.6, -0.04, 11.2, XP.slab);
  // Transverse weathered stone paving joints every 3.6m
  for (let z = 9.0; z >= -10.5; z -= 3.6) {
    bx(-3.6, -0.36, z - 0.18, 3.6, -0.04, z + 0.18, XP.joint);
  }
  // Broken stone bridge parapets with flood-torn gaps + glowing amber bridge lantern posts!
  const parapetSegs: Array<[number, number]> = [[10.8, 6.4], [3.2, -2.4], [-5.2, -10.8]];
  for (const [zA, zB] of parapetSegs) {
    bx(-4.35, 0.0, zB, -3.65, 0.88, zA, XP.stone);
    bx(-4.35, 0.88, zB, -3.65, 1.08, zA, XP.frost);
    bx( 3.65, 0.0, zB,  4.35, 0.88, zA, XP.stone);
    bx( 3.65, 0.88, zB,  4.35, 1.08, zA, XP.frost);
  }
  // Glowing amber stone bridge lanterns at z = +9.8, 0.0, -9.8 (both flanks, |x| = 4.15m)
  for (const lz of [9.8, 0.0, -9.8]) {
    for (const side of [-1, 1] as const) {
      const lx = side * 4.25;
      bx(lx - 0.36, 0.0, lz - 0.36, lx + 0.36, 2.25, lz + 0.36, XP.stoneL);
      bx(lx - 0.32, 2.25, lz - 0.32, lx + 0.32, 2.95, lz + 0.32, 0xff9434, 1);
      bx(lx - 0.45, 2.95, lz - 0.45, lx + 0.45, 3.35, lz + 0.45, XP.tileD);
    }
  }
  // Giant masonry viaduct piers + broken arch stubs along the river (|x| = 4.6..6.8m -> wide open center channel!)
  for (const pz of [24.5, 11.4, 0.0, -11.4, -22.8]) {
    for (const side of [-1, 1] as const) {
      const px = side * 5.6;
      bx(px - 1.15, -2.2, pz - 1.5, px + 1.15, 0.35, pz + 1.5, XP.stoneDD);
      bx(px - 1.00,  0.35, pz - 1.3, px + 1.00, 3.85, pz + 1.3, XP.stone);
      bx(px - 1.20,  3.85, pz - 1.45, px + 1.20, 4.35, pz + 1.45, XP.stoneL);
      bx(px - 1.10,  4.35, pz - 1.35, px + 1.10, 4.65, pz + 1.35, XP.snow);
    }
    // Underwater stone bridge arch piers visible beneath the main bridge deck
    if (pz <= 11.4 && pz >= -11.4) {
      bx(-4.6, -2.2, pz - 1.1, 4.6, -0.72, pz + 1.1, XP.stoneDD);
    }
  }

  // 3) Dramatic Flanking Snow-Capped River Cliffs & Blazing Han Watchtower Signal Beacons (|x| = 15..34m!)
  const cliffBlocks: Array<[number, number, number, number, number]> = [
    [-28, -16,  18,  34, 10.5],
    [-31, -18,  -4,  18, 13.8],
    [-29, -16, -26,  -4, 11.4],
    [-32, -17, -46, -26, 15.2],
    [ 16,  29,  16,  34, 11.2],
    [ 18,  32,  -6,  16, 14.4],
    [ 16,  30, -28,  -6, 12.0],
    [ 17,  33, -48, -28, 15.8],
  ];
  for (const [x0, x1, z0, z1, h] of cliffBlocks) {
    // Stepped vertical cliff face (hollow river-facing shell for fast meshing!)
    const riverFaceX = x0 < 0 ? x1 : x0;
    const stepOut = x0 < 0 ? -1 : 1;
    bx(riverFaceX, -2.2, z0, riverFaceX + stepOut * 3.5, h * 0.55, z1, XP.stoneDD);
    bx(riverFaceX + stepOut * 1.4, h * 0.55, z0 + 1.0, riverFaceX + stepOut * 6.5, h, z1 - 1.0, XP.stoneD);
    bx(riverFaceX + stepOut * 1.4, h, z0 + 1.0, riverFaceX + stepOut * 6.5, h + 0.72, z1 - 1.0, XP.snow);
    bx(riverFaceX, h * 0.55, z0, riverFaceX + stepOut * 1.6, h * 0.55 + 0.55, z1, XP.frost);
  }
  // 4 Blazing Signal-Fire Watchtowers (烽火墩台) glowing orange against the icy night gorge!
  const beacons: Array<[number, number, number]> = [
    [-17.2, 6.2,  14.0],
    [ 18.2, 7.6,   2.0],
    [-17.6, 6.8, -15.0],
    [ 17.4, 8.2, -26.0],
  ];
  for (const [bx0, by0, bz0] of beacons) {
    bx(bx0 - 1.8, by0 - 3.0, bz0 - 1.8, bx0 + 1.8, by0 + 4.2, bz0 + 1.8, XP.brickD);
    bx(bx0 - 2.1, by0 + 4.2, bz0 - 2.1, bx0 + 2.1, by0 + 4.8, bz0 + 2.1, XP.stoneL);
    bx(bx0 - 1.1, by0 + 4.8, bz0 - 1.1, bx0 + 1.1, by0 + 6.4, bz0 + 1.1, XP.ember, 1);
    bx(bx0 - 0.65, by0 + 5.4, bz0 - 0.65, bx0 + 0.65, by0 + 7.4, bz0 + 0.65, XP.flameL, 1);
  }

  // 4) Monumental White Gate Tower Outer Fortress & Breached Water-Gate Dead Ahead (z = -41..-48m)!
  // Grows larger every frame as Liu Bai races across the final river war-barges toward Stage 4!
  bx(-24.0, -2.2, -46.5, -5.2, 10.4, -41.5, XP.brickD);
  bx(  5.2, -2.2, -46.5, 24.0, 10.4, -41.5, XP.brickD);
  // Massive open breached Water-Gate archway straight ahead (x = -5.2..+5.2, y = 0..6.8 open!)
  bx(-5.6, 6.8, -46.5, 5.6, 10.8, -41.5, XP.brick);
  bx(-24.0, 10.4, -46.8, 24.0, 11.1, -41.2, XP.stoneL);
  // Crenellations along fortress curtain wall
  for (let mx = -22; mx <= 22; mx += 3.2) {
    if (Math.abs(mx) < 7.5) continue;
    bx(mx - 0.8, 11.1, -42.2, mx + 0.8, 12.2, -41.2, XP.brick);
  }
  // 3-Storey White Gate Tower rising proudly above the Water-Gate (y = 11.0..23.5m!) with warm upper window slits
  bx(-7.6, 11.0, -47.2, 7.6, 15.2, -42.0, XP.plasterL);
  for (const wx of [-4.5, 0.0, 4.5]) bx(wx - 0.9, 12.2, -42.0, wx + 0.9, 13.8, -41.7, 0xffa844, 1);
  bx(-8.8, 15.2, -47.8, 8.8, 16.0, -41.4, XP.tileD);
  bx(-8.6, 16.0, -47.6, 8.6, 16.36, -41.6, XP.snow);
  bx(-6.0, 16.3, -46.6, 6.0, 19.6, -42.6, XP.plasterL);
  for (const wx of [-2.8, 2.8]) bx(wx - 0.8, 17.2, -42.6, wx + 0.8, 18.6, -42.3, 0xffb24c, 1);
  bx(-7.2, 19.6, -47.2, 7.2, 20.4, -42.0, XP.tileD);
  bx(-7.0, 20.4, -47.0, 7.0, 20.76, -42.2, XP.snow);
  bx(-4.2, 20.7, -46.0, 4.2, 23.0, -43.2, XP.plasterL);
  bx(-1.2, 21.4, -43.2, 1.2, 22.3, -42.9, 0xffbc58, 1);
  bx(-5.4, 23.0, -46.6, 5.4, 23.8, -42.6, XP.tileD);
  bx(-5.0, 23.8, -46.2, 5.0, 24.2, -43.0, XP.snow);
  // Flanking fortress watch-braziers lighting the Water-Gate breach
  for (const side of [-1, 1] as const) {
    bx(side * 6.8 - 0.7, 11.2, -42.2, side * 6.8 + 0.7, 12.8, -41.0, XP.ember, 1);
    bx(side * 6.8 - 0.4, 12.0, -42.0, side * 6.8 + 0.4, 13.6, -41.2, XP.flameL, 1);
  }

  const voxGrp = finishStageVox(w, 'baimenRiverVox', 1.45, false);
  group.add(voxGrp);

  // Vast deep-teal far-river sea plane (160m x 160m at y = -0.56m) seamlessly extending beneath FloodWaveSheet! (1 DC)
  const seaGeo = new THREE.PlaneGeometry(160, 160);
  seaGeo.rotateX(-Math.PI / 2);
  const seaMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color().setRGB(...BAIMEN_WATER_LOOK.deepColor),
    fog: true,
  });
  const seaMesh = new THREE.Mesh(seaGeo, seaMat);
  seaMesh.position.set(0, -0.58, -10);
  seaMesh.frustumCulled = false;
  seaMesh.userData.noBatch = true;
  group.add(seaMesh);

  return {
    group,
    dispose: () => {
      disposeGroupMeshes(group);
      group.parent?.remove(group);
    },
  };
}
