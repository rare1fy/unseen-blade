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
  ring(pos: THREE.Vector3, color: number, radius: number): void;
}

type Block = [x: number, y: number, z: number, width: number, height: number, depth: number, color: number];
const brass = 0xe4af53, signal = 0xffdf88, jade = 0x83e5cf, lacquer = 0xaf3521, iron = 0x35303a;
const inside = (r: Rect, p: THREE.Vector3) => p.x >= r.x0 && p.x < r.x1 && p.z >= r.z0 && p.z < r.z1;
const exposed = (f: Foe) => f.st !== 'dead' && !f.mem.staged && !f.airV && !f.d.boss && f.kind !== 'dummy';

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

  static build(parent: THREE.Object3D, sp: ShapePlan, grid: FloorGrid) {
    const id = sp.fixed?.id;
    if (!id || !['xp_sluice', 'wl_fireship', 'nr4_chess_court', 'ly_kiln', 'cx_archive', 'wl_drumcamp'].includes(id)) return;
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
        for (let i = -3; i <= 3; i++) {
          board.push([C * i, .035, 0, .052, .024, 6 * C, 0x614938], [0, .035, C * i, 6 * C, .024, .052, 0x614938]);
        }
        for (const [c, r, color] of [[-2, -2, iron], [2, 2, iron], [-2, 2, 0xede1cd], [2, -2, 0xede1cd]]) {
          board.push([C * c, .085, C * r, .72, .11, .48, color], [C * c, .085, C * r, .48, .11, .72, color]);
        }
        board.push([0, .06, 0, 1.74, .06, 1.74, iron], [0, .11, 0, 1.56, .07, 1.56, lacquer]);
        this.batch(board, x, 0, z);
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
      case 'wl_fireship': this.ship(w); break;
      case 'xp_sluice': this.sluice(w, dt); break;
      case 'ly_kiln': this.kiln(w, dt); break;
      case 'nr4_chess_court': {
        if (!w.fight || this.spent || w.air) break;
        const p = this.mark!.position;
        if (Math.hypot(p.x - w.hero.x, p.z - w.hero.z) > 1) break;
        this.spent = true;
        this.mark!.visible = false;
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
