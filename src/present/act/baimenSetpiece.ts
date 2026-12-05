// 下邳白门楼 · 封寒（baimen / xp_gate）首领场动态演出与破冰涨水系统：
//   1. 一阶段（城头干爽宽道 + 城外半淹下邳）：
//      西北立三层白灰黑瓦白门楼（挂绞绳、暖黄灯窗、战旗），东北立封冻水闸冰坝，中央鼓台立汉代战鼓；
//      北城垛外八米之下是半淹在水里的下邳城屋顶、漂木浮冰与远处外城墙剪影；城头四圈水渠初时铺满冷灰湿砖，可供大开大合周旋。
//   2. 进场亮相镜头（约 2.25 秒，可跳过）：
//      过肩低机位掠过城头战鼓望向西北高耸的白门楼与北垛外茫茫洪水淹城，随后升回 35° 战斗视角。
//   3. 二阶段「破闸涨水」（约 3.75 秒，可跳过、主角无敌、结束保安全站位）：
//      封寒 65% 血转阶段时镜头拉高 → 东北封冻水闸冰坝轰然炸碎 → 城外洪水连涨三浪涌到北城垛齐平，
//      白青浪花方块翻过女墙涌入城头 → 环绕鼓台的冷灰湿砖自东北向西南逐波掀翻沉入冰冷深水（blocks.sink）→
//      四块青白浮冰自东西南北四道水渠浮出成为跨渠落脚点（踩上去 2 秒颤动碎沉、4.5 秒后重新浮起）→
//      定格半拍再切回战斗视角。
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { MAP_CELL } from '../asm/roomMaps';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import { XP } from '../asm/xiapi/xp_kit';
import type { Rect } from '../asm/types';
import type { Blocks, Piece } from './blocks';
import type { Solids, Solid } from './solids';
import { fxChips, fxFlare, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { TUNE } from './tune';

const FLOOD_SPLASH = [0x1c3848, 0x4b7c92, 0xc8e8f6];
const ICE_CHIPS = [0x6ca4ba, 0xa8d8ea, 0xe4f8ff, 0x3b4852];
const EXTERIOR_P1_Y = -6.2;
const EXTERIOR_P2_Y = -0.45;
const DRUM_POS = new THREE.Vector3(-5.4, 0, -2.5);
const DAM_POS = new THREE.Vector3(14.3, 0, -12.6);

export interface BaimenHost {
  root: THREE.Object3D;
  sp: ShapePlan;
  grid: FloorGrid;
  solids: Solids;
  blocks: Blocks;
  refreshNav: () => void;
  heroPos: () => THREE.Vector3;
  heroY: () => number;
  placeHeroSafe: (x: number, z: number) => void;
  splashHeroToBank: (bankX: number, bankZ: number) => void;
  ensureFoesDry: () => void;
  bossPos: () => THREE.Vector3 | null;
  setHeroInv: (s: number) => void;
}

export interface BaimenCam {
  base: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

interface IceFloe {
  id: number;
  x: number;
  z: number;
  bankX: number;
  bankZ: number;
  rect: Rect;
  mesh: THREE.Group;
  state: 'hidden' | 'rising' | 'ready' | 'cracking' | 'sunk';
  t: number;
  phase: number;
}

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

function finishVox(w: VoxWorld, glowStrength = 1.25, castShadow = true): THREE.Group {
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

/** Build the Han War-Drum Stand perched on the NW corner of the Central Drum Dais (real tactical cover!). */
function buildWarDrum(): THREE.Group {
  const w = new VoxWorld(0.09, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  // Stepped wet-stone plinth (1.62m × 1.62m)
  bx(-9, 0, -9, 9, 1, 9, XP.stoneD);
  bx(-8, 2, -8, 8, 2, 8, XP.stone);
  // Heavy dark timber H-frame cradle posts
  bx(-8, 3, -2, -6, 15, 2, XP.woodD);
  bx( 6, 3, -2,  8, 15, 2, XP.woodD);
  bx(-7, 3, -6, -6, 6, 6, XP.wood);
  bx( 6, 3, -6,  7, 6, 6, XP.wood);
  bx(-6, 4, -1,  6, 6, 1, XP.woodD);
  // Crimson-lacquered Han war drum barrel (horizontal cylinder approximation via crisp orthogonal steps)
  bx(-5, 7, -6, 5, 16, 6, 0x6f1e1e);
  bx(-6, 8, -5, 6, 15, 5, 0x822424);
  bx(-5, 16, -5, 5, 17, 5, 0x5c1717);
  // Subtle frost dusting on the drum's upper rim
  bx(-4, 17, -4, 4, 17, 4, XP.frost);
  // Taut oxhide drumheads facing south (+Z) & north (-Z) with crimson emblem ring & iron studs
  for (const sz of [-7, 7]) {
    bx(-4, 8, sz, 4, 15, sz, 0xb8a686);
    bx(-3, 9, sz, 3, 14, sz, 0xcab998);
    bx(-2, 10, sz, 2, 13, sz, 0x8a2824);
    bx(-1, 11, sz, 1, 12, sz, 0xcab998);
  }
  // Forged iron hoop bands & brass-iron rim nails
  for (const rz of [-6, 6]) {
    bx(-5, 7, rz, 5, 7, rz, 0x262c32);
    bx(-5, 16, rz, 5, 16, rz, 0x262c32);
  }
  // Wooden drumstick resting atop the cradle beam
  bx(-9, 15, 3, -2, 16, 4, XP.plank);
  bx(-10, 15, 3, -9, 16, 4, 0xc8b288);

  const g = finishVox(w, 1.0, true);
  g.position.copy(DRUM_POS);
  g.name = 'baimenWarDrum';
  return g;
}

/** Build the destructible NE Frozen Flood-Sluice Gate & Ice-Dam plugging the north-east spillway! */
function buildFrozenIceDam(): THREE.Group {
  const w = new VoxWorld(0.11, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  // Heavy dark timber sluice gate frame & iron portcullis grating
  bx(-14, 0, -5, -11, 26, 5, XP.woodD);
  bx( 11, 0, -5,  14, 26, 5, XP.woodD);
  bx(-15, 24, -6, 15, 28, 6, XP.wood);
  bx(-15, 28, -6, 15, 29, 6, XP.frost);
  for (let gx = -9; gx <= 9; gx += 4) {
    bx(gx, 0, -1, gx + 1, 24, 1, 0x2a343d);
  }
  for (const gy of [7, 15, 21]) {
    bx(-11, gy, -2, 11, gy + 1, 2, 0x35424c);
  }
  // Massive jammed glacial ice-dam blocks wedged into the sluice gate (pale cyan-white + glowing frost fissure!)
  bx(-11, 0, -4, 11, 18, 4, 0x5d90a4);
  bx(-10, 2, -5, 10, 15, 5, 0x7cb4c8);
  bx(-8, 15, -4, 9, 21, 4, 0x9cd0e2);
  bx(-7, 21, -3, 6, 23, 3, 0xd4eef8);
  // Glowing cyan fault-line fracture running vertically through the ice-dam (signals it is ready to burst!)
  bx(-2, 3, 5, 2, 17, 5, 0x96e4ff, 1);
  bx(-1, 6, 5, 1, 14, 5, 0xdcf8ff, 1);
  // Chunks of jammed ice & frozen flood timber pressed against the base
  bx(-13, 0, 5, -5, 6, 8, 0x86bacd);
  bx( 4, 0, 5, 12, 8, 9, 0x76a8bc);
  bx(-6, 1, 5, 6, 3, 7, XP.woodD);

  const g = finishVox(w, 1.35, true);
  g.position.copy(DAM_POS);
  g.rotation.y = -0.35; // angled slightly toward center arena so it reads clearly from combat & wide shift camera!
  g.name = 'baimenIceDam';
  return g;
}

/** Build ONE chunky natural stepped floating drift-ice crossing (two wedged glacial ice chunks spanning the 3.92m channel!). */
function buildIceFloeMesh(idx: number, alongZ: boolean): THREE.Group {
  const w = new VoxWorld(0.12, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    const a0 = Math.min(x0, x1), a1 = Math.max(x0, x1);
    const b0 = Math.min(z0, z1), b1 = Math.max(z0, z1);
    if (alongZ) w.box(a0, Math.min(y0, y1), b0, a1, Math.max(y0, y1), b1, col);
    else w.box(b0, Math.min(y0, y1), a0, b1, Math.max(y0, y1), a1, col);
  };
  const flip = (idx & 1) ? 1 : -1;
  // Two chunky slightly-offset drift-ice slabs wedged together across the channel (z = -15..+15 => 3.72m long × 2.16m wide!)
  // Chunk A (north/west half: z = -15..-1, shifted slightly by flip)
  bx(-8 + flip, -5, -14, 7 + flip, -3, -1, 0x224e60);
  bx(-9 + flip, -2, -15, 8 + flip, -1, 0, 0x5c94ac);
  bx(-8 + flip, 0, -15, 7 + flip, 0, 0, 0xa8d4e6);
  bx(-7 + flip, 0, -14, 6 + flip, 0, -1, 0xc8e8f4);
  bx(-5 + flip, 0, -12, 4 + flip, 0, -3, 0xdcf4fc);
  // Chunk B (south/east half: z = +1..+15, shifted slightly opposite by -flip)
  bx(-7 - flip, -5, 1, 8 - flip, -3, 14, 0x224e60);
  bx(-8 - flip, -2, 0, 9 - flip, -1, 15, 0x5c94ac);
  bx(-7 - flip, 0, 0, 8 - flip, 0, 15, 0xa8d4e6);
  bx(-6 - flip, 0, 1, 7 - flip, 0, 14, 0xc8e8f4);
  bx(-4 - flip, 0, 3, 5 - flip, 0, 12, 0xdcf4fc);
  // Subtle icy seam between the two wedged floe chunks + crisp frosted ice-ridge accents
  bx(-6, 0, 0, 6, 0, 0, 0x6ea8be);
  bx(flip * 4, 1, -11, flip * 6, 1, -8, 0xe4f7ff);
  bx(-flip * 5, 1, 8, -flip * 3, 1, 11, 0xe4f7ff);

  const g = finishVox(w, 1.0, false);
  g.name = `baimenIceFloe_${idx}`;
  return g;
}

/** Build ONE merged cool wet-brick cover mesh for all Phase-1 collapsible `,` channels (only +1 draw call in Phase 1!). */
function buildStaticSlabsMesh(rects: Rect[]): THREE.Mesh | null {
  if (!rects.length) return null;
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], idx: number[] = [];
  // Wet winter city-wall grey bricks matching xp_gate.ts baimen deck cleanly, with subtle damp drainage seams
  const cTop = new THREE.Color(0x5a6670);
  const cAlt = new THREE.Color(0x535f69);
  const cSeam = new THREE.Color(0x3b454f);
  const cSide = new THREE.Color(0x323b44);
  const pushQuad = (
    p0: [number, number, number], p1: [number, number, number], p2: [number, number, number], p3: [number, number, number],
    n: [number, number, number], c: THREE.Color,
  ) => {
    const base = pos.length / 3;
    for (const p of [p0, p1, p2, p3]) { pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); col.push(c.r, c.g, c.b); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const yTop = 0.004, yBot = -0.36;
  for (const r of rects) {
    const nx = Math.max(1, Math.round((r.x1 - r.x0) / MAP_CELL));
    const nz = Math.max(1, Math.round((r.z1 - r.z0) / MAP_CELL));
    const dx = (r.x1 - r.x0) / nx, dz = (r.z1 - r.z0) / nz;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x0 = r.x0 + i * dx, x1 = x0 + dx, z0 = r.z0 + j * dz, z1 = z0 + dz;
      const rim = 0.045;
      pushQuad([x0, yTop - 0.002, z1], [x1, yTop - 0.002, z1], [x1, yTop - 0.002, z0], [x0, yTop - 0.002, z0], [0, 1, 0], cSeam);
      const tileC = ((i + j) & 1) ? cTop : cAlt;
      pushQuad([x0 + rim, yTop, z1 - rim], [x1 - rim, yTop, z1 - rim], [x1 - rim, yTop, z0 + rim], [x0 + rim, yTop, z0 + rim], [0, 1, 0], tileC);
    }
    pushQuad([r.x0, yBot, r.z1], [r.x1, yBot, r.z1], [r.x1, yTop, r.z1], [r.x0, yTop, r.z1], [0, 0, 1], cSide);
    pushQuad([r.x1, yBot, r.z0], [r.x0, yBot, r.z0], [r.x0, yTop, r.z0], [r.x1, yTop, r.z0], [0, 0, -1], cSide);
    pushQuad([r.x1, yBot, r.z1], [r.x1, yBot, r.z0], [r.x1, yTop, r.z0], [r.x1, yTop, r.z1], [1, 0, 0], cSide);
    pushQuad([r.x0, yBot, r.z0], [r.x0, yBot, r.z1], [r.x0, yTop, r.z1], [r.x0, yTop, r.z0], [-1, 0, 0], cSide);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.userData.noBatch = true;
  mesh.name = 'baimenFloorStatic';
  return mesh;
}

/** Partition collapsible flood-channel rects into chunky 2×1 cell wet-brick slabs ordered from North-East sluice -> South-West! */
function sliceIntoWaveSlabs(rects: Rect[]): Array<{ rect: Rect; wave: number }> {
  const out: Array<{ rect: Rect; wave: number }> = [];
  for (const r of rects) {
    const nz = Math.max(1, Math.round((r.z1 - r.z0) / MAP_CELL));
    const dz = (r.z1 - r.z0) / nz;
    const nx = Math.max(1, Math.round((r.x1 - r.x0) / (MAP_CELL * 2.0)));
    const dx = (r.x1 - r.x0) / nx;
    for (let j = 0; j < nz; j++) {
      const z0 = r.z0 + j * dz, z1 = z0 + dz;
      const zMid = (z0 + z1) * 0.5;
      for (let i = 0; i < nx; i++) {
        const x0 = r.x0 + i * dx, x1 = x0 + dx;
        const xMid = (x0 + x1) * 0.5;
        // Distance from NE sluice dam (14.3, -12.6) drives a crisp flood-wave sweep finishing cleanly before the payoff hold!
        const dist = Math.hypot(xMid - DAM_POS.x, zMid - DAM_POS.z);
        const wave = Math.max(0, Math.min(4, Math.floor((dist - 4.0) / 5.8)));
        out.push({ rect: { x0, x1, z0, z1 }, wave });
      }
    }
  }
  return out;
}

export class BaimenSetpiece {
  private group = new THREE.Group();
  private drumGroup: THREE.Group;
  private iceDamGroup: THREE.Group;
  private towerGlowLight: THREE.PointLight;
  private staticSlabs: THREE.Mesh | null = null;
  private drumSolid: Solid;
  private damSolid: Solid;
  private waveSlabs: Array<{ piece: Piece | null; rect: Rect; wave: number; sunk: boolean }> = [];
  private floes: IceFloe[] = [];
  private floeBobT = 0;

  // Intro camera state (~2.25s over-the-shoulder reveal showing full 3-storey White Gate Tower + flooded Xiapi)
  introActive = false;
  introT = 0;
  private readonly introDur = 2.25;

  // Phase 2 rising-flood shift state (~3.75s)
  shiftActive = false;
  shifted = false;
  shiftT = 0;
  private readonly shiftDur = 3.75;
  private damShattered = false;
  private slabsStarted = false;
  private waveBeat = 0;
  private floesSpawned = false;
  private surgeSprayT = 0;

  constructor(private host: BaimenHost, playIntro: boolean) {
    this.group.name = 'baimenSetpiece';

    this.drumGroup = buildWarDrum();
    this.iceDamGroup = buildFrozenIceDam();
    // Single restrained warm amber lantern glow bathing the White Gate Tower SE facade against the cold winter dusk
    this.towerGlowLight = new THREE.PointLight(0xffb44c, 3.2, 13, 1.5);
    this.towerGlowLight.position.set(-10.8, 3.8, -9.2);

    this.group.add(this.drumGroup, this.iceDamGroup, this.towerGlowLight);

    // Phase-1 static wet-brick cover slabs over all `,` collapsible flood channels (1 draw call!)
    const coll = host.sp.fixed?.collapsible ?? [];
    this.staticSlabs = buildStaticSlabsMesh(coll);
    if (this.staticSlabs) this.group.add(this.staticSlabs);

    // Prepare the 4 cardinal floating drift-ice crossings (hidden until Phase 2 flood fills the channels!)
    // Each spans the full 3.92m channel width so players & AI can sprint/dash across cleanly, then cracks & sinks after 2.0s!
    const floeSpecs: ReadonlyArray<readonly [number, number, number, number, boolean]> = [
      // [floeX, floeZ, safeDryBankX, safeDryBankZ, alongZ]
      [   0.0,  -6.86,    0.0,  -3.6, true  ], // North channel -> Drum Dais north bank
      [   0.0,   6.86,    0.0,  10.4, true  ], // South channel -> South Apron
      [-10.78,   0.0,   -14.4,   0.0, false ], // West channel  -> West Rampart
      [ 10.78,   0.0,    14.4,   0.0, false ], // East channel  -> East Rampart
    ];
    this.floes = floeSpecs.map(([fx, fz, bx, bz, alongZ], idx) => {
      const hx = alongZ ? 1.22 : MAP_CELL;
      const hz = alongZ ? MAP_CELL : 1.22;
      const mesh = buildIceFloeMesh(idx, alongZ);
      mesh.position.set(fx, -1.1, fz);
      mesh.visible = false;
      this.group.add(mesh);
      return {
        id: idx,
        x: fx,
        z: fz,
        bankX: bx,
        bankZ: bz,
        rect: { x0: fx - hx, x1: fx + hx, z0: fz - hz, z1: fz + hz },
        mesh,
        state: 'hidden',
        t: 0,
        phase: idx * 1.4,
      };
    });

    host.root.add(this.group);

    // Real gameplay solids for the Central War Drum (permanent cover) & NE Frozen Ice-Dam (shatters in Phase 2)
    this.drumSolid = host.solids.add({
      kind: 'cover', shape: 'box',
      x: DRUM_POS.x, z: DRUM_POS.z, hx: 0.92, hz: 0.92, maxY: 1.55, baseY: 0, slam: true,
    });
    this.damSolid = host.solids.add({
      kind: 'cover', shape: 'box',
      x: DAM_POS.x, z: DAM_POS.z, hx: 1.45, hz: 1.05, maxY: 3.1, baseY: 0, slam: true,
    });
    host.refreshNav();

    if (playIntro) {
      this.introActive = true;
      this.introT = 0;
    }
  }

  get active(): boolean { return this.introActive || this.shiftActive; }
  get locksInput(): boolean { return this.shiftActive; }

  /** True when (x, z) is standing atop any of the 4 temporary floating ice floes (keeps heroSafePos on permanent stone!). */
  onIceFloe(x: number, z: number): boolean {
    if (!this.shifted) return false;
    for (const fl of this.floes) {
      if (fl.state === 'ready' || fl.state === 'cracking') {
        if (x >= fl.rect.x0 - 0.12 && x <= fl.rect.x1 + 0.12 && z >= fl.rect.z0 - 0.12 && z <= fl.rect.z1 + 0.12) return true;
      }
    }
    return false;
  }

  skipIntro() {
    if (!this.introActive) return;
    this.introActive = false;
  }

  /** Trigger Feng Han's Phase-2 ice-dam shatter & rising flood setpiece! */
  startShift() {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.shiftActive = true;
    this.shiftT = 0;
    this.damShattered = false;
    this.slabsStarted = false;
    this.waveBeat = 0;
    this.floesSpawned = false;
    this.surgeSprayT = 0;
    this.host.setHeroInv(25);
    cue('snowWind', 0.95);
    cue('roar', 0.85);
    shake(0.30 * TUNE.shake);
  }

  /** Skip the Phase-2 cutscene cleanly: immediately finalize ice-dam break, exterior flood rise, channel flood, 4 floes, and hero safety! */
  skipShift() {
    if (!this.shiftActive) return;
    if (!this.damShattered) this.doShatterDam();
    this.setExteriorFloodY(EXTERIOR_P2_Y);
    if (this.staticSlabs) {
      this.staticSlabs.parent?.remove(this.staticSlabs);
      this.staticSlabs.geometry.dispose();
      this.staticSlabs = null;
    }
    const coll = this.host.sp.fixed?.collapsible ?? [];
    for (const r of coll) this.host.grid.setPit(r, 'water');
    for (const ws of this.waveSlabs) {
      if (ws.piece && ws.piece.state !== 'gone') this.host.blocks.removePiece(ws.piece);
      ws.sunk = true;
    }
    this.spawnFloatingFloes(true);
    this.host.refreshNav();
    this.ensureHeroSafe();
    this.host.ensureFoesDry();
    this.shiftActive = false;
    this.shifted = true;
    this.host.setHeroInv(0.75);
  }

  private setExteriorFloodY(y: number) {
    const ext = this.host.root.getObjectByName('baimenExteriorFlood');
    if (ext) ext.position.y = y;
  }

  private doShatterDam() {
    this.damShattered = true;
    this.iceDamGroup.visible = false;
    this.damSolid.on = false;
    this.host.refreshNav();
    cue('iceShatter', 1.0);
    cue('boom', 0.95);
    shake(0.50 * TUNE.shake);
    for (const dx of [-1.2, 0.0, 1.2]) {
      const pt = V3(DAM_POS.x + dx, 1.4, DAM_POS.z);
      this.host.blocks.debris.burst(pt, ICE_CHIPS, {
        n: 14, big: 4, speed: 5.2, up: 4.8, spread: 1.0, size: 0.13, floor: -0.5,
      });
      fxChips(pt, ICE_CHIPS, 10);
    }
    fxRing(V3(DAM_POS.x, 0.18, DAM_POS.z), 0xa8ecff, 3.6, { life: 0.55, width: 0.30, fill: 0.10 });
    fxFlare(V3(DAM_POS.x, 1.5, DAM_POS.z), 0xc8f4ff, 3.2, 0.42);
    fxSmoke(V3(DAM_POS.x, 0.9, DAM_POS.z), 0x8fb4c4, 10, { r: 1.4, spd: 2.6, up: 1.4, s: 0.65, life: 0.9 });
  }

  private beginSlabCollapse() {
    this.slabsStarted = true;
    if (this.staticSlabs) {
      this.staticSlabs.parent?.remove(this.staticSlabs);
      this.staticSlabs.geometry.dispose();
      this.staticSlabs = null;
    }
    const coll = this.host.sp.fixed?.collapsible ?? [];
    const chunks = sliceIntoWaveSlabs(coll);
    this.waveSlabs = chunks.map(({ rect, wave }) => {
      // Thick 6-voxel (0.42m) wet grey city-wall brick slabs heaving & washing into dark winter floodwater!
      const p = this.host.blocks.addFloor({
        rect, pit: 'water', thick: 6,
        top: (ix, iz) => (ix % 28 === 0 || iz % 24 === 0) ? 0x3b454f : (((Math.floor(ix / 28) + Math.floor(iz / 24)) & 1) ? 0x5a6670 : 0x525e68),
        side: 0x343e48,
      });
      if (p) {
        this.host.blocks.sink(p, {
          warn: 0.22,
          delay: wave * 0.14,
          tumble: true,
          quietWarn: true,
          splash: FLOOD_SPLASH,
        });
      }
      return { piece: p, rect, wave, sunk: false };
    });
  }

  private emitOvertopSplash(strength: number) {
    // Chunky pale cyan-white voxel waterfall splashes surging right over the north city-wall battlements!
    for (let x = -8.5; x <= 13.5; x += 3.6) {
      const pt = V3(x + (Math.random() - 0.5) * 1.1, 0.28, -18.2);
      this.host.blocks.debris.burst(pt, FLOOD_SPLASH, {
        n: Math.round(5 * strength), big: 2, speed: 2.8, up: 3.4 * strength, spread: 1.0, size: 0.12, floor: -0.5,
      });
      fxSparks(pt, 0xcceeff, 8, 4.2, { life: 0.48 });
    }
  }

  private spawnFloatingFloes(instant: boolean) {
    if (this.floesSpawned) return;
    this.floesSpawned = true;
    for (const fl of this.floes) {
      fl.mesh.visible = true;
      fl.state = instant ? 'ready' : 'rising';
      fl.t = 0;
      fl.mesh.position.set(fl.x, instant ? 0.02 : -0.95, fl.z);
      this.host.grid.set(fl.rect, FLOOR);
      if (!instant) {
        fxRing(V3(fl.x, -0.42, fl.z), 0xbceeff, 1.35, { life: 0.52, width: 0.24, fill: 0.08 });
        this.host.blocks.debris.burst(V3(fl.x, -0.25, fl.z), ICE_CHIPS, {
          n: 7, big: 2, speed: 2.2, up: 2.8, spread: 0.7, size: 0.10, floor: -0.55,
        });
      }
    }
    this.host.refreshNav();
    if (!instant) {
      cue('splash', 0.95);
      cue('freeze', 0.75);
      shake(0.24 * TUNE.shake);
    }
  }

  /** Guarantee hero never finishes Phase-2 shift inside a flooded channel or the War Drum. */
  private ensureHeroSafe() {
    const hp = this.host.heroPos();
    const g = this.host.grid;
    const inPit = !!g.pitAt(hp.x, hp.z) || g.at(hp.x, hp.z) !== FLOOR || this.onIceFloe(hp.x, hp.z);
    const inDrum = Math.abs(hp.x - DRUM_POS.x) < 1.35 && Math.abs(hp.z - DRUM_POS.z) < 1.35;
    if (!inPit && !inDrum) return;
    const anchors: Array<[number, number]> = [
      [  0.0,  11.8 ], // South Apron center
      [  0.0,   1.2 ], // Central War-Drum Dais center (open!)
      [  3.6,  -1.8 ], // Central War-Drum Dais east
      [  0.0, -13.2 ], // North Battlement rampart
      [-15.6,   0.0 ], // West Rampart
      [ 15.6,   0.0 ], // East Rampart
    ];
    let best = anchors[0], bd = Infinity;
    for (const a of anchors) {
      const d = Math.hypot(a[0] - hp.x, a[1] - hp.z);
      if (d < bd) { bd = d; best = a; }
    }
    this.host.placeHeroSafe(best[0], best[1]);
    fxRing(V3(best[0], 0.06, best[1]), 0xdcf4ff, 1.25, { life: 0.45 } as never);
  }

  /** Update the 4 interactive one-shot floating ice floes in Phase 2 (stand -> 2.0s crack -> sink -> 4.5s respawn!). */
  private updateFloes(dt: number) {
    this.floeBobT += dt;
    const hp = this.host.heroPos();
    const hy = this.host.heroY();
    // Quantize gentle floating buoyancy to 4 Hz voxel beats (matches baimen_vista.ts!)
    const bobStep = Math.floor(this.floeBobT * 4) * 0.25;

    for (const fl of this.floes) {
      if (fl.state === 'hidden') continue;
      if (fl.state === 'rising') {
        fl.t += dt;
        const p = smooth(fl.t / 0.45);
        fl.mesh.position.set(fl.x, -0.95 + 0.97 * p, fl.z);
        fl.mesh.rotation.set(0, 0, 0);
        if (fl.t >= 0.45) {
          fl.state = 'ready';
          fl.t = 0;
        }
        continue;
      }

      const heroOn = !this.shiftActive && hy < 0.35
        && hp.x >= fl.rect.x0 - 0.08 && hp.x <= fl.rect.x1 + 0.08
        && hp.z >= fl.rect.z0 - 0.08 && hp.z <= fl.rect.z1 + 0.08;

      if (fl.state === 'ready') {
        const bob = Math.sin(bobStep * 2.2 + fl.phase) * 0.025;
        fl.mesh.position.set(fl.x, 0.02 + bob, fl.z);
        fl.mesh.rotation.set(0, 0, 0);
        if (heroOn) {
          fl.state = 'cracking';
          fl.t = 0;
          cue('stoneCarve', 0.72);
          fxChips(V3(fl.x, 0.08, fl.z), ICE_CHIPS, 6);
          fxRing(V3(fl.x, 0.04, fl.z), 0xaee8ff, 0.95, { life: 0.35, width: 0.16, fill: 0.05 });
        }
      } else if (fl.state === 'cracking') {
        const prevT = fl.t;
        fl.t += dt;
        const u = Math.min(1, fl.t / 2.0);
        // Increasingly urgent stepped shiver + sinking dip so player clearly feels the 2.0s crack window!
        const jitter = (0.025 + u * 0.065) * (Math.floor(fl.t * 18) % 2 === 0 ? 1 : -1);
        fl.mesh.position.set(fl.x + jitter, 0.02 - u * 0.14, fl.z - jitter * 0.6);
        fl.mesh.rotation.set(Math.sin(fl.t * 24) * 0.045 * u, 0, Math.cos(fl.t * 20) * 0.045 * u);
        if (prevT < 1.15 && fl.t >= 1.15) {
          cue('iceShatter', 0.55);
          fxChips(V3(fl.x, 0.08, fl.z), ICE_CHIPS, 8);
          fxRing(V3(fl.x, 0.02, fl.z), 0xd4f4ff, 1.1, { life: 0.32, width: 0.18, fill: 0.06 });
        }
        if (fl.t >= 2.0) {
          fl.state = 'sunk';
          fl.t = 0;
          this.host.grid.setPit(fl.rect, 'water');
          this.host.refreshNav();
          cue('splash', 0.90);
          cue('iceShatter', 0.65);
          fxRing(V3(fl.x, -0.44, fl.z), 0xcceeff, 1.45, { life: 0.48, width: 0.24, fill: 0.08 });
          this.host.blocks.debris.burst(V3(fl.x, -0.15, fl.z), ICE_CHIPS, {
            n: 10, big: 3, speed: 2.6, up: 3.2, spread: 0.85, size: 0.11, floor: -0.55,
          });
          // If Liu Bai is STILL standing on the floe when it plunges, splash & blink her cleanly to the dry stone bank (-8 HP non-lethal)!
          if (heroOn) {
            this.host.splashHeroToBank(fl.bankX, fl.bankZ);
          }
        }
      } else if (fl.state === 'sunk') {
        fl.t += dt;
        const sinkP = smooth(Math.min(1, fl.t / 0.35));
        fl.mesh.position.set(fl.x, -0.12 - 0.98 * sinkP, fl.z);
        fl.mesh.visible = fl.t < 0.38;
        if (fl.t >= 4.5) {
          // Respawn floating ice floe cleanly out of the floodwater!
          fl.mesh.visible = true;
          fl.state = 'rising';
          fl.t = 0;
          this.host.grid.set(fl.rect, FLOOR);
          this.host.refreshNav();
          fxRing(V3(fl.x, -0.44, fl.z), 0xb8e8ff, 1.2, { life: 0.45, width: 0.20, fill: 0.06 });
          cue('splash', 0.48);
        }
      }
    }
  }

  update(dt: number, skipPressed: boolean) {
    // 1) Entry intro camera reveal (~2.25s, skippable after 0.25s)
    if (this.introActive) {
      this.introT += dt;
      if ((skipPressed && this.introT > 0.25) || this.introT >= this.introDur) {
        this.introActive = false;
      }
    }

    // 2) Phase-2 ice-dam shatter & rising flood setpiece (~3.75s, skippable after 0.45s)
    if (this.shiftActive) {
      this.shiftT += dt;
      this.host.setHeroInv(25);
      if (skipPressed && this.shiftT > 0.45) {
        this.skipShift();
        return;
      }

      if (!this.damShattered && this.shiftT >= 0.48) this.doShatterDam();

      // Three dramatic stepped exterior flood surges raising the entire drowned-city water level (-6.2m -> -0.45m)!
      if (this.shiftT >= 0.62 && this.shiftT <= 2.42) {
        const u = Math.max(0, Math.min(1, (this.shiftT - 0.62) / 1.76));
        // Combine smooth surge with 3 distinct stepped wave lifts so the rise reads vividly in motion & screenshots!
        const stage = u * 3;
        const idx = Math.min(2, Math.floor(stage));
        const frac = smooth(stage - idx);
        const steppedU = (idx + frac) / 3;
        const y = EXTERIOR_P1_Y + (EXTERIOR_P2_Y - EXTERIOR_P1_Y) * steppedU;
        this.setExteriorFloodY(y);

        if (idx + 1 > this.waveBeat) {
          this.waveBeat = idx + 1;
          cue('splash', 0.8 + idx * 0.1);
          shake((0.22 + idx * 0.08) * TUNE.shake);
          if (idx === 2) {
            cue('boom', 0.72);
            this.emitOvertopSplash(1.25);
          }
        }
        // Continuous crest splashes once the flood rises near the battlements
        if (u > 0.68) {
          this.surgeSprayT -= dt;
          if (this.surgeSprayT <= 0) {
            this.surgeSprayT = 0.22;
            this.emitOvertopSplash(0.8);
          }
        }
      } else if (this.shiftT > 2.42) {
        this.setExteriorFloodY(EXTERIOR_P2_Y);
      }

      // Begin cascading wet-brick slab collapses from NE sluice -> SW across all 4 flood channels!
      if (!this.slabsStarted && this.shiftT >= 0.68) this.beginSlabCollapse();

      // Emit crisp pale-cyan water rings & frost spray as each slab plunges into the flood!
      for (const ws of this.waveSlabs) {
        if (!ws.sunk && ws.piece && ws.piece.state === 'going') {
          ws.sunk = true;
          const cx = (ws.rect.x0 + ws.rect.x1) * 0.5, cz = (ws.rect.z0 + ws.rect.z1) * 0.5;
          fxRing(V3(cx, -0.44, cz), 0xb6e6ff, 1.05, { life: 0.42, width: 0.22, fill: 0.08 });
          fxSparks(V3(cx, -0.15, cz), 0xd8f4ff, 7, 3.8, { life: 0.42 });
        }
      }

      // Surface the 4 cardinal floating ice floes right as the final slabs plunge so the 2.55s..3.25s hold shows ALL 4 floes cleanly!
      if (!this.floesSpawned && this.shiftT >= 2.28) this.spawnFloatingFloes(false);

      if (this.shiftT >= this.shiftDur) {
        // Ensure every collapsible cell is guaranteed 'water' except our 4 surfaced ice floes
        const coll = this.host.sp.fixed?.collapsible ?? [];
        for (const r of coll) this.host.grid.setPit(r, 'water');
        for (const fl of this.floes) {
          if (fl.state === 'rising' || fl.state === 'ready') this.host.grid.set(fl.rect, FLOOR);
        }
        this.host.refreshNav();
        this.ensureHeroSafe();
        this.host.ensureFoesDry();
        this.shiftActive = false;
        this.shifted = true;
        this.host.setHeroInv(0.75);
      }
    }

    // 3) Update floating ice floes once spawned
    if (this.floesSpawned) this.updateFloes(dt);
  }

  /** Compute blended camera framing during intro reveal or Phase-2 rising flood; returns null during normal combat. */
  camPose(normal: BaimenCam): BaimenCam | null {
    if (this.introActive) {
      const hp = this.host.heroPos();
      // Low over-the-shoulder slightly right-rear of Liu Bai looking NNW -> frames FULL 3-storey 白门楼 on left + flooded Xiapi city on right!
      const shotBase = V3(hp.x + 2.8, 2.55, hp.z + 4.35);
      const shotLook = V3(-4.6, 3.35, -14.2);
      const shotFov = 56;
      const midBase = V3(hp.x + 1.4, 5.8, hp.z + 8.4);
      const midLook = V3(-2.4, 1.3, -12.5);
      const midFov = 51;

      if (this.introT < 1.08) {
        const p = smooth(this.introT / 1.08);
        return {
          base: shotBase.clone().lerp(V3(hp.x + 2.1, 2.95, hp.z + 4.85), p),
          look: shotLook.clone().lerp(V3(-3.6, 2.75, -15.5), p),
          fov: shotFov - 1.5 * p,
        };
      }
      if (this.introT < 1.58) {
        const p = smooth((this.introT - 1.08) / 0.50);
        return {
          base: V3(hp.x + 2.1, 2.95, hp.z + 4.85).lerp(midBase, p),
          look: V3(-3.6, 2.75, -15.5).lerp(midLook, p),
          fov: (shotFov - 1.5) + (midFov - (shotFov - 1.5)) * p,
        };
      }
      const p = smooth((this.introT - 1.58) / (this.introDur - 1.58));
      return {
        base: midBase.clone().lerp(normal.base, p),
        look: midLook.clone().lerp(normal.look, p),
        fov: midFov + (normal.fov - midFov) * p,
      };
    }

    if (this.shiftActive) {
      // Wide elevated tactical view framing NW 白门楼, NE Ice-Dam, North Battlements + exterior flooded city, AND all 4 moat channels!
      const wideBase = V3(1.6, 18.8, 22.8);
      const wideLook = V3(-0.6, 0.2, -5.8);
      const wideFov = 52;
      const holdBase = V3(0.4, 17.6, 24.0);
      const holdLook = V3(-0.8, 0.0, -2.4);

      if (this.shiftT < 0.46) {
        const p = smooth(this.shiftT / 0.46);
        return {
          base: normal.base.clone().lerp(wideBase, p),
          look: normal.look.clone().lerp(wideLook, p),
          fov: normal.fov + (wideFov - normal.fov) * p,
        };
      }
      if (this.shiftT < 2.45) {
        const k = smooth((this.shiftT - 0.46) / (2.45 - 0.46));
        return {
          base: wideBase.clone().lerp(holdBase, k),
          look: wideLook.clone().lerp(holdLook, k),
          fov: wideFov,
        };
      }
      // Crisp half-beat payoff hold (2.45s -> 3.20s): swollen exterior sea + flooded channels + 4 gleaming floating ice floes + 白门楼!
      if (this.shiftT < 3.20) {
        return {
          base: holdBase.clone(),
          look: holdLook.clone(),
          fov: wideFov,
        };
      }
      const p = smooth((this.shiftT - 3.20) / (this.shiftDur - 3.20));
      return {
        base: holdBase.clone().lerp(normal.base, p),
        look: holdLook.clone().lerp(normal.look, p),
        fov: wideFov + (normal.fov - wideFov) * p,
      };
    }

    return null;
  }

  state() {
    const ext = this.host.root.getObjectByName('baimenExteriorFlood');
    return {
      introActive: this.introActive,
      introT: +this.introT.toFixed(2),
      shiftActive: this.shiftActive,
      shifted: this.shifted,
      shiftT: +this.shiftT.toFixed(2),
      exteriorFloodY: ext ? +ext.position.y.toFixed(2) : null,
      floes: this.floes.map(f => ({ id: f.id, state: f.state, x: f.x, z: f.z, t: +f.t.toFixed(2) })),
    };
  }

  dispose() {
    this.drumSolid.on = false;
    this.damSolid.on = false;
    this.group.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry?.dispose();
        const mat = o.material;
        if (Array.isArray(mat)) mat.forEach(m => m.dispose());
        else mat?.dispose();
      }
    });
    this.group.parent?.remove(this.group);
    this.staticSlabs = null;
  }
}
