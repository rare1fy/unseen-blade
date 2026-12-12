// 谢渊的暗棋从合围一直持续到战败。保留实时骨骼、装备和受击动作，
// 只揭示听到的局部地面。毒雾沿用定时消散的规则。
import * as THREE from 'three';
import { V3 } from '../engine/world';
import {
  HEARD, HEARDU,
  heardBegin, heardPing, heardKeepVisible, heardSnuffOutside, heardAll, heardUpdate, heardEnd,
} from '../look/heardWorld';
import { brazierFlames } from './prologue';
import { PLAY } from '../scenes/props';
import { cue } from '../../audio/cues';
import { audio } from '../../audio/audio';
import { isBoss, type Foe, type Arrow } from './enemy';
import { GroundBlow } from './foes/r45_ai';
import type { TeleShape } from './tele';

export type LightsOutTheme = 'chess' | 'venom';

const BLACKOUT_DUR = 0.42;
const RETURN_AT = 8.70;
const TOTAL_DUR = 9.55;

// ================================================================== Single-draw Voxel Square-Line Warning Layer (WebGL1-safe)

const MAX_QUADS = 1024;
class VoxelWarnLayer {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private col: Float32Array;
  private geo: THREE.BufferGeometry;
  private mat: THREE.ShaderMaterial;
  private count = 0;

  constructor() {
    this.pos = new Float32Array(MAX_QUADS * 4 * 3);
    this.col = new Float32Array(MAX_QUADS * 4 * 3);
    const idx = new Uint16Array(MAX_QUADS * 6);
    for (let i = 0; i < MAX_QUADS; i++) {
      const vb = i * 4, ib = i * 6;
      idx[ib] = vb; idx[ib + 1] = vb + 2; idx[ib + 2] = vb + 1;
      idx[ib + 3] = vb; idx[ib + 4] = vb + 3; idx[ib + 5] = vb + 2;
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo.setDrawRange(0, 0);

    // Alpha = 0.91 -> blazingly clear bright voxel square-line warnings in the dark!
    this.mat = new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vC; void main(){ vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 0.91); }',
      vertexColors: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.renderOrder = 6;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.userData.noBatch = true;
  }

  begin() { this.count = 0; }

  private quad(
    x0: number, z0: number,
    x1: number, z1: number,
    x2: number, z2: number,
    x3: number, z3: number,
    y: number, hex: number,
  ) {
    if (this.count >= MAX_QUADS) return;
    const r = ((hex >> 16) & 255) / 255;
    const g = ((hex >> 8) & 255) / 255;
    const b = (hex & 255) / 255;
    let o = this.count * 12;
    this.pos[o] = x0; this.pos[o + 1] = y; this.pos[o + 2] = z0;
    this.pos[o + 3] = x1; this.pos[o + 4] = y; this.pos[o + 5] = z1;
    this.pos[o + 6] = x2; this.pos[o + 7] = y; this.pos[o + 8] = z2;
    this.pos[o + 9] = x3; this.pos[o + 10] = y; this.pos[o + 11] = z3;
    for (let k = 0; k < 4; k++) {
      this.col[o + k * 3] = r;
      this.col[o + k * 3 + 1] = g;
      this.col[o + k * 3 + 2] = b;
    }
    this.count++;
  }

  /** Axis-aligned square frame centered at (cx, cz) with half-side r and bar width w */
  squareFrame(cx: number, cz: number, r: number, w: number, hex: number, y = 0.08) {
    if (r <= 0.08) return;
    const x0 = cx - r, x1 = cx + r, z0 = cz - r, z1 = cz + r;
    this.quad(x0, z0, x1, z0, x1, z0 + w, x0, z0 + w, y, hex);
    this.quad(x0, z1 - w, x1, z1 - w, x1, z1, x0, z1, y, hex);
    this.quad(x0, z0 + w, x0 + w, z0 + w, x0 + w, z1 - w, x0, z1 - w, y, hex);
    this.quad(x1 - w, z0 + w, x1, z0 + w, x1, z1 - w, x1 - w, z1 - w, y, hex);
  }

  /** Oriented rectangular frame starting at (ox, oz) along yaw, length len, width width */
  rectFrame(ox: number, oz: number, yaw: number, len: number, width: number, barW: number, hex: number, prog = 0, progHex = 0xfff8dc, y = 0.08) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = fz, rz = -fx;
    const hw = width * 0.5;
    const pt = (along: number, side: number): [number, number] => [ox + fx * along + rx * side, oz + fz * along + rz * side];
    const bar = (a0: number, s0: number, a1: number, s1: number, c: number) => {
      const p0 = pt(a0, s0), p1 = pt(a1, s0), p2 = pt(a1, s1), p3 = pt(a0, s1);
      this.quad(p0[0], p0[1], p1[0], p1[1], p2[0], p2[1], p3[0], p3[1], y, c);
    };
    // 4 crisp bright border bars
    bar(0, -hw, len, -hw + barW, hex);
    bar(0, hw - barW, len, hw, hex);
    bar(0, -hw + barW, barW, hw - barW, hex);
    bar(len - barW, -hw + barW, len, hw - barW, hex);
    // Stepped cross-bar progress front advancing along the lane!
    if (prog > 0.04) {
      const pStep = Math.floor(Math.min(0.99, prog) * 8) / 8;
      const front = Math.max(barW, len * pStep);
      bar(front - barW * 1.4, -hw + barW, front, hw - barW, progHex);
    }
  }

  /** 棋线、扇面、落子与可跳的低波分别保持真实形状，不能把圆的四角误报成危险区域。 */
  arc(x: number, z: number, radius: number, width: number, color: number, yaw = 0, half = Math.PI) {
    if (radius < .08) return;
    const r = Math.max(0, radius - width), n = Math.ceil(32 * half / Math.PI);
    for (let i = 0; i < n; i++) {
      const a = yaw - half + 2 * half * (i / n), b = yaw - half + 2 * half * ((i + 1) / n);
      const ax = Math.sin(a), az = Math.cos(a), bx = Math.sin(b), bz = Math.cos(b);
      this.quad(x + r * ax, z + r * az, x + radius * ax, z + radius * az,
        x + radius * bx, z + radius * bz, x + r * bx, z + r * bz, .083, color);
    }
  }

  drawShape(s: TeleShape, x: number, z: number, yaw: number, p: number, hot: boolean, low: boolean, theme: LightsOutTheme) {
    const outerCol = hot ? 0xffffff : low ? (theme === 'venom' ? 0x62ff9e : 0xffe678) : 0xff6a3c;
    const innerCol = hot ? 0xfff8dc : 0xffe484;
    const bw = hot ? 0.16 : 0.12;
    if (s.k === 'rect' || s.k === 'line') {
      const w = s.k === 'rect' ? s.w : 0.24;
      this.rectFrame(x, z, yaw, s.len, w, bw, outerCol, p, innerCol);
    } else if (s.k === 'circle') {
      const cx = x + Math.sin(yaw) * s.ahead, cz = z + Math.cos(yaw) * s.ahead;
      this.arc(cx, cz, s.r, bw, outerCol);
      const stepP = Math.floor(Math.max(0.05, Math.min(0.99, p)) * 6) / 6;
      this.arc(cx, cz, s.r * stepP, .08, innerCol);
    } else if (s.k === 'ring') {
      this.arc(x, z, s.r1, bw, outerCol);
      this.arc(x, z, s.r0, .10, innerCol);
    } else if (s.k === 'cone') {
      this.arc(x, z, s.r, bw, outerCol, yaw, s.half);
      this.arc(x, z, s.r * p, .08, innerCol, yaw, s.half);
      for (const sign of [-1, 1]) this.rectFrame(x, z, yaw + sign * s.half, s.r, bw, bw * .5, outerCol);
    }
  }

  /** Small glowing voxel square marker for flying arrows / venom orbs / Go bolts */
  projectileMarker(x: number, z: number, hex: number) {
    this.squareFrame(x, z, 0.34, 0.11, hex, 0.11);
  }

  flush() {
    if (this.count === 0) { this.mesh.visible = false; return; }
    this.mesh.visible = true;
    this.geo.setDrawRange(0, this.count * 6);
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}

// ================================================================== LightsOutReversal Controller

interface SavedLight {
  kind: 'key' | 'sky' | 'lamp';
  l: THREE.Light;
  i: number;
  d: number;
  fire: THREE.Mesh[];
}

export class LightsOutReversal {
  active = true;
  t = 0;
  readonly theme: LightsOutTheme;

  private rcx: number;
  private rcz: number;
  private savedLights: SavedLight[] = [];
  private warns: VoxelWarnLayer;
  private phase: 'blackout' | 'heard' | 'returning' = 'blackout';
  private lastFootPos = V3();
  private footPingT = 0;
  private soundPingT = 0;
  private disposed = false;

  constructor(
    root: THREE.Object3D,
    lights: THREE.Object3D,
    theme: LightsOutTheme,
    heroPos: THREE.Vector3,
    private readonly repeat = false,
  ) {
    this.theme = theme;
    this.rcx = (PLAY.x0 + PLAY.x1) * 0.5;
    this.rcz = (PLAY.z0 + PLAY.z1) * 0.5;
    this.lastFootPos.copy(heroPos);

    // 暗棋仍可操作，首帧即点亮刘白和正在出招的敌人。
    heardBegin(this.rcx, this.rcz, false);
    HEARD.rise = 16;
    HEARDU.uHeardGlow.value = 0.75;
    if (theme === 'chess') HEARDU.uHeardAmbience.value = .16;
    HEARDU.uHeardSky.value = 0;
    HEARDU.uHeardFar.value = -1;
    HEARDU.uHeardHero.value.set(0, 0, 0);

    // 2. Kill moon / key light & room lamps immediately
    lights.updateMatrixWorld(true);
    lights.traverse(o => {
      const dl = o as THREE.DirectionalLight;
      const pl = o as THREE.PointLight;
      if (dl.isDirectionalLight && dl.castShadow) {
        this.savedLights.push({ kind: 'key', l: dl, i: dl.intensity, d: 0, fire: [] });
        dl.intensity = 0;
      } else if (dl.isDirectionalLight || (o as THREE.HemisphereLight).isHemisphereLight) {
        this.savedLights.push({ kind: 'sky', l: dl, i: dl.intensity, d: 0, fire: [] });
        dl.intensity *= 1.85;
      } else if (pl.isPointLight && !pl.userData.pad && pl.distance > 0.05 && pl.intensity > 0.01) {
        const fire = brazierFlames(pl) ?? [];
        this.savedLights.push({ kind: 'lamp', l: pl, i: pl.intensity, d: pl.distance, fire });
        pl.distance = 0.01;
        for (const f of fire) f.visible = false;
      }
    });

    this.warns = new VoxelWarnLayer();
    root.add(this.warns.mesh);

    if (!repeat) {
      cue('snowWind', 0.95);
      audio.tone(52, 0.35, { to: 24, gain: 0.70 });
    }
  }

  get stage(): 'blackout' | 'heard' | 'returning' { return this.phase; }

  update(dt: number, heroPos: THREE.Vector3, foes: Foe[], arrows: Arrow[]) {
    if (!this.active || this.disposed) return;
    this.t += dt;
    const t = this.t;

    // 1. Phase A: True Blackout (0.00 - 0.42 s)
    if (this.theme === 'venom' && t < BLACKOUT_DUR) {
      this.phase = 'blackout';
      HEARDU.uHeardHero.value.set(0, 0, 0);
      this.warns.begin();
      this.warns.flush();
      if (HEARD.on) heardUpdate(dt);
      return;
    }

    // Enter Phase B: Her Heard Domain wakes up!
    if (this.phase === 'blackout') {
      this.phase = 'heard';
      HEARDU.uHeardHero.value.set(heroPos.x, heroPos.z, 1.45);
      // Crisp confident sound-ring sweeps out from her feet + sharp blade resonance
      heardPing(heroPos.x, heroPos.z, { max: 4.4, speed: 26, line: 1.0, bold: true, late: 0 });
      if (!this.repeat) cue('bladeRing', 0.78);
      this.lastFootPos.copy(heroPos);
      this.footPingT = 0.32;
      this.soundPingT = 0.05;
    }

    // Enter Phase C: Sweeping back to normal vision (8.70 - 9.55 s)
    if (this.theme === 'venom' && t >= RETURN_AT && this.phase === 'heard') {
      this.phase = 'returning';
      this.warns.begin();
      this.warns.flush();
      HEARD.rise = 28;
      heardPing(heroPos.x, heroPos.z, { max: 42, speed: 34, line: 0.9, bold: true, late: 1, chunk: 4 });
      heardAll(3);
      cue('snowWind', 0.55);
    }

    if (this.phase === 'returning') {
      const k = Math.max(0, Math.min(1, (t - RETURN_AT) / (TOTAL_DUR - RETURN_AT)));
      const q = Math.floor(k * 4) / 4;
      HEARDU.uHeardSky.value = q;
      HEARDU.uHeardFar.value = q > 0.25 ? 1e4 : -1;
      for (const s of this.savedLights) {
        if (s.kind === 'key') s.l.intensity = s.i * q;
        else if (s.kind === 'sky') s.l.intensity = s.i * (1.85 + (1 - 1.85) * q);
        else if (s.kind === 'lamp') {
          const pl = s.l as THREE.PointLight;
          pl.distance = q >= 0.5 ? s.d : 0.01;
          for (const f of s.fire) f.visible = q >= 0.5;
        }
      }
      if (HEARD.on) heardUpdate(dt);
      if (t >= TOTAL_DUR) this.dispose();
      return;
    }

    // ---- Phase B Active Loop: Foot Circle + Sound Sources + Glowing Voxel Foes + Bright Voxel Warnings ----
    HEARDU.uHeardHero.value.set(heroPos.x, heroPos.z, 1.45);

    // Keep ONLY a crisp square ring around her feet + patches where sounds occur
    const moved = Math.hypot(heroPos.x - this.lastFootPos.x, heroPos.z - this.lastFootPos.z);
    this.footPingT -= dt;
    if (moved >= 0.85 || this.footPingT <= 0) {
      this.lastFootPos.copy(heroPos);
      this.footPingT = 0.42;
      heardSnuffOutside(heroPos.x, heroPos.z, 4.5);
      heardPing(heroPos.x, heroPos.z, { max: 4.2, speed: 28, line: 0.65, late: 0 });
    }

    // Periodic sound pings at active enemies & sounding hazard sources so sound points light up small square tiles
    this.soundPingT -= dt;
    const doSoundPing = this.soundPingT <= 0;
    if (doSoundPing) this.soundPingT = 0.48;

    // Footsteps and casting hands make separate sound fronts. Their real actor
    // meshes keep the original pose, equipment, hit tint and visibility state.
    for (const f of foes) {
      if (f.st === 'dead') continue;
      if (doSoundPing) {
        const windup = f.st === 'windup';
        heardPing(f.pos.x, f.pos.z, {
          max: isBoss(f) ? 3.1 : 2.15, speed: windup ? 29 : 19, line: windup ? 1 : .65, late: 0, bold: windup,
        });
      }
    }

    // Build crisp bright voxel square-line warnings (1 merged draw call!)
    this.warns.begin();

    // Empowered hero foot square ring (crisp pale gold / ice-cyan — "her domain")
    const heroPulseR = 1.15 + 0.35 * (Math.floor(((t * 2.2) % 1) * 4) / 4);
    this.warns.squareFrame(heroPos.x, heroPos.z, heroPulseR, 0.085, this.theme === 'chess' ? 0xc8e4ff : 0xffe896, 0.07);

    // 1. Enemy melee/cast telegraphs
    for (const f of foes) {
      if (f.st === 'dead') continue;
      if (f.tele && !f.tele.done && f.st === 'windup') {
        const p = f.dur > 0 ? Math.max(0, Math.min(1, f.t / f.dur)) : 0.5;
        this.warns.drawShape(f.tele.s, f.telePos.x, f.telePos.z, f.teleYaw, p, f.tele.hot > 0.3, false, this.theme);
      }
      for (const extra of f.extra) {
        if (!extra.t.done && f.st === 'windup') {
          this.warns.drawShape(extra.t.s, f.telePos.x, f.telePos.z, f.teleYaw + extra.dy, f.t / Math.max(.01, f.dur), extra.t.hot > .3, false, this.theme);
        }
      }
      // Subtle bright square base marker under each boss/foe
      this.warns.squareFrame(f.pos.x, f.pos.z, isBoss(f) ? 0.92 : 0.62, 0.08, this.theme === 'chess' ? 0xff7852 : 0x62ff9e, 0.065);
    }

    // 2. GroundBlow warnings (Xie Yuan's chessboard lanes & dual stones), Shockwaves, LowPoisonTides, & hostile projectiles
    for (const a of arrows) {
      if (a.dead) continue;
      if (a instanceof GroundBlow) {
        if (!a.live) continue;
        const ar = a.area;
        const gb = a as unknown as { t?: number; delay?: number; fill?: number };
        const p = gb.fill ? Math.max(0, Math.min(1, ((gb.t ?? 0) - (gb.delay ?? 0)) / gb.fill)) : 0.5;
        this.warns.drawShape(ar.s, ar.x, ar.z, ar.yaw, p, p > 0.82, ar.low, this.theme);
        if (doSoundPing) heardPing(ar.x, ar.z, { max: 1.8, speed: 20, line: 0.7, late: 0 });
        continue;
      }
      // Expanding Shockwave or LowPoisonTide ring (both store r0, r1, dur, t on the Arrow instance)
      const ring = a as unknown as { r0?: number; r1?: number; dur?: number; t?: number; p: THREE.Vector3 };
      if (typeof ring.r0 === 'number' && typeof ring.r1 === 'number' && typeof ring.dur === 'number' && typeof ring.t === 'number') {
        const k = Math.max(0, Math.min(1, ring.t / Math.max(0.01, ring.dur)));
        const rr = ring.r0 + (ring.r1 - ring.r0) * k;
        const ringCol = this.theme === 'venom' ? 0x6effa6 : 0xffe880;
        this.warns.arc(ring.p.x, ring.p.z, rr + .35, .16, ringCol);
        this.warns.arc(ring.p.x, ring.p.z, rr - .35, .07, 0xffffff);
        continue;
      }
      // Hostile flying projectiles (VenomOrb, GoPieceBolt, Arrows)
      if (!a.friendly) {
        this.warns.projectileMarker(a.p.x, a.p.z, this.theme === 'venom' ? 0x80ffb0 : 0xffe880);
      }
    }

    this.warns.flush();
    if (HEARD.on) {
      heardUpdate(dt);
      heardKeepVisible(heroPos.x, heroPos.z, 1.55);
      for (const f of foes) if (f.st !== 'dead') {
        heardKeepVisible(f.pos.x, f.pos.z, isBoss(f) ? 1.8 : 1.35);
      }
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.active = false;
    this.warns.dispose();
    for (const s of this.savedLights) {
      s.l.intensity = s.i;
      if (s.kind === 'lamp') {
        (s.l as THREE.PointLight).distance = s.d;
        for (const f of s.fire) f.visible = true;
      }
    }
    this.savedLights.length = 0;
    if (HEARD.on) heardEnd();
  }
}
