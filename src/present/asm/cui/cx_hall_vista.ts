// 第五关 · 许都雪 · 藏刀阁（cx_hall / cx_vault）北墙塌开后的雪夜许都远景（3 draw calls，纯体素大块面）：
//   1. 藏刀阁建于高台之上：北缺口外仅留窄石檐台与高台石壁，下方自近及远一层层退低铺开覆雪青石庭院与许都重檐群，
//      确保 35° 战斗俯视角越过断墙即可俯瞰覆雪屋顶与暖黄灯窗（画面上沿 ≥ 15% 屋外雪顶灯火），低机位全景亦见巍峨雪夜帝都！
//   2. 汉魏平直深出檐黑瓦顶 + 屋脊厚雪 + 暖黄木棂灯窗与红梅，零斜线阶梯、零逐格碎点。
//   3. 极远许都城垣、城门望楼与低矮覆雪冬山 360° 封死地平线（一阶段由 CxHallSetpiece 隐藏，二阶段北墙塌开瞬间显现）。
import * as THREE from 'three';
import { PLAY, hash } from '../../scenes/props';
import { MAP_CELL } from '../roomMaps';
import type { Rect } from '../types';
import type { Ctx } from '../../scenes/stage';
import { CX } from './cx_kit';

/** Single source of truth for all cx_hall (22×20) coordinates derived strictly from `sp.box` (0.00m seam alignment!). */
export function cxHallLayout(box: Rect) {
  const X0 = box.x0, Z0 = box.z0, C = MAP_CELL;
  const x1 = X0 + 22 * C;
  const z1 = Z0 + 20 * C;
  const cx = X0 + 11 * C;
  return {
    X0, Z0, x1, z1, cx, C,
    // Interior open hall walls matching cx_hall map (`##..##` cols 2..19, north open span cols 4..17)
    westWallX: X0 + 2 * C,     // inner face of West wall (col 2)
    eastWallX: X0 + 20 * C,    // inner face of East wall (col 20)
    northWallZ: Z0 + 0.0 * C,  // north breach perimeter line (row 0)
    northOpenX0: X0 + 4 * C,   // left edge of collapsible north wall (col 4)
    northOpenX1: X0 + 18 * C,  // right edge of collapsible north wall (col 18)
    southZ: Z0 + 17 * C,       // near south doorway
    bossX: X0 + 10.5 * C,      // B at row 3, col 10
    bossZ: Z0 + 3.5 * C,
    heroX: X0 + 10.5 * C,      // S at row 16, col 10
    heroZ: Z0 + 16.5 * C,
    eastDoorZ0: Z0 + 8.6 * C,  // east exit at row 9, col 21
    eastDoorZ1: Z0 + 10.4 * C,
    // Hall interior z span for side blade bays (rows 4..14)
    sideZ0: Z0 + 4.2 * C,
    sideZ1: Z0 + 14.8 * C,
  };
}

interface BoxRec {
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  col: number;
  topCol?: number;
}

const tmpC = new THREE.Color();
const tmpSkyNight = new THREE.Color(0x142038);

function snowTone(hex: number, t: number): number {
  tmpC.setHex(hex).lerp(tmpSkyNight, Math.max(0, Math.min(0.72, t)));
  return tmpC.getHex();
}

function packBoxes(boxes: BoxRec[], shadeFaces: boolean): THREE.BufferGeometry {
  const faceCount = boxes.length * 5;
  const vCount = faceCount * 4;
  const pos = new Float32Array(vCount * 3);
  const nrm = new Float32Array(vCount * 3);
  const col = new Float32Array(vCount * 3);
  const idx = vCount > 65535 ? new Uint32Array(faceCount * 6) : new Uint16Array(faceCount * 6);
  let vi = 0, ii = 0;

  const pushFace = (
    p0: [number, number, number], p1: [number, number, number], p2: [number, number, number], p3: [number, number, number],
    nx: number, ny: number, nz: number, hex: number, mul: number,
  ) => {
    tmpC.setHex(hex);
    const r = Math.min(1, tmpC.r * mul), g = Math.min(1, tmpC.g * mul), b = Math.min(1, tmpC.b * mul);
    const base = vi;
    const pts = [p0, p1, p2, p3];
    for (let k = 0; k < 4; k++) {
      const o = vi * 3;
      pos[o] = pts[k][0]; pos[o + 1] = pts[k][1]; pos[o + 2] = pts[k][2];
      nrm[o] = nx; nrm[o + 1] = ny; nrm[o + 2] = nz;
      col[o] = r; col[o + 1] = g; col[o + 2] = b;
      vi++;
    }
    idx[ii++] = base; idx[ii++] = base + 1; idx[ii++] = base + 2;
    idx[ii++] = base; idx[ii++] = base + 2; idx[ii++] = base + 3;
  };

  for (const b of boxes) {
    const { x0, y0, z0, x1, y1, z1 } = b;
    const topHex = b.topCol ?? b.col;
    const mTop = shadeFaces ? 1.14 : 1.0;
    const mS = shadeFaces ? 1.00 : 1.0;
    const mN = shadeFaces ? 0.72 : 1.0;
    const mE = shadeFaces ? 0.88 : 1.0;
    const mW = shadeFaces ? 0.82 : 1.0;
    pushFace([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 1, 0, topHex, mTop);
    pushFace([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, b.col, mS);
    pushFace([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1, b.col, mN);
    pushFace([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0, b.col, mE);
    pushFace([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0, b.col, mW);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

/** Build the stepped-down snowy midnight Xudu skyline & Cui Manor layered eaves outside cx_hall's high terrace (3 draw calls!). */
export function buildCxHallVista(c: Ctx, seed: number, box?: Rect) {
  const L = cxHallLayout(box ?? PLAY);
  const nz = L.northWallZ;

  const staticBoxes: BoxRec[] = [];
  const snowRimBoxes: BoxRec[] = [];
  const glowBoxes: BoxRec[] = [];

  const addS = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    staticBoxes.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), col, topCol });
  };
  const addSnow = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    snowRimBoxes.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), col, topCol: col });
  };
  const addG = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    glowBoxes.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), col, topCol: col });
  };

  // ================================================================== 0. High-Terrace Retaining Wall & Deep Lower Xudu Plain
  // Narrow dark-granite terrace lip right outside the broken north wall (only 2.0m deep — NEVER a big flat white slab blocking the drop!)
  addS(L.northOpenX0 - 4, -10.5, nz - 2.0, L.northOpenX1 + 4, -0.22, nz - 0.10, 0x2a3346, 0x4b5c78);
  addSnow(L.northOpenX0 - 2.5, -0.22, nz - 1.9, L.northOpenX1 + 2.5, -0.12, nz - 0.5, 0xa8c2e0);
  // Wide snowy Xudu valley floor far below the high terrace (y = -11.5m, sealing 360° horizon cleanly!)
  addS(-200, -13.5, -200, 200, -11.5, nz - 1.5, 0x162238, 0x253552);
  addS(-200, -13.5, nz - 1.5, L.X0 - 4, -11.5, 80, 0x141f34, 0x1f2e48);
  addS(L.x1 + 4, -13.5, nz - 1.5, 200, -11.5, 80, 0x141f34, 0x1f2e48);

  // ================================================================== 1. Han-Wei Layered Eave Pavilion Helper (平直深出檐重檐阁)
  // Designed so BOTH the broad snowy roof tops (seen from 35° top-down combat cam!) AND warm south-facing lattice windows read crisply!
  const addHanBuilding = (
    cx: number, cz: number, hw: number, hd: number, baseY: number, wallH: number, tiers: number,
    opts: { haze: number; windows: boolean; lantern?: boolean; tallTower?: boolean; sIdx: number; brightRoof?: boolean },
  ) => {
    const h = opts.haze;
    const cPlinth = snowTone(0x3a4458, h);
    const cWall = snowTone(0x6e7c94, h * 0.85);
    const cWood = snowTone(0x22202c, h);
    const cRed = snowTone(0x742428, h * 0.88);
    const cTile = snowTone(0x1d263a, h);
    const cSnow = snowTone(opts.brightRoof ? 0xcce0f6 : 0xb4cae4, h * 0.62);

    // Granite plinth
    addS(cx - hw - 0.4, baseY, cz - hd - 0.4, cx + hw + 0.4, baseY + 0.9, cz + hd + 0.4, cPlinth);
    let y = baseY + 0.9;
    let cw = hw, cd = hd;

    for (let t = 0; t < tiers; t++) {
      const th = t === 0 ? wallH : wallH * 0.74;
      addS(cx - cw, y, cz - cd, cx + cw, y + th, cz + cd, cWall, cWood);
      addS(cx - cw - 0.15, y, cz + cd - 0.2, cx - cw + 0.5, y + th, cz + cd + 0.15, cRed);
      addS(cx + cw - 0.5, y, cz + cd - 0.2, cx + cw + 0.15, y + th, cz + cd + 0.15, cRed);
      addS(cx - cw, y + th - 0.35, cz + cd - 0.1, cx + cw, y + th, cz + cd + 0.15, cRed);

      // Warm glowing Han amber lattice windows on the south-facing facade (+z)
      if (opts.windows) {
        const winN = Math.max(2, Math.min(5, Math.floor((cw * 2) / 3.4)));
        for (let i = 0; i < winN; i++) {
          if (hash(seed, opts.sIdx * 31 + t * 11 + i, 7) < 0.16) continue;
          const frac = winN === 1 ? 0 : (i / (winN - 1) - 0.5) * 1.48;
          const wx = cx + frac * (cw - 1.0);
          const wy0 = y + th * 0.24, wy1 = y + th * 0.78;
          const ww = Math.min(1.18, cw * 0.26);
          const wCol = hash(seed, opts.sIdx + i, 19) < 0.4 ? 0xffbe52 : 0xf29f38;
          addG(wx - ww, wy0, cz + cd + 0.02, wx + ww, wy1, cz + cd + 0.18, wCol);
        }
      }

      y += th;
      // Heavy flat Han-Wei overhanging dark-tile eave + broad luminous moonlit snow roof bands (clearly legible from 35° top-down!)
      const ov = 1.15;
      addS(cx - cw - ov, y, cz - cd - ov, cx + cw + ov, y + 0.52, cz + cd + ov, cTile, snowTone(0x28354e, h));
      // Broad bright snow strips along both south & north roof slopes so top-down combat cam unmistakably reads snow-laden Chinese roofs!
      addSnow(cx - cw - ov + 0.12, y + 0.52, cz + cd - 0.35, cx + cw + ov - 0.12, y + 0.78, cz + cd + ov + 0.02, cSnow);
      addSnow(cx - cw - ov + 0.12, y + 0.52, cz - cd - ov, cx + cw + ov - 0.12, y + 0.78, cz - cd + 0.25, snowTone(0x9ab4d4, h * 0.65));
      // Stepped upper roof tier
      addS(cx - cw - ov * 0.52, y + 0.52, cz - cd - ov * 0.52, cx + cw + ov * 0.52, y + 1.18, cz + cd + ov * 0.52, cTile, snowTone(0x324260, h));
      addSnow(cx - cw - ov * 0.48, y + 1.18, cz + cd * 0.15, cx + cw + ov * 0.48, y + 1.44, cz + cd + ov * 0.52, cSnow);

      // Hanging glowing silk lanterns under lower eave
      if (opts.lantern && t === 0) {
        for (const s of [-0.62, 0.0, 0.62]) {
          const lx = cx + s * cw;
          addG(lx - 0.28, y - 0.95, cz + cd + 0.48, lx + 0.28, y - 0.22, cz + cd + 1.02, 0xffc658);
        }
      }

      y += 1.18;
      cw *= 0.74;
      cd *= 0.74;
    }

    // Broad snow-capped Han roof ridge (clear crisp white ridge bar from above!)
    addS(cx - cw - 0.4, y, cz - 0.65, cx + cw + 0.4, y + 0.72, cz + 0.65, cTile);
    addSnow(cx - cw - 0.25, y + 0.72, cz - 0.48, cx + cw + 0.25, y + 1.02, cz + 0.48, cSnow);
    if (opts.tallTower) {
      addS(cx - cw * 0.55, y + 0.72, cz - 0.55, cx + cw * 0.55, y + 1.5, cz + 0.55, cTile);
    }
  };

  // ================================================================== 2. TIER 1 — Directly Below High Terrace (z = nz - 5.5 .. nz - 14.5)
  // Built at baseY = -7.6..-8.4m so their snowy roofs & glowing amber windows/eave lanterns sit at y = -3.8m .. -0.2m!
  // -> In 35° top-down combat cam (top edge ray looks down at 11.3°), the player looks DIRECTLY OVER the broken north wall onto snowy roofs AND warm glowing windows/lanterns!
  addHanBuilding(L.cx - 10.2, nz - 7.8,  5.6, 3.2, -7.6, 3.2, 2, { haze: 0.03, windows: true, lantern: true, sIdx: 101, brightRoof: true });
  addHanBuilding(L.cx + 0.4,  nz - 8.8,  5.8, 3.3, -8.2, 3.1, 2, { haze: 0.04, windows: true, lantern: true, sIdx: 102, brightRoof: true });
  addHanBuilding(L.cx + 11.0, nz - 7.6,  5.4, 3.1, -7.4, 3.2, 2, { haze: 0.03, windows: true, lantern: true, sIdx: 103, brightRoof: true });
  // Glowing amber courtyard stone-lanterns & warm clerestory dormer lights tucked right under Tier-1 eaves so top-down combat cam ALWAYS sees warm golden lights among the snowy Xudu roofs!
  for (const [gx, gy, gz, w, h] of [
    [L.cx - 12.2, -3.2, nz - 4.2, 0.95, 0.95],
    [L.cx - 8.2,  -3.2, nz - 4.2, 0.95, 0.95],
    [L.cx - 2.2,  -3.6, nz - 5.0, 1.05, 0.95],
    [L.cx + 2.6,  -3.6, nz - 5.0, 1.05, 0.95],
    [L.cx + 8.8,  -3.1, nz - 4.1, 0.95, 0.95],
    [L.cx + 12.6, -3.1, nz - 4.1, 0.95, 0.95],
    // Mid-courtyard warm window/lantern bands visible in top-down northern view
    [L.cx - 15.0, -4.4, nz - 16.5, 1.4, 1.1],
    [L.cx - 4.8,  -4.8, nz - 18.0, 1.5, 1.1],
    [L.cx + 5.6,  -4.6, nz - 17.0, 1.5, 1.1],
    [L.cx + 14.8, -4.4, nz - 16.5, 1.4, 1.1],
  ] as const) {
    addG(gx - w * 0.5, gy, gz - 0.35, gx + w * 0.5, gy + h, gz + 0.35, 0xffbe4a);
    addS(gx - w * 0.65, gy + h, gz - 0.45, gx + w * 0.65, gy + h + 0.25, gz + 0.45, 0x222c42, 0xc8ddf4);
  }
  // Lower snow-dusted crimson plum trees perched on the lower terrace courtyard flanking the near roofs!
  for (const [px, pz, s] of [[L.cx - 17.5, nz - 7.0, 1], [L.cx + 18.0, nz - 7.2, -1]] as const) {
    addS(px - 0.35, -6.5, pz - 0.35, px + 0.35, -2.2, pz + 0.35, CX.plumD);
    addS(px - 1.8, -2.5, pz - 0.25, px + 1.8, -2.0, pz + 0.25, CX.plumD);
    for (const [bx, by, bz, rw, rh, rd] of [
      [s * 0.4, -1.8, 0.0, 1.9, 0.9, 1.5],
      [-s * 1.4, -2.4, 0.3, 1.5, 0.75, 1.2],
    ] as const) {
      addS(px + bx - rw, by, pz + bz - rd, px + bx + rw, by + rh, pz + bz + rd, 0xa8263c, 0xd43a54);
      addSnow(px + bx - rw * 0.8, by + rh, pz + bz - rd * 0.8, px + bx + rw * 0.8, by + rh + 0.26, pz + bz + rd * 0.8, 0xd8eafc);
    }
  }
  // Flanking near side wings framing both left & right edges of the breach
  addHanBuilding(L.cx - 24.5, nz - 14.5, 7.6, 4.4, -7.2, 3.6, 2, { haze: 0.06, windows: true, lantern: true, sIdx: 1, brightRoof: true });
  addHanBuilding(L.cx + 25.0, nz - 14.0, 7.6, 4.4, -7.2, 3.6, 2, { haze: 0.06, windows: true, lantern: true, sIdx: 2, brightRoof: true });

  // ================================================================== 3. TIER 2 — Stepped-Down Mid Xudu Eaves (z = nz - 19 .. nz - 34)
  // Stepped deeper down (-10.2..-11.2m base -> roofs at y = -4.5m .. +0.2m) so combat cam sees a second receding layer of snowy roofs & glowing windows!
  addHanBuilding(L.cx - 15.5, nz - 21.5, 7.2, 4.2, -10.2, 3.6, 2, { haze: 0.12, windows: true, lantern: true, sIdx: 3, brightRoof: true });
  addHanBuilding(L.cx - 3.0,  nz - 23.0, 7.0, 4.2, -10.8, 3.5, 2, { haze: 0.14, windows: true, lantern: true, sIdx: 4, brightRoof: true });
  addHanBuilding(L.cx + 9.5,  nz - 21.8, 7.2, 4.2, -10.4, 3.6, 2, { haze: 0.12, windows: true, lantern: true, sIdx: 5, brightRoof: true });
  addHanBuilding(L.cx + 22.0, nz - 24.0, 7.5, 4.4, -10.2, 3.8, 2, { haze: 0.15, windows: true, sIdx: 6 });
  addHanBuilding(L.cx - 31.0, nz - 26.0, 8.2, 4.6, -10.0, 4.0, 2, { haze: 0.16, windows: true, sIdx: 7 });

  // Row B (z = nz - 38 .. nz - 56): stately multi-tiered Xudu palaces & towers rising for low-angle vista & shift panorama!
  addHanBuilding(L.cx - 24.0, nz - 42.0, 10.5, 5.8, -11.5, 4.8, 3, { haze: 0.24, windows: true, sIdx: 8 });
  addHanBuilding(L.cx - 5.0,  nz - 46.0, 10.8, 5.8, -11.5, 5.0, 3, { haze: 0.26, windows: true, tallTower: true, sIdx: 9 });
  addHanBuilding(L.cx + 15.0, nz - 43.0, 10.8, 5.8, -11.5, 4.8, 3, { haze: 0.24, windows: true, sIdx: 10 });
  addHanBuilding(L.cx + 36.0, nz - 46.0, 11.2, 6.0, -11.5, 4.6, 2, { haze: 0.28, windows: true, sIdx: 11 });
  addHanBuilding(L.cx - 44.0, nz - 46.0, 11.2, 6.0, -11.5, 4.6, 2, { haze: 0.28, windows: true, sIdx: 12 });

  // Row C (z = nz - 72 .. nz - 88): distant snowy Xudu palace silhouette ridge
  addHanBuilding(L.cx - 36.0, nz - 74.0, 15.0, 7.0, -11.5, 5.8, 3, { haze: 0.42, windows: true, sIdx: 13 });
  addHanBuilding(L.cx - 8.0,  nz - 80.0, 14.5, 7.0, -11.5, 6.5, 3, { haze: 0.44, windows: true, tallTower: true, sIdx: 14 });
  addHanBuilding(L.cx + 22.0, nz - 76.0, 15.5, 7.0, -11.5, 6.0, 3, { haze: 0.42, windows: true, sIdx: 15 });
  addHanBuilding(L.cx + 52.0, nz - 78.0, 14.5, 7.0, -11.5, 5.2, 2, { haze: 0.46, windows: false, sIdx: 16 });

  // ================================================================== 4. Far Xudu Outer City Wall & Low Snow-Dusted Winter Mountains
  addS(-180, -12.0, nz - 118, 180, 1.5, nz - 112, snowTone(0x28344c, 0.56), snowTone(0x526482, 0.48));
  for (const gx of [-62, -16, 28, 72]) {
    addS(L.cx + gx - 6.5, 1.5, nz - 119, L.cx + gx + 6.5, 8.5, nz - 111, snowTone(0x222e46, 0.58));
    addSnow(L.cx + gx - 7.5, 8.5, nz - 119.5, L.cx + gx + 7.5, 9.4, nz - 110.5, snowTone(0x7c96ba, 0.44));
  }
  const ridgeSteps: ReadonlyArray<readonly [number, number, number]> = [
    [-160, -85, 12], [-90, -35, 18], [-40, 20, 13], [15, 75, 20], [70, 160, 14],
  ];
  for (const [rx0, rx1, rh] of ridgeSteps) {
    addS(rx0, -12.0, nz - 165, rx1, rh, nz - 140, snowTone(0x1e2c48, 0.64), snowTone(0x546c92, 0.54));
    addSnow(rx0 + 4, rh, nz - 156, rx1 - 4, rh + 1.4, nz - 144, snowTone(0x6e88ae, 0.50));
  }

  // ================================================================== 5. Pack into ONLY 3 Draw Calls!
  const gStatic = packBoxes(staticBoxes, true);
  const mStatic = new THREE.Mesh(gStatic, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mStatic.receiveShadow = false;
  mStatic.castShadow = false;
  mStatic.userData.noBatch = true;
  mStatic.name = 'cxHallVistaStatic';
  c.add(mStatic);

  const gSnow = packBoxes(snowRimBoxes, false);
  const mSnow = new THREE.Mesh(gSnow, new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }));
  mSnow.userData.noBatch = true;
  mSnow.name = 'cxHallVistaSnow';
  c.add(mSnow);

  const gGlow = packBoxes(glowBoxes, false);
  const mGlow = new THREE.Mesh(gGlow, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: true }));
  mGlow.userData.noBatch = true;
  mGlow.name = 'cxHallVistaGlow';
  c.add(mGlow);
}
