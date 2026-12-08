// 北一首领场 · 捉夫囚营（nr1_boss_yard / nr1_yard）黄土塬边峭壁、官道民夫铁索火把长队与隘口远景（纯体素横平竖直，仅 3 次绘制）：
//   - 囚营坐落于黄土塬塬边高崖之上（塬下沟壑落差 8.5m，北侧与东侧低木栅不挡视线）；
//   - 塬下官道自崖底蜿蜒直通天边双崖隘口，道上 36 名被冷灰铁索串连的民夫剪影举着 14 支零星橙金火把排成一线；
//   - 四周三层阶梯黄土塬丘与隘口峰峦封死 360° 地平线，压住黄昏金橙天际，零穿帮。
import * as THREE from 'three';
import { M, PLAY, hash } from '../../scenes/props';
import type { Ctx } from '../../scenes/stage';

export const YARD_VALLEY_Y = -8.5;
export const YARD_TOWER_POS: readonly [number, number] = [-8.6, -3.6];
export const YARD_PILE_POS: readonly [number, number] = [6.4, -10.6];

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

/** Build the Loess Plateau cliff drop, imperial road conscript chain-gang, and distant dusk mountain pass (3 merged meshes). */
export function buildNr1YardVista(c: Ctx) {
  // Carve outer earth plane so the camp sits genuinely perched on an 8.5m Loess Plateau edge!
  c.earthHole?.(-150, -170, 150, PLAY.z0 + 0.15);
  c.earthHole?.(PLAY.x1 + 0.15, PLAY.z0, 150, 115);
  c.earthHole?.(-150, PLAY.z0, PLAY.x0 - 0.15, 115);
  c.earthHole?.(-150, PLAY.z1 + 1.0, 150, 115);

  // Strip outer ground voxels north & east/west of the camp rim so the cliff edge reads razor-sharp
  const zCut = M(PLAY.z0) - 2;
  const xMin = M(PLAY.x0 - 15), xMax = M(PLAY.x1 + 15);
  const zMin = M(PLAY.z0 - 15);
  for (let X = xMin; X <= xMax; X++) {
    for (let Z = zMin; Z <= zCut; Z++) {
      if (c.w.has(X, -1, Z)) c.w.set(X, -1, Z, null);
    }
  }
  for (let Z = zCut; Z <= M(PLAY.z1 + 12); Z++) {
    for (let X = M(PLAY.x1) + 2; X <= xMax; X++) if (c.w.has(X, -1, Z)) c.w.set(X, -1, Z, null);
    for (let X = xMin; X <= M(PLAY.x0) - 3; X++) if (c.w.has(X, -1, Z)) c.w.set(X, -1, Z, null);
  }

  const solid: BoxSpec[] = [];
  const glow: BoxSpec[] = [];
  const farRim: BoxSpec[] = [];

  const add = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    solid.push({ x0, y0, z0, x1, y1, z1, col, topCol });
  };
  const addGlow = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    glow.push({ x0, y0, z0, x1, y1, z1, col });
  };
  const addFar = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    farRim.push({ x0, y0, z0, x1, y1, z1, col, topCol });
  };

  const vy = YARD_VALLEY_Y;
  const x0 = PLAY.x0, x1 = PLAY.x1, z0 = PLAY.z0, z1 = PLAY.z1;

  // Muted cool-ochre / dusty ash-brown Loess Plateau palette (distinct from warm bright Yellow Turban!)
  const LOESS = {
    deep:  0x3c342b,
    dark:  0x4f4538,
    mid:   0x645746,
    warm:  0x786751,
    ledge: 0x8d795f,
    road:  0x574c3e,
    roadL: 0x6c5e4c,
    scrub: 0x4b4c38,
    woodD: 0x4a3928,
    wood:  0x6b5238,
    iron:  0x68727c,
    cloth: 0x2c2826,
    clothL:0x423a34,
    skin:  0x8a7258,
  };

  // ================================================================ 1. Loess Plateau Camp Bluff Foundation (塬边断崖)
  add(x0 - 0.5, vy - 0.8, z0 - 0.5, x1 + 0.5, -0.06, z1 + 0.8, LOESS.dark, LOESS.mid);
  // Stepped eroded loess ledges & vertical erosion ribs along North and East cliff faces
  for (let bx = x0 + 1.2; bx <= x1 - 1.2; bx += 4.6) {
    const off = (Math.round(bx) & 1) ? 0.8 : 0.2;
    add(bx - 1.4, vy, z0 - 2.4 - off, bx + 1.4, -2.4, z0 - 0.4, LOESS.mid, LOESS.warm);
    add(bx - 2.1, vy, z0 - 4.2 - off, bx + 2.1, vy + 3.6, z0 - 2.2, LOESS.dark, LOESS.mid);
  }
  for (let bz = z0 + 1.5; bz <= z1 - 1.5; bz += 5.0) {
    add(x1 + 0.4, vy, bz - 1.6, x1 + 2.8, -2.2, bz + 1.6, LOESS.mid, LOESS.warm);
    add(x1 + 2.4, vy, bz - 2.2, x1 + 4.8, vy + 3.4, bz + 2.2, LOESS.dark, LOESS.mid);
    add(x0 - 2.6, vy, bz - 1.6, x0 - 0.4, -2.0, bz + 1.6, LOESS.dark, LOESS.mid);
  }
  // Sloped earthen escape path descending north from the breached fence edge down to the valley road!
  add(-6.8, vy, z0 - 8.5, -2.2, vy + 2.8, z0 - 2.6, LOESS.road, LOESS.roadL);
  add(-6.2, vy + 2.8, z0 - 5.2, -2.6, -1.8, z0 - 0.4, LOESS.mid, LOESS.warm);

  // ================================================================ 2. Sunken Loess Gully Floor & Stepped Terraced Ravines (黄土沟壑)
  add(-180, vy - 1.5, -185, 180, vy, 130, LOESS.deep, LOESS.dark);

  // Flanking terraced loess mesas & eroded gullies along West and East sides of the imperial road canyon
  const mesas: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-82, -32, -52, -16, 4.8],
    [-68, -26, -86, -48, 7.6],
    [-46, -18, -32, -21, 2.4],
    [ 26,  72, -38, -14, 4.2],
    [ 32,  86, -74, -34, 7.2],
    [ 22,  52, -18,  14, 3.6],
    [-70, -28, -18,  18, 4.4],
  ];
  for (const [mx0, mx1, mz0, mz1, mh] of mesas) {
    add(mx0, vy, mz0, mx1, vy + mh * 0.55, mz1, LOESS.dark, LOESS.mid);
    add(mx0 + 3.2, vy + mh * 0.55, mz0 + 2.8, mx1 - 3.2, vy + mh, mz1 - 2.8, LOESS.mid, LOESS.ledge);
    // Horizontal wind-carved strata band catching dusk sun
    add(mx0 + 1.2, vy + mh * 0.42, mz1 - 0.4, mx1 - 1.2, vy + mh * 0.50, mz1 + 0.6, LOESS.warm, LOESS.ledge);
  }

  // ================================================================ 3. Imperial Road Stretching from Near Cliff to Distant Pass (塬下官道)
  // Waypoints from near west-north cliff (-20, -21) sweeping right across the valley center to the distant pass (+10, -82)
  const roadPts: ReadonlyArray<readonly [number, number]> = [
    [-26, -19], [-18, -21], [-10, -23], [-3, -26], [3, -30],
    [8, -36], [11, -43], [10, -51], [7, -59], [4, -67], [3, -76], [4, -86],
  ];
  for (let i = 0; i < roadPts.length - 1; i++) {
    const [ax, az] = roadPts[i], [bx, bz] = roadPts[i + 1];
    const steps = 4;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const rx = ax + (bx - ax) * t;
      const rz = az + (bz - az) * t;
      // Road bed + raised dusty berms + subtle wheel ruts
      add(rx - 3.6, vy, rz - 2.2, rx + 3.6, vy + 0.35, rz + 2.2, LOESS.road, LOESS.roadL);
      add(rx - 4.4, vy, rz - 2.2, rx - 3.4, vy + 0.65, rz + 2.2, LOESS.mid, LOESS.warm);
      add(rx + 3.4, vy, rz - 2.2, rx + 4.4, vy + 0.65, rz + 2.2, LOESS.mid, LOESS.warm);
    }
  }

  // ================================================================ 4. Conscript Chain-Gang Carrying Scattered Torches (铁索串民夫长队 + 零星火把)
  // 36 distinct voxel conscript silhouettes linked by cool-grey horizontal iron chains from z = -20 all the way to the pass at z = -78!
  const sampleRoad = (u: number): [number, number] => {
    const f = u * (roadPts.length - 1);
    const i = Math.min(roadPts.length - 2, Math.floor(f));
    const t = f - i;
    return [
      roadPts[i][0] + (roadPts[i + 1][0] - roadPts[i][0]) * t,
      roadPts[i][1] + (roadPts[i + 1][1] - roadPts[i][1]) * t,
    ];
  };

  const count = 36;
  let prevX = 0, prevZ = 0;
  for (let i = 0; i < count; i++) {
    const u = 0.04 + (i / (count - 1)) * 0.88;
    const [rx, rz] = sampleRoad(u);
    const laneOff = ((i % 3) - 1) * 0.55;
    const fx = rx + laneOff;
    const fz = rz;
    const sc = 1.0 + (u > 0.45 ? 0.25 : 0); // slightly bolder silhouettes further down the valley so they read clearly at distance!

    // Voxel conscript silhouette: dark tunic torso, legs, hunched head/conical straw hat catching warm dusk light
    add(fx - 0.32 * sc, vy + 0.35, fz - 0.24 * sc, fx + 0.32 * sc, vy + 1.45 * sc, fz + 0.24 * sc, LOESS.cloth, LOESS.clothL);
    add(fx - 0.26 * sc, vy + 1.45 * sc, fz - 0.22 * sc, fx + 0.26 * sc, vy + 1.92 * sc, fz + 0.22 * sc, LOESS.skin, LOESS.ledge);
    if (i % 2 === 0) {
      // Conical woven coolie hat / headcloth silhouette
      add(fx - 0.48 * sc, vy + 1.88 * sc, fz - 0.44 * sc, fx + 0.48 * sc, vy + 2.08 * sc, fz + 0.44 * sc, LOESS.warm, LOESS.ledge);
    }

    // Horizontal cool-grey iron chain linking each conscript to the previous one in the file!
    if (i > 0) {
      const mx0 = Math.min(prevX, fx), mx1 = Math.max(prevX, fx);
      const mz0 = Math.min(prevZ, fz), mz1 = Math.max(prevZ, fz);
      const midX = (prevX + fx) * 0.5, midZ = (prevZ + fz) * 0.5;
      add(mx0 - 0.08, vy + 1.05, midZ - 0.08, mx1 + 0.08, vy + 1.22, midZ + 0.08, LOESS.iron, 0x8a96a2);
      add(midX - 0.08, vy + 1.05, mz0 - 0.08, midX + 0.08, vy + 1.22, mz1 + 0.08, LOESS.iron, 0x8a96a2);
    }

    // Scattered warm orange-gold torches (every ~2.5th figure -> ~14 bright dusk torch flames tracing the whole chain-gang to the pass!)
    if (i === 1 || i === 3 || i === 6 || i === 8 || i === 11 || i === 14 || i === 17 || i === 20 || i === 23 || i === 26 || i === 29 || i === 32 || i === 34) {
      const tx = fx + 0.42 * sc;
      add(tx - 0.10, vy + 1.2, fz - 0.10, tx + 0.10, vy + 2.55 * sc, fz + 0.10, LOESS.wood);
      addGlow(tx - 0.34 * sc, vy + 2.45 * sc, fz - 0.34 * sc, tx + 0.34 * sc, vy + 3.15 * sc, fz + 0.34 * sc, 0xff8820);
      addGlow(tx - 0.18 * sc, vy + 2.75 * sc, fz - 0.18 * sc, tx + 0.18 * sc, vy + 3.35 * sc, fz + 0.18 * sc, 0xffe274);
    }
    prevX = fx; prevZ = fz;
  }

  // Two escort timber supply carts along the imperial road for scale & atmosphere
  for (const [cx, cz] of [[-12, -24.5], [10.5, -45]] as const) {
    add(cx - 1.4, vy + 0.7, cz - 0.9, cx + 1.4, vy + 1.8, cz + 0.9, LOESS.woodD, LOESS.wood);
    add(cx - 1.5, vy + 0.35, cz + 0.85, cx - 0.7, vy + 1.25, cz + 1.05, LOESS.woodD);
    add(cx + 0.7, vy + 0.35, cz + 0.85, cx + 1.5, vy + 1.25, cz + 1.05, LOESS.woodD);
  }

  // ================================================================ 5. Distant Mountain Pass & Gatehouse Silhouette (天边隘口)
  // Twin flanking canyon cliffs framing the imperial road at z = -78 .. -98m!
  add(-54, vy, -98, -7, vy + 16.5, -76, LOESS.dark, LOESS.mid);
  add(-46, vy + 16.5, -96, -12, vy + 24.5, -80, LOESS.mid, LOESS.warm);
  add( 15, vy, -98, 64, vy + 15.5, -76, LOESS.dark, LOESS.mid);
  add( 20, vy + 15.5, -96, 56, vy + 23.0, -80, LOESS.mid, LOESS.warm);

  // Frontier pass timber/earth gate-arch spanning across the narrow pass gap (x = -7..+15, z = -84..-79)
  add(-9, vy, -85, -4, vy + 10.5, -79, LOESS.deep, LOESS.dark);
  add(12, vy, -85, 17, vy + 10.5, -79, LOESS.deep, LOESS.dark);
  add(-10, vy + 9.2, -85, 18, vy + 12.2, -79, LOESS.woodD, LOESS.wood);
  // Pass watchtower beacon silhouette + glowing orange signal brazier on the pass crest!
  add(17, vy + 15.5, -86, 23, vy + 24.0, -80, LOESS.woodD, LOESS.wood);
  add(16, vy + 23.5, -87, 24, vy + 25.0, -79, LOESS.deep, LOESS.warm);
  addGlow(18.8, vy + 24.8, -84.2, 21.2, vy + 26.8, -81.8, 0xff9228);
  addGlow(19.3, vy + 26.2, -83.7, 20.7, vy + 27.6, -82.3, 0xffe478);

  // ================================================================ 6. 360° Stepped Distant Loess Plateau Ridges (fog: false)
  // Warm twilight silhouettes sealing the horizon cleanly against the golden-orange dusk sky!
  const peakCount = 24;
  for (let i = 0; i < peakCount; i++) {
    const az = (i / peakCount) * Math.PI * 2;
    const rad = 122 + hash(i, 11, 29) * 32;
    const cx = Math.sin(az) * rad;
    const cz = -Math.cos(az) * rad;
    // Keep the northern pass notch (az near 0) slightly lower so the glowing golden dusk sky pours through the pass!
    const nearPass = Math.abs(Math.sin(az)) < 0.16 && cz < -80;
    const hw = 22 + hash(i, 17, 31) * 16;
    const hd = 16 + hash(i, 23, 37) * 12;
    const h1 = nearPass ? 8 + hash(i, 41, 43) * 5 : 14 + hash(i, 41, 43) * 15;
    const h2 = h1 + (nearPass ? 3 : 7 + hash(i, 53, 59) * 10);
    addFar(cx - hw, vy - 2, cz - hd, cx + hw, vy + h1, cz + hd, 0x453732, 0x5d473a);
    addFar(cx - hw * 0.62, vy + h1, cz - hd * 0.62, cx + hw * 0.62, vy + h2, cz + hd * 0.62, 0x523f36, 0x6f513e);
  }

  // Merge into 3 lightweight draw calls!
  const solidGeo = buildBoxBatch(solid, true);
  const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true, fog: true });
  const solidMesh = new THREE.Mesh(solidGeo, solidMat);
  solidMesh.name = 'nr1YardVistaLoess';
  solidMesh.receiveShadow = true;
  solidMesh.castShadow = false;
  solidMesh.userData.noBatch = true;
  c.add(solidMesh);

  const glowGeo = buildBoxBatch(glow, false);
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, toneMapped: true });
  const glowMesh = new THREE.Mesh(glowGeo, glowMat);
  glowMesh.name = 'nr1YardVistaTorches';
  glowMesh.castShadow = false;
  glowMesh.receiveShadow = false;
  glowMesh.userData.noBatch = true;
  c.add(glowMesh);

  const farGeo = buildBoxBatch(farRim, true);
  const farMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const farMesh = new THREE.Mesh(farGeo, farMat);
  farMesh.name = 'nr1YardVistaPeaks';
  farMesh.castShadow = false;
  farMesh.receiveShadow = false;
  farMesh.userData.noBatch = true;
  c.add(farMesh);

  // Sturdy wooden torch posts on NW/NE camp corners (baked in c.w, zero extra draw calls!)
  const nwX = M(x0) + 14, neX = M(x1) - 14, nZ = M(z0) + 12;
  for (const bx of [nwX, neX]) {
    c.w.box(bx - 2, 0, nZ - 2, bx + 2, 24, nZ + 2, 0x5c4630);
    c.w.box(bx - 3, 25, nZ - 3, bx + 3, 27, nZ + 3, 0x3e444c);
    c.w.box(bx - 2, 28, nZ - 2, bx + 2, 30, nZ + 2, 0xff9228, 1);
  }
}
