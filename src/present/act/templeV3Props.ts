// Ruined Temple Setpiece v3 — Architectural Voxel Props for Spiral Ascent & Climax
// Authentic 0.14m Han temple voxel craft (strictly rectilinear blocks, HC palette, zero smooth primitives for solid props):
//   - Spiral stepping debris platforms (Han tiled roof chunks, fractured flagstone slabs, crimson timber decks, pavilion corners)
//   - Grouped architectural ruins (带瓦垄屋面、梁与斗拱、带柱础红柱、残墙) rising coherently in parallax
//   - Shi Lei's natural layered geological rock cliff pillar topped with a torn corner of the ruined temple platform base
//   - QTE #1 sweeping charred vermilion temple crossbeam
//   - QTE #3 splittable two-half Great Bronze Bell (intact until slash arc cleaves it cleanly down the middle)
//   - Auto-dodge sheared crimson column
//   - Voxel halberd lightning gather (segmented jagged arcs + cubic electric sparks, white core + violet-white edge, 12fps stepped)
import * as THREE from 'three';
import { VoxWorld } from '../look/voxkit';
import { HC } from '../asm/hanmo/hj_temple_kit';
import { VoxelBoxBatch } from './elementFx';

const C = 0.14;

function makeBox(w: VoxWorld) {
  return (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number | null, glow = 0) => {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
    const ay = Math.min(y0, y1), by = Math.max(y0, y1);
    const az = Math.min(z0, z1), bz = Math.max(z0, z1);
    if (col === null) w.box(ax, ay, az, bx, by, bz, null);
    else w.box(ax, ay, az, bx, by, bz, col, glow);
  };
}

function finishVox(w: VoxWorld, name: string, glow = 1.35): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  for (const m of w.build({ glow })) {
    if (m.name === 'shadowTile') {
      m.geometry.dispose();
      continue;
    }
    m.castShadow = false;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

function paveTop(w: VoxWorld, x0: number, x1: number, z0: number, z1: number, yTop: number) {
  for (let z = z0; z <= z1; z++) {
    const row = Math.floor(z / 6);
    const off = (row & 1) ? 4 : 0;
    const jz = ((z % 6) + 6) % 6 === 0;
    for (let x = x0; x <= x1; x++) {
      const jx = (((x + off) % 8) + 8) % 8 === 0;
      const tid = Math.abs(Math.floor((x + off) / 8) * 11 + row * 7) % 3;
      const col = (jz || jx) ? HC.joint : (tid === 0 ? HC.slab : tid === 1 ? HC.slabB : HC.slabC);
      w.set(x, yTop, z, col);
    }
  }
}

export type DebrisPlatformKind = 'roof' | 'slab' | 'beam_deck' | 'pavilion';

/**
 * Build a walkable rising temple debris platform whose top landing surface is strictly flush at local y = 0
 * (top voxel row = y = -1 so y_max = 0.0m -> hero boots land cleanly at y = 0 with zero floating or clipping!).
 */
export function buildSpiralDebrisPlatform(kind: DebrisPlatformKind, seed: number): THREE.Group {
  const w = new VoxWorld(C, true);
  const B = makeBox(w);
  const hw = kind === 'slab' ? 11 : kind === 'pavilion' ? 12 : 10; // ~2.8..3.4m wide
  const hd = kind === 'beam_deck' ? 13 : 12;                       // ~3.4..3.7m long

  if (kind === 'roof') {
    // Torn Han tiled roof section: slate blue-grey tiles + raised 筒瓦垄 tile ridges flush at y=-1, dark timber rafters & crimson eaves underneath
    B(-hw, -4, -hd, hw, -2, hd, HC.woodD);
    for (let rx = -hw + 2; rx <= hw - 2; rx += 4) {
      B(rx, -6, -hd - 2, rx + 1, -4, hd + 2, HC.char);
    }
    B(-hw, -2, -hd, hw, -1, hd, HC.tile);
    for (let tx = -hw + 1; tx <= hw - 1; tx += 3) {
      B(tx, -1, -hd, tx, -1, hd, HC.tileL);
    }
    // Weathered vermilion eave fascia along one side + subtle ember edge
    B(-hw, -4, hd - 1, hw, -2, hd, HC.red);
    B(-hw, -4, -hd, hw, -2, -hd + 1, HC.redD);
    B(hw - 2, -3, -hd + 2, hw, -2, -hd + 5, HC.ember, 1);
    // Hanging broken dougong bracket stub underneath
    B(-3, -10, -3, 3, -5, 3, HC.woodD);
    B(-5, -8, -2, 5, -6, 2, HC.redD);
  } else if (kind === 'beam_deck') {
    // Heavy fallen crimson-lacquer tie-beam deck with cross purlins & dougong brackets
    B(-hw, -3, -hd, hw, -1, hd, HC.wood);
    for (let bz = -hd; bz <= hd; bz += 5) {
      B(-hw - 1, -4, bz, hw + 1, -1, bz + 1, HC.woodD);
    }
    B(-hw, -2, -hd, -hw + 2, -1, hd, HC.red);
    B(hw - 2, -2, -hd, hw, -1, hd, HC.red);
    // Iron clamping straps
    for (const bz of [-8, 0, 8]) {
      B(-hw, -4, bz - 1, hw, -1, bz, 0x353f4e);
    }
    // Hanging broken stone & timber underside (compact so upper chunks never block camera sightline!)
    B(-hw + 3, -8, -hd + 3, hw - 3, -4, hd - 3, HC.stoneDD);
    B(-hw + 6, -11, -hd + 6, hw - 6, -8, hd - 6, HC.earthD);
  } else if (kind === 'pavilion') {
    // Fractured temple pavilion corner: weathered flagstones + broken crimson column drum on outer rim (clear of center runway!)
    paveTop(w, -hw + 1, hw - 1, -hd + 1, hd - 1, -1);
    B(-hw, -1, -hd, hw, -1, -hd, HC.stoneL);
    B(-hw, -1, hd, hw, -1, hd, HC.stoneL);
    B(-hw, -4, -hd, hw, -2, hd, HC.stoneD);
    B(-hw + 3, -8, -hd + 3, hw - 3, -4, hd - 3, HC.stoneDD);
    B(-hw + 6, -11, -hd + 6, hw - 6, -8, hd - 6, HC.earthD);
    // Low broken vermilion column stub & stone kerb on far-outer edge only (never blocks center path!)
    const sx = (seed & 1) ? hw - 2 : -hw + 2;
    B(sx - 1, 0, -2, sx + 1, 1, 2, HC.stoneL);
    B(sx - 1, 2, -1, sx + 1, 8, 1, HC.red);
    B(sx - 1, 9, -1, sx, 10, 0, HC.char);
  } else {
    // Cracked Han courtyard flagstone slab with jagged uprooted earthen underside & hanging roots
    paveTop(w, -hw + 1, hw - 1, -hd + 1, hd - 1, -1);
    B(-hw, -1, -hd, hw, -1, -hd, HC.stoneL);
    B(-hw, -1, hd, hw, -1, hd, HC.stoneL);
    B(-hw, -4, -hd, hw, -2, hd, HC.stoneD);
    B(-hw + 3, -8, -hd + 3, hw - 3, -4, hd - 3, HC.stoneDD);
    B(-hw + 6, -11, -hd + 5, hw - 6, -8, hd - 5, HC.earth);
    // Hanging crooked roots
    B(-4, -15, 2, -4, -11, 2, 0x4e3522);
    B(3, -14, -3, 3, -11, -3, 0x4e3522);
  }

  return finishVox(w, `templeV3Platform_${kind}_${seed}`, 1.25);
}

export type ArchAssemblyKind = 'roof_eave' | 'beam_dougong' | 'column_plinth' | 'ruined_wall';

/**
 * Build recognizable, intentional Han temple architectural pieces (ZERO small scattered random blocks!):
 *   - roof_eave: 带瓦垄的屋面 (stepped slate roof with raised 筒瓦垄 tile ridges, rafters, crimson fascia & ridge finial)
 *   - beam_dougong: 梁与斗拱 (heavy vermilion tie-beam carrying multi-tier stepped 斗拱 brackets & purlins)
 *   - column_plinth: 带柱础的红柱 (crimson lacquer pillar seated on carved pale stone 柱础 plinth + broken architrave)
 *   - ruined_wall: 残墙 (dressed Han stone base + weathered grey-brick temple wall section + stepped broken tile coping)
 */
export function buildAmbientTempleFragment(idx: number): THREE.Group {
  const w = new VoxWorld(C, true);
  const B = makeBox(w);
  const kinds: readonly ArchAssemblyKind[] = ['roof_eave', 'beam_dougong', 'column_plinth', 'ruined_wall'];
  const kind = kinds[idx % kinds.length];

  if (kind === 'roof_eave') {
    // Broad recognizable Han tiled roof section (~2.8m × 2.2m) with prominent 筒瓦垄 ridges & stepped eave corner
    B(-10, -2, -8, 10, 0, 8, HC.woodD);
    for (let rx = -9; rx <= 9; rx += 4) {
      B(rx, -4, -10, rx + 1, -2, 10, HC.char);
    }
    B(-10, 0, -8, 10, 1, 8, HC.tile);
    B(-10, 2, -6, 10, 2, 4, HC.tile);
    B(-10, 3, -4, 10, 3, 1, HC.tileD);
    for (let tx = -9; tx <= 9; tx += 3) {
      B(tx, 1, -8, tx, 2, 8, HC.tileL);
      B(tx, 3, -6, tx, 3, 4, HC.tileL);
    }
    // Raised main ridge bar + vermilion eave fascia
    B(-10, 4, -3, 10, 5, -1, HC.tileL);
    B(-10, -2, 7, 10, 0, 8, HC.red);
    B(-10, -2, -8, 10, 0, -7, HC.redD);
  } else if (kind === 'beam_dougong') {
    // Heavy crimson lacquer tie-beam (~3.4m long) + two stepped 斗拱 bracket sets seated cleanly on top
    B(-12, -2, -2, 12, 1, 2, HC.red);
    B(-12, -2, -2, 12, -1, 2, HC.redD);
    B(-13, -1, -1, -12, 0, 1, HC.char);
    B(12, -1, -1, 13, 0, 1, HC.char);
    for (const bx of [-6, 6]) {
      // Base bearing block (栌斗)
      B(bx - 2, 1, -2, bx + 2, 3, 2, HC.woodD);
      // Mid bracket arm (华拱 + 泥道拱)
      B(bx - 4, 3, -1, bx + 4, 5, 1, HC.wood);
      B(bx - 1, 3, -4, bx + 1, 5, 4, HC.red);
      // Upper cap purlin
      B(bx - 3, 5, -3, bx + 3, 6, 3, HC.woodD);
    }
    // Iron reinforcement straps on beam
    for (const ix of [-9, 0, 9]) {
      B(ix, -2, -3, ix + 1, 2, 3, 0x353f4e);
    }
  } else if (kind === 'column_plinth') {
    // Tall broken crimson temple pillar (~3.5m) rooted on a broad carved pale stone plinth (柱础)
    B(-5, -12, -5, 5, -10, 5, HC.stoneD);
    B(-4, -10, -4, 4, -8, 4, HC.stoneL);
    B(-3, -8, -3, 3, -7, 3, HC.slab);
    // Plus-section crimson lacquer shaft
    B(-2, -7, -2, 2, 10, 2, HC.red);
    B(-2, -7, -2, -1, 10, 2, HC.redD);
    // Splintered charred top + remnant upper bracket arm
    B(-1, 10, -1, 2, 13, 1, HC.char);
    B(-6, 7, -1, 5, 9, 1, HC.woodD);
    B(-4, 9, -2, 4, 10, 2, HC.tileD);
  } else {
    // Ruined Han temple brick wall section (~3.0m wide × 2.4m tall) with dressed ashlar base & broken tiled coping
    B(-11, -8, -3, 11, -5, 3, HC.stoneD);
    B(-11, -5, -2, 11, 3, 2, HC.stone);
    // Stepped broken upper wall crown (strictly rectilinear!)
    B(-11, 3, -2, 2, 7, 2, HC.stone);
    B(-11, 7, -2, -3, 9, 2, HC.stoneL);
    // Grey-tile coping ledge atop intact left section
    B(-12, 9, -3, -2, 10, 3, HC.tile);
    for (let tx = -11; tx <= -3; tx += 3) B(tx, 10, -3, tx, 11, 3, HC.tileL);
    // Weathered plaster/timber lintel band
    B(-11, 1, -3, 6, 2, 3, HC.redD);
    // Hanging uprooted foundation soil underneath
    B(-8, -11, -2, 8, -8, 2, HC.earthD);
  }
  return finishVox(w, `templeV3Arch_${kind}_${idx}`, 1.15);
}

function makeRng(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Build Shi Lei's natural layered geological cliff-rock pillar (top deck strictly flush at local y = 0, plunging 36m down!).
 * Matches the rugged strata craft of Phase-2's cloud-sea cliff:
 *   - Top: broken corner of the ruined Han temple platform base (dressed ashlar courses + compacted ochre rammed earth + broken NE corner kerb/column)
 *   - Shaft: 4 fault-offset asymmetric geological quadrants with overhanging eaves, waist pinch, vertical crag ribs, dark vertical clefts,
 *            ochre/slate strata layers + pale mineral seams + clinging earth clumps & orthogonal hanging roots!
 *   - 100% rectilinear big blocks (ZERO diagonal staircases, ZERO stacked grey shipping-container look!).
 */
export function buildShiLeiRockSpire(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'templeV3ShiLeiSpire';

  // ── 1) Top Ruined Temple Platform Base Corner (0.14m VoxWorld, top flush at y = 0!) ──
  const w = new VoxWorld(C, true);
  const B = makeBox(w);
  const hw = 15, hd = 15; // ~4.2m × 4.2m rugged summit

  // Irregular fractured flagstone summit deck (flush at y = -1 so y_max = 0.0m!)
  paveTop(w, -hw + 2, hw - 2, -hd + 2, hd - 2, -1);
  // Broken jutting outer flagstone tongues on W, N, E edges
  paveTop(w, -hw - 1, -hw + 2, -9, 6, -1);
  paveTop(w, hw - 2, hw + 1, -11, 4, -1);
  paveTop(w, -10, 8, -hd - 1, -hd + 2, -1);
  paveTop(w, -8, 7, hd - 2, hd + 1, -1);

  // Dressed Han ashlar foundation rim (条石, y = -8..-2)
  B(-hw + 1, -7, -hd + 1, hw - 1, -2, hd - 1, 0x766c5d);
  B(-hw - 1, -6, -9, -hw + 1, -2, 6, 0x867b6a);
  B(hw - 1, -6, -11, hw + 1, -2, 4, 0x645b4f);
  B(-10, -6, -hd - 1, 8, -2, -hd + 1, 0x74695b);
  B(-8, -6, hd - 1, 7, -2, hd + 1, 0x827666);
  // Thin dark mortar course seam (y = -8)
  B(-hw + 2, -8, -hd + 2, hw - 2, -8, hd - 2, 0x52483e);
  // Compacted warm ochre rammed-earth temple plinth (夯土, y = -18..-9)
  B(-hw + 2, -17, -hd + 2, hw - 2, -9, hd - 2, 0x745f49);
  B(-hw + 1, -14, -hd + 3, hw - 3, -12, hd - 1, 0x8b745b);

  // Ruined temple platform corner architecture strictly along FAR NORTH rim (z = -15..-11, never blocks Shi Lei!)
  // Broken grey-brick parapet wall + stone balustrade corner + snapped vermilion column on stone plinth!
  B(-14, 0, -14, -4, 6, -11, HC.stoneD);
  B(-14, 6, -14, -8, 9, -11, HC.stone);
  B(-15, 9, -15, -7, 10, -10, HC.tile);
  for (let tx = -14; tx <= -8; tx += 3) B(tx, 10, -15, tx, 11, -10, HC.tileL);
  // Snapped crimson pillar + carved stone plinth on NW platform corner
  B(-13, 0, -10, -9, 2, -6, HC.stoneL);
  B(-12, 2, -9, -10, 14, -7, HC.red);
  B(-12, 14, -9, -11, 16, -8, HC.char);
  // Low broken stone altar kerb & fallen carved cornice on NE edge
  B(6, 0, -14, 13, 4, -11, HC.stoneD);
  B(9, 4, -14, 13, 6, -11, HC.stoneL);

  root.add(finishVox(w, 'templeV3SpireTopBase', 1.25));

  // ── 2) Natural Faulted Geological Cliff Column (y = -2.3..-38.0m, VoxelBoxBatch, 1 draw call!) ──
  const batch = new VoxelBoxBatch(260, {
    name: 'templeV3SpireBedrock',
    emissive: false,
    shade: true,
    toneMapped: true,
  });

  const cTmp = new THREE.Color();
  // Calibrated for unlit VoxelBoxBatch under night storm skies: deep weathered basalt-umber & dark slate (NEVER bright sandy beige!)
  const tintFace = (hex: number, litSide: boolean, depthFade = 0): number => {
    cTmp.setHex(hex);
    if (litSide) {
      cTmp.r = Math.min(1, cTmp.r * 1.08 + 0.01);
      cTmp.g = Math.min(1, cTmp.g * 1.05 + 0.008);
      cTmp.b = Math.min(1, cTmp.b * 1.04 + 0.01);
    } else {
      cTmp.r *= 0.72;
      cTmp.g *= 0.74;
      cTmp.b = Math.min(1, cTmp.b * 0.86 + 0.014);
    }
    if (depthFade > 0) {
      cTmp.lerp(new THREE.Color(0x222030), Math.min(0.48, depthFade));
    }
    return cTmp.getHex();
  };

  const strataSide = [0x3c332e, 0x312b29, 0x282427, 0x443933];
  const strataTop  = [0x50453e, 0x433b37, 0x393438, 0x584b43];
  const seamHex = 0x5c524a;

  const baseHW = 2.45;
  const baseHD = 2.45;

  // Dramatic asymmetric geological profile: wide temple plinth -> overhanging rock eave (-4..-8m) -> sculpted waist pinch (-11..-19m) -> jagged lower buttress flare (-19..-38m)!
  interface SpireSlice {
    yTop: number; yBot: number;
    wSW: number; wSE: number; wNW: number; wNE: number;
    dS: number; dN: number;
    si: number;
  }
  const slices: readonly SpireSlice[] = [
    { yTop:  -2.3, yBot:  -5.0, wSW: 1.06, wSE: 0.92, wNW: 0.96, wNE: 1.02, dS: 1.02, dN: 0.94, si: 0 },
    { yTop:  -5.0, yBot:  -8.4, wSW: 1.24, wSE: 0.86, wNW: 0.92, wNE: 1.14, dS: 1.16, dN: 0.88, si: 1 }, // Strong SW/NE overhanging rock eaves!
    { yTop:  -8.4, yBot: -12.0, wSW: 0.88, wSE: 1.14, wNW: 1.08, wNE: 0.84, dS: 0.92, dN: 1.04, si: 2 }, // Counter-balanced SE rock ledge!
    { yTop: -12.0, yBot: -16.0, wSW: 0.72, wSE: 0.78, wNW: 0.76, wNE: 0.70, dS: 0.78, dN: 0.74, si: 3 }, // Tight sculpted waist pinch!
    { yTop: -16.0, yBot: -20.6, wSW: 0.94, wSE: 0.72, wNW: 0.86, wNE: 0.92, dS: 0.90, dN: 0.82, si: 0 }, // Mid jagged rock shelf!
    { yTop: -20.6, yBot: -26.2, wSW: 0.82, wSE: 1.04, wNW: 0.78, wNE: 0.88, dS: 0.96, dN: 0.84, si: 1 }, // Asymmetric lower buttress!
    { yTop: -26.2, yBot: -32.4, wSW: 1.02, wSE: 0.92, wNW: 0.98, wNE: 0.94, dS: 1.04, dN: 0.94, si: 2 }, // Flaring bedrock footing!
    { yTop: -32.4, yBot: -40.0, wSW: 1.16, wSE: 1.08, wNW: 1.10, wNE: 1.04, dS: 1.12, dN: 1.06, si: 3 },
  ];

  // Fault-offset vertical shifts so strata layers NEVER line up like stacked boxes!
  const faultOff = { sw: 0.0, se: -0.95, nw: 0.65, ne: -0.55 };
  for (let idx = 0; idx < slices.length; idx++) {
    const sl = slices[idx];
    const df = Math.max(0, (-sl.yTop - 16) / 36);
    const baseS = strataSide[sl.si];
    const baseT = strataTop[sl.si];
    const altS  = strataSide[(sl.si + 1) % strataSide.length];
    const altT  = strataTop[(sl.si + 1) % strataTop.length];

    // Inner solid spine so fault shifts never create see-through gaps
    const cw = Math.min(sl.wSW, sl.wSE, sl.wNW, sl.wNE) * 0.72;
    const cd = Math.min(sl.dS, sl.dN) * 0.72;
    batch.pushBounds(-baseHW * cw, sl.yBot, -baseHD * cd, baseHW * cw, sl.yTop, baseHD * cd, tintFace(0x50443b, false, df), tintFace(0x635549, false, df));

    const pushQuad = (qx0: number, qx1: number, qz0: number, qz1: number, yShift: number, lit: boolean, alt: boolean) => {
      const yt = Math.min(-2.2, sl.yTop + yShift);
      const yb = sl.yBot + yShift * 0.85;
      if (yt - yb < 0.4) return;
      const sc = tintFace(alt ? altS : baseS, lit, df);
      const tc = tintFace(alt ? altT : baseT, lit, df);
      const bc = tintFace(0x453932, false, df);
      batch.pushBounds(qx0, yb, qz0, qx1, yt, qz1, sc, tc, bc);
      // Pale mineral strata seam along upper & mid rock column
      if (idx > 0 && idx < 6) {
        const sm = tintFace(seamHex, lit, df * 0.6);
        batch.pushBounds(qx0 - 0.08, yt - 0.24, qz0 - 0.08, qx1 + 0.08, yt + 0.04, qz1 + 0.08, sm, sm, sc);
      }
    };

    pushQuad(-baseHW * sl.wSW,  baseHW * 0.06, -baseHD * 0.08,  baseHD * sl.dS,        faultOff.sw, true,  false);
    pushQuad(-baseHW * 0.04,    baseHW * sl.wSE, -baseHD * 0.08, baseHD * sl.dS * 0.92, faultOff.se, false, true);
    pushQuad(-baseHW * sl.wNW,  baseHW * 0.08, -baseHD * sl.dN,  baseHD * 0.08,        faultOff.nw, true,  true);
    pushQuad(-baseHW * 0.06,    baseHW * sl.wNE, -baseHD * sl.dN, baseHD * 0.08,       faultOff.ne, false, false);
  }

  // Sculpted vertical crag buttress ribs + dark vertical fissure clefts on S, W & E faces!
  const rng = makeRng(7331);
  const southCrags: ReadonlyArray<readonly [number, number, number, number, boolean]> = [
    [-0.74,  -2.6, -24.0, 0.85, true],
    [-0.18,  -3.8, -28.0, 0.72, true],
    [ 0.42,  -3.2, -26.0, 0.90, false],
  ];
  for (let ci = 0; ci < southCrags.length; ci++) {
    const [xf, yT, yB, jut, lit] = southCrags[ci];
    const steps = 5;
    const sh = (yT - yB) / steps;
    let curX = xf * baseHW * 0.85;
    for (let k = 0; k < steps; k++) {
      const yt = yT - k * sh;
      const yb = yt - sh * 1.08;
      const sc = yt > -9 ? 1.02 : yt > -16 ? 0.78 : 0.90;
      const zFace = baseHD * sc;
      const rw = 0.48 + rng() * 0.42;
      const rJut = jut * (0.65 + 0.45 * rng());
      const sHex = tintFace(strataSide[(ci + k) % 4], lit, Math.max(0, (-yt - 14) / 36));
      const tHex = tintFace(strataTop[(ci + k) % 4], lit, Math.max(0, (-yt - 14) / 36));
      batch.pushBounds(curX - rw, yb, zFace - 0.35, curX + rw, yt, zFace + rJut, sHex, tHex, 0x3e332e);
      // Dark vertical fissure cleft alongside crag rib
      batch.pushBounds(curX + rw - 0.08, yb + 0.1, zFace + rJut * 0.4, curX + rw + 0.28, yt - 0.1, zFace + rJut + 0.08, 0x302729, 0x3d3236, 0x261f22);
      curX += (rng() - 0.5) * 0.55;
    }
  }
  // West & East rugged silhouette buttresses
  for (const side of [-1, 1] as const) {
    const lit = side < 0;
    for (let k = 0; k < 6; k++) {
      const yt = -3.0 - k * 5.2 - rng() * 1.2;
      const yb = yt - (3.4 + rng() * 2.4);
      const sc = yt > -9 ? 1.02 : yt > -16 ? 0.76 : 0.92;
      const xFace = side * baseHW * sc;
      const zc = (rng() - 0.5) * baseHD * sc * 1.1;
      const zd = 0.75 + rng() * 0.85;
      const jut = 0.55 + rng() * 0.75;
      const sHex = tintFace(strataSide[(k + (side > 0 ? 2 : 0)) % 4], lit, Math.max(0, (-yt - 14) / 36));
      const tHex = tintFace(strataTop[(k + (side > 0 ? 2 : 0)) % 4], lit, Math.max(0, (-yt - 14) / 36));
      if (side < 0) {
        batch.pushBounds(xFace - jut, yb, zc - zd, xFace + 0.35, yt, zc + zd, sHex, tHex, 0x3e332e);
      } else {
        batch.pushBounds(xFace - 0.35, yb, zc - zd, xFace + jut, yt, zc + zd, sHex, tHex, 0x3e332e);
      }
    }
  }

  // Clinging torn earth/turf clumps & dangling orthogonal voxel roots under the foundation lip
  const turfClumps: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-1.7, -1.6, baseHD + 0.15, 0.75, 1.1],
    [ 0.5, -1.8, baseHD + 0.22, 0.85, 1.3],
    [ 1.8, -1.5, baseHD + 0.12, 0.65, 1.0],
    [-baseHW - 0.15, -1.7, 0.6, 0.65, 1.2],
    [ baseHW + 0.15, -1.6, -0.5, 0.65, 1.2],
  ];
  for (const [tx, ty, tz, tw, th] of turfClumps) {
    batch.pushBounds(tx - tw, ty - th, tz - 0.35, tx + tw, ty, tz + 0.35, 0x6b563f, 0x7e684e, 0x4e3e30);
  }
  const rootSpecs: ReadonlyArray<readonly [number, number, number, number]> = [
    [-1.4, -2.0, baseHD + 0.38, 4.2],
    [ 0.9, -2.2, baseHD + 0.42, 5.0],
    [-baseHW - 0.38, -2.1, -0.4, 4.6],
  ];
  for (const [rx, ry, rz, len] of rootSpecs) {
    let cx = rx, cy = ry, cz = rz;
    for (let s = 0; s < 4; s++) {
      const segH = len / 4;
      batch.pushBounds(cx - 0.10, cy - segH, cz - 0.10, cx + 0.10, cy, cz + 0.10, 0x4f3622, 0x63442c, 0x362417);
      cy -= segH;
      cx += (s % 2 === 0 ? 0.18 : -0.16);
      cz += 0.06;
    }
  }

  batch.commit();
  batch.mesh.frustumCulled = false;
  batch.mesh.userData.noBatch = true;
  root.add(batch.mesh);
  return root;
}

/** QTE #1 (6.80s): Massive burning red-lacquer Han temple crossbeam sweeping horizontally across Liu Bai's mid-air leap! */
export function buildSweepingCrossbeam(): THREE.Group {
  const w = new VoxWorld(C, true);
  const B = makeBox(w);
  // 8.4m long along X (-30..+30 cells), 0.70m cross-section (-2..+2)
  B(-28, -2, -2, 28, 2, 2, HC.woodD);
  B(-28, 2, -2, 28, 2, 2, HC.wood);
  // Vermilion lacquer sleeves
  B(-26, -2, -2, -16, 2, 2, HC.red);
  B(16, -2, -2, 26, 2, 2, HC.red);
  // Splintered charred timber ends with glowing ember tips
  B(-31, -1, -1, -28, 1, 1, HC.char);
  B(28, -1, -1, 31, 1, 1, HC.char);
  B(-32, 0, 0, -30, 0, 0, HC.ember, 1);
  B(30, 0, 0, 32, 0, 0, HC.ember, 1);
  // Iron clamping hoops catching light
  for (const bx of [-22, -10, 0, 10, 22]) {
    B(bx - 1, -3, -3, bx + 1, 3, 3, 0x303a48);
    B(bx, 3, -2, bx, 3, 2, 0x8ea4be);
  }
  return finishVox(w, 'templeV3SweepingBeam', 1.35);
}

/** Auto-dodge (11.1s): Broken crimson lacquer temple column falling overhead for low slide! */
export function buildFallingColumn(): THREE.Group {
  const w = new VoxWorld(C, true);
  const B = makeBox(w);
  // 7.0m horizontal broken pillar along X
  B(-24, -2, -2, 24, 2, 2, HC.red);
  B(-24, -2, -2, 24, -1, 2, HC.redD);
  B(-26, -1, -1, -24, 1, 1, HC.char);
  B(24, -1, -1, 26, 1, 1, HC.char);
  // Stone plinth ring at one end & dougong stub at the other
  B(-23, -3, -3, -19, 3, 3, HC.stoneD);
  B(18, -3, -3, 22, 3, 3, HC.woodD);
  return finishVox(w, 'templeV3FallingColumn', 1.2);
}

export interface SplittableBronzeBell {
  root: THREE.Group;
  leftHalf: THREE.Group;
  rightHalf: THREE.Group;
}

/**
 * QTE #3 (12.70s 铜钟): Ornate Great Bronze Temple Bell built as TWO exact matching halves (x < 0 and x >= 0).
 * When intact, leftHalf and rightHalf sit flush at x = 0; when cleaved by the iai slash arc,
 * they separate cleanly along -X / +X and tumble past both sides of Liu Bai!
 */
export function buildSplittableBronzeBell(): SplittableBronzeBell {
  const root = new THREE.Group();
  root.name = 'templeV3SplittableBell';

  const BELL = {
    deep: 0x1b221c,
    dark: 0x2b3729,
    body: 0x43533d,
    lit: 0x627556,
    patina: 0x285c4c,
    gilt: 0xc29e4c,
    cutGlow: 0xffe48a,
  };

  const buildHalf = (side: -1 | 1): THREE.Group => {
    const w = new VoxWorld(C, true);
    const B = makeBox(w);

    // Stepped 8-sided bell skirt (y = -8..+10, total height ~2.6m, diameter ~2.5m!)
    for (let y = -8; y <= 8; y++) {
      const taper = y > 2 ? Math.floor((y - 2) * 0.55) : 0;
      const r = Math.max(4, 9 - taper);
      const ax = side < 0 ? -r : 0;
      const bx = side < 0 ? -1 : r - 1;
      for (let z = -r; z <= r; z++) {
        for (let x = ax; x <= bx; x++) {
          const axAbs = Math.abs(x + 0.5);
          const azAbs = Math.abs(z);
          if (axAbs + azAbs > r * 1.42) continue;
          const isOuter = axAbs >= r - 1.6 || azAbs >= r - 1 || (axAbs + azAbs >= r * 1.42 - 1.4);
          if (!isOuter && y < 7) continue; // hollow bell interior!
          let col = BELL.body;
          if (y === -8 || y === -7) col = BELL.gilt;
          else if (y === 0 || y === 5) col = BELL.dark;
          else if (y === 7 || y === 8) col = BELL.lit;
          else if ((Math.abs(x) + Math.abs(z) + y) % 5 === 0) col = BELL.patina;
          else if (y < -4) col = BELL.dark;
          w.set(x, y, z, col);
        }
      }
    }
    // Raised 钟乳 (bronze acoustic nipple studs) on outer faces
    for (const sy of [-3, 2]) {
      const sr = sy > 0 ? 8 : 9;
      for (const sz of [-4, 0, 4]) {
        const sx = side < 0 ? -sr : sr - 1;
        B(sx, sy, sz, sx, sy, sz, BELL.gilt);
      }
      const fx = side < 0 ? -4 : 3;
      B(fx, sy, sr, fx, sy, sr, BELL.gilt);
      B(fx, sy, -sr, fx, sy, -sr, BELL.gilt);
    }
    // Crown dragon-loop hanger (钮) at top
    B(side < 0 ? -3 : 0, 9, -2, side < 0 ? -1 : 2, 12, 2, BELL.dark);
    B(side < 0 ? -2 : 0, 12, -1, side < 0 ? -1 : 1, 13, 1, BELL.gilt);

    // Glowing fresh-cut metallic edge along the split plane (visible ONLY once halves separate!)
    const cutX = side < 0 ? -1 : 0;
    for (let y = -8; y <= 8; y++) {
      const taper = y > 2 ? Math.floor((y - 2) * 0.55) : 0;
      const r = Math.max(4, 9 - taper);
      w.set(cutX, y, r - 1, BELL.cutGlow, 1);
      w.set(cutX, y, -(r - 1), BELL.cutGlow, 1);
    }
    return finishVox(w, `templeV3BellHalf_${side < 0 ? 'L' : 'R'}`, 1.45);
  };

  const leftHalf = buildHalf(-1);
  const rightHalf = buildHalf(1);
  root.add(leftHalf, rightHalf);
  root.visible = false;
  return { root, leftHalf, rightHalf };
}

export interface VoxelHalberdLightning {
  root: THREE.Group;
  update(t: number, intensity: number): void;
  dispose(): void;
}

/**
 * Authentic voxel lightning gather around Shi Lei's raised halberd tip (17.25..19.00s):
 *   - ZERO smooth glowing sphere!
 *   - Segmented jagged orthogonal lightning arcs + discrete cubic electric sparks
 *   - White core (#f6f8ff) with violet-white edge (#b59eff / #8e78f0), matching the omen & hall-split bolts!
 *   - Stepped 12fps animation so every frame reads as crisp pixelated electric discharge!
 */
export function buildHalberdVoxelLightning(): VoxelHalberdLightning {
  const root = new THREE.Group();
  root.name = 'templeV3HalberdVoxelLightning';
  root.visible = false;

  const coreBatch = new VoxelBoxBatch(96, {
    name: 'halberdVoltCore',
    emissive: true,
    shade: false,
    toneMapped: true,
    renderOrder: 14,
  });
  const rimBatch = new VoxelBoxBatch(96, {
    name: 'halberdVoltRim',
    emissive: true,
    shade: false,
    toneMapped: true,
    renderOrder: 13,
  });
  // Keep luminance crisp so bloom NEVER turns the jagged voxel arcs into a blurry white sphere!
  (coreBatch.mesh.material as THREE.MeshBasicMaterial).color.setRGB(1.45, 1.48, 1.62);
  (rimBatch.mesh.material as THREE.MeshBasicMaterial).color.setRGB(0.95, 0.80, 1.35);
  coreBatch.mesh.frustumCulled = false;
  rimBatch.mesh.frustumCulled = false;
  root.add(rimBatch.mesh, coreBatch.mesh);

  const pushArcSeg = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, thick: number) => {
    // Strictly axis-aligned stepped segments: razor-bright WHITE core in front, violet-white edge offset BEHIND (-Z) so it NEVER hides the white core!
    const drawSeg = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      const cx = (ax + bx) * 0.5, cy = (ay + by) * 0.5, cz = (az + bz) * 0.5;
      const hx = Math.max(thick, Math.abs(bx - ax) * 0.5 + thick * 0.45);
      const hy = Math.max(thick, Math.abs(by - ay) * 0.5 + thick * 0.45);
      const hz = Math.max(thick, Math.abs(bz - az) * 0.5 + thick * 0.45);
      // Pure white-hot core on front plane
      coreBatch.push(cx, cy, cz + 0.025, hx, hy, hz, 0xf8fbff, 0xffffff, 0xeef4ff);
      // Violet-white border strictly offset BEHIND core (-0.045 in Z) so white core stays 100% crisp & visible!
      rimBatch.push(cx, cy, cz - 0.045, hx + 0.042, hy + 0.042, hz, 0xa88eff, 0xcabaff, 0x7a62e4);
    };
    drawSeg(x0, y0, z0, x1, y0, z0);
    drawSeg(x1, y0, z0, x1, y1, z0);
    drawSeg(x1, y1, z0, x1, y1, z1);
  };

  let lastFrame = -1;
  const update = (t: number, intensity: number) => {
    const frame = Math.floor(t * 12.0);
    if (frame === lastFrame && intensity > 0.05) return;
    lastFrame = frame;

    coreBatch.reset();
    rimBatch.reset();

    const rng = makeRng(frame * 197 + 4129);
    const reach = 0.65 + intensity * 0.85;

    // 1) Razor-sharp white-core cross spark right on the halberd blade fork (with violet edge behind it, NEVER enclosing it!)
    coreBatch.push(0, 0, 0.03, 0.038, 0.22 + intensity * 0.12, 0.038, 0xffffff, 0xffffff, 0xf0f6ff);
    coreBatch.push(0, 0, 0.03, 0.20 + intensity * 0.10, 0.038, 0.038, 0xffffff, 0xffffff, 0xf0f6ff);
    rimBatch.push(0, 0, -0.04, 0.075, 0.26 + intensity * 0.14, 0.04, 0xa88eff, 0xcabaff, 0x7c64e4);
    rimBatch.push(0, 0, -0.04, 0.24 + intensity * 0.12, 0.075, 0.04, 0xa88eff, 0xcabaff, 0x7c64e4);

    // 2) 5 thin segmented orthogonal lightning arcs cracking outward along & above the halberd head
    const arcCount = 5 + (intensity > 0.45 ? 1 : 0);
    for (let a = 0; a < arcCount; a++) {
      const ang = (a / arcCount) * Math.PI * 2 + (rng() - 0.5) * 0.7;
      const upBias = a === 0 ? 1.05 : a === 1 ? 0.7 : (rng() - 0.3) * 0.8;
      let px = 0, py = 0, pz = 0;
      const segs = 3;
      for (let s = 0; s < segs; s++) {
        const step = reach * (0.30 + rng() * 0.26);
        const nx = px + Math.cos(ang + (rng() - 0.5) * 0.85) * step;
        const ny = py + (upBias * 0.55 + (rng() - 0.5) * 0.85) * step;
        const nz = pz + Math.sin(ang + (rng() - 0.5) * 0.85) * step * 0.35;
        pushArcSeg(px, py, pz, nx, ny, nz, s === 0 ? 0.024 : 0.018);
        px = nx; py = ny; pz = nz;
      }
    }

    // 3) Discrete snapping square electric sparks orbiting at quantized voxel positions (pure white & violet-white cubes)
    const sparkCount = Math.round(10 + intensity * 8);
    for (let k = 0; k < sparkCount; k++) {
      const sa = rng() * Math.PI * 2;
      const sr = 0.26 + rng() * reach * 1.25;
      const sx = Math.round((Math.cos(sa) * sr) / 0.07) * 0.07;
      const sy = Math.round(((rng() - 0.35) * reach * 1.55) / 0.07) * 0.07;
      const sz = Math.round((Math.sin(sa) * sr * 0.45) / 0.07) * 0.07;
      const szBox = 0.026 + rng() * 0.024;
      if (k % 3 !== 2) {
        coreBatch.push(sx, sy, sz + 0.02, szBox, szBox, szBox, 0xffffff, 0xffffff, 0xe8f0ff);
      } else {
        rimBatch.push(sx, sy, sz, szBox * 1.15, szBox * 1.15, szBox * 1.15, 0xb096ff, 0xd4c6ff, 0x846ce8);
      }
    }

    coreBatch.commit();
    rimBatch.commit();
  };

  const dispose = () => {
    coreBatch.dispose();
    rimBatch.dispose();
  };

  return { root, update, dispose };
}
