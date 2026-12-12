// 24c 练功房（招式库试点调试台）：仅进桌面网页版，严格挂在 __DEBUG_UI__ 后，微信/CrazyGames 包不含本模块。
// 提供灰地面、柔和灯光、刘白与石雷双人同台、左侧招式列表、原速/四分之一速/逐帧/循环、斜前方/正侧面/正上方三机位，
// 以及逐帧 7 项门禁自检（measureAllGates）供自动化验收与审片使用。
import * as THREE from 'three';
import { onUpdate, scene } from '../engine/world';
import { HAS_DOM } from '../../platform/index';
import type { BattleActor } from '../bestiary/battle';
import type { ModelDef } from '../bestiary/models';
import { FINE_HAT } from './heroineFine';
import { HJ_DEFS } from './foes/hj_models';
import {
  PILOT_MOVES,
  PILOT_MOVE_ORDER,
  EXCHANGE_E1,
  evaluateMoveFrame,
  evaluateExchangeFrame,
  type LabEntryId,
  type MoveId,
  type MoveEvalResult,
  type ExchangeEvalResult,
} from './fightMoves';

export type MoveLabCam = 'oblique' | 'side' | 'top';

export interface MoveLabHost {
  home: { x: number; z: number };
  make(def: ModelDef): BattleActor;
  cam(base: number[] | null, look?: number[], fov?: number): void;
  onClose?: () => void;
}

export interface MoveLabHandle {
  select(id: LabEntryId): void;
  setCam(cam: MoveLabCam): void;
  setSpeed(speed: number): void;
  setLoop(on: boolean): void;
  seek(t: number): void;
  stepFrame(deltaFrames: number): void;
  setUiVisible(visible: boolean): void;
  setReelBadge(text: string | null): void;
  state(): {
    active: boolean;
    entry: LabEntryId;
    t: number;
    duration: number;
    speed: number;
    loop: boolean;
    cam: MoveLabCam;
  };
  measureAllGates(): Record<string, unknown>;
  close(): void;
}

const ALL_ENTRIES: readonly LabEntryId[] = ['B1', 'B2', 'B3', 'H1', 'H2', 'H3', 'E1'];
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function entryDuration(id: LabEntryId): number {
  return id === 'E1' ? EXCHANGE_E1.duration : PILOT_MOVES[id].duration;
}

function entryLabel(id: LabEntryId): string {
  return id === 'E1' ? EXCHANGE_E1.name : PILOT_MOVES[id].name;
}

function pointToSegDistXZ(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-8) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

function quatAngleDeg(a: THREE.Quaternion, b: THREE.Quaternion): number {
  const dot = Math.min(1, Math.max(-1, Math.abs(a.dot(b))));
  return 2 * Math.acos(dot) * (180 / Math.PI);
}

function wrapDeg(d: number): number {
  let x = d;
  while (x > 180) x -= 360;
  while (x < -180) x += 360;
  return x;
}

function torsoYawDeg(actor: BattleActor): number {
  const ch = actor.bones.chest ?? actor.bones.spine ?? actor.body;
  const q = ch.getWorldQuaternion(new THREE.Quaternion());
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  return Math.atan2(fwd.x, fwd.z) * (180 / Math.PI);
}

let activeHandle: MoveLabHandle | null = null;

export function getActiveMoveLab(): MoveLabHandle | null {
  return activeHandle;
}

export function openMoveLab(host: MoveLabHost, initialEntry?: LabEntryId): MoveLabHandle {
  if (activeHandle) {
    if (initialEntry && ALL_ENTRIES.includes(initialEntry)) activeHandle.select(initialEntry);
    return activeHandle;
  }

  const root = new THREE.Group();
  root.name = 'MoveLabStudio';
  scene.add(root);

  // Isolate studio at +80m so no field hero / shadow blob / room prop can ever overlap Move Lab actors
  const cx = host.home.x + 80;
  const cz = host.home.z + 80;
  const origin = new THREE.Vector3(cx, 0, cz);

  // Hide existing room objects cleanly (remember visibility so close() restores 100%)
  const hidden: Array<{ obj: THREE.Object3D; vis: boolean }> = [];
  const prevBg = scene.background;
  const prevFog = scene.fog;
  for (const child of scene.children) {
    if (child === root) continue;
    hidden.push({ obj: child, vis: child.visible });
    child.visible = false;
  }
  scene.background = new THREE.Color(0x464b54);
  scene.fog = new THREE.Fog(0x464b54, 15, 34);

  // Soft studio lighting (3-point neutral lighting, zero color tinting of hero/boss)
  const hemi = new THREE.HemisphereLight(0xf8f8f4, 0x686c74, 1.25);
  root.add(hemi);
  const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.40);
  keyLight.position.set(cx + 5.5, 9.0, cz + 6.5);
  root.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xdce6f5, 0.65);
  fillLight.position.set(cx - 6.0, 5.0, cz - 4.0);
  root.add(fillLight);

  // Neutral matte grey training floor + 0.5m metric grid for reading footwork & zero-slip
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(48, 48),
    new THREE.MeshLambertMaterial({ color: 0x92969c }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, -0.002, cz);
  root.add(floor);

  const grid = new THREE.GridHelper(24, 48, 0x54575c, 0x6c7076);
  grid.position.set(cx, 0.002, cz);
  root.add(grid);

  // Exact untouched game models: Shi Lei (HJ_DEFS.boss) and Liu Bai (FINE_HAT)
  const boss = host.make(HJ_DEFS.boss);
  const hero = host.make(FINE_HAT);
  root.add(boss.root);
  root.add(hero.root);
  (globalThis as unknown as Record<string, unknown>).__labActors = { boss, hero };

  // Measure neutral standing hip heights before any pose evaluation (Gate 10 baseline)
  boss.root.position.set(cx, 0, cz);
  boss.root.rotation.set(0, 0, 0);
  boss.root.updateMatrixWorld(true);
  const bossStandHipY = boss.bones.hips ? boss.bones.hips.getWorldPosition(new THREE.Vector3()).y : 1.02;
  hero.root.position.set(cx, 0, cz);
  hero.root.rotation.set(0, 0, 0);
  hero.root.updateMatrixWorld(true);
  const heroStandHipY = hero.bones.hips ? hero.bones.hips.getWorldPosition(new THREE.Vector3()).y : 0.98;

  // Deterministic voxel spark burst (for E1 weapon contact) & dust puffs (for B1 follow-through)
  const sparkGroup = new THREE.Group();
  root.add(sparkGroup);
  const sparkMats = [
    new THREE.MeshBasicMaterial({ color: 0xfff8d0 }),
    new THREE.MeshBasicMaterial({ color: 0xffc848 }),
    new THREE.MeshBasicMaterial({ color: 0xff7828 }),
  ];
  const sparkGeo = new THREE.BoxGeometry(0.055, 0.055, 0.055);
  const sparkSeeds: Array<{ mesh: THREE.Mesh; dir: THREE.Vector3; spd: number; spin: number }> = [];
  for (let i = 0; i < 18; i++) {
    const m = new THREE.Mesh(sparkGeo, sparkMats[i % sparkMats.length]);
    m.visible = false;
    sparkGroup.add(m);
    const phi = (i * 2.39996) % (Math.PI * 2);
    const elev = ((i % 5) - 2) * 0.34;
    const dir = new THREE.Vector3(Math.cos(phi) * Math.cos(elev), Math.sin(elev) + 0.35, Math.sin(phi) * Math.cos(elev)).normalize();
    sparkSeeds.push({ mesh: m, dir, spd: 2.2 + (i % 4) * 0.85, spin: (i % 2 === 0 ? 1 : -1) * (4 + i * 0.5) });
  }
  const flashCore = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.22, 0.22),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
  );
  flashCore.visible = false;
  sparkGroup.add(flashCore);

  const updateSparks = (age: number, contactPt: THREE.Vector3) => {
    const alive = age >= 0 && age < 0.26;
    flashCore.visible = age >= 0 && age < 0.095;
    if (flashCore.visible) {
      const s = 1.0 + (1 - age / 0.095) * 0.9;
      flashCore.position.copy(contactPt);
      flashCore.scale.setScalar(s);
      flashCore.rotation.set(age * 18, age * 22, age * 14);
    }
    for (const sp of sparkSeeds) {
      sp.mesh.visible = alive;
      if (!alive) continue;
      const k = age;
      sp.mesh.position.set(
        contactPt.x + sp.dir.x * sp.spd * k,
        Math.max(0.04, contactPt.y + sp.dir.y * sp.spd * k - 4.8 * k * k),
        contactPt.z + sp.dir.z * sp.spd * k,
      );
      const sc = Math.max(0.15, 1.25 - k / 0.26);
      sp.mesh.scale.set(sc * 0.7, sc * 0.7, sc * 1.9);
      sp.mesh.rotation.set(k * sp.spin, k * sp.spin * 0.7, 0);
    }
  };

  let curEntry: LabEntryId = initialEntry && ALL_ENTRIES.includes(initialEntry) ? initialEntry : 'B1';
  let curT = 0;
  let prevT = -1;
  let speed = 1.0; // 1.0 = normal, 0.25 = quarter, 0 = paused/frame-step
  let loop = true;
  let camMode: MoveLabCam = 'oblique';
  let uiVisible = true;
  let closed = false;
  let lastMoveRes: MoveEvalResult | null = null;
  let lastExRes: ExchangeEvalResult | null = null;

  const updateCamera = () => {
    if (curEntry === 'E1') {
      const midX = cx + 0.15;
      const midY = 1.25;
      if (camMode === 'oblique') {
        host.cam([midX + 1.15, 2.15, cz + 6.45], [midX, midY, cz - 0.20], 36);
      } else if (camMode === 'side') {
        host.cam([midX, 1.45, cz + 6.70], [midX, midY, cz - 0.20], 35);
      } else {
        host.cam([midX, 8.2, cz + 0.35], [midX, 0.2, cz - 0.20], 38);
      }
      return;
    }
    // Single move framing: character faces +X (originYaw = +PI/2) so dead-side shows crisp profile moving left->right!
    const isBoss = PILOT_MOVES[curEntry].actor === 'boss';
    const focusY = isBoss ? 1.45 : 1.05;
    const dist = isBoss ? 6.9 : 4.9;
    if (camMode === 'oblique') {
      // 3/4 front-oblique view: actor faces +X, camera at (+0.54*dist, height, +0.82*dist)
      host.cam([cx + dist * 0.54, focusY + 0.55, cz + dist * 0.82], [cx + 0.18, focusY, cz], 36);
    } else if (camMode === 'side') {
      // Dead-side profile view (+Z looking toward -Z while actor attacks toward +X)
      host.cam([cx + 0.18, focusY + 0.12, cz + dist * 0.98], [cx + 0.18, focusY, cz], 35);
    } else {
      // Overhead top-down view (shows stance, step line, and horizontal sweep arcs!)
      host.cam([cx + 0.15, dist * 1.40, cz + 0.28], [cx + 0.15, 0.15, cz], 38);
    }
  };

  const evaluateAt = (t: number) => {
    curT = clamp(t, 0, entryDuration(curEntry));
    if (curEntry === 'E1') {
      boss.root.visible = true;
      hero.root.visible = true;
      // Offset exchange origins by studio home (cx, cz)
      const exSpec = {
        ...EXCHANGE_E1,
        bossOrigin: [cx + EXCHANGE_E1.bossOrigin[0], 0, cz + EXCHANGE_E1.bossOrigin[2]] as const,
        heroOrigin: [cx + EXCHANGE_E1.heroOrigin[0], 0, cz + EXCHANGE_E1.heroOrigin[2]] as const,
      };
      const res = evaluateExchangeFrame(boss, hero, exSpec, curT, prevT, 1.0);
      lastExRes = res;
      lastMoveRes = null;
      updateSparks(curT - EXCHANGE_E1.contactT, res.contactPointWorld);
    } else {
      const spec = PILOT_MOVES[curEntry];
      const activeActor = spec.actor === 'boss' ? boss : hero;
      const idleActor = spec.actor === 'boss' ? hero : boss;
      activeActor.root.visible = true;
      // Interactive Move Lab: both models present (idle partner in clean guard off-side); hide idle when capturing clean single-move sheets!
      idleActor.root.visible = uiVisible;
      if (uiVisible) {
        evaluateMoveFrame(idleActor, spec.actor === 'boss' ? PILOT_MOVES.H1 : PILOT_MOVES.B1, 0, {
          origin: new THREE.Vector3(cx + 2.8, 0, cz - 2.6),
          originYaw: -Math.PI * 0.72,
          speedScale: 1.0,
        });
      }
      // Pose active move facing +X (originYaw = +PI/2) so side profile reads left->right cleanly!
      lastMoveRes = evaluateMoveFrame(activeActor, spec, curT, {
        origin,
        originYaw: Math.PI / 2,
        speedScale: 1.0,
      });
      lastExRes = null;
      updateSparks(-1, origin);
    }
    prevT = curT;
    updateCamera();
    syncUi();
  };

  // ---------------- Left Sidebar UI & Top-Left Reel Badge (DOM, behind __DEBUG_UI__) ----------------
  let panelEl: HTMLDivElement | null = null;
  let badgeEl: HTMLDivElement | null = null;
  let sliderEl: HTMLInputElement | null = null;
  let timeLabelEl: HTMLSpanElement | null = null;
  let gateLabelEl: HTMLDivElement | null = null;
  const entryBtns = new Map<LabEntryId, HTMLButtonElement>();
  const speedBtns = new Map<number, HTMLButtonElement>();
  const camBtns = new Map<MoveLabCam, HTMLButtonElement>();
  let loopBtn: HTMLButtonElement | null = null;

  const styleBtn = (b: HTMLButtonElement, on: boolean) => {
    Object.assign(b.style, {
      padding: '5px 8px',
      cursor: 'pointer',
      borderRadius: '4px',
      border: on ? '1px solid #ffd98a' : '1px solid #524a42',
      background: on ? '#6e5226' : '#24222b',
      color: on ? '#fff9ea' : '#dfd4be',
      font: '12px/1.3 system-ui,"Microsoft YaHei",sans-serif',
      textAlign: 'left',
    });
  };

  const syncUi = () => {
    if (!panelEl) return;
    const dur = entryDuration(curEntry);
    const fIdx = Math.round(curT * 30);
    const fTot = Math.round(dur * 30);
    if (timeLabelEl) timeLabelEl.textContent = `${curT.toFixed(3)}s / ${dur.toFixed(2)}s (${fIdx}/${fTot}f)`;
    if (sliderEl) {
      sliderEl.max = String(dur);
      sliderEl.value = String(curT);
    }
    for (const [id, b] of entryBtns) styleBtn(b, id === curEntry);
    for (const [sp, b] of speedBtns) styleBtn(b, Math.abs(sp - speed) < 0.01);
    for (const [cm, b] of camBtns) styleBtn(b, cm === camMode);
    if (loopBtn) {
      styleBtn(loopBtn, loop);
      loopBtn.textContent = loop ? '循环：开' : '循环：关';
    }
    if (gateLabelEl) {
      if (lastMoveRes) {
        const lm = lastMoveRes.limits;
        gateLabelEl.textContent =
          `OK=${lm.ok} v=${lm.violations.length} | twL=${lm.armLTwistDeg.toFixed(0)} twR=${lm.armRTwistDeg.toFixed(0)} | off=${(lastMoveRes.offhandDistM * 100).toFixed(1)}cm`;
      } else if (lastExRes) {
        gateLabelEl.textContent =
          `dist=${(lastExRes.weaponDistM * 100).toFixed(1)}cm hs=${lastExRes.inHitstop} | okB=${lastExRes.boss.limits.ok} okH=${lastExRes.hero.limits.ok}`;
      }
    }
  };

  if (HAS_DOM) {
    panelEl = document.createElement('div');
    Object.assign(panelEl.style, {
      position: 'fixed',
      left: '10px',
      top: '10px',
      width: '236px',
      maxHeight: '92vh',
      overflowY: 'auto',
      padding: '10px',
      background: 'rgba(18, 18, 24, 0.92)',
      border: '1px solid #8a7456',
      borderRadius: '6px',
      color: '#e8dcc0',
      font: '12px/1.4 system-ui,"Microsoft YaHei",sans-serif',
      zIndex: '30',
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
    });

    const head = document.createElement('div');
    Object.assign(head.style, { display: 'flex', justifyContent: 'space-between', alignItems: 'center' });
    const title = document.createElement('strong');
    title.textContent = '招式库练功房';
    const closeBtn = document.createElement('button');
    closeBtn.textContent = '退出';
    styleBtn(closeBtn, false);
    closeBtn.onclick = () => handle.close();
    head.append(title, closeBtn);
    panelEl.appendChild(head);

    // Move list
    const listWrap = document.createElement('div');
    Object.assign(listWrap.style, { display: 'flex', flexDirection: 'column', gap: '4px' });
    for (const id of ALL_ENTRIES) {
      const b = document.createElement('button');
      b.textContent = entryLabel(id);
      b.onclick = () => handle.select(id);
      entryBtns.set(id, b);
      listWrap.appendChild(b);
    }
    panelEl.appendChild(listWrap);

    // Speed controls
    const spdRow = document.createElement('div');
    Object.assign(spdRow.style, { display: 'flex', gap: '4px', flexWrap: 'wrap' });
    for (const [sp, txt] of [[1.0, '原速'], [0.25, '四分之一速'], [0, '逐帧']] as const) {
      const b = document.createElement('button');
      b.textContent = txt;
      b.onclick = () => handle.setSpeed(sp);
      speedBtns.set(sp, b);
      spdRow.appendChild(b);
    }
    loopBtn = document.createElement('button');
    loopBtn.onclick = () => handle.setLoop(!loop);
    spdRow.appendChild(loopBtn);
    panelEl.appendChild(spdRow);

    // Frame stepping & scrubber
    const stepRow = document.createElement('div');
    Object.assign(stepRow.style, { display: 'flex', gap: '4px', alignItems: 'center' });
    const prevB = document.createElement('button');
    prevB.textContent = '-1f';
    styleBtn(prevB, false);
    prevB.onclick = () => handle.stepFrame(-1);
    const nextB = document.createElement('button');
    nextB.textContent = '+1f';
    styleBtn(nextB, false);
    nextB.onclick = () => handle.stepFrame(1);
    timeLabelEl = document.createElement('span');
    Object.assign(timeLabelEl.style, { font: '11px monospace', color: '#cfc4ae', marginLeft: '4px' });
    stepRow.append(prevB, nextB, timeLabelEl);
    panelEl.appendChild(stepRow);

    sliderEl = document.createElement('input');
    sliderEl.type = 'range';
    sliderEl.min = '0';
    sliderEl.step = '0.005';
    sliderEl.style.width = '100%';
    sliderEl.oninput = () => {
      speed = 0;
      evaluateAt(parseFloat(sliderEl!.value));
    };
    panelEl.appendChild(sliderEl);

    // Camera presets
    const camRow = document.createElement('div');
    Object.assign(camRow.style, { display: 'flex', gap: '4px' });
    for (const [cm, txt] of [['oblique', '斜前方'], ['side', '正侧面'], ['top', '正上方']] as const) {
      const b = document.createElement('button');
      b.textContent = txt;
      b.onclick = () => handle.setCam(cm);
      camBtns.set(cm, b);
      camRow.appendChild(b);
    }
    panelEl.appendChild(camRow);

    gateLabelEl = document.createElement('div');
    Object.assign(gateLabelEl.style, { font: '11px monospace', color: '#b8e0b8', wordBreak: 'break-all' });
    panelEl.appendChild(gateLabelEl);

    document.body.appendChild(panelEl);

    // Reel top-left badge (hidden unless setReelBadge is called)
    badgeEl = document.createElement('div');
    badgeEl.id = 'movelab-reel-badge';
    Object.assign(badgeEl.style, {
      position: 'fixed',
      left: '16px',
      top: '14px',
      padding: '6px 14px',
      background: 'rgba(14, 14, 20, 0.78)',
      border: '1px solid #c9a76a',
      borderRadius: '4px',
      color: '#fff4d6',
      font: 'bold 18px/1.3 system-ui,"Microsoft YaHei",sans-serif',
      zIndex: '35',
      display: 'none',
      pointerEvents: 'none',
    });
    document.body.appendChild(badgeEl);
  }

  // Per-frame tick via world onUpdate
  const offUpdate = onUpdate((dt: number) => {
    if (closed) return;
    const dur = entryDuration(curEntry);
    if (speed > 0) {
      let nextT = curT + dt * speed;
      if (nextT > dur) {
        if (loop) {
          prevT = -1;
          nextT = nextT % dur;
        } else {
          nextT = dur;
        }
      }
      evaluateAt(nextT);
    }
  });

  // ---------------- Gate Measurement Engine (All 10 Gates @ 30fps across 6 Moves + E1) ----------------
  const axisWorld = (o: THREE.Object3D, x: number, y: number, z: number) => {
    o.updateWorldMatrix(true, false);
    return new THREE.Vector3(x, y, z).transformDirection(o.matrixWorld).normalize();
  };

  const measureSingleMove = (id: MoveId) => {
    const spec = PILOT_MOVES[id];
    const actor = spec.actor === 'boss' ? boss : hero;
    const standHipY = spec.actor === 'boss' ? bossStandHipY : heroStandHipY;
    const fps = 30;
    const dt = 1 / fps;
    const nFrames = Math.round(spec.duration * fps) + 1;

    let violationFrames = 0;
    const violationSamples: Array<{ frame: number; t: number; violations: unknown[] }> = [];
    const maxJoints = {
      elbowLDeg: 0, elbowRDeg: 0,
      wristLDeg: 0, wristRDeg: 0, weaponTiltDeg: 0,
      armLTwistMinDeg: 0, armLTwistMaxDeg: 0,
      armRTwistMinDeg: 0, armRTwistMaxDeg: 0,
      handLBehindMaxM: 0, handRBehindMaxM: 0,
      torsoTwistMaxDeg: 0, headTwistMaxDeg: 0,
    };

    let maxOffhandDistM = 0;
    let maxMainHandDistM = 0;
    let offhandOver3cmFrames = 0;
    let minHandsSepM = 999;
    let maxHandsSepM = 0;

    let maxPlantedSlideM = 0;
    let plantedAnchorL: THREE.Vector3 | null = null;
    let plantedAnchorR: THREE.Vector3 | null = null;
    let prevFootL: THREE.Vector3 | null = null;
    let prevFootR: THREE.Vector3 | null = null;

    let maxComDistM = 0;
    let comViolationFrames = 0;
    let maxChest3dDeltaNormalDeg = 0;
    let maxChest3dDeltaBurstDeg = 0;
    let maxAimErrorDeg = 0;
    let maxTipStepM = 0;

    // Gate 9 & Gate 10 metrics
    let stanceHipY = 0;
    let stanceHeadY = 0;
    let minHipY = 999;
    let minHeadY = 999;
    let maxOffPlaneZ = 0;
    let b1ApexSagElevDeg = -999;
    let b2BurstMinY = 999;
    let b2BurstMaxY = -999;
    let b2RelYawMin = 999;
    let b2RelYawMax = -999;
    let b2StrikeElbowMax = 0;
    let b3MinTipX = 999;
    let b3MaxTipX = -999;
    let b3BurstMinZ = 999;
    let b3BurstMaxZ = -999;
    let b3BurstMinY = 999;
    let b3BurstMaxY = -999;
    let b3BurstYawMin = 999;
    let b3BurstYawMax = -999;
    let h2BlockFrames = 0;
    let h2MinBladeOverHat = 999;
    let h2MaxBladeOverHat = -999;
    let h2MaxBraceDist = 0;
    let h2BlockStartHipY = 0;
    let h2BlockMinHipY = 999;
    let h3MaxSideZ = 0;
    let h3MaxSagElev = -999;

    // Gate 11, 12, 13 arrays & H3 coil hand tracking
    const tipSteps: number[] = [];
    const hipsYs: number[] = [];
    const headYs: number[] = [];
    const footLYs: number[] = [];
    const footRYs: number[] = [];
    const tipXs: number[] = [];
    let h3CoilHandLFwdMaxM = -999;
    let h3CoilElbowLMinDeg = 999;

    // For Gate 4 (stagger) & Gate 5 (tip speed peak/mean)
    const hipW: number[] = [];
    const chestW: number[] = [];
    const armW: number[] = [];
    const tipV: number[] = [];
    let prevQHip: THREE.Quaternion | null = null;
    let prevQChest: THREE.Quaternion | null = null;
    let prevQArm: THREE.Quaternion | null = null;
    let prevTip: THREE.Vector3 | null = null;

    for (let fi = 0; fi < nFrames; fi++) {
      const t = Math.min(spec.duration, fi * dt);
      const res = evaluateMoveFrame(actor, spec, t, { origin, originYaw: Math.PI / 2, speedScale: 1.0 });
      actor.root.updateMatrixWorld(true);
      const lm = res.limits;

      // Gate 1: Joint limits
      if (!lm.ok) {
        violationFrames++;
        if (violationSamples.length < 5) violationSamples.push({ frame: fi, t: +t.toFixed(3), violations: lm.violations });
      }
      maxJoints.elbowLDeg = Math.max(maxJoints.elbowLDeg, lm.elbowLDeg);
      maxJoints.elbowRDeg = Math.max(maxJoints.elbowRDeg, lm.elbowRDeg);
      maxJoints.wristLDeg = Math.max(maxJoints.wristLDeg, lm.wristLDeg);
      maxJoints.wristRDeg = Math.max(maxJoints.wristRDeg, lm.wristRDeg);
      maxJoints.weaponTiltDeg = Math.max(maxJoints.weaponTiltDeg, lm.weaponTiltDeg);
      maxJoints.armLTwistMinDeg = Math.min(maxJoints.armLTwistMinDeg, lm.armLTwistDeg);
      maxJoints.armLTwistMaxDeg = Math.max(maxJoints.armLTwistMaxDeg, lm.armLTwistDeg);
      maxJoints.armRTwistMinDeg = Math.min(maxJoints.armRTwistMinDeg, lm.armRTwistDeg);
      maxJoints.armRTwistMaxDeg = Math.max(maxJoints.armRTwistMaxDeg, lm.armRTwistDeg);
      maxJoints.handLBehindMaxM = Math.max(maxJoints.handLBehindMaxM, lm.handLBehindM);
      maxJoints.handRBehindMaxM = Math.max(maxJoints.handRBehindMaxM, lm.handRBehindM);
      maxJoints.torsoTwistMaxDeg = Math.max(maxJoints.torsoTwistMaxDeg, lm.torsoTwistDeg);
      maxJoints.headTwistMaxDeg = Math.max(maxJoints.headTwistMaxDeg, lm.headTwistDeg);

      // Gate 2: Main hand + two-handed offhand grip <= 3cm on 100% frames
      maxMainHandDistM = Math.max(maxMainHandDistM, res.mainHandDistM);
      if (spec.twoHanded) {
        maxOffhandDistM = Math.max(maxOffhandDistM, res.offhandDistM);
        if (res.offhandDistM > 0.03) offhandOver3cmFrames++;
        minHandsSepM = Math.min(minHandsSepM, res.handsSepM);
        maxHandsSepM = Math.max(maxHandsSepM, res.handsSepM);
      }

      // Gate 8: Aim error <= 15 deg
      maxAimErrorDeg = Math.max(maxAimErrorDeg, res.aimErrorDeg);

      // Gate 3: Planted foot slide <= 2cm (ankle < 0.19m & |vy| < 0.3m/s)
      const checkFoot = (curF: THREE.Vector3, prevF: THREE.Vector3 | null, anchor: THREE.Vector3 | null) => {
        const vy = prevF ? Math.abs(curF.y - prevF.y) / dt : 0;
        const planted = curF.y < 0.19 && vy < 0.3;
        if (planted) {
          if (!anchor) return curF.clone();
          const d = Math.hypot(curF.x - anchor.x, curF.z - anchor.z);
          maxPlantedSlideM = Math.max(maxPlantedSlideM, d);
          return anchor;
        }
        return null;
      };
      plantedAnchorL = checkFoot(res.footLWorld, prevFootL, plantedAnchorL);
      plantedAnchorR = checkFoot(res.footRWorld, prevFootR, plantedAnchorR);
      prevFootL = res.footLWorld.clone();
      prevFootR = res.footRWorld.clone();

      // Gate 4, Gate 5 & Gate 6: Kinematic wave, tip step & full 3D chest quaternion delta
      const qHip = (actor.bones.hips ?? actor.body).getWorldQuaternion(new THREE.Quaternion());
      const qChest = (actor.bones.chest ?? actor.bones.spine ?? actor.body).getWorldQuaternion(new THREE.Quaternion());
      const qArm = (actor.bones.armR ?? actor.body).getWorldQuaternion(new THREE.Quaternion());
      if (prevQHip && prevQChest && prevQArm && prevTip) {
        hipW.push(quatAngleDeg(prevQHip, qHip) / dt);
        chestW.push(quatAngleDeg(prevQChest, qChest) / dt);
        armW.push(quatAngleDeg(prevQArm, qArm) / dt);
        const step = res.weaponTipWorld.distanceTo(prevTip);
        maxTipStepM = Math.max(maxTipStepM, step);
        tipSteps.push(step);
        tipV.push(step / dt);

        const ch3d = quatAngleDeg(prevQChest, qChest);
        const inBurst = t >= spec.burstRange[0] - 0.04 && t <= spec.burstRange[1] + 0.12;
        if (inBurst) maxChest3dDeltaBurstDeg = Math.max(maxChest3dDeltaBurstDeg, ch3d);
        else maxChest3dDeltaNormalDeg = Math.max(maxChest3dDeltaNormalDeg, ch3d);
      } else {
        hipW.push(0); chestW.push(0); armW.push(0); tipV.push(0); tipSteps.push(0);
      }
      prevQHip = qHip; prevQChest = qChest; prevQArm = qArm; prevTip = res.weaponTipWorld.clone();

      // Gate 7: Center of mass (hip XZ within 10cm of foot segment, excluding marked intentionalImbalance)
      if (!res.intentionalImbalance) {
        const dCom = pointToSegDistXZ(
          res.hipWorld.x, res.hipWorld.z,
          res.footLWorld.x, res.footLWorld.z,
          res.footRWorld.x, res.footRWorld.z,
        );
        maxComDistM = Math.max(maxComDistM, dCom);
        if (dCom > 0.10) comViolationFrames++;
      }

      // Gate 9 & Gate 10: Trajectory shape & hip/head height bounds
      const ch = actor.bones.chest ?? actor.bones.spine ?? actor.body;
      const wpn = actor.bones.weapon ?? actor.bones.handR ?? actor.body;
      const cf = axisWorld(ch, 0, 0, 1);
      const ax = axisWorld(wpn, 0, 0, 1);
      const chYaw = Math.atan2(cf.x, cf.z) * (180 / Math.PI);
      const sSagElev = Math.atan2(ax.y, ax.x) * (180 / Math.PI);
      const sYaw = Math.atan2(ax.x, ax.z) * (180 / Math.PI);
      const headY = actor.bones.head ? actor.bones.head.getWorldPosition(new THREE.Vector3()).y : 0;
      const hipsY = res.hipWorld.y;
      hipsYs.push(hipsY);
      headYs.push(headY);
      footLYs.push(res.footLWorld.y);
      footRYs.push(res.footRWorld.y);
      tipXs.push(res.weaponTipWorld.x);
      if (fi === 0) { stanceHipY = hipsY; stanceHeadY = headY; }
      minHipY = Math.min(minHipY, hipsY);
      minHeadY = Math.min(minHeadY, headY);

      if (id === 'B1') {
        maxOffPlaneZ = Math.max(maxOffPlaneZ, Math.abs(res.weaponTipWorld.z - origin.z));
        b1ApexSagElevDeg = Math.max(b1ApexSagElevDeg, sSagElev);
      } else if (id === 'B2') {
        const inB = t >= spec.burstRange[0] + spec.stagger.weapon - 0.01 && t <= spec.burstRange[1] + spec.stagger.weapon + 0.02;
        if (inB) {
          b2BurstMinY = Math.min(b2BurstMinY, res.weaponTipWorld.y);
          b2BurstMaxY = Math.max(b2BurstMaxY, res.weaponTipWorld.y);
          const relY = wrapDeg(sYaw - chYaw);
          b2RelYawMin = Math.min(b2RelYawMin, relY);
          b2RelYawMax = Math.max(b2RelYawMax, relY);
          if (Math.abs(wrapDeg(sYaw - 90)) < 25) {
            b2StrikeElbowMax = Math.max(b2StrikeElbowMax, lm.elbowLDeg, lm.elbowRDeg);
          }
        }
      } else if (id === 'B3') {
        b3MinTipX = Math.min(b3MinTipX, res.weaponTipWorld.x);
        b3MaxTipX = Math.max(b3MaxTipX, res.weaponTipWorld.x);
        const inB = t >= spec.burstRange[0] && t <= spec.burstRange[1] + spec.stagger.weapon + 0.04;
        if (inB) {
          b3BurstMinZ = Math.min(b3BurstMinZ, res.weaponTipWorld.z);
          b3BurstMaxZ = Math.max(b3BurstMaxZ, res.weaponTipWorld.z);
          b3BurstMinY = Math.min(b3BurstMinY, res.weaponTipWorld.y);
          b3BurstMaxY = Math.max(b3BurstMaxY, res.weaponTipWorld.y);
          b3BurstYawMin = Math.min(b3BurstYawMin, wrapDeg(sYaw - 90));
          b3BurstYawMax = Math.max(b3BurstYawMax, wrapDeg(sYaw - 90));
        }
      } else if (id === 'H2') {
        const tW = t - spec.stagger.weapon;
        if (tW >= 0.23 && tW <= 0.41) {
          h2BlockFrames++;
          const hatBox = actor.bones.hat ? new THREE.Box3().setFromObject(actor.bones.hat) : null;
          const bladeMid = wpn.localToWorld(new THREE.Vector3(0, 0, 0.63));
          const overHat = hatBox ? bladeMid.y - hatBox.max.y : 0.15;
          h2MinBladeOverHat = Math.min(h2MinBladeOverHat, overHat);
          h2MaxBladeOverHat = Math.max(h2MaxBladeOverHat, overHat);
          h2MaxBraceDist = Math.max(h2MaxBraceDist, res.offhandDistM);
          if (h2BlockFrames === 1) h2BlockStartHipY = hipsY;
          h2BlockMinHipY = Math.min(h2BlockMinHipY, hipsY);
        }
      } else if (id === 'H3') {
        h3MaxSideZ = Math.max(h3MaxSideZ, Math.abs(actor.root.position.z - origin.z));
        h3MaxSagElev = Math.max(h3MaxSagElev, sSagElev);
        if (fi >= 6 && fi <= 16 && actor.bones.handL) {
          const chestW = ch.getWorldPosition(new THREE.Vector3());
          const handLW = actor.bones.handL.getWorldPosition(new THREE.Vector3());
          const fwd = handLW.clone().sub(chestW).dot(cf);
          h3CoilHandLFwdMaxM = Math.max(h3CoilHandLFwdMaxM, fwd);
          h3CoilElbowLMinDeg = Math.min(h3CoilElbowLMinDeg, lm.elbowLDeg);
        }
      }
    }

    // Find stagger peaks inside active strike window [burstRange[0]-0.05 .. burstRange[1]+0.22]
    const fStart = Math.max(1, Math.floor((spec.burstRange[0] - 0.05) * fps));
    const fEnd = Math.min(nFrames - 1, Math.ceil((spec.burstRange[1] + 0.22) * fps));
    const argmaxWin = (arr: number[], a: number, b: number) => {
      let bestI = a;
      let bestV = -1;
      for (let i = a; i <= b; i++) {
        if (arr[i] > bestV) { bestV = arr[i]; bestI = i; }
      }
      return bestI;
    };
    const pkHipF = argmaxWin(hipW, fStart, fEnd);
    const pkChestF = argmaxWin(chestW, fStart, fEnd);
    const pkArmF = argmaxWin(armW, fStart, fEnd);
    const pkTipF = argmaxWin(tipV, fStart, fEnd);

    const tipMean = tipV.slice(1).reduce((s, v) => s + v, 0) / Math.max(1, tipV.length - 1);
    const tipPeak = Math.max(...tipV);
    const tipPeakToMean = +(tipPeak / Math.max(1e-4, tipMean)).toFixed(2);
    const windupFrames = Math.round((spec.windupRange[1] - spec.windupRange[0]) * fps);
    const burstFrames = Math.round((spec.burstRange[1] - spec.burstRange[0]) * fps);
    const tipStepLim = spec.actor === 'boss' ? 0.80 : 1.10;

    // Heights & shape calculations
    const standHipDropM = Math.max(0, standHipY - stanceHipY);
    const hipDropFromStanceM = Math.max(0, stanceHipY - minHipY);
    const headDropFromStanceM = Math.max(0, stanceHeadY - minHeadY);
    const b2SpanY = b2BurstMaxY - b2BurstMinY;
    const b2RelRot = b2RelYawMax - b2RelYawMin;
    const b3FwdTravel = b3MaxTipX - b3MinTipX;
    const b3LatSpan = b3BurstMaxZ - b3BurstMinZ;
    const b3VertSpan = b3BurstMaxY - b3BurstMinY;
    const b3YawSpan = b3BurstYawMax - b3BurstYawMin;
    let b3ThrustFrames = 0;
    let b3HoldFrames = 0;
    let b3RetractFrames = 0;
    let b3ThrustAvgStepM = 0;
    let b3RetractAvgStepM = 0;
    let b3RetractDurRatio = 0;
    let b3RetractSpeedRatio = 0;
    if (id === 'B3') {
      let tS = -1, tE = -1, hS = -1, hE = -1, rS = -1, rE = -1;
      for (let i = 10; i < nFrames; i++) {
        const dx = tipXs[i] - tipXs[i - 1];
        if (tS < 0 && dx > 0.08) tS = i - 1;
        if (tS >= 0 && tE < 0 && dx < 0.04) tE = i - 1;
      }
      if (tE > 0) {
        hS = tE;
        for (let i = tE + 1; i < nFrames; i++) {
          const dx = tipXs[i] - tipXs[i - 1];
          if (dx < -0.02) { hE = i - 1; rS = i - 1; break; }
        }
        if (rS > 0) {
          for (let i = rS + 1; i < nFrames; i++) {
            const dx = tipXs[i] - tipXs[i - 1];
            if (dx > -0.015) { rE = i - 1; break; }
          }
          if (rE < 0) rE = nFrames - 1;
        }
      }
      b3ThrustFrames = tE > tS ? tE - tS : 0;
      const thrustDist = tE > tS ? tipXs[tE] - tipXs[tS] : 0;
      b3HoldFrames = hE >= hS ? hE - hS + 1 : 0;
      b3RetractFrames = rE > rS ? rE - rS : 0;
      const retractDist = rE > rS ? tipXs[rS] - tipXs[rE] : 0;
      b3ThrustAvgStepM = b3ThrustFrames > 0 ? thrustDist / b3ThrustFrames : 0;
      b3RetractAvgStepM = b3RetractFrames > 0 ? retractDist / b3RetractFrames : 0;
      b3RetractDurRatio = b3ThrustFrames > 0 ? b3RetractFrames / b3ThrustFrames : 0;
      b3RetractSpeedRatio = b3ThrustAvgStepM > 1e-4 ? b3RetractAvgStepM / b3ThrustAvgStepM : 0;
    }
    const h2AbsorbSinkM = h2BlockFrames > 0 ? Math.max(0, h2BlockStartHipY - h2BlockMinHipY) : 0;

    // Gate 11: Strike-to-follow velocity continuity (unimodal, no <60% pit + rebound, >=2f smooth decel >=35%)
    const g11WinStart = Math.max(1, Math.round((spec.burstRange[0] + (id === 'B3' ? 0 : spec.stagger.weapon)) * fps));
    const g11WinEnd = Math.min(
      nFrames - 1,
      Math.round(((id === 'B3' ? spec.burstRange[1] + 0.04 : spec.followRange[1]) + spec.stagger.weapon) * fps),
    );
    const g11ExemptFrames = id === 'H1' ? [19] : [];
    const g11ExemptSet = new Set(g11ExemptFrames);
    let g11PkI = g11WinStart;
    let g11PkV = -1;
    for (let i = g11WinStart; i <= g11WinEnd; i++) {
      if (tipSteps[i] > g11PkV) { g11PkV = tipSteps[i]; g11PkI = i; }
    }
    const g11Pits: Array<{ frame: number; prev: number; cur: number; next: number }> = [];
    for (let i = g11WinStart + 1; i < g11WinEnd; i++) {
      if (g11ExemptSet.has(i) || g11ExemptSet.has(i - 1)) continue;
      const prev = tipSteps[i - 1];
      const cur = tipSteps[i];
      const n1 = tipSteps[i + 1] ?? 0;
      const n2 = tipSteps[i + 2] ?? 0;
      if (prev >= 0.08 && cur < prev * 0.60 && (n1 > cur * 1.15 || n2 > cur * 1.15)) {
        g11Pits.push({ frame: i, prev: +prev.toFixed(3), cur: +cur.toFixed(3), next: +Math.max(n1, n2).toFixed(3) });
      }
    }
    let g11DecelFrames = 0;
    let g11MinDecelRatio = 1.0;
    let g11DecelIssue: string | null = null;
    for (let i = g11PkI + 1; i <= g11WinEnd; i++) {
      const prev = tipSteps[i - 1];
      const cur = tipSteps[i];
      if (cur > prev * 1.08 && cur > 0.08) break;
      if (prev >= 0.08) {
        g11DecelFrames++;
        const ratio = cur / Math.max(1e-5, prev);
        if (g11ExemptSet.has(i)) break;
        if (cur >= 0.01) g11MinDecelRatio = Math.min(g11MinDecelRatio, ratio);
        if (ratio < 0.35 && !g11DecelIssue) {
          g11DecelIssue = `f${i - 1}(${prev.toFixed(2)})->f${i}(${cur.toFixed(2)}) ratio=${(ratio * 100).toFixed(0)}%<35%`;
        }
      }
      if (cur < 0.04) break;
    }
    const g11HasStopExempt = g11ExemptFrames.length > 0;
    if (!g11HasStopExempt && g11DecelFrames < 2 && !g11DecelIssue) {
      g11DecelIssue = `decelFrames=${g11DecelFrames}<2`;
    }
    const gate11 = g11Pits.length === 0 && !g11DecelIssue;

    // Gate 12: Hip & head vertical reversal within any 3-frame span <= 2cm
    const calcBounce = (ys: number[]) => {
      let maxB = 0;
      let worstF = -1;
      for (let i = 1; i < ys.length - 1; i++) {
        const d1 = ys[i] - ys[i - 1];
        const d2 = ys[i + 1] - ys[i];
        if ((d1 < -0.002 && d2 > 0.002) || (d1 > 0.002 && d2 < -0.002)) {
          const b = Math.min(Math.abs(d1), Math.abs(d2));
          if (b > maxB) { maxB = b; worstF = i; }
        }
      }
      return { maxBounceM: +maxB.toFixed(4), worstFrame: worstF };
    };
    const g12Hip = calcBounce(hipsYs);
    const g12Head = calcBounce(headYs);
    const gate12 = g12Hip.maxBounceM <= 0.02 && g12Head.maxBounceM <= 0.02;

    // Gate 13: Consecutive foot airborne frames <= 10 & zero double-airborne
    const gndL = Math.min(...footLYs);
    const gndR = Math.min(...footRYs);
    let curAirL = 0, curAirR = 0, maxAirL = 0, maxAirR = 0, bothAirFrames = 0;
    for (let i = 0; i < footLYs.length; i++) {
      const aL = footLYs[i] > gndL + 0.03;
      const aR = footRYs[i] > gndR + 0.03;
      curAirL = aL ? curAirL + 1 : 0;
      curAirR = aR ? curAirR + 1 : 0;
      if (curAirL > maxAirL) maxAirL = curAirL;
      if (curAirR > maxAirR) maxAirR = curAirR;
      if (aL && aR) bothAirFrames++;
    }
    const gate13 = maxAirL <= 10 && maxAirR <= 10 && bothAirFrames === 0;

    const gate1 = violationFrames === 0;
    const gate2 = maxMainHandDistM <= 0.03
      && (!spec.twoHanded || (offhandOver3cmFrames === 0 && maxOffhandDistM <= 0.03))
      && (id !== 'H2' || h2MaxBraceDist <= 0.03);
    const gate3 = maxPlantedSlideM <= 0.02;
    const gate4 = pkHipF <= pkChestF - 1 && pkChestF <= pkArmF - 1 && pkArmF <= pkTipF - 1;
    const gate5 = tipPeakToMean >= 4.0 && burstFrames >= 3 && burstFrames <= 4 && maxTipStepM <= tipStepLim;
    const gate6 = maxChest3dDeltaNormalDeg <= 15.0 && maxChest3dDeltaBurstDeg <= 25.0;
    const gate7 = comViolationFrames === 0 && maxComDistM <= 0.10;
    const gate8 = maxAimErrorDeg <= 15.0;

    let gate9 = true;
    const gate9Details: Record<string, unknown> = {};
    if (id === 'B1') {
      gate9 = maxOffPlaneZ <= 0.20 && b1ApexSagElevDeg >= 105;
      gate9Details.maxOffPlaneZM = +maxOffPlaneZ.toFixed(3);
      gate9Details.apexSagElevDeg = +b1ApexSagElevDeg.toFixed(1);
    } else if (id === 'B2') {
      gate9 = b2SpanY <= 0.20 && b2BurstMinY >= 1.05 && b2BurstMaxY <= 1.30 && b2RelRot >= 60 && b2StrikeElbowMax <= 30;
      gate9Details.burstTipYRangeM = [+b2BurstMinY.toFixed(3), +b2BurstMaxY.toFixed(3)];
      gate9Details.burstTipYSpanM = +b2SpanY.toFixed(3);
      gate9Details.relChestRotDeg = +b2RelRot.toFixed(1);
      gate9Details.strikeElbowDeg = +b2StrikeElbowMax.toFixed(1);
    } else if (id === 'B3') {
      gate9 = b3FwdTravel >= 1.20
        && b3LatSpan <= 0.15
        && b3VertSpan <= 0.15
        && b3YawSpan <= 8.0
        && b3HoldFrames >= 2
        && b3RetractDurRatio >= 2.0
        && b3RetractSpeedRatio <= 0.50;
      gate9Details.fwdTravelM = +b3FwdTravel.toFixed(3);
      gate9Details.latSpanM = +b3LatSpan.toFixed(3);
      gate9Details.vertSpanM = +b3VertSpan.toFixed(3);
      gate9Details.yawSpanDeg = +b3YawSpan.toFixed(1);
      gate9Details.thrustFrames = b3ThrustFrames;
      gate9Details.holdFrames = b3HoldFrames;
      gate9Details.retractFrames = b3RetractFrames;
      gate9Details.retractToThrustDurRatio = +b3RetractDurRatio.toFixed(2);
      gate9Details.retractToThrustSpeedRatio = +b3RetractSpeedRatio.toFixed(2);
    } else if (id === 'H2') {
      gate9 = h2BlockFrames >= 4 && h2MinBladeOverHat >= 0.10 && h2MaxBladeOverHat <= 0.25 && h2MaxBraceDist <= 0.03;
      gate9Details.blockFrames = h2BlockFrames;
      gate9Details.bladeOverHatRangeM = [+h2MinBladeOverHat.toFixed(3), +h2MaxBladeOverHat.toFixed(3)];
      gate9Details.braceDistM = +h2MaxBraceDist.toFixed(4);
    } else if (id === 'H3') {
      gate9 = h3MaxSideZ >= 0.60 && h3MaxSagElev <= 80.0 && h3CoilElbowLMinDeg >= 55.0;
      gate9Details.sidestepM = +h3MaxSideZ.toFixed(3);
      gate9Details.maxSagElevDeg = +h3MaxSagElev.toFixed(1);
      gate9Details.coilLeftHandFwdMaxM = +h3CoilHandLFwdMaxM.toFixed(3);
      gate9Details.coilLeftElbowMinDeg = +h3CoilElbowLMinDeg.toFixed(1);
    }

    let gate10 = standHipDropM <= 0.08;
    if (id === 'B1') gate10 = gate10 && hipDropFromStanceM <= 0.10 && headDropFromStanceM <= 0.30;
    if (id === 'B3') gate10 = gate10 && hipDropFromStanceM <= 0.10;
    if (id === 'H2') gate10 = gate10 && h2AbsorbSinkM >= 0.08 && h2AbsorbSinkM <= 0.125;

    return {
      id,
      name: spec.enName,
      actor: spec.actor,
      frames30fps: nFrames,
      gate1_jointLimits: { pass: gate1, violationFrames, maxJoints, samples: violationSamples },
      gate2_grip: {
        pass: gate2,
        twoHanded: spec.twoHanded,
        maxMainHandDistM: +maxMainHandDistM.toFixed(4),
        maxOffhandDistM: +maxOffhandDistM.toFixed(4),
        over3cmFrames: offhandOver3cmFrames,
        handsSepRangeM: spec.twoHanded ? [+minHandsSepM.toFixed(3), +maxHandsSepM.toFixed(3)] : null,
      },
      gate3_footSlide: { pass: gate3, maxPlantedSlideM: +maxPlantedSlideM.toFixed(4) },
      gate4_stagger30fps: {
        pass: gate4,
        peakHipFrame: pkHipF,
        peakChestFrame: pkChestF,
        peakArmFrame: pkArmF,
        peakTipFrame: pkTipF,
      },
      gate5_rhythm: {
        pass: gate5,
        maxTipStepM: +maxTipStepM.toFixed(3),
        maxTipStepLimitM: tipStepLim,
        tipPeakMps: +tipPeak.toFixed(2),
        tipMeanMps: +tipMean.toFixed(2),
        tipPeakToMean,
        windupFrames,
        burstFrames,
      },
      gate6_chest3dDelta: {
        pass: gate6,
        maxNormalDeg: +maxChest3dDeltaNormalDeg.toFixed(2),
        maxBurstDeg: +maxChest3dDeltaBurstDeg.toFixed(2),
      },
      gate7_centerOfMass: {
        pass: gate7,
        maxComDistM: +maxComDistM.toFixed(4),
        violationFrames: comViolationFrames,
      },
      gate8_weaponAimError: {
        pass: gate8,
        maxAimErrorDeg: +maxAimErrorDeg.toFixed(2),
      },
      gate9_trajectoryShape: {
        pass: gate9,
        ...gate9Details,
      },
      gate10_hipHeadHeight: {
        pass: gate10,
        standHipDropM: +standHipDropM.toFixed(3),
        hipDropFromStanceM: +hipDropFromStanceM.toFixed(3),
        headDropFromStanceM: +headDropFromStanceM.toFixed(3),
        ...(id === 'H2' ? { absorbSinkM: +h2AbsorbSinkM.toFixed(3) } : {}),
      },
      gate11_velocityContinuity: {
        pass: gate11,
        windowFrames: [g11WinStart, g11WinEnd],
        peakFrame: g11PkI,
        peakStepM: +g11PkV.toFixed(3),
        decelFrames: g11DecelFrames,
        minDecelRatio: +g11MinDecelRatio.toFixed(2),
        pits: g11Pits,
        decelIssue: g11DecelIssue,
        exception: id === 'H1' ? { reason: 'single_blade_crisp_stop', exemptFrames: g11ExemptFrames } : null,
      },
      gate12_verticalStability: {
        pass: gate12,
        hipMaxBounceM: g12Hip.maxBounceM,
        hipWorstFrame: g12Hip.worstFrame,
        headMaxBounceM: g12Head.maxBounceM,
        headWorstFrame: g12Head.worstFrame,
      },
      gate13_footAirTime: {
        pass: gate13,
        maxConsecutiveAirL: maxAirL,
        maxConsecutiveAirR: maxAirR,
        bothFeetAirFrames: bothAirFrames,
      },
      allPass: gate1 && gate2 && gate3 && gate4 && gate5 && gate6 && gate7 && gate8 && gate9 && gate10 && gate11 && gate12 && gate13,
    };
  };

  const measureExchangeE1 = () => {
    const fps = 30;
    const dt = 1 / fps;
    const nFrames = Math.round(EXCHANGE_E1.duration * fps) + 1;
    const exSpec = {
      ...EXCHANGE_E1,
      bossOrigin: [cx + EXCHANGE_E1.bossOrigin[0], 0, cz + EXCHANGE_E1.bossOrigin[2]] as const,
      heroOrigin: [cx + EXCHANGE_E1.heroOrigin[0], 0, cz + EXCHANGE_E1.heroOrigin[2]] as const,
    };

    let f0TipToChestM = 0;
    let minWeaponDistM = 999;
    let hitstopFrames = 0;
    let contactIntervals = 0;
    let inContact = false;
    let leftContact = false;
    let postSepMinDistM = 999;
    let postDeflectLatClearM = 0;
    let maxBossIkHandM = 0;
    let maxBossIkDeg = 0;
    let maxHeroIkHandM = 0;
    let maxHeroIkDeg = 0;
    let bossViolFrames = 0;
    let heroViolFrames = 0;
    let maxBossOffM = 0;
    let maxBossSlideM = 0;
    let maxHeroSlideM = 0;

    let bAncL: THREE.Vector3 | null = null;
    let bAncR: THREE.Vector3 | null = null;
    let hAncL: THREE.Vector3 | null = null;
    let hAncR: THREE.Vector3 | null = null;
    let bPrevL: THREE.Vector3 | null = null;
    let bPrevR: THREE.Vector3 | null = null;
    let hPrevL: THREE.Vector3 | null = null;
    let hPrevR: THREE.Vector3 | null = null;

    // 24c3 E1 posture, thrust & G11-G13 metrics
    let heroStanceHipY = 0;
    let heroMinHipY = 999;
    let heroMinHeadY = 999;
    let heroMaxLatZ = 0;
    let heroEndHipY = 0;
    let deflectEndFrame = -1;
    let heroReturnStanceFrame = -1;
    let bossPreThrustMinX = 999;
    let bossPreThrustMaxX = -999;
    const hitstopFrameIndices: number[] = [];
    const bossSteps: number[] = [];
    const bossHipYs: number[] = [];
    const bossHeadYs: number[] = [];
    const heroHipYs: number[] = [];
    const heroHeadYs: number[] = [];
    const bossFLYs: number[] = [];
    const bossFRYs: number[] = [];
    const heroFLYs: number[] = [];
    const heroFRYs: number[] = [];
    let prevBossTip: THREE.Vector3 | null = null;

    const chk = (curF: THREE.Vector3, prevF: THREE.Vector3 | null, anc: THREE.Vector3 | null, isBoss: boolean) => {
      const vy = prevF ? Math.abs(curF.y - prevF.y) / dt : 0;
      if (curF.y < 0.19 && vy < 0.3) {
        if (!anc) return curF.clone();
        const d = Math.hypot(curF.x - anc.x, curF.z - anc.z);
        if (isBoss) maxBossSlideM = Math.max(maxBossSlideM, d);
        else maxHeroSlideM = Math.max(maxHeroSlideM, d);
        return anc;
      }
      return null;
    };

    for (let fi = 0; fi < nFrames; fi++) {
      const t = Math.min(EXCHANGE_E1.duration, fi * dt);
      const res = evaluateExchangeFrame(boss, hero, exSpec, t, fi > 0 ? (fi - 1) * dt : -1, 1.0);
      hero.root.updateMatrixWorld(true);
      const heroChestW = (hero.bones.chest ?? hero.bones.spine ?? hero.body).getWorldPosition(new THREE.Vector3());
      const bossTipW = res.boss.weaponTipWorld;

      if (fi === 0) {
        f0TipToChestM = bossTipW.distanceTo(heroChestW);
        heroStanceHipY = res.hero.hipWorld.y;
      }
      const heroHeadY = hero.bones.head ? hero.bones.head.getWorldPosition(new THREE.Vector3()).y : 0;
      const bossHeadY = boss.bones.head ? boss.bones.head.getWorldPosition(new THREE.Vector3()).y : 0;
      heroMinHipY = Math.min(heroMinHipY, res.hero.hipWorld.y);
      heroMinHeadY = Math.min(heroMinHeadY, heroHeadY);
      heroMaxLatZ = Math.max(heroMaxLatZ, Math.abs(hero.root.position.z - (cz + EXCHANGE_E1.heroOrigin[2])));
      heroEndHipY = res.hero.hipWorld.y;
      bossHipYs.push(res.boss.hipWorld.y);
      bossHeadYs.push(bossHeadY);
      heroHipYs.push(res.hero.hipWorld.y);
      heroHeadYs.push(heroHeadY);
      bossFLYs.push(res.boss.footLWorld.y);
      bossFRYs.push(res.boss.footRWorld.y);
      heroFLYs.push(res.hero.footLWorld.y);
      heroFRYs.push(res.hero.footRWorld.y);
      bossSteps.push(prevBossTip ? bossTipW.distanceTo(prevBossTip) : 0);
      prevBossTip = bossTipW.clone();
      if (t <= EXCHANGE_E1.contactT + 0.005) {
        bossPreThrustMinX = Math.min(bossPreThrustMinX, bossTipW.x);
        bossPreThrustMaxX = Math.max(bossPreThrustMaxX, bossTipW.x);
      }
      if (res.inHitstop) {
        hitstopFrames++;
        hitstopFrameIndices.push(fi);
        minWeaponDistM = Math.min(minWeaponDistM, res.weaponDistM);
      }
      if (deflectEndFrame < 0 && t > EXCHANGE_E1.contactT + EXCHANGE_E1.hitstopSec) {
        deflectEndFrame = fi;
      }
      if (deflectEndFrame >= 0 && heroReturnStanceFrame < 0 && res.hero.hipWorld.y >= heroStanceHipY - 0.015) {
        heroReturnStanceFrame = fi - deflectEndFrame;
      }
      if (Math.abs(t - EXCHANGE_E1.contactT) <= 0.05) {
        minWeaponDistM = Math.min(minWeaponDistM, res.weaponDistM);
      }
      if (res.weaponDistM <= 0.10) {
        if (!inContact) { contactIntervals++; inContact = true; }
      } else if (inContact && res.weaponDistM > 0.18) {
        inContact = false;
        leftContact = true;
      }
      if (leftContact) postSepMinDistM = Math.min(postSepMinDistM, res.weaponDistM);
      if (t > EXCHANGE_E1.contactT + EXCHANGE_E1.hitstopSec && bossTipW.x <= heroChestW.x + 0.35) {
        postDeflectLatClearM = Math.max(postDeflectLatClearM, Math.abs(bossTipW.z - heroChestW.z));
      }

      maxBossIkHandM = Math.max(maxBossIkHandM, res.bossIkHandCorrM);
      maxBossIkDeg = Math.max(maxBossIkDeg, res.bossIkAxisCorrDeg);
      maxHeroIkHandM = Math.max(maxHeroIkHandM, res.heroIkHandCorrM);
      maxHeroIkDeg = Math.max(maxHeroIkDeg, res.heroIkAxisCorrDeg);
      if (!res.boss.limits.ok) bossViolFrames++;
      if (!res.hero.limits.ok) heroViolFrames++;
      maxBossOffM = Math.max(maxBossOffM, res.boss.offhandDistM);

      bAncL = chk(res.boss.footLWorld, bPrevL, bAncL, true);
      bAncR = chk(res.boss.footRWorld, bPrevR, bAncR, true);
      hAncL = chk(res.hero.footLWorld, hPrevL, hAncL, false);
      hAncR = chk(res.hero.footRWorld, hPrevR, hAncR, false);
      bPrevL = res.boss.footLWorld.clone();
      bPrevR = res.boss.footRWorld.clone();
      hPrevL = res.hero.footLWorld.clone();
      hPrevR = res.hero.footRWorld.clone();
    }

    const bossPreContactThrustFwdM = bossPreThrustMaxX - bossPreThrustMinX;
    const calcBounceE1 = (ys: number[]) => {
      let maxB = 0;
      for (let i = 1; i < ys.length - 1; i++) {
        const d1 = ys[i] - ys[i - 1];
        const d2 = ys[i + 1] - ys[i];
        if ((d1 < -0.002 && d2 > 0.002) || (d1 > 0.002 && d2 < -0.002)) {
          maxB = Math.max(maxB, Math.min(Math.abs(d1), Math.abs(d2)));
        }
      }
      return +maxB.toFixed(4);
    };
    const calcAirE1 = (fL: number[], fR: number[]) => {
      const gL = Math.min(...fL), gR = Math.min(...fR);
      let cL = 0, cR = 0, mL = 0, mR = 0, both = 0;
      for (let i = 0; i < fL.length; i++) {
        const aL = fL[i] > gL + 0.03, aR = fR[i] > gR + 0.03;
        cL = aL ? cL + 1 : 0; cR = aR ? cR + 1 : 0;
        mL = Math.max(mL, cL); mR = Math.max(mR, cR);
        if (aL && aR) both++;
      }
      return { maxAirL: mL, maxAirR: mR, bothAirFrames: both };
    };
    const bHipBounceM = calcBounceE1(bossHipYs);
    const bHeadBounceM = calcBounceE1(bossHeadYs);
    const hHipBounceM = calcBounceE1(heroHipYs);
    const hHeadBounceM = calcBounceE1(heroHeadYs);
    const bAir = calcAirE1(bossFLYs, bossFRYs);
    const hAir = calcAirE1(heroFLYs, heroFRYs);
    // Boss pre-contact thrust velocity continuity (exempting the 3 hitstop frames!)
    const hsSet = new Set(hitstopFrameIndices);
    const e1BossPits: Array<{ frame: number; prev: number; cur: number; next: number }> = [];
    const e1ThrustEnd = hitstopFrameIndices.length > 0 ? hitstopFrameIndices[0] : 18;
    for (let i = 14; i < e1ThrustEnd; i++) {
      if (hsSet.has(i) || hsSet.has(i - 1)) continue;
      const prev = bossSteps[i - 1], cur = bossSteps[i], n1 = bossSteps[i + 1] ?? 0, n2 = bossSteps[i + 2] ?? 0;
      if (prev >= 0.08 && cur < prev * 0.60 && (n1 > cur * 1.15 || n2 > cur * 1.15)) {
        e1BossPits.push({ frame: i, prev: +prev.toFixed(3), cur: +cur.toFixed(3), next: +Math.max(n1, n2).toFixed(3) });
      }
    }
    const e1Gate11 = e1BossPits.length === 0;
    const e1Gate12 = bHipBounceM <= 0.02 && bHeadBounceM <= 0.02 && hHipBounceM <= 0.02 && hHeadBounceM <= 0.02;
    const e1Gate13 = bAir.maxAirL <= 10 && bAir.maxAirR <= 10 && bAir.bothAirFrames === 0
      && hAir.maxAirL <= 10 && hAir.maxAirR <= 10 && hAir.bothAirFrames === 0;
    const heroPostureOk = heroMinHipY >= 0.59
      && heroMinHeadY >= 1.22
      && heroMaxLatZ >= 0.30
      && heroReturnStanceFrame >= 0
      && heroReturnStanceFrame <= 10;

    const pass =
      f0TipToChestM >= 1.30 &&
      minWeaponDistM <= 0.10 &&
      hitstopFrames >= 2 &&
      hitstopFrames <= 3 &&
      contactIntervals === 1 &&
      postSepMinDistM > 0.20 &&
      postDeflectLatClearM >= 0.30 &&
      bossPreContactThrustFwdM >= 0.90 &&
      heroPostureOk &&
      e1Gate11 &&
      e1Gate12 &&
      e1Gate13 &&
      maxBossIkHandM <= 0.10 &&
      maxHeroIkHandM <= 0.10 &&
      maxBossIkDeg <= 15.0 &&
      maxHeroIkDeg <= 15.0 &&
      bossViolFrames === 0 &&
      heroViolFrames === 0 &&
      maxBossOffM <= 0.03 &&
      maxBossSlideM <= 0.02 &&
      maxHeroSlideM <= 0.02;

    return {
      id: 'E1',
      name: EXCHANGE_E1.enName,
      frames30fps: nFrames,
      f0TipToChestM: +f0TipToChestM.toFixed(3),
      minWeaponDistM: +minWeaponDistM.toFixed(4),
      hitstopFrames,
      hitstopFrameIndices,
      contactIntervals,
      postSepMinDistM: +postSepMinDistM.toFixed(3),
      postDeflectLatClearM: +postDeflectLatClearM.toFixed(3),
      bossPreContactThrustFwdM: +bossPreContactThrustFwdM.toFixed(3),
      heroPosture: {
        pass: heroPostureOk,
        minHipYM: +heroMinHipY.toFixed(3),
        minHeadYM: +heroMinHeadY.toFixed(3),
        maxLatSidestepM: +heroMaxLatZ.toFixed(3),
        endHipYM: +heroEndHipY.toFixed(3),
        returnToStanceFrames: heroReturnStanceFrame,
      },
      gate11_velocityContinuity: {
        pass: e1Gate11,
        bossPreContactPits: e1BossPits,
        exception: { reason: 'weapon_clash_hitstop', exemptFrames: hitstopFrameIndices },
      },
      gate12_verticalStability: {
        pass: e1Gate12,
        bossHipMaxBounceM: bHipBounceM,
        bossHeadMaxBounceM: bHeadBounceM,
        heroHipMaxBounceM: hHipBounceM,
        heroHeadMaxBounceM: hHeadBounceM,
      },
      gate13_footAirTime: {
        pass: e1Gate13,
        boss: bAir,
        hero: hAir,
      },
      bossIkHandCorrMaxM: +maxBossIkHandM.toFixed(4),
      bossIkAxisCorrMaxDeg: +maxBossIkDeg.toFixed(2),
      heroIkHandCorrMaxM: +maxHeroIkHandM.toFixed(4),
      heroIkAxisCorrMaxDeg: +maxHeroIkDeg.toFixed(2),
      bossJointViolFrames: bossViolFrames,
      heroJointViolFrames: heroViolFrames,
      bossMaxOffhandDistM: +maxBossOffM.toFixed(4),
      bossMaxFootSlideM: +maxBossSlideM.toFixed(4),
      heroMaxFootSlideM: +maxHeroSlideM.toFixed(4),
      allPass: pass,
    };
  };

  const handle: MoveLabHandle = {
    select(id: LabEntryId) {
      if (!ALL_ENTRIES.includes(id)) return;
      curEntry = id;
      prevT = -1;
      evaluateAt(0);
    },
    setCam(cam: MoveLabCam) {
      camMode = cam;
      updateCamera();
      syncUi();
    },
    setSpeed(s: number) {
      speed = s;
      syncUi();
    },
    setLoop(on: boolean) {
      loop = on;
      syncUi();
    },
    seek(t: number) {
      speed = 0;
      prevT = -1;
      evaluateAt(t);
    },
    stepFrame(deltaFrames: number) {
      speed = 0;
      const dur = entryDuration(curEntry);
      let next = curT + deltaFrames / 30;
      if (next < 0) next = dur;
      if (next > dur) next = 0;
      evaluateAt(next);
    },
    setUiVisible(visible: boolean) {
      uiVisible = visible;
      if (panelEl) panelEl.style.display = visible ? 'flex' : 'none';
      evaluateAt(curT);
    },
    setReelBadge(text: string | null) {
      if (!badgeEl) return;
      if (!text) {
        badgeEl.style.display = 'none';
      } else {
        badgeEl.textContent = text;
        badgeEl.style.display = 'block';
      }
    },
    state() {
      return {
        active: !closed,
        entry: curEntry,
        t: +curT.toFixed(4),
        duration: entryDuration(curEntry),
        speed,
        loop,
        cam: camMode,
      };
    },
    measureAllGates() {
      const savedEntry = curEntry;
      const savedT = curT;
      const savedSpeed = speed;
      const moves: Record<string, unknown> = {};
      let allMovesPass = true;
      for (const mid of PILOT_MOVE_ORDER) {
        const m = measureSingleMove(mid);
        moves[mid] = m;
        if (!m.allPass) allMovesPass = false;
      }
      const exchangeE1 = measureExchangeE1();
      curEntry = savedEntry;
      speed = savedSpeed;
      prevT = -1;
      evaluateAt(savedT);
      return {
        allPass: allMovesPass && exchangeE1.allPass,
        gate11Exceptions: [
          { id: 'H1', reason: 'single_blade_crisp_stop', note: 'Single-hand diagonal slash ends with a crisp stop at f19' },
          { id: 'E1', reason: 'weapon_clash_hitstop', exemptFrames: exchangeE1.hitstopFrameIndices, note: '3-frame weapon clash hitstop freeze' },
        ],
        moves,
        exchangeE1,
      };
    },
    close() {
      if (closed) return;
      closed = true;
      offUpdate();
      boss.root.removeFromParent();
      boss.dispose();
      hero.root.removeFromParent();
      hero.dispose();
      root.removeFromParent();
      for (const h of hidden) h.obj.visible = h.vis;
      scene.background = prevBg;
      scene.fog = prevFog;
      host.cam(null);
      if (panelEl) panelEl.remove();
      if (badgeEl) badgeEl.remove();
      delete (globalThis as unknown as Record<string, unknown>).__labActors;
      activeHandle = null;
      host.onClose?.();
    },
  };

  activeHandle = handle;
  evaluateAt(0);
  return handle;
}
