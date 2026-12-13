// 铁器界面第二版（act-09 用户：「UI风格我比较喜欢铁那一套，但是我感觉做得还不够好，有点单调，然后按钮上不要摆文字。血条也很抽象。」）
//   技能钮：一面有层次的小铁盾——黑铁底盘、外圈八片凸起的甲片（甲片间铜钉）、中间一块铁心；图形是单独的立体小模型浮在上面（不放字）：
//           斩 = 竖着的环首刀，冲 = 一只脚印带风线，跳 = 两层向上的折角，技（残影）= 三个错开的人影。
//           冷却：甲片像钟面一样一片片重新亮回来（从正上方顺时针）；蓄力：甲片从下往上烧红；转好 / 反击待发：甲片泛炉火橙光。
//           斩钮下面垂一条红布穗，跟着晃。
//   摇杆：铁环底座一圈甲片、四颗铜钉；摇杆头是一个环首刀的铜环。
//   血条：左边一个八角铁框，里面是主角头像（斗笠、白蒙眼）；右边一条铁槽，红色的血、白色拖尾、每一成一道刻痕；
//         槽下三颗铜锭 = 杀意，满一格烧亮一颗。
// 全是 UI 层里的 3D 实物，贴图逐像素画（横平竖直，不撒随机点）。
import { batchUi } from '../engine/rigidBatch';
import * as THREE from 'three';
import { digitsCanvas, pixDigitsCanvas, HUD_FONT } from '../ui3d/pixfont';
import type { Model3D } from '../ui3d/models3d';
import { btnIcon3D } from './icons3d';
import { isLinkIcon, skillIcon3D } from './skillIcons';
import { LINK_COLORS, STANCE_COLORS, type LinkIcon } from './skillInfo';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { UiLayer } from '../ui3d/layer';
import { UiSparks } from '../ui3d/vox';
import { cue } from '../../audio/cues';
import type { BtnKey, SkinId } from './skin';
import { makeCanvas } from '../../platform/index';
import { freeCanvasTex } from './uiScale';

const IRON = 0x4a4f5a, IRON_D = 0x1e2026, IRON_L = 0x6c7380, BRONZE = 0xb07a3a, EMBER = 0xff7a2a;
interface Ui3DTheme {
  body: number;
  bodyD: number;
  bodyL: number;
  rim: number;
  sock: number;
  plate: number;
  plateLip: number;
  plateDark: number;
  rivet: number;
  ember: number;
  tasselTop: number;
  tasselA: number;
  tasselB: number;
  hpTrack: number;
  hpFill: number;
  hpTop: number;
  medBg: string;
  purseInner: number;
  ingotOff: number;
  ingotOn: number;
  knobRing: number;
  knobCap: number;
  square: boolean;
}
const UI_THEME: Record<SkinId, Ui3DTheme> = {
  iron: {
    body: IRON, bodyD: IRON_D, bodyL: IRON_L, rim: 0x30333b, sock: 0x24272e,
    plate: IRON, plateLip: IRON_L, plateDark: 0x24262c, rivet: BRONZE, ember: EMBER,
    tasselTop: BRONZE, tasselA: 0xb8302a, tasselB: 0xa02820,
    hpTrack: 0x2a0e0c, hpFill: 0xc8302a, hpTop: 0xe8644a, medBg: '#5a1a16',
    purseInner: 0x1a1412, ingotOff: 0x2a2c32, ingotOn: 0xd09a50,
    knobRing: BRONZE, knobCap: 0xd09a50, square: false,
  },
  lacquer: {
    body: 0x261214, bodyD: 0x14090b, bodyL: 0xd8a238, rim: 0x6e1814, sock: 0x441010,
    plate: 0x341618, plateLip: 0xe8ba52, plateDark: 0x180b0d, rivet: 0xd8a238, ember: 0xffb848,
    tasselTop: 0xe2b046, tasselA: 0xd8a238, tasselB: 0xb62820,
    hpTrack: 0x1e090a, hpFill: 0xcc2c24, hpTop: 0xf47a58, medBg: '#3e0e10',
    purseInner: 0x180b0d, ingotOff: 0x2a1416, ingotOn: 0xf2c860,
    knobRing: 0xd8a238, knobCap: 0xb82820, square: false,
  },
  bamboo: {
    body: 0xa88a4e, bodyD: 0x4c341a, bodyL: 0xdcc482, rim: 0x765a30, sock: 0x3c1412,
    plate: 0xb89c5e, plateLip: 0xe6cf8e, plateDark: 0x5c4424, rivet: 0xb82c24, ember: 0xffa042,
    tasselTop: 0x5cc494, tasselA: 0xb82c24, tasselB: 0x8c1e18,
    hpTrack: 0x2c1610, hpFill: 0xc22e24, hpTop: 0xee6b4e, medBg: '#521814',
    purseInner: 0x281c10, ingotOff: 0x4a361e, ingotOn: 0xe8c468,
    knobRing: 0x6e4824, knobCap: 0xb82c24, square: true,
  },
};
const lam = (c: number, t?: THREE.Texture) => new THREE.MeshLambertMaterial({ color: c, map: t ?? null, emissive: t ? 0xffffff : 0x000000, emissiveMap: t ?? null, emissiveIntensity: t ? 0.5 : 0 });
const octCyl = (r: number, d: number) => new THREE.CylinderGeometry(r, r, d, 8, 1, false, (5 * Math.PI) / 8).rotateX(Math.PI / 2);
function disposeTree(o: THREE.Object3D) {
  o.traverse(x => { const m = x as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose(); const mats = Array.isArray(m.material) ? m.material : [m.material]; for (const mt of mats) { const mm = mt as THREE.MeshLambertMaterial; freeCanvasTex(mm.map); mm.map = null; mm.emissiveMap = null; mm.dispose(); } });
  o.parent?.remove(o);
}
/** a square art-pixel canvas (just bigger than the picture) from rows of chars: '#' outline, 'o' bronze, 'h' highlight, 'd' dark bronze, 'r' red, 'w' white, 's' skin, 'y' straw, 'Y' straw light */
function pixTex(rows: string[], bg: string, S = 6) {
  // the canvas just a little larger than the picture, so it fills the face
  const N = Math.max(16, Math.max(rows.length, ...rows.map(r => r.length)) + 3), c = makeCanvas(N * S, N * S) as HTMLCanvasElement; const g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
  const COL: Record<string, string> = { '#': '#121318', o: '#c08a44', h: '#f0c070', d: '#7a5428', r: '#b8302a', R: '#7a1814', w: '#eee8da', s: '#d9a883', y: '#c9a457', Y: '#e2c078', k: '#1e1c22', b: '#3c4654', c: '#d8e4f2', C: '#f4f8ff', g: '#e6b858', m: '#9e2420', t: '#6f5844', T: '#92765c', a: '#6b6460', A: '#8a827d' };
  g.fillStyle = bg; g.fillRect(0, 0, N * S, N * S);
  // a soft bevel: the upper-left lighter, the lower-right darker (two flat bands, no gradient speckle)
  g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(0, 0, N * S, Math.round(N * 0.3) * S); g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, Math.round(N * 0.75) * S, N * S, N * S);
  const oy = Math.floor((N - rows.length) / 2), ox = Math.floor((N - rows[0].length) / 2);
  rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) { const col = COL[r[x]]; if (col) { g.fillStyle = col; g.fillRect((ox + x) * S, (oy + y) * S, S, S); } } });
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** outline a mask: 'o' cells keep their letter, empty cells next to a filled one become '#' */
function ol(rows: string[]): string[] {
  const H = rows.length + 2, W = rows[0].length + 2, at = (x: number, y: number) => { const c = rows[y - 1]?.[x - 1]; return c !== undefined && c !== '.' ? c : ''; };
  const out: string[] = [];
  for (let y = 0; y < H; y++) { let r = ''; for (let x = 0; x < W; x++) { const c = at(x, y); r += c || ([[-1, 0], [1, 0], [0, -1], [0, 1]].some(([dx, dy]) => at(x + dx, y + dy)) ? '#' : '.'); } out.push(r); }
  return out;
}
/** A link shares its icon and colour with the skill pages. */
export type HintKey = LinkIcon | 'talk';
type FaceKey = HintKey | keyof typeof STANCE_COLORS;
const LINK_FLIP_S = 0.18, LINK_GLOW_S = 0.35;

const ICONS: Record<BtnKey, string[]> = {
  // act-29 (用户：「ICON的品质」): about twice the old resolution, each material in two or three tones with a lit edge
  // a ring-pommel sabre standing up: the bronze ring, red-wrapped grip, a bronze guard, the blade (white edge, steel, dark spine)
  attack: ol([
    '..ooooo..', '.ohhhhdo.', '.oh...do.', '.oh...do.', '.od...do.', '.oddddddo', '..ooooo..', '....d....', '...rRr...', '...RrR...', '...rRr...', '...RrR...',
    '...rRr...', '...RrR...', '.dooooodd', '..hoood..', '...wsk...', '...wsk...', '...wsk...', '...wsk...', '...wsk...', '...wsk...', '...wsk...', '...wsk...',
    '...wsk...', '...wsk...', '...wsk...', '...ws....', '...w.....']),
  // a boot stepping right with three wind lines behind it
  dash: ol([
    '............oooo...', '...........ohhhoo..', '...........ohoood..', 'hhhhhh.....ohoood..', '...........ooooo...', '.hhhhhhhh..oooood...', '...........ooooooo..',
    'hhhhh.....oooooooooo', '..........dddddddddd', '...................']),
  // two up-chevrons over a ground bar, lit on their upper edges
  jump: ol([
    '......oo......', '....oohhoo....', '..oohh..ddoo..', 'oohh......ddoo', '..............', '......oo......', '....oohhoo....', '..oohh..ddoo..', 'oohh......ddoo',
    '..............', '..............', 'dddddddddddddd']),
  // a 柳叶镖 point up: the leaf blade (white edge, steel, dark spine), the neck, the bronze ring, a red tassel hanging below
  special: ol([
    '....w....', '...wsk...', '...wsk...', '..wwskk..', '..wwskk..', '..wwskk..', '..wwskk..', '...wsk...', '...wsk...', '....k....', '...ooo...', '..oh.do..',
    '..oh.do..', '...ooo...', '...rRr...', '..rRrRr..', '..rRrRr..', '.rRr.rRr.', '.r.r.r.r.']),
  ult: [],   // (11-18: 不见刀's button carries its voxel picture — skillIcons 'ult' — not a pixel badge)
};
/** act-29: the 'talk' picture for the cut button at the hideout: a bronze speech bubble with three dots */
const TALK_ICON = ol(['.ooooooooooo.', 'ohhhhhhhhhhho', 'oh.........do', 'oh.r..r..r.do', 'oh.........do', 'odddddddddddo', '.oooo.oooooo.', '...ood.......', '...od........', '...o.........'].map(r => r.padEnd(13, '.')));
// make every row the same width (the mask helper needs a rectangle)
for (const k of Object.keys(ICONS) as BtnKey[]) { const w = Math.max(...ICONS[k].map(r => r.length)); ICONS[k] = ICONS[k].map(r => r.padEnd(w, '.')); }

/** boxes merged into one geometry with a colour per box (one draw call); each box's vertex range is returned so its colour can
 *  be changed later (the plates relight / glow) */
interface BoxSpec { w: number; h: number; d: number; x: number; y: number; z: number; rz?: number; c: number }
function mergeBoxes(list: BoxSpec[]) {
  const gs: THREE.BufferGeometry[] = [], ranges: Array<[number, number]> = []; let at = 0;
  const col = new THREE.Color();
  for (const b of list) {
    const g = new THREE.BoxGeometry(b.w, b.h, b.d); if (b.rz) g.rotateZ(b.rz); g.translate(b.x, b.y, b.z);
    const n = g.attributes.position.count, cs = new Float32Array(n * 3); col.setHex(b.c);
    for (let i = 0; i < n; i++) { cs[i * 3] = col.r; cs[i * 3 + 1] = col.g; cs[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(cs, 3)); gs.push(g); ranges.push([at, n]); at += n;
  }
  const geo = mergeGeometries(gs)!; for (const g of gs) g.dispose();
  return { geo, ranges };
}
function paintRange(geo: THREE.BufferGeometry, r: [number, number], c: THREE.Color) {
  const a = geo.attributes.color as THREE.BufferAttribute;
  for (let i = r[0]; i < r[0] + r[1]; i++) a.setXYZ(i, c.r, c.g, c.b);
  a.needsUpdate = true;
}
const vcMat = () => new THREE.MeshLambertMaterial({ vertexColors: true });
/** the ring of eight raised plates (each with a lit upper lip) and eight rivets/studs between them, as two meshes */
function plateRing(r: number, z: number, plateW: number, th: Ui3DTheme = UI_THEME.iron) {
  const plates: BoxSpec[] = [], rivets: BoxSpec[] = [];
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 2 - (i / 8) * Math.PI * 2, rz = a - Math.PI / 2, cx = Math.cos(a) * r, cy = Math.sin(a) * r;
    plates.push({ w: plateW, h: 0.13, d: 0.07, x: 0, y: 0, z: 0, rz, c: th.plate });
    plates[plates.length - 1].x = cx; plates[plates.length - 1].y = cy; plates[plates.length - 1].z = z;
    // the lip: on the plate's outer edge (local +y, turned by rz)
    plates.push({ w: plateW, h: 0.03, d: 0.075, x: cx + Math.cos(a) * 0.05, y: cy + Math.sin(a) * 0.05, z: z + 0.002, rz, c: th.plateLip });
    const ab = Math.PI / 2 - ((i + 0.5) / 8) * Math.PI * 2;
    rivets.push({ w: 0.06, h: 0.06, d: 0.06, x: Math.cos(ab) * r, y: Math.sin(ab) * r, z: z + 0.01, c: th.rivet });
  }
  const P = mergeBoxes(plates), R = mergeBoxes(rivets);
  return { plates: new THREE.Mesh(P.geo, vcMat()), ranges: P.ranges, rivets: new THREE.Mesh(R.geo, vcMat()) };
}
/** a pixel picture extruded into a small relief model (outline cells one step lower than the body), one mesh, centred, its
 *  longest side = 1; glow through the material's emissive */
const ICON_COL: Record<string, number> = { '#': 0x121318, o: 0xc08a44, h: 0xf0c070, d: 0x7a5428, r: 0xb8302a, R: 0x7a1814, w: 0xeef2f6, s: 0xa8b2be, k: 0x56606c };
/** act-29: a hint picture as a small relief token in the move's colour, outlined dark (the old badge was a flat square sticker) */
function hintVox(rows: string[], col: number) {
  const r2 = ol(rows.map(r => r.replace(/#/g, 'h'))), H = r2.length, W = Math.max(...r2.map(r => r.length)), s = 1 / Math.max(W, H), boxes: BoxSpec[] = [];
  const lite = new THREE.Color(col).lerp(new THREE.Color(0xffffff), 0.35).getHex();
  r2.forEach((row, y) => { for (let x = 0; x < W; x++) { const ch = row[x]; if (!ch || ch === '.') continue; const d = ch === '#' ? 2 : 3; boxes.push({ w: s, h: s, d: d * s, x: (x - W / 2 + 0.5) * s, y: (H / 2 - y - 0.5) * s, z: (d * s) / 2, c: ch === '#' ? 0x15161c : (y < H / 2 ? lite : col) }); } });
  return new THREE.Mesh(mergeBoxes(boxes).geo, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: col, emissiveIntensity: 0.35 }));
}
function voxIcon(rows: string[]) {
  const H = rows.length, W = rows[0].length, s = 1 / Math.max(W, H), boxes: BoxSpec[] = [];
  rows.forEach((row, y) => { for (let x = 0; x < W; x++) { const ch = row[x], c = ICON_COL[ch]; if (c == null) continue; const d = ch === '#' ? 2 : 3; boxes.push({ w: s, h: s, d: d * s, x: (x - W / 2 + 0.5) * s, y: (H / 2 - y - 0.5) * s, z: (d * s) / 2, c }); } });
  const { geo } = mergeBoxes(boxes);
  return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xff9a40, emissiveIntensity: 0 }));
}

// ---------------------------------------------------------------- the skill button
// act-10 用户：「技能上的图标和底板模型要独立开来，我想做哪种效果你看骰子怎么搞的」→ 照骰子版技能钮：图形是单独的立体小模型（像素挤出的
// 浮雕），自己一个顶层物件浮在钮面上方，钮面上落着它的影子；平时轻轻上下浮、左右摆；转好时跳起转一圈；冷却时沉下去变暗；
// 待发（反击 / 蓄满 / 见切时机）时抬高发光；按下时压回钮面。
export class IronBtn {
  root = new THREE.Group(); iconG = new THREE.Group(); x = 0; y = 0; size = 80; down = false; pid: number | null = null; cd = 0; charge = 0; hot = false;
  /** a flash of white (the 见切 moment while holding the stance) */
  now = false;
  /** a move link open on this button right now (null = none) */
  hint: HintKey | null = null; /** which side the badge pops up on (−1 upper left, +1 upper right: the big cut button has the jump button at its upper left) */ badgeSide: -1 | 1 = -1; private badge: THREE.Mesh | null = null; private badgeKey: HintKey | null = null; private badgeK = 0; private badgePop = 1;
  /** charges left / the most (the dart button: three bronze lamps on an arc over the shield); max 0 = none */
  pips = 0; pipMax = 0; private pipMeshes: THREE.Mesh[] = [];
  /** 11-17 气 (the cut button: three lamps on its upper-right shoulder, toward the screen's edge — above it sits the dart button and its
   *  label). Each lamp is a dark socket with a lit core that grows with its share (a lamp half-filled reads half-lit). pipArc: the
   *  middle lamp's angle from straight up (clockwise) and the step between lamps; pipCol / pipGlow: the lit core; pipHold: one bar is
   *  staked (the stance) — the lamp it will take blinks */
  pipArc: [number, number] = [0, 0.32]; pipCol = 0xf0c070; pipGlow = 0x6a4010; pipSize = 0.1; pipR = 0.64; pipHold = false;
  private pipCores: THREE.Mesh[] = []; private pipArcKey = ''; private pipPrev = -1; private pipPopI = -1; private pipPopT = 0; private pipOutI = -1; private pipOutT = 0; private pipGainT = 0; private pipDenyT = 0;
  /** refused (11-17: a hold for the stance with less than a bar of 气, or pressing empty darts): the shake and dull red of a press that cannot act, and the empty sockets flash bright crimson */
  deny() { this.denyT = 0.36; this.pipDenyT = 0.58; }
  private ring: ReturnType<typeof plateRing>; private icon: Model3D | null = null; private linkT = 0; private shadow: THREE.Mesh; private tassel: THREE.Mesh | null = null;
  private pressK = 0; private flashT = 0; private wasReady = true; private tt = 0; private wasFull = false; private lift = 6; private popT = 1;
  /** act-29 (用户：「UI组件的各种状态、动效的切换、特效的提示」): a spring on the button's size (press sinks, release overshoots), a
   *  shake + dull red when pressed while it cannot act, a run of light round the plates when it comes ready, a kick from the game
   *  (a cut lands, a perfect dodge) in a colour, and the dart button leaning toward where it is being aimed */
  private sc = 1; private scV = 0; private wasDown = false; private denyT = 0; private sweepT = 1; private kickT = 0; private kickCol = new THREE.Color(0xffffff);
  aim: { x: number; y: number } | null = null; private tiltX = 0; private tiltY = 0;
  /** the hideout: the cut button is the 'talk' button while someone is near (its picture swaps to a speech bubble) */
  talk = false;
  /** act-35 (用户：「按钮的切换直接替换按钮里面的，不要在外面额外闪个图标出来」): the picture inside the button swaps — to the speech
   *  bubble at the hideout, to the open link's move in a fight — and swaps back; one model per key, made once */
  qteOn = false;
  /** Setpiece QTE chain spotlight: optional beat accent color (hex) and keep native icon without flipping to an alt face. */
  qteAccent: number | null = null;
  qteKeepIcon = false;
  private qteAccentCol = new THREE.Color();
  private alts = new Map<FaceKey, Model3D>(); private altKey: FaceKey | null = null; private altK = 0;
  kick(k: number, col = 0xfff2d0) { this.scV += 1.6 * k; this.kickT = 0.18 + 0.1 * k; this.kickCol.setHex(col); }
  private col = new THREE.Color(); private ember = new THREE.Color(EMBER); private dark = new THREE.Color(0x24262c); private base = new THREE.Color(IRON);
  constructor(private L: UiLayer, public name: BtnKey, private sparks: UiSparks, skin: SkinId = 'iron') {
    const th = UI_THEME[skin];
    this.ember.setHex(th.ember); this.dark.setHex(th.plateDark); this.base.setHex(th.plate);
    if (th.square) {
      // 竹简木牌: handcrafted 3D vertical bamboo slats bound by twin dark hemp cords + carved cinnabar seal socket
      const slats: BoxSpec[] = [{ w: 0.98, h: 0.98, d: 0.10, x: 0, y: 0, z: -0.01, c: th.bodyD }];
      for (let i = 0; i < 5; i++) {
        slats.push({ w: 0.175, h: 0.94, d: 0.125, x: -0.37 + i * 0.185, y: 0, z: 0.005, c: i % 2 === 0 ? 0xc8ac6c : 0xb29252 });
        slats.push({ w: 0.175, h: 0.04, d: 0.13, x: -0.37 + i * 0.185, y: 0.45, z: 0.008, c: th.bodyL });
      }
      // twin dark hemp binding cords across top and bottom
      slats.push({ w: 1.0, h: 0.065, d: 0.145, x: 0, y: 0.34, z: 0.012, c: 0x3e2412 });
      slats.push({ w: 1.0, h: 0.065, d: 0.145, x: 0, y: -0.34, z: 0.012, c: 0x3e2412 });
      // central recessed cinnabar seal socket
      slats.push({ w: 0.56, h: 0.56, d: 0.03, x: 0, y: 0, z: 0.072, c: 0x8e1e18 });
      slats.push({ w: 0.50, h: 0.50, d: 0.035, x: 0, y: 0, z: 0.076, c: th.sock });
      this.root.add(new THREE.Mesh(mergeBoxes(slats).geo, vcMat()));
    } else {
      const back = new THREE.Mesh(octCyl(0.5, 0.12), lam(th.bodyD)); this.root.add(back);
      const rim = new THREE.Mesh(octCyl(0.47, 0.14), lam(th.rim)); rim.position.z = 0.01; this.root.add(rim);
      if (skin === 'lacquer') {
        // 汉代漆器: inlaid gold outer bezel ring framing the deep cinnabar centre
        const goldRing = new THREE.Mesh(octCyl(0.49, 0.04), lam(th.bodyL)); goldRing.position.z = 0.045; this.root.add(goldRing);
      }
      const sock = new THREE.Mesh(new THREE.CircleGeometry(0.3, 8, Math.PI / 8), lam(th.sock)); sock.position.z = 0.085; this.root.add(sock);
    }
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.2, 8, Math.PI / 8), new THREE.MeshBasicMaterial({ color: 0x07080a, transparent: true, opacity: 0.5, depthWrite: false }));
    this.shadow.position.z = 0.098; this.root.add(this.shadow);
    this.ring = plateRing(0.39, 0.095, 0.27, th); this.root.add(this.ring.plates, this.ring.rivets);
    if (name === 'attack') { this.pipArc = [1.25, 0.38]; this.pipCol = 0xd6f4ec; this.pipGlow = 0x48a892; this.pipSize = 0.115; this.pipR = 0.6; }
    if (name === 'attack') {
      const t = mergeBoxes([{ w: 0.08, h: 0.08, d: 0.08, x: 0, y: 0, z: 0, c: th.tasselTop }, { w: 0.045, h: 0.3, d: 0.03, x: -0.03, y: -0.18, z: 0, c: th.tasselA }, { w: 0.045, h: 0.3, d: 0.03, x: 0.03, y: -0.18, z: 0, c: th.tasselB }]);
      this.tassel = new THREE.Mesh(t.geo, vcMat()); this.tassel.position.set(0, -0.5, 0.04); this.root.add(this.tassel);
    }
    // Defer 3D voxel icon meshing until the HUD actually becomes visible (avoids ~200-800ms cold-boot block on Title Screen!)
    this.root.visible = false; this.iconG.visible = false;
    L.scene.add(this.root); L.scene.add(this.iconG); batchUi(this.root);
  }
  private ensureIcon(): Model3D {
    if (!this.icon) {
      this.icon = this.name === 'ult' ? skillIcon3D('ult') : btnIcon3D(this.name);
      this.iconG.add(this.icon);
      batchUi(this.iconG);
    }
    return this.icon;
  }
  hit(x: number, y: number) { const r = this.size * 0.70; return Math.abs(x - this.x) < r && Math.abs(y - this.y) < r; }
  update(dt: number) {
    const L = this.L; this.tt += dt;
    // the charge lamps: built once the button is told how many there are; lit bronze = a dart in hand, dark = spent
    if (this.pipMax > 0 && this.pipMeshes.length !== this.pipMax) {
      for (const m of [...this.pipMeshes, ...this.pipCores]) { m.parent?.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
      this.pipMeshes = []; this.pipCores = [];
      const z = this.pipSize;
      for (let i = 0; i < this.pipMax; i++) {
        const d = this.pipArc[0] + (i - (this.pipMax - 1) / 2) * this.pipArc[1], m = new THREE.Mesh(new THREE.BoxGeometry(z, z, 0.06), new THREE.MeshLambertMaterial({ color: 0x1c1d22 }));
        m.position.set(Math.sin(d) * this.pipR, Math.cos(d) * this.pipR, 0.05); m.rotation.z = -d; this.root.add(m); this.pipMeshes.push(m);
        // the core: grows up from the socket's floor with the lamp's share
        const c = new THREE.Mesh(new THREE.BoxGeometry(z * 0.78, z * 0.78, 0.07).translate(0, z * 0.39, 0), new THREE.MeshLambertMaterial({ color: this.pipCol })); c.position.set(0, -z * 0.39, 0.012); m.add(c); this.pipCores.push(c);
      }
      this.pipArcKey = '';
    }
    if (this.pipMax > 0) {
      const arcKey = `${this.pipArc[0].toFixed(3)}|${this.pipArc[1].toFixed(3)}|${this.pipR.toFixed(3)}`;
      if (arcKey !== this.pipArcKey) {
        this.pipArcKey = arcKey;
        for (let i = 0; i < this.pipMeshes.length; i++) {
          const d = this.pipArc[0] + (i - (this.pipMax - 1) / 2) * this.pipArc[1];
          this.pipMeshes[i].position.set(Math.sin(d) * this.pipR, Math.cos(d) * this.pipR, 0.05);
          this.pipMeshes[i].rotation.z = -d;
        }
      }
      const v = Math.max(0, Math.min(this.pipMax, this.pips)), prev = this.pipPrev < 0 ? v : this.pipPrev, full = Math.floor(v + 1e-6), pfull = Math.floor(prev + 1e-6);
      if (full > pfull) { this.pipPopI = full - 1; this.pipPopT = 0.32; }            // a lamp comes full: it swells, a touch of white
      else if (v < prev - 0.5) { this.pipOutI = pfull - 1; this.pipOutT = 0.35; }    // a bar spent: that lamp flares and goes out
      if (v > prev + 1e-4) this.pipGainT = 0.22;                                       // any gain: the filling lamp brightens a moment
      this.pipPrev = v; this.pipPopT = Math.max(0, this.pipPopT - dt); this.pipOutT = Math.max(0, this.pipOutT - dt); this.pipGainT = Math.max(0, this.pipGainT - dt); this.pipDenyT = Math.max(0, this.pipDenyT - dt);
      const holdI = this.pipHold ? full - 1 : -1, lit = new THREE.Color(this.pipCol), glow = new THREE.Color(this.pipGlow);
      const lowWarn = (this.name === 'attack' && v < 1 - 1e-4) || (this.name === 'special' && v <= 1e-4);
      const denyPulse = this.pipDenyT > 0 ? 0.5 + 0.5 * Math.sin(this.pipDenyT * 38) : 0;
      this.pipMeshes.forEach((m, i) => {
        const f = Math.max(0, Math.min(1, v - i)), c = this.pipCores[i], mt = c.material as THREE.MeshLambertMaterial, sm = m.material as THREE.MeshLambertMaterial;
        c.visible = f > 0.02 || i === this.pipOutI && this.pipOutT > 0; c.scale.set(1, Math.max(0.05, i === this.pipOutI && this.pipOutT > 0 ? 1 : f), 1);
        const filling = f > 0 && f < 1;
        mt.color.copy(lit).multiplyScalar(f >= 1 ? 1 : 0.62); mt.emissive.copy(glow).multiplyScalar(f >= 1 ? 1 : 0.35 + (filling && this.pipGainT > 0 ? this.pipGainT * 2.5 : 0));
        if (i === holdI) { const b = 0.5 + 0.5 * Math.sin(this.tt * 22); mt.emissive.copy(glow).multiplyScalar(0.4 + 1.6 * b); mt.color.copy(lit).lerp(WHITE, 0.35 * b); }
        if (i === this.pipOutI && this.pipOutT > 0) { const k = this.pipOutT / 0.35; mt.color.copy(lit).lerp(WHITE, 0.6 * k); mt.emissive.copy(glow).multiplyScalar(2 * k); c.scale.y = Math.max(0.05, k); }
        const emptySlot = f < 0.05;
        sm.color.setHex(emptySlot && lowWarn ? 0x421614 : 0x1c1d22);
        sm.emissive.setHex(emptySlot && (this.pipDenyT > 0 || lowWarn) ? 0xc82c22 : 0x000000);
        sm.emissiveIntensity = emptySlot
          ? (this.pipDenyT > 0 ? 0.65 + 0.55 * denyPulse : lowWarn ? 0.24 + 0.10 * Math.sin(this.tt * 5) : 0)
          : 0;
        if (this.pipDenyT > 0) sm.color.lerp(DENY, Math.min(1, this.pipDenyT * 3.2) * 0.92);
        const pop = i === this.pipPopI && this.pipPopT > 0 ? Math.sin((1 - this.pipPopT / 0.32) * Math.PI) * 0.35 : 0;
        if (pop > 0) mt.color.lerp(WHITE, pop);
        m.scale.setScalar((f >= 1 ? 1 : emptySlot && this.pipDenyT > 0 ? 0.98 + 0.10 * denyPulse : 0.86) + pop);
      });
    }
    this.pressK += ((this.down ? 1 : 0) - this.pressK) * Math.min(1, dt * 30);
    const ready = this.cd <= 0, frac = Math.max(0, Math.min(1, this.cd)), ch = Math.max(0, Math.min(1, this.charge)), full = ch >= 1;
    if (this.down && !this.wasDown && !ready) this.denyT = 0.32;   // pressed while it cannot act
    if (!this.down && this.wasDown) this.scV += 0.8;               // let go: the rebound
    this.wasDown = this.down;
    // the spring: pressed sinks to 0.9, otherwise back to 1 with an overshoot
    { const t = this.down ? 0.9 : 1, d = Math.min(dt, 1 / 30); this.scV += (420 * (t - this.sc) - 18 * this.scV) * d; this.sc += this.scV * d;
      // act-34 (用户：「按钮穿模了」): every hit and every link opening added to the spring with no ceiling, so a run of hits swelled the
      // attack button into the dart button above it — the scale now stays within 0.88..1.08 and the kicks are half what they were
      if (this.sc > 1.08) { this.sc = 1.08; this.scV = Math.min(0, this.scV); } else if (this.sc < 0.88) { this.sc = 0.88; this.scV = Math.max(0, this.scV); } }
    this.denyT = Math.max(0, this.denyT - dt); this.kickT = Math.max(0, this.kickT - dt); this.sweepT = Math.min(1, this.sweepT + dt / 0.32);
    const deny = this.denyT > 0 ? Math.sin(this.denyT * 70) * (this.denyT / 0.32) : 0;
    L.at(this.x + deny * 5, this.y, -this.pressK * 4, this.root.position); this.root.scale.setScalar(L.px(this.size) * this.sc);
    // aimed (the dart button dragged): the face leans toward the aim
    { const ax = this.aim?.x ?? 0, ay = this.aim?.y ?? 0, kk = Math.min(1, dt * 14); this.tiltX += (-ay * 0.32 - this.tiltX) * kk; this.tiltY += (ax * 0.32 - this.tiltY) * kk; this.root.rotation.set(this.tiltX, this.tiltY, deny * 0.08); }
    // (act-35, 用户：「派生ui闪光太严重了，眼睛都要闪瞎了」: no spark bursts on the buttons any more — the dash comes ready every half
    //  second when it is spammed, and every one of them flashed)
    this.wasFull = full;
    if (ready && !this.wasReady) { this.flashT = 0.3; this.popT = 0; this.sweepT = 0; this.scV += 0.6; }   // no 'ready' tick (buttons are silent)
    this.wasReady = ready; this.flashT = Math.max(0, this.flashT - dt); this.popT = Math.min(1, this.popT + dt / 0.5);
    const altKey: FaceKey | null = this.qteKeepIcon ? null : this.talk ? 'talk' : this.qteOn ? 'ult' : this.now ? 'parry' : ch > 0 ? 'stance' : this.hint;
    const link = altKey != null && altKey !== 'talk' && isLinkIcon(altKey);
    const dblGlow = altKey === 'dbl';
    const hasQteAccent = this.qteAccent != null;
    if (hasQteAccent) this.qteAccentCol.setHex(this.qteAccent!);
    const hc = altKey && (!link || dblGlow) && !this.now ? FACE_COLS[altKey] : null;
    const pulse = 0.5 + 0.5 * Math.sin(this.tt * 12), geo = this.ring.plates.geometry;
    for (let i = 0; i < 8; i++) {
      // cool-down: the plates come back one by one like a clock face from the top; charge: they heat up from the bottom
      const prog = 1 - frac;
      const lit = ready || i / 8 < prog;
      const fromBottom = (4 - Math.abs(i - 4)) / 4, heat = ch > 0 ? Math.max(0, Math.min(1, (ch - (1 - fromBottom) * 0.85) * 3)) : 0;
      if (hasQteAccent && !this.now) {
        if (ch > 0) {
          // Hold-charge (Beat 4 藏锋): plates fill bottom-to-top with molten gold over a warm tinted base
          this.col.copy(this.base).lerp(this.qteAccentCol, 0.28 + 0.12 * pulse);
          if (heat > 0) this.col.lerp(RELOAD_GOLD, heat * 0.88);
        } else {
          // Tap prompt: switch plates brightly to this beat's accent color
          this.col.copy(this.base).lerp(this.qteAccentCol, 0.72 + 0.22 * pulse);
        }
      } else {
        const glow = this.now ? 0.95 : hc ? (altKey === 'talk' ? 0.42 : dblGlow ? 0.44 : altKey === 'stance' ? heat : 1.12) : this.flashT > 0 ? Math.min(0.5, this.flashT * 1.6) : (this.hot && !link) || full ? 0.45 + 0.4 * pulse : heat;
        this.col.copy(lit ? this.base : this.dark).lerp(this.now ? WHITE : hc ?? this.ember, lit ? glow * 0.8 : 0);
      }
      // act-214: crisp silver-gold clockwise reload sweep on the Dart button (and clear leading ember edge on dash)
      if (!ready && this.name === 'special') {
        const leading = !lit && i / 8 < prog + 1 / 8;
        if (lit) this.col.lerp(RELOAD_GOLD, 0.42);
        else if (leading) this.col.lerp(WHITE, 0.52 + 0.18 * pulse);
      } else if (!lit && i / 8 < prog + 1 / 8) {
        this.col.lerp(this.ember, 0.22 + 0.12 * pulse);
      }
      // came ready: a run of light round the plates from the top, clockwise
      if (this.sweepT < 1) { const at = this.sweepT * 9 - 0.5, w = Math.max(0, 1 - Math.abs(i - at)); this.col.lerp(WHITE, w * 0.25); }   // (act-34 / 35: 「太闪了」— a faint run of light)
      if (this.kickT > 0) this.col.lerp(this.kickCol, Math.min(1, this.kickT * 4) * 0.5);
      if (this.denyT > 0) this.col.lerp(DENY, Math.min(1, this.denyT * 3.6) * 0.72);
      paintRange(geo, this.ring.ranges[i * 2], this.col);
    }
    if (this.tassel) this.tassel.rotation.z = Math.sin(this.tt * 2.1) * 0.14 + Math.sin(this.tt * 5.3) * 0.04;
    // 11-18 (用户：「那个圈有点丑」): the shield keeps its iron colour. Turn the icon to its edge before changing the visible face.
    const wasFace = this.altK >= 0.5 ? this.altKey : null;
    const wasLink = this.altKey != null && this.altKey !== 'talk' && isLinkIcon(this.altKey);
    const fastDbl = altKey === 'dbl' || this.altKey === 'dbl';
    const flip = fastDbl ? 0.09 : link || wasLink ? LINK_FLIP_S : 0.14;
    if (altKey && !this.altKey && !link) this.scV += 0.9;
    if (altKey && this.altK < 0.5) this.altKey = altKey;
    if (altKey && this.altKey !== altKey) {
      this.altK = Math.max(0.5, this.altK - dt / (flip / 2));
      if (this.altK === 0.5) { this.altKey = altKey; if (!link) this.scV += 0.5; }
    } else this.altK = Math.max(0, Math.min(1, this.altK + (altKey ? 1 : -1) * dt / flip));
    if (!altKey && this.altK === 0) this.altKey = null;
    if (this.altKey && !this.alts.has(this.altKey)) {
      const key = this.altKey, m = key === 'talk' ? btnIcon3D('talk') : skillIcon3D(key);
      m.rotation.y = Math.PI; this.alts.set(key, m); this.iconG.add(m);
    }
    const face = this.altK >= 0.5 ? this.altKey : null;
    // act-37 (用户：「可派生的时候还是要亮一下，只不过不能太亮了」): start the one-shot when the new face first shows.
    this.linkT = face && face !== wasFace ? LINK_GLOW_S : Math.max(0, this.linkT - dt);
    const lk = (this.linkT / LINK_GLOW_S) ** 2, e = this.altK * this.altK * (3 - 2 * this.altK);

    // the floating picture: lift by state, bob, a hop-and-turn when it comes ready, pressed back onto the plate
    const k = Math.min(1, dt * 10), hotK = (this.hot && !link) || full || this.now || hasQteAccent;
    const liftT = this.down ? 1 : !ready ? 2 : hotK ? 15 + 3 * Math.sin(this.tt * 6) : 7;
    this.lift += (liftT - this.lift) * k;
    const pop = this.popT < 1 ? Math.sin(this.popT * Math.PI) * 12 : 0, bob = Math.sin(this.tt * 2.6 + this.x * 0.01) * 1.6;
    const timingCue = altKey === 'parry' || altKey === 'ult' || (this.qteKeepIcon && this.now);
    // The larger icon needs room as it turns edge-on. Keep the plates and socket still underneath it.
    const liftPx = link || wasLink ? this.size * 0.11 * Math.sin(e * Math.PI) : timingCue ? 6 : 0;
    if (timingCue) L.at(this.x + deny * 5, this.y, this.root.position.z + L.px(6), this.root.position);
    // Move along the icon's view ray. Changing only z pulls a thick model off-centre on the slanted shield.
    const iconZ = L.px(this.size * 0.36 + (this.lift + pop) * 1.2 + liftPx);
    L.at(this.x + deny * 5, this.y - (this.lift * 0.35 + pop + bob) * (this.size / 100), iconZ, this.iconG.position);
    const isz = this.size * 0.6 * (1 - 0.08 * this.pressK) * (ready ? 1 : 0.92);
    this.iconG.scale.setScalar(L.px(isz, iconZ));
    const spin = this.popT < 1 ? (1 - Math.cos(this.popT * Math.PI)) * Math.PI : 0;
    // (act-40 用户：「普通攻击的ICON模型还是穿模的，面向玩家屏幕这边的倾斜角度还是不够」: the picture turned square to the camera
    //  first — the buttons sit low and right, so a picture upright on the face leant back in the perspective — then the small sway,
    //  half what it was, so the long sabre's ends no longer swing into the plates)
    this.iconG.lookAt(L.camera.position);
    this.iconG.rotateX(this.tiltX * 0.6); this.iconG.rotateY(Math.sin(this.tt * 0.8 + this.x * 0.02) * 0.14 * (this.aim ? 0.2 : 1) + spin + this.tiltY * 0.6);
    if (this.aim) this.iconG.rotateZ(-Math.atan2(this.aim.x, this.aim.y));
    // dark while cooling; its glowing cells brighter when it is ready to fire, a link is open, or it just came ready
    const icon = this.ensureIcon();
    const linkOpen = !!altKey && altKey !== 'talk';
    icon.setDim(ready ? 0 : 0.6);
    icon.setGlow(this.now ? 2.6 : linkOpen ? 1 : hotK ? 1.4 + 0.5 * pulse : this.flashT > 0 ? 1 + this.flashT * 1.2 : 1);
    // the shadow on the socket: smaller and fainter as the picture rises
    this.shadow.scale.setScalar(1.15 - Math.min(0.4, this.lift / 40)); (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.55 - Math.min(0.3, this.lift / 50);
    this.iconG.visible = this.root.visible;
    this.iconG.rotateY(Math.PI * e);
    for (const [key, o] of this.alts) {
      o.visible = key === face;
      if (!o.visible) continue;
      const move = key !== 'talk' && isLinkIcon(key);
      o.scale.setScalar(move ? 1.3 : 1.05);
      if (move) {
        // Tint the lit voxels as well: some moves have few emissive cells, and the shape still needs to read at phone size.
        for (const { m } of o.lit) { m.emissive.copy(FACE_COLS[key]); m.emissiveIntensity = 0.13 + 0.14 * lk; }
        o.setGlow(1 + 0.4 * lk);
      } else if (key === 'ult' || key === 'parry') o.setGlow(1 + 1.2 * lk);
    }
    icon.visible = !face;
  }
  dispose() { disposeTree(this.root); disposeTree(this.iconG); if (this.badge) disposeTree(this.badge); for (const m of this.alts.values()) m.dispose(); }
}
const WHITE = new THREE.Color(0xfff6e0), DENY = new THREE.Color(0xc83226), RELOAD_GOLD = new THREE.Color(0xf0cb76);
const FACE_COLS = Object.fromEntries(Object.entries({ ...LINK_COLORS, ...STANCE_COLORS, talk: 0xf2e8d6 }).map(([k, col]) => [k, new THREE.Color(col)])) as Record<FaceKey, THREE.Color>;

// ---------------------------------------------------------------- the stick: skinned 3D ring of plates & pommel knob
export class IronStick {
  root = new THREE.Group(); private knobG = new THREE.Group(); private ring: ReturnType<typeof plateRing>; private lastIdx = -2;
  private col = new THREE.Color(); private th: Ui3DTheme;
  constructor(private L: UiLayer, skin: SkinId = 'iron') {
    const th = UI_THEME[skin]; this.th = th;
    if (th.square) {
      const slats: BoxSpec[] = [{ w: 0.96, h: 0.96, d: 0.06, x: 0, y: 0, z: 0, c: th.bodyD }];
      for (let i = 0; i < 5; i++) slats.push({ w: 0.165, h: 0.90, d: 0.072, x: -0.36 + i * 0.18, y: 0, z: 0.005, c: i % 2 ? 0xb49658 : 0xc6aa6a });
      slats.push({ w: 0.96, h: 0.055, d: 0.085, x: 0, y: 0.35, z: 0.01, c: 0x3e2412 }, { w: 0.96, h: 0.055, d: 0.085, x: 0, y: -0.35, z: 0.01, c: 0x3e2412 });
      this.root.add(new THREE.Mesh(mergeBoxes(slats).geo, vcMat()));
    } else {
      const back = new THREE.Mesh(octCyl(0.5, 0.06), lam(th.bodyD)); this.root.add(back);
      const face = new THREE.Mesh(octCyl(0.33, 0.07), lam(th.rim)); face.position.z = 0.01; this.root.add(face);
    }
    this.ring = plateRing(0.41, 0.055, 0.28, th); this.root.add(this.ring.plates, this.ring.rivets);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.045, 6, 8), lam(th.knobRing)); ring.rotation.z = Math.PI / 8; this.knobG.add(ring);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.12), lam(th.knobCap)); cap.position.z = 0.02; this.knobG.add(cap);
    this.knobG.position.z = 0.14; this.root.add(this.knobG);
    this.root.visible = false;
    L.scene.add(this.root); batchUi(this.root);
  }
  update(s: { id: number | null; ox: number; oy: number; x: number; y: number }, home: { x: number; y: number }, size: number) {
    const L = this.L, on = s.id !== null, ox = on ? s.ox : home.x, oy = on ? s.oy : home.y;
    L.at(ox, oy, 0, this.root.position); this.root.scale.setScalar(L.px(size));
    const dx = on ? s.x - s.ox : 0, dy = on ? s.y - s.oy : 0, d = Math.hypot(dx, dy), r = size * 0.32, k = d > r ? r / d : 1;
    this.knobG.position.set((dx * k) / size, (-dy * k) / size, 0.14);
    // the plate the thumb points at glows
    const a = Math.atan2(-dy, dx), idx = d > size * 0.05 ? Math.round(((Math.PI / 2 - a) / (Math.PI * 2)) * 8 + 8) % 8 : -1;
    const key = idx + (on ? 10 : 0);
    if (key !== this.lastIdx) {
      this.lastIdx = key;
      for (let i = 0; i < 8; i++) { this.col.setHex(on ? this.th.plate : this.th.plateDark); if (i === idx) this.col.lerp(new THREE.Color(this.th.ember), 0.55); paintRange(this.ring.plates.geometry, this.ring.ranges[i * 2], this.col); }
    }
  }
  dispose() { disposeTree(this.root); }
}

// ---------------------------------------------------------------- the health bar with the hero's face, and the 杀意 ingots
const PORTRAIT_HAT = [
  // 斗笠 brim and crown, crimson blindfold + white side locks matching Liu Bai's actual look, dark navy collar
  '.......YY.......', '.....yYYYYy.....', '...yyyyyyyyyy...', '.yyyyyyyyyyyyyy.', 'yyyyyyyyyyyyyyyy', '...wRrrrrrrRw...', '...wrrrrrrrrw...', '...wwssssssww...',
  '...wwss..ssww...', '...ww.ssss.ww...', '...ww..ss..ww...', '...wwbbwwbbww...', '..bbbbbbbbbbbb..', '.bbbbbbbbbbbbbb.',
];
/** the white-haired heroine (the default look, 11-17): a red tie on the crown, white hair falling either side, the red blindfold, the red collar */
const PORTRAIT_WHITE = [
  '.......rr.......', '.....wwwwww.....', '...wwwwwwwwww...', '..wwwwwwwwwwww..', '..wwwwwwwwwwww..', '..wRrrrrrrrrRw..', '..wrrrrrrrrrrw..',
  '..wwssssssssww..', '..wwsss..sssww..', '..ww.ssssss.ww..', '..ww..ssss..ww..', '..wwbbrrrrbbww..', '..bbbbbrrbbbbb..', '.bbbbbbbbbbbbbb.',
];
/** act-139 A1 collector outfit portraits: 雪夜白蓑 / 玄铁短氅 / 朱缨赤客 */
const PORTRAIT_SNOW = [
  '.......rr.......', '.....cCCCCc.....', '...cccccccccc...', '.cccccccccccccc.', 'cccccccccccccccc', '...wRrrrrrrRw...', '...wrrrrrrrrw...', '...wwssssssww...',
  '...wwss..ssww...', '...ww.ssss.ww...', '...ww..ss..ww...', '...wwccbbccww...', '..cccccccccccc..', '.cccccccccccccc.',
];
const PORTRAIT_OBSIDIAN = [
  '.......gg.......', '.....kggggk.....', '...kkkkkkkkkk...', '.kkkkkkkkkkkkkk.', 'kkkkkkkkkkkkkkkk', '...woggggggow...', '...wggggggggw...', '...wwssssssww...',
  '...wwss..ssww...', '...ww.ssss.ww...', '...ww..ss..ww...', '...wwkkggkkww...', '..kkkkkkkkkkkk..', '.kkkkkkkkkkkkkk.',
];
const PORTRAIT_CRIMSON = [
  '.......gg.......', '.....wwwwww.....', '...wwwwwwwwww...', '..wwwwwwwwwwww..', '..wwwwwwwwwwww..', '..woggggggggow..', '..wggggggggggw..',
  '..wwssssssssww..', '..wwsss..sssww..', '..ww.ssssss.ww..', '..ww..ssss..ww..', '..wwmmkkkkmmww..', '..mmmmmkkmmmmm..', '.mmmmmmmmmmmmmm.',
];
const PORTRAIT_HAT_NEW = [
  // 新版沧桑暗竹斗笠 + 磕旧铁顶 + 赤红蒙眼布 + 银白鬓发 + 残锋烟灰短披风与赤领
  '.......AA.......', '.....tTTTTt.....', '...tttttttttt...', '.ttTTTttttTTTtt.', 'tttttttttttttttt', '...wRrrrrrrRw...', '...wrrrrrrrrw...', '...wwssssssww...',
  '...wwss..ssww...', '...ww.ssss.ww...', '...ww..ss..ww...', '...wwaarraaww...', '..aaaAAkkAAaaa..', '.aaakkkkkkkkaaa.',
];
const PORTRAIT_WHITE_NEW = [
  // 新版脱笠白发：高扎红发圈 + 银白鬓发 + 赤红蒙眼布 + 残锋烟灰短披风与赤领
  '.......rr.......', '.....wwwwww.....', '...wwwwwwwwww...', '..wwwwwwwwwwww..', '..wwwwwwwwwwww..', '..wRrrrrrrrrRw..', '..wrrrrrrrrrrw..',
  '..wwssssssssww..', '..wwsss..sssww..', '..ww.ssssss.ww..', '..ww..ssss..ww..', '..wwaaarraaaww..', '..aaaAAkkAAaaa..', '.aaakkkkkkkkaaa.',
];
const PORTRAITS: Record<string, string[]> = {
  slim_hat: PORTRAIT_HAT, slim_white: PORTRAIT_WHITE, fine_hat: PORTRAIT_HAT_NEW, fine_white: PORTRAIT_WHITE_NEW,
  fine_hat_classic: PORTRAIT_HAT, fine_white_classic: PORTRAIT_WHITE,
  fine_travel: PORTRAIT_HAT_NEW, fine_reed: PORTRAIT_HAT_NEW, fine_cinema: PORTRAIT_HAT_NEW,
  fine_snow: PORTRAIT_SNOW, fine_obsidian: PORTRAIT_OBSIDIAN, fine_crimson: PORTRAIT_CRIMSON,
};
/** which look the HP medallion shows (show.ts sets it from the costume worn; default is 斗笠) */
export const HP_FACE = { id: 'fine_hat' };
/** every HP bar's lost piece (hers, the foes' over their heads, the chief's long bar): flat white, far from the red in lightness.
 *  11-18 (用户：「把血条减少垫背后的那个橙色调整一下……看不太出来扣血的效果」; act-73 反馈：「我要的是所有血条都符合这个逻辑……
 *  垫在后面的我感觉白色效果会更好点」) */
export const HP_LAG = 0xffffff;
/** how long the lost piece holds still after each drop (a flurry piles into one piece) */
export const HP_LAG_HOLD = 0.5;
/** the lost piece's next value: up with the red at once; down only once the hold is out, fast then slowing near the red (about 0.7 s) */
export function closeLag(lag: number, f: number, hold: number, dt: number) {
  return f >= lag ? f : hold > 0 ? lag : Math.max(f, f + (lag - f) * Math.exp(-dt * 4.5) - dt * 0.1);
}
export interface HpState { hp: number; maxHp: number }
export class IronHp {
  root = new THREE.Group(); st: HpState = { hp: 100, maxHp: 100 }; intent = 0; private x = 30; private y = 40; private k = 1;
  private fill: THREE.Mesh; private fillTop: THREE.Mesh; private lag: THREE.Mesh; private lagV = 1; private ingots: THREE.MeshLambertMaterial[] = [];
  /** the lost piece holds still a moment after a blow (HP_LAG_HOLD), then closes in (closeLag) */
  private lagHold = 0;
  private shakeT = 0; private flashT = 0; private healT = 0; private tt = 0; private lastIntent = 0; readonly W = 276; private X0 = 52;
  private ingotMesh: THREE.Mesh[] = []; private ingotPop = 0; private popIdx = -1; private fullT = 0;
  intentPart = 0;
  private partialIngot: THREE.Mesh;
  /** act-34 (用户：「血量的字号也再大点。」「血量的文字也要跟着血条有斜度。」): the number is a plane on the bar itself (it tilts with
   *  the piece), its digits drawn at twice the screen's pixels and filtered down (no dropped rows where the tilt resamples them) */
  private num: THREE.Mesh; private numKey = '';
  /** 11-18 (用户：「把游戏中的货币放在头像下面，同样的透视关系。暂停按钮不要了，点头像暂停。」): the medallion and the purse hung under it
   *  are one piece (badge), turned with the bar; a press sinks it, letting go springs it back (the skill buttons' feel), no sound */
  private badge = new THREE.Group(); private purse = new THREE.Group(); private tab: THREE.Mesh[] = []; private coin = new THREE.Group();
  private ironG = new THREE.Group(); private herbG = new THREE.Group();
  private coinNum: THREE.Mesh; private ironNum: THREE.Mesh; private herbNum: THREE.Mesh; private coinKey = ''; private tabR = 80;
  /** the purse's counts (coins + optional meta iron/herb shown in hideout; combat HUD stays coins-only!) */
  coins = 0; iron = 0; herb = 0; coinHop = 0; showMeta = false;
  /** the finger / mouse is down on the badge */
  down = false; private sc = 1; private scV = 0; private wasDown = false; private pressK = 0; private medRimMat!: THREE.MeshLambertMaterial; private th: Ui3DTheme;
  constructor(private L: UiLayer, private sparks: UiSparks, skin: SkinId = 'iron') {
    const th = UI_THEME[skin]; this.th = th;
    const box = (w: number, h: number, d: number, c: number) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lam(c));
    // act-129 / act-139: harmoniously scaled HP trough (height 34, blood fill 20) themed for iron / lacquer / bamboo
    const frame = box(this.W + 16, 34, 12, th.bodyD); frame.position.set(this.X0 + this.W / 2, 0, 0); this.root.add(frame);
    const lipT = box(this.W + 16, 3.5, 13, th.bodyL); lipT.position.set(this.X0 + this.W / 2, 15.2, 0.5); this.root.add(lipT);
    if (skin === 'lacquer') {
      const lipB = box(this.W + 16, 2.5, 13, 0x8e1e18); lipB.position.set(this.X0 + this.W / 2, -15.4, 0.5); this.root.add(lipB);
    } else if (skin === 'bamboo') {
      // twin dark hemp binding straps vertically across the bamboo trough
      for (let i = 0; i < 4; i++) {
        const cord = box(4.5, 36, 13.5, 0x3e2412); cord.position.set(this.X0 + 48 + i * 68, 0, 0.5); this.root.add(cord);
      }
    }
    const track = box(this.W, 20, 2, th.hpTrack); track.position.set(this.X0 + this.W / 2, 0, 6.2); this.root.add(track);
    // the lost piece: a flat colour the UI lights do not warm (the lit cream read as orange against the red)
    this.lag = new THREE.Mesh(new THREE.BoxGeometry(1, 20, 2), new THREE.MeshBasicMaterial({ color: HP_LAG, toneMapped: false })); this.lag.position.z = 6.6; this.root.add(this.lag);
    this.fill = box(1, 20, 2, th.hpFill); this.fill.position.z = 7.0; this.root.add(this.fill);
    this.fillTop = box(1, 4, 2, th.hpTop); this.fillTop.position.set(0, 7, 7.3); this.root.add(this.fillTop);
    this.root.add(new THREE.Mesh(mergeBoxes(Array.from({ length: 9 }, (_, i) => ({ w: 2, h: 20, d: 2, x: this.X0 + ((i + 1) * this.W) / 10, y: 0, z: 7.6, c: th.bodyD }))).geo, vcMat()));
    const end = box(14, 42, 16, skin === 'lacquer' ? th.bodyL : th.body); end.position.set(this.X0 + this.W + 9, 0, 1); this.root.add(end);
    const endR = box(7, 7, 7, th.rivet); endR.position.set(this.X0 + this.W + 9, 0, 9); this.root.add(endR);
    // enlarged portrait medallion (r = 42, face r = 32): bold primary focal anchor of the top-left cluster
    this.badge.position.set(16, 0, 0); this.root.add(this.badge);
    if (th.square) {
      // 竹简木牌: carved bevel square bamboo frame with hemp corner ties
      const med = box(80, 80, 14, th.bodyD); med.position.set(0, 0, 2); this.badge.add(med);
      const medRim = box(73, 73, 15, th.body); medRim.position.set(0, 0, 3); this.badge.add(medRim); this.medRimMat = medRim.material as THREE.MeshLambertMaterial;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(58, 58), lam(0xffffff, pixTex(PORTRAITS[HP_FACE.id] ?? PORTRAIT_WHITE, th.medBg))); face.position.set(0, 0, 10.7); this.badge.add(face); this.face = face;
      this.badge.add(new THREE.Mesh(mergeBoxes([
        { w: 9, h: 9, d: 5, x: -33, y: 33, z: 11, c: th.rivet }, { w: 9, h: 9, d: 5, x: 33, y: 33, z: 11, c: th.rivet },
        { w: 9, h: 9, d: 5, x: -33, y: -33, z: 11, c: th.rivet }, { w: 9, h: 9, d: 5, x: 33, y: -33, z: 11, c: th.rivet },
      ]).geo, vcMat()));
    } else {
      const med = new THREE.Mesh(octCyl(42, 14), lam(th.bodyD)); med.position.set(0, 0, 2); this.badge.add(med);
      const medRim = new THREE.Mesh(octCyl(38.5, 15), lam(skin === 'lacquer' ? th.bodyL : th.body)); medRim.position.set(0, 0, 3); this.badge.add(medRim); this.medRimMat = medRim.material as THREE.MeshLambertMaterial;
      const face = new THREE.Mesh(new THREE.CircleGeometry(32, 8, Math.PI / 8), lam(0xffffff, pixTex(PORTRAITS[HP_FACE.id] ?? PORTRAIT_WHITE, th.medBg))); face.position.set(0, 0, 10.6); this.badge.add(face); this.face = face;
      this.badge.add(new THREE.Mesh(mergeBoxes(Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2 + Math.PI / 8; return { w: 4.8, h: 4.8, d: 4.8, x: Math.cos(a) * 35.5, y: Math.sin(a) * 35.5, z: 11, c: skin === 'lacquer' ? 0xc83024 : th.rivet }; })).geo, vcMat()));
    }
    // unified currency bar hung directly under the medallion, matching the 34-unit vertical rhythm of the HP trough above
    this.badge.add(this.purse);
    const link = box(16, 12, 6, skin === 'lacquer' ? th.bodyL : th.body); link.position.set(0, -44, 1); this.purse.add(link);
    for (const [h, d, y, z, c] of [[34, 8, -65, 0, th.bodyD], [3.5, 9, -49.5, 0.5, th.bodyL], [25, 2, -65.5, 4.2, th.purseInner]] as const) { const m = box(1, h, d, c); m.position.set(0, y, z); this.purse.add(m); this.tab.push(m); }
    const cap = box(8, 38, 10, skin === 'lacquer' ? th.bodyL : th.body); cap.position.set(0, -65, 1); this.purse.add(cap); this.tab.push(cap);
    const cm = lam(0xe2a246), cd = lam(0x5a3a18);
    for (const [w, h, x, y] of [[19, 6, 0, 6.5], [19, 6, 0, -6.5], [6, 7, -6.5, 0], [6, 7, 6.5, 0]] as const) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 4.5), cm); b.position.set(x, y, 0); this.coin.add(b); }
    const hole = new THREE.Mesh(new THREE.BoxGeometry(7, 7, 2.5), cd); hole.position.z = -0.5; this.coin.add(hole);
    this.coin.position.set(-20, -65.5, 7); this.purse.add(this.coin);
    this.coinNum = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.coinNum.position.set(-4, -65, 7); this.coinNum.renderOrder = 31; this.purse.add(this.coinNum);
    // 残铁 (iron ingot) & 药引 (emerald herb sprig) spaced evenly beside coins
    const im = lam(0xa8b4c8), idm = lam(0x4c5260), ie = lam(0xff9842);
    { const b1 = new THREE.Mesh(new THREE.BoxGeometry(18, 8, 4.5), idm); b1.position.set(0, -3.2, 0); this.ironG.add(b1);
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(13.5, 6.8, 4.5), im); b2.position.set(0, 2.8, 0.4); this.ironG.add(b2);
      const b3 = new THREE.Mesh(new THREE.BoxGeometry(5.5, 4.5, 5), ie); b3.position.set(4.2, 4.5, 0.6); this.ironG.add(b3); }
    this.ironG.position.set(34, -65.5, 7); this.purse.add(this.ironG);
    this.ironNum = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.ironNum.position.set(50, -65, 7); this.ironNum.renderOrder = 31; this.purse.add(this.ironNum);
    const hm = lam(0x66e494), hd = lam(0x286a42), hl = lam(0xc4ffd8);
    { const stem = new THREE.Mesh(new THREE.BoxGeometry(4.2, 12.5, 4), hd); stem.position.set(0, -3.2, 0); this.herbG.add(stem);
      const l1 = new THREE.Mesh(new THREE.BoxGeometry(9, 6.4, 4.5), hm); l1.position.set(-5.4, 2.2, 0.4); this.herbG.add(l1);
      const l2 = new THREE.Mesh(new THREE.BoxGeometry(9, 6.4, 4.5), hm); l2.position.set(5.4, 3.4, 0.4); this.herbG.add(l2);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(5.8, 5.8, 5), hl); tip.position.set(0, 7.0, 0.6); this.herbG.add(tip); }
    this.herbG.position.set(88, -65.5, 7); this.purse.add(this.herbG);
    this.herbNum = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.herbNum.position.set(104, -65, 7); this.herbNum.renderOrder = 31; this.purse.add(this.herbNum);
    // three 杀意 ingots tucked cleanly right under the HP trough (clear 14-unit breathing space above the currency bar!)
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(24, 11, 8), lam(th.ingotOff)); m.position.set(this.X0 + 22 + i * 32, -27.5, 2); this.root.add(m); this.ingots.push(m.material as THREE.MeshLambertMaterial); this.ingotMesh.push(m); }
    // 三格共用一条内嵌的余量，保留暗边。只有整格充满才亮起整块和火花。
    const partial = lam(th.ingotOn);
    partial.emissive.setHex(th.ember); partial.emissiveIntensity = 0.32;
    this.partialIngot = new THREE.Mesh(new THREE.BoxGeometry(1, 7, 1), partial);
    this.partialIngot.visible = false;
    this.root.add(this.partialIngot);
    this.num = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.num.position.set(this.X0 + this.W / 2, 0.5, 10.2); this.num.renderOrder = 31; this.root.add(this.num);
    this.root.userData.noTilt = true; this.root.rotation.set(-0.20, 0.16, 0);
    this.root.visible = false;
    L.scene.add(this.root); batchUi(this.root);
  }
  private face!: THREE.Mesh;
  /** the medallion's picture for a costume (the white-haired one when there is none for it) */
  setFace(id: string) { HP_FACE.id = id; const m = this.face.material as THREE.MeshLambertMaterial; freeCanvasTex(m.map); const tex = pixTex(PORTRAITS[id] ?? PORTRAIT_WHITE, this.th.medBg); m.map = tex; m.emissiveMap = tex; m.needsUpdate = true; }
  place(x: number, y: number, k: number) { this.x = x; this.y = y; this.k = k; }
  set(s: Partial<HpState>) { Object.assign(this.st, s); }
  hit(dmg: number, s?: Partial<HpState>) { if (s) this.set(s); this.shakeT = 0.3; this.flashT = 0.15; this.lagHold = HP_LAG_HOLD; void dmg; }
  heal(s?: Partial<HpState>) { if (s) this.set(s); this.healT = 0.5; this.sparks.burst(this.L.at(this.x + (this.X0 + this.W * 0.5) * this.k, this.y, 6), 14, this.L.px(120), this.L.px(5), 0x7aff9a, { life: 0.6, up: this.L.px(140) }); cue('heal', 0.6); }
  textAt() { return { x: this.x + (this.X0 + this.W + 24) * this.k, y: this.y - 8 * this.k }; }
  barAt() { return { x: this.x + (this.X0 + this.W / 2) * this.k, y: this.y, h: 20 * this.k }; }
  /** the badge (medallion + purse) on the screen: a finger-sized box round both (CSS px), clear of the stick's area far below */
  hitBadge(x: number, y: number) {
    const cx = this.x + 16 * this.k, r = Math.max(32, 46 * this.k);
    return x > cx - r && x < cx + Math.max(r, (this.tabR - 6) * this.k) && y > this.y - r && y < this.y + Math.max(r + 30, 96 * this.k);
  }
  /** the press (sink, spring back past rest, settle — the skill buttons' curve, capped so it never grows into the bar) and the purse:
   *  its count painted on a plane on the tab (it turns with the piece, like the health number), the tab as long as the count */
  private purseFrame(dt: number) {
    const L = this.L, dpr = L.dpr || 1;
    if (!this.down && this.wasDown) this.scV += 0.8; this.wasDown = this.down;
    { const t = this.down ? 0.9 : 1, d = Math.min(dt, 1 / 30); this.scV += (420 * (t - this.sc) - 18 * this.scV) * d; this.sc += this.scV * d;
      if (this.sc > 1.06) { this.sc = 1.06; this.scV = Math.min(0, this.scV); } else if (this.sc < 0.88) { this.sc = 0.88; this.scV = Math.max(0, this.scV); } }
    this.pressK += ((this.down ? 1 : 0) - this.pressK) * Math.min(1, dt * 30);
    this.badge.scale.setScalar(this.sc); this.badge.position.z = -this.pressK * 4;
    const lowHp = this.st.hp > 0 && this.st.hp / Math.max(1, this.st.maxHp) <= 0.3;
    const beat = lowHp ? Math.pow(0.5 + 0.5 * Math.sin(this.tt * 7.2), 2) : 0;
    const charged = this.intent >= 3;
    const chargePulse = charged ? 0.5 + 0.5 * Math.sin(this.tt * 4.2) : 0;
    this.medRimMat.emissive.setHex(lowHp ? 0xb81a12 : charged ? 0xf2c872 : 0xffb060);
    this.medRimMat.emissiveIntensity = lowHp ? 0.25 + 0.45 * beat : charged ? 0.26 + 0.22 * chargePulse : 0.18 * this.pressK;
    const shown = Math.max(0, Math.floor(this.coins)), iron = Math.max(0, Math.floor(this.iron)), herb = Math.max(0, Math.floor(this.herb));
    const hot = this.coinHop > 0, cell = Math.max(2, Math.round(4.2 * this.k * dpr)), ss = 2, metaOn = this.showMeta ? 1 : 0, uni = HUD_FONT.unified ? 1 : 0;
    const key = `${shown}|${metaOn ? iron : -1}|${metaOn ? herb : -1}|${cell}|${hot}|${metaOn}|${uni}`;
    if (key !== this.coinKey) {
      this.coinKey = key;
      const paint = (mesh: THREE.Mesh, txt: string, col: string, botCol?: string) => {
        const d = uni
          ? pixDigitsCanvas(txt, Math.max(2, Math.round(1.4 * this.k * dpr * ss)), col, botCol ?? col, '#1c0e0e')
          : digitsCanvas(txt, cell * ss, col, '#21100e');
        const mat = mesh.material as THREE.MeshBasicMaterial;
        freeCanvasTex(mat.map); const t = new THREE.CanvasTexture(d.c as HTMLCanvasElement); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
        mat.map = t; mat.needsUpdate = true;
        const h = uni ? 25.0 : d.h / ss / dpr / this.k;
        const w = uni ? h * (d.w / Math.max(1, d.h)) : d.w / ss / dpr / this.k;
        mesh.scale.set(w, h, 1);
        return w;
      };
      const wC = paint(this.coinNum, `${shown}`, hot ? '#fff6c8' : '#ffe494', hot ? '#ffe078' : '#e0a848');
      const x0 = -38;
      this.coin.position.x = -20;
      this.coinNum.position.x = -5 + wC / 2;
      let x1 = Math.max(66, -5 + wC + 16);
      if (this.showMeta) {
        const wI = paint(this.ironNum, `${iron}`, '#f8dcb0', '#cca064');
        const wH = paint(this.herbNum, `${herb}`, '#b8ffd0', '#6ad492');
        const ix = Math.max(30, -5 + wC + 26);
        this.ironG.position.x = ix;
        this.ironNum.position.x = ix + 15 + wI / 2;
        const hx = Math.max(ix + 54, ix + 15 + wI + 26);
        this.herbG.position.x = hx;
        this.herbNum.position.x = hx + 15 + wH / 2;
        x1 = Math.max(152, hx + 15 + wH + 14);
      }
      this.tabR = x1 + 16;
      for (const m of this.tab.slice(0, 3)) { m.scale.x = x1 - x0; m.position.x = (x0 + x1) / 2; }
      this.tab[3].position.x = x1 + 3;
    }
    const hop = Math.sin(this.coinHop * Math.PI);
    this.coin.position.y = -65.5 + hop * 3.5; this.coin.scale.setScalar(1 + 0.25 * hop); this.coin.rotation.y = hop * 0.8;
    this.coinNum.visible = this.root.visible;
    const metaVis = this.root.visible && this.showMeta;
    this.ironNum.visible = this.herbNum.visible = metaVis;
    this.ironG.visible = this.herbG.visible = metaVis;
  }
  update(dt: number) {
    const L = this.L, f = Math.max(0, Math.min(1, this.st.hp / Math.max(1, this.st.maxHp))); this.tt += dt;
    this.shakeT = Math.max(0, this.shakeT - dt); this.flashT = Math.max(0, this.flashT - dt); this.healT = Math.max(0, this.healT - dt);
    const lowNow = this.st.hp > 0 && f <= 0.3;
    const lowBeat = lowNow ? Math.pow(0.5 + 0.5 * Math.sin(this.tt * 7.2), 2) : 0;
    const sx = (this.shakeT > 0 ? Math.sin(this.shakeT * 90) * 4 * this.shakeT / 0.3 : 0) + (lowNow && lowBeat > 0.78 ? Math.sin(this.tt * 55) * 1.4 : 0);
    L.at(this.x + sx, this.y, 0, this.root.position); this.root.scale.setScalar(L.px(this.k));
    { // the number: ChangBanDianSong-16 pixel numerals when HUD_FONT.unified is on, else legacy 4x5 digits
      const dpr = L.dpr || 1, cell = Math.max(2, Math.round(4.6 * this.k * dpr)), ss = 2, text = `${Math.max(0, Math.round(this.st.hp))} / ${this.st.maxHp}`;
      const numCol = lowNow && lowBeat > 0.45 ? '#ff7262' : '#fff4da', uni = HUD_FONT.unified ? 1 : 0;
      const key = `${text}|${cell}|${numCol}|${uni}`;
      if (key !== this.numKey) {
        this.numKey = key;
        const d = uni
          ? pixDigitsCanvas(text, Math.max(2, Math.round(1.5 * this.k * dpr * ss)), numCol, lowNow && lowBeat > 0.45 ? '#df4036' : '#e6cea0', '#1a0c0e')
          : digitsCanvas(text, cell * ss, numCol, '#21100e');
        const mat = this.num.material as THREE.MeshBasicMaterial;
        freeCanvasTex(mat.map); const t = new THREE.CanvasTexture(d.c as HTMLCanvasElement); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
        mat.map = t; mat.needsUpdate = true;
        if (uni) {
          const h = 28.0, w = Math.min(this.W - 12, h * (d.w / Math.max(1, d.h)));
          this.num.scale.set(w, h, 1);
        } else {
          this.num.scale.set(d.w / ss / dpr / this.k, d.h / ss / dpr / this.k, 1);
        }
      }
      this.num.visible = this.root.visible;
    }
    this.purseFrame(dt);
    // the lost piece: stays put while lagHold runs, then closes in (the foes' bars in hud.ts do the same)
    this.lagHold = Math.max(0, this.lagHold - dt); this.lagV = closeLag(this.lagV, f, this.lagHold, dt);
    const W = this.W, X = this.X0;
    this.fill.scale.x = Math.max(0.001, W * f); this.fill.position.x = X + (W * f) / 2;
    this.fillTop.scale.x = Math.max(0.001, W * f); this.fillTop.position.x = X + (W * f) / 2;
    this.lag.scale.x = Math.max(0.001, W * this.lagV); this.lag.position.x = X + (W * this.lagV) / 2;
    const fm = this.fill.material as THREE.MeshLambertMaterial, low = lowNow ? 0.45 + 0.65 * lowBeat : 0;
    // a blow brightens the red, never to white (a white bar matched the lost piece behind it)
    fm.emissive.setHex(this.flashT > 0 ? 0xff3a22 : this.healT > 0 ? 0x2a8a3a : 0xff2a1a); fm.emissiveIntensity = this.flashT > 0 ? 0.3 + this.flashT * 4 : this.healT > 0 ? 1 : low;
    // the 杀意 ingots: lit ones glow like coals; a new one flares
    if (this.intent > this.lastIntent) { this.sparks.burst(L.at(this.x + (X + 16 + (this.intent - 1) * 28) * this.k, this.y + 22 * this.k, 6), 12, L.px(110), L.px(4), 0xffa040, { life: 0.4 }); this.ingotPop = 1; this.popIdx = this.intent - 1; }
    // act-29 / act-126: when all 3 杀意 ingots fill, a single crisp flare followed by a quiet, steady white-gold energy state (restrained, non-flashy)
    if (this.intent >= 3 && this.lastIntent < 3) { this.fullT = 0.55; this.sparks.burst(L.at(this.x + (X + 44) * this.k, this.y + 22 * this.k, 6), 16, L.px(140), L.px(4), 0xffe4a0, { life: 0.45 }); }
    this.ingotPop = Math.max(0, this.ingotPop - dt * 4); this.fullT = Math.max(0, this.fullT - dt);
    this.lastIntent = this.intent;
    const fullBreathe = this.intent >= 3 ? 0.5 + 0.5 * Math.sin(this.tt * 4.2) : 0;
    const next = this.ingotMesh[this.intent];
    this.partialIngot.visible = !!next && this.intentPart > 0;
    if (this.partialIngot.visible) {
      const width = Math.max(1, Math.min(20, 20 * this.intentPart));
      this.partialIngot.scale.x = width;
      this.partialIngot.position.set(next.position.x - 10 + width / 2, next.position.y, 6.6);
    }
    this.ingots.forEach((m, i) => {
      const on = i < this.intent;
      m.color.setHex(on ? (this.intent >= 3 ? 0xf6de98 : this.th.ingotOn) : this.th.ingotOff);
      m.emissive.setHex(this.intent >= 3 ? 0xffe8a8 : this.th.ember);
      m.emissiveIntensity = on ? (this.fullT > 0 ? 1.05 : this.intent >= 3 ? 0.62 + 0.28 * fullBreathe : 0.42) : 0;
      this.ingotMesh[i].scale.setScalar(i === this.popIdx ? 1 + 0.32 * Math.sin(this.ingotPop * Math.PI) : this.fullT > 0 ? 1 + 0.12 * Math.sin(this.fullT * 10) : this.intent >= 3 ? 1.04 + 0.04 * fullBreathe : 1);
    });
  }
  dispose() { disposeTree(this.root); }
}

// ---------------------------------------------------------------- the QTE ring round the cut button (绝·一刀)
export class QteRing {
  // 11-18 (用户：「这个光圈的效果我觉得也要优化一下，要变色才行吧，而且要有点光效，不然根本注意不到，也不知道到底什么时机是正确的」):
  // three pieces — a fixed thin gold outline at the button's rim (where the ring must land), the closing ring (dull orange, warming as it
  // closes), and a glow round it. The moment to press: the ring turns bright white-gold and thicker, the glow flashes on and pulses,
  // the outline lights up; past the window it all goes out
  private m: THREE.Mesh; private mat: THREE.MeshBasicMaterial; private glow: THREE.Mesh; private glowMat: THREE.MeshBasicMaterial;
  private tgt: THREE.Mesh; private tgtMat: THREE.MeshBasicMaterial; private was = false; private t = 0; private flash = 0;
  private c0 = new THREE.Color(0xffd870); private c1 = new THREE.Color(0xfff6d8);
  constructor(private L: UiLayer) {
    const basic = (c: number, add = false) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, ...(add ? { blending: THREE.AdditiveBlending } : {}) });
    this.mat = basic(0xffdc78); this.glowMat = basic(0xffe498, true); this.tgtMat = basic(0xffe69a);
    this.m = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.5, 8, 1, Math.PI / 8), this.mat);
    this.glow = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.535, 8, 1, Math.PI / 8), this.glowMat);
    this.tgt = new THREE.Mesh(new THREE.RingGeometry(0.485, 0.5, 8, 1, Math.PI / 8), this.tgtMat);
    for (const [o, r] of [[this.glow, 39], [this.tgt, 40], [this.m, 41]] as Array<[THREE.Mesh, number]>) { o.visible = false; o.renderOrder = r; o.userData.noTilt = true; L.scene.add(o); }
  }
  /** act-115: countdown opportunity ring — bright gold & pressable from frame 0 (k: 0 → 1); urgent = last 30% pulses faster */
  show(x: number, y: number, size: number, k: number, urgent: boolean, dt = 1 / 60) {
    this.t += dt; if (!this.was) this.flash = 1; this.was = true; this.flash = Math.max(0, this.flash - dt * 4);
    const s = size * (1 + 1.85 * Math.max(0, 1 - k)), thick = urgent ? 1.14 : 1.06;
    for (const o of [this.m, this.glow, this.tgt]) this.L.at(x, y, 6, o.position);
    this.m.visible = true; this.m.scale.set(this.L.px(s) * thick, this.L.px(s) * thick, 1);
    if (urgent) this.mat.color.setHex(0xfff6d8); else this.mat.color.copy(this.c0).lerp(this.c1, Math.min(1, Math.max(0, k)));
    this.mat.opacity = urgent ? 0.96 : 0.85 + 0.1 * Math.min(1, k);
    this.glow.visible = true; this.glow.scale.setScalar(this.L.px(s) * (1.02 + 0.08 * this.flash));
    this.glowMat.opacity = Math.min(0.32, (urgent ? 0.2 + 0.08 * Math.sin(this.t * 32) : 0.12 + 0.05 * Math.sin(this.t * 16)) + 0.12 * this.flash);
    this.tgt.visible = true; this.tgt.scale.setScalar(this.L.px(size));
    this.tgtMat.color.setHex(urgent ? 0xfff6d0 : 0xffe088); this.tgtMat.opacity = urgent ? 0.95 : 0.72;
  }
  hide() { this.m.visible = false; this.glow.visible = false; this.tgt.visible = false; this.was = false; this.flash = 0; }
}
