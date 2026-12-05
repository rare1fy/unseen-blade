// 北二首领场 · 百草丹炉台（nr2_boss_kiln / nr2_kiln）高台悬崖与深谷药坞远景（纯体素横平竖直，仅 3 次绘制）：
//   - 高台立于药谷峭壁之上（台底悬崖下切至 y = -10.0m，北/西/东三面敞开），俯视战斗镜头上沿直接望见台外落差与谷底火点；
//   - 一阶段受场景原生浓雾（fogD = 0.026）笼罩，仅近崖与雾中几点幽绿窑火隐约可见；
//   - 二阶段大丹炉炸开气浪推散毒雾（fogD -> 0.0058），整条药谷一览无余：
//       1) 谷底成片小药窑与幽绿/暖金窑火点 + 蜿蜒碧绿毒溪；
//       2) 坡上一层层竹木晒药架与晾晒药捆；
//       3) 对面峭壁上的原木栈道、悬臂吊架与垂吊药篓；
//       4) 四周三层阶梯体素群山封死 360° 地平线，清朗夜空无穿帮。
import * as THREE from 'three';
import { CELL } from '../../bestiary/kit';
import { M, PLAY, hash } from '../../scenes/props';
import type { Ctx } from '../../scenes/stage';

export const KILN_VALLEY_Y = -7.0;
export const KILN_FURNACE_POS: readonly [number, number] = [0.49, -5.0];

interface BoxSpec {
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  col: number;
  topCol?: number;
}

const tmpC = new THREE.Color();

function buildBoxBatch(boxes: BoxSpec[], shade = true): THREE.BufferGeometry {
  const fc = boxes.length * 6;
  const vc = fc * 4;
  const pos = new Float32Array(vc * 3);
  const nrm = new Float32Array(vc * 3);
  const col = new Float32Array(vc * 3);
  const idx = vc > 65535 ? new Uint32Array(fc * 6) : new Uint16Array(fc * 6);
  let vi = 0, ii = 0;

  const face = (
    p0: [number, number, number], p1: [number, number, number],
    p2: [number, number, number], p3: [number, number, number],
    nx: number, ny: number, nz: number, hex: number, mul: number,
  ) => {
    tmpC.setHex(hex);
    const r = Math.min(1, tmpC.r * mul);
    const g = Math.min(1, tmpC.g * mul);
    const b = Math.min(1, tmpC.b * mul);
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
    const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1);
    const y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
    const z0 = Math.min(b.z0, b.z1), z1 = Math.max(b.z0, b.z1);
    const top = b.topCol ?? b.col;
    face([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 1, 0, top, shade ? 1.15 : 1);
    face([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, -1, 0, b.col, shade ? 0.55 : 1);
    face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, b.col, shade ? 1.0 : 1);
    face([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1, b.col, shade ? 0.72 : 1);
    face([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0, b.col, shade ? 0.88 : 1);
    face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0, b.col, shade ? 0.80 : 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

/** Build the lowered Medicine Valley (药谷) vista around the elevated nr2_boss_kiln platform (3 merged meshes total). */
export function buildNr2KilnVista(c: Ctx) {
  // Carve outer flat earth plane so the 10m cliff drop around the north/west/east arena is truly deep!
  c.earthHole?.(-140, -160, 140, PLAY.z0 + 0.15);
  c.earthHole?.(-140, PLAY.z0, PLAY.x0 - 0.15, 110);
  c.earthHole?.(PLAY.x1 + 0.15, PLAY.z0, 140, 110);
  c.earthHole?.(-140, PLAY.z1 + 1.0, 140, 110);

  // Strip any outer ground voxels north of PLAY.z0 so the vertical cliff face drops straight off the north rim
  const zCut = M(PLAY.z0) - 2;
  const xMin = M(PLAY.x0 - 15), xMax = M(PLAY.x1 + 15);
  const zMin = M(PLAY.z0 - 15);
  for (let X = xMin; X <= xMax; X++) {
    for (let Z = zMin; Z <= zCut; Z++) {
      if (c.w.has(X, -1, Z)) c.w.set(X, -1, Z, null);
    }
  }
  for (let Z = zCut; Z <= M(PLAY.z1 + 12); Z++) {
    for (let X = xMin; X <= M(PLAY.x0) - 3; X++) if (c.w.has(X, -1, Z)) c.w.set(X, -1, Z, null);
    for (let X = M(PLAY.x1) + 3; X <= xMax; X++) if (c.w.has(X, -1, Z)) c.w.set(X, -1, Z, null);
  }

  const solid: BoxSpec[] = [];
  const glow: BoxSpec[] = [];
  const farRim: BoxSpec[] = []; // fog: false distant peaks so silhouette stays crisp!

  const add = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    solid.push({ x0, y0, z0, x1, y1, z1, col, topCol });
  };
  const addGlow = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    glow.push({ x0, y0, z0, x1, y1, z1, col });
  };
  const addFar = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    farRim.push({ x0, y0, z0, x1, y1, z1, col, topCol });
  };

  const vy = KILN_VALLEY_Y;
  const x0 = PLAY.x0, x1 = PLAY.x1, z0 = PLAY.z0, z1 = PLAY.z1;

  // ================================================================ 1. Elevated Dais Cliff Apron (y = -7.8 .. -0.08m)
  // Massive stepped dark bluestone foundation descending into the Medicine Valley — keep central basin open down to y = -1.15m so Phase-2 emerald poison pool shines unobstructed!
  add(x0 - 0.6, vy - 0.8, z0 - 0.6, x1 + 0.6, -1.15, z1 + 0.8, 0x1e2630, 0x242e38);
  // Outer perimeter foundation skirts hugging the 4 cliff rims (y = -1.15 .. -0.08m, well clear of central collapsible basin)
  add(x0 - 0.6, -1.15, z0 - 0.6, x1 + 0.6, -0.08, z0 + 1.4, 0x1e2630, 0x2a3440);
  add(x0 - 0.6, -1.15, z1 - 1.4, x1 + 0.6, -0.08, z1 + 0.8, 0x1e2630, 0x2a3440);
  add(x0 - 0.6, -1.15, z0 + 1.4, x0 + 1.4, -0.08, z1 - 1.4, 0x1e2630, 0x2a3440);
  add(x1 - 1.4, -1.15, z0 + 1.4, x1 + 0.6, -0.08, z1 - 1.4, 0x1e2630, 0x2a3440);
  // Heavy masonry buttresses along north cliff face so the 10m drop reads with architectural weight
  for (let bx = x0 + 2.0; bx <= x1 - 2.0; bx += 5.4) {
    add(bx - 0.85, vy, z0 - 1.9, bx + 0.85, -0.18, z0 - 0.4, 0x26313d, 0x354352);
    add(bx - 1.15, vy, z0 - 2.8, bx + 1.15, vy + 4.4, z0 - 1.6, 0x1a222b, 0x2a3642);
  }
  // Stepped rock ledges hugging the west/east cliff flanks
  for (let bz = z0 + 1.5; bz <= z1 - 2.0; bz += 6.2) {
    add(x0 - 2.4, vy, bz - 1.1, x0 - 0.4, -0.35, bz + 1.1, 0x222c36, 0x2f3b48);
    add(x1 + 0.4, vy, bz - 1.1, x1 + 2.4, -0.35, bz + 1.1, 0x222c36, 0x2f3b48);
  }
  // Low stone steps / bridge stub descending north from the north exit (readable path into the valley!)
  add(-2.4, vy, z0 - 6.8, 3.4, -4.8, z0 - 0.4, 0x242e38, 0x34424f);
  add(-1.8, -4.8, z0 - 4.2, 2.8, -1.6, z0 - 0.4, 0x2a3642, 0x3a4958);

  // ================================================================ 2. Deep Medicine Valley Floor & Winding Emerald Stream
  // Wide 360° sunken valley bed at y = -7.0m (seals the entire world floor cleanly!)
  add(-175, vy - 1.2, -175, 175, vy, 125, 0x18232d, 0x202e3b);

  // Winding orthogonal emerald poison creek snaking across the valley floor right below the north cliff (visible even from combat cam!)
  const creekSegs: ReadonlyArray<readonly [number, number, number, number]> = [
    [-64, -22, -30, -18],
    [-34, -26, -26, -18],
    [-30, -28, 6, -22],
    [2, -34, 10, -22],
    [6, -36, 42, -30],
    [38, -36, 46, -22],
    [42, -26, 76, -20],
  ];
  for (const [cx0, cz0, cx1, cz1] of creekSegs) {
    add(cx0 - 0.9, vy, cz0 - 0.9, cx1 + 0.9, vy + 0.55, cz1 + 0.9, 0x283a38, 0x364d4a);
    addGlow(cx0, vy + 0.45, cz0, cx1, vy + 0.65, cz1, 0x18c456);
  }

  // ================================================================ 3. Valley-Floor Clustered Small Herb Kilns (谷底成片小药窑火点)
  const buildMiniKiln = (kx: number, kz: number, ky: number, scale: number, jadeFire: boolean) => {
    const r = 1.95 * scale;
    const h = 3.0 * scale;
    // Stepped round-ish orthogonal stone kiln dome + short chimney (brighter moonlit slate so kiln bodies read clearly!)
    add(kx - r, ky, kz - r, kx + r, ky + h * 0.55, kz + r, 0x31404e, 0x465a6e);
    add(kx - r * 0.72, ky + h * 0.55, kz - r * 0.72, kx + r * 0.72, ky + h, kz + r * 0.72, 0x3b4d5e, 0x526a80);
    // Chimney stack
    const cr = Math.max(0.55, r * 0.34);
    add(kx - cr, ky + h, kz - cr, kx + cr, ky + h + 1.65 * scale, kz + cr, 0x2a3642, 0x405264);
    // Glowing kiln furnace door (south-facing toward camera!) + bright glowing chimney fire point
    const fireCol = jadeFire ? 0x26f074 : 0xff9e32;
    const fireCore = jadeFire ? 0x7effb2 : 0xffdc68;
    addGlow(kx - r * 0.44, ky + 0.35, kz + r - 0.1, kx + r * 0.44, ky + h * 0.50, kz + r + 0.2, fireCol);
    addGlow(kx - cr * 0.85, ky + h + 1.62 * scale, kz - cr * 0.85, kx + cr * 0.85, ky + h + 2.15 * scale, kz + cr * 0.85, fireCore);
  };

  // Near-valley kilns (dense cluster of emerald & amber herb-kiln fire points across the valley floor!)
  const kilnSpots: ReadonlyArray<readonly [number, number, number, boolean]> = [
    [-14, -22, 1.05, true],
    [-6,  -20, 0.98, false],
    [3,   -22, 1.02, true],
    [10,  -21, 1.08, true],
    [18,  -23, 0.96, false],
    [-24, -27, 1.10, false],
    [-16, -26, 0.94, true],
    [-11, -30, 1.00, true],
    [-2,  -27, 0.96, false],
    [1,   -31, 1.15, true],
    [8,   -28, 1.02, false],
    [14,  -29, 0.98, true],
    [22,  -30, 1.04, true],
    [26,  -28, 1.05, false],
    [-34, -34, 1.00, true],
    [-26, -35, 0.98, false],
    [-19, -37, 1.12, true],
    [-9,  -37, 1.00, true],
    [-4,  -39, 1.04, false],
    [5,   -37, 1.06, true],
    [11,  -38, 1.10, false],
    [19,  -38, 1.02, true],
    [25,  -37, 0.95, true],
    [33,  -35, 1.00, false],
    [38,  -32, 1.02, true],
    [-28, -14, 0.96, true],
    [30,  -15, 0.98, true],
    [-30, -3,  0.90, false],
  ];
  for (const [kx, kz, ks, jade] of kilnSpots) {
    buildMiniKiln(kx, kz, vy, ks, jade);
  }

  // ================================================================ 4. Terraced Herb-Drying Racks (一层层的晒药架)
  // Step up the western, northern-mid, and eastern valley terraces in crisp layered rows!
  const buildDryingRackRow = (rx: number, ry: number, rz: number, len: number, alongZ = false) => {
    const wood = 0x786348;
    const woodL = 0x9c8260;
    const herbA = 0x2e6e46;
    const herbB = 0x428852;
    const tray = 0xa69068;
    if (!alongZ) {
      // Terrace retaining wall beneath rack row
      add(rx - len * 0.5 - 1.0, vy, rz - 1.8, rx + len * 0.5 + 1.0, ry, rz + 1.8, 0x1e2830, 0x2c3a44);
      // Bamboo/wood drying frames + angled-look stepped drying trays
      for (let x = rx - len * 0.5; x <= rx + len * 0.5; x += 2.6) {
        add(x - 0.16, ry, rz - 0.9, x + 0.16, ry + 2.3, rz - 0.6, wood);
        add(x - 0.16, ry, rz + 0.6, x + 0.16, ry + 1.8, rz + 0.9, wood);
      }
      add(rx - len * 0.5 - 0.2, ry + 2.1, rz - 0.95, rx + len * 0.5 + 0.2, ry + 2.35, rz - 0.55, woodL);
      add(rx - len * 0.5 - 0.2, ry + 1.55, rz + 0.55, rx + len * 0.5 + 0.2, ry + 1.8, rz + 0.95, woodL);
      // Stepped herb drying mats & hanging bundles (horizontal/vertical blocks!)
      for (let x = rx - len * 0.5 + 0.4; x <= rx + len * 0.5 - 1.4; x += 2.4) {
        const alt = ((Math.round(x) & 1) === 0);
        add(x, ry + 1.75, rz - 0.7, x + 1.9, ry + 2.12, rz + 0.7, tray, alt ? herbA : herbB);
        add(x + 0.3, ry + 0.85, rz - 0.3, x + 1.5, ry + 1.65, rz + 0.3, alt ? herbB : herbA);
      }
    } else {
      add(rx - 1.8, vy, rz - len * 0.5 - 1.0, rx + 1.8, ry, rz + len * 0.5 + 1.0, 0x1e2830, 0x2c3a44);
      for (let z = rz - len * 0.5; z <= rz + len * 0.5; z += 2.6) {
        add(rx - 0.8, ry, z - 0.16, rx - 0.5, ry + 2.2, z + 0.16, wood);
        add(rx + 0.5, ry, z - 0.16, rx + 0.8, ry + 1.8, z + 0.16, wood);
      }
      add(rx - 0.9, ry + 1.9, rz - len * 0.5, rx + 0.9, ry + 2.15, rz + len * 0.5, woodL);
      for (let z = rz - len * 0.5 + 0.4; z <= rz + len * 0.5 - 1.4; z += 2.4) {
        add(rx - 0.65, ry + 1.65, z, rx + 0.65, ry + 2.02, z + 1.8, tray, herbB);
      }
    }
  };

  // Three descending/ascending tiers of herb-drying racks on west, east, and north-mid slopes!
  buildDryingRackRow(-24, vy + 1.4, -19, 10);
  buildDryingRackRow(-30, vy + 3.4, -24, 12);
  buildDryingRackRow(-36, vy + 5.6, -30, 14);

  buildDryingRackRow(25, vy + 1.4, -20, 10);
  buildDryingRackRow(31, vy + 3.4, -26, 12);
  buildDryingRackRow(37, vy + 5.6, -32, 14);

  // Mid-valley tiered drying terraces clearly visible in shift & vista shots!
  buildDryingRackRow(-12, vy + 1.8, -28, 12);
  buildDryingRackRow(13,  vy + 1.8, -28, 12);
  buildDryingRackRow(-15, vy + 4.0, -35, 13);
  buildDryingRackRow(16,  vy + 4.0, -35, 13);

  // West & East flank stepped drying shelves visible near the sides of the arena
  buildDryingRackRow(x0 - 8.5, vy + 2.4, -3, 12, true);
  buildDryingRackRow(x1 + 8.5, vy + 2.4, -3, 12, true);

  // ================================================================ 5. Opposite Cliff with Trestle Walkways & Hanging Herb Baskets (对面崖上的栈道和吊着的药篓)
  // Stepped northern valley cliff wall across the gorge at z = -47 .. -68m — capped at y = +4.5..+7.5m so starry night sky & distant mountain peaks shine above the cliff silhouette!
  const cliffBlocks: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-72, -34, -49, -68, 5.5],
    [-36,  -8, -46, -66, 7.2],
    [-10,  22, -48, -68, 8.6],
    [ 20,  48, -46, -66, 6.8],
    [ 46,  78, -50, -70, 5.2],
  ];
  for (const [cx0, cx1, cz0, cz1, topY] of cliffBlocks) {
    add(cx0, vy, cz1, cx1, topY - 2.6, cz0, 0x28384a, 0x3a4f66);
    add(cx0 + 2.5, topY - 2.6, cz1 - 2.0, cx1 - 2.5, topY, cz0 - 2.5, 0x33465c, 0x456054);
    // Horizontal strata rock ledges catching moonlight along the cliff face!
    add(cx0 + 1.0, vy + 3.8, cz0 - 0.5, cx1 - 1.0, vy + 4.9, cz0 + 0.8, 0x384d64, 0x4c6680);
    add(cx0 + 2.0, topY - 4.8, cz0 - 0.5, cx1 - 2.0, topY - 3.7, cz0 + 0.6, 0x384d64, 0x4c6680);
  }

  // Cliffside Timber Trestle Walkway (悬崖栈道) bolted across the opposite cliff face at y = -0.8m & y = +2.2m!
  const plankCol = 0x765c3f;
  const plankTop = 0x947654;
  const beamCol  = 0x4a3826;
  const ropeCol  = 0x968262;
  const basketCol = 0x8a6f46;
  const basketRim = 0xac8e5c;
  const herbTop  = 0x2ca454;

  const buildTrestleSpan = (tx0: number, tx1: number, ty: number, tz: number) => {
    // Timber deck planks + inner guardrail
    add(tx0, ty, tz, tx1, ty + 0.45, tz + 2.2, plankCol, plankTop);
    add(tx0, ty + 1.25, tz + 1.95, tx1, ty + 1.50, tz + 2.2, plankTop);
    // Vertical cliff support struts & fence posts every 4.2m
    for (let x = tx0 + 1.2; x <= tx1 - 1.2; x += 4.2) {
      add(x - 0.25, ty - 4.6, tz + 0.1, x + 0.25, ty, tz + 1.9, beamCol);
      add(x - 0.18, ty + 0.45, tz + 1.9, x + 0.18, ty + 1.65, tz + 2.2, beamCol);
    }
  };

  buildTrestleSpan(-46, -6, -0.6, -46.2);
  buildTrestleSpan(-10, 24,  2.2, -48.2);
  buildTrestleSpan(20,  50, -0.4, -46.2);

  // Cantilever Crane Beams + Hanging Herb Baskets (吊着的药篓) + Cliffside Jade Lanterns!
  const basketSpots: ReadonlyArray<readonly [number, number, number, number]> = [
    [-34, 1.0, -44.2, 4.4],
    [-20, 1.0, -44.2, 3.8],
    [ -2, 3.8, -46.2, 5.0],
    [ 12, 3.8, -46.2, 4.2],
    [ 28, 1.2, -44.2, 4.0],
    [ 40, 1.2, -44.2, 4.6],
  ];
  for (const [bx, by, bz, dropLen] of basketSpots) {
    // Horizontal timber crane arm projecting south out from cliff trestle
    add(bx - 0.25, by, bz - 2.4, bx + 0.25, by + 0.42, bz + 0.6, plankTop);
    add(bx - 0.25, by - 1.4, bz - 2.4, bx + 0.25, by + 1.1, bz - 1.9, beamCol);
    // Vertical rope line
    add(bx - 0.10, by - dropLen, bz + 0.25, bx + 0.10, by, bz + 0.45, ropeCol);
    // Woven herb basket hanging from rope (generous readable voxel size!)
    const bBot = by - dropLen - 1.5;
    add(bx - 0.95, bBot, bz - 0.55, bx + 0.95, bBot + 1.45, bz + 1.25, basketCol, basketRim);
    add(bx - 0.72, bBot + 1.45, bz - 0.32, bx + 0.72, bBot + 1.75, bz + 1.02, herbTop);
    // Small jade cliff lantern beside each crane post so the opposite trestle sparkles across the night valley!
    addGlow(bx + 0.6, by - 0.65, bz - 1.5, bx + 1.2, by + 0.15, bz - 0.9, 0x34f07c);
  }

  // ================================================================ 6. 360° Stepped Distant Mountain Silhouette Ring (fog: false)
  // Seals the entire horizon behind the valley & behind west/east/south so low cameras NEVER see void!
  const peakCount = 26;
  for (let i = 0; i < peakCount; i++) {
    const az = (i / peakCount) * Math.PI * 2;
    const rad = 112 + hash(i, 7, 19) * 34;
    const cx = Math.sin(az) * rad;
    const cz = -Math.cos(az) * rad;
    const hw = 18 + hash(i, 13, 23) * 16;
    const hd = 16 + hash(i, 29, 31) * 14;
    const h1 = 18 + hash(i, 41, 43) * 20;
    const h2 = h1 + 8 + hash(i, 53, 59) * 12;
    addFar(cx - hw, vy - 2, cz - hd, cx + hw, vy + h1, cz + hd, 0x101a24, 0x182634);
    addFar(cx - hw * 0.58, vy + h1, cz - hd * 0.58, cx + hw * 0.58, vy + h2, cz + hd * 0.58, 0x13202c, 0x1d303f);
  }

  // Merge into 3 lightweight draw calls!
  const solidGeo = buildBoxBatch(solid, true);
  const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true, fog: true });
  const solidMesh = new THREE.Mesh(solidGeo, solidMat);
  solidMesh.name = 'nr2KilnVistaValley';
  solidMesh.receiveShadow = true;
  solidMesh.castShadow = false;
  solidMesh.userData.noBatch = true;
  c.add(solidMesh);

  const glowGeo = buildBoxBatch(glow, false);
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, toneMapped: true });
  const glowMesh = new THREE.Mesh(glowGeo, glowMat);
  glowMesh.name = 'nr2KilnVistaGlow';
  glowMesh.castShadow = false;
  glowMesh.receiveShadow = false;
  glowMesh.userData.noBatch = true;
  c.add(glowMesh);

  const farGeo = buildBoxBatch(farRim, true);
  const farMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const farMesh = new THREE.Mesh(farGeo, farMat);
  farMesh.name = 'nr2KilnVistaPeaks';
  farMesh.castShadow = false;
  farMesh.receiveShadow = false;
  farMesh.userData.noBatch = true;
  c.add(farMesh);

  // Corner brazier accents on NW/NE terrace corners (pure voxels in c.w, zero extra draw calls!)
  const nwX = M(x0) + 12, neX = M(x1) - 12, nZ = M(z0) + 10;
  for (const bx of [nwX, neX]) {
    c.w.box(bx - 4, 0, nZ - 4, bx + 4, 6, nZ + 4, 0x263038);
    c.w.box(bx - 3, 7, nZ - 3, bx + 3, 12, nZ + 3, 0x3a4a44);
    c.w.box(bx - 4, 13, nZ - 4, bx + 4, 14, nZ + 4, 0x7a8c78);
    c.w.box(bx - 2, 15, nZ - 2, bx + 2, 17, nZ + 2, 0x24dc68, 1);
  }
}
