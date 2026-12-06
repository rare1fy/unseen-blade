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

/** Beat 1 Hazard: Huge recognizable Han slate-tile roof slab with warm timber rafters & fire-lit amber leading rim (~7.2m wide). */
function buildQteRoofSlab(): THREE.Group {
  const w = new VoxWorld(0.24, true);
  // Warm timber rafters underneath
  w.box(-14, 0, -8, 14, 1, 8, 0x6b4a35);
  for (let x = -12; x <= 12; x += 6) w.box(x, -1, -8, x + 1, 0, 8, 0x8a6347);
  // Slate blue-grey tiled roof deck + crisp raised tile ridges
  w.box(-15, 2, -9, 15, 3, 9, 0x4a5568);
  for (let x = -14; x <= 14; x += 3) w.box(x, 4, -9, x, 4, 9, 0x74849e);
  // Upper stepped ridge beam
  w.box(-14, 4, -3, 14, 6, 3, 0x3b4456);
  w.box(-14, 6, -1, 14, 7, 1, 0x8e9db5);
  // Blazing fire-lit amber leading edge facing the hero so it pops unmistakably against the twilight stone!
  w.box(-15, 2, 8, 15, 4, 9, 0xf28c38, 1);
  w.box(-14, 4, 3, 14, 5, 4, 0xd85828, 1);
  const g = finishVox(w, 1.35);
  g.name = 'qteRoofSlab';
  g.visible = false;
  return g;
}

/** Beat 2 Hazard: MASSIVE 16.5m rough-hewn timber tie-beam carrying a towering carved wooden & gilt-bronze temple bell gantry/yoke (钟架) — unmistakable even from 95m telephoto camera! */
function buildQteSweepBeam(): THREE.Group {
  const w = new VoxWorld(0.26, true);
  // Thick colossal timber beam running along Z (sweeps from West -X to East +X hugging the terrace floor!)
  // Cross-section ~2.1m wide (X: -4..+4) x 1.8m tall (Y: -3..+3), 16.5m long (Z: -31..+31)
  w.box(-4, -3, -31, 4, 3, 31, 0x6b4a35);
  w.box(-4,  3, -31, 4, 3, 31, 0xa87c58); // bright sunlit timber top face
  w.box(-4, -3, -31, 4, -2, 31, 0x452d1f);
  // Jagged splintered broken beam ends (N & S caps) so it clearly reads as a torn hall crossbeam!
  w.box(-3, -2, 31, 3, 2, 34, 0x8a6144);
  w.box(-2,  0, 34, 1, 2, 36, 0xc29368);
  w.box(-3, -2, -34, 3, 2, -31, 0x8a6144);
  // Heavy iron/bronze clamping bands spaced along the beam
  for (const bz of [-22, -10, 10, 22]) {
    w.box(-5, -3, bz - 1, 5, 4, bz + 1, 0x3b444c);
    w.box(-5,  4, bz - 1, 5, 4, bz + 1, 0xc89a42);
  }
  // Restrained ember-lit leading East edge so the beam reads as burning charred timber rather than neon yellow!
  w.box( 4, -2, -29, 5, 1, 29, 0xe87c32, 1);
  w.box( 4,  0, -27, 5, 0, 27, 0xffd078, 1);
  // South-facing sunlit timber & subtle ember corner facing the camera
  w.box(-4, -1, 30, 4, 2, 31, 0x9c6e4c);
  w.box( 2,  0, 30, 4, 2, 31, 0xe88638, 1);

  // TOWERING CARVED TEMPLE BELL FRAME / YOKE (钟架) straddling the beam (~4.4m tall -> authentic timber + bronze!)
  for (const zc of [-11, 11]) {
    // Sturdy vermilion-lacquer & patinated bronze vertical bell-frame posts + angled timber struts
    w.box(-5, 3, zc - 2, 5, 12, zc + 2, 0x7c2d24);
    w.box(-6, 3, zc - 3, 6,  5, zc + 3, 0x465640);
    w.box(-5, 12, zc - 2, 5, 14, zc + 2, 0xc89a44); // carved gilt-bronze bracket cap (shaded!)
    // Angled brace legs gripping the beam
    w.box(-7, 3, zc - 1, -5, 7, zc + 1, 0x5c3d2a);
    w.box( 5, 3, zc - 1,  7, 7, zc + 1, 0x5c3d2a);
  }
  // Heavy upper bell-yoke lintel beam & bronze crest spanning between the two posts!
  w.box(-4, 12, -15, 4, 15, 15, 0x5c3e2c);
  w.box(-4, 15, -16, 4, 16, 16, 0xc69844); // weathered gilt-bronze top crest (shaded!)
  w.box(-3, 16, -13, 3, 17, 13, 0x465640);
  // Central gilt-bronze dragon suspension hook & broken chain ring hanging from the bell gantry!
  w.box(-3, 16, -4, 3, 20, 4, 0xd4a44a);
  w.box(-2, 17, -2, 2, 19, 2, null);
  w.box(-2,  7, -3, 2, 12, 3, 0xc89a44);
  w.box(-1,  8, -1, 1, 10, 1, null);

  const g = finishVox(w, 1.25);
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

    // Post-DOF HDR super-bolt batch for Beat 3 & Beat 4 poised lightning (stays 100% crisp during slowmo freeze!)
    this.boltBatch = new VoxelBoxBatch(220, {
      name: 'templeQteSuperBolt',
      emissive: true,
      shade: false,
      toneMapped: false,
      renderOrder: 16,
    });
    (this.boltBatch.mesh.material as THREE.MeshBasicMaterial).color.setRGB(1.85, 1.80, 2.30);
    this.boltBatch.mesh.userData.cineHdrBoost = [2.15, 2.08, 2.65];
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
    outerMat.color.setRGB(2.05, 1.48, 0.86);
    outerMat.depthWrite = false;
    this.iaiOuterBatch.mesh.userData.cineHdrBoost = [2.25, 1.62, 0.94];
    registerPostDofLayer(this.iaiOuterBatch.mesh);

    this.iaiCoreBatch = new VoxelBoxBatch(180, {
      name: 'templeQteIaiCore',
      emissive: true,
      shade: false,
      toneMapped: false,
      renderOrder: 18,
    });
    const coreMat = this.iaiCoreBatch.mesh.material as THREE.MeshBasicMaterial;
    coreMat.color.setRGB(2.65, 2.85, 3.45);
    coreMat.depthWrite = false;
    this.iaiCoreBatch.mesh.userData.cineHdrBoost = [2.95, 3.15, 3.75];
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
    // Safe direction defaults to East (+1, +0.12); if player pushes stick/WASD not straight into NW roof, honor it!
    let dx = 1.0, dz = 0.14;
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
    const dashDist = 8.2;
    const tx = Math.max(PLAY.x0 + 1.8, Math.min(PLAY.x1 - 1.8, start.x + dx * dashDist));
    const tz = Math.max(PLAY.z0 + 2.2, Math.min(PLAY.z1 - 2.2, start.z + dz * dashDist));
    const to = V3(tx, 0, tz);
    const yaw = Math.atan2(to.x - start.x, to.z - start.z);

    this.heroAction = { kind: 'dash', age: 0, dur: 0.46, from: start.clone(), to: to.clone(), yaw, nextGhostT: 0 };
    // Immediate bright blue-white voxel ribbon across the terrace!
    slashArc.scaledLine({
      a: V3(start.x, 1.05, start.z),
      b: V3(to.x, 1.05, to.z),
      cubeSize: 0.36,
      palette: 'dcut',
      life: 0.72,
      hdrMul: 1.65,
      steps: 36,
    });
    slashArc.scaledLine({
      a: V3(start.x, 0.55, start.z),
      b: V3(to.x, 0.55, to.z),
      cubeSize: 0.24,
      palette: 'light',
      life: 0.58,
      hdrMul: 1.45,
      steps: 28,
    });
    this.spawnGhost(start.x, 0, start.z, yaw, 0.52, 0x9ef0ff, 0xffffff, 0.62, 1.05);
    fxRing(start.clone().setY(0.14), 0x8ae8ff, 3.2, { life: 0.45, width: 0.28, fill: 0.08 } as never);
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
    shake(0.38 * TUNE.shake);
    fxRing(at.clone().setY(0.16), 0xf0a058, 4.4, { life: 0.52, width: 0.34, fill: 0.08 } as never);
    fxSmoke(at.clone().setY(0.45), 0xb8a484, 14, { r: 2.8, spd: 3.4, up: 1.6, s: 0.85, life: 0.95 });
    fxChips(at.clone().setY(0.75), [0x4a5568, 0x6b4a35, 0xe08444, 0xb5a78f], 18, { speed: 7.2, up: 4.8, size: 0.16 });
    // Burst 24 chunky voxel tile & burning rafter chunks flying across the terrace
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + (i % 3) * 0.2;
      const spd = 4.2 + (i % 5) * 1.9;
      const isTile = i % 3 !== 0;
      const isEmber = i % 5 === 0;
      this.debris.push({
        x: at.x + Math.cos(a) * 1.1,
        y: 0.8 + (i % 4) * 0.45,
        z: at.z + Math.sin(a) * 1.1,
        vx: Math.cos(a) * spd,
        vy: 4.8 + (i % 4) * 2.2,
        vz: Math.sin(a) * spd,
        hx: isTile ? 0.52 : 0.78,
        hy: isTile ? 0.18 : 0.24,
        hz: isTile ? 0.44 : 0.24,
        age: 0,
        life: 1.15 + (i % 3) * 0.25,
        col: isEmber ? 0xdc6428 : isTile ? 0x4a5568 : 0x6b4a35,
        topCol: isEmber ? 0xffc864 : isTile ? 0x7686a0 : 0x8e6648,
      });
    }
  }

  // ------------------------------------------------------------------ Beat 2 (5.35s): Ground-Sweeping Beam -> High Somersault Jump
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
    // High dramatic somersault vault (6.4m peak height, 0.84s hang time -> unmistakably visible at 96m distance!)
    this.heroAction = { kind: 'jump', age: 0, dur: 0.84, base: base.clone(), peakH: 6.4, landed: false, nextGhostT: 0 };
    this.spawnGhost(base.x, 0.2, base.z, Math.PI, -0.35, 0x96ffd4, 0xffffff, 0.68, 1.25);
    // Tall luminous wind-jade voxel vault arc readable from 96m!
    slashArc.scaledArc({
      center: V3(base.x, 1.4, base.z),
      yaw: Math.PI,
      radius: 5.8,
      cubeSize: 0.44,
      arcKind: 'up',
      palette: 'swoop',
      life: 0.82,
      hdrMul: 1.68,
      steps: 24,
    });
    fxRing(base.clone().setY(0.16), 0x9cf8d2, 5.4, { life: 0.56, width: 0.42, fill: 0.10 } as never);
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
    this.heroAction = { kind: 'cleave', age: 0, dur: 0.62, at: at.clone() };

    // GIANT upward voxel slash arc (scaled for 166m telephoto readability — strictly 3D voxel cubes!)
    slashArc.scaledArc({
      center: V3(at.x, 2.2, at.z),
      yaw: Math.PI,
      radius: 14.5,
      cubeSize: 0.68,
      arcKind: 'up',
      palette: 'heavy',
      life: 0.78,
      hdrMul: 1.85,
      steps: 34,
    });
    slashArc.scaledArc({
      center: V3(at.x, 2.6, at.z),
      yaw: Math.PI,
      radius: 10.5,
      cubeSize: 0.54,
      arcKind: 'up',
      palette: 'iai',
      life: 0.64,
      hdrMul: 1.95,
      steps: 26,
    });

    // THE GLOWING 「人」-SHAPE SPLIT: incoming vertical stem splits at (at.x, 11, at.z) into TWO giant diverging bolts into the flanking clouds!
    const apex = V3(at.x, 11.5, at.z);
    // Upper incoming stem
    this.lightning.strike({
      from: V3(at.x, 54.0, at.z - 2.0),
      to: apex.clone(),
      seed: 7301,
      thickness: 0.92,
      branches: 2,
      restrikes: 2,
      screenFlash: false,
      sound: false,
      groundArcs: false,
      conduct: false,
      lightIntensity: 18.0,
    });
    // Left diverging leg of 「人」
    this.lightning.strike({
      from: apex.clone(),
      to: V3(at.x - 38.0, -10.0, at.z - 8.0),
      seed: 7302,
      thickness: 0.88,
      branches: 3,
      restrikes: 2,
      screenFlash: false,
      sound: false,
      groundArcs: false,
      conduct: false,
      lightIntensity: 16.0,
    });
    // Right diverging leg of 「人」
    this.lightning.strike({
      from: apex.clone(),
      to: V3(at.x + 38.0, -10.0, at.z - 8.0),
      seed: 7303,
      thickness: 0.88,
      branches: 3,
      restrikes: 2,
      screenFlash: false,
      sound: false,
      groundArcs: false,
      conduct: false,
      lightIntensity: 16.0,
    });

    // Both flanking storm clouds ignite brightly from INSIDE!
    this.volClouds.flashAt(at.x - 32.0, 12.0, at.z - 16.0, 6.2, 46.0, 0.62);
    this.volClouds.flashAt(at.x + 32.0, 12.0, at.z - 16.0, 6.2, 46.0, 0.62);

    fxSparks(apex, 0xfff4c4, 28, 12.0, { life: 0.62 });
    fxRing(at.clone().setY(0.25), 0xffe488, 6.5, { life: 0.55, width: 0.45, fill: 0.08 } as never);
    cue('spBoltSplit', 0.86);
    audio.playSetpiece('ub_sp_arc_zap_', { gain: 0.22, note: 'beat3_split_arc' });
    shake(0.42 * TUNE.shake);
  }

  onBeat3Miss() {
    const at = this.beat3Target.clone();
    this.beat3State = 'resolved';
    this.beat3Hit = false;
    this.lightning.strike({
      from: V3(at.x, 52.0, at.z),
      to: V3(at.x, 0.2, at.z),
      seed: 7399,
      thickness: 0.95,
      branches: 3,
      restrikes: 2,
      screenFlash: false,
      sound: false,
      shakeAmt: 0.40,
      groundArcs: true,
      groundArcCount: 4,
      groundArcReach: 5.5,
      conduct: false,
      lightIntensity: 22.0,
    });
    cue('spThunderMid', 0.96, 1);
    this.triggerHurtRecoil(at, V3(-2.6, 0, 1.4));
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
    const bp = this.getBossPos() ?? V3(2.2, 0, -5.2);
    this.beat4State = 'resolved';
    this.beat4Hit = true;
    this.iaiSlashActive = true;
    this.iaiSlashAge = 0;
    this.bossStaggered = true;
    this.bossStaggerT = 0;

    // Hero dashes across to strike through the lightning into a dramatic post-一闪 stance!
    const to = V3(Math.max(PLAY.x0 + 2.5, Math.min(PLAY.x1 - 2.5, at.x - 4.2)), 0, Math.min(PLAY.z1 - 2.4, at.z + 0.8));
    this.heroAction = { kind: 'iai', age: 0, dur: 1.15, from: at.clone(), to };

    // 1. CONTINUOUS TAPERED SCREEN-SPANNING VOXEL 一闪 (rebuilt immediately on frame 0 in Post-DOF HDR batches + anamorphic flare!)
    this.rebuildIaiSlash(0);
    this.onBeat4Flare?.();

    // 2. SEVERED COLOSSAL BOLT: upper half recoils upward, lower half shatters sideways into scattering arcs!
    const cutPt = V3(at.x - 2.0, 11.0, at.z - 2.0);
    this.lightning.strike({
      from: V3(-28.0, 62.0, -12.0),
      to: V3(cutPt.x - 5.0, cutPt.y + 8.5, cutPt.z),
      seed: 8401,
      thickness: 1.28,
      branches: 3,
      restrikes: 1,
      screenFlash: false,
      sound: false,
      groundArcs: false,
      conduct: false,
      lightIntensity: 18.0,
    });
    // Shattered lower-bolt arcs bursting horizontally left & right!
    this.lightning.strike({
      from: cutPt.clone(),
      to: V3(cutPt.x - 42.0, 3.0, cutPt.z + 4.0),
      seed: 8402,
      thickness: 0.72,
      branches: 2,
      restrikes: 1,
      screenFlash: false,
      sound: false,
      groundArcs: false,
      conduct: false,
      lightIntensity: 10.0,
    });
    this.lightning.strike({
      from: cutPt.clone(),
      to: V3(cutPt.x + 56.0, 6.0, cutPt.z - 6.0),
      seed: 8403,
      thickness: 0.72,
      branches: 2,
      restrikes: 1,
      screenFlash: false,
      sound: false,
      groundArcs: false,
      conduct: false,
      lightIntensity: 10.0,
    });

    // 3. CLOUD SEA CARVED IN THE VOLUMETRIC CLOUD SHADER (near-left -> far-right progressive cleft with raised sunlit ridges, closes slowly over ~4s!)
    this.volClouds.triggerCloudSlash(-36.0, -24.0, 164.0, -102.0, 12.5, 0.30, 1.55, 2.40);
    this.volClouds.flashAt(-18.0, -36.0, -28.0, 3.6, 42.0, 0.42);
    this.volClouds.flashAt( 56.0, -34.0, -60.0, 3.8, 46.0, 0.42);
    this.volClouds.flashAt(126.0, -30.0, -86.0, 3.4, 44.0, 0.38);

    // 4. Shi Lei visibly rocked by poise-break sparks!
    fxSparks(V3(bp.x, 1.8, bp.z), 0xffe894, 34, 11.0, { life: 0.75 });
    fxChips(V3(bp.x, 1.8, bp.z), [0xffe078, 0xffffff, 0xc8a4ff], 18, { speed: 9.0, up: 6.0, size: 0.24, glow: 1.0 });
    fxRing(V3(bp.x, 0.25, bp.z), 0xffe488, 7.5, { life: 0.65, width: 0.50, fill: 0.12 } as never);

    audio.hum(0);
    // Sever Beat-4 thunder tail cleanly within 0.1s on the exact frame 一闪 cuts it!
    audio.cutSetpieceTag('beat4_thunder', 0.10);
    cue('spSlashGiant', 1.0);
    shake(0.55 * TUNE.shake);
  }

  onBeat4Miss() {
    const at = this.beat4Target.clone();
    this.beat4State = 'resolved';
    this.beat4Hit = false;
    audio.hum(0);
    audio.cutSetpieceTag('beat4_thunder', 0.04);
    this.lightning.strike({
      from: V3(-26.0, 62.0, -12.0),
      to: V3(at.x, 0.2, at.z),
      seed: 8499,
      thickness: 1.45,
      branches: 4,
      restrikes: 2,
      screenFlash: false,
      sound: false,
      shakeAmt: 0.52,
      groundArcs: true,
      groundArcCount: 5,
      groundArcReach: 6.5,
      conduct: false,
      lightIntensity: 26.0,
    });
    // Beat-4 miss: second candidate of thunder_near (trimmed to explode right at start!) + hurt
    audio.playSetpiece('ub_sp_thunder_near_', { gain: 0.82, pickIdx: 1, tag: 'beat4_miss_thunder', note: 'beat4_miss_near2' });
    this.triggerHurtRecoil(at, V3(-3.0, 0, 1.8));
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
      // Slides down from NW roof edge (-9.5, 9.2, -9.2) straight toward hero's position!
      const sx = -10.0, sy = 9.4, sz = -9.6;
      const ex = tgt.x - 0.9, ey = 2.15, ez = tgt.z - 1.3;
      this.roofSlab.visible = true;
      this.roofSlab.position.set(sx + (ex - sx) * easeU, sy + (ey - sy) * easeU, sz + (ez - sz) * easeU);
      this.roofSlab.rotation.set(0.38 + 0.14 * easeU, 0.36, -0.24 - 0.10 * easeU);
      if (this.roofTele) {
        const yaw = Math.atan2(tgt.x - sx, tgt.z - sz);
        // Keep left >= 0.35 so ground warning stays rich amber-red instead of blinding flat white!
        this.roofTele.set(tgt.x - Math.sin(yaw) * 4.8, tgt.z - Math.cos(yaw) * 4.8, yaw, Math.min(0.84, Math.max(0.18, u * 0.84)), 0.42);
        this.roofTele.update(simDt);
      }
      // Precursor falling roof tiles ahead of the giant slab ("屋面滑下来之前先有瓦片掉")!
      this.beat1TileAcc += simDt;
      if (this.beat1TileAcc >= 0.055 && u < 0.96) {
        this.beat1TileAcc = 0;
        const rx = tgt.x + (Math.random() - 0.5) * 4.2;
        const rz = tgt.z + (Math.random() - 0.5) * 3.6;
        this.debris.push({
          x: rx - 1.5,
          y: 4.5 + Math.random() * 2.8,
          z: rz - 2.2,
          vx: 1.8 + Math.random() * 1.6,
          vy: -6.5 - Math.random() * 3.5,
          vz: 2.4 + Math.random() * 1.8,
          hx: 0.36, hy: 0.12, hz: 0.30,
          age: 0, life: 0.85,
          col: 0x4a5568, topCol: 0x7a8ca6,
        });
      }
    } else if (this.roofTele) {
      this.roofTele.update(simDt);
      if (this.roofTele.done) this.roofTele = null;
    }

    // ── Beat 2 Hazard Telegraph & Low Sweeping Beam (t = 4.55..5.35s -> sweeps right underneath her vault on hit!)
    this.beamStripeBatch.reset();
    if (this.beat2State === 'idle' && shiftT >= 4.55 && shiftT < 5.60) {
      this.beat2State = 'approach';
      this.beat2BeamZ = this.getHeroPos().z;
      this.beat2BeamX = -18.0;
      this.beat2ScrapeAcc = 0;
      if (!this.beamTele) {
        // Jumpable ground warning band with bright scrolling WHITE HORIZONTAL STRIPES!
        this.beamTele = new Tele({ k: 'rect', len: 28.0, w: 9.2 }, { low: true, col: 0xf47a38 });
      }
    }
    if (this.beat2State === 'approach' && shiftT < 6.40) {
      const u = clamp01((shiftT - 4.62) / (5.35 - 4.62));
      const hx = this.getHeroPos().x;
      // Arrives from West (-18.0) to ~3.4m left of hero at t = 5.35s, visibly skimming the terrace stones!
      this.beat2BeamX = -18.0 + ((hx - 3.4) - (-18.0)) * smooth(u);
      this.sweepBeam.visible = true;
      this.sweepBeam.position.set(this.beat2BeamX, 0.92, this.beat2BeamZ);
      // Slight yaw angle (0.20 rad) reveals BOTH its broadside timber flank & tall bell gantry cleanly to the South camera!
      this.sweepBeam.rotation.set(0, 0.20, Math.sin(shiftT * 20) * 0.04);
      if (this.beamTele) {
        this.beamTele.set(-14.0, this.beat2BeamZ, Math.PI * 0.5, Math.min(0.84, Math.max(0.28, u * 0.84)), 0.42);
        this.beamTele.update(simDt);
      }
      // Crisp bright WHITE HORIZONTAL SWEEP STRIPES lighting up the full terrace lane ahead of the sweeping beam!
      const stripeX0 = Math.max(PLAY.x0 + 0.6, this.beat2BeamX + 0.8);
      const stripeX1 = PLAY.x1 - 0.6;
      if (stripeX1 > stripeX0 + 1.0) {
        const pulse = 0.82 + 0.18 * Math.sin(shiftT * 24);
        (this.beamStripeBatch.mesh.material as THREE.MeshBasicMaterial).color.setRGB(1.68 * pulse, 1.74 * pulse, 1.88 * pulse);
        for (const dz of [-4.2, -2.1, 0.0, 2.1, 4.2]) {
          const zRow = this.beat2BeamZ + dz;
          if (zRow < PLAY.z0 + 0.6 || zRow > PLAY.z1 - 0.6) continue;
          const thick = Math.abs(dz) < 0.5 ? 0.34 : 0.24;
          this.beamStripeBatch.pushBounds(stripeX0, 0.08, zRow - thick, stripeX1, 0.22, zRow + thick, 0xffffff, 0xffffff);
        }
      }
    } else if (this.beat2State === 'passed') {
      if (this.sweepBeam.visible) {
        // Controlled sweeping speed (15.5 m/s): passes RIGHT UNDERNEATH her feet at the peak of her 0.84s somersault vault, then tumbles off the East cliff!
        this.beat2BeamX += 15.5 * simDt;
        const offCliff = Math.max(0, this.beat2BeamX - (PLAY.x1 + 1.5));
        this.sweepBeam.position.set(
          this.beat2BeamX,
          0.92 - offCliff * offCliff * 0.045,
          this.beat2BeamZ,
        );
        this.sweepBeam.rotation.set(0, 0.20, -0.06 - offCliff * 0.04);
        // Scrape sparks & dust along the terrace stones as the heavy beam sweeps past underneath her!
        this.beat2ScrapeAcc += simDt;
        if (this.beat2ScrapeAcc >= 0.045 && this.beat2BeamX < PLAY.x1 + 1.0) {
          this.beat2ScrapeAcc = 0;
          fxSparks(V3(this.beat2BeamX + 0.8, 0.35, this.beat2BeamZ + (Math.random() - 0.5) * 6.0), 0xffd27a, 6, 5.5, { life: 0.32 });
        }
        if (this.beat2BeamX > 34) this.sweepBeam.visible = false;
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
      if (act.age >= act.nextGhostT && u < 0.85) {
        act.nextGhostT += 0.045;
        this.spawnGhost(x, 0.05, z, act.yaw, 0.48, 0x70dcff, 0xe8fbff, 0.56, 1.05);
      }
      if (u >= 1) this.heroAction = { kind: 'none' };
    } else if (act.kind === 'jump') {
      act.age += dt;
      const u = clamp01(act.age / act.dur);
      const y = 4 * act.peakH * u * (1 - u);
      if (act.age >= act.nextGhostT && u < 0.92) {
        act.nextGhostT += 0.095;
        this.spawnGhost(act.base.x, y, act.base.z, Math.PI, u * Math.PI * 2, 0x80f4c4, 0xf2fff8, 0.62, 1.15);
      }
      if (!act.landed && u >= 0.96) {
        act.landed = true;
        // Giant landing shockwave ring + voxel wave collar readable from 96m away!
        fxRing(act.base.clone().setY(0.18), 0xd8fff0, 7.6, { life: 0.62, width: 0.55, fill: 0.12 } as never);
        fxRing(act.base.clone().setY(0.24), 0xffe896, 5.2, { life: 0.48, width: 0.38, fill: 0.06 } as never);
        fxSmoke(act.base.clone().setY(0.35), 0xc8b896, 16, { r: 4.0, spd: 5.5, up: 1.8, s: 0.92, life: 0.85 });
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          this.debris.push({
            x: act.base.x + Math.cos(a) * 1.4,
            y: 0.35,
            z: act.base.z + Math.sin(a) * 1.4,
            vx: Math.cos(a) * 11.5,
            vy: 2.2,
            vz: Math.sin(a) * 11.5,
            hx: 0.58, hy: 0.24, hz: 0.58,
            age: 0, life: 0.48,
            col: 0xd4f8e8, topCol: 0xffffff,
          });
        }
        cue('land', 0.95);
        shake(0.30 * TUNE.shake);
      }
      if (u >= 1) this.heroAction = { kind: 'none' };
    } else if (act.kind === 'cleave') {
      act.age += dt;
      if (act.age >= act.dur) this.heroAction = { kind: 'none' };
    } else if (act.kind === 'charge') {
      // Emit converging golden voxel charge motes visible from telephoto camera!
      this.chargePulseAcc += dt;
      if (this.chargePulseAcc >= 0.055 && act.charge > 0.05) {
        this.chargePulseAcc = 0;
        const a = shiftT * 11.0;
        const r = 6.5 * (1 - 0.55 * act.charge);
        this.spawnGhost(
          act.at.x + Math.cos(a) * r,
          0.9 + Math.sin(a * 1.7) * 1.2,
          act.at.z + Math.sin(a) * r,
          Math.PI, 0,
          act.ready ? 0xffffff : 0xffd258,
          0xffffff,
          0.26,
          0.55,
        );
      }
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
    // Also render Beat 4 charge-up golden voxel ring around hero so charging 藏锋 reads cleanly at 220m!
    if (this.heroAction.kind === 'charge' && this.heroAction.charge > 0.02) {
      const at = this.heroAction.at;
      const c = this.heroAction.charge;
      const ready = this.heroAction.ready;
      const r = 6.2 - 3.0 * c;
      const n = 12;
      const col = ready ? 0xffffff : 0xffcc48;
      const top = 0xffffff;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + c * 2.4;
        const sz = ready ? 0.62 : 0.44 + 0.20 * c;
        this.ghostBatch.push(at.x + Math.cos(a) * r, 1.2 + (i % 2) * 0.45, at.z + Math.sin(a) * r, sz, sz, sz, col, top);
      }
      // Rising vertical gold sheath glint column above hero
      const colH = 2.0 + 7.5 * c;
      this.ghostBatch.push(at.x, colH * 0.5, at.z, ready ? 0.55 : 0.32, colH * 0.5, ready ? 0.55 : 0.32, col, top);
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
      const jig = (i < segs) ? Math.sin(seed * 13.7 + i * 2.9) * thick * 3.8 : 0;
      const nx = x0 + dx * u + jig;
      const ny = y0 + dy * u;
      const nz = z0 + dz * u + ((i < segs) ? Math.cos(seed * 7.3 + i * 3.1) * thick * 1.4 : 0);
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

    // Beat 3: Precursor & Poised Vertical Cloud Lightning directly above hero!
    if (this.beat3State === 'tele' || this.beat3State === 'hold_bolt') {
      const at = this.beat3Target;
      const u = this.beat3State === 'hold_bolt' ? 1.0 : clamp01((shiftT - 6.50) / 0.55);
      const tipY = this.beat3State === 'hold_bolt' ? 7.2 : (44.0 - 34.0 * u);
      const th = this.beat3State === 'hold_bolt' ? 0.82 : 0.42 + 0.35 * u;
      this.pushOrthBolt(at.x, 54.0, at.z - 2.0, at.x, tipY, at.z, th, 31 + (flick % 3), 6, 0x9b8ef8, 0xffffff);
      // Sharp tapered downward spear tip + two small crackle forks (no giant blocky square!)
      this.pushOrthBolt(at.x, tipY + 12.0, at.z, at.x - 10.0, tipY + 2.0, at.z - 3.0, th * 0.42, 34, 3, 0x8e82ec, 0xf2eeff);
      this.pushOrthBolt(at.x, tipY + 10.0, at.z, at.x + 9.0, tipY + 1.0, at.z - 2.0, th * 0.42, 35, 3, 0x8e82ec, 0xf2eeff);
    }

    // Beat 3 HIT: Keep the iconic glowing 「人」 split burning crisp for 0.55s so it reads cleanly in every frame & screenshot!
    if (this.beat3Hit && this.beat3SplitT > 0 && this.beat3SplitT < 0.55) {
      const at = this.beat3Target;
      const decay = 1.0 - this.beat3SplitT / 0.55;
      const th = 0.78 * (0.45 + 0.55 * decay);
      const apexY = 11.5;
      // Top vertical stem
      this.pushOrthBolt(at.x, 54.0, at.z - 2.0, at.x, apexY, at.z, th, 73, 4, 0xa89cf8, 0xffffff);
      // Left leg of 「人」
      this.pushOrthBolt(at.x, apexY, at.z, at.x - 38.0, -9.0, at.z - 8.0, th * 1.05, 74, 6, 0xb2a6ff, 0xffffff);
      // Right leg of 「人」
      this.pushOrthBolt(at.x, apexY, at.z, at.x + 38.0, -9.0, at.z - 8.0, th * 1.05, 75, 6, 0xb2a6ff, 0xffffff);
    }

    // Beat 4: Prep precursor + Colossal Super-Bolt poised right above hero during Beat 4 slowmo!
    if (this.beat4State === 'prep' || this.beat4State === 'hold_bolt') {
      const at = this.beat4Target;
      const isHold = this.beat4State === 'hold_bolt';
      const u = isHold ? 1.0 : clamp01((shiftT - 8.00) / 0.40);
      const tipY = isHold ? 9.5 : (58.0 - 44.0 * u);
      const th = isHold ? 1.38 : 0.62 + 0.68 * u;
      this.pushOrthBolt(-26.0, 66.0, -12.0, at.x, tipY, at.z, th, 84 + (flick % 3), 7, 0xb09eff, 0xffffff);
      // Forking side crackles off the colossal bolt (tapered Han-fretwork branches, zero square blob!)
      this.pushOrthBolt(-14.0, 42.0, -9.0, -34.0, 22.0, -14.0, th * 0.46, 87, 3, 0x9b8ef8, 0xf2eeff);
      this.pushOrthBolt(-8.0, 32.0, -7.0, 18.0, 18.0, -10.0, th * 0.46, 89, 3, 0x9b8ef8, 0xf2eeff);
      this.pushOrthBolt(at.x - 2.0, tipY + 14.0, at.z, at.x - 14.0, tipY + 2.0, at.z - 4.0, th * 0.38, 91, 3, 0x9b8ef8, 0xffffff);
    }

    this.boltBatch.commit();
  }

  /**
   * Beat 4 climax 一闪: ONE continuous, connected voxel slash line (thick in the middle, razor-tapered at both ends,
   * cold-white core wrapped in pale gold). Brightest & thickest on spawn, sweeps cleanly end-to-end across 2-3 frames,
   * then narrows into a fine lingering afterglow that retracts smoothly to nothing. Drawn in Post-DOF HDR with halation & flare!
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
    const totalDur = 0.96;
    if (this.iaiSlashAge >= totalDur) {
      this.iaiSlashActive = false;
      this.iaiOuterBatch.commit();
      this.iaiCoreBatch.commit();
      return;
    }

    const age = this.iaiSlashAge;
    // Frame 0 bursts straight across 76% of the frame (through hero & severed bolt) and completes full 100% end-to-end sweep within 2-3 frames (0.045s)!
    const headU = clamp01(0.76 + (age / 0.045) * 0.24);
    // Tail gently retracts from both ends during late afterglow decay (0.36..0.96s)
    const decayU = clamp01((age - 0.14) / (totalDur - 0.14));
    const tailTrim = decayU > 0.25 ? ((decayU - 0.25) / 0.75) * 0.22 : 0.0;
    const uStart = tailTrim;
    const uEnd = Math.min(headU, 1.0 - tailTrim * 0.85);
    if (uEnd <= uStart + 0.01) {
      this.iaiOuterBatch.commit();
      this.iaiCoreBatch.commit();
      return;
    }

    // Thickness envelope over time:
    //   0.00..0.09s: Peak brilliance & thickest stroke (1.0 -> 0.92)
    //   0.09..0.24s: Rapid snap down to sharp blade line (0.92 -> 0.36)
    //   0.24..0.96s: Fine lingering afterglow slowly pinching down to razor thread (0.36 -> 0.06)
    const thickK = age < 0.09
      ? 1.0 - (age / 0.09) * 0.08
      : age < 0.24
        ? 0.92 - smooth((age - 0.09) / 0.15) * 0.56
        : Math.max(0.05, 0.36 * Math.pow(1.0 - (age - 0.24) / (totalDur - 0.24), 1.35));

    // HDR brightness envelope (brightest on frame 0, then settles into clean lingering afterglow)
    const brightK = age < 0.08
      ? 1.18
      : age < 0.22
        ? 1.18 - smooth((age - 0.08) / 0.14) * 0.42
        : Math.max(0.14, 0.76 * Math.pow(1.0 - (age - 0.22) / (totalDur - 0.22), 1.15));

    const outerMat = this.iaiOuterBatch.mesh.material as THREE.MeshBasicMaterial;
    const coreMat = this.iaiCoreBatch.mesh.material as THREE.MeshBasicMaterial;
    // Outer pale gold fades slightly faster than the razor cold-white core so the lingering afterglow stays crisp & delicate!
    const outerBright = brightK * (age < 0.22 ? 1.0 : Math.max(0.10, 1.0 - (age - 0.22) / 0.65));
    outerMat.color.setRGB(2.05 * outerBright, 1.48 * outerBright, 0.86 * outerBright);
    coreMat.color.setRGB(2.65 * brightK, 2.85 * brightK, 3.45 * brightK);

    // Screen-spanning diagonal slash line (left-lower across the severed bolt & terrace to upper-right sky!)
    const xA = -88.0, yA = -2.0, zA = -2.0;
    const xB = 158.0, yB = 29.0, zB = -10.0;
    const segs = 76;
    const segSpanX = (xB - xA) / segs;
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

      // Taper along the blade: thick around u ~= 0.36 (right across the stone terrace & severed bolt!), razor-pointed at both ends!
      const sinEnv = Math.sin(clamp01((um - uStart) / Math.max(0.05, uEnd - uStart)) * Math.PI);
      const midBelly = 0.70 + 0.55 * Math.exp(-Math.pow((um - 0.36) / 0.28, 2));
      const sweepTip = headU < 0.99 ? clamp01((headU - um) / 0.10) : 1.0;
      const profile = Math.pow(sinEnv, 1.15) * midBelly * (0.25 + 0.75 * sweepTip);
      if (profile < 0.04) continue;

      // Quantized world position along the diagonal, with generous X overlap (+0.42 * segSpanX) so adjacent voxel bars NEVER gap!
      const px = xA + (xB - xA) * um;
      const py = yA + (yB - yA) * um;
      const pz = zA + (zB - zA) * um;
      const hx = segSpanX * 0.72; // 144% width -> continuous interlocking voxel bar chain!

      // Outer pale-gold casing: thick in center (~2.8m half-height on frame 0), tapering smoothly to sharp tip (~0.24m)
      const hyOuter = Math.max(segStepY * 0.62, (0.22 + 2.75 * profile) * thickK);
      const hzOuter = Math.max(0.55, hyOuter * 0.55);
      if (outerBright > 0.14) {
        this.iaiOuterBatch.push(px, py, pz, hx, hyOuter, hzOuter, outerCol, outerRim);
      }

      // Inner cold-white core: offset slightly toward the south camera (+Z) so it ALWAYS cuts crisply down the exact center of the gold casing!
      const hyCore = Math.max(segStepY * 0.48, (0.14 + 1.38 * profile) * Math.max(thickK, 0.10));
      const hzCore = Math.max(0.45, hyCore * 0.50);
      this.iaiCoreBatch.push(px, py, pz + 1.6, hx, hyCore, hzCore, coreCol, coreHi);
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
      a.yaw = Math.PI;
      a.body.position.y = y;
      // Full crisp 360-degree tucked mid-air somersault!
      const flipAngle = u < 0.88 ? (u / 0.88) * Math.PI * 2 : Math.PI * 2;
      a.body.rotation.x = -flipAngle;
      const tucked = u < 0.82 ? 1.0 : Math.max(0, 1 - (u - 0.82) / 0.18);
      setR('spine', 0.65 * tucked);
      setR('legL', -1.25 * tucked, 0, 0.18); setR('shinL', 1.85 * tucked);
      setR('legR', -1.10 * tucked, 0, -0.18); setR('shinR', 1.75 * tucked);
      setR('armL', -1.35 * tucked, -0.25, -0.35); setR('foreL', -1.15 * tucked);
      setR('armR', 0.85 * tucked, 0.2, 0.48); setR('foreR', -0.55 * tucked);
      for (const rn of ['bfA1', 'bfB1', 'hrA1']) setR(rn, 2.15);
      return true;
    }

    if (act.kind === 'cleave') {
      const u = clamp01(act.age / act.dur);
      a.yaw = Math.PI;
      // Rising overhead heavy cleave (k5 style) splitting the bolt skyward!
      const swing = smooth(Math.min(1, u / 0.35));
      a.body.position.y = Math.sin(u * Math.PI) * 1.15;
      setR('spine', 0.35 - 0.65 * swing);
      setR('chest', -0.25 * swing, -0.55 + 1.10 * swing);
      setR('armR', -2.75 * swing + 0.55 * (1 - swing), 0.15, -0.35);
      setR('foreR', -0.22);
      setR('armL', -1.45 * swing, -0.25, 0.35); setR('foreL', -0.65);
      setR('legL', -0.45, 0, 0.18); setR('shinL', 0.65);
      setR('legR', 0.42, 0, -0.18); setR('shinR', 0.55);
      for (const rn of ['bfA1', 'bfB1', 'hrA1']) setR(rn, 1.85);
      return true;
    }

    if (act.kind === 'charge') {
      a.yaw = Math.PI;
      // Classic 藏锋 iaijutsu sheath crouch: low centered stance, left thumb on tsuba, right hand gripping hilt!
      const c = act.charge;
      const vib = act.ready ? Math.sin(shiftT * 46) * 0.04 : 0;
      a.body.position.y = -0.36 - 0.08 * c + vib;
      setR('spine', 0.48 + 0.14 * c);
      setR('chest', 0.20, -0.42);
      setR('head', -0.28, 0.32);
      setR('legL', -0.92, 0, 0.26); setR('shinL', 1.48);
      setR('legR', 0.64, 0, -0.26); setR('shinR', 1.05);
      setR('armL', -0.65, 0.55, -0.25); setR('foreL', -1.25);
      setR('armR', -0.42, 0.72, 0.25); setR('foreR', -1.45);
      for (const rn of ['bfA1', 'bfB1', 'hrA1']) setR(rn, 1.75 + Math.sin(shiftT * 26) * 0.25);
      return true;
    }

    if (act.kind === 'iai') {
      const u = clamp01(act.age / act.dur);
      a.yaw = Math.PI + 0.35;
      // Post-一闪 lethal follow-through pose: wide drawn blade extended diagonally low, hair streaming!
      const settle = smooth(Math.min(1, u / 0.28));
      a.body.position.y = -0.26 * (1 - settle * 0.5);
      setR('spine', 0.42 * (1 - settle * 0.4));
      setR('chest', 0.12, 0.72 * settle - 0.35 * (1 - settle));
      setR('head', -0.10, -0.35 * settle);
      setR('legL', -0.78, 0, 0.22); setR('shinL', 1.15);
      setR('legR', 0.58, 0, -0.22); setR('shinR', 0.85);
      setR('armR', 0.25, -0.95 * settle, 1.05 * settle); setR('foreR', -0.18);
      setR('armL', -0.55, -0.45, -0.45); setR('foreL', -0.95);
      for (const rn of ['bfA1', 'bfB1', 'hrA1']) setR(rn, 1.55 * (1 - u * 0.5));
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

  /** Apply staggered recoil pose to Shi Lei after Beat 4 一闪 hits! */
  applyBossStaggerPose(a: BattleActor): boolean {
    if (!this.bossStaggered) return false;
    const b = a.bones;
    for (const k of Object.keys(b)) b[k].rotation.set(0, 0, 0);
    a.body.position.set(0, 0, 0);
    a.body.rotation.set(0, 0, 0);
    a.yaw = 0;
    const u = Math.min(1, this.bossStaggerT / 0.45);
    const sway = Math.sin(this.bossStaggerT * 10.0) * 0.10;
    const setR = (name: string, rx: number, ry = 0, rz = 0) => {
      const bn = b[name];
      if (bn) bn.rotation.set(rx, ry, rz);
    };
    // Knocked back on one knee / reeling hard with staff wrenched off-axis!
    a.body.position.y = -0.26 * u;
    a.body.position.z = -0.55 * u;
    setR('spine', -0.46 * u + sway * 0.5, 0.24 * u);
    setR('chest', -0.28 * u, 0.32 * u);
    setR('head', -0.35 * u, -0.22 * u);
    setR('armR', -0.75, 0.45, 0.85 * u); setR('foreR', -0.65);
    setR('armL', -1.05, -0.35, -0.75 * u); setR('foreL', -0.72);
    setR('legL', -0.58 * u, 0, 0.22); setR('shinL', 0.95 * u);
    setR('legR', 0.42 * u, 0, -0.22); setR('shinR', 0.68 * u);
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
