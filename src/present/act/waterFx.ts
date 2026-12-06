// Natural river splash, foe downstream drift/sink, and dart/arrow/debris plip VFX (W1 Step D).
// Strictly liquid-styled (fluted translucent water crowns, smooth round water droplets, drifting eroded white foam patches,
// expanding shader ripples via waterRipple) — ZERO voxel blocks, ZERO additive sparks, ZERO GPU leaks on room unload.
import * as THREE from 'three';
import { scene, canvasTex, TAU } from '../engine/world';
import { dirtyRange } from '../engine/uploads';
import { waterRipple } from '../look/waterNatural';

const MAX_CROWNS = 10;
const MAX_DROPS = 160;
const MAX_FOAMS = 24;
const MAX_SPLASH_BRICKS = 112;

export type WaterFxMode = 'natural' | 'brick';

export interface FoeDriftRecord {
  kind: string;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  driftM: number;
  duration: number;
}

export interface WaterFxTelemetry {
  mode: WaterFxMode;
  heroSplashes: number;
  foeFalls: number;
  plips: number;
  activeCrowns: number;
  activeDrops: number;
  activeFoams: number;
  activeSplashBricks: number;
  foeDrifts: FoeDriftRecord[];
}

/** Build a smooth, fluted translucent splash crown geometry (open vase with scalloped liquid rim crests + UVs for soft spray fade). */
function buildSplashCrownGeo(): THREE.BufferGeometry {
  const segs = 28;
  const rings = 6;
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];

  // Ring profile: [heightFrac, radiusFrac, foamWhiteness]
  const prof: ReadonlyArray<readonly [number, number, number]> = [
    [0.00, 0.48, 0.30],
    [0.20, 0.58, 0.48],
    [0.44, 0.72, 0.68],
    [0.68, 0.86, 0.86],
    [0.88, 0.98, 0.96],
    [1.00, 1.08, 1.00],
  ];

  const cBase = new THREE.Color(0x528892);
  const cFoam = new THREE.Color(0xeef8fc);
  const tmp = new THREE.Color();

  for (let r = 0; r < rings; r++) {
    const [h0, rad0, w0] = prof[r];
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const a = u * TAU;
      // Gentle organic liquid ripples along rim (smooth, never jagged origami spikes)
      const flute = Math.sin(a * 6 + 0.4) * 0.10 + Math.cos(a * 10 - 0.8) * 0.06 + Math.sin(a * 3) * 0.05;
      const h = h0 * (1 + flute * h0 * 0.85);
      const rad = rad0 * (1 + flute * 0.18 * h0);
      pos.push(Math.cos(a) * rad, h, Math.sin(a) * rad);
      uv.push(u, h0);
      tmp.copy(cBase).lerp(cFoam, Math.max(0, Math.min(1, w0 + flute * 0.15)));
      col.push(tmp.r, tmp.g, tmp.b);
    }
  }

  const stride = segs + 1;
  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Paint a soft frothy vertical alpha-fade spray texture for the splash crown (dissolves upper rim into spray). */
function buildCrownSprayTex(): THREE.Texture {
  return canvasTex(128, 64, g => {
    const img = g.createImageData(128, 64);
    const d = img.data;
    const hash = (x: number, y: number) => {
      const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return n - Math.floor(n);
    };
    const vnoise = (x: number, y: number) => {
      const ix = Math.floor(x), iy = Math.floor(y);
      const fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const a = hash(ix, iy), b = hash(ix + 1, iy);
      const c = hash(ix, iy + 1), e = hash(ix + 1, iy + 1);
      return (a + (b - a) * ux) * (1 - uy) + (c + (e - c) * ux) * uy;
    };
    for (let y = 0; y < 64; y++) {
      const v = 1 - y / 63; // 0 at base, 1 at top rim
      for (let x = 0; x < 128; x++) {
        const ang = (x / 128) * TAU;
        // Seamless horizontal wrapping noise
        const nx = Math.cos(ang) * 2.4 + 4.0;
        const nz = Math.sin(ang) * 2.4 + 4.0;
        const streak = vnoise(nx * 2.2, v * 3.0) * 0.55 + vnoise(nz * 4.5, v * 6.5) * 0.45;
        // Dissolve smoothly at top rim and softly at very bottom so no polygon edge ever shows
        const topCut = Math.max(0, Math.min(1, (0.94 - v + (streak - 0.45) * 0.46) / 0.38));
        const botFade = Math.min(1, v / 0.14);
        const density = (0.48 + 0.52 * streak) * topCut * botFade;
        const k = (y * 128 + x) * 4;
        d[k] = 242;
        d[k + 1] = 250;
        d[k + 2] = 254;
        d[k + 3] = Math.round(Math.max(0, Math.min(1, density)) * 235);
      }
    }
    g.putImageData(img, 0, 0);
  }, { nearest: false });
}

/** Paint a smooth anti-aliased round water droplet bead texture (no pixel blocks). */
function buildDropletTex(): THREE.Texture {
  return canvasTex(64, 64, g => {
    const cx = 32, cy = 32, rad = 28;
    const grd = g.createRadialGradient(cx - 7, cy - 8, 2, cx, cy, rad);
    grd.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    grd.addColorStop(0.32, 'rgba(235,248,255,0.92)');
    grd.addColorStop(0.72, 'rgba(182,216,226,0.58)');
    grd.addColorStop(1.0, 'rgba(150,192,204,0.0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(cx, cy, rad, 0, TAU);
    g.fill();
  }, { nearest: false });
}

/** Paint an organic, frothy, noise-eroded drifting foam patch texture (no hard circle, no blocks). */
function buildFoamPatchTex(): THREE.Texture {
  return canvasTex(128, 128, g => {
    const img = g.createImageData(128, 128);
    const d = img.data;
    const hash = (x: number, y: number) => {
      const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return n - Math.floor(n);
    };
    const vnoise = (x: number, y: number) => {
      const ix = Math.floor(x), iy = Math.floor(y);
      const fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const a = hash(ix, iy), b = hash(ix + 1, iy);
      const c = hash(ix, iy + 1), e = hash(ix + 1, iy + 1);
      return (a + (b - a) * ux) * (1 - uy) + (c + (e - c) * ux) * uy;
    };
    const fbm = (x: number, y: number) =>
      vnoise(x, y) * 0.55 + vnoise(x * 2.1 + 5.3, y * 2.1 + 1.7) * 0.30 + vnoise(x * 4.3 + 2.1, y * 4.3 + 8.4) * 0.15;

    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        const nx = (x + 0.5) / 64 - 1;
        const ny = (y + 0.5) / 64 - 1;
        const r = Math.hypot(nx, ny);
        const n = fbm(nx * 3.4 + 4.2, ny * 3.4 + 2.8);
        const fine = fbm(nx * 7.8 + 1.1, ny * 7.8 + 6.5);
        // Eroded lacy ring + frothy center bubbles
        const ring = Math.exp(-Math.pow((r - 0.52) / 0.24, 2)) * 0.85;
        const core = Math.max(0, 1 - r / 0.78) * 0.52;
        const edge = Math.max(0, 1 - Math.max(0, (r - 0.78) / 0.22));
        const raw = (ring + core) * edge * (0.45 + 0.95 * n) + fine * 0.22 * edge * (r < 0.85 ? 1 : 0);
        const alpha = Math.max(0, Math.min(1, (raw - 0.26) / 0.52));
        const k = (y * 128 + x) * 4;
        d[k] = 236;
        d[k + 1] = 246;
        d[k + 2] = 248;
        d[k + 3] = Math.round(alpha * 228);
      }
    }
    g.putImageData(img, 0, 0);
  }, { nearest: false });
}

const DROP_VS = `
attribute vec3 aPos;
attribute vec4 aCol;
attribute vec2 aSize;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
  float s = aSize.x;
  float sy = aSize.y;
  mv.xy += vec2(position.x * s, position.y * sy);
  gl_Position = projectionMatrix * mv;
  vUv = uv;
  vCol = aCol;
}`;

const DROP_FS = `
uniform sampler2D uTex;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vec4 t = texture2D(uTex, vUv);
  float a = t.a * vCol.a;
  if (a < 0.01) discard;
  gl_FragColor = vec4(t.rgb * vCol.rgb, a);
}`;

interface CrownSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  delay: number;
  life: number;
  maxR: number;
  maxH: number;
  baseAlpha: number;
  x: number;
  y: number;
  z: number;
}

interface DropItem {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  stretch: number;
  age: number;
  life: number;
  waterY: number;
  r: number;
  g: number;
  b: number;
  a: number;
}

interface FoamSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
  r0: number;
  r1: number;
  baseAlpha: number;
  spin: number;
  driftMul: number;
}

interface QueuedRipple {
  delay: number;
  x: number;
  z: number;
  strength: number;
}

interface SplashBrickItem {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  sx: number;
  sy: number;
  sz: number;
  age: number;
  life: number;
  waterY: number;
  landed: boolean;
  col: number;
}

const BRICK_SPLASH_PAL = [0xf2faff, 0xe2f5fc, 0x7cd8ea, 0x42b4ce, 0x268ca8] as const;
const _brickDummy = new THREE.Object3D();
const _brickCol = new THREE.Color();

/**
 * Natural & Brick river splash & plip VFX manager.
 * Create one instance when entering a new-river room, tick in show.ts update(), and call dispose() on room unload.
 * - mode === 'natural': W1 liquid splash crowns, smooth water droplets, eroded drifting foam patches.
 * - mode === 'brick': W2 leaping tumbling translucent teal & milky-white LEGO splash bricks + stepped tile ripples.
 */
export class NaturalWaterFx {
  readonly root = new THREE.Group();
  readonly mode: WaterFxMode;
  private crownGeo: THREE.BufferGeometry | null = null;
  private crownTex: THREE.Texture | null = null;
  private crowns: CrownSlot[] = [];

  private dropTex: THREE.Texture | null = null;
  private dropGeo: THREE.InstancedBufferGeometry | null = null;
  private dropMat: THREE.ShaderMaterial | null = null;
  private dropMesh: THREE.Mesh | null = null;
  private aPos: THREE.InstancedBufferAttribute | null = null;
  private aCol: THREE.InstancedBufferAttribute | null = null;
  private aSize: THREE.InstancedBufferAttribute | null = null;
  private drops: DropItem[] = [];

  private foamTex: THREE.Texture | null = null;
  private foamGeo: THREE.PlaneGeometry | null = null;
  private foams: FoamSlot[] = [];

  private brickGeo: THREE.BoxGeometry | null = null;
  private brickMat: THREE.MeshStandardMaterial | null = null;
  private brickMesh: THREE.InstancedMesh | null = null;
  private splashBricks: SplashBrickItem[] = [];

  private queuedRipples: QueuedRipple[] = [];
  private plipClock = 0;
  private lastGlobalPlip = -1;
  private plipCells = new Map<string, number>();

  private heroSplashes = 0;
  private foeFalls = 0;
  private plips = 0;
  private foeDrifts: FoeDriftRecord[] = [];
  private disposed = false;

  constructor(mode: WaterFxMode = 'natural') {
    this.mode = mode;
    this.root.name = mode === 'brick' ? 'brickWaterFx' : 'naturalWaterFx';
    scene.add(this.root);

    if (mode === 'brick') {
      // Translucent glossy polycarbonate LEGO splash bricks (1 draw call)
      this.brickGeo = new THREE.BoxGeometry(0.14, 0.07, 0.14);
      this.brickMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.16,
        metalness: 0.05,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      });
      this.brickMesh = new THREE.InstancedMesh(this.brickGeo, this.brickMat, MAX_SPLASH_BRICKS);
      this.brickMesh.count = 0;
      this.brickMesh.frustumCulled = false;
      this.brickMesh.renderOrder = 15;
      this.brickMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // Pre-allocate instanceColor buffer so WebGL attribute binding stays stable
      for (let i = 0; i < MAX_SPLASH_BRICKS; i++) {
        this.brickMesh.setColorAt(i, _brickCol.setHex(0xffffff));
      }
      if (this.brickMesh.instanceColor) {
        this.brickMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        this.brickMesh.instanceColor.needsUpdate = true;
      }
      this.root.add(this.brickMesh);
      return;
    }

    // 1) Fluted translucent water crown pool with frothy vertical alpha-fade spray texture
    this.crownGeo = buildSplashCrownGeo();
    this.crownTex = buildCrownSprayTex();
    for (let i = 0; i < MAX_CROWNS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.crownTex,
        vertexColors: true,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.crownGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 14;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      this.crowns.push({
        mesh, mat, active: false, age: 0, delay: 0, life: 0.45,
        maxR: 0.7, maxH: 1.0, baseAlpha: 0.8, x: 0, y: 0, z: 0,
      });
    }

    // 2) Smooth instanced water droplet pool (1 draw call, zero uPx pixelation)
    this.dropTex = buildDropletTex();
    const quad = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    g.setAttribute('uv', quad.attributes.uv);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DROPS * 3), 3);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DROPS * 4), 4);
    this.aSize = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DROPS * 2), 2);
    this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aCol.setUsage(THREE.DynamicDrawUsage);
    this.aSize.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPos', this.aPos);
    g.setAttribute('aCol', this.aCol);
    g.setAttribute('aSize', this.aSize);
    g.instanceCount = 0;
    this.dropGeo = g;

    this.dropMat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: this.dropTex } },
      vertexShader: DROP_VS,
      fragmentShader: DROP_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.dropMesh = new THREE.Mesh(this.dropGeo, this.dropMat);
    this.dropMesh.frustumCulled = false;
    this.dropMesh.renderOrder = 15;
    this.root.add(this.dropMesh);

    // 3) Drifting eroded surface foam patch pool
    this.foamTex = buildFoamPatchTex();
    this.foamGeo = new THREE.PlaneGeometry(1, 1);
    this.foamGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_FOAMS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.foamTex,
        color: 0xe6f2f6,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.foamGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 6;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      this.foams.push({
        mesh, mat, active: false, age: 0, life: 1.5,
        r0: 0.6, r1: 1.4, baseAlpha: 0.72, spin: 0.2, driftMul: 0.85,
      });
    }
  }

  private emitSplashBricks(
    x: number,
    waterY: number,
    z: number,
    count: number,
    speedMin: number,
    speedMax: number,
    upMin: number,
    upMax: number,
    scaleMin: number,
    scaleMax: number,
    lifeMin: number,
    lifeMax: number,
  ) {
    for (let i = 0; i < count; i++) {
      if (this.splashBricks.length >= MAX_SPLASH_BRICKS) this.splashBricks.shift();
      const ang = (i / Math.max(1, count)) * TAU + (Math.random() - 0.5) * 0.42;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const up = upMin + Math.random() * (upMax - upMin);
      const sc = scaleMin + Math.random() * (scaleMax - scaleMin);
      // Mix of 1x1 LEGO tiles, chunky 1x1 crystal bricks, and 1x2 slim white foam pieces
      const shapeRoll = Math.random();
      const sx = shapeRoll < 0.34 ? sc * 1.48 : sc;
      const sy = shapeRoll > 0.68 ? sc * 1.42 : sc * 0.86;
      const sz = sc * (0.88 + Math.random() * 0.24);
      const col = BRICK_SPLASH_PAL[Math.floor(Math.random() * BRICK_SPLASH_PAL.length)];
      this.splashBricks.push({
        x: x + Math.cos(ang) * (0.10 + Math.random() * 0.32),
        y: waterY + 0.08 + Math.random() * 0.16,
        z: z + Math.sin(ang) * (0.10 + Math.random() * 0.32),
        vx: Math.cos(ang) * spd + 0.42,
        vy: up,
        vz: Math.sin(ang) * spd,
        rx: Math.random() * TAU,
        ry: Math.random() * TAU,
        rz: Math.random() * TAU,
        vrx: (Math.random() - 0.5) * 11.0,
        vry: (Math.random() - 0.5) * 9.0,
        vrz: (Math.random() - 0.5) * 11.0,
        sx, sy, sz,
        age: 0,
        life: lifeMin + Math.random() * (lifeMax - lifeMin),
        waterY,
        landed: false,
        col,
      });
    }
  }

  private spawnCrown(x: number, waterY: number, z: number, maxR: number, maxH: number, life: number, alpha: number, delay = 0) {
    let slot = this.crowns.find(c => !c.active);
    if (!slot) {
      slot = this.crowns.reduce((a, b) => (a.age / a.life > b.age / b.life ? a : b));
    }
    slot.active = true;
    slot.age = -delay;
    slot.delay = delay;
    slot.life = life;
    slot.maxR = maxR;
    slot.maxH = maxH;
    slot.baseAlpha = alpha;
    slot.x = x;
    slot.y = waterY - 0.04;
    slot.z = z;
    slot.mesh.position.set(x, slot.y, z);
    slot.mesh.rotation.y = Math.random() * TAU;
    slot.mesh.visible = delay <= 0;
  }

  private emitDrops(
    x: number,
    waterY: number,
    z: number,
    count: number,
    speedMin: number,
    speedMax: number,
    upMin: number,
    upMax: number,
    sizeMin: number,
    sizeMax: number,
    lifeMin: number,
    lifeMax: number,
  ) {
    for (let i = 0; i < count; i++) {
      if (this.drops.length >= MAX_DROPS) this.drops.shift();
      const ang = (i / Math.max(1, count)) * TAU + (Math.random() - 0.5) * 0.45;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const up = upMin + Math.random() * (upMax - upMin);
      const sz = sizeMin + Math.random() * (sizeMax - sizeMin);
      const foam = Math.random() < 0.62;
      this.drops.push({
        x: x + Math.cos(ang) * (0.08 + Math.random() * 0.22),
        y: waterY + 0.06 + Math.random() * 0.14,
        z: z + Math.sin(ang) * (0.08 + Math.random() * 0.22),
        vx: Math.cos(ang) * spd + 0.35,
        vy: up,
        vz: Math.sin(ang) * spd,
        size: sz,
        stretch: 1.0 + Math.random() * 0.65,
        age: 0,
        life: lifeMin + Math.random() * (lifeMax - lifeMin),
        waterY,
        r: foam ? 0.92 : 0.72,
        g: foam ? 0.97 : 0.89,
        b: foam ? 0.99 : 0.93,
        a: foam ? 0.88 : 0.74,
      });
    }
  }

  private spawnFoam(x: number, waterY: number, z: number, r0: number, r1: number, life: number, alpha: number, driftMul = 0.85) {
    let slot = this.foams.find(f => !f.active);
    if (!slot) {
      slot = this.foams.reduce((a, b) => (a.age / a.life > b.age / b.life ? a : b));
    }
    slot.active = true;
    slot.age = 0;
    slot.life = life;
    slot.r0 = r0;
    slot.r1 = r1;
    slot.baseAlpha = alpha;
    slot.spin = (Math.random() - 0.5) * 0.45;
    slot.driftMul = driftMul;
    slot.mesh.position.set(x, waterY + 0.055, z);
    slot.mesh.rotation.y = Math.random() * TAU;
    slot.mesh.scale.setScalar(r0);
    slot.mat.opacity = alpha * 0.5;
    slot.mesh.visible = true;
  }

  /** Rich hero splash: liquid crown/drops/foam in 'natural' mode, tumbling translucent LEGO splash bricks + stepped tile plunge/rebound in 'brick' mode. */
  splashHero(x: number, z: number, waterY: number) {
    if (this.disposed) return;
    this.heroSplashes++;
    if (this.mode === 'brick') {
      this.emitSplashBricks(x, waterY, z, 42, 0.85, 3.0, 3.4, 6.2, 0.75, 1.35, 0.62, 1.15);
      waterRipple(x, z, 1.25);
      this.queuedRipples.push({ delay: 0.14, x, z, strength: 0.85 });
      this.queuedRipples.push({ delay: 0.30, x, z, strength: 0.56 });
      return;
    }
    this.spawnCrown(x, waterY, z, 0.72, 1.15, 0.48, 0.68, 0);
    this.spawnCrown(x, waterY, z, 0.40, 0.90, 0.42, 0.60, 0.06);
    this.emitDrops(x, waterY, z, 44, 0.7, 2.8, 3.0, 5.8, 0.095, 0.21, 0.44, 0.80);
    waterRipple(x, z, 1.0);
    this.queuedRipples.push({ delay: 0.14, x, z, strength: 0.68 });
    this.queuedRipples.push({ delay: 0.30, x, z, strength: 0.45 });
    this.spawnFoam(x, waterY, z, 0.95, 1.85, 1.75, 0.76, 0.88);
    this.spawnFoam(x + 0.18, waterY, z - 0.10, 0.65, 1.35, 1.45, 0.60, 0.96);
  }

  /** Rich entry splash when a foe is knocked into the river. */
  splashFoeEntry(x: number, z: number, waterY: number) {
    if (this.disposed) return;
    this.foeFalls++;
    if (this.mode === 'brick') {
      this.emitSplashBricks(x, waterY, z, 44, 0.9, 3.1, 3.5, 6.4, 0.78, 1.40, 0.64, 1.18);
      waterRipple(x, z, 1.28);
      this.queuedRipples.push({ delay: 0.16, x: x + 0.25, z, strength: 0.86 });
      this.queuedRipples.push({ delay: 0.34, x: x + 0.55, z, strength: 0.58 });
      return;
    }
    this.spawnCrown(x, waterY, z, 0.76, 1.20, 0.50, 0.70, 0);
    this.spawnCrown(x, waterY, z, 0.44, 0.94, 0.42, 0.60, 0.07);
    this.emitDrops(x, waterY, z, 48, 0.8, 3.0, 3.2, 6.0, 0.10, 0.22, 0.46, 0.84);
    waterRipple(x, z, 1.05);
    this.queuedRipples.push({ delay: 0.16, x: x + 0.25, z, strength: 0.68 });
    this.queuedRipples.push({ delay: 0.34, x: x + 0.55, z, strength: 0.46 });
    this.spawnFoam(x, waterY, z, 1.05, 2.05, 1.85, 0.78, 0.86);
  }

  /** Subtle ongoing wake ripples & splash puffs emitted as a fallen foe drifts downstream and sinks. */
  wakeTrail(x: number, z: number, waterY: number, intensity = 0.55) {
    if (this.disposed) return;
    waterRipple(x, z, (this.mode === 'brick' ? 0.60 : 0.44) * intensity);
    if (this.mode === 'brick') {
      this.emitSplashBricks(x, waterY, z, 5, 0.4, 1.25, 1.4, 2.6, 0.50, 0.85, 0.36, 0.68);
      return;
    }
    this.emitDrops(x, waterY, z, 5, 0.35, 1.15, 1.2, 2.4, 0.055, 0.105, 0.24, 0.45);
    this.spawnFoam(x, waterY, z, 0.48, 1.12, 1.10, 0.52 * intensity, 0.76);
  }

  /** Lightweight dart / arrow / debris water plip. */
  plip(x: number, z: number, waterY: number, strength = 0.42, bypassThrottle = false): boolean {
    if (this.disposed) return false;
    if (!bypassThrottle) {
      if (this.plipClock - this.lastGlobalPlip < 0.045) return false;
      const key = `${Math.round(x * 2)},${Math.round(z * 2)}`;
      const prev = this.plipCells.get(key);
      if (prev != null && this.plipClock - prev < 0.26) return false;
      this.plipCells.set(key, this.plipClock);
      if (this.plipCells.size > 48) this.plipCells.clear();
    }
    this.lastGlobalPlip = this.plipClock;
    this.plips++;
    const sc = Math.max(0.55, Math.min(1.2, strength * 2.1));
    if (this.mode === 'brick') {
      this.emitSplashBricks(x, waterY, z, 10, 0.45, 1.45 * sc, 1.8 * sc, 3.4 * sc, 0.45, 0.82, 0.36, 0.72);
      waterRipple(x, z, Math.max(0.40, Math.min(0.82, strength * 1.35)));
      return true;
    }
    this.spawnCrown(x, waterY, z, 0.22 * sc, 0.36 * sc, 0.28, 0.72, 0);
    this.emitDrops(x, waterY, z, 9, 0.35, 1.25 * sc, 1.6 * sc, 3.0 * sc, 0.045, 0.095, 0.24, 0.46);
    waterRipple(x, z, Math.max(0.28, Math.min(0.65, strength)));
    this.spawnFoam(x, waterY, z, 0.28 * sc, 0.68 * sc, 0.68, 0.52, 0.85);
    return true;
  }

  recordFoeDrift(rec: FoeDriftRecord) {
    this.foeDrifts.push(rec);
    if (this.foeDrifts.length > 24) this.foeDrifts.shift();
  }

  telemetry(): WaterFxTelemetry {
    return {
      mode: this.mode,
      heroSplashes: this.heroSplashes,
      foeFalls: this.foeFalls,
      plips: this.plips,
      activeCrowns: this.crowns.filter(c => c.active).length,
      activeDrops: this.drops.length,
      activeFoams: this.foams.filter(f => f.active).length,
      activeSplashBricks: this.splashBricks.length,
      foeDrifts: this.foeDrifts.slice(),
    };
  }

  update(dt: number, flowDir: readonly [number, number], flowSpeed: number) {
    if (this.disposed || dt <= 0) return;
    this.plipClock += dt;

    // 1) Deferred staggered ripples (virtual-clock deterministic)
    for (let i = this.queuedRipples.length - 1; i >= 0; i--) {
      const q = this.queuedRipples[i];
      q.delay -= dt;
      if (q.delay <= 0) {
        waterRipple(q.x, q.z, q.strength);
        this.queuedRipples.splice(i, 1);
      }
    }

    // Brick-water mode: tumbling translucent LEGO splash bricks that leap, splash down, and sink cleanly
    if (this.mode === 'brick') {
      const bm = this.brickMesh;
      if (!bm) return;
      for (let i = this.splashBricks.length - 1; i >= 0; i--) {
        const b = this.splashBricks[i];
        b.age += dt;
        if (b.age >= b.life) {
          this.splashBricks.splice(i, 1);
          continue;
        }
        if (!b.landed) {
          const drag = Math.exp(-0.9 * dt);
          b.vx = b.vx * drag + flowDir[0] * flowSpeed * 0.12 * dt;
          b.vz = b.vz * drag + flowDir[1] * flowSpeed * 0.12 * dt;
          b.vy -= 14.2 * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.z += b.vz * dt;
          b.rx += b.vrx * dt;
          b.ry += b.vry * dt;
          b.rz += b.vrz * dt;
          if (b.vy < 0 && b.y <= b.waterY + 0.03) {
            b.landed = true;
            b.vy = -0.42;
            b.vx = flowDir[0] * flowSpeed * 0.55;
            b.vz = flowDir[1] * flowSpeed * 0.55;
            b.vrx *= 0.22;
            b.vry *= 0.25;
            b.vrz *= 0.22;
          }
        } else {
          // Gently bob downstream & sink below the brick water surface
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.z += b.vz * dt;
          b.rx += b.vrx * dt;
          b.ry += b.vry * dt;
          b.rz += b.vrz * dt;
          if (b.y < b.waterY - 0.24) {
            this.splashBricks.splice(i, 1);
          }
        }
      }
      const nB = this.splashBricks.length;
      for (let i = 0; i < nB; i++) {
        const b = this.splashBricks[i];
        const k = b.age / b.life;
        const shrink = k < 0.72 ? 1.0 : Math.max(0.01, 1.0 - (k - 0.72) / 0.28);
        _brickDummy.position.set(b.x, b.y, b.z);
        _brickDummy.rotation.set(b.rx, b.ry, b.rz);
        _brickDummy.scale.set(b.sx * shrink, b.sy * shrink, b.sz * shrink);
        _brickDummy.updateMatrix();
        bm.setMatrixAt(i, _brickDummy.matrix);
        bm.setColorAt(i, _brickCol.setHex(b.col));
      }
      bm.count = nB;
      if (nB > 0) {
        bm.instanceMatrix.needsUpdate = true;
        if (bm.instanceColor) bm.instanceColor.needsUpdate = true;
      }
      return;
    }

    // 2) Fluted splash crowns: rapid upward burst, flare outward, collapse smoothly
    for (const c of this.crowns) {
      if (!c.active) continue;
      c.age += dt;
      if (c.age < 0) continue;
      const k = c.age / c.life;
      if (k >= 1) {
        c.active = false;
        c.mesh.visible = false;
        continue;
      }
      c.mesh.visible = true;
      const rEase = 0.34 + 0.72 * (1 - Math.pow(1 - k, 2.4));
      const hEase = Math.sin(Math.min(1, k * 1.12) * Math.PI * 0.92);
      const fade = k < 0.16 ? k / 0.16 : Math.pow(1 - (k - 0.16) / 0.84, 1.45);
      c.x += flowDir[0] * flowSpeed * 0.25 * dt;
      c.z += flowDir[1] * flowSpeed * 0.25 * dt;
      c.mesh.position.set(c.x, c.y, c.z);
      c.mesh.scale.set(c.maxR * rEase, Math.max(0.05, c.maxH * hEase), c.maxR * rEase);
      c.mat.opacity = c.baseAlpha * fade;
    }

    // 3) Smooth water droplets: ballistic arc + gravity + splash-back cut
    if (this.aPos && this.aCol && this.aSize && this.dropGeo) {
      const ap = this.aPos.array as Float32Array;
      const ac = this.aCol.array as Float32Array;
      const asz = this.aSize.array as Float32Array;
      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i];
        d.age += dt;
        if (d.age >= d.life) {
          this.drops.splice(i, 1);
          continue;
        }
        const drag = Math.exp(-1.15 * dt);
        d.vx = d.vx * drag + flowDir[0] * flowSpeed * 0.15 * dt;
        d.vz = d.vz * drag + flowDir[1] * flowSpeed * 0.15 * dt;
        d.vy -= 13.8 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        if (d.vy < 0 && d.y < d.waterY - 0.12) {
          this.drops.splice(i, 1);
        }
      }
      const nDrops = this.drops.length;
      for (let i = 0; i < nDrops; i++) {
        const d = this.drops[i];
        const k = d.age / d.life;
        const fade = k < 0.10 ? k / 0.10 : Math.pow(1 - (k - 0.10) / 0.90, 1.35);
        const sz = d.size * (1.0 - 0.28 * k);
        const i3 = i * 3, i4 = i * 4, i2 = i * 2;
        ap[i3] = d.x; ap[i3 + 1] = d.y; ap[i3 + 2] = d.z;
        ac[i4] = d.r; ac[i4 + 1] = d.g; ac[i4 + 2] = d.b; ac[i4 + 3] = d.a * fade;
        asz[i2] = sz;
        asz[i2 + 1] = sz * (1.0 + Math.min(0.95, Math.abs(d.vy) * 0.14) * d.stretch);
      }
      this.dropGeo.instanceCount = nDrops;
      if (nDrops > 0) {
        dirtyRange(this.aPos, 0, nDrops * 3);
        dirtyRange(this.aCol, 0, nDrops * 4);
        dirtyRange(this.aSize, 0, nDrops * 2);
      }
    }

    // 4) Drifting eroded surface foam patches moving downstream & dissolving
    for (const f of this.foams) {
      if (!f.active) continue;
      f.age += dt;
      const k = f.age / f.life;
      if (k >= 1) {
        f.active = false;
        f.mesh.visible = false;
        continue;
      }
      f.mesh.position.x += flowDir[0] * flowSpeed * f.driftMul * dt;
      f.mesh.position.z += flowDir[1] * flowSpeed * f.driftMul * dt;
      f.mesh.rotation.y += f.spin * dt;
      const rad = f.r0 + (f.r1 - f.r0) * (1 - Math.pow(1 - k, 2.0));
      f.mesh.scale.setScalar(rad);
      const fade = k < 0.14 ? k / 0.14 : Math.pow(1 - (k - 0.14) / 0.86, 1.5);
      f.mat.opacity = f.baseAlpha * fade;
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.queuedRipples.length = 0;
    this.drops.length = 0;
    this.splashBricks.length = 0;
    this.plipCells.clear();
    this.root.parent?.remove(this.root);
    this.crownGeo?.dispose();
    this.crownTex?.dispose();
    for (const c of this.crowns) c.mat.dispose();
    this.crowns.length = 0;
    this.dropGeo?.dispose();
    this.dropMat?.dispose();
    this.dropTex?.dispose();
    this.foamGeo?.dispose();
    this.foamTex?.dispose();
    for (const f of this.foams) f.mat.dispose();
    this.foams.length = 0;
    this.brickGeo?.dispose();
    this.brickMat?.dispose();
    this.brickMesh?.dispose();
    this.brickGeo = null;
    this.brickMat = null;
    this.brickMesh = null;
  }
}

const RIVER_SUBMERGE_COL = new THREE.Color(0x0c242c);

/**
 * Gently tint and darken a fallen foe's per-actor cloned materials into deep river teal as it sinks beneath the surface.
 * Only ever called on dead foes in show.ts pitFalls() whose materials were already cloned by Actor.finish().
 */
export function tintSubmergedActor(root: THREE.Object3D, depth01: number) {
  const k = Math.max(0, Math.min(1, depth01));
  if (k <= 0.01) return;
  root.traverse(o => {
    const m = (o as THREE.Mesh).material;
    if (!m || Array.isArray(m)) return;
    if (m instanceof THREE.MeshToonMaterial || m instanceof THREE.MeshStandardMaterial) {
      if (!m.userData._origCol) m.userData._origCol = m.color.clone();
      const orig = m.userData._origCol as THREE.Color;
      m.color.copy(orig).lerp(RIVER_SUBMERGE_COL, k * 0.92);
    } else if (m instanceof THREE.ShaderMaterial && m.uniforms?.uEmissive?.value instanceof THREE.Color) {
      const em = m.uniforms.uEmissive.value as THREE.Color;
      em.setRGB(-0.42 * k, -0.26 * k, -0.18 * k);
    }
  });
}
