import * as THREE from 'three';
import { CAPS } from '../present/engine/perfOpts';
import { PXU } from '../present/look/pixel';
import type { Model3D } from '../present/ui3d/models3d';
import jiangjinUrl from '../assets/portraits/jiangjin.png';
import { LAB_ITEMS, buildOptionAVoxel, type LabItemMeta } from './voxelSculpt9';
import { CEL_PIXEL_PNG56 } from './celPixelData';
import { buildOptionCRelief } from './extrudeRelief3d';

type PlanId = 'A' | 'B' | 'C';
type ViewMode = 'compare' | 'ingame';
type MockScene = 'altar' | 'boon';

const DEG = Math.PI / 180;

// --- Interactive Lab State ---
const state = {
  selectedId: 'cauldron',
  view: 'compare' as ViewMode,
  mockScene: 'altar' as MockScene,
  mockPlan: 'B' as PlanId,
  autoSpin: true,
  yaw: 34 * DEG,
  pitch: 14 * DEG,
  zoom2x: false,
  customZoom: 1.0,
  presetActive: '' as '' | '0' | '38' | '75',
};

// --- DOM Elements ---
const canvas = document.getElementById('gl-canvas') as HTMLCanvasElement;
const sidebarEl = document.getElementById('sidebar') as HTMLElement;
const viewCompareEl = document.getElementById('view-compare') as HTMLElement;
const viewIngameEl = document.getElementById('view-ingame') as HTMLElement;
const mockScreenEl = document.getElementById('mock-screen') as HTMLElement;

const btnViewCompare = document.getElementById('btn-view-compare') as HTMLButtonElement;
const btnViewIngame = document.getElementById('btn-view-ingame') as HTMLButtonElement;
const btnAutoSpin = document.getElementById('btn-auto-spin') as HTMLButtonElement;
const btnAngle0 = document.getElementById('btn-angle-0') as HTMLButtonElement;
const btnAngle38 = document.getElementById('btn-angle-38') as HTMLButtonElement;
const btnAngle75 = document.getElementById('btn-angle-75') as HTMLButtonElement;
const btnZoom2x = document.getElementById('btn-zoom-2x') as HTMLButtonElement;

// --- Single Shared WebGLRenderer (matches game UiLayer + voxToon pipeline) ---
const renderer = new THREE.WebGLRenderer({
  canvas,
  alpha: true,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true,
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x000000, 0);
renderer.autoClear = false;

CAPS.gl2 = renderer.capabilities.isWebGL2;
CAPS.derivatives = CAPS.gl2 || renderer.extensions.has('OES_standard_derivatives');
PXU.uPx.value = 1; // Enable crisp 3D-pixel flat face tones + bevel highlights

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);

// Exact UiLayer lighting rig + subtle back rim for 180° rear inspection
const hemi = new THREE.HemisphereLight(0xd8d0ff, 0x30202a, 1.62);
const keyLight = new THREE.DirectionalLight(0xffe2b8, 3.05);
keyLight.position.set(-6, 10, 14);
const fillLight = new THREE.DirectionalLight(0x7aa0ff, 0.95);
fillLight.position.set(8, -4, 6);
const backRim = new THREE.DirectionalLight(0xffd296, 0.72);
backRim.position.set(2, 5, -13);
scene.add(hemi, keyLight, fillLight, backRim);

// --- Cached Model3D Instances (9 Plan A + 9 Plan C) ---
const modelsA = new Map<string, Model3D>();
const modelsC = new Map<string, Model3D>();

function getModelA(id: string): Model3D {
  let m = modelsA.get(id);
  if (!m) {
    m = buildOptionAVoxel(id);
    m.setGlow(0.84);
    m.visible = false;
    scene.add(m);
    modelsA.set(id, m);
  }
  return m;
}

function getModelC(id: string): Model3D {
  let m = modelsC.get(id);
  if (!m) {
    m = buildOptionCRelief(id);
    m.setGlow(0.84);
    m.visible = false;
    scene.add(m);
    modelsC.set(id, m);
  }
  return m;
}

// Pre-warm all 9 items so switching is 0ms instant
for (const item of LAB_ITEMS) {
  getModelA(item.id);
  getModelC(item.id);
}

function getItem(id: string): LabItemMeta {
  return LAB_ITEMS.find(it => it.id === id) ?? LAB_ITEMS[0];
}

// --- Sidebar Construction ---
function renderSidebar() {
  const groups: Array<{ cat: LabItemMeta['cat']; title: string }> = [
    { cat: 'boon', title: '流派秘传 · 石牌图标' },
    { cat: 'move', title: '遗卷刀谱 · 招式图标' },
    { cat: 'relic', title: '心法与铁炉 · 器物图标' },
  ];

  let html = '';
  for (const g of groups) {
    const items = LAB_ITEMS.filter(i => i.cat === g.cat);
    html += `<div><div class="cat-hdr">${g.title}</div><div class="item-list" style="margin-top:5px">`;
    for (const it of items) {
      const act = it.id === state.selectedId ? 'active' : '';
      html += `
        <div class="item-row ${act}" data-item-pick="${it.id}">
          <div>
            <div class="item-name">${it.name}</div>
            <div class="item-sub">${it.schoolOrSub}</div>
          </div>
          <img src="${CEL_PIXEL_PNG56[it.id]}" alt="" style="width:28px;height:28px;image-rendering:pixelated" />
        </div>`;
    }
    html += `</div></div>`;
  }

  html += `
    <div class="portrait-ref">
      <img src="${jiangjinUrl}" alt="刘白立绘" />
      <div class="portrait-ref-txt">
        <b style="color:#f4e8d0">立绘画风基准（刘白）</b><br/>
        14 色硬边平涂 · 1px 浓墨黑边<br/>
        方案 B/C 像素图严格同源处理
      </div>
    </div>`;

  sidebarEl.innerHTML = html;
  sidebarEl.querySelectorAll<HTMLElement>('[data-item-pick]').forEach(el => {
    el.addEventListener('click', () => {
      const id = el.dataset.itemPick!;
      selectItem(id);
    });
  });
}

function updatePixelSlots() {
  const png = CEL_PIXEL_PNG56[state.selectedId] ?? CEL_PIXEL_PNG56.medBowl;
  document.querySelectorAll<HTMLImageElement>('img[data-px-slot="1"]').forEach(img => {
    img.src = png;
  });
}

function renderMockScreen() {
  const cur = getItem(state.selectedId);
  const plan = state.mockPlan;

  // Sync mock toolbar active states
  viewIngameEl.querySelectorAll<HTMLButtonElement>('[data-scene]').forEach(b => {
    b.classList.toggle('active', b.dataset.scene === state.mockScene);
  });
  viewIngameEl.querySelectorAll<HTMLButtonElement>('[data-mock-plan]').forEach(b => {
    b.classList.toggle('active', b.dataset.mockPlan === plan);
  });

  if (state.mockScene === 'altar') {
    const tilesHtml = LAB_ITEMS.map((it, idx) => {
      const isAct = it.id === state.selectedId;
      const costTxt = idx === 4 ? '中宫唤醒' : `悟性 ${(idx % 2) + 1}`;
      const slotInner = plan === 'B'
        ? `<img src="${CEL_PIXEL_PNG56[it.id]}" alt="${it.name}" />`
        : `<div class="gl-slot" data-plan="${plan}" data-role="tile" data-item="${it.id}" style="width:52px;height:52px"></div>`;
      return `
        <div class="altar-tile ${isAct ? 'active' : ''}" data-mock-pick="${it.id}">
          <span class="altar-cost">${costTxt}</span>
          <div class="altar-slot">${slotInner}</div>
          <span class="altar-name">${it.name}</span>
        </div>`;
    }).join('');

    const rightPlanTag = plan === 'A'
      ? '方案 A · 真 3D 精雕体素实物（360° 自由拖拽检视）'
      : plan === 'B'
        ? '方案 B · 左侧小格纯像素画 + 右侧大展台真 3D 精雕体素（360° 拖拽）'
        : '方案 C · 纯像素多层挤出 3D 积木浮雕牌（360° 拖拽检视）';

    mockScreenEl.innerHTML = `
      <div class="mock-console-top">
        <div><span style="color:var(--jade);margin-right:10px">◆ 孙婆婆 · 心法牌阵</span><span style="color:var(--sub);font-size:13px">${rightPlanTag}</span></div>
        <div style="color:var(--gold)">可用悟性：<b>6</b> / 8</div>
      </div>
      <div class="mock-body">
        <div class="altar-grid">${tilesHtml}</div>
        <div class="mock-right">
          <div class="mock-3d-bay gl-slot drag-target" data-plan="${plan === 'C' ? 'C' : 'A'}" data-role="big" data-item="${cur.id}">
            <i class="corner c-tl"></i><i class="corner c-tr"></i><i class="corner c-bl"></i><i class="corner c-br"></i>
            <div class="showcase-hint">
              <span>◄ 按住拖拽 360° 检视器物立体细节 ►</span>
              <span class="angle-readout">0°</span>
            </div>
          </div>
          <div class="mock-info-sub">${cur.catLabel} · ${cur.schoolOrSub}</div>
          <div class="mock-info-title">${cur.name}</div>
          <div class="mock-info-desc">${cur.effect}</div>
          <div class="mock-info-stat">${cur.statLabel ?? '属性加成'}：<b>${cur.statVal ?? '+15%'}</b></div>
          <div class="mock-btn">点亮心法 · 消耗 1 点悟性</div>
        </div>
      </div>`;
  } else {
    // Boon / Manual 3-Stele Selection Screen
    const sameCat = LAB_ITEMS.filter(i => i.cat === cur.cat);
    const stelesHtml = sameCat.map(it => {
      const focused = it.id === cur.id;
      let slotHtml = '';
      if (plan === 'B' && !focused) {
        slotHtml = `<div class="boon-3d-slot"><img src="${CEL_PIXEL_PNG56[it.id]}" alt="${it.name}" /></div>`;
      } else {
        const usePlan = plan === 'C' ? 'C' : 'A';
        const role = focused ? 'big' : 'sideStele';
        const sz = focused ? 156 : 124;
        slotHtml = `
          <div class="boon-3d-slot gl-slot ${focused ? 'drag-target' : ''}" data-plan="${usePlan}" data-role="${role}" data-item="${it.id}" style="width:${sz}px;height:${sz}px">
            ${focused ? '<i class="corner c-tl"></i><i class="corner c-tr"></i><i class="corner c-bl"></i><i class="corner c-br"></i>' : ''}
          </div>`;
      }
      const modeHint = plan === 'B'
        ? (focused ? '选中态：真 3D 可转' : '未选中：立绘像素图')
        : (plan === 'A' ? '全 3D 体素实物' : '3D 像素积木浮雕');
      return `
        <div class="boon-stele ${focused ? 'focused' : ''}" data-mock-pick="${it.id}">
          <div class="boon-top">
            <span>${it.schoolOrSub}</span>
            <span style="color:var(--gold);font-size:11px">${modeHint}</span>
          </div>
          ${slotHtml}
          <div class="boon-name">${it.name}</div>
          <div class="boon-eff">${it.effect}</div>
          <div class="boon-statbox">
            <span style="color:var(--sub)">${it.statLabel ?? '效果数值'}</span>
            <span style="color:var(--gold-hi);font-weight:700">${it.statVal ?? ''}</span>
          </div>
        </div>`;
    }).join('');

    mockScreenEl.innerHTML = `
      <div class="mock-console-top">
        <div><span style="color:#d49eff;margin-right:10px">◆ ${cur.catLabel} · 三选一石牌</span><span style="color:var(--sub);font-size:13px">点击任意石牌切换焦点，按住焦点槽位可 360° 拖拽旋转</span></div>
        <div style="color:var(--sub);font-size:13px">当前预览：方案 ${plan}</div>
      </div>
      <div class="mock-body">
        <div class="boon-row3">${stelesHtml}</div>
      </div>`;
  }

  mockScreenEl.querySelectorAll<HTMLElement>('[data-mock-pick]').forEach(el => {
    el.addEventListener('click', () => {
      const id = el.dataset.mockPick!;
      if (id !== state.selectedId) selectItem(id);
    });
  });

  bindDragTargets();
}

function selectItem(id: string) {
  state.selectedId = id;
  renderSidebar();
  updatePixelSlots();
  if (state.view === 'ingame') renderMockScreen();
}

function syncTopButtons() {
  btnViewCompare.classList.toggle('active', state.view === 'compare');
  btnViewIngame.classList.toggle('active', state.view === 'ingame');
  viewCompareEl.classList.toggle('off', state.view !== 'compare');
  viewIngameEl.classList.toggle('on', state.view === 'ingame');

  btnAutoSpin.classList.toggle('active', state.autoSpin);
  btnAutoSpin.textContent = `自动环绕：${state.autoSpin ? '开' : '关'}`;

  btnAngle0.classList.toggle('active', !state.autoSpin && state.presetActive === '0');
  btnAngle38.classList.toggle('active', !state.autoSpin && state.presetActive === '38');
  btnAngle75.classList.toggle('active', !state.autoSpin && state.presetActive === '75');

  btnZoom2x.classList.toggle('active', state.zoom2x);
  btnZoom2x.textContent = `2× 放大检视：${state.zoom2x ? '开' : '关'}`;
}

function updateAngleReadouts() {
  let degY = Math.round((state.yaw / DEG) % 360);
  if (degY > 180) degY -= 360;
  if (degY < -180) degY += 360;
  const degP = Math.round(state.pitch / DEG);
  const sY = degY >= 0 ? `+${degY}°` : `${degY}°`;
  const sP = degP >= 0 ? `+${degP}°` : `${degP}°`;
  const zoomStr = state.zoom2x ? ' · 2×高清近景' : '';
  const txt = `偏航 ${sY} · 俯仰 ${sP}${zoomStr}`;
  document.querySelectorAll<HTMLElement>('.angle-readout').forEach(el => {
    el.textContent = txt;
  });
}

// --- Pointer 360° Drag Rotation & Wheel Zoom ---
let dragging = false;
let lastX = 0;
let lastY = 0;

function bindDragTargets() {
  document.querySelectorAll<HTMLElement>('.drag-target').forEach(el => {
    if (el.dataset.dragBound === '1') return;
    el.dataset.dragBound = '1';

    el.addEventListener('pointerdown', (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      state.autoSpin = false;
      state.presetActive = '';
      syncTopButtons();
      try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      e.stopPropagation();
    });

    el.addEventListener('pointermove', (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      state.yaw += dx * 0.013;
      state.pitch = Math.max(-1.05, Math.min(1.05, state.pitch + dy * 0.011));
      updateAngleReadouts();
    });

    const endDrag = () => { dragging = false; };
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);

    el.addEventListener('wheel', (e: WheelEvent) => {
      e.preventDefault();
      const step = e.deltaY < 0 ? 1.12 : 0.89;
      state.customZoom = Math.max(0.85, Math.min(2.4, state.customZoom * step));
      state.zoom2x = state.customZoom >= 1.65;
      syncTopButtons();
      updateAngleReadouts();
    }, { passive: false });
  });
}

// --- Topbar Controls Wiring ---
btnViewCompare.addEventListener('click', () => {
  state.view = 'compare';
  syncTopButtons();
});

btnViewIngame.addEventListener('click', () => {
  state.view = 'ingame';
  syncTopButtons();
  renderMockScreen();
});

btnAutoSpin.addEventListener('click', () => {
  state.autoSpin = !state.autoSpin;
  if (state.autoSpin) state.presetActive = '';
  syncTopButtons();
});

function snapAngle(yawDeg: number, pitchDeg: number, preset: '0' | '38' | '75') {
  state.autoSpin = false;
  state.yaw = yawDeg * DEG;
  state.pitch = pitchDeg * DEG;
  state.presetActive = preset;
  syncTopButtons();
  updateAngleReadouts();
}

btnAngle0.addEventListener('click', () => snapAngle(0, 8, '0'));
btnAngle38.addEventListener('click', () => snapAngle(38, 16, '38'));
btnAngle75.addEventListener('click', () => snapAngle(75, 14, '75'));

btnZoom2x.addEventListener('click', () => {
  state.zoom2x = !state.zoom2x;
  state.customZoom = state.zoom2x ? 1.88 : 1.0;
  syncTopButtons();
  updateAngleReadouts();
});

viewIngameEl.querySelectorAll<HTMLButtonElement>('[data-scene]').forEach(btn => {
  btn.addEventListener('click', () => {
    state.mockScene = (btn.dataset.scene as MockScene) || 'altar';
    renderMockScreen();
  });
});

viewIngameEl.querySelectorAll<HTMLButtonElement>('[data-mock-plan]').forEach(btn => {
  btn.addEventListener('click', () => {
    state.mockPlan = (btn.dataset.mockPlan as PlanId) || 'A';
    renderMockScreen();
  });
});

// --- Main Multi-Viewport Scissor Render Loop ---
let prevTime = performance.now();

function renderFrame(now: number) {
  const dt = Math.min(0.05, (now - prevTime) / 1000);
  prevTime = now;
  const t = now / 1000;

  if (state.autoSpin && !dragging) {
    state.yaw += dt * 0.62;
    state.pitch = 0.24 + Math.sin(t * 0.85) * 0.08;
    updateAngleReadouts();
  }

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const dpr = Math.min(2.5, window.devicePixelRatio || 2);
  if (canvas.width !== Math.floor(vw * dpr) || canvas.height !== Math.floor(vh * dpr)) {
    renderer.setPixelRatio(dpr);
    renderer.setSize(vw, vh, false);
  }

  renderer.setScissorTest(false);
  renderer.clear(true, true, false);
  renderer.setScissorTest(true);

  const slots = document.querySelectorAll<HTMLElement>('.gl-slot');
  slots.forEach((slot, idx) => {
    // Skip hidden slots
    if (slot.offsetParent === null) return;
    const rect = slot.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4 || rect.bottom < 0 || rect.top > vh) return;

    const plan = (slot.dataset.plan as PlanId) || 'A';
    const role = slot.dataset.role || 'big';
    const itemId = slot.dataset.item || state.selectedId;

    const model = plan === 'C' ? getModelC(itemId) : getModelA(itemId);

    // Pose & camera distance by slot role
    let yaw = state.yaw;
    let pitch = state.pitch;
    let baseDist = 2.62;
    let bobY = 0;

    if (role === 'big') {
      baseDist = 2.58 / state.customZoom;
      bobY = Math.sin(t * 1.8) * 0.018;
    } else if (role === 's32' || role === 's48' || role === 's84') {
      // Small comparison strip: show readable slight-3D UI pose gently swaying, or mirror preset if user picked a fixed angle
      if (!state.autoSpin && state.presetActive !== '') {
        yaw = state.yaw * 0.65;
        pitch = state.pitch * 0.8;
      } else {
        const baseY = plan === 'C' ? -0.24 : -0.34;
        yaw = baseY + Math.sin(t * 1.15 + idx * 0.5) * 0.10;
        pitch = plan === 'C' ? 0.14 : 0.22;
      }
      baseDist = 2.32;
    } else if (role === 'tile') {
      const ph = idx * 0.7;
      yaw = (plan === 'C' ? -0.20 : -0.30) + Math.sin(t * 1.0 + ph) * 0.09;
      pitch = plan === 'C' ? 0.14 : 0.20;
      baseDist = 2.34;
    } else if (role === 'sideStele') {
      yaw = (idx === 0 ? 0.32 : -0.32) + Math.sin(t * 0.9 + idx) * 0.08;
      pitch = 0.18;
      baseDist = 2.48;
    }

    const hasHintBar = slot.classList.contains('showcase-box') || slot.classList.contains('mock-3d-bay');
    const padX = hasHintBar ? 3 : 1;
    const padTop = hasHintBar ? 3 : 1;
    const padBot = hasHintBar ? 26 : 1;

    const innerW = Math.max(4, rect.width - padX * 2);
    const innerH = Math.max(4, rect.height - padTop - padBot);
    const aspect = innerW / innerH;
    const fitDist = aspect < 1 ? baseDist / Math.max(0.55, aspect) : baseDist;

    camera.aspect = aspect;
    camera.position.set(0, 0, fitDist);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();

    model.visible = true;
    model.position.set(0, bobY, 0);
    model.rotation.set(pitch, yaw, 0);

    const sx = Math.max(0, Math.floor(rect.left + padX));
    const sy = Math.max(0, Math.floor(vh - (rect.bottom - padBot)));
    const sw = Math.max(1, Math.floor(innerW));
    const sh = Math.max(1, Math.floor(innerH));

    renderer.setViewport(sx, sy, sw, sh);
    renderer.setScissor(sx, sy, sw, sh);
    renderer.clearDepth();
    renderer.render(scene, camera);

    model.visible = false;
  });

  renderer.setScissorTest(false);
  requestAnimationFrame(renderFrame);
}

// --- Automation Hook for Headless Screenshot Verification ---
declare global {
  interface Window {
    __lab?: {
      setItem: (id: string) => void;
      setAngle: (yawDeg: number, pitchDeg: number) => void;
      setZoom2x: (on: boolean) => void;
      setView: (view: ViewMode, scene?: MockScene, plan?: PlanId) => void;
    };
  }
}

window.__lab = {
  setItem(id: string) {
    selectItem(id);
  },
  setAngle(yawDeg: number, pitchDeg: number) {
    state.autoSpin = false;
    state.yaw = yawDeg * DEG;
    state.pitch = pitchDeg * DEG;
    state.presetActive = yawDeg === 0 ? '0' : yawDeg === 38 ? '38' : yawDeg === 75 ? '75' : '';
    syncTopButtons();
    updateAngleReadouts();
  },
  setZoom2x(on: boolean) {
    state.zoom2x = on;
    state.customZoom = on ? 1.88 : 1.0;
    syncTopButtons();
    updateAngleReadouts();
  },
  setView(view: ViewMode, mockScene?: MockScene, plan?: PlanId) {
    state.view = view;
    if (mockScene) state.mockScene = mockScene;
    if (plan) state.mockPlan = plan;
    syncTopButtons();
    if (view === 'ingame') renderMockScreen();
  },
};

// --- Boot ---
renderSidebar();
updatePixelSlots();
syncTopButtons();
bindDragTargets();
updateAngleReadouts();
requestAnimationFrame(renderFrame);
