# 实验版开始界面归档记录（`act-206` 归档，2026-11-30）

> **归档背景**：用户确认保留唯一的正式开始界面——**「雪夜 · 破庙（环首刀插雪飞红绸 + 燃烧残殿）」**，将其余 4 套早期实验版远景开始界面（雨夜·残村、麦田·黄昏、晨雾·长路、余烬·祠堂）从运行包（`src/present/act/title.ts` / `titleFx.ts` / `titleFlag.ts`）中移除并归档于此，精简包体与调试分支。

## 已归档的四套实验版 `TitleDef` 配置

```ts
// 1 雨夜 · 残村
{ id: 'rain', name: '雨夜 · 残村',
  spec: { locale: 'hj_village', layout: 'axis', mirror: false, landmark: 'huaishu', season: 'summer', time: 'day', weather: 'rain', seed: 7 },
  walls: true, cover: true, exits: ['back'],
  mood: () => ({ sky: true, bg: 0x070a10, fog: 0x121926, fogD: 0.034, hemiSky: 0x44567a, hemiGround: 0x0c0e14, hemiI: 1.3, moon: 0x8094c4, moonI: 1.1, key: 0x52607e, keyI: 0.25,
    earth: [0x161c1c, 0x181e1e, 0x141a1a], mist: 0x2e3a50, mistA: 0.13, skyTop: 0x05070d, skyMid: 0x0d121e, skyHor: 0x283246, skyDisc: [-0.35, 0.5, -1], skyDiscCol: [0.16, 0.18, 0.22],
    moonPos: [-5, 13, -12], exposure: 1.4, bloomT: 1.7, glowK: 1.4 }),
  exposure: 1.4, bloomT: 1.7,
  hero: { at: [0.6, -7.5], yaw: 0.3, wind: 0.6 },
  cam: { a: [6.5, 3.0, 15], b: [3.0, 3.3, 16], period: 70, fov: 32, ny: -0.34 },
  ui: 'left',
  fx: { rain: { n: 1100, box: [-10, 12, -16, 14] }, ripples: true, lantern: [-1.9, 0, -6.9], lightning: true } },

// 2 麦田 · 黄昏
{ id: 'wheat', name: '麦田 · 黄昏',
  spec: { locale: 'hj_field', layout: 'axis', mirror: false, landmark: 'sheshu', season: 'autumn', time: 'dusk', weather: 'clear', seed: 11 },
  walls: false, exits: ['back'],
  mood: m => ({ ...m, bg: 0x1a2440, fog: 0x6a4a48, fogD: 0.02, skyTop: 0x101c3c, skyMid: 0x4a4870, skyHor: 0xe0904c, skyDisc: [0.05, 0.03, -1], skyDiscCol: [0.7, 0.4, 0.2],
    moonPos: [0, 4, -20], moon: 0xffb050, moonI: 3.8, key: 0xffd8a8, keyI: 0.15, hemiSky: 0x5a6088, hemiGround: 0x3a2818, hemiI: 0.85, mistA: 0, earth: [0x2a2418, 0x2c2619, 0x282216] }),
  exposure: 1.1, bloomT: 1.5, sat: 1.3,
  hero: { at: [-2, -12], yaw: 3.0, wind: 0.8 },
  cam: { a: [4, 3.5, 16], b: [1.5, 3.2, 17.5], period: 80, fov: 30, ny: -0.3 },
  ui: 'right',
  fx: { birds: { n: 7, from: [-18, 13, -30], dir: [1, 0.02, 0.05], speed: 3.0 }, smoke: [[-8, -30], [9, -31]], chaff: { n: 160, box: [0, 30, -20, 4] } } },

// 4 晨雾 · 长路
{ id: 'dawn', name: '晨雾 · 长路',
  spec: { locale: 'hj_village', layout: 'axis', mirror: false, landmark: 'wanglou', season: 'autumn', time: 'dawn', weather: 'mist', seed: 21 },
  walls: true, exits: ['back'],
  mood: m => ({ ...m, fog: 0x4a5468, bg: 0x4a5468, fogD: 0.026, skyTop: 0x1e2840, skyMid: 0x4a5674, skyHor: 0xc89878, skyDisc: [0.12, -0.04, -1], skyDiscCol: [0.6, 0.4, 0.26], mist: 0x8a94a8, mistA: 0.04, hemiSky: 0x6a7898, hemiGround: 0x16181e, hemiI: 1.0, moon: 0xffb890, moonI: 1.4, key: 0x8a98c0, keyI: 0.3, moonPos: [0, 3, -16] }),
  exposure: 1.0, bloomT: 1.8, sat: 1.35,
  hero: { at: [0.2, -14.2], from: [0.2, 1], yaw: Math.PI, speed: 0.85, wind: 0.3 },
  cam: { a: [3.0, 2.2, 22], b: [1.4, 2.6, 21], period: 60, fov: 30, ny: -0.34, follow: true },
  ui: 'left',
  fx: { mist: [{ x: 0, y: 0.5, z: -20, w: 60, h: 2.6, a: 0.22 }, { x: 4, y: 1.4, z: -30, w: 80, h: 5, a: 0.3 }, { x: -6, y: 2.4, z: -44, w: 100, h: 9, a: 0.34 }], mistCol: 0x9aa4b8,
    birds: { n: 4, from: [30, 16, -50], dir: [-1, 0, 0.05], speed: 2.4 } } },

// 5 余烬 · 祠堂
{ id: 'embers', name: '余烬 · 祠堂',
  spec: { locale: 'hj_village', layout: 'axis', mirror: false, landmark: 'citang', season: 'autumn', time: 'dusk', weather: 'clear', seed: 3 },
  walls: true, exits: ['back'],
  mood: m => ({ ...m, bg: 0x1a1014, fog: 0x3a2224, fogD: 0.026, skyTop: 0x120c18, skyMid: 0x3a1a22, skyHor: 0xa04a2a, skyDisc: [-0.3, -0.03, -1], skyDiscCol: [0.45, 0.16, 0.08], hemiSky: 0x7a5058, hemiGround: 0x1e1214, hemiI: 1.15, moon: 0xff9a6a, moonI: 1.7, key: 0xff8a50, keyI: 0.5, moonPos: [-12, 7, -14] }),
  exposure: 1.3, bloomT: 1.2,
  hero: { at: [0, -9], yaw: Math.PI, wind: 0.2 },
  cam: { a: [1.5, 1.8, 12], b: [4.5, 2.1, 13], period: 72, fov: 30, ny: -0.3 },
  ui: 'left',
  fx: { embers: { n: 260, box: [-14, 14, -22, 4] }, smoke: [[-6, -19], [5, -20], [-14, -10]], fire: [{ at: [-3, 0.6, -17], col: 0xff6a2a, i: 4, d: 8 }, { at: [6, 0.5, -15], col: 0xff7a30, i: 3, d: 6 }] } },
```

如需在历史版本中调阅完整实验特效实现（`Birds`、`Mist`、`Smoke`、`wetGlint` 等），可检出 `git show act-205:src/present/act/title.ts`。
