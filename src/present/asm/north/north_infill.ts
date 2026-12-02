// 北出官道（N1–N4）实地建筑填充（north_infill.ts）：
// 1) 修正 nearCam 条件：!f.front || q.z1 >= f.shape.box.z1 - 4.2；
// 2) 安全清除 shapeBuild 围墙及外悬压顶（clearShapeWalls），严格避让所有 gateFrame 门楼，零浮空体素；
// 3) 全部建立在 y = 0..4 地貌台基之上并用 up(B, 5) 搭建上层建筑与物件（彻底消除埋没道具的实心大方块）；
// 4) 南侧近镜头 `#` 严守 y <= 15（<= 1.12m，绝不遮挡战斗镜头）；北/东/西 `#` 面向战斗区建多层次地域标志建筑，绝无空白背墙。
import { CELL } from '../../bestiary/kit';
import { M, hash } from '../../scenes/props';
import type { Ctx } from '../../scenes/stage';
import type { Layout, Place, Rect } from '../types';
import type { ShapePlan } from '../roomShape';
import {
  NR, type BoxFn, makeFrame, up, safeLight, tieredRoof,
  buildBeaconTower, buildPrisonCage, buildBannerPole,
  buildAlchemyCauldron, buildHerbRack, buildPoisonVat,
  buildBaipiRack, buildWarDrum, buildIronAnvil, buildArmoredChest,
  buildGoStonePillar, buildGoLantern,
} from './north_kit';

export interface NorthInfillArg {
  rect: Rect;
  p: Place;
  shape: ShapePlan;
  layout: Layout;
  back: boolean;
  front: boolean;
}

/** Collect protected cell bounding boxes for every gateFrame on this room so clearShapeWalls NEVER slices a gate! */
function gateGuardBoxes(shape: ShapePlan) {
  const boxes: Array<[number, number, number, number]> = [];
  const exits = shape.fixed?.exits ?? [];
  const bx0 = M(shape.box.x0), bx1 = M(shape.box.x1), bz0 = M(shape.box.z0);
  for (const e of exits) {
    if (e.side === 'back') {
      const gx = M(e.x);
      boxes.push([gx - 33, gx + 33, bz0 - 12, bz0 + 4]);
    } else if (e.side === 'left') {
      const gz = M(e.z);
      boxes.push([bx0 - 12, bx0 + 4, gz - 33, gz + 33]);
    } else if (e.side === 'right') {
      const gz = M(e.z);
      boxes.push([bx1 - 4, bx1 + 12, gz - 33, gz + 33]);
    }
  }
  return boxes;
}

/** Clear shapeBuild's perimeter walls inside a `#` rect PLUS any 1–2 cell orphaned coping overhang left floating over open floor. */
export function clearShapeWalls(w: Ctx['w'], q: Rect, shape: ShapePlan) {
  const X0 = M(q.x0), Z0 = M(q.z0);
  const X1 = M(q.x1) - 1, Z1 = M(q.z1) - 1;
  const gates = gateGuardBoxes(shape);
  const inGate = (x: number, z: number) =>
    gates.some(([x0, x1, z0, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);

  const otherSolids: Array<[number, number, number, number]> = [];
  for (const s of shape.solid) {
    if (Math.abs(s.x0 - q.x0) < 0.02 && Math.abs(s.z0 - q.z0) < 0.02 && Math.abs(s.x1 - q.x1) < 0.02 && Math.abs(s.z1 - q.z1) < 0.02) continue;
    otherSolids.push([M(s.x0), M(s.x1) - 1, M(s.z0), M(s.z1) - 1]);
  }
  const inOtherSolid = (x: number, z: number) =>
    otherSolids.some(([x0, x1, z0, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);

  // 1) Clear inside rect (protect gateFrame lintel/roof y >= 41 where a gate overlaps the edge of #)
  for (let x = X0; x <= X1; x++) {
    for (let z = Z0; z <= Z1; z++) {
      const yMax = inGate(x, z) ? 40 : 56;
      for (let y = 0; y <= yMax; y++) {
        if (w.has(x, y, z)) w.set(x, y, z, null);
      }
    }
  }

  // 2) Strip orphaned 1–2 cell coping rims hanging over open floor/pits just outside q
  const stripOrphan = (wx: number, wz: number, outDx: number, outDz: number) => {
    if (inGate(wx, wz) || inOtherSolid(wx, wz)) return;
    for (let y = 17; y <= 56; y++) {
      if (!w.has(wx, y, wz)) continue;
      if (w.has(wx, y - 1, wz)) continue;
      if (outDx !== 0 && w.has(wx + outDx, y, wz)) continue;
      if (outDz !== 0 && w.has(wx, y, wz + outDz)) continue;
      let yy = y;
      while (
        yy <= 56 &&
        w.has(wx, yy, wz) &&
        !(outDx !== 0 && w.has(wx + outDx, yy, wz)) &&
        !(outDz !== 0 && w.has(wx, yy, wz + outDz))
      ) {
        w.set(wx, yy, wz, null);
        yy++;
      }
      y = yy;
    }
  };

  for (const dist of [1, 2]) {
    for (let x = X0; x <= X1; x++) {
      stripOrphan(x, Z0 - dist, 0, -1);
      stripOrphan(x, Z1 + dist, 0, 1);
    }
    for (let z = Z0; z <= Z1; z++) {
      stripOrphan(X0 - dist, z, -1, 0);
      stripOrphan(X1 + dist, z, 1, 0);
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = sx < 0 ? X0 - dist : X1 + dist;
        const cz = sz < 0 ? Z0 - dist : Z1 + dist;
        stripOrphan(cx, cz, sx, sz);
      }
    }
  }
}

/** Paint a crisp grounded 5-voxel regional plinth (y = 0..4) + solid floor bed (y = -1). */
function buildPlinth(B: BoxFn, wc: number, dc: number, theme: 'n1' | 'n2' | 'n3' | 'n4') {
  if (theme === 'n1') {
    B(0, -1, 0, wc - 1, -1, dc - 1, NR.earthD);
    B(0, 0, 0, wc - 1, 1, dc - 1, NR.earthD);
    B(0, 2, 0, wc - 1, 3, dc - 1, NR.earthW);
    B(0, 4, 0, wc - 1, 4, dc - 1, NR.ochreL);
  } else if (theme === 'n2') {
    B(0, -1, 0, wc - 1, -1, dc - 1, NR.mireStoneD);
    B(0, 0, 0, wc - 1, 2, dc - 1, NR.mireStoneD);
    B(0, 3, 0, wc - 1, 3, dc - 1, NR.mireStone);
    B(0, 4, 0, wc - 1, 4, dc - 1, NR.mireStoneL);
    B(0, 4, dc - 1, wc - 1, 4, dc - 1, NR.mossD);
  } else if (theme === 'n3') {
    B(0, -1, 0, wc - 1, -1, dc - 1, NR.ironStoneD);
    B(0, 0, 0, wc - 1, 2, dc - 1, NR.ironStoneD);
    B(0, 3, 0, wc - 1, 3, dc - 1, NR.ironStone);
    B(0, 4, 0, wc - 1, 4, dc - 1, NR.ironL);
  } else {
    B(0, -1, 0, wc - 1, -1, dc - 1, NR.obsD);
    B(0, 0, 0, wc - 1, 2, dc - 1, NR.obsD);
    B(0, 3, 0, wc - 1, 3, dc - 1, NR.obs);
    B(0, 4, 0, wc - 1, 4, dc - 1, NR.obsL);
    B(0, 4, dc - 1, wc - 1, 4, dc - 1, NR.marbleD);
  }
}

/** Low camera-safe south-edge inward-facing regional architecture (STRICTLY y <= 15 = 1.12m!). */
function buildNearCam(
  U: BoxFn, wc: number, dc: number,
  theme: 'n1' | 'n2' | 'n3' | 'n4',
  touchesW: boolean, touchesE: boolean,
) {
  // All coordinates are on U = up(B, 5), so U y in [0..10] => world y in [5..15]!
  const mx = Math.floor(wc * 0.5);
  const mz = Math.floor(dc * 0.5);
  const backZ0 = Math.max(2, dc - 9);
  const backZ1 = dc - 2;
  const frontZ = Math.min(backZ0 - 2, Math.max(4, Math.floor(dc * 0.34)));

  if (theme === 'n1') {
    // Low rammed-earth parapet along outer south edge (world y = 5..14) + low hitching rail / wagon shafts inward
    U(1, 0, backZ0, wc - 2, 7, backZ1, NR.earthW);
    U(1, 3, backZ0, wc - 2, 3, backZ1, NR.ochreD);
    U(1, 8, backZ0, wc - 2, 9, backZ1, NR.ochreL);
    for (let x = 3; x <= wc - 7; x += 14) {
      U(x, 8, backZ0, x + 5, 10, backZ1, NR.ochreL);
    }
    if (touchesW) U(1, 0, 1, 6, 8, backZ1, NR.earthW);
    if (touchesE) U(wc - 7, 0, 1, wc - 2, 8, backZ1, NR.earthW);
    // Inward (north) apron: low timber hitching rail, hay bales & parked wagon shafts (world y <= 13!)
    if (wc >= 24 && frontZ >= 4) {
      for (const dx of [-8, 8]) {
        if (mx + dx > 2 && mx + dx < wc - 3) {
          U(mx + dx, 0, frontZ - 1, mx + dx + 1, 8, frontZ, NR.postWoodD);
        }
      }
      if (mx - 8 > 2 && mx + 9 < wc - 2) {
        U(mx - 8, 5, frontZ - 1, mx + 9, 6, frontZ, NR.postWood);
      }
      // Low straw bales & parked cart shaft
      const bx = touchesW ? Math.min(wc - 10, mx + 6) : Math.max(4, mx - 12);
      if (bx >= 2 && bx + 8 <= wc - 2) {
        U(bx, 0, Math.max(2, frontZ - 3), bx + 7, 5, Math.min(dc - 3, frontZ + 2), NR.straw);
        U(bx, 2, Math.max(2, frontZ - 3), bx + 7, 2, Math.min(dc - 3, frontZ + 2), NR.postWoodD);
        U(bx + 1, 6, Math.max(2, frontZ - 2), bx + 6, 6, Math.min(dc - 3, frontZ + 1), NR.strawL);
      }
    }
    return;
  }

  if (theme === 'n2') {
    // Low mossy dark-slate retaining parapet + clustered emerald-rimmed glazed herb vats (world y <= 14!)
    U(1, 0, backZ0, wc - 2, 6, backZ1, NR.mireStoneD);
    U(1, 7, backZ0, wc - 2, 8, backZ1, NR.moss);
    if (touchesW) U(1, 0, 1, 6, 7, backZ1, NR.mireStoneD);
    if (touchesE) U(wc - 7, 0, 1, wc - 2, 7, backZ1, NR.mireStoneD);
    // Clustered glazed herb vats facing north into the arena (buildPoisonVat height 7 + glow 1 => U y = 8 => world y = 13!)
    const vatStep = 12;
    const vx0 = touchesW ? 11 : 6;
    const vx1 = touchesE ? wc - 12 : wc - 7;
    if (frontZ >= 4 && vx1 >= vx0) {
      for (let x = vx0; x <= vx1; x += vatStep) {
        buildPoisonVat(U, x, frontZ, 3, 6);
      }
    } else if (wc >= 14 && dc >= 14) {
      buildPoisonVat(U, mx, mz, 3, 6);
    }
    return;
  }

  if (theme === 'n3') {
    // Low iron-bound supply depot & pointed log stockade wall (world y <= 15!)
    for (let x = 2; x <= wc - 4; x += 4) {
      const h = (x / 4) % 2 === 0 ? 9 : 7;
      U(x, 0, backZ0 + 1, x + 2, h, backZ1 - 1, NR.postWoodD);
      U(x, h + 1, backZ0 + 1, x + 2, h + 1, backZ1 - 1, NR.ironL);
    }
    U(1, 3, backZ0, wc - 2, 4, backZ1, NR.ironD);
    U(1, 6, backZ0, wc - 2, 6, backZ1, NR.goldD);
    if (touchesW) U(1, 0, 1, 6, 8, backZ1, NR.ironStoneD);
    if (touchesE) U(wc - 7, 0, 1, wc - 2, 8, backZ1, NR.ironStoneD);
    // Inward armored supply crates (world y <= 13)
    if (wc >= 24 && frontZ >= 5) {
      const cx0 = touchesW ? 10 : 5;
      const cx1 = touchesE ? wc - 18 : wc - 13;
      for (let x = cx0; x <= cx1; x += 14) {
        U(x, 0, Math.max(2, frontZ - 3), x + 8, 5, Math.min(backZ0 - 2, frontZ + 3), NR.ironD);
        U(x, 2, Math.max(2, frontZ - 3), x + 8, 3, Math.min(backZ0 - 2, frontZ + 3), NR.ironL);
        U(x + 3, 3, Math.max(2, frontZ - 3), x + 5, 4, Math.max(2, frontZ - 3), NR.gold);
        U(x + 1, 6, Math.max(2, frontZ - 2), x + 7, 6, Math.min(backZ0 - 2, frontZ + 2), NR.postWoodL);
      }
    }
    return;
  }

  // N4: Low obsidian crenellated fortress rampart + black/white Go stone lanterns + glowing iron brazier (world y <= 14 pre-snow, <= 15 post-snowPass!)
  U(1, 0, backZ0, wc - 2, 5, backZ1, NR.obs);
  U(1, 6, backZ0, wc - 2, 6, backZ1, NR.goldD);
  U(1, 7, backZ0, wc - 2, 7, backZ1, NR.marble);
  U(1, 8, backZ0, wc - 2, 9, backZ1, NR.snow);
  // Low crenellated fortress merlons along the north combat-facing rim (U y = 0..4 => world y = 5..9, never blocks camera!)
  U(1, 0, 0, wc - 2, 2, 2, NR.obsD);
  U(1, 2, 0, wc - 2, 2, 0, NR.goldD);
  for (let x = 2; x <= wc - 7; x += 10) {
    U(x, 3, 0, x + 5, 4, 2, NR.obsL);
  }
  if (touchesW) {
    U(1, 0, 1, 6, 7, backZ1, NR.obs);
    U(1, 8, 1, 6, 8, backZ1, NR.snow);
  }
  if (touchesE) {
    U(wc - 7, 0, 1, wc - 2, 7, backZ1, NR.obs);
    U(wc - 7, 8, 1, wc - 2, 8, backZ1, NR.snow);
  }
  // Low carved black/white Go stone lanterns + central fortress iron brazier facing inward (U y <= 9 => world y <= 14 pre-snow!)
  if (wc >= 20 && frontZ >= 4) {
    const spots = wc >= 48 ? [Math.floor(wc * 0.24), Math.floor(wc * 0.76)] : [mx];
    spots.forEach((lx, idx) => {
      if (lx >= 5 && lx <= wc - 6) {
        const white = (idx + (touchesE ? 1 : 0)) % 2 === 0;
        const st = white ? NR.marble : NR.obsL;
        U(lx - 3, 0, frontZ - 3, lx + 3, 2, frontZ + 3, NR.obsD);
        U(lx - 2, 3, frontZ - 2, lx + 2, 4, frontZ + 2, st);
        U(lx - 2, 5, frontZ - 2, lx + 2, 7, frontZ + 2, NR.lampWarm, 1);
        for (const a of [-2, 2]) for (const b of [-2, 2]) U(lx + a, 5, frontZ + b, lx + a, 7, frontZ + b, NR.obsD);
        U(lx - 3, 8, frontZ - 3, lx + 3, 8, frontZ + 3, st);
        U(lx - 2, 9, frontZ - 2, lx + 2, 9, frontZ + 2, NR.snow);
      }
    });
    if (wc >= 48 && frontZ >= 6) {
      U(mx - 4, 0, frontZ - 4, mx + 4, 2, frontZ + 4, NR.obsD);
      U(mx - 3, 3, frontZ - 3, mx + 3, 5, frontZ + 3, NR.ironD);
      U(mx - 4, 5, frontZ - 4, mx + 4, 5, frontZ + 4, NR.goldD);
      U(mx - 2, 6, frontZ - 2, mx + 2, 6, frontZ + 2, NR.ember, 1);
      U(mx - 1, 7, frontZ - 1, mx + 1, 7, frontZ + 1, NR.lampWarm, 1);
    }
  }
}

// ------------------------------------------------------------------ N1 North/Flank Regional Buildings
function buildN1North(
  c: Ctx, q: Rect, U: BoxFn, wc: number, dc: number,
  touchesW: boolean, touchesE: boolean, touchesN: boolean,
  allowLight: boolean, rnd: (k: number) => number,
) {
  const mx = Math.floor(wc * 0.5), mz = Math.floor(dc * 0.5);
  // 1) Wide North/Primary block: Beacon Watchtower OR Weathered Han Post-Station Hall
  if (wc >= 46 && dc >= 24) {
    const isBeacon = (touchesW && touchesN) || (!touchesE && rnd(1) < 0.45);
    if (isBeacon) {
      // Frontier Rammed-Earth Beacon Watchtower (夯土烽火楼) + flanking earthen rampart & red edict banner
      const r = Math.min(13, Math.floor(Math.min(wc, dc) * 0.44));
      const tx = touchesW ? Math.max(r + 3, wc - r - 14) : Math.min(wc - r - 4, r + 14);
      const tz = Math.max(r + 1, Math.min(dc - r - 2, mz));
      // Flanking rammed-earth curtain wall connecting to the watchtower
      const wz0 = Math.max(2, tz - 5), wz1 = Math.min(dc - 3, tz + 5);
      U(1, 0, wz0, wc - 2, 18, wz1, NR.earthW);
      U(1, 6, wz0, wc - 2, 6, wz1, NR.ochreD);
      U(1, 13, wz0, wc - 2, 13, wz1, NR.ochreD);
      U(1, 19, wz0 - 1, wc - 2, 20, wz1 + 1, NR.ochreL);
      // Tall signal watchtower rising cleanly from U (y = 5..49)
      buildBeaconTower(c, U, tx, tz, q.x0, q.z0, true, { r, tall: 30, light: allowLight, yBase: 5 });
      // Crimson frontier banner pole on the opposite wing
      const bx = tx > mx ? Math.max(6, Math.floor(wc * 0.18)) : Math.min(wc - 14, Math.floor(wc * 0.82));
      buildBannerPole(U, bx, Math.min(dc - 4, wz1 + 1), NR.flagRed, NR.gold, 34);
      // Low stacked supply crates on inward face
      if (dc - wz1 >= 6) {
        U(bx - 4, 0, wz1 + 1, bx + 4, 6, dc - 2, NR.postWood);
        U(bx - 4, 3, wz1 + 1, bx + 4, 3, dc - 2, NR.ironD);
      }
      return;
    }

    // Weathered Han Post-Station Hall (荒驿官房): rammed-earth hall + timber eaves + open inward hitching porch!
    const porchD = dc >= 36 ? 11 : 0;
    const hZ0 = 2, hZ1 = dc - 3 - porchD;
    const H = 26;
    U(2, 0, hZ0, wc - 3, H, hZ1, NR.earthW);
    for (let y = 6; y < H; y += 6) U(2, y, hZ0, wc - 3, y, hZ1, NR.ochreD);
    // Dark timber framing posts & eave beam facing inward (+z)
    for (let x = 2; x <= wc - 5; x += 18) {
      U(x, 0, hZ1 - 1, x + 2, H, hZ1, NR.postWoodD);
    }
    U(wc - 5, 0, hZ1 - 1, wc - 3, H, hZ1, NR.postWoodD);
    U(2, H - 2, hZ1 - 1, wc - 3, H, hZ1 + 1, NR.postWoodD);
    // Recessed doorway + warm dusk glowing lattice windows facing the arena
    U(mx - 6, 0, hZ1 - 2, mx + 6, 17, hZ1, NR.postWoodD);
    U(mx - 5, 0, hZ1 - 1, mx + 5, 16, hZ1, NR.lampWarm, 1);
    U(mx - 8, 18, hZ1 - 1, mx + 8, 20, hZ1 + 1, NR.postWood);
    for (const wx of [Math.floor(wc * 0.22), Math.floor(wc * 0.78)]) {
      if (Math.abs(wx - mx) >= 14 && wx > 8 && wx < wc - 8) {
        U(wx - 4, 8, hZ1 - 1, wx + 4, 16, hZ1, NR.lampWarm, 1);
        for (let lx = wx - 4; lx <= wx + 4; lx += 2) U(lx, 8, hZ1, lx, 16, hZ1, NR.postWoodD);
        U(wx - 5, 7, hZ1, wx + 5, 7, hZ1 + 1, NR.postWoodD);
        U(wx - 5, 17, hZ1, wx + 5, 17, hZ1 + 1, NR.postWoodD);
      }
    }
    // Tiered dark-clay tile roof
    tieredRoof(U, 0, wc - 1, hZ0 - 1, hZ1 + 2, H + 1, {
      body: NR.clayTile, dark: NR.clayTileD, light: NR.clayTileL,
    }, { tiers: 2, th: 4, finials: true });
    // Recessed inward timber hitching porch + hanging lantern
    if (porchD >= 9) {
      const pZ = dc - 2;
      for (let x = 4; x <= wc - 6; x += 22) U(x, 0, pZ - 1, x + 2, 18, pZ, NR.postWoodD);
      U(wc - 6, 0, pZ - 1, wc - 4, 18, pZ, NR.postWoodD);
      U(2, 18, pZ - 1, wc - 3, 19, pZ, NR.postWood);
      U(2, 20, hZ1 + 1, wc - 3, 21, pZ + 1, NR.clayTile);
      U(2, 21, hZ1 + 1, wc - 3, 21, pZ + 1, NR.clayTileL);
      // Recessed inward timber hitching rail + water trough & fodder bales (strictly inside porch!)
      const rx = Math.max(10, Math.floor(wc * 0.28));
      const rz = Math.min(pZ - 3, hZ1 + 4);
      U(rx - 6, 0, rz, rx - 5, 11, rz + 1, NR.postWoodD);
      U(rx + 5, 0, rz, rx + 6, 11, rz + 1, NR.postWoodD);
      U(rx - 6, 7, rz, rx + 6, 8, rz + 1, NR.postWood);
      U(rx - 5, 0, rz + 2, rx + 5, 4, Math.min(pZ - 1, rz + 4), NR.postWoodD);
      U(rx - 4, 3, rz + 3, rx + 4, 4, Math.min(pZ - 1, rz + 3), 0x3b4e58);
      U(wc - 16, 0, hZ1 + 2, wc - 8, 6, pZ - 3, NR.straw);
    }
    if (allowLight) {
      safeLight(c, [q.x0 + mx * CELL, (5 + 18) * CELL, q.z0 + (dc + 2) * CELL], 0xffa652, 2.2, 7.5);
    }
    return;
  }

  // 2) Medium / Flank block: Slatted Timber Prisoner-Cart Shed (囚车棚) facing inward!
  if (wc >= 24 && dc >= 24) {
    const H = 24;
    // Open-sided heavy timber posts on 4 corners
    for (const px of [2, wc - 5]) for (const pz of [2, dc - 5]) {
      U(px, 0, pz, px + 2, H, pz + 2, NR.postWoodD);
    }
    // Back/outer windbreak wall (NEVER on the inward combat face!)
    if (touchesW) U(2, 0, 2, 5, H - 2, dc - 3, NR.earthW);
    else if (touchesE) U(wc - 6, 0, 2, wc - 3, H - 2, dc - 3, NR.earthW);
    else U(2, 0, 2, wc - 3, H - 2, 5, NR.earthW);
    // Eave tie beams + tiered clay roof
    U(1, H - 1, 1, wc - 2, H, dc - 2, NR.postWood);
    U(4, H - 1, 4, wc - 5, H, dc - 5, null);
    tieredRoof(U, 0, wc - 1, 0, dc - 1, H + 1, {
      body: NR.clayTile, dark: NR.clayTileD, light: NR.clayTileL,
    }, { tiers: 2, th: 3, alongZ: dc > wc });
    // Sheltered slatted iron-barred prisoner cage inside!
    if (wc >= 26 && dc >= 22) {
      buildPrisonCage(U, mx, mz);
    } else {
      U(mx - 6, 0, mz - 5, mx + 6, 8, mz + 5, NR.postWood);
      U(mx - 6, 4, mz - 5, mx + 6, 4, mz + 5, NR.ironD);
    }
    return;
  }

  // 3) Thin partition / narrow strip: buttressed rammed-earth frontier wall with timber coping & crimson banner
  const alongX = wc >= dc;
  const H = 20;
  if (alongX) {
    const z0 = Math.max(2, mz - 4), z1 = Math.min(dc - 3, z0 + 8);
    U(0, 0, z0, wc - 1, H, z1, NR.earthW);
    for (let y = 5; y < H; y += 5) U(0, y, z0, wc - 1, y, z1, NR.ochreD);
    U(0, H + 1, z0 - 1, wc - 1, H + 2, z1 + 1, NR.ochreL);
    for (let x = 4; x <= wc - 8; x += 18) {
      U(x, 0, z0 - 1, x + 3, H + 2, z1 + 1, NR.earthD);
      U(x, H + 3, z0 - 1, x + 3, H + 4, z1 + 1, NR.ochreL);
    }
    if (wc >= 32) buildBannerPole(U, mx, z1, NR.flagRed, NR.gold, 30);
  } else {
    const x0 = Math.max(2, mx - 4), x1 = Math.min(wc - 3, x0 + 8);
    U(x0, 0, 0, x1, H, dc - 1, NR.earthW);
    for (let y = 5; y < H; y += 5) U(x0, y, 0, x1, y, dc - 1, NR.ochreD);
    U(x0 - 1, H + 1, 0, x1 + 1, H + 2, dc - 1, NR.ochreL);
    if (dc >= 32) {
      U(x0, H + 3, mz - 2, x1, H + 8, mz + 2, NR.postWoodD);
      U(x0 + 1, H + 5, mz - 1, x1 - 1, H + 7, mz + 1, NR.lampWarm, 1);
      U(x0 - 1, H + 9, mz - 3, x1 + 1, H + 10, mz + 3, NR.clayTile);
    }
  }
}

// ------------------------------------------------------------------ N2 North/Flank Regional Buildings
function buildN2North(
  c: Ctx, q: Rect, U: BoxFn, wc: number, dc: number,
  touchesW: boolean, touchesE: boolean, touchesN: boolean,
  allowLight: boolean, rnd: (k: number) => number,
) {
  const mx = Math.floor(wc * 0.5), mz = Math.floor(dc * 0.5);
  // 1) Wide North/Primary block: Monumental Alchemy Furnace Hall OR Bamboo-and-Slate Herb-Drying Pavilion
  if (wc >= 46 && dc >= 24) {
    const isFurnace = (touchesW && touchesN) || (!touchesE && rnd(2) < 0.5);
    if (isFurnace) {
      // Monumental Tripod Bronze Alchemy Furnace Hall (炼丹药阁)
      const H = 30;
      // Mossy stone back wall + bronze corner columns (front completely open to showcase the glowing cauldron!)
      U(2, 0, 2, wc - 3, H, 6, NR.mireStoneD);
      U(2, 0, 2, 6, H, dc - 5, NR.mireStoneD);
      U(wc - 7, 0, 2, wc - 3, H, dc - 5, NR.mireStoneD);
      for (const px of [3, wc - 6]) {
        U(px, 0, dc - 5, px + 2, H, dc - 3, NR.bronzeD);
        U(px, 6, dc - 5, px + 2, 8, dc - 3, NR.bronzeL);
      }
      // Open front header lintel with emerald lantern studs
      U(2, H - 3, dc - 5, wc - 3, H, dc - 3, NR.bronze);
      U(2, H - 2, dc - 3, wc - 3, H - 2, dc - 3, NR.bronzeL);
      // Dark-slate tiered pagoda roof + alchemy fume vent chimney
      const rTop = tieredRoof(U, 0, wc - 1, 0, dc - 1, H + 1, {
        body: NR.slateTile, dark: NR.slateTileD, light: NR.slateTileL,
      }, { tiers: 2, th: 4, finials: true });
      U(mx - 5, rTop - 2, mz - 4, mx + 5, rTop + 7, mz + 4, NR.mireStoneD);
      U(mx - 6, rTop + 8, mz - 5, mx + 6, rTop + 9, mz + 5, NR.bronze);
      U(mx - 3, rTop + 10, mz - 2, mx + 3, rTop + 10, mz + 2, NR.venom, 1);
      // Grounded monumental tripod cauldron inside the open pavilion (strictly inside footprint!)
      const bigC = dc >= 38 && wc >= 46;
      const cPad = bigC ? 16 : 11;
      const czC = Math.max(cPad, Math.min(dc - cPad, mz + 1));
      buildAlchemyCauldron(c, U, mx, czC, q.x0, q.z0, bigC, allowLight, 5);
      // Flanking emerald poison vats
      if (wc >= 56) {
        buildPoisonVat(U, 11, dc - 7, 3, 7);
        buildPoisonVat(U, wc - 12, dc - 7, 3, 7);
      }
      return;
    }

    // Bamboo-and-Slate Herb-Drying Pavilion (晾药竹棚)
    const H = 24;
    for (let x = 3; x <= wc - 5; x += 22) {
      U(x, 0, 2, x + 2, H, 4, NR.bambooD);
      U(x, 0, dc - 4, x + 2, H, dc - 2, NR.bambooD);
    }
    U(wc - 5, 0, 2, wc - 3, H, 4, NR.bambooD);
    U(wc - 5, 0, dc - 4, wc - 3, H, dc - 2, NR.bambooD);
    // Back bamboo lattice wall
    U(3, 0, 2, wc - 4, 16, 4, NR.bamboo);
    for (let x = 6; x < wc - 6; x += 5) U(x, 1, 4, x, 15, 4, NR.bambooD);
    // Horizontal drying eaves & hanging medicinal herb bundles
    U(2, H - 2, dc - 4, wc - 3, H, dc - 2, NR.bamboo);
    for (let x = 8; x <= wc - 10; x += 6) {
      U(x, H - 9, dc - 4, x + 3, H - 3, dc - 3, (x / 6) % 2 === 0 ? NR.venomD : NR.mossD);
    }
    tieredRoof(U, 0, wc - 1, 0, dc - 1, H + 1, {
      body: NR.slateTile, dark: NR.slateTileD, light: NR.slateTileL,
    }, { tiers: 2, th: 3, finials: false });
    // Interior herb rack & row of bubbling emerald ceramic vats facing the arena
    if (wc >= 42) {
      const rz = Math.max(5, Math.min(dc - 10, mz - 1));
      buildHerbRack(U, Math.max(13, Math.floor(wc * 0.30)), rz);
      for (let vx = Math.floor(wc * 0.56); vx <= wc - 10; vx += 11) {
        buildPoisonVat(U, vx, Math.min(dc - 6, mz + 2), 3, 7);
      }
    }
    if (allowLight) {
      safeLight(c, [q.x0 + mx * CELL, (5 + 15) * CELL, q.z0 + (dc + 1) * CELL], 0x4ee880, 2.0, 7.0);
    }
    return;
  }

  // 2) Medium / Flank block: Terraced Mossy Stone Poison-Vat Storehouse (毒液陶缸窖)
  if (wc >= 24 && dc >= 24) {
    const H = 22;
    // Outer stone masonry walls leaving the combat-facing side open!
    if (touchesW) U(2, 0, 2, 6, H, dc - 3, NR.mireStoneD);
    else if (touchesE) U(wc - 7, 0, 2, wc - 3, H, dc - 3, NR.mireStoneD);
    else U(2, 0, 2, wc - 3, H, 6, NR.mireStoneD);
    for (const px of [2, wc - 5]) for (const pz of [2, dc - 5]) {
      U(px, 0, pz, px + 2, H, pz + 2, NR.bambooD);
    }
    tieredRoof(U, 0, wc - 1, 0, dc - 1, H + 1, {
      body: NR.slateTile, dark: NR.slateTileD, light: NR.slateTileL,
    }, { tiers: 2, th: 3, alongZ: dc > wc });
    // Clustered glowing emerald ceramic vats visible inside the open shelter
    buildPoisonVat(U, mx - 4, mz, 3, 7);
    if (wc >= 28) buildPoisonVat(U, mx + 5, mz + 2, 3, 6);
    if (dc >= 32) buildPoisonVat(U, mx, mz - 6, 3, 8);
    return;
  }

  // 3) Thin partition / narrow strip: Mossy slate retaining wall + bamboo herb rail & emerald vats
  const alongX = wc >= dc;
  const H = 18;
  if (alongX) {
    const z0 = Math.max(2, mz - 4), z1 = Math.min(dc - 3, z0 + 7);
    U(0, 0, z0, wc - 1, H, z1, NR.mireStone);
    for (let y = 4; y < H; y += 4) U(0, y, z0, wc - 1, y, z1, NR.mireStoneD);
    U(0, H + 1, z0 - 1, wc - 1, H + 2, z1 + 1, NR.moss);
    for (let x = 6; x <= wc - 8; x += 16) {
      U(x, H + 3, z0, x + 1, H + 11, z0 + 1, NR.bambooD);
      if (x + 14 <= wc - 6) {
        U(x, H + 9, z0, x + 16, H + 10, z0 + 1, NR.bamboo);
        U(x + 4, H + 5, z0, x + 11, H + 8, z0 + 1, NR.venomD);
      }
    }
  } else {
    const x0 = Math.max(2, mx - 4), x1 = Math.min(wc - 3, x0 + 7);
    U(x0, 0, 0, x1, H, dc - 1, NR.mireStone);
    U(x0 - 1, H + 1, 0, x1 + 1, H + 2, dc - 1, NR.moss);
    if (dc >= 26) buildPoisonVat(U, touchesW ? Math.min(wc - 4, x1 + 3) : Math.max(3, x0 - 3), mz, 2, 6);
  }
}

// ------------------------------------------------------------------ N3 North/Flank Regional Buildings
function buildN3North(
  c: Ctx, q: Rect, U: BoxFn, wc: number, dc: number,
  touchesW: boolean, touchesE: boolean, touchesN: boolean,
  allowLight: boolean, rnd: (k: number) => number,
) {
  const mx = Math.floor(wc * 0.5), mz = Math.floor(dc * 0.5);
  // 1) Wide North/Primary block: Huben War-Drum Command Tower OR Tiered Iron Armory Rack Shed
  if (wc >= 46 && dc >= 24) {
    const isDrumTower = (touchesW && touchesN) || (!touchesE && rnd(3) < 0.5);
    if (isDrumTower) {
      // Black-and-Gold Huben War-Drum Command Tower (重甲战鼓楼)
      const H1 = 18;
      // Armored lower ironstone bastion
      U(2, 0, 2, wc - 3, H1, dc - 3, NR.ironStoneD);
      U(1, 0, 2, wc - 2, 4, dc - 3, NR.ironD);
      U(1, H1 - 1, 1, wc - 2, H1, dc - 2, NR.iron);
      U(1, H1, 1, wc - 2, H1, dc - 2, NR.gold);
      // Recessed iron-banded gate relief facing the arena
      U(mx - 8, 0, dc - 3, mx + 8, 13, dc - 2, NR.ironD);
      U(mx - 8, 14, dc - 3, mx + 8, 15, dc - 2, NR.goldD);
      // Upper open gold-trimmed war-drum gallery on U2 = up(U, H1 + 1)
      const G = up(U, H1 + 1);
      const gw = Math.max(10, Math.min(18, Math.floor(wc * 0.5) - 5));
      const gd = Math.max(7, Math.min(10, Math.floor(dc * 0.5) - 5));
      for (const px of [mx - gw, mx + gw - 2]) {
        for (const pz of [mz - gd, mz + gd - 2]) {
          G(px, 0, pz, px + 2, 22, pz + 2, NR.ironD);
          G(px, 18, pz, px + 2, 20, pz + 2, NR.gold);
        }
      }
      // Gallery parapet rail facing south
      G(mx - gw, 0, mz + gd - 1, mx + gw, 5, mz + gd, NR.iron);
      G(mx - gw, 5, mz + gd - 1, mx + gw, 5, mz + gd, NR.goldD);
      // Towering Huben crimson-and-gold war drum visible in the open gallery!
      buildWarDrum(G, mx, mz);
      // Heavy iron-ribbed dark tile hip roof crowning the drum tower
      tieredRoof(G, mx - gw - 3, mx + gw + 3, mz - gd - 3, mz + gd + 3, 23, {
        body: NR.iron, dark: NR.ironD, light: NR.ironL, ridge: NR.goldD,
      }, { tiers: 2, th: 4, finials: true });
      // Flanking Huben black-gold banner & blazing iron brazier on bastion wings
      const sx = touchesW ? Math.max(4, wc - 14) : 6;
      buildBannerPole(G, sx, mz, NR.ironD, NR.gold, 34);
      const bx = touchesW ? 8 : Math.max(8, wc - 9);
      G(bx - 3, 0, mz - 3, bx + 3, 4, mz + 3, NR.ironD);
      G(bx - 2, 5, mz - 2, bx + 2, 8, mz + 2, NR.fire, 1);
      if (allowLight) {
        safeLight(c, [q.x0 + bx * CELL, (5 + H1 + 11) * CELL, q.z0 + mz * CELL], 0xff9e3c, 2.8, 8.5);
      }
      return;
    }

    // Tiered Iron Armory Rack Shed (百辟刀库棚)
    const H = 24;
    U(2, 0, 2, wc - 3, H, 6, NR.ironStoneD);
    for (let y = 6; y < H; y += 6) U(2, y, 2, wc - 3, y, 6, NR.ironD);
    for (let x = 2; x <= wc - 5; x += 22) {
      U(x, 0, dc - 4, x + 2, H, dc - 2, NR.ironD);
      U(x, 12, dc - 4, x + 2, 13, dc - 2, NR.goldD);
    }
    U(wc - 5, 0, dc - 4, wc - 3, H, dc - 2, NR.ironD);
    U(2, H - 2, dc - 4, wc - 3, H, dc - 2, NR.iron);
    U(2, H - 1, dc - 2, wc - 3, H - 1, dc - 2, NR.gold);
    tieredRoof(U, 0, wc - 1, 0, dc - 1, H + 1, {
      body: NR.iron, dark: NR.ironD, light: NR.ironL, ridge: NR.goldD,
    }, { tiers: 2, th: 4, finials: true });
    // Gleaming steel Baipi blade racks & armored weapon chests facing inward!
    if (wc >= 56) {
      buildBaipiRack(U, Math.floor(wc * 0.30), Math.max(9, mz + 1));
      buildBaipiRack(U, Math.floor(wc * 0.70), Math.max(9, mz + 1));
    } else {
      buildBaipiRack(U, mx, Math.max(9, mz + 1));
    }
    if (allowLight) {
      safeLight(c, [q.x0 + mx * CELL, (5 + 16) * CELL, q.z0 + (dc + 2) * CELL], 0xffa850, 2.0, 7.0);
    }
    return;
  }

  // 2) Medium / Flank block: Iron-Plated Charcoal Forge Bastion (锻炉箭楼)
  if (wc >= 24 && dc >= 24) {
    const H = 26;
    // Solid ironstone outer walls leaving combat-facing hearth side open!
    if (touchesW) U(2, 0, 2, 7, H, dc - 3, NR.ironStoneD);
    else if (touchesE) U(wc - 8, 0, 2, wc - 3, H, dc - 3, NR.ironStoneD);
    else U(2, 0, 2, wc - 3, H, 7, NR.ironStoneD);
    for (const px of [2, wc - 5]) for (const pz of [2, dc - 5]) {
      U(px, 0, pz, px + 2, H, pz + 2, NR.ironD);
    }
    // Iron tie-bands & gold trim
    U(1, H - 2, 1, wc - 2, H, dc - 2, NR.iron);
    U(1, H - 1, 1, wc - 2, H - 1, dc - 2, NR.goldD);
    // Flat iron-battlemented forge roof + tall charcoal chimney stack
    U(2, H + 1, 2, wc - 3, H + 2, dc - 3, NR.ironStone);
    const rch = Math.min(6, Math.floor(Math.min(wc, dc) * 0.22));
    U(mx - rch, H + 3, mz - rch, mx + rch, H + 16, mz + rch, NR.ironD);
    U(mx - rch - 1, H + 10, mz - rch - 1, mx + rch + 1, H + 11, mz + rch + 1, NR.ironL);
    U(mx - rch + 1, H + 17, mz - rch + 1, mx + rch - 1, H + 17, mz + rch - 1, NR.ember, 1);
    // Blazing inward-facing charcoal anvil & weapon chests inside!
    buildIronAnvil(U, mx, mz, true);
    if (dc >= 34) buildArmoredChest(U, mx, dc - 9);
    return;
  }

  // 3) Thin partition / narrow strip: Iron-bound charcoal stockade rampart with gold rivets
  const alongX = wc >= dc;
  const H = 22;
  if (alongX) {
    const z0 = Math.max(2, mz - 4), z1 = Math.min(dc - 3, z0 + 7);
    for (let x = 0; x < wc; x += 4) {
      const th = H + ((x / 4) % 2 === 0 ? 2 : 0);
      U(x, 0, z0 + 1, Math.min(wc - 1, x + 2), th, z1 - 1, NR.postWoodD);
      U(x, th + 1, z0 + 1, Math.min(wc - 1, x + 2), th + 2, z1 - 1, NR.ironL);
    }
    for (const y of [6, 15]) U(0, y, z0, wc - 1, y + 1, z1, NR.ironD);
    U(0, 15, z1, wc - 1, 15, z1, NR.goldD);
    if (wc >= 32) buildBannerPole(U, mx, z1, NR.ironD, NR.gold, 34);
  } else {
    const x0 = Math.max(2, mx - 4), x1 = Math.min(wc - 3, x0 + 7);
    U(x0, 0, 0, x1, H, dc - 1, NR.ironStoneD);
    U(x0 - 1, 10, 0, x1 + 1, 11, dc - 1, NR.iron);
    U(x0 - 1, H + 1, 0, x1 + 1, H + 2, dc - 1, NR.goldD);
  }
}

// ------------------------------------------------------------------ N4 North/Flank Regional Buildings
function buildN4North(
  c: Ctx, q: Rect, U: BoxFn, wc: number, dc: number,
  touchesW: boolean, touchesE: boolean, touchesN: boolean,
  allowLight: boolean, rnd: (k: number) => number,
) {
  const mx = Math.floor(wc * 0.5), mz = Math.floor(dc * 0.5);
  // 1) Wide North/Primary block: Obsidian Hangu Fortress Keep OR Carved Stone Go-Spectator Pavilion
  if (wc >= 46 && dc >= 24) {
    const isKeep = (touchesW && touchesN) || (!touchesE && rnd(4) < 0.5);
    if (isKeep) {
      // Monumental Obsidian-and-Snow Hangu Fortress Gatehouse Keep (黑曜雄关城楼)
      const H1 = 26;
      U(2, 0, 2, wc - 3, H1, dc - 3, NR.obs);
      for (let y = 6; y < H1; y += 6) U(2, y, 2, wc - 3, y, dc - 3, NR.obsD);
      // Gilded bronze cornice band + vertical obsidian pilasters
      U(1, H1 - 2, 1, wc - 2, H1 - 1, dc - 2, NR.goldD);
      U(1, H1, 1, wc - 2, H1, dc - 2, NR.gold);
      for (let x = 2; x <= wc - 5; x += 20) U(x, 0, dc - 3, x + 2, H1, dc - 2, NR.obsL);
      // Warm amber glowing lancet windows facing the combat floor
      for (const wx of [Math.floor(wc * 0.25), mx, Math.floor(wc * 0.75)]) {
        if (wx > 8 && wx < wc - 8) {
          U(wx - 4, 9, dc - 3, wx + 4, 19, dc - 2, NR.lampWarm, 1);
          U(wx - 5, 8, dc - 2, wx + 5, 8, dc - 2, NR.marble);
          U(wx - 5, 20, dc - 2, wx + 5, 20, dc - 2, NR.marble);
          U(wx, 9, dc - 2, wx, 19, dc - 2, NR.obsD);
        }
      }
      // 1st-tier snow-capped dark-slate eave
      const r1 = tieredRoof(U, 0, wc - 1, 0, dc - 1, H1 + 1, {
        body: NR.obsL, dark: NR.obsD, light: NR.marbleD, snow: NR.snow, ridge: NR.goldD,
      }, { tiers: 2, th: 3, finials: false });
      // 2nd-storey recessed obsidian watch belvedere + crowning snow-capped roof!
      const bw = Math.min(22, Math.floor(wc * 0.34));
      const bd = Math.min(10, Math.floor(dc * 0.36));
      if (bw >= 10 && bd >= 6) {
        const y2 = r1 - 1;
        U(mx - bw, y2, mz - bd, mx + bw, y2 + 15, mz + bd, NR.obsD);
        U(mx - bw + 2, y2 + 4, mz + bd, mx + bw - 2, y2 + 11, mz + bd, NR.lampWarm, 1);
        for (let lx = mx - bw + 2; lx <= mx + bw - 2; lx += 4) U(lx, y2 + 4, mz + bd, lx, y2 + 11, mz + bd, NR.obs);
        U(mx - bw - 1, y2 + 14, mz - bd - 1, mx + bw + 1, y2 + 15, mz + bd + 1, NR.gold);
        tieredRoof(U, mx - bw - 4, mx + bw + 4, mz - bd - 3, mz + bd + 3, y2 + 16, {
          body: NR.obsL, dark: NR.obsD, light: NR.marbleD, snow: NR.snow, ridge: NR.gold,
        }, { tiers: 2, th: 3, finials: true });
      }
      if (allowLight) {
        safeLight(c, [q.x0 + mx * CELL, (5 + 18) * CELL, q.z0 + (dc + 2) * CELL], 0xffd28a, 2.4, 8.5);
      }
      return;
    }

    // Carved Stone Go-Spectator Pavilion (雪关观棋亭): open 4-pillar obsidian-and-gold pavilion with Go table inside!
    const H = 26;
    const px0 = 4, px1 = wc - 7, pz0 = 3, pz1 = dc - 6;
    for (const px of [px0, px1]) for (const pz of [pz0, pz1]) {
      U(px - 1, 0, pz - 1, px + 3, 2, pz + 3, NR.marble);
      U(px, 3, pz, px + 2, H, pz + 2, NR.obsD);
      U(px, H - 3, pz, px + 2, H - 1, pz + 2, NR.gold);
    }
    if (wc >= 60) {
      U(mx - 1, 3, pz0, mx + 1, H, pz0 + 2, NR.obsD);
    }
    // Carved back balustrade
    U(px0, 0, pz0, px1 + 2, 7, pz0 + 2, NR.obs);
    U(px0, 8, pz0, px1 + 2, 8, pz0 + 2, NR.marble);
    // Open header beams + snow-capped tiered pavilion roof
    U(px0 - 1, H - 2, pz0 - 1, px1 + 3, H, pz1 + 3, NR.obsD);
    U(px0 + 3, H - 2, pz0 + 3, px1 - 1, H, pz1 - 1, null);
    U(px0 - 1, H, pz1 + 3, px1 + 3, H, pz1 + 3, NR.gold);
    tieredRoof(U, 0, wc - 1, 0, dc - 1, H + 1, {
      body: NR.obsL, dark: NR.obsD, light: NR.marbleD, snow: NR.snow, ridge: NR.gold,
    }, { tiers: 2, th: 4, finials: true });
    // Carved ivory-and-obsidian Go table & black/white stools inside the pavilion!
    U(mx - 7, 0, mz - 4, mx + 7, 5, mz + 4, NR.obsD);
    U(mx - 8, 6, mz - 5, mx + 8, 7, mz + 5, NR.marble);
    U(mx - 6, 8, mz - 3, mx + 6, 8, mz + 3, NR.goldD);
    U(mx - 4, 8, mz - 1, mx - 2, 8, mz + 1, NR.obsD);
    U(mx + 2, 8, mz - 1, mx + 4, 8, mz + 1, NR.marbleL);
    // Flanking black/white Go stools
    U(mx - 13, 0, mz - 2, mx - 10, 4, mz + 2, NR.obs);
    U(mx + 10, 0, mz - 2, mx + 13, 4, mz + 2, NR.marble);
    if (allowLight) {
      safeLight(c, [q.x0 + mx * CELL, (5 + 16) * CELL, q.z0 + (dc + 1) * CELL], 0xd8e8ff, 2.0, 7.5);
    }
    return;
  }

  // 2) Medium / Flank block: Snow-Capped Dark Granite Watchtower (寒关石哨塔)
  if (wc >= 24 && dc >= 24) {
    const H = 28;
    U(2, 0, 2, wc - 3, H, dc - 3, NR.obs);
    for (let y = 6; y < H; y += 6) U(2, y, 2, wc - 3, y, dc - 3, NR.obsD);
    U(1, H - 2, 1, wc - 2, H - 1, dc - 2, NR.goldD);
    U(1, H, 1, wc - 2, H, dc - 2, NR.obsL);
    // Recessed warm lantern niche facing inward toward combat floor (+x on west, -x on east, +z on north)
    if (touchesW) {
      U(wc - 4, 9, mz - 4, wc - 3, 18, mz + 4, NR.lampWarm, 1);
      U(wc - 3, 8, mz - 5, wc - 2, 8, mz + 5, NR.marble);
      U(wc - 3, 19, mz - 5, wc - 2, 19, mz + 5, NR.marble);
    } else if (touchesE) {
      U(2, 9, mz - 4, 3, 18, mz + 4, NR.lampWarm, 1);
      U(1, 8, mz - 5, 2, 8, mz + 5, NR.marble);
      U(1, 19, mz - 5, 2, 19, mz + 5, NR.marble);
    }
    // Also south-facing warm niche so angled camera always reads crisp detail!
    U(mx - 4, 9, dc - 4, mx + 4, 18, dc - 3, NR.lampWarm, 1);
    U(mx - 5, 8, dc - 3, mx + 5, 8, dc - 2, NR.marble);
    U(mx - 5, 19, dc - 3, mx + 5, 19, dc - 2, NR.marble);
    // Crenellated snow-draped top parapet + carved Go stone crown
    for (let x = 2; x <= wc - 6; x += 8) {
      U(x, H + 1, 2, x + 4, H + 5, 4, NR.obsL);
      U(x, H + 6, 2, x + 4, H + 6, 4, NR.snow);
      U(x, H + 1, dc - 5, x + 4, H + 5, dc - 3, NR.obsL);
      U(x, H + 6, dc - 5, x + 4, H + 6, dc - 3, NR.snow);
    }
    const isWhite = rnd(7) < 0.5;
    if (wc >= 26 && dc >= 26) {
      const G = up(U, H + 1);
      G(mx - 5, 0, mz - 5, mx + 5, 9, mz + 5, isWhite ? NR.marble : NR.obsD);
      G(mx - 6, 5, mz - 6, mx + 6, 6, mz + 6, NR.gold);
      G(mx - 4, 10, mz - 4, mx + 4, 11, mz + 4, NR.snow);
    }
    return;
  }

  // 3) Thin partition / narrow strip: Obsidian snow-capped battlement wall + Go lanterns
  const alongX = wc >= dc;
  const H = 20;
  if (alongX) {
    const z0 = Math.max(2, mz - 4), z1 = Math.min(dc - 3, z0 + 7);
    U(0, 0, z0, wc - 1, H, z1, NR.obs);
    U(0, H - 2, z0, wc - 1, H - 2, z1, NR.goldD);
    for (let x = 2; x <= wc - 6; x += 10) {
      U(x, H + 1, z0, x + 5, H + 5, z1, NR.obsL);
      U(x, H + 6, z0, x + 5, H + 6, z1, NR.snow);
    }
    if (wc >= 28) buildGoLantern(U, mx, Math.min(dc - 4, z1 + 1), rnd(8) < 0.5, true);
  } else {
    const x0 = Math.max(2, mx - 4), x1 = Math.min(wc - 3, x0 + 7);
    U(x0, 0, 0, x1, H, dc - 1, NR.obs);
    U(x0, H - 2, 0, x1, H - 2, dc - 1, NR.goldD);
    for (let z = 2; z <= dc - 6; z += 10) {
      U(x0, H + 1, z, x1, H + 5, z + 5, NR.obsL);
      U(x0, H + 6, z, x1, H + 6, z + 5, NR.snow);
    }
    if (dc >= 28 && wc >= 22) {
      buildGoStonePillar(c, U, mx, mz, q.x0, q.z0, rnd(9) < 0.5, false, 5);
    } else if (dc >= 16 && wc >= 10) {
      buildGoLantern(U, mx, mz, rnd(9) < 0.5, true);
    }
  }
}

/**
 * Unified North Route (`n1`..`n4`) `#` infill:
 * - Fixes inverted `nearCam` (`!f.front || q.z1 >= f.shape.box.z1 - 4.2`)
 * - Clears `shapeBuild` walls + orphaned coping cleanly while protecting all adjacent `gateFrame`s
 * - Builds grounded regional plinths (`y = 0..4`) + `up(B, 5)` upper structures (ZERO buried props, ZERO floating cells)
 */
export function northInfill(theme: 'n1' | 'n2' | 'n3' | 'n4') {
  return (c: Ctx, f: NorthInfillArg) => {
    const q = f.rect;
    const X0 = M(q.x0), Z0 = M(q.z0);
    const wc = M(q.x1) - X0;
    const dc = M(q.z1) - Z0;
    if (wc < 4 || dc < 4) return;

    // 1) Cleanly wipe shapeBuild walls & orphaned 1-2 cell coping overhangs (protecting gateFrames!)
    clearShapeWalls(c.w, q, f.shape);

    const B = makeFrame(c.w, q.x0, q.z0);
    const box = f.shape.box;
    const touchesW = q.x0 <= box.x0 + 0.15;
    const touchesE = q.x1 >= box.x1 - 0.15;
    const touchesN = q.z0 <= box.z0 + 0.15;
    const nearCam = !f.front || q.z1 >= box.z1 - 4.2;

    const cx = (q.x0 + q.x1) * 0.5;
    const cz = (q.z0 + q.z1) * 0.5;
    const seed = Math.round(q.x0 * 37 + q.z0 * 73) + f.p.seed;
    const rnd = (k: number) => hash(seed * 41 + Math.round(cx * 7), Math.round(cz * 11) + k, 7919);

    // 2) Grounded regional plinth (y = 0..4) + elevated builder U = up(B, 5)
    buildPlinth(B, wc, dc, theme);
    const U = up(B, 5);

    // 3) South camera-edge blocks stay strictly low (world y <= 15 = 1.12m) & face inward!
    if (nearCam) {
      buildNearCam(U, wc, dc, theme, touchesW, touchesE);
      return;
    }

    // 4) North / East / West / Interior blocks: iconic multi-layered inward-facing regional architecture
    // Keep infill lights strictly bounded (<= 2 lights per room: only primary NW/NE north-edge blocks)
    const allowLight = touchesN && (touchesW || touchesE) && wc >= 46;

    if (theme === 'n1') {
      buildN1North(c, q, U, wc, dc, touchesW, touchesE, touchesN, allowLight, rnd);
    } else if (theme === 'n2') {
      buildN2North(c, q, U, wc, dc, touchesW, touchesE, touchesN, allowLight, rnd);
    } else if (theme === 'n3') {
      buildN3North(c, q, U, wc, dc, touchesW, touchesE, touchesN, allowLight, rnd);
    } else {
      buildN4North(c, q, U, wc, dc, touchesW, touchesE, touchesN, allowLight, rnd);
    }
  };
}
