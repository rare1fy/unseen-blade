import { describe, expect, it, vi } from 'vitest';
import { Group, Mesh } from 'three';
import { FloorGrid } from '../src/present/asm/roomShape';
import { MAP_BY_ID, mapShape, mapStage } from '../src/present/asm/roomMaps';
import { V3 } from '../src/present/engine/world';
import { chapterRoom } from '../src/present/act/campaign';
import { ChapterArrival, roomMotif } from '../src/present/act/chapterArrival';
import { reviewQuery } from '../src/present/act/cinemaReview';
import { Hero, type HeroWorld } from '../src/present/act/hero';
import { FINE_WHITE } from '../src/present/act/heroineFine';
import { Input } from '../src/present/act/input';
import { Solids } from '../src/present/act/solids';
import { YardSetpiece } from '../src/present/act/yardSetpiece';
import '../src/present/act/foes/north_models';
import { templePlaybackRate } from '../src/present/act/templeT2Runner';

describe('战役试映与首遇', () => {
  it('按实际战役顺序覆盖九章，营地复用时仍有各自的首次标记', () => {
    const keys = new Set<string>(), accents = new Set<string>();
    expect(reviewQuery('?title=1')).toBeNull();
    expect(reviewQuery('?cinema=10')).toBeNull();
    expect(reviewQuery('?cinema=5&beat=3')).toMatchObject({ last: true, shift: true });
    expect(reviewQuery('?cinema=9&beat=road&room=4')).toMatchObject({ room: 4, road: true, shift: false });
    expect(reviewQuery('?cinema=2&beat=road&room=6')).toMatchObject({ room: 0 });
    expect(reviewQuery('?cinema=0&beat=2')).toMatchObject({ n: 0, shift: true, road: false });
    for (let n = 1; n <= 9; n++) {
      const { route, region, road } = reviewQuery('?cinema=' + n + '&beat=road')!;
      expect(road).toBe(true);
      for (let i = 0; i < 6; i++) {
        const plan = chapterRoom(route, region, i);
        const part = roomMotif(route, region, i, plan)!;
        expect(part.sound).toBeTruthy();
        expect(part.tracks).toBeGreaterThan(0);
        expect(part.quiet).toBe(['rest', 'shop'].includes(plan.type));
        keys.add(part.key);
        accents.add(part.accent);
      }
      const boss = chapterRoom(route, region, 6);
      expect(roomMotif(route, region, 6, boss)).toBeNull();
      expect(roomMotif(route, region, 0, boss)).toBeNull();
    }
    expect(keys.size).toBe(54);
    expect(accents.size).toBe(9);
  });

  it('黄巾残村六间首入都保留镜头和落音标记，地面不再画金色虚线', () => {
    for (let visit = 0; visit < 6; visit++) {
      const root = new Group(), mark = vi.fn(), plan = chapterRoom('south', 0, visit);
      const part = roomMotif('south', 0, visit, plan)!;
      const m = MAP_BY_ID[plan.map!];
      mapStage(m);
      const shot = new ChapterArrival(part, root, new FloorGrid(mapShape(m)), V3(), mark);
      const camera = {base: V3(0, 8, 7), look: V3(), fov: 54};
      for (let i = 0; i < 60; i++) {
        shot.update(1/60);
        expect(root.children).toHaveLength(0);
      }
      shot.frame(camera);
      expect(camera.fov).toBeLessThan(54);
      expect(mark).toHaveBeenCalledTimes(1);
      shot.dispose();
    }
  });

  it('场面可被中止，接手时镜头归位，首次落音才记已见', () => {
    const root = new Group(), mark = vi.fn(), plan = chapterRoom('south', 1, 0);
    const part = roomMotif('south', 1, 0, plan)!;
    const m = MAP_BY_ID[plan.map!];
    mapStage(m);
    const grid = new FloorGrid(mapShape(m));
    new ChapterArrival(part, root, grid, V3(), mark).dispose();
    expect(mark).not.toHaveBeenCalled();
    const shot = new ChapterArrival(part, root, grid, V3(), mark);
    const camera = {base: V3(0, 8, 7), look: V3(), fov: 54};
    const mesh = root.children[0] as Mesh;
    const disposed = vi.fn();
    mesh.geometry.addEventListener('dispose', disposed);
    for (let i = 0; i < 60; i++) shot.update(1/60);
    expect(mesh.geometry.drawRange.count).toBeGreaterThan(0);
    for (let i = 0; i < 180; i++) if (shot.update(1/60)) break;
    shot.frame(camera);
    expect(camera.base.x).toBeCloseTo(0);
    expect(camera.fov).toBeCloseTo(54);
    expect(mark).toHaveBeenCalledTimes(1);
    expect(root.children).toHaveLength(0);
    expect(disposed).toHaveBeenCalledTimes(1);
  });

  it.each([30,60,120])('%i 帧下保护期始终可见，真正受击才闪烁', hz => {
    const hero = new Hero(V3(), FINE_WHITE), input = new Input();
    const world = { stickWorld: () => V3(), clamp: () => {}, foes: [] } as unknown as HeroWorld;
    const visible = () => { input.frame(1/hz); hero.update(1/hz, input, world); return hero.a.root.visible; };
    try {
      hero.inv = .75;
      expect(hero.hurt(1, V3())).toBe(false);
      expect(Array.from({length: hz}, visible).every(Boolean)).toBe(true);
      expect(hero.hurt(1, V3())).toBe(true);
      expect(Array.from({length: Math.ceil(.18*hz)}, visible)).toContain(false);
      hero.inv = 2;
      expect(Array.from({length: hz}, visible).every(Boolean)).toBe(true);
    } finally { hero.a.dispose(); }
  });

  it.each([30,60,120])('%i 帧下升台保留两次起跳和末段落脚', hz => {
    let t = 0, elapsed = 0;
    while (t < 9 && elapsed < 12) { t += templePlaybackRate(t)/hz; elapsed += 1/hz; }
    expect(elapsed).toBeGreaterThan(6.7);
    expect(elapsed).toBeLessThan(7.6);
    for (const contact of [0, 4.38, 5.25, 6.57, 8.8, 9]) expect(templePlaybackRate(contact)).toBe(1);
  });

  it('囚营只开命中一侧，重复劈空不计数，转场跳过后落在新场地', () => {
    const m = MAP_BY_ID.nr1_boss_yard;
    mapStage(m);
    const sp = mapShape(m), grid = new FloorGrid(sp), solids = new Solids(), root = new Group();
    const rescued: number[] = [], pos = V3(-8.4, 0, -8);
    const yard = new YardSetpiece({root, sp, grid, solids, heroPos: () => pos, heroY: () => 0,
      refreshNav() {}, placeHeroSafe(x,z) { pos.set(x,0,z); }, ensureFoesSafe() {}, hurtHero() {},
      setHeroInv() {}, onRescue: n => rescued.push(n) }, false);
    try {
      yard.breakLocks(pos, 3, 0, .4);
      expect(rescued).toEqual([]);
      yard.breakLocks(pos, 3, Math.PI, .4);
      yard.breakLocks(pos, 3, Math.PI, .4);
      for (let i = 0; i < 135; i++) yard.update(1/30, false);
      expect(rescued).toEqual([1]);
      expect(yard.state()).toMatchObject({ rescued: 1, conscriptsGone: 3 });
      pos.x = -4;
      yard.breakLocks(pos, 3, Math.PI, .4);
      yard.startShift(true);
      yard.breakLocks(pos, 10);
      expect(rescued).toEqual([1,2]);
      expect(yard.state()).toMatchObject({ shifted: true, towerLanded: true, conscriptsGone: 6 });
    } finally { yard.dispose(); }
  });
});
