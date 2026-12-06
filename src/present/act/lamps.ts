// 室内可灭吊灯机关件与黑格调试线框（4E）：
// 每盏灯挂在最近窖角立柱 3.3 m 处斜伸出的 1.4 m 木挑杆头上，短铁链吊着一只陶豆灯（中心离地 3.0 m）与暖黄发光火苗。
// 灯自己持有一盏 THREE.PointLight（照 8.5 m，不走 c.light），灭了把强度置 0（不摘除，防着色器重编）。
import * as THREE from 'three';
import { CELL } from '../bestiary/kit';
import { VoxWorld } from '../look/voxkit';
import { glow } from '../look/toon';
import { V3 } from '../engine/world';
import { fxChips } from '../fx/fx';
import { cue } from '../../audio/cues';
import type { ShapePlan } from '../asm/roomShape';
import { indoorPillarPositions } from '../asm/indoorShell';
import { INDOOR_LAMP_Y } from '../asm/indoorPlan';
import { HV } from '../asm/hanmo/hj_village_kit';
import { MAP_CELL } from '../asm/roomMaps';
import type { DarknessGrid, LampLightSource } from './darkness';

export interface LampStrike {
  k: 'arc' | 'circle' | 'seg';
  x?: number;
  z?: number;
  yaw?: number;
  range?: number;
  half?: number;
  r?: number;
  ax?: number;
  az?: number;
  bx?: number;
  bz?: number;
}

export interface HangingLamp {
  index: number;
  x: number;
  y: number;
  z: number;
  pillar: [number, number];
  lit: boolean;
  /** 挂载在普通层的灯与挑杆总组 */
  group: THREE.Group;
  /** 以挑杆头 (x, 3.3, z) 为枢轴的摆动组（含铁链 + 陶豆灯体 + 火苗） */
  pivot: THREE.Group;
  flame: THREE.Mesh;
  light: THREE.PointLight;
  baseIntensity: number;
  swingT: number;
  swingDirX: number;
  swingDirZ: number;
  phase: number;
}

export type LampChangeListener = (i: number, lit: boolean) => void;

const ARM_Y = 3.38;
// 临时光参数（美术线接手室内光照档后可整段替换）：强化吊灯点光使四盏灯成为室内主光，脚下暖亮、7m 外明显暗下
const LAMP_LIGHT_COLOR = 0xffc878;
const LAMP_LIGHT_DIST = 11.0;
const LAMP_LIGHT_INTENSITY = 36.0;
const LAMP_LIGHT_DECAY = 1.48;
const SWING_DUR = 0.62;
const SWING_MAX_RAD = (7.5 * Math.PI) / 180; // <= 8 deg

function buildMeshGroup(vw: VoxWorld): THREE.Group {
  const g = new THREE.Group();
  for (const m of vw.build({ rim: 0.3, edge: 0.16, ground: false })) {
    if (m.name === 'shadowTile') { m.geometry.dispose(); continue; }
    m.castShadow = false;
    m.receiveShadow = false;
    g.add(m);
  }
  return g;
}

/** 陶豆灯体（约 6×6×7 格，原点在灯体中心 y = 0 -> 世界 y = 3.0 m）+ 敞口提链 */
function buildDouLampBody(): THREE.Group {
  const vw = new VoxWorld(CELL);
  // 底座（宽 4×4，y = -3..-2 -> 世界 2.82..2.94）
  vw.box(-2, -3, -2, 1, -2, 1, HV.clayD);
  // 高足细柄（2×2，y = -1..0 -> 世界 2.94..3.06）
  vw.box(-1, -1, -1, 0, 0, 0, HV.clay);
  // 浅碗灯盏（6×6，y = 1..2 -> 世界 3.06..3.18；碗心凹陷盛灯油，给火苗留敞口）
  vw.box(-3, 1, -3, 2, 1, 2, HV.clayD);
  vw.box(-3, 2, -3, 2, 2, -3, HV.clayL);
  vw.box(-3, 2, 2, 2, 2, 2, HV.clayL);
  vw.box(-3, 2, -2, -3, 2, 1, HV.clay);
  vw.box(2, 2, -2, 2, 2, 1, HV.clay);
  vw.box(-2, 1, -2, 1, 1, 1, HV.dark); // 碗内暗色灯油
  // 两侧敞口铁提梁（左右耳上升，中间全敞开露火苗）+ 顶部短铁链挂到挑杆挂环
  vw.box(-3, 3, -1, -3, 4, 0, HV.iron);
  vw.box(2, 3, -1, 2, 4, 0, HV.iron);
  vw.box(-2, 5, -1, 1, 5, 0, HV.iron);
  vw.box(-1, 6, -1, 0, 6, 0, HV.iron);
  return buildMeshGroup(vw);
}

/** 斜挑杆 + 下斜撑木托（本地沿 +X 从 0 伸出 length 米，挂在柱子 y = 3.3 m 处） */
function buildBracketArm(length: number): THREE.Group {
  const vw = new VoxWorld(CELL);
  const lenC = Math.max(8, Math.round(length / CELL));
  // 主挑杆（2×2 格粗，水平伸出）
  vw.box(0, 0, -1, lenC, 1, 0, HV.woodD);
  vw.box(0, 1, -1, lenC, 1, 0, HV.wood);
  // 杆头铁挂环（挂链处）
  vw.box(lenC - 1, -1, -1, lenC, 0, 0, HV.iron);
  // 下方宽块木托撑（三段横平竖直牛腿撑起，绝不做 1 格锯齿斜阶）
  const seg = Math.max(3, Math.floor(lenC * 0.65 / 3));
  vw.box(0, -6, -1, seg, -4, 0, HV.post);
  vw.box(seg - 1, -4, -1, seg * 2, -2, 0, HV.woodD);
  vw.box(seg * 2 - 1, -2, -1, Math.min(lenC - 2, seg * 3), -1, 0, HV.woodD);
  return buildMeshGroup(vw);
}

function strikeReaches2D(s: LampStrike, lx: number, lz: number, rad: number): boolean {
  if (s.k === 'circle') return Math.hypot(lx - (s.x ?? 0), lz - (s.z ?? 0)) <= (s.r ?? 0) + rad;
  if (s.k === 'seg') {
    const ax = s.ax ?? 0, az = s.az ?? 0, bx = s.bx ?? 0, bz = s.bz ?? 0;
    const abx = bx - ax, abz = bz - az, L2 = Math.max(1e-4, abx * abx + abz * abz);
    const t = Math.max(0, Math.min(1, ((lx - ax) * abx + (lz - az) * abz) / L2));
    return Math.hypot(lx - (ax + abx * t), lz - (az + abz * t)) <= (s.r ?? 0) + rad;
  }
  const dx = lx - (s.x ?? 0), dz = lz - (s.z ?? 0), l = Math.hypot(dx, dz);
  if (l > (s.range ?? 0) + rad) return false;
  const yaw = s.yaw ?? 0, fx = Math.sin(yaw), fz = Math.cos(yaw);
  return l < rad + 0.45 || Math.abs(Math.atan2(dx * fz - dz * fx, dx * fx + dz * fz)) <= (s.half ?? 1);
}

/** 室内吊灯系统（挂在 RoomPieces 下） */
export class LampSystem {
  readonly root = new THREE.Group();
  readonly lamps: HangingLamp[] = [];
  private listeners = new Set<LampChangeListener>();
  private t = 0;

  constructor(
    parent: THREE.Object3D,
    sp: ShapePlan,
    private readonly onEvent?: (i: number, lit: boolean) => void,
  ) {
    this.root.name = 'indoorLamps';
    parent.add(this.root);
    const marks = (sp.fixed?.marks ?? []).filter(m => m.kind === 'lamp');
    if (!marks.length) return;
    const pillars = indoorPillarPositions(sp);

    marks.forEach((m, index) => {
      // 找最近的一根窖角柱子
      let pillar: [number, number] = [m.x, m.z];
      let bestD = Infinity;
      for (const p of pillars) {
        const d = Math.hypot(p[0] - m.x, p[1] - m.z);
        if (d < bestD) { bestD = d; pillar = p; }
      }

      const group = new THREE.Group();
      group.name = `lamp_${index}`;

      // 挑杆：从最近柱子 (px, 3.3, pz) 朝外斜伸至灯位 (m.x, 3.3, m.z)
      const dx = m.x - pillar[0], dz = m.z - pillar[1];
      const armLen = Math.hypot(dx, dz);
      if (armLen > 0.15) {
        const arm = buildBracketArm(armLen);
        arm.position.set(pillar[0], ARM_Y, pillar[1]);
        arm.rotation.y = Math.atan2(-dz, dx);
        group.add(arm);
      }

      // 枢轴设在挑杆头 (m.x, 3.3, m.z)，灯体中心垂在 3.0 m（局部 y = -0.30）
      const lampY = INDOOR_LAMP_Y;
      const pivot = new THREE.Group();
      pivot.position.set(m.x, ARM_Y, m.z);
      const body = buildDouLampBody();
      body.position.set(0, lampY - ARM_Y, 0);
      pivot.add(body);

      // 暖黄发光火苗（体素小方块，立于豆灯敞口油碗正中，高出碗沿清晰可见）
      const flame = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.11), glow(0xffd258, 2.8));
      flame.position.set(0, lampY - ARM_Y + 0.19, 0);
      pivot.add(flame);
      group.add(pivot);

      // 独立 PointLight（琥珀黄主光、照 11.0 m；置于火苗位，灭了强度置 0，不摘除节点）
      const light = new THREE.PointLight(LAMP_LIGHT_COLOR, LAMP_LIGHT_INTENSITY, LAMP_LIGHT_DIST, LAMP_LIGHT_DECAY);
      light.position.set(m.x, lampY + 0.20, m.z);
      group.add(light);

      this.root.add(group);
      this.lamps.push({
        index,
        x: m.x,
        y: lampY,
        z: m.z,
        pillar,
        lit: true,
        group,
        pivot,
        flame,
        light,
        baseIntensity: LAMP_LIGHT_INTENSITY,
        swingT: -1,
        swingDirX: 1,
        swingDirZ: 0,
        phase: index * 1.9 + 0.4,
      });
    });
  }

  onLamp(fn: LampChangeListener): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  /** 当前所有亮灯的 3D 靶点（给 show.ts ropePosts 飞镖自动瞄准） */
  litTargets(): Array<[number, number, number]> {
    const out: Array<[number, number, number]> = [];
    for (const l of this.lamps) if (l.lit) out.push([l.x, l.y, l.z]);
    return out;
  }

  sources(): LampLightSource[] {
    return this.lamps.map(l => ({ x: l.x, z: l.z, lit: l.lit }));
  }

  info() {
    return this.lamps.map(l => ({
      i: l.index,
      x: +l.x.toFixed(2),
      y: +l.y.toFixed(2),
      z: +l.z.toFixed(2),
      lit: l.lit,
    }));
  }

  /** 设置/翻转第 i 盏灯亮灭（on 未传则翻转）；仅状态变化时触发通知 */
  setLamp(i: number, on?: boolean, hitDir?: [number, number]): boolean {
    const l = this.lamps[i];
    if (!l) return false;
    const next = on === undefined ? !l.lit : !!on;
    if (l.lit === next) return false;
    l.lit = next;
    l.flame.visible = next;
    l.light.intensity = next ? l.baseIntensity : 0;
    if (!next) {
      l.swingT = 0;
      const len = hitDir ? Math.hypot(hitDir[0], hitDir[1]) : 0;
      l.swingDirX = len > 1e-3 ? hitDir![0] / len : 1;
      l.swingDirZ = len > 1e-3 ? hitDir![1] / len : 0;
      cue('breath', 0.62);
      fxChips(V3(l.x, l.y + 0.12, l.z), [0xffb448, 0x5c4a3a, 0x2c241e], 7, { speed: 1.4, up: 1.1, size: 0.055, glow: 0.3 });
    } else {
      l.swingT = -1;
      l.pivot.rotation.set(0, 0, 0);
    }
    this.onEvent?.(i, next);
    for (const fn of this.listeners) fn(i, next);
    return true;
  }

  /** 飞镖段检测（[a..b] 打中 3.0 m 高的亮灯灯体） */
  hitByDart(a: THREE.Vector3, b: THREE.Vector3): boolean {
    const abx = b.x - a.x, abz = b.z - a.z, L2 = Math.max(1e-6, abx * abx + abz * abz);
    for (const l of this.lamps) {
      if (!l.lit) continue;
      const t = Math.max(0, Math.min(1, ((l.x - a.x) * abx + (l.z - a.z) * abz) / L2));
      const d = Math.hypot(l.x - (a.x + abx * t), l.z - (a.z + abz * t));
      const y = a.y + (b.y - a.y) * t;
      if (d <= 0.65 && y >= l.y - 0.85 && y <= l.y + 0.7) {
        this.setLamp(l.index, false, [abx, abz]);
        return true;
      }
    }
    return false;
  }

  /** 刀砍检测（灯中心离地 3.0 m，地面出刀够不着，须跳起 heroAirY >= 0.55 m 才够得着） */
  hitByMelee(s: LampStrike, heroAirY = 0): boolean {
    if (heroAirY < 0.55) return false;
    let hit = false;
    for (const l of this.lamps) {
      if (!l.lit) continue;
      if (strikeReaches2D(s, l.x, l.z, 0.78)) {
        const dx = l.x - (s.x ?? s.ax ?? 0), dz = l.z - (s.z ?? s.az ?? 0);
        this.setLamp(l.index, false, [dx, dz]);
        hit = true;
      }
    }
    return hit;
  }

  update(dt: number) {
    this.t += dt;
    for (const l of this.lamps) {
      if (l.lit) {
        const s = 1 + Math.sin(this.t * 10 + l.phase) * 0.12 + Math.sin(this.t * 21 + l.phase) * 0.06;
        l.flame.scale.set(s, s * 1.2, s);
        l.flame.rotation.y += dt * 1.8;
        l.light.intensity = l.baseIntensity * (1 + Math.sin(this.t * 8 + l.phase) * 0.06);
      } else {
        l.light.intensity = 0;
      }
      if (l.swingT >= 0) {
        l.swingT += dt;
        if (l.swingT >= SWING_DUR) {
          l.swingT = -1;
          l.pivot.rotation.set(0, 0, 0);
        } else {
          const u = l.swingT / SWING_DUR;
          // 约 0.6 s 晃两下，最大摆幅 <= 7.5°（< 8°）
          const ang = Math.sin(u * Math.PI * 4) * Math.exp(-u * 2.4) * SWING_MAX_RAD;
          l.pivot.rotation.z = -l.swingDirX * ang;
          l.pivot.rotation.x = l.swingDirZ * ang;
        }
      }
    }
  }

  dispose() {
    this.listeners.clear();
    this.root.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose();
        const mat = m.material;
        if (Array.isArray(mat)) mat.forEach(x => x.dispose());
        else mat?.dispose();
      }
    });
    this.root.parent?.remove(this.root);
  }
}

/** 调试用黑格地上细线方框（__dh.darkDraw(true/false)） */
export class DarkDebugOverlay {
  private lines: THREE.LineSegments | null = null;
  private mat = new THREE.LineBasicMaterial({ color: 0x58a8ff, transparent: true, opacity: 0.9, depthTest: false });
  enabled = false;

  constructor(private readonly parent: THREE.Object3D) {}

  setEnabled(on: boolean, grid: DarknessGrid | null) {
    this.enabled = on;
    if (!on) {
      if (this.lines) this.lines.visible = false;
      return;
    }
    this.refresh(grid);
  }

  refresh(grid: DarknessGrid | null) {
    if (this.lines) {
      this.parent.remove(this.lines);
      this.lines.geometry.dispose();
      this.lines = null;
    }
    if (!this.enabled || !grid) return;
    const cells = grid.darkCells();
    if (!cells.length) return;
    const h = MAP_CELL * 0.45;
    const y = 0.08;
    // 每格画外方框 + 内对角短十字，俯视清晰易读
    const verts: number[] = [];
    for (const c of cells) {
      const x0 = c.x - h, x1 = c.x + h, z0 = c.z - h, z1 = c.z + h;
      verts.push(
        x0, y, z0, x1, y, z0,
        x1, y, z0, x1, y, z1,
        x1, y, z1, x0, y, z1,
        x0, y, z1, x0, y, z0,
        x0, y, z0, x1, y, z1,
        x1, y, z0, x0, y, z1,
      );
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    this.lines = new THREE.LineSegments(geo, this.mat);
    this.lines.name = 'darkDebugOverlay';
    this.lines.renderOrder = 20;
    this.parent.add(this.lines);
  }

  dispose() {
    if (this.lines) {
      this.parent.remove(this.lines);
      this.lines.geometry.dispose();
      this.lines = null;
    }
    this.mat.dispose();
  }
}
