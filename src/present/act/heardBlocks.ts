// 12-05 美术专项 A1 返工：开场「听到的世界」体积方块池 + 地面波浪顶起 + 飞块搭建筑 + 物件回声扫亮 + 伏兵心跳红环。
// 主池单一动态网格（1 次绘制、CPU 写顶点、无实例化依赖，WebGL1/手机全兼容），复用 voxToon 并在片元写 alpha=0.92，
// 由 heardWorld.ts 合成着色器放行，从而在黑屏虚空里完整保留真实 3D 光照、明暗面、体素倒角与像素描边，同时与主角/实景正确做深度遮挡。
import * as THREE from 'three';
import { voxToon } from '../look/voxkit';
import { effectLimit } from '../look/quality';
import { dirtyRange } from '../engine/uploads';
import {
  HEARD, HEARD_BEAT, HEARD_CELL, HEARD_N,
  heardAt, heardGridInfo, heardPing, heardSetHooks,
  type HeardRingStep, type HeardTint,
} from '../look/heardWorld';
import { audio } from '../../audio/audio';
import { cue } from '../../audio/cues';

const MAX_BLOCKS = 320;
const MAX_HB_BLOCKS = 72;
const GROUND_RISE_BEATS = 3;
const GRAV = 18.5;

const FACES: Array<{ n: [number, number, number]; shade: number; c: Array<[number, number, number]> }> = [
  { n: [1, 0, 0],  shade: 0.72, c: [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]] },
  { n: [-1, 0, 0], shade: 0.80, c: [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]] },
  { n: [0, 1, 0],  shade: 1.24, c: [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]] },
  { n: [0, -1, 0], shade: 0.38, c: [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]] },
  { n: [0, 0, 1],  shade: 0.48, c: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  { n: [0, 0, -1], shade: 0.44, c: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
];

// Cold snow-blue landing highlight (linear RGB; crisp cool accent, never pure white, never brighter than hero)
const FLASH_R = 0.25, FLASH_G = 0.44, FLASH_B = 0.76;
const SNOW_R = 0.17, SNOW_G = 0.27, SNOW_B = 0.42;
const WARM_R = 0.78, WARM_G = 0.34, WARM_B = 0.06;

interface GroundRise {
  x: number; z: number; half: number;
  r: number; g: number; b: number;
  delay: number; age: number; farBoost: number; isSweep: boolean;
}
interface GroundRipple {
  x: number; z: number; half: number;
  r: number; g: number; b: number;
  delay: number; age: number; peakH: number; tint: HeardTint;
}
interface FlyBlock {
  sx: number; sy: number; sz: number;
  tx: number; ty: number; tz: number;
  arcH: number; hx: number; hy: number; hz: number;
  r: number; g: number; b: number;
  delay: number; age: number; dur: number; hold: number;
  spinY: number; landed: boolean; farRim: number;
}
interface HopBlock {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  hx: number; hy: number; hz: number;
  r: number; g: number; b: number;
  age: number; life: number; bounced: boolean;
}
interface HeartPulse {
  x: number; z: number; age: number; dur: number;
}
interface StructCell { ix: number; iz: number; isCorner: boolean; maxCourse: number }
interface Structure {
  id: number;
  cx: number; cz: number;
  x0: number; z0: number; x1: number; z1: number;
  maxY: number; courses: number;
  sizeClass: 'small' | 'medium' | 'large';
  r: number; g: number; b: number;
  cells: StructCell[];
  builtStarted: boolean;
  builtAt: number;
  lastEchoT: number;
  echoScanY: number;
  echoScanSpeed: number;
}

const _v = new THREE.Vector3();
const _c = new THREE.Color();
let cachedMat: THREE.MeshToonMaterial | null = null;
let cachedHbMat: THREE.MeshBasicMaterial | null = null;

function poolMaterial(): THREE.MeshToonMaterial {
  if (cachedMat) return cachedMat;
  const base = voxToon({ rim: 0.26, self: 0.10, edge: 0.22 });
  const m = base.clone();
  m.transparent = false;
  m.depthWrite = true;
  m.depthTest = true;
  m.customProgramCacheKey = () => 'heardVoxPool';
  m.onBeforeCompile = (sh, r) => {
    base.onBeforeCompile(sh, r);
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <dithering_fragment>',
      '#include <dithering_fragment>\n  gl_FragColor.a = 0.92;'
    );
  };
  cachedMat = m;
  return m;
}

/** Always-on-top crimson voxel ring material for ambusher heartbeats behind unheard walls (visible only during ambush beat). */
function heartbeatMaterial(): THREE.MeshBasicMaterial {
  if (cachedHbMat) return cachedHbMat;
  const m = new THREE.MeshBasicMaterial({
    vertexColors: true, toneMapped: false, fog: false,
    transparent: false, depthFunc: THREE.AlwaysDepth, depthWrite: false,
  });
  m.customProgramCacheKey = () => 'heardHbPool';
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <dithering_fragment>',
      '#include <dithering_fragment>\n  gl_FragColor.a = 0.92;'
    );
  };
  cachedHbMat = m;
  return m;
}

/** Shift a linear scene vertex colour slightly cool and restrained for the heard world */
function heardTone(lr: number, lg: number, lb: number): [number, number, number] {
  const lum = lr * 0.2126 + lg * 0.7152 + lb * 0.0722;
  const r = Math.min(0.42, (lr * 0.62 + lum * 0.14) + 0.015);
  const g = Math.min(0.50, (lg * 0.68 + lum * 0.16) + 0.028);
  const b = Math.min(0.64, (lb * 0.85 + lum * 0.22) + 0.056);
  return [r, g, b];
}

function makeBoxGeo(maxCount: number, withVoxAttrs: boolean) {
  const g = new THREE.BufferGeometry();
  const P = new Float32Array(maxCount * 72);
  const N = new Float32Array(maxCount * 72);
  const C = new Float32Array(maxCount * 72);
  const I = new Uint16Array(maxCount * 36);
  for (let i = 0; i < maxCount; i++) {
    for (let f = 0; f < 6; f++) {
      const v = (i * 6 + f) * 4;
      I.set([v, v + 1, v + 2, v, v + 2, v + 3], (i * 6 + f) * 6);
    }
  }
  const dyn = (a: Float32Array, n: number) => {
    const at = new THREE.BufferAttribute(a, n);
    at.setUsage(THREE.DynamicDrawUsage);
    return at;
  };
  g.setAttribute('position', dyn(P, 3));
  g.setAttribute('normal', dyn(N, 3));
  g.setAttribute('color', dyn(C, 3));
  if (withVoxAttrs) {
    const U = new Float32Array(maxCount * 48);
    const E = new Float32Array(maxCount * 96).fill(1);
    const S = new Float32Array(maxCount * 48).fill(1);
    for (let i = 0; i < maxCount; i++) {
      for (let f = 0; f < 6; f++) {
        const v = (i * 6 + f) * 4;
        U.set([0, 0, 1, 0, 1, 1, 0, 1], v * 2);
      }
    }
    g.setAttribute('aVox', new THREE.BufferAttribute(U, 2));
    g.setAttribute('aOpen', new THREE.BufferAttribute(E, 4));
    g.setAttribute('aSize', new THREE.BufferAttribute(S, 2));
  }
  g.setIndex(new THREE.BufferAttribute(I, 1));
  g.setDrawRange(0, 0);
  return { g, P, N, C };
}

export class HeardBlocks {
  private mesh: THREE.Mesh;
  private P: Float32Array;
  private N: Float32Array;
  private C: Float32Array;

  private hbMesh: THREE.Mesh;
  private hbP: Float32Array;
  private hbN: Float32Array;
  private hbC: Float32Array;

  private rises: GroundRise[] = [];
  private ripples: GroundRipple[] = [];
  private flyers: FlyBlock[] = [];
  private hops: HopBlock[] = [];
  private heartPulses: HeartPulse[] = [];
  structures: Structure[] = [];

  private cellTopY = new Float32Array(HEARD_N * HEARD_N);
  private cellStagger = new Uint8Array(HEARD_N * HEARD_N);
  private cellTopCourse = new Uint8Array(HEARD_N * HEARD_N);
  private cellEchoScan = new Uint8Array(HEARD_N * HEARD_N);
  private cellGndCol = new Float32Array(HEARD_N * HEARD_N * 3);
  private cellPropCol = new Float32Array(HEARD_N * HEARD_N * 3);
  private x0 = 0;
  private z0 = 0;
  private now = 0;
  private lastTapAt = -1;
  private lastEchoSoundAt = -1;
  private disposed = false;

  constructor(private parent: THREE.Object3D, private heroPos: () => THREE.Vector3) {
    const info = heardGridInfo();
    this.x0 = info.x0;
    this.z0 = info.z0;
    this.cellTopCourse.fill(1);

    const main = makeBoxGeo(MAX_BLOCKS, true);
    this.P = main.P; this.N = main.N; this.C = main.C;
    const m = this.mesh = new THREE.Mesh(main.g, poolMaterial());
    m.name = 'heardBlockPool';
    m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.visible = false; m.userData.noBatch = true;
    parent.add(m);

    const hb = makeBoxGeo(MAX_HB_BLOCKS, false);
    this.hbP = hb.P; this.hbN = hb.N; this.hbC = hb.C;
    const hm = this.hbMesh = new THREE.Mesh(hb.g, heartbeatMaterial());
    hm.name = 'heardHeartbeatPool';
    hm.renderOrder = 9998;
    hm.frustumCulled = false; hm.castShadow = false; hm.receiveShadow = false; hm.visible = false; hm.userData.noBatch = true;
    parent.add(hm);

    this.scanScene(parent);
    heardSetHooks({
      stagger: this.cellStagger,
      topCourse: this.cellTopCourse,
      echoScan: this.cellEchoScan,
      groundRiseBeats: GROUND_RISE_BEATS,
      onGroundHear: (cx, cz, chunk, delayBeats, dist, isSweep) => this.onGroundHear(cx, cz, chunk, delayBeats, dist, isSweep),
      onRingStep: step => this.onRingStep(step),
    });
  }

  private get cap() { return effectLimit(MAX_BLOCKS); }

  /** Scan static stage geometry once (~2-3ms) to learn real ground/prop colours, heights, and standing structure footprints. */
  private scanScene(root: THREE.Object3D) {
    root.updateMatrixWorld(true);
    const N = HEARD_N, C = HEARD_CELL, x0 = this.x0, z0 = this.z0;
    const gSum = new Float32Array(N * N * 3), gCnt = new Uint16Array(N * N);
    const pSum = new Float32Array(N * N * 3), pCnt = new Uint16Array(N * N);
    const topY = this.cellTopY;

    root.traverse(obj => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.visible) return;
      if (mesh === this.mesh || mesh === this.hbMesh || mesh.name === 'shadowTile' || mesh.userData.earth) return;
      const mat = mesh.material as THREE.Material & { color?: THREE.Color; transparent?: boolean; depthWrite?: boolean; isMeshBasicMaterial?: boolean };
      if (!mat || mat.depthWrite === false || mat.transparent) return;
      if (mat.isMeshBasicMaterial && !mesh.userData.stageTerrain) return;
      const geo = mesh.geometry;
      const pos = geo?.attributes?.position;
      if (!pos || pos.count < 3) return;
      const colAttr = geo.attributes.color;
      const matCol = mat.color ?? _c.setHex(0x6b7c8e);
      const mw = mesh.matrixWorld;
      const stride = pos.count > 12000 ? 3 : pos.count > 4000 ? 2 : 1;
      for (let i = 0; i < pos.count; i += stride) {
        _v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(mw);
        if (_v.y < -0.35 || _v.y > 10.5) continue;
        const ix = Math.floor((_v.x - x0) / C);
        const iz = Math.floor((_v.z - z0) / C);
        if (ix < 0 || iz < 0 || ix >= N || iz >= N) continue;
        const idx = iz * N + ix;
        if (_v.y > topY[idx]) topY[idx] = _v.y;
        const vr = colAttr ? colAttr.getX(i) : matCol.r;
        const vg = colAttr ? colAttr.getY(i) : matCol.g;
        const vb = colAttr ? colAttr.getZ(i) : matCol.b;
        const j = idx * 3;
        if (_v.y <= 0.36) {
          gSum[j] += vr; gSum[j + 1] += vg; gSum[j + 2] += vb; gCnt[idx]++;
        } else {
          pSum[j] += vr; pSum[j + 1] += vg; pSum[j + 2] += vb; pCnt[idx]++;
        }
      }
    });

    for (let idx = 0, j = 0; idx < N * N; idx++, j += 3) {
      if (gCnt[idx] > 0) {
        const inv = 1 / gCnt[idx];
        const [r, g, b] = heardTone(gSum[j] * inv, gSum[j + 1] * inv, gSum[j + 2] * inv);
        this.cellGndCol[j] = r; this.cellGndCol[j + 1] = g; this.cellGndCol[j + 2] = b;
      } else {
        const wx = x0 + ((idx % N) + 0.5) * C;
        const road = Math.abs(wx) < 1.35;
        this.cellGndCol[j] = road ? 0.085 : 0.135;
        this.cellGndCol[j + 1] = road ? 0.115 : 0.185;
        this.cellGndCol[j + 2] = road ? 0.175 : 0.275;
      }
      if (pCnt[idx] > 0) {
        const inv = 1 / pCnt[idx];
        const [r, g, b] = heardTone(pSum[j] * inv, pSum[j + 1] * inv, pSum[j + 2] * inv);
        this.cellPropCol[j] = r; this.cellPropCol[j + 1] = g; this.cellPropCol[j + 2] = b;
      } else {
        this.cellPropCol[j] = 0.13; this.cellPropCol[j + 1] = 0.18; this.cellPropCol[j + 2] = 0.28;
      }
      if (topY[idx] >= 0.55) {
        this.cellTopCourse[idx] = Math.min(20, Math.max(2, Math.ceil(topY[idx] / C)));
      }
    }

    const visited = new Uint8Array(N * N);
    const MAX_SPAN = 10;
    let nextId = 1;
    for (let iz0 = 0; iz0 < N; iz0++) {
      for (let ix0 = 0; ix0 < N; ix0++) {
        const start = iz0 * N + ix0;
        if (visited[start] || topY[start] < 0.55) continue;
        const queue: number[] = [start];
        visited[start] = 1;
        const raw: Array<{ ix: number; iz: number; idx: number }> = [];
        let minX = ix0, maxX = ix0, minZ = iz0, maxZ = iz0;
        while (queue.length) {
          const cur = queue.shift()!;
          const cx = cur % N, cz = (cur - cx) / N;
          raw.push({ ix: cx, iz: cz, idx: cur });
          if (raw.length >= 96) break;
          const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
          for (const [dx, dz] of dirs) {
            const nx = cx + dx, nz = cz + dz;
            if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
            if (Math.max(maxX, nx) - Math.min(minX, nx) >= MAX_SPAN || Math.max(maxZ, nz) - Math.min(minZ, nz) >= MAX_SPAN) continue;
            const ni = nz * N + nx;
            if (visited[ni] || topY[ni] < 0.55) continue;
            visited[ni] = 1;
            if (nx < minX) minX = nx; if (nx > maxX) maxX = nx;
            if (nz < minZ) minZ = nz; if (nz > maxZ) maxZ = nz;
            queue.push(ni);
          }
        }
        if (raw.length === 0) continue;
        const set = new Set(raw.map(c => c.idx));
        let sumX = 0, sumZ = 0, maxY = 0, rS = 0, gS = 0, bS = 0;
        const cells: StructCell[] = [];
        for (const c of raw) {
          const idx = c.idx;
          sumX += x0 + (c.ix + 0.5) * C;
          sumZ += z0 + (c.iz + 0.5) * C;
          if (topY[idx] > maxY) maxY = topY[idx];
          rS += this.cellPropCol[idx * 3];
          gS += this.cellPropCol[idx * 3 + 1];
          bS += this.cellPropCol[idx * 3 + 2];
          let nb = 0;
          if (set.has(idx - 1)) nb++;
          if (set.has(idx + 1)) nb++;
          if (set.has(idx - N)) nb++;
          if (set.has(idx + N)) nb++;
          const isCorner = nb <= 2;
          this.cellStagger[idx] = isCorner ? 0 : nb === 3 ? 1 : 2;
          cells.push({ ix: c.ix, iz: c.iz, isCorner, maxCourse: this.cellTopCourse[idx] });
        }
        const nC = raw.length;
        const courses = Math.min(20, Math.max(2, Math.ceil(maxY / C)));
        const sizeClass: Structure['sizeClass'] =
          maxY >= 2.85 || nC >= 16 ? 'large' : maxY >= 1.35 || nC >= 5 ? 'medium' : 'small';
        this.structures.push({
          id: nextId++,
          cx: sumX / nC, cz: sumZ / nC,
          x0: x0 + minX * C, z0: z0 + minZ * C,
          x1: x0 + (maxX + 1) * C, z1: z0 + (maxZ + 1) * C,
          maxY, courses, sizeClass,
          r: rS / nC, g: gS / nC, b: bS / nC,
          cells,
          builtStarted: false,
          builtAt: -1,
          lastEchoT: -10,
          echoScanY: -1,
          echoScanSpeed: sizeClass === 'large' ? 6.4 : sizeClass === 'medium' ? 8.0 : 9.4,
        });
      }
    }
  }

  private sampleGroundCol(wx: number, wz: number): [number, number, number] {
    const ix = Math.max(0, Math.min(HEARD_N - 1, Math.floor((wx - this.x0) / HEARD_CELL)));
    const iz = Math.max(0, Math.min(HEARD_N - 1, Math.floor((wz - this.z0) / HEARD_CELL)));
    const j = (iz * HEARD_N + ix) * 3;
    return [this.cellGndCol[j], this.cellGndCol[j + 1], this.cellGndCol[j + 2]];
  }

  private isStandingCell(wx: number, wz: number): boolean {
    const ix = Math.floor((wx - this.x0) / HEARD_CELL);
    const iz = Math.floor((wz - this.z0) / HEARD_CELL);
    if (ix < 0 || iz < 0 || ix >= HEARD_N || iz >= HEARD_N) return false;
    return this.cellTopY[iz * HEARD_N + ix] >= 0.55;
  }

  /** Keep dynamic 3D block budget focused inside the forward camera view cone so off-screen chunks never steal blocks. */
  private inViewCone(wx: number, wz: number, hp: THREE.Vector3, isSweep: boolean): boolean {
    if (wz > hp.z + (isSweep ? 6.5 : 3.6)) return false;
    const xLim = isSweep ? 22.0 : 14.5;
    if (Math.abs(wx - hp.x) > xLim) return false;
    const dist = Math.hypot(wx - hp.x, wz - hp.z);
    return dist <= (isSweep ? 44 : 21);
  }

  /** Called by heardWorld.ts once per newly heard ground chunk: spawns a thick 3D voxel prism that thrusts up on beat. */
  private onGroundHear(cx: number, cz: number, chunk: number, delayBeats: number, _dist: number, isSweep: boolean) {
    const hp = this.heroPos();
    if (!this.inViewCone(cx, cz, hp, isSweep)) return;
    const distCam = Math.hypot(cx - hp.x, cz - hp.z);
    const inYard = Math.abs(cx) < 11.5 && cz > -13.5 && cz < 12.5;
    const maxRises = Math.round(this.cap * (isSweep ? 0.26 : 0.40));
    if (this.rises.length >= maxRises) {
      if (isSweep && !inYard) return;
      // Never evict an active courtyard ground block during sweep (avoids dark floor gaps)
      const evictIdx = this.rises.findIndex(r => !(Math.abs(r.x) < 11.5 && r.z > -13.5));
      if (evictIdx >= 0) this.rises.splice(evictIdx, 1);
      else if (!inYard) return;
      else this.rises.shift();
    }
    const [r, g, b] = this.sampleGroundCol(cx, cz);
    const farBoost = Math.max(0, Math.min(1, (distCam - 4.4) / 10.0)) * 0.26;
    const half = chunk * HEARD_CELL * 0.48;
    this.rises.push({
      x: cx, z: cz, half, r, g, b,
      delay: delayBeats * HEARD_BEAT,
      age: 0,
      farBoost,
      isSweep,
    });
  }

  /** Footstep splash: a crisp square ring of tiny snow voxel blocks bursts around Liu Bai's boots. */
  footstepSplash(x: number, z: number) {
    const n = Math.max(5, Math.round(9 * (this.cap / MAX_BLOCKS)));
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [0.5, -1]];
    for (let i = 0; i < n; i++) {
      const d = dirs[i % dirs.length];
      const len = Math.hypot(d[0], d[1]) || 1;
      const spd = 1.15 + (i % 3) * 0.42;
      const sz = 0.05 + (i % 2) * 0.022;
      this.pushHop({
        x: x + (d[0] / len) * 0.28, y: 0.08, z: z + (d[1] / len) * 0.28,
        vx: (d[0] / len) * spd, vy: 2.3 + (i % 3) * 0.52, vz: (d[1] / len) * spd,
        hx: sz, hy: sz, hz: sz,
        r: SNOW_R * 1.35, g: SNOW_G * 1.38, b: SNOW_B * 1.32,
        age: 0, life: 0.36 + (i % 3) * 0.06, bounced: false,
      });
    }
  }

  /** Crimson heartbeat burst under an ambusher figure (rendered always-on-top so unheard dark walls never hide it). */
  heartbeatRing(x: number, z: number) {
    if (this.heartPulses.length >= 12) this.heartPulses.shift();
    this.heartPulses.push({ x, z, age: 0, dur: 0.62 });
  }

  /** Clear ambusher heartbeat pulses when the completion wall begins covering them. */
  clearHeartbeats() {
    this.heartPulses.length = 0;
    this.hbMesh.visible = false;
    this.hbMesh.geometry.setDrawRange(0, 0);
  }

  /** Warm brazier ember pulse once the brazier's block has been heard (small warm ring + hopping ember cubes). */
  brazierPulse(x: number, z: number) {
    heardPing(x, z, { max: 2.3, speed: 5.0, line: 0.80, late: 0, mute: true, isEcho: true, tint: 'warm', trails: 1, chunk: 2 });
    const offs = [[0.55, 0], [-0.55, 0], [0, 0.55], [0, -0.55]];
    for (let i = 0; i < offs.length; i++) {
      const [ox, oz] = offs[i];
      this.pushHop({
        x: x + ox, y: 0.14, z: z + oz,
        vx: ox * 0.95, vy: 2.1 + (i % 2) * 0.55, vz: oz * 0.95,
        hx: 0.058, hy: 0.058, hz: 0.058,
        r: WARM_R, g: WARM_G, b: WARM_B,
        age: 0, life: 0.38, bounced: false,
      });
    }
  }

  /** Called once per discrete ring step from heardWorld.ts: lifts ground ripple blocks, hops snow crest cubes, triggers structure assembly & echoes. */
  private onRingStep(st: HeardRingStep) {
    const hp = this.heroPos();
    const side = st.chunk * HEARD_CELL;
    const isSweep = st.bold;

    // 1. Physical 3D floor ripple + wavefront snow cubes along the advancing square perimeter
    if (st.ripple && st.rs >= side * 0.75 && st.rs < st.max && st.tint !== 'red') {
      const stride = st.rs > 9.5 ? side * 2 : side;
      const fade = Math.max(0.42, 1 - st.u * 0.55);
      const peakH = (isSweep ? 0.28 : st.isEcho ? 0.16 : 0.24) * fade;
      const pts: Array<[number, number]> = [];
      const xMin = st.pcx - st.rs + side * 0.5, xMax = st.pcx + st.rs - side * 0.5;
      const zMin = st.pcz - st.rn + side * 0.5, zMax = st.pcz + st.rs - side * 0.5;
      for (let x = xMin; x <= xMax + 0.01; x += stride) {
        if (Math.abs(x - st.pcx) > st.wx) continue;
        pts.push([x, zMin], [x, zMax]);
      }
      for (let z = zMin + stride; z <= zMax - stride + 0.01; z += stride) {
        if (st.rs <= st.wx) pts.push([xMin, z], [xMax, z]);
      }
      const maxRip = Math.round(this.cap * (isSweep ? 0.18 : 0.32));
      let hopBudget = isSweep ? 5 : st.isEcho ? 2 : 5;
      for (let i = 0; i < pts.length; i++) {
        const [px, pz] = pts[i];
        if (Math.hypot(px - hp.x, pz - hp.z) < 0.72) continue;
        if (!this.inViewCone(px, pz, hp, isSweep)) continue;
        if (heardAt(px, pz) && !this.isStandingCell(px, pz)) {
          if (this.ripples.length < maxRip) {
            const [gr, gg, gb] = st.tint === 'warm' ? [WARM_R, WARM_G, WARM_B] : this.sampleGroundCol(px, pz);
            this.pushRipple({
              x: px, z: pz, half: side * 0.45,
              r: gr, g: gg, b: gb,
              delay: 0, age: 0, peakH, tint: st.tint,
            });
          }
          if (hopBudget > 0 && ((i * 7 + Math.round(st.rs * 5)) % Math.max(1, Math.floor(pts.length / hopBudget))) === 0) {
            hopBudget--;
            const dx = px - st.pcx, dz = pz - st.pcz, dl = Math.hypot(dx, dz) || 1;
            const sz = 0.06 + (i % 2) * 0.025;
            const hr = st.tint === 'warm' ? WARM_R : FLASH_R * 0.92;
            const hg = st.tint === 'warm' ? WARM_G : FLASH_G * 0.92;
            const hb = st.tint === 'warm' ? WARM_B : FLASH_B * 0.92;
            this.pushHop({
              x: px, y: 0.16, z: pz,
              vx: (dx / dl) * 0.95, vy: 2.55 + (i % 3) * 0.58, vz: (dz / dl) * 0.95,
              hx: sz, hy: sz, hz: sz,
              r: hr, g: hg, b: hb,
              age: 0, life: 0.36 + (i % 2) * 0.08, bounced: false,
            });
          }
        }
      }
    }

    // 2. Structure detection: launch flying assembly blocks (first arrival) OR trigger echo crawl + bounce-back ring!
    if (st.isEcho || st.mute) return;
    const prevR = Math.max(0, st.prevRs);
    for (const s of this.structures) {
      const dx = Math.abs(s.cx - st.pcx);
      if (dx > st.wx + 1.0) continue;
      const dz = s.cz - st.pcz;
      const lim = dz < 0 ? st.rn : st.rs;
      const prevLim = dz < 0 ? Math.min(prevR, st.rn) : prevR;
      const distSq = Math.max(dx, Math.abs(dz));
      const inNow = dx <= st.rs + 0.65 && Math.abs(dz) <= lim + 0.65;
      if (!inNow) continue;

      if (!s.builtStarted) {
        s.builtStarted = true;
        s.builtAt = this.now;
        this.scheduleStructureBuild(s, st.pcx, st.pcz, isSweep);
      } else if (!isSweep && distSq >= prevLim - 0.55 && this.now - s.builtAt > 0.38 && this.now - s.lastEchoT > 1.0) {
        if (this.inViewCone(s.cx, s.cz, hp, false)) {
          this.triggerEcho(s, hp);
        }
      }
    }
  }

  /** Launch flying 3D voxel cubes from the ground wave & surrounding dark void to assemble a standing structure course-by-course. */
  private scheduleStructureBuild(s: Structure, waveX: number, waveZ: number, isSweep: boolean) {
    const hp = this.heroPos();
    if (!this.inViewCone(s.cx, s.cz, hp, isSweep)) return;
    const distHero = Math.hypot(s.cx - hp.x, s.cz - hp.z);

    const riseRate = Math.max(4, HEARD.rise);
    const maxFly = Math.round(this.cap * (isSweep ? 0.64 : 0.50));
    const corners = s.cells.filter(c => c.isCorner);
    const mids = s.cells.filter(c => !c.isCorner);
    const ordered = [...corners, ...mids];
    if (!ordered.length) return;

    const isOuterHouse = isSweep && s.cz < -11.5;
    const coursesToBuild = Math.min(s.courses, isSweep ? 10 : 12);
    const perCourse = isSweep
      ? (isOuterHouse ? (distHero < 26 ? 3 : 2) : 2)
      : (s.sizeClass === 'large' ? 3 : s.sizeClass === 'medium' ? 3 : 2);

    const riseDelayBase = GROUND_RISE_BEATS * HEARD_BEAT;
    let seed = s.id * 37 + 11;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return (seed & 0xffff) / 65536; };

    // Phase A: 2-4 blocks spring directly up out of the ground wave around the base
    const waveDirX = s.cx - waveX, waveDirZ = s.cz - waveZ;
    const waveLen = Math.hypot(waveDirX, waveDirZ) || 1;
    const baseLaunchCount = isSweep ? 2 : (s.sizeClass === 'small' ? 2 : 4);
    for (let k = 0; k < baseLaunchCount; k++) {
      const cell = ordered[k % ordered.length];
      const tx = this.x0 + (cell.ix + 0.5) * HEARD_CELL;
      const tz = this.z0 + (cell.iz + 0.5) * HEARD_CELL;
      const ang = (k / baseLaunchCount) * Math.PI * 2 + rnd() * 0.5;
      const rad = 1.2 + rnd() * 1.1;
      const sx = tx + Math.cos(ang) * rad - (waveDirX / waveLen) * 0.55;
      const sz = tz + Math.sin(ang) * rad - (waveDirZ / waveLen) * 0.55;
      const szB = (isOuterHouse ? 0.16 : 0.13) + rnd() * 0.06;
      const dur = 0.21 + rnd() * 0.07;
      this.pushFlyer({
        sx, sy: 0.16, sz,
        tx, ty: 0.22 + (k % 2) * HEARD_CELL, tz,
        arcH: 1.05 + rnd() * 0.65,
        hx: szB * (k % 2 === 0 ? 1.25 : 1.0), hy: szB * 0.92, hz: szB,
        r: s.r, g: s.g, b: s.b,
        delay: k * 0.032,
        age: 0, dur, hold: HEARD_BEAT * 1.2,
        spinY: (rnd() - 0.5) * 6.0, landed: false, farRim: isOuterHouse ? 0.28 : 0.14,
      }, maxFly);
    }

    // Phase B: Course-by-course flying voxel blocks from the surrounding dark void, synchronized with course reveal
    for (let c = 1; c <= coursesToBuild; c++) {
      const cands = ordered.filter(cell => cell.maxCourse >= c);
      if (!cands.length) break;
      const count = Math.min(perCourse, cands.length);
      for (let k = 0; k < count; k++) {
        const cell = cands[(c * 3 + k * 2) % cands.length];
        const tx = this.x0 + (cell.ix + 0.5) * HEARD_CELL;
        const tz = this.z0 + (cell.iz + 0.5) * HEARD_CELL;
        const ty = (c - 0.5) * HEARD_CELL;
        const stag = cell.isCorner ? 0 : HEARD_BEAT;
        const revealT = riseDelayBase + stag + (c - 1) / riseRate;
        const flyDur = isOuterHouse ? (0.30 + rnd() * 0.12) : isSweep ? (0.22 + rnd() * 0.09) : (0.24 + rnd() * 0.09);
        const delay = Math.max(0.015, revealT - flyDur);

        const ang = (c * 2.1 + k * 2.3 + rnd() * 0.7);
        const dist = (isOuterHouse ? 3.8 : isSweep ? 2.5 : 1.9) + rnd() * 2.2;
        const sx = tx + Math.cos(ang) * dist;
        const sz = tz + Math.sin(ang) * dist;
        const sy = Math.max(0.20, ty + (isOuterHouse ? 0.9 + rnd() * 2.2 : c <= 2 ? -0.3 : (rnd() - 0.25) * 1.3));

        const cIdx = (cell.iz * HEARD_N + cell.ix) * 3;
        const br = this.cellPropCol[cIdx], bg = this.cellPropCol[cIdx + 1], bb = this.cellPropCol[cIdx + 2];
        // chunky voxel block sizes (0.24..0.44m full size; outer houses slightly bolder so they read over the north wall)
        const baseH = (isOuterHouse ? 0.20 : isSweep ? 0.15 : 0.125) + rnd() * 0.075;
        const shape = (c + k) % 3;
        const hx = baseH * (shape === 0 ? 1.35 : shape === 1 ? 0.92 : 1.05);
        const hy = baseH * (shape === 0 ? 0.85 : shape === 1 ? 1.18 : 0.96);
        const hz = baseH * (shape === 0 ? 0.92 : shape === 1 ? 0.92 : 1.15);

        this.pushFlyer({
          sx, sy, sz, tx, ty, tz,
          arcH: (isOuterHouse ? 1.45 : 0.72) + rnd() * 0.88,
          hx, hy, hz,
          r: br, g: bg, b: bb,
          delay, age: 0, dur: flyDur, hold: HEARD_BEAT * 1.15,
          spinY: (rnd() - 0.5) * 5.0, landed: false, farRim: isOuterHouse ? 0.42 : 0.14,
        }, maxFly);
      }
    }
  }

  /** Wave hits an already-built standing object: bottom-to-top contour crawl + reflected bounce-back echo ring + sound cue. */
  private triggerEcho(s: Structure, hp: THREE.Vector3) {
    s.lastEchoT = this.now;
    s.echoScanY = 0.08;
    const isLarge = s.sizeClass === 'large', isMed = s.sizeClass === 'medium';
    const maxR = isLarge ? 4.0 : isMed ? 2.8 : 1.9;
    const spd = isLarge ? 4.4 : isMed ? 5.6 : 7.0;
    heardPing(s.cx, s.cz, {
      max: maxR, speed: spd, line: isLarge ? 0.92 : 0.86, late: 0,
      mute: true, isEcho: true, ripple: true, tint: 'cold', trails: isLarge ? 2 : 1, chunk: 2,
    });
    // Immediate 2-step 3D lifted echo ring bouncing back around the object's base
    const baseR = Math.max(0.85, Math.max(s.x1 - s.x0, s.z1 - s.z0) * 0.55 + 0.35);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
    for (let ring = 0; ring < 2; ring++) {
      const rRing = baseR + ring * 0.84;
      for (let i = 0; i < dirs.length; i++) {
        if (ring === 1 && i % 2 === 1) continue;
        const [dx, dz] = dirs[i];
        const px = s.cx + dx * rRing, pz = s.cz + dz * rRing;
        if (!heardAt(px, pz) || this.isStandingCell(px, pz)) continue;
        const [gr, gg, gb] = this.sampleGroundCol(px, pz);
        this.pushRipple({
          x: px, z: pz, half: 0.36,
          r: gr, g: gg, b: gb,
          delay: ring * HEARD_BEAT * 1.6,
          age: 0, peakH: ring === 0 ? 0.20 : 0.14, tint: 'cold',
        });
      }
    }
    // Crisp hopping snow-blue echo cubes springing out from the object's foot
    const n = isLarge ? 6 : 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.35;
      const rOff = Math.max(0.45, (s.x1 - s.x0) * 0.46);
      this.pushHop({
        x: s.cx + Math.cos(a) * rOff, y: 0.16, z: s.cz + Math.sin(a) * rOff,
        vx: Math.cos(a) * (isLarge ? 1.55 : 1.25), vy: 2.4 + (i % 2) * 0.55, vz: Math.sin(a) * (isLarge ? 1.55 : 1.25),
        hx: 0.068, hy: 0.068, hz: 0.068,
        r: FLASH_R, g: FLASH_G, b: FLASH_B,
        age: 0, life: 0.36, bounced: false,
      });
    }
    if (this.now - this.lastEchoSoundAt > 0.14) {
      this.lastEchoSoundAt = this.now;
      const dist = Math.hypot(s.cx - hp.x, s.cz - hp.z);
      const k = Math.max(0.15, 1 - dist / 22);
      const pan = Math.max(-1, Math.min(1, (s.cx - hp.x) / 10));
      if (isLarge) cue('hollow', 0.14 + 0.24 * k * k);
      else audio.any('ui_tap', { gain: 0.045 + 0.055 * k, rate: isMed ? 1.12 : 1.38, jitter: 0.06, pan });
    }
  }

  private pushRipple(b: GroundRipple) {
    const cap = Math.round(this.cap * 0.32);
    if (this.ripples.length >= cap) this.ripples.shift();
    this.ripples.push(b);
  }
  private pushFlyer(b: FlyBlock, cap: number) {
    if (this.flyers.length >= cap) this.flyers.shift();
    this.flyers.push(b);
  }
  private pushHop(b: HopBlock) {
    const cap = Math.round(this.cap * 0.22);
    if (this.hops.length >= cap) this.hops.shift();
    this.hops.push(b);
  }

  private playLandTap(x: number, y: number, z: number) {
    if (this.now - this.lastTapAt < 0.065) return;
    this.lastTapAt = this.now;
    const hp = this.heroPos();
    const dist = Math.hypot(x - hp.x, z - hp.z);
    if (dist > 26) return;
    const k = Math.max(0.15, 1 - dist / 26);
    const pan = Math.max(-1, Math.min(1, (x - hp.x) / 10));
    audio.any('ui_tap', { gain: 0.032 + 0.045 * k, rate: 0.74 + Math.min(0.65, y * 0.14), jitter: 0.07, pan });
  }

  update(dt: number) {
    if (this.disposed || !HEARD.on) {
      if (this.mesh.visible) { this.mesh.visible = false; this.mesh.geometry.setDrawRange(0, 0); }
      if (this.hbMesh.visible) { this.hbMesh.visible = false; this.hbMesh.geometry.setDrawRange(0, 0); }
      return;
    }
    this.now += dt;
    const B = HEARD_BEAT;

    // 1. Advance active structure echo scans (bottom-to-top outline climb written to tHeard.a)
    for (const s of this.structures) {
      if (s.echoScanY < 0) continue;
      s.echoScanY += s.echoScanSpeed * dt;
      if (s.echoScanY > s.maxY + 0.65) {
        s.echoScanY = -1;
        for (const c of s.cells) this.cellEchoScan[c.iz * HEARD_N + c.ix] = 0;
      } else {
        const qY = Math.floor(s.echoScanY / HEARD_CELL) * HEARD_CELL + HEARD_CELL * 0.5;
        const bVal = Math.max(1, Math.min(254, Math.round((qY / 8.4) * 255)));
        for (const c of s.cells) this.cellEchoScan[c.iz * HEARD_N + c.ix] = bVal;
      }
    }

    // 2. Main 3D voxel pool (1 draw call)
    const P = this.P, N = this.N, C = this.C;
    const limit = this.cap;
    let n = 0;

    const emitBox = (
      dstP: Float32Array, dstN: Float32Array, dstC: Float32Array, idx: number,
      x: number, y: number, z: number,
      hx: number, hy: number, hz: number,
      r: number, g: number, b: number,
      topFlash = 0, yaw = 0
    ) => {
      const cosY = yaw !== 0 ? Math.cos(yaw) : 1;
      const sinY = yaw !== 0 ? Math.sin(yaw) : 0;
      let o = idx * 72;
      for (const f of FACES) {
        const fnx = f.n[0] * cosY + f.n[2] * sinY;
        const fny = f.n[1];
        const fnz = -f.n[0] * sinY + f.n[2] * cosY;
        const isTop = f.n[1] > 0.5;
        const sh = f.shade;
        let fr = r * sh, fg = g * sh, fb = b * sh;
        if (topFlash > 0) {
          const k = isTop ? topFlash : topFlash * 0.35;
          fr += (FLASH_R - fr) * k;
          fg += (FLASH_G - fg) * k;
          fb += (FLASH_B - fb) * k;
        }
        for (const c of f.c) {
          const lx = c[0] * hx, ly = c[1] * hy, lz = c[2] * hz;
          dstP[o] = x + lx * cosY + lz * sinY;
          dstP[o + 1] = y + ly;
          dstP[o + 2] = z - lx * sinY + lz * cosY;
          dstN[o] = fnx; dstN[o + 1] = fny; dstN[o + 2] = fnz;
          dstC[o] = fr; dstC[o + 1] = fg; dstC[o + 2] = fb;
          o += 3;
        }
      }
    };

    // Keep the reveal on its three beats. Between beats a block moves
    // continuously, with a lower crest beside the walker so her feet stay visible.
    for (let i = this.rises.length - 1; i >= 0; i--) {
      const b = this.rises[i];
      const held = Math.min(dt, b.delay);
      b.delay -= held;
      if (b.delay > 0) continue;
      b.age += dt - held;
      const step = Math.floor(b.age / B);
      if (step >= GROUND_RISE_BEATS) { this.rises.splice(i, 1); continue; }
      if (n >= limit) continue;
      const crest = Math.sin(Math.PI * b.age / (GROUND_RISE_BEATS * B));
      const topY = .015 + (.37 + 1.5 * b.farBoost + (b.isSweep ? .09 : 0)) * crest;
      const botY = -0.04;
      const hy = (topY - botY) * 0.5;
      const flash = .1 + .44 * crest * crest;
      emitBox(P, N, C, n++, b.x, botY + hy, b.z, b.half, hy, b.half, b.r, b.g, b.b, flash, 0);
    }

    // (b) 3D soundwave ground ripples (one crest on the already-built floor tiles)
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const b = this.ripples[i];
      const held = Math.min(dt, b.delay);
      b.delay -= held;
      if (b.delay > 0) continue;
      b.age += dt - held;
      const step = Math.floor(b.age / B);
      if (step >= 3) { this.ripples.splice(i, 1); continue; }
      if (n >= limit) continue;
      const h = b.peakH * Math.sin(Math.PI * b.age / (3 * B));
      const hy = (h + 0.03) * 0.5;
      const flash = b.tint === 'cold' ? (step === 1 ? 0.52 : 0.24) : 0;
      emitBox(P, N, C, n++, b.x, hy - 0.015, b.z, b.half, hy, b.half, b.r, b.g, b.b, flash, 0);
    }

    // (c) Flying assembly voxel cubes (arc from dark void / ground wave -> snap onto course w/ 1-beat cold flash)
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const b = this.flyers[i];
      const held = Math.min(dt, b.delay);
      b.delay -= held;
      if (b.delay > 0) continue;
      b.age += dt - held;
      if (b.age >= b.dur + b.hold) { this.flyers.splice(i, 1); continue; }
      if (n >= limit) continue;
      if (b.age < b.dur) {
        const u = b.age / b.dur;
        const ease = 1 - (1 - u) * (1 - u);
        const x = b.sx + (b.tx - b.sx) * ease;
        const z = b.sz + (b.tz - b.sz) * ease;
        const y = b.sy + (b.ty - b.sy) * ease + 4 * b.arcH * u * (1 - u);
        const yaw = (1 - ease) * b.spinY * .52;
        emitBox(P, N, C, n++, x, y, z, b.hx, b.hy, b.hz, b.r, b.g, b.b, b.farRim, yaw);
      } else {
        if (!b.landed) { b.landed = true; this.playLandTap(b.tx, b.ty, b.tz); }
        const holdU = (b.age - b.dur) / Math.max(0.01, b.hold);
        const flash = .72 * (1 - holdU * holdU);
        emitBox(P, N, C, n++, b.tx, b.ty, b.tz, b.hx, b.hy, b.hz, b.r, b.g, b.b, flash, 0);
      }
    }

    // (d) Wavefront snow spray, footstep splash, ember sparks & echo crest cubes
    for (let i = this.hops.length - 1; i >= 0; i--) {
      const b = this.hops[i];
      b.age += dt;
      if (b.age >= b.life) { this.hops.splice(i, 1); continue; }
      b.vy -= GRAV * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.y < b.hy && b.vy < 0) {
        b.y = b.hy;
        if (!b.bounced) { b.bounced = true; b.vy *= -0.32; b.vx *= 0.55; b.vz *= 0.55; }
        else { b.vy = 0; b.vx = 0; b.vz = 0; }
      }
      if (n >= limit) continue;
      const k = b.age > b.life * 0.72 ? Math.max(0.15, 1 - (b.age - b.life * 0.72) / (b.life * 0.28)) : 1;
      emitBox(P, N, C, n++, b.x, b.y, b.z, b.hx * k, b.hy * k, b.hz * k, b.r, b.g, b.b, 0, 0);
    }

    const g = this.mesh.geometry;
    g.setDrawRange(0, n * 36);
    this.mesh.visible = n > 0;
    if (n > 0) {
      dirtyRange(g.attributes.position as THREE.BufferAttribute, 0, n * 72);
      dirtyRange(g.attributes.normal as THREE.BufferAttribute, 0, n * 72);
      dirtyRange(g.attributes.color as THREE.BufferAttribute, 0, n * 72);
    }

    // 3. Dedicated crimson heartbeat voxel rings under the 3 ambusher figures (visible only during ambush beat)
    let hn = 0;
    for (let i = this.heartPulses.length - 1; i >= 0; i--) {
      const hp = this.heartPulses[i];
      hp.age += dt;
      if (hp.age >= hp.dur) { this.heartPulses.splice(i, 1); continue; }
      const u = hp.age / hp.dur;
      const step = Math.floor(u * 4); // 4 discrete expanding square rings on heartbeat
      const rMain = 0.72 + step * 0.56;
      const fade = Math.max(0.18, 1 - u * 0.85);
      const thick = 0.085 * (1.15 - u * 0.45);
      const barH = (step === 0 ? 0.14 : step === 1 ? 0.11 : 0.075);
      const rr = 1.0 * fade, rg = 0.09 * fade, rb = 0.065 * fade;
      // 4 crisp voxel bars forming a solid square ring at the ambusher's feet
      if (hn + 4 <= MAX_HB_BLOCKS) {
        emitBox(this.hbP, this.hbN, this.hbC, hn++, hp.x, barH * 0.5, hp.z - rMain, rMain + thick, barH * 0.5, thick, rr, rg, rb, 0, 0);
        emitBox(this.hbP, this.hbN, this.hbC, hn++, hp.x, barH * 0.5, hp.z + rMain, rMain + thick, barH * 0.5, thick, rr, rg, rb, 0, 0);
        emitBox(this.hbP, this.hbN, this.hbC, hn++, hp.x - rMain, barH * 0.5, hp.z, thick, barH * 0.5, Math.max(0.05, rMain - thick), rr, rg, rb, 0, 0);
        emitBox(this.hbP, this.hbN, this.hbC, hn++, hp.x + rMain, barH * 0.5, hp.z, thick, barH * 0.5, Math.max(0.05, rMain - thick), rr, rg, rb, 0, 0);
      }
      // 4 hopping crimson corner cubes riding the heartbeat pulse
      const hopY = Math.max(0.08, 0.52 * 4 * u * (1 - u));
      const cSz = 0.09 * (1 - u * 0.35);
      if (hn + 4 <= MAX_HB_BLOCKS) {
        const cr = rMain * 0.96;
        emitBox(this.hbP, this.hbN, this.hbC, hn++, hp.x - cr, hopY, hp.z - cr, cSz, cSz, cSz, 1.0, 0.14, 0.09, 0, 0);
        emitBox(this.hbP, this.hbN, this.hbC, hn++, hp.x + cr, hopY, hp.z - cr, cSz, cSz, cSz, 1.0, 0.14, 0.09, 0, 0);
        emitBox(this.hbP, this.hbN, this.hbC, hn++, hp.x - cr, hopY, hp.z + cr, cSz, cSz, cSz, 1.0, 0.14, 0.09, 0, 0);
        emitBox(this.hbP, this.hbN, this.hbC, hn++, hp.x + cr, hopY, hp.z + cr, cSz, cSz, cSz, 1.0, 0.14, 0.09, 0, 0);
      }
      // trailing inner crimson echo ring once main ring has stepped out
      if (step >= 1 && hn + 4 <= MAX_HB_BLOCKS) {
        const rTr = rMain - 0.56;
        const trF = fade * 0.48;
        const tTh = 0.05;
        emitBox(this.hbP, this.hbN, this.hbC, hn++, hp.x, 0.03, hp.z - rTr, rTr + tTh, 0.03, tTh, trF, 0.05 * trF, 0.04 * trF, 0, 0);
        emitBox(this.hbP, this.hbN, this.hbC, hn++, hp.x, 0.03, hp.z + rTr, rTr + tTh, 0.03, tTh, trF, 0.05 * trF, 0.04 * trF, 0, 0);
        emitBox(this.hbP, this.hbN, this.hbC, hn++, hp.x - rTr, 0.03, hp.z, tTh, 0.03, Math.max(0.04, rTr - tTh), trF, 0.05 * trF, 0.04 * trF, 0, 0);
        emitBox(this.hbP, this.hbN, this.hbC, hn++, hp.x + rTr, 0.03, hp.z, tTh, 0.03, Math.max(0.04, rTr - tTh), trF, 0.05 * trF, 0.04 * trF, 0, 0);
      }
    }
    const hg = this.hbMesh.geometry;
    hg.setDrawRange(0, hn * 36);
    this.hbMesh.visible = hn > 0;
    if (hn > 0) {
      dirtyRange(hg.attributes.position as THREE.BufferAttribute, 0, hn * 72);
      dirtyRange(hg.attributes.normal as THREE.BufferAttribute, 0, hn * 72);
      dirtyRange(hg.attributes.color as THREE.BufferAttribute, 0, hn * 72);
    }
  }

  clear() {
    this.rises.length = 0;
    this.ripples.length = 0;
    this.flyers.length = 0;
    this.hops.length = 0;
    this.clearHeartbeats();
    this.cellEchoScan.fill(0);
    for (const s of this.structures) s.echoScanY = -1;
    this.mesh.visible = false;
    this.mesh.geometry.setDrawRange(0, 0);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.clear();
    heardSetHooks(null);
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.hbMesh.removeFromParent();
    this.hbMesh.geometry.dispose();
  }
}
