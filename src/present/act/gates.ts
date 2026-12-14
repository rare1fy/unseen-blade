// 出口（act-19，用户：「通道没有特效提示，通道看起来也不像是通道」→ 门洞 + 声纹）：这一间要走的门洞里横着一排木栅；
// 清场后木栅往外倒下、扬尘，门洞里亮一层淡金光幕（底亮上淡，克制），地上从门口一圈圈往场内扩淡金色声纹（敌人预警是红的，
// 出口是金的——主角是瞎子，他「听」见门外的风）。墙、门柱、门楣是场景体素（asm/arena.ts），这里只管会动的部分。
import * as THREE from 'three';
import { finishBuild } from '../engine/buildSteps';
import { VoxWorld } from '../look/voxkit';
import { CELL } from '../bestiary/kit';
import { V3 } from '../engine/world';
import { fxSmoke } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { wallHOf, type ArenaPlan, type Gate } from '../asm/arena';
import type { ExitInfo } from '../asm/exits';
import {
  createIndoorDoorState,
  triggerIndoorDoorOpen,
  stepIndoorDoor,
  indoorDoorAngleRad,
  type IndoorDoorState,
} from './indoorDoorLogic';

const GOLD = 0xffd27a;
/** a barricade: three horizontal logs across the opening, two stakes holding them; built along x, centred, standing on y = 0 */
export function barricade(w: number) { return finishBuild(barricadeSteps(w)); }
function* barricadeSteps(w: number) {
  const vw = new VoxWorld(CELL), half = Math.round(w / CELL / 2) + 2, wood = 0x6e5238, woodD = 0x4a3622, woodL = 0x8e6e4c, rope = 0x8a7650;
  for (const [y0, k] of [[1, 0], [7, 1], [13, 2]] as const) { vw.box(-half, y0, -1, half, y0 + 3, 1, k === 1 ? woodL : wood); vw.box(-half, y0, -1, half, y0, 1, woodD); vw.box(-half, y0 + 3, -1, -half, y0 + 3, 1, woodD); }
  for (const s of [-1, 1]) { const x = s * (half - 5); vw.box(x - 1, 0, -2, x + 1, 19, -2, woodD); vw.box(x - 1, 0, 2, x + 1, 19, 2, woodD); for (const y of [4, 10, 16]) vw.box(x - 1, y, -2, x + 1, y, 2, rope); }
  const g = new THREE.Group(); for (const m of yield* vw.buildSteps({ rim: 0.3, edge: 0.16 })) g.add(m); return g;
}
const CURTAIN_FS = `uniform vec3 uCol; uniform float uT, uK; varying vec2 vUv;
void main() { float y = vUv.y, s = 0.75 + 0.25 * sin(uT * 1.7 + vUv.x * 9.0) * sin(uT * 0.9 - vUv.x * 4.0);
  float a = pow(max(1.0 - y, 0.0), 1.6) * 0.7 * s * uK; a *= smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x));
  gl_FragColor = vec4(uCol * (1.0 + 0.4 * (1.0 - y)), clamp(a, 0.0, 1.0)); }`;
const RIPPLE_FS = `uniform vec3 uCol; uniform float uT, uK, uR; varying vec3 vP;
void main() { float d = length(vP.xz) / uR; float band = step(0.7, fract(d * 3.2 - uT * 0.85));
  float a = band * max(1.0 - d, 0.0) * 0.62 * uK; gl_FragColor = vec4(uCol * 1.25, clamp(a, 0.0, 1.0)); }`;
/** the light spilling through the gate onto the floor: bright at the gate, fading into the room, soft at the sides */
const SPILL_FS = `uniform vec3 uCol; uniform float uT, uK; varying vec2 vUv;
void main() { float v = vUv.y, side = smoothstep(0.0, 0.22, vUv.x) * (1.0 - smoothstep(0.78, 1.0, vUv.x));
  float a = pow(max(1.0 - v, 0.0), 1.7) * side * (0.5 + 0.08 * sin(uT * 2.3)) * uK; gl_FragColor = vec4(uCol * 1.2, clamp(a, 0.0, 1.0)); }`;
const VS_UV = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const VS_P = 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

/** Reusable combat-gate golden light FX (curtain + expanding floor ripples + floor light spill), also used for the hideout departure corridor */
export class GateGlow {
  root = new THREE.Group();
  curtain: THREE.Mesh;
  ripple: THREE.Mesh;
  spill: THREE.Mesh;
  private t = 0;
  constructor(parent: THREE.Object3D, centre: THREE.Vector3, w: number, inward: THREE.Vector3, o: { radius?: number; spillLen?: number; height?: number; color?: number } = {}) {
    const yaw = Math.abs(inward.z) >= Math.abs(inward.x) ? 0 : Math.PI / 2;
    const h = o.height ?? 2.3;
    const colHex = o.color ?? GOLD;
    this.curtain = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
      vertexShader: VS_UV, fragmentShader: CURTAIN_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uCol: { value: new THREE.Color(colHex) }, uT: { value: 0 }, uK: { value: 0 } },
    }));
    this.curtain.position.copy(centre).setY(h / 2); this.curtain.rotation.y = yaw; this.curtain.renderOrder = 6; this.root.add(this.curtain);

    const R = o.radius ?? 4.6;
    const rg = new THREE.CircleGeometry(R, 36, 0, Math.PI); rg.rotateX(-Math.PI / 2);
    this.ripple = new THREE.Mesh(rg, new THREE.ShaderMaterial({
      vertexShader: VS_P, fragmentShader: RIPPLE_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2,
      uniforms: { uCol: { value: new THREE.Color(colHex) }, uT: { value: 0 }, uK: { value: 0 }, uR: { value: R } },
    }));
    this.ripple.position.copy(centre).setY(0.045); this.ripple.rotation.y = Math.atan2(inward.x, inward.z) + Math.PI; this.ripple.renderOrder = 3; this.root.add(this.ripple);

    const spillLen = o.spillLen ?? 3.6;
    const sg = new THREE.PlaneGeometry(1, 1, 1, 1); sg.rotateX(-Math.PI / 2); sg.translate(0, 0, -0.5);
    const pa = sg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pa.count; i++) { const far = pa.getZ(i) < -0.5; pa.setX(i, pa.getX(i) * (far ? w * 1.45 : w)); pa.setZ(i, pa.getZ(i) * spillLen); }
    this.spill = new THREE.Mesh(sg, new THREE.ShaderMaterial({
      vertexShader: VS_UV, fragmentShader: SPILL_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3,
      uniforms: { uCol: { value: new THREE.Color(colHex) }, uT: { value: 0 }, uK: { value: 0 } },
    }));
    this.spill.position.copy(centre).setY(0.05); this.spill.rotation.y = Math.atan2(-inward.x, -inward.z); this.spill.renderOrder = 4; this.root.add(this.spill);
    parent.add(this.root);
  }
  update(dt: number, k = 1) {
    this.t += dt;
    const on = k > 0.001;
    for (const m of [this.curtain, this.ripple, this.spill]) {
      const u = (m.material as THREE.ShaderMaterial).uniforms;
      u.uT.value = this.t; u.uK.value = k; m.visible = on;
    }
  }
  dispose() {
    for (const m of [this.curtain, this.ripple, this.spill]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    this.root.parent?.remove(this.root);
  }
}

/** 室内非出口双扇竖木板门单扇体素件（深色木竖板 + 门框 + 两道横带 + 铁合页 + 一只铁门环；合页在 x = 0，面向屋里 +z） */
function* indoorDoorLeafSteps(halfVox: number, side: 'left' | 'right', height = 35) {
  const vw = new VoxWorld(CELL);
  const wood = 0x5c422c, woodD = 0x453120, post = 0x332317, iron = 0x3b3d42, ironL = 0x5c6068;
  const x0 = side === 'left' ? -1 : -halfVox;
  const x1 = side === 'left' ? halfVox - 1 : 0;
  const y0 = 1, y1 = height;
  // 竖木板主面（厚 2 格 z = -1..0）
  vw.box(x0, y0, -1, x1, y1, 0, wood);
  // 竖木板拼缝（每 5 格一道深缝）
  for (let x = x0 + 4; x < x1; x += 5) {
    vw.box(x, y0, -1, x, y1, 0, woodD);
  }
  // 四周深色门框边条
  vw.box(x0, y0, -1, x1, y0 + 1, 0, post);
  vw.box(x0, y1 - 1, -1, x1, y1, 0, post);
  vw.box(x0, y0, -1, x0, y1, 0, post);
  vw.box(x1, y0, -1, x1, y1, 0, post);
  // 两道横木带（凸出 1 格至 z = 1，横平竖直）
  for (const by of [8, 25]) {
    vw.box(x0, by, -1, x1, by + 2, 1, post);
    vw.box(x0 + 1, by + 1, 1, x1 - 1, by + 1, 1, woodD);
  }
  // 靠合页侧两处铁合页
  const hx0 = side === 'left' ? 0 : -3;
  const hx1 = side === 'left' ? 2 : -1;
  for (const by of [8, 25]) {
    vw.box(hx0, by, -1, hx1, by + 2, 1, iron);
    vw.box(hx0, by + 1, 1, hx1, by + 1, 1, ironL);
  }
  // 靠门缝侧一只铁门环（外框 + 铁座，屋里一面立体凸出）
  const rx = side === 'left' ? halfVox - 4 : -halfVox + 3;
  vw.box(rx - 1, 18, 1, rx + 1, 19, 1, ironL); // 门环铁座
  vw.box(rx - 1, 15, 1, rx + 1, 15, 1, iron);  // 环底
  vw.box(rx - 1, 16, 1, rx - 1, 17, 1, iron);  // 环左
  vw.box(rx + 1, 16, 1, rx + 1, 17, 1, iron);  // 环右
  if (height > 35) {
    // 残村大门的压梁、包铁和铆钉在微光下投出横向短影。
    vw.box(x0, height - 11, -1, x1, height - 8, 1, post);
    for (const y of [9, 26, height - 10]) for (let x = x0 + 3; x < x1 - 1; x += 8)
      vw.box(x, y, 2, x + 1, y + 1, 2, 0x988163);
  }
  const g = new THREE.Group();
  for (const m of yield* vw.buildSteps({ rim: 0.25, edge: 0.16, ground: false })) {
    if (m.name === 'shadowTile') { m.geometry.dispose(); continue; }
    g.add(m);
  }
  return g;
}

interface Item { g: Gate; pivot: THREE.Group; fallT: number; fallDir?: number; curtain: THREE.Mesh; ripple: THREE.Mesh; spill: THREE.Mesh; inward: THREE.Vector3; centre: THREE.Vector3 }
interface ClosedDoor {
  g: Gate;
  side: string;
  root: THREE.Group;
  leftPivot: THREE.Group;
  rightPivot: THREE.Group;
  state: IndoorDoorState;
  centre: THREE.Vector3;
  inward: THREE.Vector3;
}
/** 伏兵过整座门。清场才在门槛两侧各铺一段光，门正中留空，直走不会误选。 */
export function villageLanes(g: Gate): ExitInfo[] {
  return (['left', 'right'] as const).map((id, i) => {
    const s = i ? 1 : -1, x = g.x + s * g.w / 4;
    const half = g.w / 4 - .28;
    return { id, lane: { x0: x - half, x1: x + half, z0: g.z - 5, z1: g.z },
      dir: [0, -1], walk: [[x, g.z + 1.6], [x, g.z - .8], [x, g.z - 3.4]],
      sign: { x: g.x + s * (g.w / 2 + .95), z: g.z + 1.45, yaw: 0 } };
  });
}

export class Gates {
  private villageLeaves: THREE.Group[] = [];
  private startedOnGlow: THREE.Vector3 | null = null;
  private villageLights: Array<{ ex: ExitInfo; glow: GateGlow }> = [];
  /** 由过场绝对时间驱动，跳过或读档直接落在贴墙的终态。 */
  swingVillageGate(t: number) {
    this.villageLeaves.forEach((leaf, i) => {
      const u = THREE.MathUtils.clamp((t - i * .035) / 1.22, 0, 1);
      // 撞开、卸力、铰链轻回。半秒时两扇都已让出跑道。
      const ang = (1 - (1 - u) ** 2) * Math.PI + .055 * Math.sin(u * Math.PI * 3) * u;
      leaf.rotation.y = (i ? 1 : -1) * ang;
    });
  }
  root = new THREE.Group(); items: Item[] = []; closedDoors: ClosedDoor[] = []; private t = 0; private opened = false; private openT = 0;
  constructor(parent: THREE.Object3D, plan?: ArenaPlan) {
    parent.add(this.root);
    if (plan) finishBuild(this.buildSteps(plan));
  }
  *buildSteps(plan: ArenaPlan) {
    const midOff = plan.wall.gap + plan.wall.thick / 2;
    const sideOf = (g: Gate) => (g.out[1] < 0 ? 'back' : g.out[0] < 0 ? 'left' : g.out[0] > 0 ? 'right' : '');
    for (const g of plan.gates) {
      if (plan.villageGate && g.open) {
        const half = Math.round(g.w / CELL / 2);
        const height = Math.round((plan.wallH ?? wallHOf(plan.style)) / CELL) + 4;
        for (const side of ['left', 'right'] as const) {
          const pivot = new THREE.Group();
          pivot.position.set(g.x + (side === 'left' ? -1 : 1) * half * CELL, 0, g.z + .035);
          pivot.add(yield* indoorDoorLeafSteps(half, side, height));
          this.root.add(pivot);
          this.villageLeaves.push(pivot);
        }
        for (const ex of villageLanes(g)) {
          const glow = new GateGlow(this.root, V3(ex.walk[0][0], 0, g.z), ex.lane.x1 - ex.lane.x0,
            V3(0, 0, 1), { radius: 1.4, spillLen: 2.65, height: 1.9,
              color: ex.id === 'left' ? 0xffad76 : 0xffdf93 });
          glow.update(0, 0);
          this.villageLights.push({ ex, glow });
        }
        continue;
      }
      if (!g.open) {
        // B2: 室内图不通往下一间的门洞改用向屋里对开的两扇竖木板门（平时关、有人进撞开、进完自动合上、清场不亮金幕）
        if (!plan.shape?.fixed?.indoor) continue;
        const inward = V3(-g.out[0], 0, -g.out[1]);
        const centre = V3(g.x, 0, g.z);
        const halfVox = Math.max(8, Math.round(g.w / CELL / 2));
        const halfW = halfVox * CELL;
        const doorRoot = new THREE.Group();
        doorRoot.position.copy(centre);
        // 本地 +Z 指向屋里 inward，本地 X 沿门洞宽度方向
        doorRoot.rotation.y = Math.atan2(inward.x, inward.z);
        const leftPivot = new THREE.Group();
        leftPivot.position.set(-halfW, 0, -CELL);
        leftPivot.add(yield* indoorDoorLeafSteps(halfVox, 'left'));
        const rightPivot = new THREE.Group();
        rightPivot.position.set(halfW, 0, -CELL);
        rightPivot.add(yield* indoorDoorLeafSteps(halfVox, 'right'));
        doorRoot.add(leftPivot, rightPivot);
        this.root.add(doorRoot);
        this.closedDoors.push({
          g,
          side: sideOf(g),
          root: doorRoot,
          leftPivot,
          rightPivot,
          state: createIndoorDoorState(),
          centre,
          inward,
        });
        continue;
      }
      // the gate's centre on the wall's centre line; inward = toward the room
      const inward = V3(-g.out[0], 0, -g.out[1]), centre = V3(g.x + g.out[0] * midOff, 0, g.z + g.out[1] * midOff);
      const yaw = g.along === 'x' ? 0 : Math.PI / 2;
      // the barricade hangs off a pivot at its outer foot, so it can fall outward
      const pivot = new THREE.Group(), bar = yield* barricadeSteps(g.w); pivot.position.copy(centre).addScaledVector(V3(g.out[0], 0, g.out[1]), 0.12); pivot.rotation.order = "YXZ"; pivot.rotation.y = yaw;
      // in the pivot's frame the logs run along x and 'out of the room' is ±z
      const lo = g.along === 'x' ? g.out[1] : g.out[0]; bar.position.z = -lo * 0.12;
      pivot.add(bar); this.root.add(pivot);
      const curtain = new THREE.Mesh(new THREE.PlaneGeometry(g.w, 2.3), new THREE.ShaderMaterial({ vertexShader: VS_UV, fragmentShader: CURTAIN_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { uCol: { value: new THREE.Color(GOLD) }, uT: { value: 0 }, uK: { value: 0 } } }));
      curtain.position.copy(centre).setY(1.15); curtain.rotation.y = yaw; curtain.renderOrder = 6; this.root.add(curtain);
      const R = 4.6, rg = new THREE.CircleGeometry(R, 36, 0, Math.PI); rg.rotateX(-Math.PI / 2);
      const ripple = new THREE.Mesh(rg, new THREE.ShaderMaterial({ vertexShader: VS_P, fragmentShader: RIPPLE_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2,
        uniforms: { uCol: { value: new THREE.Color(GOLD) }, uT: { value: 0 }, uK: { value: 0 }, uR: { value: R } } }));
      // the half disc opens toward the room: CircleGeometry's half (0..π) lies on −z after the rotation; turn it to face inward
      ripple.position.copy(centre).setY(0.045); ripple.rotation.y = Math.atan2(inward.x, inward.z) + Math.PI; ripple.renderOrder = 3; this.root.add(ripple);
      // the spill: a trapezoid on the floor, the gate's width at the wall, wider and fading 3.6 m into the room
      const sg = new THREE.PlaneGeometry(1, 1, 1, 1); sg.rotateX(-Math.PI / 2); sg.translate(0, 0, -0.5);   // v: 0 at the gate (z = 0), 1 at z = −1
      const pa = sg.attributes.position as THREE.BufferAttribute; for (let i = 0; i < pa.count; i++) { const far = pa.getZ(i) < -0.5; pa.setX(i, pa.getX(i) * (far ? g.w * 1.7 : g.w)); pa.setZ(i, pa.getZ(i) * 3.6); }
      const spill = new THREE.Mesh(sg, new THREE.ShaderMaterial({ vertexShader: VS_UV, fragmentShader: SPILL_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3,
        uniforms: { uCol: { value: new THREE.Color(GOLD) }, uT: { value: 0 }, uK: { value: 0 } } }));
      spill.position.copy(centre).setY(0.05); spill.rotation.y = Math.atan2(-inward.x, -inward.z); spill.renderOrder = 4; this.root.add(spill);
      this.items.push({ g, pivot, fallT: -1, curtain, ripple, spill, inward, centre });
    }
  }
  /** the room is clear: standing barricades fall outward, the light and the ripples come up (skip barricades already knocked inward) */
  open(at?: THREE.Vector3) {
    if (this.opened) return; this.opened = true; this.openT = 0;
    this.swingVillageGate(2);
    // 最后一击可能落在路牌脚下。光从脚下升起不等于玩家已选了路。
    if (at && this.villageLights.some(({ ex }) => this.insideLane(at, ex))) this.startedOnGlow = at.clone();
    this.items.forEach((it, i) => { if (it.fallT < 0) it.fallT = -0.12 * i; });
  }
  /** First rushing enemy knocks a standing exit barricade inward into the room (dust + softer wood thud); open() skips it later. */
  knockIn(id: string) {
    const sideOf = (g: Gate) => (g.out[1] < 0 ? 'back' : g.out[0] < 0 ? 'left' : g.out[0] > 0 ? 'right' : '');
    const it = this.items.find(q => q.g.id === id) ?? this.items.find(q => sideOf(q.g) === id);
    if (it) {
      if (it.fallT > -1) return;
      it.fallDir = -1;
      it.fallT = 0;
      cue('impact', 0.32);
      return;
    }
    const cd = this.closedDoors.find(q => q.g.id === id) ?? this.closedDoors.find(q => q.side === id);
    if (!cd) return;
    if (triggerIndoorDoorOpen(cd.state)) {
      cue('impact', 0.42);
      shake(0.03);
      for (let s = -1; s <= 1; s++) {
        fxSmoke(
          cd.centre.clone().addScaledVector(cd.inward, 0.35).add(V3(cd.g.along === 'x' ? s * cd.g.w * 0.28 : 0, 0.22, cd.g.along === 'z' ? s * cd.g.w * 0.28 : 0)),
          0x9a8a72,
          3,
          { r: 0.38, spd: 1.35, up: 0.38, s: 0.36, life: 0.65 },
        );
      }
    }
  }
  update(dt: number, hasPendingEntrant?: (g: Gate) => boolean) {
    this.t += dt; if (this.opened) this.openT += dt;
    for (const { glow } of this.villageLights) glow.update(dt, THREE.MathUtils.smoothstep(this.openT, .1, .65));
    for (const cd of this.closedDoors) {
      const pending = hasPendingEntrant ? hasPendingEntrant(cd.g) : false;
      const res = stepIndoorDoor(cd.state, dt, pending);
      const ang = indoorDoorAngleRad(cd.state);
      cd.leftPivot.rotation.y = -ang;
      cd.rightPivot.rotation.y = ang;
      if (res.justClosed) {
        cue('hollow', 0.52);
      }
    }
    for (const it of this.items) {
      if (it.fallT > -1 || this.opened) {
        if (it.fallT < 0 && this.opened) { it.fallT += dt; if (it.fallT >= 0) cue('impact', 0.5); }
        else if (it.fallT >= 0 && it.fallT < 1) {
          const p = it.fallT; it.fallT += dt;
          const dir = it.fallDir ?? 1;
          const dur = dir < 0 ? 0.34 : 0.5;
          const k = Math.min(1, it.fallT / dur), ang = (Math.PI / 2) * k * k - (k >= 1 ? Math.sin(Math.min(1, (it.fallT - dur) / 0.18) * Math.PI) * 0.05 : 0);
          // fall away from (dir=1) or into (dir=-1) the room about the gate's own span axis
          const lo = it.g.along === 'x' ? it.g.out[1] : it.g.out[0]; it.pivot.rotation.x = lo * dir * ang;
          if (p < dur && it.fallT >= dur) {
            const out = V3(it.g.out[0] * dir, 0, it.g.out[1] * dir); for (let s = -1; s <= 1; s++) fxSmoke(it.centre.clone().addScaledVector(out, 0.8).add(V3(it.g.along === 'x' ? s * it.g.w * 0.35 : 0, 0.2, it.g.along === 'z' ? s * it.g.w * 0.35 : 0)), 0x9a8a72, 3, { r: 0.4, spd: 1.4, up: 0.4, s: 0.4, life: 0.7 });
            shake(dir < 0 ? 0.04 : 0.08); cue('impact', dir < 0 ? 0.45 : 0.7);
          }
        }
      }
      const k = this.opened ? Math.min(1, Math.max(0, (this.openT - 0.45) / 0.8)) : 0;
      const cu = (it.curtain.material as THREE.ShaderMaterial).uniforms, ru = (it.ripple.material as THREE.ShaderMaterial).uniforms;
      const su = (it.spill.material as THREE.ShaderMaterial).uniforms; su.uT.value = this.t; su.uK.value = k;
      cu.uT.value = this.t; cu.uK.value = k; ru.uT.value = this.t; ru.uK.value = k;
      it.curtain.visible = it.ripple.visible = it.spill.visible = k > 0.001;
    }
  }
  private insideLane(p: THREE.Vector3, { lane }: ExitInfo) {
    return p.x >= lane.x0 && p.x <= lane.x1 && p.z >= lane.z0 && p.z <= lane.z1 + 2.55;
  }
  /** act-34 (用户：「应该踩到选路的特效上就开始转场了才对，现在非要走到底才行」): is p on this gate's gold — the light spilled on the
   *  floor from the opening (2.6 m into the room, widening) or the opening itself — once it has come up? */
  onGlow(p: THREE.Vector3, id: string) {
    if (!this.opened || this.openT < 0.7) return false;
    if (this.villageLights.length) {
      if (this.startedOnGlow) {
        if (Math.hypot(p.x - this.startedOnGlow.x, p.z - this.startedOnGlow.z) < .24) return false;
        this.startedOnGlow = null;
      }
      return this.villageLights.some(({ ex }) => ex.id === id && this.insideLane(p, ex));
    }
    const it = this.items.find(q => q.g.id === id); if (!it) return false;
    const rx = p.x - it.centre.x, rz = p.z - it.centre.z, din = rx * it.inward.x + rz * it.inward.z, lat = Math.abs(rx * it.inward.z - rz * it.inward.x);
    return din > -2 && din < 2.6 && lat < it.g.w / 2 + 0.3 + Math.max(0, din) * 0.3;
  }
  /** where the gate's way out starts (for the guiding wind) */
  targets() {
    if (this.villageLights.length) return this.villageLights.map(({ ex }) => V3(ex.walk[1][0], 0, ex.walk[1][1]));
    return this.items.map(it => it.centre.clone().addScaledVector(V3(it.g.out[0], 0, it.g.out[1]), 1.2));
  }
  dispose() {
    for (const { glow } of this.villageLights) glow.dispose();
    for (const leaf of this.villageLeaves) leaf.traverse(o => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.villageLeaves.length = this.villageLights.length = 0;
    for (const it of this.items) {
      for (const m of [it.curtain, it.ripple, it.spill]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
      it.pivot.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.geometry) m.geometry.dispose();
      });
    }
    for (const cd of this.closedDoors) {
      cd.root.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry?.dispose();
          const mat = m.material;
          if (Array.isArray(mat)) mat.forEach(x => x.dispose());
          else mat?.dispose();
        }
      });
    }
    this.root.parent?.remove(this.root); this.items = []; this.closedDoors = [];
  }
}
