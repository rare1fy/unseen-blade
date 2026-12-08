// 12-05 破坏系统的调试演示：`__dh.blocksDemo('slice' | 'collapse' | 'topple' | 'floor' | 'scar' | 'row' | 'all')`，在任意一间战斗屋里、
// 主角身边把积木件的每一种用法摆出来放一遍（docs/art_overhaul/destruction.md）。只给调试用，不进玩法。
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { after } from '../engine/clock';
import { CELL } from '../bestiary/kit';
import type { VoxWorld } from '../look/voxkit';
import type { Blocks } from './blocks';
import type { Breakables } from './breakables';
import { PIT, type FloorGrid } from '../asm/roomShape';

const STONE = 0x8e9098, STONE_D = 0x6e7078, STONE_L = 0xa8aab0, BRICK = 0x9a7a5a, BRICK_D = 0x7a5e44, TILE = 0x4a4c54, RED = 0x8e3b2c;
/** a stele: a slab on a plinth with a cap */
const stele = (w: VoxWorld) => { w.box(-7, 0, -3, 6, 2, 2, STONE_D); w.box(-5, 3, -2, 4, 30, 1, STONE); w.box(-5, 3, -2, -5, 30, 1, STONE_D); w.box(-6, 31, -3, 5, 33, 2, STONE_L); w.box(-3, 10, 2, 2, 24, 2, STONE_D); };
/** a stretch of wall: rammed earth courses with a tiled cap */
const wall = (w: VoxWorld) => { w.box(-14, 0, -3, 13, 1, 2, STONE_D); w.box(-14, 2, -2, 13, 24, 1, BRICK); for (let y = 6; y <= 22; y += 5) w.box(-14, y, -2, 13, y, 1, BRICK_D); w.box(-15, 25, -4, 14, 26, 3, TILE); w.box(-14, 27, -2, 13, 27, 1, TILE); };
/** a tall post with a beam: a watch-pole */
const pole = (w: VoxWorld) => { w.box(-4, 0, -4, 3, 2, 3, STONE_D); w.box(-2, 3, -2, 1, 44, 1, RED); w.box(-2, 3, -2, -2, 44, 1, 0x6a2b21); w.box(-7, 38, -1, 6, 40, 0, 0x4a3622); w.box(-3, 45, -3, 2, 47, 2, TILE); };

export function blocksDemo(blocks: Blocks, props: Breakables | null, at: THREE.Vector3, grid: FloorGrid | null, kind = 'all') {
  const done: string[] = [], want = (k: string) => kind === 'all' || kind === k;
  const free = (x: number, z: number, pad = 0.6) => !grid || grid.clear(x, z, pad);
  /** the first free spot round her at about this bearing and range */
  const spot = (ang: number, d: number): [number, number] | null => { for (let t = 0; t < 12; t++) { const a = ang + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * 0.35, x = at.x + Math.sin(a) * d, z = at.z + Math.cos(a) * d; if (free(x, z, 1.0)) return [x, z]; } return null; };
  if (want('row') && props) {
    // a row of bamboo across her front, to draw the blade along
    let n = 0; for (let i = -2; i <= 2; i++) { const x = at.x + i * 0.95, z = at.z - 1.7; if (free(x, z, 0.4)) { props.add('bamboo', x, z); n++; } }
    done.push(`row: ${n} bamboo`);
  }
  if (want('slice')) {
    const s = spot(-2.2, 3.4);
    if (s) { const p = blocks.addMass({ build: stele, x: s[0], z: s[1], solid: { hx: 0.45, hz: 0.2 } }); if (p) { after(0.7, () => blocks.slice(p, { n: V3(0.34, 0.94, 0).normalize(), at: V3(s[0], p.g.position.y + 1.25, s[1]) })); done.push('slice: a stele'); } }
  }
  if (want('collapse')) {
    const s = spot(2.2, 3.6);
    if (s) { const p = blocks.addMass({ build: wall, x: s[0], z: s[1], solid: { hx: 1.0, hz: 0.2 } }); if (p) { after(1.5, () => blocks.collapse(p, { dir: [0, 1] })); done.push('collapse: a wall stretch'); } }
  }
  if (want('topple')) {
    const s = spot(Math.PI, 3.8);
    if (s) { const p = blocks.addMass({ build: pole, x: s[0], z: s[1], solid: { hx: 0.25, hz: 0.25 } }); if (p) { after(0.4, () => blocks.topple(p, { dir: [1, 0.25], then: 'shatter' })); done.push('topple: a watch-pole'); } }
  }
  if (want('floor')) {
    // slabs over the widest stretch of pit near her, then they give way one after the other
    let best: [number, number] | null = null, bs = 0;
    if (grid) for (let j = 0; j < grid.nz; j++) for (let i = 0; i < grid.nx; i++) if (grid.kind(i, j) === PIT) {
      const x = grid.cx(i), z = grid.cz(j), d = Math.hypot(x - at.x, z - at.z); if (d > 18 || d < 1.2) continue;
      let n = 0; for (let v = -2; v <= 1; v++) for (let u = -3; u <= 2; u++) if (grid.kind(i + u, j + v) === PIT) n++;
      const sc = n - d * 0.05; if (sc > bs) { bs = sc; best = [x, z]; }
    }
    if (grid && best) {
      // (a slab is two grid cells a side, laid on the grid's own lines so that it covers whole cells)
      const G = grid.cx(1) - grid.cx(0), T = G * 2, bx = best[0] + G / 2, bz = best[1] + G / 2, kindPit = grid.pitAt(best[0], best[1]) ?? 'ditch'; let n = 0, first: [number, number] | null = null;
      for (let i = -2; i <= 1; i++) for (let k = -1; k <= 0; k++) {
        const r = { x0: bx + i * T, x1: bx + i * T + T, z0: bz + k * T, z1: bz + k * T + T };
        let over = true; for (const [u, v] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) if (grid.at(r.x0 + u * T, r.z0 + v * T) !== PIT) over = false;
        if (!over) continue;
        const p = blocks.addFloor({ rect: r, pit: kindPit, top: (ix, iz) => ((Math.floor(ix / 7) + Math.floor(iz / 7)) & 1 ? 0x8a8478 : 0x7c766c) });
        if (p) { blocks.sink(p, { delay: 1.2 + n * 0.45, warn: 0.9 }); n++; first ??= [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2]; }
      }
      done.push(`floor: ${n} slabs over the ${kindPit} at ${(first ?? best)[0].toFixed(2)}, ${(first ?? best)[1].toFixed(2)}`);
    } else done.push('floor: no pit within 18 m (a floor slab needs a baked pit under it)');
  }
  if (want('scar')) {
    const s = spot(0, 2.2); if (s) { blocks.scar(s[0], s[1], 'slam', { r: 1.3 }); blocks.scar(s[0] + 2.4, s[1], 'line', { dir: [0.2, 1], len: 2.4 }); done.push('scar: a slam ring and a cleave line'); }
  }
  void CELL;
  return done.join(' | ');
}
