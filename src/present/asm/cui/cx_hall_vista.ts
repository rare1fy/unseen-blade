// 第五关 · 许都雪 · 藏刀阁（cx_hall / cx_vault）北墙塌开后的雪夜许都远景（3 draw calls，纯体素大块面）：
//   1. 阁外覆雪青石庭院与延绵至天边的雪夜许都重檐群（汉魏平直深出檐黑瓦顶 + 屋脊薄雪 + 零斜线阶梯、零逐格碎点）
//   2. 暖黄木棂灯窗与宫灯自重檐深处透出，与冷月雪夜形成强烈冷暖层次
//   3. 极远许都城垣、城门望楼与低矮覆雪冬山 360° 封死地平线（一阶段被完好北墙与屋顶严密遮蔽，二阶段北墙塌开后瞬间涌入视野！）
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
const tmpSkyNight = new THREE.Color(0x16223c);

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
    const mTop = shadeFaces ? 1.12 : 1.0;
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

/** Build the snowy midnight Xudu skyline & Cui Manor layered eaves outside cx_hall's north breach (3 draw calls!). */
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

  // ================================================================== 0. Snowy Midnight Ground Terrace & Distant Xudu Snowfield
  // Directly outside the north threshold: snow-covered Cui Manor granite terrace stepping down into the vast winter city!
  addS(L.northOpenX0 - 4, -0.8, nz - 11.5, L.northOpenX1 + 4, -0.18, nz - 0.15, 0x424d62, 0x8ea4c4);
  addSnow(L.northOpenX0 - 2, -0.18, nz - 10.5, L.northOpenX1 + 2, -0.10, nz - 0.5, 0xa8bed8);
  // Wide snowy Xudu city plain stretching out to ±190m (360° horizon seal below y = -1.6m!)
  addS(-190, -2.6, -190, 190, -1.6, nz - 9.5, 0x22304c, 0x3b4d6e);
  addS(-190, -2.6, nz - 9.5, L.X0 - 4, -1.6, 80, 0x1a263e, 0x2c3b56);
  addS(L.x1 + 4, -2.6, nz - 9.5, 190, -1.6, 80, 0x1a263e, 0x2c3b56);

  // ================================================================== 1. Han-Wei Layered Eave Pavilion Helper (平直深出檐重檐阁)
  const addHanBuilding = (
    cx: number, cz: number, hw: number, hd: number, baseY: number, wallH: number, tiers: number,
    opts: { haze: number; windows: boolean; lantern?: boolean; plum?: boolean; tallTower?: boolean; sIdx: number },
  ) => {
    const h = opts.haze;
    const cPlinth = snowTone(0x4a5264, h);
    const cWall = snowTone(0x8c96aa, h * 0.85);
    const cWood = snowTone(0x2a2430, h);
    const cRed = snowTone(0x6e2428, h * 0.9);
    const cTile = snowTone(0x1f2638, h);
    const cSnow = snowTone(0xb8cce4, h * 0.65);

    // Granite plinth
    addS(cx - hw - 0.4, baseY, cz - hd - 0.4, cx + hw + 0.4, baseY + 0.9, cz + hd + 0.4, cPlinth);
    let y = baseY + 0.9;
    let cw = hw, cd = hd;

    for (let t = 0; t < tiers; t++) {
      const th = t === 0 ? wallH : wallH * 0.76;
      // Wall body (whitewashed plaster + dark timber corner pilasters + crimson cornice)
      addS(cx - cw, y, cz - cd, cx + cw, y + th, cz + cd, cWall, cWood);
      addS(cx - cw - 0.15, y, cz + cd - 0.2, cx - cw + 0.5, y + th, cz + cd + 0.15, cRed);
      addS(cx + cw - 0.5, y, cz + cd - 0.2, cx + cw + 0.15, y + th, cz + cd + 0.15, cRed);
      addS(cx - cw, y + th - 0.35, cz + cd - 0.1, cx + cw, y + th, cz + cd + 0.15, cRed);

      // Warm glowing Han amber lattice windows on the south-facing facade (+z)
      if (opts.windows) {
        const winN = Math.max(1, Math.min(5, Math.floor((cw * 2) / 3.8)));
        for (let i = 0; i < winN; i++) {
          if (hash(seed, opts.sIdx * 31 + t * 11 + i, 7) < 0.24) continue;
          const frac = winN === 1 ? 0 : (i / (winN - 1) - 0.5) * 1.45;
          const wx = cx + frac * (cw - 1.2);
          const wy0 = y + th * 0.28, wy1 = y + th * 0.72;
          const ww = Math.min(1.15, cw * 0.26);
          const wCol = hash(seed, opts.sIdx + i, 19) < 0.35 ? 0xf2b44c : 0xe09638;
          addG(wx - ww, wy0, cz + cd + 0.02, wx + ww, wy1, cz + cd + 0.14, wCol);
        }
      }

      y += th;
      // Heavy flat Han-Wei overhanging black-tile eave + luminous moonlit snow rim!
      const ov = 1.15;
      addS(cx - cw - ov, y, cz - cd - ov, cx + cw + ov, y + 0.55, cz + cd + ov, cTile);
      addSnow(cx - cw - ov + 0.1, y + 0.55, cz + cd + ov - 0.55, cx + cw + ov - 0.1, y + 0.85, cz + cd + ov + 0.02, cSnow);
      // Stepped upper roof tier
      addS(cx - cw - ov * 0.5, y + 0.55, cz - cd - ov * 0.5, cx + cw + ov * 0.5, y + 1.25, cz + cd + ov * 0.5, cTile);
      addSnow(cx - cw - ov * 0.45, y + 1.25, cz + cd + ov * 0.15, cx + cw + ov * 0.45, y + 1.52, cz + cd + ov * 0.52, cSnow);

      // Hanging glowing silk lantern under lower eave
      if (opts.lantern && t === 0) {
        for (const s of [-0.65, 0.65]) {
          const lx = cx + s * cw;
          addG(lx - 0.26, y - 0.95, cz + cd + 0.55, lx + 0.26, y - 0.25, cz + cd + 1.05, 0xffbe54);
        }
      }

      y += 1.25;
      cw *= 0.76;
      cd *= 0.76;
    }

    // Flat heavy Han roof ridge + snow cap
    addS(cx - cw - 0.4, y, cz - 0.5, cx + cw + 0.4, y + 0.8, cz + 0.5, cTile);
    addSnow(cx - cw - 0.2, y + 0.8, cz - 0.35, cx + cw + 0.2, y + 1.05, cz + 0.35, cSnow);
    if (opts.tallTower) {
      addS(cx - cw * 0.55, y + 0.8, cz - 0.55, cx + cw * 0.55, y + 1.5, cz + 0.55, cTile);
    }
  };

  // ================================================================== 2. Near Courtyard Framing (z = nz - 10 .. nz - 22)
  // Low snow-capped Cui Manor garden wall + flanking winter crimson plum trees right outside the broken north wall!
  addS(L.cx - 30, -0.5, nz - 11.2, L.cx - 6.5, 1.35, nz - 10.2, 0x6a768e, 0x9ab0ce);
  addS(L.cx + 6.5, -0.5, nz - 11.2, L.cx + 30, 1.35, nz - 10.2, 0x6a768e, 0x9ab0ce);
  addSnow(L.cx - 30, 1.35, nz - 11.4, L.cx - 6.5, 1.62, nz - 10.0, 0xc2d6ec);
  addSnow(L.cx + 6.5, 1.35, nz - 11.4, L.cx + 30, 1.62, nz - 10.0, 0xc2d6ec);
  // Two sculptural gnarled snow-dusted crimson winter plum trees flanking the open vista (stepped voxel boughs, never flat slabs!)
  for (const [px, pz, s] of [[L.cx - 10.5, nz - 7.4, 1], [L.cx + 11.2, nz - 8.2, -1]] as const) {
    addS(px - 0.32, -0.2, pz - 0.32, px + 0.32, 1.8, pz + 0.32, CX.plumD);
    addS(px - 0.25 + s * 0.45, 1.5, pz - 0.25, px + 0.25 + s * 0.45, 3.2, pz + 0.25, CX.plum);
    addS(px - 1.8, 2.0, pz - 0.22, px + 1.8, 2.38, pz + 0.22, CX.plumD);
    // Three stepped asymmetric crimson plum blossom clusters topped with moonlit snow!
    for (const [bx, by, bz, rw, rh, rd] of [
      [s * 0.4, 3.0, 0.0, 1.6, 0.85, 1.3],
      [-s * 1.4, 2.3, 0.3, 1.35, 0.72, 1.1],
      [s * 1.6, 2.5, -0.3, 1.25, 0.70, 1.05],
    ] as const) {
      addS(px + bx - rw, by, pz + bz - rd, px + bx + rw, by + rh, pz + bz + rd, 0x9c2438, 0xc8344c);
      addSnow(px + bx - rw * 0.82, by + rh, pz + bz - rd * 0.82, px + bx + rw * 0.82, by + rh + 0.24, pz + bz + rd * 0.82, 0xd4e6f8);
    }
  }
  // Flanking near Cui Manor side pavilions framing the view outward
  addHanBuilding(L.cx - 24.5, nz - 18.0, 8.0, 5.2, -1.6, 4.2, 2, { haze: 0.08, windows: true, lantern: true, sIdx: 1 });
  addHanBuilding(L.cx + 25.5, nz - 17.0, 8.2, 5.2, -1.6, 4.4, 2, { haze: 0.08, windows: true, lantern: true, sIdx: 2 });

  // ================================================================== 3. Mid-Distance Layered Xudu Eaves (重檐一层层退远!)
  // Row A (z = nz - 28 .. -36): stately noble roofs stepping lower in center so deep vista flows cleanly
  addHanBuilding(L.cx - 14.0, nz - 30.0, 8.5, 5.2, -1.6, 3.8, 2, { haze: 0.16, windows: true, lantern: true, sIdx: 3 });
  addHanBuilding(L.cx + 1.5,  nz - 33.5, 9.2, 5.4, -1.6, 3.4, 2, { haze: 0.18, windows: true, lantern: true, sIdx: 4 });
  addHanBuilding(L.cx + 17.0, nz - 29.0, 8.4, 5.0, -1.6, 3.9, 2, { haze: 0.16, windows: true, lantern: true, sIdx: 5 });
  addHanBuilding(L.cx - 35.0, nz - 34.0, 9.5, 5.5, -1.6, 4.2, 2, { haze: 0.22, windows: true, sIdx: 6 });
  addHanBuilding(L.cx + 36.0, nz - 35.0, 9.5, 5.5, -1.6, 4.2, 2, { haze: 0.22, windows: true, sIdx: 7 });

  // Row B (z = nz - 52 .. -64): soaring second tier of snow-rimmed Xudu palaces & bell towers!
  addHanBuilding(L.cx - 26.0, nz - 54.0, 11.5, 6.2, -1.6, 4.8, 3, { haze: 0.30, windows: true, sIdx: 8 });
  addHanBuilding(L.cx - 6.0,  nz - 58.0, 11.0, 6.2, -1.6, 4.6, 3, { haze: 0.32, windows: true, tallTower: true, sIdx: 9 });
  addHanBuilding(L.cx + 15.0, nz - 55.0, 11.8, 6.4, -1.6, 5.0, 3, { haze: 0.30, windows: true, sIdx: 10 });
  addHanBuilding(L.cx + 38.0, nz - 58.0, 12.0, 6.4, -1.6, 4.8, 2, { haze: 0.34, windows: true, sIdx: 11 });
  addHanBuilding(L.cx - 48.0, nz - 58.0, 12.0, 6.4, -1.6, 4.8, 2, { haze: 0.34, windows: true, sIdx: 12 });

  // Row C (z = nz - 84 .. -98): distant snowy Xudu palace silhouette ridge
  addHanBuilding(L.cx - 38.0, nz - 86.0, 16.0, 7.5, -1.6, 5.5, 3, { haze: 0.48, windows: true, sIdx: 13 });
  addHanBuilding(L.cx - 10.0, nz - 92.0, 15.0, 7.5, -1.6, 6.2, 3, { haze: 0.50, windows: true, tallTower: true, sIdx: 14 });
  addHanBuilding(L.cx + 22.0, nz - 88.0, 16.5, 7.5, -1.6, 5.8, 3, { haze: 0.48, windows: true, sIdx: 15 });
  addHanBuilding(L.cx + 54.0, nz - 90.0, 15.5, 7.5, -1.6, 5.2, 2, { haze: 0.52, windows: false, sIdx: 16 });

  // ================================================================== 4. Far Xudu Outer City Wall & Low Snow-Dusted Winter Mountains
  addS(-175, -2.0, nz - 124, 175, 5.5, nz - 118, snowTone(0x28344c, 0.58), snowTone(0x526482, 0.5));
  for (const gx of [-62, -16, 28, 72]) {
    addS(L.cx + gx - 6.5, 5.5, nz - 125, L.cx + gx + 6.5, 11.8, nz - 117, snowTone(0x222e46, 0.60));
    addSnow(L.cx + gx - 7.5, 11.8, nz - 125.5, L.cx + gx + 7.5, 12.6, nz - 116.5, snowTone(0x7c96ba, 0.45));
  }
  // Low stepped snowy winter ridge on the far northern horizon
  const ridgeSteps: ReadonlyArray<readonly [number, number, number]> = [
    [-150, -85, 16], [-90, -35, 22], [-40, 20, 17], [15, 75, 24], [70, 150, 18],
  ];
  for (const [rx0, rx1, rh] of ridgeSteps) {
    addS(rx0, -2.0, nz - 165, rx1, rh, nz - 142, snowTone(0x1e2c48, 0.65), snowTone(0x546c92, 0.55));
    addSnow(rx0 + 4, rh, nz - 158, rx1 - 4, rh + 1.4, nz - 146, snowTone(0x6e88ae, 0.52));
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
