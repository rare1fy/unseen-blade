// 寒山坞西铸坊。父亲脚下为原点，女儿在左，木匣在右，镜头始终留在院子一侧。
// The blocking uses one clock across cuts, including the two hammer strikes and
// the overturned pan. A dropped or late frame never integrates a second fall.
import * as THREE from 'three';
import type { BattleActor } from '../bestiary/battle';
import { VoxChar } from '../look/voxkit';
import { reachForProp } from './bossIntros/propContact';
import { articulateArms, plantStance } from './foes/stageRig';
import { childPose, childSnap, killerPose, killerSnap } from './hanshan_people';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const step = (t: number, start: number, end: number) => THREE.MathUtils.smoothstep(t, start, end);
export const FORGE_HITS = [0.48, 1.53] as const;
export const EMBER_TIME = 7.18;
export const HAND_TIME = 11.72;
export const FORGE_ORIGIN = [-2.65, 0, -3.65] as const;
const voxel = 0.035;

// The first strike cues her glance. The second rings out without a third.
export function smithLift(t: number) {
  const [a, b] = FORGE_HITS;
  return 1 - step(t, a - 0.32, a) + step(t, a, a + 0.66) - step(t, b - 0.34, b)
    + 0.12 * (step(t, b, b + 0.12) - step(t, b + 0.12, b + 0.46));
}

// These are stage props. A single mesh for each rigid moving piece, in real
// metres. Don't share disposal ownership with any actor's cached template.
function buildTools(parent: THREE.Group) {
  const meshes: THREE.BufferGeometry[] = [];
  function part(name: string, make: (v: VoxChar) => void, x: number, y: number, z: number) {
    const v = new VoxChar(voxel);
    make(v);
    const model = v.build({ jitter: .015, rim: .2, self: .13, edge: .15 });
    for (const m of model.meshes) meshes.push(m.geometry);
    model.root.name = name;
    parent.add(model.root);
    model.root.position.set(x, y, z);
    return model.root;
  }
  const dark = 0x302128, grain = 0x774434, brass = 0xd79a4a;
  // A blackened stump and an iron block. The bright bar is the exact contact plane.
  part('smithBlock', v => {
    v.box(-6, 0, -4, 5, 16, 4, grain);
    for (const y of [2, 13]) v.box(-7, y, -5, 6, y + 1, 5, dark);
    v.box(-6, 17, -4, 5, 18, 4, 0x272435);
    v.box(-4, 19, -3, 3, 21, 3, 0x353140);
    v.box(-8, 22, -3, 7, 23, 3, 0x514c50);
    v.box(-8, 24, -3, 7, 24, 3, 0x908889);
    v.box(-9, 25, -1, 10, 25, 0, 0xba2c11, 0.45);
    v.box(-4, 25, -1, 4, 25, 0, 0xffac38, 1.4);
  }, -.37, 0, .61);
  const hammer = part('smithHammer', v => {
    v.box(-1, -1, -4, 0, 0, 9, grain);
    v.box(-1, -1, -4, 0, 0, -4, brass);
    v.box(-2, -3, 6, 1, 3, 10, 0x3e3842);
    v.box(-2, 3, 6, 1, 3, 10, 0xc6b9ac);
    v.box(-2, -3, 6, 1, -3, 10, 0x7b7270);
    v.box(-3, -1, 7, 2, 0, 9, brass);
  }, -.37, 29 * voxel, .61 - 8.5 * voxel);
  part('smithTrestle', v => {
    for (const x of [-9, 7]) {
      v.box(x, 0, -4, x + 1, 18, 4, grain);
      v.box(x - 1, 0, -4, x + 2, 1, 4, dark);
    }
    v.box(-11, 18, -5, 10, 19, 5, grain);
    v.box(-10, 8, -1, 10, 9, 0, dark);
  }, .86, 0, .45);
  const casket = part('lacquerCasket', v => {
    v.box(-18, 0, -5, 17, 7, 4, 0x971b19);
    v.box(-18, 6, -5, 17, 6, 4, dark);
    v.box(-17, 8, -4, 16, 8, 3, 0x601414);
    for (const x of [-17, 14]) {
      v.box(x, 0, -6, x + 2, 8, 5, brass);
      v.box(x + 1, 1, 5, x + 1, 2, 5, dark);
    }
    v.box(-2, 3, 5, 1, 7, 5, brass);
    v.box(-1, 4, 6, 0, 5, 6, dark);
    for (const x of [-4, 2]) v.box(x, 9, -1, x + 1, 11, 0, brass);
    v.box(-4, 11, -1, 3, 12, 0, dark);
  }, .86, .7, .45);
  // Pivot on the lower left lip of the stand, so the brazier actually
  // rolls along the snow away from the departing case, toward the girl.
  const pan = part('coalPan', v => {
    for (const x of [0, 9]) v.box(x, 0, -5, x + 1, 15, 4, 0x32282e);
    v.box(1, 3, -2, 9, 4, 1, 0x594132);
    v.box(-1, 13, -5, 11, 17, 4, 0x48343a);
    v.box(-2, 16, -6, 12, 17, 5, 0xba7439);
    v.box(-1, 18, -5, 11, 18, 4, 0xff5314, .85);
    v.box(1, 19, -3, 8, 19, 1, 0xffbf52, 1.4);
    v.box(6, 19, -4, 10, 20, -3, 0xaa270d, .4);
  }, -.055, 0, .96);
  return { hammer, casket, pan, dispose() { for (const mesh of meshes) mesh.dispose(); } };
}

// Fixed lattice of hot chips. The short burst at the block and the later
// spray from the overturned coals use the same geometry and one draw call.
function buildEmbers(parent: THREE.Group) {
  const count = 56;
  const shape = new THREE.BoxGeometry(1, 1, 1);
  const cube = shape.toNonIndexed();
  shape.dispose();
  const vertices = cube.attributes.position, n = vertices.count;
  const geo = new THREE.BufferGeometry();
  const points = new THREE.BufferAttribute(new Float32Array(n * count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const colors = new THREE.BufferAttribute(new Float32Array(n * count * 3), 3);
  const tint = new THREE.Color();
  for (let i = 0; i < count; i++) {
    tint.setHex([0xff3810, 0xff9e25, 0xff6120, 0xffe49d][i % 4]).multiplyScalar(1.6);
    for (let j = i * n; j < (i + 1) * n; j++) colors.setXYZ(j, tint.r, tint.g, tint.b);
  }
  geo.setAttribute('position', points);
  geo.setAttribute('color', colors);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.visible = false; mesh.userData.noBatch = true;
  parent.add(mesh);
  function update(t: number) {
    const spill = t >= EMBER_TIME;
    const age = t - (spill ? EMBER_TIME : t >= FORGE_HITS[1] ? FORGE_HITS[1] : FORGE_HITS[0]);
    mesh.visible = age >= 0 && age < (spill ? 1.05 : .32);
    if (!mesh.visible) return;
    const total = spill ? count : 16;
    for (let i = 0; i < total; i++) {
      const ph = 2.39996 * i, u = Math.max(0, age - (i % 6) * (spill ? .035 : .004));
      const x = spill ? -.16 - u * (1.28 + .96 * Math.sin(ph)) : -.37 + u * Math.sin(ph) * 1.55;
      const y = spill ? .67 + u * (3.3 + .81 * Math.cos(ph * 2) - 3.95 * u) : .92 + u * (1.15 + .64 * Math.sin(i) - 5.6 * u);
      const z = spill ? .95 + u * (.2 + .79 * Math.cos(ph)) : .61 + u * Math.cos(ph) * .92;
      const size = u <= 0 ? 0 : (spill ? .014 + (i % 3) * .006 : .021) * (1 - step(u, spill ? .56 : .12, spill ? .86 : .28));
      for (let j = 0; j < n; j++) points.setXYZ(i * n + j, x + vertices.getX(j) * size, y + vertices.getY(j) * size, z + vertices.getZ(j) * size);
    }
    geo.setDrawRange(0, total * n);
    points.needsUpdate = true;
  }
  return { update, dispose() { cube.dispose(); geo.dispose(); mat.dispose(); } };
}

function familyPose(dad: BattleActor, girl: BattleActor, toWorld: (x: number, y: number, z: number) => THREE.Vector3) {
  const grip = (a: BattleActor, side: 'L' | 'R', target: THREE.Vector3, w = 1) => {
    // The hand mesh sits beyond the wrist in the forearm. Use a second solve
    // with its rotated offset so the middle of the fist meets the handle.
    const offset = a === girl ? .046 : .075;
    reachForProp(a, side, target, w);
    const delta = a.bonePos('hand' + side, 0, -offset, 0).sub(a.bonePos('hand' + side));
    reachForProp(a, side, target.clone().sub(delta), w);
  };
  function lastTouch(t: number, dt: number) {
    const reach = step(t, 9, 10.3), drop = step(t, 11.08, HAND_TIME) ** 2;
    const follow = step(t, 11.33, 12.27);
    dad.faceOverride = t < 11.24 ? 'soft' : 'hurt';
    girl.faceOverride = 'hurt';
    dad.home.set(0, 0, 0); dad.yaw = 0; dad.update(dt);
    dad.body.rotation.x = -Math.PI / 2; dad.body.position.set(0, .19, -.04);
    const b = dad.bones;
    b.spine.rotation.x = .025; b.chest.rotation.set(.01, -.11, 0);
    b.head.rotation.set(.035, -.78 + .19 * drop, -.07);
    b.armL.rotation.set(.09, 0, .43); b.foreL.rotation.set(-.18, .03, -.06);
    b.legL.rotation.z = .16; b.legR.rotation.z = -.09;
    const y = .34 + .17 * reach - .425 * drop;
    grip(dad, 'R', toWorld(-.85 - .065 * reach, y, -1.25 - .1 * reach + .11 * drop));
    const hand = dad.bonePos('handR', 0, -.06, 0);
    girl.home.set(-1.25, 0, -1.36); girl.yaw = 1.03;
    Object.assign(childPose(girl), { kneel: 1, sob: 0, bow: 0 });
    childSnap(girl); girl.update(dt);
    // Her breath catches when the hand slips. The shoulders follow the wrist.
    const c = girl.bones;
    const breath = Math.sin(5.5 * t) * (1 - .8 * drop) - .8 * step(t, 11.38, 11.82) + .55 * step(t, 11.82, 12.25);
    c.spine.rotation.set(.14 + .12 * reach + .39 * follow + .02 * breath, -.12, -.08);
    c.chest.rotation.x = .095 + .085 * follow + .026 * breath;
    c.head.rotation.set(.25 + .16 * reach - .06 * follow, -.08 - .12 * follow, -.12 + .08 * follow);
    grip(girl, 'L', girl.bonePos('head', .1, .105, .217));
    grip(girl, 'R', hand.add(V(-.055, .068 + .18 * (drop - follow) + .13 * (1 - reach), .09)));
    articulateArms(girl);
  }
  return { grip, lastTouch };
}

// The film opens after the raid. Leave the tools where they fell and hold
// the family in the same space through the wide shots and the push in.
export function stageAftermath(root: THREE.Object3D, dad: BattleActor, girl: BattleActor) {
  const stage = new THREE.Group();
  stage.position.set(...FORGE_ORIGIN);
  root.add(stage);
  stage.add(dad.root, girl.root);
  const { lastTouch } = familyPose(dad, girl, (x, y, z) => stage.localToWorld(V(x, y, z)));
  const tools = buildTools(stage);
  tools.casket.removeFromParent();
  tools.hammer.position.set(.55, .105, -.52);
  tools.hammer.rotation.y = -.68;
  tools.pan.rotation.z = Math.PI / 2;
  tools.pan.position.set(-.48, 2 * voxel, 1.06);
  return {
    pose: lastTouch,
    dispose() { tools.dispose(); stage.removeFromParent(); },
  };
}

// All positions below are relative to the same forge. Solve the wrists after
// the base pose so the close shots keep their contact even on a slow phone.
export function stageForge(root: THREE.Object3D, dad: BattleActor, girl: BattleActor, thief: BattleActor) {
  const stage = new THREE.Group();
  stage.position.set(...FORGE_ORIGIN);
  root.add(stage);
  stage.add(dad.root, girl.root, thief.root);
  const tools = buildTools(stage);
  const { hammer, pan, casket } = tools;
  const chips = buildEmbers(stage);
  thief.faceOverride = 'battle';
  const toWorld = (x: number, y: number, z: number) => stage.localToWorld(V(x, y, z));
  // The carrier needs both hands. His escort carries the light.
  thief.bones.weapon.visible = false;
  thief.bones.offhand.visible = false;
  const { grip, lastTouch } = familyPose(dad, girl, toWorld);
  function atBlock(t: number, dt: number) {
    const lift = smithLift(t);
    const alarm = step(t, 2.04, 2.62);
    const grab = step(t, 4.92, 5.74), pull = step(t, 5.85, 6.63);
    const yieldToPull = step(t, 6.29, 6.96);
    const spill = step(t, 6.97, 7.94);
    dad.faceOverride = t < 2.04 ? 'soft' : t < 6.36 ? 'battle' : 'hurt';
    girl.faceOverride = t < 2.04 ? 'soft' : t < 7.56 ? 'idle' : 'hurt';
    dad.home.set(0, 0, 0); dad.yaw = 0; dad.update(dt);
    const b = dad.bones;
    b.hips.position.y -= .055 + .072 * (1 - lift) + .19 * yieldToPull;
    b.hips.position.x += .08 * grab - .16 * yieldToPull;
    b.spine.rotation.set(.26 - .22 * lift - .14 * alarm + .21 * grab - .54 * yieldToPull, .36 * alarm, .16 * yieldToPull);
    b.chest.rotation.set(.1 - .06 * alarm, -.14 * lift + .2 * grab, .03 - .14 * lift + .15 * yieldToPull);
    b.head.rotation.set(.16 - .3 * alarm + .18 * grab, -.19 - .33 * step(t, .6, 1) + 1.13 * alarm - .86 * yieldToPull, .07 * alarm);
    plantStance(dad, .066, .074);
    hammer.position.set(-.37 - .08 * lift, 29 * voxel + .53 * lift, .61 - 8.5 * voxel - .08 * lift);
    hammer.rotation.x = -1.25 * lift;
    grip(dad, 'R', hammer.getWorldPosition(V()), 1 - alarm);
    b.armR.rotation.x -= alarm * (.54 + .44 * yieldToPull);
    b.armR.rotation.z -= .56 * alarm;
    b.foreR.rotation.x -= .47 * alarm;
    const block = step(t, 2.31, 3.43);
    grip(dad, 'L', toWorld(.42 + .22 * block + .17 * pull, 1.04 + .26 * block - .12 * grab, .36 + .04 * grab), 1 - yieldToPull);
    articulateArms(dad);

    // The leader runs in from screen right, drops his weight and snatches
    // the case from the smith. Its near end catches the lip as he turns.
    const arrival = step(t, 2.73, 5.06), retreat = step(t, 6.98, 8.62);
    const moving = (u: number) => u > 0 && u < 1 ? 6 * u * (1 - u) : 0;
    thief.root.visible = t >= 2.7;
    thief.home.set(1.44 + (1 - arrival) * 5.2 + 4 * retreat, 0, .38 - (1 - arrival) * 2.6 - 2.4 * retreat);
    thief.yaw = -1.08 + .67 * pull + 2.67 * retreat;
    const walk = moving((t - 2.73) / 2.33) * 2.5 + moving((t - 6.98) / 1.64) * 2.8;
    Object.assign(killerPose(thief), { walk, torch: 0, look: -.31 * pull, down: grab * (1 - pull) * .68 });
    killerSnap(thief);
    thief.update(dt);
    const k = thief.bones;
    k.hips.position.y -= .06 * arrival + .25 * grab - .24 * pull;
    k.spine.rotation.x += .27 * grab - .24 * pull;
    k.chest.rotation.y -= .18 * grab;
    plantStance(thief, .07, .12, step(t, 4.83, 5.12) * (1 - step(t, 6.95, 7.27)));
    const tip = step(t, 5.92, 6.49) - step(t, 6.5, 7.2);
    const clear = step(t, 6.5, 7.18);
    casket.position.set(.86 + .15 * pull + .31 * clear + 4 * retreat, .7 + .29 * pull + .29 * spill, .45 + .31 * pull + .17 * clear - 2.4 * retreat);
    casket.rotation.set(.08 * tip, -.21 * pull + 2.67 * retreat, .52 * tip);
    if (grab > 0) {
      for (const side of ['R', 'L'] as const) {
        grip(thief, side, casket.localToWorld(side === 'R' ? V(0, .405, 0) : V(.56, .245, .135)), grab);
      }
      articulateArms(thief);
    }
    pan.rotation.z = step(t, 6.27, 7.59) ** 1.45 * 1.61 - .09 * (step(t, 7.59, 7.72) - step(t, 7.72, 7.96));
    const shield = step(t, 7.39, 7.89), stagger = step(t, 7.44, 8.53);
    girl.home.set(-1.08, 0, .44);
    girl.yaw = .99 - .77 * shield;
    Object.assign(childPose(girl), { kneel: 0, bow: 0, sob: 0 });
    childSnap(girl);
    girl.update(dt);
    const c = girl.bones;
    c.hips.position.y -= .045 + .18 * stagger;
    c.hips.position.x -= .09 * stagger;
    c.spine.rotation.set(.13 - .22 * alarm - .28 * shield + .52 * stagger, -.17 * shield, .13 * stagger);
    c.head.rotation.set(.14 - .48 * step(t, .67, 1.15) + .27 * alarm + .36 * stagger, -.08 + .28 * alarm - .41 * shield, .09 * lift);
    plantStance(girl, .028, .045);
    for (const side of ['L', 'R'] as const) {
      const s = side === 'L' ? 1 : -1;
      const cover = side === 'L' ? shield : step(t, 7.53, 8.05);
      const hand = girl.local(.16 * s, .76 + .14 * alarm + (s === 1 ? .14 : 0), .29);
      grip(girl, side, hand.lerp(girl.bonePos('head', s * .113, .119, .215), cover));
    }
    articulateArms(girl);
  }
  return {
    pose(t: number, dt: number) {
      if (t < 8.95) atBlock(t, dt);
      else { thief.root.visible = false; lastTouch(t, dt); }
      chips.update(t);
    },
    dispose() { chips.dispose(); tools.dispose(); stage.removeFromParent(); },
  };
}
