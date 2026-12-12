// 剧情演出（act-20 / act-114 重构）：
//   - 所有镜头严格受 PLAY 安全边界约束（safeCam），绝不穿墙、不陷进屋檐/立柱；
//   - 六场头目登场差异化短演出（3.8~5.0s）：按主角当前站位自适应（绝不倒走），每位头目配专属视听记忆点；
//   - 四位三国名将（赵云/吕布/夏侯惇/陆逊）登场短演出（3.0s）；
//   - 据点断碑划名独立仪式过场（3.1s），取代旧版烟雾瞬移 + 假按攻击键。
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { Action } from '../actors/rig';
import { fxEmbers, fxGlow, fxSmoke, fxRing, fxSparks, trailSeg, fxImpact } from '../fx/fx';
import { fxBolt } from '../fx/skillFx';
import { addBlock } from '../fx/blocks';
import { shake, slowmo, hitstop } from '../engine/clock';
import { cue } from '../../audio/cues';
import { flashSky } from '../scenes/stage';
import { scenicBearingOf } from '../scenes/farHorizon';
import { PLAY } from '../scenes/props';
import { WALL_TALL } from '../asm/arena';
import { playDeath } from '../v2/death';
import { motionOf } from './ninjaAct';
import { resetWalk } from './heroWalk';
import { poseHeroWallVault, heroHandOnHiltPose, snowPuff } from './prologue';
import type { Foe, EKind } from './enemy';
import type { Timeline, CineShot, V } from './timeline';
import type { BattleActor } from '../bestiary/battle';

export interface CineHost {
  hero: { a: BattleActor; pos: THREE.Vector3 };
  /** a foe-shaped puppet in the scene (not a fighter: the cutscene moves and kills it) */
  puppet(kind: EKind, x: number, z: number, faceX: number, faceZ: number): Foe;
  clearPuppets(): void;
  /** a body of radius r stepping toward a spot is held off the walls and the props */
  hold?(p: THREE.Vector3, r: number): void;
}

/** Clamp a cutscene camera safely inside the room's walkable courtyard/hall bounds (never inside walls or below eye height) */
export function safeCam(pos: V, look: V, fov: number): { pos: V; look: V; fov: number } {
  const x = Math.max(PLAY.x0 + 1.0, Math.min(PLAY.x1 - 1.0, pos[0]));
  const y = Math.max(2.2, pos[1]);
  const z = Math.max(PLAY.z0 + 1.0, Math.min(PLAY.z1 + 10.5, pos[2]));
  return { pos: [x, y, z], look, fov };
}

/** the hero walks from a to b over dur seconds (zero-slide walk IK), facing the way she goes; held off walls and props */
function walker(h: CineHost, a: [number, number], b: [number, number], dur: number) {
  const sp = Math.min(1.95, Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(0.1, dur));
  return (t: number, dt: number) => {
    const p = h.hero.pos, m = motionOf(h.hero.a), dx = b[0] - p.x, dz = b[1] - p.z, d = Math.hypot(dx, dz);
    if (t < dur && d > 0.05) {
      const step = Math.min(d, sp * dt), was = p.clone();
      p.x += dx / d * step; p.z += dz / d * step; p.y = 0; h.hold?.(p, 0.42);
      const mx = p.x - was.x, mz = p.z - was.z, moved = Math.hypot(mx, mz);
      if (moved > 1e-4) {
        h.hero.a.yaw = Math.atan2(mx, mz);
        m.phase += (moved / 0.96) * Math.PI * 2;
      }
      m.run = 0.28;
    } else m.run = Math.max(0, m.run - dt * 4);
    h.hero.a.update(dt);
  };
}

/** fires burning across the field: embers, glow and smoke at fixed points, every frame */
function fires(pts: Array<[number, number]>) {
  let acc = 0;
  return (dt: number) => {
    acc += dt; if (acc < 0.045) return; acc = 0;
    for (const [x, z] of pts) for (let n = 0; n < 2; n++) {
      const p = V3(x + (Math.random() - 0.5) * 3.2, 0.25, z + (Math.random() - 0.5) * 3.2);
      fxGlow(p.clone().setY(0.5 + Math.random() * 0.6), Math.random() < 0.5 ? 0xff5a14 : 0xff8a24, 2.0 + Math.random() * 1.2, 0.35, 1.7);
      fxEmbers(p, 0xff8a2a, 3, { r: 0.8, up: 3.2, life: 1.3 });
      if (Math.random() < 0.3) fxSmoke(V3(x + 0.6, 2.2, z), 0x26221f, 1, { r: 1.0, spd: 1.2, up: 2.8, s: 1.3, life: 3.2, alpha: 0.5 });
    }
  };
}

/** Pure 3D voxel burst helper for boss / general intros */
function introBlocks(at: THREE.Vector3, colA: number, colB: number, n = 18, spd = 3.2, up = 2.6) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
    const r = 0.4 + Math.random() * 0.8;
    addBlock(at.clone().add(V3(Math.cos(a) * r, 0.25 + Math.random() * 0.9, Math.sin(a) * r)), {
      size: 0.09 + Math.random() * 0.09,
      v: V3(Math.cos(a) * spd * (0.6 + Math.random() * 0.6), up * (0.5 + Math.random() * 0.8), Math.sin(a) * spd * (0.6 + Math.random() * 0.6)),
      col: i % 2 ? colA : colB, bright: 1.5, life: 0.5 + Math.random() * 0.3, shrink: 0.55, drag: 1.4, grav: 2.2,
    });
  }
}

/** 开场 (debug / legacy burning field preview) */
export function openingShots(h: CineHost): CineShot[] {
  const F: Array<[number, number]> = [[-12, -14], [-4, -18], [7, -16], [14, -10], [-15, -4], [16, 2], [-9, -24], [10, -24]];
  const burn = fires(F);
  const flee: Foe[] = [];
  const fleeTick = (dt: number) => { for (const f of flee) { f.pos.z += dt * 3.2; f.pos.x += Math.sin(f.uid) * dt * 0.4; f.a.update(dt); } };
  const at0: [number, number] = [-3, 9], at1: [number, number] = [-1, 1], stop: [number, number] = [0, -2];
  let ambush: Foe[] = [];
  return [
    { dur: 6.5, ease: 'out', caption: { text: '中平元年 · 颍川', at: 1.2, hold: 3.2 },
      from: { pos: [6, 30, 34], look: [0, 0, -6], fov: 40 }, to: { pos: [4, 15, 20], look: [-1, 0.6, 0], fov: 38 },
      at: [[0, () => { h.clearPuppets(); flee.length = 0; for (let i = 0; i < 6; i++) { const f = h.puppet('hj_mob', -6 + i * 2.2 + (i % 2) * 0.8, -8 - (i % 3) * 3, 0, 20); f.a.setRunning(true); flee.push(f); } h.hero.pos.set(at0[0], 0, at0[1]); }]],
      tick: (t, dt) => { burn(dt); fleeTick(dt); walker(h, at0, at1, 6.5)(t, dt); } },
    { dur: 5, ease: 'linear',
      from: () => ({ pos: [h.hero.pos.x + 13, 5.2, h.hero.pos.z + 5] as V, look: [h.hero.pos.x, 0.9, h.hero.pos.z] as V, fov: 34 }),
      to: () => ({ pos: [h.hero.pos.x + 13, 5.2, h.hero.pos.z + 5] as V, look: [h.hero.pos.x, 0.9, h.hero.pos.z] as V, fov: 34 }),
      tick: (t, dt) => { burn(dt); fleeTick(dt); walker(h, at1, stop, 5)(t, dt); } },
    { dur: 4, from: { pos: [0, 8.5, 12.5], look: [0, 0.8, -2], fov: 36 }, to: { pos: [0, 7.8, 11.2], look: [0, 0.9, -2], fov: 36 },
      at: [[0, () => { const m = motionOf(h.hero.a); m.run = 0; h.hero.a.yaw = Math.PI; ambush = [h.puppet('hj_archer', -6, -5, 0, -2), h.puppet('hj_hound', 4.5, -6, 0, -2), h.puppet('hj_hound', 5.5, -4, 0, -2), h.puppet('hj_blade', 6.5, -6.5, 0, -2)]; }],
        [0.6, () => { fxRing(V3(-6, 0.05, -5), 0xf2f2ff, 2.4, { life: 1.2, width: 0.12, bright: 1.6 } as never); cue('exitChime', 0.4); }],
        [1.4, () => { fxRing(V3(5.2, 0.05, -5.4), 0xf2f2ff, 2.8, { life: 1.2, width: 0.12, bright: 1.6 } as never); cue('hound', 0.5); }],
        [2.3, () => { fxRing(V3(0, 0.05, -2), 0xf2f2ff, 1.4, { life: 0.9, width: 0.1, bright: 1.2 } as never); }]],
      tick: (_t, dt) => { burn(dt); fleeTick(dt); h.hero.a.update(dt); for (const f of ambush) f.a.update(dt); } },
    { dur: 4.2, from: { pos: [7, 7.5, 8], look: [1.5, 0.8, -3.5], fov: 38 },
      at: [[0.2, () => { trailSeg(V3(-6, 1.3, -5), V3(-1, 1.2, -2.6), 0xffd090, 0.08, { life: 0.3, bright: 2.2 }); cue('arrow', 0.8); }],
        [0.45, () => { h.hero.a.yaw = Math.atan2(-6, -3); fxSparks(V3(-1.1, 1.2, -2.6), 0xffffff, 10, 4); cue('dartHit', 0.8); cue('dartThrow', 0.6); }],
        [0.7, () => { for (const f of ambush.slice(1)) { f.a.setRunning(true); } }],
        [1.6, () => { h.hero.a.yaw = Math.atan2(5, -3); h.hero.a.play(new Action('rel', 0.42, 0.3)); cue('draw', 1); cue('parry', 0.9); slowmo(0.6, 0.25); shake(0.25); }],
        [1.75, () => { for (const f of ambush.slice(1)) { fxImpact(f.a.chest(), 0xfff0d0, 1.2, { stop: false }); void playDeath(f.a, { from: h.hero.pos.clone(), ratio: 2 }); } trailSeg(V3(-0.5, 1, -1.5), V3(5.5, 1, -5), 0xeaf8ff, 0.16, { life: 0.4, bright: 2.6, spark: 0.5 }); cue('cutHeavy', 1); }],
        [2.6, () => { const a = ambush[0]; void playDeath(a.a, { from: h.hero.pos.clone(), ratio: 2 }); trailSeg(V3(0, 1.2, -2), V3(-6, 1.2, -5), 0xc8d8ff, 0.08, { life: 0.3, bright: 2 }); cue('cut', 0.8); }]],
      tick: (t, dt) => { burn(dt); fleeTick(dt); h.hero.a.update(dt); for (const f of ambush.slice(1)) if (t > 0.7 && t < 1.7) { const d = V3(-f.pos.x, 0, -2 - f.pos.z); if (d.length() > 1.2) f.pos.addScaledVector(d.normalize(), dt * 7); f.a.yaw = Math.atan2(d.x, d.z); } for (const f of ambush) f.a.update(dt); } },
    { dur: 4.6, from: { pos: [-3, 4.4, 11.5], look: [0, 2.4, -24], fov: 40 }, to: { pos: [-2.6, 5.0, 13], look: [0, 3.0, -26], fov: 40 },
      at: [[0.2, () => { h.hero.a.yaw = Math.PI; h.hero.a.play(new Action('noto', 0.95, 0.64)); }], [0.8, () => cue('sheathe', 0.9)],
        [2.0, () => { flashSky(0.9); fxBolt(V3(2, 22, -34), V3(1, 3, -32), 0xc8b0ff, { width: 0.4, life: 0.35, bright: 0.6 }); }], [2.5, () => cue('thunder', 0.7)]],
      tick: (_t, dt) => { burn(dt); fleeTick(dt); h.hero.a.update(dt); for (const f of ambush) f.a.update(dt); } },
    { dur: 3.4, from: { pos: [0, 12, 16], look: [0, 0.6, -2], fov: 40 }, to: { pos: [0, 13, 18], look: [0, 0.6, -2], fov: 40 }, caption: { text: '不见刀', big: true, at: 0.2, hold: 2.0 },
      at: [[2.0, () => { cue('ultSlash', 0.8); shake(0.2); }]],
      tick: (_t, dt) => { burn(dt); h.hero.a.update(dt); } },
  ];
}

/**
 * act-114 六场头目差异化短演出（序章崔玄 / 石雷 / 阎虎 / 封寒 / 周默 / 终局崔玄）：
 *  - 主角只朝头目方向前迈 2m（已在近处则站定面朝头目，绝不背对倒走）；
 *  - 机位按主角↔头目连线动态取景，统一走 safeCam 绝不穿墙；
 *  - 每位头目各有专属气质表演与音效（不再全员统一大吼）。
 */
export function bossIntroShots(h: CineHost, boss: Foe, name: string, o: { prologue?: boolean } = {}): CineShot[] {
  const b = boss.pos.clone();
  const p0 = h.hero.pos.clone();

  // ---- act-157 / act-165 / act-174 / act-241: Prologue Cui Xuan IMMEDIATE 3D wall-vault on frame 0
  // Raised plaster wall (WALL_TALL = 3.50m + 4-cell coping + winter snow cap = 3.85m crest):
  // dramatic low-to-high framing on the snowy ridge -> coil & push-off -> true-gravity ballistic arc ->
  // zero-snap 3-point snow landing -> fluid rise into 3-4 measured footsteps toward Cui Xuan.
  if (o.prologue && boss.kind === 'cx_boss') {
    const wallX = PLAY.x0 - 0.35;
    const wallY = WALL_TALL + 0.35; // 3.85m exact snowy ridge top of raised plaster wall
    // Choose a clean open courtyard landing Z clear of the west-wall stone plinths (around z = -5.4), ~6.5m south-west of Cui Xuan
    const landZ = Math.max(PLAY.z0 + 5.6, Math.min(PLAY.z1 - 3.0, b.z + 6.0));
    const landPos = V3(Math.max(PLAY.x0 + 2.8, Math.min(b.x - 4.8, PLAY.x0 + 3.35)), 0, landZ);
    h.hold?.(landPos, 0.72);
    const landX = landPos.x;
    const lz = landPos.z;
    const standPos = V3(
      Math.min(b.x - 3.6, landX + 2.35),
      0,
      Math.max(PLAY.z0 + 3.6, Math.min(PLAY.z1 - 2.6, lz - 0.75)),
    );
    h.hold?.(standPos, 0.55);
    const vaultYaw = Math.atan2(landX - wallX, 0);
    const walkDx = standPos.x - landX;
    const walkDz = standPos.z - lz;
    const walkDist = Math.hypot(walkDx, walkDz);
    const faceBossYaw = Math.atan2(b.x - standPos.x, b.z - standPos.z);
    const walkYaw = walkDist > 1e-4 ? Math.atan2(walkDx, walkDz) : faceBossYaw;
    const angDiff = (a0: number, a1: number) => Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
    const faceHeroYaw = Math.atan2(standPos.x - b.x, standPos.z - b.z);
    let landed = false, leaped = false, walkStarted = false;

    // True ballistic flight off the 3.85m snowy crest (apex ~4.28m, crisp accelerating drop ~0.77s)
    const PERCH_DUR = 0.62;
    const V0Y = 4.6;
    const G_AIR = 24.5;
    const AIR_DUR = (V0Y + Math.sqrt(V0Y * V0Y + 2 * G_AIR * wallY)) / G_AIR;
    const SPLIT_U = 0.72; // Cut cleanly at 72% of flight from high crest camera to low ground-impact camera
    const AIR_A = AIR_DUR * SPLIT_U;
    const AIR_B = AIR_DUR * (1 - SPLIT_U);
    const LAND_DUR = 0.72;
    // Deliberate measured stride (~1.68 m/s trapezoidal cruise, strictly inside heroWalk zero-slide IK envelope <= 2.2 m/s)
    const WALK_DUR = Math.max(1.65, walkDist / 1.38);
    const RAMP_IN = 0.16, RAMP_OUT = 0.22;
    const TRAP_AREA = 1 - (RAMP_IN + RAMP_OUT) * 0.5;
    const walkProfile = (uRaw: number) => {
      const u = Math.max(0, Math.min(1, uRaw));
      let pos: number, spd: number;
      if (u < RAMP_IN) {
        spd = u / RAMP_IN;
        pos = (0.5 * u * u) / RAMP_IN;
      } else if (u < 1 - RAMP_OUT) {
        spd = 1;
        pos = 0.5 * RAMP_IN + (u - RAMP_IN);
      } else {
        const r = 1 - u;
        spd = r / RAMP_OUT;
        pos = TRAP_AREA - (0.5 * r * r) / RAMP_OUT;
      }
      return { pos: pos / TRAP_AREA, spd };
    };
    const spanX = landX - wallX;
    const airState = (uRaw: number) => {
      const u = Math.max(0, Math.min(1, uRaw));
      const ta = u * AIR_DUR;
      // Slight ease-out horizontally for crisp initial spring off the eaves + steepening drop into snow
      const xK = u * (1.16 - 0.16 * u);
      const x = wallX + spanX * xK;
      const y = Math.max(0, wallY + V0Y * ta - 0.5 * G_AIR * ta * ta);
      const vx = (spanX / AIR_DUR) * (1.16 - 0.32 * u);
      const vy = V0Y - G_AIR * ta;
      return { u, x, y, vx, vy };
    };

    // Shot 1A: Heroic low-to-high angle inside the yard framing the towering 3.85m snowy ridge with generous apex headroom
    const shotWallPerch: CineShot = {
      dur: PERCH_DUR + AIR_A, ease: 'inOut',
      from: safeCam([PLAY.x0 + 8.6, 3.60, lz + 6.2], [wallX + 0.65, wallY + 0.90, lz], 44),
      to: safeCam([PLAY.x0 + 7.8, 4.45, lz + 5.6], [wallX + 2.35, wallY + 0.95, lz], 43),
      at: [
        [0, () => {
          cue('snowWind', 0.65);
          // Cui Xuan starts back-turned gazing at the snowy hall, unarmed until PRO_CUIXUAN draw beat!
          boss.a.yaw = Math.PI;
          if (boss.a.bones.blade) boss.a.bones.blade.visible = false;
          if (boss.a.bones.fan) boss.a.bones.fan.visible = false;
          motionOf(h.hero.a).run = 0;
          h.hero.pos.set(wallX, 0, lz);
          h.hero.a.home.set(wallX, 0, lz);
          h.hero.a.off.set(0, wallY, 0);
          h.hero.a.yaw = vaultYaw;
          h.hero.a.root.position.set(wallX, wallY, lz);
          poseHeroWallVault(h.hero.a, 'perch', 0, { t: 0 });
          h.hero.a.root.position.set(wallX, wallY, lz);
        }],
      ],
      tick: (t, dt) => {
        const m = motionOf(h.hero.a);
        if (t < PERCH_DUR) {
          const u = t / PERCH_DUR;
          m.run = 0;
          h.hero.pos.set(wallX, 0, lz);
          h.hero.a.home.set(wallX, 0, lz);
          h.hero.a.off.set(0, wallY, 0);
          h.hero.a.yaw = vaultYaw;
          h.hero.a.update(dt);
          poseHeroWallVault(h.hero.a, 'perch', u, { t });
          h.hero.a.root.position.set(wallX, wallY, lz);
        } else {
          if (!leaped) {
            leaped = true;
            cue('whoosh', 0.72);
            snowPuff(V3(wallX + 0.18, wallY + 0.05, lz));
          }
          const st = airState(((t - PERCH_DUR) / AIR_A) * SPLIT_U);
          m.run = 0;
          h.hero.pos.set(st.x, 0, lz);
          h.hero.a.home.set(st.x, 0, lz);
          h.hero.a.off.set(0, st.y, 0);
          h.hero.a.yaw = vaultYaw;
          h.hero.a.update(dt);
          poseHeroWallVault(h.hero.a, 'leap', st.u, { t, vx: st.vx, vy: st.vy });
          h.hero.a.root.position.set(st.x, st.y, lz);
        }
        boss.a.yaw = Math.PI;
        boss.a.update(dt);
      },
    };

    // Shot 1B: HARD CUT to dynamic ground-level angle — generous drop headroom + keeps Liu Bai centered in the golden third while walking into standoff
    const shotWallLand: CineShot = {
      dur: AIR_B + LAND_DUR + WALK_DUR, ease: 'out',
      from: () => safeCam([landX + 5.0, 2.75, lz + 6.4], [h.hero.pos.x + 0.40, 1.32 + h.hero.a.off.y * 0.62, lz - 0.15], 42),
      to: () => safeCam([h.hero.pos.x + 3.8, 2.65, h.hero.pos.z + 5.6], [h.hero.pos.x + 0.65, 1.12, h.hero.pos.z - 0.35], 39),
      tick: (t, dt) => {
        const m = motionOf(h.hero.a);
        const totalT = PERCH_DUR + AIR_A + t;
        if (t < AIR_B) {
          const st = airState(SPLIT_U + (t / AIR_B) * (1 - SPLIT_U));
          m.run = 0;
          h.hero.pos.set(st.x, 0, lz);
          h.hero.a.home.set(st.x, 0, lz);
          h.hero.a.off.set(0, st.y, 0);
          h.hero.a.yaw = vaultYaw;
          h.hero.a.update(dt);
          poseHeroWallVault(h.hero.a, 'leap', st.u, { t: totalT, vx: st.vx, vy: st.vy });
          h.hero.a.root.position.set(st.x, st.y, lz);
        } else if (t < AIR_B + LAND_DUR) {
          if (!landed) {
            landed = true;
            resetWalk(h.hero.a);
            cue('land', 0.68); shake(0.12);
            snowPuff(V3(landX, 0.05, lz));
            fxRing(V3(landX, 0.06, lz), 0xeef4ff, 2.4, { life: 0.95, width: 0.09, bright: 1.4 } as never);
          }
          const u = (t - AIR_B) / LAND_DUR;
          // Turn cleanly onto the stride line as she rises so the ensuing footsteps go straight forward (zero crab-slide!)
          const turnK = u < 0.25 ? 0 : Math.min(1, (u - 0.25) / 0.67);
          const turnEase = turnK * turnK * (3 - 2 * turnK);
          // Stay strictly at m.run = 0 while stationary on snow; seed m.phase = PI/2 (g.ph = 0, left foot ahead matching coolIdle)
          m.run = 0;
          m.phase = Math.PI * 0.5;
          h.hero.pos.set(landX, 0, lz);
          h.hero.a.home.set(landX, 0, lz);
          h.hero.a.off.set(0, 0, 0);
          h.hero.a.yaw = vaultYaw + angDiff(vaultYaw, walkYaw) * turnEase;
          h.hero.a.update(dt);
          poseHeroWallVault(h.hero.a, 'land', u, { t: totalT });
          h.hero.a.root.position.set(landX, 0, lz);
        } else {
          if (!walkStarted) {
            walkStarted = true;
            m.phase = Math.PI * 0.5;
          }
          const u = Math.min(1, (t - (AIR_B + LAND_DUR)) / WALK_DUR);
          const { pos: posK, spd: spdUnit } = walkProfile(u);
          const prevX = h.hero.pos.x, prevZ = h.hero.pos.z;
          const x = landX + walkDx * posK;
          const z = lz + walkDz * posK;
          h.hero.pos.set(x, 0, z);
          h.hold?.(h.hero.pos, 0.42);
          h.hero.a.home.copy(h.hero.pos);
          h.hero.a.off.set(0, 0, 0);
          // Walk straight along stride direction (0° slip), then pivot smoothly toward Cui Xuan on the final slowing step
          const pivotK = u < 0.74 ? 0 : Math.min(1, (u - 0.74) / 0.26);
          const pivotEase = pivotK * pivotK * (3 - 2 * pivotK);
          h.hero.a.yaw = walkYaw + angDiff(walkYaw, faceBossYaw) * pivotEase;
          const moved = Math.hypot(h.hero.pos.x - prevX, h.hero.pos.z - prevZ);
          m.run = 0.30 * spdUnit;
          if (moved > 1e-5) m.phase += (moved / 0.98) * Math.PI * 2;
          h.hero.a.update(dt);
        }
        boss.a.yaw = Math.PI;
        boss.a.update(dt);
      },
    };

    // Shot 2: HARD CUT to reverse-angle aristocratic reveal — Cui Xuan hears her landing and slowly turns around (blade still hidden)
    const turnDiff = Math.atan2(Math.sin(faceHeroYaw - Math.PI), Math.cos(faceHeroYaw - Math.PI));
    const shotTurn: CineShot = {
      dur: 2.05, ease: 'inOut',
      from: safeCam([b.x + 3.5, 2.55, b.z + 4.4], [b.x - 0.35, 1.15, b.z + 0.35], 35),
      to: safeCam([b.x + 2.9, 2.35, b.z + 3.7], [b.x - 0.25, 1.15, b.z + 0.2], 33),
      caption: { text: name, at: 0.72, hold: 1.30 },
      at: [
        [0, () => {
          h.hero.pos.copy(standPos);
          h.hero.a.home.copy(standPos);
          h.hero.a.off.set(0, 0, 0);
          h.hero.a.root.position.copy(standPos);
          h.hero.a.yaw = faceBossYaw;
          motionOf(h.hero.a).run = 0;
        }],
        [0.28, () => {
          cue('snowWind', 0.52);
          fxRing(b.clone().setY(0.06), 0xf6d88a, 2.4, { life: 1.0, width: 0.1, bright: 1.4 } as never);
        }],
      ],
      tick: (t, dt) => {
        const u = Math.max(0, Math.min(1, (t - 0.24) / 0.88));
        const ease = u * u * (3 - 2 * u);
        boss.a.yaw = Math.PI + turnDiff * ease;
        motionOf(h.hero.a).run = 0;
        h.hero.a.update(dt);
        boss.a.update(dt);
      },
    };

    return [shotWallPerch, shotWallLand, shotTurn];
  }

  const toBoss = V3(b.x - p0.x, 0, b.z - p0.z);
  const dist = toBoss.length() || 1;
  const dir = toBoss.clone().divideScalar(dist);
  const stepDist = o.prologue
    ? (dist > 4.2 ? Math.min(2.2, dist - 3.6) : 0)
    : (dist > 5.0 ? Math.min(2.6, dist - 4.0) : 0);
  const p1: [number, number] = [p0.x + dir.x * stepDist, p0.z + dir.z * stepDist];
  const heroStart: [number, number] = [p0.x, p0.z];
  // perpendicular side vector preferring +z (toward the open front of the courtyard/hall)
  let nx = -dir.z, nz = dir.x;
  if (nz < 0) { nx = -nx; nz = -nz; }
  const walkDur = stepDist > 0.2 ? 1.8 : 0.9;
  const walkFn = stepDist > 0.2 ? walker(h, heroStart, p1, walkDur) : (_t: number, dt: number) => {
    motionOf(h.hero.a).run = 0;
    h.hero.a.yaw = Math.atan2(b.x - h.hero.pos.x, b.z - h.hero.pos.z);
    h.hero.a.update(dt);
  };
  let stepT = 0.25;

  // Dynamic side-on framing of both hero and boss (gentle scenic bias toward the region's signature far horizon)
  const scenicLoc = boss.kind === 'ly_boss' ? 'ly_road' : boss.kind === 'wl_boss' ? 'wl_dock' : boss.kind === 'xp_boss' ? 'xp_gate' : boss.kind === 'cx_boss' ? 'cx_court' : boss.kind === 'hj_boss' ? 'hj_temple' : null;
  const scPref = scenicBearingOf(scenicLoc);
  const scX = Math.sin(scPref.camAz), scZ = Math.cos(scPref.camAz);
  const sideFlip = (nx * scX + nz * scZ) < -0.15 ? -1 : 1;
  const sideShot = (sideDist: number, y: number, fov: number) => {
    const q = h.hero.pos;
    const mx = q.x * 0.35 + b.x * 0.65, mz = q.z * 0.35 + b.z * 0.65;
    const sd = sideDist * sideFlip;
    return safeCam([mx + nx * sd, y, mz + nz * sd + 2.2], [mx, 1.15, mz], fov);
  };

  // ---- Shot 1: Hero steps forward into the confrontation (with subtle snow/rain sound rings)
  const shot1: CineShot = {
    dur: walkDur, ease: 'out',
    from: () => {
      const q = h.hero.pos;
      return safeCam([q.x - dir.x * 6.2 + nx * 2.2, 5.4, q.z - dir.z * 6.2 + nz * 2.2], [b.x, 1.1, b.z], 38);
    },
    to: () => {
      const q = h.hero.pos;
      return safeCam([q.x - dir.x * 5.2 + nx * 3.0, 4.6, q.z - dir.z * 5.2 + nz * 3.0], [b.x, 1.2, b.z], 36);
    },
    at: [[0, () => {
      h.hero.a.yaw = Math.atan2(b.x - p0.x, b.z - p0.z);
      boss.a.yaw = Math.atan2(p0.x - b.x, p0.z - b.z);
      if (o.prologue || boss.kind === 'cx_boss') cue('snowWind', 0.65);
    }]],
    tick: (t, dt) => {
      walkFn(t, dt);
      if (stepDist > 0.2) {
        stepT -= dt;
        if (stepT <= 0 && t < walkDur - 0.1) {
          stepT = 0.52;
          fxRing(h.hero.pos.clone().setY(0.05), 0xe8f0ff, 1.0, { life: 0.65, width: 0.08, bright: 1.2 } as never);
        }
      }
      boss.a.yaw = Math.atan2(h.hero.pos.x - b.x, h.hero.pos.z - b.z);
      boss.a.update(dt);
    },
  };

  // ---- Shot 2: Per-boss signature reveal beat + name card
  let at2: Array<[number, () => void]>;
  let tick2: (t: number, dt: number) => void = (_t, dt) => {
    motionOf(h.hero.a).run = 0; h.hero.a.update(dt); boss.a.update(dt);
  };
  let dur2 = 2.9;

  if (o.prologue && boss.kind === 'cx_boss') {
    // Prologue Cui Xuan: calm snowy eaves, turns & draws Wen-family blade with golden blade-hum sound ring (no beast roar!)
    dur2 = 2.8;
    at2 = [
      [0.3, () => { cue('snowWind', 0.55); fxRing(b.clone().setY(0.06), 0xf6d88a, 2.2, { life: 1.0, width: 0.1, bright: 1.4 } as never); }],
      [1.1, () => { cue('draw', 0.9); cue('bladeRing', 0.7); fxSparks(b.clone().setY(1.3), 0xfff0c0, 12, 3.6); shake(0.12); }],
    ];
  } else if (boss.kind === 'hj_boss') {
    // Ch1 Shi Lei: thunderbolt strikes temple court
    dur2 = 3.1;
    at2 = [
      [0.35, () => { boss.a.roar(); cue('roar', 0.85); }],
      [0.95, () => {
        flashSky(1);
        fxBolt(b.clone().add(V3(1.4, 14, 0)), b.clone().add(V3(1.4, 0, 0.4)), 0xfff2a0, { width: 0.35, life: 0.35, bright: 0.65 });
        cue('thunder', 1); shake(0.35);
      }],
    ];
  } else if (boss.kind === 'ly_boss') {
    // Ch2 Yan Hu: giant halberd slam + foundry embers burst
    dur2 = 3.0;
    at2 = [
      [0.35, () => { boss.a.roar(); cue('roar', 0.8); }],
      [0.95, () => {
        cue('wallSlam', 0.95); cue('fire', 0.7); shake(0.36);
        fxRing(b.clone().setY(0.08), 0xff7a2a, 3.2, { life: 0.75, width: 0.14, bright: 1.5 } as never);
        introBlocks(b, 0xff9a38, 0xff4a18, 22, 3.8, 3.2);
      }],
    ];
  } else if (boss.kind === 'xp_boss') {
    // Ch3 Feng Han: cold winter mist + silver needle glint
    dur2 = 2.9;
    at2 = [
      [0.3, () => {
        fxSmoke(b.clone().setY(0.4), 0xc8e4f4, 12, { r: 1.1, spd: 1.2, up: 0.9, s: 0.5, life: 1.3, alpha: 0.55 });
        cue('freeze', 0.65);
      }],
      [0.95, () => {
        cue('needleZing', 0.95);
        fxRing(b.clone().setY(0.08), 0xa8e8ff, 2.6, { life: 0.8, width: 0.1, bright: 1.4 } as never);
        introBlocks(b, 0xdff6ff, 0x7ac8e8, 16, 4.4, 2.0);
        shake(0.14);
      }],
    ];
  } else if (boss.kind === 'wl_boss') {
    // Ch4 Zhou Mo: burning river-ship embers + signal flag command
    dur2 = 2.9;
    at2 = [
      [0.3, () => { cue('fire', 0.85); cue('whoosh', 0.6); introBlocks(b, 0xff8a2a, 0xffcc50, 20, 3.0, 3.6); }],
      [0.95, () => {
        boss.a.play(new Action('cast', 1.2, 0.5));
        fxRing(b.clone().setY(0.08), 0xff6a28, 3.0, { life: 0.85, width: 0.12, bright: 1.4 } as never);
        cue('boom', 0.55); shake(0.22);
      }],
    ];
  } else {
    // Ch5 Final Cui Xuan (cx_vault): 26 Wen-family blades resonate in unison with golden sound-wave rings!
    dur2 = 3.4;
    at2 = [
      [0.2, () => { cue('bladeChorus', 0.95); fxRing(b.clone().add(V3(-3.2, 0.08, -1.8)), 0xffd27a, 2.4, { life: 1.1, width: 0.1, bright: 1.5 } as never); }],
      [0.75, () => { fxRing(b.clone().add(V3(3.2, 0.08, -1.8)), 0xffd27a, 2.4, { life: 1.1, width: 0.1, bright: 1.5 } as never); }],
      [1.35, () => {
        cue('draw', 0.95);
        fxRing(b.clone().setY(0.08), 0xffe4a0, 3.4, { life: 1.0, width: 0.12, bright: 1.6 } as never);
        introBlocks(b, 0xffe49c, 0xffffff, 16, 3.2, 2.2);
        shake(0.16);
      }],
    ];
  }

  // ---- Shot 2: HARD CUT to dramatic low reverse medium close-up on the Boss's signature reveal + name card
  const bossClose = (distOut: number, y: number, fov: number) =>
    safeCam([b.x - dir.x * distOut + nx * 2.2, y, b.z - dir.z * distOut + nz * 2.2], [b.x, 1.25, b.z], fov);
  const shot2: CineShot = {
    dur: Math.max(1.85, dur2 - 0.95), ease: 'out',
    from: () => bossClose(4.6, 2.55, 35),
    to: () => bossClose(4.0, 2.38, 33),
    caption: { text: name, at: 0.55, hold: 1.55 },
    at: at2,
    tick: tick2,
  };

  // ---- Shot 3: HARD CUT to wide martial showdown two-shot framing both fighters facing off across the arena
  const shot3: CineShot = {
    dur: 1.05, ease: 'out',
    from: () => sideShot(8.6, 3.8, 36),
    to: () => sideShot(8.0, 3.55, 35),
    tick: tick2,
  };

  return [shot1, shot2, shot3];
}

/** act-114 三国名将登场短过场（赵云 / 吕布 / 夏侯惇 / 陆逊，约 2.9 秒，安全机位不穿墙） */
export function generalIntroShots(
  h: CineHost,
  genPos: THREE.Vector3,
  genActor: BattleActor,
  name: string,
  kind: 'zhaoyun' | 'lubu' | 'xiahoudun' | 'luxun',
): CineShot[] {
  const hp = h.hero.pos;
  const mx = (hp.x + genPos.x) * 0.5, mz = (hp.z + genPos.z) * 0.5;
  const dx = genPos.x - hp.x, dz = genPos.z - hp.z, len = Math.hypot(dx, dz) || 1;
  let nx = -dz / len, nz = dx / len;
  if (nz < 0) { nx = -nx; nz = -nz; }

  return [{
    dur: 2.9, ease: 'inOut',
    from: () => safeCam([mx + nx * 7.6, 4.5, mz + nz * 7.6 + 1.8], [genPos.x, 1.15, genPos.z], 36),
    to: () => safeCam([mx + nx * 6.8, 3.9, mz + nz * 6.8 + 1.4], [mx, 1.1, mz], 34),
    caption: { text: name, at: 0.7, hold: 1.8 },
    at: [
      [0, () => {
        h.hero.a.yaw = Math.atan2(dx, dz);
        genActor.yaw = Math.atan2(-dx, -dz);
        motionOf(h.hero.a).run = 0;
      }],
      [0.45, () => {
        if (kind === 'zhaoyun') {
          cue('bladeRing', 0.85); cue('swingStab', 0.8);
          fxRing(genPos.clone().setY(0.08), 0xc8e4ff, 2.8, { life: 0.85, width: 0.12, bright: 1.5 } as never);
          introBlocks(genPos, 0xe8f4ff, 0x80b8ff, 16, 3.8, 2.4);
        } else if (kind === 'lubu') {
          genActor.roar(); cue('wallSlam', 0.95); cue('roar', 0.7); shake(0.32);
          fxRing(genPos.clone().setY(0.08), 0xff5a28, 3.4, { life: 0.85, width: 0.14, bright: 1.6 } as never);
          introBlocks(genPos, 0xffaa38, 0xd82820, 22, 4.2, 3.2);
        } else if (kind === 'xiahoudun') {
          cue('draw', 0.95); cue('snowWind', 0.65); shake(0.2);
          fxRing(genPos.clone().setY(0.08), 0xd8504a, 2.6, { life: 0.8, width: 0.12, bright: 1.4 } as never);
          introBlocks(genPos, 0xe8e0d8, 0xa82828, 16, 3.4, 2.2);
        } else {
          cue('fire', 0.75); cue('bladeRing', 0.75);
          fxRing(genPos.clone().setY(0.08), 0x78e0c8, 2.8, { life: 0.85, width: 0.1, bright: 1.4 } as never);
          introBlocks(genPos, 0x90f0d8, 0xff9a38, 18, 3.4, 2.6);
        }
      }],
    ],
    tick: (_t, dt) => { h.hero.a.update(dt); genActor.update(dt); },
  }];
}

/** act-114 据点断碑划名独立仪式过场（3.0s，取代烟雾瞬移 + 假按攻击键，严防穿模与误操作） */
export function steleStrikeShots(h: CineHost, stelePos: { x: number; z: number }, onCut: () => void): CineShot[] {
  // Stand to the left of the stele so ALL 5 carved names on the slab remain 100% unobstructed from the right-front camera!
  const standX = stelePos.x - 0.72, standZ = stelePos.z + 1.48;
  const lookAt: V = [stelePos.x - 0.08, 1.02, stelePos.z + 0.15];
  return [{
    dur: 3.0, ease: 'inOut',
    from: safeCam([stelePos.x + 2.1, 2.2, stelePos.z + 3.65], lookAt, 34),
    to: safeCam([stelePos.x + 1.75, 1.98, stelePos.z + 3.1], lookAt, 32),
    at: [
      [0, () => {
        h.hero.pos.set(standX, 0, standZ);
        h.hero.a.home.copy(h.hero.pos);
        h.hero.a.root.position.copy(h.hero.pos);
        h.hero.a.yaw = Math.atan2(stelePos.x - standX, stelePos.z - standZ);
        motionOf(h.hero.a).run = 0;
      }],
      [0.35, () => { h.hero.a.play(new Action('noto', 0.65, 0.5)); cue('sheathe', 0.75); }],
      [1.15, () => {
        h.hero.a.play(new Action('rel', 0.45, 0.35));
        cue('draw', 0.9); cue('stoneCarve', 0.95); cue('stingStele', 1);
        hitstop(0.12); shake(0.28);
        onCut();
      }],
    ],
    tick: (_t, dt) => { h.hero.a.update(dt); },
  }];
}

// ================================================================== act-252 / act-253 三位据点同伴「大世界初遇」与「体面离场」专属过场（零硬切、平滑权值步态与武侠轻功）
export type FieldNpcActor = BattleActor & {
  field?: boolean;
  walkPh?: number;
  walkStride?: number;
  walkW?: number;
  stand?: boolean;
  tap?: { w: number; lift: number; hit: number; reb: number };
  vault?: { phase: 'crest' | 'air' | 'land'; u: number };
};

function angDiff(a0: number, a1: number): number {
  return Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
}

function perpCamSide(ax: number, az: number, bx: number, bz: number): [number, number] {
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1;
  let nx = -dz / len, nz = dx / len;
  if (nz < 0) { nx = -nx; nz = -nz; }
  return [nx, nz];
}

/** Smooth trapezoidal gait curve: returns normalized position (0..1) and gait blend weight (0..1) so walks NEVER snap on start/stop */
function trapWalk(uRaw: number, rampIn = 0.22, rampOut = 0.28): { pos: number; w: number } {
  const u = Math.max(0, Math.min(1, uRaw));
  const area = 1 - 0.5 * (rampIn + rampOut);
  let pos: number, w: number;
  if (rampIn > 0 && u < rampIn) {
    w = u / rampIn;
    pos = (0.5 * u * u) / rampIn;
  } else if (rampOut > 0 && u > 1 - rampOut) {
    const r = 1 - u;
    w = r / rampOut;
    pos = area - (0.5 * r * r) / rampOut;
  } else {
    w = 1;
    pos = 0.5 * rampIn + (u - rampIn);
  }
  return { pos: Math.max(0, Math.min(1, pos / Math.max(1e-4, area))), w: Math.max(0, Math.min(1, w)) };
}

function stepFieldNpc(
  actor: FieldNpcActor,
  from: THREE.Vector3,
  to: THREE.Vector3,
  uRaw: number,
  strideM = 1.28,
  rampIn = 0.22,
  rampOut = 0.28,
  dt = 0.016,
): number {
  const { pos: pK, w } = trapWalk(uRaw, rampIn, rampOut);
  const prevX = actor.home.x, prevZ = actor.home.z;
  const x = from.x + (to.x - from.x) * pK;
  const y = from.y + (to.y - from.y) * pK;
  const z = from.z + (to.z - from.z) * pK;
  actor.home.set(x, y, z);
  actor.off.set(0, 0, 0);
  actor.root.position.set(x, y, z);
  actor.walkW = w;
  actor.walkStride = strideM;
  const moved = Math.hypot(x - prevX, z - prevZ);
  if (moved > 1e-4) {
    // True 2-step full-cycle stride length + hard human cadence ceiling (<= 1.85 cycles/sec) so NO NPC can ever scurry frantically!
    const maxStep = Math.max(0.001, dt) * 1.85 * Math.PI * 2;
    const dPh = Math.min((moved / strideM) * Math.PI * 2, maxStep);
    actor.walkPh = (actor.walkPh ?? 0) + dPh;
  }
  return w;
}

/** Smoothly blend Liu Bai into her grounded hand-on-hilt alert stance during field encounters (no frozen statue!) */
function tickHeroAlert(h: CineHost, t: number, dt: number, yaw: number, coil: number) {
  motionOf(h.hero.a).run = 0;
  h.hero.a.yaw = yaw;
  h.hero.a.update(dt);
  if (coil > 0.01) heroHandOnHiltPose(h.hero.a, t, coil);
}

/**
 * act-252 / act-253 / act-264 冯铁臂 · 第一章黄巾残村「闻声叩砧」三镜登场过场（5.6s）：
 *   Shot 0 (1.05s): 战后余烟稍定，先切向孤立院中的刘白；画外残村传来寒山旧炉号「三轻」叩铁（铛、铛、铛），刘白微偏下颌辨声旋身、缓按刀柄（彻底消除「凭空刷出突兀感」）；
 *   Shot 1 (2.20s): 循声切至平地废砧，独臂老匠正有分量地补完「两重」重锤（慢蓄重落+火花+阻尼余震，绝无鬼畜快抖），锤柄自然垂落；
 *   Shot 2 (2.35s): 稳健大步沿无遮挡通路走出烟尘、平滑收步与刘白正面对峙，字幕「寒山旧匠 · 冯铁臂」。
 */
export function fengFieldIntroShots(
  h: CineHost,
  actor: FieldNpcActor,
  anvilPos: THREE.Vector3,
  startPos: THREE.Vector3,
  stopPos: THREE.Vector3,
): CineShot[] {
  const hp = h.hero.pos.clone();
  const [nx, nz] = perpCamSide(hp.x, hp.z, stopPos.x, stopPos.z);
  const faceAnvilYaw = Math.atan2(anvilPos.x - startPos.x, anvilPos.z - startPos.z);
  const strideYaw = Math.atan2(stopPos.x - startPos.x, stopPos.z - startPos.z);
  const faceHeroYaw = Math.atan2(hp.x - stopPos.x, hp.z - stopPos.z);
  const heroInitYaw = Math.atan2(hp.x - anvilPos.x, hp.z - anvilPos.z) + 0.65;
  const heroAlertYaw = Math.atan2(anvilPos.x - hp.x, anvilPos.z - hp.z);
  const heroFaceStopYaw = Math.atan2(stopPos.x - hp.x, stopPos.z - hp.z);

  const SHOT0_DUR = 1.05;
  const SHOT1_DUR = 2.20;
  // Two weighty heavy strikes on camera in Shot 1 (following the 3 light Hanshan iron taps heard off-screen in Shot 0)
  const heavyTaps = [
    { start: 0.04, hit: 0.44, end: 0.78, heavy: true },
    { start: 0.78, hit: 1.24, end: 1.66, heavy: true },
  ];
  let emberAcc = 0;
  const tickAnvilEmbers = (dt: number) => {
    emberAcc += dt;
    if (emberAcc >= 0.14) {
      emberAcc = 0;
      fxEmbers(anvilPos.clone().add(V3(0.25, 0.35, 0)), 0xff8a30, 2, { r: 0.45, up: 1.8, life: 0.95 });
    }
  };
  const sparkAnvil = (heavy: boolean) => {
    const p = anvilPos.clone().add(V3(0, 0.78, 0));
    fxSparks(p, heavy ? 0xffc864 : 0xff9a44, heavy ? 16 : 8, heavy ? 4.2 : 2.6, { life: 0.48, size: 0.06, grav: 9 });
    fxRing(anvilPos.clone().setY(0.08), heavy ? 0xffb450 : 0xff8a38, heavy ? 2.4 : 1.45, { life: 0.72, width: heavy ? 0.11 : 0.07, bright: 1.45 } as never);
    if (heavy) {
      cue('parry', 0.88);
      cue('bladeRing', 0.68);
      shake(0.11);
      introBlocks(p, 0xffa840, 0xff5a1e, 10, 2.8, 2.2);
    } else {
      cue('armor', 0.62);
      cue('clack', 0.54);
    }
  };

  // Shot 0: Calm hero establishing beat — hears the 3 light Hanshan iron knocks off-screen, turns and grips hilt
  const toAnvDx = anvilPos.x - hp.x, toAnvDz = anvilPos.z - hp.z;
  const toAnvL = Math.hypot(toAnvDx, toAnvDz) || 1;
  const ax = toAnvDx / toAnvL, az = toAnvDz / toAnvL;
  const shot0: CineShot = {
    dur: SHOT0_DUR, ease: 'out',
    from: safeCam([hp.x + nx * 3.1 + ax * 1.45, 2.28, hp.z + nz * 3.1 + az * 1.45 + 0.8], [hp.x, 1.08, hp.z], 36),
    to: safeCam([hp.x + nx * 2.8 + ax * 1.65, 2.20, hp.z + nz * 2.8 + az * 1.65 + 0.65], [hp.x + ax * 0.35, 1.08, hp.z + az * 0.35], 34),
    at: [
      [0, () => {
        motionOf(h.hero.a).run = 0;
        h.hero.a.yaw = heroInitYaw;
        actor.field = true;
        actor.home.set(startPos.x, 0, startPos.z);
        actor.off.set(0, 0, 0);
        actor.root.position.set(startPos.x, 0, startPos.z);
        actor.yaw = faceAnvilYaw;
        actor.stand = true;
        actor.walkPh = undefined;
        actor.walkW = 0;
        actor.tap = { w: 1, lift: 0, hit: 0, reb: 0 };
      }],
      [0.14, () => { sparkAnvil(false); }],
      [0.44, () => { sparkAnvil(false); }],
      [0.74, () => {
        sparkAnvil(false);
        cue('draw', 0.64);
        fxRing(hp.clone().setY(0.06), 0xdceeff, 1.75, { life: 0.78, width: 0.08, bright: 1.25 } as never);
      }],
    ],
    tick: (t, dt) => {
      tickAnvilEmbers(dt);
      let hYaw = heroInitYaw, coil = 0;
      if (t >= 0.38) {
        const u = Math.min(1, (t - 0.38) / 0.52);
        const e = u * u * (3 - 2 * u);
        hYaw = heroInitYaw + angDiff(heroInitYaw, heroAlertYaw) * e;
        coil = 0.42 * e;
      }
      tickHeroAlert(h, t, dt, hYaw, coil);
      actor.update(dt);
    },
  };

  // Shot 1: Reveal Feng Tiebi at the flat-ground ruined anvil finishing the 2 weighty heavy strikes
  const fmx = startPos.x * 0.58 + anvilPos.x * 0.42, fmz = startPos.z * 0.58 + anvilPos.z * 0.42;
  const shot1: CineShot = {
    dur: SHOT1_DUR, ease: 'out',
    from: safeCam([fmx + nx * 4.2 + (hp.x - fmx) * 0.22, 2.55, fmz + nz * 4.2 + 1.8], [fmx, 1.12, fmz], 38),
    to: safeCam([fmx + nx * 3.9 + (hp.x - fmx) * 0.28, 2.40, fmz + nz * 3.9 + 1.55], [fmx * 0.80 + hp.x * 0.20, 1.12, fmz * 0.80 + hp.z * 0.20], 36),
    at: [
      ...heavyTaps.map(tp => [tp.hit, () => sparkAnvil(true)] as [number, () => void]),
    ],
    tick: (t, dt) => {
      let lift = 0, hit = 0, reb = 0;
      for (const tp of heavyTaps) {
        if (t < tp.start || t > tp.end) continue;
        if (t < tp.hit) {
          const u = (t - tp.start) / (tp.hit - tp.start);
          const hoist = u < 0.74 ? (u / 0.74) * (u / 0.74) * (3 - 2 * (u / 0.74)) : 1 - Math.pow((u - 0.74) / 0.26, 2.2);
          lift = Math.max(lift, hoist);
        } else {
          const post = t - tp.hit;
          const dur = tp.end - tp.hit;
          const u = post / dur;
          hit = Math.max(hit, Math.exp(-u * 3.8));
          reb += Math.sin(post * 58) * Math.exp(-post * 22) * 0.08;
        }
      }
      // Smoothly lower hammer arm out of tapping stance in the final 0.42s so Shot 2 enters seamlessly
      const tapW = t > SHOT1_DUR - 0.42 ? Math.max(0, (SHOT1_DUR - t) / 0.42) : 1;
      actor.tap = { w: tapW, lift, hit, reb };
      tickAnvilEmbers(dt);
      tickHeroAlert(h, SHOT0_DUR + t, dt, heroAlertYaw, 0.46);
      actor.update(dt);
    },
  };

  const WALK_DUR = 1.65;
  const mx = (hp.x + stopPos.x) * 0.5, mz = (hp.z + stopPos.z) * 0.5;
  const shot2: CineShot = {
    dur: 2.35, ease: 'inOut',
    from: safeCam([mx + nx * 4.9, 2.55, mz + nz * 4.9 + 1.5], [stopPos.x, 1.12, stopPos.z], 37),
    to: safeCam([mx + nx * 4.4, 2.38, mz + nz * 4.4 + 1.3], [mx, 1.12, mz], 36),
    caption: { text: '寒山旧匠 · 冯铁臂', at: 0.48, hold: 1.60 },
    at: [
      [0, () => {
        actor.field = true;
        actor.tap = undefined;
        actor.stand = true;
        actor.walkPh = 0;
        actor.walkW = 0;
      }],
    ],
    tick: (t, dt) => {
      if (t < WALK_DUR) {
        const u = t / WALK_DUR;
        if (u < 0.18) {
          const e0 = u / 0.18;
          actor.yaw = faceAnvilYaw + angDiff(faceAnvilYaw, strideYaw) * (e0 * e0 * (3 - 2 * e0));
        } else {
          const uTurn = Math.max(0, Math.min(1, (u - 0.68) / 0.32));
          actor.yaw = strideYaw + angDiff(strideYaw, faceHeroYaw) * (uTurn * uTurn * (3 - 2 * uTurn));
        }
        stepFieldNpc(actor, startPos, stopPos, u, 1.30, 0.22, 0.28, dt);
      } else {
        actor.walkW = 0;
        actor.walkPh = undefined;
        actor.stand = true;
        actor.home.set(stopPos.x, 0, stopPos.z);
        actor.root.position.set(stopPos.x, 0, stopPos.z);
        actor.yaw = faceHeroYaw;
      }
      tickAnvilEmbers(dt);
      tickHeroAlert(h, SHOT0_DUR + SHOT1_DUR + t, dt, heroFaceStopYaw, 0.46);
      actor.update(dt);
    },
  };
  return [shot0, shot1, shot2];
}

export function fengFieldExitShots(h: CineHost, actor: FieldNpcActor, exitPos: THREE.Vector3): CineShot[] {
  const from = actor.home.clone();
  const hp = h.hero.pos.clone();
  const [nx, nz] = perpCamSide(hp.x, hp.z, from.x, from.z);
  const dx = from.x - hp.x, dz = from.z - hp.z, dl = Math.hypot(dx, dz) || 1;
  const fx = dx / dl, fz = dz / dl;
  const startYaw = actor.yaw;
  const exitYaw = Math.atan2(exitPos.x - from.x, exitPos.z - from.z);
  return [{
    dur: 2.15, ease: 'out',
    // Over-the-shoulder departing shot from Liu Bai's guaranteed-open corridor (zero foreground props/wells blocking!)
    from: safeCam([hp.x - fx * 1.9 + nx * 2.1, 2.55, hp.z - fz * 1.9 + nz * 2.1 + 0.7], [from.x, 1.12, from.z], 38),
    to: safeCam([hp.x - fx * 1.3 + nx * 2.4, 2.75, hp.z - fz * 1.3 + nz * 2.4 + 0.9], [exitPos.x * 0.62 + from.x * 0.38, 1.08, exitPos.z * 0.62 + from.z * 0.38], 39),
    at: [[0, () => { actor.field = true; actor.tap = undefined; actor.stand = true; actor.walkPh = 0; actor.walkW = 0; }]],
    tick: (t, dt) => {
      if (t < 0.35) {
        const u = t / 0.35;
        actor.yaw = startYaw + angDiff(startYaw, exitYaw) * (u * u * (3 - 2 * u));
        actor.walkW = 0;
      } else {
        actor.yaw = exitYaw;
        stepFieldNpc(actor, from, exitPos, (t - 0.35) / 1.80, 1.30, 0.24, 0.04, dt);
      }
      const hYaw = Math.atan2(actor.home.x - hp.x, actor.home.z - hp.z);
      const relax = Math.max(0, 0.32 * (1 - t / 0.8));
      tickHeroAlert(h, t, dt, hYaw, relax);
      actor.update(dt);
    },
  }];
}

/**
 * act-252 / act-253 韩越 · 第一章破庙石雷战后「越墙飞剑」登场过场（4.3s）：
 *   Shot 1 (2.15s): 破庙正北高墙一声剑鸣，绯衣剑客踞墙蓄势→剪刀收腿腾跃→三点稳落青石院中扬尘抬头（对标刘白翻墙精度，无葫芦穿帮）；
 *   Shot 2 (2.15s): 无缝顺步迈近、四尺汉剑自然斜垂身侧与按刀刘白双人对峙，字幕「前羽林郎 · 韩越」。
 */
export function huanyueFieldIntroShots(
  h: CineHost,
  actor: FieldNpcActor,
  wallPos: THREE.Vector3,
  landPos: THREE.Vector3,
  stopPos: THREE.Vector3,
  corpsePos?: THREE.Vector3 | null,
): CineShot[] {
  const hp = h.hero.pos.clone();
  const [nx, nz] = perpCamSide(hp.x, hp.z, landPos.x, landPos.z);
  const wallY = wallPos.y > 0.15 ? wallPos.y : 2.95;
  const lowPerch = wallY < 1.5;
  const leapYaw = Math.atan2(landPos.x - wallPos.x, landPos.z - wallPos.z);
  const strideYaw = Math.atan2(stopPos.x - landPos.x, stopPos.z - landPos.z);
  const faceHeroYaw = Math.atan2(hp.x - stopPos.x, hp.z - stopPos.z);
  const heroFaceWallYaw = Math.atan2(wallPos.x - hp.x, wallPos.z - hp.z);

  const CREST_DUR = 0.56;
  const V0Y = lowPerch ? 4.8 : 4.2, G_AIR = 22.0;
  const AIR_DUR = (V0Y + Math.sqrt(V0Y * V0Y + 2 * G_AIR * wallY)) / G_AIR;
  const LAND_DUR = 0.82;
  let leaped = false, landed = false;
  const camSideX = hp.x <= wallPos.x ? -3.4 : 3.4;

  const shot1: CineShot = {
    dur: CREST_DUR + AIR_DUR + LAND_DUR, ease: 'inOut',
    // 28d: 按实际翻墙位 wallPos 与落点 landPos 动态取景，完整清晰拍到韩越踞墙、凌空翻下、稳落院砖！
    from: () => safeCam(
      [wallPos.x * 0.40 + landPos.x * 0.60 + camSideX * 0.85, lowPerch ? 2.25 : 2.78, landPos.z + 5.8],
      [actor.home.x, Math.max(0.95, actor.home.y + 0.90), actor.home.z],
      44,
    ),
    to: () => safeCam(
      [landPos.x + camSideX * 0.72, lowPerch ? 2.02 : 2.38, landPos.z + 4.9],
      [actor.home.x, Math.max(0.95, actor.home.y + 0.85), actor.home.z],
      40,
    ),
    at: [
      [0, () => {
        cue('bladeRing', 0.85);
        fxSparks(V3(wallPos.x, wallY + 1.15, wallPos.z), 0xffe4a0, 12, 3.6);
        motionOf(h.hero.a).run = 0;
        h.hero.a.yaw = heroFaceWallYaw;
        actor.field = true;
        // Put wallY in actor.home.y (Actor.update() resets actor.off to 0 every frame!)
        actor.home.set(wallPos.x, wallY, wallPos.z);
        actor.off.set(0, 0, 0);
        actor.root.position.set(wallPos.x, wallY, wallPos.z);
        actor.yaw = leapYaw;
        actor.walkPh = undefined;
        actor.walkW = 0;
        actor.stand = true;
        actor.vault = { phase: 'crest', u: 0 };
      }],
    ],
    tick: (t, dt) => {
      if (t < CREST_DUR) {
        const u = t / CREST_DUR;
        actor.home.set(wallPos.x, wallY, wallPos.z);
        actor.off.set(0, 0, 0);
        actor.root.position.set(wallPos.x, wallY, wallPos.z);
        actor.yaw = leapYaw;
        actor.vault = { phase: 'crest', u };
      } else if (t < CREST_DUR + AIR_DUR) {
        if (!leaped) {
          leaped = true;
          cue('whoosh', 0.85);
          fxSmoke(V3(wallPos.x, wallY + 0.1, wallPos.z), 0xd8ccb8, 6, { r: 0.45, spd: 1.4, up: 0.8, s: 0.45, life: 0.75, alpha: 0.45 });
        }
        const ta = t - CREST_DUR;
        const u = Math.max(0, Math.min(1, ta / AIR_DUR));
        const xK = u * (1.14 - 0.14 * u);
        const x = wallPos.x + (landPos.x - wallPos.x) * xK;
        const z = wallPos.z + (landPos.z - wallPos.z) * xK;
        const y = Math.max(0, wallY + V0Y * ta - 0.5 * G_AIR * ta * ta);
        actor.home.set(x, y, z);
        actor.off.set(0, 0, 0);
        actor.root.position.set(x, y, z);
        actor.yaw = leapYaw;
        actor.vault = { phase: 'air', u };
      } else {
        if (!landed) {
          landed = true;
          cue('land', 0.82);
          cue('skid', 0.48);
          shake(0.15);
          fxRing(landPos.clone().setY(0.06), 0xffd2a0, 2.7, { life: 0.9, width: 0.11, bright: 1.45 } as never);
          introBlocks(landPos, 0xd8c8a8, 0xb83028, 14, 3.2, 1.9);
        }
        const u = Math.max(0, Math.min(1, (t - CREST_DUR - AIR_DUR) / LAND_DUR));
        const turnU = Math.max(0, Math.min(1, (u - 0.35) / 0.65));
        actor.home.set(landPos.x, 0, landPos.z);
        actor.off.set(0, 0, 0);
        actor.root.position.set(landPos.x, 0, landPos.z);
        actor.yaw = leapYaw + angDiff(leapYaw, strideYaw) * (turnU * turnU * (3 - 2 * turnU));
        actor.vault = { phase: 'land', u };
      }
      const hYaw = Math.atan2(actor.home.x - hp.x, actor.home.z - hp.z);
      const coil = Math.min(0.45, Math.max(0, (t - 0.25) / 0.65) * 0.45);
      tickHeroAlert(h, t, dt, hYaw, coil);
      actor.update(dt);
    },
  };

  const WALK_DUR = 1.85;
  const shot2: CineShot = {
    dur: 2.45, ease: 'out',
    from: () => {
      const fx = corpsePos
        ? hp.x * 0.34 + actor.home.x * 0.42 + corpsePos.x * 0.24
        : hp.x * 0.42 + actor.home.x * 0.58;
      const fz = corpsePos
        ? hp.z * 0.34 + actor.home.z * 0.42 + corpsePos.z * 0.24
        : hp.z * 0.42 + actor.home.z * 0.58;
      const d = corpsePos ? 6.0 : 5.6;
      return safeCam([fx + nx * d, corpsePos ? 2.82 : 2.55, fz + nz * d + 1.8], [fx, corpsePos ? 0.88 : 1.12, fz], corpsePos ? 42 : 40);
    },
    to: () => {
      const fx = corpsePos
        ? hp.x * 0.36 + actor.home.x * 0.38 + corpsePos.x * 0.26
        : hp.x * 0.46 + actor.home.x * 0.54;
      const fz = corpsePos
        ? hp.z * 0.36 + actor.home.z * 0.38 + corpsePos.z * 0.26
        : hp.z * 0.46 + actor.home.z * 0.54;
      const d = corpsePos ? 5.4 : 4.9;
      return safeCam([fx + nx * d, corpsePos ? 2.68 : 2.38, fz + nz * d + 1.4], [fx, corpsePos ? 0.84 : 1.12, fz], corpsePos ? 40 : 38);
    },
    caption: { text: '前羽林郎 · 韩越', at: 0.42, hold: 1.70 },
    at: [
      [0, () => {
        actor.field = true;
        actor.vault = undefined;
        actor.stand = true;
        actor.walkPh = 0;
        actor.walkW = 0;
        actor.home.set(landPos.x, 0, landPos.z);
        actor.off.set(0, 0, 0);
        actor.root.position.set(landPos.x, 0, landPos.z);
        actor.yaw = strideYaw;
        cue('draw', 0.68);
      }],
    ],
    tick: (t, dt) => {
      if (t < WALK_DUR) {
        const u = t / WALK_DUR;
        // Unhurried, grounded martial stroll (~1.5 m/s, ~2.5 steps/sec — zero frantic scurrying!)
        stepFieldNpc(actor, landPos, stopPos, u, 1.26, 0.24, 0.30, dt);
        const uT = Math.max(0, Math.min(1, (u - 0.68) / 0.32));
        actor.yaw = strideYaw + angDiff(strideYaw, faceHeroYaw) * (uT * uT * (3 - 2 * uT));
      } else {
        actor.walkW = 0;
        actor.walkPh = undefined;
        actor.stand = true;
        actor.home.copy(stopPos);
        actor.root.position.copy(stopPos);
        actor.yaw = faceHeroYaw;
      }
      const hYaw = Math.atan2(actor.home.x - hp.x, actor.home.z - hp.z);
      tickHeroAlert(h, 2.15 + t, dt, hYaw, 0.48);
      actor.update(dt);
    },
  };
  return [shot1, shot2];
}

export function huanyueFieldExitShots(h: CineHost, actor: FieldNpcActor, exitPos: THREE.Vector3): CineShot[] {
  const from = actor.home.clone();
  const hp = h.hero.pos.clone();
  const [nx, nz] = perpCamSide(hp.x, hp.z, from.x, from.z);
  const dx = from.x - hp.x, dz = from.z - hp.z, dl = Math.hypot(dx, dz) || 1;
  const fx = dx / dl, fz = dz / dl;
  const startYaw = actor.yaw;
  const exitYaw = Math.atan2(exitPos.x - from.x, exitPos.z - from.z);
  // Crisp grounded swordsman turn & unhurried exit stride framed cleanly from Liu Bai's corridor (zero pillars/jars blocking!)
  return [{
    dur: 2.15, ease: 'out',
    from: safeCam([hp.x - fx * 1.9 + nx * 2.2, 2.52, hp.z - fz * 1.9 + nz * 2.2 + 0.7], [from.x, 1.12, from.z], 38),
    to: safeCam([hp.x - fx * 1.3 + nx * 2.5, 2.72, hp.z - fz * 1.3 + nz * 2.5 + 0.9], [exitPos.x * 0.62 + from.x * 0.38, 1.10, exitPos.z * 0.62 + from.z * 0.38], 39),
    at: [[0, () => { actor.field = true; actor.vault = undefined; actor.stand = true; actor.walkPh = 0; actor.walkW = 0; }]],
    tick: (t, dt) => {
      if (t < 0.35) {
        const u = t / 0.35;
        actor.yaw = startYaw + angDiff(startYaw, exitYaw) * (u * u * (3 - 2 * u));
        actor.walkW = 0;
      } else {
        actor.yaw = exitYaw;
        stepFieldNpc(actor, from, exitPos, (t - 0.35) / 1.80, 1.26, 0.24, 0.04, dt);
      }
      const hYaw = Math.atan2(actor.home.x - hp.x, actor.home.z - hp.z);
      const relax = Math.max(0, 0.35 * (1 - t / 0.85));
      tickHeroAlert(h, t, dt, hYaw, relax);
      actor.update(dt);
    },
  }];
}

/**
 * act-252 / act-253 卢昭 · 第二章洛阳焚城「破囚而出」登场过场（4.5s）：
 *   Shot 1 (2.45s): 焚街侧翻起火西凉囚车冒出黑烟火星，铁槛震开，素袍女子轻挽披氅从容步出烟火（无违和竹简托盘）；
 *   Shot 2 (2.05s): 刘白顺势按柄半出鞘喝止，卢昭平滑收步抬头直视，字幕「洛阳卢氏 · 卢昭」。
 */
export function luzhaoFieldIntroShots(
  h: CineHost,
  actor: FieldNpcActor,
  cartPos: THREE.Vector3,
  emergeStart: THREE.Vector3,
  stopPos: THREE.Vector3,
): CineShot[] {
  const hp = h.hero.pos.clone();
  const [nx, nz] = perpCamSide(hp.x, hp.z, stopPos.x, stopPos.z);
  const midPos = emergeStart.clone().lerp(stopPos, 0.56);
  const walkYaw = Math.atan2(stopPos.x - emergeStart.x, stopPos.z - emergeStart.z);
  const faceHeroYaw = Math.atan2(hp.x - stopPos.x, hp.z - stopPos.z);
  const heroFaceCartYaw = Math.atan2(cartPos.x - hp.x, cartPos.z - hp.z);
  let fireAcc = 0;
  const tickCartFire = (dt: number) => {
    fireAcc += dt;
    if (fireAcc < 0.09) return;
    fireAcc = 0;
    fxEmbers(cartPos.clone().add(V3(0.45, 0.9, -0.1)), 0xff8a2a, 3, { r: 0.65, up: 2.6, life: 1.1 });
    if (Math.random() < 0.45) {
      fxSmoke(cartPos.clone().add(V3(0.2, 1.35, 0)), 0x262220, 1, { r: 0.7, spd: 0.9, up: 2.0, s: 1.1, life: 2.2, alpha: 0.46 });
    }
  };

  const SHOT0_DUR = 0.82;
  const SHOT1_DUR = 2.45;
  const heroInitYaw = Math.atan2(hp.x - cartPos.x, hp.z - cartPos.z) + 0.55;
  const cDx = cartPos.x - hp.x, cDz = cartPos.z - hp.z, cL = Math.hypot(cDx, cDz) || 1;
  const cx = cDx / cL, cz = cDz / cL;
  const shot0: CineShot = {
    dur: SHOT0_DUR, ease: 'out',
    from: safeCam([hp.x + nx * 3.0 + cx * 1.4, 2.28, hp.z + nz * 3.0 + cz * 1.4 + 0.8], [hp.x, 1.08, hp.z], 36),
    to: safeCam([hp.x + nx * 2.75 + cx * 1.6, 2.20, hp.z + nz * 2.75 + cz * 1.6 + 0.65], [hp.x + cx * 0.35, 1.08, hp.z + cz * 0.35], 34),
    at: [
      [0, () => {
        cue('fire', 0.66);
        motionOf(h.hero.a).run = 0;
        h.hero.a.yaw = heroInitYaw;
        actor.field = true;
        actor.home.set(emergeStart.x, 0, emergeStart.z);
        actor.off.set(0, 0, 0);
        actor.root.position.set(emergeStart.x, 0, emergeStart.z);
        actor.yaw = walkYaw;
        actor.stand = true;
        actor.walkPh = 0;
        actor.walkW = 0;
      }],
      [0.20, () => {
        cue('guardBreak', 0.62);
        fxRing(hp.clone().setY(0.06), 0xffb868, 1.55, { life: 0.72, width: 0.07, bright: 1.2 } as never);
      }],
    ],
    tick: (t, dt) => {
      tickCartFire(dt);
      const u = Math.min(1, Math.max(0, (t - 0.18) / 0.52));
      const e = u * u * (3 - 2 * u);
      const hYaw = heroInitYaw + angDiff(heroInitYaw, heroFaceCartYaw) * e;
      tickHeroAlert(h, t, dt, hYaw, 0.18 * e);
      actor.update(dt);
    },
  };

  const shot1: CineShot = {
    dur: SHOT1_DUR, ease: 'out',
    from: safeCam([cartPos.x + nx * 4.8 + (hp.x - cartPos.x) * 0.22, 2.70, cartPos.z + nz * 4.8 + 2.1], [cartPos.x, 1.05, cartPos.z], 38),
    to: safeCam([midPos.x + nx * 4.5 + (hp.x - midPos.x) * 0.18, 2.48, midPos.z + nz * 4.5 + 1.8], [midPos.x * 0.65 + cartPos.x * 0.35, 1.10, midPos.z * 0.65 + cartPos.z * 0.35], 36),
    at: [
      [0, () => {
        cue('fire', 0.72);
        motionOf(h.hero.a).run = 0;
        h.hero.a.yaw = heroFaceCartYaw;
        actor.field = true;
        actor.home.set(emergeStart.x, 0, emergeStart.z);
        actor.off.set(0, 0, 0);
        actor.root.position.set(emergeStart.x, 0, emergeStart.z);
        actor.yaw = walkYaw;
        actor.stand = true;
        actor.walkPh = 0;
        actor.walkW = 0;
      }],
      [0.34, () => {
        cue('guardBreak', 0.72);
        cue('gateOpen', 0.75);
        fxSparks(emergeStart.clone().add(V3(0, 0.9, 0)), 0xffc878, 12, 3.4);
        fxSmoke(emergeStart.clone().add(V3(0, 0.8, 0)), 0x383230, 8, { r: 0.6, spd: 1.2, up: 1.4, s: 0.75, life: 1.2, alpha: 0.52 });
      }],
    ],
    tick: (t, dt) => {
      tickCartFire(dt);
      if (t >= 0.55) {
        actor.yaw = walkYaw;
        // Ramp in smoothly and stay at walkW = 1 across the cut into Shot 2 (ZERO pause/snap between Shot 1 & Shot 2!)
        stepFieldNpc(actor, emergeStart, midPos, (t - 0.55) / (SHOT1_DUR - 0.55), 1.22, 0.28, 0, dt);
      }
      const hYaw = Math.atan2(actor.home.x - hp.x, actor.home.z - hp.z);
      tickHeroAlert(h, SHOT0_DUR + t, dt, hYaw, 0.18 + 0.08 * Math.min(1, Math.max(0, (t - 0.55) / 1.2)));
      actor.update(dt);
    },
  };

  const mx = (hp.x + stopPos.x) * 0.5, mz = (hp.z + stopPos.z) * 0.5;
  const WALK2_DUR = 1.20;
  const shot2: CineShot = {
    dur: 2.05, ease: 'inOut',
    from: safeCam([mx + nx * 4.8, 2.46, mz + nz * 4.8 + 1.5], [stopPos.x, 1.15, stopPos.z], 37),
    to: safeCam([mx + nx * 4.35, 2.32, mz + nz * 4.35 + 1.25], [mx, 1.12, mz], 36),
    caption: { text: '洛阳卢氏 · 卢昭', at: 0.45, hold: 1.48 },
    at: [
      [0.24, () => {
        cue('draw', 0.88);
        cue('bladeRing', 0.62);
        fxRing(hp.clone().setY(0.06), 0xdceeff, 2.0, { life: 0.8, width: 0.09, bright: 1.35 } as never);
        fxSparks(hp.clone().add(V3(0, 1.15, 0)), 0xedf6ff, 8, 2.8);
      }],
    ],
    tick: (t, dt) => {
      tickCartFire(dt);
      if (t < WALK2_DUR) {
        const u = t / WALK2_DUR;
        // Continue seamlessly from walkW = 1 (rampIn = 0) and decelerate smoothly to planted stop (rampOut = 0.40)
        stepFieldNpc(actor, midPos, stopPos, u, 1.22, 0, 0.40, dt);
        const uT = Math.max(0, Math.min(1, (u - 0.60) / 0.40));
        actor.yaw = walkYaw + angDiff(walkYaw, faceHeroYaw) * (uT * uT * (3 - 2 * uT));
      } else {
        actor.walkW = 0;
        actor.walkPh = undefined;
        actor.stand = true;
        actor.home.set(stopPos.x, 0, stopPos.z);
        actor.root.position.set(stopPos.x, 0, stopPos.z);
        actor.yaw = faceHeroYaw;
      }
      const hYaw = Math.atan2(actor.home.x - hp.x, actor.home.z - hp.z);
      const coil = 0.22 + 0.36 * Math.min(1, Math.max(0, (t - 0.18) / 0.32));
      tickHeroAlert(h, SHOT0_DUR + SHOT1_DUR + t, dt, hYaw, coil);
      actor.update(dt);
    },
  };
  return [shot0, shot1, shot2];
}

export function luzhaoFieldExitShots(h: CineHost, actor: FieldNpcActor, exitPos: THREE.Vector3, cartPos: THREE.Vector3): CineShot[] {
  const from = actor.home.clone();
  const hp = h.hero.pos.clone();
  const [nx, nz] = perpCamSide(hp.x, hp.z, from.x, from.z);
  const dx = from.x - hp.x, dz = from.z - hp.z, dl = Math.hypot(dx, dz) || 1;
  const fx = dx / dl, fz = dz / dl;
  const startYaw = actor.yaw;
  const exitYaw = Math.atan2(exitPos.x - from.x, exitPos.z - from.z);
  let fireAcc = 0;
  return [{
    dur: 2.15, ease: 'out',
    // Over-the-shoulder departing shot anchored on Liu Bai's clear street corridor (never occluded by Luoyang lantern pillars!)
    from: safeCam([hp.x - fx * 1.9 + nx * 2.1, 2.48, hp.z - fz * 1.9 + nz * 2.1 + 0.7], [from.x, 1.12, from.z], 38),
    to: safeCam([hp.x - fx * 1.3 + nx * 2.4, 2.68, hp.z - fz * 1.3 + nz * 2.4 + 0.9], [exitPos.x * 0.62 + from.x * 0.38, 1.08, exitPos.z * 0.62 + from.z * 0.38], 39),
    at: [[0, () => { actor.field = true; actor.stand = true; actor.walkPh = 0; actor.walkW = 0; }]],
    tick: (t, dt) => {
      fireAcc += dt;
      if (fireAcc >= 0.12) {
        fireAcc = 0;
        fxEmbers(cartPos.clone().add(V3(0.4, 0.9, 0)), 0xff8a2a, 2, { r: 0.6, up: 2.2, life: 1.0 });
      }
      if (t < 0.36) {
        const u = t / 0.36;
        actor.yaw = startYaw + angDiff(startYaw, exitYaw) * (u * u * (3 - 2 * u));
        actor.walkW = 0;
      } else {
        actor.yaw = exitYaw;
        stepFieldNpc(actor, from, exitPos, (t - 0.36) / 1.79, 1.22, 0.25, 0.04, dt);
      }
      const hYaw = Math.atan2(actor.home.x - hp.x, actor.home.z - hp.z);
      const relax = Math.max(0, 0.28 * (1 - t / 0.85));
      tickHeroAlert(h, t, dt, hYaw, relax);
      actor.update(dt);
    },
  }];
}

/**
 * act-252 / act-253 老档兜底：若玩家跳过了大世界初遇、直接在据点开启工坊，同伴也绝不「原地瞬移刷出」，
 * 而是由外沿平滑步入或轻身跃落就位后再展开对话。
 */
export function hideoutApproachShots(
  h: CineHost,
  actor: FieldNpcActor,
  fromPos: THREE.Vector3,
  toPos: THREE.Vector3,
  endYaw: number,
  isVault: boolean,
): CineShot[] {
  const hp = h.hero.pos.clone();
  const [nx, nz] = perpCamSide(hp.x, hp.z, toPos.x, toPos.z);
  const moveYaw = Math.atan2(toPos.x - fromPos.x, toPos.z - fromPos.z);
  const mx = (hp.x + toPos.x) * 0.5, mz = (hp.z + toPos.z) * 0.5;
  let landed = false;
  return [{
    dur: 1.65, ease: 'out',
    from: { pos: [mx + nx * 5.0, 2.75, mz + nz * 5.0 + 1.8], look: [fromPos.x * 0.5 + toPos.x * 0.5, 1.2, fromPos.z * 0.5 + toPos.z * 0.5], fov: 39 },
    to: { pos: [mx + nx * 4.4, 2.45, mz + nz * 4.4 + 1.4], look: [toPos.x, 1.12, toPos.z], fov: 37 },
    at: [
      [0, () => {
        actor.field = true;
        actor.home.set(fromPos.x, isVault ? 2.2 : 0, fromPos.z);
        actor.off.set(0, 0, 0);
        actor.root.position.set(fromPos.x, isVault ? 2.2 : 0, fromPos.z);
        actor.yaw = moveYaw;
        actor.stand = true;
        if (isVault) {
          actor.vault = { phase: 'air', u: 0 };
          cue('whoosh', 0.78);
        } else {
          actor.walkPh = 0;
          actor.walkW = 0;
        }
      }],
    ],
    tick: (t, dt) => {
      if (isVault) {
        if (t < 0.72) {
          const u = t / 0.72;
          const x = fromPos.x + (toPos.x - fromPos.x) * u;
          const z = fromPos.z + (toPos.z - fromPos.z) * u;
          const y = Math.max(0, 2.2 * (1 - u) + Math.sin(u * Math.PI) * 1.1);
          actor.home.set(x, y, z);
          actor.off.set(0, 0, 0);
          actor.root.position.set(x, y, z);
          actor.vault = { phase: 'air', u };
        } else {
          if (!landed) {
            landed = true;
            cue('land', 0.76);
            fxRing(toPos.clone().setY(0.06), 0xffd2a0, 2.2, { life: 0.8, width: 0.1, bright: 1.35 } as never);
          }
          const u = Math.min(1, (t - 0.72) / 0.93);
          actor.home.copy(toPos);
          actor.off.set(0, 0, 0);
          actor.root.position.copy(toPos);
          const turnU = Math.max(0, Math.min(1, (u - 0.35) / 0.65));
          actor.yaw = moveYaw + angDiff(moveYaw, endYaw) * (turnU * turnU * (3 - 2 * turnU));
          actor.vault = u < 0.98 ? { phase: 'land', u } : undefined;
        }
      } else {
        if (t < 1.35) {
          const u = t / 1.35;
          stepFieldNpc(actor, fromPos, toPos, u, 1.24, 0.24, 0.30, dt);
          const uT = Math.max(0, Math.min(1, (u - 0.65) / 0.35));
          actor.yaw = moveYaw + angDiff(moveYaw, endYaw) * (uT * uT * (3 - 2 * uT));
        } else {
          actor.walkW = 0;
          actor.walkPh = undefined;
          actor.home.copy(toPos);
          actor.root.position.copy(toPos);
          actor.yaw = endYaw;
        }
      }
      const hYaw = Math.atan2(actor.home.x - hp.x, actor.home.z - hp.z);
      tickHeroAlert(h, t, dt, hYaw, 0.32 * Math.min(1, t / 0.7));
      actor.update(dt);
    },
  }];
}

/**
 * act-255 第二幕「灶冷空车」开场三镜电影运镜（彻底去旁白化）：
 *  1) 东南灶冷凳空（寒风掠烟，不见杜五身影）；
 *  2) 孤驴独守空车，推镜特写车帮暗褐药渍与西指焦炭箭号；
 *  3) 刘白缓步趋近车帮，孙媪面色凝重候于身侧。
 */
export function duwuMissingOpenShots(
  h: CineHost,
  sunao: { a: BattleActor; x: number; z: number; yaw: number } | null,
  heroFrom: [number, number],
  heroTo: [number, number],
  potAt: [number, number] = [6.4, 5.4],
  clueAt: [number, number] = [10.65, 6.65],
): CineShot[] {
  const walkFn = walker(h, heroFrom, heroTo, 1.52);
  const faceCartYaw = Math.atan2(clueAt[0] - heroTo[0], clueAt[1] - heroTo[1]);
  let smokeAcc = 0;
  const tickColdSmoke = (dt: number) => {
    smokeAcc += dt;
    if (smokeAcc >= 0.24) {
      smokeAcc = 0;
      fxSmoke(V3(potAt[0], 0.58, potAt[1]), 0xb8bec6, 2, { r: 0.24, spd: 0.32, up: 0.72, s: 0.26, life: 1.0, alpha: 0.42 });
    }
    if (sunao) sunao.a.update(dt);
  };
  return [
    // Shot 1: Empty southeast cook-fire & cold bench (no Du Wu!)
    {
      dur: 1.65, ease: 'out',
      from: safeCam([potAt[0] - 2.35, 2.25, potAt[1] + 3.45], [potAt[0] + 0.15, 0.72, potAt[1] + 0.1], 36),
      to: safeCam([potAt[0] - 1.55, 2.02, potAt[1] + 2.95], [potAt[0] + 0.35, 0.68, potAt[1] + 0.15], 34),
      at: [[0, () => {
        cue('snowWind', 0.68);
        h.hero.pos.set(heroFrom[0], 0, heroFrom[1]);
        h.hero.a.home.copy(h.hero.pos);
        h.hero.a.yaw = Math.atan2(heroTo[0] - heroFrom[0], heroTo[1] - heroFrom[1]);
        motionOf(h.hero.a).run = 0;
      }]],
      tick: (_t, dt) => { tickColdSmoke(dt); h.hero.a.update(dt); },
    },
    // Shot 2: Lonely donkey & empty cart — crisp push onto the dark medicinal stain & crooked charcoal arrow!
    {
      dur: 1.85, ease: 'inOut',
      from: safeCam([clueAt[0] - 1.75, 2.15, clueAt[1] + 3.55], [clueAt[0] + 0.35, 0.88, clueAt[1] + 0.35], 37),
      to: safeCam([clueAt[0] - 0.75, 1.52, clueAt[1] + 2.15], [clueAt[0], 0.92, clueAt[1] - 0.05], 31),
      at: [[0.45, () => {
        fxRing(V3(clueAt[0], 0.95, clueAt[1] + 0.08), 0xd8d0be, 0.95, { life: 0.75, width: 0.06, bright: 1.1 } as never);
      }]],
      tick: (_t, dt) => { tickColdSmoke(dt); h.hero.a.update(dt); },
    },
    // Shot 3: Liu Bai walks steadily up to the stained cart sideboard beside Sun Ao
    {
      dur: 1.75, ease: 'out',
      from: safeCam([heroTo[0] - 2.45, 2.35, heroTo[1] + 3.15], [heroTo[0] + 0.25, 0.98, heroTo[1] - 0.2], 36),
      to: safeCam([heroTo[0] - 2.05, 2.18, heroTo[1] + 2.75], [heroTo[0] + 0.35, 0.96, heroTo[1] - 0.3], 34),
      tick: (t, dt) => {
        tickColdSmoke(dt);
        walkFn(t, dt);
        if (t > 1.35) {
          const u = Math.min(1, (t - 1.35) / 0.38);
          const e = u * u * (3 - 2 * u);
          h.hero.a.yaw = h.hero.a.yaw + angDiff(h.hero.a.yaw, faceCartYaw) * Math.min(1, dt * 8 + e * 0.25);
        }
      },
    },
  ];
}

/**
 * act-255 第二幕转场镜：刘白提刀缓步走向西翼被铁链与官印封死的北道石阙，准备斩链破封！
 */
export function duwuMissingGateApproachShots(
  h: CineHost,
  gateX: number,
  gateZ: number,
): CineShot[] {
  const from: [number, number] = [gateX + 4.65, gateZ + 0.08];
  const to: [number, number] = [gateX + 1.75, gateZ + 0.08];
  const walkFn = walker(h, from, to, 1.82);
  let stepRingT = 0.28;
  return [{
    dur: 2.05, ease: 'out',
    from: safeCam([gateX + 5.6, 2.48, gateZ + 3.65], [gateX + 1.25, 1.08, gateZ], 37),
    to: safeCam([gateX + 4.25, 2.15, gateZ + 2.75], [gateX + 0.65, 1.05, gateZ], 34),
    at: [[0, () => {
      cue('snowWind', 0.72);
      h.hero.pos.set(from[0], 0, from[1]);
      h.hero.a.home.copy(h.hero.pos);
      h.hero.a.yaw = -Math.PI * 0.5;
      motionOf(h.hero.a).run = 0;
    }]],
    tick: (t, dt) => {
      walkFn(t, dt);
      if (t < 1.80) {
        stepRingT -= dt;
        if (stepRingT <= 0) {
          stepRingT = 0.44;
          fxRing(h.hero.pos.clone().setY(0.05), 0xe6eefc, 0.95, { life: 0.6, width: 0.07, bright: 1.15 } as never);
        }
      } else {
        h.hero.a.yaw = -Math.PI * 0.5;
      }
    },
  }];
}

/**
 * act-255 杜五遗灶移交开场运镜（去旁白化）：低机位缓缓扫过余火未熄的火塘、空木凳、红布老酒坛与白纸灯。
 */
export function duwuMemorialOpenShots(
  h: CineHost,
  memPos: [number, number],
  sunao: { a: BattleActor } | null,
): CineShot[] {
  let acc = 0;
  return [{
    dur: 2.05, ease: 'inOut',
    from: safeCam([memPos[0] - 2.95, 2.25, memPos[1] + 3.55], [memPos[0] - 0.1, 0.78, memPos[1]], 36),
    to: safeCam([memPos[0] - 2.15, 2.05, memPos[1] + 2.65], [memPos[0] - 0.25, 0.82, memPos[1] - 0.15], 33),
    at: [[0, () => { cue('snowWind', 0.45); }]],
    tick: (_t, dt) => {
      acc += dt;
      if (acc >= 0.22) {
        acc = 0;
        fxEmbers(V3(memPos[0] - 0.85, 0.55, memPos[1] - 1.15), 0xffa652, 2, { r: 0.3, up: 1.15, life: 0.85 });
      }
      h.hero.a.update(dt);
      sunao?.a.update(dt);
    },
  }];
}
