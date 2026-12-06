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
import { VoxelBoxBatch, type LightningSystem } from './elementFx';
import type { VolumetricCloudSystem } from '../look/volumetricClouds';
import { registerPostDofLayer, unregisterPostDofLayer } from '../look/cineLens';
import { fxChips, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { cue } from '../../audio/cues';
import { audio } from '../../audio/audio';
import { shake } from '../engine/clock';
import { TUNE } from './tune';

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

/** Beat 1 Hazard: Crisp Han slate-tile roof slab with warm timber rafters & fire-lit amber leading rim (~5.4m wide, scaled for close-up!). */
function buildQteRoofSlab(): THREE.Group {
  const w = new VoxWorld(0.18, true);
  // Warm timber rafters underneath
  w.box(-14, 0, -8, 14, 1, 8, 0x6b4a35);
  for (let x = -12; x <= 12; x += 6) w.box(x, -1, -8, x + 1, 0, 8, 0x8a6347);
  // Slate blue-grey tiled roof deck + crisp raised tile ridges
  w.box(-15, 2, -9, 15, 3, 9, 0x4a5568);
  for (let x = -14; x <= 14; x += 3) w.box(x, 4, -9, x, 4, 9, 0x74849e);
  // Upper stepped ridge beam
  w.box(-14, 4, -3, 14, 6, 3, 0x3b4456);
  w.box(-14, 6, -1, 14, 7, 1, 0x8e9db5);
  // Ember-lit amber leading edge facing the hero so it pops unmistakably without neon flatness
  w.box(-15, 2, 8, 15, 3, 9, 0xd86428, 1);
  w.box(-14, 4, 3, 14, 5, 4, 0xb84620, 1);
  const g = finishVox(w, 1.32);
  g.name = 'qteRoofSlab';
  g.visible = false;
  return g;
}

/** Beat 2 Hazard: Heavy dark charred Han temple tie-beam (~8.6m long, ~0.88m tall, floor-hugging) with vermilion lacquer ends, riveted iron clamping hoops & firelight catch on one side — zero neon progress-bar strip! */
function buildQteSweepBeam(): THREE.Group {
  const w = new VoxWorld(0.14, true);
  // Heavy dark rough-hewn timber beam running along Z (sweeps West -X -> East +X hugging the flagstones)
  // Cross-section: X -3..+3 (~0.98m wide), Y -3..+3 (~0.88m tall), Z -30..+30 (~8.4m long)
  w.box(-3, -3, -29, 3, 2, 29, 0x342218);      // deep dark weathered timber core
  w.box(-3,  2, -29, 3, 3, 29, 0x4b3222);      // weathered upper grain face
  w.box(-3, -3, -29, 3, -2, 29, 0x22150e);     // dark shadowed underside
  // Carved timber grain recesses along the visible East/West faces so it reads unmistakably as heavy wood
  for (const gy of [-1, 1]) {
    w.box( 3, gy, -22,  3, gy, 22, 0x261810);
    w.box(-3, gy, -22, -3, gy, 22, 0x241710);
  }
  // Subtle firelight catch strictly on the North/fire-facing upper bevel (shaded wood, NOT emissive!)
  w.box(-2,  2, -29,  3,  3, -12, 0x6e4328);
  w.box( 2,  1, -28,  3,  2,  26, 0x663e25);
  // Vermilion lacquer temple collar sleeves on BOTH ends (clearly collapsed from the main hall!)
  for (const [z0, z1] of [[-29, -20], [20, 29]] as const) {
    w.box(-3, -3, z0, 3, 3, z1, 0x7a2119);
    w.box(-3,  2, z0, 3, 3, z1, 0x982d23);
    w.box(-3, -3, z0, 3, -2, z1, 0x521510);
  }
  // Jagged splintered broken timber beam ends protruding past the lacquer sleeves (N & S caps)
  w.box(-2, -2,  29, 2, 2,  32, 0x4e3423);
  w.box(-1,  0,  32, 2, 2,  34, 0x6b4830);
  w.box(-2, -2, -32, 2, 2, -29, 0x4e3423);
  w.box(-2, -1, -34, 1, 1, -32, 0x6b4830);
  // Tiny restrained ember cracks ONLY at the splintered broken end (never a glowing bar!)
  w.box(-1,  0, -34, 0, 1, -33, 0xd85a1c, 1);
  w.box( 0, -1,  33, 1, 0,  34, 0xc84818, 1);
  // Heavy forged dark-iron clamping hoops with steel rivets on BOTH ends & mid-joints
  for (const bz of [-26, -19, -7, 7, 19, 26]) {
    w.box(-4, -3, bz - 1, 4, 3, bz + 1, 0x252b33);
    w.box(-4,  3, bz - 1, 4, 3, bz + 1, 0x3b444f);
    // Forged steel rivet studs along the iron hoop
    w.box( 4,  1, bz, 4,  1, bz, 0x737e8c);
    w.box( 4, -1, bz, 4, -1, bz, 0x737e8c);
    w.box(-4,  1, bz, -4, 1, bz, 0x687380);
  }
  // Broken temple dougong mortise-and-tenon bracket stubs at BOTH ends (clear of hero's center vault path!)
  for (const [z0, z1] of [[-23, -18], [18, 23]] as const) {
    w.box(-4, 3, z0, 4, 6, z1, 0x6c1e18);
    w.box(-3, 6, z0, 3, 7, z1, 0x2a313a);
    w.box(-2, 7, z0 + 1, 2, 8, z1 - 1, 0x4a3122);
  }

  const g = finishVox(w, 1.05);
  g.name = 'qteSweepBeam';
  g.visible = false;
  return g;
}

interface VoxelGhost {
  x: number;
  y: number;
  z: number;
  yaw: number;
  tiltX: number;
  age: number;
  life: number;
  col: number;
  hiCol: number;
  scale: number;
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
  | { kind: 'dash'; age: number; dur: number; from: THREE.Vector3; to: THREE.Vector3; yaw: number; nextGhostT: number }
  | { kind: 'jump'; age: number; dur: number; base: THREE.Vector3; peakH: number; landed: boolean; nextGhostT: number }
  | { kind: 'cleave'; age: number; dur: number; at: THREE.Vector3 }
  | { kind: 'charge'; charge: number; ready: boolean; at: THREE.Vector3 }
  | { kind: 'iai'; age: number; dur: number; from: THREE.Vector3; to: THREE.Vector3 }
  | { kind: 'hurt'; age: number; dur: number; from: THREE.Vector3; to: THREE.Vector3 };

export class TempleQteChoreo {
  readonly group = new THREE.Group();
  private roofSlab: THREE.Group;
  private sweepBeam: THREE.Group;
  private ghostBatch: VoxelBoxBatch;
  private fxBatch: VoxelBoxBatch;
  private boltBatch: VoxelBoxBatch;
  private beamStripeBatch: VoxelBoxBatch;
  private iaiOuterBatch: VoxelBoxBatch;
  private iaiCoreBatch: VoxelBoxBatch;

  private ghosts: VoxelGhost[] = [];
  private debris: DebrisChunk[] = [];
  private roofTele: Tele | null = null;
  private beamTele: Tele | null = null;
  private fadingTeles: Tele[] = [];

  // Beat states
  private beat1State: 'idle' | 'approach' | 'shattered' = 'idle';
  private beat1HitPos = V3(-4.8, 0, 0.2);
  private beat1TileAcc = 0;

  private beat2State: 'idle' | 'approach' | 'passed' = 'idle';
  private beat2BeamX = -20;
  private beat2BeamZ = 1.2;
  private beat2ScrapeAcc = 0;

  private beat3State: 'idle' | 'tele' | 'hold_bolt' | 'resolved' = 'idle';
  private beat3BoltT = 0;
  private beat3Target = V3(2.8, 0, 1.2);
  private beat3SplitT = 0;
  private beat3Hit = false;

  private beat4State: 'idle' | 'prep' | 'hold_bolt' | 'resolved' = 'idle';
  private beat4BoltT = 0;
  private beat4Target = V3(2.8, 0, 1.2);
  private beat4Hit = false;
  private iaiSlashActive = false;
  private iaiSlashAge = 0;
  private iaiOrigin = V3(0, 1.2, 0);
  private iaiDir = V3(0, 0, -1);
  private chargePulseAcc = 0;

  /** Current high-visibility hero QTE choreography overriding default idle ascent pose. */
  heroAction: HeroQteAction = { kind: 'none' };
  /** True after Beat 4 hit: makes Shi Lei stagger/reel during Hero Hold! */
  bossStaggered = false;
  bossStaggerT = 0;

  /** True once Beat 4 has resolved (hit or miss), signalling the camera cut to Hero's side close-up. */
  isBeat4Resolved(): boolean { return this.beat4State === 'resolved'; }
  /** True while Beat 3's split lightning is shocking Shi Lei. */
  isBeat3Shocking(): boolean { return this.beat3Hit && this.beat3SplitT > 0 && this.beat3SplitT < 0.72; }
  /** Current Beat 3 split elapsed time (seconds) for boss shock reaction. */
  beat3ShockAge(): number { return this.beat3SplitT; }
  /** Live Beat 2 jump altitude (metres) so the low camera lifts cleanly with her vault. */
  heroJumpY(): number {
    if (this.heroAction.kind !== 'jump') return 0;
    const u = clamp01(this.heroAction.age / this.heroAction.dur);
    return 4 * this.heroAction.peakH * u * (1 - u);
  }

  constructor(
    private lightning: LightningSystem,
    private volClouds: VolumetricCloudSystem,
    private getHeroPos: () => THREE.Vector3,
    private placeHero: (x: number, z: number) => void,
    private getBossPos: () => THREE.Vector3 | null,
    private onBeat4Flare?: () => void,
  ) {
    this.group.name = 'templeQteChoreo';
    this.roofSlab = buildQteRoofSlab();
    this.sweepBeam = buildQteSweepBeam();

    // Emissive HDR voxel afterimage & charge-aura batch (crisp & visible from 30..230m!)
    this.ghostBatch = new VoxelBoxBatch(220, {
      name: 'templeQteGhosts',
      emissive: true,
      shade: true,
      toneMapped: false,
      renderOrder: 15,
    });
    (this.ghostBatch.mesh.material as THREE.MeshBasicMaterial).color.setRGB(1.45, 1.55, 1.75);

    // Shaded architectural debris + shockwave voxel collar batch
    this.fxBatch = new VoxelBoxBatch(240, {
      name: 'templeQteDebris',
      emissive: false,
      shade: true,
      toneMapped: true,
      renderOrder: 12,
    });

    // Post-DOF HDR super-bolt batch for Beat 3 & Beat 4 poised lightning (crisp violet-white core, zero close-up whiteout!)
    this.boltBatch = new VoxelBoxBatch(220, {
      name: 'templeQteSuperBolt',
      emissive: true,
      shade: false,
      toneMapped: false,
      renderOrder: 16,
    });
    (this.boltBatch.mesh.material as THREE.MeshBasicMaterial).color.setRGB(1.42, 1.38, 1.88);
    this.boltBatch.mesh.userData.cineHdrBoost = [1.55, 1.50, 2.05];
    registerPostDofLayer(this.boltBatch.mesh);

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
    (this.beamStripeBatch.mesh.material as THREE.MeshBasicMaterial).color.setRGB(1.65, 1.72, 1.85);

    // Beat 4 Post-DOF continuous tapered voxel blade flash:
    //   - Outer pale-gold halo casing (connected overlapping axis-aligned voxel bars, thickest at center, razor-tapered at both tips!)
    //   - Inner cold-white razor core (drawn cleanly on top in Post-DOF with full halation & anamorphic flare!)
    this.iaiOuterBatch = new VoxelBoxBatch(180, {
      name: 'templeQteIaiOuter',
      emissive: true,
      shade: false,
      toneMapped: false,
      renderOrder: 17,
    });
    const outerMat = this.iaiOuterBatch.mesh.material as THREE.MeshBasicMaterial;
    outerMat.color.setRGB(1.52, 1.15, 0.64);
    outerMat.depthWrite = false;
    this.iaiOuterBatch.mesh.userData.cineHdrBoost = [1.65, 1.24, 0.72];
    registerPostDofLayer(this.iaiOuterBatch.mesh);

    this.iaiCoreBatch = new VoxelBoxBatch(180, {
      name: 'templeQteIaiCore',
      emissive: true,
      shade: false,
      toneMapped: false,
      renderOrder: 18,
    });
    const coreMat = this.iaiCoreBatch.mesh.material as THREE.MeshBasicMaterial;
    coreMat.color.setRGB(1.92, 2.06, 2.42);
    coreMat.depthWrite = false;
    this.iaiCoreBatch.mesh.userData.cineHdrBoost = [2.10, 2.25, 2.60];
    registerPostDofLayer(this.iaiCoreBatch.mesh);

    this.group.add(
      this.roofSlab,
      this.sweepBeam,
      this.ghostBatch.mesh,
      this.fxBatch.mesh,
      this.beamStripeBatch.mesh,
      this.boltBatch.mesh,
      this.iaiOuterBatch.mesh,
      this.iaiCoreBatch.mesh,
    );
  }

  /** Match ambient darkening/flash tinting of unlit debris chunks during Cloud Punch. */
  setEnvTint(r: number, g: number, b: number) {
    (this.fxBatch.mesh.material as THREE.MeshBasicMaterial).color.setRGB(r, g, b);
  }

  reset() {
    this.roofSlab.visible = false;
    this.sweepBeam.visible = false;
    this.clearTeles();
    this.ghosts = [];
    this.debris = [];
    this.ghostBatch.reset(); this.ghostBatch.commit();
    this.fxBatch.reset(); this.fxBatch.commit();
    this.beamStripeBatch.reset(); this.beamStripeBatch.commit();
    this.boltBatch.reset(); this.boltBatch.commit();
    this.iaiOuterBatch.reset(); this.iaiOuterBatch.commit();
    this.iaiCoreBatch.reset(); this.iaiCoreBatch.commit();
    this.setEnvTint(1, 1, 1);
    this.volClouds.clearCloudSlash();
    this.beat1State = 'idle';
    this.beat2State = 'idle';
    this.beat3State = 'idle';
    this.beat4State = 'idle';
    this.beat3Hit = false;
    this.beat4Hit = false;
    this.beat3SplitT = 0;
    this.iaiSlashActive = false;
    this.iaiSlashAge = 0;
    this.heroAction = { kind: 'none' };
    this.bossStaggered = false;
    this.bossStaggerT = 0;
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

    this.heroAction = { kind: 'dash', age: 0, dur: 0.36, from: start.clone(), to: to.clone(), yaw, nextGhostT: 0 };
    // Close-up calibrated crisp cyan-white dash wake (forceful, not oversized!)
    slashArc.scaledLine({
      a: V3(start.x, 0.96, start.z),
      b: V3(to.x, 0.96, to.z),
      cubeSize: 0.12,
      palette: 'dcut',
      life: 0.38,
      hdrMul: 1.28,
      steps: 24,
    });
    slashArc.scaledLine({
      a: V3(start.x, 0.56, start.z),
      b: V3(to.x, 0.56, to.z),
      cubeSize: 0.08,
      palette: 'light',
      life: 0.30,
      hdrMul: 1.18,
      steps: 20,
    });
    this.spawnGhost(start.x, 0, start.z, yaw, 0.52, 0x80dcff, 0xe8fbff, 0.28, 0.56);
    fxRing(start.clone().setY(0.14), 0x8ae8ff, 1.85, { life: 0.34, width: 0.14, fill: 0.05 } as never);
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
    this.roofSlab.visible = false;
    this.flashAndRetireTele(this.roofTele);
    this.roofTele = null;
    cue('spRoofCrash', 0.56);
    shake(0.32 * TUNE.shake);
    fxRing(at.clone().setY(0.16), 0xf0a058, 2.8, { life: 0.46, width: 0.22, fill: 0.06 } as never);
    fxSmoke(at.clone().setY(0.40), 0xb8a484, 12, { r: 2.0, spd: 2.8, up: 1.4, s: 0.62, life: 0.85 });
    fxChips(at.clone().setY(0.65), [0x4a5568, 0x6b4a35, 0xe08444, 0xb5a78f], 16, { speed: 6.2, up: 4.2, size: 0.12 });
    // Burst 18 crisp voxel tile & burning rafter chunks scaled cleanly for close-up
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + (i % 3) * 0.2;
      const spd = 3.4 + (i % 5) * 1.4;
      const isTile = i % 3 !== 0;
      const isEmber = i % 5 === 0;
      this.debris.push({
        x: at.x + Math.cos(a) * 0.85,
        y: 0.65 + (i % 4) * 0.32,
        z: at.z + Math.sin(a) * 0.85,
        vx: Math.cos(a) * spd,
        vy: 4.0 + (i % 4) * 1.7,
        vz: Math.sin(a) * spd,
        hx: isTile ? 0.28 : 0.44,
        hy: isTile ? 0.10 : 0.14,
        hz: isTile ? 0.24 : 0.14,
        age: 0,
        life: 0.95 + (i % 3) * 0.22,
        col: isEmber ? 0xdc6428 : isTile ? 0x4a5568 : 0x6b4a35,
        topCol: isEmber ? 0xffc864 : isTile ? 0x7686a0 : 0x8e6648,
      });
    }
  }

  // ------------------------------------------------------------------ Beat 2 (5.35s): Ground-Sweeping Beam -> Agile Close-Up Somersault Vault
  onBeat2Enter() {
    this.beat2BeamZ = this.getHeroPos().z;
    this.beat2State = 'approach';
    cue('spQteCue', 0.95);
    cue('spBeamSweep', 0.95, -0.78);
  }

  onBeat2Hit() {
    const base = this.getHeroPos().clone();
    this.beat2State = 'passed';
    this.flashAndRetireTele(this.beamTele);
    this.beamTele = null;
    // Agile martial-arts somersault vault (2.85m peak, 0.78s hang time -> cleanly clears the ~0.95m beam in close-up!)
    this.heroAction = { kind: 'jump', age: 0, dur: 0.78, base: base.clone(), peakH: 2.85, landed: false, nextGhostT: 99 };
    // Crisp close-up wind-jade vault arc (real 3D body reads cleanly without opaque ghost boxes!)
    slashArc.scaledArc({
      center: V3(base.x, 0.95, base.z),
      yaw: -Math.PI * 0.5,
      radius: 2.05,
      cubeSize: 0.14,
      arcKind: 'up',
      palette: 'swoop',
      life: 0.52,
      hdrMul: 1.38,
      steps: 20,
    });
    fxRing(base.clone().setY(0.14), 0x9cf8d2, 2.2, { life: 0.42, width: 0.18, fill: 0.08 } as never);
    cue('jump', 0.95);
  }

  onBeat2Miss() {
    const at = this.getHeroPos().clone();
    this.beat2State = 'passed';
    this.flashAndRetireTele(this.beamTele);
    this.beamTele = null;
    this.triggerHurtRecoil(at, V3(3.0, 0, 0.5));
  }

  // ------------------------------------------------------------------ Beat 3 (7.05s): Cloud Lightning -> Upward Cleave Splitting into 「人」
  onBeat3Enter() {
    this.beat3Target.copy(this.getHeroPos());
    this.beat3State = 'hold_bolt';
    this.beat3BoltT = 0;
    this.volClouds.flashAt(this.beat3Target.x, 28, this.beat3Target.z - 8, 4.8, 42, 0.65);
    cue('spQteCue', 0.98);
  }

  onBeat3Hit() {
    const at = this.beat3Target.clone();
    this.beat3State = 'resolved';
    this.beat3Hit = true;
    this.beat3SplitT = 0.001;
    this.heroAction = { kind: 'cleave', age: 0, dur: 0.58, at: at.clone() };

    // Fierce close-up upward voxel blade arc originating directly from her sword swing!
    slashArc.scaledArc({
      center: V3(at.x, 1.32, at.z),
      yaw: Math.PI,
      radius: 2.35,
      cubeSize: 0.14,
      arcKind: 'up',
      palette: 'heavy',
      life: 0.48,
      hdrMul: 1.48,
      steps: 26,
    });
    slashArc.scaledArc({
      center: V3(at.x, 1.48, at.z),
      yaw: Math.PI,
      radius: 1.85,
      cubeSize: 0.11,
      arcKind: 'up',
      palette: 'iai',
      life: 0.38,
      hdrMul: 1.60,
      steps: 22,
    });

    // Close-up 「人」-SHAPE SPLIT right above her blade (y = 2.70m): crisp razor-sharp forked bolts diverging left & right behind/above her (never clipping the lens!)
    const apex = V3(at.x, 2.70, at.z - 0.55);
    this.lightning.strike({
      from: V3(at.x, 18.0, at.z - 1.2),
      to: apex.clone(),
      seed: 7301,
      thickness: 0.10,
      branches: 2,
      restrikes: 2,
      screenFlash: false,
      sound: false,
      groundArcs: false,
      conduct: false,
      lightIntensity: 10.0,
    });
    this.lightning.strike({
      from: apex.clone(),
      to: V3(at.x - 10.0, 4.4, at.z - 5.5),
      seed: 7302,
      thickness: 0.09,
      branches: 2,
      restrikes: 2,
      screenFlash: false,
      sound: false,
      groundArcs: false,
      conduct: false,
      lightIntensity: 10.0,
    });
    this.lightning.strike({
      from: apex.clone(),
      to: V3(at.x + 10.0, 4.4, at.z - 5.5),
      seed: 7303,
      thickness: 0.09,
      branches: 2,
      restrikes: 2,
      screenFlash: false,
      sound: false,
      groundArcs: false,
      conduct: false,
      lightIntensity: 10.0,
    });

    // Both flanking storm clouds ignite brightly from INSIDE!
    this.volClouds.flashAt(at.x - 24.0, 10.0, at.z - 16.0, 5.8, 42.0, 0.58);
    this.volClouds.flashAt(at.x + 24.0, 10.0, at.z - 16.0, 5.8, 42.0, 0.58);

    fxSparks(apex, 0xfff4c4, 22, 8.0, { life: 0.52 });
    fxRing(at.clone().setY(0.18), 0xffe488, 2.5, { life: 0.44, width: 0.20, fill: 0.06 } as never);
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
    this.heroAction = { kind: 'charge', charge: 0, ready: false, at: this.beat4Target.clone() };
    this.volClouds.flashAt(-20.0, 42.0, -20.0, 4.6, 44.0, 0.65);
    cue('sheathe', 0.72);
  }

  onBeat4HoldProgress(charge: number, ready: boolean) {
    if (this.beat4State === 'prep' || this.beat4State === 'hold_bolt') {
      this.heroAction = { kind: 'charge', charge, ready, at: this.beat4Target.clone() };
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
    this.iaiOrigin.set(at.x, 1.18, at.z);
    this.iaiDir.set(dx, 0, dz);

    // Explosive close-up iai step-through (~1.4m forward along slash axis -> keeps hero-boss spacing >= 5.0m even after hit!)
    const to = V3(
      Math.max(PLAY.x0 + 2.2, Math.min(PLAY.x1 - 2.2, at.x + dx * 1.40)),
      0,
      Math.max(PLAY.z0 + 2.4, Math.min(PLAY.z1 - 2.2, at.z + dz * 1.40)),
    );
    this.heroAction = { kind: 'iai', age: 0, dur: 1.05, from: at.clone(), to };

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
    fxSparks(from.clone().setY(1.1), 0xff6a44, 22, 7.5, { life: 0.48 });
    fxRing(from.clone().setY(0.18), 0xff5238, 3.6, { life: 0.42, width: 0.30, fill: 0.08 } as never);
    cue('hurt', 0.95);
    shake(0.36 * TUNE.shake);
  }

  private spawnGhost(x: number, y: number, z: number, yaw: number, tiltX: number, col: number, hiCol: number, life: number, scale = 1.0) {
    if (this.ghosts.length >= 22) this.ghosts.shift();
    this.ghosts.push({ x, y, z, yaw, tiltX, age: 0, life, col, hiCol, scale });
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

    // ── Beat 1 Hazard Telegraph & Approach (t = 2.05..2.75s -> stays poised in slowmo until hit/miss!)
    if (this.beat1State === 'idle' && shiftT >= 2.05 && shiftT < 2.95) {
      this.beat1State = 'approach';
      this.beat1HitPos.copy(this.getHeroPos());
      if (!this.roofTele) {
        this.roofTele = new Tele({ k: 'rect', len: 9.0, w: 5.8 }, { col: 0xf26c32 });
      }
    }
    if (this.beat1State === 'approach') {
      const u = clamp01((shiftT - 2.08) / (2.75 - 2.08));
      const easeU = u * u * (2.2 - 1.2 * u); // accelerating slide
      const tgt = this.beat1HitPos;
      // Slides down from NW hall eaves straight down behind Hero's back in her front-3/4 close-up!
      const sx = tgt.x - 4.8, sy = 7.4, sz = tgt.z - 8.2;
      const ex = tgt.x - 1.05, ey = 1.92, ez = tgt.z - 1.85;
      this.roofSlab.visible = true;
      this.roofSlab.position.set(sx + (ex - sx) * easeU, sy + (ey - sy) * easeU, sz + (ez - sz) * easeU);
      this.roofSlab.rotation.set(0.42 + 0.14 * easeU, 0.32, -0.20 - 0.08 * easeU);
      if (this.roofTele) {
        const yaw = Math.atan2(tgt.x - sx, tgt.z - sz);
        this.roofTele.set(tgt.x - Math.sin(yaw) * 3.8, tgt.z - Math.cos(yaw) * 3.8, yaw, Math.min(0.84, Math.max(0.18, u * 0.84)), 0.42);
        this.roofTele.update(simDt);
      }
      // Precursor falling roof tiles ahead of the sliding slab
      this.beat1TileAcc += simDt;
      if (this.beat1TileAcc >= 0.055 && u < 0.96) {
        this.beat1TileAcc = 0;
        const rx = tgt.x + (Math.random() - 0.5) * 3.2;
        const rz = tgt.z + (Math.random() - 0.5) * 2.6;
        this.debris.push({
          x: rx - 1.2,
          y: 3.6 + Math.random() * 2.0,
          z: rz - 1.8,
          vx: 1.5 + Math.random() * 1.4,
          vy: -6.0 - Math.random() * 3.0,
          vz: 2.0 + Math.random() * 1.6,
          hx: 0.20, hy: 0.07, hz: 0.18,
          age: 0, life: 0.72,
          col: 0x4a5568, topCol: 0x7a8ca6,
        });
      }
    } else if (this.roofTele) {
      this.roofTele.update(simDt);
      if (this.roofTele.done) this.roofTele = null;
    }

    // ── Beat 2 Hazard Telegraph & Low Sweeping Beam (t = 4.55..5.35s -> white floor stripes precede dark timber beam cleanly!)
    this.beamStripeBatch.reset();
    if (this.beat2State === 'idle' && shiftT >= 4.55 && shiftT < 5.60) {
      this.beat2State = 'approach';
      this.beat2BeamZ = this.getHeroPos().z;
      this.beat2BeamX = this.getHeroPos().x - 13.5;
      this.beat2ScrapeAcc = 0;
    }
    if (this.beat2State === 'approach' && shiftT < 6.40) {
      const u = clamp01((shiftT - 4.62) / (5.35 - 4.62));
      const hx = this.getHeroPos().x;
      // Arrives from West (hx - 13.5) to ~2.55m west of hero at t = 5.35s, visibly skimming the flagstones!
      this.beat2BeamX = (hx - 13.5) + ((hx - 2.55) - (hx - 13.5)) * smooth(u);
      this.sweepBeam.visible = shiftT >= 4.82;
      this.sweepBeam.position.set(this.beat2BeamX, 0.46, this.beat2BeamZ);
      this.sweepBeam.rotation.set(0, 0.04, Math.sin(shiftT * 18) * 0.025);
      // Crisp bright WHITE HORIZONTAL JUMPABLE STRIPES light up on the stone floor BEFORE the dark beam arrives, clearly separated from the beam!
      const stripeX0 = Math.max(PLAY.x0 + 0.6, this.sweepBeam.visible ? this.beat2BeamX + 0.72 : hx - 9.5);
      const stripeX1 = Math.min(PLAY.x1 - 0.6, hx + 5.2);
      if (stripeX1 > stripeX0 + 0.8) {
        const pulse = 0.86 + 0.14 * Math.sin(shiftT * 22);
        (this.beamStripeBatch.mesh.material as THREE.MeshBasicMaterial).color.setRGB(1.55 * pulse, 1.62 * pulse, 1.74 * pulse);
        for (const dz of [-2.4, -1.2, 0.0, 1.2, 2.4]) {
          const zRow = this.beat2BeamZ + dz;
          if (zRow < PLAY.z0 + 0.6 || zRow > PLAY.z1 - 0.6) continue;
          const thick = Math.abs(dz) < 0.4 ? 0.16 : 0.10;
          this.beamStripeBatch.pushBounds(stripeX0, 0.04, zRow - thick, stripeX1, 0.11, zRow + thick, 0xf8fbff, 0xffffff);
        }
      }
    } else if (this.beat2State === 'passed') {
      if (this.sweepBeam.visible) {
        // Sweeps briskly (13.5 m/s) directly beneath her airborne somersault, then tumbles off the East cliff!
        this.beat2BeamX += 13.5 * simDt;
        const offCliff = Math.max(0, this.beat2BeamX - (PLAY.x1 + 1.2));
        this.sweepBeam.position.set(
          this.beat2BeamX,
          0.46 - offCliff * offCliff * 0.05,
          this.beat2BeamZ,
        );
        this.sweepBeam.rotation.set(0, 0.04, -0.05 - offCliff * 0.04);
        this.beat2ScrapeAcc += simDt;
        if (this.beat2ScrapeAcc >= 0.045 && this.beat2BeamX < PLAY.x1 + 1.0) {
          this.beat2ScrapeAcc = 0;
          fxSparks(V3(this.beat2BeamX + 0.5, 0.20, this.beat2BeamZ + (Math.random() - 0.5) * 3.6), 0xffd27a, 5, 4.5, { life: 0.28 });
        }
        if (this.beat2BeamX > 28) this.sweepBeam.visible = false;
      }
      if (this.beamTele) {
        this.beamTele.update(simDt);
        if (this.beamTele.done) this.beamTele = null;
      }
    }
    this.beamStripeBatch.commit();

    // Ensure Beat 1 roof slab & Beat 2 sweeping beam are always retired before entering dark Cloud Punch (t >= 6.85)!
    if (shiftT >= 6.85) {
      if (this.roofSlab.visible) this.roofSlab.visible = false;
      if (this.sweepBeam.visible) this.sweepBeam.visible = false;
    }

    // ── Beat 3 Telegraph (t = 6.50..7.05s) & Poised Overhead Cloud Lightning
    if (this.beat3State === 'idle' && shiftT >= 6.50 && shiftT < 7.25) {
      this.beat3State = 'tele';
      this.beat3Target.copy(this.getHeroPos());
      this.volClouds.flashAt(this.beat3Target.x, 30.0, this.beat3Target.z - 6.0, 4.2, 40.0, 0.70);
    }
    if (this.beat3State === 'tele' || this.beat3State === 'hold_bolt') {
      this.beat3BoltT += simDt;
    }
    if (this.beat3SplitT > 0) {
      this.beat3SplitT += simDt;
      if (this.beat3SplitT > 0.58) this.beat3SplitT = 0;
    }

    // ── Beat 4 Prep (8.00s) & Colossal Poised Lightning (8.40s)
    if (this.beat4State === 'hold_bolt') {
      this.beat4BoltT += simDt;
    }

    // ── Step Hero QTE Action
    this.stepHeroAction(simDt, shiftT);

    // ── Rebuild Voxel Batches (Ghosts, Debris, Poised Super-Bolts, Continuous Beat-4 一闪)
    this.rebuildGhosts(simDt);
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
      const e = 1 - Math.pow(1 - u, 3); // brisk snap-out dash!
      const x = act.from.x + (act.to.x - act.from.x) * e;
      const z = act.from.z + (act.to.z - act.from.z) * e;
      this.placeHero(x, z);
      if (act.age >= act.nextGhostT && u < 0.78) {
        act.nextGhostT += 0.075;
        this.spawnGhost(x, 0.04, z, act.yaw, 0.45, 0x70dcff, 0xe8fbff, 0.24, 0.52);
      }
      if (u >= 1) this.heroAction = { kind: 'none' };
    } else if (act.kind === 'jump') {
      act.age += dt;
      const u = clamp01(act.age / act.dur);
      const y = 4 * act.peakH * u * (1 - u);
      if (act.age >= act.nextGhostT && u < 0.88) {
        act.nextGhostT += 0.11;
        this.spawnGhost(act.base.x, y, act.base.z, -Math.PI * 0.45, u * Math.PI * 2, 0x80f4c4, 0xf2fff8, 0.38, 0.86);
      }
      if (!act.landed && u >= 0.96) {
        act.landed = true;
        // Crisp close-up landing shockwave & stone dust ring!
        fxRing(act.base.clone().setY(0.14), 0xd8fff0, 2.8, { life: 0.44, width: 0.22, fill: 0.08 } as never);
        fxRing(act.base.clone().setY(0.18), 0xffe896, 1.85, { life: 0.34, width: 0.16, fill: 0.05 } as never);
        fxSmoke(act.base.clone().setY(0.28), 0xc8b896, 10, { r: 1.8, spd: 3.4, up: 1.2, s: 0.56, life: 0.68 });
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          this.debris.push({
            x: act.base.x + Math.cos(a) * 0.75,
            y: 0.22,
            z: act.base.z + Math.sin(a) * 0.75,
            vx: Math.cos(a) * 6.2,
            vy: 1.8,
            vz: Math.sin(a) * 6.2,
            hx: 0.18, hy: 0.09, hz: 0.18,
            age: 0, life: 0.38,
            col: 0xd4f8e8, topCol: 0xffffff,
          });
        }
        cue('land', 0.95);
        shake(0.24 * TUNE.shake);
      }
      if (u >= 1) this.heroAction = { kind: 'none' };
    } else if (act.kind === 'cleave') {
      act.age += dt;
      if (act.age >= act.dur) this.heroAction = { kind: 'none' };
    } else if (act.kind === 'charge') {
      // Compact converging golden charge ring drawn cleanly in rebuildGhosts without floating silhouettes!
      this.chargePulseAcc += dt;
    } else if (act.kind === 'iai') {
      act.age += dt;
      const u = clamp01(act.age / 0.16);
      const e = 1 - Math.pow(1 - u, 3);
      this.placeHero(
        act.from.x + (act.to.x - act.from.x) * e,
        act.from.z + (act.to.z - act.from.z) * e,
      );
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
  }

  private rebuildGhosts(dt: number) {
    this.ghostBatch.reset();
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const gh = this.ghosts[i];
      gh.age += dt;
      if (gh.age >= gh.life) {
        this.ghosts.splice(i, 1);
        continue;
      }
      const k = gh.age / gh.life;
      // 3-step discrete voxel shrink
      const s = (k < 0.35 ? 1.0 : k < 0.70 ? 0.74 : 0.46) * gh.scale;
      // Sculpted bamboo-hat + cloak + crimson blindfold voxel silhouette of Liu Bai!
      this.ghostBatch.push(gh.x, gh.y + 0.95 * s, gh.z, 0.34 * s, 0.56 * s, 0.28 * s, gh.col, gh.hiCol);
      this.ghostBatch.push(gh.x, gh.y + 1.68 * s, gh.z, 0.62 * s, 0.14 * s, 0.62 * s, gh.hiCol, 0xffffff); // iconic bamboo hat brim!
      this.ghostBatch.push(gh.x, gh.y + 1.46 * s, gh.z, 0.26 * s, 0.14 * s, 0.26 * s, 0xff5a48, 0xff9a82); // crimson blindfold flash!
    }
    // Close-up scaled 藏锋 charge-up golden qi motes & crisp sheath/tsuba glint right at her hip (never blocking the camera!)
    if (this.heroAction.kind === 'charge' && this.heroAction.charge > 0.02) {
      const at = this.heroAction.at;
      const c = this.heroAction.charge;
      const ready = this.heroAction.ready;
      const r = 1.15 - 0.58 * c;
      const n = 8;
      const col = ready ? 0xfff8dc : 0xe8b444;
      const top = 0xffffff;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + c * 2.8;
        const sz = ready ? 0.075 : 0.045 + 0.025 * c;
        this.ghostBatch.push(at.x + Math.cos(a) * r, 0.68 + (i % 2) * 0.14, at.z + Math.sin(a) * r, sz, sz, sz, col, top);
      }
      // Crisp tight tsuba/hilt star flash right at her crouched hip!
      const gl = ready ? 0.22 : 0.10 + 0.08 * c;
      this.ghostBatch.push(at.x - 0.16, 0.76, at.z - 0.12, gl * 1.4, 0.04, 0.04, col, top);
      this.ghostBatch.push(at.x - 0.16, 0.76, at.z - 0.12, 0.04, gl * 1.4, 0.04, col, top);
    }
    this.ghostBatch.commit();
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

  /** Push a crisp stepped orthogonal Han-fretwork voxel lightning column into boltBatch (Post-DOF HDR!). */
  private pushOrthBolt(
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    thick: number,
    seed: number,
    segs: number,
    outerCol: number,
    coreCol: number,
  ) {
    let cx = x0, cy = y0, cz = z0;
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    for (let i = 1; i <= segs; i++) {
      const u = i / segs;
      const jig = (i < segs) ? Math.sin(seed * 13.7 + i * 2.9) * thick * 1.9 : 0;
      const nx = x0 + dx * u + jig;
      const ny = y0 + dy * u;
      const nz = z0 + dz * u + ((i < segs) ? Math.cos(seed * 7.3 + i * 3.1) * thick * 0.9 : 0);
      const tScale = 1.25 - 0.45 * u;
      const hw = thick * tScale;
      // Vertical segment (cy -> ny)
      const yLo = Math.min(cy, ny), yHi = Math.max(cy, ny);
      this.boltBatch.pushBounds(cx - hw, yLo - hw * 0.5, cz - hw, cx + hw, yHi + hw * 0.5, cz + hw, outerCol, outerCol, outerCol);
      this.boltBatch.pushBounds(cx - hw * 0.48, yLo, cz - hw * 0.48, cx + hw * 0.48, yHi, cz + hw * 0.48, coreCol, coreCol, coreCol);
      // Horizontal orthogonal jog (cx -> nx)
      const xLo = Math.min(cx, nx), xHi = Math.max(cx, nx);
      this.boltBatch.pushBounds(xLo - hw * 0.5, ny - hw, Math.min(cz, nz) - hw, xHi + hw * 0.5, ny + hw, Math.max(cz, nz) + hw, outerCol, outerCol, outerCol);
      this.boltBatch.pushBounds(xLo, ny - hw * 0.48, Math.min(cz, nz) - hw * 0.48, xHi, ny + hw * 0.48, Math.max(cz, nz) + hw * 0.48, coreCol, coreCol, coreCol);
      cx = nx; cy = ny; cz = nz;
    }
  }

  private rebuildSuperBolts(shiftT: number) {
    this.boltBatch.reset();
    const flick = Math.floor(shiftT * 18);

    // Beat 3: Precursor & Poised Vertical Cloud Lightning plunging straight down toward her hat in upward close-up!
    if (this.beat3State === 'tele' || this.beat3State === 'hold_bolt') {
      const at = this.beat3Target;
      const u = this.beat3State === 'hold_bolt' ? 1.0 : clamp01((shiftT - 6.50) / 0.55);
      const tipY = this.beat3State === 'hold_bolt' ? 2.38 : (14.5 - 11.8 * u);
      const th = this.beat3State === 'hold_bolt' ? 0.18 : 0.10 + 0.08 * u;
      this.pushOrthBolt(at.x, 18.0, at.z - 0.8, at.x, tipY, at.z - 0.2, th, 31 + (flick % 3), 6, 0x8a7cf4, 0xffffff);
      this.pushOrthBolt(at.x, tipY + 3.2, at.z - 0.4, at.x - 2.4, tipY + 0.6, at.z - 1.0, th * 0.45, 34, 3, 0x7e70e8, 0xf2eeff);
      this.pushOrthBolt(at.x, tipY + 2.8, at.z - 0.4, at.x + 2.2, tipY + 0.5, at.z - 0.9, th * 0.45, 35, 3, 0x7e70e8, 0xf2eeff);
    }

    // Beat 3 HIT: Glowing 「人」 split right above her head (y = 2.70m), crisp razor-sharp forked arcs framing her in close-up!
    if (this.beat3Hit && this.beat3SplitT > 0 && this.beat3SplitT < 0.55) {
      const at = this.beat3Target;
      const decay = 1.0 - this.beat3SplitT / 0.55;
      const th = 0.085 * (0.45 + 0.55 * decay);
      const apexY = 2.68;
      this.pushOrthBolt(at.x, 18.0, at.z - 0.8, at.x, apexY, at.z - 0.25, th, 73, 4, 0x9486f4, 0xffffff);
      this.pushOrthBolt(at.x, apexY, at.z - 0.25, at.x - 9.5, 4.4, at.z - 5.2, th * 0.90, 74, 5, 0xa294ff, 0xffffff);
      this.pushOrthBolt(at.x, apexY, at.z - 0.25, at.x + 9.5, 4.4, at.z - 5.2, th * 0.90, 75, 5, 0xa294ff, 0xffffff);
    }

    // Beat 4: Prep precursor + Thickest Super-Bolt plunging down between Shi Lei & crouched Hero during Standoff!
    if (this.beat4State === 'prep' || this.beat4State === 'hold_bolt') {
      const at = this.beat4Target;
      const bp = this.getBossPos() ?? V3(1.8, 0, -6.2);
      const isHold = this.beat4State === 'hold_bolt';
      const u = isHold ? 1.0 : clamp01((shiftT - 8.00) / 0.40);
      const midX = at.x * 0.58 + bp.x * 0.42;
      const midZ = at.z * 0.58 + bp.z * 0.42;
      const tipY = isHold ? 2.55 : (20.0 - 16.5 * u);
      const th = isHold ? 0.28 : 0.14 + 0.14 * u;
      this.pushOrthBolt(bp.x - 1.5, 22.0, bp.z - 1.2, midX, tipY, midZ, th, 84 + (flick % 3), 6, 0x9c8cf8, 0xffffff);
      this.pushOrthBolt(bp.x - 0.6, 14.0, bp.z - 1.0, bp.x - 5.5, 7.0, bp.z - 2.6, th * 0.44, 87, 3, 0x8e80f0, 0xf2eeff);
      this.pushOrthBolt(bp.x + 0.4, 11.5, bp.z - 0.8, bp.x + 5.2, 5.5, bp.z - 2.4, th * 0.44, 89, 3, 0x8e80f0, 0xf2eeff);
      this.pushOrthBolt(midX, tipY + 3.6, midZ, midX - 2.8, tipY + 0.6, midZ - 0.8, th * 0.36, 91, 3, 0x8e80f0, 0xffffff);
    }

    this.boltBatch.commit();
  }

  /**
   * Beat 4 climax 一闪: ONE continuous, connected screen-spanning voxel slash line originating DIRECTLY from her hand/blade
   * across the side close-up, thickest through the severed bolt and razor-tapered at both ends, sweeping end-to-end in 2-3 frames!
   */
  private rebuildIaiSlash(dt: number) {
    this.iaiOuterBatch.reset();
    this.iaiCoreBatch.reset();
    if (!this.iaiSlashActive) {
      this.iaiOuterBatch.commit();
      this.iaiCoreBatch.commit();
      return;
    }
    this.iaiSlashAge += dt;
    const totalDur = 0.86;
    if (this.iaiSlashAge >= totalDur) {
      this.iaiSlashActive = false;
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
    outerMat.color.setRGB(1.52 * outerBright, 1.15 * outerBright, 0.64 * outerBright);
    coreMat.color.setRGB(1.92 * brightK, 2.06 * brightK, 2.42 * brightK);

    // Radiates directly from her hand/blade along iaiDir (Hero -> severed bolt -> past Shi Lei across the whole close-up screen!)
    const ox = this.iaiOrigin.x, oy = this.iaiOrigin.y, oz = this.iaiOrigin.z;
    const dx = this.iaiDir.x, dz = this.iaiDir.z;
    const xA = ox - dx * 3.6,  yA = oy - 0.18, zA = oz - dz * 3.6;
    const xB = ox + dx * 18.0, yB = oy + 1.15, zB = oz + dz * 18.0;
    const rx = -dz, rz = dx; // perpendicular toward side close-up camera
    const sideSign = ox > 3.5 ? -1 : 1;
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

      // Peak belly right across her blade & severed bolt (u ~= 0.30), razor-tapered at both tips!
      const sinEnv = Math.sin(clamp01((um - uStart) / Math.max(0.05, uEnd - uStart)) * Math.PI);
      const midBelly = 0.70 + 0.55 * Math.exp(-Math.pow((um - 0.30) / 0.24, 2));
      const sweepTip = headU < 0.99 ? clamp01((headU - um) / 0.10) : 1.0;
      const profile = Math.pow(sinEnv, 1.15) * midBelly * (0.25 + 0.75 * sweepTip);
      if (profile < 0.04) continue;

      const px = xA + (xB - xA) * um;
      const py = yA + (yB - yA) * um;
      const pz = zA + (zB - zA) * um;
      const hx = Math.max(0.11, Math.abs(dx) * segSpan * 0.74 + 0.06);
      const hz = Math.max(0.11, Math.abs(dz) * segSpan * 0.74 + 0.06);

      // Sleek razor-sharp close-up katana flash: ~0.18m half-height at center tapering cleanly to razor points!
      const hyOuter = Math.max(segStepY * 0.55, (0.02 + 0.16 * profile) * thickK);
      if (outerBright > 0.14) {
        this.iaiOuterBatch.push(px, py, pz, hx, hyOuter, hz, outerCol, outerRim);
      }

      const hyCore = Math.max(segStepY * 0.38, (0.014 + 0.08 * profile) * Math.max(thickK, 0.10));
      this.iaiCoreBatch.push(px + rx * 0.12 * sideSign, py, pz + rz * 0.12 * sideSign, hx * 0.92, hyCore, hz * 0.92, coreCol, coreHi);
    }

    this.iaiOuterBatch.commit();
    this.iaiCoreBatch.commit();
  }

  /** Apply amplified, camera-readable hero QTE poses whenever a QTE action is active (returns true if pose handled). */
  applyHeroPose(a: BattleActor, shiftT: number): boolean {
    const act = this.heroAction;
    if (act.kind === 'none') return false;

    const b = a.bones;
    for (const k of Object.keys(b)) b[k].rotation.set(0, 0, 0);
    a.body.position.set(0, 0, 0);
    a.body.rotation.set(0, 0, 0);
    const setR = (name: string, rx: number, ry = 0, rz = 0) => {
      const bn = b[name];
      if (bn) bn.rotation.set(rx, ry, rz);
    };

    if (act.kind === 'dash') {
      const u = clamp01(act.age / act.dur);
      a.yaw = act.yaw;
      // Deep horizontal speed-dash lunge: torso pitched forward, blade sweeping behind, white hair & red sash streaming straight back!
      a.body.position.y = -0.22 * (1 - 0.5 * u);
      setR('spine', 0.85 * (1 - 0.35 * u));
      setR('chest', 0.32, -0.35);
      setR('head', -0.45);
      setR('legL', -1.05, 0, 0.15); setR('shinL', 1.35);
      setR('legR', 0.92, 0, -0.15); setR('shinR', 0.45);
      setR('armR', 1.25, 0.2, 0.45); setR('foreR', -0.25);
      setR('armL', -0.85, -0.3, -0.25); setR('foreL', -0.65);
      for (const rn of ['bfA1', 'bfB1', 'hrA1']) setR(rn, 1.95 + Math.sin(shiftT * 30) * 0.22);
      if (b.cape) setR('cape', 1.75);
      return true;
    }

    if (act.kind === 'jump') {
      const u = clamp01(act.age / act.dur);
      const y = 4 * act.peakH * u * (1 - u);
      a.yaw = -Math.PI * 0.50; // face West straight toward the oncoming sweeping timber beam!
      a.body.position.y = y;
      // Full crisp 360-degree tucked mid-air somersault clearing the sweeping beam!
      const flipAngle = u < 0.88 ? (u / 0.88) * Math.PI * 2 : Math.PI * 2;
      a.body.rotation.x = -flipAngle;
      const tucked = u < 0.82 ? 1.0 : Math.max(0, 1 - (u - 0.82) / 0.18);
      setR('spine', 0.62 * tucked);
      setR('legL', -1.20 * tucked, 0, 0.18); setR('shinL', 1.80 * tucked);
      setR('legR', -1.05 * tucked, 0, -0.18); setR('shinR', 1.70 * tucked);
      setR('armL', -1.25 * tucked, -0.25, -0.32); setR('foreL', -1.05 * tucked);
      setR('armR', 0.80 * tucked, 0.2, 0.45); setR('foreR', -0.50 * tucked);
      for (const rn of ['bfA1', 'bfB1', 'hrA1']) setR(rn, 0.45);
      return true;
    }

    if (act.kind === 'cleave') {
      const u = clamp01(act.age / act.dur);
      a.yaw = Math.PI;
      // Rising overhead heavy cleave splitting the overhead bolt skyward!
      const swing = smooth(Math.min(1, u / 0.32));
      a.body.position.y = Math.sin(u * Math.PI) * 0.42;
      setR('spine', 0.30 - 0.56 * swing);
      setR('chest', -0.22 * swing, -0.52 + 1.05 * swing);
      setR('armR', -2.75 * swing + 0.55 * (1 - swing), 0.15, -0.35);
      setR('foreR', -0.22);
      setR('armL', -1.35 * swing, -0.25, 0.35); setR('foreL', -0.65);
      setR('legL', -0.45, 0, 0.18); setR('shinL', 0.65);
      setR('legR', 0.42, 0, -0.18); setR('shinR', 0.55);
      for (const rn of ['bfA1', 'bfB1', 'hrA1']) setR(rn, 0.25, 0, Math.sin(shiftT * 28) * 0.28);
      return true;
    }

    if (act.kind === 'charge') {
      const bp = this.getBossPos() ?? V3(1.8, 0, -6.2);
      a.yaw = Math.atan2(bp.x - act.at.x, bp.z - act.at.z);
      // Classic 藏锋 iaijutsu sheath crouch facing Shi Lei: low coiled stance, left thumb on tsuba, right hand gripping hilt!
      const c = act.charge;
      const vib = act.ready ? Math.sin(shiftT * 46) * 0.03 : 0;
      a.body.position.y = -0.32 - 0.08 * c + vib;
      setR('spine', 0.46 + 0.14 * c);
      setR('chest', 0.18, -0.42);
      setR('head', -0.24, 0.32);
      setR('legL', -0.88, 0, 0.24); setR('shinL', 1.42);
      setR('legR', 0.60, 0, -0.24); setR('shinR', 0.98);
      setR('armL', -0.62, 0.52, -0.22); setR('foreL', -1.22);
      setR('armR', -0.40, 0.70, 0.22); setR('foreR', -1.40);
      const fl = Math.sin(shiftT * 24) * 0.22;
      for (const rn of ['bfA1', 'bfB1', 'hrA1']) setR(rn, 0.22 + Math.abs(fl) * 0.2, 0, fl);
      return true;
    }

    if (act.kind === 'iai') {
      const u = clamp01(act.age / act.dur);
      a.yaw = Math.atan2(this.iaiDir.x, this.iaiDir.z) + 0.30;
      // Post-一闪 lethal follow-through pose visible in her side close-up: wide drawn blade extended low!
      const settle = smooth(Math.min(1, u / 0.25));
      a.body.position.y = -0.24 * (1 - settle * 0.45);
      setR('spine', 0.38 * (1 - settle * 0.35));
      setR('chest', 0.12, 0.74 * settle - 0.35 * (1 - settle));
      setR('head', -0.10, -0.32 * settle);
      setR('legL', -0.74, 0, 0.22); setR('shinL', 1.10);
      setR('legR', 0.55, 0, -0.22); setR('shinR', 0.80);
      setR('armR', 0.22, -0.98 * settle, 1.08 * settle); setR('foreR', -0.16);
      setR('armL', -0.52, -0.42, -0.42); setR('foreL', -0.92);
      const fl = Math.sin(shiftT * 18) * 0.18 * (1 - u * 0.6);
      for (const rn of ['bfA1', 'bfB1', 'hrA1']) setR(rn, 0.20, 0, fl);
      return true;
    }

    if (act.kind === 'hurt') {
      const u = clamp01(act.age / act.dur);
      const kick = Math.sin(u * Math.PI);
      a.yaw = Math.PI;
      // Grazed stagger recoil!
      a.body.position.y = -0.18 * kick;
      setR('spine', -0.48 * kick);
      setR('chest', -0.32 * kick, 0.28 * kick);
      setR('head', -0.35 * kick);
      setR('armL', -0.85 * kick, 0, -0.75 * kick); setR('foreL', -0.45);
      setR('armR', -0.65 * kick, 0, 0.85 * kick); setR('foreR', -0.35);
      setR('legL', 0.35 * kick, 0, 0.20); setR('shinL', 0.45 * kick);
      setR('legR', -0.45 * kick, 0, -0.20); setR('shinR', 0.65 * kick);
      return true;
    }
    return false;
  }

  /** Apply vivid close-up staggered recoil pose to Shi Lei after Beat 4 一闪 hits (smoothly recovering on push-back)! */
  applyBossStaggerPose(a: BattleActor, shiftT = 8.5): boolean {
    if (!this.bossStaggered) return false;
    const b = a.bones;
    for (const k of Object.keys(b)) b[k].rotation.set(0, 0, 0);
    a.body.position.set(0, 0, 0);
    a.body.rotation.set(0, 0, 0);
    a.yaw = 0;
    const hitU = smooth(Math.min(1, this.bossStaggerT / 0.32));
    // Smooth recovery during 9.85..10.60 push-back so he stands back up cleanly for Phase-2 combat
    const rec = shiftT > 9.85 ? smooth((shiftT - 9.85) / 0.72) : 0;
    const k = hitU * (1 - rec * 0.88);
    const sway = Math.sin(this.bossStaggerT * 11.5) * 0.14 * (1 - rec);
    const setR = (name: string, rx: number, ry = 0, rz = 0) => {
      const bn = b[name];
      if (bn) bn.rotation.set(rx, ry, rz);
    };
    // Knocked backward ~1.1m staggering hard onto a buckled knee with staff wrenched off-axis & jaw agape!
    a.body.position.y = -0.32 * k;
    a.body.position.z = -1.05 * k;
    a.body.rotation.z = sway * 0.5;
    setR('spine', -0.52 * k + sway * 0.4, 0.30 * k);
    setR('chest', -0.32 * k, 0.38 * k);
    setR('head', -0.42 * k, -0.26 * k);
    setR('jaw', 0.24 * k);
    setR('armR', -0.62, 0.52, 0.95 * k); setR('foreR', -0.78);
    setR('armL', -1.25, -0.40, -0.82 * k); setR('foreL', -0.85);
    setR('legL', -0.68 * k, 0, 0.24); setR('shinL', 1.12 * k);
    setR('legR', 0.48 * k, 0, -0.24); setR('shinR', 0.78 * k);
    if (b.cape) setR('cape', 0.45 * k + Math.abs(sway), 0, sway);
    return true;
  }

  dispose() {
    this.reset();
    unregisterPostDofLayer(this.boltBatch.mesh);
    unregisterPostDofLayer(this.iaiOuterBatch.mesh);
    unregisterPostDofLayer(this.iaiCoreBatch.mesh);
    this.ghostBatch.dispose();
    this.fxBatch.dispose();
    this.beamStripeBatch.dispose();
    this.boltBatch.dispose();
    this.iaiOuterBatch.dispose();
    this.iaiCoreBatch.dispose();
    for (const g of [this.roofSlab, this.sweepBeam]) {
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
