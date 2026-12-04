// 3.5 厘米细格子敌人模型的公用小件（11-18，第二关 / 第三关的敌人用；写法和 hj_models.ts 里那几个一模一样，抄出来公用，
// hj_models.ts 不动）：骨架、草鞋腿、男人的脸、头发、倒角方块、平板。骨骼名字、父子关系和 hj_models 的人形一致（动作代码通用）。
// 铁律同 hj_models：横平竖直的大块、2～3 档颜色、不撒随机点、不走斜线台阶；小臂 / 小腿的外侧面不和上臂 / 大腿共面（弯肘屈膝会闪面）。
import { VoxChar, type Col } from '../../look/voxkit';
import { CELL, type V } from '../../bestiary/kit';
import { ROSTER, type ModelDef } from '../../bestiary/models';

export const SKIN = 0xcc9670, SKIN_D = 0x9c6c4c, HAIR = 0x201814, EYE = 0x140e0a, MOUTH = 0x4a2a1c, LINEN = 0x9a917e, LINEN_D = 0x76705e;
export const STRAW = 0xc4a05a, STRAW_D = 0x9a7a3e, INNER = 0xe6dfcc, GOLD = 0xe2b040, GOLD_D = 0xb08424;

/** one fine cell = 3.5 cm (half a scene cell: a scene block is exactly 2 × 2 × 2 of these) */
export const fine = () => new VoxChar(CELL / 2);
export const B = (v: V, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Col | null, g = 0) => v.part(part).box(x0, y0, z0, x1, y1, z1, c, g);
/** a box with its four vertical edges cut away (a one-cell chamfer down each corner column) */
export function cbox(v: V, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Col, g = 0) {
  v.part(part);
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (!((x === x0 || x === x1) && (z === z0 || z === z1))) for (let y = y0; y <= y1; y++) v.set(x, y, z, c, g);
  return v;
}
/** a box with its four vertical corners chamfered by r cells (clean rounded designer-toy form, zero bumpy stair-steps) */
export function cbox2(v: V, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Col, r = 2, g = 0) {
  v.part(part);
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const ex = Math.min(x - x0, x1 - x), ez = Math.min(z - z0, z1 - z);
    if (ex + ez < r) continue;
    for (let y = y0; y <= y1; y++) v.set(x, y, z, c, g);
  }
  return v;
}
/** a flat plate in the x-y plane at depth z, its four corner cells cut (a one-cell chamfer) */
export function plate(v: V, part: string, x0: number, y0: number, x1: number, y1: number, z: number, c: Col) {
  v.part(part);
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (!((x === x0 || x === x1) && (y === y0 || y === y1))) v.set(x, y, z, c);
  return v;
}
export const SIDES = [['L', 1], ['R', -1]] as const;
/** a left-side x range, mirrored for the right side (cell x ↔ −1 − x) */
export const MX = (s: number, a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-1 - b, -1 - a]);

/** the biped skeleton (the 7 cm joints × 2, in fine cells) — the same bones and parents as hj_models.ts */
export interface Skel {
  hip: number; spine: number; chest: number; neck: number; head: number; jaw: [number, number]; hat: number; cape: [number, number];
  sh: [number, number, number]; fore: number; hand: number; weapon: [number, number, number]; offhand: [number, number, number]; leg: number; knee: number;
}
export function skel(v: V, k: Skel) {
  const [sx, sy, sz] = k.sh;
  v.bone('hips', 'root', 0, k.hip, 0).bone('spine', 'hips', 0, k.spine, 0).bone('chest', 'spine', 0, k.chest, 0)
    .bone('neck', 'chest', 0, k.neck, 0).bone('head', 'neck', 0, k.head, 0).bone('jaw', 'head', 0, k.jaw[0], k.jaw[1]).bone('hat', 'head', 0, k.hat, 0)
    .bone('cape', 'chest', 0, k.cape[0], k.cape[1]);
  for (const [L, s] of SIDES) {
    v.bone('sh' + L, 'chest', s * sx, sy, sz).bone('arm' + L, 'sh' + L, s * sx, sy, sz).bone('fore' + L, 'arm' + L, s * sx, k.fore, sz).bone('hand' + L, 'fore' + L, s * sx, k.hand, sz)
      .bone('leg' + L, 'hips', s * k.leg, k.hip, 0).bone('shin' + L, 'leg' + L, s * k.leg, k.knee, 0).bone('foot' + L, 'shin' + L, s * k.leg, 4, 0);
  }
  v.bone('weapon', 'handR', ...k.weapon).bone('offhand', 'handL', ...k.offhand);
}
/** legs in straw sandals (Liu-Bai-spec chamfered thighs, crisscross wrapped shins, tapered contoured sandals) */
export function sandalLegs(v: V, o: { x0: number; x1: number; z0: number; z1: number; knee: number; hip: number; trou: Col; wrap: boolean; toe: number; skin?: Col; wrapC?: Col; wrapD?: Col; sole?: [Col, Col] }) {
  const sk = o.skin ?? SKIN, zs = o.z1 - 1, W = o.wrapC ?? LINEN, WD = o.wrapD ?? LINEN_D, [S0, S1] = o.sole ?? [STRAW_D, STRAW];
  for (const [L, s] of SIDES) {
    const wide = o.x1 - o.x0 >= 5, [a, b] = MX(s, o.x0, o.x1), [sa, sb] = MX(s, o.x0 + (wide ? 1 : 0), o.x1 - 1), f = 'foot' + L;
    // Chamfered tapered straw sole & contoured instep
    cbox2(v, f, a, 0, o.z0, b, 0, o.toe, S0, 1);
    cbox2(v, f, a, 1, o.z0, b, 1, o.toe, S1, 1);
    cbox2(v, f, sa, 2, o.z0, sb, 3, o.toe - 1, sk, 1);
    if (o.wrap) cbox2(v, f, sa, 2, o.z0, sb, 3, o.z0 + 2, W, 1);
    // Crisscross sandal toe-strap & ankle cuff detail
    B(v, f, sa, 2, zs, sb, 3, zs, S0);
    B(v, f, sa + 1, 1, o.toe, Math.max(sa + 1, sb - 1), 1, o.toe, S0);
    // Tapered chamfered shin with crisscross/banded wrap ties
    cbox2(v, 'shin' + L, sa, 4, o.z0, sb, o.knee - 1, zs, o.wrap ? W : sk, 1);
    if (o.wrap) {
      cbox2(v, 'shin' + L, sa, o.knee - 1, o.z0, sb, o.knee - 1, zs, WD, 1);
      for (let y = 4; y < o.knee - 1; y += 2) {
        cbox2(v, 'shin' + L, sa, y, o.z0, sb, y, zs, WD, 1);
        const cx = ((y >> 1) & 1) ? sa : sb;
        B(v, 'shin' + L, cx, y + 1, zs, cx, y + 1, zs, WD);
      }
    }
    // Chamfered contoured thigh tucked cleanly toward hip
    cbox2(v, 'leg' + L, a, o.knee, o.z0, b, o.hip - 1, o.z1, o.trou, (b - a >= 5 && o.z1 - o.z0 >= 5) ? 2 : 1);
  }
}

/** Liu-Bai-spec contoured booted legs: chamfered tapered sole, rounded vamp + toe-cap, cuffed ankle, chamfered shin greave/wrap, rounded thigh */
export function sculptBootLegs(v: V, o: {
  x0: number; x1: number; z0: number; z1: number; knee: number; hip: number;
  trou: Col; boot: Col; bootD: Col; bootL: Col;
  greave?: Col; greaveTrim?: Col; toe?: number; zOff?: number;
}) {
  const zOff = o.zOff ?? 0;
  const toe = o.toe ?? (o.z1 + 2);
  for (const [L, s] of SIDES) {
    const wide = o.x1 - o.x0 >= 5;
    const [a, b] = MX(s, o.x0, o.x1);
    const [sa, sb] = MX(s, o.x0 + (wide ? 1 : 0), o.x1 - 1);
    const f = 'foot' + L;
    const zs = o.z1 - 1;
    // Tapered chamfered boot sole + contoured rounded upper + reinforced toe cap
    cbox2(v, f, a, zOff, o.z0, b, zOff, toe, o.bootD, 1);
    cbox2(v, f, a, zOff + 1, o.z0, b, zOff + 1, toe, o.boot, 1);
    cbox2(v, f, sa, zOff + 2, o.z0, sb, zOff + 3, toe - 1, o.boot, 1);
    B(v, f, sa, zOff + 1, toe, sb, zOff + 1, toe, o.bootL);
    B(v, f, sa, zOff + 2, toe - 1, sb, zOff + 2, toe - 1, o.bootL);
    // Tapered chamfered shin with cuffed collar & optional contoured greave plate
    cbox2(v, 'shin' + L, sa, zOff + 4, o.z0, sb, o.knee - 1, zs, o.boot, 1);
    cbox2(v, 'shin' + L, sa, o.knee - 2, o.z0, sb, o.knee - 1, zs, o.greaveTrim ?? o.bootL, 1);
    if (o.greave !== undefined) {
      B(v, 'shin' + L, sa, zOff + 6, zs, sb, o.knee - 3, zs, o.greave);
      B(v, 'shin' + L, sa, zOff + 5, zs, sb, zOff + 5, zs, o.bootD);
    } else {
      for (let y = zOff + 5; y < o.knee - 2; y += 2) B(v, 'shin' + L, sa, y, zs, sb, y, zs, o.bootD);
    }
    // Chamfered thigh
    cbox2(v, 'leg' + L, a, o.knee, o.z0, b, o.hip - 1, o.z1, o.trou, (b - a >= 5 && o.z1 - o.z0 >= 5) ? 2 : 1);
  }
  return v;
}

/**
 * Liu-Bai-spec chamfered organic limb segment (eliminates sharp rectangular brick arms/sleeves):
 * octagonal cross-section, smooth deltoid shoulder taper on top, optional highlight ridge & bottom hem shade.
 */
export function sculptLimb(v: V, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: Col, o: {
  colL?: Col;
  colD?: Col;
  /** +1 for left arm (+x outer), -1 for right arm (-x outer): carves smooth natural shoulder slope */
  taperSide?: 1 | -1;
  /** chamfer radius override (default auto from width/depth) */
  r?: number;
} = {}) {
  const w = x1 - x0 + 1, d = z1 - z0 + 1;
  const r = o.r ?? ((w >= 6 && d >= 6) ? 2 : (w >= 4 && d >= 4) ? 1 : 0);
  if (r > 0) cbox2(v, part, x0, y0, z0, x1, y1, z1, col, r);
  else B(v, part, x0, y0, z0, x1, y1, z1, col);
  if (o.colL !== undefined) {
    if (r > 0) cbox2(v, part, x0, y1, z0, x1, y1, z1, o.colL, r);
    else B(v, part, x0, y1, z0, x1, y1, z1, o.colL);
  }
  if (o.colD !== undefined) {
    if (r > 0) cbox2(v, part, x0, y0, z0, x1, y0, z1, o.colD, r);
    else B(v, part, x0, y0, z0, x1, y0, z1, o.colD);
  }
  if (o.taperSide) {
    const ox = o.taperSide > 0 ? x1 : x0;
    const oxIn = o.taperSide > 0 ? x1 - 1 : x0 + 1;
    // Smooth 2-tier deltoid slope: rounds off outer shoulder top corner & front/back edges!
    B(v, part, ox, y1, z0, ox, y1, z1, null);
    if (w >= 5 && y1 - y0 >= 4) {
      B(v, part, ox, y1 - 1, z0, ox, y1 - 1, z0, null);
      B(v, part, ox, y1 - 1, z1, ox, y1 - 1, z1, null);
      B(v, part, oxIn, y1, z0, oxIn, y1, z0, null);
      B(v, part, oxIn, y1, z1, oxIn, y1, z1, null);
    }
    if (w >= 8 && y1 - y0 >= 6) {
      B(v, part, ox, y1 - 2, z0, ox, y1 - 1, z1, null);
      B(v, part, oxIn, y1, z0, oxIn, y1, z1, null);
    }
  }
  return v;
}

/**
 * Liu-Bai-spec curved multi-tier beveled dome pauldron (replaces boxy square roof-tile shoulder pads!):
 * 3 stepped overlapping curved tiers narrowing toward the shoulder crown with chamfered front/back edges.
 */
export function sculptPauldron(v: V, part: string, s: 1 | -1, xIn: number, xOut: number, yBot: number, yTop: number, z0: number, z1: number, o: {
  base: Col;
  dark: Col;
  light: Col;
  trim: Col;
  lace?: Col;
}) {
  const [a, b] = MX(s, xIn, xOut);
  const [ma, mb] = MX(s, xIn, Math.max(xIn + 1, xOut - 1));
  const [ta, tb] = MX(s, xIn, Math.max(xIn, xOut - 2));
  const h = yTop - yBot + 1;
  const yMid = yBot + Math.max(1, Math.floor(h * 0.45));
  const yCrown = Math.max(yMid + 1, yTop - 1);
  // Lower flared beveled skirt tier
  cbox2(v, part, a, yBot, z0, b, Math.min(yMid, yTop), z1, o.base, 2);
  cbox2(v, part, a, yBot, z0, b, yBot, z1, o.trim, 2);
  // Mid curved tier (steps inward & narrows in z for true deltoid dome!)
  if (yCrown > yBot) {
    cbox2(v, part, ma, yMid, z0 + 1, mb, Math.min(yCrown, yTop), z1 - 1, o.base, 2);
    if (o.lace !== undefined) cbox2(v, part, ma, yMid + 1, z0 + 1, mb, yMid + 1, z1 - 1, o.lace, 2);
  }
  // Upper crown cap (rounded top dome)
  if (yTop >= yCrown) {
    cbox2(v, part, ta, yTop, z0 + 2, tb, yTop, z1 - 2, o.light, 1);
  }
  // Crisp inner shadow ridge separating lames
  if (yMid > yBot + 1) cbox2(v, part, a, yMid - 1, z0, b, yMid - 1, z1, o.dark, 2);
  return v;
}

/**
 * Liu-Bai-spec ball-and-socket hip overlap + multi-step flared chamfered A-line skirt/tassets:
 * eliminates boxy split-thigh slabs AND prevents leg-joint cracking during movement!
 */
export function sculptSkirtHalves(v: V, o: {
  hip: number;
  yBot: number;
  xOutTop: number;
  xOutBot: number;
  z0: number;
  z1: number;
  base: Col;
  dark: Col;
  light?: Col;
  trim: Col;
  /** optional hollow hip-skirt overlap collar on 'hips' (Liu Bai signature anti-crack seam!) */
  hipOverlap?: boolean;
}) {
  const yMid = Math.floor((o.yBot + o.hip - 1) / 2);
  for (const [L, s] of SIDES) {
    const [a0, b0] = MX(s, 0, o.xOutTop);
    const [a1, b1] = MX(s, 0, Math.round((o.xOutTop + o.xOutBot) / 2));
    const [a2, b2] = MX(s, 0, o.xOutBot);
    const p = 'leg' + L;
    // Helper: chamfer ONLY outer front/back corners (keep inner centerline seam crisp & flush!)
    const putHalf = (xa: number, xb: number, ya: number, yb: number, za: number, zb: number, col: Col, rOuter: number) => {
      v.part(p);
      for (let x = xa; x <= xb; x++) {
        const exOut = s > 0 ? (xb - x) : (x - xa);
        for (let z = za; z <= zb; z++) {
          const ez = Math.min(z - za, zb - z);
          if (exOut + ez < rOuter) continue;
          for (let y = ya; y <= yb; y++) v.set(x, y, z, col);
        }
      }
    };
    // Upper hip tier
    putHalf(a0, b0, Math.max(yMid + 1, o.yBot + 1), o.hip - 1, o.z0, o.z1, o.base, 2);
    // Mid flared tier
    if (yMid > o.yBot) {
      putHalf(a1, b1, o.yBot + 1, yMid, o.z0, o.z1, o.base, 2);
    }
    // Flared bottom hem tier with contrasting border
    putHalf(a2, b2, o.yBot, Math.min(o.yBot + 1, o.hip - 1), o.z0, o.z1, o.base, 2);
    putHalf(a2, b2, o.yBot, o.yBot, o.z0, o.z1, o.trim, 2);
    // Vertical drapery pleat shadow & subtle highlight columns (Liu Bai skirt language!)
    const [plA, plB] = MX(s, Math.max(2, Math.floor(o.xOutTop * 0.45)), Math.max(2, Math.floor(o.xOutTop * 0.45)));
    B(v, p, plA, o.yBot + 1, o.z1, plB, o.hip - 1, o.z1, o.dark);
    B(v, p, plA, o.yBot + 1, o.z0, plB, o.hip - 1, o.z0, o.dark);
    if (o.light !== undefined) {
      const [hlA, hlB] = MX(s, Math.max(1, Math.floor(o.xOutTop * 0.45) - 1), Math.max(1, Math.floor(o.xOutTop * 0.45) - 1));
      B(v, p, hlA, o.yBot + 1, o.z1, hlB, o.hip - 1, o.z1, o.light);
    }
  }
  if (o.hipOverlap !== false) {
    // Hollow 1-cell outer hip-skirt band on 'hips' overlapping leg top row so hips->thigh flow seamlessly!
    const x0 = -(o.xOutTop + 1), x1 = o.xOutTop;
    const za = o.z0 - 1, zb = o.z1 + 1;
    v.part('hips');
    for (let y = o.hip - 1; y <= o.hip; y++) {
      for (let x = x0; x <= x1; x++) for (let z = za; z <= zb; z++) {
        const ex = Math.min(x - x0, x1 - x), ez = Math.min(z - za, zb - z);
        if (ex + ez < 2) continue;
        // Only outer shell ring at y = hip - 1 (hollow inside so leg tops sit cleanly inside!)
        if (y === o.hip - 1 && x > x0 && x < x1 && z > za && z < zb && ex + ez >= 3) continue;
        v.set(x, y, z, y === o.hip - 1 ? o.dark : o.base);
      }
    }
  }
  return v;
}

/**
 * Liu-Bai-spec draped contoured cape (replaces flat rectangular plywood back-boards!):
 * tapers naturally at the shoulder yoke, flares downward with curved beveled corners,
 * vertical cloth pleat shading, and contrasting trimmed hem.
 */
export function sculptDrapedCape(v: V, o: {
  partTop: string;
  partBot?: string;
  yTop: number;
  yMid?: number;
  yBot: number;
  wTop: number;
  wBot: number;
  zBack: number;
  col: Col;
  colD: Col;
  colL?: Col;
  trim: Col;
}) {
  const yMid = o.partBot ? (o.yMid ?? Math.floor((o.yTop + o.yBot) / 2)) : o.yBot - 1;
  let prevZBase = o.zBack;
  for (let y = o.yTop; y >= o.yBot; y--) {
    const t = o.yTop === o.yBot ? 0 : (o.yTop - y) / (o.yTop - o.yBot);
    const hw = Math.round(o.wTop + (o.wBot - o.wTop) * t);
    const part = (o.partBot && y <= yMid) ? o.partBot : o.partTop;
    const zBase = o.zBack - (t > 0.55 ? 1 : 0);
    const steppedBack = zBase < prevZBase;
    v.part(part);
    for (let x = -hw; x <= hw - 1; x++) {
      const distEdge = Math.min(x - (-hw), (hw - 1) - x);
      const isTrim = y <= o.yBot + 1 || distEdge === 0;
      const isFoldD = !isTrim && (Math.abs(x + 0.5) >= Math.floor(hw * 0.42) && Math.abs(x + 0.5) <= Math.floor(hw * 0.42) + 1);
      const isFoldL = !isTrim && o.colL !== undefined && (y >= o.yTop - 2 || Math.abs(x + 0.5) <= 1.2);
      const c = isTrim ? (y === o.yBot ? o.colD : o.trim) : isFoldD ? o.colD : isFoldL ? o.colL! : o.col;
      // Main draped sheet stays 6-connected across both width flare and z-step transitions (zero detached lower panel!)
      v.set(x, y, zBase, c);
      if (steppedBack) v.set(x, y, prevZBase, c);
      // Soft forward wrap at outer cape edges stays face-connected to the cape body (never floating edge strips!)
      if (distEdge === 0) v.set(x, y, zBase + 1, c);
      if (distEdge > 0 && y >= o.yTop - 1) v.set(x, y, zBase + 1, o.colL ?? o.col);
    }
    prevZBase = zBase;
  }
  return v;
}

/**
 * Compact contoured hand (replaces giant blocky 7×6×7 cube hands!):
 * beveled wrist/knuckle profile, thumb hint, outer shading, optional weapon grip hole.
 */
export function sculptHand(v: V, part: string, s: 1 | -1, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, skin: Col, skinD: Col, gripHole?: { x0: number; x1: number; y0: number; y1: number }) {
  const w = x1 - x0 + 1, d = z1 - z0 + 1;
  if (w >= 4 && d >= 4) cbox2(v, part, x0, y0, z0, x1, y1, z1, skin, 1);
  else B(v, part, x0, y0, z0, x1, y1, z1, skin);
  const ox = s > 0 ? x1 : x0;
  B(v, part, ox, y0, z0 + 1, ox, y1 - 1, Math.max(z0 + 1, z1 - 1), skinD);
  if (gripHole) B(v, part, gripHole.x0, gripHole.y0, z0, gripHole.x1, gripHole.y1, z1, null);
  return v;
}

export type HeadStyle = 'female' | 'scholar' | 'heroic' | 'burly' | 'elder' | 'youth';

/**
 * Liu-Bai-grade multi-tier sculpted 3D head: eliminates wide flat brick ("方块大饼脸") silhouettes
 * with 4-tier chin/jaw taper, rounded temples/cranium, subtle chin underside depth, and 3D sculpted ears.
 * Keeps the front skin plane cleanly flat & full-width at `z = F` so `actorFace.ts` 2× conformal sticker faces
 * never clip at outer eye/cheek corners!
 */
export function sculptHead(v: V, o: {
  y0: number;
  y1: number;
  w?: number;
  F?: number;
  zBack?: number;
  skin: Col;
  skinD: Col;
  style?: HeadStyle;
  ears?: boolean;
  earY?: number;
}) {
  const w = o.w ?? 6;
  const F = o.F ?? 5;
  const zB = o.zBack ?? -w;
  const st = o.style ?? 'heroic';
  const y0 = o.y0;
  const y1 = o.y1;
  const burly = st === 'burly';
  const slim = st === 'female' || st === 'scholar' || st === 'youth';

  // Helper: round back cranium corners heavily (rBack=2), keep front face plane crisp (rFront=1 or 2)
  // so 2× sticker faces get 100% quad coverage across eye/cheek/mouth rows!
  const skullSlice = (xa: number, xb: number, ya: number, yb: number, za: number, zb: number, rFront: number, rBack: number) => {
    v.part('head');
    for (let x = xa; x <= xb; x++) {
      const ex = Math.min(x - xa, xb - x);
      for (let z = za; z <= zb; z++) {
        const ezFront = zb - z;
        const ezBack = z - za;
        if (ex + ezFront < rFront) continue;
        if (ex + ezBack < rBack) continue;
        for (let y = ya; y <= yb; y++) v.set(x, y, z, o.skin);
      }
    }
  };

  // Upper cranium & forehead (y0+5 .. y1): full flat face width at z=F (rFront=2 on w>=6 -> -(w-2)..w-3; rFront=1 on w=5 -> -4..3!)
  const yMidTop = Math.min(y1, y0 + 4);
  if (y1 >= y0 + 5) {
    skullSlice(-w, w - 1, y0 + 5, y1, zB, F, w >= 6 ? 2 : 1, 2);
  }
  // Mid-cheeks (y0+3 .. y0+4): sculpted step-in from temples while keeping full sticker face width!
  if (yMidTop >= y0 + 3) {
    if (burly || w <= 5) {
      skullSlice(-w, w - 1, y0 + 3, yMidTop, zB + 1, F, w >= 6 ? 2 : 1, 2);
    } else {
      skullSlice(-(w - 1), w - 2, y0 + 3, yMidTop, zB + 1, F, 1, 2);
    }
  }
  // Lower jaw / cheek taper (y0+2): Liu-Bai-spec smooth 1-cell front bevel + filled rear jaw (zero side notch!)
  if (y1 >= y0 + 2) {
    skullSlice(-(w - 1), w - 2, y0 + 2, y0 + 2, zB + 1, F, 1, 2);
  }
  // Chin base (y0+1): smooth oval taper (8->6->4 on Liu-Bai-spec slim heads, crisp jaw on heroic/burly)
  if (y1 >= y0 + 1) {
    const cw1 = slim ? Math.max(2, w - 3) : Math.max(2, w - 2);
    skullSlice(-cw1, cw1 - 1, y0 + 1, y0 + 1, zB + 2, F, slim ? 0 : 1, 2);
    // Solid sub-occipital base directly above the neck column so slim/youth heads never form a hollow cavity behind the jaw!
    const baseW1 = burly ? 3 : 2;
    B(v, 'head', -baseW1, y0 + 1, -2, baseW1 - 1, y0 + 1, 1, o.skin);
  }
  // Chin tip (y0): Liu-Bai-spec tucked oval chin (recessed 1 cell back from F on non-burly for natural chin underside contour!)
  const cw0 = slim ? Math.max(1, Math.min(2, w - 4)) : Math.max(2, w - 2);
  const zTip = burly ? F : F - 1;
  skullSlice(-cw0, cw0 - 1, y0, y0, Math.min(zTip - 1, zB + 3), zTip, slim ? 0 : 1, 1);
  // Solid cranial-base socket at y=y0 sitting 100% flush on top of the neck column (prevents head-neck separation on slim/youth/heroic models!)
  // Kept strictly at z <= 1 (behind the tapered chin tip) and shaded o.skinD so the front jawline silhouette stays crisp & oval.
  const baseW0 = burly ? 3 : 2;
  B(v, 'head', -baseW0, y0, -2, baseW0 - 1, y0, 1, o.skinD);
  if (!burly && zTip >= 2) {
    // Soft underside shadow along outer chin edge
    B(v, 'head', -cw0, y0, zTip - 1, -cw0, y0, zTip - 1, o.skinD);
    B(v, 'head', cw0 - 1, y0, zTip - 1, cw0 - 1, y0, zTip - 1, o.skinD);
  }

  // Sculpted 3D ears with inner contour shade (never flat blank sides)
  if (o.ears !== false) {
    const ey = o.earY ?? (y0 + 3);
    const earOuter = burly ? w : w - 1;
    const earInner = burly ? w - 1 : w - 1;
    for (const s of [1, -1] as const) {
      const ex = s > 0 ? earOuter : -1 - earOuter;
      const exIn = s > 0 ? earInner : -1 - earInner;
      B(v, 'head', ex, ey, -1, ex, ey + 2, 0, o.skin);
      B(v, 'head', exIn, ey + 1, 0, exIn, ey + 1, 0, o.skinD);
    }
  }
  return v;
}

/**
 * Liu-Bai-grade dimensional layered belt: base sash + contrasting leather/brocade strap +
 * hollow 3D metal buckle (recessed dark center) + optional hanging streamer tail.
 */
export function layeredBelt(v: V, part: string, x0: number, x1: number, y: number, z0: number, z1: number, o: {
  sash: Col;
  sashD?: Col;
  strap?: Col;
  buckle: Col;
  buckleHole?: Col;
  tailX?: number;
  tailY0?: number;
  tailC?: Col;
  r?: number;
}) {
  const r = o.r ?? 2;
  cbox2(v, part, x0, y, z0, x1, y + 1, z1, o.sash, r);
  if (o.strap !== undefined) cbox2(v, part, x0, y + 1, z0, x1, y + 1, z1, o.strap, r);
  if (o.sashD !== undefined) B(v, part, x0 + 2, y, z1, x1 - 2, y, z1, o.sashD);
  // Hollow 3D buckle 1 cell proud on the front
  const zf = z1 + 1;
  B(v, part, -2, y, zf, 1, y + 1, zf, o.buckle);
  if (o.buckleHole !== undefined) B(v, part, -1, y, zf, 0, y, zf, o.buckleHole);
  if (o.tailX !== undefined && o.tailY0 !== undefined) {
    B(v, part, o.tailX, o.tailY0, zf, o.tailX + 1, y, zf, o.tailC ?? o.sash);
    if (o.sashD !== undefined) B(v, part, o.tailX, o.tailY0, zf, o.tailX + 1, o.tailY0, zf, o.sashD);
  }
  return v;
}

/** Banded leather/cloth bracer cuff detail on forearms (Liu Bai layered wrist-wrap style) */
export function armBracer(v: V, part: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, base: Col, stripe: Col, rim?: Col) {
  B(v, part, x0, y0, z0, x1, y1, z1, base);
  for (let y = y0 + 1; y < y1; y += 2) B(v, part, x0, y, z0, x1, y, z1, stripe);
  if (rim !== undefined) B(v, part, x0, y1, z0, x1, y1, z1, rim);
  return v;
}

/** a man's face on the front plane z = F: 2-row eyes, a frown, a nose one cell proud, a mouth (rows given absolute) */
export function face(v: V, o: { F: number; eyes: [number, number]; eyeY: number; brows: [number, number]; browY: number; nose: [number, number]; noseY: [number, number]; mouth?: [number, number, number]; noseC?: Col; browC?: Col }) {
  const bm = Math.ceil((o.brows[0] + o.brows[1]) / 2), BC = o.browC ?? HAIR;
  v.part('head').symBox(o.eyes[0], o.eyeY, o.F, o.eyes[1], o.eyeY + 1, o.F, EYE).symBox(o.brows[0], o.browY, o.F, o.brows[1], o.browY, o.F, BC)
    .symBox(bm, o.browY + 1, o.F, o.brows[1], o.browY + 1, o.F, BC)
    .box(o.nose[0], o.noseY[0], o.F + 1, o.nose[1], o.noseY[1], o.F + 1, o.noseC ?? SKIN_D);
  if (o.mouth) v.box(o.mouth[0], o.mouth[2], o.F, o.mouth[1], o.mouth[2], o.F, MOUTH);
}
/** hair at the back and the sides of the head, above row y (the face plane and the brow stay skin) */
export function hair(v: V, o: { y: number; back: number; side: number; front: number; c?: Col; skin?: Col }) {
  v.paint(q => (q.y >= o.y && (q.z <= o.back || ((q.x <= -o.side - 1 || q.x >= o.side) && q.z <= o.front)) && q.c === (o.skin ?? SKIN) ? (o.c ?? HAIR) : null), 'head');
}
/** register a model in the bestiary ROSTER (once) */
export const def = (d: ModelDef) => { if (!ROSTER.some(x => x.id === d.id)) ROSTER.push(d); return d; };
