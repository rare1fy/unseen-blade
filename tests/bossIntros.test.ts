import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { BattleActor } from '../src/present/bestiary/battle';
import { FINE_WHITE } from '../src/present/act/heroineFine';
import { Solids } from '../src/present/act/solids';
import '../src/present/act/foes/ly_models';
import '../src/present/act/foes/ly_poses';
import '../src/present/act/foes/xp_models';
import '../src/present/act/foes/xp_poses';
import '../src/present/act/foes/r45_models';
import '../src/present/act/foes/r45_ai';
import '../src/present/act/foes/north_models';
import '../src/present/act/bossIntros/yanhuIntro';
import '../src/present/act/bossIntros/fenghanIntro';
import '../src/present/act/bossIntros/zhoumoIntro';
import '../src/present/act/bossIntros/cuixuanIntro';
import '../src/present/act/bossIntros/lifengIntro';
import '../src/present/act/bossIntros/yinduIntro';
import '../src/present/act/bossIntros/tiezhenIntro';
import '../src/present/act/bossIntros/xieyuanIntro';
import { BossIntroSystem, hasCustomBossIntro } from '../src/present/act/bossIntroSystem';
import type { EKind } from '../src/present/act/enemy';

export function verifyBossIntroChoreo(opts: {
  bossKind: EKind;
  roomId: string;
  heroStart: [number, number, number];
  heroTooCloseStart?: [number, number, number];
  nonAirPhases?: Set<string>;
  maxAirStep?: number;
}) {
  const root = new THREE.Group();
  const solids = new Solids();
  const sys = new BossIntroSystem();
  expect(sys.mountRoom({ root, solids, grid: null, roomId: opts.roomId, bossKind: opts.bossKind })).toBe(true);

  const heroActor = new BattleActor(FINE_WHITE);
  const bossActor = new BattleActor(opts.bossKind);

  // Frame-0 watcher must be alive and ticking before Wave 1
  sys.updateWatcher(1 / 60, new THREE.Vector3(...opts.heroStart), false);

  for (const repeat of [false, true]) {
    const startPt = (!repeat && opts.heroTooCloseStart) ? opts.heroTooCloseStart : opts.heroStart;
    const heroPos = new THREE.Vector3(...startPt);
    const bossPos = new THREE.Vector3(0, 0, -8);
    let bannered = false;
    let finished = false;
    const started = sys.start({
      bossKind: opts.bossKind,
      heroPos,
      heroActor,
      bossPos,
      bossActor,
      repeat,
      willTalk: false,
      onBanner: () => { bannered = true; },
      onFinish: () => { finished = true; },
    });
    expect(started).toBe(true);
    if (repeat) {
      expect(sys.dur).toBeGreaterThanOrEqual(1.0);
      expect(sys.dur).toBeLessThanOrEqual(2.2);
    } else {
      expect(sys.dur).toBeGreaterThanOrEqual(3.0);
      expect(sys.dur).toBeLessThanOrEqual(5.2);
    }

    const dt = 1 / 60;
    let prevH = heroPos.clone();
    let prevB = bossPos.clone();
    let prevHy = heroActor.yaw;
    let prevBy = bossActor.yaw;
    let maxHeroJump = 0;
    let maxBossNonAirJump = 0;
    let maxYawSnapDeg = 0;
    let heroBackward = 0;

    for (let step = 0; step < 420 && sys.active; step++) {
      sys.step(dt, false);
      const last = sys.auditFrames[sys.auditFrames.length - 1];
      const dh = Math.hypot(heroPos.x - prevH.x, heroPos.z - prevH.z);
      const db = Math.hypot(bossPos.x - prevB.x, bossPos.z - prevB.z);
      maxHeroJump = Math.max(maxHeroJump, dh);
      const isAir = last?.phase === 'leap' || last?.phase === 'slide' || last?.phase === 'hop';
      if (!isAir) maxBossNonAirJump = Math.max(maxBossNonAirJump, db);

      if (dh > 0.015) {
        const mv = Math.atan2(heroPos.x - prevH.x, heroPos.z - prevH.z);
        const ang = Math.abs(Math.atan2(Math.sin(mv - heroActor.yaw), Math.cos(mv - heroActor.yaw))) * (180 / Math.PI);
        if (ang > 120) heroBackward++;
      }
      const dHy = Math.abs(Math.atan2(Math.sin(heroActor.yaw - prevHy), Math.cos(heroActor.yaw - prevHy))) * (180 / Math.PI);
      const dBy = Math.abs(Math.atan2(Math.sin(bossActor.yaw - prevBy), Math.cos(bossActor.yaw - prevBy))) * (180 / Math.PI);
      maxYawSnapDeg = Math.max(maxYawSnapDeg, dHy, dBy);

      prevH.copy(heroPos);
      prevB.copy(bossPos);
      prevHy = heroActor.yaw;
      prevBy = bossActor.yaw;
    }

    expect(finished).toBe(true);
    expect(bannered).toBe(true);
    expect(bossPos.y).toBeCloseTo(0, 2);
    expect(heroBackward).toBe(0);
    expect(maxHeroJump).toBeLessThanOrEqual(0.20);
    expect(maxBossNonAirJump).toBeLessThanOrEqual(0.20);
    expect(maxYawSnapDeg).toBeLessThanOrEqual(24);
  }

  sys.dispose();
  heroActor.dispose();
  bossActor.dispose();
}

describe('Task 4 #2-#9: Bespoke boss intros (in-scene Frame 0, zero sky-drop, zero slide/snap)', () => {
  it('#2 Yan Hu (ly_boss / mint): seated back-turned carving meat -> stands -> kicks molten copper trough sealing gate', () => {
    verifyBossIntroChoreo({
      bossKind: 'ly_boss',
      roomId: 'mint',
      heroStart: [-1.0, 0, 2.5],
      heroTooCloseStart: [-1.0, 0, -7.8],
    });
  });

  it('#3 Feng Han (xp_boss / baimen): suspended on iron chain over water + bound Du Wu -> slides -> toe-taps floating timber -> soundless landing', () => {
    verifyBossIntroChoreo({
      bossKind: 'xp_boss',
      roomId: 'baimen',
      heroStart: [0.0, 0, 3.0],
      heroTooCloseStart: [-1.6, 0, -7.2],
    });
  });

  it('#4 Zhou Mo (wl_boss / wl_flagship): top pavilion clutching iron box -> ship rolls -> descends gangway -> 4 shield guards encircle in front', () => {
    verifyBossIntroChoreo({
      bossKind: 'wl_boss',
      roomId: 'wl_flagship',
      heroStart: [-7.84, 0, 2.5],
      heroTooCloseStart: [-7.84, 0, -7.4],
    });
  });

  it('#5 Cui Xuan (cx_boss / cx_hall): seated pouring tea before 26-blade wall -> holds seated during ch5_before -> sips & sets cup -> rises calmly', () => {
    verifyBossIntroChoreo({
      bossKind: 'cx_boss',
      roomId: 'cx_hall',
      heroStart: [0.0, 0, 5.5],
      heroTooCloseStart: [-0.98, 0, -10.5],
    });
    // Also verify mid-intro talkHoldAt pause & resume flow
    const root = new THREE.Group();
    const solids = new Solids();
    const sys = new BossIntroSystem();
    expect(sys.mountRoom({ root, solids, grid: null, roomId: 'cx_hall', bossKind: 'cx_boss' })).toBe(true);
    const h = new BattleActor(FINE_WHITE);
    const b = new BattleActor('cx_boss');
    const hp = new THREE.Vector3(0, 0, 5.5);
    const bp = new THREE.Vector3(-0.98, 0, -12.95);
    let midTalkTriggered = false;
    let finished = false;
    sys.start({
      bossKind: 'cx_boss',
      heroPos: hp,
      heroActor: h,
      bossPos: bp,
      bossActor: b,
      repeat: false,
      willTalk: true,
      onBanner: () => {},
      onMidTalk: () => { midTalkTriggered = true; },
      onFinish: () => { finished = true; },
    });
    for (let i = 0; i < 160 && !midTalkTriggered; i++) sys.step(1 / 60, false);
    expect(midTalkTriggered).toBe(true);
    expect(sys.waitingTalk).toBe(true);
    const tAtHold = sys.t;
    sys.step(1 / 60, false);
    expect(sys.t).toBeCloseTo(tAtHold, 4);
    sys.resumeAfterTalk();
    expect(sys.waitingTalk).toBe(false);
    for (let i = 0; i < 300 && sys.active; i++) sys.step(1 / 60, false);
    expect(finished).toBe(true);
    sys.dispose();
    h.dispose();
    b.dispose();
  });

  it('#6 Li Feng (nr1_boss / nr1_boss_yard): seated on post bench with 3 chained peasants -> whips iron chain onto shoulder -> rises while peasants recoil to wall', () => {
    verifyBossIntroChoreo({
      bossKind: 'nr1_boss',
      roomId: 'nr1_boss_yard',
      heroStart: [0.0, 0, 4.5],
      heroTooCloseStart: [0.0, 0, -4.0],
    });
  });

  it('#7 Yin Du (nr2_boss / nr2_boss_kiln): concealed in opaque voxel toxic mist -> 3 approaching bronze bells -> mist parts radially -> walks out raising bell', () => {
    verifyBossIntroChoreo({
      bossKind: 'nr2_boss',
      roomId: 'nr2_boss_kiln',
      heroStart: [0.0, 0, 7.2],
      heroTooCloseStart: [0.49, 0, 2.2],
    });
  });

  it('#8 Tie Zhen (nr3_boss / nr3_boss_forge): command terrace with twin war drums -> heavy steps synced to drum beats -> Tiger Guards part way -> shield slam', () => {
    verifyBossIntroChoreo({
      bossKind: 'nr3_boss',
      roomId: 'nr3_boss_forge',
      heroStart: [1.6, 0, 4.5],
      heroTooCloseStart: [1.6, 0, -2.8],
    });
  });

  it('#9 Xie Yuan (nr4_boss / nr4_boss_board): back-turned at high Go plinth -> places black stone -> 8 perimeter lamps ignite sequentially -> calm turn & descent', () => {
    verifyBossIntroChoreo({
      bossKind: 'nr4_boss',
      roomId: 'nr4_boss_board',
      heroStart: [0.0, 0, 5.0],
      heroTooCloseStart: [0.0, 0, -5.8],
    });
  });

  it('registers all 8 non-temple story bosses and excludes random pool bosses (which enter via room doorways)', () => {
    for (const k of ['ly_boss', 'xp_boss', 'wl_boss', 'cx_boss', 'nr1_boss', 'nr2_boss', 'nr3_boss', 'nr4_boss'] as const) {
      expect(hasCustomBossIntro(k)).toBe(true);
    }
    for (const pk of ['pb_heishan', 'pb_feixiong', 'pb_xianzhen', 'pb_yingge', 'pb_tiebi', 'pb_daowei'] as const) {
      expect(hasCustomBossIntro(pk)).toBe(false);
    }
  });
});
