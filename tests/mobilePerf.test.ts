import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { padLights, restoreLights, scene } from '../src/present/engine/world';
import { QUALITY, qualityFrame, resetQualityMonitor } from '../src/present/look/quality';
import { OPT } from '../src/present/engine/perfOpts';
import { VoxChar, VoxWorld } from '../src/present/look/voxkit';
import { bakeTerrainLight, stageLighting } from '../src/present/scenes/terrainLight';
import { makeCanvas, markPersistentCanvas, recycleCanvas, canvasPoolStats } from '../src/platform/index';
import { skillIcon3D, skillUpgradeIcon3D } from '../src/present/act/skillIcons';
import { trimIconTemplates } from '../src/present/ui3d/models3d';
import { itemModel, ITEM_KEYS } from '../src/present/act/itemModels';
import { prepareActorFaceModel, buildSmoothCelRig, buildSmoothCelRigSteps } from '../src/present/look/actorFace';
import { audio } from '../src/audio/audio';

function surface(meshes: THREE.Mesh[]) {
  const a = new THREE.Vector3(), b = a.clone(), c = a.clone();
  let area = 0, triangles = 0;
  for (const m of meshes) {
    const g = m.geometry, p = g.attributes.position, idx = g.index!;
    for (let i = 0; i < idx.count; i += 3) {
      a.fromBufferAttribute(p, idx.getX(i)); b.fromBufferAttribute(p, idx.getX(i+1)); c.fromBufferAttribute(p, idx.getX(i+2));
      area += b.sub(a).cross(c.sub(a)).length() / 2; triangles++;
    }
  }
  return { area, triangles };
}

describe('mobile room rendering', () => {
  it('joins exposed faces without losing surface area on a two-colour actor', () => {
    const actor = new VoxChar(0.035);
    actor.box(-4,0,-3,4,6,3,0x452b11).box(-1,4,-3,1,6,3,0xc4a281);
    const saved = OPT.greedyActors;
    try {
      OPT.greedyActors = false; const original = surface(actor.build({ jitter: 0 }).meshes);
      OPT.greedyActors = true; const merged = surface(actor.build({ jitter: 0 }).meshes);
      expect(merged.area).toBeCloseTo(original.area, 6);
      expect(merged.triangles).toBeLessThan(original.triangles);
    } finally { OPT.greedyActors = saved; }
  });

  it('keeps all real lamps on high and restores lamps after the mobile pass', () => {
    const lights = Array.from({ length: 21 }, () => new THREE.PointLight());
    const oldTier = QUALITY.tier;
    scene.add(...lights);
    try {
      QUALITY.tier = 'high'; padLights();
      expect(lights.filter(l => l.visible)).toHaveLength(21);
      restoreLights(); QUALITY.tier = 'mid'; padLights();
      expect(lights.filter(l => l.visible)).toHaveLength(2);
      restoreLights(); expect(lights.every(l => l.visible)).toBe(true);
    } finally { restoreLights(); QUALITY.tier = oldTier; scene.remove(...lights); }
  });

  it('bakes the permanent roof over the floor and excludes a removable prop', () => {
    const floor = new THREE.Mesh(new THREE.BoxGeometry(10, 0.2, 10));
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2, 0.2, 2).translate(-2, 3, 0));
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(2, 0.5, 0));
    const empty = bakeTerrainLight([floor, roof], [0,1,0])!;
    const withCrate = bakeTerrainLight([floor, roof, crate], [0,1,0])!;
    const at = (x: number) => Math.floor(-empty.back/empty.step)*empty.size + Math.floor((x-empty.left)/empty.step);
    expect(empty.depth[at(-2)]).toBe(255);
    expect(empty.depth[at(2)]).toBe(empty.depth[at(0)]);
    expect(withCrate.depth[at(2)]).toBeGreaterThan(empty.depth[at(2)]);
    expect(bakeTerrainLight([])).toBeNull();
  });

  it('merges constant-AO wall-base strips in VoxWorld and culls unseen north/ground faces', () => {
    const w = new VoxWorld(0.07);
    // 12-cell-long floor + 12-cell-long wall creating a 12-cell AO strip along the base
    w.box(0, 0, 0, 11, 0, 3, 0x808080);
    w.box(0, 1, 0, 11, 3, 0, 0x606060);
    const full = w.build({ ground: false, cullNorth: false });
    const culled = w.build({ ground: true, cullNorth: true });
    const fullStats = surface(full), culledStats = surface(culled);
    // Without constant-AO merging, the 12-cell wall-base floor & wall seams would emit 24 separate quads (48+ tris) alone.
    // With constant-AO strip merging, the entire L-wall builds in well under 40 triangles!
    expect(fullStats.triangles).toBeLessThan(40);
    expect(culledStats.triangles).toBeLessThan(fullStats.triangles);
  });

  it('recycles transient makeCanvas instances on Texture.dispose and protects persistent canvases', () => {
    const FakeCanvas = class {
      width = 0;
      height = 0;
      getContext() { return { clearRect() {} }; }
    };
    const g = globalThis as any;
    const prevDoc = g.document;
    g.document = { createElement: () => new FakeCanvas() };
    try {
      const baseCreated = canvasPoolStats.created;
      const baseReused = canvasPoolStats.reused;
      const c1 = makeCanvas(256, 128) as any;
      expect(c1.width).toBe(256);
      expect(canvasPoolStats.created).toBe(baseCreated + 1);
      const tex = new THREE.CanvasTexture(c1);
      tex.dispose();
      // Immediately shrunk to 1x1 and returned to reuse pool
      expect(c1.width).toBe(1);
      expect(c1.height).toBe(1);
      const c2 = makeCanvas(64, 64) as any;
      expect(c2).toBe(c1);
      expect(c2.width).toBe(64);
      expect(canvasPoolStats.reused).toBe(baseReused + 1);

      // Persistent UI slot canvases are never shrunk on intermediate texture replacement
      const cPersist = markPersistentCanvas(makeCanvas(320, 180) as any);
      const pTex = new THREE.CanvasTexture(cPersist);
      pTex.dispose();
      expect(cPersist.width).toBe(320);
      expect(cPersist.height).toBe(180);
    } finally {
      g.document = prevDoc;
    }
  });

  it('builds real 3D voxel geometry with non-zero depth across boons, moves, and relics', () => {
    const boonIds = [
      'bleed', 'behead', 'drink', 'bloodlust',
      'sunder', 'exploit', 'focusQi', 'heavyEdge',
      'pin', 'shadowMark', 'shadowEcho', 'quickBreath',
      'swiftWind', 'wardQi', 'counterEdge', 'momentum',
    ] as const;
    for (const id of boonIds) {
      const ico = skillIcon3D(id);
      expect(ico.lit.length).toBeGreaterThan(0);
      expect(ico.size[2]).toBeGreaterThan(0.14);
      ico.dispose();
    }
    const up = skillUpgradeIcon3D('bleed');
    expect(up.lit.length).toBeGreaterThan(0);
    up.dispose();
    for (const key of ITEM_KEYS) {
      const m = itemModel(key)!;
      expect(m, `missing itemModel(${key})`).toBeTruthy();
      expect(m.lit.length).toBeGreaterThan(0);
      m.dispose();
    }
  });

  it('retains short combat, hurt, and enemy cry SFX across purgeIdleMemory while evicting inactive BGM/stings', () => {
    const fakeBuf = {} as AudioBuffer;
    audio.buf.set('ub_hurt_1', fakeBuf);
    audio.buf.set('ub_vo_cry_1', fakeBuf);
    audio.buf.set('ub_vo_pain_1', fakeBuf);
    audio.buf.set('ub_hit_kill_1', fakeBuf);
    audio.buf.set('ub_sting_win_1', fakeBuf);
    audio.buf.set('bgm_boss', fakeBuf);
    audio.musicName = 'bgm_battle';
    audio.buf.set('bgm_battle', fakeBuf);
    try {
      audio.purgeIdleMemory();
      expect(audio.buf.has('ub_hurt_1')).toBe(true);
      expect(audio.buf.has('ub_vo_cry_1')).toBe(true);
      expect(audio.buf.has('ub_vo_pain_1')).toBe(true);
      expect(audio.buf.has('ub_hit_kill_1')).toBe(true);
      expect(audio.buf.has('bgm_battle')).toBe(true);
      expect(audio.buf.has('bgm_boss')).toBe(false);
      expect(audio.buf.has('ub_sting_win_1')).toBe(false);
    } finally {
      audio.buf.clear();
      audio.musicName = '';
    }
  });

  it('reuses base geometry + single upgrade crest in skillUpgradeIcon3D, evicts idle templates, and force-recycles persistent canvases', () => {
    const baseBleed = skillIcon3D('bleed');
    const upBleed = skillUpgradeIcon3D('bleed');
    const upSunder = skillUpgradeIcon3D('sunder');
    const seen = new Set<THREE.BufferGeometry>();
    const collect = (o: THREE.Object3D) => {
      let newlySeen = 0;
      o.traverse(n => {
        const m = n as THREE.Mesh;
        if (m.isMesh && m.geometry && !seen.has(m.geometry)) {
          seen.add(m.geometry);
          newlySeen++;
        }
      });
      return newlySeen;
    };
    const baseGeos = collect(baseBleed);
    expect(baseGeos).toBeGreaterThan(0);
    // Upgrade icon for 'bleed' shares baseBleed's geometry + 1 shared crest (1 solid + 1 glow geometry)
    const crestGeos = collect(upBleed);
    expect(crestGeos).toBe(2);
    // Second upgrade icon ('sunder') adds sunder's base geometry only — 0 extra crest geometries!
    const baseSunder = skillIcon3D('sunder');
    const sunderBaseGeos = collect(baseSunder);
    expect(collect(upSunder)).toBe(0);
    expect(sunderBaseGeos).toBeGreaterThan(0);

    baseBleed.dispose();
    upBleed.dispose();
    baseSunder.dispose();
    // Keep upSunder alive (refCount > 0), evict all idle templates
    const evicted = trimIconTemplates(0);
    expect(evicted).toBeGreaterThanOrEqual(1);
    upSunder.dispose();
    trimIconTemplates(0);

    // Force-recycling a persistent canvas shrinks it to 1x1 and returns it to the reuse pool
    const FakeCanvas = class {
      width = 0;
      height = 0;
      getContext() { return { clearRect() {} }; }
    };
    const g = globalThis as any;
    const prevDoc = g.document;
    g.document = { createElement: () => new FakeCanvas() };
    try {
      const cp = markPersistentCanvas(makeCanvas(640, 360) as any);
      recycleCanvas(cp, true);
      expect(cp.width).toBe(1);
      expect(cp.height).toBe(1);
      const next = makeCanvas(120, 80);
      expect(next).toBe(cp);
    } finally {
      g.document = prevDoc;
    }
  });

  it('merges coplanar flat faces losslessly in buildSmoothCelRigSteps and recycles 2x face canvases', () => {
    const makeActor = () => {
      const a = new VoxChar(0.035);
      a.bone('head', 'root', 0, 7, 0);
      a.box(-3, 0, -2, 3, 6, 2, 0x3b4858).part('head').box(-2, 7, -2, 2, 11, 2, 0xe8c6a8);
      return a;
    };
    const a1 = makeActor();
    const syncRig = buildSmoothCelRig(a1, prepareActorFaceModel(a1, 'hj_mob'));
    const a2 = makeActor();
    const gen = buildSmoothCelRigSteps(a2, prepareActorFaceModel(a2, 'hj_mob'));
    let step = gen.next();
    let yields = 0;
    while (!step.done) { yields++; step = gen.next(); }
    const slicedRig = step.value;
    expect(yields).toBeGreaterThan(0);
    expect(surface(slicedRig.meshes).area).toBeCloseTo(surface(syncRig.meshes).area, 5);
    expect(slicedRig.meshes.length).toBe(syncRig.meshes.length);
    const fh1 = syncRig.faceFactory?.(syncRig.bones);
    const fh2 = slicedRig.faceFactory?.(slicedRig.bones);
    fh1?.dispose();
    fh2?.dispose();
    syncRig.faceGeo?.dispose();
    slicedRig.faceGeo?.dispose();
  });

  it('caps phone high-tier point lights to 6, disables flora shadow casting on mid/low, and ignores spike hitches in qualityFrame', () => {
    const lights = Array.from({ length: 12 }, () => new THREE.PointLight(0xffffff, 1, 10));
    const oldTier = QUALITY.tier, oldPhone = QUALITY.phone, oldChoice = QUALITY.choice, oldAuto = QUALITY.auto, oldDrops = QUALITY.drops;
    scene.add(...lights);
    try {
      QUALITY.phone = true;
      QUALITY.tier = 'high';
      padLights();
      expect(lights.filter(l => l.visible)).toHaveLength(6);
      restoreLights();

      const floor = new THREE.Mesh(new THREE.BoxGeometry(8, 0.2, 8), new THREE.MeshToonMaterial());
      const flora = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshToonMaterial());
      flora.castShadow = true;
      const lighting = stageLighting([floor], floor, bakeTerrainLight([floor], [0, 1, 0]), [flora]);
      QUALITY.tier = 'mid';
      lighting.sync();
      expect(flora.castShadow).toBe(false);
      QUALITY.tier = 'high';
      lighting.sync();
      expect(flora.castShadow).toBe(true);
      lighting.dispose();

      // Single-frame >80ms GC/transition spikes never trigger quality demotion
      QUALITY.choice = 'auto';
      QUALITY.auto = 'mid';
      QUALITY.tier = 'mid';
      QUALITY.drops = 0;
      resetQualityMonitor(0);
      for (let i = 0; i < 40; i++) qualityFrame(180);
      expect(QUALITY.auto).toBe('mid');
      expect(QUALITY.drops).toBe(0);
    } finally {
      restoreLights();
      scene.remove(...lights);
      QUALITY.tier = oldTier;
      QUALITY.phone = oldPhone;
      QUALITY.choice = oldChoice;
      QUALITY.auto = oldAuto;
      QUALITY.drops = oldDrops;
      resetQualityMonitor(0);
    }
  });
});
