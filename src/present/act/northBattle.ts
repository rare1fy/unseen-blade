/** 寒山破墙、函谷暗棋。战斗物件独立于首遇镜头，直接进房也有相同的几何与判定。 */
import * as THREE from 'three';
import { PLAY, GRID } from '../scenes/props';
import { applyMood, type Mood } from '../scenes/stage';
import { V3 } from '../engine/world';
import { PADD } from '../engine/particles';
import { fxChips, fxEmbers, fxRing, fxSmoke } from '../fx/fx';
import { cue } from '../../audio/cues';
import type { BossIntroCamPose, BossIntroMountCtx } from './bossIntroSystem';
import { TieZhenBossIntro, TIEZHEN_LAND_POS } from './bossIntros/tiezhenIntro';
import { XieYuanBossIntro, XIEYUAN_STAND_POS } from './bossIntros/xieyuanIntro';
import { DriftingBrickBatch, VoxelBoxBatch } from './elementFx';
import type { Solid, Solids } from './solids';
import type { Foe } from './enemy';

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (t: number) => { const u = clamp(t); return u * u * (3 - 2 * u); };
type FirstPlay = (beat: 'shift' | 'finale') => boolean;

interface Wall {
  s: Solid;
  side: boolean;
  nx: number;
  nz: number;
  age: number;
}

interface Torch { x: number; y: number; z: number; delay: number }

/** 位置以虎贲点将台的 19×15 地图为准。南侧让开出生点，两翼让开东门和石柱，北侧夹着桥。 */
export class ForgeWalls {
  readonly walls: Wall[] = [];
  private stone = new DriftingBrickBatch(360, 'tigerRamparts');
  private gold = new VoxelBoxBatch(80, { name: 'tigerChargeLatches', emissive: true, fog: false });
  private ranks: VoxelBoxBatch | null = null;
  private fire: VoxelBoxBatch | null = null;
  private torches: Torch[] = [];
  private age = -1;
  private time = 0;
  private lastBeat = -1;
  private refrain = 0;
  private first = false;
  private dirty = true;
  private armed = false;
  private projected: Wall | undefined;

  constructor(
    private root: THREE.Object3D, private solids: Solids,
    private refresh: () => void, private playOnce: FirstPlay,
  ) {
    const cx = PLAY.x0 + GRID * 38, cz = PLAY.z0 + GRID * 30;
    const wall = (x: number, z: number, nx: number, nz: number) => {
      const s = solids.add({
        kind: 'cover', shape: 'box', x: cx + x, z: cz + z, hx: nx ? .36 : 2.47, hz: nx ? 2.47 : .36,
        maxY: 1.56, baseY: 0, slam: true,
      });
      this.walls.push({ s, side: !!nx, nx, nz, age: -1 });
    };
    wall(-3.92, -2.61, 0, -1);
    wall(7.84, -2.61, 0, -1);
    for (const sign of [-1, 1]) {
      wall(11.68 * sign, 3.33, sign, 0);
      wall(2.48 * sign, 10.15, 0, 1);
    }
    root.add(this.stone.mesh, this.gold.mesh);
    this.drawWalls();
    refresh();
  }

  get breached() { return this.age >= 0; }
  get revealing() { return this.first && this.age < 2.2; }
  get chargingAt() { return this.projected?.s ?? null; }

  /** 先查真正的第一道障碍，柱子挡在前面时不能隔柱亮墙。 */
  private trace(f: Foe) {
    const { x, z } = f.pos;
    const hit = this.solids.sweep(x, z, x + 9.45 * Math.sin(f.teleYaw), z + 9.45 * Math.cos(f.teleYaw), f.d.r);
    return hit ? this.walls.find(w => w.s === hit.s) : undefined;
  }

  /** pushed 是碰撞解算后的实际位移。只在身体压到墙体时拆墙，绝不按瞄准线预拆。 */
  impact(f: Foe, dx: number, dz: number) {
    if (f.kind !== 'nr3_boss' || f.atk !== 'tigerCharge' || f.st !== 'strike' || f.phase < 2) return false;
    const p = f.pos;
    const w = this.walls.find(({ s }) => {
      const gapX = Math.max(0, Math.abs(p.x - s.x) - s.hx), gapZ = Math.max(0, Math.abs(p.z - s.z) - s.hz);
      return s.on && Math.hypot(gapX, gapZ) <= f.d.r + .07 &&
        Math.sign(p.x - s.x) * gapX * dx + Math.sign(p.z - s.z) * gapZ * dz > .001;
    });
    if (!w) return false;
    w.s.on = false;
    w.age = 0;
    this.dirty = true;
    this.refresh();
    if (!this.breached) {
      this.first = this.playOnce('shift');
      this.age = this.first ? 0 : 2.2;
      this.buildRanks(p);
      if (this.first) cue('warHorn', .88);
    }
    if (PADD) {
      const point = V3(p.x - dx, .76, p.z - dz);
      fxChips(point, [0xe1c18a, 0x4e4753, 0x8a7880], 20, { speed: 6, size: .105, up: 4 });
      fxSmoke(point, 0x958486, 10, { r: .64, spd: 2, up: .7, s: .56, life: .67, alpha: .53 });
    }
    return true;
  }

  private drawWalls() {
    const batch = this.stone;
    batch.reset();
    let active = false;
    for (const { s, side, nx, nz, age } of this.walls) {
      if (age > 1.1) continue;
      active ||= age >= 0;
      for (let row = 0; row < 4; row++) for (let col = 0; col < 9; col++) {
        const cap = row === 3;
        const u = (col - 4) * .55;
        const seed = Math.sin(row * 71 + col * 7);
        const t = Math.max(0, age - Math.abs(u) * .048 - .014 * row);
        const dist = t * (1.9 + row * .72 + seed * 1.34);
        const a = u * (1 + t * .59) + t * seed;
        const y = .19 + row * .39 + (2.9 + seed * 2.2) * t - 12 * t * t;
        if (y < -.26) continue;
        const face = cap ? 0x74402c : seed > 0 ? 0x4d4653 : 0x3e3843;
        batch.pushTilted(s.x + (side ? 0 : a) + dist * nx, y, s.z + (side ? a : 0) + dist * nz,
          .266, .183, cap ? .411 : .35, (side ? Math.PI / 2 : 0) + t * seed * 6, t * seed * 8, t * 4,
          face, cap ? (seed > 0 ? 0xae7440 : 0x996039) : 0x726471, 0x231e29);
        if (!cap || col % 3 !== 1) continue;
        const x = s.x + (side ? 0 : a) + dist * nx, z = s.z + (side ? a : 0) + dist * nz;
        batch.pushTilted(x, y - .58, z, .15, .79, .435, (side ? Math.PI / 2 : 0) + t * seed * 6, t * seed * 8, t * 4,
          0x5e3629, 0x985634, 0x291c1a);
        for (const v of [-.96, -.19]) batch.pushTilted(x, y + v, z, .19, .075, .45, (side ? Math.PI / 2 : 0) + t * seed * 6, t * seed * 8, t * 4,
          0x302e32, 0x675143, 0x1b1623);
      }
    }
    batch.commit();
    this.dirty = active;
  }

  /** 沿场外陡坡排开甲兵。静态阵列只构建一次，火把在另一个批次内沿冲击波点亮。 */
  private buildRanks(origin: THREE.Vector3) {
    const ranks = this.ranks = new VoxelBoxBatch(2400, { name: 'tigerCampRanks', fog: true });
    this.fire = new VoxelBoxBatch(1100, { name: 'tigerCampBeaconWave', emissive: true, fog: false });
    this.root.add(ranks.mesh, this.fire.mesh);
    const soldier = (x: number, y: number, z: number, k: number) => {
      const banner = k % 9 === 1;
      const h = banner ? 3.12 : 1.84 + .14 * Math.sin(k);
      const hand = .31 * (x > 0 ? -1 : 1);
      ranks.push(x, y - .26, z, .47, .34, .55, 0x2a2430, 0x4c3940);
      ranks.push(x, y + .6, z, .26, .58, .2, 0x211e2a, 0x665457);
      ranks.push(x, y + 1.31, z, .18, .18, .18, 0x282530, 0x996647);
      ranks.push(x, y + .81, z + .19, .23, .34, .06, k % 3 ? 0x782916 : 0x453343, 0xd89b48);
      ranks.push(x + hand, y + h * .5, z, .031, h * .5, .038, 0x715040);
      if (banner) {
        ranks.push(x + hand + .27, y + 2.47, z, .28, .62, .045, 0x992717, 0xed9f55);
        ranks.push(x + hand + .27, y + 2.49, z + .05, .11, .24, .025, 0xe8a05a);
      }
      this.torches.push({ x: x + hand, z, y: y + h, delay: Math.hypot(origin.x - x, origin.z - z) * .042 });
    };
    for (let row = 0; row < 5; row++) for (const side of [-1, 1]) {
      for (let i = 0; i < 20; i++) {
        const v = i * .94 + (row % 2) * .41;
        soldier(side * (2.8 + v), .55 + row * .56, -14.2 - row * 1.06, i + row * 20);
      }
      for (let i = 0; i < 15; i++) {
        const z = -11.1 + i * 1.36;
        if (side === 1 && z > -5.15 && z < -.75) continue; // 东门通路
        soldier(side * (15.9 + row * 1.05), row * .54, z, i + row * 15);
      }
    }
    ranks.commit();
  }

  private drawFire() {
    const fire = this.fire!;
    fire.reset();
    for (let i = 0; i < this.torches.length; i++) {
      const { x, y, z, delay } = this.torches[i];
      const k = ease((this.age - delay) * 5);
      if (k <= 0) continue;
      const sway = Math.sin(i + this.time * 8);
      const h = k * (.29 + .058 * sway);
      fire.push(x, y + h * .5, z, .115, h * .54, .115, 0xff6719, 0xffac2e);
      fire.push(x + .055 * sway, y + h, z, .069, h * .52, .069, 0xffce56, 0xfff7ad);
    }
    fire.commit();
  }

  update(dt: number, f: Foe | undefined, stage: TieZhenBossIntro) {
    this.time += dt;
    this.refrain -= dt;
    if (this.breached) {
      const tick = Math.floor(this.age * 18);
      this.age += dt;
      if (tick !== Math.floor(this.age * 18) || !this.fire?.activeCount) this.drawFire();
    }
    if (this.dirty) {
      for (const w of this.walls) if (w.age >= 0) w.age += dt;
      this.drawWalls();
    }
    const charging = f?.atk === 'tigerCharge' && f.st === 'windup';
    this.projected = charging && f.phase >= 2 ? this.trace(f) : undefined;
    if (charging) {
      const beat = Math.min(2, Math.floor(3 * f.t / Math.max(.01, f.dur)));
      if (beat > this.lastBeat) {
        this.lastBeat = beat;
        stage.chargeBeat(beat);
        this.refrain = .22;
        if (PADD) fxRing(f.pos.clone().setY(.08), 0xffbc59, 1.2 + beat * .36, { life: .29, width: .09 });
      }
    } else this.lastBeat = -1;
    const armed = !!f && f.phase >= 2;
    if (!armed && !this.armed) return;
    this.armed = armed;
    this.gold.reset();
    if (armed) for (const w of this.walls) {
      if (!w.s.on) continue;
      const focus = this.projected === w;
      const pulse = focus ? clamp(this.refrain / .22) : 0;
      const color = focus ? (pulse > .36 ? 0xffffca : 0xffbd38) : 0xe97d2f;
      const width = focus ? .084 + pulse * .05 : .035;
      for (const u of [-1.64, 0, 1.64]) {
        const x = w.s.x + (w.side ? 0 : u), z = w.s.z + (w.side ? u : 0);
        this.gold.push(x, .84, z, w.side ? .46 : width, .81, w.side ? width : .46, color);
        if (focus) this.gold.push(x, 1.85 + pulse * .22, z, .11, .16, .11, color);
      }
    }
    this.gold.commit();
  }

  camera(p: BossIntroCamPose, skip: boolean) {
    if (skip) this.first = false;
    if (!this.revealing) return;
    const k = ease(this.age / .54) * (1 - ease((this.age - 1.28) / .92));
    p.base.y -= 2.2 * k; p.base.z += 4.6 * k;
    p.look.z -= 2.8 * k; p.look.y += .86 * k; p.fov += 10 * k;
  }

  dispose() {
    for (const w of this.walls) w.s.on = false;
    this.stone.dispose(); this.gold.dispose(); this.ranks?.dispose(); this.fire?.dispose();
  }
}

/** 谢渊的首场熄灯可跳，同一次战斗里的黑白二子及所有预警始终可读。 */
export class ChessCourt {
  private time = -1;
  private snuffed = 0;
  private repeat = false;
  private dawn = -1;
  private morning: Mood;
  private ash = 0;
  private nextEmber = 0;
  private fade = 0;

  constructor(
    readonly lamps: XieYuanBossIntro, private night: Mood, private playOnce: FirstPlay,
    private showMood: typeof applyMood = applyMood,
  ) {
    this.morning = {
      ...night, sky: true, bg: 0xffddab, fog: 0xf6d7b1, fogD: night.fogD * .82,
      skyHor: 0xffce85, skyMid: 0xd9ada0, skyTop: 0x677aa5, skyDisc: [-.35, .16, -.92],
      skyDiscCol: [1, .81, .54], hemiSky: 0xffeed2, hemiGround: 0x886c66, hemiI: 1.34,
      moon: 0xffbf80, moonI: 1.54, key: 0xffe2bb, keyI: 1.23, mist: 0xffcf99,
    };
  }

  get dark() { return this.time >= 0 && this.snuffed === this.lamps.lampCount && this.dawn < 0; }
  get dawnProgress() { return this.dawn < 0 ? 0 : ease(this.dawn / 2.35); }
  get reentry() { return this.repeat; }
  get started() { return this.time >= 0; }
  get revealing() { return this.started && this.snuffed < this.lamps.lampCount; }
  get sunrise() { return this.dawn >= 0 && this.dawn < 2.35; }

  extinguish() {
    if (this.started || this.dawn >= 0) return;
    this.repeat = !this.playOnce('shift');
    this.time = 0;
    this.update(0, this.repeat);
  }

  victory() {
    if (this.dawn >= 0) return;
    this.dawn = this.playOnce('finale') ? 0 : 2.35;
    if (this.dawn === 0) cue('bladeRing', .54);
    this.update(0, true);
  }

  update(dt: number, skip: boolean) {
    if (!this.started && this.dawn < 0) return;
    this.time += dt;
    const rush = skip || this.repeat || this.dawn >= 0;
    const target = rush ? this.lamps.lampCount : Math.min(this.lamps.lampCount, Math.floor(this.time / .182) + 1);
    while (this.snuffed < target) this.lamps.snuff(this.snuffed++, !rush);
    if (this.dawn < 0) return;
    if (this.fade === 1) return;
    this.dawn = skip && dt > 0 ? 2.35 : this.dawn + dt;
    this.fade = this.dawnProgress;
    this.showMood(this.night, this.morning, this.fade);
    this.nextEmber -= dt;
    if (PADD && this.nextEmber <= 0 && this.dawn < 2.1) {
      this.nextEmber = .08;
      const x = (this.ash++ * 7 % 19) - 9;
      fxEmbers(V3(x, .34, -10 + this.fade * 15), 0xffdb9a, 5, { r: 2.1, up: 1.2, life: 1.4 });
    }
  }

  dispose() {
    if (this.dawn >= 0) this.showMood(this.night);
  }
}

/** 首遇挂在 BossIntroSystem 上的实景继续使用。重试只造场地，不造替身、礼兵、登场相机。 */
export class NorthBattle {
  readonly walls?: ForgeWalls;
  readonly chess?: ChessCourt;
  private terrace?: TieZhenBossIntro;
  private own?: XieYuanBossIntro | TieZhenBossIntro;

  constructor(ctx: BossIntroMountCtx, night: Mood, playOnce: FirstPlay, refresh: () => void) {
    if (ctx.roomId === 'nr3_boss_forge') {
      const current = TieZhenBossIntro.stages.get(ctx.root);
      this.terrace = current ?? new TieZhenBossIntro();
      if (!current) { this.own = this.terrace; this.own.mount(ctx, true); }
      this.walls = new ForgeWalls(ctx.root, ctx.solids, refresh, playOnce);
    } else if (ctx.roomId === 'nr4_boss_board') {
      const current = XieYuanBossIntro.stages.get(ctx.root);
      const stage = current ?? new XieYuanBossIntro();
      if (!current) { this.own = stage; stage.mount(ctx, true); refresh(); }
      this.chess = new ChessCourt(stage, night, playOnce);
    }
    // 固定图的 B 落在高台内，跳过登场的重试从同一个交战落点起步。
    if (this.own && ctx.grid?.sp.fixed) {
      const at = this.terrace ? TIEZHEN_LAND_POS : XIEYUAN_STAND_POS;
      ctx.grid.sp.fixed.boss = [at[0], at[2]];
    }
  }

  get shiftActive() { return !!(this.walls?.revealing || this.chess?.revealing); }

  update(dt: number, f: Foe | undefined, skip: boolean) {
    this.own?.updateWatcher(dt, null, false);
    if (this.terrace) this.walls?.update(dt, f, this.terrace);
    this.chess?.update(dt, skip);
  }

  dispose() {
    this.walls?.dispose();
    this.chess?.dispose();
    this.own?.dispose();
  }
}
