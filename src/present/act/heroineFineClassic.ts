// 旧版细格子刘白造型（保留进入「行头」皮肤列表，供随时切回经典初版外观）：
// - FINE_HAT_CLASSIC（竹笠青衫·旧版）：明黄草编斗笠 + 青灰武袍 + 左侧黑漆铜饰刀鞘 + 麻布缠臂护腕
// - FINE_WHITE_CLASSIC（素发蓝袍·旧版）：白发高马尾 + 褪肩米白内袖 + 腰间系空袖 + 青蓝战袍 + 黑腰带
import { VoxChar, type Col } from '../look/voxkit';
import { CELL } from '../bestiary/kit';
import type { ModelDef } from '../bestiary/models';

const C = {
  HAIR: 0xe8e8ee, HAIR_L: 0xf6f6fc, HAIR_D: 0xbcbcc8, RED: 0xc23a30, RED_D: 0x8a2420,
  ROBE: 0x34405a, ROBE_L: 0x4c5c80, ROBE_D: 0x222b3e, INNER: 0xdfd8ca, WRAP: 0xdad2c2, WRAP_D: 0xb0a696,
  SASH: 0x1a1a22, SASH_L: 0x343442, SKIN: 0xe0b896, SKIN_D: 0xc09674, TROU: 0x1e2230, BOOT: 0x18181e, BOOT_L: 0x30303c,
  EDGE: 0xf2f6fc, STEEL: 0x949eae, IRON: 0x4a4e58,
} as const;

type Pal = { [K in keyof typeof C]: number };

const HAT = {
  ...C, ROBE: 0x364254, ROBE_L: 0x52647c, ROBE_D: 0x222a36, INNER: 0xebe4d4,
  SASH: 0x1b191e, SASH_L: 0x32303c, WRAP: 0xa49b8a, WRAP_D: 0x6e665a,
  SKIN: 0xe4bca0, SKIN_D: 0xbe9274, HAIR: 0xeeeef6, HAIR_L: 0xfafaff, HAIR_D: 0xbac0d6,
  TROU: 0x202430, BOOT: 0x543826, BOOT_L: 0x6e4c36, RED: 0xc43028, RED_D: 0x7e1c20,
};
const STRAW = 0xcfa85a, STRAW_D = 0x8e6b30, STRAW_DD = 0x63481e, STRAW_L = 0xe8c87e;
const RED_L = 0xde4a3a, LEATH = 0x523624, LACQ = 0x1a181e, BRONZE = 0xb8893a, BRONZE_L = 0xe2ba64;

const B = (v: VoxChar, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Col | null) =>
  v.part(part).box(x0, y0, z0, x1, y1, z1, c);

function CBox(v: VoxChar, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Col, r = 1) {
  v.part(part);
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const ex = Math.min(x - x0, x1 - x), ez = Math.min(z - z0, z1 - z);
    if (ex + ez < r) continue;
    for (let y = y0; y <= y1; y++) v.set(x, y, z, c);
  }
  return v;
}

function skeleton(v: VoxChar, ribbons: 'tie' | 'knot') {
  v.bone('hips', 'root', 0, 22, 0).bone('spine', 'hips', 0, 26, 0).bone('chest', 'spine', 0, 32, 0)
    .bone('neck', 'chest', 0, 38, 0).bone('head', 'neck', 0, 41, 0).bone('jaw', 'head', 0, 45, 2).bone('hat', 'head', 0, 55, 0)
    .bone('cape', 'chest', 0, 36, -4)
    .bone('shL', 'chest', 8, 38, 0).bone('armL', 'shL', 8, 38, 0).bone('foreL', 'armL', 8, 30, 0).bone('handL', 'foreL', 8, 22, 0)
    .bone('shR', 'chest', -8, 38, 0).bone('armR', 'shR', -8, 38, 0).bone('foreR', 'armR', -8, 30, 0).bone('handR', 'foreR', -8, 22, 0)
    .bone('weapon', 'handR', -7, 19, 1).bone('offhand', 'handL', 8, 20, 0)
    .bone('legL', 'hips', 4, 22, 0).bone('shinL', 'legL', 4, 12, 0).bone('footL', 'shinL', 4, 4, 0)
    .bone('legR', 'hips', -4, 22, 0).bone('shinR', 'legR', -4, 12, 0).bone('footR', 'shinR', -4, 4, 0)
    .bone('hrA1', 'head', 0, ribbons === 'tie' ? 54.5 : 48, -9.5).bone('hrA2', 'hrA1', 0, 45, -11).bone('hrA3', 'hrA2', 0, 34, -11)
    .bone('blade', 'weapon', -7, 19, 6)
    .bone('swTassel', 'weapon', -7.5, 17, -5.5)
    .bone('sashT', 'hips', 2.5, 25, 4)
    .bone('hipSlv1', 'hips', -5, 25, -5.5).bone('hipSlv2', 'hipSlv1', -5, 21, -5.5).bone('hipSlv3', 'hipSlv2', -5, 17, -5.5)
    .bone('hairL', 'head', 5.5, 49, 4.5).bone('hairR', 'head', -6.5, 49, 4.5);
  if (ribbons === 'tie') v.bone('bfA1', 'head', 4, 53, -10.5).bone('bfA2', 'bfA1', 4, 43, -10.5).bone('bfA3', 'bfA2', 4, 32, -10.5)
    .bone('bfB1', 'head', -4, 53, -10.5).bone('bfB2', 'bfB1', -4, 44, -10.5);
  else v.bone('bfA1', 'head', 3.5, 47, -10.5).bone('bfA2', 'bfA1', 3.5, 34, -10.5).bone('bfA3', 'bfA2', 3.5, 22, -10.5)
    .bone('bfB1', 'head', -4.5, 47, -10.5).bone('bfB2', 'bfB1', -4.5, 34, -10.5);
}

function legs(v: VoxChar, P: Pal, o: { sole?: number; shinTop?: number } = {}) {
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R', X = (a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-1 - b, -1 - a]);
    const [x0, x1] = X(2, 5);
    B(v, 'foot' + L, x0, 0, -2, x1, 0, 5, P.BOOT); B(v, 'foot' + L, x0, 1, -2, x1, 1, 5, P.BOOT_L); B(v, 'foot' + L, x0, 2, -2, x1, 3, 3, P.BOOT); B(v, 'foot' + L, x0, 2, 4, x1, 2, 4, P.BOOT); B(v, 'foot' + L, x0, 3, -2, x1, 3, 3, P.BOOT_L);
    if (o.sole != null) B(v, 'foot' + L, x0, 0, -2, x1, 0, 5, o.sole);
    const [s0, s1] = X(3, 5);
    B(v, 'shin' + L, x0, 4, -2, x1, 5, 1, P.BOOT); B(v, 'shin' + L, x0, 5, -2, x1, 5, 1, P.BOOT_L); B(v, 'shin' + L, s0, 6, -2, s1, 6, 0, P.TROU);
    B(v, 'shin' + L, s0, 7, -2, s1, 11, 0, P.WRAP); B(v, 'shin' + L, s0, 7, -2, s1, 7, 0, P.WRAP_D); B(v, 'shin' + L, s0, o.shinTop ?? 10, -2, s1, o.shinTop ?? 10, 0, P.WRAP_D);
    B(v, 'leg' + L, x0, 12, -2, x1, 21, 1, P.TROU);
    const [f0, f1] = X(0, 5), [fi] = X(0, 0);
    B(v, 'leg' + L, f0, 15, -3, f1, 21, 2, P.ROBE); B(v, 'leg' + L, f0, 15, -3, f1, 15, 2, P.ROBE_D); B(v, 'leg' + L, fi, 16, 2, fi, 21, 2, P.ROBE_L);
  }
}

function torso(v: VoxChar, P: Pal) {
  B(v, 'hips', -6, 22, -4, 5, 25, 3, P.ROBE);
  B(v, 'spine', -5, 26, -4, 4, 31, 3, P.ROBE); B(v, 'spine', -5, 26, -4, 4, 29, 3, P.SASH); B(v, 'spine', -5, 29, -4, 4, 29, 3, P.SASH_L); B(v, 'spine', -5, 26, -4, 4, 26, 3, P.ROBE_D);
  B(v, 'chest', -7, 32, -4, 6, 36, 3, P.ROBE); B(v, 'chest', -6, 37, -3, 5, 37, 2, P.ROBE_L);
  B(v, 'chest', -5, 35, -4, 4, 36, -4, P.ROBE_L);
  B(v, 'chest', -2, 35, 3, 1, 37, 3, P.INNER); B(v, 'chest', -2, 37, 2, 1, 37, 2, P.INNER);
  B(v, 'chest', 2, 32, 3, 2, 36, 4, P.ROBE_L); B(v, 'spine', 2, 30, 3, 2, 31, 4, P.ROBE_L);
  CBox(v, 'neck', -2, 38, -2, 1, 39, 1, P.SKIN, 1); CBox(v, 'neck', -2, 38, -2, 1, 38, 1, P.SKIN_D, 1); B(v, 'neck', -1, 40, -1, 0, 40, 0, P.SKIN_D);
}

function arms(v: VoxChar, P: Pal, o: { armR: number; foreL: number; cuffL: number }) {
  B(v, 'armL', 6, 30, -2, 9, 36, 1, P.ROBE); B(v, 'armL', 6, 36, -2, 9, 36, 1, P.ROBE_L);
  B(v, 'foreL', 6, 24, -2, 8, 29, 0, o.foreL); B(v, 'foreL', 6, 22, -2, 9, 23, 1, o.cuffL);
  B(v, 'handL', 6, 17, -2, 8, 21, 0, P.SKIN); B(v, 'handL', 8, 18, -2, 8, 20, 0, P.SKIN_D); B(v, 'handL', 6, 19, 1, 6, 20, 1, P.SKIN);
  B(v, 'armR', -10, 30, -2, -7, 36, 1, o.armR);
  B(v, 'handR', -9, 16, -2, -7, 21, 1, P.SKIN); B(v, 'handR', -9, 17, -2, -9, 20, 1, P.SKIN_D);
}

function sword(v: VoxChar, P: Pal) {
  const IR_D = 0x2a2e38, IR = 0x464c5a, IR_L = 0x6c7486, GR_D = 0x181922, GR_L = 0x2c2f3f;
  const BL_E = 0xf4f8ff, BL_M = 0xbecad8, BL_S = 0x525c6e;
  B(v, 'handR', -8, 18, -2, -7, 19, 1, null);
  B(v, 'weapon', -8, 18, -3, -8, 19, 3, GR_D);
  B(v, 'weapon', -8, 18, -1, -8, 19, -1, GR_L);
  B(v, 'weapon', -8, 18, 1, -8, 19, 1, GR_L);
  B(v, 'weapon', -8, 17, -7, -8, 17, -4, IR_D);
  B(v, 'weapon', -8, 20, -7, -8, 20, -4, IR_L);
  B(v, 'weapon', -8, 18, -7, -8, 19, -7, IR);
  B(v, 'weapon', -8, 18, -4, -8, 19, -4, IR);
  B(v, 'weapon', -8, 17, 4, -8, 17, 4, IR_D);
  B(v, 'weapon', -8, 18, 4, -8, 19, 4, IR);
  B(v, 'weapon', -8, 20, 4, -8, 20, 4, IR_L);
  B(v, 'swTassel', -8, 12, -6, -8, 12, -5, P.RED_D);
  B(v, 'swTassel', -8, 13, -6, -8, 14, -5, P.RED);
  B(v, 'swTassel', -8, 15, -6, -8, 16, -5, RED_L);
  B(v, 'blade', -9, 16, 5, -7, 16, 5, IR_D);
  B(v, 'blade', -9, 17, 5, -7, 19, 5, IR);
  B(v, 'blade', -9, 20, 5, -7, 20, 5, IR_L);
  B(v, 'blade', -8, 17, 6, -8, 17, 32, BL_E);
  B(v, 'blade', -8, 18, 6, -8, 18, 32, BL_M);
  B(v, 'blade', -8, 19, 6, -8, 19, 32, BL_S);
  B(v, 'blade', -8, 18, 33, -8, 19, 34, BL_E);
  B(v, 'blade', -8, 19, 35, -8, 19, 35, BL_E);
}

function sculptedHead(v: VoxChar, P: Pal, o: { knotY?: number; crownTip?: boolean; underBrimTail?: boolean } = {}) {
  const redL = P.RED === C.RED || P.RED === HAT.RED ? RED_L : P.RED;
  B(v, 'neck', -2, 41, -2, 1, 41, 1, null);
  // 瓜子脸精致下颌（同步新版 5 套刘白脸型：正面逐层收尖至 y=40 2 格尖下巴，后下颌斜削显脖颈折线）
  B(v, 'head', -1, 40, 1, 0, 40, 5, P.SKIN);
  B(v, 'head', -2, 41, 0, 1, 41, 5, P.SKIN);
  B(v, 'head', -3, 42, -1, 2, 42, 4, P.SKIN);
  B(v, 'head', -2, 42, 5, 1, 42, 5, P.SKIN);
  B(v, 'head', -4, 43, -2, 3, 43, 4, P.SKIN);
  B(v, 'head', -3, 43, 5, 2, 43, 5, P.SKIN);
  B(v, 'head', -4, 44, -2, 3, 44, 5, P.SKIN);
  for (const y of [42, 43, 44]) CBox(v, 'head', -6, y, -6, 5, y, -3, P.HAIR, 2);
  B(v, 'head', -4, 41, -5, 3, 41, -4, P.HAIR_D);
  B(v, 'head', -3, 41, -3, 2, 41, -3, P.HAIR_D);
  CBox(v, 'head', -6, 45, -6, 5, 50, 5, P.SKIN, 2);
  CBox(v, 'head', -6, 45, -6, 5, 50, -3, P.HAIR, 2);
  v.part('head');
  for (const y of [45, 46, 47, 48]) {
    for (let x = -7; x <= 6; x++) for (let z = -7; z <= 6; z++) {
      const ex = Math.min(x - (-7), 6 - x), ez = Math.min(z - (-7), 6 - z);
      if (ex + ez < 3) continue;
      const inX = Math.min(x - (-6), 5 - x), inZ = Math.min(z - (-6), 5 - z);
      if (x >= -6 && x <= 5 && z >= -6 && z <= 5 && (inX + inZ >= 2)) continue;
      v.set(x, y, z, y === 48 && z >= 2 ? redL : y === 45 ? P.RED_D : P.RED);
    }
  }
  const ky = (o.knotY ?? 46) - 1;
  B(v, 'head', -2, ky, -8, 1, ky + 4, -8, P.RED); B(v, 'head', -2, ky + 4, -8, 1, ky + 4, -8, redL);
  CBox(v, 'head', -7, 49, -7, 6, 51, 6, P.HAIR, 3);
  CBox(v, 'head', -6, 52, -6, 5, 52, 5, P.HAIR, 2);
  CBox(v, 'head', -5, 53, -5, 4, 54, 4, P.HAIR, 2);
  CBox(v, 'head', -4, 55, -4, 3, 55, 3, P.HAIR_L, 2);
  if (o.crownTip) B(v, 'head', -2, 56, -2, 1, 56, 1, P.HAIR_L);
  B(v, 'head', -5, 43, -7, 4, 51, -7, P.HAIR); B(v, 'head', -2, 43, -7, -2, 51, -7, P.HAIR_D); B(v, 'head', 1, 43, -7, 1, 51, -7, P.HAIR_D);
  B(v, 'head', -2, 52, 5, 1, 52, 5, P.HAIR_L);
  B(v, 'head', -2, 49, 6, 1, 49, 6, null);
  for (const s of [-1, 1] as const) {
    const rx = (n: number) => (s > 0 ? n : -1 - n);
    const ox = s > 0 ? 5 : -6, hp = s > 0 ? 'hairL' : 'hairR';
    v.part('head').set(rx(3), 49, 6, P.HAIR_L).set(rx(3), 48, 6, P.HAIR).set(rx(4), 48, 5, P.HAIR).set(rx(4), 47, 5, P.HAIR);
    B(v, 'head', ox, 49, 4, ox, 50, 4, P.HAIR);
    B(v, hp, ox, 39, 4, ox, 48, 4, P.HAIR);
    B(v, hp, ox, 37, 4, ox, 38, 4, P.HAIR_D);
  }
  if (o.underBrimTail) {
    CBox(v, 'head', -3, 39, -9, 2, 44, -7, P.HAIR, 1); B(v, 'head', -2, 39, -9, 1, 40, -9, P.HAIR_D); B(v, 'head', -2, 44, -8, 1, 44, -7, P.RED);
  }
}

function tails(v: VoxChar, band: number, bandD: number, at: 'tie' | 'knot') {
  if (at === 'tie') {
    B(v, 'bfA1', 3, 43, -11, 4, 53, -11, band); B(v, 'bfA2', 3, 32, -11, 4, 42, -11, band); B(v, 'bfA3', 3, 21, -11, 4, 31, -11, band); B(v, 'bfA3', 3, 21, -11, 4, 21, -11, bandD);
    B(v, 'bfB1', -5, 44, -11, -4, 53, -11, band); B(v, 'bfB2', -5, 34, -11, -4, 43, -11, band); B(v, 'bfB2', -5, 34, -11, -4, 34, -11, bandD);
  } else {
    B(v, 'bfA1', 0, 35, -9, 1, 45, -9, band); B(v, 'bfA2', 0, 23, -9, 1, 34, -9, band); B(v, 'bfA3', 0, 12, -9, 1, 22, -9, band); B(v, 'bfA3', 0, 12, -9, 1, 12, -9, bandD);
    B(v, 'bfB1', -3, 35, -9, -2, 45, -9, band); B(v, 'bfB2', -3, 25, -9, -2, 34, -9, band); B(v, 'bfB2', -3, 25, -9, -2, 25, -9, bandD);
  }
}

export function buildClassicWhiteFine(): VoxChar {
  const v = new VoxChar(CELL / 2), P = { ...C } as unknown as Pal;
  skeleton(v, 'tie'); legs(v, P); torso(v, P);
  B(v, 'hipSlv1', -6, 21, -6, -4, 25, -5, P.ROBE);
  B(v, 'hipSlv2', -6, 17, -6, -4, 20, -5, P.ROBE);
  B(v, 'hipSlv3', -6, 13, -6, -4, 16, -5, P.ROBE); B(v, 'hipSlv3', -6, 13, -6, -4, 14, -5, P.ROBE_D);
  B(v, 'sashT', 1, 20, 4, 3, 25, 4, P.SASH); B(v, 'sashT', 2, 18, 4, 3, 19, 4, P.SASH_L);
  B(v, 'chest', -7, 34, -4, -5, 36, 3, P.INNER); B(v, 'chest', -6, 37, -3, -5, 37, 2, P.INNER); B(v, 'chest', -4, 32, 3, -4, 37, 3, P.ROBE_D);
  arms(v, P, { armR: P.INNER, foreL: P.ROBE, cuffL: P.ROBE_D });
  B(v, 'foreR', -9, 22, -2, -7, 29, 0, P.WRAP); B(v, 'foreR', -9, 24, -2, -7, 24, 0, P.WRAP_D); B(v, 'foreR', -9, 27, -2, -7, 27, 0, P.WRAP_D);
  B(v, 'foreR', -10, 28, -2, -7, 29, 1, P.INNER);
  sword(v, P);
  sculptedHead(v, P, { knotY: 48 });
  B(v, 'hrA1', -3, 45, -11, 2, 57, -10, P.HAIR); B(v, 'hrA1', -3, 45, -11, -3, 57, -10, P.HAIR_D);
  B(v, 'hrA2', -2, 34, -11, 1, 44, -10, P.HAIR); B(v, 'hrA2', -2, 34, -11, -2, 44, -10, P.HAIR_D);
  B(v, 'hrA3', -1, 24, -11, 0, 33, -10, P.HAIR); B(v, 'hrA3', -1, 24, -11, 0, 25, -10, P.HAIR_D);
  B(v, 'hat', -3, 54, -12, 2, 56, -6, P.RED); B(v, 'hat', -3, 54, -12, 2, 54, -6, P.RED_D);
  B(v, 'hat', -5, 54, -11, -4, 56, -11, P.RED); B(v, 'hat', 3, 54, -11, 4, 56, -11, P.RED);
  tails(v, P.RED, P.RED_D, 'tie');
  return v;
}

export function buildClassicHatFine(): VoxChar {
  const v = new VoxChar(CELL / 2), P = { ...HAT } as unknown as Pal;
  skeleton(v, 'knot'); legs(v, P, { sole: STRAW_D, shinTop: 11 }); torso(v, P);
  B(v, 'chest', -7, 37, -4, -7, 37, 3, null); B(v, 'chest', 6, 37, -4, 6, 37, 3, null);
  B(v, 'chest', -6, 37, -4, -6, 37, -4, null); B(v, 'chest', 5, 37, -4, 5, 37, -4, null);
  B(v, 'chest', -6, 37, 3, -6, 37, 3, null); B(v, 'chest', 5, 37, 3, 5, 37, 3, null);
  B(v, 'legL', 6, 15, -2, 6, 17, 1, P.ROBE); B(v, 'legL', 6, 15, -2, 6, 15, 1, P.ROBE_D);
  B(v, 'legR', -7, 15, -2, -7, 17, 1, P.ROBE); B(v, 'legR', -7, 15, -2, -7, 15, 1, P.ROBE_D);
  B(v, 'neck', -2, 41, -2, 1, 41, 1, null);
  B(v, 'sashT', 2, 18, 4, 2, 25, 4, P.RED); B(v, 'sashT', 3, 22, 4, 3, 25, 4, P.RED);
  B(v, 'hips', 6, 23, -18, 7, 24, 1, LACQ); B(v, 'hips', 6, 23, 1, 7, 24, 1, BRONZE); B(v, 'hips', 6, 24, 1, 7, 24, 1, BRONZE_L);
  B(v, 'hips', 6, 23, -8, 7, 24, -7, BRONZE); B(v, 'hips', 6, 23, -18, 7, 24, -18, BRONZE);
  arms(v, P, { armR: P.ROBE, foreL: P.WRAP, cuffL: P.WRAP });
  B(v, 'armL', 9, 36, -2, 9, 36, 1, null); B(v, 'armR', -10, 36, -2, -10, 36, 1, null);
  B(v, 'armR', -10, 35, -2, -7, 35, 1, P.ROBE_L); B(v, 'armR', -9, 36, -2, -7, 36, 1, P.ROBE_L);
  B(v, 'foreR', -9, 22, -2, -7, 29, 0, P.WRAP); B(v, 'foreR', -9, 27, -2, -7, 27, 0, P.WRAP_D);
  B(v, 'foreR', -9, 22, -2, -7, 25, 0, LEATH); B(v, 'foreR', -9, 24, -2, -7, 24, 0, 0x362216); B(v, 'foreR', -9, 25, -2, -7, 25, 0, 0x6c4a32);
  B(v, 'foreL', 6, 22, -2, 9, 23, 1, null); B(v, 'foreL', 6, 27, -2, 8, 27, 0, P.WRAP_D);
  B(v, 'foreL', 6, 22, -2, 8, 25, 0, LEATH); B(v, 'foreL', 6, 24, -2, 8, 24, 0, 0x362216); B(v, 'foreL', 6, 25, -2, 8, 25, 0, 0x6c4a32);
  sword(v, P);
  sculptedHead(v, P, { knotY: 46, crownTip: true, underBrimTail: true });
  tails(v, P.RED, P.RED_D, 'knot');
  const hatBox = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number) => {
    v.part('hat');
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      if (!v.get(x, y, z)) v.set(x, y, z, c);
    }
  };
  const brim = (y0: number, y1: number, c: number) => { hatBox(-18, y0, -12, 17, y1, 11, c); hatBox(-15, y0, -15, 14, y1, 14, c); hatBox(-12, y0, -18, 11, y1, 17, c); };
  hatBox(-14, 50, -10, 13, 50, 9, STRAW_DD); hatBox(-10, 50, -14, 9, 50, 13, STRAW_DD);
  brim(51, 52, STRAW);
  v.paint(c => (c.part === 'hat' && c.y === 51 && (!v.get(c.x + 1, 51, c.z) || !v.get(c.x - 1, 51, c.z) || !v.get(c.x, 51, c.z + 1) || !v.get(c.x, 51, c.z - 1)) ? STRAW_D : null));
  hatBox(-11, 53, -8, 10, 54, 7, STRAW); hatBox(-8, 53, -11, 7, 54, 10, STRAW);
  v.paint(c => (c.part === 'hat' && c.y === 53 && c.x >= -11 && c.x <= 10 && c.z >= -8 && c.z <= 7 ? STRAW_D : null));
  hatBox(-8, 55, -7, 7, 56, 6, STRAW_L); hatBox(-7, 55, -8, 6, 56, 7, STRAW_L);
  hatBox(-5, 57, -5, 4, 58, 4, STRAW_L); hatBox(-3, 59, -3, 2, 59, 2, STRAW_L); hatBox(-1, 60, -1, 0, 60, 0, 0x3e3228);
  return v;
}

export const FINE_HAT_CLASSIC: ModelDef = { id: 'fine_hat_classic', name: '竹笠青衫（旧版）', group: '职业', role: '蒙眼女刀客', line: '', kind: 'biped', attack: 'dual', tip: 38, build: buildClassicHatFine };
export const FINE_WHITE_CLASSIC: ModelDef = { id: 'fine_white_classic', name: '素发蓝袍（旧版）', group: '职业', role: '蒙眼女刀客', line: '', kind: 'biped', attack: 'dual', tip: 38, build: buildClassicWhiteFine };
