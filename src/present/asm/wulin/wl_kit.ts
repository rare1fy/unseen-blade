// 第四关 · 锁江（乌林曹军水寨，建安十三年冬）的部件库（wp/regB）。7 厘米一格，铁律同 hanmo：横平竖直的大块，斜面一律几层宽台阶，
// 花纹只画结构（板缝、钉排、铁箍、布边），没有逐格随机色。主色：黑水、焦油黑木、曹军暗红、营帐灰白麻布、铁灰；火光是唯一的暖亮色。
// 所有部件在本地框里搭（k_village.loc：本地 x 横向，本地 z 朝正面，r = 转几个 90°）。
import * as THREE from 'three';
import type { Ctx, Mood } from '../../scenes/stage';
import { M, type W } from '../../scenes/props';
import { loc, locM, type Bx, type P3 } from '../../scenes/k_village';
import type { WeatherId } from '../types';
import { smoke } from '../hanmo/hj_temple_kit';
import { createWaterMesh } from '../../look/water';
export { smoke };

/** 乌林's own light (Locale.mood, applied when the place is put up): a cold winter Yangtze night — deep blue-black sky and water, a low cold fill
 *  and a weak moon for the shadows; the warm light comes from the fires on the water and the lanterns (point lights), and a red-brown
 *  glow along the horizon where the fleet burns. (Wulin locales set seasons: ['winter'], noSnow: true, noLeaves: true.) */
export const WL_MOOD: Mood = {
  // (T4 场景观感返工 12-05: 乌林回归「江夜冷底 · 局域火光池」，与洛阳整城火海彻底分开：
  //  冷月光 + 适度冷色正面补光把深色湿木甲板托到可读明度，黑蓝江水沉底，暖橙只留在火盆 / 船火周围一圈圈光池里。)
  sky: true, bg: 0x080d18, fog: 0x121b2c, fogD: 0.02, hemiSky: 0x647eae, hemiGround: 0x243046, hemiI: 1.65, moon: 0xa2c0f2, moonI: 2.35, key: 0x88a4d0, keyI: 1.45,
  earth: [0x091320, 0x0b1624, 0x08111c], mist: 0x2c3c56, mistA: 0.07, skyTop: 0x050918, skyMid: 0x0f1b34, skyHor: 0x24304a, skyDisc: [-0.30, 0.20, -1], skyDiscCol: [1.02, 1.06, 1.16],
  skyStyle: {
    horGlow: 0x783422, groundCol: 0x0a1728,
    cloudCol: 0x15223a, cloudTop: 0x283a5c, cloudLit: 0x523438,
    stars: 0.80, cloudCover: 0.34, discKind: 'moon', discSize: 0.034,
    glowAz: 0.12, glowFocus: 0.56, drift: 0.9,
  },
  exposure: 1.48, bloomT: 1.05, glowK: 1.85, moonPos: [-7, 14, -8],
};

/** Weather-responsive Wulin night mood: preserves the Chibi burning-fleet night identity while giving mist / rain / storm / embers distinct atmosphere */
export function wulinMood(weather: WeatherId = 'clear', kind: 'dock' | 'camp' | 'tower' = 'dock'): Mood {
  const m: Mood = {
    ...WL_MOOD,
    earth: kind === 'camp' ? [0x1c2224, 0x202628, 0x181e20] : [...WL_MOOD.earth],
    skyDisc: [...(WL_MOOD.skyDisc ?? [-0.34, 0.24, -1])] as [number, number, number],
    skyDiscCol: [...(WL_MOOD.skyDiscCol ?? [1.04, 1.08, 1.18])] as [number, number, number],
    skyStyle: WL_MOOD.skyStyle && typeof WL_MOOD.skyStyle === 'object' ? { ...WL_MOOD.skyStyle } : WL_MOOD.skyStyle,
    moonPos: [...(WL_MOOD.moonPos ?? [-7, 14, -8])] as [number, number, number],
  };
  if (kind === 'tower') {
    m.skyHor = 0x6a2e1e; m.skyDiscCol = [0.95, 0.44, 0.22]; m.mist = 0x483840;
  }
  if (weather === 'mist') {
    m.bg = 0x0c1420; m.fog = 0x1e2c3e; m.fogD = 0.026;
    m.hemiSky = 0x8097b6; m.hemiGround = 0x454450; m.hemiI = 1.72;
    m.moon = 0xb0c5e2; m.moonI = 2.17; m.key = 0xd4b89a; m.keyI = 1.65;
    m.mist = 0x485c74; m.mistA = 0.105;
    m.skyMid = 0x182234; m.skyHor = 0x44404a; m.skyDiscCol = [0.55, 0.44, 0.42];
  } else if (weather === 'rain') {
    m.bg = 0x070c16; m.fog = 0x141d2c; m.fogD = 0.024;
    m.hemiSky = 0x526890; m.hemiGround = 0x222c3c; m.hemiI = 1.55;
    m.moon = 0x8aa4d0; m.moonI = 2.1; m.key = 0x7e98c0; m.keyI = 1.45;
    m.mist = 0x324258; m.mistA = 0.11;
    m.skyTop = 0x040710; m.skyMid = 0x101828; m.skyHor = 0x362a30; m.skyDiscCol = [0.42, 0.30, 0.28];
    m.exposure = 1.52;
  } else if (weather === 'storm') {
    m.bg = 0x050912; m.fog = 0x0f1726; m.fogD = 0.030;
    m.hemiSky = 0x465c84; m.hemiGround = 0x1e2636; m.hemiI = 1.5;
    m.moon = 0x7c96c8; m.moonI = 1.9; m.key = 0x7690b8; m.keyI = 1.4;
    m.mist = 0x28364e; m.mistA = 0.14;
    m.skyTop = 0x03060e; m.skyMid = 0x0d1424; m.skyHor = 0x30242c; m.skyDiscCol = [0.32, 0.24, 0.24];
    m.exposure = 1.5;
  } else if (weather === 'embers') {
    m.bg = 0x0c0e18; m.fog = 0x1c1c28; m.fogD = 0.022;
    m.hemiSky = 0x6c7298; m.hemiGround = 0x34323c; m.hemiI = 1.7;
    m.moon = 0xa8b4d8; m.moonI = 2.15; m.key = 0xa4a6bc; m.keyI = 1.55;
    m.mist = 0x583c36; m.mistA = 0.11;
    m.skyTop = 0x070812; m.skyMid = 0x1e1828; m.skyHor = 0x863620; m.skyDiscCol = [1.05, 0.48, 0.22];
    m.exposure = 1.54;
  }
  return m;
}

/** the water mark: floor cells painted this colour at y = −1 are carved into a water channel by carveWater (as 麦田's ditches) */
export const WATER_MARK = 0x0a1a2a;
export const WL = {
  water: 0x0d1e32, waterL: 0x26405c, bed: 0x080f18,
  deck: 0x4c5460, deckD: 0x3a414c, deckL: 0x5e6774, deckJ: 0x262c34, plank: 0x545d6a,
  /** T4（12-05 返工）：江夜月光下的深色湿木战船甲板（冷月映暗湿木纹，不偏青不偏橙，由火盆/船火局域光池染暖） */
  old: 0x5f5a57, oldD: 0x4a4645, oldL: 0x6f6965, oldJ: 0x2c292b,
  /** the tower ship's top deck: damp oiled planks (dark warm walnut under cold moon so fire braziers pop) */
  oil: 0x62544a, oilD: 0x4e423a, oilL: 0x746558, oilJ: 0x2c2420,
  tar: 0x222226, tarL: 0x36363c, wood: 0x5c4a3c, woodD: 0x3e3228, woodL: 0x78624e,
  red: 0x8a2a22, redD: 0x621c18, redL: 0xa83a2c, black: 0x201e22,
  canvas: 0xb4ae9c, canvasD: 0x948e7e, canvasL: 0xc8c2b0, rope: 0x9a8058, ropeD: 0x7a6440,
  iron: 0x4a4f5a, ironD: 0x30343c, ironL: 0x6e7480,
  // (T4 返工: 大营江滩湿泥——冷夜湿泥底色，暗甲敌人清晰分离，火盆周围投出暖橙光池)
  earth: 0x606664, earthD: 0x4b5150, earthL: 0x707774, mud: 0x3c4344, reed: 0x687258, reedD: 0x4e5842,
  fire: 0xff8a30, fireL: 0xffc45c, ember: 0xe05a1e, char: 0x242020, charL: 0x383230, ash: 0x54504c,
  lamp: 0xffb852, paper: 0xe8dcc0, white: 0xe8e0d0,
};
export const frame = (w: W, x: number, z: number, r = 0) => loc(w, M(x), M(z), r);
/** lift a local box writer vertically by `dy` cells so deck/platform structures stand cleanly on top */
export const up = (B: Bx, dy: number): Bx => (x0, y0, z0, x1, y1, z1, c, g) => B(x0, y0 + dy, z0, x1, y1 + dy, z1, c, g);
/** 同一片甲板的木色连成片。只留整条板缝和交错的搭接。 */
export function deckBoard(across: number, along: number, length: number, body: number, joint: number) {
  const board = Math.floor(across / 7);
  return across - board * 7 === 6 || (along + board * Math.floor(length / 2)) % length === 0 ? joint : body;
}
/** the river: a matte dark sheet (the stage's own water is glossy — under the night camera the moon's highlight on it read as a white
 *  blob); the fires and lanterns still light it warm, which is the reflection we want. Also adds a dark riverbed under it when covering the full stage. */
export function river(c: Ctx, x0: number, z0: number, x1: number, z1: number, y = -0.575) {
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshLambertMaterial({ color: WL.bed }));
  bed.rotation.x = -Math.PI / 2; bed.position.set((x0 + x1) / 2, y - 0.42, (z0 + z1) / 2); bed.receiveShadow = true; c.add(bed);
  const m = createWaterMesh(x1 - x0, z1 - z0, WL.water, { kind: 'river', emissive: 0x060c12, opacity: 0.92 });
  m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); c.add(m);
}
export const faceOf = (s: number) => (s > 0 ? 3 : s < 0 ? 1 : 0);
export const orient = (p: { z: number; s: number }) => (p.z < -8.6 ? 0 : faceOf(p.s));
export const wp = (x: number, z: number, r: number, lx: number, y: number, lz: number): P3 => locM(M(x), M(z), r, lx, y, lz);

/** a plank deck over local [x0..x1] × [z0..z1] at height y (top), planks running along z, a dark seam every 5 cells and a row of iron
 *  nail heads along each joist (every 12 cells across) */
export function deck(B: Bx, x0: number, x1: number, z0: number, z1: number, y: number, o: { along?: 'x' | 'z'; th?: number } = {}) {
  const th = o.th ?? 1, along = o.along ?? 'z';
  B(x0, y - th + 1, z0, x1, y, z1, WL.deck);
  if (along === 'z') { for (let x = x0 + 4; x <= x1; x += 5) B(x, y, z0, x, y, z1, WL.deckJ); for (let z = z0 + 6; z <= z1; z += 12) B(x0, y, z, x1, y, z, WL.deckD); }
  else { for (let z = z0 + 4; z <= z1; z += 5) B(x0, y, z, x1, y, z, WL.deckJ); for (let x = x0 + 6; x <= x1; x += 12) B(x, y, z0, x, y, z1, WL.deckD); }
}
/** a pile under a deck: a square tarred post from the river bed up, an iron band near its head */
export function pile(B: Bx, x: number, z: number, y1: number, y0 = -13) { B(x - 1, y0, z - 1, x + 1, y1, z + 1, WL.tar); B(x - 1, y1 - 3, z - 1, x + 1, y1 - 3, z + 1, WL.ironD); }
/** 曹 flag on a pole: a tall square pole on a stone-weighted foot, a red banner off its top with a black border and a white panel */
export function flagpole(B: Bx, x: number, z: number, H: number, o: { len?: number; wd?: number; burnt?: boolean } = {}) {
  const len = o.len ?? 24, wd = o.wd ?? 12;
  B(x - 3, 0, z - 3, x + 3, 2, z + 3, 0x5a5650); B(x - 1, 0, z - 1, x + 1, H, z + 1, WL.woodD); B(x - 2, H + 1, z - 2, x + 2, H + 1, z + 2, WL.ironL);
  if (o.burnt) { B(x + 2, H - len + 8, z, x + wd - 4, H - 2, z, WL.char); return; }
  B(x + 2, H - len, z, x + wd + 1, H - 1, z, WL.red); B(x + 2, H - len, z, x + wd + 1, H - len, z, WL.black); B(x + wd + 1, H - len, z, x + wd + 1, H - 1, z, WL.black);
  B(x + 4, H - Math.round(len * 0.7), z, x + wd - 2, H - Math.round(len * 0.3), z, WL.white); B(x + 6, H - Math.round(len * 0.6), z, x + wd - 4, H - Math.round(len * 0.4), z, WL.black);
}
/** a camp tent (军帐): a canvas ridge tent — two walls stepping in to a ridge in three tiers, guy-ropes out to stakes, a dark doorway,
 *  a red band along the eave (an officer's: a pennant on the ridge pole) */
export function tent(B: Bx, hw: number, hd: number, H: number, o: { officer?: boolean; lit?: boolean } = {}) {
  const C = WL.canvas, D = WL.canvasD, L = WL.canvasL;
  B(-hw, 0, -hd, hw, Math.round(H * 0.45), hd, C);
  B(-hw + 2, Math.round(H * 0.45) + 1, -hd, hw - 2, Math.round(H * 0.7), hd, C); B(-hw + 5, Math.round(H * 0.7) + 1, -hd, hw - 5, H - 1, hd, L);
  B(-hw, Math.round(H * 0.45), -hd, hw, Math.round(H * 0.45), hd, D); B(-hw + 2, Math.round(H * 0.7), -hd, hw - 2, Math.round(H * 0.7), hd, D);
  B(-2, H, -hd - 1, 2, H + 1, hd + 1, WL.woodD);
  B(-hw, 2, -hd, hw, 3, -hd, WL.red); B(-hw, 2, hd, hw, 3, hd, WL.red);
  B(-4, 0, hd, 4, Math.round(H * 0.55), hd, o.lit ? 0xd88a40 : 0x2a2420, o.lit ? 1 : 0);
  for (const s of [-1, 1]) for (const zz of [-hd + 3, hd - 3]) { B(s * (hw + 6), 0, zz, s * (hw + 6), 2, zz, WL.woodD); B(Math.min(s * hw, s * (hw + 5)), 2, zz, Math.max(s * hw, s * (hw + 5)), 2, zz, WL.rope); }
  if (o.officer) { B(-1, H + 2, -1, 1, H + 14, 1, WL.woodD); B(2, H + 8, 0, 9, H + 13, 0, WL.red); }
}
/** a fire basket (火盆) on an iron tripod: embers and a flame block on top; returns the flame's local point */
export function fireBasket(B: Bx, x: number, z: number, h = 12, lit = true): P3 {
  for (const [a, b] of [[-3, -3], [3, -3], [0, 3]] as const) B(x + a, 0, z + b, x + a, h - 1, z + b, WL.ironD);
  B(x - 4, h, z - 4, x + 4, h + 3, z + 4, WL.iron); B(x - 3, h + 1, z - 3, x + 3, h + 3, z + 3, lit ? WL.ember : WL.ash, lit ? 1 : 0);
  if (lit) B(x - 2, h + 4, z - 2, x + 2, h + 6, z + 2, WL.fire, 1);
  return [x, h + 6, z];
}
/** a hanging lantern on a short arm off a post: red silk body, a glowing middle, dark top and foot */
export function lantern(B: Bx, x: number, z: number, H: number, lit = true) {
  B(x - 1, 0, z - 1, x + 1, H, z + 1, WL.woodD); B(x + 2, H - 1, z, x + 6, H, z, WL.woodD);
  B(x + 4, H - 10, z - 2, x + 8, H - 2, z + 2, WL.red); B(x + 5, H - 9, z - 1, x + 7, H - 3, z + 1, lit ? WL.lamp : WL.redD, lit ? 1 : 0);
  B(x + 4, H - 1, z - 2, x + 8, H - 1, z + 2, WL.black); B(x + 4, H - 11, z - 2, x + 8, H - 11, z + 2, WL.black);
  return [x + 6, H - 6, z] as P3;
}
/** a coil of the great chain lying on a deck: flat square rings in two tones, each ring lying on the one below (the bottom one on y) */
export function chainCoil(B: Bx, x: number, z: number, y: number, R = 7) {
  for (let i = 0; i < 3; i++) { const r = R - i * 2, k = i % 2 ? WL.ironD : WL.iron, k2 = i % 2 ? WL.iron : WL.ironD; B(x - r, y + i, z - r, x + r, y + i, z - r + 2, k); B(x - r, y + i, z + r - 2, x + r, y + i, z + r, k); B(x - r, y + i, z - r, x - r + 2, y + i, z + r, k2); B(x + r - 2, y + i, z - r, x + r, y + i, z + r, k2); }
}
/** the great chain running between two points on a line along local x at height y: square links, alternating flat and on edge */
export function chainRun(B: Bx, x0: number, x1: number, z: number, y: number) {
  for (let x = Math.min(x0, x1), i = 0; x <= Math.max(x0, x1); x += 3, i++) { if (i % 2) B(x, y - 1, z, x + 2, y + 1, z, WL.iron); else B(x, y, z - 1, x + 2, y, z + 1, WL.ironD); }
}
/**
 * a moored warship's hull seen from the deck side (斗舰 / 蒙冲): a long hull along local x — the black tarred sides in three plank strakes
 * stepping out as they rise, a red sheer strake, the deck, a breastwork (女墙) with oar ports, a deckhouse with a stepped roof, a mast with
 * a furled sail; burning: the deckhouse black and broken, flames on it, the sail gone.
 * yOff shifts all hull voxels & fire lights vertically so river-moored hulls sit grounded in the deep water, with their keel extending to y = -14.
 */
export function hull(c: Ctx, x: number, z: number, r: number, o: { L: number; burning?: boolean; mast?: boolean; tall?: number; yOff?: number }) {
  const B0 = frame(c.w, x, z, r), oy = o.yOff ?? 0, B = oy ? up(B0, oy) : B0;
  const hl = Math.round(o.L / 2), b = 16, burn = !!o.burning;
  // submerged tarred keel rooted cleanly down to the -14 riverbed so no hull ever floats over deep river water
  const keelTop = oy - 3;
  if (keelTop >= -14) B0(-hl + 9, -14, -b + 3, hl - 9, keelTop, b - 3, WL.tar);
  // the hull: the waterline row in the dark water, three strakes stepping out by one each, the sheer strake red
  for (let i = 0; i < 4; i++) { const y0 = -2 + i * 4, ins = 3 - i, col = i === 3 ? WL.red : i % 2 ? WL.tarL : WL.tar; B(-hl + ins * 3, y0, -b + ins, hl - ins * 3, y0 + 3, b - ins, col); }
  B(-hl, 14, -b, hl, 14, b, WL.redD);
  // bow and stern: stepped up two tiers at each end
  for (const s of [-1, 1]) { B(s > 0 ? hl - 10 : -hl, 15, -b + 2, s > 0 ? hl : -hl + 10, 19, b - 2, WL.tar); B(s > 0 ? hl - 6 : -hl, 20, -b + 4, s > 0 ? hl : -hl + 6, 22, b - 4, WL.tarL); }
  deck(B, -hl + 10, hl - 10, -b + 1, b - 1, 15, { along: 'x' });
  // the breastwork along both sides (standing on the sheer strake), oar ports in it
  for (const sz of [-b, b]) { B(-hl + 10, 15, sz, hl - 10, 22, sz, WL.woodD); for (let xx = -hl + 14; xx < hl - 12; xx += 8) B(xx, 18, sz, xx + 2, 20, sz, 0x141010); B(-hl + 10, 23, sz, hl - 10, 23, sz, WL.wood); }
  // the deckhouse amidships
  const dh = o.tall ?? 16, dx0 = -Math.round(hl * 0.35), dx1 = Math.round(hl * 0.25);
  if (!burn) {
    B(dx0, 16, -b + 4, dx1, 16 + dh, b - 4, WL.wood); for (let y = 20; y < 16 + dh; y += 5) B(dx0, y, -b + 4, dx1, y, b - 4, WL.woodD);
    B(dx0 - 2, 17 + dh, -b + 2, dx1 + 2, 18 + dh, b - 2, 0x3a3c42); B(dx0 + 2, 19 + dh, -b + 5, dx1 - 2, 20 + dh, b - 5, 0x4c4e55);
    for (let xx = dx0 + 4; xx < dx1 - 2; xx += 7) B(xx, 22, b - 4, xx + 3, 26, b - 4, 0x1a1414);
  } else {
    B(dx0, 16, -b + 4, dx0 + 8, 16 + Math.round(dh * 0.7), b - 4, WL.char); B(dx1 - 6, 16, -b + 4, dx1, 16 + Math.round(dh * 0.4), b - 4, WL.char);
    B(dx0 + 9, 16, -b + 6, dx1 - 7, 18, b - 6, WL.ember, 1); B(dx0 + 10, 19, -b + 8, dx1 - 9, 22, b - 8, WL.fire, 1); B(dx0 + 12, 23, -2, dx1 - 12, 27, 2, WL.fireL, 1);
  }
  // the mast and a furled sail
  if (o.mast !== false) {
    const mx = Math.round(hl * 0.45), MH = 16 + dh + 40;
    B(mx - 1, 16, -1, mx + 1, burn ? MH - 22 : MH, 1, burn ? WL.char : WL.woodD);
    if (!burn) { B(mx - 1, MH - 10, -12, mx + 1, MH - 8, 12, WL.woodD); B(mx - 2, MH - 16, -11, mx + 2, MH - 11, 11, WL.canvasD); B(mx, MH - 18, -10, mx, MH - 16, 10, WL.rope); }
  }
  const lights: P3[] = [];
  if (burn) lights.push(locM(M(x), M(z), r, Math.round((dx0 + dx1) / 2), 24 + oy, 0));
  return { lights, deckY: 15 + oy };
}
