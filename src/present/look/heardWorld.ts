// 「听出来的世界」 (12-05 美术专项 A1): the finished frame shows only what she has heard.
// A mask in the final pass (look/post.ts), not in the scene's materials: each pixel's world position comes back from the depth
// buffer, and a small texture laid over the room's floor says how far up the world has been built at that spot. So one mask covers
// the terrain, the flora, the props, the water, the falling snow and the sky alike — baked stage packs and live-assembled rooms,
// WebGL1 included. Sounds are rings ("pings") that run out over the floor; the blocks they reach come in a moment later, each a
// little late or early, and what stands on them climbs a course at a time with its top course lit.
// Off (HEARD.on false) the final pass skips one uniform branch and nothing here runs.
import * as THREE from 'three';

const N = 160;
/** one block of the heard world: 6 scene voxels a side (0.42 m) — the floor comes in squares, what stands on it in courses as tall */
export const HEARD_CELL = 0.42;
/** courses before a column counts as whole (8.4 m: the gate posts, the trees) */
const COURSES = 20;
const SIZE = N * HEARD_CELL;
const UNHEARD = 1e9;

export const HEARDU = {
  uHeard: { value: 0 }, tHeard: { value: null as THREE.Texture | null },
  /** x0, z0 of the texture's corner; 1 / its side; a course's height */
  uHeardBox: { value: new THREE.Vector4(0, 0, 1 / SIZE, HEARD_CELL) },
  uHeardInvVP: { value: new THREE.Matrix4() },
  /** she herself is never hidden: x, z, radius² */
  uHeardHero: { value: new THREE.Vector3(0, 0, 0) },
  /** the sky and whatever lies past the texture: 0 dark .. 1 there */
  uHeardSky: { value: 0 },
  /** the people heard through the walls (pure red, drawn over everything): their brightness; 0 = none on screen */
  uHeardFig: { value: 0 },
};
export const HEARD_GLSL_DECL = `uniform float uHeard, uHeardSky, uHeardFig; uniform sampler2D tHeard; uniform vec4 uHeardBox; uniform mat4 uHeardInvVP; uniform vec3 uHeardHero;`;
/** in the final pass, on the graded linear colour (before the flash and sRGB). Reads c0 (the raw sample), col, vUv, tDepth */
export const HEARD_GLSL_MAIN = `
  if (uHeard > 0.5) {
    float hz = texture2D(tDepth, vUv).x;
    vec4 hw = uHeardInvVP * vec4(vUv * 2.0 - 1.0, hz * 2.0 - 1.0, 1.0);
    vec3 hp = hw.xyz / hw.w;
    vec2 huv = (hp.xz - uHeardBox.xy) * uHeardBox.z;
    float hvis = uHeardSky; vec3 hadd = vec3(0.0);
    if (hz < 0.999995 && huv.x > 0.0 && huv.x < 1.0 && huv.y > 0.0 && huv.y < 1.0) {
      vec4 hc = texture2D(tHeard, huv);
      float htop = hc.r > 0.97 ? 1.0e4 : floor(hc.r * 21.25 + 0.5) * uHeardBox.w;   // (a course = 12 / 255)
      float seen = (hc.r > 0.002 && hp.y <= htop + 0.02) ? 1.0 : 0.0;
      // the course just laid is lit; the ring of the sound itself runs over the floor, heard or not
      if (seen > 0.5 && hc.g > 0.002 && hp.y > htop - uHeardBox.w - 0.02) hadd += vec3(0.26, 0.34, 0.50) * hc.g;
      if (hc.b > 0.002 && hp.y < 0.24) hadd += vec3(0.34, 0.43, 0.62) * hc.b;
      hvis = seen;
      vec2 hh = hp.xz - uHeardHero.xy;
      if (hp.y > 0.05 && hp.y < 2.7 && dot(hh, hh) < uHeardHero.z) hvis = 1.0;
    }
    col = col * hvis + hadd;
    if (uHeardFig > 0.001 && c0.r > 0.8 && max(c0.g, c0.b) < c0.r * 0.16) col = vec3(1.0, 0.105, 0.075) * (c0.r * c0.r * uHeardFig);
  }
`;

interface Ping { x: number; z: number; r: number; max: number; speed: number; line: number; jitter: number; chunk: number; seed: number }
export interface PingOpts { /** how far the ring runs (m) */ max: number; /** m/s */ speed?: number; /** the ring's own line on the floor, 0..1 */ line?: number; /** how unevenly the blocks follow it (s) */ jitter?: number; /** start this far out */ from?: number;
  /** blocks that arrive together: squares of this many cells a side (1 = each 0.42 m block on its own; 4 = 1.68 m slabs, for a sweep seen from far) */ chunk?: number }

const S = {
  on: false, now: 0, x0: 0, z0: 0, pending: N * N,
  /** courses a second */ rise: 7,
  t0: null as Float32Array | null, line: null as Uint8Array | null, data: null as Uint8Array | null, tex: null as THREE.DataTexture | null,
  pings: [] as Ping[],
};
export const HEARD = {
  get on() { return S.on; },
  /** how fast what stands on a block climbs (courses a second) */
  get rise() { return S.rise; }, set rise(v: number) { S.rise = v; },
  /** blocks not yet whole (0 = the world is all there) */
  get pending() { return S.pending + (S.pings.length ? 1 : 0); },
};

/** the mask on; the texture (67 m square) centred on (cx, cz) and snapped to the block grid. Everything unheard — or, with
 *  `whole`, everything there (a set piece that starts from the plain frame and puts parts of it out: heardSnuff) */
export function heardBegin(cx: number, cz: number, whole = false) {
  if (!S.t0) { S.t0 = new Float32Array(N * N); S.line = new Uint8Array(N * N); S.data = new Uint8Array(N * N * 4); }
  S.t0.fill(whole ? -1e6 : UNHEARD); S.line!.fill(0); S.data!.fill(0);
  if (!S.tex) {
    const t = new THREE.DataTexture(S.data!, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    S.tex = t;
  }
  S.tex.needsUpdate = true;
  S.x0 = Math.round((cx - SIZE / 2) / HEARD_CELL) * HEARD_CELL; S.z0 = Math.round((cz - SIZE / 2) / HEARD_CELL) * HEARD_CELL;
  S.now = 0; S.rise = 7; S.pings.length = 0; S.pending = whole ? 0 : N * N; S.on = true;
  HEARDU.tHeard.value = S.tex; HEARDU.uHeardBox.value.set(S.x0, S.z0, 1 / SIZE, HEARD_CELL);
  HEARDU.uHeardSky.value = whole ? 1 : 0; HEARDU.uHeardFig.value = 0; HEARDU.uHeard.value = 1;
}
/** a sound at (x, z): a ring runs out to `max`, the blocks it reaches are heard */
export function heardPing(x: number, z: number, o: PingOpts) {
  if (!S.on) return;
  S.pings.push({ x, z, r: o.from ?? 0, max: o.max, speed: o.speed ?? 6.5, line: o.line ?? 0.8, jitter: o.jitter ?? 0.22, chunk: Math.max(1, Math.round(o.chunk ?? 1)), seed: Math.random() * 100 });
}
/** the blocks within r of (x, z) go dark again at once (a hand laid on the board, a lamp put out); a later ping hears them
 *  again (the sky and what lies past the texture follow HEARDU.uHeardSky on their own) */
export function heardSnuff(x: number, z: number, r: number) {
  if (!S.on || !S.t0) return;
  const C = HEARD_CELL, t0 = S.t0;
  const ix0 = Math.max(0, Math.floor((x - r - S.x0) / C)), ix1 = Math.min(N - 1, Math.ceil((x + r - S.x0) / C));
  const iz0 = Math.max(0, Math.floor((z - r - S.z0) / C)), iz1 = Math.min(N - 1, Math.ceil((z + r - S.z0) / C));
  for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
    const dx = S.x0 + (ix + 0.5) * C - x, dz = S.z0 + (iz + 0.5) * C - z;
    if (dx * dx + dz * dz <= r * r) t0[iz * N + ix] = UNHEARD;
  }
}
/** whatever is still unheard comes in now (the last sweep's safety net) */
export function heardAll(within = 0.3) {
  if (!S.on || !S.t0) return;
  const t0 = S.t0;
  for (let i = 0; i < t0.length; i++) if (t0[i] >= UNHEARD) t0[i] = S.now + Math.random() * within;
}
/** real seconds: the rings run, the blocks climb, the texture goes up */
export function heardUpdate(dt: number) {
  if (!S.on || !S.t0 || !S.line || !S.data || !S.tex) return;
  S.now += dt;
  const { t0, line, data, pings, x0, z0, now } = S, C = HEARD_CELL;
  line.fill(0);
  for (let k = pings.length - 1; k >= 0; k--) {
    const p = pings[k]; p.r = Math.min(p.max, p.r + p.speed * dt);
    const u = p.r / p.max, a = Math.round(255 * p.line * (1 - u * u)), band = C * 0.52;
    const ix0 = Math.max(0, Math.floor((p.x - p.r - C - x0) / C)), ix1 = Math.min(N - 1, Math.ceil((p.x + p.r + C - x0) / C));
    const iz0 = Math.max(0, Math.floor((p.z - p.r - C - z0) / C)), iz1 = Math.min(N - 1, Math.ceil((p.z + p.r + C - z0) / C));
    for (let iz = iz0; iz <= iz1; iz++) {
      const dz = z0 + (iz + 0.5) * C - p.z;
      for (let ix = ix0; ix <= ix1; ix++) {
        const dx = x0 + (ix + 0.5) * C - p.x, d = Math.sqrt(dx * dx + dz * dz), i = iz * N + ix;
        if (d <= p.r && t0[i] >= UNHEARD) {
          // (how late: one draw per chunk, so a chunk's blocks land as one slab)
          const h = Math.sin(Math.floor(ix / p.chunk) * 12.9898 + Math.floor(iz / p.chunk) * 78.233 + p.seed) * 43758.5453;
          t0[i] = now + (h - Math.floor(h)) * p.jitter;
        }
        if (a > 0 && Math.abs(d - p.r) < band && a > line[i]) line[i] = a;
      }
    }
    if (p.r >= p.max) pings.splice(k, 1);
  }
  let pending = 0;
  const rise = S.rise;
  for (let i = 0, j = 0; i < N * N; i++, j += 4) {
    const t = t0[i]; let R = 0, G = 0;
    if (t >= UNHEARD) pending++;
    else {
      const e = now - t;
      if (e < 0) pending++;
      else { const c = 1 + Math.floor(e * rise); if (c >= COURSES) R = 255; else { R = c * 12; G = 255; pending++; } }
    }
    data[j] = R; data[j + 1] = G; data[j + 2] = line[i]; data[j + 3] = 255;
  }
  S.pending = pending; S.tex.needsUpdate = true;
}
/** called by the final pass once the scene has been drawn: this frame's camera, to get each pixel's place in the world back */
export function heardCamera(camera: THREE.Camera) {
  HEARDU.uHeardInvVP.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
}
/** the mask off: the frame is the plain frame again (the arrays stay for the next time; the texture goes) */
export function heardEnd() {
  S.on = false; S.pings.length = 0; HEARDU.uHeard.value = 0; HEARDU.uHeardFig.value = 0; HEARDU.uHeardSky.value = 0;
  HEARDU.tHeard.value = null; S.tex?.dispose(); S.tex = null;
}
