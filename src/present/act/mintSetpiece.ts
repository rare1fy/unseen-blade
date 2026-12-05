// 12-05 首领场样板（洛阳铸钱场 · 阎虎）：
//   1. 大：场中偏北十几米半熔铜人（十二金人：汉代俑平脸巨首 + 锯开暗红流铜的铠甲躯干 + 摊地巨掌，带碰撞与可跳上站立的手掌）+ 铁链
//   2. 进场亮相镜头：约 2.2 秒低机位过肩俯瞰高台、铜人、高炉与台外三层火城，按任意键可跳过，不黏手
//   3. 变：阎虎 60% 血转二阶段时约 3.2 秒转场演出——镜头拉高 → 砸断铁链、巨首滚落新掩体位 → 地面 `,` 块由北向南先亮先抖再逐排陷落成四座岛与两道窄石梁，演出期间主角无敌、可跳过、结束必落安全岛
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { VoxWorld, voxToon } from '../look/voxkit';
import { CELL } from '../bestiary/kit';
import { MAP_CELL } from '../asm/roomMaps';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import { LY } from '../asm/luoyang/ly_kit';
import type { Rect } from '../asm/types';
import type { Blocks, Piece } from './blocks';
import type { Solids, Solid } from './solids';
import { fxEmbers, fxFlare, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { TUNE } from './tune';

const COL_VOX = 0.14; // 2x stage voxel (14cm) — monumental Han bronze sculpture, crisp bevels, low tri count
const HEAD_START = new THREE.Vector3(3.55, 0, -8.35);
const HEAD_END = new THREE.Vector3(3.05, 0, 8.65);

export interface MintHost {
  root: THREE.Object3D;
  sp: ShapePlan;
  grid: FloorGrid;
  solids: Solids;
  blocks: Blocks;
  refreshNav: () => void;
  heroPos: () => THREE.Vector3;
  placeHeroSafe: (x: number, z: number) => void;
  bossPos: () => THREE.Vector3 | null;
  setHeroInv: (s: number) => void;
}

export interface MintCam {
  base: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

/** Build a merged VoxWorld into a single Group (typically 1 solid mesh + 1 optional glow mesh). */
function finishVox(w: VoxWorld, glowStrength = 1.55): THREE.Group {
  const g = new THREE.Group();
  for (const m of w.build({ glow: glowStrength })) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

/** Build the fallen half-melted bronze colossus torso + outstretched jumpable hand + furnace anchor chain. */
function buildTorsoAndHand(): THREE.Group {
  const w = new VoxWorld(COL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  // Local origin sits at world (-1.0, 0, -8.2); 1 unit = 0.14m
  // 1) Armored Han bronze chest & torso lying on its back (x = -20..+18 => 5.3m, z = -9..+9 => 2.5m, y = 0..16 => 2.24m)
  bx(-18, 0, -8, 16, 12, 8, LY.bronze);
  bx(-16, 13, -7, 15, 15, 7, LY.bronzeL);
  bx(-18, 0, -8, 16, 2, 8, LY.bronzeD);
  // Crisp horizontal Han lamellar armor plate bands (横平竖直铠甲纹)
  for (let x = -12; x <= 12; x += 4) {
    bx(x, 1, -9, x + 2, 13, -8, LY.bronzeD);
    bx(x, 1, 8, x + 2, 13, 9, LY.bronzeD);
    bx(x, 15, -7, x + 1, 16, 7, LY.bronzeD);
  }
  // Broad imperial bronze shoulder pauldrons & neck collar (east end x = +12..+19)
  bx(8, 2, -11, 17, 14, -8, LY.bronze);
  bx(9, 15, -10, 16, 15, -8, LY.bronzeL);
  bx(8, 2, 8, 17, 14, 11, LY.bronze);
  bx(9, 15, 8, 16, 15, 10, LY.bronzeL);
  bx(16, 3, -5, 19, 12, 5, LY.bronzeD);
  // Bright newly hacked copper cut surface on the severed neck collar
  bx(19, 4, -4, 19, 11, 4, LY.copperL);
  bx(19, 5, -3, 19, 10, 3, LY.ember, 1);

  // Heavy bronze waist belt & rectangular buckle
  bx(-8, 1, -9, -5, 16, 9, LY.copperD);
  bx(-7, 15, -3, -6, 17, 3, LY.copperL);

  // 2) Sawn-open half-melted west waist (x = -26..-18): dark crimson -> bright molten orange cut face + vertical dripping copper cascades!
  bx(-24, 0, -7, -18, 10, 7, LY.copperD);
  bx(-25, 0, -6, -19, 7, 6, 0x8a2408);
  bx(-25, 1, -5, -20, 8, 5, 0xe85a0c, 1);
  bx(-24, 2, -3, -21, 6, 3, 0xff8c18, 1);
  bx(-23, 3, -2, -22, 5, 2, 0xffbe38, 1);
  // Chunky molten copper cascades pouring straight down the torso's south flank into the molten edge (zero floating sticks when r6 collapses!)
  bx(-21, 0, 6, -15, 3, 9, 0xa83208, 1);
  bx(-20, 1, 7, -16, 4, 9, 0xf07210, 1);
  bx(-19, -5, 9, -16, 2, 10, 0xf88214, 1);
  bx(-18, -5, 9, -17, 1, 10, 0xffbc34, 1);
  bx(-10, 0, 7, -6, 2, 9, 0xc4420a, 1);
  bx(-9, -5, 9, -7, 1, 10, 0xf47a12, 1);

  // 3) Outstretched Giant Bronze Hand lying flat on the west flagstones (local x = -52..-25 => world x = -8.3..-4.5, y = 0..8 => 0.7..1.12m)
  // Armored forearm & wrist cuff connecting west of melted waist
  bx(-31, 0, -5, -24, 7, 5, LY.bronze);
  bx(-31, 8, -4, -24, 8, 4, LY.bronzeL);
  bx(-32, 0, -6, -30, 8, 6, LY.copperD); // wrist bracer cuff
  // Broad flat bronze palm (y = 0..4 => 0.70m — Liu Bai can jump straight onto the giant palm!)
  bx(-43, 0, -6, -32, 4, 6, LY.bronze);
  bx(-42, 4, -5, -33, 4, 5, LY.bronzeL);
  bx(-42, 0, -6, -32, 1, 6, LY.bronzeD);
  // Five chunky articulated rectangular bronze fingers & splayed thumb (pure orthogonal blocks!)
  // Thumb reaching south-west
  bx(-42, 0, 6, -36, 4, 10, LY.bronze);
  bx(-46, 0, 8, -41, 5, 11, LY.bronzeL);
  bx(-47, 1, 9, -46, 4, 11, LY.copper);
  // Four splayed fingers reaching west, gently cupped upward at fingertips
  const fingers: Array<[number, number, number]> = [
    [-51, -6, 6], // index
    [-53, -2, 7], // middle
    [-52, 2, 6],  // ring
    [-49, 5, 5],  // pinky
  ];
  for (const [fx0, fz, tipH] of fingers) {
    bx(fx0 + 3, 0, fz, -43, 4, fz + 2, LY.bronze);
    bx(fx0 + 3, 4, fz, -43, 4, fz + 2, LY.bronzeL);
    bx(fx0, 1, fz, fx0 + 3, tipH, fz + 2, LY.bronze);
    bx(fx0, tipH, fz, fx0 + 2, tipH, fz + 2, LY.copperL); // bright copper knuckle/nail catch
  }

  // 4) Heavy stone plinth chocks wedged under the fallen torso so it reads solidly grounded
  bx(-15, 0, -10, -8, 3, -8, LY.stoneD);
  bx(4, 0, 8, 12, 3, 10, LY.stoneD);

  const g = finishVox(w, 1.55);
  g.position.set(-1.0, 0, -8.2);
  g.name = 'mintColossusBody';
  return g;
}

/** Build the movable 3.36m-tall flat-faced Han Bronze Warrior Head (centered on its rolling pivot at y = 1.45m). */
function buildColossusHead(): THREE.Group {
  const w = new VoxWorld(COL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  // Local coords shifted by yOff = -10 so pivot (0,0,0) sits near the head's center of mass (~1.40m above ground)!
  const Y = -10;
  // Severed neck collar & glowing freshly-cut molten copper underside (y = 0..3)
  bx(-6, Y + 0, -5, 6, Y + 2, 5, LY.copperD);
  bx(-5, Y + 0, -4, 5, Y + 1, 4, 0xb83812, 1);
  bx(-3, Y + 0, -2, 3, Y + 0, 2, LY.molten, 1);

  // Heavy square Han jaw & chin (y = 3..6)
  bx(-7, Y + 3, -6, 7, Y + 6, 7, LY.bronze);
  bx(-7, Y + 3, -6, 7, Y + 4, 7, LY.bronzeD);

  // Broad flat rectangular Han terracotta-warrior head block (y = 6..18, facing +Z!)
  bx(-8, Y + 6, -7, 8, Y + 18, 7, LY.bronze);
  bx(-7, Y + 18, -6, 7, Y + 19, 6, LY.bronzeL); // crown of skull
  // Flat front face plane (+Z = 8): authentic stoic flat Han terracotta/bronze warrior figurine face!
  bx(-6, Y + 5, 7, 6, Y + 17, 8, LY.bronzeL);
  // Stern thin horizontal mouth crease + subtle chin ridge (dignified Qin/Han colossus, never goofy open box!)
  bx(-3, Y + 7, 8, 3, Y + 7, 8, LY.bronzeD);
  bx(-2, Y + 6, 8, 2, Y + 6, 8, LY.bronze);
  // Straight blocky Han nose bridge
  bx(-1, Y + 9, 8, 1, Y + 14, 9, LY.bronzeL);
  bx(-1, Y + 9, 9, 1, Y + 10, 9, LY.bronzeD);
  // Stern overhanging rectangular brow ridge & deeply shadowed eye sockets
  bx(-6, Y + 15, 8, 6, Y + 16, 9, LY.bronze);
  bx(-6, Y + 16, 8, 6, Y + 16, 9, LY.bronzeL);
  bx(-5, Y + 13, 8, -2, Y + 14, 8, 0x1e2a24); // left shadow eye
  bx(2, Y + 13, 8, 5, Y + 14, 8, 0x1e2a24);   // right shadow eye
  // Freshly hacked bright copper battle-gouge across right cheek
  bx(3, Y + 10, 8, 6, Y + 10, 8, LY.copperL);
  bx(4, Y + 11, 8, 6, Y + 11, 8, LY.copper);
  // Square Han ears on west/east flanks
  bx(-9, Y + 9, -2, -8, Y + 15, 2, LY.bronzeD);
  bx(8, Y + 9, -2, 9, Y + 15, 2, LY.bronzeD);

  // Monumental Han imperial topknot & warrior crown (束发冠, y = 19..24 => total height 24 * 0.14 = 3.36m!)
  bx(-7, Y + 18, -6, 7, Y + 19, 7, LY.bronzeD); // dark oxidized bronze crown base
  bx(-7, Y + 18, 7, 7, Y + 18, 7, LY.copper);    // subtle copper brow band
  bx(-4, Y + 20, -4, 4, Y + 23, 4, LY.bronzeD);
  bx(-3, Y + 24, -3, 3, Y + 24, 3, LY.bronzeL);
  bx(-5, Y + 21, -1, 5, Y + 22, 1, LY.copperL);  // horizontal bronze hairpin bar

  const inner = finishVox(w, 1.4);
  const pivot = new THREE.Group();
  pivot.name = 'mintColossusHead';
  pivot.add(inner);
  pivot.position.set(HEAD_START.x, 1.40, HEAD_START.z);
  pivot.rotation.set(0.08, -0.34, 0.05);
  return pivot;
}

/** Build chunky orthogonal voxel iron chains between pairs of world points (1 single draw call). */
function buildChainsMesh(chords: Array<[THREE.Vector3, THREE.Vector3, number]>): THREE.Mesh {
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], idx: number[] = [];
  const cA = new THREE.Color(0x5c5b66), cB = new THREE.Color(0x8a8996);
  const addBox = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, bright: boolean) => {
    const c = bright ? cB : cA;
    const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy, z0 = cz - hz, z1 = cz + hz;
    const faces: Array<[[number, number, number][], [number, number, number], number]> = [
      [[[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], 1.2],
      [[[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], 0.65],
      [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], 1.05],
      [[[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], 0.85],
      [[[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], 0.95],
      [[[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], 0.9],
    ];
    for (const [pts, n, mul] of faces) {
      const base = pos.length / 3;
      for (const p of pts) {
        pos.push(p[0], p[1], p[2]);
        nrm.push(n[0], n[1], n[2]);
        col.push(Math.min(1, c.r * mul), Math.min(1, c.g * mul), Math.min(1, c.b * mul));
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };
  for (const [a, b, sag] of chords) {
    const dist = a.distanceTo(b), steps = Math.max(8, Math.round(dist / 0.34));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const y = a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * sag;
      // Chunky alternating horizontal / vertical forged iron chain links
      const horiz = (i & 1) === 0;
      addBox(x, y, z, horiz ? 0.22 : 0.13, horiz ? 0.13 : 0.22, horiz ? 0.22 : 0.14, (i & 1) === 0);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.castShadow = true;
  mesh.userData.noBatch = true;
  mesh.name = 'mintIronChains';
  return mesh;
}

/** Build ONE merged flagstone cover mesh for all Phase-1 collapsible `,` cells (only +1 draw call in Phase 1!). */
function buildStaticSlabsMesh(rects: Rect[]): THREE.Mesh | null {
  if (!rects.length) return null;
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], idx: number[] = [];
  const cTop = new THREE.Color(0x64584e), cJoint = new THREE.Color(0x584d44), cCrack = new THREE.Color(0x3a2f2a), cSide = new THREE.Color(0x453b35);
  const pushQuad = (
    p0: [number, number, number], p1: [number, number, number], p2: [number, number, number], p3: [number, number, number],
    n: [number, number, number], c: THREE.Color,
  ) => {
    const base = pos.length / 3;
    for (const p of [p0, p1, p2, p3]) { pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); col.push(c.r, c.g, c.b); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const yTop = 0.004, yBot = -0.32;
  for (const r of rects) {
    // Subdivide along map-cell grid (1.96m) so flagstones match the surrounding courtyard paving + show subtle crack seams
    const nx = Math.max(1, Math.round((r.x1 - r.x0) / MAP_CELL));
    const nz = Math.max(1, Math.round((r.z1 - r.z0) / MAP_CELL));
    const dx = (r.x1 - r.x0) / nx, dz = (r.z1 - r.z0) / nz;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x0 = r.x0 + i * dx, x1 = x0 + dx, z0 = r.z0 + j * dz, z1 = z0 + dz;
      const rim = 0.09;
      // Outer hairline crack seam + main stone slab top
      pushQuad([x0, yTop - 0.002, z1], [x1, yTop - 0.002, z1], [x1, yTop - 0.002, z0], [x0, yTop - 0.002, z0], [0, 1, 0], cCrack);
      const tileC = ((i + j) & 1) ? cTop : cJoint;
      pushQuad([x0 + rim, yTop, z1 - rim], [x1 - rim, yTop, z1 - rim], [x1 - rim, yTop, z0 + rim], [x0 + rim, yTop, z0 + rim], [0, 1, 0], tileC);
    }
    // Slab skirt sides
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
  mesh.userData.noBatch = true;
  mesh.name = 'mintFloorStatic';
  return mesh;
}

/** Partition collapsible rects into clean row-banded North->South wave slabs (~16 chunks max) for `blocks.addFloor` + `blocks.sink`. */
function sliceIntoWaveSlabs(rects: Rect[]): Array<{ rect: Rect; wave: number }> {
  const out: Array<{ rect: Rect; wave: number }> = [];
  for (const r of rects) {
    const nz = Math.max(1, Math.round((r.z1 - r.z0) / MAP_CELL));
    const dz = (r.z1 - r.z0) / nz;
    for (let j = 0; j < nz; j++) {
      const z0 = r.z0 + j * dz, z1 = z0 + dz;
      const zMid = (z0 + z1) * 0.5;
      // Split very wide horizontal bands (> 4 cells) into 2 chunks so they drop like massive masonry plates
      const w = r.x1 - r.x0;
      const sub: Rect[] = w > MAP_CELL * 4.5
        ? [{ x0: r.x0, x1: (r.x0 + r.x1) * 0.5, z0, z1 }, { x0: (r.x0 + r.x1) * 0.5, x1: r.x1, z0, z1 }]
        : [{ x0: r.x0, x1: r.x1, z0, z1 }];
      // Wave index strictly North -> South (-6.9m .. +8.8m => wave 0..4)
      const wave = zMid < -5.2 ? 0 : zMid < -3.0 ? 1 : zMid < 2.8 ? 2 : zMid < 5.2 ? 3 : 4;
      for (const q of sub) out.push({ rect: q, wave });
    }
  }
  return out;
}

export class MintSetpiece {
  private group = new THREE.Group();
  private torsoGroup: THREE.Group;
  private headGroup: THREE.Group;
  private headChains: THREE.Mesh;
  private torsoChain: THREE.Mesh;
  private staticSlabs: THREE.Mesh | null = null;
  private headSolid: Solid;
  private extraSolids: Solid[] = [];
  private waveSlabs: Array<{ piece: Piece | null; rect: Rect; wave: number; sunk: boolean }> = [];
  private dripT = 0;

  // Intro camera state (~2.25s over-the-shoulder reveal)
  introActive = false;
  introT = 0;
  private readonly introDur = 2.25;

  // Phase 2 shift state (~3.25s chains snap + head rolls + floor collapses N->S)
  shiftActive = false;
  shifted = false;
  shiftT = 0;
  private readonly shiftDur = 3.25;
  private chainsSnapped = false;
  private slabsStarted = false;
  private bouncesDone = 0;
  private headSettled = false;

  constructor(private host: MintHost, playIntro: boolean) {
    this.group.name = 'mintSetpiece';
    this.torsoGroup = buildTorsoAndHand();
    this.headGroup = buildColossusHead();

    // Taut iron chains anchoring the giant head (snap in Phase 2!) and shoulder (stays)
    this.headChains = buildChainsMesh([
      [V3(14.0, 4.1, -12.6), V3(4.2, 2.55, -8.7), 0.45],
      [V3(6.4, 0.72, -17.8), V3(3.9, 1.85, -9.1), 0.35],
    ]);
    this.torsoChain = buildChainsMesh([
      [V3(-13.8, 3.6, -12.6), V3(-2.6, 2.05, -9.1), 0.5],
    ]);

    this.group.add(this.torsoGroup, this.headGroup, this.headChains, this.torsoChain);

    // Phase-1 static stone cover slabs over all `,` collapsible pits (1 draw call!)
    const coll = host.sp.fixed?.collapsible ?? [];
    this.staticSlabs = buildStaticSlabsMesh(coll);
    if (this.staticSlabs) this.group.add(this.staticSlabs);

    host.root.add(this.group);

    // Register real gameplay cover solids for torso, outstretched hand (jumpable palm!), and movable head
    const sTorso = host.solids.add({ kind: 'cover', shape: 'box', x: -1.0, z: -8.15, hx: 2.55, hz: 1.15, maxY: 2.25, baseY: 0, slam: true });
    const sWrist = host.solids.add({ kind: 'cover', shape: 'box', x: -4.7, z: -8.15, hx: 0.85, hz: 0.85, maxY: 1.05, baseY: 0, slam: true });
    const sPalm = host.solids.add({ kind: 'cover', shape: 'box', x: -6.65, z: -8.0, hx: 1.45, hz: 1.12, maxY: 0.68, baseY: 0, slam: true });
    this.extraSolids.push(sTorso, sWrist, sPalm);
    this.headSolid = host.solids.add({ kind: 'cover', shape: 'box', x: HEAD_START.x, z: HEAD_START.z, hx: 1.15, hz: 1.15, maxY: 3.1, baseY: 0, slam: true });
    host.refreshNav();

    if (playIntro) {
      this.introActive = true;
      this.introT = 0;
    }
  }

  /** True when either intro reveal or Phase-2 collapse sequence is actively driving the camera. */
  get active(): boolean { return this.introActive || this.shiftActive; }
  /** Lock combat input during the Phase-2 spectacle (intro already runs in phase='intro', both are skippable!). */
  get locksInput(): boolean { return this.shiftActive; }

  skipIntro() {
    if (!this.introActive) return;
    this.introActive = false;
  }

  /** Trigger Yan Hu's Phase-2 battlefield collapse setpiece! */
  startShift() {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.shiftActive = true;
    this.shiftT = 0;
    this.chainsSnapped = false;
    this.slabsStarted = false;
    this.bouncesDone = 0;
    this.headSettled = false;
    this.host.setHeroInv(25);
    cue('roar', 1.0);
    shake(0.35 * TUNE.shake);
  }

  /** Skip the Phase-2 cutscene cleanly: immediately finalize head roll, floor collapse, and hero safety! */
  skipShift() {
    if (!this.shiftActive) return;
    if (!this.chainsSnapped) this.doSnapChains();
    if (!this.headSettled) this.settleHead();
    // Finalize all collapsible slabs straight into molten pit
    if (this.staticSlabs) {
      this.staticSlabs.parent?.remove(this.staticSlabs);
      this.staticSlabs.geometry.dispose();
      this.staticSlabs = null;
    }
    const coll = this.host.sp.fixed?.collapsible ?? [];
    for (const r of coll) this.host.grid.setPit(r, 'molten');
    for (const ws of this.waveSlabs) {
      if (ws.piece && ws.piece.state !== 'gone') this.host.blocks.removePiece(ws.piece);
      ws.sunk = true;
    }
    this.host.refreshNav();
    this.ensureHeroSafe();
    this.shiftActive = false;
    this.shifted = true;
    this.host.setHeroInv(0.75);
  }

  private doSnapChains() {
    this.chainsSnapped = true;
    this.headChains.visible = false;
    cue('ropeSnap', 1.0);
    cue('wallSlam', 0.85);
    shake(0.42 * TUNE.shake);
    // Burst flying iron chain links & hot sparks from both anchor breaks
    for (const pt of [V3(4.2, 2.5, -8.7), V3(9.0, 3.1, -10.5), V3(5.0, 1.3, -13.0)]) {
      this.host.blocks.debris.burst(pt, [LY.iron, LY.ironL, 0xffaa44], { n: 10, big: 3, speed: 4.5, up: 3.4, spread: 0.6, size: 0.09, floor: 0 });
      fxSparks(pt, 0xffc864, 18, 6.5, { life: 0.45 });
    }
    fxFlare(V3(4.2, 2.3, -8.6), 0xffb848, 2.2, 0.3);
    // Detach Phase-1 head solid while it rolls
    this.headSolid.on = false;
    this.host.refreshNav();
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
      const p = this.host.blocks.addFloor({
        rect, pit: 'molten', thick: 4,
        top: (ix, iz) => ((Math.floor(ix / 14) + Math.floor(iz / 14)) & 1) ? 0x5c5249 : 0x4b423b,
        side: 0x3b332e,
      });
      if (p) this.host.blocks.sink(p, { warn: 0.56, delay: wave * 0.28 });
      return { piece: p, rect, wave, sunk: false };
    });
  }

  private settleHead() {
    this.headSettled = true;
    this.headGroup.position.set(HEAD_END.x, 1.40, HEAD_END.z);
    this.headGroup.rotation.set(0.10, -0.52, 0.12);
    // Register Phase-2 head cover solid at its new resting place on the South Island!
    this.headSolid.x = HEAD_END.x;
    this.headSolid.z = HEAD_END.z;
    this.headSolid.on = true;
    this.host.refreshNav();
    this.host.blocks.scar(HEAD_END.x, HEAD_END.z, 'slam', { r: 2.1 });
    fxSmoke(V3(HEAD_END.x, 0.35, HEAD_END.z), 0x8a7868, 12, { r: 1.4, spd: 2.2, up: 0.9, s: 0.55, life: 0.85 });
    fxSparks(V3(HEAD_END.x, 0.5, HEAD_END.z), 0xffb858, 16, 5.5);
    cue('wallSlam', 1.0);
    shake(0.45 * TUNE.shake);
  }

  /** Guarantee hero never finishes Phase-2 shift standing on a molten pit or inside the rolled head. */
  private ensureHeroSafe() {
    const hp = this.host.heroPos();
    const g = this.host.grid;
    const inPit = !!g.pitAt(hp.x, hp.z) || g.at(hp.x, hp.z) !== FLOOR;
    const inHead = Math.abs(hp.x - HEAD_END.x) < 1.75 && Math.abs(hp.z - HEAD_END.z) < 1.75;
    if (!inPit && !inHead) return;
    // Pick nearest safe interior point on one of the 4 Phase-2 islands (away from pit lips & head)
    const anchors: Array<[number, number]> = [
      [0.0, 12.2],     // South Island center
      [-4.2, 12.6],    // South Island west
      [-1.0, -13.0],   // North Island center
      [7.8, -12.5],    // North Island east
      [-16.8, 0.0],    // West Island
      [16.8, 0.0],     // East Island
    ];
    let best = anchors[0], bd = Infinity;
    for (const a of anchors) {
      const d = Math.hypot(a[0] - hp.x, a[1] - hp.z);
      if (d < bd) { bd = d; best = a; }
    }
    this.host.placeHeroSafe(best[0], best[1]);
    fxRing(V3(best[0], 0.06, best[1]), 0xe8f4ff, 1.2, { life: 0.45 } as never);
  }

  update(dt: number, skipPressed: boolean) {
    // Ambient molten copper dripping from the colossus's sawn waist into the canal below!
    this.dripT -= dt;
    if (this.dripT <= 0) {
      this.dripT = 0.22;
      fxEmbers(V3(-3.45 + Math.random() * 0.7, 0.15, -6.75), 0xff8c28, 2, { r: 0.18, up: 0.6, life: 0.55 });
      if (Math.random() < 0.45) fxEmbers(V3(-2.15, 0.1, -6.75), 0xffaa38, 1, { r: 0.12, up: 0.5, life: 0.5 });
    }

    // 1) Entry intro camera reveal (~2.25s, skippable after 0.25s)
    if (this.introActive) {
      this.introT += dt;
      if ((skipPressed && this.introT > 0.25) || this.introT >= this.introDur) {
        this.introActive = false;
      }
    }

    // 2) Phase-2 collapse setpiece (~3.25s, skippable after 0.45s)
    if (this.shiftActive) {
      this.shiftT += dt;
      this.host.setHeroInv(25);
      if (skipPressed && this.shiftT > 0.45) {
        this.skipShift();
        return;
      }
      if (!this.chainsSnapped && this.shiftT >= 0.55) this.doSnapChains();

      // Animate rolling 3.36m bronze head (0.58s -> 1.85s) across the East causeway to the South Island!
      if (this.chainsSnapped && !this.headSettled) {
        const u = Math.max(0, Math.min(1, (this.shiftT - 0.58) / 1.27));
        const e = u < 0.85 ? u / 0.85 : 1;
        // Slight arc along East causeway (x = +3.55 -> +6.6 -> +3.05) so it visually thunder-rolls down the stone bridge!
        const arcX = Math.sin(e * Math.PI) * 3.1;
        const hx = HEAD_START.x + (HEAD_END.x - HEAD_START.x) * e + arcX;
        const hz = HEAD_START.z + (HEAD_END.z - HEAD_START.z) * e;
        // Three weighty bounces as the bronze head tumbles southward
        const bounce = Math.abs(Math.sin(e * Math.PI * 3)) * (1 - e * 0.65) * 0.72;
        this.headGroup.position.set(hx, 1.40 + bounce, hz);
        this.headGroup.rotation.set(0.08 + e * Math.PI * 2.0, -0.34 - 0.18 * e, 0.05 + 0.07 * e + Math.sin(e * Math.PI * 3) * 0.14);

        const bounceIdx = Math.floor(e * 3);
        if (bounceIdx > this.bouncesDone && bounceIdx < 3) {
          this.bouncesDone = bounceIdx;
          shake(0.28 * TUNE.shake);
          cue('wallSlam', 0.72);
          fxSmoke(V3(hx, 0.2, hz), 0x827264, 7, { r: 0.9, spd: 1.8, up: 0.7, s: 0.45, life: 0.7 });
          fxSparks(V3(hx, 0.35, hz), 0xffaa44, 10, 4.5);
          this.host.blocks.scar(hx, hz, 'slam', { r: 1.4 });
        }
        if (u >= 1) this.settleHead();
      }

      // Start the North->South floor collapse waves at t = 0.95s
      if (!this.slabsStarted && this.shiftT >= 0.95) this.beginSlabCollapse();

      // Emit molten upwelling ember bursts as each wave sinks into the liquid copper!
      for (const ws of this.waveSlabs) {
        if (!ws.sunk && ws.piece && ws.piece.state === 'going') {
          ws.sunk = true;
          const cx = (ws.rect.x0 + ws.rect.x1) * 0.5, cz = (ws.rect.z0 + ws.rect.z1) * 0.5;
          fxEmbers(V3(cx, -0.25, cz), 0xff8a24, 10, { r: 1.2, up: 2.6, life: 0.75 });
          fxFlare(V3(cx, -0.1, cz), 0xff9a34, 1.8, 0.3);
        }
      }

      if (this.shiftT >= this.shiftDur) {
        this.ensureHeroSafe();
        this.shiftActive = false;
        this.shifted = true;
        this.host.setHeroInv(0.75);
      }
    }
  }

  /** Compute blended camera framing during intro reveal or Phase-2 collapse; returns null during regular combat. */
  camPose(normal: MintCam): MintCam | null {
    if (this.introActive) {
      const hp = this.host.heroPos();
      // Phase A (0..1.05s): Dramatic low over-the-shoulder vista from behind Liu Bai looking over the dais, colossus, furnace & burning Luoyang!
      const shotBase = V3(hp.x - 1.35, 2.45, hp.z + 3.85);
      const shotLook = V3(-0.35, 0.45, -18.5);
      const shotFov = 54;
      // Phase B (1.05..1.55s): Slight crane lift showing the colossus + molten canal + burning capital
      const midBase = V3(hp.x * 0.5, 5.6, hp.z + 8.6);
      const midLook = V3(0.0, -0.2, -13.0);
      const midFov = 50;

      if (this.introT < 1.05) {
        const p = smooth(this.introT / 1.05);
        return {
          base: shotBase.clone().lerp(V3(hp.x - 0.9, 2.75, hp.z + 4.35), p),
          look: shotLook.clone().lerp(V3(0.0, 0.25, -17.0), p),
          fov: shotFov - 1.5 * p,
        };
      }
      if (this.introT < 1.55) {
        const p = smooth((this.introT - 1.05) / 0.50);
        return {
          base: V3(hp.x - 0.9, 2.75, hp.z + 4.35).lerp(midBase, p),
          look: V3(0.0, 0.25, -17.0).lerp(midLook, p),
          fov: (shotFov - 1.5) + (midFov - (shotFov - 1.5)) * p,
        };
      }
      const p = smooth((this.introT - 1.55) / (this.introDur - 1.55));
      return {
        base: midBase.clone().lerp(normal.base, p),
        look: midLook.clone().lerp(normal.look, p),
        fov: midFov + (normal.fov - midFov) * p,
      };
    }

    if (this.shiftActive) {
      // Wide elevated tactical spectacle framing showing the entire arena, colossus, rolling head, and all 4 collapsing islands!
      const wideBase = V3(0.0, 18.6, 22.8);
      const wideLook = V3(0.0, -0.6, -2.8);
      const wideFov = 50;
      if (this.shiftT < 0.50) {
        const p = smooth(this.shiftT / 0.50);
        return {
          base: normal.base.clone().lerp(wideBase, p),
          look: normal.look.clone().lerp(wideLook, p),
          fov: normal.fov + (wideFov - normal.fov) * p,
        };
      }
      if (this.shiftT < this.shiftDur - 0.55) {
        // Gentle slow follow southward as the head rolls & collapse waves advance
        const k = smooth((this.shiftT - 0.50) / (this.shiftDur - 1.05));
        return {
          base: V3(0.0, 18.6 - 0.8 * k, 22.8 + 1.8 * k),
          look: V3(0.0, -0.6, -4.2 + 3.8 * k),
          fov: wideFov,
        };
      }
      const p = smooth((this.shiftT - (this.shiftDur - 0.55)) / 0.55);
      return {
        base: V3(0.0, 17.8, 24.6).lerp(normal.base, p),
        look: V3(0.0, -0.6, -0.4).lerp(normal.look, p),
        fov: wideFov + (normal.fov - wideFov) * p,
      };
    }

    return null;
  }

  state() {
    return {
      introActive: this.introActive,
      introT: +this.introT.toFixed(2),
      shiftActive: this.shiftActive,
      shifted: this.shifted,
      shiftT: +this.shiftT.toFixed(2),
      headPos: [
        +this.headGroup.position.x.toFixed(2),
        +this.headGroup.position.y.toFixed(2),
        +this.headGroup.position.z.toFixed(2),
      ],
    };
  }

  dispose() {
    this.headSolid.on = false;
    for (const s of this.extraSolids) s.on = false;
    this.extraSolids = [];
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

void voxToon; void CELL;
