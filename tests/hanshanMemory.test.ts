import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BattleActor } from '../src/present/bestiary/battle';
import { FATHER_DEF, CHILD_WENJIAO, KILLER_BIG } from '../src/present/act/hanshan_people';
import { stageForge, FORGE_HITS, HAND_TIME } from '../src/present/act/hanshanMemory';
import { HEARD } from '../src/present/look/heardWorld';
import { HeardOpening, heardRevealCamera, heardWalkCamera } from '../src/present/act/heardOpening';

describe('寒山坞父女', () => {
  it('锤声落在铁砧上，夺匣、倾炉、父亲手落先后可读，跳过后不残留道具', () => {
    const root = new THREE.Group();
    const dad = new BattleActor(FATHER_DEF), girl = new BattleActor(CHILD_WENJIAO), thief = new BattleActor(KILLER_BIG);
    const forge = stageForge(root, dad, girl, thief);
    const hammer = root.getObjectByName('smithHammer')!;
    const pan = root.getObjectByName('coalPan')!;
    const box = root.getObjectByName('lacquerCasket')!;
    const pose = (t: number) => forge.pose(t, 1 / 60);
    for (const t of FORGE_HITS) {
      pose(t - .25);
      expect(hammer.rotation.x).toBeLessThan(-.85);
      pose(t);
      expect(hammer.localToWorld(new THREE.Vector3(0, -.105, .2975)).y).toBeCloseTo(.91);
      expect(dad.bonePos('handR', 0, -.075, 0).distanceTo(hammer.getWorldPosition(new THREE.Vector3()))).toBeLessThan(.07);
    }
    pose(5.8);
    expect(pan.rotation.z).toBe(0);
    const oldX = box.position.x;
    const handleGap = () => thief.bonePos('handR', 0, -.075, 0).distanceTo(box.localToWorld(new THREE.Vector3(0, .405, 0)));
    expect(handleGap()).toBeLessThan(.12);
    pose(6.32);
    const lip = pan.localToWorld(new THREE.Vector3(.45, .63, -.124));
    const end = box.localToWorld(new THREE.Vector3(-.63, 0, .16));
    expect(end.distanceTo(lip)).toBeLessThan(.145);
    pose(6.58);
    expect(box.position.x).toBeGreaterThan(oldX + .14);
    expect(handleGap()).toBeLessThan(.12);
    pose(7.8);
    expect(pan.rotation.z).toBeGreaterThan(1.4);
    pose(10.76);
    const from = dad.bonePos('handR', 0, -.06, 0);
    pose(HAND_TIME);
    const to = dad.bonePos('handR', 0, -.06, 0);
    expect(from.y - to.y).toBeGreaterThan(.28);
    expect(to.y).toBeGreaterThan(.02);
    expect(to.y).toBeLessThan(.145);
    expect(girl.bonePos('handR').distanceTo(to)).toBeLessThan(.39);
    forge.dispose();
    for (const actor of [dad, girl, thief]) actor.dispose();
    expect(root.children).toHaveLength(0);
  });

  it('伏兵心跳中断后，月光和原场景恢复，红影及搭建方块全部移除', () => {
    const root = new THREE.Group(), lights = new THREE.Scene();
    const moon = new THREE.DirectionalLight(0xffffff, 1.25);
    moon.castShadow = true;
    lights.add(moon);
    const opening = new HeardOpening({ root, lights, cx: 0, cz: 0, pos: () => new THREE.Vector3(), lures: [] });
    try {
      expect(moon.intensity).toBe(0);
      const start = root.children.length;
      opening.listen([-4, 4, 0].map(x => ({ x, z: -6, yaw: 0 })));
      expect(root.children).toHaveLength(start + 3);
      opening.finish();
      expect(root.children).toHaveLength(start);
      expect(moon.intensity).toBeCloseTo(1.25);
      expect(HEARD.on).toBe(false);
    } finally {
      opening.dispose();
    }
    expect(root.children).toHaveLength(0);
  });

  it('声纹镜头留出向前的路，最后对准北门', () => {
    const follow = new THREE.Vector3(0, 0, 7);
    const entry = heardWalkCamera({ follow, wide: 0 });
    const last = heardWalkCamera({ follow, wide: 1 });
    expect(entry.base.z).toBeGreaterThan(follow.z);
    expect(entry.look.z).toBeLessThan(follow.z);
    expect(last.base.y).toBeGreaterThan(entry.base.y);
    expect(last.base.x).toBe(follow.x);
    const establish = heardRevealCamera(0, 0, 12, 0), land = heardRevealCamera(0, 0, 12, 1);
    expect(land.look[2]).toBeLessThan(0);
    expect(land.pos[2]).toBeLessThan(establish.pos[2]);
  });
});
