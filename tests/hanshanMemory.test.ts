import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BattleActor } from '../src/present/bestiary/battle';
import { FATHER_DEF, CHILD_WENJIAO, KILLER_BIG } from '../src/present/act/hanshan_people';
import { stageForge, stageAftermath, FORGE_HITS, HAND_TIME } from '../src/present/act/hanshanMemory';
import { HEARD, HEARDU } from '../src/present/look/heardWorld';
import { heelStrike, HeardOpening, heardRevealCamera, heardWalkCamera } from '../src/present/act/heardOpening';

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

  it('四镜版手落雪地之后女孩追握，遗留道具不会悬浮', () => {
    const root = new THREE.Group(), dad = new BattleActor(FATHER_DEF), girl = new BattleActor(CHILD_WENJIAO);
    const family = stageAftermath(root, dad, girl);
    try {
      expect(root.getObjectByName('lacquerCasket')).toBeUndefined();
      for (const name of ['smithHammer', 'coalPan']) {
        const box = new THREE.Box3().setFromObject(root.getObjectByName(name)!);
        expect(Math.abs(box.min.y)).toBeLessThan(.021);
      }
      const pose = (t: number) => {
        family.pose(t, 1 / 30);
        return [dad.bonePos('handR', 0, -.06, 0), girl.bonePos('handR')];
      };
      const [raised] = pose(HAND_TIME - .7), [fallen, reaching] = pose(HAND_TIME);
      const [rest, held] = pose(HAND_TIME + .57);
      expect(raised.y - fallen.y).toBeGreaterThan(.28);
      expect(reaching.y - held.y).toBeGreaterThan(.03);
      expect(held.distanceTo(rest)).toBeLessThan(.34);
    } finally {
      family.dispose(); dad.dispose(); girl.dispose();
    }
    expect(root.children).toHaveLength(0);
  });

  it('真正换脚时才产生声音，停步和重新混入步态时不补拍', () => {
    expect([undefined, .14, .49, .5, .5, .89, .03, .13].map((p, i, all) =>
      heelStrike(all[i - 1], p)).filter(Boolean)).toEqual(['R', 'L']);
    expect(heelStrike(.85, undefined)).toBeUndefined();
    expect(heelStrike(undefined, .08)).toBeUndefined();
  });

  it('伏兵心跳中断后，月光和原场景恢复，红影及搭建方块全部移除', () => {
    const root = new THREE.Group(), lights = new THREE.Scene();
    const moon = new THREE.DirectionalLight(0xffffff, 1.25);
    moon.castShadow = true;
    lights.add(moon);
    const actor = new BattleActor(CHILD_WENJIAO);
    const opening = new HeardOpening({ root, lights, actor, cx: 0, cz: 0, pos: () => new THREE.Vector3(), lures: [] });
    try {
      expect(moon.intensity).toBe(0);
      const start = root.children.length;
      opening.listen([-4, 4, 0].map(x => ({ actor, x, z: -6, yaw: 0 })));
      expect(root.children).toHaveLength(start + 3);
      opening.finish();
      expect(root.children).toHaveLength(start);
      expect(moon.intensity).toBeCloseTo(1.25);
      expect(HEARD.on).toBe(false);
      expect(HEARDU.uHeardWalk.value).toBe(0);
    } finally {
      opening.dispose(); actor.dispose();
    }
    expect(root.children).toHaveLength(0);
  });

  it.each([16 / 9, 844 / 390, 4 / 3])('停步时斗笠与门槛分开，机位缓移后停稳，宽高比 %f', aspect => {
    const follow = new THREE.Vector3(0, 0, 10);
    const camera = new THREE.PerspectiveCamera(42, aspect, .1, 200);
    for (const t of [0, 2, 5]) {
      const key = heardWalkCamera({ follow, wide: 0, t });
      camera.position.copy(key.base); camera.lookAt(key.look); camera.updateMatrixWorld();
      const gate = new THREE.Vector3(0, 0, -12.74).project(camera);
      const hat = new THREE.Vector3(0, 2, follow.z).project(camera);
      expect(gate.x - hat.x).toBeGreaterThan(.32);
      expect(Math.abs(gate.y)).toBeLessThan(.85);
      expect(Math.abs(follow.clone().project(camera).y)).toBeLessThan(.99);
    }
    expect(heardWalkCamera({ follow, wide: 0, t: 5 })).toEqual(heardWalkCamera({ follow, wide: 0, t: 20 }));
  });

  it('声纹镜头留出向前的路，最后对准北门', () => {
    const follow = new THREE.Vector3(0, 0, 7);
    const entry = heardWalkCamera({ follow, wide: 0 });
    const last = heardWalkCamera({ follow, wide: 1 });
    expect(entry.base.z).toBeGreaterThan(follow.z);
    expect(entry.look.z).toBeLessThan(follow.z);
    expect(last.base.y).toBeGreaterThan(entry.base.y);
    expect(last.base.x).toBeGreaterThan(follow.x);
    const establish = heardRevealCamera(0, 0, 12, 0), land = heardRevealCamera(0, 0, 12, 1);
    expect(land.look[2]).toBeLessThan(0);
    expect(land.pos[2]).toBeLessThan(establish.pos[2]);
  });
});
