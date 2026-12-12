import * as THREE from 'three';
import type { Spec } from '../asm/types';
import type { Mood } from '../scenes/stage';

/** Bounce and reflected sky colours are specified in sRGB, applied to the world in linear light. */
const palettes = {
  hj:  [0xffcf86, 0x819cb3, 0x92542d], // wheat in warm afternoon light
  ly:  [0xffac6d, 0x7392b0, 0xa74d2c], // red copper against blue slate
  xp:  [0xd4edff, 0x73a2b4, 0x5a7787],
  wl:  [0xffb574, 0x668db5, 0x64434b],
  cx:  [0xffdfb4, 0x8998b5, 0x784438],
  nr1: [0xffcf95, 0x799fa5, 0x966549],
  nr2: [0xe2dab2, 0x69a598, 0x4d6155],
  nr3: [0xff995a, 0x6c88ad, 0x8f4933],
  nr4: [0xe5ecff, 0x94b9e2, 0x626785],
};

export interface FieldLook {
  sun: number; sky: number; bounce: number;
  shafts: number; wet: number; air: number; dusk: boolean;
}
type SurfaceSpec = Pick<Spec, 'locale' | 'time' | 'weather'>;

export function fieldLook(spec: SurfaceSpec, indoor: boolean, authoredVista: boolean): FieldLook | undefined {
  const region = spec.locale.split('_')[0];
  if (!Object.prototype.hasOwnProperty.call(palettes, region)) return;
  const [sun, sky, bounce] = palettes[region as keyof typeof palettes];
  const { time, weather } = spec;
  const dusk = time === 'dusk' || time === 'sunset' || time === 'dawn';
  const wet = indoor || weather === 'snow' ? 0 : weather === 'storm' ? 1 : weather === 'rain' ? 0.84 : region === 'xp' || region === 'wl' ? 0.31 : 0;
  const shafts = indoor || authoredVista || wet > 0.5 || time === 'night' || weather === 'snow' ? 0
    : (dusk ? 1 : time === 'day' ? 0.84 : 0.27) * (weather === 'mist' ? 0.5 : 1);
  const air = authoredVista ? 0 : indoor ? 0.28 : weather === 'mist' ? 1 : time === 'night' ? 0.47 : 0.77;
  return { sun, sky, bounce, shafts, wet, air, dusk };
}

/** One rig per visible stage. Never update from prefetched rooms. */
export const FIELD = {
  uField: { value: new THREE.Vector4() }, // active, sun shafts, rain, aerial perspective
  uFieldSky: { value: new THREE.Color() },
  uFieldSun: { value: new THREE.Vector3() },
};
const skyTarget = new THREE.Color();
export function setFieldMood(mood: Mood, to?: Mood, k = 0, direction?: [number, number, number]) {
  const a = !mood.rigLocked && mood.fieldLook;
  const b = to && !to.rigLocked && to.fieldLook;
  const p = to && k >= 0.5 ? b : a;
  if (!p) { FIELD.uField.value.set(0, 0, 0, 0); return; }
  if (a && b && a !== b) {
    const mix = THREE.MathUtils.lerp;
    FIELD.uField.value.set(1, mix(a.shafts, b.shafts, k), mix(a.wet, b.wet, k), mix(a.air, b.air, k));
    FIELD.uFieldSky.value.set(a.sky).lerp(skyTarget.set(b.sky), k);
  } else {
    FIELD.uField.value.set(1, p.shafts, p.wet, p.air);
    FIELD.uFieldSky.value.set(p.sky);
  }
  FIELD.uFieldSun.value.set(...(direction ?? mood.moonPos ?? [-6, 14, -10] as const)).normalize();
}

/** World-anchored washes on the large greedy quads. No texture, screen-space noise or extra draw calls.
 * The cut faces stay sharp. Only the light moving across them has a soft edge. */
export const FIELD_FRAGMENT = `
uniform vec4 uField;
uniform vec3 uFieldSky, uFieldSun;
vec3 lightSurface(vec3 light, vec3 pigment, vec3 pos, vec3 n, vec3 eye, float bevel, float clockT, float cheap) {
  float top = smoothstep(0.65, 0.97, n.y);
  float ground = top * (1.0 - smoothstep(0.18, 1.25, abs(pos.y)));
  float warm = smoothstep(0.012, 0.095, pigment.r - pigment.b);
  float leaf = smoothstep(0.005, 0.065, pigment.g - max(pigment.r, pigment.b));
  float facing = max(0., dot(n, uFieldSun));
  float luma = dot(light, vec3(0.2126,0.7152,0.0722));
  float edge = (1.0 - smoothstep(0.01, 0.23, bevel)) * (1.0 - 0.82 * ground);

  // Cool reflected skylight beneath the eaves, earth bounce on low vertical faces.
  float foot = (1.0 - smoothstep(0.02, 0.72, abs(pos.y))) * (1.0 - top);
  vec3 shade = mix(vec3(0.56,0.68,0.84), uFieldSky, 0.23);
  light *= mix(mix(shade, vec3(1.), 0.55), vec3(1.06,1.025,0.98), smoothstep(0.,0.72,facing));
  light *= 1.0 - 0.19 * foot;
  light += (0.009 + 0.038*luma) * uFieldSky * (1.0 - facing);
  light = mix(light, vec3(luma), 0.085 * ground);
  light += pigment * (vec3(0.21,0.16,0.09)*edge*facing + vec3(0.30,0.38,0.10)*leaf*(1.0-facing));

  // Stable, metre-scale strata on earth and stone, a long-grain cut on timber.
  vec2 bed = floor(pos.xz / 0.28) * 0.28;
  float wash = sin(dot(bed,vec2(0.83,0.39))) * cos(dot(bed,vec2(-0.35,1.11)));
  float tone = smoothstep(-0.46,0.55,wash) - 0.5;
  light *= 1.0 + ground * tone * mix(0.105,0.19,warm);
  // Shallow stepped shelves cut through the dust. Keep the strokes in groups, with quiet areas between.
  // Both resolutions are multiples of a seven-centimetre cell, including on negative world coordinates.
  if (ground > 0.0) {
    vec2 cut = floor(pos.xz / vec2(0.21,0.14)) * vec2(0.21,0.14);
    float strata = sin(cut.y*3.54 + cut.x*0.59 + 1.7*wash) * sin(cut.x*1.84 - cut.y*0.71);
    float wear = (smoothstep(0.42,0.84,strata) - smoothstep(0.58,0.89,-strata)) * (0.65 + 0.7*tone);
    light *= 1.0 + ground * wear * mix(0.081,0.166,warm);
  }
  if (cheap < 0.5) {
    float wood = warm * (1.0 - ground) * (1.0 - leaf);
    float grain = sin(floor(pos.y*14.0)*2.41 + (pos.x+pos.z)*0.86);
    light *= 1.0 + wood * (0.058 * grain);
  }

  // Broad cloud breaks projected along the key. Move more slowly than the wind in the wheat.
  if (uField.y > 0.0) {
    vec2 q = pos.xz - pos.y * (uFieldSun.xz / max(uFieldSun.y,0.35));
    float t = clockT * 0.062;
    float swath = dot(q,vec2(0.424,0.238)) + sin(q.y * 0.59 + t) * 0.63 + t;
    float sunlight = sin(swath) + 0.41*sin(2.15*swath + q.x*0.46) + 0.15*sin(q.y*1.94 - q.x*0.47 + t);
    float windowK = smoothstep(-0.72,0.62, sunlight);
    vec3 pool = mix(shade*vec3(0.82,0.90,1.12),vec3(1.46,1.34,1.05),windowK);
    light *= mix(vec3(1.), pool, uField.y * (0.36 + 0.64*facing));
    // Warm grazing light catches raised straw, roof ridges and open timber edges.
    light += pigment * vec3(0.47,0.39,0.15) * warm * uField.y * windowK * (1.0-ground) * (edge + 0.45*top);
  }
  // Broken glints of sky on damp upward-facing surfaces. Never polish dry earth or snow.
  if (uField.z > 0.0 && top > 0.0) {
    float film = uField.z * top * (0.27 + 0.73*smoothstep(-0.36,0.46,wash));
    vec3 reflection = reflect(-eye,n);
    float glint = max(dot(reflection,uFieldSun),0.);
    float fresnel = 1.0 - max(dot(n,eye),0.0);
    light *= 1.0 - film*0.24;
    light += uFieldSky * film * (0.027 + 0.31*fresnel*fresnel + 0.18*pow(glint,18.0));
  }
  return light;
}
`;
