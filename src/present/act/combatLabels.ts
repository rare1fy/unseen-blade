/** Projected bounds in logical screen pixels, kept near each combatant's head. */
export interface LabelBox { x: number; y: number; halfW: number; halfH: number }
export interface LabelFrame {
  hero?: LabelBox;
  width: number;
  height: number;
  /** Screen-space right and bottom edges of the top-left HUD pieces. */
  corner: { right: number; bottom: number }[];
}

/** Prefer a free lane above the anchor. When that lane is full, look on either side
 *  before accepting overlap. A corner HUD may also force the label down. */
export function liftLabel(box: LabelBox, occupied: LabelBox[], previous: number, dt: number, limit: number, top: number, frame?: LabelFrame) {
  const x0 = box.x, y0 = box.y, w = box.halfW, h = box.halfH;
  let best = Infinity;
  const lane = (x: number) => {
    let minY = top + h;
    if (frame) {
      x = Math.max(w + 2, Math.min(frame.width - w - 2, x));
      for (const c of frame.corner) if (x - w < c.right) minY = Math.max(minY, c.bottom + h + 2);
    }
    const maxY = frame ? frame.height - h - 2 : Infinity;
    const floor = Math.max(y0 - limit, minY);
    let y = Math.min(maxY, Math.max(floor, y0 - Math.max(0, previous - 95 * dt)));
    for (let pass = 0; pass < 5 && y > floor; pass++) {
      const old = y;
      for (const b of occupied) {
        if (Math.abs(x - b.x) >= w + b.halfW + 1) continue;
        const gap = h + b.halfH + 2;
        if (Math.abs(y - b.y) < gap) y = Math.max(floor, b.y - gap);
      }
      if (old === y) break;
    }
    let overlap = 0;
    for (const b of occupied) {
      const dx = w + b.halfW - Math.abs(x - b.x), dy = h + b.halfH - Math.abs(y - b.y);
      if (dx > 0 && dy > 0) overlap += dx * dy;
    }
    const cost = overlap * 40 + Math.abs(x - x0) + Math.abs(y - y0) * 0.6;
    if (cost < best) { best = cost; box.x = x; box.y = y; }
    return overlap;
  };
  if (lane(x0) > 0 && frame) {
    const spread = Math.min(frame.width * 0.24, limit * 1.8);
    for (const b of occupied) {
      if (Math.abs(x0 - b.x) > w + b.halfW + spread || Math.abs(y0 - b.y) > h + b.halfH + limit) continue;
      const side = b.halfW + w + 3;
      if (Math.abs(b.x + side - x0) <= spread) lane(b.x + side);
      if (Math.abs(b.x - side - x0) <= spread) lane(b.x - side);
    }
  }
  occupied.push(box);
  return y0 - box.y;
}
