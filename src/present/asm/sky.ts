// 天光和天气：时段 × 季节 × 天气 → Mood（天空渐变、太阳/月亮方向、雾、半球光、主光）+ 灯笼强度 + 天气粒子。
// 和主题无关，所有地点共用。时段决定大格调，季节微调天光和地面远景色，天气加雾和粒子。
import type { Mood } from '../scenes/stage';
import type { Ambient } from '../scenes/cards';
import type { SeasonId, TimeId, WeatherId } from './types';

const BASE: Record<TimeId, Mood> = {
  dawn: { sky: true, bg: 0x7a8494, fog: 0x8c96a2, fogD: 0.019, hemiSky: 0xaab8c8, hemiGround: 0x3a3d38, hemiI: 1.35, moon: 0xffeed6, moonI: 1.95, key: 0xffe4c6, keyI: 0.56,
    earth: [0x3a4632, 0x3c4834, 0x384430], mist: 0xc0c8d0, mistA: 0.09, skyTop: 0x4c6896, skyMid: 0x8ea4c4, skyHor: 0xe6c8a8, skyDisc: [0.42, 0.20, -1], skyDiscCol: [1.12, 0.96, 0.74], moonPos: [9, 13, -8],
    skyStyle: { horGlow: 0xf6d8a6, cloudCol: 0x7e8ea8, cloudTop: 0xbac6d8, cloudLit: 0xf4c892, stars: 0, cloudCover: 0.52, discKind: 'sun', discSize: 0.050, glowAz: 0.38, glowFocus: 0.35 } },
  day: { sky: true, bg: 0x6a8cb4, fog: 0x8aa4c0, fogD: 0.011, hemiSky: 0xbcd2ea, hemiGround: 0x464236, hemiI: 1.38, moon: 0xfff0d8, moonI: 2.45, key: 0xffecd2, keyI: 0.48,
    earth: [0x48583a, 0x4a5a3c, 0x465638], mist: 0xd0dce8, mistA: 0.04, skyTop: 0x2c5c9c, skyMid: 0x6494c8, skyHor: 0xc8dcf0, skyDisc: [0.36, 0.28, -1], skyDiscCol: [1.18, 1.12, 0.96], moonPos: [8, 16, -6],
    skyStyle: { horGlow: 0xeaf2f6, cloudCol: 0x8ea8c4, cloudTop: 0xe4eef6, cloudLit: 0xf2f0e4, stars: 0, cloudCover: 0.44, discKind: 'sun', discSize: 0.048, glowAz: 0.34, glowFocus: 0.20 } },
  overcast: { sky: true, bg: 0x46505e, fog: 0x566270, fogD: 0.018, hemiSky: 0x90a0b0, hemiGround: 0x323638, hemiI: 1.65, moon: 0xc8d4e0, moonI: 1.9, key: 0xd6dce4, keyI: 0.45,
    earth: [0x323d30, 0x343f32, 0x303b2e], mist: 0x8a96a4, mistA: 0.10, skyTop: 0x2c3644, skyMid: 0x4c5868, skyHor: 0x86929e, skyDisc: [0.22, 0.24, -1], skyDiscCol: [0.72, 0.74, 0.78], moonPos: [4, 15, -7],
    skyStyle: { horGlow: 0xaab4be, cloudCol: 0x465260, cloudTop: 0x6c7886, cloudLit: 0x9ca6b0, stars: 0, cloudCover: 0.84, discKind: 'haze', discSize: 0.038, glowFocus: 0.1 } },
  sunset: { sky: true, bg: 0x341c2c, fog: 0x562c34, fogD: 0.016, hemiSky: 0xd88868, hemiGround: 0x342024, hemiI: 1.65, moon: 0xffb470, moonI: 2.8, key: 0xffc682, keyI: 0.9,
    earth: [0x3e2d24, 0x402f26, 0x3a2a22], mist: 0xc07258, mistA: 0.08, skyTop: 0x1a2648, skyMid: 0x683c54, skyHor: 0xe67638, skyDisc: [-0.42, 0.17, -1], skyDiscCol: [1.22, 0.82, 0.42], moonPos: [-12, 9, -8],
    skyStyle: { horGlow: 0xf8a446, cloudCol: 0x523e54, cloudTop: 0x8e6058, cloudLit: 0xf6a24a, stars: 0, cloudCover: 0.50, discKind: 'sun', discSize: 0.054, glowAz: -0.40, glowFocus: 0.48 } },
  dusk: { sky: true, bg: 0x1a1c30, fog: 0x2a3044, fogD: 0.017, hemiSky: 0x8ca0b0, hemiGround: 0x2c2c24, hemiI: 1.75, moon: 0xbcd6ee, moonI: 2.5, key: 0xffe2b4, keyI: 0.8,
    earth: [0x2c3826, 0x2d3927, 0x2b3725], mist: 0x8a909c, mistA: 0.07, skyTop: 0x142444, skyMid: 0x36486e, skyHor: 0xd87a40, skyDisc: [-0.38, 0.17, -1], skyDiscCol: [1.14, 0.80, 0.44], moonPos: [-8, 15, -9],
    skyStyle: { horGlow: 0xf4a044, cloudCol: 0x424a62, cloudTop: 0x7a6864, cloudLit: 0xf09c46, stars: 0.16, cloudCover: 0.46, discKind: 'sun', discSize: 0.036, glowAz: -0.36, glowFocus: 0.46 } },
  night: { sky: true, bg: 0x0a0c1a, fog: 0x161c30, fogD: 0.02, hemiSky: 0x5c6c98, hemiGround: 0x1a1a20, hemiI: 1.75, moon: 0xa8bcff, moonI: 2.9, key: 0xc8c8e8, keyI: 0.55,
    earth: [0x1e2a1e, 0x202c20, 0x1c281c], mist: 0x5a648c, mistA: 0.09, skyTop: 0x060918, skyMid: 0x141d3c, skyHor: 0x303e66, skyDisc: [-0.28, 0.21, -1], skyDiscCol: [1.04, 1.06, 1.16], moonPos: [-6, 14, -10],
    skyStyle: { horGlow: 0x485c8a, cloudCol: 0x1c2644, cloudTop: 0x344468, cloudLit: 0x4e648c, stars: 0.80, cloudCover: 0.36, discKind: 'moon', discSize: 0.034, glowAz: -0.26, glowFocus: 0.25 } },
};
const mix = (a: number, b: number, k: number) => {
  const f = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return (f(16) << 16) | (f(8) << 8) | f(0);
};
export function moodFor(t: TimeId, s: SeasonId, w: WeatherId): Mood {
  const m: Mood = {
    ...BASE[t],
    earth: [...BASE[t].earth],
    skyStyle: BASE[t].skyStyle ? { ...BASE[t].skyStyle } : undefined,
    exposure: ({ dawn: 1.12, day: 1.06, overcast: 1.24, sunset: 1.42, dusk: 1.52, night: 1.6 } as const)[t],
    bloomT: ({ dawn: 1.35, day: 1.6, overcast: 1.35, sunset: 1.15, dusk: 1.05, night: 1.05 } as const)[t],
    glowK: ({ dawn: 1.3, day: 1.1, overcast: 1.35, sunset: 1.55, dusk: 1.6, night: 1.8 } as const)[t],
  };
  // seasons: spring a little pink in the horizon, summer greener ground and a warmer key, autumn amber, winter pale and blue
  if (s === 'spring') { m.skyHor = mix(m.skyHor!, 0xe8a0b0, 0.25); m.hemiSky = mix(m.hemiSky, 0xe0c0d0, 0.12); }
  if (s === 'summer') { m.earth = m.earth.map(e => mix(e, 0x3e5a2e, 0.4)); m.key = mix(m.key, 0xffe0a0, 0.3); }
  if (s === 'autumn') {
    m.skyHor = mix(m.skyHor!, 0xe48838, t === 'dusk' || t === 'sunset' ? 0.45 : 0.25);
    m.earth = m.earth.map(e => mix(e, 0x4a3a28, 0.35));
    if (m.skyStyle && (t === 'dusk' || t === 'sunset')) {
      m.skyStyle.horGlow = 0xf8a642;
      m.skyStyle.cloudLit = 0xf4a246;
    }
  }
  if (s === 'winter') {
    const bright = t === 'day' || t === 'dawn';
    m.exposure = m.exposure! * (t === 'day' ? 0.72 : t === 'dawn' ? 0.72 : t === 'overcast' ? 0.78 : 0.90);
    m.bloomT = Math.max(m.bloomT!, bright ? 2.2 : 1.3);
    m.hemiI *= bright ? 0.64 : 0.78;
    m.moonI *= bright ? 0.72 : 0.85;
    m.keyI *= bright ? 0.45 : 0.75;
    m.earth = m.earth.map(e => mix(e, 0x9aa6b8, 0.72));
    m.hemiSky = mix(m.hemiSky, bright ? 0x94a8c4 : 0xb4c2d8, 0.35);
    m.hemiGround = mix(m.hemiGround, bright ? 0x505c70 : 0x707a8c, 0.5);
    m.fog = mix(m.fog, bright ? 0x8694aa : 0x9aa4b8, 0.32);
  }
  // weather: rain darkens and fogs, storm broods deeply, snow brightens bounce, mist thickens haze, embers cast smoky warmth
  if (w === 'rain') {
    m.fogD *= 1.5; m.fog = mix(m.fog, 0x3a404c, 0.4); m.moonI *= 0.75; m.mistA = (m.mistA ?? 0.08) + 0.04;
    m.skyTop = mix(m.skyTop!, 0x1e2430, 0.65); m.skyMid = mix(m.skyMid!, 0x323a48, 0.65); m.skyHor = mix(m.skyHor!, 0x545e6c, 0.6); m.skyDiscCol = [0.4, 0.42, 0.46];
    m.skyStyle = { ...m.skyStyle, horGlow: mix(m.skyHor!, 0x7c8696, 0.45), cloudCol: 0x2c3442, cloudTop: 0x485262, cloudLit: 0x626c7c, stars: 0, cloudCover: 0.86, discKind: 'none', drift: 1.5 };
  }
  if (w === 'storm') {
    m.fogD *= 1.85; m.fog = mix(m.fog, 0x222a38, 0.62); m.moonI *= 0.6; m.hemiI *= 0.86; m.mistA = (m.mistA ?? 0.08) + 0.07;
    m.skyTop = mix(m.skyTop!, 0x121826, 0.78); m.skyMid = mix(m.skyMid!, 0x222c3e, 0.75); m.skyHor = mix(m.skyHor!, 0x3e485a, 0.7); m.skyDiscCol = [0.24, 0.28, 0.34];
    m.skyStyle = { ...m.skyStyle, horGlow: 0x566276, cloudCol: 0x1c2432, cloudTop: 0x323c4e, cloudLit: 0x4c586c, stars: 0, cloudCover: 0.92, discKind: 'none', drift: 2.0 };
  }
  if (w === 'snow') {
    m.fogD *= 1.3; m.fog = mix(m.fog, 0xa0a8b8, 0.4); m.hemiGround = mix(m.hemiGround, 0xa0a8b8, 0.5); m.skyDiscCol = [0.82, 0.86, 0.96];
    if (m.skyStyle) { m.skyStyle.cloudCover = Math.max(m.skyStyle.cloudCover ?? 0.5, 0.66); m.skyStyle.stars = t === 'night' ? 0.52 : 0; }
  }
  if (w === 'mist') {
    m.fogD *= 1.75; m.mistA = (m.mistA ?? 0.08) + 0.09; m.skyHor = mix(m.skyHor!, 0xc8d0d8, 0.35);
    if (m.skyStyle) { m.skyStyle.cloudCover = Math.max(m.skyStyle.cloudCover ?? 0.5, 0.74); m.skyStyle.horGlow = mix(m.skyHor!, 0xdce4ea, 0.4); }
  }
  if (w === 'embers') {
    m.fogD *= 1.25; m.fog = mix(m.fog, 0x3a241c, 0.42); m.mist = mix(m.mist ?? 0x806050, 0x7e4830, 0.6); m.mistA = (m.mistA ?? 0.07) + 0.045; m.skyHor = mix(m.skyHor!, 0xc4542a, 0.35);
    if (m.skyStyle) { m.skyStyle.horGlow = mix(m.skyHor!, 0xf06828, 0.5); m.skyStyle.cloudLit = 0xe86c2c; }
  }
  // act-36 (用户：「开场的战斗不是雪夜吗，光影上明明就是大白天」): a snowy night is a night — deep indigo sky, cold moon & low snow clouds
  if (t === 'night' && w === 'snow') Object.assign(m, {
    bg: 0x0e1322, fog: 0x1a2234, fogD: 0.026, skyTop: 0x070b1a, skyMid: 0x141e3a, skyHor: 0x2c3c60, skyDisc: [-0.28, 0.21, -1], skyDiscCol: [1.0, 1.06, 1.16],
    hemiSky: 0x56648a, hemiGround: 0x22283a, hemiI: 1.0, moon: 0x9cb0dc, moonI: 1.5, key: 0x7080a8, keyI: 0.22, mist: 0x46507a, mistA: 0.07, moonPos: [-8, 14, -6],
    earth: [0x5a6276, 0x5c6478, 0x586074], exposure: 1.1, bloomT: 1.0,
    skyStyle: { horGlow: 0x445880, groundCol: 0x3e485c, cloudCol: 0x1a2540, cloudTop: 0x344668, cloudLit: 0x4a6084, stars: 0.56, cloudCover: 0.62, discKind: 'moon', discSize: 0.034, glowAz: -0.26, glowFocus: 0.26 },
  } as Partial<Mood>);
  return m;
}
/** point-light strength for the time (lamps barely matter at noon) */
export function lampFor(t: TimeId, w: WeatherId) {
  const base = ({ dawn: 0.45, day: 0.25, overcast: 0.65, sunset: 0.9, dusk: 1.05, night: 1.35 } as const)[t];
  return base * (w === 'storm' ? 1.25 : w === 'rain' || w === 'embers' ? 1.12 : 1);
}
/** cn: a Chinese place (the 黄巾 region) — autumn drops yellow-brown elm / poplar leaves, not red maple (which reads Japanese) */
export function weatherAmbient(w: WeatherId, s: SeasonId, t: TimeId, cn = false): Ambient[] {
  const A = { x0: -22, z0: -22, x1: 22, z1: 22 }, out: Ambient[] = [];
  if (w === 'rain') out.push({ kind: 'rain', color: t === 'day' || t === 'dawn' ? 0xd8eafc : 0xcce0f8, rate: 120, area: A });
  if (w === 'storm') out.push({ kind: 'storm', color: 0xe2f0ff, rate: 165, area: A }, { kind: 'dust', color: 0x7e8a9c, rate: 4, area: A });
  if (w === 'snow') {
    const brightDay = t === 'day' || t === 'dawn';
    out.push({ kind: 'snow', color: brightDay ? 0xffffff : 0xf4f9ff, rate: 58, area: A });
    if (brightDay) out.push({ kind: 'snow', color: 0x6c8db8, rate: 20, area: A });
  }
  if (w === 'petals') out.push({ kind: 'petals', color: 0xf4b8c8, rate: 8, area: A }, { kind: 'petals', color: 0xfcdce4, rate: 4, area: A });
  if (w === 'embers') out.push({ kind: 'embers', color: 0xff7e30, rate: 9.5, area: A, y: [0.2, 2.2] }, { kind: 'embers', color: 0xffc058, rate: 3.5, area: A, y: [0.4, 2.8] }, { kind: 'dust', color: 0x7a6c66, rate: 4.5, area: A });
  if (w === 'mist') out.push({ kind: 'dust', color: 0xd0d8e4, rate: 5.5, area: A, y: [0.3, 2.6] });
  if (s === 'autumn' && w !== 'rain' && w !== 'storm' && w !== 'snow') out.push(cn ? { kind: 'leaves', color: 0xc89a3a, rate: 1.8, area: A } : { kind: 'leaves', color: 0xd8482a, rate: 2.2, area: A }, { kind: 'leaves', color: cn ? 0x9a7a3a : 0xe8902e, rate: 0.9, area: A });
  if (t === 'night' && s === 'summer' && w === 'clear') out.push({ kind: 'fireflies', color: 0xc8ff8a, rate: 1.6, area: { x0: -14, z0: -14, x1: 14, z1: -1 } });
  if ((t === 'dusk' || t === 'sunset' || t === 'night') && s !== 'winter' && w !== 'snow' && w !== 'storm' && w !== 'rain' && w !== 'embers') out.push({ kind: 'fireflies', color: 0xffc070, rate: 0.45, area: { x0: -14, z0: -14, x1: 14, z1: -6 } });
  if (w !== 'rain' && w !== 'storm' && w !== 'snow' && w !== 'mist' && w !== 'embers') out.push({ kind: 'dust', color: 0xe8d8c8, rate: 1.5 });
  return out;
}
