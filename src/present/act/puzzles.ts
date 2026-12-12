import { finishBuild } from '../engine/buildSteps';
import type { ContactBatch } from '../engine/contactBatch';
// 定死的屋子里会动的东西（11-18，docs/LEVEL_DESIGN.md「小解谜」；用户：「甚至可以加点小解密元素」，六种都做、少数开路多数可选）。
// 都围着「她看不见，靠听」：每个机关自己往外渗淡淡的声纹（地上一圈圈），砍上去有它自己的声音。
//   门 D：分区的门，这一块打完开（两扇门板往里转开、扬尘）；机关门 G：铜铃 / 压板开
//   空心墙 ?：她走近时墙缝里渗声纹；砍一下空响，砍三下塌开，后面是暗室
//   木栅 X：火油坛在旁边炸开就烧掉
//   吊桥 - + 绳桩 r：桥吊在半空（立着），砍断绳桩桥砸下来，接上对岸
//   铜铃 b ×3：这一块清了以后三只铃按顺序各响一声（各出一圈声纹）；照同样的顺序砍铃，机关门开；砍错三只一起乱响，重来
//   赏 $：走过去拿（一间屋一次）
// 格子图（asm/roomShape.ts FloorGrid）跟着变：门开 / 墙塌 / 木栅烧掉 / 桥落下 → 那几格变成能走的地。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { VoxWorld } from '../look/voxkit';
import { setPropOcc } from '../look/occlude';
import { CELL } from '../bestiary/kit';
import { V3 } from '../engine/world';
import { PALPHA, TILE } from '../engine/particles';
import { fxSmoke, fxRing, fxChips, fxEmbers, fxFlare } from '../fx/fx';
import { shake, after } from '../engine/clock';
import { cue } from '../../audio/cues';
import { M } from '../scenes/props';
import { FloorGrid, FLOOR, OUT, type ShapePlan } from '../asm/roomShape';
import { gateHouse, gateLeaf, wallPiece, WALL, wallHOf, type WallStyle } from '../asm/arena';
import { usesNewRiverBank, waterLevelAt } from '../asm/riverBankLogic';
import { setNaturalWaterDrain, waterRipple } from '../look/waterNatural';
import { createCausewayRunoff, type CausewayRunoffRig } from '../look/causewayRunoff';
import { barricade } from './gates';
import { LiquidCopper } from '../asm/luoyang/molten';
import { LampSystem, type LampChangeListener } from './lamps';
import { buildAmbushWall, disposeAmbushWall, startAmbushWallAnim, stepAmbushWallAnim, stepAmbushWallChunks, type AmbushWallOutcome, type AmbushWallVisual } from './ambushWall';
import type { Rect } from '../asm/types';
import { BattleGround } from './battleGround';

/** a blow of the hero's, in the shapes act/breakables.ts takes */
export type Strike = { k: 'arc'; x: number; z: number; yaw: number; range: number; half: number } | { k: 'circle'; x: number; z: number; r: number }
  | { k: 'seg'; ax: number; az: number; bx: number; bz: number; r: number };
/** does the blow reach a thing of radius rad at (x, z)? */
function reaches(s: Strike, x: number, z: number, rad: number) {
  if (s.k === 'circle') return Math.hypot(x - s.x, z - s.z) <= s.r + rad;
  if (s.k === 'seg') { const abx = s.bx - s.ax, abz = s.bz - s.az, L2 = Math.max(1e-4, abx * abx + abz * abz), t = Math.max(0, Math.min(1, ((x - s.ax) * abx + (z - s.az) * abz) / L2)); return Math.hypot(x - (s.ax + abx * t), z - (s.az + abz * t)) <= s.r + rad; }
  const dx = x - s.x, dz = z - s.z, l = Math.hypot(dx, dz); if (l > s.range + rad) return false;
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw); return l < rad + 0.4 || Math.abs(Math.atan2(dx * fz - dz * fx, dx * fx + dz * fz)) <= s.half;
}
/** the point of a rect nearest to (x, z) */
const nearest = (r: Rect, x: number, z: number): [number, number] => [Math.max(r.x0, Math.min(r.x1, x)), Math.max(r.z0, Math.min(r.z1, z))];
const strikeAt = (s: Strike): [number, number] => s.k === 'seg' ? [s.bx, s.bz] : [s.x, s.z];

const COL = { wood: 0x6e5238, woodD: 0x4a3622, woodL: 0x8e6e4c, red: 0x8e3b2c, redD: 0x6a2b21, redL: 0xa44c36, iron: 0x4a4f5a, ironL: 0x6e7480, tile: 0x56585e, tileD: 0x3a3c42,
  bronze: 0x8a6a34, bronzeD: 0x5e4a26, bronzeL: 0xb08a48, rope: 0x9a8058, ropeD: 0x7a6440, stone: 0x86827a, stoneD: 0x67635c, gold: 0xe8c060, goldD: 0xa88430, cloth: 0x7a2a22 };
const HINT = 0xbfe0ff, GOOD = 0xffd27a;
// 11-19 (用户：「可交互的场景解密物件要有特效提示噢」): every piece she can use shows it all the time, not only when she is close —
// a square ring on the ground round it (横平竖直, no round glow), cool white / pale cyan (the exits' gold is another thing), breathing
// slowly; as she comes near it brightens and the breath quickens; when she is close enough to use it (a blow reaches it, a plate under
// her) it lights up once. One mesh per piece, flat on the floor, no new pass
const CUE_GEO = (() => { const g = new THREE.BufferGeometry(), o = 1, i = 0.8;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-o, 0, -o, o, 0, -o, o, 0, o, -o, 0, o, -i, 0, -i, i, 0, -i, i, 0, i, -i, 0, i]), 3));
  g.setIndex([0, 5, 1, 0, 4, 5, 1, 6, 2, 1, 5, 6, 2, 7, 3, 2, 6, 7, 3, 4, 0, 3, 7, 4]); return g; })();
/** the cue's colour: a clear cyan that holds on sunlit sand and on night snow alike (HINT's pale blue washed out by day) */
const CUE_COL = 0x62d4ff;
const BOMB_COL = 0xff9a3c;
const PLATE_COL = 0x72e6c8;
const MYTHIC_COL = 0xff6e30;
/** flat glowing diamond used for causal sound-wave pulses racing from trigger → target */
const PULSE_GEO = (() => {
  const g = new THREE.BufferGeometry(), s = 0.24;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, -s, s, 0, 0, 0, 0, s, -s, 0, 0]), 3));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  return g;
})();
const PIP_GEO = new THREE.BoxGeometry(0.16, 0.16, 0.16);
/** Tapered crossed-plane helper: wider glowing base smoothly narrowing to a razor-slender tip (zero blunt bar!) */
function taperedCross(bw: number, tw: number) {
  const mk = (rotY: number) => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array([-bw, 0, 0, bw, 0, 0, tw, 1, 0, -tw, 1, 0]);
    const uv = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    if (rotY) g.rotateY(rotY);
    return g;
  };
  const a = mk(0), b = mk(Math.PI / 2);
  const g = mergeGeometries([a, b]); a.dispose(); b.dispose();
  return g;
}
/** Inner razor-slender tapered loot needle (0.24m wide at chest lid → 0.028m needle-fine tip!) */
const BEAM_GEO = taperedCross(0.12, 0.014);
/** Soft short base-bloom skirt hugging only the lower 45% around the chest lid */
const BEAM_HALO_GEO = taperedCross(0.34, 0.04);
/** Procedural DataTexture: crisp white-hot core + rich tinted rim + smooth vertical fade to alpha=0 (reads cleanly in both daylight & night!) */
const BEAM_TEX = (() => {
  const W = 32, H = 128, data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1); // 0 = bottom, 1 = top
    const vIn = Math.min(1, v / 0.06);
    // Hold luminous visibility cleanly through lower half, then feather smoothly to 0 before the tip
    const vOut = Math.pow(Math.max(0, 1 - v), 1.65);
    const vFade = vIn * vOut;
    for (let x = 0; x < W; x++) {
      const hx = Math.abs(x / (W - 1) - 0.5) * 2; // 0 = center filament, 1 = edge
      const core = Math.pow(Math.max(0, 1 - hx * 1.45), 1.6);
      const rim = Math.pow(Math.max(0, 1 - hx), 2.0) * 0.72;
      const a = Math.min(1, (core * 0.95 + rim) * vFade);
      const idx = (y * W + x) * 4;
      // White-hot center blends into rich saturated material tint at edges so it pops against bright daytime walls too
      data[idx] = 255;
      data[idx + 1] = Math.round(215 + 40 * core);
      data[idx + 2] = Math.round(145 + 110 * core);
      data[idx + 3] = Math.round(a * 255);
    }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
})();
/** delicate miniature spinning treasure star-glint inside the slender beam core */
const GEM_GEO = new THREE.OctahedronGeometry(0.10, 0);
export type RewardTier = 'gold' | 'mythic';
interface Cue { m: THREE.Mesh; wave: THREE.Mesh; x: number; z: number; hx: number; hz: number; reach: number; k: number; ready: boolean; flash: number; ph: number; on: () => boolean }
interface Trail { meshes: THREE.Mesh[]; x0: number; z0: number; x1: number; z1: number; t: number; dur: number }
const BUBBLE = new THREE.Color(0xb8d8e0);
// (shadows as VoxWorld.build sets them: a big build hands its shadow to invisible tiles — act-55 微信帧率)
const mesh = (vw: VoxWorld) => { const g = new THREE.Group(); for (const m of vw.build({ rim: 0.3, edge: 0.16, ground: false })) g.add(m); return g; };

type PieceKind = 'door' | 'gate' | 'hollow' | 'barricade';
interface Piece {
  kind: PieceKind; rect: Rect; open: boolean;
  /** true once grid.set(rect, FLOOR) has cleared collision (unlocked early while visual swing finishes so open doors never feel like airwalls) */
  passable?: boolean;
  /** true once all linked pressure plates solved this gate — permanently latched open so secret rooms can never trap the player inside! */
  latched?: boolean;
  /** the way through runs along z (the piece spans x) or along x */
  run: 'x' | 'z';
  /** the floor's pieces on either end of the way through (zone labels at the start) */
  sides: [number, number];
  g: THREE.Group; t: number; hits: number; hintT: number;
  /** a door's two leaves (pivots at the posts) */ leaves?: THREE.Group[];
  /** the heap a hollow wall falls to */ rubble?: THREE.Group;
  /** luminous crack seam on a hollow wall that widens with each hit */ seam?: THREE.Mesh;
  /** named ambush hollow wall index (undefined for regular secret-room hollow walls) */ ambushIdx?: number;
  /** true for unoccupied ambush walls: solid, no heard rings, dull clack on hit, never breaks */ ambushInert?: boolean;
  /** ambush wall visual rig (thin mud wall + flat thatched lean-to + low rubble) */ ambushVis?: AmbushWallVisual;
  /** world-space unit direction pointing from ambush wall into the alley */ alleyDir?: [number, number];
}
interface DropPost { pos: [number, number]; y: number; rope: THREE.Mesh; pier?: boolean }
interface Drop { rect: Rect; post: [number, number]; postY: number; posts: DropPost[]; pivot: THREE.Group; rope: THREE.Mesh; axis: 'x' | 'z'; sign: number; liftAngle: number; dropDur: number; t: number; down: boolean; passable?: boolean; hintT: number }
interface Bell { x: number; z: number; baseY: number; g: THREE.Group; bell: THREE.Group; note: number; swing: number; halo: THREE.Mesh }
interface Reward { x: number; z: number; baseY: number; zone: number; g: THREE.Group; beam: THREE.Mesh; xrayBeam: THREE.Mesh; halo: THREE.Mesh; gem: THREE.Mesh; tier: RewardTier; taken: boolean; t: number; revealed?: boolean }
interface Plate { x: number; z: number; baseY: number; slab: THREE.Group; seal: THREE.Mesh; timer: THREE.Mesh; gate: Piece; down: boolean; grace: number; hint: number; shiverT: number; stepped: boolean }
interface Causeway { rect: Rect; water: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>; deck: THREE.Group; runoff?: CausewayRunoffRig; passable?: boolean }
export type WheelMode = 'drain' | 'flood';
export interface FloodWheelVisual {
  pipsLit: number;
  pipsGold: boolean;
  wheelReady: boolean;
  wheelSpinning: boolean;
}
interface Wheel {
  mode: WheelMode;
  x: number; z: number; baseY: number; rim: THREE.Mesh; pips: THREE.Mesh[];
  paths: Causeway[]; blows: number[]; drain: number; dryT: number; bubbles: number; hint: number;
  onFloodStrike?: () => 'charged' | 'triggered' | 'locked';
  floodVisual?: () => FloodWheelVisual;
}
type Body = { pos: THREE.Vector3; r: number };
interface PuzzleFrame { foes?: readonly Body[]; heroRadius?: number; heroHeight?: number; waitZone?: number; pillars?: ReadonlyArray<[number, number, number, number]> }
const PLATE_GRACE = 4.5;
export const WHEEL_HITS = 3;
const WHEEL_WIN = 6.0;
export type PieceEvent = { k: 'reward'; i: number; x: number; z: number; tier: RewardTier } | { k: 'opened'; kind: PieceKind; rect: Rect } | { k: 'bridge'; rect: Rect } | { k: 'lamp'; i: number; lit: boolean } | { k: 'ambush'; ambushIdx: number; outcome: AmbushWallOutcome; rect: Rect; alleyDir: [number, number] };

export class RoomPieces {
  ground?: BattleGround;

  /** Only live models block a fighter. Empty secret rooms have no exterior posts. */
  *obstacles() {
    const peg = this.ground?.target();
    if (peg) yield { x: peg[0], z: peg[2], r: this.ground?.id === 'wl_fireship' ? 0.18 : 0.46 };
    for (const b of this.bells) yield { x: b.x, z: b.z, r: 0.42 };
    for (const w of this.wheels) yield { x: w.x, z: w.z, r: 0.42 };
    for (const d of this.drops) for (const p of d.posts) {
      if (!p.pier) yield { x: p.pos[0], z: p.pos[1], r: 0.30 };
    }
  }
  root = new THREE.Group();
  pieces: Piece[] = []; drops: Drop[] = []; bells: Bell[] = []; rewards: Reward[] = [];
  plates: Plate[] = []; wheels: Wheel[] = [];
  lamps: LampSystem | null = null;
  private plateGates: Piece[] = [];
  private copper: LiquidCopper[] = [];
  /** Surge all molten copper basins bright orange-gold (used at the Phase-2 arena collapse climax). */
  flareCopper(strength = 1.0) { for (const c of this.copper) c.triggerFlare(strength); }
  /** Drive whole-sheet molten copper rise & crust-fissure cracking during the mint Phase-2 collapse. */
  setCopperState(rise: number, crack: number) { for (const c of this.copper) c.setSurfaceState(rise, crack); }
  /** the floor's zones with everything shut, as at the start (a door's cells are −1) */
  readonly zone0: Int16Array;
  private order: number[] = []; private got = 0; private seqT = -1; private seqDone = false; private bellsCalm = 0; private replayT = 0;
  /** Live bell demonstration readout (which bell is currently chiming ①/②/③) + wrong-order feedback timer for HUD cues */
  seqShowIdx = -1; seqShowNum = 0; seqShowT = 0; bellWrongT = 0;
  private gateHintCd = 0;
  private t = 0; private events: PieceEvent[] = [];
  private cues: Cue[] = [];
  private trails: Trail[] = [];
  private spawnTrail(x0: number, z0: number, x1: number, z1: number, col = GOOD) {
    const meshes: THREE.Mesh[] = [];
    const y0 = this.grid.groundAt(x0, z0) + 0.075;
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(PULSE_GEO, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
      m.position.set(x0, y0, z0); m.renderOrder = 4; this.root.add(m); meshes.push(m);
    }
    const dist = Math.hypot(x1 - x0, z1 - z0);
    this.trails.push({ meshes, x0, z0, x1, z1, t: 0, dur: Math.max(0.35, Math.min(0.75, dist * 0.06)) });
  }
  private updateTrails(dt: number) {
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const tr = this.trails[i]; tr.t += dt;
      if (tr.t >= tr.dur + 0.28) {
        for (const m of tr.meshes) { (m.material as THREE.Material).dispose(); this.root.remove(m); }
        this.trails.splice(i, 1); continue;
      }
      tr.meshes.forEach((m, k) => {
        const u = (tr.t - k * 0.065) / tr.dur;
        m.visible = u >= 0 && u <= 1;
        if (!m.visible) return;
        const e = 1 - (1 - u) * (1 - u);
        const px = tr.x0 + (tr.x1 - tr.x0) * e, pz = tr.z0 + (tr.z1 - tr.z0) * e;
        m.position.set(px, this.grid.groundAt(px, pz) + 0.075, pz);
        const s = (1.15 - k * 0.16) * (0.7 + 0.5 * Math.sin(u * Math.PI));
        m.scale.set(s, 1, s);
        (m.material as THREE.MeshBasicMaterial).opacity = Math.sin(u * Math.PI) * (0.95 - k * 0.16);
      });
    }
  }
  /** a cue round a piece: centre (x, z), half-size (hx, hz) of the square, how near counts as "can use it now", whether it still waits */
  private addCue(x: number, z: number, hx: number, hz: number, reach: number, on: () => boolean, col = CUE_COL, yOverride?: number) {
    const gy = yOverride ?? this.grid.groundAt(x, z);
    const mk = () => { const q = new THREE.Mesh(CUE_GEO, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })); q.position.set(x, gy + 0.035, z); q.scale.set(hx, 1, hz); q.renderOrder = 3; this.root.add(q); return q; };
    const m = mk(), wave = mk(); wave.position.y = gy + 0.03;
    this.cues.push({ m, wave, x, z, hx, hz, reach, k: 0, ready: false, flash: 0, ph: this.cues.length * 1.7, on });
  }
  private updateCues(dt: number, hero: THREE.Vector3) {
    for (const c of this.cues) {
      const live = c.on(); c.m.visible = c.wave.visible = live || c.k > 0.02; if (!c.m.visible) continue;
      const dx = Math.max(0, Math.abs(hero.x - c.x) - c.hx), dz = Math.max(0, Math.abs(hero.z - c.z) - c.hz), d = Math.hypot(dx, dz);
      const near = live ? Math.max(0, Math.min(1, 1 - (d - c.reach) / 7)) : 0, ready = live && d <= c.reach;
      if (ready && !c.ready) c.flash = 1; c.ready = ready; c.flash = Math.max(0, c.flash - dt * 2.2);
      c.k += ((live ? 1 : 0) - c.k) * Math.min(1, dt * 4);
      const rate = 0.9 + 1.6 * near, br = 0.5 + 0.5 * Math.sin(this.t * Math.PI * rate + c.ph);
      const a = c.k * Math.min(0.95, 0.38 + 0.3 * near + 0.15 * br + 0.45 * c.flash);
      (c.m.material as THREE.MeshBasicMaterial).opacity = a;
      const grow = 1 + 0.05 * br * near + 0.25 * c.flash; c.m.scale.set(c.hx * grow + 0.25, 1, c.hz * grow + 0.25);
      // the wave: a second square running out from it and fading, like a sound ring — slow far off, quicker close
      const u = (this.t * (0.45 + 0.55 * near) + c.ph * 0.1) % 1, sp = 0.25 + 0.9 * u;
      (c.wave.material as THREE.MeshBasicMaterial).opacity = c.k * (1 - u) * (0.35 + 0.3 * near);
      c.wave.scale.set(c.hx + sp, 1, c.hz + sp);
    }
  }
  private waiting = 0; private stageHint = 20;
  constructor(parent: THREE.Object3D, readonly sp: ShapePlan, readonly grid: FloorGrid, style: WallStyle, seed: number, deferred = false, readonly treasureRoll?: number) {
    parent.add(this.root);
    this.zone0 = grid.zones().slice();
    if (!deferred) finishBuild(this.buildSteps(style, seed));
  }
  *buildSteps(style: WallStyle, seed: number) {
    const { sp, grid } = this;
    const moltenPits = sp.pits.filter(p => p.kind === 'molten');
    if (moltenPits.length) {
      yield;
      const primary = new LiquidCopper(moltenPits[0], sp.bridges, seed, {
        allPits: moltenPits,
        name: 'moltenSurface',
        canBubble: (x, z) => grid.pitAt(x, z) === 'molten',
      });
      this.root.add(primary.mesh);
      this.copper.push(primary);
      if (moltenPits.length > 1) {
        yield;
        const sub = new LiquidCopper(moltenPits[1], sp.bridges, seed + 19, {
          extraPits: moltenPits.slice(2),
          allPits: moltenPits,
          name: 'moltenSubSurface',
          canBubble: (x, z) => grid.pitAt(x, z) === 'molten',
        });
        this.root.add(sub.mesh);
        this.copper.push(sub);
      }
    }
    const fx = sp.fixed!;
    const zoneAt = (x: number, z: number) => { const i = grid.ix(x), j = grid.iz(z); return i < 0 || j < 0 || i >= grid.nx || j >= grid.nz ? -1 : this.zone0[j * grid.nx + i]; };
    const size = new Map<number, number>(); for (const v of this.zone0) if (v >= 0) size.set(v, (size.get(v) ?? 0) + 1);
    const ambushPts = fx.encounter?.ambushWalls ?? [];
    const ambushIdxOf = (q: Rect): number => {
      for (let i = 0; i < ambushPts.length; i++) {
        const [ax, az] = ambushPts[i];
        if (ax >= q.x0 && ax <= q.x1 && az >= q.z0 && az <= q.z1) return i;
      }
      return -1;
    };
    const closedSides = (q: Rect, isAmbush = false): { run: 'x' | 'z'; sides: [number, number] } => {
      const cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2;
      const zA = zoneAt(cx, q.z0 - 0.25), zB = zoneAt(cx, q.z1 + 0.25), xA = zoneAt(q.x0 - 0.25, cz), xB = zoneAt(q.x1 + 0.25, cz);
      if (isAmbush) {
        const floorDirs = (zA >= 0 ? 1 : 0) + (zB >= 0 ? 1 : 0) + (xA >= 0 ? 1 : 0) + (xB >= 0 ? 1 : 0);
        if (floorDirs === 1) {
          return (zA >= 0 || zB >= 0) ? { run: 'z', sides: [zA, zB] } : { run: 'x', sides: [xA, xB] };
        }
      }
      const zSplit = zA >= 0 && zB >= 0 && zA !== zB;
      const xSplit = xA >= 0 && xB >= 0 && xA !== xB;
      const run: 'x' | 'z' = zSplit && !xSplit ? 'z' : xSplit && !zSplit ? 'x' : (zA >= 0 && zB >= 0 ? 'z' : 'x');
      return { run, sides: run === 'z' ? [zA, zB] : [xA, xB] };
    };
    const sunkZones = (s: Rect): number[] => {
      const zs = new Set<number>();
      const add = (x: number, z: number) => { const v = zoneAt(x, z); if (v >= 0) zs.add(v); };
      const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
      for (const x of [s.x0 + 0.25, cx, s.x1 - 0.25]) { add(x, s.z0 - 0.3); add(x, s.z1 + 0.3); }
      for (const z of [s.z0 + 0.25, cz, s.z1 - 0.25]) { add(s.x0 - 0.3, z); add(s.x1 + 0.3, z); }
      return [...zs];
    };
    // Main progression zones (entry + exits + zones linked by normal progression doors): never treated as empty secret alcoves
    const mainZones = new Set<number>();
    {
      const ez = zoneAt(sp.enter[0], sp.enter[1]); if (ez >= 0) mainZones.add(ez);
      for (const ex of fx.exits) {
        const dx = ex.side === 'left' ? 1 : ex.side === 'right' ? -1 : 0;
        const dz = ex.side === 'back' ? 1 : 0;
        for (const step of [0, 0.4, 0.8, 1.2]) {
          const v = zoneAt(ex.x + dx * step, ex.z + dz * step);
          if (v >= 0) { mainZones.add(v); break; }
        }
      }
      let grew = true;
      while (grew) {
        grew = false;
        for (const q of fx.closed) if (q.kind === 'door') {
          const { sides: [a, b] } = closedSides(q);
          if (a >= 0 && b >= 0 && (mainZones.has(a) !== mainZones.has(b))) {
            mainZones.add(a); mainZones.add(b); grew = true;
          }
        }
      }
    }
    // Roll per-visit treasure spawning & rarity FIRST so puzzle mechanisms strictly couple to live rewards:
    //  - If a secret alcove's reward did NOT spawn, DO NOT spawn its puzzle mechanism (hollow wall / barricade / gate / plates / bells / wheel / drawbridge)!
    //  - Whenever a puzzle mechanism DOES spawn, its reward is 100% present and visibly gleaming through walls!
    const allRewardZones = new Set<number>(), liveRewardZones = new Set<number>();
    let rewardIdx = 0;
    for (const m of fx.marks) if (m.kind === 'reward') {
      const rz = zoneAt(m.x, m.z);
      if (rz >= 0) allRewardZones.add(rz);
      const idx = rewardIdx++;
      if (this.treasureRoll != null) {
        const h = Math.imul((this.treasureRoll ^ (idx * 2246822519)) >>> 0, 2654435761) >>> 0;
        if (h % 100 >= 62) continue;
        const tier: RewardTier = ((h >>> 8) % 100) < 30 ? 'mythic' : 'gold';
        this.rewards.push(this.reward(m.x, m.z, tier, rz));
      } else {
        const tier: RewardTier = (seed + idx) % 3 === 0 ? 'mythic' : 'gold';
        this.rewards.push(this.reward(m.x, m.z, tier, rz));
      }
      if (rz >= 0) liveRewardZones.add(rz);
    }
    const deadSecretZones = new Set<number>();
    for (const z of allRewardZones) if (!liveRewardZones.has(z) && !mainZones.has(z)) deadSecretZones.add(z);

    type GateSlot = { rect: Rect; sides: [number, number]; piece: Piece | null };
    const allGates: GateSlot[] = [];
    for (const q of fx.closed) {
      yield;
      const aIdx = q.kind === 'hollow' ? ambushIdxOf(q) : -1;
      const { run, sides } = closedSides(q, aIdx >= 0);
      const big = (size.get(sides[1]) ?? 0) > (size.get(sides[0]) ?? 0) ? 1 : 0;
      const deadSecret = aIdx < 0 && q.kind !== 'door' && (deadSecretZones.has(sides[0]) || deadSecretZones.has(sides[1]));
      if (deadSecret) {
        // Secret room has no reward on this visit: seal cleanly as normal wall with zero puzzle props or cues
        this.buildPlainWall(q, run, big, style, seed);
        if (q.kind === 'gate') allGates.push({ rect: q, sides, piece: null });
        continue;
      }
      const p: Piece = {
        kind: q.kind, rect: { x0: q.x0, x1: q.x1, z0: q.z0, z1: q.z1 }, open: false, run, sides,
        g: new THREE.Group(), t: -1, hits: 0, hintT: 1 + (this.pieces.length * 0.7),
        ...(aIdx >= 0 ? { ambushIdx: aIdx, ambushInert: false, alleyDir: (run === 'z' ? [0, big ? 1 : -1] : [big ? 1 : -1, 0]) as [number, number] } : {}),
      };
      this.build(p, style, big, seed);
      this.pieces.push(p); this.root.add(p.g);
      if (q.kind === 'gate') allGates.push({ rect: q, sides, piece: p });
    }
    // the drop-bridges: each hangs from the bank by the nearest rope post (skipped if leading only to an empty secret island)
    // Optional trench-center pier posts ('R') attach as extra cuttable ropes to their nearest drop-bridge.
    const dropSpecs = fx.sunk.filter(s => s.kind === 'drop' && !sunkZones(s).some(z => deadSecretZones.has(z)));
    const pierRopes = fx.marks.filter(m => m.kind === 'pier_rope');
    for (const s of dropSpecs) {
      yield;
      const ropes = fx.marks.filter(m => m.kind === 'rope'); if (!ropes.length) continue;
      const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, post = ropes.sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz))[0];
      const extraPiers: Array<[number, number]> = [];
      for (const pr of pierRopes) {
        const nearestDrop = dropSpecs.slice().sort((a, b) =>
          Math.hypot((a.x0 + a.x1) / 2 - pr.x, (a.z0 + a.z1) / 2 - pr.z) -
          Math.hypot((b.x0 + b.x1) / 2 - pr.x, (b.z0 + b.z1) / 2 - pr.z)
        )[0];
        if (nearestDrop === s) extraPiers.push([pr.x, pr.z]);
      }
      const liftAngle = fx.id === 'hj_ridge' ? 1.24 : 1.3;
      this.drops.push(this.dropBridge(s, [post.x, post.z], extraPiers, liftAngle));
    }
    // Pressure plates: pair against all gates first, and skip plates whose paired gate was omitted due to no reward
    for (const m of fx.marks) {
      if (m.kind !== 'plate') continue;
      yield;
      const local = allGates.filter(g => g.sides.includes(zoneAt(m.x, m.z)));
      const distance = (g: GateSlot) => Math.hypot((g.rect.x0 + g.rect.x1) / 2 - m.x, (g.rect.z0 + g.rect.z1) / 2 - m.z);
      const slot = (local.length ? local : allGates).slice().sort((a, b) => distance(a) - distance(b))[0];
      if (!slot) throw new Error('Unpaired plate in ' + fx.id);
      if (!slot.piece) continue;
      const gate = slot.piece;
      const baseY = grid.groundAt(m.x, m.z);
      const stone = new VoxWorld(CELL);
      stone.box(-11, 0, -11, 10, 0, 10, COL.tileD);
      stone.box(-10, 1, -10, 9, 2, 9, COL.stoneD);
      stone.box(-8, 2, -8, 7, 2, 7, COL.stone);
      // Carved golden cross-crack slam emblem: signals heavy aerial plunge ("跳 + 斩 劈山砸沉")
      stone.box(-5, 2, -1, 4, 2, 0, COL.goldD);
      stone.box(-1, 2, -5, 0, 2, 4, COL.goldD);
      stone.box(-2, 2, -2, 1, 2, 1, COL.gold, 1);
      for (const a of [-9, 8]) for (const b of [-9, 8]) stone.box(a, 2, b, a, 2, b, COL.bronze);
      const slab = mesh(stone); slab.position.set(m.x, baseY, m.z); this.root.add(slab);
      const seal = new THREE.Mesh(CUE_GEO, new THREE.MeshBasicMaterial({ color: PLATE_COL, transparent: true, opacity: 0.72, depthWrite: false, toneMapped: false }));
      seal.position.set(m.x, baseY + 0.16, m.z); seal.scale.set(0.46, 1, 0.46); seal.renderOrder = 3; this.root.add(seal);
      const timer = new THREE.Mesh(CUE_GEO, new THREE.MeshBasicMaterial({ color: GOOD, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
      timer.position.set(m.x, baseY + 0.08, m.z); timer.scale.set(0.95, 1, 0.95); timer.renderOrder = 3; this.root.add(timer);
      this.plates.push({ x: m.x, z: m.z, baseY, slab, seal, timer, gate, down: false, grace: 0, hint: 2.5, shiverT: 0, stepped: false });
      if (!this.plateGates.includes(gate)) this.plateGates.push(gate);
    }
    // Bronze bells: each bell has a distinct fixed pitch & voxel scale (0 = large low, 1 = mid, 2 = small high) while play order shuffles!
    const hasBellGate = this.pieces.some(p => p.kind === 'gate' && !this.plateGates.includes(p));
    const bm = hasBellGate ? fx.marks.filter(m => m.kind === 'bell') : [];
    this.order = bm.map((_, i) => i).sort((a, b) => ((a * 7 + seed) % 5) - ((b * 7 + seed) % 5) || a - b);
    for (const [i, m] of bm.entries()) { yield; this.bells.push(this.bell(m.x, m.z, i % 3)); }
    // Sluice wheels & flooded causeways: only spawn wheels that actually drain an active causeway
    const wheelMarks = fx.marks.filter(m => m.kind === 'wheel');
    const floodByWheel = new Map<number, Rect[]>();
    for (const s of fx.sunk) if (s.kind === 'flood') {
      if (fx.id !== 'xp_sluice' && sunkZones(s).some(z => deadSecretZones.has(z))) {
        // Keep calm water surface visually intact over the pit, with no puzzle wheel or drainable causeway
        // (natural water rooms already render continuous water over the channel — never layer a legacy flat quad on top!)
        if (!usesNewRiverBank(this.sp)) {
          const w = s.x1 - s.x0, d = s.z1 - s.z0;
          const calmW = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshLambertMaterial({ color: 0x385668, emissive: 0x0b202c, transparent: true, opacity: 0.9, depthWrite: false }));
          calmW.rotation.x = -Math.PI / 2; calmW.position.set(s.x0 + w / 2, -0.2, s.z0 + d / 2); calmW.renderOrder = 2; this.root.add(calmW);
        }
        continue;
      }
      const x = (s.x0 + s.x1) / 2, z = (s.z0 + s.z1) / 2;
      let bi = -1, bd = Infinity;
      wheelMarks.forEach((wm, wi) => { const dist = Math.hypot(wm.x - x, wm.z - z); if (dist < bd) { bd = dist; bi = wi; } });
      if (bi < 0) throw new Error('Flooded causeway without a wheel in ' + fx.id);
      const list = floodByWheel.get(bi) ?? []; list.push(s); floodByWheel.set(bi, list);
    }
    for (const [wi, paths] of floodByWheel) {
      yield;
      const wm = wheelMarks[wi];
      const w = this.wheel(wm.x, wm.z, 'drain');
      for (const s of paths) w.paths.push(this.causeway(s));
      this.wheels.push(w);
    }
    if (fx.canals?.length) {
      for (let wi = 0; wi < wheelMarks.length; wi++) {
        if (floodByWheel.has(wi)) continue;
        yield;
        const wm = wheelMarks[wi];
        this.wheels.push(this.wheel(wm.x, wm.z, 'flood'));
      }
    }
    this.ground = BattleGround.build(this.root, sp, grid);
    // Visual oil-trail hint between a barricade and its nearest nearby oil jar (makes bomb→barricade causal link unmistakable!)
    const oils = fx.props.filter(q => q.kind === 'oil');
    for (const q of this.pieces) if (q.kind === 'barricade' && oils.length) {
      const cx = (q.rect.x0 + q.rect.x1) / 2, cz = (q.rect.z0 + q.rect.z1) / 2;
      const near = oils.slice().sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz))[0];
      const dist = Math.hypot(near.x - cx, near.z - cz);
      if (dist > 0.3 && dist <= 12.0) {
        const steps = Math.max(2, Math.floor(dist / 0.62));
        for (let i = 1; i < steps; i++) {
          const u = i / steps;
          const px = near.x + (cx - near.x) * u, pz = near.z + (cz - near.z) * u;
          if (grid.at(px, pz) !== FLOOR) continue;
          const dot = new THREE.Mesh(PULSE_GEO, new THREE.MeshBasicMaterial({ color: BOMB_COL, transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false }));
          dot.position.set(px, grid.groundAt(px, pz) + 0.032, pz);
          dot.scale.set(0.55, 1, 0.55); dot.renderOrder = 2; this.root.add(dot);
          q.g.userData.oilDots = [...(q.g.userData.oilDots ?? []), dot];
        }
      }
    }
    // Differentiated semantic cues per puzzle verb (NO cyan floor box on hollow walls — blind swordswoman discovers ? by listening to wind & blade taps!)
    for (const q of this.pieces) if (q.kind === 'barricade') {
      const cx = (q.rect.x0 + q.rect.x1) / 2, cz = (q.rect.z0 + q.rect.z1) / 2, hx = (q.rect.x1 - q.rect.x0) / 2 + 0.15, hz = (q.rect.z1 - q.rect.z0) / 2 + 0.15;
      this.addCue(cx, cz, hx, hz, 2.4, () => !q.open && q.t < 0, BOMB_COL);
    }
    for (const d of this.drops) {
      for (const p of d.posts) {
        const half = p.pier ? 0.42 : 0.48;
        this.addCue(p.pos[0], p.pos[1], half, half, 10, () => !d.down && d.t < 0, CUE_COL, p.pier ? p.y : undefined);
      }
    }
    for (const b of this.bells) this.addCue(b.x, b.z, 0.52, 0.52, 1.5, () => this.got < this.order.length, GOOD);
    for (const pl of this.plates) this.addCue(pl.x, pl.z, 0.78, 0.78, 0.05, () => !pl.gate.latched && !pl.down && pl.grace <= 0, PLATE_COL);
    for (const w of this.wheels) this.addCue(w.x, w.z, 0.58, 0.58, w.mode === 'flood' ? 10 : 1.5, () => (w.mode === 'flood' ? (w.floodVisual ? w.floodVisual().wheelReady : true) : w.drain < 0), CUE_COL);
    for (const r of this.rewards) {
      const hidden = this.isRewardHidden(r);
      r.revealed = !hidden;
      r.beam.visible = r.xrayBeam.visible = r.halo.visible = r.gem.visible = !hidden;
      setPropOcc(r.g, hidden ? 0 : 1);
      this.addCue(r.x, r.z, 0.56, 0.56, 0.7, () => !r.taken && !this.isRewardHidden(r), r.tier === 'mythic' ? MYTHIC_COL : GOOD);
    }
    if (fx.marks.some(m => m.kind === 'lamp')) {
      yield;
      this.lamps = new LampSystem(this.root, sp, (i, lit) => {
        this.events.push({ k: 'lamp', i, lit });
      });
    }
  }

  // ------------------------------------------------------------ the models
  takeReward(index: number) {
    const r = this.rewards[index];
    if (!r) return;
    r.taken = true; setPropOcc(r.g, 0);
    r.g.visible = r.beam.visible = r.xrayBeam.visible = r.halo.visible = r.gem.visible = false;
  }

  /** Plain uncracked wall used to cleanly seal an optional secret alcove when its reward did not spawn on this visit. */
  private buildPlainWall(r: Rect, run: 'x' | 'z', big: number, style: WallStyle, seed: number) {
    const w = run === 'z' ? r.x1 - r.x0 : r.z1 - r.z0, d = run === 'z' ? r.z1 - r.z0 : r.x1 - r.x0, half = Math.round(w / CELL / 2);
    const g = new THREE.Group();
    g.position.set((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2);
    g.rotation.y = run === 'z' ? 0 : Math.PI / 2;
    const edge = (big ? 1 : -1) * (d / 2 - WALL.thick / 2);
    const vw = new VoxWorld(CELL), T = M(WALL.thick), H = M(wallHOf(style)) - 1;
    const rr = (k: number) => ((Math.sin((seed + k) * 12.9898) * 43758.5453) % 1 + 1) % 1;
    const zLo = -Math.floor(T / 2), zHi = T - Math.floor(T / 2) - 1;
    wallPiece((x0, y0, z0, x1, y1, z1, c) => vw.box(Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1), c), style, 'x', -half - 1, half, zLo, zHi, H, rr, 3);
    const wall = mesh(vw); wall.position.z = edge; g.add(wall);
    this.root.add(g);
  }
  private build(p: Piece, style: WallStyle, big: number, seed: number) {
    const r = p.rect, w = p.run === 'z' ? r.x1 - r.x0 : r.z1 - r.z0, d = p.run === 'z' ? r.z1 - r.z0 : r.x1 - r.x0, half = Math.round(w / CELL / 2);
    // the piece's own frame: across the way along local x, the way along local z (+z = the 'big' side when it stands at an edge)
    p.g.position.set((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2); p.g.rotation.y = p.run === 'z' ? 0 : Math.PI / 2;
    const edge = (big ? 1 : -1) * (d / 2 - WALL.thick / 2);   // the local z of the bigger side's wall line (local +z = sides[1]'s side)
    if (p.kind === 'door' || p.kind === 'gate') {
      // Keep frame and leaves as three independent voxel meshes for the existing cutaway and hinges.
      const fr = new VoxWorld(CELL), PH = Math.max(38, M(wallHOf(style)) - 1);
      const red = p.kind === 'gate';
      gateHouse(fr.box.bind(fr), style, half, PH, 'court', red);
      p.g.add(mesh(fr));
      p.leaves = [-1, 1].map(s => {
        const lv = new VoxWorld(CELL);
        gateLeaf((a, y, b, c, t, d, col) => {
          if (s < 0) lv.box(a, y, b, c, t, d, col);
          else lv.box(-1 - c, y, b, -1 - a, t, d, col);
        }, style, half - 1, PH - 3, red, true);
        const piv = new THREE.Group(); piv.position.set(s * (half - 0.5) * CELL, 0, 0); piv.add(mesh(lv)); p.g.add(piv); return piv;
      });
    } else if (p.kind === 'hollow' && p.ambushIdx != null) {
      const vis = buildAmbushWall(w, d, big ? 1 : -1, wallHOf(style));
      p.ambushVis = vis;
      p.seam = vis.seam;
      p.rubble = vis.rubble;
      p.g.add(vis.wallPivot, vis.eaveGroup, vis.rubble, vis.chunksGroup, vis.dustGroup);
    } else if (p.kind === 'hollow') {
      // Blind-swordswoman hollow wall: subtle weathered mortar fissure & fallen brick crumbs at the base (zero neon cyan floor box!)
      const vw = new VoxWorld(CELL), T = M(WALL.thick), H = M(wallHOf(style)) - 1, rr = (k: number) => ((Math.sin((seed + k) * 12.9898) * 43758.5453) % 1 + 1) % 1;
      const zLo = -Math.floor(T / 2), zHi = T - Math.floor(T / 2) - 1;
      wallPiece((x0, y0, z0, x1, y1, z1, c) => vw.box(Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1), c), style, 'x', -half - 1, half, zLo, zHi, H, rr, 3);
      for (let y = 3; y < H - 4; y++) {
        const cx = ((y >> 2) % 2 === 0 ? -1 : 1) + (y % 5 === 0 ? 1 : 0);
        vw.set(cx, y, zHi, null); vw.set(cx, y, zLo, null);
        if (y % 3 === 0) { vw.set(cx - 1, y, zHi, COL.tileD); vw.set(cx + 1, y, zLo, COL.tileD); }
      }
      // Subtle fallen brick chips resting on the floor just outside the cracked mortar
      vw.box(-3, 0, zHi + 1, -2, 0, zHi + 2, COL.stoneD);
      vw.box(2, 0, zHi + 1, 3, 1, zHi + 2, COL.stone);
      vw.box(-2, 0, zLo - 2, -1, 0, zLo - 1, COL.stoneD);
      const wall = mesh(vw); wall.position.z = edge; p.g.add(wall);
      // Hairline crack stays muted until struck once (revealing hollow echo & widening fissure on Hit 1 & Hit 2)
      const seam = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, Math.max(0.8, (H - 8) * CELL), Math.max(0.11, (T + 1) * CELL)),
        new THREE.MeshBasicMaterial({ color: 0xb6b0a4, transparent: true, opacity: 0.14, depthWrite: false, toneMapped: false })
      );
      seam.position.set(0, (H * 0.48) * CELL, edge); seam.renderOrder = 3;
      p.seam = seam; p.g.add(seam);
      const rb = new VoxWorld(CELL); rb.box(-half + 1, 0, -4, -2, 3, 3, COL.stoneD); rb.box(1, 0, -3, half - 2, 2, 4, COL.stone); rb.box(-4, 3, -2, 3, 5, 2, COL.stoneD);
      p.rubble = mesh(rb); p.rubble.position.z = edge; p.rubble.visible = false; p.g.add(p.rubble);
    } else {
      const bar = barricade(w - 0.3); bar.position.z = edge; p.g.add(bar);
    }
  }
  private buildRopePost(pos: [number, number], pier: boolean): { y: number; rope: THREE.Mesh } {
    // stout timber post with braided hemp coil + crimson silk knot marker for instant slash readability;
    // pier variant stands on a narrow rammed-earth mound rising from trench bottom (-20..-4) with no plank top (clearly unstandable)
    const pv = new VoxWorld(CELL);
    if (pier) {
      pv.box(-7, -16, -7, 6, -10, 6, 0x5c361e);
      pv.box(-6, -9, -6, 5, -4, 5, 0x7e4d2c);
      pv.box(-5, -3, -5, 4, -1, 4, 0x9c7f52);
      pv.box(-5, -2, -5, 4, -2, 4, 0x6b5638);
      pv.box(-5, 0, -5, 4, 0, 4, 0x80663e);
    }
    pv.box(-2, 0, -2, 1, 23, 1, COL.woodD); pv.box(-3, 0, -3, 2, 2, 2, COL.stoneD);
    for (const y of [8, 11, 14, 17]) pv.box(-3, y, -3, 2, y + 1, 2, COL.rope);
    pv.box(-4, 14, -1, 3, 16, 1, COL.redL); pv.box(-3, 10, 2, -2, 14, 2, COL.red); // crimson silk slash knot!
    pv.box(-1, 24, -1, 0, 25, 0, COL.bronzeL);
    const y = pier ? -4 * CELL : this.grid.groundAt(pos[0], pos[1]);
    const pm = mesh(pv); pm.position.set(pos[0], y, pos[1]); this.root.add(pm);
    const rope = new THREE.Mesh(new THREE.BoxGeometry(CELL * 2, CELL * 2, 1), new THREE.MeshLambertMaterial({ color: 0xe6d4a0, emissive: 0x261e10 }));
    this.root.add(rope);
    return { y, rope };
  }
  private dropBridge(s: Rect, post: [number, number], extraPiers: Array<[number, number]> = [], liftAngle = 1.3): Drop {
    // which end it hangs from: detect crossing axis from adjacent walkable banks (handles 1×1 drop bridges cleanly!)
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
    const ns = (this.grid.at(cx, s.z0 - 0.35) === FLOOR ? 1 : 0) + (this.grid.at(cx, s.z1 + 0.35) === FLOOR ? 1 : 0);
    const ew = (this.grid.at(s.x0 - 0.35, cz) === FLOOR ? 1 : 0) + (this.grid.at(s.x1 + 0.35, cz) === FLOOR ? 1 : 0);
    const alongZ = ns !== ew ? ns > ew : s.z1 - s.z0 >= s.x1 - s.x0;
    const axis: 'x' | 'z' = alongZ ? 'z' : 'x', sign = alongZ ? (post[1] < cz ? -1 : 1) : (post[0] < cx ? -1 : 1);
    const L = alongZ ? s.z1 - s.z0 : s.x1 - s.x0, Wd = alongZ ? s.x1 - s.x0 : s.z1 - s.z0, n = Math.round(L / CELL), hw = Math.round(Wd / CELL / 2);
    // the deck in a frame with the hinge at the origin and the span along −z (rotating about x lifts it)
    // Top face (y >= 0) stays untouched; underside (y = -1..-4) has warm backlit timber planks with recessed vertical seams
    // (5-voxel rhythm matching top deck), protruding thick horizontal cross-battens whose upward-facing ledge catches sky light,
    // and flanking edge stringers so raised drawbridges read unmistakably as heavy wooden bridges on every map!
    const vw = new VoxWorld(CELL);
    const uSeam = 0x7c5834;      // recessed seam warm dark brown (brighter than trench floor, never blue/black)
    const uPlankA = 0xc49458;    // backlit underside warm cedar plank A
    const uPlankB = 0xb08048;    // backlit underside warm cedar plank B (subtle alternating tone)
    const uBeam = 0x9c6e3c;      // side edge beams
    const uBatten = 0xb8864c;    // thick horizontal cross-battens
    const uBattenLip = 0xe0b472; // top-facing ledge of each protruding batten (catches warm sky/sun light!)
    // Structural core at y = -1 (recessed seam base)
    vw.box(-hw, -1, -n, hw - 1, -1, -1, uSeam);
    // Longitudinal underside planks at y = -2 with 1-voxel recessed vertical seams every 5 voxels (matching top-deck 5-voxel rhythm)
    const inLo = -hw + 3, inHi = hw - 4;
    let pIdx = 0;
    for (let x = inLo; x <= inHi; x += 5, pIdx++) {
      const x1 = Math.min(inHi, x + 3); // 4-voxel plank + 1-voxel recessed seam gap
      vw.box(x, -2, -n, x1, -2, -1, (pIdx & 1) === 0 ? uPlankA : uPlankB);
    }
    // Two protruding side edge beams (边梁, 3 voxels wide, proud by 2 voxels at y = -3..-4)
    vw.box(-hw, -4, -n, -hw + 2, -2, -1, uBeam);
    vw.box(hw - 3, -4, -n, hw - 1, -2, -1, uBeam);
    // Highlight inner & top corners of side beams for crisp vertical framing
    vw.box(-hw + 2, -4, -n, -hw + 2, -3, -1, uBatten);
    vw.box(hw - 3, -4, -n, hw - 3, -3, -1, uBatten);
    // Thick horizontal cross-battens (横着压板的粗木带, 4 voxels tall in z, proud by 2 voxels at y = -3..-4)
    // Top edge (-z side) gets warm sunlit bevel so every batten catches sky light when raised!
    const battenCount = Math.max(3, Math.round(n / 25) + 1);
    const zFirst = -6, zLast = -n + 4;
    for (let i = 0; i < battenCount; i++) {
      const zc = Math.round(zFirst + ((zLast - zFirst) * i) / (battenCount - 1));
      const za = Math.max(-n, zc - 2);
      const zb = Math.min(-1, za + 3);
      vw.box(-hw, -4, za, hw - 1, -3, zb, uBatten);
      // Upward-facing top ledge of protruding batten catches sky light
      vw.box(-hw, -4, za, hw - 1, -3, za, uBattenLip);
      // Forged iron strap bolts clamping battens to side beams & center stringer
      for (const bx of [-hw + 1, hw - 2, ...(hw >= 28 ? [0] : [])]) {
        vw.box(bx - 1, -4, za + 1, bx, -4, Math.min(zb, za + 2), COL.ironL);
      }
    }
    // Top deck (walkable surface, y >= 0) — UNCHANGED
    vw.box(-hw, 0, -n, hw - 1, 0, -1, COL.wood);
    for (let z = -n + 3; z < -1; z += 5) vw.box(-hw, 0, z, hw - 1, 0, z, COL.woodD);
    for (const x of [-hw, hw - 1]) { vw.box(x, 1, -n, x, 1, -1, COL.woodL); vw.box(x, 0, -n, x, 7, -n, COL.woodD); }
    const deck = mesh(vw), pivot = new THREE.Group(); pivot.add(deck);
    const hx = alongZ ? cx : (sign < 0 ? s.x0 : s.x1), hz = alongZ ? (sign < 0 ? s.z0 : s.z1) : cz;
    pivot.position.set(hx, 0, hz);
    // local −z must point across the water: from the hinge toward the far end
    pivot.rotation.order = 'YXZ'; pivot.rotation.y = alongZ ? (sign < 0 ? Math.PI : 0) : (sign < 0 ? -Math.PI / 2 : Math.PI / 2);
    pivot.rotation.x = liftAngle;   // standing up
    this.root.add(pivot);
    const primary = this.buildRopePost(post, false);
    const posts: DropPost[] = [{ pos: post, y: primary.y, rope: primary.rope }];
    for (const ep of extraPiers) {
      const built = this.buildRopePost(ep, true);
      posts.push({ pos: ep, y: built.y, rope: built.rope, pier: true });
    }
    const dropDur = L > 6.5 ? 0.58 : 0.42;
    const d: Drop = { rect: s, post, postY: primary.y, posts, pivot, rope: primary.rope, axis, sign, liftAngle, dropDur, t: -1, down: false, hintT: 2 };
    for (const p of d.posts) this.ropeTo(d, p);
    return d;
  }
  /** the rope from a post's top to the raised deck's near-side far corner (taut, unobstructed) */
  private ropeTo(d: Drop, p: DropPost = d.posts[0]) {
    d.pivot.updateMatrixWorld(true);
    const alongZ = d.axis === 'z';
    const L = alongZ ? d.rect.z1 - d.rect.z0 : d.rect.x1 - d.rect.x0;
    const Wd = alongZ ? d.rect.x1 - d.rect.x0 : d.rect.z1 - d.rect.z0;
    const n = Math.round(L / CELL), hw = Math.round(Wd / CELL / 2);
    const localXWorld = V3(1, 0, 0).applyQuaternion(d.pivot.quaternion);
    const toPostX = p.pos[0] - d.pivot.position.x, toPostZ = p.pos[1] - d.pivot.position.z;
    const side = (localXWorld.x * toPostX + localXWorld.z * toPostZ) >= 0 ? 1 : -1;
    const lx = side * Math.max(0, hw - 1) * CELL;
    const tip = V3(lx, 0.14, -n * CELL).applyMatrix4(d.pivot.matrixWorld);
    const top = V3(p.pos[0], p.y + 1.66, p.pos[1]);
    p.rope.position.copy(tip).add(top).multiplyScalar(0.5); p.rope.scale.set(1, 1, tip.distanceTo(top)); p.rope.lookAt(top);
  }
  private bell(x: number, z: number, note: number): Bell {
    // 3 distinct acoustic & visual sizes (0 = Great Deep Bell, 1 = Medium Clear Bell, 2 = Compact High Chime — NO dot-count spoiler!)
    const baseY = this.grid.groundAt(x, z);
    const fr = new VoxWorld(CELL);
    const tree = this.sp.fixed?.bellTrees;
    if (tree) {
      fr.box(-12, 0, -21, -7, 41, -16, COL.woodD);
      fr.box(-10, 26, -18, -6, 30, -7, COL.wood);
      fr.box(-8, 27, -10, 1, 30, -6, COL.wood);
      fr.box(-2, 28, -8, 1, 30, 1, COL.wood);
      fr.box(-15, 37, -27, 1, 45, -12, 0x68632e);
      fr.box(-10, 44, -26, 5, 49, -16, 0x898044);
      fr.box(1, 34, -24, 12, 40, -10, 0x79763a);
    } else {
      for (const s of [-1, 1]) { fr.box(s * 7 - 1, 0, -1, s * 7, 30, 0, COL.woodD); fr.box(s * 7 - 2, 0, -2, s * 7 + 1, 2, 1, COL.stoneD); }
      fr.box(-9, 31, -1, 8, 32, 0, COL.wood); fr.box(-10, 33, -2, 9, 33, 1, COL.tileD);
    }
    const g = mesh(fr); g.position.set(x, baseY, z);
    const bv = new VoxWorld(CELL);
    const bodyCol = note === 0 ? COL.bronzeD : note === 1 ? COL.bronze : COL.bronzeL;
    const rimCol = note === 0 ? COL.bronze : note === 1 ? COL.bronzeL : COL.gold;
    if (tree) {
      bv.box(-1, -3, -1, 0, 0, 0, 0xbf3024);
      bv.box(-2, -5, -2, 1, -4, 1, 0xf0c060);
      bv.box(-3, -9, -3, 2, -6, 2, 0xc8902a);
      bv.box(-4, -11, -4, 3, -10, 3, 0x8a5a1a);
      bv.box(-4, -10, -4, 3, -10, 3, 0xf0c060);
      bv.box(-1, -12, -1, 0, -11, 0, 0xc8902a);
    } else {
      bv.box(-3, -12, -3, 2, -4, 2, bodyCol); bv.box(-4, -13, -4, 3, -12, 3, rimCol); bv.box(-2, -4, -2, 1, -2, 1, COL.bronzeL); bv.box(-1, -1, -1, 0, 0, 0, COL.rope);
    }
    const bell = mesh(bv);
    bell.position.y = (tree ? 29 : 30) * CELL;
    const bScale = note === 0 ? 1.24 : note === 1 ? 1.0 : 0.78;
    bell.scale.setScalar(bScale);
    g.add(bell); this.root.add(g);
    const halo = new THREE.Mesh(CUE_GEO, new THREE.MeshBasicMaterial({ color: GOOD, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    halo.position.set(x, baseY + 0.048, z); halo.scale.set(0.62, 1, 0.62); halo.renderOrder = 3; this.root.add(halo);
    return { x, z, baseY, g, bell, note, swing: 0, halo };
  }
  private wheel(x: number, z: number, mode: WheelMode = 'drain'): Wheel {
    const baseY = this.grid.groundAt(x, z);
    const timber = new VoxWorld(CELL);
    for (const a of [-8, 5]) {
      timber.box(a - 1, 0, -6, a + 3, 2, 4, COL.stoneD);
      timber.box(a, 3, -4, a + 2, 22, -1, COL.woodD);
    }
    timber.box(-9, 18, -5, 9, 22, -1, COL.wood);
    timber.box(-2, 15, -5, 2, 19, 5, COL.iron);
    const frame = mesh(timber); frame.position.set(x, baseY, z); this.root.add(frame);
    const parts: THREE.BufferGeometry[] = [new THREE.TorusGeometry(0.62, 0.085, 4, 12)];
    for (let i = 0; i < 4; i++) parts.push(new THREE.BoxGeometry(1.16, 0.065, 0.08).rotateZ(i * Math.PI / 4));
    parts.push(new THREE.BoxGeometry(0.18, 0.18, 0.22), new THREE.BoxGeometry(0.12, 0.12, 0.22).translate(0.55, 0, 0.12));
    const rim = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ color: COL.bronzeL }));
    for (const p of parts) p.dispose();
    rim.position.set(x, baseY + 1.22, z + 0.33); rim.castShadow = true; this.root.add(rim);
    const pips: THREE.Mesh[] = [];
    for (let i = 0; i < WHEEL_HITS; i++) {
      const pip = new THREE.Mesh(PIP_GEO, new THREE.MeshBasicMaterial({ color: 0x3a464e, toneMapped: false }));
      pip.position.set(x + (i - (WHEEL_HITS - 1) / 2) * 0.34, baseY + 1.68, z - 0.14);
      this.root.add(pip); pips.push(pip);
    }
    return { mode, x, z, baseY, rim, pips, paths: [], blows: [], drain: -1, dryT: 0, bubbles: 2, hint: 1 };
  }
  /** Bind a flood-mode sluice wheel to external reversible canal logic (floodCanal.ts). */
  bindFloodWheels(onStrike: () => 'charged' | 'triggered' | 'locked', getVisual: () => FloodWheelVisual) {
    for (const w of this.wheels) {
      if (w.mode !== 'flood') continue;
      w.onFloodStrike = onStrike;
      w.floodVisual = getVisual;
    }
  }
  /** World coordinates of flood-mode wheels that are currently ready to be struck by a dart. */
  floodWheelTargets(): Array<[number, number, number]> {
    const out: Array<[number, number, number]> = [];
    for (const w of this.wheels) {
      if (w.mode !== 'flood' && !(this.sp.fixed?.id === 'xp_sluice' && w.drain < 0)) continue;
      if (w.floodVisual && !w.floodVisual().wheelReady) continue;
      out.push([w.x, w.baseY + 1.15, w.z]);
    }
    const target = this.ground?.target();
    if (target) out.push(target);
    return out;
  }
  private hitWheel(w: Wheel, vol: number) {
    if (w.mode === 'flood') {
      const res = w.onFloodStrike ? w.onFloodStrike() : 'locked';
      if (res === 'locked') {
        cue('clack', 0.45);
        return;
      }
      w.rim.rotation.z += Math.PI / 5;
      cue('clack', vol);
      fxRing(V3(w.x, w.baseY + 0.07, w.z), res === 'triggered' ? GOOD : HINT, res === 'triggered' ? 2.0 : 1.3);
      const canal = this.sp.fixed?.canals?.[0];
      if (canal) this.spawnTrail(w.x, w.z, (canal.x0 + canal.x1) * 0.5, canal.z0 + 0.5, res === 'triggered' ? GOOD : CUE_COL);
      if (res === 'triggered') {
        cue('doorOpen', 0.85);
        cue('splash', 0.72);
      }
      return;
    }
    w.blows = w.blows.filter(t => this.t - t <= WHEEL_WIN);
    w.blows.push(this.t); w.rim.rotation.z += Math.PI / 5;
    cue('clack', vol); fxRing(V3(w.x, w.baseY + 0.07, w.z), HINT, 1 + w.blows.length * 0.3);
    if (!usesNewRiverBank(this.sp)) {
      for (const { rect } of w.paths) this.spawnTrail(w.x, w.z, (rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2, CUE_COL);
    }
    if (w.blows.length >= WHEEL_HITS) this.drain(w);
  }
  private causeway(rect: Rect): Causeway {
    const w = rect.x1 - rect.x0, d = rect.z1 - rect.z0;
    const isPoison = this.sp.pits.some(p => p.kind === 'poison');
    const natural = usesNewRiverBank(this.sp);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshLambertMaterial({
      color: isPoison ? 0x28984c : 0x385668, emissive: isPoison ? 0x165a2a : 0x0b202c, transparent: true, opacity: 0.9, depthWrite: false,
    }));
    water.rotation.x = -Math.PI / 2; water.position.set(rect.x0 + w / 2, -0.2, rect.z0 + d / 2);
    water.renderOrder = 2; water.visible = !natural; this.root.add(water);
    const stone = new VoxWorld(CELL), W = M(w), D = M(d);
    let runoff: CausewayRunoffRig | undefined;
    if (natural) {
      // Solid Han bluestone masonry causeway grounded deep into canal (-8..-1) so it never floats above water;
      // crisp dressed coping curbs along North & South rims + alternating dressed flagstones across the deck.
      const subCol = 0x1e252c;
      const wetCol = 0x2c353e;
      const jointCol = 0x36404a;
      const slabA = 0x4f5963;
      const slabB = 0x58636e;
      const curbCol = 0x626d78;
      stone.box(0, -8, 0, W - 1, -4, D - 1, subCol);
      stone.box(0, -3, 0, W - 1, -2, D - 1, wetCol);
      stone.box(0, -1, 0, W - 1, -1, D - 1, jointCol);
      // North & South dressed bluestone curb stones (3 voxels wide)
      stone.box(0, -1, 0, W - 1, -1, 2, curbCol);
      stone.box(0, -1, D - 3, W - 1, -1, D - 1, curbCol);
      for (let x = 0, sIdx = 0; x < W - 1; x += 12, sIdx++) {
        const xa = x + 1, xb = Math.min(W - 2, x + 10);
        if (xb >= xa) {
          stone.box(xa, -1, 3, xb, -1, D - 4, (sIdx & 1) === 0 ? slabA : slabB);
        }
        if (x > 0 && x < W - 1) {
          stone.box(x, -1, 0, x, -1, 2, jointCol);
          stone.box(x, -1, D - 3, x, -1, D - 1, jointCol);
        }
      }
      runoff = createCausewayRunoff(rect, waterLevelAt(this.sp));
      this.root.add(runoff.mesh);
    } else {
      stone.box(0, -2, 0, W - 1, -1, D - 1, COL.stoneD);
      for (let x = 1; x < W - 1; x += 12) stone.box(x, -1, 1, Math.min(W - 2, x + 10), -1, D - 2, COL.stone);
    }
    const deck = mesh(stone); deck.position.set(rect.x0, natural ? -0.46 : -0.42, rect.z0); this.root.add(deck);
    return { rect, water, deck, runoff };
  }
  private reward(x: number, z: number, tier: RewardTier, zone = -1): Reward {
    const mythic = tier === 'mythic';
    const baseY = this.grid.groundAt(x, z);
    const vw = new VoxWorld(CELL);
    vw.box(-8, 0, -6, 7, 2, 5, COL.stoneD); vw.box(-7, 3, -5, 6, 4, 4, mythic ? COL.goldD : COL.stone);
    vw.box(-6, 5, -4, 5, 11, 3, mythic ? COL.goldD : COL.redD);
    vw.box(-6, 12, -4, 5, 14, 3, mythic ? COL.gold : COL.redL);
    for (const bx of [-6, 5]) vw.box(bx, 5, -4, bx, 14, 3, mythic ? COL.red : COL.goldD);
    vw.box(-6, 11, -4, 5, 11, 3, mythic ? 0xffe484 : COL.gold, 1);
    vw.box(-1, 9, 4, 0, 12, 4, mythic ? 0xff7a34 : COL.gold, 1);
    for (let i = 0; i < 4; i++) vw.box(7, 0 + i, -1 + (i % 2), 8, 0 + i, 0 + (i % 2), COL.gold, i === 3 ? 1 : 0);
    if (mythic) for (let i = 0; i < 4; i++) vw.box(-9, 0 + i, -1 + (i % 2), -8, 0 + i, 0 + (i % 2), COL.gold, i === 3 ? 1 : 0);
    const g = mesh(vw); g.position.set(x, baseY, z); this.root.add(g);
    setPropOcc(g, 1);
    const beam = new THREE.Mesh(
      BEAM_GEO,
      new THREE.MeshBasicMaterial({
        color: mythic ? 0xff7c2e : 0xffcb48,
        map: BEAM_TEX,
        transparent: true, opacity: mythic ? 0.96 : 0.9,
        side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
      }),
    );
    beam.position.set(x, baseY + 0.42, z);
    beam.scale.set(mythic ? 1.15 : 0.95, mythic ? 3.5 : 2.75, mythic ? 1.15 : 0.95);
    beam.renderOrder = 4; this.root.add(beam);
    const xrayBeam = new THREE.Mesh(
      BEAM_GEO,
      new THREE.MeshBasicMaterial({
        color: mythic ? 0xff8a3c : 0xffd664,
        map: BEAM_TEX,
        transparent: true, opacity: mythic ? 0.54 : 0.46,
        side: THREE.DoubleSide, depthTest: true, depthFunc: THREE.GreaterDepth, depthWrite: false, toneMapped: false,
      }),
    );
    xrayBeam.position.set(x, baseY + 0.42, z);
    xrayBeam.scale.set(mythic ? 1.15 : 0.95, mythic ? 3.5 : 2.75, mythic ? 1.15 : 0.95);
    xrayBeam.renderOrder = 26; this.root.add(xrayBeam);
    const halo = new THREE.Mesh(
      BEAM_HALO_GEO,
      new THREE.MeshBasicMaterial({
        color: mythic ? MYTHIC_COL : GOOD,
        map: BEAM_TEX,
        transparent: true, opacity: mythic ? 0.52 : 0.42,
        side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
      }),
    );
    halo.position.set(x, baseY + 0.36, z);
    halo.scale.set(mythic ? 1.15 : 0.95, mythic ? 1.7 : 1.3, mythic ? 1.15 : 0.95);
    halo.renderOrder = 3; this.root.add(halo);
    const gem = new THREE.Mesh(
      GEM_GEO,
      new THREE.MeshBasicMaterial({ color: mythic ? 0xffd288 : 0xfff6c2, transparent: true, opacity: 0.95, toneMapped: false }),
    );
    gem.position.set(x, baseY + (mythic ? 1.32 : 1.18), z);
    gem.scale.setScalar(mythic ? 1.1 : 0.88);
    gem.renderOrder = 5; this.root.add(gem);
    return { x, z, baseY, zone, g, beam, xrayBeam, halo, gem, tier, taken: false, t: 0 };
  }

  /** True while a secret reward sits strictly behind an unbroken hollow wall (?) — keeps x-ray beams & overhead UI tags concealed until smashed open! */
  isRewardHidden(r: Reward): boolean {
    if (r.taken || r.zone < 0) return false;
    const behindHollow = this.pieces.some(p => p.kind === 'hollow' && p.ambushIdx == null && !p.open && p.t < 0 && p.sides.includes(r.zone));
    if (!behindHollow) return false;
    const visibleThroughGate = this.pieces.some(p => p.kind !== 'hollow' && p.sides.includes(r.zone));
    return !visibleThroughGate;
  }

  // ------------------------------------------------------------ what the game does to them
  /** Ranged dart / blade-wave interaction: slices far-shore drawbridge ropes, rings elevated/across-water bronze bells, or spins sluice wheels! */
  hitByDart(a: THREE.Vector3, b: THREE.Vector3): boolean {
    const segDist2D = (px: number, pz: number) => {
      const abx = b.x - a.x, abz = b.z - a.z, L2 = Math.max(1e-6, abx * abx + abz * abz);
      const t = Math.max(0, Math.min(1, ((px - a.x) * abx + (pz - a.z) * abz) / L2));
      return { d: Math.hypot(px - (a.x + abx * t), pz - (a.z + abz * t)), y: a.y + (b.y - a.y) * t };
    };
    const target = this.ground?.target();
    if (target) {
      const h = segDist2D(target[0], target[2]);
      if (h.d <= 0.74 && Math.abs(h.y - target[1]) < 1.15 && this.ground?.trigger()) return true;
    }
    for (const d of this.drops) if (!d.down && d.t < 0) {
      for (const p of d.posts) {
        const h = segDist2D(p.pos[0], p.pos[1]);
        if (h.d <= 0.65 && h.y >= p.y - 0.2 && h.y <= p.y + 2.15) {
          this.cut(d, p);
          return true;
        }
      }
    }
    for (const bl of this.bells) {
      const h = segDist2D(bl.x, bl.z);
      if (h.d <= 0.68 && h.y >= bl.baseY - 0.1 && h.y <= bl.baseY + 2.55) {
        this.ring(bl);
        return true;
      }
    }
    for (const w of this.wheels) if (w.mode === 'flood' || w.drain < 0) {
      const h = segDist2D(w.x, w.z);
      if (h.d <= 0.72 && h.y >= w.baseY - 0.1 && h.y <= w.baseY + 2.15) {
        this.hitWheel(w, 0.75);
        return true;
      }
    }
    if (this.lamps?.hitByDart(a, b)) return true;
    return false;
  }
  /** 订阅吊灯亮灭变化（美术线与黑格表用） */
  onLamp(fn: LampChangeListener): () => void {
    return this.lamps ? this.lamps.onLamp(fn) : () => {};
  }
  /** 当前所有亮灯的 3D 靶点（给飞镖自动瞄准） */
  lampTargets(): Array<[number, number, number]> {
    return this.lamps ? this.lamps.litTargets() : [];
  }
  /** 调试用：设置/翻转第 i 盏吊灯亮灭 */
  setLamp(i: number, on?: boolean): boolean {
    return this.lamps ? this.lamps.setLamp(i, on) : false;
  }
  /** 调试用：返回全部吊灯的位置与亮灭 */
  lampsInfo() {
    return this.lamps ? this.lamps.info() : [];
  }
  /** a blow of the hero's: rope posts, hollow walls, bells, wheels, hanging lamps — plus causal light hints when striking a locked barricade/gate/drawbridge */
  strike(s: Strike, heroAirY = 0) {
    const peg = this.ground?.target();
    if (peg && reaches(s, peg[0], peg[2], 0.65)) this.ground?.trigger();
    if (this.lamps && heroAirY >= 0.55) this.lamps.hitByMelee(s, heroAirY);
    const [sx, sz] = strikeAt(s);
    for (const w of this.wheels) if ((w.mode === 'flood' || w.drain < 0) && reaches(s, w.x, w.z, 0.55)) {
      this.hitWheel(w, 0.65);
    }
    for (const d of this.drops) if (!d.down && d.t < 0) {
      const hitPost = d.posts.find(p => reaches(s, p.pos[0], p.pos[1], 0.45));
      if (hitPost) { this.cut(d, hitPost); continue; }
      // Striking the raised drawbridge itself pulses a clear cyan trail along the rope straight to the nearest rope post!
      const [nx, nz] = nearest(d.rect, sx, sz);
      if (reaches(s, nx, nz, 0.55)) {
        cue('clack', 0.45);
        const hintPost = d.posts.find(p => p.pier) ?? d.posts[0];
        this.spawnTrail(nx, nz, hintPost.pos[0], hintPost.pos[1], CUE_COL);
      }
    }
    for (const p of this.pieces) if (!p.open && p.t < 0) {
      const [nx, nz] = nearest(p.rect, sx, sz);
      if (p.kind === 'hollow') {
        if (!reaches(s, nx, nz, 0.35)) continue;
        if (p.ambushIdx != null && p.ambushInert) {
          cue('clack', 0.55);
          fxChips(V3(nx, 0.7, nz), [COL.stone, COL.stoneD], 3, { speed: 1.6 });
          continue;
        }
        p.hits++; p.hintT = 0.3;
        if (p.seam) {
          p.seam.scale.x = 1 + p.hits * 0.85;
          (p.seam.material as THREE.MeshBasicMaterial).color.setHex(p.hits >= 2 ? GOOD : CUE_COL);
          (p.seam.material as THREE.MeshBasicMaterial).opacity = 0.65 + p.hits * 0.15;
        }
        const at = V3(nx, 0.7, nz); fxChips(at, [COL.stone, COL.stoneD], 6 + p.hits * 3, { speed: 2 + p.hits * 0.6 }); fxRing(V3(nx, 0.06, nz), p.hits >= 2 ? GOOD : HINT, 1.6 + p.hits * 0.4, { life: 0.6 });
        cue('hollow', 0.7 + p.hits * 0.1); p.g.position.x += (Math.random() - 0.5) * 0.04;
        if (p.hits >= 3) {
          if (p.ambushIdx != null) this.openAmbushPiece(p, 'broken');
          else this.openPiece(p);
        }
      } else if (p.kind === 'barricade' && reaches(s, nx, nz, 0.45)) {
        // Slashing a wooden barricade gives tactile wood clack & shoots an amber trail toward the nearest authored oil jar!
        cue('clack', 0.5); fxChips(V3(nx, 0.7, nz), [COL.wood, COL.woodD], 4, { speed: 2.2 });
        const oils = this.sp.fixed?.props.filter(q => q.kind === 'oil') ?? [];
        const near = oils.slice().sort((a, b) => Math.hypot(a.x - nx, a.z - nz) - Math.hypot(b.x - nx, b.z - nz))[0];
        if (near && Math.hypot(near.x - nx, near.z - nz) <= 12) this.spawnTrail(nx, nz, near.x, near.z, BOMB_COL);
      } else if (p.kind === 'gate' && reaches(s, nx, nz, 0.45)) {
        cue('clack', 0.5);
        this.pulseGateHint(p);
      }
    }
    for (const b of this.bells) if (reaches(s, b.x, b.z, 0.5)) this.ring(b);
  }
  /** Emit a crisp visual causal trail from a locked gate to its unsolved pressure plates (or replay bell order). */
  pulseGateHint(g: Piece) {
    if (g.open || g.t >= 0) return;
    const linked = this.plates.filter(pl => pl.gate === g);
    if (linked.length) {
      for (const pl of linked) if (!pl.down && pl.grace <= 0) this.spawnTrail(g.g.position.x, g.g.position.z, pl.x, pl.z, PLATE_COL);
    } else if (this.bells.length && this.got < this.order.length) {
      this.replayBellsNow();
    }
  }
  /** Gently replay the 3-bell sequence if idle & unsolved (called when approaching a bell gate or every 8s nearby). */
  replayBellsNow() {
    if (!this.bells.length || this.got >= this.order.length || this.seqT >= 0) return;
    this.playOrder();
  }
  /** Current solved progress of the 3-bell puzzle (for concise world HUD tags). */
  bellProgress() { return { got: this.got, total: this.order.length, playing: this.seqT >= 0, solved: this.got >= this.order.length }; }
  /** Active hit count on a sluice wheel (persistent in flood mode, 6s combo window in drain mode). */
  wheelHits(w: Wheel) {
    if (w.mode === 'flood') return w.floodVisual ? w.floodVisual().pipsLit : 0;
    return w.drain >= 0 ? WHEEL_HITS : w.blows.filter(t => this.t - t <= WHEEL_WIN).length;
  }
  /** True if a bell at index idx has already been struck in order. */
  isBellSolved(idx: number) { const pos = this.order.indexOf(idx); return pos >= 0 && pos < this.got; }
  /** True if gate g is controlled by pressure plates (vs bells). */
  isPlateGate(g: Piece) { return this.plateGates.includes(g); }
  /** an explosion (an oil jar): a barricade within its reach burns */
  boom(x: number, z: number, r: number) {
    for (const p of this.pieces) if (p.kind === 'barricade' && !p.open && p.t < 0) { const [nx, nz] = nearest(p.rect, x, z); if (Math.hypot(nx - x, nz - z) <= r + 0.4) this.openPiece(p); }
  }
  /** Ambush walls sorted by authored ambushIdx. */
  ambushPieces(): Piece[] {
    return this.pieces.filter(p => p.ambushIdx != null).sort((a, b) => a.ambushIdx! - b.ambushIdx!);
  }
  /** Mark a named ambush wall as inert (solid empty lean-to) or occupied. */
  setAmbushInert(ambushIdx: number, inert: boolean) {
    const p = this.pieces.find(q => q.ambushIdx === ambushIdx);
    if (!p) return;
    p.ambushInert = inert;
    if (inert && p.seam) {
      p.seam.scale.x = 1;
      (p.seam.material as THREE.MeshBasicMaterial).opacity = 0.06;
    }
  }
  /** Trigger an ambush wall's collapse ('broken') or outward blast ('burst'). */
  openAmbushWall(ambushIdx: number, outcome: AmbushWallOutcome): boolean {
    const p = this.pieces.find(q => q.ambushIdx === ambushIdx);
    if (!p || p.open || p.t >= 0) return false;
    this.openAmbushPiece(p, outcome);
    return true;
  }
  private openAmbushPiece(p: Piece, outcome: AmbushWallOutcome) {
    if (p.open || p.t >= 0) return;
    p.t = 0;
    p.passable = true;
    this.grid.set(p.rect, FLOOR);
    const center = V3((p.rect.x0 + p.rect.x1) / 2, 0.3, (p.rect.z0 + p.rect.z1) / 2);
    const dir = p.alleyDir ?? ([0, 1] as [number, number]);
    if (p.ambushVis) startAmbushWallAnim(p.ambushVis, outcome, center, dir);
    if (p.ambushIdx != null) {
      this.events.push({ k: 'ambush', ambushIdx: p.ambushIdx, outcome, rect: p.rect, alleyDir: dir });
    }
  }
  /** open a piece: a door swings, a wall caves in, a barricade burns — its cells become floor */
  openPiece(p: Piece) {
    if (p.ambushIdx != null) { this.openAmbushPiece(p, 'broken'); return; }
    if (p.open || p.t >= 0) return;
    p.t = 0;
    if (p.seam) p.seam.visible = false;
    const oilDots = p.g.userData.oilDots as THREE.Mesh[] | undefined;
    if (oilDots) for (const d of oilDots) d.visible = false;
    const c = V3((p.rect.x0 + p.rect.x1) / 2, 0.3, (p.rect.z0 + p.rect.z1) / 2);
    if (p.kind === 'door' || p.kind === 'gate') { cue('doorOpen', 1); fxRing(c.clone().setY(0.06), GOOD, 3.2, { life: 0.9 }); }
    else if (p.kind === 'hollow') { cue('wallBreak', 1); shake(0.25); fxSmoke(c, 0x9a8a72, 14, { r: 1.2, spd: 1.4, up: 0.8, s: 0.5, life: 0.9 }); fxChips(c.clone().setY(0.8), [COL.stone, COL.stoneD], 18, { speed: 4 }); }
    else { cue('fire', 1); fxEmbers(c, 0xff8a3a, 16, { r: 1.2, up: 1.6, life: 1.2 }); fxFlare(c.clone().setY(0.8), 0xff8a3a, 2.2, 0.5); }
  }
  private cut(d: Drop, byPost: DropPost = d.posts[0]) {
    d.t = 0;
    for (const p of d.posts) p.rope.visible = false;
    cue('ropeSnap', 1);
    fxChips(V3(byPost.pos[0], byPost.y + 1.5, byPost.pos[1]), [COL.rope, COL.ropeD], 8, { speed: 3 });
    this.spawnTrail(byPost.pos[0], byPost.pos[1], (d.rect.x0 + d.rect.x1) / 2, (d.rect.z0 + d.rect.z1) / 2, CUE_COL);
  }
  /** Raised drawbridges still hanging on their ropes (used by encounter enemyBridge & debug). */
  raisedDrops(): Array<{ idx: number; post: [number, number]; rect: Rect }> {
    const out: Array<{ idx: number; post: [number, number]; rect: Rect }> = [];
    this.drops.forEach((d, idx) => { if (!d.down && d.t < 0) out.push({ idx, post: [d.post[0], d.post[1]], rect: d.rect }); });
    return out;
  }
  /** Drop a raised drawbridge through the exact same rope-snap path as a hero dart or slash. */
  releaseDrop(idx: number): boolean {
    const d = this.drops[idx];
    if (!d || d.down || d.t >= 0) return false;
    this.cut(d);
    return true;
  }
  /** Pulse a causal light trail from the rope post (preferring trench pier post when present) to the raised bridge. */
  pulseDropHint(idx = 0) {
    const d = this.drops[idx];
    if (!d || d.down || d.t >= 0) return;
    const p = d.posts.find(q => q.pier) ?? d.posts[0];
    this.spawnTrail(p.pos[0], p.pos[1], (d.rect.x0 + d.rect.x1) / 2, (d.rect.z0 + d.rect.z1) / 2, CUE_COL);
  }
  private ring(b: Bell) {
    b.swing = 1; cue('bell', 1, b.note); fxRing(V3(b.x, b.baseY + 0.06, b.z), GOOD, 2.6, { life: 0.9 });
    if (!this.seqDone || this.got >= this.order.length) return;
    const want = this.bells[this.order[this.got]];
    if (b === want) {
      this.got++;
      this.bellWrongT = 0;
      this.replayT = 8.0;
      if (this.got >= this.order.length) {
        for (const p of this.pieces) if (p.kind === 'gate' && !this.plateGates.includes(p)) {
          this.spawnTrail(b.x, b.z, p.g.position.x, p.g.position.z, GOOD);
        }
        this.openBellGates();
      }
    }
    else { this.got = 0; this.bellWrongT = 1.6; this.replayT = 1.7; after(0.38, () => { cue('bellWrong', 1); for (const q of this.bells) { q.swing = 1.4; fxRing(V3(q.x, q.baseY + 0.06, q.z), 0xff9a7a, 2.0, { life: 0.5 }); } }); }
  }
  /** play the order: each bell in turn rings and rings out its sound */
  private playOrder() { this.seqT = 0; this.got = 0; this.seqShowIdx = -1; this.seqShowNum = 0; this.seqShowT = 0; }
  private openBellGates() {
    for (const p of this.pieces) if (p.kind === 'gate' && !this.plateGates.includes(p)) this.openPiece(p);
  }
  private drain(w: Wheel) {
    if (w.drain >= 0) return;
    this.ground?.openSluice(w.z);
    w.drain = 0; w.dryT = 0; w.bubbles = 0; cue('doorOpen', 0.7); cue('splash', 0.65);
    if (!usesNewRiverBank(this.sp)) {
      for (const { rect } of w.paths) this.spawnTrail(w.x, w.z, (rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2, CUE_COL);
    }
  }
  private updateWheel(w: Wheel, hero: THREE.Vector3, dt: number) {
    if (w.mode === 'flood') {
      const vis = w.floodVisual?.() ?? { pipsLit: 0, pipsGold: false, wheelReady: true, wheelSpinning: false };
      w.pips.forEach((pip, i) => {
        const lit = i < vis.pipsLit;
        (pip.material as THREE.MeshBasicMaterial).color.setHex(lit ? (vis.pipsGold ? GOOD : CUE_COL) : 0x364048);
        pip.scale.setScalar(lit ? 1.18 : 0.85);
      });
      if (vis.wheelSpinning) w.rim.rotation.z += dt * Math.PI * 1.6;
      return;
    }
    // Update the 3 sluice charge pips on the lintel (always crisp visual feedback!)
    const activeBlows = w.drain >= 0 ? WHEEL_HITS : w.blows.filter(t => this.t - t <= WHEEL_WIN).length;
    w.pips.forEach((pip, i) => {
      const lit = i < activeBlows;
      (pip.material as THREE.MeshBasicMaterial).color.setHex(w.drain >= 0 ? GOOD : lit ? CUE_COL : 0x364048);
      pip.scale.setScalar(lit ? 1.18 : 0.85);
    });
    if (w.drain >= 1.5) {
      if (w.dryT < 2.4) {
        w.dryT = Math.min(2.4, w.dryT + dt);
        const dry01 = w.dryT / 2.4;
        for (const path of w.paths) path.runoff?.update(1, dry01, 0);
      }
      return;
    }
    w.hint -= dt; w.bubbles -= dt;
    if (w.drain < 0 && w.hint <= 0 && Math.hypot(hero.x - w.x, hero.z - w.z) < 7) {
      w.hint = 2.5; cue('doorOpen', 0.23);
      fxRing(V3(w.x, w.baseY + 0.08, w.z), HINT, 1.3, { life: 0.9, width: 0.06 });
    }
    if (w.drain >= 0) {
      w.drain = Math.min(1.5, w.drain + dt);
      w.rim.rotation.z = Math.PI / 2 + Math.PI * w.drain;
    }
    const natural = usesNewRiverBank(this.sp);
    for (const path of w.paths) {
      const { water, deck, rect } = path;
      const k = Math.max(0, w.drain / 1.5);
      if (natural) {
        water.visible = false;
        if (w.drain >= 0) setNaturalWaterDrain(rect, k);
        // Smooth continuous emergence starting around k=0.08..0.92 (breaks waterline cleanly around 0.30s, zero sudden pop!)
        const u = Math.max(0, Math.min(1, (k - 0.08) / 0.84));
        const deckY = -0.46 * (1 - Math.pow(u, 1.15));
        deck.position.y = deckY;
        path.runoff?.update(k, 0, deckY);
        // Subtle downstream edge spill ripples only while water actively runs off the stone edges (no giant lingering rings)
        if (w.bubbles <= 0 && w.drain >= 0 && k > 0.20 && k < 0.72) {
          const cx = (rect.x0 + rect.x1) * 0.5;
          waterRipple(cx + (Math.random() - 0.5) * 4.2, rect.z1 + 0.32, 0.22 * (1 - k * 0.5));
        }
      } else {
        water.position.y = -0.2 - 0.32 * k; water.material.opacity = 0.9 * (1 - k);
        deck.position.y = -0.42 * (1 - k);
        if (w.bubbles <= 0) {
          for (const a of [-0.22, 0, 0.22]) PALPHA.emit({
            p: V3(water.position.x + a, water.position.y + 0.02, water.position.z + a * 0.5),
            v: V3(0, 0.45 + a, 0), tile: TILE.ring, c0: BUBBLE, s0: 0.08, s1: 0.17, life: 0.85,
          });
        }
      }
      if (k === 1) { water.visible = false; if (!path.passable) { path.passable = true; this.grid.set(rect, FLOOR); } }
    }
    if (w.bubbles <= 0) w.bubbles = w.drain < 0 ? 2 : 0.24;
  }
  /** Aerial plunge slam ("跳 + 斩 劈山") depresses Heavy Slam Plates (镇地石印); returns how many plates were slammed down. */
  hitSlam(x: number, z: number, r: number, y = 0): number {
    let hit = 0;
    for (const p of this.plates) {
      if (p.gate.latched) continue;
      if (Math.abs(y - p.baseY) > 0.65) continue;
      if (Math.hypot(x - p.x, z - p.z) > r + 0.72) continue;
      hit++;
      p.grace = PLATE_GRACE * 1.45;
      p.down = true;
      p.shiverT = 0;
      p.slab.position.y = p.baseY - CELL * 1.35;
      cue('plate', 1);
      shake(0.24);
      fxChips(V3(p.x, p.baseY + 0.2, p.z), [COL.stone, COL.stoneD, COL.gold], 10, { speed: 3.4, up: 2.2 });
      fxRing(V3(p.x, p.baseY + 0.12, p.z), GOOD, Math.min(6.5, Math.hypot(p.x - p.gate.g.position.x, p.z - p.gate.g.position.z)), { life: 0.85, width: 0.08, fill: 0 });
      this.spawnTrail(p.x, p.z, p.gate.g.position.x, p.gate.g.position.z, GOOD);
    }
    if (hit > 0) this.latchReadyPlateGates();
    return hit;
  }
  private latchReadyPlateGates() {
    for (const g of this.plateGates) {
      const linked = this.plates.filter(p => p.gate === g);
      if (g.latched || (linked.length > 0 && linked.every(p => p.down || p.grace > 0))) {
        if (!g.latched) {
          g.latched = true;
          for (const p of linked) { p.down = true; p.grace = 0; p.timer.visible = false; p.slab.position.y = p.baseY - CELL * 1.35; }
          if (!g.open && g.t < 0) { this.openPiece(g); this.grid.set(g.rect, FLOOR); }
        }
        if (g.open) g.leaves?.forEach((lv, i) => { lv.rotation.y = (i ? -1 : 1) * 1.75; });
      }
    }
  }
  private updatePlates(dt: number, hero: Body, height: number, _foes: readonly Body[], pillars: ReadonlyArray<[number, number, number, number]> = []) {
    const segDist = (px: number, pz: number, ax: number, az: number, bx: number, bz: number) => {
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
      return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
    };
    for (const p of this.plates) {
      if (p.gate.latched) {
        p.down = true; p.grace = 0; p.timer.visible = false; p.shiverT = 0;
        p.slab.position.y = p.baseY - CELL * 1.35;
        const sealMat = p.seal.material as THREE.MeshBasicMaterial;
        sealMat.color.setHex(GOOD); sealMat.opacity = 0.92;
        p.seal.position.y = p.slab.position.y + 0.16;
        continue;
      }
      const on = (v: THREE.Vector3) => Math.abs(v.x - p.x) <= 10 * CELL && Math.abs(v.z - p.z) <= 10 * CELL;
      const she = height <= CELL + 0.08 && Math.abs(hero.pos.y - p.baseY) <= 0.25 && on(hero.pos);
      const pinnedByPillar = pillars.some(([ax, az, bx, bz]) => segDist(p.x, p.z, ax, az, bx, bz) <= 0.85);
      // Plain walking is too light to depress a Heavy Slam Plate: emit tactile clack + micro-shiver cueing aerial plunge (跳+斩)
      if (she && !p.stepped && p.grace <= 0 && !pinnedByPillar) {
        p.shiverT = 0.24;
        cue('clack', 0.42);
        fxRing(V3(p.x, p.baseY + 0.12, p.z), PLATE_COL, 1.35, { life: 0.45, width: 0.06, fill: 0 });
      }
      p.stepped = she;
      if (p.shiverT > 0) p.shiverT = Math.max(0, p.shiverT - dt);
      p.grace = Math.max(0, p.grace - dt);
      const down = pinnedByPillar || p.grace > 0;
      if (pinnedByPillar && !p.down) {
        cue('plate', 1);
        fxRing(V3(p.x, p.baseY + 0.12, p.z), GOOD, Math.min(6, Math.hypot(p.x - p.gate.g.position.x, p.z - p.gate.g.position.z)), { life: 0.8, width: 0.06, fill: 0 });
        this.spawnTrail(p.x, p.z, p.gate.g.position.x, p.gate.g.position.z, GOOD);
      }
      p.down = down;
      const shiverOff = p.shiverT > 0 ? -CELL * 0.28 * Math.sin((p.shiverT / 0.24) * Math.PI) : 0;
      p.slab.position.y = p.baseY + (down ? -CELL * 1.35 : shiverOff);
      const sealMat = p.seal.material as THREE.MeshBasicMaterial;
      sealMat.color.setHex(down ? GOOD : PLATE_COL);
      sealMat.opacity = down ? 0.96 : 0.56 + 0.20 * Math.sin(this.t * 3.4);
      p.seal.position.y = p.slab.position.y + 0.16;
      const showTimer = !pinnedByPillar && p.grace > 0;
      p.timer.visible = showTimer;
      if (showTimer) {
        const frac = Math.max(0.18, p.grace / (PLATE_GRACE * 1.45));
        p.timer.scale.set(0.98 * frac, 1, 0.98 * frac);
        const urgent = p.grace < 1.3 ? (0.45 + 0.55 * Math.abs(Math.sin(this.t * 15))) : 0.85;
        (p.timer.material as THREE.MeshBasicMaterial).color.setHex(p.grace < 1.3 ? BOMB_COL : GOOD);
        (p.timer.material as THREE.MeshBasicMaterial).opacity = urgent;
      }
      p.hint -= dt;
      if (!down && p.hint <= 0 && Math.hypot(hero.pos.x - p.x, hero.pos.z - p.z) < 7) {
        p.hint = 2.5; fxRing(V3(p.x, p.baseY + 0.12, p.z), HINT, 1.2, { life: 1, width: 0.06, bright: 0.7, fill: 0 });
      }
    }
    this.latchReadyPlateGates();
  }
  private pushOutside(g: Piece, body: Body) {
    const { pos, r } = body, q = g.rect, [x, z] = nearest(q, pos.x, pos.z);
    if (Math.hypot(x - pos.x, z - pos.z) > r) return;
    const axis = g.run, lo = axis === 'x' ? q.x0 : q.z0, hi = axis === 'x' ? q.x1 : q.z1;
    pos[axis] = pos[axis] - lo < hi - pos[axis] ? lo - r - 0.01 : hi + r + 0.01;
    this.grid.clamp(pos, r);
  }

  /** the doors between zone a and zone b (or out of zone a) — the stage flow opens them */
  contacts(batch: ContactBatch) {
    for (const p of this.pieces) {
      if (p.ambushIdx != null && (p.open || p.t >= 0)) continue;
      if (p.open && !p.rubble?.visible && !p.leaves) continue;
      const r = p.rect, rx = (r.x1 - r.x0) / 2, rz = (r.z1 - r.z0) / 2;
      if (p.leaves && p.open) {
        // The swung leaves lie beside the posts. Keep the doorway clear.
        for (const leaf of p.leaves) {
          const v = leaf.getWorldPosition(this.contactPos);
          batch.add(v.x, v.z, p.run === 'z' ? 0.35 : rx, p.run === 'z' ? rz : 0.35);
        }
      } else batch.add(p.g.position.x, p.g.position.z, rx, rz);
    }
    for (const d of this.drops) {
      const r = d.rect, rx = (r.x1-r.x0)/2, rz = (r.z1-r.z0)/2, k = Math.cos(d.pivot.rotation.x);
      batch.add(d.pivot.position.x + ((r.x0+rx)-d.pivot.position.x)*k, d.pivot.position.z + ((r.z0+rz)-d.pivot.position.z)*k,
        d.axis === 'x' ? rx*k : rx, d.axis === 'z' ? rz*k : rz, -0.08);
    }
  }
  private contactPos = V3();
  doorsOf(zone: number) { return this.pieces.filter(p => p.kind === 'door' && !p.open && p.t < 0 && p.sides.includes(zone)); }
  /** the zone (as at the start) of (x, z); −1 off the floor or in a doorway */
  zoneAt(x: number, z: number) { const g = this.grid, i = g.ix(x), j = g.iz(z); return i < 0 || j < 0 || i >= g.nx || j >= g.nz ? -1 : this.zone0[j * g.nx + i]; }
  /** A failed spawn roll can land in a sealed reward room even though it is on floor. Stay in the wave's original zone. */
  spawnInZone(zone: number, x: number, z: number): [number, number] {
    const g = this.grid;
    let best = this.sp.enter, distance = Infinity;
    for (let k = 0; k < this.zone0.length; k++) {
      if (this.zone0[k] !== zone) continue;
      const i = k % g.nx, j = Math.floor(k / g.nx), px = g.cx(i), pz = g.cz(j);
      const d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < distance && g.walk(i, j) && g.clear(px, pz, 0.7)) { best = [px, pz]; distance = d; }
    }
    return best;
  }
  /** the bounds of a zone (as at the start) */
  zoneBox(zone: number): Rect {
    const g = this.grid; let i0 = 1e9, i1 = -1, j0 = 1e9, j1 = -1;
    for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) if (this.zone0[j * g.nx + i] === zone) { if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; }
    return i1 < 0 ? { x0: 0, x1: 0, z0: 0, z1: 0 } : { x0: g.cx(i0) - 0.245, x1: g.cx(i1) + 0.245, z0: g.cz(j0) - 0.245, z1: g.cz(j1) + 0.245 };
  }
  /** what is left to solve (the debug list) */
  list() {
    return [...this.pieces.map(p => ({ kind: p.kind, open: p.open || p.t >= 0, hits: p.hits, at: [(p.rect.x0 + p.rect.x1) / 2, (p.rect.z0 + p.rect.z1) / 2] })),
      ...this.drops.map(d => ({ kind: 'drop', open: d.down || d.t >= 0, at: d.post })), ...(this.bells.length ? [{ kind: 'bells', open: this.got >= this.order.length, got: this.got, order: this.order }] : []),
      ...this.plates.map(p => ({ kind: 'plate', open: p.down || p.grace > 0, down: p.down, seconds: p.grace, gate: this.pieces.indexOf(p.gate), at: [p.x, p.z] })),
      ...this.wheels.map(w => ({
        kind: 'wheel', mode: w.mode,
        open: w.mode === 'flood' ? !(w.floodVisual?.().wheelReady ?? true) : w.drain >= 0,
        hits: this.wheelHits(w),
        drained: w.mode === 'drain' && w.drain === 1.5,
        at: [w.x, w.z],
      })),
      ...this.rewards.map(r => ({ kind: 'reward', open: r.taken, at: [r.x, r.z] })),
      ...(this.lamps ? this.lamps.lamps.map(l => ({ kind: 'lamp', open: !l.lit, lit: l.lit, at: [l.x, l.z] })) : [])];
  }
  /** solve one (debug / the bot): i into list() */
  solve(i: number) {
    const all = this.list(), it = all[i]; if (!it || it.open) return;
    const np = this.pieces.length, nd = this.drops.length;
    const firstPlate = np + nd + Number(this.bells.length > 0);
    if (i < np) {
      const linked = this.plates.filter(p => p.gate === this.pieces[i]);
      if (linked.length) for (const p of linked) p.grace = PLATE_GRACE; else this.openPiece(this.pieces[i]);
    } else if (i < np + nd) this.cut(this.drops[i - np]);
    else if (it.kind === 'bells') { this.seqDone = true; this.got = this.order.length; this.openBellGates(); }
    else if (it.kind === 'plate') this.plates[i - firstPlate].grace = PLATE_GRACE;
    else if (it.kind === 'wheel') {
      const w = this.wheels[i - firstPlate - this.plates.length];
      if (w.mode === 'flood') { for (let k = 0; k < WHEEL_HITS; k++) this.hitWheel(w, 0.7); }
      else this.drain(w);
    }
  }

  /** each frame: the animations, the hints round the hero, the bells' order once their part of the floor is calm, the rewards
   *  picked up. calm = no foe alive in the room */
  update(dt: number, hero: THREE.Vector3, calm: boolean, { foes = [], heroRadius = 0.4, heroHeight = hero.y, waitZone = -1, pillars = [] }: PuzzleFrame = {}): PieceEvent[] {
    this.t += dt; const ev = this.events; this.events = [];
    this.lamps?.update(dt);
    for (const liquid of this.copper) liquid.update(this.t, dt);
    if (this.plates.length) this.updatePlates(dt, { pos: hero, r: heroRadius }, heroHeight, foes, pillars);
    for (const w of this.wheels) this.updateWheel(w, hero, dt);
    this.updateCues(dt, hero);
    this.updateTrails(dt);
    if (calm && waitZone >= 0) {
      this.waiting += dt;
      if (this.waiting >= this.stageHint) {
        this.stageHint += 2;
        for (const g of this.pieces) if (g.kind === 'door' && g.open && g.sides.includes(waitZone))
          fxRing(g.g.position.clone().setY(0.09), GOOD, 3.6, { bright: 2.8, width: 0.12, life: 1.2 });
      }
    } else { this.waiting = 0; this.stageHint = 20; }
    for (const p of this.pieces) {
      if (p.open && p.ambushVis?.chunksActive) {
        stepAmbushWallChunks(p.ambushVis, dt);
        continue;
      }
      if (p.t >= 0 && !p.open) {
        p.t += dt;
        if (p.ambushVis) {
          const center = V3((p.rect.x0 + p.rect.x1) / 2, 0.3, (p.rect.z0 + p.rect.z1) / 2);
          if (stepAmbushWallAnim(p.ambushVis, dt, center, p.alleyDir ?? [0, 1])) {
            p.open = true;
            ev.push({ k: 'opened', kind: p.kind, rect: p.rect });
          }
          continue;
        }
        const k = Math.min(1, p.t / (p.kind === 'barricade' ? 1.2 : 0.8));
        if (p.leaves) { const e = 1 - (1 - k) ** 3; p.leaves.forEach((lv, i) => { lv.rotation.y = (i ? -1 : 1) * e * 1.75; }); }
        if (p.kind === 'hollow' && p.t > 0.12) { p.g.children[0].visible = false; if (p.rubble) p.rubble.visible = true; }
        if (p.kind === 'barricade') { const bar = p.g.children[0]; bar.scale.y = Math.max(0.05, 1 - k); if (p.t % 0.25 < dt) fxEmbers(bar.getWorldPosition(V3()).setY(0.5), 0xff7a2a, 4, { r: 0.9, up: 1.2, life: 0.8 }); if (k >= 1) bar.visible = false; }
        const readyPass = (p.kind === 'hollow' && p.t > 0.15) || (p.kind === 'barricade' ? k >= 0.65 : k >= 0.45);
        if (readyPass && !p.passable) { p.passable = true; this.grid.set(p.rect, FLOOR); }
        if (k >= 1 || (p.kind === 'hollow' && p.t > 0.15)) { p.open = true; if (!p.passable) { p.passable = true; this.grid.set(p.rect, FLOOR); } ev.push({ k: 'opened', kind: p.kind, rect: p.rect }); }
      }
      // Hollow crack seam stays muted until first blade tap, then glows as the wall fractures
      if (!p.open && p.t < 0 && p.seam) {
        if (p.ambushInert) {
          (p.seam.material as THREE.MeshBasicMaterial).opacity = 0.06;
        } else {
          const base = p.hits === 0 ? (p.ambushIdx != null ? 0.08 : 0.13) : 0.48 + p.hits * 0.22;
          (p.seam.material as THREE.MeshBasicMaterial).opacity = Math.min(0.95, base + (p.hits > 0 ? 0.14 : 0.04) * Math.sin(this.t * (2.2 + p.hits * 2)));
        }
      }
      // Blind-listening draft cue: within 4.6m of a hollow wall, clear draft sound & ivory air-ripple whisper out of the brick seam (off for ambush walls)
      if (!p.open && p.t < 0 && p.kind === 'hollow' && p.ambushIdx == null) {
        const [nx, nz] = nearest(p.rect, hero.x, hero.z), d = Math.hypot(nx - hero.x, nz - hero.z);
        p.hintT -= dt;
        if (d < 4.6 && p.hintT <= 0) {
          p.hintT = 1.65;
          const gy = this.grid.groundAt(nx, nz);
          fxRing(V3(nx, gy + 0.04, nz), 0xdce6f2, 1.15, { life: 1.0, width: 0.045, bright: 0.7 });
          fxSmoke(V3(nx, gy + 0.45, nz), 0xd2cab8, 3, { r: 0.28, spd: 0.55, up: 0.3, s: 0.22, life: 0.75, alpha: 0.45 });
          cue('snowWind', 0.25 * Math.max(0.3, 1 - d / 5.0));
        }
      } else if (!p.open && p.t < 0 && p.kind === 'barricade') {
        const [nx, nz] = nearest(p.rect, hero.x, hero.z), d = Math.hypot(nx - hero.x, nz - hero.z);
        p.hintT -= dt; if (d < 6.5 && p.hintT <= 0) { p.hintT = 2.4; fxRing(V3(nx, this.grid.groundAt(nx, nz) + 0.05, nz), BOMB_COL, 1.2, { life: 1.1, width: 0.05 }); }
      }
    }
    if (this.gateHintCd > 0) this.gateHintCd -= dt;
    if (calm && this.gateHintCd <= 0) {
      for (const g of this.plateGates) {
        if (g.open || g.t >= 0) continue;
        if (Math.hypot(g.g.position.x - hero.x, g.g.position.z - hero.z) < 4.5) {
          this.gateHintCd = 3.2;
          this.pulseGateHint(g);
          break;
        }
      }
    }
    for (const d of this.drops) {
      if (d.t >= 0 && !d.down) {
        d.t += dt; const k = Math.min(1, d.t / d.dropDur);
        d.pivot.rotation.x = d.liftAngle * (1 - k * k);
        if (k >= 0.85 && !d.passable) { d.passable = true; this.grid.set(d.rect, FLOOR); }
        if (k >= 1) {
          d.down = true; d.pivot.rotation.x = 0; if (!d.passable) { d.passable = true; this.grid.set(d.rect, FLOOR); }
          const heavy = d.dropDur > 0.45;
          cue('bridgeDrop', 1); shake(heavy ? 0.46 : 0.35);
          const c = V3((d.rect.x0 + d.rect.x1) / 2, 0.2, (d.rect.z0 + d.rect.z1) / 2);
          fxSmoke(c, heavy ? 0xa69274 : 0x8a8a94, heavy ? 16 : 12, { r: heavy ? 2.0 : 1.4, spd: 1.3, up: 0.6, s: 0.5, life: 0.85 });
          if (heavy) {
            const landZ = d.sign < 0 ? d.rect.z1 : d.rect.z0;
            const landX = d.axis === 'z' ? (d.rect.x0 + d.rect.x1) / 2 : (d.sign < 0 ? d.rect.x1 : d.rect.x0);
            fxSmoke(V3(landX, 0.18, d.axis === 'z' ? landZ : (d.rect.z0 + d.rect.z1) / 2), 0xa69274, 14, { r: 2.2, spd: 1.5, up: 0.65, s: 0.55, life: 0.9 });
          }
          ev.push({ k: 'bridge', rect: d.rect });
        }
      } else if (!d.down) {
        d.hintT -= dt;
        if (d.hintT <= 0) {
          const nearPosts = d.posts.filter(p => Math.hypot(p.pos[0] - hero.x, p.pos[1] - hero.z) < 9.5);
          if (nearPosts.length) {
            d.hintT = 2.2;
            for (const p of nearPosts) fxRing(V3(p.pos[0], p.y + 0.05, p.pos[1]), HINT, 1.1, { life: 1.0, width: 0.05 });
          }
        }
      }
    }
    // the bells: once the room is calm and she is on their part of the floor, they ring their order (with fleeting ①/②/③ & gentle 8s auto-replay if unsolved)
    if (this.bellWrongT > 0) this.bellWrongT = Math.max(0, this.bellWrongT - dt);
    if (this.seqShowT > 0) { this.seqShowT = Math.max(0, this.seqShowT - dt); if (this.seqShowT <= 0) { this.seqShowIdx = -1; this.seqShowNum = 0; } }
    if (this.bells.length) {
      const bz = this.zoneAt(this.bells[0].x, this.bells[0].z), here = this.zoneAt(hero.x, hero.z) === bz || this.bells.some(b => Math.hypot(b.x - hero.x, b.z - hero.z) < 8);
      const unsolved = this.got < this.order.length;
      this.bellsCalm = calm && here ? this.bellsCalm + dt : 0;
      if (!this.seqDone && this.seqT < 0 && this.bellsCalm > 0.7) this.playOrder();
      if (this.seqDone && unsolved && this.got === 0 && calm && here) {
        if (this.replayT <= 0) this.replayT = 8.0;
        this.replayT -= dt;
        if (this.replayT <= 0) this.playOrder();
      }
      if (this.seqT >= 0) {
        const was = this.seqT; this.seqT += dt;
        for (let i = 0; i < this.order.length; i++) {
          const at = 0.2 + i * 0.95;
          if (was < at && this.seqT >= at) {
            const bi = this.order[i], b = this.bells[bi];
            b.swing = 1; cue('bell', 0.9, b.note); fxRing(V3(b.x, b.baseY + 0.06, b.z), GOOD, 3.0, { life: 1.2 });
            if (Math.hypot(b.x - hero.x, b.z - hero.z) > 4.5) this.spawnTrail(b.x, b.z, hero.x, hero.z, GOOD);
            this.seqShowIdx = bi; this.seqShowNum = i + 1; this.seqShowT = 0.9;
          }
        }
        if (this.seqT > 0.2 + this.order.length * 0.95) { this.seqT = -1; this.seqDone = true; this.replayT = 8.0; }
      }
      this.bells.forEach((b, idx) => {
        b.swing = Math.max(0, b.swing - dt * 0.9); b.bell.rotation.x = Math.sin(this.t * 9) * 0.35 * b.swing;
        const posInOrder = this.order.indexOf(idx);
        const solved = posInOrder >= 0 && posInOrder < this.got;
        const haloAlpha = solved ? 0.82 + 0.14 * Math.sin(this.t * 4) : b.swing > 0.1 ? b.swing * 0.85 : 0;
        b.halo.visible = haloAlpha > 0.02;
        if (b.halo.visible) {
          (b.halo.material as THREE.MeshBasicMaterial).opacity = haloAlpha;
          const sc = solved ? 0.68 : 0.62 + b.swing * 0.35;
          b.halo.scale.set(sc, 1, sc);
        }
      });
    }
    this.rewards.forEach((r, i) => {
      if (r.taken) return;
      const hidden = this.isRewardHidden(r);
      if (hidden) {
        r.beam.visible = r.xrayBeam.visible = r.halo.visible = r.gem.visible = false;
        setPropOcc(r.g, 0);
        return;
      }
      if (!r.revealed) {
        r.revealed = true;
        r.beam.visible = r.xrayBeam.visible = r.halo.visible = r.gem.visible = true;
        setPropOcc(r.g, 1);
      }
      const mythic = r.tier === 'mythic';
      const pulse = 0.5 + 0.5 * Math.sin(this.t * (mythic ? 3.4 : 2.4) + i * 1.3);
      (r.beam.material as THREE.MeshBasicMaterial).opacity = (mythic ? 0.84 : 0.76) + pulse * 0.14;
      (r.xrayBeam.material as THREE.MeshBasicMaterial).opacity = (mythic ? 0.44 : 0.36) + pulse * 0.14;
      (r.halo.material as THREE.MeshBasicMaterial).opacity = (mythic ? 0.38 : 0.30) + pulse * 0.16;
      r.beam.rotation.y = this.t * (mythic ? 0.5 : 0.32);
      r.xrayBeam.rotation.y = r.beam.rotation.y;
      r.halo.rotation.y = -this.t * (mythic ? 0.35 : 0.22);
      r.gem.position.y = r.baseY + (mythic ? 1.32 : 1.18) + Math.sin(this.t * 3.0 + i) * 0.09;
      r.gem.rotation.y = this.t * (mythic ? 2.4 : 1.6);
      r.t -= dt;
      if (r.t <= 0) {
        r.t = mythic ? 1.6 : 2.2;
        fxRing(V3(r.x, r.baseY + 0.05, r.z), mythic ? MYTHIC_COL : GOOD, mythic ? 1.35 : 1.0, { life: 0.95, width: 0.05 });
        PALPHA.emit({ p: V3(r.x + (Math.random() - 0.5) * 0.24, r.baseY + 0.75, r.z + (Math.random() - 0.5) * 0.24), v: V3(0, 0.65, 0), tile: TILE.ring, c0: new THREE.Color(mythic ? 0xffb25a : 0xffe484), s0: 0.08, s1: 0.02, life: 1.4 });
      }
      if (Math.hypot(r.x - hero.x, r.z - hero.z) < 0.95 && Math.abs((hero.y + heroHeight) - r.baseY) < 1.1) {
        this.takeReward(i);
        fxFlare(V3(r.x, r.baseY + 0.7, r.z), mythic ? MYTHIC_COL : GOOD, mythic ? 2.8 : 2.0, 0.65);
        fxEmbers(V3(r.x, r.baseY + 0.6, r.z), mythic ? MYTHIC_COL : GOOD, mythic ? 22 : 12, { r: 1.1, up: 2.2, life: 1.0 });
        fxRing(V3(r.x, r.baseY + 0.08, r.z), mythic ? MYTHIC_COL : GOOD, mythic ? 3.4 : 2.4, { life: 0.85, width: 0.09 });
        cue('coin', 1);
        ev.push({ k: 'reward', i, x: r.x, z: r.z, tier: r.tier });
      }
    });
    return ev;
  }
  dispose() {
    this.ground?.dispose();
    this.lamps?.dispose();
    this.lamps = null;
    const shared = new Set<THREE.BufferGeometry>([CUE_GEO, PULSE_GEO, PIP_GEO, BEAM_GEO, BEAM_HALO_GEO, GEM_GEO]);
    const geometry = new Set<THREE.BufferGeometry>();
    this.root.traverse(obj => { if (obj instanceof THREE.Mesh && !shared.has(obj.geometry)) geometry.add(obj.geometry); });
    for (const g of geometry) g.dispose();
    for (const liquid of this.copper) liquid.mesh.material.dispose();
    for (const w of this.wheels) {
      (w.rim.material as THREE.Material).dispose();
      for (const pip of w.pips) (pip.material as THREE.Material).dispose();
      for (const { water, runoff } of w.paths) { water.material.dispose(); runoff?.dispose(); }
    }
    for (const p of this.plates) { (p.seal.material as THREE.Material).dispose(); (p.timer.material as THREE.Material).dispose(); }
    for (const b of this.bells) (b.halo.material as THREE.Material).dispose();
    for (const r of this.rewards) { (r.beam.material as THREE.Material).dispose(); (r.xrayBeam.material as THREE.Material).dispose(); (r.halo.material as THREE.Material).dispose(); (r.gem.material as THREE.Material).dispose(); }
    for (const c of this.cues) { (c.m.material as THREE.Material).dispose(); (c.wave.material as THREE.Material).dispose(); }
    for (const tr of this.trails) for (const m of tr.meshes) (m.material as THREE.Material).dispose();
    for (const q of this.pieces) {
      if (q.ambushVis) disposeAmbushWall(q.ambushVis);
      if (q.seam) (q.seam.material as THREE.Material).dispose();
      const dots = q.g.userData.oilDots as THREE.Mesh[] | undefined;
      if (dots) for (const d of dots) (d.material as THREE.Material).dispose();
    }
    for (const d of this.drops) for (const p of d.posts) (p.rope.material as THREE.Material).dispose();
    this.root.parent?.remove(this.root);
  }
}
