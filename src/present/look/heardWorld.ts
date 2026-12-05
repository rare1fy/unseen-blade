// 「听出来的世界」 (12-05 美术专项 A1): the finished frame shows only what she has heard.
// A mask in the final pass (look/post.ts), not in the scene's materials: each pixel's world position comes back from the depth
// buffer, and a small texture laid over the room's floor says how far up the world has been built at that spot. So one mask covers
// the terrain, the flora, the props, the water, the falling snow and the sky alike — baked stage packs and live-assembled rooms,
// WebGL1 included.
// Sounds are square rings ("pings": 横平竖直, they step out a block at a time) that run over the floor. The blocks a ring reaches
// come up from below in two steps and lock in with a flash, each block a beat or two apart from its neighbours; what stands on a
// block then climbs a course at a time with its top course lit. Everything moves on one beat (BEAT) — nothing fades.
// Off (HEARD.on false) the final pass skips one uniform branch and nothing here runs.
import * as THREE from 'three';

const N = 160;
/** one cell of the heard world: 6 scene voxels a side (0.42 m); a course of what stands on it is as tall */
export const HEARD_CELL = 0.42;
/** courses before a column counts as whole (8.4 m: the gate posts, the trees) */
const COURSES = 20;
/** the beat everything lands on (s): a ring's step, a block's two steps up, the stagger between blocks */
export const HEARD_BEAT = 0.07;
const SIZE = N * HEARD_CELL;
const UNHEARD = 1e9;

export const HEARDU = {
  uHeard: { value: 0 }, tHeard: { value: null as THREE.Texture | null },
  /** x0, z0 of the texture's corner; 1 / its side; a course's height */
  uHeardBox: { value: new THREE.Vector4(0, 0, 1 / SIZE, HEARD_CELL) },
  uHeardInvVP: { value: new THREE.Matrix4() }, uHeardCam: { value: new THREE.Vector3() },
  /** she herself is never hidden: x, z, radius² */
  uHeardHero: { value: new THREE.Vector3(0, 0, 0) },
  /** the sky: 0 dark .. 1 there */
  uHeardSky: { value: 0 },
  /** what lies past the texture (the far houses, the hills) is built up to this height (m); below 0 = none of it */
  uHeardFar: { value: -1 },
  /** how bright the course just laid is (1 near, less for a sweep seen from far) */
  uHeardGlow: { value: 1 },
  /** the people heard through the walls (pure red, drawn over everything): their brightness; 0 = none on screen */
  uHeardFig: { value: 0 },
  /** crisp 1-art-pixel cold moonlight silhouette rim on the north gate & outer roofs (0 = off, 1 = full moon arrived) */
  uMoonRim: { value: 0 },
  /** world Z threshold north of which high roofs/walls catch the moonlight rim */
  uMoonRimZ: { value: -11.5 },
};
export const HEARD_GLSL_DECL = `uniform float uHeard, uHeardSky, uHeardFar, uHeardGlow, uHeardFig, uMoonRim, uMoonRimZ; uniform sampler2D tHeard; uniform vec4 uHeardBox; uniform mat4 uHeardInvVP; uniform vec3 uHeardHero, uHeardCam;`;
/** in the final pass, on the graded linear colour (before the flash and sRGB). Reads c0 (the raw sample), col, vUv, tDepth */
export const HEARD_GLSL_MAIN = `
  float mhvis = 1.0;
  if (uHeard > 0.5) {
    float hz = texture2D(tDepth, vUv).x;
    vec4 hw = uHeardInvVP * vec4(vUv * 2.0 - 1.0, hz * 2.0 - 1.0, 1.0);
    vec3 hp = hw.xyz / hw.w;
    vec2 huv = (hp.xz - uHeardBox.xy) * uHeardBox.z;
    float hvis = uHeardSky; vec3 hadd = vec3(0.0);
    if (hz < 0.999995) {
      if (huv.x > 0.0 && huv.x < 1.0 && huv.y > 0.0 && huv.y < 1.0) {
        vec4 hc = texture2D(tHeard, huv);
        float htop = hc.r > 0.97 ? 1.0e4 : floor(hc.r * 21.25 + 0.5) * uHeardBox.w;   // (a course = 12 / 255)
        hvis = (hc.r > 0.002 && hp.y <= htop + 0.02) ? 1.0 : 0.0;
        vec2 hh = hp.xz - uHeardHero.xy;
        if (hp.y > 0.05 && hp.y < 2.7 && dot(hh, hh) < uHeardHero.z) hvis = 1.0;   // (she herself: always there, never lit as a block)
        else {
          // the course just laid is subtly lit (kept dimmer than the hero); the ring starts bright on beat 1 then immediately thins and dims
          if (hvis > 0.5 && hc.g > 0.002 && hp.y > htop - uHeardBox.w - 0.02) hadd += vec3(0.095, 0.135, 0.215) * (hc.g * uHeardGlow);
          if (hc.b > 0.002 && hp.y < 0.24) {
            // the ring: 240.. = the first beat (or the one great sweep), lit clearly; below that a thin dim echo line down the
            // middle of the cell — type (runs along x / along z / one of four corners) × 40 + brightness
            float lb = floor(hc.b * 255.0 + 0.5);
            if (lb >= 240.0) hadd += vec3(0.24, 0.32, 0.48) * ((lb - 240.0) / 15.0);
            else {
              float ty = floor(lb / 40.0), lv = (lb - ty * 40.0) / 39.0, on = 0.0;
              vec2 f = fract(huv * 160.0) - 0.5;
              if (ty < 0.5) on = step(abs(f.y), 0.095);
              else if (ty < 1.5) on = step(abs(f.x), 0.095);
              else {
                float sx = (ty < 2.5 || (ty > 3.5 && ty < 4.5)) ? 1.0 : -1.0, sz = ty < 3.5 ? 1.0 : -1.0;
                on = max(step(abs(f.y), 0.095) * step(-0.095, f.x * sx), step(abs(f.x), 0.095) * step(-0.095, f.y * sz));
              }
              hadd += vec3(0.11, 0.15, 0.24) * (lv * on);
            }
          }
        }
      } else hvis = step(hp.y, uHeardFar);
    }
    mhvis = hvis;
    // nothing here yet: a block on its way up may show in the gap — a dark slab one or two courses below its place
    if (hvis < 0.5) {
      vec3 hr = hp - uHeardCam;
      if (hr.y < -0.0005) {
        for (int k = 1; k <= 2; k++) {
          float lv = float(k);
          vec2 q = (uHeardCam.xz + hr.xz * ((-lv * uHeardBox.w - uHeardCam.y) / hr.y) - uHeardBox.xy) * uHeardBox.z;
          if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0 && abs(texture2D(tHeard, q).a - (1.0 - lv * 0.25)) < 0.06) {
            hadd = k == 1 ? vec3(0.095, 0.13, 0.20) : vec3(0.045, 0.065, 0.105); break;
          }
        }
      }
    }
    // Heard-exempt actors / giant hand / glowing warnings write alpha ~0.91 (>= 0.88 so occlusion pass ignores them)
    if (c0.a > 0.885 && c0.a < 0.985) { hvis = 1.0; hadd = vec3(0.0); }
    col = col * hvis + hadd;
    if (uHeardFig > 0.001 && c0.r > 0.8 && max(c0.g, c0.b) < c0.r * 0.16) col = vec3(1.0, 0.105, 0.075) * (c0.r * c0.r * uHeardFig);
  }
  if (uMoonRim > 0.001) {
    float mhz = texture2D(tDepth, vUv).x;
    if (mhz < 0.999995) {
      vec4 mhw = uHeardInvVP * vec4(vUv * 2.0 - 1.0, mhz * 2.0 - 1.0, 1.0);
      vec3 mhp = mhw.xyz / mhw.w;
      if (mhp.z < uMoonRimZ && mhp.z > uMoonRimZ - 21.0 && mhp.y > 2.65 && mhp.y < 8.8) {
        float mTop1 = step(0.08, (du - d0) / max(d0, 0.001));
        float mdu2 = lin(texture2D(tDepth, vUv + vec2(0.0, 2.0 * st.y)).r);
        float mTop2 = step(0.11, (mdu2 - d0) / max(d0, 0.001)) * 0.45;
        float mRim = clamp(max(mTop1, mTop2), 0.0, 1.0);
        float mDist = smoothstep(56.0, 34.0, d0);
        col += vec3(0.27, 0.44, 0.78) * (mRim * mDist * mhvis * uMoonRim);
      }
    }
  }
`;

interface Ping { x: number; z: number; r: number; max: number; speed: number; line: number; late: number; chunk: number; seed: number; mute: boolean; wx: number; nz: number; bold: boolean }
export interface PingOpts {
  /** how far the ring runs: half the side of the square (m) */ max: number; /** m/s */ speed?: number;
  /** the ring's own line on the floor, 0..1: the block the sound starts from lit for its first beats, then a thin line that dims as it runs out */ line?: number;
  /** the line stays a whole cell wide all the way (the one great ring) */ bold?: boolean;
  /** how unevenly the blocks follow it: each block up to this many beats late */ late?: number;
  /** start this far out */ from?: number;
  /** a block: this many cells a side (2 = 0.84 m, the usual; 4 = 1.68 m slabs for a sweep seen from far) */ chunk?: number;
  /** only the ring's line: nothing is heard by it (a sound whose place stays dark) */ mute?: boolean;
  /** only a strip this far either side of the sound in x (a road running ahead of the square) */ wx?: number;
  /** no further than this to the north (−z): the square becomes a rectangle whose north side stops there */ nz?: number;
}

const S = {
  on: false, now: 0, x0: 0, z0: 0, pending: N * N, bloom: false,
  /** courses a second */ rise: 7,
  t0: null as Float32Array | null, /** when the ring reached each block: what stands on it climbs from then (level along the ring, whatever the block's own lateness) */ g0: null as Float32Array | null, line: null as Uint8Array | null, data: null as Uint8Array | null, tex: null as THREE.DataTexture | null,
  pings: [] as Ping[],
};
export const HEARD = {
  get on() { return S.on; },
  /** let the frame's glow back in before the mask is off (the last sweep's lamps); off again at heardBegin */
  get bloom() { return S.bloom; }, set bloom(v: boolean) { S.bloom = v; },
  /** how fast what stands on a block climbs (courses a second) */
  get rise() { return S.rise; }, set rise(v: number) { S.rise = v; },
  /** blocks not yet whole (0 = the world is all there) */
  get pending() { return S.pending + (S.pings.length ? 1 : 0); },
};

/** the mask on; the texture (67 m square) centred on (cx, cz) and snapped to the block grid. Everything unheard — or, with
 *  `whole`, everything there (a set piece that starts from the plain frame and puts parts of it out: heardSnuff) */
export function heardBegin(cx: number, cz: number, whole = false) {
  if (!S.t0) { S.t0 = new Float32Array(N * N); S.g0 = new Float32Array(N * N); S.line = new Uint8Array(N * N); S.data = new Uint8Array(N * N * 4); }
  S.t0.fill(whole ? -1e6 : UNHEARD); S.g0!.fill(-1e6); S.bloom = false; S.line!.fill(0); S.data!.fill(0);
  if (!S.tex) {
    const t = new THREE.DataTexture(S.data!, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    S.tex = t;
  }
  S.tex.needsUpdate = true;
  // (snapped to 4 cells, so 2- and 4-cell blocks both sit on the same lines)
  S.x0 = Math.round((cx - SIZE / 2) / (HEARD_CELL * 4)) * HEARD_CELL * 4; S.z0 = Math.round((cz - SIZE / 2) / (HEARD_CELL * 4)) * HEARD_CELL * 4;
  S.now = 0; S.rise = 7; S.pings.length = 0; S.pending = whole ? 0 : N * N; S.on = true;
  HEARDU.tHeard.value = S.tex; HEARDU.uHeardBox.value.set(S.x0, S.z0, 1 / SIZE, HEARD_CELL);
  HEARDU.uHeardSky.value = whole ? 1 : 0; HEARDU.uHeardFar.value = whole ? 1e4 : -1; HEARDU.uHeardGlow.value = 1; HEARDU.uHeardFig.value = 0; HEARDU.uHeard.value = 1;
}
/** a sound at (x, z): a square ring steps out to `max`, the blocks it reaches are heard */
export function heardPing(x: number, z: number, o: PingOpts) {
  if (!S.on) return;
  S.pings.push({ x, z, r: o.from ?? 0, max: o.max, speed: o.speed ?? 6.5, line: o.line ?? 0.8, late: Math.max(0, Math.round(o.late ?? 3)), chunk: Math.max(1, Math.round(o.chunk ?? 2)), seed: Math.random() * 100, mute: !!o.mute, wx: o.wx ?? 1e9, nz: o.nz ?? 1e9, bold: !!o.bold });
}
/** the blocks within r of (x, z) (a square, like everything here) go dark again at once — a hand laid on the board, a lamp
 *  put out; a later ping hears them again (the sky and what lies past the texture follow uHeardSky / uHeardFar on their own) */
export function heardSnuff(x: number, z: number, r: number) {
  if (!S.on || !S.t0) return;
  const C = HEARD_CELL, t0 = S.t0;
  const ix0 = Math.max(0, Math.round((x - r - S.x0) / C)), ix1 = Math.min(N - 1, Math.round((x + r - S.x0) / C) - 1);
  const iz0 = Math.max(0, Math.round((z - r - S.z0) / C)), iz1 = Math.min(N - 1, Math.round((z + r - S.z0) / C) - 1);
  for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) t0[iz * N + ix] = UNHEARD;
}
/** every block OUTSIDE the square of half-side r centred on (x, z) goes dark at once (shrinking the heard courtyard) */
export function heardSnuffOutside(x: number, z: number, r: number) {
  if (!S.on || !S.t0) return;
  const C = HEARD_CELL, t0 = S.t0;
  const ix0 = Math.round((x - r - S.x0) / C), ix1 = Math.round((x + r - S.x0) / C) - 1;
  const iz0 = Math.round((z - r - S.z0) / C), iz1 = Math.round((z + r - S.z0) / C) - 1;
  for (let iz = 0; iz < N; iz++) {
    const outZ = iz < iz0 || iz > iz1;
    const row = iz * N;
    for (let ix = 0; ix < N; ix++) if (outZ || ix < ix0 || ix > ix1) t0[row + ix] = UNHEARD;
  }
}
/** is the block at (x, z) in place (heard and locked in)? */
export function heardAt(x: number, z: number) {
  if (!S.on || !S.t0) return true;
  const ix = Math.floor((x - S.x0) / HEARD_CELL), iz = Math.floor((z - S.z0) / HEARD_CELL);
  if (ix < 0 || iz < 0 || ix >= N || iz >= N) return HEARDU.uHeardFar.value >= 0;
  return S.now - S.t0[iz * N + ix] >= 2 * HEARD_BEAT;
}
/** whatever is still unheard comes in now, over `beats` beats (the last sweep's safety net) */
export function heardAll(beats = 3) {
  if (!S.on || !S.t0) return;
  const t0 = S.t0, g0 = S.g0!, base = Math.ceil(S.now / HEARD_BEAT) * HEARD_BEAT;
  for (let i = 0; i < t0.length; i++) if (t0[i] >= UNHEARD) { t0[i] = base + Math.floor(Math.random() * (beats + 1)) * HEARD_BEAT; g0[i] = base; }
}
/** game seconds: the rings step out, the blocks come up and climb, the texture goes up */
export function heardUpdate(dt: number) {
  if (!S.on || !S.t0 || !S.g0 || !S.line || !S.data || !S.tex) return;
  S.now += dt;
  const { t0, g0, line, data, pings, x0, z0, now } = S, C = HEARD_CELL, B = HEARD_BEAT;
  const beat = Math.ceil(now / B) * B;
  line.fill(0);
  for (let k = pings.length - 1; k >= 0; k--) {
    const p = pings[k]; p.r = Math.min(p.max, p.r + p.speed * dt);
    // (the ring is where it last stepped to: whole blocks out from the block she stands on)
    const side = p.chunk * C, rs = Math.floor(p.r / side) * side + side * 0.5;
    // (the line: the block it starts from is bright on the first beat; from the second beat out it immediately thins and dims)
    const u = p.r / p.max, first = rs <= side * 0.5 + 1e-4, fade = Math.pow(Math.max(0, 1 - u), 1.85);
    const lv = Math.round(39 * Math.min(1, p.line) * fade), a = first ? (p.line > 0 ? 240 + Math.round(15 * Math.min(1, p.line)) : 0) : lv;
    const pcx = (Math.floor((p.x - x0) / side) + 0.5) * side + x0, pcz = (Math.floor((p.z - z0) / side) + 0.5) * side + z0;
    const ix0 = Math.max(0, Math.floor((pcx - rs - x0) / C) - 1), ix1 = Math.min(N - 1, Math.ceil((pcx + rs - x0) / C) + 1);
    const iz0 = Math.max(0, Math.floor((pcz - rs - z0) / C) - 1), iz1 = Math.min(N - 1, Math.ceil((pcz + rs - z0) / C) + 1);
    const rn = Math.min(rs, Math.floor(p.nz / side) * side + side * 0.5);
    for (let iz = iz0; iz <= iz1; iz++) {
      const kz = Math.floor(iz / p.chunk), zc = (kz + 0.5) * side + z0 - pcz, zz = z0 + (iz + 0.5) * C - pcz;
      const dzc = Math.abs(zc), lim = zc < 0 ? rn : rs, dz = Math.abs(zz), limc = zz < 0 ? rn : rs;
      for (let ix = ix0; ix <= ix1; ix++) {
        const kx = Math.floor(ix / p.chunk), i = iz * N + ix, dxc = Math.abs((kx + 0.5) * side + x0 - pcx);
        if (dxc > p.wx) continue;
        // (its block's centre against the ring: a block is heard whole)
        if (!p.mute && dxc < rs && dzc < lim && t0[i] >= UNHEARD) {
          const h = Math.sin(kx * 12.9898 + kz * 78.233 + p.seed) * 43758.5453;
          t0[i] = beat + Math.floor((h - Math.floor(h)) * (p.late + 1)) * B; g0[i] = beat;
        }
        // (the line: the outermost cells of the square the ring has reached)
        if (a > 0 || p.bold) {
          const xx = x0 + (ix + 0.5) * C - pcx, dx = Math.abs(xx);
          if (dx < rs && dz < limc) {
            if (first) { if (a > line[i]) line[i] = a; }
            else {
              const ex = dx > rs - C, ez = dz > limc - C;
              if (!(ex || ez)) continue;
              if (p.bold) { const w = 240 + Math.round(15 * Math.min(1, p.line) * (1 - u * u)); if (w > line[i]) line[i] = w; }
              else if (line[i] < 240 && a > line[i] % 40) line[i] = (ex && ez ? (zz < 0 ? (xx < 0 ? 2 : 3) : (xx < 0 ? 4 : 5)) : ex ? 1 : 0) * 40 + a;
            }
          }
        }
      }
    }
    if (p.r >= p.max) pings.splice(k, 1);
  }
  let pending = 0;
  const rise = S.rise;
  for (let i = 0, j = 0; i < N * N; i++, j += 4) {
    const t = t0[i]; let R = 0, G = 0, A = 255;
    if (t >= UNHEARD) pending++;
    else {
      const e = now - t;
      if (e < 0) pending++;
      else if (e < B) { A = 128; pending++; }          // two courses down
      else if (e < 2 * B) { A = 191; pending++; }      // one down
      else { const c = 1 + Math.max(0, Math.floor((now - g0[i] - 2 * B) * rise)); if (c >= COURSES) R = 255; else { R = c * 12; G = 255; pending++; } }
    }
    data[j] = R; data[j + 1] = G; data[j + 2] = line[i]; data[j + 3] = A;
  }
  S.pending = pending; S.tex.needsUpdate = true;
}
/** called by the final pass once the scene has been drawn: this frame's camera, to get each pixel's place in the world back */
export function heardCamera(camera: THREE.Camera) {
  HEARDU.uHeardInvVP.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
  HEARDU.uHeardCam.value.setFromMatrixPosition(camera.matrixWorld);
}
/** the mask off: the frame is the plain frame again (the arrays stay for the next time; the texture goes) */
export function heardEnd() {
  S.on = false; S.pings.length = 0; HEARDU.uHeard.value = 0; HEARDU.uHeardFig.value = 0; HEARDU.uHeardSky.value = 0;
  HEARDU.tHeard.value = null; S.tex?.dispose(); S.tex = null;
}
