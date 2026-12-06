// 三层体素远景环 + 远景发光点缀 + 远景体素升烟（任务六 · 低机位天空与远景，WebGL1 / ES2015 兼容）：
//   - 层一（近中景，墙外 6~22m）：紧贴现有墙外填充，补齐屋顶、麦垄、战船、营帐、树林、崖脚，消除「一片平地」；
//   - 层二（中远景，48~92m）：2~3 个色阶的大块横平竖直剪影（宫阙双阙、白门楼城墙、连环战船与桅杆、重檐府邸、烽燧土塬、军寨连营、函谷关城）；
//   - 层三（最远地平线，115~166m）：1~2 个色阶的宽台阶山脉 / 城阙轮廓（绝不出现斜线阶梯、绝不整面封死天空、山谷处透出地平线光）；
//   - 分级雾色：每层颜色直接按比例向该关地平线雾色靠拢（层一 ~18%，层二 ~46%，层三 ~74%），不用半透明雾面片、不受 FogExp2 糊成灰板；
//   - 全 360° 地平线闭合（外环地面/水面延展至 r=215m），任何低机位朝向（西北/北/东北/正东/正西）都绝不露出世界的边；
//   - 性能极轻：全三层合并为 1 个不透明网格 + 1 个发光网格 + 1 个升烟网格（共 2~3 Draw Call，约 2000~3800 三角面，不投阴影、不进碰撞）。
import * as THREE from 'three';
import { onUpdate } from '../engine/world';
import { PLAY, AREA } from './props';
import type { Ctx, Mood } from './stage';

export type HorizonTheme =
  | 'hideout'
  | 'prologue'
  | 'hj'
  | 'ly'
  | 'xp'
  | 'wl'
  | 'wl_camp'
  | 'cx'
  | 'nr1'
  | 'nr2'
  | 'nr3'
  | 'nr4';

export interface HorizonOpts {
  theme: HorizonTheme;
  mood: Mood;
  seed?: number;
  winter?: boolean;
  /** Safe inner footprint (world metres) that Layer-1 props will never enter */
  inner?: { x0: number; x1: number; z0: number; z1: number };
  /** Ring center offset (default [0, 0]; Hideout uses [-6, 4]) */
  center?: [number, number];
  /** Scale outer radii (default 1; Hideout uses 1.18) */
  radiusScale?: number;
}

/** Preferred low-camera bearing (rad, camera azimuth FROM hero: 0 = camera South looking North, + = SE looking NW, - = SW looking NE) */
export function scenicBearingOf(locale?: string | null): { camAz: number; weight: number } {
  if (!locale) return { camAz: 0, weight: 0.35 };
  if (locale.startsWith('ly_')) return { camAz: 0.14, weight: 0.55 };   // burning palace twin towers & smoke N/NW
  if (locale.startsWith('wl_')) return { camAz: -0.20, weight: 0.55 };  // chained burning armada & moon N/NE
  if (locale.startsWith('xp_')) return { camAz: 0.16, weight: 0.50 };   // White Gate Tower & icy flood gleam N/NW
  if (locale.startsWith('hj_')) return { camAz: 0.24, weight: 0.48 };   // golden sunset sun, village & mesas N/NW
  if (locale.startsWith('cx_')) return { camAz: -0.18, weight: 0.48 };  // snow roofs, warm windows & moon N/NE
  if (locale.startsWith('nr4_')) return { camAz: 0.0, weight: 0.55 };   // Hangu Pass snow peaks & torch dragon N
  if (locale.startsWith('nr3_')) return { camAz: -0.16, weight: 0.48 }; // sprawling camp & glowing forges N/NE
  if (locale.startsWith('nr2_')) return { camAz: 0.0, weight: 0.45 };   // canyon valley opening & alchemy kilns N
  if (locale.startsWith('nr1_')) return { camAz: 0.22, weight: 0.48 };  // frontier beacons & loess mesas N/NW
  return { camAz: 0, weight: 0.35 };
}

/** Map a room locale + season/weather to its HorizonTheme. Returns null for indoor or locked prologue/cold-open scenes. */
export function themeForLocale(locale: string, o?: { season?: string; weather?: string; time?: string }): HorizonTheme | null {
  if (locale === 'cx_vault') return null; // indoor weapon vault (mood.sky is also false)
  if (locale.startsWith('hs_')) return null; // cold open (寒山坞) is user-locked and never uses generic farHorizon
  if (locale === 'hj_village' && (o?.season === 'winter' || o?.weather === 'snow')) return null; // prologue snow village is user-locked
  if (locale.startsWith('hj_')) return 'hj';
  if (locale.startsWith('ly_')) return 'ly';
  if (locale.startsWith('xp_')) return 'xp';
  if (locale === 'wl_camp') return 'wl_camp';
  if (locale.startsWith('wl_')) return 'wl';
  if (locale.startsWith('cx_')) return 'cx';
  if (locale.startsWith('nr1_')) return 'nr1';
  if (locale.startsWith('nr2_')) return 'nr2';
  if (locale.startsWith('nr3_')) return 'nr3';
  if (locale.startsWith('nr4_')) return 'nr4';
  return 'hj';
}

// ------------------------------------------------------------------ color & deterministic random helpers
function mixHex(a: number, b: number, k: number): number {
  const t = Math.max(0, Math.min(1, k));
  const r = Math.round(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t);
  const g = Math.round(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t);
  const bl = Math.round((a & 255) * (1 - t) + (b & 255) * t);
  return (r << 16) | (g << 8) | bl;
}

function scaleHex(c: number, mul: number): number {
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * mul)));
  return (f((c >> 16) & 255) << 16) | (f((c >> 8) & 255) << 8) | f(c & 255);
}

function hexToLin(hex: number): [number, number, number] {
  const srgb = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return [srgb(((hex >> 16) & 255) / 255), srgb(((hex >> 8) & 255) / 255), srgb((hex & 255) / 255)];
}

function makeRng(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ------------------------------------------------------------------ merged voxel box batch (continuous aerial perspective + soft foot mist)
const FAR_HORIZON_VS = `
attribute vec3 color;
varying vec3 vCol;
varying vec3 vWorld;
void main() {
  vCol = color;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// WebGL1 (GLSL ES 1.00) Continuous Distance Atmospheric Perspective + Soft Mountain-Foot Mist
const FAR_HORIZON_FS = `
precision highp float;
uniform vec3 uFogCol;
uniform vec2 uCenter;
varying vec3 vCol;
varying vec3 vWorld;
void main() {
  vec2 dXZ = vWorld.xz - uCenter;
  float dist = length(dXZ);
  // Continuous distance aerial perspective: farther silhouettes smoothly lose contrast and shift toward horizon sky hue!
  float aerial = 1.0 - exp(-max(0.0, dist - 18.0) * 0.0088);
  aerial = clamp(aerial, 0.0, 0.80);
  // Soft mountain-foot mist veil hugging low elevation on distant ranges (zero hard base seam!)
  float footMist = exp(-max(0.0, vWorld.y + 1.2) * 0.16) * smoothstep(28.0, 108.0, dist) * 0.52;
  vec3 col = mix(vCol, uFogCol, clamp(aerial + footMist * (1.0 - aerial), 0.0, 0.88));
  gl_FragColor = vec4(col, 1.0);
}
`;

class FarBatch {
  private pos: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];

  get count() { return this.pos.length / 3; }

  private quad(
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    hex: number,
  ) {
    const b = this.pos.length / 3;
    const [r, g, bl] = hexToLin(hex);
    this.pos.push(...p0, ...p1, ...p2, ...p3);
    this.col.push(r, g, bl, r, g, bl, r, g, bl, r, g, bl);
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }

  /** Axis-aligned 5-face voxel box (skips hidden bottom face) with directional face shading (distance perspective handled continuously in shader!). */
  box(
    cx: number, y0: number, cz: number,
    hw: number, y1: number, hd: number,
    baseHex: number,
    _fogHex: number,
    _fogT: number,
    o?: { topHex?: number; yaw?: number; flat?: boolean },
  ) {
    if (y1 <= y0 || hw <= 0 || hd <= 0) return;
    const yaw = o?.yaw ?? 0;
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const pt = (lx: number, y: number, lz: number): [number, number, number] => [
      cx + lx * cs - lz * sn,
      y,
      cz + lx * sn + lz * cs,
    ];
    const a = pt(-hw, y0, -hd), b = pt(hw, y0, -hd), c = pt(hw, y0, hd), d = pt(-hw, y0, hd);
    const e = pt(-hw, y1, -hd), f = pt(hw, y1, -hd), g = pt(hw, y1, hd), h = pt(-hw, y1, hd);

    const cTop = o?.topHex ?? scaleHex(baseHex, o?.flat ? 1.0 : 1.14);
    const cFront = baseHex;
    const cSide = o?.flat ? baseHex : scaleHex(baseHex, 0.84);
    const cBack = o?.flat ? baseHex : scaleHex(baseHex, 0.72);

    // Top (+Y)
    this.quad(e, h, g, f, cTop);
    // +Z (facing camera / South)
    this.quad(d, c, g, h, cFront);
    // -Z (North)
    this.quad(b, a, e, f, cBack);
    // -X (West)
    this.quad(a, d, h, e, cSide);
    // +X (East)
    this.quad(c, b, f, g, cSide);
  }

  /** Horizontal flat quad (ground/water collar or water gleam strip). */
  flatQuad(
    x0: number, z0: number, x1: number, z1: number, y: number,
    hex: number,
  ) {
    this.quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], hex);
  }

  /** Build single merged THREE.Mesh. */
  build(name: string, emissive = false, fogHex = 0x262c3e, center: [number, number] = [0, 0]): THREE.Mesh | null {
    if (!this.pos.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    geo.computeBoundingSphere();
    const mat: THREE.Material = emissive
      ? new THREE.MeshBasicMaterial({
          vertexColors: true,
          fog: false,
          toneMapped: true,
        })
      : new THREE.ShaderMaterial({
          vertexShader: FAR_HORIZON_VS,
          fragmentShader: FAR_HORIZON_FS,
          fog: false,
          toneMapped: true,
          uniforms: {
            uFogCol: { value: new THREE.Color(fogHex) },
            uCenter: { value: new THREE.Vector2(center[0], center[1]) },
          },
        });
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = false;
    m.receiveShadow = false;
    m.frustumCulled = false;
    m.renderOrder = emissive ? -2 : -4;
    return m;
  }
}

// ------------------------------------------------------------------ animated voxel smoke columns (single draw call)
interface SmokeSpec {
  x: number;
  y0: number;
  z: number;
  height: number;
  width: number;
  colDark: number;
  colLit: number;
  speed: number;
  seed: number;
}

const SMOKE_VS = `
attribute vec3 aOrigin; // column base (x, y0, z)
attribute vec4 aParam;  // x: phase 0..1, y: colHeight, z: baseSize, w: speed
attribute vec3 aColA;   // dark soot color
attribute vec3 aColB;   // lit / ember underside color
uniform float uTime;
varying vec3 vCol;
void main() {
  float raw = fract(aParam.x + uTime * aParam.w);
  // Crisp stepped vertical voxel rise (16 discrete steps per column height)
  float t = floor(raw * 16.0) / 16.0;
  float grow = 0.72 + t * 0.95;
  // Fade out at very top by shrinking cleanly to 0 on final step
  float cap = 1.0 - smoothstep(0.84, 1.0, raw);
  float sz = aParam.z * grow * cap;
  float driftX = floor((t * 3.8 + sin(aParam.x * 23.0 + t * 4.0) * 0.6) * 2.0) * 0.5;
  float driftZ = floor((t * 1.4) * 2.0) * 0.5;
  vec3 worldPos = aOrigin + vec3(driftX, t * aParam.y, driftZ) + position * sz;
  // Lower cubes catch fire / horizon light; upper cubes turn darker soot
  vCol = mix(aColB, aColA, clamp(t * 1.35, 0.0, 1.0));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
}
`;

const SMOKE_FS = `
precision mediump float;
varying vec3 vCol;
void main() {
  gl_FragColor = vec4(vCol, 1.0);
}
`;

function buildSmokeColumns(list: SmokeSpec[]): THREE.Mesh | null {
  if (!list.length) return null;
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const cPos = cube.attributes.position;
  const cIdx = cube.index!;
  const nv = cPos.count;

  const pos: number[] = [];
  const orig: number[] = [];
  const param: number[] = [];
  const colA: number[] = [];
  const colB: number[] = [];
  const idx: number[] = [];

  const CUBES_PER_COL = 7;
  for (const s of list) {
    const [ar, ag, ab] = hexToLin(s.colDark);
    const [br, bg, bb] = hexToLin(s.colLit);
    for (let k = 0; k < CUBES_PER_COL; k++) {
      const baseV = pos.length / 3;
      const phase = (k / CUBES_PER_COL + (s.seed * 0.137)) % 1;
      for (let i = 0; i < nv; i++) {
        pos.push(cPos.getX(i), cPos.getY(i), cPos.getZ(i));
        orig.push(s.x, s.y0, s.z);
        param.push(phase, s.height, s.width, s.speed);
        colA.push(ar, ag, ab);
        colB.push(br, bg, bb);
      }
      for (let i = 0; i < cIdx.count; i++) idx.push(baseV + cIdx.getX(i));
    }
  }
  cube.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aOrigin', new THREE.Float32BufferAttribute(orig, 3));
  geo.setAttribute('aParam', new THREE.Float32BufferAttribute(param, 4));
  geo.setAttribute('aColA', new THREE.Float32BufferAttribute(colA, 3));
  geo.setAttribute('aColB', new THREE.Float32BufferAttribute(colB, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();

  const mat = new THREE.ShaderMaterial({
    vertexShader: SMOKE_VS,
    fragmentShader: SMOKE_FS,
    fog: false,
    uniforms: { uTime: { value: 0 } },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'farVoxelSmoke';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = -3;
  onUpdate((_dt, rdt) => {
    mat.uniforms.uTime.value += rdt;
  });
  return mesh;
}

// ------------------------------------------------------------------ reusable voxel silhouette stamps
interface StampCtx {
  B: FarBatch;
  G: FarBatch;
  smokes: SmokeSpec[];
  fogHex: number;
  cx: number;
  cz: number;
  rScale: number;
  rng: () => number;
  inInner(x: number, z: number, pad?: number): boolean;
}

/** Polar placement around ring center: az=0 -> North (-Z), +PI/2 -> East (+X), -PI/2 -> West (-X). */
function polar(sc: StampCtx, az: number, r: number): [number, number] {
  const rr = r * sc.rScale;
  return [sc.cx + Math.sin(az) * rr, sc.cz - Math.cos(az) * rr];
}

/** Outer ground/water collar sealing the world edge from r=65m out to r=220m in 4 non-overlapping slabs around the inner 136x136m earth/water plane. */
function addOuterCollar(sc: StampCtx, innerHalf: number, outerHalf: number, y: number, colHex: number) {
  const cx = sc.cx, cz = sc.cz;
  const x0 = cx - outerHalf, x1 = cx + outerHalf, z0 = cz - outerHalf, z1 = cz + outerHalf;
  const ix0 = cx - innerHalf, ix1 = cx + innerHalf, iz0 = cz - innerHalf, iz1 = cz + innerHalf;
  // North, South, West, East outer collars (zero overlap with inner plane!)
  sc.B.flatQuad(x0, z0, x1, iz0, y, colHex);
  sc.B.flatQuad(x0, iz1, x1, z1, y, colHex);
  sc.B.flatQuad(x0, iz0, ix0, iz1, y, colHex);
  sc.B.flatQuad(ix1, iz0, x1, iz1, y, colHex);
}

/** Stepped horizontal-terrace voxel mountain range (wide flat mesas & vertical cliffs, ZERO diagonal stair-steps!).
 *  Leaves intentional low valley passes so the glowing horizon sky peeks through! */
function addMountainRing(
  sc: StampCtx,
  o: {
    r: number;
    count: number;
    hMin: number;
    hMax: number;
    body: number;
    top?: number;
    fogT: number;
    baseY?: number;
    /** Angles (rad) where valley passes dip lower so sun/moon/city skyline stands out */
    valleys?: number[];
    /** Snow-capped top slab thickness (m) */
    snowCap?: { col: number; thick: number };
    /** Span angle [a0, a1] in rad (default full 360: -PI..PI) */
    span?: [number, number];
  },
) {
  const [a0, a1] = o.span ?? [-Math.PI, Math.PI];
  const baseY = o.baseY ?? -2.5;
  for (let i = 0; i < o.count; i++) {
    const u = (i + 0.5) / o.count;
    const az = a0 + u * (a1 - a0) + (sc.rng() - 0.5) * 0.08;
    // Check valley dip
    let dip = 1.0;
    if (o.valleys) {
      for (const va of o.valleys) {
        const d = Math.abs(Math.atan2(Math.sin(az - va), Math.cos(az - va)));
        if (d < 0.34) dip = Math.min(dip, 0.32 + (d / 0.34) * 0.68);
      }
    }
    const r = o.r + (sc.rng() - 0.5) * 14;
    const [x, z] = polar(sc, az, r);
    const wMain = (15 + sc.rng() * 14) * sc.rScale;
    const dMain = 8 + sc.rng() * 6;
    const hTotal = (o.hMin + sc.rng() * (o.hMax - o.hMin)) * dip;

    // 3 broad stepped horizontal terraces (broad shoulder -> mid ridge -> flat summit crown)
    const h1 = hTotal * 0.44;
    const h2 = hTotal * 0.76;
    sc.B.box(x, baseY, z, wMain, h1, dMain, o.body, sc.fogHex, o.fogT, { yaw: az, topHex: o.top });
    const off2 = (sc.rng() - 0.5) * wMain * 0.36;
    const cs = Math.cos(az), sn = Math.sin(az);
    sc.B.box(x + off2 * cs, h1, z + off2 * sn, wMain * 0.64, h2, dMain * 0.78, scaleHex(o.body, 1.06), sc.fogHex, o.fogT, { yaw: az, topHex: o.top });
    if (hTotal > o.hMin * 0.75) {
      const off3 = off2 + (sc.rng() - 0.5) * wMain * 0.22;
      sc.B.box(x + off3 * cs, h2, z + off3 * sn, wMain * 0.34, hTotal, dMain * 0.56, scaleHex(o.body, 1.12), sc.fogHex, o.fogT, { yaw: az, topHex: o.top });
      if (o.snowCap) {
        sc.B.box(x + off3 * cs, hTotal, z + off3 * sn, wMain * 0.36, hTotal + o.snowCap.thick, dMain * 0.58, o.snowCap.col, sc.fogHex, o.fogT * 0.85, { yaw: az, topHex: o.snowCap.col });
        sc.B.box(x + off2 * cs, h2, z + off2 * sn, wMain * 0.65, h2 + o.snowCap.thick * 0.65, dMain * 0.80, o.snowCap.col, sc.fogHex, o.fogT * 0.88, { yaw: az, topHex: o.snowCap.col });
      }
    }
  }
}

/** Multi-tier Chinese Han-Wei roofed hall / palace / manor building silhouette. */
function addHanHall(
  sc: StampCtx,
  x: number, z: number, yaw: number,
  hw: number, hd: number, h1: number,
  o: {
    wall: number; roof: number; roofTop?: number; base?: number;
    tiers?: 1 | 2 | 3; fogT: number; baseY?: number;
    winCol?: number; fireCol?: number; broken?: boolean;
  },
) {
  const baseY = o.baseY ?? -1.5;
  const tiers = o.tiers ?? 2;
  // Stone plinth
  sc.B.box(x, baseY, z, hw + 0.6, 0.8, hd + 0.6, o.base ?? scaleHex(o.wall, 0.72), sc.fogHex, o.fogT, { yaw });
  let y = 0.8;
  let w = hw, d = hd, h = h1;
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  for (let t = 0; t < tiers; t++) {
    const cutW = o.broken && t === tiers - 1 ? w * 0.68 : w;
    sc.B.box(x, y, z, cutW, y + h, d, o.wall, sc.fogHex, o.fogT, { yaw });
    // Glowing window strip on camera-facing (+Z local) face
    if (o.winCol && h >= 2.2) {
      const nWin = Math.max(1, Math.min(4, Math.floor(cutW / 2.2)));
      for (let wi = 0; wi < nWin; wi++) {
        const lx = nWin === 1 ? 0 : (-cutW * 0.58 + (wi / (nWin - 1)) * cutW * 1.16);
        const wx = x + lx * cs - (d + 0.14) * sn;
        const wz = z + lx * sn + (d + 0.14) * cs;
        sc.G.box(wx, y + h * 0.34, wz, 0.55, y + h * 0.72, 0.14, o.winCol, o.winCol, 0, { yaw, flat: true });
      }
    }
    // Two-step overhanging eave roof
    const rw = cutW + 1.1, rd = d + 1.0;
    const rh1 = Math.max(0.7, h * 0.24);
    sc.B.box(x, y + h, z, rw, y + h + rh1, rd, o.roof, sc.fogHex, o.fogT, { yaw, topHex: o.roofTop ?? scaleHex(o.roof, 1.12) });
    sc.B.box(x, y + h + rh1, z, rw * 0.76, y + h + rh1 * 1.85, rd * 0.72, o.roof, sc.fogHex, o.fogT, { yaw, topHex: o.roofTop ?? scaleHex(o.roof, 1.18) });
    y += h + rh1 * 1.85;
    w *= 0.72;
    d *= 0.74;
    h *= 0.72;
  }
  if (o.fireCol) {
    sc.G.box(x, y - 0.8, z, hw * 0.42, y + 2.4, hd * 0.35, o.fireCol, o.fireCol, 0, { yaw, flat: true });
    sc.G.box(x + cs * hw * 0.2, y + 0.2, z + sn * hw * 0.2, hw * 0.22, y + 3.8, hd * 0.22, 0xffd060, 0xffd060, 0, { yaw, flat: true });
  }
}

/** Crenelated city wall segment + optional corner gate tower. */
function addCityWallSeg(
  sc: StampCtx,
  x: number, z: number, yaw: number,
  hw: number, hd: number, h: number,
  wallHex: number, topHex: number, fogT: number, baseY = -2.0,
) {
  sc.B.box(x, baseY, z, hw, h, hd, wallHex, sc.fogHex, fogT, { yaw, topHex });
  // Merlons along top edge
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const step = Math.max(2.4, hw * 0.28);
  for (let lx = -hw + 1.4; lx <= hw - 1.4; lx += step) {
    sc.B.box(x + lx * cs, h, z + lx * sn, 0.75, h + 1.05, hd * 0.45, wallHex, sc.fogHex, fogT, { yaw, topHex });
  }
}

/** Stepped blocky voxel tree cluster (broadleaf or snow-pine). */
function addTreeClump(
  sc: StampCtx,
  x: number, z: number, h: number, rCrown: number,
  trunkHex: number, leafHex: number, topHex: number, fogT: number, baseY = -1.2,
) {
  sc.B.box(x, baseY, z, rCrown * 0.22, h * 0.48, rCrown * 0.22, trunkHex, sc.fogHex, fogT);
  sc.B.box(x, h * 0.42, z, rCrown, h * 0.76, rCrown, leafHex, sc.fogHex, fogT, { topHex });
  sc.B.box(x, h * 0.76, z, rCrown * 0.68, h, rCrown * 0.68, scaleHex(leafHex, 1.08), sc.fogHex, fogT, { topHex });
}

/** Chained Yangtze warship silhouette (hull + deckhouse + tall mast + cross-yard + optional fire & river reflection). */
function addFarWarship(
  sc: StampCtx,
  x: number, z: number, yaw: number, scale: number,
  fogT: number, burning: boolean,
) {
  const hullW = 7.2 * scale, hullD = 2.1 * scale;
  const baseY = -0.62;
  // Tarred hull + red sheer band
  sc.B.box(x, baseY, z, hullW, 1.4 * scale, hullD, 0x1e1a1c, sc.fogHex, fogT, { yaw });
  sc.B.box(x, 1.4 * scale, z, hullW * 1.04, 1.9 * scale, hullD * 1.04, 0x6a221c, sc.fogHex, fogT, { yaw });
  // Raised stern & bow castles
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  sc.B.box(x - cs * hullW * 0.62, 1.9 * scale, z - sn * hullW * 0.62, hullW * 0.34, 3.2 * scale, hullD * 0.9, 0x262022, sc.fogHex, fogT, { yaw });
  sc.B.box(x + cs * hullW * 0.64, 1.9 * scale, z + sn * hullW * 0.64, hullW * 0.28, 2.8 * scale, hullD * 0.85, 0x262022, sc.fogHex, fogT, { yaw });
  // Midship deckhouse
  sc.B.box(x, 1.9 * scale, z, hullW * 0.42, 4.4 * scale, hullD * 0.78, burning ? 0x3c201c : 0x302624, sc.fogHex, fogT, { yaw });
  sc.B.box(x, 4.4 * scale, z, hullW * 0.48, 5.1 * scale, hullD * 0.92, 0x222630, sc.fogHex, fogT, { yaw });
  // Tall vertical mast + cross-yard + sail bar (reads unmistakably above dock walls!)
  const mastH = (15.5 + sc.rng() * 4.5) * scale;
  sc.B.box(x + cs * hullW * 0.12, 4.5 * scale, z + sn * hullW * 0.12, 0.28 * scale, mastH, 0.28 * scale, 0x261e1c, sc.fogHex, fogT, { yaw });
  sc.B.box(x + cs * hullW * 0.12, mastH * 0.72, z + sn * hullW * 0.12, 3.6 * scale, mastH * 0.72 + 0.45 * scale, 0.3 * scale, 0x342824, sc.fogHex, fogT, { yaw });
  // Secondary aft mast for richer armada forest silhouette
  sc.B.box(x - cs * hullW * 0.44, 3.0 * scale, z - sn * hullW * 0.44, 0.22 * scale, mastH * 0.74, 0.22 * scale, 0x241c1a, sc.fogHex, fogT, { yaw });
  // Furled sail or burning sail glow (rich fiery ember-orange & gold, never blown-out white-pink!)
  if (burning) {
    sc.G.box(x, 3.0 * scale, z, hullW * 0.24, 5.8 * scale, hullD * 0.38, 0xc83e0e, 0xc83e0e, 0, { yaw, flat: true });
    sc.G.box(x + cs * hullW * 0.10, 4.8 * scale, z + sn * hullW * 0.10, 0.72 * scale, 7.8 * scale, 0.38 * scale, 0xee8a1e, 0xee8a1e, 0, { yaw, flat: true });
    sc.G.box(x - cs * hullW * 0.18, 4.0 * scale, z - sn * hullW * 0.18, 0.65 * scale, 6.6 * scale, 0.36 * scale, 0xdc5e14, 0xdc5e14, 0, { yaw, flat: true });
    // Shimmering blocky fire reflection bars stretching toward the viewer on the river surface!
    const dist = Math.hypot(x - sc.cx, z - sc.cz);
    const ux = (sc.cx - x) / Math.max(1, dist), uz = (sc.cz - z) / Math.max(1, dist);
    for (let k = 0; k < 5; k++) {
      const d = (2.8 + k * 3.4) * scale;
      const rw = (2.2 - k * 0.30) * scale;
      const rx = x + ux * d, rz = z + uz * d;
      const rCol = k < 2 ? 0xe0721c : k < 4 ? 0xa83a12 : 0x642010;
      sc.G.flatQuad(rx - rw, rz - 0.55 * scale, rx + rw, rz + 0.55 * scale, -0.52, rCol);
    }
    sc.smokes.push({
      x, y0: 5.8 * scale, z, height: 18 * scale, width: 1.8 * scale,
      colDark: 0x12141c, colLit: 0x622a18, speed: 0.052 + sc.rng() * 0.022, seed: x + z,
    });
  } else {
    // Dark sail cloth bar + small warm cabin lantern
    sc.B.box(x + cs * hullW * 0.12, mastH * 0.50, z + sn * hullW * 0.12, 2.6 * scale, mastH * 0.70, 0.42 * scale, 0x3e3a36, sc.fogHex, fogT, { yaw });
    if (sc.rng() < 0.72) {
      sc.G.box(x, 2.8 * scale, z + hullD * 0.85, 0.42 * scale, 3.6 * scale, 0.25 * scale, 0xffaa3c, 0xffaa3c, 0, { yaw, flat: true });
    }
  }
}

// ------------------------------------------------------------------ per-theme 3-layer panorama builders
function buildHideoutHorizon(sc: StampCtx, winter: boolean) {
  const gCol = winter ? 0x768294 : 0x5c6442;
  addOuterCollar(sc, 64, 215, -0.22, mixHex(gCol, sc.fogHex, 0.55));
  const leaf1 = winter ? 0x4e605e : 0x486234;
  const leafTop1 = winter ? 0xc2d0e0 : 0x6c8848;
  const rock = winter ? 0x545d6e : 0x5a584e;
  const rockTop = winter ? 0x9aa8ba : 0x7a765c;

  // Layer 1 (r=44..58m): bamboo groves & limestone foothills wrapping W/NW/N/NE/E
  for (let i = 0; i < 24; i++) {
    const az = -Math.PI * 0.82 + (i / 23) * Math.PI * 1.64;
    const r = 46 + (i % 3) * 5 + sc.rng() * 4;
    const [x, z] = polar(sc, az, r);
    if (sc.inInner(x, z, 6)) continue;
    const h = 7.5 + sc.rng() * 5.0;
    addTreeClump(sc, x, z, h, 2.6 + sc.rng() * 1.6, 0x3a3228, leaf1, leafTop1, 0.18);
    if (i % 4 === 1) {
      sc.B.box(x, -1.5, z, 5.5, 4.5 + sc.rng() * 3.0, 4.5, rock, sc.fogHex, 0.20, { yaw: az, topHex: rockTop });
    }
  }

  // Layer 2 (r=72..100m): Mount Song wooded ridges, distant kiln pavilion + rising kiln smoke
  for (let i = 0; i < 18; i++) {
    const az = -Math.PI * 0.92 + (i / 17) * Math.PI * 1.84;
    const r = 74 + (i % 2) * 14 + sc.rng() * 8;
    const [x, z] = polar(sc, az, r);
    const h = 10 + sc.rng() * 8;
    sc.B.box(x, -2, z, 11 + sc.rng() * 7, h, 7, rock, sc.fogHex, 0.45, { yaw: az, topHex: leafTop1 });
    if (i % 3 === 0) addTreeClump(sc, x, z, h + 4.5, 3.8, 0x342c24, leaf1, leafTop1, 0.48, h - 1);
  }
  // Distant kiln house & shrine in NE & NW valleys with rising voxel kiln smoke
  for (const [az, r] of [[0.46, 68], [-0.58, 76]] as const) {
    const [kx, kz] = polar(sc, az, r);
    addHanHall(sc, kx, kz, az, 4.8, 3.2, 4.2, { wall: 0x625a52, roof: 0x343840, roofTop: winter ? 0xbcc8d8 : 0x525864, tiers: 1, fogT: 0.42, winCol: 0xffa848 });
    sc.smokes.push({ x: kx + 1.5, y0: 6.2, z: kz, height: 14, width: 1.8, colDark: 0x70747c, colLit: 0xa89888, speed: 0.045, seed: az * 10 });
  }

  // Layer 3 (r=126..164m): Iconic soaring Mount Song stepped limestone peaks (valleys open at N and NW for sun/moon)
  addMountainRing(sc, {
    r: 138, count: 16, hMin: 22, hMax: 44,
    body: winter ? 0x384862 : 0x3a4850, top: winter ? 0x98aec8 : 0x5c6e72,
    fogT: 0.64, valleys: [0.02, -0.55],
    snowCap: winter ? { col: 0xd0e0f0, thick: 1.8 } : undefined,
  });
}

function buildPrologueHorizon(sc: StampCtx) {
  addOuterCollar(sc, 64, 215, -0.22, mixHex(0x465268, sc.fogHex, 0.55));
  const wall = 0x5c6474, roof = 0x222836, snow = 0xc8d8ea;

  // Layer 1 (r=26..42m): Receding snow-capped Xudu suburban rooftops wrapping E/NW/N/NE/W with sparse warm windows
  for (let i = 0; i < 18; i++) {
    const az = -Math.PI * 0.78 + (i / 17) * Math.PI * 1.56;
    const r = 28 + (i % 3) * 5;
    const [x, z] = polar(sc, az, r);
    if (sc.inInner(x, z, 5.5)) continue;
    addHanHall(sc, x, z, az, 4.6 + sc.rng() * 2.2, 3.0, 3.6 + (i % 2) * 1.2, {
      wall, roof, roofTop: snow, tiers: i % 3 === 0 ? 2 : 1, fogT: 0.20,
      winCol: i % 2 === 0 ? 0xf2b050 : undefined,
    });
  }

  // Layer 2 (r=52..88m): Deep layers of snow-covered town roofs + Xudu outer city walls & gate-towers
  for (let i = 0; i < 20; i++) {
    const az = -Math.PI * 0.88 + (i / 19) * Math.PI * 1.76;
    const r = 56 + (i % 3) * 11;
    const [x, z] = polar(sc, az, r);
    addHanHall(sc, x, z, az, 6.2 + sc.rng() * 3.0, 4.2, 4.8 + (i % 3) * 1.6, {
      wall: 0x3e485c, roof: 0x1c2230, roofTop: 0x9cb0c8, tiers: i % 4 === 0 ? 2 : 1, fogT: 0.48,
      winCol: i % 3 === 0 ? 0xe49c42 : undefined,
    });
  }
  // Xudu imperial gate tower on the North-East horizon
  for (const [az, r] of [[0.28, 76], [-0.42, 82]] as const) {
    const [tx, tz] = polar(sc, az, r);
    addHanHall(sc, tx, tz, az, 8.0, 5.2, 6.8, { wall: 0x364054, roof: 0x1a2030, roofTop: 0x96acc4, tiers: 3, fogT: 0.52, winCol: 0xf4b65a });
  }

  // Layer 3 (r=118..162m): Low stepped snowy horizon ridges framing the indigo moonlit night
  addMountainRing(sc, {
    r: 132, count: 16, hMin: 10, hMax: 22,
    body: 0x1e2840, top: 0x566888, fogT: 0.74, valleys: [-0.25, 0.45],
    snowCap: { col: 0x8ea4be, thick: 1.0 },
  });
}

function buildHuangjinHorizon(sc: StampCtx) {
  // Endless autumn wheat sea stretching seamlessly to the horizon
  addOuterCollar(sc, 64, 215, -0.22, mixHex(0x8e7238, sc.fogHex, 0.50));

  // Layer 1 (r=22..38m): Golden wheat ridges, low rammed-earth walls, thatched granaries & golden autumn elms
  for (let i = 0; i < 26; i++) {
    const az = -Math.PI * 0.85 + (i / 25) * Math.PI * 1.70;
    const r = 24 + (i % 3) * 5.2;
    const [x, z] = polar(sc, az, r);
    if (sc.inInner(x, z, 4.5)) continue;
    // Wheat ridge strip
    sc.B.box(x, -0.8, z, 5.2, 1.35 + (i % 2) * 0.35, 3.4, i % 2 === 0 ? 0xb4903e : 0xa07c34, sc.fogHex, 0.16, { yaw: az, topHex: 0xd0ac50 });
    if (i % 4 === 0) {
      addTreeClump(sc, x, z, 7.2 + sc.rng() * 3.0, 2.8 + sc.rng() * 1.2, 0x4c3a2a, 0xa87c32, 0xd0a044, 0.18);
    } else if (i % 4 === 2) {
      addHanHall(sc, x, z, az, 4.2, 2.8, 3.2, { wall: 0x9c8258, roof: 0x866e3a, roofTop: 0xa88e4c, tiers: 1, fogT: 0.20 });
    }
  }

  // Layer 2 (r=50..86m): Distant autumn village rooflines, timber watchtowers, windbreak tree bands & cooking smoke
  for (let i = 0; i < 18; i++) {
    const az = -Math.PI * 0.88 + (i / 17) * Math.PI * 1.76;
    const r = 54 + (i % 3) * 11;
    const [x, z] = polar(sc, az, r);
    if (i % 3 === 0) {
      addHanHall(sc, x, z, az, 6.2 + sc.rng() * 2.5, 3.8, 4.2, {
        wall: 0x846c4c, roof: 0x5c5040, roofTop: 0x7e6e50, tiers: i % 6 === 0 ? 2 : 1, fogT: 0.44,
        winCol: i % 6 === 0 ? 0xf0a644 : undefined,
      });
      if (i % 6 === 0) {
        sc.smokes.push({ x, y0: 7.5, z, height: 15, width: 1.6, colDark: 0x7a685c, colLit: 0xc8986c, speed: 0.042, seed: i * 7 });
      }
    } else if (i % 3 === 1) {
      addTreeClump(sc, x, z, 9.5 + sc.rng() * 4.0, 4.4, 0x423224, 0x7e6432, 0xa48240, 0.46);
    } else {
      // Wide low golden wheat hillock
      sc.B.box(x, -1.5, z, 10, 3.2 + sc.rng() * 2.0, 6, 0x927642, sc.fogHex, 0.48, { yaw: az, topHex: 0xb09052 });
    }
  }

  // Layer 3 (r=114..158m): Wide stepped Loess Plateau bluffs (黄土塬) opening wide valleys to the golden-orange sunset sky!
  addMountainRing(sc, {
    r: 130, count: 15, hMin: 11, hMax: 24,
    body: 0x6e5446, top: 0x8c6e54, fogT: 0.72, valleys: [-0.42, 0.08, 0.65],
  });
}

function buildLuoyangHorizon(sc: StampCtx) {
  addOuterCollar(sc, 64, 215, -0.22, mixHex(0x281e1c, sc.fogHex, 0.50));

  // Layer 1 (r=24..40m): Charred palace wings, broken vermilion walls, rubble & glowing fires
  for (let i = 0; i < 18; i++) {
    const az = -Math.PI * 0.80 + (i / 17) * Math.PI * 1.60;
    const r = 27 + (i % 3) * 5;
    const [x, z] = polar(sc, az, r);
    if (sc.inInner(x, z, 5.5)) continue;
    const burning = i % 3 === 1;
    addHanHall(sc, x, z, az, 5.0 + sc.rng() * 2.0, 3.4, 4.0 + (i % 2) * 1.5, {
      wall: 0x5c2c24, roof: 0x242024, roofTop: 0x383236, tiers: i % 2 === 0 ? 2 : 1,
      fogT: 0.18, broken: true, fireCol: burning ? 0xf2581e : undefined,
    });
  }

  // Layer 2 (r=52..88m): Monumental shattered Han Imperial Palaces, Twin Que Gate-Towers, sheets of fire & thick rising smoke columns!
  const palaceSpots: Array<[number, number, number, number, 2 | 3, boolean]> = [
    [-0.95, 68, 9.0, 6.2, 2, true],
    [-0.48, 62, 8.5, 7.2, 3, true],
    [ 0.00, 74, 13.0, 8.4, 3, true],  // Grand burned North Imperial Palace dead-ahead
    [ 0.44, 64, 8.5, 7.0, 3, true],
    [ 0.92, 70, 9.5, 6.0, 2, false],
    [-1.45, 64, 8.0, 5.5, 2, true],
    [ 1.45, 66, 8.0, 5.5, 2, true],
  ];
  for (const [az, r, hw, h1, tiers, fire] of palaceSpots) {
    const [x, z] = polar(sc, az, r);
    addHanHall(sc, x, z, az, hw, 5.2, h1, {
      wall: 0x362220, roof: 0x1c181c, roofTop: 0x2e282a, tiers, fogT: 0.42,
      broken: true, fireCol: fire ? 0xe84c1c : undefined,
    });
    if (fire) {
      sc.smokes.push({
        x, y0: h1 * 1.5, z, height: 32, width: 2.3,
        colDark: 0x121014, colLit: 0x9c3818, speed: 0.055 + sc.rng() * 0.018, seed: az * 19,
      });
    }
  }
  // Broken outer city walls & blazing fire sea strips between palaces
  for (let i = 0; i < 16; i++) {
    const az = -Math.PI * 0.92 + (i / 15) * Math.PI * 1.84;
    const [x, z] = polar(sc, az, 58 + (i % 2) * 14);
    addCityWallSeg(sc, x, z, az, 8.5, 2.4, 6.5 + (i % 3) * 1.5, 0x2e2424, 0x3e3230, 0.44);
    if (i % 2 === 0 && Math.abs(az) < 1.65) {
      // Broad blocky sheet of fire behind the ruined ramparts
      const [fx, fz] = polar(sc, az, 78);
      sc.G.box(fx, 0.0, fz, 7.5, 4.5 + sc.rng() * 3.8, 2.2, 0xd8461a, 0xd8461a, 0, { yaw: az, flat: true });
      sc.G.box(fx, 2.2, fz, 4.2, 6.8 + sc.rng() * 3.2, 1.4, 0xff9a36, 0xff9a36, 0, { yaw: az, flat: true });
    }
  }

  // Layer 3 (r=118..160m): Distant charred imperial skyline & Mangshan mountain silhouettes backlit by red-orange sky
  addMountainRing(sc, {
    r: 134, count: 15, hMin: 12, hMax: 24,
    body: 0x221618, top: 0x342020, fogT: 0.68, valleys: [-0.24, 0.22],
  });
}

function buildXiapiHorizon(sc: StampCtx) {
  // Vast cold flooded icy river sheet extending to r=215m
  addOuterCollar(sc, 70, 215, -0.53, mixHex(0x1c2c38, sc.fogHex, 0.42));

  // Iconic cold luminous flooded water-horizon gleam line (淹了的城外水面一条冷的亮线)
  for (let i = 0; i < 24; i++) {
    const az = -Math.PI * 0.85 + (i / 23) * Math.PI * 1.70;
    const [gx, gz] = polar(sc, az, 108);
    const cs = Math.cos(az), sn = Math.sin(az);
    const w = 13.5;
    sc.G.box(gx, -0.50, gz, w, -0.34, 4.8, 0x8ea8b8, 0x8ea8b8, 0, { yaw: az, flat: true });
    if (i % 2 === 0) {
      sc.G.box(gx + cs * 2.0, -0.46, gz + sn * 2.0, w * 0.65, -0.28, 2.2, 0xb8cedc, 0xb8cedc, 0, { yaw: az, flat: true });
    }
  }

  // Layer 1 (r=24..40m): Flooded white-plaster canal houses & submerged bare willows
  for (let i = 0; i < 16; i++) {
    const az = -Math.PI * 0.78 + (i / 15) * Math.PI * 1.56;
    const r = 28 + (i % 3) * 4.5;
    const [x, z] = polar(sc, az, r);
    if (sc.inInner(x, z, 5.5)) continue;
    addHanHall(sc, x, z, az, 4.4, 3.0, 3.8 + (i % 2) * 1.1, {
      wall: 0x7c8a96, roof: 0x262e38, roofTop: 0xb6c6d4, tiers: 1, fogT: 0.20, baseY: -1.6,
    });
  }

  // Layer 2 (r=54..88m): Monumental Xiapi City Wall & White Gate Tower (白门楼) rising from the floodwater!
  for (let i = 0; i < 14; i++) {
    const az = -Math.PI * 0.82 + (i / 13) * Math.PI * 1.64;
    // Leave floodwater vistas open on E/W-N flanks so the cold gleaming water line shines clearly!
    if (Math.abs(az - 0.62) < 0.22 || Math.abs(az + 0.68) < 0.22) continue;
    const [x, z] = polar(sc, az, 64 + (i % 2) * 8);
    addCityWallSeg(sc, x, z, az, 9.5, 2.8, 7.6, 0x424f5c, 0x98aab8, 0.46, -1.8);
  }
  // White Gate Tower (白门楼) grand silhouette slightly NW-North + flanking corner gate towers
  for (const [az, r, hw, h1, tiers] of [
    [-0.14, 66, 11.5, 8.2, 3],
    [ 0.88, 72, 7.5,  6.4, 2],
    [-0.95, 74, 7.5,  6.4, 2],
  ] as Array<[number, number, number, number, 2 | 3]>) {
    const [x, z] = polar(sc, az, r);
    addHanHall(sc, x, z, az, hw, 5.4, h1, {
      wall: 0x627280, roof: 0x242c36, roofTop: 0xadc0d0, tiers, fogT: 0.46, baseY: -1.8,
      winCol: 0x9eb8cc,
    });
  }

  // Layer 3 (r=126..165m): Low cold misty snow-dusted hills behind the flooded lake horizon
  addMountainRing(sc, {
    r: 142, count: 14, hMin: 9, hMax: 19,
    body: 0x3b4958, top: 0x7c8fa0, fogT: 0.76, valleys: [-0.62, 0.0, 0.58],
    snowCap: { col: 0xa4b8c8, thick: 0.9 },
  });
}

function buildWulinHorizon(sc: StampCtx, isCamp: boolean) {
  // Vast ink-blue Yangtze River sheet extending out to r=215m (or dark muddy shore for wl_camp south/flanks)
  addOuterCollar(sc, 68, 215, -0.58, mixHex(isCamp ? 0x141d28 : 0x0a1728, sc.fogHex, 0.35));

  // Layer 1 (r=26..44m): Moored Cao Wei warships on N/NW/NE/E/W (or camp tents/palisades on wl_camp flanks)
  for (let i = 0; i < 12; i++) {
    const az = -Math.PI * 0.78 + (i / 11) * Math.PI * 1.56;
    const r = 30 + (i % 3) * 5.5;
    const [x, z] = polar(sc, az, r);
    if (sc.inInner(x, z, 6.0)) continue;
    if (isCamp && Math.abs(az) > 0.75) {
      // Dry-land camp tents & watchtower on camp flanks
      sc.B.box(x, -1, z, 3.8, 3.2, 2.8, 0x7a7468, sc.fogHex, 0.22, { yaw: az, topHex: 0x9a9486 });
      sc.B.box(x, 3.2, z, 2.4, 4.4, 1.8, 0x8c8678, sc.fogHex, 0.22, { yaw: az });
    } else {
      addFarWarship(sc, x, z, az + Math.PI * 0.5 + (i % 2 ? 0.12 : -0.12), 0.78, 0.18, i % 4 === 1);
    }
  }

  // Layer 2 (r=54..96m): Endless chained fleet armada (18 warships & tall masts across the entire river horizon, with glowing fire reflections on water!)
  for (let i = 0; i < 18; i++) {
    const az = -Math.PI * 0.86 + (i / 17) * Math.PI * 1.72;
    const row = i % 2;
    const r = (row === 0 ? 58 : 82) + (sc.rng() - 0.5) * 8;
    const [x, z] = polar(sc, az, r);
    const burning = i % 3 === 1 || (Math.abs(az - 0.15) < 0.35 && row === 0);
    addFarWarship(sc, x, z, az + Math.PI * 0.5 + (sc.rng() - 0.5) * 0.25, row === 0 ? 1.05 : 1.25, row === 0 ? 0.40 : 0.54, burning);
  }

  // Layer 3 (r=126..166m): Distant brooding Red Cliff (赤壁) & opposite riverbank hills across the Yangtze
  addMountainRing(sc, {
    r: 144, count: 15, hMin: 11, hMax: 23,
    body: 0x161b2c, top: 0x2c2638, fogT: 0.74, valleys: [-0.35, 0.22],
  });
}

function buildCuiHorizon(sc: StampCtx) {
  addOuterCollar(sc, 64, 215, -0.22, mixHex(0x465266, sc.fogHex, 0.52));

  // Layer 1 (r=26..42m): Deep aristocratic Cui Manor wings — moonlit plaster, crimson lacquer eaves, heavy snow-capped black roofs, delicate warm windows & lanterns
  for (let i = 0; i < 16; i++) {
    const az = -Math.PI * 0.78 + (i / 15) * Math.PI * 1.56;
    const r = 30 + (i % 3) * 5.2;
    const [x, z] = polar(sc, az, r);
    if (sc.inInner(x, z, 6.0)) continue;
    addHanHall(sc, x, z, az, 4.8, 3.2, 3.8 + (i % 2) * 1.1, {
      wall: 0x5c6678, roof: 0x1c222e, roofTop: 0x9cb0c8, tiers: i % 2 === 0 ? 2 : 1,
      fogT: 0.24, winCol: 0xeba040,
    });
    // Crimson lacquer eave lantern accent
    if (i % 2 === 0) {
      sc.G.box(x, 3.5, z, 0.36, 4.2, 0.36, 0xd83e24, 0xd83e24, 0, { flat: true });
    }
  }

  // Layer 2 (r=52..88m): Layered multi-courtyard manor rooflines stepping back + distant Xudu City Gate-Towers
  for (let i = 0; i < 18; i++) {
    const az = -Math.PI * 0.88 + (i / 17) * Math.PI * 1.76;
    const r = 54 + (i % 3) * 12;
    const [x, z] = polar(sc, az, r);
    const isTower = i === 6 || i === 11;
    addHanHall(sc, x, z, az, isTower ? 8.8 : 6.4, isTower ? 5.2 : 4.0, isTower ? 7.4 : 4.8, {
      wall: isTower ? 0x485266 : 0x586274, roof: 0x1c222e, roofTop: 0xadc0d6,
      tiers: isTower ? 3 : (i % 3 === 0 ? 2 : 1), fogT: 0.45,
      winCol: isTower || i % 2 === 0 ? 0xf2ad4c : undefined,
    });
  }

  // Layer 3 (r=118..162m): Xudu distant ramparts & snow-dusted stepped winter hills
  addMountainRing(sc, {
    r: 134, count: 15, hMin: 11, hMax: 23,
    body: 0x1c2538, top: 0x546884, fogT: 0.74, valleys: [-0.20, 0.32],
    snowCap: { col: 0x98aec8, thick: 1.0 },
  });
}

function buildNr1Horizon(sc: StampCtx) {
  // Dry bone-tan wind-swept northern steppe extending to horizon
  addOuterCollar(sc, 64, 215, -0.22, mixHex(0x8e8676, sc.fogHex, 0.52));

  // Layer 1 (r=24..40m): Rammed-earth post-station walls, wooden watch-posts, dry scrub mounds & courier road stretching away
  for (let i = 0; i < 16; i++) {
    const az = -Math.PI * 0.80 + (i / 15) * Math.PI * 1.60;
    if (Math.abs(az) < 0.16) continue; // Keep North courier road vista wide open!
    const r = 27 + (i % 3) * 5;
    const [x, z] = polar(sc, az, r);
    if (sc.inInner(x, z, 5.5)) continue;
    sc.B.box(x, -1.2, z, 5.6, 3.6 + (i % 2) * 1.6, 3.2, 0x867a66, sc.fogHex, 0.20, { yaw: az, topHex: 0xa69a84 });
  }
  // Pale dirt courier road stretching straight North from arena into the loess canyon
  for (let d = 22; d <= 120; d += 12) {
    const [rx, rz] = polar(sc, 0.04 * Math.sin(d * 0.04), d);
    sc.B.flatQuad(rx - 3.6, rz - 6.5, rx + 3.6, rz + 6.5, -0.06, mixHex(0xb4aa96, sc.fogHex, Math.min(0.75, d / 140)));
  }

  // Layer 2 (r=52..88m): Dramatic stepped Loess Plateau cliffs (黄土塬台阶断面) + 3 frontier beacon towers (烽燧) with rising smoke!
  for (let i = 0; i < 14; i++) {
    const az = -Math.PI * 0.88 + (i / 13) * Math.PI * 1.76;
    if (Math.abs(az) < 0.14) continue;
    const r = 56 + (i % 2) * 16;
    const [x, z] = polar(sc, az, r);
    const h = 8.5 + (i % 3) * 3.8;
    // Sharp vertical loess cliff with flat plateau top
    sc.B.box(x, -2, z, 11.5, h, 7.5, 0x8c806c, sc.fogHex, 0.46, { yaw: az, topHex: 0xaca08a });
    sc.B.box(x, h, z, 7.2, h + 3.2, 5.2, 0x988c78, sc.fogHex, 0.46, { yaw: az, topHex: 0xb6aa94 });
  }
  // 3 Frontier Beacon Towers (烽燧) standing proudly on mesas
  for (const [az, r] of [[-0.36, 60], [0.42, 68], [-1.15, 66]] as const) {
    const [bx, bz] = polar(sc, az, r);
    sc.B.box(bx, -1.5, bz, 4.4, 7.5, 4.4, 0x7c705e, sc.fogHex, 0.44, { yaw: az, topHex: 0x9a8e7a });
    sc.B.box(bx, 7.5, bz, 3.2, 13.8, 3.2, 0x867a68, sc.fogHex, 0.44, { yaw: az, topHex: 0xa49884 });
    sc.B.box(bx, 13.8, bz, 3.6, 15.0, 3.6, 0x62584c, sc.fogHex, 0.44, { yaw: az });
    sc.G.box(bx, 15.0, bz, 1.1, 16.4, 1.1, 0xe87830, 0xe87830, 0, { yaw: az, flat: true });
    sc.smokes.push({ x: bx, y0: 16.2, z: bz, height: 18, width: 2.2, colDark: 0x6c6862, colLit: 0xa69c8e, speed: 0.055, seed: az * 13 });
  }

  // Layer 3 (r=115..160m): Vast pale sandy loess plateau silhouettes receding into wind-sand haze
  addMountainRing(sc, {
    r: 132, count: 14, hMin: 12, hMax: 24,
    body: 0x7e7a70, top: 0x9e988c, fogT: 0.74, valleys: [0.0, -0.48, 0.55],
  });
}

function buildNr2Horizon(sc: StampCtx) {
  addOuterCollar(sc, 64, 215, -0.22, mixHex(0x182b22, sc.fogHex, 0.52));

  // Layer 1 (r=24..40m): Terraced herb beds, bamboo drying sheds, mossy cliff bases & glowing jade poison vents
  for (let i = 0; i < 18; i++) {
    const az = -Math.PI * 0.80 + (i / 17) * Math.PI * 1.60;
    const r = 27 + (i % 3) * 4.8;
    const [x, z] = polar(sc, az, r);
    if (sc.inInner(x, z, 5.5)) continue;
    if (Math.abs(az) > 0.70) {
      // Rising valley cliff walls enclosing East & West sides
      sc.B.box(x, -1.5, z, 6.2, 6.5 + (i % 3) * 2.5, 4.8, 0x263c32, sc.fogHex, 0.22, { yaw: az, topHex: 0x3c5c4a });
    } else {
      // Terraced herb plots & wooden drying racks in the valley floor
      sc.B.box(x, -1.0, z, 5.0, 2.2 + (i % 2) * 1.0, 3.4, 0x2e4638, sc.fogHex, 0.20, { yaw: az, topHex: 0x466e4c });
      if (i % 3 === 0) {
        sc.G.box(x, 2.2, z, 1.4, 2.7, 1.2, 0x4ae880, 0x4ae880, 0, { yaw: az, flat: true });
      }
    }
  }

  // Layer 2 (r=52..88m): Steep gorge cliffs flanking E/W + misty hillside pill-kiln pavilions with emerald glow & rising green-gray smoke
  for (let i = 0; i < 16; i++) {
    const az = -Math.PI * 0.88 + (i / 15) * Math.PI * 1.76;
    const r = 56 + (i % 2) * 14;
    const [x, z] = polar(sc, az, r);
    const isFlank = Math.abs(az) > 0.52;
    const h = isFlank ? 14 + (i % 3) * 5.0 : 6.5 + (i % 2) * 3.0;
    sc.B.box(x, -2, z, 10.5, h, 7.0, 0x1e362c, sc.fogHex, 0.46, { yaw: az, topHex: 0x345a46 });
  }
  for (const [az, r] of [[-0.26, 62], [0.30, 68], [-0.82, 66]] as const) {
    const [kx, kz] = polar(sc, az, r);
    addHanHall(sc, kx, kz, az, 5.8, 3.8, 4.8, {
      wall: 0x284036, roof: 0x1a2824, roofTop: 0x385848, tiers: 2, fogT: 0.44, winCol: 0x52f08a,
    });
    sc.smokes.push({
      x: kx, y0: 9.8, z: kz, height: 18, width: 2.4,
      colDark: 0x203a2e, colLit: 0x4ea870, speed: 0.048, seed: az * 21,
    });
  }

  // Layer 3 (r=116..160m): Towering misty canyon walls framing the narrow northern valley pass
  addMountainRing(sc, {
    r: 132, count: 16, hMin: 15, hMax: 32,
    body: 0x142820, top: 0x2a4c3c, fogT: 0.74, valleys: [0.0],
  });
}

function buildNr3Horizon(sc: StampCtx) {
  addOuterCollar(sc, 64, 215, -0.22, mixHex(0x262428, sc.fogHex, 0.48));

  // Layer 1 (r=24..40m): Iron camp timber stockades, military tents, banners & glowing forge braziers
  for (let i = 0; i < 18; i++) {
    const az = -Math.PI * 0.80 + (i / 17) * Math.PI * 1.60;
    const r = 27 + (i % 3) * 4.8;
    const [x, z] = polar(sc, az, r);
    if (sc.inInner(x, z, 5.5)) continue;
    // Military tent silhouette (stepped roof + red/gold banner pole)
    sc.B.box(x, -1.0, z, 4.2, 2.8, 3.2, 0x42444e, sc.fogHex, 0.18, { yaw: az, topHex: 0x5c606c });
    sc.B.box(x, 2.8, z, 2.8, 4.2, 2.2, 0x4c4e58, sc.fogHex, 0.18, { yaw: az, topHex: 0x686c78 });
    if (i % 3 === 0) {
      // Banner pole + iron-gold flag
      sc.B.box(x + 2.4, 0, z, 0.22, 8.2, 0.22, 0x2a2c32, sc.fogHex, 0.18);
      sc.B.box(x + 3.4, 5.6, z, 1.1, 7.8, 0.2, 0x8e2c22, sc.fogHex, 0.18, { topHex: 0xc29238 });
    }
    if (i % 4 === 1) {
      sc.G.box(x, 0.6, z + 2.0, 0.75, 1.8, 0.75, 0xff822c, 0xff822c, 0, { flat: true });
    }
  }

  // Layer 2 (r=52..88m): Sprawling sea of camp tents, tall watchtowers (望楼), roaring iron-forges & smoke stacks!
  for (let i = 0; i < 20; i++) {
    const az = -Math.PI * 0.88 + (i / 19) * Math.PI * 1.76;
    const r = 54 + (i % 3) * 11;
    const [x, z] = polar(sc, az, r);
    if (i % 5 === 2) {
      // Tall military watchtower (望楼)
      sc.B.box(x, -1.5, z, 3.4, 11.5, 3.4, 0x32343e, sc.fogHex, 0.44, { yaw: az });
      sc.B.box(x, 11.5, z, 4.6, 13.4, 4.6, 0x242630, sc.fogHex, 0.44, { yaw: az, topHex: 0x5c4a2e });
      sc.G.box(x, 9.6, z, 2.4, 11.0, 2.4, 0xff9438, 0xff9438, 0, { yaw: az, flat: true });
    } else if (i % 5 === 4) {
      // Roaring iron-forge chimney & furnace mouth glowing deep fiery orange
      sc.B.box(x, -1.5, z, 5.8, 6.2, 4.4, 0x2a2c34, sc.fogHex, 0.44, { yaw: az });
      sc.B.box(x, 6.2, z, 2.0, 12.8, 2.0, 0x22242c, sc.fogHex, 0.44, { yaw: az });
      sc.G.box(x, 1.2, z + 2.4, 2.4, 4.5, 0.9, 0xd84c14, 0xd84c14, 0, { yaw: az, flat: true });
      sc.G.box(x, 12.8, z, 1.2, 14.2, 1.2, 0xe87a1c, 0xe87a1c, 0, { yaw: az, flat: true });
      sc.smokes.push({
        x, y0: 13.8, z, height: 22, width: 2.2,
        colDark: 0x1a1c24, colLit: 0xa4421c, speed: 0.06, seed: i * 11,
      });
    } else {
      // Camp tent cluster + banner
      sc.B.box(x, -1.5, z, 6.8, 4.8, 4.4, 0x363842, sc.fogHex, 0.46, { yaw: az, topHex: 0x4e5260 });
      sc.B.box(x, 4.8, z, 4.2, 6.8, 3.0, 0x3e404c, sc.fogHex, 0.46, { yaw: az });
    }
  }

  // Layer 3 (r=118..162m): Grim iron-dark mountain ramparts backlit by fiery camp furnace glow
  addMountainRing(sc, {
    r: 134, count: 15, hMin: 12, hMax: 25,
    body: 0x1c1e28, top: 0x323442, fogT: 0.72, valleys: [-0.28, 0.24],
  });
}

function buildNr4Horizon(sc: StampCtx) {
  addOuterCollar(sc, 64, 215, -0.22, mixHex(0x4c5d78, sc.fogHex, 0.50));

  // Layer 1 (r=24..40m): Snow-capped obsidian pass bastions & dark alpine snow-pines
  for (let i = 0; i < 16; i++) {
    const az = -Math.PI * 0.80 + (i / 15) * Math.PI * 1.60;
    const r = 27 + (i % 3) * 4.8;
    const [x, z] = polar(sc, az, r);
    if (sc.inInner(x, z, 5.5)) continue;
    if (i % 2 === 0) {
      addTreeClump(sc, x, z, 8.2 + sc.rng() * 3.0, 2.5, 0x282c36, 0x243648, 0xc8daf0, 0.18);
    } else {
      addCityWallSeg(sc, x, z, az, 5.2, 2.2, 4.6, 0x2c3448, 0xc8daf0, 0.20, -1.5);
    }
  }

  // Layer 2 (r=54..92m): Grand Hangu Pass Fortress & Great Wall snaking along mountain ridges + unmistakable "火把的长龙" (28 warm amber torches)!
  const wallN = 28;
  for (let i = 0; i < wallN; i++) {
    const az = -Math.PI * 0.86 + (i / (wallN - 1)) * Math.PI * 1.72;
    const r = 64 + Math.abs(Math.sin(az * 1.4)) * 18;
    const [x, z] = polar(sc, az, r);
    // Sleek climbing ridge wall that leaves the majestic Layer-3 snow peaks soaring cleanly above!
    const climb = Math.min(1.0, Math.abs(az) / 0.95);
    const ridgeY = 3.8 + climb * 9.8 + Math.sin(az * 4.5) * 1.4;
    addCityWallSeg(sc, x, z, az, 5.2, 2.0, ridgeY + 3.2, 0x24324c, 0xc8dcf4, 0.42, -2.5);
    // Iconic warm amber-orange torch dragon marching along the mountain pass wall!
    sc.G.box(x, ridgeY + 3.6, z, 0.50, ridgeY + 5.1, 0.50, 0xe26e16, 0xe26e16, 0, { flat: true });
    sc.G.box(x, ridgeY + 4.7, z, 0.34, ridgeY + 5.7, 0.34, 0xf6b638, 0xf6b638, 0, { flat: true });
    // Snow-roofed mountain pass gatehouses along the climbing wall
    if (i === 7 || i === 13 || i === 14 || i === 20) {
      addHanHall(sc, x, z, az, 5.8, 3.6, 4.6, {
        wall: 0x24324c, roof: 0x1a2438, roofTop: 0xd6e8fa, tiers: 2, fogT: 0.40, baseY: ridgeY - 1,
        winCol: 0xefa844,
      });
    }
  }

  // Layer 3 (r=118..166m): Towering stepped snow-capped Hangu alpine peaks soaring ABOVE the Great Wall!
  addMountainRing(sc, {
    r: 134, count: 16, hMin: 24, hMax: 46,
    body: 0x243a60, top: 0x98b4d8, fogT: 0.64, valleys: [-0.06, 0.06],
    snowCap: { col: 0xdceaf8, thick: 3.0 },
  });
}

// ------------------------------------------------------------------ public entry point
export function attachFarHorizon(c: Ctx, opts: HorizonOpts) {
  const md = opts.mood;
  if (!md.sky) return;

  const [cx, cz] = opts.center ?? [0, 0];
  const inner = opts.inner ?? {
    x0: Math.min(PLAY.x0, AREA.x0) - 3,
    x1: Math.max(PLAY.x1, AREA.x1) + 3,
    z0: Math.min(PLAY.z0, AREA.z0) - 4,
    z1: Math.max(PLAY.z1, AREA.z1) + 3,
  };
  // Use skyHor blended slightly with fog as our clean atmospheric horizon tint for stepped depth separation
  const fogHex = mixHex(md.skyHor ?? md.fog, md.fog, 0.35);

  const sc: StampCtx = {
    B: new FarBatch(),
    G: new FarBatch(),
    smokes: [],
    fogHex,
    cx,
    cz,
    rScale: opts.radiusScale ?? 1,
    rng: makeRng(opts.seed ?? 20261205),
    inInner(x: number, z: number, pad = 4) {
      return x > inner.x0 - pad && x < inner.x1 + pad && z > inner.z0 - pad && z < inner.z1 + pad;
    },
  };

  switch (opts.theme) {
    case 'hideout':  buildHideoutHorizon(sc, !!opts.winter); break;
    case 'prologue': buildPrologueHorizon(sc); break;
    case 'hj':       buildHuangjinHorizon(sc); break;
    case 'ly':       buildLuoyangHorizon(sc); break;
    case 'xp':       buildXiapiHorizon(sc); break;
    case 'wl':       buildWulinHorizon(sc, false); break;
    case 'wl_camp':  buildWulinHorizon(sc, true); break;
    case 'cx':       buildCuiHorizon(sc); break;
    case 'nr1':      buildNr1Horizon(sc); break;
    case 'nr2':      buildNr2Horizon(sc); break;
    case 'nr3':      buildNr3Horizon(sc); break;
    case 'nr4':      buildNr4Horizon(sc); break;
  }

  const opaque = sc.B.build(`farHorizon_${opts.theme}`, false, fogHex, [cx, cz]);
  if (opaque) c.add(opaque);

  const glow = sc.G.build(`farHorizonGlow_${opts.theme}`, true, fogHex, [cx, cz]);
  if (glow) c.add(glow);

  // Task 15: do not emit floating 3D sky smoke cubes (`farVoxelSmoke`) on far horizon rings
  void buildSmokeColumns;
}
