// 踩雪、院墙与回声。动块取色于所在格，闻声时只在原物附近短促扬起。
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


const MAX_BLOCKS = 320;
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
const FLASH_R = 0.32, FLASH_G = 0.38, FLASH_B = 0.46;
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
  hx: number; hy: number; hz: number;
  r: number; g: number; b: number;
  delay: number; age: number; dur: number; hold: number;
}
interface HopBlock {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  hx: number; hy: number; hz: number;
  r: number; g: number; b: number;
  age: number; life: number; bounced: boolean;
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

/** Shift a linear scene vertex colour slightly cool and restrained for the heard world */
function heardTone(lr: number, lg: number, lb: number): [number, number, number] {
  const lum = lr * 0.2126 + lg * 0.7152 + lb * 0.0722;
  const r = Math.min(0.42, (lr * 0.62 + lum * 0.14) + 0.015);
  const g = Math.min(0.50, (lg * 0.68 + lum * 0.16) + 0.028);
  const b = Math.min(0.64, (lb * 0.85 + lum * 0.22) + 0.056);
  return [r, g, b];
}

function makeBoxGeo(maxCount: number) {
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
  {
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

  private rises: GroundRise[] = [];
  private ripples: GroundRipple[] = [];
  private flyers: FlyBlock[] = [];
  private hops: HopBlock[] = [];
  private quiet = false;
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
  private lastEchoSoundAt = -1;
  private disposed = false;

  constructor(private parent: THREE.Object3D, private heroPos: () => THREE.Vector3) {
    const info = heardGridInfo();
    this.x0 = info.x0;
    this.z0 = info.z0;
    this.cellTopCourse.fill(1);

    const main = makeBoxGeo(MAX_BLOCKS);
    this.P = main.P; this.N = main.N; this.C = main.C;
    const m = this.mesh = new THREE.Mesh(main.g, poolMaterial());
    m.name = 'heardBlockPool';
    m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.visible = false; m.userData.noBatch = true;
    parent.add(m);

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
      if (mesh === this.mesh || mesh.name === 'shadowTile' || mesh.userData.earth) return;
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

  // A heel presses powder out to either side. Keep it below the ankle.
  footstepSplash(x: number, z: number) {
    const n = this.cap >= 200 ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      const size = .018 + (i % 3) * .007;
      this.pushHop({
        x: x + side * .075, y: .045, z: z + (i - 2) * .045,
        vx: side * (.51 + .14 * i), vy: 1.12 + .22 * (i % 3), vz: .22 + .12 * i,
        hx: size, hy: size * .75, hz: size,
        r: SNOW_R * 1.6, g: SNOW_G * 1.28, b: SNOW_B,
        age: 0, life: .21 + .026 * i, bounced: false,
      });
    }
  }

  // The last step may still be travelling when she stops to listen.
  hush() { this.quiet = true; }

  brazierPulse(x: number, z: number) {
    heardPing(x, z, { max: 2.3, speed: 5, line: .48, mute: true, isEcho: true, tint: 'warm' });
    for (let i = 0; i < 3; i++) {
      this.pushHop({
        x: x + (i - 1) * .1, y: .92, z: z + .06 * i,
        vx: .38 + i * .18, vy: 2.2 + i * .45, vz: -.18 + i * .1,
        hx: .022, hy: .038, hz: .022,
        r: WARM_R, g: WARM_G, b: WARM_B,
        age: 0, life: .24 + .025 * i, bounced: false,
      });
    }
  }

  /** Called once per discrete change in wave radius. */
  private onRingStep(st: HeardRingStep) {
    const hp = this.heroPos();
    const side = st.chunk * HEARD_CELL;
    const isSweep = st.bold;

    // Repeated sounds disturb the top layer of snow along the square perimeter.
    if (st.ripple && st.rs >= side * 0.75 && st.rs < st.max && st.tint !== 'red') {
      const stride = st.rs > 9.5 ? side * 2 : side;
      const fade = Math.max(0.42, 1 - st.u * 0.55);
      const peakH = (isSweep ? .10 : .063) * fade;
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
        }
      }
    }

    // Each surface takes shape once, then answers later steps.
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
      } else if (!this.quiet && !isSweep && distSq >= prevLim - 0.55 && this.now - s.builtAt > 0.38 && this.now - s.lastEchoT > 1.0) {
        if (this.inViewCone(s.cx, s.cz, hp, false)) {
          this.triggerEcho(s, hp);
        }
      }
    }
  }

  // The first sound picks out the post nearest the source. A second edge
  // catches up higher on the same object as the real courses are revealed.
  private scheduleStructureBuild(s: Structure, waveX: number, waveZ: number, isSweep: boolean) {
    if (!this.inViewCone(s.cx, s.cz, this.heroPos(), isSweep)) return;
    const dx = waveX - s.cx, dz = waveZ - s.cz;
    const length = Math.hypot(dx, dz) || 1;
    const count = Math.min(s.courses, isSweep ? 10 : 8);
    const cap = Math.round(this.cap * .4);
    for (let course = 1; course <= count; course += 2) {
      let best = -Infinity, cell: StructCell | undefined;
      for (const c of s.cells) {
        if (c.maxCourse < course) continue;
        const score = (c.ix * dx + c.iz * dz) / length + (c.isCorner ? 1 : 0);
        if (score > best) { best = score; cell = c; }
      }
      if (!cell) break;
      const x = this.x0 + (cell.ix + .5) * HEARD_CELL, z = this.z0 + (cell.iz + .5) * HEARD_CELL;
      const y = (course - .5) * HEARD_CELL;
      const j = cell.iz * HEARD_N + cell.ix, dur = isSweep ? .17 : .21;
      const reveal = (GROUND_RISE_BEATS + this.cellStagger[j]) * HEARD_BEAT + (course - 1) / HEARD.rise;
      this.pushFlyer({
        sx: x + dx / length * .18, sy: Math.max(.03, y - .36), sz: z + dz / length * .18,
        tx: x, ty: y, tz: z, hx: .16, hy: .115, hz: .16,
        r: this.cellPropCol[3*j], g: this.cellPropCol[3*j + 1], b: this.cellPropCol[3*j + 2],
        delay: Math.max(0, reveal - dur), age: 0, dur, hold: HEARD_BEAT,
      }, cap);
    }
  }

  // Let one surface answer from its own side of the listener. Avoid a
  // chorus of taps from the many meshes making up a single wall.
  private triggerEcho(s: Structure, hp: THREE.Vector3) {
    s.lastEchoT = this.now;
    if (s.sizeClass === 'small' || this.now - this.lastEchoSoundAt < .39) return;
    const x = THREE.MathUtils.clamp(hp.x, s.x0, s.x1);
    const z = THREE.MathUtils.clamp(hp.z, s.z0, s.z1);
    const dist = Math.hypot(x - hp.x, z - hp.z);
    if (dist < 1.5 || dist > 15) return;
    this.lastEchoSoundAt = this.now;
    s.echoScanY = .08;
    const k = 1 - dist / 19;
    const pan = THREE.MathUtils.clamp((x - hp.x) / 8, -.8, .8);
    heardPing(x, z, { max: 2.1 + k, speed: 5.3, line: .24 * k, mute: true, isEcho: true, chunk: 1 });
    audio.any('ub_land2_', { gain: .035 + .064 * k, rate: s.sizeClass === 'large' ? .72 : .84, jitter: .035, pan });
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

  update(dt: number) {
    if (this.disposed || !HEARD.on) {
      if (this.mesh.visible) { this.mesh.visible = false; this.mesh.geometry.setDrawRange(0, 0); }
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
      const topY = .015 + (.13 + .52 * b.farBoost + (b.isSweep ? .055 : 0)) * crest;
      const botY = -0.04;
      const hy = (topY - botY) * 0.5;
      const flash = .24 * crest * crest;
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
      const flash = b.tint === 'cold' ? .17 * Math.sin(Math.PI * b.age / (3 * B)) : 0;
      emitBox(P, N, C, n++, b.x, hy - 0.015, b.z, b.half, hy, b.half, b.r, b.g, b.b, flash, 0);
    }

    // (c) Short lifts at a post or edge, following the courses of the real wall.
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
        const y = b.sy + (b.ty - b.sy) * ease;
        emitBox(P, N, C, n++, x, y, z, b.hx * ease, b.hy * ease, b.hz * ease, b.r, b.g, b.b, .12 * ease);
      } else {
        const flash = .22 * (1 - (b.age - b.dur) / b.hold);
        emitBox(P, N, C, n++, b.tx, b.ty, b.tz, b.hx, b.hy, b.hz, b.r, b.g, b.b, flash);
      }
    }

    // (d) Powder at the boots and rising embers.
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

  }

  clear() {
    this.rises.length = 0;
    this.ripples.length = 0;
    this.flyers.length = 0;
    this.hops.length = 0;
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
  }
}
