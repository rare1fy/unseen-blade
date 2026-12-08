// 12-05 美术专项 T6：灭灯反转桥段（仅两处写好的首领桥段，不改任何数值，非常驻机制）
//   1. 北四 · 谢渊「灭灯暗棋」（33% 血暗棋劫争阶段）
//   2. 北二 · 殷毒「漫谷毒雾」（30% 血翻倒丹炉漫谷毒潮阶段）
// 流程（约 9.5 秒）：
//   0.00–0.42 s：灯灭 / 雾起，画面真正黑掉（heardBegin 全黑 + 熄灭主光与场景火灯）
//   0.42–8.70 s：切进她听到的世界——脚下一圈与有声音处显出体素地块，所有敌人化作极高对比的亮色体素人形
//               （哪怕隐入毒雾也一览无余），所有预警（棋线剑阵、落子、毒潮、震波、飞箭）化作比平时更清晰的亮色方块线，
//               她脚下带清亮金白声纹方环：传达「别人看不见，她听得见，这一段她更强」。
//   8.70–9.50 s：大方环扫回全场地，天光、主光、场景灯火分四级恢复，平滑回到正常画面。
import * as THREE from 'three';
import { V3 } from '../engine/world';
import {
  HEARD, HEARDU,
  heardBegin, heardPing, heardSnuffOutside, heardAll, heardUpdate, heardEnd,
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

type BoxSpec = [number, number, number, number, number, number, 0 | 1 | 2]; // x0 y0 z0 x1 y1 z1, role (0=body, 1=accent/head/weapon, 2=limb)

// Chunky orthogonal voxel warrior/boss silhouette (strictly axis-aligned, hard dark outline shell + blazing bright core)
const FOE_BOXES: BoxSpec[] = [
  // Legs
  [-0.22, 0.00, -0.11, -0.04, 0.72, 0.11, 2],
  [ 0.04, 0.00, -0.11,  0.22, 0.72, 0.11, 2],
  // Torso / Robe
  [-0.32, 0.70, -0.16,  0.32, 1.34, 0.16, 0],
  // Broad shoulders
  [-0.44, 1.16, -0.14,  0.44, 1.36, 0.14, 1],
  // Arms
  [-0.50, 0.66, -0.11, -0.32, 1.24, 0.11, 2],
  [ 0.32, 0.66, -0.11,  0.50, 1.24, 0.11, 2],
  // Head
  [-0.18, 1.38, -0.18,  0.18, 1.72, 0.18, 1],
  // Weapon held forward (+Z)
  [ 0.34, 0.88,  0.08,  0.44, 0.98, 1.12, 1],
];

const BOSS_EXTRA: BoxSpec[] = [
  // Wide ceremonial robe hem
  [-0.42, 0.08, -0.22,  0.42, 0.72, 0.22, 0],
  // Tall aristocratic crown / hat
  [-0.14, 1.72, -0.16,  0.14, 2.02, 0.16, 1],
  [-0.24, 1.72, -0.22,  0.24, 1.78, 0.22, 1],
];

function buildHeardFoeMesh(boss: boolean, theme: LightsOutTheme): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const boxes = boss ? [...FOE_BOXES, ...BOSS_EXTRA] : FOE_BOXES;
  const E = 0.048;

  const bodyHex = theme === 'chess' ? 0xff4230 : 0x38ff82;
  const limbHex = theme === 'chess' ? 0xe62e20 : 0x22d868;
  const accHex  = theme === 'chess' ? 0xfff098 : 0xf4ffa0;
  const cBody = new THREE.Color(bodyHex);
  const cLimb = new THREE.Color(limbHex);
  const cAcc  = new THREE.Color(accHex);
  const cOut  = new THREE.Color(0x090b12);

  const put = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: THREE.Color, flip = false) => {
    const b = pos.length / 3;
    for (let i = 0; i < 8; i++) {
      pos.push(i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0);
      col.push(c.r, c.g, c.b);
    }
    // Outward-facing CCW faces; `flip = true` turns the dark shell inside-out so FrontSide culling draws ONLY its crisp silhouette outline!
    for (const q of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]) {
      if (flip) idx.push(b + q[0], b + q[2], b + q[1], b + q[0], b + q[3], b + q[2]);
      else idx.push(b + q[0], b + q[1], b + q[2], b + q[0], b + q[2], b + q[3]);
    }
  };

  // Inverted back-face dark outline shell + crisp outward luminous voxel core (normal depth testing, zero occlusion!)
  for (const [x0, y0, z0, x1, y1, z1, role] of boxes) {
    put(x0 - E, Math.max(0, y0 - E), z0 - E, x1 + E, y1 + E, z1 + E, cOut, true);
    put(x0, y0, z0, x1, y1, z1, role === 1 ? cAcc : role === 2 ? cLimb : cBody, false);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);

  // Alpha = 0.91 -> exempt from heardWorld darkness mask (stays razor-bright even outside hero's foot ring!)
  const mat = new THREE.ShaderMaterial({
    vertexShader: 'varying vec3 vC; void main(){ vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uFlash;
      uniform float uGain;
      varying vec3 vC;
      void main() {
        float lum = max(vC.r, max(vC.g, vC.b));
        vec3 c = vC * uGain;
        // Windup flash brightens core cleanly while keeping two-tone body/accent contrast & hard dark outline crisp!
        if (lum > 0.12) c = mix(c, vec3(1.12, 1.08, 0.88), uFlash * 0.38);
        gl_FragColor = vec4(c, 0.91);
      }`,
    uniforms: {
      uFlash: { value: 0 },
      uGain: { value: 1.15 },
    },
    vertexColors: true,
    side: THREE.FrontSide,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.userData.noBatch = true;
  mesh.scale.setScalar(boss ? 1.24 : 1.05);
  return { mesh, mat };
}

// ================================================================== Single-draw Voxel Square-Line Warning Layer (WebGL1-safe)

const MAX_QUADS = 320;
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

  /** Draw a TeleShape as razor-sharp bright orthogonal voxel square/rect lines */
  drawShape(s: TeleShape, x: number, z: number, yaw: number, p: number, hot: boolean, low: boolean, theme: LightsOutTheme) {
    const outerCol = hot ? 0xffffff : low ? (theme === 'venom' ? 0x62ff9e : 0xffe678) : 0xff6a3c;
    const innerCol = hot ? 0xfff8dc : 0xffe484;
    const bw = hot ? 0.16 : 0.12;
    if (s.k === 'rect' || s.k === 'line') {
      const w = s.k === 'rect' ? s.w : 0.24;
      this.rectFrame(x, z, yaw, s.len, w, bw, outerCol, p, innerCol);
    } else if (s.k === 'circle') {
      const cx = x + Math.sin(yaw) * s.ahead, cz = z + Math.cos(yaw) * s.ahead;
      this.squareFrame(cx, cz, s.r, bw, outerCol);
      const stepP = Math.floor(Math.max(0.05, Math.min(0.99, p)) * 6) / 6;
      this.squareFrame(cx, cz, s.r * stepP, 0.09, innerCol, 0.09);
    } else if (s.k === 'ring') {
      this.squareFrame(x, z, s.r1, bw, outerCol);
      this.squareFrame(x, z, s.r0, 0.10, innerCol, 0.09);
    } else if (s.k === 'cone') {
      // Represent cone cleanly with an oriented bounding rect & stepped front bar
      const w = Math.min(s.r * 1.85, Math.max(1.8, s.r * Math.sin(s.half) * 2));
      this.rectFrame(x, z, yaw, s.r, w, bw, outerCol, p, innerCol);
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

interface TrackedFig {
  foe: Foe;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
}

export class LightsOutReversal {
  active = true;
  t = 0;
  readonly theme: LightsOutTheme;

  private rcx: number;
  private rcz: number;
  private savedLights: SavedLight[] = [];
  private figs = new Map<Foe, TrackedFig>();
  private warns: VoxelWarnLayer;
  private phase: 'blackout' | 'heard' | 'returning' = 'blackout';
  private lastFootPos = V3();
  private footPingT = 0;
  private soundPingT = 0;
  private disposed = false;

  constructor(
    private root: THREE.Object3D,
    private lights: THREE.Object3D,
    theme: LightsOutTheme,
    heroPos: THREE.Vector3,
  ) {
    this.theme = theme;
    this.rcx = (PLAY.x0 + PLAY.x1) * 0.5;
    this.rcz = (PLAY.z0 + PLAY.z1) * 0.5;
    this.lastFootPos.copy(heroPos);

    // 1. TRUE BLACKOUT: everything starts pitch black!
    heardBegin(this.rcx, this.rcz, false);
    HEARD.rise = 16;
    HEARDU.uHeardGlow.value = 0.75;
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

    // Crisp blackout audio snap
    cue('snowWind', 0.95);
    audio.tone(52, 0.35, { to: 24, gain: 0.70 });
  }

  get stage(): 'blackout' | 'heard' | 'returning' { return this.phase; }

  update(dt: number, heroPos: THREE.Vector3, foes: Foe[], arrows: Arrow[]) {
    if (!this.active || this.disposed) return;
    this.t += dt;
    const t = this.t;

    // 1. Phase A: True Blackout (0.00 - 0.42 s)
    if (t < BLACKOUT_DUR) {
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
      cue('bladeRing', 0.78);
      this.lastFootPos.copy(heroPos);
      this.footPingT = 0.32;
      this.soundPingT = 0.05;
    }

    // Enter Phase C: Sweeping back to normal vision (8.70 - 9.55 s)
    if (t >= RETURN_AT && this.phase === 'heard') {
      this.phase = 'returning';
      this.restoreFoes();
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

    // Sync bright luminous voxel figures for every live foe (even hidden/stealthed ones — she HEARS them!)
    const aliveSet = new Set<Foe>();
    for (const f of foes) {
      if (f.st === 'dead') continue;
      aliveSet.add(f);
      let tf = this.figs.get(f);
      if (!tf) {
        const built = buildHeardFoeMesh(isBoss(f), this.theme);
        this.root.add(built.mesh);
        tf = { foe: f, mesh: built.mesh, mat: built.mat };
        this.figs.set(f, tf);
      }
      // Hide dark original mesh so luminous voxel figure reads with zero double-image
      f.a.root.visible = false;
      const strideBob = Math.hypot(f.vel.x, f.vel.z) > 0.35 ? Math.abs(Math.sin(t * 10 + f.uid)) * 0.10 : Math.sin(t * 3 + f.uid) * 0.03;
      const windup = f.st === 'windup' || f.st === 'roar';
      tf.mesh.position.set(f.pos.x, f.pos.y + strideBob, f.pos.z);
      tf.mesh.rotation.set(windup ? -0.10 : f.st === 'strike' ? 0.16 : 0, f.yaw, 0);
      tf.mat.uniforms.uFlash.value = windup ? 0.55 + 0.45 * Math.sin(t * 28) : f.st === 'strike' ? 1.0 : 0;
      tf.mat.uniforms.uGain.value = isBoss(f) ? 1.22 : 1.08;
      if (doSoundPing) {
        heardPing(f.pos.x, f.pos.z, { max: isBoss(f) ? 2.4 : 1.7, speed: 20, line: 0.85, late: 0 });
      }
    }
    // Remove figures for dead/removed foes
    for (const [f, tf] of this.figs) {
      if (!aliveSet.has(f)) {
        f.a.root.visible = true;
        tf.mesh.removeFromParent();
        tf.mesh.geometry.dispose();
        tf.mat.dispose();
        this.figs.delete(f);
      }
    }

    // Build crisp bright voxel square-line warnings (1 merged draw call!)
    this.warns.begin();

    // Empowered hero foot square ring (crisp pale gold / ice-cyan — "her domain")
    const heroPulseR = 1.15 + 0.35 * (Math.floor(((t * 2.2) % 1) * 4) / 4);
    this.warns.squareFrame(heroPos.x, heroPos.z, heroPulseR, 0.085, this.theme === 'chess' ? 0xc8e4ff : 0xffe896, 0.07);

    // 1. Enemy melee/cast telegraphs
    for (const f of aliveSet) {
      if (f.tele && !f.tele.done && f.st === 'windup') {
        const p = f.dur > 0 ? Math.max(0, Math.min(1, f.t / f.dur)) : 0.5;
        this.warns.drawShape(f.tele.s, f.telePos.x, f.telePos.z, f.teleYaw, p, f.tele.hot > 0.3, false, this.theme);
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
        this.warns.squareFrame(ring.p.x, ring.p.z, rr, 0.18, ringCol, 0.09);
        this.warns.squareFrame(ring.p.x, ring.p.z, Math.max(0.3, rr - 0.35), 0.07, 0xffffff, 0.095);
        continue;
      }
      // Hostile flying projectiles (VenomOrb, GoPieceBolt, Arrows)
      if (!a.friendly) {
        this.warns.projectileMarker(a.p.x, a.p.z, this.theme === 'venom' ? 0x80ffb0 : 0xffe880);
      }
    }

    this.warns.flush();
    if (HEARD.on) heardUpdate(dt);
  }

  private restoreFoes() {
    for (const [f, tf] of this.figs) {
      f.a.root.visible = true;
      tf.mesh.removeFromParent();
      tf.mesh.geometry.dispose();
      tf.mat.dispose();
    }
    this.figs.clear();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.active = false;
    this.restoreFoes();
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
