// 第五关 · 许都雪 · 穿堂曲廊（cx_gallery）：廊子绕着结冰的荷池，走在木板上，池中留长裂纹、挂霜薄冰与残雪枯荷。
// 汉魏平直深出檐规制：配齐听雪水榭/曲廊雪门地标与两翼游廊/雪亭/红梅/雪竹/石灯组，修复 solid[0] 板缝接缝，为 ~ 水池激活冰荷冻池细节。
import * as THREE from 'three';
import type { Ctx } from '../../scenes/stage';
import { M, PLAY, SZ, hash } from '../../scenes/props';
import { CELL } from '../../bestiary/kit';
import type { ArenaPlan } from '../arena';
import { moodFor } from '../sky';
import type { Group, Landmark, Layout, Locale, Place, Rect } from '../types';
import { CX, bamboo, column, frame, gardenWall, orient, paintFloor, planks, roofK, up, wp } from './cx_kit';
import { cuiInfill, cuiEdgeDress, cuiDistantBackdrop, manorRoof, lushPlumTree, taihuRock, manorWindow, eaveLantern } from './cx_infill';

const lit = (p: Place) => p.lamp > 0.3;

function areaClear(w: Ctx['w'], x0: number, z0: number, x1: number, z1: number, yCheck = 12) {
  const X0 = M(x0), X1 = M(x1), Z0 = M(z0), Z1 = M(z1);
  for (let x = X0; x <= X1; x += 6) for (let z = Z0; z <= Z1; z += 6) {
    if (w.has(x, yCheck, z) || w.has(x, 6, z)) return false;
  }
  return true;
}

// ------------------------------------------------------------------ landmarks (lakeside winter cloister)
const LANDMARKS: Landmark[] = [
  { id: 'cx_waterpav', name: '听雪水榭', foot: { w: 14.4, d: 6.0 }, tags: ['building', 'pavilion', 'light'], build(c, p) {
    const B = frame(c.w, p.x, p.z, 0), L = lit(p);
    const hw = 90, hd = 32;
    // stepped Han-Wei dressed-granite waterside terrace + snow-capped coping
    B(-hw, 0, -hd, hw, 3, hd, CX.brickD); B(-hw, 4, -hd, hw, 5, hd, CX.stoneD); B(-hw, 6, -hd, hw, 6, hd, CX.stone);
    B(-20, 0, hd + 1, 20, 3, hd + 5, CX.stoneD); B(-20, 0, hd + 6, 20, 1, hd + 8, CX.stone);
    // open lakeside veranda colonnade across the front + whitewashed rear hall with warm candlelit lattice screens
    B(-hw + 4, 7, -hd + 2, hw - 4, 36, 4, CX.plaster);
    for (const wx of [-62, -30, 0, 30, 62]) manorWindow(B, wx, 14, 26, 4);
    const U = up(B, 7);
    for (let x = -hw + 6; x <= hw - 6; x += 28) column(U, x, hd - 5, 29);
    // crimson lakeside balustrade between front pillars (open center bay)
    B(-hw + 6, 7, hd - 5, -18, 12, hd - 4, CX.red); B(18, 7, hd - 5, hw - 6, 12, hd - 4, CX.red);
    B(-hw + 4, 35, hd - 6, hw - 4, 37, hd - 3, CX.woodD);
    for (const lx of [-68, -22, 22, 68]) eaveLantern(B, lx, 29, hd - 1);
    const r1 = manorRoof(B, -hw - 5, hw + 5, -hd - 4, hd + 4, 38, 2, 4);
    // upper snow-watching lantern loft
    B(-46, r1 - 2, -hd + 10, 46, r1 + 16, 4, CX.plaster);
    for (const wx of [-22, 22]) manorWindow(B, wx, r1 + 3, r1 + 12, 4);
    manorRoof(B, -52, 52, -hd + 5, 10, r1 + 17, 2, 4);
    if (L) c.light(wp(p.x, p.z, 0, 0, 24, hd + 6), 0xffc088, 2.3, 8);
  } },
  { id: 'cx_lotusgate', name: '曲廊雪门', foot: { w: 13.8, d: 5.6 }, tags: ['gate', 'garden', 'light'], build(c, p) {
    const B = frame(c.w, p.x, p.z, 0), L = lit(p);
    // central Han-Wei cloister pavilion gateway with twin covered side corridors + flanking bamboo & Taihu rocks
    B(-88, 0, -24, 88, 4, 24, CX.stoneD); B(-88, 5, -24, 88, 5, 24, CX.stone);
    const U = up(B, 6);
    for (const x of [-82, -52, -22, 22, 52, 82]) for (const z of [-18, 16]) column(U, x, z, 28);
    // whitewashed back wall with circular jade moon-window cutouts on left & right wings
    B(-84, 6, -20, -24, 34, -17, CX.plaster); B(24, 6, -20, 84, 34, -17, CX.plaster);
    for (const s of [-1, 1]) {
      B(s * 54 - 8, 13, -18, s * 54 + 8, 25, -16, CX.jade);
      B(s * 54 - 5, 16, -18, s * 54 + 5, 22, -16, CX.ink);
      taihuRock(B, s * 66, 6, 4, 0.78);
      bamboo(up(B, 6), s * 36 - 8, s * 36 + 8, -10, 32, p.seed + (s > 0 ? 9 : 3));
      eaveLantern(B, s * 22, 29, 20);
    }
    B(-86, 35, -22, 86, 37, 20, CX.woodD);
    const r1 = manorRoof(B, -92, 92, -26, 26, 38, 2, 4);
    manorRoof(B, -34, 34, -22, 22, r1 - 2, 2, 3);
    if (L) c.light(wp(p.x, p.z, 0, 0, 24, 24), 0xffc088, 2.2, 7.5);
  } },
];

// ------------------------------------------------------------------ groups (snowy lakeside cloister wings, arbors, plums, bamboo & low lanterns)
const GROUPS: Group[] = [
  { id: 'cx_veranda', name: '雪顶游廊', tags: ['building', 'light'], foot: { w: 4.0, d: 4.2 }, h: 3.8, kinds: ['wing', 'back', 'corner'], size: 'L', weight: 1.5, max: 2, build(c, p) {
    const r = orient(p), B = frame(c.w, p.x, p.z, r);
    B(-24, 0, -20, 24, 3, 20, CX.stoneD); B(-24, 4, -20, 24, 4, 20, CX.stone);
    B(-22, 5, -18, 22, 30, -14, CX.plaster);
    manorWindow(B, 0, 12, 23, -14);
    const U = up(B, 5);
    for (const x of [-18, 0, 18]) column(U, x, 14, 25);
    B(-20, 5, 14, 20, 9, 15, CX.red);
    B(-22, 31, -18, 22, 32, 16, CX.woodD);
    manorRoof(B, -27, 27, -23, 22, 33, 2, 3);
    eaveLantern(B, 0, 24, 17);
    if (lit(p)) c.light(wp(p.x, p.z, r, 0, 22, 20), 0xffc494, 1.8, 5.5);
  } },
  { id: 'cx_snowarbor', name: '临水雪亭', tags: ['pavilion', 'light'], foot: { w: 3.8, d: 3.8 }, h: 4.0, kinds: ['wing', 'back', 'corner'], size: 'L', weight: 1.4, max: 2, build(c, p) {
    const r = orient(p), B = frame(c.w, p.x, p.z, r);
    B(-22, 0, -22, 22, 3, 22, CX.brickD); B(-22, 4, -22, 22, 4, 22, CX.stone);
    const U = up(B, 5);
    for (const a of [-16, 14]) for (const b of [-16, 14]) column(U, a, b, 26);
    B(-16, 5, -16, 16, 10, -15, CX.red); B(-16, 5, -16, -15, 10, 14, CX.red); B(15, 5, -16, 16, 10, 14, CX.red);
    const r1 = manorRoof(B, -24, 24, -24, 24, 34, 2, 3);
    manorRoof(B, -13, 13, -13, 13, r1 - 1, 2, 3);
    eaveLantern(B, 0, 25, 16);
  } },
  { id: 'cx_galplum', name: '临池红梅', tags: ['tree', 'garden'], foot: { w: 3.0, d: 3.0 }, h: 3.6, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.4, max: 2, build(c, p) {
    const B = frame(c.w, p.x, p.z, orient(p));
    B(-18, 0, -18, 18, 2, 18, CX.stoneD); B(-17, 3, -17, 17, 3, 17, CX.snow);
    taihuRock(B, -6, 4, -2, 0.8);
    lushPlumTree(B, 7, 4, 2, 34, p.seed + 23);
  } },
  { id: 'cx_galbamboo', name: '雪竹石灯', tags: ['tree', 'garden'], foot: { w: 2.6, d: 2.6 }, h: 3.6, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.3, max: 2, build(c, p) {
    const B = frame(c.w, p.x, p.z, orient(p));
    B(-15, 0, -14, 15, 2, 14, CX.stoneD); B(-14, 3, -13, 14, 3, 13, CX.snow);
    bamboo(up(B, 4), -12, 6, -4, 38, p.seed + 5);
    B(7, 4, 3, 13, 5, 9, CX.stoneD); B(9, 6, 5, 11, 12, 7, CX.stone);
    B(8, 13, 4, 12, 16, 8, 0xe8b878, 1); B(7, 17, 3, 13, 18, 9, CX.stone); B(8, 19, 4, 12, 19, 8, CX.snow);
  } },
  { id: 'cx_gallow_lantern', name: '池岸石灯', tags: ['low', 'light'], foot: { w: 1.6, d: 1.6 }, h: 1.5, kinds: ['wing', 'back'], size: 'S', weight: 1.3, max: 3, build(c, p) {
    const B = frame(c.w, p.x, p.z, 0);
    B(-8, 0, -8, 8, 2, 8, CX.stoneD); B(-7, 2, -7, 7, 2, 7, CX.snow);
    B(-4, 3, -4, 4, 4, 4, CX.stoneD); B(-2, 5, -2, 2, 11, 2, CX.stone);
    B(-4, 12, -4, 4, 13, 4, CX.stoneD); B(-2, 14, -2, 2, 16, 2, 0xf0be78, 1);
    for (const a of [-3, 3]) for (const b of [-3, 3]) B(a, 14, b, a, 16, b, CX.stoneD);
    B(-5, 17, -5, 5, 18, 5, CX.stone); B(-3, 19, -3, 3, 19, 3, CX.snow);
  } },
  { id: 'cx_gallow_rock', name: '覆雪石矶', tags: ['low', 'stone'], foot: { w: 1.8, d: 1.8 }, h: 1.2, kinds: ['wing', 'back'], size: 'S', weight: 1.2, max: 2, build(c, p) {
    const B = frame(c.w, p.x, p.z, 0);
    B(-10, 0, -10, 10, 2, 10, CX.stoneD); B(-9, 3, -9, 9, 4, 9, CX.stone);
    B(-6, 5, -5, 2, 11, 4, CX.stoneD); B(-5, 12, -4, 1, 13, 3, CX.snow);
    B(4, 5, -2, 8, 10, 2, CX.bronzeD); B(5, 11, -1, 7, 11, 1, 0xe8b26a, 1);
  } },
];
const FILLER: Group[] = [
  { id: 'cx_gal_post', name: '雪廊石桩', tags: ['small'], foot: { w: 0.9, d: 0.9 }, h: 1.0, kinds: ['wing'], size: 'S', max: 5, build(c, p) {
    const B = frame(c.w, p.x, p.z, 0);
    B(-4, 0, -4, 4, 2, 4, CX.stoneD); B(-3, 3, -3, 3, 11, 3, CX.stone); B(-4, 12, -4, 4, 13, 4, CX.snow);
  } },
  { id: 'cx_gal_stone', name: '太湖叠石', tags: ['small'], foot: { w: 1.1, d: 1.1 }, h: 0.9, kinds: ['wing'], size: 'S', max: 4, build(c, p) {
    const B = frame(c.w, p.x, p.z, 0);
    B(-6, 0, -5, 6, 4, 5, CX.stoneD); B(-4, 5, -4, 4, 9, 3, CX.stone); B(-3, 10, -3, 3, 10, 2, CX.snow);
  } },
];

/** Compute the actual central pond bounds (cloister island OR water pits) so drawn rooms never get a spurious solid[0] plank-direction seam! */
function pondRectOf(arena?: ArenaPlan): Rect | null {
  const sh = arena?.shape;
  if (!sh) return null;
  if (!sh.fixed && sh.id === 'cloister' && sh.solid[0]) return sh.solid[0];
  const waterPits = sh.pits.filter(p => p.kind === 'water');
  if (!waterPits.length) return null;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of waterPits) { x0 = Math.min(x0, p.x0); z0 = Math.min(z0, p.z0); x1 = Math.max(x1, p.x1); z1 = Math.max(z1, p.z1); }
  return { x0, z0, x1, z1 };
}

function floor(c: Ctx, f: { layout: Layout; arena?: ArenaPlan }) {
  const pond = pondRectOf(f.arena);
  paintFloor(c, (X, Z, x, z) => {
    const deck = x > PLAY.x0 - 0.48 && x < PLAY.x1 + 0.48 && z > PLAY.z0 - 0.55 && z < PLAY.z1 + 1.1;
    const path = f.layout.path.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
    if (!deck && !path) return X < M(PLAY.x0 - 1.6) || X > M(PLAY.x1 + 1.6) ? CX.snow : 0xb2c2c9;
    const alongX = !!pond && (z < pond.z0 || z > pond.z1);
    const outerBay = Math.abs(x) > PLAY.x1 - 2.5;
    return planks(alongX ? Z : X, alongX ? X : Z, outerBay ? 0x6e5140 : 0x7d5d46, 0x5b4339);
  });
}

function ice(c: Ctx, r: Rect) {
  const x0 = M(r.x0), x1 = M(r.x1) - 1, z0 = M(r.z0), z1 = M(r.z1) - 1;
  const w = x1 - x0, d = z1 - z0, B = frame(c.w, r.x0, r.z0);
  const x = (k: number) => Math.round(w * k), z = (k: number) => Math.round(d * k);
  B(0, -1, 0, w, -1, d, 0x7799ab);
  B(4, -1, 4, x(0.23), -1, z(0.84), 0x9dbbc6);
  B(x(0.58), -1, z(0.18), w - 4, -1, z(0.57), 0x688b9f);
  B(x(0.32), -1, z(0.70), w - 4, -1, d - 4, 0x8eafbb);
  B(4, -1, 4, w - 4, -1, z(0.13), 0xa6c4cf);
  B(x(0.16), -1, z(0.34), x(0.73), -1, z(0.34) + 1, 0x405d73);
  B(x(0.42), -1, z(0.34), x(0.42) + 1, -1, z(0.83), 0x405d73);
  B(x(0.42), -1, z(0.61), x(0.63), -1, z(0.61) + 1, 0x405d73);
  B(x(0.68), -1, z(0.34) - 1, x(0.68) + 1, -1, z(0.06), 0x547286);
  for (const a of [0, w - 3]) B(a, 0, 0, a + 3, 1, d, 0x566878);
  for (const b of [0, d - 3]) B(0, 0, b, w, 1, b + 3, 0x657b87);
  const glaze = new THREE.Mesh(
    new THREE.PlaneGeometry((w - 7) * CELL, (d - 7) * CELL),
    new THREE.MeshStandardMaterial({ color: 0x9bbacb, roughness: 0.34, metalness: 0.22, transparent: true, opacity: 0.22 }),
  );
  glaze.rotation.x = -Math.PI / 2;
  glaze.position.set((x0 + x1 + 1) * CELL / 2, 0.002, (z0 + z1 + 1) * CELL / 2);
  c.add(glaze);
}

/** Activate frozen-lotus ice crust, fracture lines & withered frosted winter lotus pads on `~` water ponds (cx_lotus, cx_garden, cx_pavilion)! */
function dressFrozenPond(c: Ctx, p: Rect, avoid: Rect[], seed: number) {
  const w = c.w;
  const x0 = M(p.x0), x1 = M(p.x1) - 1, z0 = M(p.z0), z1 = M(p.z1) - 1;
  const pw = p.x1 - p.x0 - 2 * CELL, pd = p.z1 - p.z0 - 2 * CELL;
  if (pw < 0.8 || pd < 0.8) return;
  // Pale frosted ice glaze sheet resting cleanly at y = -0.54 (just above shapeBuild's -0.56 water surface!)
  const glaze = new THREE.Mesh(
    new THREE.PlaneGeometry(pw, pd),
    new THREE.MeshStandardMaterial({ color: 0xa4c4d6, roughness: 0.26, metalness: 0.24, transparent: true, opacity: 0.42, depthWrite: false }),
  );
  glaze.rotation.x = -Math.PI / 2;
  glaze.position.set((p.x0 + p.x1) * 0.5, -0.54, (p.z0 + p.z1) * 0.5);
  glaze.renderOrder = 3;
  c.add(glaze);

  // Frost highlights along the pond's stone kerb rim (y = -1)
  for (let X = x0; X <= x1; X++) {
    if (w.has(X, -1, z0) && !w.has(X, 0, z0)) w.set(X, -1, z0, 0xc2d0dc);
    if (w.has(X, -1, z1) && !w.has(X, 0, z1)) w.set(X, -1, z1, 0xc2d0dc);
  }
  for (let Z = z0; Z <= z1; Z++) {
    if (w.has(x0, -1, Z) && !w.has(x0, 0, Z)) w.set(x0, -1, Z, 0xc2d0dc);
    if (w.has(x1, -1, Z) && !w.has(x1, 0, Z)) w.set(x1, -1, Z, 0xc2d0dc);
  }

  // Open-water ice floe shelves, dark blue fracture cracks & frosted withered lotus pads at y = -8..-5 (all y <= 0 so 0 floating cells!)
  const blocked = (wx: number, wz: number, pad = 0.55) =>
    avoid.some(r => wx > r.x0 - pad && wx < r.x1 + pad && wz > r.z0 - pad && wz < r.z1 + pad);
  const cols = Math.max(1, Math.floor((p.x1 - p.x0) / 1.8));
  const rows = Math.max(1, Math.floor((p.z1 - p.z0) / 1.8));
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const cx = p.x0 + (i + 0.5) * ((p.x1 - p.x0) / cols);
    const cz = p.z0 + (j + 0.5) * ((p.z1 - p.z0) / rows);
    if (blocked(cx, cz, 0.72)) continue;
    const X = M(cx), Z = M(cz);
    if (X - 5 <= x0 + 2 || X + 5 >= x1 - 2 || Z - 5 <= z0 + 2 || Z + 5 >= z1 - 2) continue;
    const h = hash(i * 19 + seed, j * 31 + 7, 409);
    if (h < 0.42) {
      // Frosted snow-dusted ice floe shelf + dark ice-fracture crack seam
      w.box(X - 5, -8, Z - 4, X + 5, -8, Z + 4, 0x92b4c6);
      w.box(X - 4, -8, Z - 3, X + 3, -8, Z + 2, 0xb8d0de);
      w.box(X - 5, -8, Z, X + 5, -8, Z, 0x3b586e);
      if (h < 0.22) w.box(X, -8, Z - 4, X, -8, Z + 4, 0x3b586e);
    } else if (h < 0.78) {
      // Frozen withered winter lotus pad cluster + frost-rimmed snapped lotus stalk (strictly y = -8..-5!)
      w.box(X - 4, -8, Z - 3, X + 4, -8, Z + 3, 0x86a8ba);
      w.box(X - 3, -7, Z - 2, X + 2, -7, Z + 2, 0x3a5248);
      w.box(X - 2, -7, Z - 1, X + 1, -7, Z + 1, 0x4f685a);
      w.box(X - 3, -7, Z - 2, X + 2, -7, Z - 2, 0xc8d6e2); // frost edge on pad
      w.box(X + 1, -7, Z + 1, X + 1, -5, Z + 1, 0x52483c); // withered vertical winter lotus stem
      w.box(X + 1, -4, Z + 1, X + 2, -4, Z + 1, 0x6a5c4a); // bowed dried seed pod
    }
  }
}

function eaves(c: Ctx, x: number, z: number, turn: number, length: number) {
  const B = frame(c.w, x, z, turn), L = M(length);
  for (let a = 0; a <= L; a += 38) column(B, a, 0, 27);
  B(0, 29, -4, L, 31, 4, CX.wood);
  roofK(B, -3, L + 3, -7, 10, 32);
  B(0, 39, -2, L, 39, 2, CX.snow);
  let litOne = false;
  for (let a = 18; a < L - 6; a += 76) {
    B(a, 21, 4, a, 31, 4, CX.ink);
    B(a - 3, 15, 2, a + 3, 21, 6, 0x80523e);
    B(a - 2, 16, 7, a + 2, 20, 7, 0xd5a773, 1);
    if (!litOne) { c.light(wp(x, z, turn, a, 18, 8), 0xffc494, 2.5, 4.4); litOne = true; }
  }
}

function poolCourt(c: Ctx, r: Rect) {
  ice(c, r);
  const h = r.z1 - r.z0 - 0.45;
  eaves(c, r.x0 + 0.45, r.z0 + 0.16, 0, r.x1 - r.x0 - 0.9);
  eaves(c, r.x0 + 0.18, r.z0 + 0.40, 3, h);
  eaves(c, r.x1 - 0.18, r.z1 - 0.05, 1, h);
}

function far(c: Ctx, f: { layout: Layout; p: Place; arena?: ArenaPlan }) {
  const sh = f.arena?.shape;
  const gates = f.arena?.gates ?? [];
  const openNorthGates = gates.filter(g => g.open && g.along === 'x');

  // Activate frozen-lotus ice glaze, cracks & winter lotus pads on ALL `~` water ponds (cx_lotus, cx_garden, cx_pavilion)!
  if (sh?.pits.length) {
    const avoid: Rect[] = [...sh.bridges, ...(sh.stones ?? []), ...(sh.fixed?.sunk ?? [])];
    sh.pits.forEach((p, idx) => {
      if (p.kind === 'water') dressFrozenPond(c, p, avoid, f.p.seed + idx * 17);
    });
  }

  // Fallback calm-room pool court behind the north wall ONLY if no landmark or north exit already occupies that space
  if (!sh) {
    const side = openNorthGates.length ? -1 : 0;
    const pr = { x0: side ? PLAY.x0 + 0.4 : -4.9, x1: side ? -2.1 : 4.9, z0: PLAY.z0 - 6.2, z1: PLAY.z0 - 0.82 };
    if (areaClear(c.w, pr.x0, pr.z0, pr.x1, pr.z1, 10)) poolCourt(c, pr);
  }

  // Far north garden wall with open ceremonial gateway cut matching every open north exit!
  const farWallZ = Math.min(PLAY.z0 - 5.4, SZ(-14));
  const fx0 = M(PLAY.x0 - 7), fx1 = M(PLAY.x1 + 7), FZ = M(farWallZ);
  const B = frame(c.w, 0, 0);
  const gaps = openNorthGates.map(g => [M(g.x - Math.max(1.8, g.w / 2 + 0.4)), M(g.x + Math.max(1.8, g.w / 2 + 0.4))] as [number, number]).sort((a, b) => a[0] - b[0]);
  let cur = fx0;
  for (const [g0, g1] of gaps) {
    if (g0 - 1 > cur + 4) gardenWall(B, cur, g0 - 1, FZ, 36);
    for (const gx of [g0 - 3, g1 + 1]) {
      B(gx - 2, -1, FZ - 4, gx + 2, 4, FZ + 4, CX.stoneD);
      B(gx - 1, 5, FZ - 3, gx + 1, 42, FZ + 3, CX.redD);
      B(gx - 3, 43, FZ - 5, gx + 3, 45, FZ + 5, CX.tile);
      B(gx - 2, 46, FZ - 4, gx + 2, 46, FZ + 4, CX.snow);
    }
    cur = Math.max(cur, g1 + 4);
  }
  if (fx1 > cur + 4) gardenWall(B, cur, fx1, FZ, 36);

  // Flanking winter bamboo groves strictly where open (skipping side gates, # infill & placed wing groups!)
  for (const s of [-1, 1] as const) {
    const x = s < 0 ? PLAY.x0 - 2.4 : PLAY.x1 + 2.4;
    for (const z of [SZ(-8.7), SZ(-1.5), SZ(3.6)]) {
      if (gates.some(g => g.open && g.along === 'z' && g.out[0] === s && Math.abs(z - g.z) < g.w / 2 + 1.4)) continue;
      if (!areaClear(c.w, x - 0.8, z - 0.8, x + 0.8, z + 0.8, 10)) continue;
      bamboo(frame(c.w, x, z), -8, 8, 0, 47, M(z));
    }
  }
  cuiDistantBackdrop(c, f);
}

const night = moodFor('night', 'winter', 'snow');
export const cxGallery: Locale = {
  id: 'cx_gallery', name: '穿堂曲廊', theme: 'cui',
  layouts: ['axis', 'garden'], landmarks: LANDMARKS, groups: GROUPS, filler: FILLER,
  seasons: ['winter'], times: ['night'], weathers: ['snow', 'mist'], noSnow: true,
  mood: { ...night, bg: 0x13162a, fog: 0x242a48, fogD: 0.013, moon: 0xbcd4ff, hemiSky: 0x5a6cb0, hemiGround: 0x303652, moonI: 2.15, hemiI: 1.42, key: 0x8aa2e8, keyI: 0.46, exposure: 1.24, bloomT: 1.34 },
  floor, far, dress: (c, f) => cuiEdgeDress(c, f), shapes: ['cloister'],
  infill: cuiInfill('gallery', poolCourt),
};
