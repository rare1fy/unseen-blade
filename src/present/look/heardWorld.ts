// 「听出来的世界」 (12-05 美术专项 A1): the finished frame shows only what she has heard.
// A mask in the final pass (look/post.ts), not in the scene's materials: each pixel's world position comes back from the depth
// buffer, and a small texture laid over the room's floor says how far up the world has been built at that spot. So one mask covers
// the terrain, the flora, the props, the water, the falling snow and the sky alike — baked stage packs and live-assembled rooms,
// WebGL1 included.
// Sounds are square waves ("pings": 横平竖直, stepping out on the voxel grid) that ripple across the floor with trailing echoes.
// Ground blocks thrust up as real 3D voxel prisms (act/heardBlocks.ts) before handing off to the floor mesh; standing structures
// assemble course-by-course with corners/posts first, with short, surface-bound lifts and echoes.
// Off (HEARD.on false) the final pass skips one uniform branch and nothing here runs.
import * as THREE from 'three';

export const HEARD_N = 160;
const N = HEARD_N;
/** one cell of the heard world: 6 scene voxels a side (0.42 m); a course of what stands on it is as tall */
export const HEARD_CELL = 0.42;
/** courses before a column counts as whole (8.4 m: the gate posts, the trees) */
const COURSES = 20;
/** the beat everything lands on (s): a ring's step, a block's rise beats, the stagger between blocks */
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
  // 函谷暗棋仍在实战，没被声波照到的路径、道具和高台留一层冷色剪影。
  uHeardAmbience: { value: 0 },
  /** Snow, footsteps and wood in the prologue. Boss effects retain their own palette. */
  uHeardWalk: { value: 0 },
  /** crisp 1-art-pixel cold moonlight silhouette rim on the north gate & outer roofs (0 = off, 1 = full moon arrived) */
  uMoonRim: { value: 0 },
  /** world Z threshold north of which high roofs/walls catch the moonlight rim */
  uMoonRimZ: { value: -11.5 },
};
export const HEARD_GLSL_DECL = `uniform float uHeard, uHeardAmbience, uHeardSky, uHeardFar, uHeardGlow, uHeardWalk, uMoonRim, uMoonRimZ; uniform sampler2D tHeard; uniform vec4 uHeardBox; uniform mat4 uHeardInvVP; uniform vec3 uHeardHero, uHeardCam;`;
/** in the final pass, on the graded linear colour (before the flash and sRGB). Reads c0 (the raw sample), col, vUv, tDepth, d0, dl, dr, du, dd */
export const HEARD_GLSL_MAIN = `
  float mhvis = 1.0;
  if (uHeard > 0.5) {
    float hz = texture2D(tDepth, vUv).x;
    vec4 hw = uHeardInvVP * vec4(vUv * 2.0 - 1.0, hz * 2.0 - 1.0, 1.0);
    vec3 hp = hw.xyz / hw.w;
    vec2 huv = (hp.xz - uHeardBox.xy) * uHeardBox.z;
    float hvis = uHeardSky; vec3 hadd = vec3(0.0);
    bool hPool = c0.a > 0.885 && c0.a < 0.985;
    if (hPool) {
      hvis = 1.0;
    } else if (hz < 0.999995) {
      if (huv.x > 0.0 && huv.x < 1.0 && huv.y > 0.0 && huv.y < 1.0) {
        vec4 hc = texture2D(tHeard, huv);
        float htop = hc.r > 0.97 ? 1.0e4 : floor(hc.r * 21.25 + 0.5) * uHeardBox.w;   // (a course = 12 / 255)
        hvis = (hc.r > 0.002 && hp.y <= htop + 0.02) ? 1.0 : 0.0;
        vec2 hh = hp.xz - uHeardHero.xy;
        if (hp.y > 0.05 && hp.y < 2.7 && dot(hh, hh) < uHeardHero.z) hvis = 1.0;   // (she herself: always there, never lit as a block)
        else {
          // freshly landed top course catches a brief cold snow-blue upper-edge rim (dims after one beat; dimmer than hero)
          if (hvis > 0.5 && hc.g > 0.002 && hp.y > htop - uHeardBox.w - 0.02) {
            float topRim = 0.25 + 0.75 * step(htop - 0.16, hp.y);
            hadd += vec3(0.11, 0.20, 0.34) * (hc.g * uHeardGlow * topRim);
          }
          // standing-object bottom-to-top echo outline scan (hc.a encodes quantized scan height 0..8.4 m)
          if (hvis > 0.5 && hc.a > 0.004 && hp.y > 0.08) {
            float esY = hc.a * 8.4;
            float dyScan = esY - hp.y;
            float onBand = step(-uHeardBox.w * 0.52, dyScan) * step(dyScan, uHeardBox.w * 0.58);
            float onTrail = step(uHeardBox.w * 0.58, dyScan) * step(dyScan, uHeardBox.w * 1.35) * 0.32;
            float scanK = max(onBand, onTrail);
            if (scanK > 0.01) {
              float edgeD = max(max(abs(dl - d0), abs(dr - d0)), max(abs(du - d0), abs(dd - d0))) / max(d0, 0.001);
              float silK = 0.04 + .50 * smoothstep(.012, .085, edgeD);
              hadd += vec3(.23, .26, .30) * (scanK * silK);
            }
          }
          // quantized voxel-block wave & echo rings on the floor (no thin wireframe, no ladder grid: clean stepped voxel bands)
          // 1..100 cold snow-blue, 101..180 warm brazier amber, 181..255 crimson heartbeat
          if (hc.b > 0.002 && hp.y < 0.26) {
            float lb = floor(hc.b * 255.0 + 0.5);
            vec2 cellId = floor(huv * 160.0);
            vec2 f = abs(fract(huv * 160.0) - 0.5);
            float seam = 1.0 - 0.42 * step(0.43, max(f.x, f.y));
            float dash = step(0.5, mod(cellId.x + cellId.y, 2.0));
            if (uHeardWalk > .5) {
              // Keep the pulse in the colour of the snow. No alternating grid.
              if (lb >= 181.0) hadd += vec3(.53, .105, .04) * ((lb - 180.) / 75.);
              else if (hvis > .5) {
                if (lb >= 101.) hadd += vec3(.32, .16, .048) * ((lb - 100.) / 80.);
                else hadd += (vec3(.085, .10, .13) + .35 * col) * (lb / 100.);
              }
            } else if (lb >= 181.0) {
              float lv = (lb - 180.0) / 75.0;
              float pat = lv > 0.45 ? seam : seam * (0.45 + 0.55 * dash);
              hadd += vec3(0.80, 0.11, 0.08) * (lv * pat);
            } else if (hvis > 0.5) {
              if (lb >= 101.0) {
                float lv = (lb - 100.0) / 80.0;
                float pat = lv > 0.45 ? seam : seam * (0.35 + 0.65 * dash);
                hadd += vec3(0.46, 0.25, 0.08) * (lv * pat);
              } else {
                float lv = lb / 100.0;
                // Primary front: clean solid voxel-tile band with crisp block seams; trailing echoes: dimmer alternating voxel blocks
                float pat = lv > 0.58 ? seam : lv > 0.28 ? seam * (0.42 + 0.58 * dash) * 0.78 : seam * dash * 0.58;
                hadd += vec3(0.16, 0.30, 0.52) * (lv * pat);
              }
            }
          }
        }
      } else hvis = step(hp.y, uHeardFar);
    }
    if (uHeardWalk > .5 && !hPool && hvis > .5 && hz < .999995) {
      // Only the listening passage. Let the snow die away between the
      // foreground pool and the light under the eaves, instead of a flat strip.
      float dusk = 1. - uHeardSky;
      if (hp.y < .1) {
        vec2 nearFoot = hp.xz - uHeardHero.xy;
        float nearLight = 1. - smoothstep(.2, 8., dot(nearFoot, nearFoot));
        float gateLight = 1. - smoothstep(0., 8., abs(hp.z - uMoonRimZ));
        float softEdge = 1. - smoothstep(1., 5.6, abs(hp.x));
        col *= mix(1., .27 + .43 * softEdge + .46 * nearLight + .55 * gateLight, dusk);
        col += vec3(.012, .021, .034) * nearLight * dusk;
      } else if (hp.z < uMoonRimZ && hp.y > 3.) {
        // Slate and snow catch the cold sky above the amber lantern.
        float roof = smoothstep(3.1, 5.5, hp.y);
        col += vec3(.026, .049, .085) * roof * dusk;
      }
    }
    mhvis = hvis;
    // Heard-exempt actors / giant hand / glowing warnings write alpha ~0.91 (>= 0.88 so occlusion pass ignores them)
    if (c0.a > 0.885 && c0.a < 0.985) { hvis = 1.0; hadd = vec3(0.0); }
    vec3 shade = vec3(0.62, 0.87, 1.23) * (col + vec3(.018,.026,.05)) * uHeardAmbience;
    col = mix(shade, col, hvis) + hadd;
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

export type HeardTint = 'cold' | 'warm' | 'red';
interface Ping {
  x: number; z: number; r: number; prevRs: number; max: number; speed: number; line: number;
  late: number; chunk: number; seed: number; mute: boolean; wx: number; nz: number; bold: boolean;
  tint: HeardTint; trails: number; isEcho: boolean; ripple: boolean;
}
export interface PingOpts {
  /** how far the ring runs: half the side of the square (m) */ max: number; /** m/s */ speed?: number;
  /** the ring's own strength on the floor, 0..1 */ line?: number;
  /** the wave stays broad all the way (the one great sweep) */ bold?: boolean;
  /** how unevenly the blocks follow it: each block up to this many beats late */ late?: number;
  /** start this far out */ from?: number;
  /** a block: this many cells a side (2 = 0.84 m, the usual; 4 = 1.68 m slabs for a sweep seen from far) */ chunk?: number;
  /** only the ring: nothing is heard by it (a sound whose place stays dark) */ mute?: boolean;
  /** only a strip this far either side of the sound in x (a road running ahead of the square) */ wx?: number;
  /** no further than this to the north (−z): the square becomes a rectangle whose north side stops there */ nz?: number;
  /** colour family for the wave ring: cold snow-blue (default), warm brazier amber, or crimson heartbeat */ tint?: HeardTint;
  /** number of trailing echo rings following behind the primary wave (0..3) */ trails?: number;
  /** true for a bounced-back echo ring so it does not trigger recursive echoes */ isEcho?: boolean;
  /** true to physically lift ground tiles & hop snow blocks along the wave front */ ripple?: boolean;
}
export interface HeardRingStep {
  pcx: number; pcz: number; prevRs: number; rs: number; rn: number; chunk: number; u: number;
  max: number; wx: number; mute: boolean; isEcho: boolean; ripple: boolean; tint: HeardTint; bold: boolean;
}
export interface HeardHooks {
  /** per-cell stagger in beats (0 = corner/post first, 1 = mid, 2 = interior) */
  stagger?: Uint8Array;
  /** per-cell max course (1..20) for standing structures */
  topCourse?: Uint8Array;
  /** per-cell echo scan byte (0 = off, 1..254 = yScan / 8.4 * 255) */
  echoScan?: Uint8Array;
  /** beats a newly heard ground chunk spends rising in 3D before real floor appears (default 4) */
  groundRiseBeats?: number;
  /** called once per newly heard chunk (kx, kz in chunk coords) */
  onGroundHear?: (cx: number, cz: number, chunk: number, delayBeats: number, distFromPing: number, isSweep: boolean) => void;
  /** called once each time a ping advances to a new discrete ring step */
  onRingStep?: (step: HeardRingStep) => void;
}

const S = {
  on: false, now: 0, x0: 0, z0: 0, pending: N * N, bloom: false,
  /** courses a second */ rise: 7,
  t0: null as Float32Array | null,
  /** when the ring reached each block: what stands on it climbs from then */
  g0: null as Float32Array | null,
  /** last revealed course per cell (for 1-beat landing flash) */
  lastC: null as Uint8Array | null,
  /** timestamp when course last increased per cell */
  flashT: null as Float32Array | null,
  line: null as Uint8Array | null, data: null as Uint8Array | null, tex: null as THREE.DataTexture | null,
  pings: [] as Ping[],
  hooks: null as HeardHooks | null,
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

export function heardGridInfo() { return { x0: S.x0, z0: S.z0, now: S.now, n: N, cell: HEARD_CELL }; }
export function heardSetHooks(h: HeardHooks | null) { S.hooks = h; }

/** the mask on; the texture (67 m square) centred on (cx, cz) and snapped to the block grid. Everything unheard — or, with
 *  `whole`, everything there (a set piece that starts from the plain frame and puts parts of it out: heardSnuff) */
export function heardBegin(cx: number, cz: number, whole = false) {
  if (!S.t0) {
    S.t0 = new Float32Array(N * N); S.g0 = new Float32Array(N * N);
    S.lastC = new Uint8Array(N * N); S.flashT = new Float32Array(N * N);
    S.line = new Uint8Array(N * N); S.data = new Uint8Array(N * N * 4);
  }
  HEARDU.uHeardAmbience.value = 0;
  S.t0.fill(whole ? -1e6 : UNHEARD); S.g0!.fill(-1e6);
  S.lastC!.fill(whole ? COURSES : 0); S.flashT!.fill(-1e6);
  S.bloom = false; S.line!.fill(0); S.data!.fill(0); S.hooks = null;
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
  HEARDU.uHeardSky.value = whole ? 1 : 0; HEARDU.uHeardFar.value = whole ? 1e4 : -1; HEARDU.uHeardGlow.value = 1; HEARDU.uHeardWalk.value = 0; HEARDU.uHeard.value = 1;
}
/** a sound at (x, z): a square ring steps out to `max`, the blocks it reaches are heard */
export function heardPing(x: number, z: number, o: PingOpts) {
  if (!S.on) return;
  S.pings.push({
    x, z, r: o.from ?? 0, prevRs: -1, max: o.max, speed: o.speed ?? 6.5, line: o.line ?? 0.8,
    late: Math.max(0, Math.round(o.late ?? 3)), chunk: Math.max(1, Math.round(o.chunk ?? 2)),
    seed: Math.random() * 100, mute: !!o.mute, wx: o.wx ?? 1e9, nz: o.nz ?? 1e9, bold: !!o.bold,
    tint: o.tint ?? 'cold', trails: Math.max(0, Math.min(3, Math.round(o.trails ?? 0))),
    isEcho: !!o.isEcho, ripple: !!o.ripple,
  });
}
/** the blocks within r of (x, z) (a square, like everything here) go dark again at once — a hand laid on the board, a lamp
 *  put out; a later ping hears them again (the sky and what lies past the texture follow uHeardSky / uHeardFar on their own) */
export function heardSnuff(x: number, z: number, r: number) {
  if (!S.on || !S.t0) return;
  const C = HEARD_CELL, t0 = S.t0, lastC = S.lastC!;
  const ix0 = Math.max(0, Math.round((x - r - S.x0) / C)), ix1 = Math.min(N - 1, Math.round((x + r - S.x0) / C) - 1);
  const iz0 = Math.max(0, Math.round((z - r - S.z0) / C)), iz1 = Math.min(N - 1, Math.round((z + r - S.z0) / C) - 1);
  for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) { const i = iz * N + ix; t0[i] = UNHEARD; lastC[i] = 0; }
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
  const hold = (S.hooks?.groundRiseBeats ?? 2) * HEARD_BEAT;
  return S.now - S.t0[iz * N + ix] >= hold;
}
/** whatever is still unheard comes in now, over `beats` beats (the last sweep's safety net) */
export function heardAll(beats = 3) {
  if (!S.on || !S.t0) return;
  const t0 = S.t0, g0 = S.g0!, base = Math.ceil(S.now / HEARD_BEAT) * HEARD_BEAT;
  for (let i = 0; i < t0.length; i++) if (t0[i] >= UNHEARD) { t0[i] = base + Math.floor(Math.random() * (beats + 1)) * HEARD_BEAT; g0[i] = base; }
}

/** encode ring energy + palette into line byte (1..100 cold, 101..180 warm, 181..255 red), keeping higher-priority tint */
function paintLine(line: Uint8Array, i: number, tint: HeardTint, lv: number) {
  const k = Math.max(0, Math.min(1, lv));
  if (k <= 0.015) return;
  const v = tint === 'red' ? 181 + Math.round(74 * k)
    : tint === 'warm' ? 101 + Math.round(79 * k)
    : Math.max(1, Math.round(100 * k));
  const cur = line[i];
  if (cur === 0) { line[i] = v; return; }
  // red > warm > cold; within same palette keep brighter
  const curP = cur >= 181 ? 2 : cur >= 101 ? 1 : 0;
  const newP = tint === 'red' ? 2 : tint === 'warm' ? 1 : 0;
  if (newP > curP || (newP === curP && v > cur)) line[i] = v;
}

/** game seconds: the rings step out, the blocks come up and climb, the texture goes up */
export function heardUpdate(dt: number) {
  if (!S.on || !S.t0 || !S.g0 || !S.line || !S.data || !S.tex || !S.lastC || !S.flashT) return;
  S.now += dt;
  const { t0, g0, lastC, flashT, line, data, pings, x0, z0, now, hooks } = S, C = HEARD_CELL, B = HEARD_BEAT;
  const beat = Math.ceil(now / B) * B;
  const riseBeats = hooks?.groundRiseBeats ?? 2;
  const riseDur = riseBeats * B;
  line.fill(0);
  const heardChunks = hooks?.onGroundHear ? new Set<number>() : null;
  for (let k = pings.length - 1; k >= 0; k--) {
    const p = pings[k]; p.r = Math.min(p.max, p.r + p.speed * dt);
    const side = p.chunk * C, rs = Math.floor(p.r / side) * side + side * 0.5;
    const u = p.r / p.max;
    const pcx = (Math.floor((p.x - x0) / side) + 0.5) * side + x0, pcz = (Math.floor((p.z - z0) / side) + 0.5) * side + z0;
    const rn = Math.min(rs, Math.floor(p.nz / side) * side + side * 0.5);
    const stepped = rs > p.prevRs + 1e-4;
    if (stepped) {
      if (hooks?.onRingStep) {
        hooks.onRingStep({
          pcx, pcz, prevRs: p.prevRs, rs, rn, chunk: p.chunk, u,
          max: p.max, wx: p.wx, mute: p.mute, isEcho: p.isEcho, ripple: p.ripple, tint: p.tint, bold: p.bold,
        });
      }
      p.prevRs = rs;
    }
    const ix0 = Math.max(0, Math.floor((pcx - rs - x0) / C) - 1), ix1 = Math.min(N - 1, Math.ceil((pcx + rs - x0) / C) + 1);
    const iz0 = Math.max(0, Math.floor((pcz - rs - z0) / C) - 1), iz1 = Math.min(N - 1, Math.ceil((pcz + rs - z0) / C) + 1);
    // primary wave + trailing echo rings (progressively dimmer & narrower, dying out cleanly with u)
    const fade = Math.pow(Math.max(0, 1 - u), p.bold ? 1.15 : 1.55);
    const trailGap = p.chunk * C * 1.85;
    const ringCount = p.line > 0 ? 1 + p.trails : 0;
    for (let iz = iz0; iz <= iz1; iz++) {
      const kz = Math.floor(iz / p.chunk), zc = (kz + 0.5) * side + z0 - pcz, zz = z0 + (iz + 0.5) * C - pcz;
      const dzc = Math.abs(zc), lim = zc < 0 ? rn : rs, dz = Math.abs(zz), limc = zz < 0 ? rn : rs;
      for (let ix = ix0; ix <= ix1; ix++) {
        const kx = Math.floor(ix / p.chunk), i = iz * N + ix, dxc = Math.abs((kx + 0.5) * side + x0 - pcx);
        if (dxc > p.wx) continue;
        // (its block's centre against the ring: a block is heard whole)
        if (!p.mute && dxc < rs && dzc < lim && t0[i] >= UNHEARD) {
          const h = Math.sin(kx * 12.9898 + kz * 78.233 + p.seed) * 43758.5453;
          const delayBeats = Math.floor((h - Math.floor(h)) * (p.late + 1));
          t0[i] = beat + delayBeats * B; g0[i] = beat;
          if (heardChunks) {
            const ck = kz * 256 + kx;
            if (!heardChunks.has(ck)) {
              heardChunks.add(ck);
              hooks!.onGroundHear!((kx + 0.5) * side + x0, (kz + 0.5) * side + z0, p.chunk, delayBeats, Math.max(dxc, dzc), p.bold);
            }
          }
        }
        // (multi-ring voxel energy on floor)
        if (ringCount > 0) {
          const xx = x0 + (ix + 0.5) * C - pcx, dx = Math.abs(xx);
          if (dx < rs && dz < limc) {
            for (let tr = 0; tr < ringCount; tr++) {
              const rTr = rs - tr * trailGap;
              if (rTr < C * 0.8) break;
              const limTr = zz < 0 ? Math.min(rTr, rn) : rTr;
              if (dx > rTr || dz > limTr) continue;
              const bandW = tr === 0 ? (p.bold ? C * 1.85 : C * 1.02) : C * 0.62;
              const onEdge = (dx >= rTr - bandW && dz <= limTr) || (dz >= limTr - bandW && dx <= rTr);
              if (!onEdge) continue;
              const trFall = tr === 0 ? 1.0 : tr === 1 ? 0.44 : tr === 2 ? 0.22 : 0.11;
              const trFade = Math.pow(Math.max(0, 1 - Math.min(1, rTr / p.max)), p.bold ? 1.05 : 1.55);
              paintLine(line, i, p.tint, p.line * trFall * (tr === 0 ? fade : trFade));
              break;
            }
          }
        }
      }
    }
    if (p.r >= p.max) pings.splice(k, 1);
  }
  let pending = 0;
  const rise = S.rise, stagger = hooks?.stagger, topCourse = hooks?.topCourse, echoScan = hooks?.echoScan;
  for (let i = 0, j = 0; i < N * N; i++, j += 4) {
    const t = t0[i]; let R = 0, G = 0;
    if (t >= UNHEARD) pending++;
    else {
      const e = now - t;
      if (e < riseDur) {
        // real ground stays hidden while the thick 3D rising voxel block animates above/into place
        pending++;
      } else {
        const stagB = stagger ? stagger[i] : 0;
        const maxC = topCourse ? Math.max(1, topCourse[i]) : COURSES;
        const baseT = g0[i] + riseDur + stagB * B;
        const rawC = 1 + Math.max(0, Math.floor((now - baseT) * rise));
        // deterministic per-(cell, course) 0-1 beat micro-offset so even flat walls build block-by-block instead of a laser plane
        const ix = i % N, iz = (i - ix) / N;
        const micro = (((ix * 7 + iz * 13 + rawC * 5) & 3) === 0) ? 1 : 0;
        const c = rawC <= 1 ? 1 : Math.max(1, rawC - micro);
        if (c > lastC[i]) {
          lastC[i] = Math.min(COURSES, c);
          flashT[i] = now;
        }
        if (c >= COURSES) R = 255;
        else {
          R = c * 12;
          if (c < maxC) pending++;
        }
        // top-course bright cold rim lasts ~1.35 beats right after landing, then dims cleanly
        const fAge = now - flashT[i];
        if (fAge >= 0 && fAge < B * 1.45 && (c < COURSES || fAge < B * 1.1)) {
          G = Math.round(255 * Math.max(0, 1 - fAge / (B * 1.45)));
        }
      }
    }
    data[j] = R; data[j + 1] = G; data[j + 2] = line[i]; data[j + 3] = echoScan ? echoScan[i] : 0;
  }
  S.pending = pending; S.tex.needsUpdate = true;
}
/** After heardUpdate, reveal the live rig (including a raised arm or hem) for this frame.
 * Only touch the texture's height channel. Ring colours, the next sweep and its timing stay intact. */
export function heardKeepVisible(x: number, z: number, r: number) {
  if (!S.on || !S.data || !S.tex) return;
  const ix = (x - S.x0) / HEARD_CELL, iz = (z - S.z0) / HEARD_CELL;
  const cells = r / HEARD_CELL;
  const x0 = Math.max(0, Math.floor(ix - cells)), x1 = Math.min(N - 1, Math.floor(ix + cells));
  const z0 = Math.max(0, Math.floor(iz - cells)), z1 = Math.min(N - 1, Math.floor(iz + cells));
  for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
    S.data[(j * N + i) * 4] = 255;
  }
  // heardUpdate already scheduled this data texture for upload.
}

/** called by the final pass once the scene has been drawn: this frame's camera, to get each pixel's place in the world back */
export function heardCamera(camera: THREE.Camera) {
  HEARDU.uHeardInvVP.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
  HEARDU.uHeardCam.value.setFromMatrixPosition(camera.matrixWorld);
}
/** the mask off: the frame is the plain frame again (the arrays stay for the next time; the texture goes) */
export function heardEnd() {
  HEARDU.uHeardAmbience.value = 0;
  S.on = false; S.pings.length = 0; S.hooks = null; HEARDU.uHeard.value = 0; HEARDU.uHeardWalk.value = 0; HEARDU.uHeardSky.value = 0;
  HEARDU.tHeard.value = null; S.tex?.dispose(); S.tex = null;
}
