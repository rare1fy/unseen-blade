// Ruined Temple Setpiece v3 — Architectural Voxel Props for Spiral Ascent & Climax
// Authentic 0.14m Han temple voxel craft (strictly rectilinear blocks, HC palette, zero smooth primitives for solid props):
//   - Spiral stepping debris platforms (Han tiled roof chunks, fractured flagstone slabs, crimson timber decks, pavilion corners)
//   - Ambient rising temple ruins orbiting in mid/far parallax
//   - Shi Lei's separate taller jagged rock spire (top deck flush at local y = 0)
//   - QTE #1 sweeping charred vermilion temple crossbeam
//   - QTE #3 splittable two-half Great Bronze Bell (intact until slash arc cleaves it cleanly down the middle!)
//   - Auto-dodge sheared crimson column & tumbling dougong bracket
//   - Halberd-tip thunder orb (voxel diamond core + stepped lightning aura) & Shi Lei's breakable shoulder armor plates
import * as THREE from 'three';
import { VoxWorld } from '../look/voxkit';
import { HC } from '../asm/hanmo/hj_temple_kit';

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
    // Hanging broken stone & timber underside
    B(-hw + 3, -11, -hd + 3, hw - 3, -4, hd - 3, HC.stoneDD);
    B(-hw + 6, -16, -hd + 6, hw - 6, -11, hd - 6, HC.earthD);
  } else if (kind === 'pavilion') {
    // Fractured temple pavilion corner: weathered flagstones + broken crimson column drum on outer rim (clear of center runway!)
    paveTop(w, -hw + 1, hw - 1, -hd + 1, hd - 1, -1);
    B(-hw, -1, -hd, hw, -1, -hd, HC.stoneL);
    B(-hw, -1, hd, hw, -1, hd, HC.stoneL);
    B(-hw, -5, -hd, hw, -2, hd, HC.stoneD);
    B(-hw + 2, -10, -hd + 2, hw - 2, -5, hd - 2, HC.stoneDD);
    B(-hw + 5, -16, -hd + 5, hw - 5, -10, hd - 5, HC.earthD);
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
    B(-hw + 2, -9, -hd + 2, hw - 2, -4, hd - 2, HC.stoneDD);
    B(-hw + 5, -15, -hd + 4, hw - 5, -9, hd - 4, HC.earth);
    B(-hw + 7, -20, -hd + 7, hw - 7, -15, hd - 7, HC.earthD);
    // Hanging crooked roots
    B(-4, -24, 2, -4, -15, 2, 0x4e3522);
    B(3, -23, -3, 3, -15, -3, 0x4e3522);
  }

  return finishVox(w, `templeV3Platform_${kind}_${seed}`, 1.25);
}

/** Build smaller tumbling ambient temple fragments (roof corners, dougong clusters, stone drums) for rich outer parallax! */
export function buildAmbientTempleFragment(idx: number): THREE.Group {
  const w = new VoxWorld(C, true);
  const B = makeBox(w);
  const kind = idx % 3;
  if (kind === 0) {
    // Broken roof eave corner
    B(-6, -1, -5, 6, 1, 5, HC.tile);
    for (let x = -5; x <= 5; x += 3) B(x, 1, -5, x, 2, 5, HC.tileL);
    B(-6, -3, -4, 6, -1, 4, HC.woodD);
    B(-6, -2, 4, 6, -1, 5, HC.red);
  } else if (kind === 1) {
    // Dougong timber bracket cluster
    B(-3, -4, -3, 3, 2, 3, HC.red);
    B(-6, 2, -2, 6, 4, 2, HC.woodD);
    B(-2, 2, -6, 2, 4, 6, HC.wood);
    B(-4, 4, -4, 4, 5, 4, HC.tileD);
  } else {
    // Jagged torn bedrock & stone kerb clump
    B(-5, -4, -5, 5, 1, 5, HC.stoneD);
    B(-4, 1, -4, 4, 2, 4, HC.slab);
    B(-3, -9, -3, 3, -4, 3, HC.earthD);
  }
  return finishVox(w, `templeV3AmbientFrag_${idx}`, 1.15);
}

/**
 * Build Shi Lei's separate taller jagged Han cliff-rock spire (top deck strictly flush at local y = 0, plunging 22m down!).
 * Rising faster & higher ahead of Liu Bai so Shi Lei looms 7..10m above her calling down lightning.
 */
export function buildShiLeiRockSpire(): THREE.Group {
  const w = new VoxWorld(C, true);
  const B = makeBox(w);
  // Broad weathered flagstone summit (3.9m × 3.9m)
  const hw = 14, hd = 14;
  paveTop(w, -hw + 1, hw - 1, -hd + 1, hd - 1, -1);
  B(-hw, -1, -hd, hw, -1, -hd, HC.stoneL);
  B(-hw, -1, hd, hw, -1, hd, HC.stoneL);
  B(-hw, -1, -hd, -hw, -1, hd, HC.stoneL);
  B(hw, -1, -hd, hw, -1, hd, HC.stoneL);

  // Carved stone altar rim & thunder-cracked rock shaft descending 155 cells (~21.7m)
  B(-hw, -5, -hd, hw, -2, hd, HC.stoneD);
  for (let s = 0; s < 14; s++) {
    const yTop = -6 - s * 10;
    const yBot = yTop - 10;
    const shrink = Math.min(6, Math.floor(s * 0.45));
    const ox = ((s * 7) % 3) - 1;
    const oz = ((s * 11) % 3) - 1;
    const rx = Math.max(7, hw - shrink);
    const rz = Math.max(7, hd - shrink);
    const col = s % 3 === 0 ? HC.stoneDD : s % 3 === 1 ? HC.stoneD : HC.earthD;
    B(-rx + ox, yBot, -rz + oz, rx + ox, yTop, rz + oz, col);
    // Subtle thunder-lit fracture seams along south face facing camera
    if (s === 1 || s === 4 || s === 8) {
      B(-3 + ox, yBot + 4, rz + oz, 2 + ox, yBot + 5, rz + oz, 0x9ec8ff, 1);
    }
  }
  // Broken crimson banner pole stub on far north edge of spire (adds silhouette drama without hiding Shi Lei!)
  B(-10, 0, -11, -9, 16, -10, HC.charL);
  B(-10, 10, -10, -7, 15, -10, HC.yel);
  B(9, 0, -11, 10, 12, -10, HC.charL);

  return finishVox(w, 'templeV3ShiLeiSpire', 1.35);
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
    const xLo = side < 0 ? -9 : 0;
    const xHi = side < 0 ? -1 : 8;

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
    void xLo; void xHi;
    return finishVox(w, `templeV3BellHalf_${side < 0 ? 'L' : 'R'}`, 1.45);
  };

  const leftHalf = buildHalf(-1);
  const rightHalf = buildHalf(1);
  root.add(leftHalf, rightHalf);
  root.visible = false;
  return { root, leftHalf, rightHalf };
}

/** Stepped voxel lightning gather orb for Shi Lei's raised halberd tip during 17.3..19.0s standoff! */
export function buildHalberdThunderOrb(): THREE.Group {
  const w = new VoxWorld(0.10, true);
  const B = makeBox(w);
  B(-2, -2, -2, 2, 2, 2, 0xeef8ff, 1);
  B(-3, -1, -1, 3, 1, 1, 0x9ed4ff, 1);
  B(-1, -3, -1, 1, 3, 1, 0x9ed4ff, 1);
  B(-1, -1, -3, 1, 1, 3, 0x9ed4ff, 1);
  const g = finishVox(w, 'templeV3HalberdOrb', 2.2);
  g.visible = false;
  return g;
}
