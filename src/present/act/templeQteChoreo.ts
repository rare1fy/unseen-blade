// Temple Ascent 4-Beat QTE Choreography ("破庙高光桥段四拍：屋面滑落 / 断梁横扫 / 劈雷成人 / 藏锋破势一闪")
// Purely voxel / pixel visual hazards, telegraphs, scaled-up hero acting poses, voxel afterimages & climax FX.
// Keeps templeSetpiece.ts clean and modular; zero boss stat/AI/grid mutations.
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { PLAY } from '../scenes/props';
import type { BattleActor } from '../bestiary/battle';
import { Tele } from './tele';
import { slashArc } from './slashArc';
import { VoxelBoxBatch, LightningRibbonBatch, buildJaggedBoltSegs, type LightningSystem } from './elementFx';
import type { VolumetricCloudSystem } from '../look/volumetricClouds';
import { registerPostDofLayer, unregisterPostDofLayer } from '../look/cineLens';
import { fxChips, fxFlare, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { fxAfterimage, fxGather } from '../fx/skillFx';
import { dustBlocks } from '../kyoto/ninja_fx';
import { cue } from '../../audio/cues';
import { audio } from '../../audio/audio';
import { shake } from '../engine/clock';
import { TUNE } from './tune';
import {
  CineActorController,
  applyBreathOverlay,
  createZeroPose,
  sampleCineTrack,
  type CineTrack,
} from './cineActing';

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

function finishVox(w: VoxWorld, glowStrength = 1.3): THREE.Group {
  const g = new THREE.Group();
  for (const m of w.build({ glow: glowStrength })) {
    m.castShadow = false;
    m.receiveShadow = true;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

interface RoofChunkRig {
  mesh: THREE.Group;
  /** Local offset inside the assembled roof section before breaking apart */
  homeOff: THREE.Vector3;
  /** Cracked spread vector during late approach (u -> 1) */
  crackOff: THREE.Vector3;
  /** Staggered release delay (seconds) after shatterRoofAt so chunks fall in sequence! */
  delay: number;
  released: boolean;
  impacted: boolean;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
}

/** Build one large, unmistakably recognizable Han temple roof chunk (sloped slate tiles + raised tile ridges + dark timber rafters underneath + broken ridge/eave!). */
function buildRoofChunk(idx: number): THREE.Group {
  const w = new VoxWorld(0.14, true);
  // Vary chunk dimensions & silhouettes so the 5 pieces look like one roof fracturing into real architectural chunks
  const hw = idx === 2 ? 7 : (idx % 2 === 0 ? 6 : 5);
  const hd = idx === 2 ? 7 : 6;
  // Dark timber rafters & purlins visible underneath the tiles
  w.box(-hw + 1, -1, -hd + 1, hw - 1, 0, hd - 1, 0x4b3121);
  for (let rx = -hw + 2; rx <= hw - 2; rx += 4) {
    w.box(rx, -2, -hd, rx + 1, 0, hd, 0x6b4832);
  }
  // Cross purlin timber tie
  w.box(-hw, -1, -1, hw, 0, 1, 0x3a2418);
  // Sloped Han slate blue-grey roof tile deck
  w.box(-hw, 1, -hd, hw, 2, hd, 0x3d4759);
  w.box(-hw + 1, 2, -hd, hw - 1, 3, hd - 2, 0x4c586d);
  // Crisp raised cylindrical tile ridges running front-to-back (unmistakably roof tiles!)
  for (let tx = -hw + 1; tx <= hw - 1; tx += 3) {
    w.box(tx, 3, -hd, tx, 4, hd, 0x70809b);
  }
  // Center ridge beam on the middle chunk & jagged terracotta/vermilion eave fascia on front edge
  if (idx === 2) {
    w.box(-hw, 4, -2, hw, 6, 2, 0x313949);
    w.box(-hw, 6, -1, hw, 7, 1, 0x8a9ab4);
  } else if (idx === 0 || idx === 4) {
    // Broken eave corner fascia with weathered vermilion trim
    w.box(-hw, 0, hd - 1, hw, 1, hd, 0x7d261d);
  }
  // Subtle firelight catch on one broken edge (shaded wood/ember, never neon flat blocks)
  w.box(hw - 1, 1, hd - 2, hw, 2, hd, 0x9c4824);
  const g = finishVox(w, 1.08);
  g.name = `qteRoofChunk_${idx}`;
  g.visible = false;
  return g;
}

/** Build the 5-chunk fractured Han temple roof assembly that slides in behind Hero, cracks apart, tumbles with staggered rotation & gravity, and shatters into small bricks + soft dust on impact! */
function buildQteRoofChunks(): RoofChunkRig[] {
  const specs: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [
    // [homeX, homeY, homeZ, crackX, crackY, crackZ, delay]
    [-2.15,  0.15,  0.35, -0.42,  0.10,  0.22, 0.00],
    [-1.05,  0.38, -0.55, -0.20,  0.18, -0.15, 0.04],
    [ 0.05,  0.55,  0.10,  0.04,  0.24,  0.08, 0.02],
    [ 1.15,  0.32, -0.45,  0.24,  0.14, -0.18, 0.07],
    [ 2.15,  0.10,  0.40,  0.44,  0.06,  0.24, 0.11],
  ];
  return specs.map(([hx, hy, hz, cx, cy, cz, delay], i) => ({
    mesh: buildRoofChunk(i),
    homeOff: V3(hx, hy, hz),
    crackOff: V3(cx, cy, cz),
    delay,
    released: false,
    impacted: false,
    vel: V3(),
    rotVel: V3(),
  }));
}

/** Beat 2 Hazard: Heavy dark charred Han temple tie-beam (~6.8m long, ~0.72m tall, floor-hugging) sweeping East -> West with vermilion lacquer ends, riveted iron clamping hoops & crisp light-catching upper/west bevels. */
function buildQteSweepBeam(): THREE.Group {
  const w = new VoxWorld(0.14, true);
  // Heavy dark rough-hewn timber beam running along Z (sweeps East +X -> West -X hugging the flagstones)
  // Cross-section: X -2..+3 (~0.70m wide), Y -2..+2 (~0.70m tall), Z -24..+24 (~6.8m long)
  w.box(-2, -2, -23, 3, 1, 23, 0x3b261b);      // deep dark weathered timber core
  w.box(-2,  2, -23, 3, 2, 23, 0x6c4c36);      // weathered upper grain face (catches overhead lightning!)
  w.box(-2, -2, -23, 3, -2, 23, 0x22150e);     // dark shadowed underside
  // Carved timber grain recesses along the visible West/East faces so it reads unmistakably as heavy wood
  w.box(-2,  0, -18, -2, 0, 18, 0x241710);
  w.box( 3,  0, -18,  3, 0, 18, 0x261810);
  // Crisp cold-silvered top-west oncoming bevel catching the East lightning flash (shaded wood, NOT neon!)
  w.box(-2,  2, -22, -1, 2, 22, 0x947e6c);
  w.box(-2,  1, -21, -2, 1, 21, 0x7a5c48);
  // Vermilion lacquer temple collar sleeves on BOTH ends (clearly collapsed from the main hall!)
  for (const [z0, z1] of [[-23, -16], [16, 23]] as const) {
    w.box(-2, -2, z0, 3, 2, z1, 0x8a281e);
    w.box(-2,  2, z0, 3, 2, z1, 0xb43c2e);
    w.box(-2, -2, z0, 3, -2, z1, 0x521510);
  }
  // Jagged splintered broken timber beam ends protruding past the lacquer sleeves (N & S caps)
  w.box(-1, -1,  23, 2, 1,  26, 0x5c3e2a);
  w.box(-1,  0,  26, 1, 1,  28, 0x7c583e);
  w.box(-1, -1, -26, 2, 1, -23, 0x5c3e2a);
  w.box(-1,  0, -28, 1, 1, -26, 0x7c583e);
  // Tiny restrained ember cracks ONLY at the splintered broken end (never a glowing bar!)
  w.box(-1,  0, -28, 0, 0, -27, 0xd85a1c, 1);
  w.box( 0,  0,  27, 1, 0,  28, 0xc84818, 1);
  // Heavy forged dark-iron clamping hoops with bright steel rivets on BOTH ends & mid-joints
  for (const bz of [-21, -15, -5, 5, 15, 21]) {
    w.box(-3, -2, bz - 1, 4, 2, bz + 1, 0x2c3644);
    w.box(-3,  2, bz - 1, 4, 2, bz + 1, 0x58687c);
    // Forged steel rivet studs catching lightning along the oncoming West face
    w.box(-3,  1, bz, -3,  1, bz, 0xa8bcd4);
    w.box(-3, -1, bz, -3, -1, bz, 0x8ea4be);
    w.box( 4,  1, bz,  4,  1, bz, 0x8ea4be);
  }
  // Broken temple dougong mortise-and-tenon bracket stubs at BOTH ends (clear of hero's center vault path!)
  for (const [z0, z1] of [[-19, -15], [15, 19]] as const) {
    w.box(-3, 2, z0, 3, 4, z1, 0x7c241c);
    w.box(-2, 4, z0, 2, 5, z1, 0x3b4756);
  }

  const g = finishVox(w, 1.08);
  g.name = 'qteSweepBeam';
  g.visible = false;
  return g;
}

interface DebrisChunk {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  hx: number; hy: number; hz: number;
  age: number; life: number;
  col: number; topCol: number;
  emissive?: boolean;
}

export type HeroQteAction =
  | { kind: 'none' }
  | { kind: 'dash'; age: number; dur: number; from: THREE.Vector3; to: THREE.Vector3; yaw: number; nextGhostT: number; brakeKicked: boolean }
  | { kind: 'jump'; age: number; dur: number; base: THREE.Vector3; peakH: number; landed: boolean }
  | { kind: 'cleave'; age: number; dur: number; at: THREE.Vector3; prevRoot: THREE.Vector3 | null; prevTip: THREE.Vector3 | null; arcFired: boolean }
  | { kind: 'charge'; age: number; charge: number; ready: boolean; at: THREE.Vector3 }
  | { kind: 'iai'; age: number; dur: number; from: THREE.Vector3; to: THREE.Vector3; nextGhostT: number; brakeKicked: boolean }
  | { kind: 'hurt'; age: number; dur: number; from: THREE.Vector3; to: THREE.Vector3 };

/** Beat 1 (Dash) 5-stage track (u = 0..1 over 0.34s):
 *  rear-foot anticipation coil -> explosive push-off dive -> mid-dash alternating stride ->
 *  front-foot hard brake with forward torso momentum overshoot -> elastic recovery into poised half-crouch. */
const HERO_DASH_TRACK: CineTrack = {
  stagger: {
    root: 0,
    legs: 0,
    torso: 0.042,
    head: -0.032,
    armL: 0.062,
    armR: 0.068,
    foreL: 0.092,
    foreR: 0.108,
  },
  keys: [
    {
      t: 0.00,
      tension: 0.35,
      pose: {
        ground: { hipDrop: 0.28, hipZ: -0.10, footLZ: 0.14, footRZ: -0.28, toeR: 0.12, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0, -0.24, 0],
          spine: [0.38, -0.18, 0],
          chest: [0.14, -0.14, 0],
          neck: [-0.18, 0.14, 0],
          head: [-0.22, 0.18, 0],
          armL: [-0.42, -0.20, 0.24],
          foreL: [-0.92, 0, 0],
          armR: [0.58, 0.14, -0.34],
          foreR: [-0.52, 0, 0],
        },
        bladeAim: [-0.30, -2.05, 0.04],
      },
    },
    {
      t: 0.16,
      tension: 0.25,
      pose: {
        bodyPos: [0, 0.05, 0],
        bodyRot: [0.12, 0, -0.04],
        hipOff: [0, -0.22, 0.06],
        rot: {
          hips: [0, -0.22, 0],
          spine: [0.80, 0.12, 0],
          chest: [0.22, -0.26, 0],
          neck: [-0.36, 0.10, 0],
          head: [-0.36, 0.08, 0],
          legL: [-1.14, 0, 0.12],
          shinL: [1.32, 0, 0],
          footL: [-0.10, 0, 0],
          legR: [0.76, 0, -0.10],
          shinR: [0.18, 0, 0],
          footR: [0.46, 0, 0],
          armL: [-0.94, -0.24, 0.24],
          foreL: [-0.38, 0, 0],
          armR: [1.18, 0.18, -0.44],
          foreR: [-0.18, 0, 0],
        },
        bladeAim: [-0.34, -2.42, 0.10],
      },
    },
    {
      t: 0.44,
      tension: 0.30,
      pose: {
        bodyPos: [0, 0.09, 0],
        bodyRot: [0.14, 0, 0.05],
        hipOff: [0, -0.20, 0.04],
        rot: {
          // Alternating mid-dash stride: RIGHT leg drives forward while LEFT leg sweeps behind!
          hips: [0, 0.26, 0],
          spine: [0.74, -0.22, 0],
          chest: [0.20, 0.18, 0],
          neck: [-0.34, -0.06, 0],
          head: [-0.32, -0.06, 0],
          legL: [0.68, 0, 0.10],
          shinL: [0.78, 0, 0],
          footL: [0.36, 0, 0],
          legR: [-1.02, 0, -0.12],
          shinR: [1.36, 0, 0],
          footR: [-0.08, 0, 0],
          armL: [-0.58, -0.34, 0.36],
          foreL: [-0.72, 0, 0],
          armR: [1.06, 0.22, -0.48],
          foreR: [-0.22, 0, 0],
        },
        bladeAim: [-0.30, -2.35, 0.08],
      },
    },
    {
      t: 0.70,
      tension: 0.30,
      pose: {
        bodyRot: [0.06, 0, -0.03],
        ground: { hipDrop: 0.32, hipZ: 0.09, footLZ: 0.38, footRZ: -0.24, toeL: -0.10, splayL: 0.16, splayR: -0.16 },
        rot: {
          // Hard lead-foot brake: momentum carries torso slightly forward past center!
          hips: [0, -0.26, 0],
          spine: [0.64, -0.16, 0],
          chest: [0.20, -0.18, 0],
          neck: [-0.24, 0.16, 0],
          head: [-0.20, 0.16, 0],
          armL: [-0.84, -0.18, 0.38],
          foreL: [-0.52, 0, 0],
          armR: [0.68, 0.18, -0.46],
          foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.36, -1.78, 0.04],
      },
    },
    {
      t: 0.87,
      tension: 0.35,
      pose: {
        ground: { hipDrop: 0.24, hipZ: -0.02, footLZ: 0.28, footRZ: -0.22, splayL: 0.15, splayR: -0.15 },
        rot: {
          hips: [0, -0.14, 0],
          spine: [0.34, -0.08, 0],
          chest: [0.10, -0.10, 0],
          neck: [-0.14, 0.10, 0],
          head: [-0.14, 0.10, 0],
          armL: [-0.52, -0.18, 0.28],
          foreL: [-0.86, 0, 0],
          armR: [0.26, 0.14, -0.34],
          foreR: [-0.52, 0, 0],
        },
        bladeAim: [-0.48, -0.82, 0.0],
      },
    },
    {
      t: 1.00,
      tension: 0.40,
      pose: {
        ground: { hipDrop: 0.18, hipZ: 0.0, footLZ: 0.22, footRZ: -0.20, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0, -0.16, 0],
          spine: [0.24, -0.10, 0],
          chest: [0.08, -0.12, 0],
          neck: [-0.10, 0.10, 0],
          head: [-0.12, 0.12, 0],
          armL: [-0.46, -0.16, 0.24],
          foreL: [-0.88, 0, 0],
          armR: [0.24, 0.16, -0.30],
          foreR: [-0.48, 0, 0],
        },
        bladeAim: [-0.52, -0.52, 0.0],
      },
    },
  ],
};

/** Beat 3 (Cleave Overhead Lightning) 6-stage track (u = 0..1 over 0.64s):
 *  listen-up & coil right away from blade -> front foot steps out half a step, hips unwind ->
 *  kinematic wave whips chest/arm/wrist/blade high overhead splitting bolt ->
 *  momentum carries torso forward-down as rear foot catches up -> poised zanshin with blade micro-tremor -> exhale settle. */
const HERO_CLEAVE_TRACK: CineTrack = {
  stagger: {
    root: 0,
    legs: 0,
    torso: 0.048,
    head: -0.028,
    armL: 0.070,
    armR: 0.064,
    foreL: 0.102,
    foreR: 0.122,
  },
  keys: [
    {
      t: 0.00,
      tension: 0.35,
      pose: {
        ground: { hipDrop: 0.26, hipZ: -0.06, footLZ: 0.16, footRZ: -0.22, splayL: 0.15, splayR: -0.15 },
        rot: {
          hips: [0, -0.44, 0],
          spine: [0.24, -0.34, 0],
          chest: [0.10, -0.24, 0],
          neck: [-0.18, 0.24, 0],
          head: [-0.34, 0.24, 0.06],
          armL: [-0.54, 0.34, 0.18],
          foreL: [-1.18, 0, 0],
          armR: [0.36, 0.28, -0.28],
          foreR: [-1.16, 0, 0],
        },
        bladeAim: [-0.35, 0.88, -0.12],
      },
    },
    {
      t: 0.14,
      tension: 0.25,
      pose: {
        ground: { hipDrop: 0.16, hipZ: 0.04, footLZ: 0.34, footRZ: -0.20, toeR: 0.16, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0, 0.24, 0],
          spine: [-0.04, 0.14, 0],
          chest: [-0.08, 0.18, 0],
          neck: [-0.22, -0.06, 0],
          head: [-0.32, -0.08, 0],
          armL: [-0.22, 0.12, 0.34],
          foreL: [-0.88, 0, 0],
          armR: [-1.10, 0.16, -0.30],
          foreR: [-0.68, 0, 0],
        },
        bladeAim: [0.42, 0.30, 0.16],
      },
    },
    {
      t: 0.28,
      tension: 0.25,
      pose: {
        bodyPos: [0, 0.10, 0],
        ground: { hipDrop: 0.06, hipZ: 0.10, footLZ: 0.38, footRZ: -0.18, toeR: 0.30, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0, 0.42, 0],
          spine: [-0.20, 0.32, -0.04],
          chest: [-0.16, 0.44, 0],
          neck: [-0.20, -0.16, 0],
          head: [-0.34, -0.16, -0.04],
          armL: [0.56, -0.16, 0.46],
          foreL: [-0.66, 0, 0],
          armR: [-2.56, 0.14, -0.24],
          foreR: [-0.18, 0, 0],
        },
        bladeAim: [1.38, -0.18, 0.22],
      },
    },
    {
      t: 0.50,
      tension: 0.30,
      pose: {
        bodyPos: [0, 0.0, 0],
        ground: { hipDrop: 0.28, hipZ: 0.12, footLZ: 0.30, footRZ: -0.06, splayL: 0.16, splayR: -0.16 },
        rot: {
          // Follow-through carries body forward & down while rear foot catches up!
          hips: [0, 0.32, 0],
          spine: [0.30, 0.26, 0.04],
          chest: [0.12, 0.30, 0],
          neck: [-0.12, -0.16, 0],
          head: [-0.14, -0.18, 0],
          armL: [0.32, -0.22, 0.40],
          foreL: [-0.82, 0, 0],
          armR: [-1.05, -0.22, -0.56],
          foreR: [-0.26, 0, 0],
        },
        bladeAim: [0.18, -1.28, 0.12],
      },
    },
    {
      t: 0.74,
      tension: 0.35,
      pose: {
        ground: { hipDrop: 0.17, hipZ: 0.02, footLZ: 0.22, footRZ: -0.18, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0, -0.12, 0],
          spine: [0.12, 0.08, 0],
          chest: [0.02, 0.14, 0],
          neck: [-0.08, -0.06, 0],
          head: [-0.10, -0.08, 0],
          armL: [-0.36, -0.16, 0.26],
          foreL: [-0.84, 0, 0],
          armR: [0.32, 0.16, -0.36],
          foreR: [-0.32, 0, 0],
        },
        bladeAim: [-0.56, -0.46, 0.0],
      },
    },
    {
      t: 1.00,
      tension: 0.40,
      pose: {
        ground: { hipDrop: 0.14, hipZ: 0.0, footLZ: 0.20, footRZ: -0.18, splayL: 0.14, splayR: -0.14 },
        rot: {
          // Calm exhale settle (chest relaxes down slightly)
          hips: [0, -0.16, 0],
          spine: [0.16, 0.02, 0],
          chest: [0.06, 0.04, 0],
          neck: [-0.06, 0.04, 0],
          head: [-0.08, 0.06, 0],
          armL: [-0.42, -0.14, 0.22],
          foreL: [-0.88, 0, 0],
          armR: [0.28, 0.14, -0.30],
          foreR: [-0.38, 0, 0],
        },
        bladeAim: [-0.62, -0.34, 0.0],
      },
    },
  ],
};

/** Beat 4 (Charge / 藏锋) continuous coiling track (parameterized by smooth charge progress 0..1):
 *  progressively deeper crouch -> weight creeping onto front foot -> right forearm pronating onto hilt ->
 *  left thumb nudging tsuba open -> coiled taut steel at 1.0 (zero 46Hz jitter!). */
const HERO_CHARGE_TRACK: CineTrack = {
  stagger: {
    root: 0,
    legs: 0,
    torso: 0.04,
    head: -0.02,
    armL: 0.06,
    armR: 0.05,
    foreL: 0.09,
    foreR: 0.08,
  },
  keys: [
    {
      t: 0.00,
      tension: 0.40,
      pose: {
        ground: { hipDrop: 0.14, hipZ: -0.05, footLZ: 0.22, footRZ: -0.20, toeR: 0.04, splayL: 0.15, splayR: -0.15 },
        rot: {
          hips: [0, -0.16, 0],
          spine: [0.22, -0.12, 0],
          chest: [0.08, -0.16, 0],
          neck: [-0.12, 0.14, 0],
          head: [-0.16, 0.18, 0],
          armL: [-0.46, 0.34, 0.18],
          foreL: [-0.98, 0, 0],
          handL: [0, 0, 0],
          armR: [-0.20, 0.42, -0.20],
          foreR: [-0.98, 0.06, 0],
          handR: [0, 0, 0.04],
        },
        bladeAim: [-0.26, 1.10, -0.06],
      },
    },
    {
      t: 0.55,
      tension: 0.35,
      pose: {
        ground: { hipDrop: 0.30, hipZ: 0.04, footLZ: 0.28, footRZ: -0.25, toeR: 0.20, splayL: 0.19, splayR: -0.19 },
        rot: {
          hips: [0, -0.30, 0],
          spine: [0.42, -0.24, 0],
          chest: [0.16, -0.34, 0],
          neck: [-0.20, 0.26, 0],
          head: [-0.24, 0.32, -0.03],
          armL: [-0.62, 0.52, 0.14],
          foreL: [-1.22, 0, 0],
          handL: [-0.14, 0.08, 0],
          armR: [-0.38, 0.68, -0.14],
          foreR: [-1.32, 0.26, 0],
          handR: [0.06, 0, 0.14],
        },
        bladeAim: [-0.16, 1.38, -0.10],
      },
    },
    {
      t: 1.00,
      tension: 0.40,
      pose: {
        ground: { hipDrop: 0.38, hipZ: 0.10, footLZ: 0.32, footRZ: -0.28, toeR: 0.34, splayL: 0.22, splayR: -0.22 },
        rot: {
          hips: [0, -0.38, 0],
          spine: [0.54, -0.32, 0],
          chest: [0.20, -0.44, 0],
          neck: [-0.24, 0.34, 0],
          head: [-0.28, 0.42, -0.04],
          // Left thumb visibly pressing tsuba open; right forearm pronated tight around hilt!
          armL: [-0.72, 0.64, 0.12],
          foreL: [-1.34, -0.10, 0],
          handL: [-0.30, 0.16, 0],
          armR: [-0.46, 0.82, -0.12],
          foreR: [-1.48, 0.42, 0],
          handR: [0.12, 0, 0.24],
        },
        bladeAim: [-0.10, 1.52, -0.14],
      },
    },
  ],
};

/** Beat 4 (Post-Iai 一闪) 6-stage follow-through & settle track (u = 0..1 over 1.05s):
 *  explosive draw-cut -> upper body carried wide past target on front foot -> extremity blade overshoot ->
 *  weight returns from front foot to center as upper body unwinds back & blade tip drops ->
 *  shoulders settle on exhale -> calm poised zanshin matching Hero Hold. */
const HERO_IAI_TRACK: CineTrack = {
  stagger: {
    root: 0,
    legs: 0,
    torso: 0.030,
    head: -0.016,
    armL: 0.048,
    armR: 0.044,
    foreL: 0.072,
    foreR: 0.088,
  },
  keys: [
    {
      t: 0.00,
      tension: 0.25,
      pose: {
        ground: { hipDrop: 0.34, hipZ: 0.14, footLZ: 0.36, footRZ: -0.30, toeR: 0.36, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0, 0.18, 0],
          spine: [0.46, -0.10, 0],
          chest: [0.16, 0.12, 0],
          neck: [-0.18, -0.08, 0],
          head: [-0.16, -0.10, 0],
          armL: [-0.62, 0.12, 0.28],
          foreL: [-1.02, 0, 0],
          armR: [-0.48, 0.42, -0.22],
          foreR: [-0.42, 0, 0],
        },
        bladeAim: [-0.08, 0.55, 0.18],
      },
    },
    {
      t: 0.14,
      tension: 0.25,
      pose: {
        ground: { hipDrop: 0.32, hipZ: 0.18, footLZ: 0.42, footRZ: -0.28, toeR: 0.26, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0, 0.48, 0],
          spine: [0.40, 0.44, 0.04],
          chest: [0.14, 0.54, 0],
          neck: [-0.12, -0.34, 0],
          head: [-0.10, -0.44, 0.04],
          armL: [-0.48, -0.32, 0.44],
          foreL: [-0.88, 0, 0],
          // Keep right humerus solidly seated in shoulder socket (z >= -0.54) while chest twist + bladeAim carry the wide lethal sweep!
          armR: [0.68, -0.22, -0.50],
          foreR: [-0.22, 0, 0],
        },
        bladeAim: [-0.14, -1.96, 0.14],
      },
    },
    {
      t: 0.27,
      tension: 0.35,
      pose: {
        ground: { hipDrop: 0.29, hipZ: 0.15, footLZ: 0.38, footRZ: -0.26, toeR: 0.14, splayL: 0.18, splayR: -0.18 },
        rot: {
          // Extremity overshoot peak (chest & sword arm at widest follow-through, shoulder 100% flush!)
          hips: [0, 0.46, 0],
          spine: [0.36, 0.48, 0.03],
          chest: [0.12, 0.58, 0],
          neck: [-0.10, -0.38, 0],
          head: [-0.08, -0.48, 0.04],
          armL: [-0.44, -0.36, 0.48],
          foreL: [-0.92, 0, 0],
          armR: [0.76, -0.26, -0.54],
          foreR: [-0.18, 0, 0],
        },
        bladeAim: [-0.18, -2.14, 0.10],
      },
    },
    {
      t: 0.52,
      tension: 0.35,
      pose: {
        ground: { hipDrop: 0.22, hipZ: 0.05, footLZ: 0.28, footRZ: -0.22, splayL: 0.15, splayR: -0.15 },
        rot: {
          // Weight returning from front foot to center; upper body slowly unwinding back; blade tip dropping!
          hips: [0, 0.18, 0],
          spine: [0.22, 0.18, 0],
          chest: [0.08, 0.20, 0],
          neck: [-0.08, -0.14, 0],
          head: [-0.08, -0.18, 0],
          armL: [-0.32, -0.22, 0.32],
          foreL: [-0.78, 0, 0],
          armR: [0.42, -0.12, -0.40],
          foreR: [-0.26, 0, 0],
        },
        bladeAim: [-0.46, -1.32, 0.04],
      },
    },
    {
      t: 0.78,
      tension: 0.40,
      pose: {
        ground: { hipDrop: 0.14, hipZ: 0.0, footLZ: 0.20, footRZ: -0.18, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0, -0.10, 0],
          spine: [0.12, -0.02, 0],
          chest: [0.04, -0.10, 0],
          neck: [-0.04, 0.08, 0],
          head: [-0.06, 0.12, 0],
          armL: [-0.16, -0.14, 0.20],
          foreL: [-0.58, 0, 0],
          armR: [0.22, 0.12, -0.28],
          foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.62, -0.44, 0.0],
      },
    },
    {
      t: 1.00,
      tension: 0.40,
      pose: {
        ground: { hipDrop: 0.12, hipZ: 0.0, footLZ: 0.18, footRZ: -0.18, splayL: 0.11, splayR: -0.11 },
        rot: {
          hips: [0, -0.14, 0],
          spine: [0.10, -0.04, 0],
          chest: [0.04, -0.16, 0],
          neck: [-0.04, 0.10, 0],
          head: [-0.06, 0.14, 0],
          armL: [-0.14, -0.12, 0.18],
          foreL: [-0.52, 0, 0],
          armR: [0.20, 0.14, -0.24],
          foreR: [-0.26, 0, 0],
        },
        bladeAim: [-0.64, -0.32, 0.0],
      },
    },
  ],
};

/** Hurt / Miss Recoil track (u = 0..1 over 0.52s):
 *  impact propagation stagger: struck chest/shoulder snaps back FIRST -> head & limbs whip 2-4 frames later ->
 *  real back-step foot plant catching weight deeply -> elastic re-brace recovery. */
const HERO_HURT_TRACK: CineTrack = {
  stagger: {
    torso: 0,
    root: 0.028,
    legs: 0.040,
    head: 0.075,
    armL: 0.080,
    armR: 0.086,
    foreL: 0.112,
    foreR: 0.122,
  },
  keys: [
    {
      t: 0.00,
      tension: 0.25,
      pose: {
        ground: { hipDrop: 0.16, hipZ: 0.0, footLZ: 0.20, footRZ: -0.18, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0, 0.12, 0],
          spine: [-0.28, 0.24, -0.06],
          chest: [-0.30, 0.36, 0],
          neck: [-0.08, -0.12, 0],
          head: [-0.10, -0.16, 0],
          armL: [-0.45, -0.12, 0.34],
          foreL: [-0.72, 0, 0],
          armR: [0.22, 0.14, -0.38],
          foreR: [-0.52, 0, 0],
        },
        bladeAim: [-0.42, -0.60, 0.0],
      },
    },
    {
      t: 0.18,
      tension: 0.25,
      pose: {
        bodyRot: [-0.08, 0, -0.05],
        ground: { hipDrop: 0.14, hipZ: -0.06, footLZ: 0.16, footRZ: -0.14, liftR: 0.16, toeR: 0.24, splayL: 0.16, splayR: -0.16 },
        rot: {
          // Whiplash peak: chest thrown back, head & arms flail late, right foot lifts to step back!
          hips: [0, 0.24, 0],
          spine: [-0.50, 0.30, -0.08],
          chest: [-0.34, 0.44, 0],
          neck: [-0.20, -0.14, 0],
          head: [-0.38, -0.22, -0.08],
          armL: [-0.76, -0.16, 0.58],
          foreL: [-0.46, 0, 0],
          armR: [-0.48, 0.16, -0.58],
          foreR: [-0.36, 0, 0],
        },
        bladeAim: [0.18, -1.45, 0.15],
      },
    },
    {
      t: 0.42,
      tension: 0.30,
      pose: {
        bodyRot: [0.06, 0, 0.02],
        ground: { hipDrop: 0.34, hipZ: -0.10, footLZ: 0.24, footRZ: -0.44, splayL: 0.18, splayR: -0.18 },
        rot: {
          // Real back-step plant! Rear foot plants far back, deep knee shock absorption!
          hips: [0, -0.12, 0],
          spine: [0.36, 0.10, 0.03],
          chest: [0.14, 0.12, 0],
          neck: [-0.14, -0.06, 0],
          head: [-0.14, -0.06, 0],
          armL: [-0.72, -0.20, 0.46],
          foreL: [-0.56, 0, 0],
          armR: [0.46, 0.16, -0.52],
          foreR: [-0.48, 0, 0],
        },
        bladeAim: [-0.44, -1.55, 0.04],
      },
    },
    {
      t: 0.72,
      tension: 0.35,
      pose: {
        ground: { hipDrop: 0.22, hipZ: -0.02, footLZ: 0.22, footRZ: -0.26, liftL: 0.04, splayL: 0.15, splayR: -0.15 },
        rot: {
          hips: [0, -0.14, 0],
          spine: [0.22, -0.04, 0],
          chest: [0.08, -0.06, 0],
          neck: [-0.10, 0.06, 0],
          head: [-0.10, 0.08, 0],
          armL: [-0.48, -0.16, 0.28],
          foreL: [-0.82, 0, 0],
          armR: [0.26, 0.16, -0.36],
          foreR: [-0.54, 0, 0],
        },
        bladeAim: [-0.52, -0.78, 0.0],
      },
    },
    {
      t: 1.00,
      tension: 0.40,
      pose: {
        ground: { hipDrop: 0.15, hipZ: 0.0, footLZ: 0.20, footRZ: -0.18, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0, -0.14, 0],
          spine: [0.16, -0.06, 0],
          chest: [0.06, -0.08, 0],
          neck: [-0.08, 0.06, 0],
          head: [-0.10, 0.08, 0],
          armL: [-0.40, -0.14, 0.22],
          foreL: [-0.86, 0, 0],
          armR: [0.24, 0.14, -0.30],
          foreR: [-0.46, 0, 0],
        },
        bladeAim: [-0.58, -0.42, 0.0],
      },
    },
  ],
};

/** Shi Lei Beat 4 一闪 stagger track (t in seconds 0..1.40s):
 *  struck torso snaps back-twisted FIRST -> heavy halberd arm lags due to inertia ->
 *  2 real staggered steps backward -> right knee buckles deeply onto flagstones -> labored panting! */
const BOSS_STAGGER_TRACK: CineTrack = {
  stagger: {
    torso: 0,
    root: 0.030,
    legs: 0.042,
    head: 0.062,
    armL: 0.072,
    armR: 0.095,
    foreL: 0.100,
    foreR: 0.130,
  },
  keys: [
    {
      t: 0.00,
      tension: 0.25,
      pose: {
        yaw: 0,
        bodyPos: [0, 0, 0],
        ground: { hipDrop: 0.12, hipZ: 0.0, footLZ: 0.18, footRZ: -0.16, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0, 0.18, 0],
          spine: [-0.34, 0.28, -0.06],
          chest: [-0.30, 0.44, 0],
          neck: [-0.10, -0.12, 0],
          head: [-0.12, -0.14, 0],
          jaw: [0.18, 0, 0],
          shL: [-0.04, 0.08, -0.06],
          shR: [-0.04, -0.08, 0.06],
          armL: [-1.38, -0.04, 0.40],
          foreL: [-0.42, 0, 0],
          armR: [-2.18, 0.10, -0.28],
          foreR: [-0.26, 0, 0],
          weapon: [0.05, 0, 0],
        },
      },
    },
    {
      t: 0.16,
      tension: 0.25,
      pose: {
        yaw: 0,
        bodyPos: [0, 0, -0.46],
        bodyRot: [-0.08, 0, -0.06],
        ground: { hipDrop: 0.18, hipZ: -0.08, footLZ: 0.24, footRZ: -0.14, liftR: 0.18, toeR: 0.22, splayL: 0.20, splayR: -0.20 },
        rot: {
          // Step 1 back: right foot lifts off ground, head snaps back; torso twist + elbow extension carry full stagger power while shoulders stay 100% sealed!
          hips: [0, 0.30, 0],
          spine: [-0.50, 0.42, -0.08],
          chest: [-0.34, 0.56, 0],
          neck: [-0.22, -0.18, 0],
          head: [-0.42, -0.28, -0.08],
          jaw: [0.38, 0, 0],
          shL: [-0.10, 0.18, -0.14],
          shR: [-0.10, -0.16, 0.14],
          armL: [-1.18, 0.04, 0.46],
          foreL: [-0.52, 0, 0],
          armR: [-1.08, 0.22, -0.48],
          foreR: [-0.54, 0, 0],
          weapon: [0.54, 0, -0.44],
        },
      },
    },
    {
      t: 0.36,
      tension: 0.30,
      pose: {
        yaw: 0,
        bodyPos: [0, 0, -0.92],
        bodyRot: [0.04, 0, 0.05],
        ground: { hipDrop: 0.28, hipZ: -0.06, footLZ: 0.20, footRZ: -0.38, liftL: 0.14, splayL: 0.22, splayR: -0.22 },
        rot: {
          // Step 2 back: left foot scrambles back while right leg catches weight & starts buckling; shoulders tucked flush to torso!
          hips: [0, 0.16, 0],
          spine: [0.16, 0.28, 0.04],
          chest: [0.10, 0.34, 0],
          neck: [-0.08, -0.14, 0],
          head: [-0.14, -0.18, 0.06],
          jaw: [0.28, 0, 0],
          shL: [-0.08, 0.14, -0.12],
          shR: [-0.08, -0.12, 0.12],
          armL: [-0.94, 0.04, 0.44],
          foreL: [-0.74, 0, 0],
          armR: [-0.62, 0.20, -0.46],
          foreR: [-0.68, 0, 0],
          weapon: [0.64, 0, -0.32],
        },
      },
    },
    {
      t: 0.56,
      tension: 0.30,
      pose: {
        yaw: 0,
        bodyPos: [0, 0, -1.08],
        bodyRot: [0.06, 0, 0.04],
        ground: { hipDrop: 0.44, hipZ: -0.02, footLZ: 0.32, footRZ: -0.34, toeR: 0.30, splayL: 0.24, splayR: -0.24 },
        rot: {
          // Right knee buckles hard! Torso lurches forward-down, halberd butt drops low to steady himself!
          hips: [0, 0.18, 0],
          spine: [0.42, 0.18, 0.04],
          chest: [0.22, 0.22, 0],
          neck: [0.08, -0.10, 0],
          head: [0.18, -0.12, 0.04],
          jaw: [0.22, 0, 0],
          shL: [-0.04, 0.06, -0.06],
          shR: [-0.04, -0.06, 0.06],
          armL: [-0.86, 0.20, 0.40],
          foreL: [-0.62, 0, 0],
          armR: [-0.54, 0.22, -0.40],
          foreR: [-0.68, 0, 0],
          weapon: [0.48, 0, -0.10],
        },
      },
    },
    {
      t: 0.92,
      tension: 0.40,
      pose: {
        yaw: 0,
        bodyPos: [0, 0, -1.06],
        bodyRot: [0.04, 0, 0.02],
        ground: { hipDrop: 0.38, hipZ: 0.0, footLZ: 0.30, footRZ: -0.32, toeR: 0.22, splayL: 0.22, splayR: -0.22 },
        rot: {
          // Braced panting on buckled knee, glaring up furiously at Liu Bai!
          hips: [0, 0.12, 0],
          spine: [0.34, 0.12, 0.02],
          chest: [0.16, 0.14, 0],
          neck: [-0.14, -0.08, 0],
          head: [-0.22, -0.10, 0],
          jaw: [0.16, 0, 0],
          armL: [-0.74, 0.18, 0.42],
          foreL: [-0.78, 0, 0],
          armR: [-0.62, 0.22, -0.40],
          foreR: [-0.64, 0, 0],
          weapon: [0.32, 0, -0.06],
        },
      },
    },
    {
      t: 1.40,
      tension: 0.40,
      pose: {
        yaw: 0,
        bodyPos: [0, 0, -1.04],
        bodyRot: [0.02, 0, 0],
        ground: { hipDrop: 0.36, hipZ: 0.0, footLZ: 0.28, footRZ: -0.30, toeR: 0.18, splayL: 0.22, splayR: -0.22 },
        rot: {
          hips: [0, 0.08, 0],
          spine: [0.30, 0.08, 0],
          chest: [0.12, 0.10, 0],
          neck: [-0.16, -0.06, 0],
          head: [-0.26, -0.06, 0],
          jaw: [0.14, 0, 0],
          armL: [-0.70, 0.16, 0.38],
          foreL: [-0.80, 0, 0],
          armR: [-0.66, 0.20, -0.36],
          foreR: [-0.60, 0, 0],
          weapon: [0.26, 0, -0.04],
        },
      },
    },
  ],
};

/** Shi Lei recovery from buckled knee back to Phase-2 combat stance (u = 0..1 across shiftT 9.85..10.60s). */
const BOSS_RECOVER_TRACK: CineTrack = {
  stagger: {
    root: 0,
    legs: 0,
    torso: 0.04,
    head: -0.02,
    armL: 0.06,
    armR: 0.07,
    foreL: 0.09,
    foreR: 0.11,
  },
  keys: [
    {
      t: 0.00,
      tension: 0.35,
      pose: {
        yaw: 0,
        bodyPos: [0, 0, -1.04],
        ground: { hipDrop: 0.36, hipZ: 0.0, footLZ: 0.28, footRZ: -0.30, toeR: 0.18, splayL: 0.22, splayR: -0.22 },
        rot: {
          hips: [0, 0.08, 0],
          spine: [0.30, 0.08, 0],
          chest: [0.12, 0.10, 0],
          neck: [-0.16, -0.06, 0],
          head: [-0.26, -0.06, 0],
          jaw: [0.12, 0, 0],
          armL: [-0.70, 0.16, 0.38],
          foreL: [-0.80, 0, 0],
          armR: [-0.66, 0.20, -0.36],
          foreR: [-0.60, 0, 0],
          weapon: [0.26, 0, -0.04],
        },
      },
    },
    {
      t: 0.45,
      tension: 0.35,
      pose: {
        yaw: 0,
        bodyPos: [0, 0, -0.52],
        ground: { hipDrop: 0.22, hipZ: 0.04, footLZ: 0.24, footRZ: -0.20, liftR: 0.08, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0, -0.04, 0],
          spine: [0.22, -0.02, 0],
          chest: [0.10, -0.04, 0],
          neck: [-0.10, 0.02, 0],
          head: [-0.12, 0.02, 0],
          jaw: [0.06, 0, 0],
          armL: [-0.45, 0.08, 0.32],
          foreL: [-0.64, 0, 0],
          armR: [-0.76, 0.12, -0.30],
          foreR: [-0.48, 0, 0],
          weapon: [0.12, 0, 0],
        },
      },
    },
    {
      t: 1.00,
      tension: 0.40,
      pose: {
        yaw: 0,
        bodyPos: [0, 0, 0],
        ground: { hipDrop: 0.08, hipZ: 0.0, footLZ: 0.14, footRZ: -0.14, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0, 0, 0],
          spine: [0.06, 0, 0],
          chest: [0.04, 0, 0],
          neck: [-0.04, 0, 0],
          head: [-0.04, 0, 0],
          jaw: [0, 0, 0],
          armL: [-0.20, 0, 0.22],
          foreL: [-0.36, 0, 0],
          armR: [-0.48, 0.08, -0.22],
          foreR: [-0.42, 0, 0],
          weapon: [0, 0, 0],
        },
      },
    },
  ],
};

/** Beat 2 (Jump) 6-stage hurdle-vault track (normalized u = 0..1 over 0.72s):
 *  squat anticipation -> explosive toe push-off -> staggered asymmetric rising tuck ->
 *  apex hang with listening head-turn tracking beam -> staggered descent reach ->
 *  2-foot landing compression -> elastic rebound -> grounded settle. */
const HERO_JUMP_TRACK: CineTrack = {
  stagger: {
    root: 0,
    legL: 0,
    legR: 0.044,
    torso: 0.030,
    head: -0.024,
    armL: 0.046,
    armR: 0.050,
    foreL: 0.068,
    foreR: 0.078,
  },
  keys: [
    {
      t: 0.00,
      tension: 0.35,
      pose: {
        ground: { hipDrop: 0.34, hipZ: -0.06, footLZ: 0.22, footRZ: -0.22, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0, -0.18, 0],
          spine: [0.50, -0.14, 0],
          chest: [0.18, -0.10, 0],
          neck: [-0.20, 0.10, 0],
          head: [-0.22, 0.16, -0.04],
          armL: [0.64, -0.15, 0.32],
          foreL: [-0.72, 0, 0],
          armR: [0.76, 0.12, -0.34],
          foreR: [-0.42, 0, 0],
        },
        bladeAim: [-0.25, -2.18, 0.08],
      },
    },
    {
      t: 0.10,
      tension: 0.25,
      pose: {
        bodyRot: [-0.10, 0, 0],
        hipOff: [0, 0.04, 0.06],
        rot: {
          hips: [0, -0.08, 0],
          spine: [0.06, -0.06, 0],
          chest: [-0.08, 0.06, 0],
          neck: [-0.08, 0.06, 0],
          head: [-0.14, 0.12, 0],
          legL: [-0.24, 0, 0.08],
          shinL: [0.22, 0, 0],
          footL: [0.42, 0, 0],
          legR: [0.46, 0, -0.08],
          shinR: [0.16, 0, 0],
          footR: [0.48, 0, 0],
          armL: [-1.52, -0.12, 0.36],
          foreL: [-0.52, 0, 0],
          armR: [0.52, 0.10, -0.54],
          foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.18, -2.26, 0.12],
      },
    },
    {
      t: 0.24,
      tension: 0.30,
      pose: {
        bodyRot: [0.18, 0, -0.05],
        hipOff: [0, 0.08, 0.04],
        rot: {
          hips: [0, 0.16, 0],
          spine: [0.28, -0.16, 0.04],
          chest: [0.12, 0.14, 0],
          neck: [-0.14, 0.06, 0],
          head: [-0.12, 0.18, 0.04],
          legL: [-1.36, 0, 0.14],
          shinL: [1.88, 0, 0],
          footL: [0.22, 0, 0],
          legR: [-0.52, 0, -0.14],
          shinR: [1.46, 0, 0],
          footR: [0.34, 0, 0],
          armL: [-0.92, -0.26, 0.56],
          foreL: [-0.88, 0, 0],
          armR: [0.68, 0.16, -0.62],
          foreR: [-0.30, 0, 0],
        },
        bladeAim: [-0.10, -2.30, 0.14],
      },
    },
    {
      t: 0.39,
      tension: 0.35,
      pose: {
        bodyRot: [0.12, 0, 0.03],
        hipOff: [0, 0.12, 0.02],
        rot: {
          hips: [0, 0.24, -0.04],
          spine: [0.18, -0.10, -0.03],
          chest: [0.06, 0.22, 0],
          neck: [0.06, -0.14, 0],
          head: [0.16, -0.28, -0.06],
          legL: [-1.46, 0, 0.18],
          shinL: [2.04, 0, 0],
          footL: [0.16, 0, 0],
          legR: [-1.12, 0, -0.16],
          shinR: [1.90, 0, 0],
          footR: [0.24, 0, 0],
          armL: [-0.48, -0.28, 0.62],
          foreL: [-0.52, 0, 0],
          armR: [0.58, 0.14, -0.58],
          foreR: [-0.26, 0, 0],
        },
        bladeAim: [0.04, -2.12, 0.10],
      },
    },
    {
      t: 0.55,
      tension: 0.30,
      pose: {
        bodyRot: [0.06, 0, 0.02],
        hipOff: [0, 0.02, 0.01],
        rot: {
          hips: [0, -0.12, 0],
          spine: [0.14, 0.06, 0],
          chest: [0.04, 0.06, 0],
          neck: [0.04, -0.10, 0],
          head: [0.06, -0.16, 0],
          legL: [-0.62, 0, 0.12],
          shinL: [0.46, 0, 0],
          footL: [0.26, 0, 0],
          legR: [-0.22, 0, -0.12],
          shinR: [1.28, 0, 0],
          footR: [0.22, 0, 0],
          armL: [-0.88, -0.18, 0.60],
          foreL: [-0.64, 0, 0],
          armR: [0.34, 0.10, -0.60],
          foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.14, -1.85, 0.06],
      },
    },
    {
      t: 0.73,
      tension: 0.40,
      pose: {
        bodyRot: [0.02, 0, 0],
        ground: { hipDrop: 0.12, hipZ: 0.04, footLZ: 0.28, footRZ: -0.16, liftR: 0.10, toeR: 0.18, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0, -0.14, 0],
          spine: [0.20, -0.06, 0],
          chest: [0.06, -0.04, 0],
          neck: [-0.12, 0.04, 0],
          head: [-0.14, 0.04, 0],
          armL: [-0.90, -0.16, 0.44],
          foreL: [-0.46, 0, 0],
          armR: [0.44, 0.14, -0.50],
          foreR: [-0.38, 0, 0],
        },
        bladeAim: [-0.34, -1.62, 0.04],
      },
    },
    {
      t: 0.83,
      tension: 0.30,
      pose: {
        bodyRot: [0.03, 0, 0],
        // Athletic landing absorption (~33% shallower hipDrop than 0.36) with clear knee bend, forward lean & balance arm, while head stays level so chin & red blindfold remain readable under the brim!
        ground: { hipDrop: 0.24, hipZ: 0.03, footLZ: 0.28, footRZ: -0.24, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0, -0.20, 0],
          spine: [0.34, -0.14, 0],
          chest: [0.11, -0.10, 0],
          neck: [-0.22, 0.10, 0],
          head: [-0.26, 0.12, 0],
          armL: [-0.84, -0.18, 0.40],
          foreL: [-0.38, 0, 0],
          armR: [0.58, 0.16, -0.36],
          foreR: [-0.42, 0, 0],
        },
        bladeAim: [-0.42, -1.85, 0.0],
      },
    },
    {
      t: 0.93,
      tension: 0.35,
      pose: {
        // Rise wave: hips lead upward first -> chest follows -> head stays poised with chin & red blindfold clearly visible!
        ground: { hipDrop: 0.12, hipZ: 0.0, footLZ: 0.22, footRZ: -0.20, splayL: 0.13, splayR: -0.13 },
        rot: {
          hips: [0, -0.14, 0],
          spine: [0.20, -0.07, 0],
          chest: [0.08, -0.06, 0],
          neck: [-0.15, 0.06, 0],
          head: [-0.17, 0.08, 0],
          armL: [-0.52, -0.18, 0.28],
          foreL: [-0.78, 0, 0],
          armR: [0.36, 0.14, -0.34],
          foreR: [-0.42, 0, 0],
        },
        bladeAim: [-0.48, -1.10, 0.0],
      },
    },
    {
      t: 1.00,
      tension: 0.40,
      pose: {
        ground: { hipDrop: 0.16, hipZ: 0.0, footLZ: 0.22, footRZ: -0.20, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0, -0.16, 0],
          spine: [0.22, -0.08, 0],
          chest: [0.08, -0.08, 0],
          neck: [-0.08, 0.06, 0],
          head: [-0.12, 0.10, 0],
          armL: [-0.62, -0.18, 0.22],
          foreL: [-0.88, 0, 0],
          armR: [0.38, 0.14, -0.32],
          foreR: [-0.45, 0, 0],
        },
        bladeAim: [-0.52, -0.80, 0.0],
      },
    },
  ],
};

export class TempleQteChoreo {
  readonly group = new THREE.Group();
  private roofChunks: RoofChunkRig[];
  private roofShatterT = 0;
  private sweepBeam: THREE.Group;
  private fxBatch: VoxelBoxBatch;
  private boltHaloBatch: LightningRibbonBatch;
  private boltCoreBatch: LightningRibbonBatch;
  private boltLight: THREE.PointLight;
  private beamStripeBatch: VoxelBoxBatch;
  private iaiGlowBatch: LightningRibbonBatch;
  private iaiOuterBatch: VoxelBoxBatch;
  private iaiCoreBatch: VoxelBoxBatch;

  private debris: DebrisChunk[] = [];
  private roofTele: Tele | null = null;
  private beamTele: Tele | null = null;
  private fadingTeles: Tele[] = [];

  // Beat states
  private beat1State: 'idle' | 'approach' | 'shattered' = 'idle';
  private beat1HitPos = V3(-4.8, 0, 0.2);
  private beat1TileAcc = 0;

  private beat2State: 'idle' | 'approach' | 'passed' = 'idle';
  private beat2BeamX = 20;
  private beat2BeamZ = 1.2;
  private beat2ScrapeAcc = 0;
  private beat2BoltFired = false;
  private beat2FlashAge = 99;

  private beat3State: 'idle' | 'tele' | 'hold_bolt' | 'resolved' = 'idle';
  private beat3BoltT = 0;
  private beat3Target = V3(2.8, 0, 1.2);
  private beat3SplitT = 0;
  private beat3Hit = false;
  private beat3GroundSparksFired = false;

  private beat4State: 'idle' | 'prep' | 'hold_bolt' | 'resolved' = 'idle';
  private beat4BoltT = 0;
  private beat4Target = V3(2.8, 0, 1.2);
  private beat4Hit = false;
  private iaiSlashActive = false;
  private iaiSlashAge = 0;
  private iaiOrigin = V3(0, 1.2, 0);
  private iaiDir = V3(0, 0, -1);
  private chargePulseAcc = 0;

  /** Shared cinematic acting controllers (used by both QTE beats & idle/boss channels for zero-pop cross-fades & continuous cloth physics). */
  readonly heroCtrl = new CineActorController();
  readonly bossCtrl = new CineActorController();
  private heroPoseWork = createZeroPose();
  private bossPoseWork = createZeroPose();

  /** Current high-visibility hero QTE choreography overriding default idle ascent pose. */
  heroAction: HeroQteAction = { kind: 'none' };
  /** True after Beat 4 hit: makes Shi Lei stagger/reel during Hero Hold! */
  bossStaggered = false;
  bossStaggerT = 0;

  /** Asymmetric wuxia hurdle-vault height curve: grounded anticipation squat (0..0.075s) -> fast explosive launch -> brief apex hang right as beam clears underneath (0.26s) -> faster gravity drop -> grounded compression & rebound (0.54..0.72s). */
  static evalJumpArc(age: number, dur: number, peakH: number): number {
    const u = clamp01(age / Math.max(1e-4, dur));
    if (u <= 0.104) return 0; // grounded anticipation squat (0..0.075s)
    if (u <= 0.417) {
      const s = (u - 0.104) / (0.417 - 0.104);
      return peakH * (1 - Math.pow(1 - s, 2.35)); // fast rise into apex
    }
    if (u <= 0.556) {
      const s = (u - 0.417) / (0.556 - 0.417);
      return peakH * (1 - 0.055 * s * s); // wuxia hang at top
    }
    if (u <= 0.750) {
      const s = (u - 0.556) / (0.750 - 0.556);
      return peakH * 0.945 * Math.max(0, 1 - Math.pow(s, 1.85)); // faster drop
    }
    return 0; // grounded landing compression -> rebound -> settle
  }

  /** True once Beat 4 has resolved (hit or miss), signalling the camera cut to Hero's side close-up. */
  isBeat4Resolved(): boolean { return this.beat4State === 'resolved'; }
  /** True while Beat 3's split lightning is shocking Shi Lei. */
  isBeat3Shocking(): boolean { return this.beat3Hit && this.beat3SplitT > 0 && this.beat3SplitT < 0.72; }
  /** Current Beat 3 split elapsed time (seconds) for boss shock reaction. */
  beat3ShockAge(): number { return this.beat3SplitT; }
  /** Live Beat 2 jump altitude (metres) so the mid-shot camera lifts smoothly with her hurdle-vault. */
  heroJumpY(): number {
    if (this.heroAction.kind !== 'jump') return 0;
    return TempleQteChoreo.evalJumpArc(this.heroAction.age, this.heroAction.dur, this.heroAction.peakH);
  }
  /** Current Beat 2 East lightning flash envelope (0..1) used to boost beam/actor rim & floor bounce. */
  beat2FlashPower(): number {
    if (this.beat2FlashAge > 0.55) return 0;
    return Math.max(0, 1.0 - this.beat2FlashAge / 0.55);
  }
  /** Live Beat 2 beam world position (null when hidden) for lighting & reflection placement. */
  beat2BeamPos(): THREE.Vector3 | null {
    return this.sweepBeam.visible ? this.sweepBeam.position : null;
  }
  /** Live Beat 3 lightning intensity (0..1) for storm rim & flagstone reflections. */
  beat3LightPower(): number {
    if (this.beat3State === 'hold_bolt') return 0.92;
    if (this.beat3State === 'tele') return Math.min(0.68, this.beat3BoltT * 1.35);
    if (this.beat3Hit && this.beat3SplitT > 0 && this.beat3SplitT < 0.62) {
      return Math.max(0, 1.0 - this.beat3SplitT / 0.62) * 1.15;
    }
    return 0;
  }
  /** Live Beat 3 split ground-impact positions (left & right on terrace flagstones). */
  beat3SplitImpacts(): [THREE.Vector3, THREE.Vector3] | null {
    if (!this.beat3Hit || this.beat3SplitT <= 0 || this.beat3SplitT >= 0.62) return null;
    const at = this.beat3Target;
    return [
      V3(Math.max(PLAY.x0 + 1.2, at.x - 3.35), 0.08, Math.max(PLAY.z0 + 1.2, at.z - 1.55)),
      V3(Math.min(PLAY.x1 - 1.2, at.x + 3.35), 0.08, Math.max(PLAY.z0 + 1.2, at.z - 1.55)),
    ];
  }

  constructor(
    private lightning: LightningSystem,
    private volClouds: VolumetricCloudSystem,
    private getHeroPos: () => THREE.Vector3,
    private placeHero: (x: number, z: number) => void,
    private getBossPos: () => THREE.Vector3 | null,
    private onBeat4Flare?: () => void,
    private getHeroActor?: () => BattleActor | null,
  ) {
    this.group.name = 'templeQteChoreo';
    this.roofChunks = buildQteRoofChunks();
    this.sweepBeam = buildQteSweepBeam();

    // Shaded small debris batch
    this.fxBatch = new VoxelBoxBatch(120, {
      name: 'templeQteDebris',
      emissive: false,
      shade: true,
      toneMapped: true,
      renderOrder: 12,
    });

    // Post-DOF soft-glow jagged light-bolt ribbons for Beat 3 & Beat 4 poised lightning (ZERO milky white pipes!)
    this.boltHaloBatch = new LightningRibbonBatch(260, {
      name: 'templeQteSuperBoltHalo',
      additive: true,
      useGlowTex: true,
      opacity: 0.62,
      renderOrder: 15,
    });
    this.boltHaloBatch.mesh.userData.cineHdrBoost = [0.95, 1.05, 1.55];
    registerPostDofLayer(this.boltHaloBatch.mesh);

    this.boltCoreBatch = new LightningRibbonBatch(260, {
      name: 'templeQteSuperBoltCore',
      additive: true,
      useGlowTex: false,
      opacity: 0.96,
      renderOrder: 16,
    });
    this.boltCoreBatch.mesh.userData.cineHdrBoost = [1.55, 1.70, 2.15];
    registerPostDofLayer(this.boltCoreBatch.mesh);

    // Local directional point light on active Beat 3/4 lightning so nearby Hero, Boss & flagstones catch crisp light + dark backs!
    this.boltLight = new THREE.PointLight(0xc2dcff, 0, 24, 1.45);
    this.boltLight.position.set(0, 4, 0);

    // Beat 2 crisp bright white horizontal jumpable sweep-stripe telegraph bars painted flat across the terrace floor!
    this.beamStripeBatch = new VoxelBoxBatch(24, {
      name: 'templeQteBeamStripes',
      emissive: true,
      shade: false,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      toneMapped: false,
      renderOrder: 13,
    });
    (this.beamStripeBatch.mesh.material as THREE.MeshBasicMaterial).color.setRGB(1.55, 1.62, 1.74);

    // Beat 4 Post-DOF continuous tapered blade flash + soft optical glow ribbon originating directly from her blade!
    this.iaiGlowBatch = new LightningRibbonBatch(32, {
      name: 'templeQteIaiGlow',
      additive: true,
      useGlowTex: true,
      opacity: 0.56,
      renderOrder: 16,
    });
    this.iaiGlowBatch.mesh.userData.cineHdrBoost = [1.35, 1.10, 0.62];
    registerPostDofLayer(this.iaiGlowBatch.mesh);

    this.iaiOuterBatch = new VoxelBoxBatch(180, {
      name: 'templeQteIaiOuter',
      emissive: true,
      shade: false,
      toneMapped: false,
      renderOrder: 17,
    });
    const outerMat = this.iaiOuterBatch.mesh.material as THREE.MeshBasicMaterial;
    outerMat.color.setRGB(1.48, 1.12, 0.62);
    outerMat.depthWrite = false;
    this.iaiOuterBatch.mesh.userData.cineHdrBoost = [1.62, 1.22, 0.70];
    registerPostDofLayer(this.iaiOuterBatch.mesh);

    this.iaiCoreBatch = new VoxelBoxBatch(180, {
      name: 'templeQteIaiCore',
      emissive: true,
      shade: false,
      toneMapped: false,
      renderOrder: 18,
    });
    const coreMat = this.iaiCoreBatch.mesh.material as THREE.MeshBasicMaterial;
    coreMat.color.setRGB(1.88, 2.02, 2.38);
    coreMat.depthWrite = false;
    this.iaiCoreBatch.mesh.userData.cineHdrBoost = [2.05, 2.20, 2.55];
    registerPostDofLayer(this.iaiCoreBatch.mesh);

    for (const rc of this.roofChunks) this.group.add(rc.mesh);
    this.group.add(
      this.sweepBeam,
      this.fxBatch.mesh,
      this.beamStripeBatch.mesh,
      this.boltHaloBatch.mesh,
      this.boltCoreBatch.mesh,
      this.boltLight,
      this.iaiGlowBatch.mesh,
      this.iaiOuterBatch.mesh,
      this.iaiCoreBatch.mesh,
    );
  }

  /** Match ambient darkening/flash tinting of unlit debris chunks during Cloud Punch. */
  setEnvTint(r: number, g: number, b: number) {
    (this.fxBatch.mesh.material as THREE.MeshBasicMaterial).color.setRGB(r, g, b);
  }

  reset() {
    for (const rc of this.roofChunks) {
      rc.mesh.visible = false;
      rc.released = false;
      rc.impacted = false;
      rc.vel.set(0, 0, 0);
      rc.rotVel.set(0, 0, 0);
    }
    this.roofShatterT = 0;
    this.sweepBeam.visible = false;
    this.clearTeles();
    this.debris = [];
    this.fxBatch.reset(); this.fxBatch.commit();
    this.beamStripeBatch.reset(); this.beamStripeBatch.commit();
    this.boltHaloBatch.reset(); this.boltHaloBatch.commit();
    this.boltCoreBatch.reset(); this.boltCoreBatch.commit();
    this.boltLight.intensity = 0;
    this.iaiGlowBatch.reset(); this.iaiGlowBatch.commit();
    this.iaiOuterBatch.reset(); this.iaiOuterBatch.commit();
    this.iaiCoreBatch.reset(); this.iaiCoreBatch.commit();
    this.setEnvTint(1, 1, 1);
    this.volClouds.clearCloudSlash();
    this.beat1State = 'idle';
    this.beat2State = 'idle';
    this.beat2BoltFired = false;
    this.beat2FlashAge = 99;
    this.beat3State = 'idle';
    this.beat3GroundSparksFired = false;
    this.beat4State = 'idle';
    this.beat3Hit = false;
    this.beat4Hit = false;
    this.beat3SplitT = 0;
    this.iaiSlashActive = false;
    this.iaiSlashAge = 0;
    this.heroAction = { kind: 'none' };
    this.bossStaggered = false;
    this.bossStaggerT = 0;
    this.heroCtrl.reset();
    this.bossCtrl.reset();
    audio.hum(0);
  }

  private clearTeles() {
    if (this.roofTele) { this.roofTele.dispose(); this.roofTele = null; }
    if (this.beamTele) { this.beamTele.dispose(); this.beamTele = null; }
    for (const t of this.fadingTeles) t.dispose();
    this.fadingTeles = [];
  }

  private flashAndRetireTele(t: Tele | null) {
    if (!t) return;
    t.flash();
    this.fadingTeles.push(t);
  }

  // ------------------------------------------------------------------ Beat 1 (2.75s): Sliding Roof Slab -> Dash
  onBeat1Enter() {
    this.beat1HitPos.copy(this.getHeroPos());
    this.beat1State = 'approach';
    cue('spQteCue', 0.95);
  }

  onBeat1Hit(move: { x: number; y: number }) {
    const start = this.getHeroPos().clone();
    this.beat1HitPos.copy(start);
    // Roof slides from NW (-0.52, -0.85) toward SE (+0.52, +0.85).
    // Safe direction defaults slightly North-East (+0.94, -0.34) into open central courtyard; honors player stick/WASD not pushing straight into NW roof!
    let dx = 0.94, dz = -0.34;
    const mLen = Math.hypot(move.x, move.y);
    if (mLen > 0.22) {
      const wx = move.x / mLen;
      const wz = -move.y / mLen; // screen +Y = North (-Z)
      // Dot against oncoming roof origin (-0.52, -0.85): reject only if pushing head-on into roof!
      if (wx * -0.52 + wz * -0.85 < 0.45) {
        dx = wx;
        dz = wz;
      }
    }
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const dashDist = 4.5;
    const tx = Math.max(PLAY.x0 + 2.2, Math.min(4.0, start.x + dx * dashDist));
    // Keep hero >= 8m south of Shi Lei (at z = -8.8) throughout Beats 1-3 regardless of player stick!
    const tz = Math.max(-0.6, Math.min(PLAY.z1 - 2.6, start.z + dz * dashDist));
    const to = V3(tx, 0, tz);
    const yaw = Math.atan2(to.x - start.x, to.z - start.z);

    this.heroAction = { kind: 'dash', age: 0, dur: 0.34, from: start.clone(), to: to.clone(), yaw, nextGhostT: 0.065, brakeKicked: false };
    this.heroCtrl.cloth.kick(-dx * 1.5, -0.25, -dz * 1.5);
    // Exact same dash visual language as normal combat (hero.ts: fxAfterimage + dustBlocks, zero fake cyan tables or dotted lines!)
    fxAfterimage(start.clone(), 1.85, 0x5a6aa8, { life: 0.24, w: 0.50, glow: 0.30 });
    dustBlocks(start.clone(), 6, V3(-dx, 0, -dz));
    fxRing(start.clone().setY(0.12), 0x8ad4ff, 1.45, { life: 0.28, width: 0.12, fill: 0.04 } as never);
    cue('dash', 0.92);
    cue('dodgeOk', 0.85);

    this.shatterRoofAt(start);
  }

  onBeat1Miss() {
    const at = this.getHeroPos().clone();
    this.beat1HitPos.copy(at);
    this.shatterRoofAt(at);
    this.triggerHurtRecoil(at, V3(2.4, 0, 1.2));
  }

  private shatterRoofAt(at: THREE.Vector3) {
    this.beat1State = 'shattered';
    this.roofShatterT = 0;
    this.flashAndRetireTele(this.roofTele);
    this.roofTele = null;
    cue('spRoofCrash', 0.56);
    shake(0.32 * TUNE.shake);
    // Launch the 5 recognizable roof chunks into staggered, accelerating 3D tumbles!
    const fallSpecs: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
      // [vx, vy, vz, rvx, rvy, rvz]
      [-2.4, -4.8,  2.2,  4.8, -1.6,  3.6],
      [-1.1, -6.2,  1.6,  5.6,  2.1, -4.2],
      [ 0.3, -7.4,  2.8,  6.2, -1.2,  2.8],
      [ 1.5, -5.4,  1.4, -4.6,  2.4, -5.0],
      [ 2.5, -3.8,  2.0,  5.2, -2.0, -4.4],
    ];
    for (let i = 0; i < this.roofChunks.length; i++) {
      const rc = this.roofChunks[i];
      const [vx, vy, vz, rvx, rvy, rvz] = fallSpecs[i];
      rc.released = false;
      rc.impacted = false;
      rc.vel.set(vx, vy, vz);
      rc.rotVel.set(rvx, rvy, rvz);
      rc.mesh.visible = true;
    }
    // Immediate ground impact dust & bouncing tile chips right where the leading eave strikes!
    fxSmoke(at.clone().setY(0.35), 0xb8a688, 12, { r: 1.8, spd: 2.6, up: 1.5, s: 0.72, life: 0.95, alpha: 0.44 });
    fxChips(at.clone().setY(0.45), [0x3d4759, 0x4b3121, 0x70809b, 0x7d261d], 14, { speed: 6.4, up: 4.5, size: 0.11, glow: 0.12 });
  }

  // ------------------------------------------------------------------ Beat 2 (5.35s): Ground-Sweeping Beam (East -> West) -> Agile Close-Up Hurdle Vault
  onBeat2Enter() {
    this.beat2BeamZ = this.getHeroPos().z;
    this.beat2State = 'approach';
    this.beat2FlashAge = 0;
    // Crisp oncoming-side lightning flash in the East clouds lighting the beam's top & oncoming West edge!
    const hx = this.getHeroPos().x;
    this.volClouds.flashAt(hx + 16.0, 14.0, this.beat2BeamZ - 6.0, 5.2, 42.0, 0.48);
    this.lightning.strike({
      from: V3(hx + 8.8, 17.5, this.beat2BeamZ - 3.2),
      to: V3(hx + 6.8, 1.2, this.beat2BeamZ - 1.8),
      seed: 5351,
      thickness: 0.095,
      branches: 2,
      restrikes: 1,
      screenFlash: false,
      sound: false,
      groundArcs: false,
      conduct: false,
      lightIntensity: 18.0,
    });
    cue('spQteCue', 0.95);
    cue('spBeamSweep', 0.95, -0.78);
  }

  onBeat2Hit() {
    const base = this.getHeroPos().clone();
    this.beat2State = 'passed';
    this.flashAndRetireTele(this.beamTele);
    this.beamTele = null;
    // Agile readable wuxia hurdle-vault (1.40m body lift + tucked knees -> feet cleanly clear the 0.88m beam while BOTH beam & boots stay framed!)
    this.heroAction = { kind: 'jump', age: 0, dur: 0.72, base: base.clone(), peakH: 1.40, landed: false };
    dustBlocks(base.clone(), 6);
    fxSmoke(base.clone().setY(0.22), 0xbca98c, 5, { r: 0.65, spd: 1.8, up: 0.9, s: 0.45, life: 0.55, alpha: 0.34 });
    fxRing(base.clone().setY(0.10), 0xd8ece4, 1.65, { life: 0.34, width: 0.14, fill: 0.04 } as never);
    cue('jump', 0.95);
  }

  onBeat2Miss() {
    const at = this.getHeroPos().clone();
    this.beat2State = 'passed';
    this.flashAndRetireTele(this.beamTele);
    this.beamTele = null;
    this.triggerHurtRecoil(at, V3(-2.6, 0, 0.5));
  }

  // ------------------------------------------------------------------ Beat 3 (7.05s): Overhead Cloud Lightning -> Upward Cleave Splitting into Two Ground-Striking Forks
  onBeat3Enter() {
    this.beat3Target.copy(this.getHeroPos());
    this.beat3State = 'hold_bolt';
    this.beat3BoltT = 0;
    this.volClouds.flashAt(this.beat3Target.x, 22, this.beat3Target.z - 6, 5.6, 44, 0.68);
    cue('spQteCue', 0.98);
  }

  onBeat3Hit() {
    const at = this.beat3Target.clone();
    this.beat3State = 'resolved';
    this.beat3Hit = true;
    this.beat3SplitT = 0.001;
    this.beat3GroundSparksFired = false;
    this.heroAction = { kind: 'cleave', age: 0, dur: 0.64, at: at.clone(), prevRoot: null, prevTip: null, arcFired: false };
    this.heroCtrl.cloth.kick(-1.5, -1.6, 2.4);

    // Crisp camera-facing upward katana slashArc ONLY (clean continuous crescent right across the bolt apex, zero stray vertical cubes!)
    slashArc.scaledArc({
      center: V3(at.x, 1.12, at.z - 0.18),
      yaw: Math.PI,
      radius: 1.24,
      cubeSize: 0.095,
      arcKind: 'up',
      palette: 'iai',
      life: 0.44,
      hdrMul: 1.32,
      steps: 34,
    });

    // Lightning cleaved cleanly ON her blade (y = 2.26m) into TWO diverging forks plunging down onto the terrace flagstones on BOTH sides!
    const apex = V3(at.x, 2.26, at.z - 0.25);
    const leftHit = V3(Math.max(PLAY.x0 + 1.2, at.x - 3.35), 0.10, Math.max(PLAY.z0 + 1.2, at.z - 1.55));
    const rightHit = V3(Math.min(PLAY.x1 - 1.2, at.x + 3.35), 0.10, Math.max(PLAY.z0 + 1.2, at.z - 1.55));
    this.lightning.strike({
      from: V3(at.x, 15.0, at.z - 0.65),
      to: apex.clone(),
      seed: 7301,
      thickness: 0.10,
      branches: 2,
      restrikes: 2,
      screenFlash: false,
      sound: false,
      groundArcs: false,
      conduct: false,
      lightIntensity: 18.0,
    });
    this.lightning.strike({
      from: apex.clone(),
      to: leftHit.clone(),
      seed: 7302,
      thickness: 0.085,
      branches: 2,
      restrikes: 2,
      screenFlash: false,
      sound: false,
      groundArcs: true,
      groundArcCount: 3,
      groundArcReach: 2.2,
      conduct: false,
      lightIntensity: 16.0,
    });
    this.lightning.strike({
      from: apex.clone(),
      to: rightHit.clone(),
      seed: 7303,
      thickness: 0.085,
      branches: 2,
      restrikes: 2,
      screenFlash: false,
      sound: false,
      groundArcs: true,
      groundArcCount: 3,
      groundArcReach: 2.2,
      conduct: false,
      lightIntensity: 16.0,
    });

    // Both flanking storm clouds ignite brightly from INSIDE + flash flare at blade split apex + twin ground impact sparks!
    this.volClouds.flashAt(at.x - 18.0, 12.0, at.z - 14.0, 6.0, 42.0, 0.58);
    this.volClouds.flashAt(at.x + 18.0, 12.0, at.z - 14.0, 6.0, 42.0, 0.58);

    fxFlare(apex, 0xb8dcff, 1.85, 0.22);
    fxSparks(apex, 0xfff4c4, 18, 7.2, { life: 0.44 });
    for (const hitPt of [leftHit, rightHit]) {
      fxSparks(hitPt.clone().setY(0.24), 0xffe896, 20, 7.4, { life: 0.56 });
      fxSparks(hitPt.clone().setY(0.28), 0xa8e0ff, 14, 6.2, { life: 0.46 });
      fxChips(hitPt.clone().setY(0.22), [0x7a7468, 0x565458, 0xc8d8f0], 8, { speed: 5.2, up: 4.0, size: 0.09, glow: 0.22 });
      fxRing(hitPt.clone().setY(0.12), 0xa8d8ff, 1.85, { life: 0.42, width: 0.16, fill: 0.06 } as never);
    }
    fxRing(at.clone().setY(0.14), 0xffe488, 2.0, { life: 0.36, width: 0.16, fill: 0.04 } as never);
    cue('spBoltSplit', 0.86);
    audio.playSetpiece('ub_sp_arc_zap_', { gain: 0.22, note: 'beat3_split_arc' });
    shake(0.32 * TUNE.shake);
  }

  onBeat3Miss() {
    const at = this.beat3Target.clone();
    this.beat3State = 'resolved';
    this.beat3Hit = false;
    this.lightning.strike({
      from: V3(at.x, 26.0, at.z - 0.6),
      to: V3(at.x, 0.2, at.z),
      seed: 7399,
      thickness: 0.30,
      branches: 3,
      restrikes: 2,
      screenFlash: false,
      sound: false,
      shakeAmt: 0.32,
      groundArcs: true,
      groundArcCount: 4,
      groundArcReach: 4.0,
      conduct: false,
      lightIntensity: 18.0,
    });
    cue('spThunderMid', 0.96, 1);
    this.triggerHurtRecoil(at, V3(-1.8, 0, 1.0));
  }

  // ------------------------------------------------------------------ Beat 4 (8.00 -> 8.40s): Hold 藏锋 -> Release 破势 Screen-Spanning 一闪
  onBeat4Prep() {
    this.beat4Target.copy(this.getHeroPos());
    this.beat4State = 'prep';
    this.heroAction = { kind: 'charge', age: 0, charge: 0, ready: false, at: this.beat4Target.clone() };
    this.volClouds.flashAt(-20.0, 42.0, -20.0, 4.6, 44.0, 0.65);
    cue('sheathe', 0.72);
  }

  onBeat4HoldProgress(charge: number, ready: boolean) {
    if (this.beat4State === 'prep' || this.beat4State === 'hold_bolt') {
      if (this.heroAction.kind === 'charge') {
        this.heroAction.charge = charge;
        this.heroAction.ready = ready;
      } else {
        this.heroAction = { kind: 'charge', age: 0, charge, ready, at: this.beat4Target.clone() };
      }
      audio.hum(charge > 0.02 ? charge : 0, ready ? 1 : 0);
    }
  }

  onBeat4Enter() {
    this.beat4Target.copy(this.getHeroPos());
    this.beat4State = 'hold_bolt';
    this.beat4BoltT = 0;
    this.volClouds.flashAt(-22.0, 46.0, -18.0, 5.8, 48.0, 0.65);
    cue('spQteCue', 1.0);
    audio.playSetpiece('ub_sp_thunder_near_', { gain: 0.55, pickIdx: 0, tag: 'beat4_thunder', note: 'beat4_poised_bolt' });
  }

  onBeat4Hit() {
    const at = this.beat4Target.clone();
    const bp = this.getBossPos() ?? V3(1.8, 0, -6.2);
    this.beat4State = 'resolved';
    this.beat4Hit = true;
    this.iaiSlashActive = true;
    this.iaiSlashAge = 0;
    this.bossStaggered = true;
    this.bossStaggerT = 0;

    // Direction from Hero toward Shi Lei so the screen-spanning 一闪 erupts DIRECTLY from her hand across the bolt & toward Shi Lei!
    let dx = bp.x - at.x;
    let dz = bp.z - at.z;
    const dLen = Math.hypot(dx, dz);
    if (dLen < 0.5) { dx = 0; dz = -1; }
    else { dx /= dLen; dz /= dLen; }
    this.iaiOrigin.set(at.x, 1.00, at.z);
    this.iaiDir.set(dx, 0, dz);

    // Explosive close-up iai step-through (~1.4m forward along slash axis -> keeps hero-boss spacing >= 5.0m even after hit!)
    const to = V3(
      Math.max(PLAY.x0 + 2.2, Math.min(PLAY.x1 - 2.2, at.x + dx * 1.40)),
      0,
      Math.max(PLAY.z0 + 2.4, Math.min(PLAY.z1 - 2.2, at.z + dz * 1.40)),
    );
    this.heroAction = { kind: 'iai', age: 0, dur: 1.05, from: at.clone(), to, nextGhostT: 0.03, brakeKicked: false };
    this.heroCtrl.cloth.kick(-dx * 1.4, 0.25, -dz * 1.4);
    this.bossCtrl.cloth.kick(dx * 2.4, 1.0, dz * 3.6);
    fxAfterimage(at.clone(), 1.88, 0xe8dec4, { life: 0.24, w: 0.52, glow: 0.36 });

    // 1. CONTINUOUS TAPERED SCREEN-SPANNING VOXEL 一闪 radiating straight from her blade!
    this.rebuildIaiSlash(0);
    this.onBeat4Flare?.();

    // 2. SEVERED COLOSSAL BOLT right in front of her (waist cut at y = 1.85m!): upper half recoils skyward, lower half shatters AWAY from the side camera toward Shi Lei!
    const cutPt = V3(at.x + dx * 2.8, 1.85, at.z + dz * 2.8);
    const rx = -dz, rz = dx;
    const awaySign = at.x > 3.5 ? 1 : -1; // strictly opposite the side close-up camera so arcs NEVER clip the lens!
    this.lightning.strike({
      from: V3(bp.x - 1.8, 22.0, bp.z - 1.5),
      to: V3(cutPt.x - dx * 0.2, cutPt.y + 1.8, cutPt.z - dz * 0.2),
      seed: 8401,
      thickness: 0.14,
      branches: 2,
      restrikes: 1,
      screenFlash: false,
      sound: false,
      groundArcs: false,
      conduct: false,
      lightIntensity: 12.0,
    });
    this.lightning.strike({
      from: cutPt.clone(),
      to: V3(cutPt.x + dx * 5.2 + rx * 3.5 * awaySign, 0.9, cutPt.z + dz * 5.2 + rz * 3.5 * awaySign),
      seed: 8402,
      thickness: 0.08,
      branches: 2,
      restrikes: 1,
      screenFlash: false,
      sound: false,
      groundArcs: false,
      conduct: false,
      lightIntensity: 8.0,
    });
    this.lightning.strike({
      from: cutPt.clone(),
      to: V3(cutPt.x + dx * 7.5 + rx * 6.5 * awaySign, 3.8, cutPt.z + dz * 7.5 + rz * 6.5 * awaySign),
      seed: 8403,
      thickness: 0.08,
      branches: 2,
      restrikes: 1,
      screenFlash: false,
      sound: false,
      groundArcs: false,
      conduct: false,
      lightIntensity: 8.0,
    });

    // 3. CLOUD SEA CARVED IN THE VOLUMETRIC CLOUD SHADER along her slash trajectory
    this.volClouds.triggerCloudSlash(at.x - dx * 8.0, at.z - dz * 8.0, at.x + dx * 95.0, at.z + dz * 95.0, 9.5, 0.26, 1.45, 2.20);
    this.volClouds.flashAt(bp.x, 6.0, bp.z - 24.0, 3.8, 42.0, 0.42);
    this.volClouds.flashAt(bp.x + dx * 45.0, 10.0, bp.z + dz * 45.0, 3.4, 46.0, 0.42);

    // 4. Shi Lei visibly rocked by poise-break sparks!
    fxSparks(V3(bp.x, 1.5, bp.z), 0xffe894, 24, 7.5, { life: 0.62 });
    fxChips(V3(bp.x, 1.5, bp.z), [0xffe078, 0xffffff, 0xc8a4ff], 14, { speed: 6.5, up: 4.5, size: 0.14, glow: 1.0 });
    fxRing(V3(bp.x, 0.20, bp.z), 0xffe488, 3.2, { life: 0.50, width: 0.24, fill: 0.08 } as never);

    audio.hum(0);
    audio.cutSetpieceTag('beat4_thunder', 0.10);
    cue('spSlashGiant', 1.0);
    shake(0.40 * TUNE.shake);
  }

  onBeat4Miss() {
    const at = this.beat4Target.clone();
    const bp = this.getBossPos() ?? V3(1.8, 0, -6.2);
    this.beat4State = 'resolved';
    this.beat4Hit = false;
    audio.hum(0);
    audio.cutSetpieceTag('beat4_thunder', 0.04);
    this.lightning.strike({
      from: V3(bp.x - 2.0, 28.0, bp.z - 2.0),
      to: V3(at.x, 0.2, at.z),
      seed: 8499,
      thickness: 0.46,
      branches: 4,
      restrikes: 2,
      screenFlash: false,
      sound: false,
      shakeAmt: 0.42,
      groundArcs: true,
      groundArcCount: 5,
      groundArcReach: 4.8,
      conduct: false,
      lightIntensity: 22.0,
    });
    audio.playSetpiece('ub_sp_thunder_near_', { gain: 0.82, pickIdx: 1, tag: 'beat4_miss_thunder', note: 'beat4_miss_near2' });
    this.triggerHurtRecoil(at, V3(-2.0, 0, 1.2));
  }

  private triggerHurtRecoil(from: THREE.Vector3, push: THREE.Vector3) {
    const to = V3(
      Math.max(PLAY.x0 + 1.8, Math.min(PLAY.x1 - 1.8, from.x + push.x)),
      0,
      Math.max(PLAY.z0 + 2.0, Math.min(PLAY.z1 - 2.0, from.z + push.z)),
    );
    this.heroAction = { kind: 'hurt', age: 0, dur: 0.52, from: from.clone(), to };
    this.heroCtrl.cloth.kick(-push.x * 1.4, 1.2, -push.z * 1.4);
    fxSparks(from.clone().setY(1.1), 0xff6a44, 22, 7.5, { life: 0.48 });
    fxRing(from.clone().setY(0.18), 0xff5238, 3.6, { life: 0.42, width: 0.30, fill: 0.08 } as never);
    cue('hurt', 0.95);
    shake(0.36 * TUNE.shake);
  }

  // ------------------------------------------------------------------ Per-Frame Update (runs on the shared slowed/resumed clock!)
  update(simDt: number, shiftT: number) {
    if (this.bossStaggered) this.bossStaggerT += simDt;
    // Always advance & auto-dispose fading ground telegraphs so no white ground band ever lingers!
    for (let i = this.fadingTeles.length - 1; i >= 0; i--) {
      const ft = this.fadingTeles[i];
      ft.update(simDt);
      if (ft.done) this.fadingTeles.splice(i, 1);
    }

    // ── Beat 1 Hazard Telegraph & 5-Chunk Cracking/Tumbling Han Roof Collapse (t = 2.36..2.75s approach -> staggered gravity tumble + brick shatter + soft smoke dust!)
    if (this.beat1State === 'idle' && shiftT >= 2.36 && shiftT < 2.95) {
      this.beat1State = 'approach';
      this.beat1HitPos.copy(this.getHeroPos());
      if (!this.roofTele) {
        this.roofTele = new Tele({ k: 'rect', len: 9.0, w: 5.8 }, { col: 0xf26c32 });
      }
    }
    if (this.beat1State === 'approach') {
      const u = clamp01((shiftT - 2.38) / (2.75 - 2.38));
      const easeU = u * u * (2.2 - 1.2 * u);
      const tgt = this.beat1HitPos;
      const sx = tgt.x - 4.8, sy = 9.2, sz = tgt.z - 8.2;
      const ex = tgt.x - 1.05, ey = 2.15, ez = tgt.z - 1.85;
      const basePos = V3(sx + (ex - sx) * easeU, sy + (ey - sy) * easeU, sz + (ez - sz) * easeU);
      const crackK = smooth(clamp01((u - 0.55) / 0.45));
      for (let i = 0; i < this.roofChunks.length; i++) {
        const rc = this.roofChunks[i];
        rc.mesh.visible = true;
        rc.mesh.position.set(
          basePos.x + rc.homeOff.x + rc.crackOff.x * crackK,
          basePos.y + rc.homeOff.y + rc.crackOff.y * crackK,
          basePos.z + rc.homeOff.z + rc.crackOff.z * crackK,
        );
        rc.mesh.rotation.set(
          0.42 + 0.14 * easeU + (i - 2) * 0.04 * crackK,
          0.32 + (i % 2 ? 0.05 : -0.05) * crackK,
          -0.20 - 0.08 * easeU + (i - 2) * 0.06 * crackK,
        );
      }
      if (this.roofTele) {
        const yaw = Math.atan2(tgt.x - sx, tgt.z - sz);
        this.roofTele.set(tgt.x - Math.sin(yaw) * 3.8, tgt.z - Math.cos(yaw) * 3.8, yaw, Math.min(0.84, Math.max(0.18, u * 0.84)), 0.42);
        this.roofTele.update(simDt);
      }
      // Small real tumbling tile chips ahead of the cracking roof (NEVER hovering flat slabs!)
      this.beat1TileAcc += simDt;
      if (this.beat1TileAcc >= 0.08 && u < 0.96) {
        this.beat1TileAcc = 0;
        fxChips(V3(tgt.x - 1.4 + (Math.random() - 0.5) * 2.6, 3.8 + Math.random() * 1.4, tgt.z - 2.0 + (Math.random() - 0.5) * 2.2), [0x3d4759, 0x70809b, 0x4b3121], 3, { speed: 2.8, up: -2.2, size: 0.10, glow: 0.08 });
      }
    } else if (this.beat1State === 'shattered') {
      this.roofShatterT += simDt;
      for (let i = 0; i < this.roofChunks.length; i++) {
        const rc = this.roofChunks[i];
        if (!rc.mesh.visible || rc.impacted) continue;
        if (!rc.released) {
          if (this.roofShatterT >= rc.delay) rc.released = true;
          else {
            // Even before full breakaway, each chunk is actively tilting & sliding downward!
            rc.mesh.position.y -= 2.4 * simDt;
            rc.mesh.rotation.x += rc.rotVel.x * 0.35 * simDt;
            continue;
          }
        }
        // Heavy downward acceleration + unmistakable 3D tumbling rotation!
        rc.vel.y -= 28.0 * simDt;
        rc.mesh.position.addScaledVector(rc.vel, simDt);
        rc.mesh.rotation.x += rc.rotVel.x * simDt;
        rc.mesh.rotation.y += rc.rotVel.y * simDt;
        rc.mesh.rotation.z += rc.rotVel.z * simDt;
        if (rc.mesh.position.y <= 0.34) {
          rc.impacted = true;
          rc.mesh.visible = false;
          const imp = rc.mesh.position.clone().setY(0.28);
          // Shatter into small tumbling voxel bricks + soft billowing smoke/dust cloud (air = soft smoke!)
          fxChips(imp, [0x3d4759, 0x4b3121, 0x70809b, 0x7d261d, 0x9c4824], 12, { speed: 6.2, up: 4.6, size: 0.11, glow: 0.10 });
          fxSmoke(imp.clone().setY(0.32), 0xbaa88c, 8, { r: 1.25, spd: 2.4, up: 1.4, s: 0.68, life: 0.90, alpha: 0.42 });
          shake(0.14 * TUNE.shake);
        }
      }
      if (this.roofTele) {
        this.roofTele.update(simDt);
        if (this.roofTele.done) this.roofTele = null;
      }
    } else if (this.roofTele) {
      this.roofTele.update(simDt);
      if (this.roofTele.done) this.roofTele = null;
    }

    // ── Beat 2 Hazard Telegraph & Low Sweeping Beam (East -> West, t = 5.14..5.35s: white floor warning stripes + oncoming East lightning edge highlight!)
    this.beamStripeBatch.reset();
    if (this.beat2FlashAge < 10) this.beat2FlashAge += simDt;
    if (this.beat2State === 'idle' && shiftT >= 5.12 && shiftT < 5.60) {
      this.beat2State = 'approach';
      this.beat2BeamZ = this.getHeroPos().z;
      this.beat2BeamX = this.getHeroPos().x + 10.2;
      this.beat2ScrapeAcc = 0;
      this.beat2BoltFired = false;
      this.beat2FlashAge = 0;
    }
    if (this.beat2State === 'approach' && shiftT < 6.40) {
      const u = clamp01((shiftT - 5.14) / (5.35 - 5.14));
      const hx = this.getHeroPos().x;
      if (!this.beat2BoltFired && shiftT >= 5.19) {
        this.beat2BoltFired = true;
        this.beat2FlashAge = 0;
        this.volClouds.flashAt(hx + 14.0, 15.0, this.beat2BeamZ - 4.0, 5.0, 42.0, 0.45);
        this.lightning.strike({
          from: V3(hx + 8.4, 17.0, this.beat2BeamZ - 2.6),
          to: V3(hx + 6.4, 0.9, this.beat2BeamZ - 1.2),
          seed: 5191,
          thickness: 0.09,
          branches: 2,
          restrikes: 1,
          screenFlash: false,
          sound: false,
          groundArcs: false,
          conduct: false,
          lightIntensity: 18.0,
        });
      }
      // Arrives from East (hx + 10.6) to ~3.45m east of hero at t = 5.35s, cleanly revealing the white floor warning stripes ahead of it!
      this.beat2BeamX = (hx + 10.6) + ((hx + 3.45) - (hx + 10.6)) * smooth(u);
      this.sweepBeam.visible = shiftT >= 5.16;
      this.sweepBeam.position.set(this.beat2BeamX, 0.38, this.beat2BeamZ);
      this.sweepBeam.rotation.set(0, -0.14, Math.sin(shiftT * 18) * 0.02);
      // Crisp bright WHITE HORIZONTAL JUMPABLE STRIPES light up on the dark slate floor AHEAD of the oncoming beam (between Hero & beam)!
      const stripeX0 = Math.max(PLAY.x0 + 0.8, hx - 1.50);
      const stripeX1 = Math.min(PLAY.x1 - 0.6, this.sweepBeam.visible ? this.beat2BeamX - 0.55 : hx + 8.0);
      if (stripeX1 > stripeX0 + 0.6) {
        const pulse = 0.90 + 0.12 * Math.sin(shiftT * 24);
        (this.beamStripeBatch.mesh.material as THREE.MeshBasicMaterial).color.setRGB(1.60 * pulse, 1.68 * pulse, 1.84 * pulse);
        for (const dz of [-2.4, -1.2, 0.0, 1.2, 2.4]) {
          const zRow = this.beat2BeamZ + dz;
          if (zRow < PLAY.z0 + 0.6 || zRow > PLAY.z1 - 0.6) continue;
          const thick = Math.abs(dz) < 0.4 ? 0.17 : 0.11;
          this.beamStripeBatch.pushBounds(stripeX0, 0.05, zRow - thick, stripeX1, 0.11, zRow + thick, 0xf6fbff, 0xffffff);
        }
        // Bright transverse leading edge line right ahead of the oncoming beam face so jump timing reads instantly!
        this.beamStripeBatch.pushBounds(stripeX1 - 0.22, 0.06, Math.max(PLAY.z0 + 0.6, this.beat2BeamZ - 2.8), stripeX1 + 0.04, 0.12, Math.min(PLAY.z1 - 0.6, this.beat2BeamZ + 2.8), 0xd8f0ff, 0xffffff);
      }
    } else if (this.beat2State === 'passed') {
      if (this.sweepBeam.visible) {
        // Sweeps briskly WESTWARD (-13.2 m/s) directly beneath her airborne boots at jump apex (age ~= 0.26s), then tumbles off the West cliff!
        this.beat2BeamX -= 13.2 * simDt;
        const offCliff = Math.max(0, (PLAY.x0 - 1.2) - this.beat2BeamX);
        this.sweepBeam.position.set(
          this.beat2BeamX,
          0.38 - offCliff * offCliff * 0.05,
          this.beat2BeamZ,
        );
        this.sweepBeam.rotation.set(0, -0.14, 0.05 + offCliff * 0.04);
        this.beat2ScrapeAcc += simDt;
        if (this.beat2ScrapeAcc >= 0.040 && this.beat2BeamX > PLAY.x0 - 1.0) {
          this.beat2ScrapeAcc = 0;
          fxSparks(V3(this.beat2BeamX - 0.4, 0.20, this.beat2BeamZ + (Math.random() - 0.5) * 3.2), 0xffd67a, 6, 4.8, { life: 0.34 });
        }
        if (this.beat2BeamX < -28) this.sweepBeam.visible = false;
      }
      if (this.beamTele) {
        this.beamTele.update(simDt);
        if (this.beamTele.done) this.beamTele = null;
      }
    }
    this.beamStripeBatch.commit();

    // Ensure Beat 1 roof chunks & Beat 2 sweeping beam are always retired before entering dark Cloud Punch (t >= 6.55)!
    if (shiftT >= 6.55) {
      for (const rc of this.roofChunks) rc.mesh.visible = false;
      if (this.sweepBeam.visible) this.sweepBeam.visible = false;
    }

    // ── Beat 3 Telegraph (t = 6.55..7.05s) & Poised Overhead Cloud Lightning
    if (this.beat3State === 'idle' && shiftT >= 6.55 && shiftT < 7.25) {
      this.beat3State = 'tele';
      this.beat3Target.copy(this.getHeroPos());
      this.volClouds.flashAt(this.beat3Target.x, 22.0, this.beat3Target.z - 5.0, 5.0, 42.0, 0.72);
    }
    if (this.beat3State === 'tele' || this.beat3State === 'hold_bolt') {
      this.beat3BoltT += simDt;
    }
    if (this.beat3SplitT > 0) {
      this.beat3SplitT += simDt;
      // Second wave of sizzling sparks erupting from BOTH ground impact spots so Beat 3 result frame is unmistakable!
      if (this.beat3Hit && !this.beat3GroundSparksFired && this.beat3SplitT >= 0.14) {
        this.beat3GroundSparksFired = true;
        const hits = this.beat3SplitImpacts();
        if (hits) {
          for (const hitPt of hits) {
            fxSparks(hitPt.clone().setY(0.26), 0xffe488, 18, 6.8, { life: 0.50 });
            fxSparks(hitPt.clone().setY(0.32), 0xa8e0ff, 12, 5.6, { life: 0.42 });
          }
        }
      }
      if (this.beat3SplitT > 0.62) this.beat3SplitT = 0;
    }

    // ── Beat 4 Prep (8.00s) & Colossal Poised Lightning (8.40s)
    if (this.beat4State === 'hold_bolt') {
      this.beat4BoltT += simDt;
    }

    // ── Step Hero QTE Action
    this.stepHeroAction(simDt, shiftT);

    // ── Rebuild Batches (Debris, Poised Jagged Light-Bolts + Local Lighting, Continuous Beat-4 一闪 + Glow)
    this.rebuildDebris(simDt);
    this.rebuildSuperBolts(shiftT);
    this.rebuildIaiSlash(simDt);
  }

  private stepHeroAction(dt: number, shiftT: number) {
    const act = this.heroAction;
    if (act.kind === 'none') return;

    if (act.kind === 'dash') {
      act.age += dt;
      const u = clamp01(act.age / act.dur);
      // 0..0.13: grounded weight-back anticipation; 0.13..0.76: explosive snap-out dash; 0.76..1.0: planted front-foot brake!
      let e = 0;
      if (u <= 0.13) {
        const a = u / 0.13;
        e = -0.022 * Math.sin(a * Math.PI);
      } else if (u <= 0.76) {
        const s = (u - 0.13) / (0.76 - 0.13);
        e = 1 - Math.pow(1 - s, 2.6);
      } else {
        e = 1;
      }
      const x = act.from.x + (act.to.x - act.from.x) * e;
      const z = act.from.z + (act.to.z - act.from.z) * e;
      this.placeHero(x, z);
      if (act.age >= act.nextGhostT && u >= 0.15 && u < 0.72) {
        act.nextGhostT += 0.042;
        fxAfterimage(V3(x, 0, z), 1.85, 0x5a6aa8, { life: 0.22, w: 0.48, glow: 0.28 });
      }
      if (!act.brakeKicked && u >= 0.70) {
        act.brakeKicked = true;
        const dx = act.to.x - act.from.x, dz = act.to.z - act.from.z;
        const dL = Math.hypot(dx, dz) || 1;
        // Deceleration whip: ribbons & white ponytail fling FORWARD over her shoulder on sudden stop!
        this.heroCtrl.cloth.kick((dx / dL) * 5.2, 0.55, (dz / dL) * 5.2);
        dustBlocks(V3(x, 0, z), 4);
      }
      if (u >= 1) {
        this.heroAction = { kind: 'none' };
      }
    } else if (act.kind === 'jump') {
      act.age += dt;
      const u = clamp01(act.age / act.dur);
      if (!act.landed && u >= 0.75) {
        act.landed = true;
        // Real combat landing dust + soft smoke puff right on boot touchdown (u = 0.75 = 0.54s)!
        dustBlocks(act.base.clone(), 8);
        fxRing(act.base.clone().setY(0.12), 0xd8f0e4, 2.2, { life: 0.36, width: 0.16, fill: 0.05 } as never);
        fxSmoke(act.base.clone().setY(0.24), 0xc4b494, 8, { r: 1.4, spd: 2.8, up: 1.0, s: 0.52, life: 0.65, alpha: 0.38 });
        this.heroCtrl.cloth.kick(1.2, -3.2, 0.4);
        cue('land', 0.95);
        shake(0.24 * TUNE.shake);
      }
      if (u >= 1) this.heroAction = { kind: 'none' };
    } else if (act.kind === 'cleave') {
      act.age += dt;
      // Drive her ACTUAL blade-attached slashArc.bladeStep directly off her real sword bone during the upward swing!
      const ha = this.getHeroActor?.();
      const bladeBone = ha?.bones.blade ?? ha?.bones.weapon;
      if (ha && bladeBone && act.age < 0.34) {
        ha.root.updateMatrixWorld(true);
        const rootW = new THREE.Vector3();
        const tipW = new THREE.Vector3(0, 0, 1.35);
        bladeBone.getWorldPosition(rootW);
        bladeBone.localToWorld(tipW);
        if (act.prevRoot && act.prevTip) {
          slashArc.bladeStep(act.prevRoot, act.prevTip, rootW, tipW, 'k5');
        }
        act.prevRoot = rootW;
        act.prevTip = tipW;
      }
      if (act.age >= act.dur) this.heroAction = { kind: 'none' };
    } else if (act.kind === 'charge') {
      act.age += dt;
      // Real combat 藏锋 gather motes pulled into her crouched hip/hilt!
      this.chargePulseAcc += dt;
      if (this.chargePulseAcc >= 0.10 && act.charge > 0.04) {
        this.chargePulseAcc = 0;
        const hip = V3(act.at.x - 0.15, 0.78, act.at.z - 0.12);
        fxGather(hip, act.ready ? 0xfff4c8 : 0xe8b648, { r: 1.05 - 0.35 * act.charge, n: 5, life: 0.26, size: 0.055 });
        if (act.ready) fxFlare(hip, 0xfff6d0, 0.55, 0.14);
      }
    } else if (act.kind === 'iai') {
      act.age += dt;
      const u = clamp01(act.age / 0.16);
      const e = 1 - Math.pow(1 - u, 3);
      const x = act.from.x + (act.to.x - act.from.x) * e;
      const z = act.from.z + (act.to.z - act.from.z) * e;
      this.placeHero(x, z);
      if (act.age >= act.nextGhostT && u < 0.85) {
        act.nextGhostT += 0.04;
        fxAfterimage(V3(x, 0, z), 1.88, 0xe8dec4, { life: 0.22, w: 0.50, glow: 0.34 });
      }
      if (!act.brakeKicked && u >= 0.72) {
        act.brakeKicked = true;
        // Sharp front-foot brake deceleration: ribbons keep flying forward around her shoulders, peak into an S-curve, then swing back & settle!
        this.heroCtrl.cloth.kick(this.iaiDir.x * 6.0, 0.65, this.iaiDir.z * 6.0);
      }
      if (act.age >= act.dur) this.heroAction = { kind: 'none' };
    } else if (act.kind === 'hurt') {
      act.age += dt;
      const u = clamp01(act.age / act.dur);
      const e = 1 - Math.pow(1 - u, 2.4);
      this.placeHero(
        act.from.x + (act.to.x - act.from.x) * e,
        act.from.z + (act.to.z - act.from.z) * e,
      );
      if (u >= 1) this.heroAction = { kind: 'none' };
    }
    void shiftT;
  }

  private rebuildDebris(dt: number) {
    this.fxBatch.reset();
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.age += dt;
      d.vy -= 18.0 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.y < d.hy) {
        d.y = d.hy;
        d.vy = Math.abs(d.vy) * 0.28;
        d.vx *= 0.72;
        d.vz *= 0.72;
      }
      if (d.age >= d.life) {
        this.debris.splice(i, 1);
        continue;
      }
      const k = d.age / d.life;
      const s = k < 0.65 ? 1.0 : Math.max(0.15, 1.0 - (k - 0.65) / 0.35);
      this.fxBatch.push(d.x, d.y, d.z, d.hx * s, d.hy * s, d.hz * s, d.col, d.topCol);
    }
    this.fxBatch.commit();
  }

  /** Push a natural jagged light-bolt (razor-thin core + soft additive electric glow halo) into boltHaloBatch / boltCoreBatch! */
  private pushJaggedBolt(
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    coreHalf: number,
    seed: number,
    branches: number,
    haloCol: number,
    coreCol: number,
    power = 1.0,
  ) {
    const segs = buildJaggedBoltSegs(V3(x0, y0, z0), V3(x1, y1, z1), seed, branches);
    const tierW = (t: number) => t === 0 ? 1.05 : t === 1 ? 0.78 : t === 2 ? 0.54 : t === 3 ? 0.36 : 0.18;
    for (const s of segs) {
      const cw = Math.max(0.015, coreHalf * tierW(s.tier));
      const hw = cw * 5.6;
      this.boltHaloBatch.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, hw, hw * 0.88, haloCol, 0.78 * power);
      this.boltCoreBatch.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, cw, cw * 0.85, coreCol, 1.38 * power);
    }
  }

  private rebuildSuperBolts(shiftT: number) {
    this.boltHaloBatch.reset();
    this.boltCoreBatch.reset();
    this.boltLight.intensity = 0;
    const flick = Math.floor(shiftT * 18);

    // Beat 2: Focused directional cool light on the oncoming West-Upper face of the dark beam (zero floor whiteout!)
    if ((this.beat2State === 'approach' || this.beat2State === 'passed') && this.sweepBeam.visible && shiftT < 6.50) {
      const f = this.beat2FlashPower();
      this.boltLight.color.setHex(0x64b8ff);
      this.boltLight.distance = 16;
      this.boltLight.position.set(this.beat2BeamX - 1.1, 1.85, this.beat2BeamZ + 0.65);
      this.boltLight.intensity = 4.2 + f * 9.5;
    }

    // Beat 3: Precursor & Poised Jagged Cloud Lightning plunging straight down directly above Hero's hat!
    if (this.beat3State === 'tele' || this.beat3State === 'hold_bolt') {
      const at = this.beat3Target;
      const u = this.beat3State === 'hold_bolt' ? 1.0 : clamp01((shiftT - 6.55) / 0.50);
      const tipY = this.beat3State === 'hold_bolt' ? 2.18 : (5.4 - 3.15 * u);
      const cw = this.beat3State === 'hold_bolt' ? 0.064 : 0.038 + 0.026 * u;
      this.pushJaggedBolt(at.x, 14.8, at.z - 0.65, at.x, tipY, at.z - 0.18, cw, 31 + (flick % 4), 3, 0x6ea6ff, 0xffffff, 1.12);
      this.boltLight.color.setHex(0x6ec0ff);
      this.boltLight.distance = 18;
      this.boltLight.position.set(at.x, tipY + 0.65, at.z - 0.25);
      this.boltLight.intensity = this.beat3State === 'hold_bolt' ? 11.5 : 5.0 + 6.0 * u;
    }

    // Beat 3 HIT: Clean two-fork split right on her blade (y = 2.26m), diverging LEFT & RIGHT down onto the stone flagstones!
    if (this.beat3Hit && this.beat3SplitT > 0 && this.beat3SplitT < 0.60) {
      const at = this.beat3Target;
      const decay = 1.0 - this.beat3SplitT / 0.60;
      const cw = 0.052 * (0.45 + 0.55 * decay);
      const apexY = 2.26;
      const lx = Math.max(PLAY.x0 + 1.2, at.x - 3.35);
      const rx = Math.min(PLAY.x1 - 1.2, at.x + 3.35);
      const gz = Math.max(PLAY.z0 + 1.2, at.z - 1.55);
      this.pushJaggedBolt(at.x, 14.8, at.z - 0.65, at.x, apexY, at.z - 0.25, cw, 73, 2, 0x72a8ff, 0xffffff, decay * 1.1);
      this.pushJaggedBolt(at.x, apexY, at.z - 0.25, lx, 0.12, gz, cw * 0.90, 74, 2, 0x7cb6ff, 0xffffff, decay * 1.1);
      this.pushJaggedBolt(at.x, apexY, at.z - 0.25, rx, 0.12, gz, cw * 0.90, 75, 2, 0x7cb6ff, 0xffffff, decay * 1.1);
      this.boltLight.color.setHex(0x76c6ff);
      this.boltLight.distance = 20;
      this.boltLight.position.set(at.x, apexY + 0.35, at.z - 0.35);
      this.boltLight.intensity = 13.5 * decay;
    }

    // Beat 4: Prep precursor + Jagged Super-Bolt plunging between Shi Lei & crouched Hero (thin blazing core + soft electric glow + dramatic local rim light!)
    if (this.beat4State === 'prep' || this.beat4State === 'hold_bolt') {
      const at = this.beat4Target;
      const bp = this.getBossPos() ?? V3(1.0, 0, -5.0);
      const isHold = this.beat4State === 'hold_bolt';
      const u = isHold ? 1.0 : clamp01((shiftT - 8.00) / 0.40);
      const midX = at.x * 0.52 + bp.x * 0.48;
      const midZ = at.z * 0.52 + bp.z * 0.48;
      const tipY = isHold ? 2.40 : (20.0 - 16.5 * u);
      const cw = isHold ? 0.072 : 0.036 + 0.036 * u;
      this.pushJaggedBolt(bp.x - 1.2, 22.0, bp.z - 1.0, midX, tipY, midZ, cw, 84 + (flick % 4), 4, 0x7090ff, 0xffffff, 1.0);
      this.boltLight.color.setHex(0xc2dcff);
      this.boltLight.distance = 24;
      this.boltLight.position.set(midX, tipY + 0.9, midZ);
      this.boltLight.intensity = isHold ? 18.0 : 10.0 * u;
    }

    this.boltHaloBatch.commit();
    this.boltCoreBatch.commit();
  }

  /**
   * Beat 4 climax 一闪: ONE continuous, connected screen-spanning blade flash originating DIRECTLY from her blade
   * across the side close-up, thickest through the severed bolt and razor-tapered at both ends, wrapped in soft optical glow!
   */
  private rebuildIaiSlash(dt: number) {
    this.iaiGlowBatch.reset();
    this.iaiOuterBatch.reset();
    this.iaiCoreBatch.reset();
    if (!this.iaiSlashActive) {
      this.iaiGlowBatch.commit();
      this.iaiOuterBatch.commit();
      this.iaiCoreBatch.commit();
      return;
    }
    this.iaiSlashAge += dt;
    const totalDur = 0.86;
    if (this.iaiSlashAge >= totalDur) {
      this.iaiSlashActive = false;
      this.iaiGlowBatch.commit();
      this.iaiOuterBatch.commit();
      this.iaiCoreBatch.commit();
      return;
    }

    const age = this.iaiSlashAge;
    const headU = clamp01(0.72 + (age / 0.045) * 0.28);
    const decayU = clamp01((age - 0.14) / (totalDur - 0.14));
    const tailTrim = decayU > 0.25 ? ((decayU - 0.25) / 0.75) * 0.24 : 0.0;
    const uStart = tailTrim;
    const uEnd = Math.min(headU, 1.0 - tailTrim * 0.85);
    if (uEnd <= uStart + 0.01) {
      this.iaiGlowBatch.commit();
      this.iaiOuterBatch.commit();
      this.iaiCoreBatch.commit();
      return;
    }

    const thickK = age < 0.09
      ? 1.0 - (age / 0.09) * 0.08
      : age < 0.24
        ? 0.92 - smooth((age - 0.09) / 0.15) * 0.56
        : Math.max(0.05, 0.36 * Math.pow(1.0 - (age - 0.24) / (totalDur - 0.24), 1.35));

    const brightK = age < 0.08
      ? 1.18
      : age < 0.22
        ? 1.18 - smooth((age - 0.08) / 0.14) * 0.42
        : Math.max(0.14, 0.76 * Math.pow(1.0 - (age - 0.22) / (totalDur - 0.22), 1.15));

    const outerMat = this.iaiOuterBatch.mesh.material as THREE.MeshBasicMaterial;
    const coreMat = this.iaiCoreBatch.mesh.material as THREE.MeshBasicMaterial;
    const outerBright = brightK * (age < 0.22 ? 1.0 : Math.max(0.10, 1.0 - (age - 0.22) / 0.60));
    outerMat.color.setRGB(1.48 * outerBright, 1.12 * outerBright, 0.62 * outerBright);
    coreMat.color.setRGB(1.88 * brightK, 2.02 * brightK, 2.38 * brightK);

    // Radiates directly FROM her drawn blade tip forward along iaiDir (never crossing behind her head/cheek!)
    const ox = this.iaiOrigin.x, oy = this.iaiOrigin.y, oz = this.iaiOrigin.z;
    const dx = this.iaiDir.x, dz = this.iaiDir.z;
    const xA = ox + dx * 0.42, yA = oy - 0.04, zA = oz + dz * 0.42;
    const xB = ox + dx * 18.0, yB = oy + 0.72, zB = oz + dz * 18.0;
    const rx = -dz, rz = dx; // perpendicular toward side close-up camera
    const sideSign = ox > 3.5 ? -1 : 1;

    // Soft additive optical glow ribbon hugging the slash axis!
    const gStartX = xA + (xB - xA) * uStart, gStartY = yA + (yB - yA) * uStart, gStartZ = zA + (zB - zA) * uStart;
    const gMidU = (uStart + uEnd) * 0.42;
    const gMidX = xA + (xB - xA) * gMidU, gMidY = yA + (yB - yA) * gMidU, gMidZ = zA + (zB - zA) * gMidU;
    const gEndX = xA + (xB - xA) * uEnd, gEndY = yA + (yB - yA) * uEnd, gEndZ = zA + (zB - zA) * uEnd;
    const glowW = 0.62 * (0.45 + 0.55 * thickK);
    this.iaiGlowBatch.pushSeg(gStartX, gStartY, gStartZ, gMidX, gMidY, gMidZ, glowW * 0.35, glowW, 0xffd27a, 0.72 * brightK);
    this.iaiGlowBatch.pushSeg(gMidX, gMidY, gMidZ, gEndX, gEndY, gEndZ, glowW, glowW * 0.22, 0xffd27a, 0.72 * brightK);

    const segs = 64;
    const segSpan = Math.hypot(xB - xA, zB - zA) / segs;
    const segStepY = Math.abs((yB - yA) / segs);
    const outerCol = 0xffdca0;
    const outerRim = 0xffe8ba;
    const coreCol  = 0xeef7ff;
    const coreHi   = 0xffffff;

    for (let i = 0; i < segs; i++) {
      const u0 = i / segs;
      const u1 = (i + 1) / segs;
      if (u1 < uStart || u0 > uEnd) continue;
      const um = (u0 + u1) * 0.5;

      const sinEnv = Math.sin(clamp01((um - uStart) / Math.max(0.05, uEnd - uStart)) * Math.PI);
      const midBelly = 0.72 + 0.55 * Math.exp(-Math.pow((um - 0.24) / 0.24, 2));
      const sweepTip = headU < 0.99 ? clamp01((headU - um) / 0.10) : 1.0;
      const profile = Math.pow(sinEnv, 1.15) * midBelly * (0.25 + 0.75 * sweepTip);
      if (profile < 0.04) continue;

      const px = xA + (xB - xA) * um;
      const py = yA + (yB - yA) * um;
      const pz = zA + (zB - zA) * um;
      const hx = Math.max(0.11, Math.abs(dx) * segSpan * 0.74 + 0.06);
      const hz = Math.max(0.11, Math.abs(dz) * segSpan * 0.74 + 0.06);

      const hyOuter = Math.max(segStepY * 0.55, (0.02 + 0.15 * profile) * thickK);
      if (outerBright > 0.14) {
        this.iaiOuterBatch.push(px, py, pz, hx, hyOuter, hz, outerCol, outerRim);
      }

      const hyCore = Math.max(segStepY * 0.38, (0.014 + 0.075 * profile) * Math.max(thickK, 0.10));
      this.iaiCoreBatch.push(px + rx * 0.12 * sideSign, py, pz + rz * 0.12 * sideSign, hx * 0.92, hyCore, hz * 0.92, coreCol, coreHi);
    }

    this.iaiGlowBatch.commit();
    this.iaiOuterBatch.commit();
    this.iaiCoreBatch.commit();
  }

  /** Apply cinematic multi-stage hero QTE choreography with zero-pop blending & physical spring cloth (returns true if handled). */
  applyHeroPose(a: BattleActor, shiftT: number): boolean {
    const act = this.heroAction;
    if (act.kind === 'none') return false;

    if (act.kind === 'dash') {
      const u = clamp01(act.age / act.dur);
      const pose = sampleCineTrack(a, HERO_DASH_TRACK, u, this.heroPoseWork);
      pose.yaw = act.yaw;
      applyBreathOverlay(pose, shiftT, { amp: u > 0.80 ? 0.8 : 0.2 });
      this.heroCtrl.apply(a, 'qte_dash', pose, shiftT, {
        blendDur: 0.055,
        clothEnv: {
          wind: V3(-1.05, 0, 0.55),
          updraft: 0.7,
          gustAmp: 0.22,
          airborne: u > 0.14 && u < 0.66,
        },
      });
      return true;
    }

    if (act.kind === 'jump') {
      const y = TempleQteChoreo.evalJumpArc(act.age, act.dur, act.peakH);
      const u = clamp01(act.age / act.dur);
      const pose = sampleCineTrack(a, HERO_JUMP_TRACK, u, this.heroPoseWork);
      pose.bodyPos[1] = y;
      pose.yaw = Math.PI * 0.44; // face East-South-East toward oncoming beam & 3/4 to camera
      applyBreathOverlay(pose, shiftT, { amp: u > 0.78 ? 0.85 : 0.25 });
      const inAir = u > 0.11 && u < 0.75;
      this.heroCtrl.apply(a, 'qte_jump', pose, shiftT, {
        blendDur: 0.06,
        clothEnv: {
          wind: V3(-1.20, 0, 0.25),
          updraft: inAir ? 0.45 : 1.0,
          gustAmp: 0.24,
          airborne: inAir,
          freeAir: u > 0.44 && u < 0.74,
        },
      });
      return true;
    }

    if (act.kind === 'cleave') {
      const u = clamp01(act.age / act.dur);
      const pose = sampleCineTrack(a, HERO_CLEAVE_TRACK, u, this.heroPoseWork);
      pose.yaw = Math.PI;
      // Subtle blade-tip tremor right as the blade locks into zanshin (u = 0.68..0.88), then calm stillness + exhale!
      const trem = (u > 0.66 && u < 0.90) ? 0.032 * Math.sin(((u - 0.66) / 0.24) * Math.PI) : 0;
      applyBreathOverlay(pose, shiftT, {
        period: 2.2,
        amp: u > 0.68 ? 1.1 : 0.25,
        bladeTremor: trem,
      });
      this.heroCtrl.apply(a, 'qte_cleave', pose, shiftT, {
        blendDur: 0.06,
        clothEnv: {
          wind: V3(-1.10, 0, 0.55),
          updraft: 1.0,
          gustAmp: 0.25,
          airborne: u > 0.22 && u < 0.44,
        },
      });
      return true;
    }

    if (act.kind === 'charge') {
      const bp = this.getBossPos() ?? V3(1.8, 0, -6.2);
      const c = smooth(act.charge);
      // Continuous subtle tightening even while holding early so silhouette keeps evolving cleanly
      const creep = clamp01(c * 0.92 + Math.min(0.08, act.age * 0.14));
      const pose = sampleCineTrack(a, HERO_CHARGE_TRACK, creep, this.heroPoseWork);
      pose.yaw = Math.atan2(bp.x - act.at.x, bp.z - act.at.z);
      // Slow tense breath with pause; once fully charged (ready), body locks taut steel while ONLY ribbons blow in storm!
      applyBreathOverlay(pose, shiftT, {
        period: 3.8,
        amp: act.ready ? 0.08 : 0.65 * (1 - 0.55 * c),
      });
      this.heroCtrl.apply(a, 'qte_charge', pose, shiftT, {
        blendDur: 0.09,
        clothEnv: {
          wind: V3(-1.25, 0.05, 0.65),
          updraft: 0.45,
          gustAmp: 0.28,
        },
      });
      return true;
    }

    if (act.kind === 'iai') {
      const u = clamp01(act.age / act.dur);
      const pose = sampleCineTrack(a, HERO_IAI_TRACK, u, this.heroPoseWork);
      const baseYaw = Math.atan2(this.iaiDir.x, this.iaiDir.z);
      // Subtle yaw carry during peak slash follow-through, settling smoothly back toward Shi Lei
      pose.yaw = baseYaw + 0.30 * (1 - smooth(clamp01((u - 0.42) / 0.50)));
      const postTrem = (u > 0.20 && u < 0.46) ? 0.024 * (1 - (u - 0.20) / 0.26) : 0;
      applyBreathOverlay(pose, shiftT, {
        period: 2.8,
        amp: u > 0.52 ? 1.05 : 0.22,
        bladeTremor: postTrem,
      });
      // Calm post-slash cross-breeze (NO strong backward wind wall!) so her brake inertia carries ribbons forward around her shoulders then settles gently!
      const calm = smooth(clamp01((u - 0.14) / 0.45));
      this.heroCtrl.apply(a, 'qte_iai', pose, shiftT, {
        blendDur: 0.055,
        clothEnv: {
          wind: V3(-0.78 * (1 - 0.38 * calm), 0.0, 0.22 * (1 - 0.55 * calm)),
          updraft: 0.22 * (1 - u),
          gustAmp: 0.22,
        },
      });
      return true;
    }

    if (act.kind === 'hurt') {
      const u = clamp01(act.age / act.dur);
      const pose = sampleCineTrack(a, HERO_HURT_TRACK, u, this.heroPoseWork);
      pose.yaw = Math.PI;
      applyBreathOverlay(pose, shiftT, { amp: u > 0.65 ? 0.9 : 0.2 });
      this.heroCtrl.apply(a, 'qte_hurt', pose, shiftT, {
        blendDur: 0.05,
        clothEnv: {
          wind: V3(-1.05, 0.08, 0.65),
          updraft: 0.85,
          gustAmp: 0.26,
          airborne: u < 0.35,
        },
      });
      return true;
    }
    return false;
  }

  /** Apply cinematic staggered recoil & buckled-knee panting to Shi Lei after Beat 4 一闪 hits (smoothly standing back up on push-back)! */
  applyBossStaggerPose(a: BattleActor, shiftT = 8.5): boolean {
    if (!this.bossStaggered) return false;
    const isRecovering = shiftT >= 9.85;
    let pose = this.bossPoseWork;
    if (isRecovering) {
      const ru = clamp01((shiftT - 9.85) / 0.75);
      pose = sampleCineTrack(a, BOSS_RECOVER_TRACK, ru, this.bossPoseWork);
      applyBreathOverlay(pose, shiftT, { period: 1.4, amp: 1.4 * (1 - ru * 0.5) });
    } else {
      pose = sampleCineTrack(a, BOSS_STAGGER_TRACK, Math.min(1.40, this.bossStaggerT), this.bossPoseWork);
      // Heavy labored panting once buckled onto knee (bossStaggerT > 0.52s)!
      const pantK = smooth(clamp01((this.bossStaggerT - 0.45) / 0.28));
      applyBreathOverlay(pose, shiftT, { period: 0.92, amp: 2.4 * pantK });
    }
    const exitWeight = shiftT > 10.46 ? 1 - smooth((shiftT - 10.46) / 0.14) : 1;
    this.bossCtrl.apply(a, isRecovering ? 'boss_recover' : 'boss_stagger', pose, shiftT, {
      blendDur: isRecovering ? 0.10 : 0.06,
      exitWeight,
      clothEnv: {
        wind: V3(-1.05, 0.04, 0.55),
        updraft: 0.35,
        gustAmp: 0.28,
      },
    });
    return true;
  }

  dispose() {
    this.reset();
    unregisterPostDofLayer(this.boltHaloBatch.mesh);
    unregisterPostDofLayer(this.boltCoreBatch.mesh);
    unregisterPostDofLayer(this.iaiGlowBatch.mesh);
    unregisterPostDofLayer(this.iaiOuterBatch.mesh);
    unregisterPostDofLayer(this.iaiCoreBatch.mesh);
    this.fxBatch.dispose();
    this.beamStripeBatch.dispose();
    this.boltHaloBatch.dispose();
    this.boltCoreBatch.dispose();
    this.iaiGlowBatch.dispose();
    this.iaiOuterBatch.dispose();
    this.iaiCoreBatch.dispose();
    for (const g of [...this.roofChunks.map(r => r.mesh), this.sweepBeam]) {
      g.traverse(o => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          const m = o.material;
          if (Array.isArray(m)) m.forEach(x => x.dispose());
          else m.dispose();
        }
      });
    }
    this.group.parent?.remove(this.group);
  }
}
