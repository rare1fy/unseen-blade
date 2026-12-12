import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cue } from '../../audio/cues';
import { MAP_CELL as C } from '../asm/roomMaps';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import type { Rect } from '../asm/types';
import type { Foe } from './enemy';

interface Frame {
  hero: THREE.Vector3;
  alive(): boolean;
  air: boolean;
  fight: boolean;
  foes: Foe[];
  pools: Rect[];
  nav(): void;
  fall(f: Foe): void;
  rescue(bank: [number, number]): void;
  hit(f: Foe, from: THREE.Vector3, damage: number): void;
  burn(from: THREE.Vector3): void;
  reveal(f: Foe): void;
  wash?(area: Rect): void;
  ring(pos: THREE.Vector3, color: number, radius: number): void;
}

type Block = [x: number, y: number, z: number, width: number, height: number, depth: number, color: number];
const brass = 0xe4af53, signal = 0xffdf88, jade = 0x83e5cf, lacquer = 0xaf3521, iron = 0x35303a;
const inside = (r: Rect, p: THREE.Vector3) => p.x >= r.x0 && p.x < r.x1 && p.z >= r.z0 && p.z < r.z1;
const exposed = (f: Foe) => f.st !== 'dead' && !f.mem.staged && !f.airV && !f.d.boss && f.kind !== 'dummy';

/** 清过的局才让先。中断在选牌界面时，这一局已经入账，重打沿用原色。 */
export function blackOpens(clears: number, paid: boolean) {
  return Math.max(0, clears - (paid ? 1 : 0)) % 2 === 1;
}

/** Room-local machinery. Building next door during preload never touches the live fight. */
export class BattleGround {
  private readonly root = new THREE.Group();
  private readonly box = new THREE.BoxGeometry();
  private readonly batches: THREE.Mesh[] = [];
  private readonly solid = new THREE.MeshLambertMaterial({ vertexColors: true });
  private readonly light = new THREE.MeshBasicMaterial({ vertexColors: true });
  private t = 0;
  private clock = -1;
  private moving?: THREE.Mesh;
  private mark?: THREE.Mesh;
  private peg?: [number, number, number];
  private strip?: Rect;
  private spent = false;
  private far = -1;
  private near = false;
  private seen = new Set<Foe>();
  private side = 0;
  private reverse = false;
  private sounded = false;
  private rig?: { ram: THREE.Mesh; cables: THREE.Mesh; warning: THREE.Mesh; impact: Rect; struck: boolean };
  private centerStone?: THREE.Mesh;
  private rinse?: { front: THREE.Mesh; foam: THREE.Mesh; bed: Rect };

  static build(parent: THREE.Object3D, sp: ShapePlan, grid: FloorGrid) {
    const id = sp.fixed?.id;
    if (!id || !['xp_sluice', 'wl_fireship', 'nr4_chess_court', 'ly_kiln', 'cx_archive', 'wl_drumcamp',
      'nr2_drain', 'nr2_alchemy_terrace', 'nr3_gantry'].includes(id)) return;
    const g = new BattleGround(id, sp, grid);
    parent.add(g.root);
    return g;
  }

  private x(c: number) { return this.sp.box.x0 + (c + 0.5) * C; }
  private z(r: number) { return this.sp.box.z0 + (r + 0.5) * C; }

  private batch(blocks: Block[], x: number, y: number, z: number, lit = false) {
    // One draw per moving part, including WebGL1 devices without ANGLE_instanced_arrays.
    const color = new THREE.Color();
    const boxes = blocks.map(([bx, by, bz, w, h, d, c]) => {
      const geo = this.box.clone().scale(w, h, d).translate(bx, by, bz);
      const rgb = new Float32Array(geo.attributes.position.count * 3);
      color.setHex(c);
      for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
      return geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    });
    const m = new THREE.Mesh(mergeGeometries(boxes), lit ? this.light : this.solid);
    for (const b of boxes) b.dispose();
    m.position.set(x, y, z);
    this.root.add(m);
    this.batches.push(m);
    return m;
  }

  private constructor(readonly id: string, private sp: ShapePlan, private grid: FloorGrid) {
    switch (id) {
      case 'nr2_drain':
      case 'nr2_alchemy_terrace': {
        // The sluice clears a lane to the far bank. The other causeway and the
        // reward ledge keep their original collision, even during the surge.
        const east = id === 'nr2_drain';
        const bed = east
          ? { x0: this.x(12.5), x1: this.x(16.5), z0: this.z(3.5), z1: this.z(10.5) }
          : { x0: this.x(7.5), x1: this.x(11.5), z0: this.z(3.5), z1: this.z(7.45) };
        const x = (bed.x0 + bed.x1) / 2, width = bed.x1 - bed.x0;
        const droplets: Block[] = [], bubbles: Block[] = [];
        for (let i = 0; i < 24; i++) {
          const u = width * ((i + .5) / 24 - .5), h = .16 + (i * 7 % 5) * .065;
          droplets.push([u, h / 2, 0, width / 24 - .01, h, .32, 0x227e73],
            [u, h, -.13, width / 24, .09, .17, i % 3 ? jade : 0xf3ffe6]);
        }
        for (let i = 0; i < 18; i++) {
          const z = (i + .5) * (bed.z1 - bed.z0) / 18;
          for (const side of [-1, 1]) {
            bubbles.push([side * (width / 2 - .08), 0, -z, .12, .026, .36, jade]);
            bubbles.push([side * (.25 + (i * 7 % 17) * .2), 0, -z, .1, .028, .3, i % 2 ? 0x358f8c : 0x80d2ba]);
          }
        }
        const front = this.batch(droplets, x, .04, bed.z1, true);
        const foam = this.batch(bubbles, x, .068, bed.z1, true);
        front.visible = foam.visible = false;
        this.rinse = { front, foam, bed };
        break;
      }
      case 'nr3_gantry': {
        // Ironwork stands on the two molten shoulders, clear of the 3-cell
        // drawbridge. A single visible brass release controls the travelling ram.
        const x = this.x(13), z = this.z(11.48), span = C * 1.78;
        const rack: Block[] = [], head: Block[] = [], bars: Block[] = [];
        for (const s of [-1, 1]) {
          const u = s * span;
          rack.push([u, 1.38, -.98 * C, .39, 4.28, .48, 0x53352c],
            [u, 3.38, -.53 * C, .46, .34, 2.66, 0x944627],
            [u, 3.64, -.53 * C, .51, .18, 2.83, iron],
            [0, 3.54, s * .28, 2 * span + .75, .18, .23, iron]);
          for (const y of [.27, 2.92, 3.53]) rack.push([u, y, -.98 * C, .56, .18, .64, 0xb28249]);
          for (const j of [0, 1, 2]) rack.push([u, 2.61 + .22 * j, (-.84 + .15 * j) * C, .28, .31, (.31 + .28 * j) * C, 0x803b28]);
          head.push([s * .6, .53, 0, .12, .76, .12, brass],
            [s * .85, .02, 0, .23, .67, 1.3, 0xc18040]);
          bars.push([s * 2.53, 0, 0, .1, .048, 3.4, signal], [0, 0, s * 1.65, 5.05, .048, .1, signal]);
          rack.push([s * 2.53, .028, 0, .12, .045, 3.4, iron], [0, .028, s * 1.65, 5.05, .045, .11, iron]);
        }
        head.push([0, .02, 0, 2.15, .66, 1.14, iron], [0, -.3, 0, 1.93, .15, 1, 0xd66424],
          [0, .12, .59, 1.33, .18, .05, 0xf0ab50], [0, -.05, .6, .32, .3, .06, 0xffcf6a]);
        for (let i = -4; i <= 4; i++) bars.push([i * .51, 0, 0, .13, .04, 2.9, 0xfb6029]);
        this.batch(rack, x, 0, z);
        const ram = this.batch(head, x + span, 2.64, z);
        const warning = this.batch(bars, x, .081, z, true);
        warning.visible = false;
        const cables = this.batch([[-.56, -.5, 0, .09, 1, .09, brass], [.56, -.5, 0, .09, 1, .09, brass]], x + span, 3.54, z);
        this.rig = { ram, cables, warning, impact: { x0: x - 2.58, x1: x + 2.58, z0: z - 1.7, z1: z + 1.7 }, struck: false };
        this.peg = [x - span, .91, z];
        this.batch([[0, .47, 0, .32, 1.13, .32, lacquer], [0, .78, 0, .55, .46, .44, brass],
          [0, .25, 0, .54, .21, .54, iron], [0, 1.12, 0, .72, .13, .27, iron]], x - span, 0, z);
        this.mark = this.batch([[0, 0, 0, .65, .14, .26, signal], [0, -.18, 0, .16, .27, .2, signal]], x - span, 1.54, z, true);
        break;
      }
      case 'wl_fireship': {
        const z = this.z(5), x = this.x(9.5);
        this.strip = { x0: x - C, x1: x + C, z0: z - C / 2, z1: z + C / 2 };
        grid.set(this.strip, FLOOR);
        const planks: Block[] = [];
        for (let i = 0; i < 14; i++) {
          planks.push([i * .28 + .14, -.08, 0, .264, .17, 1.94, [0x914f2d, 0xc18b53, 0xaf7040][i % 3]]);
          for (const s of [-1, 1]) {
            planks.push([i * .28 + .14, .045, s * .87, .26, .11, .09, i % 2 ? brass : iron]);
          }
        }
        for (const s of [-1, 1]) planks.push([C, -.21, s * .73, C * 2, .18, .19, iron]);
        // A catenary along the red pin joins both decks and falls with the planks.
        for (let i = 0; i < 14; i++) {
          const y = .71 - .35 * Math.sin((i + .5) / 14 * Math.PI);
          const px = .14 + .28 * i;
          if (i % 2) planks.push([px, y, .83, .36, .07, .12, 0xdca365]);
          else {
            for (const s of [-1, 1]) {
              planks.push([px, y + s * .1, .83, .32, .065, .08, 0xad8c63], [px + s * .14, y, .83, .072, .22, .08, 0xd1b181]);
            }
          }
        }
        this.moving = this.batch(planks, x - C, 0, z);
        this.peg = [x - C - .22, .74, z + .83];
        this.batch([[0, .38, 0, .28, .76, .28, lacquer], [0, .8, 0, .4, .14, .4, brass]], this.peg[0], 0, this.peg[2]);
        this.mark = this.batch([[0, 0, 0, .54, .09, .15, signal], [0, .43, 0, .54, .09, .15, signal],
          [-.22, .21, 0, .1, .41, .15, signal], [.22, .21, 0, .1, .41, .15, signal]], this.peg[0], .9, this.peg[2], true);
        break;
      }
      case 'xp_sluice': {
        const foam: Block[] = [];
        for (let i = -6; i <= 6; i++) {
          const h = .23 + ((i + 6) * 7 % 5) * .13;
          foam.push([0, h / 2, i * .28, .43, h, .27, 0x377a94], [.19, h, i * .28, .28, .13, .27, 0xc4ffff]);
        }
        this.moving = this.batch(foam, this.x(3), .05, this.z(5), true);
        this.moving.visible = false;
        const ripples: Block[] = [];
        for (let i = 0; i < 26; i++) ripples.push([i * 11 % 17 * .36 - 3, 0, i * 7 % 13 * .28 - 1.64, .48, .035, .055, i % 2 ? jade : 0x6096a3]);
        this.mark = this.batch(ripples, this.x(9), .06, this.z(8.5));
        break;
      }
      case 'nr4_chess_court': {
        const board: Block[] = [], x = this.x(9), z = this.z(7);
        // Twin brass inlays survive the snow, but stay below enemy tells.
        for (const sign of [-1, 1]) {
          const rim = sign * (3 * C + .13);
          board.push([rim, .04, 0, .11, .035, 6 * C + .36, 0xa77f48],
            [0, .04, rim, 6 * C + .36, .035, .11, 0xa77f48]);
        }
        for (let i = -3; i <= 3; i++) {
          board.push([C * i, .035, 0, .052, .024, 6 * C, 0x614938], [0, .035, C * i, 6 * C, .024, .052, 0x614938]);
        }
        for (const [c, r, color] of [[-2, -2, iron], [2, 2, iron], [-2, 2, 0xede1cd], [2, -2, 0xede1cd]]) {
          board.push([C * c, .065, C * r, .96, .045, .64, 0x8e673e], [C * c, .065, C * r, .64, .045, .96, 0x8e673e],
            [C * c, .115, C * r, .87, .1, .54, color], [C * c, .115, C * r, .54, .1, .87, color],
            [C * c, .177, C * r, .55, .04, .55, color]);
        }
        board.push([0, .06, 0, 1.74, .06, 1.74, iron], [0, .11, 0, 1.56, .07, 1.56, lacquer]);
        this.batch(board, x, 0, z);
        this.centerStone = this.batch([[0, .04, 0, 1, .08, .58, iron], [0, .04, 0, .58, .08, 1, iron],
          [0, .1, 0, .67, .05, .67, iron], [0, .14, 0, .35, .042, .35, brass]], x, .15, z);
        this.centerStone.visible = false;
        this.mark = this.batch([[-.63, 0, 0, .09, .06, 1.36, signal], [.63, 0, 0, .09, .06, 1.36, signal],
          [0, 0, -.63, 1.36, .06, .09, signal], [0, 0, .63, 1.36, .06, .09, signal], [0, 0, 0, .42, .08, .42, signal]], x, .18, z, true);
        break;
      }
      case 'ly_kiln': {
        const fire: Block[] = [], teeth: Block[] = [];
        for (let i = -8; i <= 8; i++) {
          const h = .27 + ((i + 8) * 7 % 5) * .19;
          fire.push([0, h / 2, i * .56, 2.6, h, .4, 0xe34616], [0, h, i * .56, 1.15, .14, .25, signal]);
          teeth.push([0, .045, i * .56, 2.6, .06, .11, 0xff922c]);
        }
        for (const x of [this.x(5.5), this.x(14)]) {
          this.batch([[-1.27, 0, 0, .12, .07, 9.52, iron], [1.27, 0, 0, .12, .07, 9.52, iron]], x, .04, this.z(8));
        }
        this.mark = this.batch(teeth, 0, .05, this.z(8), true);
        this.moving = this.batch(fire, 0, .04, this.z(8), true);
        this.mark.visible = this.moving.visible = false;
        break;
      }
      default: {
        const drum = id === 'wl_drumcamp', x = this.x(9), z = this.z(drum ? 14 : 10);
        const wood: Block[] = [[0, .08, 0, 1.42, .16, .6, iron]];
        if (drum) {
          wood.push([0, .8, 0, 1.14, .86, .62, lacquer], [0, .8, 0, .86, 1.14, .62, lacquer],
            [0, .8, .34, 1, .72, .12, 0xf3cf94], [0, .8, .34, .72, 1, .12, 0xf3cf94]);
        } else {
          for (const s of [-1, 1]) wood.push([s * .59, .78, 0, .13, 1.46, .18, lacquer]);
          wood.push([0, 1.52, 0, 1.55, .14, .27, iron], [0, 1.25, 0, .12, .46, .12, brass],
            [0, .92, 0, .57, .54, .57, 0x648681], [0, .64, 0, .74, .13, .74, brass]);
        }
        this.batch(wood, x, 0, z);
        this.mark = this.batch([[0, 0, 0, .26, .26, .26, signal]], x, drum ? 1.58 : 1.83, z, true);
        this.peg = [x, .84, z];
      }
    }
  }

  enter(pools: Rect[], reverse: boolean) {
    this.reverse = reverse;
    if (this.id === 'xp_sluice') {
      pools.splice(0, pools.length, { x0: this.x(6.5), x1: this.x(10.5), z0: this.z(7.5), z1: this.z(9.5) });
    }
  }

  target() { return this.spent || this.clock >= 0 ? undefined : this.peg; }

  trigger() {
    if (!this.target()) return false;
    this.clock = 0;
    this.mark!.visible = false;
    cue(this.id === 'wl_fireship' ? 'ropeSnap' : this.id === 'cx_archive' ? 'bell' : 'boom', .96);
    return true;
  }

  openSluice(z: number) {
    if (this.rinse && this.far < 0) { this.far = 0; return; }
    if (this.id !== 'xp_sluice') return;
    if (z > this.z(6)) this.near = true;
    else this.far = 0;
  }

  state() {
    return { id: this.id, target: this.target(), used: this.spent, near: this.near, surge: this.far, reverse: this.reverse, lane: this.side };
  }

  step(dt: number, w: Frame) {
    // 倒地阶段不能击杀末敌，否则复活后错过清场判定。机关保留剩余的预警时间。
    if (!w.alive()) return;
    this.t += dt;
    if (this.mark && this.id !== 'ly_kiln') {
      const pulse = Math.sin(this.t * 5);
      this.mark.scale.y = 1 + .26 * pulse;
      if (this.id === 'nr4_chess_court') this.mark.scale.x = this.mark.scale.z = 1 + .13 * pulse;
    }
    if (this.clock >= 0 && this.id !== 'ly_kiln') this.clock += dt;
    switch (this.id) {
      case 'nr2_drain':
      case 'nr2_alchemy_terrace': this.flushLane(w, dt); break;
      case 'nr3_gantry': this.forge(w); break;
      case 'wl_fireship': this.ship(w); break;
      case 'xp_sluice': this.sluice(w, dt); break;
      case 'ly_kiln': this.kiln(w, dt); break;
      case 'nr4_chess_court': {
        if (!w.fight || this.spent || w.air) break;
        const p = this.mark!.position;
        if (Math.hypot(p.x - w.hero.x, p.z - w.hero.z) > 1) break;
        this.spent = true;
        this.mark!.visible = false;
        this.centerStone!.visible = true;
        cue('guardBreak', .92);
        w.ring(p, signal, 6);
        for (const f of w.foes.slice()) if (exposed(f) && p.distanceTo(f.pos) <= 6) w.hit(f, p, 24);
        break;
      }
      default: {
        if (this.clock < 0) break;
        const archive = this.id === 'cx_archive', p = this.mark!.position.clone().setY(.18);
        if (this.clock <= .5) {
          if (!this.sounded) { this.sounded = true; w.ring(p, archive ? jade : signal, 12); }
          for (const f of w.foes.slice()) if (exposed(f) && !this.seen.has(f) && p.distanceTo(f.pos) <= 12) {
            this.seen.add(f);
            if (archive && f.mem.hidden) w.reveal(f);
            if (!archive || f.kind === 'cx_shade') w.hit(f, p, archive ? 18 : 13);
            w.ring(f.pos, signal, .9);
          }
        } else if (this.clock >= 8) {
          this.sounded = false; this.clock = -1; this.mark!.visible = true; this.seen.clear();
        }
      }
    }
  }

  private flushLane(w: Frame, dt: number) {
    if (this.far < 0 || this.far >= 6) return;
    const { front, foam, bed } = this.rinse!;
    const last = front.position.z;
    this.far += dt;
    // Refresh the path at the same time as the wheel locks the stone deck in place.
    if (!this.spent && this.far >= 1.5) { this.spent = true; w.nav(); }
    const k = Math.min(1, this.far / 2.1);
    const edge = bed.z1 - (bed.z1 - bed.z0) * k;
    front.visible = k < 1;
    front.position.z = edge;
    foam.visible = this.far < 6;
    foam.scale.z = k;
    foam.position.y = .065 + .017 * Math.sin(this.far * 9);
    if (w.fight) {
      for (const f of w.foes.slice()) {
        if (!exposed(f) || this.seen.has(f) || !inside(bed, f.pos) || f.pos.z < edge || f.pos.z >= last) continue;
        this.seen.add(f);
        w.hit(f, f.pos.clone().add(new THREE.Vector3(0, 0, 1)), 12);
      }
      w.wash?.({ ...bed, z0: edge });
    }
    if (!foam.visible) this.seen.clear();
  }

  private forge(w: Frame) {
    if (this.clock < 0) return;
    const { ram, cables, warning, impact } = this.rig!, t = this.clock;
    const center = warning.position, side = C * 1.78;
    const slide = Math.min(1, t / .87), back = Math.min(1, Math.max(0, (t - 2.1) / .8));
    ram.position.x = center.x + side * (1 - slide * (2 - slide) + back * back);
    const fall = Math.max(0, Math.min(1, (t - .94) / .28)), lift = Math.max(0, Math.min(1, (t - 1.32) / .78));
    ram.position.y = 2.64 - 2.24 * fall * fall * (1 - lift);
    cables.position.x = ram.position.x;
    cables.scale.y = cables.position.y - ram.position.y - .25;
    warning.visible = t < 1.22;
    if (!this.rig!.struck && t >= 1.22) {
      this.rig!.struck = true;
      cue('guardBreak', 1);
      w.ring(center, 0xffa02f, 2.5);
      if (!w.fight) return;
      if (!w.air && inside(impact, w.hero)) w.burn(center);
      if (!w.alive()) return;
      for (const f of w.foes.slice()) if (exposed(f) && inside(impact, f.pos)) w.hit(f, center, 34);
    }
    if (t >= 7.5) { this.rig!.struck = false; this.clock = -1; this.mark!.visible = true; }
  }

  private ship(w: Frame) {
    if (this.clock < 0 || !this.moving!.visible) return;
    const m = this.moving!;
    if (this.clock < .38) { m.position.y = Math.sin(this.clock * 56) * .055; return; }
    if (!this.spent) {
      this.spent = true;
      const r = this.strip!;
      this.grid.setPit(r, 'water');
      w.nav();
      for (const f of w.foes.slice()) if (exposed(f) && inside(r, f.pos)) w.fall(f);
      if (!w.air && inside(r, w.hero)) w.rescue([r.x0 - 1, this.z(5)]);
      cue('splash', .86);
      w.ring(new THREE.Vector3(this.x(9.5), .1, this.z(5)), jade, 2.5);
    }
    const v = this.clock - .38;
    m.rotation.z = -1.32 * v;
    m.position.y = -6 * v * v;
    if (v > .65) m.visible = false;
  }

  private sluice(w: Frame, dt: number) {
    if (this.near && !this.spent) {
      this.spent = true; this.mark!.visible = false;
      w.pools.length = 0;
      for (const f of w.foes.slice()) if (f.kind === 'xp_diver' && exposed(f)) {
        f.mem.under = false; f.mem.upT = 6; f.mem.rose = true;
        w.ring(f.pos, jade, 1.4);
        w.hit(f, this.mark!.position, 17);
      }
    }
    if (this.far < 0 || this.far >= 2) return;
    const m = this.moving!, last = m.position.x;
    this.far += dt;
    m.visible = this.far < 2;
    m.position.x = this.x(3 + 7.6 * this.far);
    for (const f of w.foes.slice()) if (exposed(f) && !this.seen.has(f)
      && f.pos.x >= last - .5 && f.pos.x < m.position.x + .5 && Math.abs(f.pos.z - m.position.z) <= 1.96) {
      this.seen.add(f);
      w.hit(f, f.pos.clone().add(new THREE.Vector3(-1, 0, 0)), 26);
    }
    if (!m.visible) this.seen.clear();
  }

  private kiln(w: Frame, dt: number) {
    const mark = this.mark!, fire = this.moving!;
    if (!w.fight) { mark.visible = fire.visible = false; this.clock = -1; return; }
    this.clock += dt;
    if (this.clock >= 2.4 && !mark.visible && !fire.visible) {
      this.side = this.side === -1 ? 1 : -1;
      mark.position.x = fire.position.x = this.x(this.side < 0 ? 5.5 : 14);
      mark.visible = true;
      cue('boom', .48);
    }
    if (this.clock < 3.55) return;
    if (mark.visible) {
      mark.visible = false; fire.visible = true;
      cue('boom', .93);
      const burns = (p: THREE.Vector3) => Math.abs(p.x - fire.position.x) < 1.3 && Math.abs(p.z - fire.position.z) < 4.76;
      if (!w.air && burns(w.hero)) {
        w.burn(fire.position);
        if (!w.alive()) return;
      }
      for (const f of w.foes.slice()) if (exposed(f) && burns(f.pos)) w.hit(f, fire.position, 22);
    }
    if (this.clock > 3.93) { fire.visible = false; this.clock = 0; }
  }

  dispose() {
    for (const m of this.batches) m.geometry.dispose();
    this.box.dispose(); this.solid.dispose(); this.light.dispose();
    this.root.removeFromParent();
    this.seen.clear();
  }
}
