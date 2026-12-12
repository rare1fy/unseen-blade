import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { BattleActor } from '../src/present/bestiary/battle';
import { FINE_WHITE } from '../src/present/act/heroineFine';
import '../src/present/act/foes/hj_models';
import '../src/present/act/foes/hj_poses';
import showSrc from '../src/present/act/show.ts?raw';
import {
  TempleBossIntroController,
  buildTempleHeadlessStatue,
  buildTempleRainPuddle,
  SHILEI_STATUE_PERCH,
  SHILEI_PUDDLE_LAND,
} from '../src/present/act/templeBossIntro';

describe('Task 4 #1: Shi Lei statue-plunge boss intro & removal of 11.5m sky-drop bossDrops', () => {
  it('removes legacy act-125 11.5m sky-drop bossDrops from show.ts while preserving prologue Cui Xuan', () => {
    expect(showSrc).not.toContain('bossDrops');
    expect(showSrc).not.toContain('bossDropStep');
    expect(showSrc).not.toContain('p.y + 11.5');
    expect(showSrc).toContain('if (this.prologue === 4)');
  });

  it('builds weathered headless Han statue with perch height 3.92m and rain puddle cleanly', () => {
    const statue = buildTempleHeadlessStatue();
    const box = new THREE.Box3().setFromObject(statue);
    expect(box.min.y).toBeCloseTo(0, 1);
    expect(box.max.y).toBeGreaterThanOrEqual(SHILEI_STATUE_PERCH[1]);
    expect(box.max.y).toBeLessThanOrEqual(4.35);

    const puddle = buildTempleRainPuddle();
    expect(puddle.group.children.length).toBeGreaterThan(4);
    puddle.setFlash(0.8);
    puddle.setOpacity(0);
    expect(puddle.group.visible).toBe(false);
  });

  it('drives first-visit (4.35s) and repeat-visit (1.65s) Shi Lei plunge with zero non-air teleports or yaw snaps', () => {
    const heroActor = new BattleActor(FINE_WHITE);
    const bossActor = new BattleActor('hj_boss');
    const ctrl = new TempleBossIntroController();

    for (const repeat of [false, true]) {
      const heroPos = new THREE.Vector3(0, 0, 7.2);
      const bossPos = new THREE.Vector3(...SHILEI_STATUE_PERCH);
      let impacted = false;
      let bannered = false;
      let finished = false;
      ctrl.start({
        heroPos,
        heroActor,
        bossPos,
        bossActor,
        repeat,
        callbacks: {
          onImpact: () => { impacted = true; },
          onBanner: () => { bannered = true; },
          onFinish: () => { finished = true; },
        },
      });
      expect(ctrl.active).toBe(true);
      expect(bossPos.y).toBeCloseTo(SHILEI_STATUE_PERCH[1], 3);
      if (repeat) {
        expect(ctrl.dur).toBeGreaterThanOrEqual(1.0);
        expect(ctrl.dur).toBeLessThanOrEqual(2.0);
      } else {
        expect(ctrl.dur).toBeGreaterThanOrEqual(3.2);
        expect(ctrl.dur).toBeLessThanOrEqual(5.0);
      }

      const dt = 1 / 60;
      let prevH = heroPos.clone();
      let prevB = bossPos.clone();
      let prevHy = heroActor.yaw;
      let prevBy = bossActor.yaw;
      let maxNonAirBossJump = 0;
      let maxHeroJump = 0;
      let maxYawSnapDeg = 0;
      let sawAir = false;

      for (let step = 0; step < 360 && ctrl.active; step++) {
        ctrl.step(dt, false);
        const last = ctrl.auditFrames[ctrl.auditFrames.length - 1];
        const dh = Math.hypot(heroPos.x - prevH.x, heroPos.z - prevH.z);
        const db = Math.hypot(bossPos.x - prevB.x, bossPos.z - prevB.z);
        maxHeroJump = Math.max(maxHeroJump, dh);
        if (last?.phase === 'leap') sawAir = true;
        else maxNonAirBossJump = Math.max(maxNonAirBossJump, db);

        const dHy = Math.abs(Math.atan2(Math.sin(heroActor.yaw - prevHy), Math.cos(heroActor.yaw - prevHy))) * (180 / Math.PI);
        const dBy = Math.abs(Math.atan2(Math.sin(bossActor.yaw - prevBy), Math.cos(bossActor.yaw - prevBy))) * (180 / Math.PI);
        maxYawSnapDeg = Math.max(maxYawSnapDeg, dHy, dBy);

        prevH.copy(heroPos);
        prevB.copy(bossPos);
        prevHy = heroActor.yaw;
        prevBy = bossActor.yaw;
      }

      expect(finished).toBe(true);
      expect(impacted).toBe(true);
      expect(bannered).toBe(true);
      expect(sawAir).toBe(true);
      expect(bossPos.x).toBeCloseTo(SHILEI_PUDDLE_LAND[0], 2);
      expect(bossPos.y).toBeCloseTo(0, 3);
      expect(bossPos.z).toBeCloseTo(SHILEI_PUDDLE_LAND[2], 2);
      expect(maxHeroJump).toBeLessThanOrEqual(0.18);
      expect(maxNonAirBossJump).toBeLessThanOrEqual(0.18);
      expect(maxYawSnapDeg).toBeLessThanOrEqual(20);
    }

    ctrl.dispose();
    heroActor.dispose();
    bossActor.dispose();
  });

  it('mounts Frame-0 statue watcher and clears hero forward out of puddle without backward steps', () => {
    const parent = new THREE.Group();
    const heroActor = new BattleActor(FINE_WHITE);
    const bossActor = new BattleActor('hj_boss');
    const ctrl = new TempleBossIntroController();

    ctrl.mountPerchWatcher(parent);
    expect(parent.children.length).toBe(1);
    expect(parent.children[0].position.y).toBeCloseTo(SHILEI_STATUE_PERCH[1], 3);
    ctrl.updateWatcher(1 / 60, new THREE.Vector3(0, 0, 4));
    expect(parent.children[0].visible).toBe(true);

    // Hero finishes Wave 0 right inside the puddle — must jog forward to clear landing zone with zero backward steps
    const heroPos = new THREE.Vector3(0.4, 0, -7.2);
    const bossPos = new THREE.Vector3(...SHILEI_STATUE_PERCH);
    ctrl.start({ heroPos, heroActor, bossPos, bossActor, repeat: false });
    expect(parent.children[0].visible).toBe(false);

    let prev = heroPos.clone();
    let backward = 0;
    for (let i = 0; i < 300 && ctrl.active; i++) {
      ctrl.step(1 / 60, false);
      const d = Math.hypot(heroPos.x - prev.x, heroPos.z - prev.z);
      if (d > 0.015) {
        const mv = Math.atan2(heroPos.x - prev.x, heroPos.z - prev.z);
        const ang = Math.abs(Math.atan2(Math.sin(mv - heroActor.yaw), Math.cos(mv - heroActor.yaw))) * (180 / Math.PI);
        if (ang > 120) backward++;
      }
      prev.copy(heroPos);
    }
    expect(backward).toBe(0);
    expect(Math.hypot(heroPos.x - SHILEI_PUDDLE_LAND[0], heroPos.z - SHILEI_PUDDLE_LAND[2])).toBeGreaterThanOrEqual(3.5);

    ctrl.dispose();
    heroActor.dispose();
    bossActor.dispose();
  });
});
