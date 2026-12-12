// 北道临街建筑。檐、挑梁、炉口全在原有 # 地块内，局部正面为 +Z。
// 以空廊和薄墙代替实心体块，侧翼转向场内，屋檐以下也能读清这一处在做什么。
import { NR, type BoxFn, buildPoisonVat, buildGoLantern, tieredRoof } from './north_kit';

type Theme = 'n1' | 'n2' | 'n3' | 'n4';
interface Bay {
  b: BoxFn;
  left: number;
  right: number;
  back: number;
  high: boolean;
  east: boolean;
}

/** 挑檐下的两跳木栱，前伸的枋头从俯视角也露出一截。 */
function corbel(b: BoxFn, x: number, y: number, z: number, dark: number, face: number) {
  b(x - 2, y - 3, z - 2, x + 2, y - 2, z + 1, dark);
  b(x - 1, y - 1, z - 3, x + 1, y, z + 3, face);
  b(x - 4, y, z - 2, x + 4, y, z + 1, dark);
}

/** 木排驿站。低矮货棚接上两层敞楼，檐下悬燕尾驿旗。 */
function postHouse({ b, left: l, right: r, back, high, east }: Bay) {
  const rail = high ? 31 : 23, eave = rail + (high ? 18 : 13);
  // 夯土后墙的横层和沿廊立柱。货棚顶与楼台错半层，留出上楼的梯口。
  b(l, 0, back, r, rail - 7, back + 2, NR.earthW);
  for (let y = 5; y < rail - 7; y += 6) b(l, y, back + 2, r, y, back + 2, NR.ochreD);
  b(l, rail - 6, back, r, rail - 5, 5, NR.postWoodD);
  b(l, rail - 4, back, r, rail - 3, 5, NR.strawD);
  b(l, rail - 2, back, r, rail - 2, 3, NR.straw);
  for (let x = l + 4; x <= r - 4; x += 14) {
    b(x - 1, 0, 3, x + 1, rail - 7, 5, NR.postWoodD);
    b(x - 2, 0, 2, x + 2, 3, 6, NR.earthD);
    b(x - 1, rail - 4, back, x, rail - 1, 5, NR.postWood);
    if (Math.abs(x) < 24) continue;
    corbel(b, x, rail - 7, 5, NR.postWood, NR.postWoodL);
    b(x - 4, 0, 7, x + 4, 7, 12, NR.straw);
    b(x - 3, 8, 8, x + 3, 8, 11, NR.strawL);
    for (const dx of [-2, 2]) b(x + dx, 1, 7, x + dx, 8, 12, NR.postWoodL);
  }
  // 四根穿层木柱托住外挑的观楼；前方留透空，能看见后墙上的暖窗。
  for (const x of [-16, 16]) for (const z of [-7, 7]) {
    b(x - 1, 0, z - 1, x + 1, eave, z + 1, NR.postWoodD);
    for (const y of [3, rail - 10, rail + 5]) b(x - 2, y, z - 2, x + 2, y + 1, z + 2, NR.postWoodL);
    corbel(b, x, eave, z + 1, NR.postWoodD, NR.postWoodL);
  }
  b(-19, rail - 2, -10, 19, rail, 10, NR.postWood);
  b(-19, rail, 10, 19, rail, 10, NR.strawL);
  b(-16, rail + 5, 8, 16, rail + 6, 9, NR.postWoodL);
  for (let x = -12; x <= 12; x += 6) b(x, rail + 1, 8, x, rail + 5, 8, NR.postWoodD);
  b(-10, 1, -4, 10, rail - 7, -3, NR.postWoodD);
  for (const x of [-7, 4]) b(x, 8, -2, x + 3, rail - 10, -2, NR.lampWarm, 1);
  // 梯子两条竖梃都落地，不让横档悬空。
  const ladder = east ? 8 : -8;
  for (const dx of [-3, 3]) b(ladder + dx, 0, 10, ladder + dx, rail, 11, NR.postWoodL);
  for (let y = 2; y < rail; y += 4) b(ladder - 2, y, 10, ladder + 2, y, 10, NR.postWood);
  b(-18, eave - 1, 6, 18, eave, 8, NR.flagRedD);
  tieredRoof(b, -23, 23, -12, 12, eave + 1, {
    body: NR.clayTile, dark: NR.clayTileD, light: NR.clayTileL, ridge: NR.postWoodD,
  }, { tiers: 3, th: 3, finials: true });
  const x = -ladder;
  b(x - 6, rail + 1, 10, x + 6, rail + 2, 12, NR.postWoodD);
  b(x - 5, rail - 13, 12, x + 5, rail, 12, NR.flagRed);
  b(x - 1, rail - 9, 12, x + 1, rail - 3, 12, NR.goldD);
  for (const dx of [-5, 2]) b(x + dx, rail - 18, 12, x + dx + 3, rail - 14, 12, NR.flagRedD);
}

/** 山谷药坊。错层的竹晒架、阴干药束和开天窗的通风药楼，缸沿只留一圈釉光。 */
function herbHouse({ b, left: l, right: r, back, high, east }: Bay) {
  const beam = high ? 30 : 23;
  b(l, 0, back, r, 8, back + 3, NR.mireStone);
  b(l, 9, back, r, 10, back + 4, NR.moss);
  for (let x = l; x <= r - 5; x += 24) {
    const end = Math.min(r, x + 23);
    const h = beam - ((x < 0) !== east ? 7 : 3);
    b(x, h, back, end, h + 1, 4, NR.bambooD);
    b(x, h + 2, back, end, h + 2, 3, NR.bamboo);
    for (let z = back + 4; z < 3; z += 8) b(x, h + 3, z, end, h + 3, z, NR.bambooL);
    for (const p of [x + 1, end - 2]) {
      b(p, 0, 2, p + 1, h, 3, NR.bambooD);
      b(p, 10, back, p + 1, h, back + 1, NR.bambooD);
      b(p, h - 3, 2, p + 1, h - 2, 3, NR.straw);
    }
    b(x, h - 3, 4, end, h - 2, 5, NR.bambooL);
    for (let p = x + 5; p < end - 3; p += 6) {
      const base = h - (p % 4 === 0 ? 8 : 11);
      b(p, base, 5, p + 1, h - 4, 5, NR.mossD);
      b(p - 1, base, 5, p + 2, base + 3, 6, p % 3 ? NR.mossL : NR.strawD);
    }
    if (Math.abs(x + 10) >= 23 && end - x >= 10) buildPoisonVat(b, x + 5, 9, 3, 7);
  }
  // 中央四根竹束穿过低棚。高处悬在两道横梁间的百叶气窗从上方透出炉光。
  for (const x of [-15, 15]) for (const z of [-8, 7]) {
    b(x - 1, 0, z, x + 1, beam, z + 2, NR.bamboo);
    for (const y of [4, 16, beam - 3]) b(x - 2, y, z - 1, x + 2, y + 1, z + 3, NR.bambooD);
  }
  b(-18, beam, -10, 18, beam + 1, 10, NR.bronzeD);
  b(-21, beam + 2, -12, 21, beam + 4, 12, NR.slateTile);
  b(-21, beam + 2, 12, 21, beam + 2, 12, NR.slateTileL);
  b(-15, beam + 5, -9, 15, beam + 6, 9, NR.moss);
  b(-10, beam + 7, -6, 10, beam + 16, 6, NR.bronzeD);
  for (const y of [beam + 9, beam + 13]) {
    b(-8, y, 6, 8, y + 1, 6, NR.venom, 1);
    b(-10, y + 2, 6, 10, y + 2, 8, NR.bronzeL);
  }
  tieredRoof(b, -15, 15, -10, 10, beam + 17, {
    body: NR.slateTile, dark: NR.slateTileD, light: NR.slateTileL, ridge: NR.bronzeL,
  }, { tiers: 2, th: 3 });
  for (const x of [-7, 7]) buildPoisonVat(b, x, 8, 4, x < 0 ? 10 : 6);
}

// 军寨的外炉道下接铸廊，错高的两座束腰风炉和露出红光的排气孔切出硬朗的天际线。
function furnace({ b, left: l, right: r, back, high, east }: Bay) {
  const h = high ? 31 : 24;
  b(l, 0, back, r, h - 1, back + 2, NR.ironStoneD);
  b(l, 0, 0, r, h - 1, 2, NR.ironStone);
  for (let y = 5; y < h; y += 7) b(l, y, 2, r, y, 3, NR.ironStoneD);
  b(l, h, back, r, h + 2, 6, NR.ironD);
  b(l, h + 3, back, r, h + 4, 5, NR.iron);
  b(l, h + 1, 6, r, h + 1, 6, NR.goldD);
  for (let x = l + 4; x <= r - 4; x += 18) {
    for (const z of [back, 2]) b(x - 1, 0, z, x + 1, h + 1, z + 3, NR.ironD);
    b(x - 1, h + 4, back, x + 1, h + 5, 5, NR.ironL);
    if (x + 13 > r || Math.abs(x + 8) < 23) continue;
    b(x + 4, 6, 3, x + 12, 14, 3, NR.ironD);
    for (const dx of [5, 8, 11]) b(x + dx, 7, 4, x + dx, 13, 4, NR.ember, 1);
    b(x + 3, 5, 3, x + 13, 5, 5, NR.ironL);
  }
  for (const s of [-1, 1]) {
    const x = s * 10, top = h + ((s > 0) !== east ? 31 : 21);
    b(x - 8, 0, -7, x + 8, h + 8, 7, NR.ironStoneD);
    b(x - 6, h + 9, -5, x + 6, top - 3, 5, NR.ironStone);
    for (const y of [h + 6, h + 13, top - 4]) b(x - 7, y, -6, x + 7, y + 1, 6, NR.ironD);
    b(x - 8, top - 2, -7, x + 8, top, 7, NR.ironL);
    b(x - 6, top, -5, x + 6, top, 5, NR.ironD);
    b(x - 4, top, -3, x + 4, top, 3, NR.ember, 1);
    // 炉腹两侧箍带和铆头，中缝只见火，不做一整块发光面。
    for (const y of [4, 19, h + 1]) {
      b(x - 8, y, 7, x + 8, y + 2, 8, NR.iron);
      for (const dx of [-7, 6]) b(x + dx, y, 9, x + dx + 1, y + 1, 9, NR.goldD);
    }
    b(x - 6, 5, 8, x + 6, 16, 9, NR.ironD);
    b(x - 4, 6, 9, x + 4, 14, 9, NR.ember, 1);
    b(x - 3, 6, 9, x + 3, 9, 9, NR.fire, 1);
    for (const dx of [-3, 0, 3]) b(x + dx, 5, 10, x + dx, 15, 10, NR.ironD);
    b(x - 6, 4, 9, x + 6, 5, 12, NR.ironL);
  }
}

/** 关隘子母阙。塔身承托挑台，石刻棋子嵌在金边龛里，双檐之间留一层透空灯廊。 */
export function snowQue(b: BoxFn, x: number, h: number, white: boolean) {
  const stone = white ? NR.marble : NR.obsD, rim = white ? NR.obsD : NR.marbleD;
  b(x - 10, 0, -9, x + 10, 6, 9, NR.obsD);
  b(x - 11, 6, -9, x + 11, 7, 9, NR.marbleD);
  b(x - 8, 8, -7, x + 8, h, 7, NR.obs);
  for (const dx of [-8, 7]) b(x + dx, 9, 7, x + dx + 1, h, 8, NR.obsL);
  b(x - 6, h - 16, 8, x + 6, h - 2, 8, NR.goldD);
  b(x - 5, h - 15, 8, x + 5, h - 3, 8, rim);
  b(x - 4, h - 11, 9, x + 4, h - 7, 9, stone);
  b(x - 2, h - 13, 9, x + 2, h - 5, 9, stone);
  b(x - 12, h, -10, x + 12, h + 1, 10, NR.obsL);
  b(x - 11, h + 2, -9, x + 11, h + 2, 9, NR.snow);
  for (const dx of [-8, 8]) {
    b(x + dx - 1, h + 3, -5, x + dx + 1, h + 14, 5, NR.obsD);
    corbel(b, x + dx, h + 14, 4, NR.obsL, NR.goldD);
  }
  b(x - 6, h + 3, -1, x + 6, h + 14, 1, NR.obsL);
  for (const dx of [-4, 0, 4]) b(x + dx - 1, h + 5, 2, x + dx, h + 11, 2, NR.lampWarm, 1);
  tieredRoof(b, x - 15, x + 15, -12, 12, h + 15, {
    body: NR.obsL, dark: NR.obsD, light: NR.marbleD, snow: NR.snow, ridge: NR.obsD,
  }, { tiers: 2, th: 3, finials: true });
  b(x - 11, h + 20, -7, x + 11, h + 20, 7, NR.snow);
}

function passWall({ b, left: l, right: r, back, high, east }: Bay) {
  b(l, 0, back, r, 16, back + 3, NR.obs);
  b(l, 0, -3, r, 16, 0, NR.obs);
  b(l, 17, back, r, 19, 2, NR.obsL);
  b(l, 19, 2, r, 19, 2, NR.goldD);
  b(l, 20, back, r, 20, 1, NR.snow);
  for (let x = l; x <= r - 8; x += 14) {
    b(x, 21, -2, x + 7, 25, 1, NR.obsL);
    b(x, 26, -2, x + 7, 27, 1, NR.snow);
    if (Math.abs(x + 4) > 23) buildGoLantern(b, x + 4, 7, x % 4 === 0, true);
  }
  snowQue(b, 0, high ? 45 : 32, east);
  if (l <= -52) snowQue(b, -36, high ? 30 : 25, !east);
}

/** 两侧建筑不沿用北墙朝向。沿长边排开，母楼靠近战斗区，东翼与西翼的高低次序相反。 */
export function buildNorthWing(u: BoxFn, theme: Theme, w: number, d: number, side: boolean, east: boolean) {
  const width = side ? d : w, depth = side ? w : d;
  const cx = width > 80 ? width - 33 : Math.floor(width / 2);
  const az = depth - 14;
  const b: BoxFn = (x0, y0, z0, x1, y1, z1, col, glow) => {
    const ax = x0 + cx, bx = x1 + cx;
    if (side) {
      const near = east ? w - 1 - (z1 + az) : z0 + az;
      const far = east ? w - 1 - (z0 + az) : z1 + az;
      u(near, y0, ax, far, y1, bx, col, glow);
    } else if (east) u(w - 1 - bx, y0, z0 + az, w - 1 - ax, y1, z1 + az, col, glow);
    else u(ax, y0, z0 + az, bx, y1, z1 + az, col, glow);
  };
  const bay = { b, left: 2 - cx, right: width - cx - 3, back: 2 - az, high: !side, east };
  if (theme === 'n1') postHouse(bay);
  else if (theme === 'n2') herbHouse(bay);
  else if (theme === 'n3') furnace(bay);
  else passWall(bay);
}

/** 入场处沿墙留一段平视不会遮人的货台。近镜头能看到扎捆、晒盘、灰槽和残局。 */
export function buildApron(b: BoxFn, theme: Theme, width: number, depth: number, east: boolean) {
  const x = east ? 22 : width - 23;
  const z = Math.min(16, Math.floor(depth * 0.45));
  if (theme === 'n1') {
    // 车辆留下的短木辕与捆扎的苇席。
    for (const dx of [-11, 10]) b(x + dx, 0, z - 9, x + dx + 1, 2, z + 5, NR.postWood);
    b(x - 14, 1, z - 3, x + 14, 2, z + 6, NR.postWoodD);
    for (const dx of [-9, 0, 9]) {
      b(x + dx - 4, 3, z - 4, x + dx + 3, 7, z + 5, NR.straw);
      b(x + dx - 3, 8, z - 4, x + dx + 2, 8, z + 5, NR.strawL);
    }
    for (const dz of [-3, 3]) b(x - 13, 3, z + dz, x + 12, 8, z + dz, NR.postWoodL);
  } else if (theme === 'n2') {
    b(x - 15, 0, z - 8, x + 15, 2, z + 7, NR.bambooD);
    for (const dx of [-10, 0, 10]) {
      b(x + dx - 4, 3, z - 7, x + dx + 4, 5, z + 6, NR.bambooL);
      b(x + dx - 3, 5, z - 6, x + dx + 3, 5, z + 5, NR.mossD);
      for (const dz of [-4, 0, 3]) b(x + dx - 2, 6, z + dz, x + dx + 2, 6, z + dz + 1, dx === 0 ? NR.strawD : NR.mossL);
    }
  } else if (theme === 'n3') {
    b(x - 15, 0, z - 8, x + 15, 4, z + 6, NR.ironStoneD);
    b(x - 14, 5, z - 7, x + 14, 5, z + 5, NR.ironL);
    b(x - 13, 5, z - 6, x + 13, 5, z + 4, NR.ironD);
    b(x - 11, 5, z - 4, x + 11, 5, z + 2, NR.ember);
    for (let dx = -12; dx <= 12; dx += 4) b(x + dx, 6, z - 7, x + dx + 1, 6, z + 5, NR.iron);
  } else {
    b(x - 15, 0, z - 10, x + 15, 2, z + 8, NR.obsD);
    b(x - 14, 3, z - 9, x + 14, 3, z + 7, NR.obsL);
    for (let i = -2; i <= 2; i++) b(x + i * 6, 3, z - 8, x + i * 6, 3, z + 6, NR.goldD);
    for (let i = -1; i <= 1; i++) b(x - 13, 3, z - 1 + i * 6, x + 13, 3, z - 1 + i * 6, NR.goldD);
    for (const [dx, dz, white] of [[-6, 0, 1], [0, 6, 1], [6, 0, 0], [0, 0, 0], [0, -6, 0]]) {
      const col = white ? NR.marble : NR.obsD;
      b(x + dx - 2, 4, z + dz - 2, x + dx + 2, 5, z + dz, col);
      b(x + dx - 1, 4, z + dz - 3, x + dx + 1, 5, z + dz + 1, col);
    }
  }
}
