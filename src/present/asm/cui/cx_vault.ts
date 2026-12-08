// 第五关 · 许都雪 · 藏刀阁（cx_vault · 终局头目崔玄）：纯室内黑漆朱柱环首刀库，彻底移除遮挡镜头的四道横梁与室外梅雪。
// 朱金御道地毯与北端兵器祭坛地纹直引崔玄，动态适配 PLAY 尺幅、ShapePlan 与南北/东西敞开出口，满壁环首刀架与汉式连枝铜灯映亮刀锋。
import type { Ctx } from '../../scenes/stage';
import { M, PLAY } from '../../scenes/props';
import { CELL } from '../../bestiary/kit';
import type { ArenaPlan } from '../arena';
import { moodFor } from '../sky';
import type { Layout, Locale, Place } from '../types';
import { CX, bladeRack, bronzeLamp, column, frame, paintFloor, planks, up, wp } from './cx_kit';
import { cuiInfill, vaultDress } from './cx_infill';
import { buildCxHallVista, cxHallLayout } from './cx_hall_vista';

const TIMBER = 0x4e3528;
const PANEL = 0x624434;
const BASEBOARD = 0x2e201a;

function floor(c: Ctx, f: { layout: Layout; arena?: ArenaPlan }) {
  const boss = f.arena?.shape?.fixed?.boss;
  const bx = boss ? boss[0] : 0;
  const bz = boss ? boss[1] : PLAY.z0 + Math.min(6.4, (PLAY.z1 - PLAY.z0) * 0.25);
  paintFloor(c, (X, Z, x, z) => {
    const onPath = f.layout.path.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
    if (!onPath && (x < PLAY.x0 - 0.5 || x > PLAY.x1 + 0.5 || z < PLAY.z0 - 0.5 || z > PLAY.z1 + 1.8)) return 0x282120;
    const ax = Math.abs(x - bx);
    const dz = Math.abs(z - bz);
    // Monumental inlaid crimson-and-gold weapon-shrine medallion flush under Cui Xuan's north dais (zero floor obstruction!)
    if (ax <= 4.3 && dz <= 3.3 && x > PLAY.x0 + 1.2 && x < PLAY.x1 - 1.2 && z > PLAY.z0 + 0.8 && z < PLAY.z1 - 1.5) {
      const ex = Math.abs(ax - 4.15), ez = Math.abs(dz - 3.15);
      if (ax > 4.05 || dz > 3.05) return BASEBOARD;
      if (ax > 3.85 || dz > 2.85 || (ex < 0.12 && dz < 3.05) || (ez < 0.12 && ax < 4.05)) return 0x9c7c3e;
      if (ax <= 1.6 && dz <= 1.2) return (ax > 1.45 || dz > 1.05) ? 0x9c7c3e : 0x561a16;
      return 0x68201c;
    }
    // Central crimson-and-gold lacquer ceremonial carpet runner leading from entry (S) to Cui Xuan's shrine (B)
    const cx = Math.abs(x);
    if (cx <= 2.45 && z >= PLAY.z0 - 0.2 && z <= PLAY.z1 + 1.4) {
      if (cx >= 2.32) return BASEBOARD;
      if (cx >= 2.14) return 0x9c7c3e;
      const band = ((Z % 44) + 44) % 44;
      if (band <= 1) return 0x9c7c3e;
      if (band === 2 || band === 43) return 0x481614;
      return 0x621e1a;
    }
    // Polished dark mahogany & rosewood floorboards
    return planks(X, Z, 0x644836, 0x4d3628);
  });
}

/** Build a monumental crimson-and-gold Cui Clan archway framing an open north vault exit */
function northVaultArch(B: ReturnType<typeof frame>, cx: number, back: number, halfW: number) {
  for (const s of [-1, 1]) {
    const px = cx + s * (halfW + 3);
    column(B, px, back - 2, 39);
    B(px - 3, 0, back - 6, px + 3, 41, back - 4, BASEBOARD);
  }
  // Soaring crimson & gold clan lintel high above the walkable doorway (zero head-height occlusion!)
  B(cx - halfW - 7, 38, back - 5, cx + halfW + 7, 45, back, BASEBOARD);
  B(cx - halfW - 6, 39, back - 1, cx + halfW + 6, 44, back + 1, CX.redD);
  B(cx - 12, 40, back + 1, cx + 12, 43, back + 2, CX.ink);
  B(cx - 9, 41, back + 2, cx + 9, 42, back + 2, CX.gold);
}

/** Build a monumental north weapon-shrine centerpiece (when center north wall is solid) */
function northWeaponShrine(B: ReturnType<typeof frame>, cx: number, back: number) {
  B(cx - 32, 0, back - 2, cx + 32, 4, back + 3, BASEBOARD);
  B(cx - 30, 4, back - 1, cx + 30, 4, back + 2, CX.redD);
  B(cx - 28, 5, back - 1, cx + 28, 36, back, 0x442a1e);
  for (const s of [-28, 28]) column(up(B, 4), cx + s, back + 1, 34);
  B(cx - 32, 36, back - 1, cx + 32, 41, back + 3, CX.redD);
  B(cx - 14, 37, back + 3, cx + 14, 40, back + 4, CX.ink);
  B(cx - 10, 38, back + 4, cx + 10, 39, back + 4, CX.gold);
  // Ceremonial central Han ring-pommel blade display inside the recessed shrine!
  bladeRack(B, cx - 22, cx + 22, back + 1, 5, 7, 17);
}

function far(c: Ctx, f: { layout: Layout; p: Place; arena?: ArenaPlan }) {
  const B = frame(c.w, 0, 0);
  const left = M(PLAY.x0), right = M(PLAY.x1), back = M(PLAY.z0), front = M(PLAY.z1);
  const gates = f.arena?.gates ?? [];
  const openN = gates.filter(g => g.open && g.along === 'x');
  const openSides = gates.filter(g => g.open && g.along === 'z');
  const sh = f.arena?.shape;
  let lightsAdded = 0;
  const addWarmLight = (at: [number, number, number], intensity = 2.8, dist = 7.5) => {
    if (lightsAdded >= 5) return;
    c.light(at, 0xffb276, intensity, dist);
    lightsAdded++;
  };

  if (sh) {
    // ===================== 1A) BOSS BLADE-VAULT OVERHAUL (cx_hall) =====================
    if (sh.fixed?.id === 'cx_hall') {
      const L = cxHallLayout(sh.box);
      // Warm-candlelit tall East/West corridor aprons & open East exit recess (North wall + half-roof are dynamic in CxHallSetpiece!)
      for (const g of openSides) {
        const s = g.out[0] < 0 ? -1 : 1;
        const ex = s < 0 ? M(sh.box.x0) : M(sh.box.x1);
        const gz = M(g.z), ghw = Math.round(M(g.w) / 2);
        const xIn = s < 0 ? ex - 40 : ex + 1, xOut = s < 0 ? ex - 1 : ex + 40;
        B(xIn, -1, gz - ghw - 4, xOut, -1, gz + ghw + 4, 0x483226);
        B(xIn, 0, gz - ghw - 6, xOut, 34, gz - ghw - 3, TIMBER);
        B(xIn, 0, gz + ghw + 3, xOut, 34, gz + ghw + 6, TIMBER);
        const endX = s < 0 ? xIn : xOut - 3;
        B(endX, 0, gz - ghw - 6, endX + 3, 34, gz + ghw + 6, TIMBER);
      }
      // Tall exterior dark-timber side walls behind West & East alcoves so wide intro/shift sweeps never see outside void on flanks!
      for (const s of [-1, 1] as const) {
        const ex0 = s < 0 ? M(L.X0) - 22 : M(L.x1) + 4;
        const ex1 = s < 0 ? M(L.X0) - 4 : M(L.x1) + 22;
        const zA = M(L.northWallZ) + 4, zB = M(L.southZ) + 6;
        for (let wz = zA; wz <= zB - 32; wz += 44) {
          if (openSides.some(g => Math.sign(g.out[0]) === s && Math.abs(M(g.z) - (wz + 14)) < 36)) continue;
          B(ex0, -1, wz, ex1, -1, wz + 28, 0x221c1d);
          B(ex0 + 2, 0, wz + 2, ex1 - 2, 34, wz + 26, 0x2b2220);
          B(ex0 + 1, 35, wz + 1, ex1 - 1, 37, wz + 27, CX.tileD);
        }
      }
      // Standing Han multi-branch bronze candelabra lamps (连枝铜灯) placed right at the foot of all 6 giant vertical blade columns!
      // (Emissive flame voxels — zero extra point lights, visible in BOTH top-down combat cam & low intro cam!)
      const northColOff = (L.northOpenX1 - L.northOpenX0) / 6 * 1.5;
      for (const [lx, lz] of [
        // 2 North Wall blade column lamps (aligned dead center under bays 1 & 4!)
        [L.cx - northColOff, L.northWallZ + 1.10],
        [L.cx + northColOff, L.northWallZ + 1.10],
        // 2 West Wall blade column lamps
        [L.westWallX + 0.95, L.Z0 + 6.4 * L.C],
        [L.westWallX + 0.95, L.Z0 + 12.2 * L.C],
        // 2 East Wall blade column lamps (cleanly straddling the row-9 East exit)
        [L.eastWallX - 0.95, L.Z0 + 6.2 * L.C],
        [L.eastWallX - 0.95, L.Z0 + 12.6 * L.C],
      ] as const) {
        bronzeLamp(frame(c.w, lx, lz), 0, 0, 0, 24, true);
      }
      // Snowy midnight Xudu layered eaves skyline ready directly behind the collapsible north wall (3 draw calls)!
      buildCxHallVista(c, f.p.seed, sh.box);
      return;
    }
    // ===================== 1B) OTHER DRAWN / SHAPED VAULTS =====================
    // Side walls & corners are already built inward-facing by cuiInfill('vault')!
    // Build the monumental north weapon-shrine wall strictly in the open span between NW & NE # solids, split cleanly around open north gates!
    const nSolids = sh.solid.filter(s => s.z0 <= PLAY.z0 + 0.5);
    const openX0 = nSolids.filter(s => s.x1 < 0).reduce((a, s) => Math.max(a, s.x1), PLAY.x0);
    const openX1 = nSolids.filter(s => s.x0 > 0).reduce((a, s) => Math.min(a, s.x0), PLAY.x1);
    const nx0 = M(openX0), nx1 = M(openX1);

    // Cut clean spans around open north gates
    const nGaps = openN.map(g => [M(g.x - g.w / 2 - 0.15), M(g.x + g.w / 2 + 0.15), M(g.x), Math.round(M(g.w) / 2)] as const).sort((a, b) => a[0] - b[0]);
    const buildNorthStretch = (a: number, b: number, salt: number) => {
      if (b - a < 8) return;
      B(a, 0, back - 6, b, 46, back - 2, TIMBER);
      B(a, 0, back - 2, b, 3, back - 1, BASEBOARD);
      B(a, 38, back - 2, b, 45, back - 1, BASEBOARD);
      if (b - a >= 22) {
        B(a + 3, 4, back - 1, b - 3, 35, back - 1, PANEL);
        bladeRack(B, a + 6, b - 6, back, 4, Math.min(9, Math.max(3, Math.floor((b - a) / 7))), salt);
      }
      // Tall multi-branch Han bronze candelabra lamp flanking the north shrine wall
      const lx = Math.round((a + b) * 0.5);
      const lp = bronzeLamp(B, lx, 0, back + 4, 24, true);
      addWarmLight([lp[0] * CELL, lp[1] * CELL, (lp[2] + 6) * CELL], 2.8, 8.5);
    };

    let cur = nx0;
    for (const [g0, g1, gcx, ghw] of nGaps) {
      buildNorthStretch(cur, g0 - 1, 7 + cur);
      northVaultArch(B, gcx, back, ghw);
      // Dark interior treasury continuation beyond the open north exit so it never opens onto void!
      B(gcx - ghw - 16, -1, back - 52, gcx + ghw + 16, -1, back - 2, 0x483226);
      B(gcx - ghw - 16, 0, back - 52, gcx + ghw + 16, 40, back - 48, TIMBER);
      B(gcx - ghw - 16, 0, back - 48, gcx - ghw - 12, 40, back - 4, TIMBER);
      B(gcx + ghw + 12, 0, back - 48, gcx + ghw + 16, 40, back - 4, TIMBER);
      bladeRack(B, gcx - 18, gcx + 18, back - 47, 4, 6, 41);
      cur = Math.max(cur, g1 + 1);
    }
    if (nGaps.length === 0 && nx1 - nx0 >= 76) {
      const mid = Math.round((nx0 + nx1) * 0.5);
      buildNorthStretch(nx0, mid - 34, 11);
      northWeaponShrine(B, mid, back);
      buildNorthStretch(mid + 34, nx1, 23);
    } else {
      buildNorthStretch(cur, nx1, 19);
    }

    // Frame open east/west side exits (e.g. cx_hall row 9 east exit) with a recessed dark interior corridor!
    for (const g of openSides) {
      const s = g.out[0] < 0 ? -1 : 1;
      const ex = s < 0 ? left : right;
      const gz = M(g.z), ghw = Math.round(M(g.w) / 2);
      const xIn = s < 0 ? ex - 44 : ex + 1, xOut = s < 0 ? ex - 1 : ex + 44;
      B(xIn, -1, gz - ghw - 4, xOut, -1, gz + ghw + 4, 0x483226);
      B(xIn, 0, gz - ghw - 6, xOut, 34, gz - ghw - 3, TIMBER);
      B(xIn, 0, gz + ghw + 3, xOut, 34, gz + ghw + 6, TIMBER);
      const endX = s < 0 ? xIn : xOut - 3;
      B(endX, 0, gz - ghw - 6, endX + 3, 34, gz + ghw + 6, TIMBER);
    }
    // Thick exterior vault masonry buttresses flanking west/east exterior walls (keeps wide camera pans framed in dark stone rather than void)
    for (const s of [-1, 1] as const) {
      const ex0 = s < 0 ? left - 34 : right + 10;
      const ex1 = s < 0 ? left - 10 : right + 34;
      for (let wz = back + 8; wz <= front - 36; wz += 44) {
        const blocked = openSides.some(g => Math.sign(g.out[0]) === s && Math.abs(M(g.z) - (wz + 14)) < 36);
        if (blocked) continue;
        B(ex0, -1, wz, ex1, -1, wz + 28, 0x26201f);
        B(ex0 + 2, 0, wz + 2, ex1 - 2, 26, wz + 26, 0x2d2422);
        B(ex0 + 1, 27, wz + 1, ex1 - 1, 29, wz + 27, CX.tileD);
      }
    }
    return;
  }

  // ===================== 2) PROCEDURAL SQUARE VAULT (non-shaped / asm.test.ts) =====================
  // Dynamically adapt all three interior walls, blade racks, crimson columns & tall bronze lamps to PLAY bounds — ZERO camera beams!
  const nGaps = openN.map(g => [M(g.x - g.w / 2 - 0.15), M(g.x + g.w / 2 + 0.15), M(g.x), Math.round(M(g.w) / 2)] as const).sort((a, b) => a[0] - b[0]);
  const buildSqNorth = (a: number, b: number, salt: number) => {
    if (b - a < 8) return;
    B(a, 0, back - 6, b, 46, back - 2, TIMBER);
    B(a, 0, back - 2, b, 3, back - 1, BASEBOARD);
    B(a, 38, back - 2, b, 45, back - 1, BASEBOARD);
    if (b - a >= 26) {
      B(a + 4, 4, back - 1, b - 4, 34, back, PANEL);
      bladeRack(B, a + 7, b - 7, back + 1, 3, Math.min(9, Math.floor((b - a) / 7)), salt);
    }
  };
  if (nGaps.length === 0) {
    B(left - 6, 0, back - 6, right + 6, 46, back - 2, TIMBER);
    B(left - 7, 0, back - 2, right + 6, 3, back, BASEBOARD);
    B(left - 7, 38, back - 2, right + 6, 45, back, BASEBOARD);
    northWeaponShrine(B, 0, back);
    for (const side of [-1, 1]) {
      const a = side < 0 ? left + 2 : 36, b = side < 0 ? -36 : right - 2;
      if (b - a >= 22) {
        B(a + 2, 4, back - 1, b - 2, 34, back, PANEL);
        bladeRack(B, a + 5, b - 5, back + 1, 3, Math.min(8, Math.floor((b - a) / 7)), 4 + side);
      }
    }
  } else {
    let cur = left - 6;
    for (const [g0, g1, gcx, ghw] of nGaps) {
      buildSqNorth(cur, g0 - 1, 13 + cur);
      northVaultArch(B, gcx, back, ghw);
      cur = Math.max(cur, g1 + 1);
    }
    buildSqNorth(cur, right + 6, 29);
  }

  // West & East interior walls split cleanly around open side exits, with dynamically spaced blade racks, columns & multi-branch bronze lamps!
  const zSpan = PLAY.z1 - PLAY.z0;
  const bayCount = Math.max(2, Math.min(4, Math.round(zSpan / 4.6)));
  for (const side of [-1, 1] as const) {
    const sGaps = openSides.filter(g => g.out[0] === side).map(g => [M(g.z - g.w / 2 - 0.15), M(g.z + g.w / 2 + 0.15)] as const).sort((a, b) => a[0] - b[0]);
    const wx0 = side < 0 ? left - 7 : right + 1, wx1 = side < 0 ? left - 1 : right + 7;
    let curZ = back - 6;
    for (const [g0, g1] of sGaps) {
      if (g0 - 1 > curZ + 2) B(wx0, 0, curZ, wx1, 34, g0 - 1, TIMBER);
      curZ = Math.max(curZ, g1 + 1);
    }
    if (front > curZ + 2) B(wx0, 0, curZ, wx1, 34, front, TIMBER);

    const edge = side < 0 ? PLAY.x0 - 0.22 : PLAY.x1 + 0.16;
    const rot = side < 0 ? 1 : 3;
    for (let i = 0; i < bayCount; i++) {
      const z = PLAY.z0 + 2.2 + i * ((zSpan - 4.4) / Math.max(1, bayCount - 1));
      if (openSides.some(g => g.out[0] === side && Math.abs(z - g.z) < g.w / 2 + 2.4)) continue;
      const S = frame(c.w, edge, z, rot);
      S(-24, 3, 0, 24, 30, 1, PANEL);
      bladeRack(S, -22, 22, 2, 1, 6, M(z));
    }
    for (let i = 0; i <= bayCount; i++) {
      const z = PLAY.z0 + 0.6 + i * ((zSpan - 1.4) / bayCount);
      if (openSides.some(g => g.out[0] === side && Math.abs(z - g.z) < g.w / 2 + 1.0)) continue;
      const cx = side < 0 ? left - 3 : right + 3;
      column(B, cx, M(z), 34);
    }
    // Tall multi-branch Han bronze lamps along the side walls (strictly skipping side exits & south camera foreground!)
    for (const t of [0.22, 0.56]) {
      const z = PLAY.z0 + zSpan * t;
      if (openSides.some(g => g.out[0] === side && Math.abs(z - g.z) < g.w / 2 + 1.2)) continue;
      const lx = side < 0 ? PLAY.x0 - 0.28 : PLAY.x1 + 0.28;
      const lp = bronzeLamp(frame(c.w, lx, z), 0, 0, 0, 22, true);
      addWarmLight(wp(lx, z, 0, -side * 12, lp[1], 0), 3.0, 7.5);
    }
  }
}

const night = moodFor('night', 'winter', 'clear');
export const cxVault: Locale = {
  id: 'cx_vault', name: '藏刀阁', theme: 'cui',
  layouts: ['axis', 'garden'], landmarks: [], groups: [],
  seasons: ['winter'], times: ['night'], weathers: ['clear'], noSnow: true,
  mood: { ...night, sky: false, bg: 0x1e1614, fog: 0x2a1d18, fogD: 0.015, earth: [0x2a2220, 0x2c2422, 0x261f1d],
    mistA: 0, hemiSky: 0xb69c84, hemiGround: 0x74584c, hemiI: 1.55,
    moon: 0xf2d0aa, moonI: 1.25, key: 0xffb878, keyI: 2.6, exposure: 1.28, bloomT: 1.15 },
  floor, far, dress: (c, f) => vaultDress(c, f), infill: cuiInfill('vault'),
};
