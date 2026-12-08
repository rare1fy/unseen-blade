# 元素特效件接口说明（`src/present/act/elementFx.ts`）

> 面向首领场高光桥段第二版（九间共用）。纯体素 / 像素风、严格横平竖直、零斜线阶梯、零光滑曲线、零半透明雾感、WebGL1 / ES2015 兼容。

---

## 一、底层合批件：`VoxelBoxBatch`

单次绘制（1 draw call）动态轴对齐体素盒合批器，基于预分配 `BufferGeometry` + `DynamicDrawUsage`（无需 `ANGLE_instanced_arrays` 扩展，桌面与微信 WebGL1 通用，每帧零 GC）。

```ts
const batch = new VoxelBoxBatch(maxBoxes, {
  name?: string;
  emissive?: boolean;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
  renderOrder?: number;
  shade?: boolean;
  fog?: boolean;
  toneMapped?: boolean;
});
batch.reset();
batch.push(cx, cy, cz, hx, hy, hz, hex, topHex?, botHex?);
batch.pushBounds(x0, y0, z0, x1, y1, z1, hex, topHex?, botHex?);
batch.pushOrthoSeg(ax, ay, az, bx, by, bz, halfThick, hex);
batch.commit();
```

---

## 二、雷：`LightningSystem`

整套雷系特效合计 **3 draw calls**（外层紫白硬边鞘 `sheathBatch` + 内层纯白芯 `coreBatch` + 炭化/火星 `charBatch`）+ 1 盏可选瞬时点光。

### 运动与表现特征
- **瞬时整道出现**：第 0 帧即完整显现主干与 2–4 支细枝（绝不从上往下生长）。
- **汉代雷纹 / 回纹正交折线**：所有段落严格平行 X / Y / Z；主干自云底到落点分三档递减变细（`1.32× → 0.84× → 0.50×`），折距长短不一且越近落点折得越碎；细枝（`0.36×`）再岔出 1–2 段更细次枝（`0.22×`）；每个 90° 折角加 1 格纯白高亮节点；随机种子每次形态不同。
- **逐帧余像与无雾回击**：主闪后停留 3–4 帧逐帧变细、变暗并断开为短段；0.10–0.25 s 内同一通道回击 2–3 次，一次比一次弱；回击**绝不叠半透明白罩**，改为 1–2 帧点光 + `GRADE.exposure` 直接提亮受光体。
- **全场反应**：第 0 帧硬全屏闪白（`GRADE.flash`）→ 第 1 帧黑白剪影（`GRADE.impact`，支持可选 `silhouetteHold` 延长演出频闪帧）→ 恢复；完全复用 `post.ts` 现成调色开关，无新后处理。
- **雷声晚到**：按落点到镜头距离计算声速延迟（近处几乎同时，远处 0.7–1.45 s），屏幕震动随雷声到达而非闪光。
- **落点连锁**：
  - 地面沿砖缝一格一格停顿跳出的正交电弧（3–5 m）；
  - 命中木头时当场炭化、迸火星并触发 `onIgnite` 起火；
  - 已注册金属导体（铜钟、铁盆、兵器、法杖）间正交跳传短电弧。

### 接口与调用方式

```ts
import {
  LightningSystem,
  setActiveLightning,
  getActiveLightning,
  isLightningOwningGrade,
} from './elementFx';

// 1. 挂进场景（每间首领场建一个，并注册为当前全局雷系统，敌人雷法自动复用）
const lx = new LightningSystem({ parent: group, withLight: true, maxBoxes: 820 });
setActiveLightning(lx);

// 2. 注册金属导体（铜钟 / 铁器 / 主角刀 / 首领兵器）
lx.registerConductor({
  id: 'bronzeBell',
  pos: () => bellGroup.position.clone(),
  radius: 1.4,
  onConduct: () => pingBell(),
});

// 3. 劈下一道雷
lx.strike({
  from: V3(0, 32, -14),
  to: V3(0, 0.1, -14),
  seed: 9001,            // 可选，不传自动递增
  thickness: 0.32,       // 主干白芯半宽（演出 0.24–0.36，常规技能 0.14–0.18）
  branches: 3,           // 分枝数（2–4）
  restrikes: 2,          // 同通道回击次数（1–3）
  screenFlash: true,     // 是否触发闪白→黑白剪影
  flashStrength: 1.0,    // 1.0=全强，0.2–0.35=常规战斗轻量闪
  sound: true,           // 距离延迟雷声+震屏
  soundDelay: undefined, // 可显式覆盖延迟秒数
  shakeAmt: 0.55,
  groundArcs: true,      // 地面砖缝爬行电弧
  groundArcCount: 4,
  groundArcReach: 4.2,   // 窜出距离（3–5m）
  conduct: true,         // 允许向附近导体跳传
  charWood: false,       // 是否留下木头炭化痕并触发 onIgnite
  onIgnite: at => { /* 接火 */ },
  lightIntensity: 14.0,  // 远处背景雷设为 0 省点光
});

// 4. 点对点短正交跳传 / 沿多边形边缘爬行勾边
lx.arcBetween(posA, posB, { thick: 0.12, life: 0.20 });
lx.spawnPerimeterTrace([[0, z0], [x0, z0], [x0, z1], [0, z1]], { y: 0.09, stepMs: 22, holdS: 1.15 });

// 5. 每帧更新与清理
lx.update(dt);
// dispose 时记得 setActiveLightning(null); lx.dispose();
```

### 战斗技能接入
`src/present/act/enemy.ts` 的 `Thunder.bolt` 已自动通过 `getActiveLightning()` 换用这套画法（出手时刻、预警、范围、伤害零改动）。

---

## 三、火：火线推进 / 烧塌 / 浮力火星 / 削顶烟柱 / 步进火光

保留现成像素火 `Blaze`（`src/present/act/title.ts`）当火舌，补齐以下五个独立可组合的行为件：

### 1. `AdvancingFireFront`（沿可燃物按正交折线推进的火线）
- 2 个 `VoxelBoxBatch`（燃料/暗红/焦黑层 + 亮黄白前沿/橙色/脉冲余烬层）+ 可选随前沿同步推进的 `Blaze` 火舌。
- 顺风快、逆风慢，按格子步进形成清晰五段色带：**未燃金黄燃料 → 亮黄白前沿 → 橙 → 暗红 → 焦黑（含明暗余烬）**。

```ts
const front = new AdvancingFireFront(
  {
    xMin: -8.5, xMax: 8.5, zStart: -9.5, advanceDir: 1,
    maxTravel: 13.0, y: 0.02, cellSize: 0.72, speed: 1.45,
    initialProgress: 1.4, flameHeight: 2.3, seed: 404,
  },
  { wind: [0.85, 0.55], withBlaze: true, blazeDensity: 0.55, showUnburned: true },
);
front.update(dt, true);
const pt = front.sampleFrontPoint(Math.random()); // 供火星采样发射点
```

### 2. `BuoyantSparks`（有浮力的火星，1 draw call）
- 向上加速（`vy += buoyancy * dt`）、左右摆动并随风偏移、随高度从亮黄白 → 金橙 → 橙红 → 暗烬冷却熄灭。
```ts
const sparks = new BuoyantSparks(220, { wind: [2.2, 0.7], buoyancy: 4.2 });
sparks.emit(at, { count: 2, spread: 0.9, size: 0.10, life: 1.9 });
sparks.update(dt);
```

### 3. `SmokePlumeField`（下窄上宽、底部火映橙红、高空削平的青灰炭黑体素烟柱，1 draw call）
- 底部细窄、底面受下方火光映照呈橙红，主干连续重叠并带错位伴随体素云团（杜绝悬浮扁板），色相为青灰到炭黑，到 `ceilingH` 被高空风削平摊开。
```ts
const smoke = new SmokePlumeField([
  { x: -18, y: -5.3, z: -32, baseW: 2.2, ceilingH: 19.0, windX: 2.4, windZ: -0.2, puffs: 15 },
]);
smoke.update(dt);
```

### 4. `BurningWoodSystem`（木头烧塌，1 draw call）
- 木梁先炭化变黑 → 中央下垂露出发光断缝 → 断成数块焦黑带余烬的炭块，下落过程持续拖出浮力火星。
```ts
const burnWood = new BurningWoodSystem(sparks, 88);
burnWood.spawnBeam(x, y, z, hx, hy, hz, floorY);
burnWood.update(dt);
```

### 5. `SteppedFireLight`（12 帧步进闪烁暖火点光）
- 严格 12 Hz 步进跳变亮度与暖橙色相，仅用于近场照亮；远景火海一律使用自发光体素、不占点光上限。
```ts
const light = new SteppedFireLight(V3(0, 3.2, -16), 3.4, 22, 1.35);
light.setBaseIntensity(4.6);
light.update(dt);
```

---

## 四、熔铜：`MoltenCopperSystem` 与 `ForgedIronChainRig`

面向洛阳铸钱场及后续熔炉/铸造场景（共 2 + 1 draw calls，纯 WebGL1 兼容，每帧零 GC）。

### 1. `MoltenCopperSystem`（黏稠熔铜，2 draw calls + 1 可选底光）
- **厚重低抛熔坨（`spawnGlobSplash`）**：宽厚分层的黏稠熔铜坨（顶覆深色浮渣皮、腹泛亮橙金），低抛快落（重力 `22 m/s²`），落回铜面砸出厚唇亮坑（`MoltenCrater`）并缓缓合拢——杜绝水花细沫与干碎石感。
- **粗重铜柱（`spawnColumn`）**：宽底鼓顶的分层黏稠铜柱，慢顶起、顶冠鼓胀并甩出重熔坨，再沉重塌回宽亮坑；侧面附深色浮渣块与竖向亮芯裂缝。
- **浮皮顶裂（`spawnCrustSwell`）**：大块深色浮渣皮被底下熔铜顶起、向两侧漂开，裂缝按格子步进亮起。
- **自下而上橙光（`setUnderglow`）**：一盏低位暖橙点光（12 Hz 轻微脉动），从铜面高度向上打亮岛沿、铜人下沿及角色下半身。

```ts
const mc = new MoltenCopperSystem({ parent: group, maxBoxes: 520, withLight: true });
mc.spawnColumn(-6.35, -9.85, { baseY: -0.58, maxH: 2.55, radius: 0.82 });
mc.spawnGlobSplash(V3(0, -0.55, 0), { count: 6, speed: 2.4, up: 3.6, scale: 1.0 });
mc.spawnCrustSwell(-2.5, -0.58, -1.5, 3.0, 2.4, 1.8);
mc.setUnderglow(-4.5, 0.2, -5.0, 6.2);
mc.update(dt);
```

### 2. `ForgedIronChainRig`（实体锻铁链，1 draw call）
- 横平竖直的粗锻铁链环，支持 `setTension(tension, heat)` 拉直绷紧、嗡震发红；`snapAndWhip(origin, target)` 崩断并甩出红热铁链；`shatterWhip(cutAt)` 将断链炸成方块铁链环飞散弹地落稳。

---

## 五、水与冰：细格台阶高度场水面 / 垛口连贯水柱 / 低漂湿砖 / 抛物线水花涟漪 / 格子冰裂与半透棱角冰块

面向白门楼与后续水冰题材首领场。核心原则：**水是细格台阶高度场（每格顶面水平、侧面垂直、按 7 cm 一级取整，单网格 1 draw call，零斜面、零三角形、最大面宽 ≤ 0.70 m）+ 仅在水头与撞障处成团的 3～4 格并排白沫盖（高出水面 1～2 级，过后变薄消失）+ 刀落处 ±0.65 m 落至湿砖面且约 1.5 s 从远端往近端合上 + 砖面深色浸湿反光**；**冰先沿格子一格格亮起外爬再裂开，碎块为比石头更亮的半透明带棱角晶块（全尺寸 ≤ 0.44 m），抛物线落水即激起涟漪并入水**。全部纯 WebGL1（`Uint16Array`，无 `dFdx/dFdy`）。

### 1. `FloodWaveSheet`（7 cm 细格台阶高度场水面 + 成团白沫盖 + 刀气劈水 + 浸湿暗砖，2 draw calls）
- 单网格合批（`Uint16Array`、`MeshBasicMaterial` 顶点明暗分面：顶面亮青、侧面深墨青、整体半透明）+ 按画质档动态切格宽（高档 `0.34 m` / 中档 `0.50 m` / 低档 `0.70 m`）+ 前陡后缓浪形 + 绕障回卷 + 刀落线两侧各 `0.65 m` 落至湿砖面、`splitCloseU` 自远端向近端约 1.5 s 合上 + 深色湿砖层。
```ts
const wave = new FloodWaveSheet({
  zMin: -17.4, zMax: 4.4,
  obstacles: [
    { x: -7.8, z: 0.2, rx: 1.45, rz: 1.45 }, // 战鼓台绕流与撞障白沫
  ],
});
wave.update(dt, {
  frontX: 6.5, eastX: 19.6, crestH: 1.54, tailH: 0.42,
  splitZ: 1.35, splitX: -2.05, splitOpen: 1.0, splitCloseU: 0.0, splitHalfW: 0.72,
  opacity: 0.94,
});
```

### 2. `OvertopWaterCurtain`（垛口连贯台阶水柱 + 落水处连贯白沫圈，1 draw call）
- 垛口之间一列列按 7 cm 分级的竖直水柱自东向西依次漫过城垛、沿 4 级台阶连续下泄至墙顶，落水格四周连出 3～4 格白沫溅开圈（零斜面、零散方块）。
```ts
const curtain = new OvertopWaterCurtain({
  spans: [[-19.8, -9.2], [5.2, 18.4]],
  zEdge: -18.2,
  topY: 1.55,
});
curtain.update(dt, activeWestX, opacity);
```

### 3. `DriftingBrickBatch`（低漂微歪湿砖合批，1 draw call）
- 纯 WebGL1 `Uint16Array` 动态盒批，支持每块微幅偏航与横纵倾角（抬升 ≤ 0.28 m、歪一下、顺水流向西漂移、彼此碰撞分离并缓慢下沉）。
```ts
const bricks = new DriftingBrickBatch(36, 'baimenDriftingBricks');
bricks.reset();
bricks.pushTilted(x, y, z, hx, hy, hz, yaw, rollZ, pitchX, col, topCol, botCol);
bricks.commit();
```

### 4. `WaterSplashSystem`（抛物线水滴/冰缝水柱 + 落水二次涟漪，2 draw calls）
- 发射细颗粒抛物线水花（`emitSplash`）或细水柱（`emitJet`），内置距镜头 `< 1.35 m` 剔除保护，水滴落回 `waterY` 时自动生成八边形扩张涟漪。
```ts
const splash = new WaterSplashSystem(160, 40);
splash.emitJet(fromPos, dirVec, 4, 0.02);
splash.emitSplash(hitPos, { count: 6, speed: 2.6, up: 2.8, waterY: 0.02 });
splash.update(dt);
```

### 5. `IceCrackAndShardSystem`（格子步进发光冰裂 + 半透明棱角冰块，2 draw calls）
- `seedGridCracks` 生成沿格子正交分岔的裂纹网，`setCrackProgress(0..1)` 一格一格亮起往外爬；`burstShards` 迸出全尺寸 ≤ 0.44 m 的半透明棱角晶块，`update(dt, onWaterHit?)` 在抛物线落入水面时触发水花与涟漪并消隐（不在空中乱弹），内置距镜头 `< 1.35 m` 剔除保护。
```ts
const iceFx = new IceCrackAndShardSystem(96, 128);
iceFx.seedGridCracks(centerPos, { cellSize: 0.23, spreadX: 1.65, spreadY: 1.35 });
iceFx.setCrackProgress(0.75, time);
iceFx.burstShards(centerPos, { count: 8, speed: 3.4, up: 3.2, size: 0.11, floorY: 0.02 });
iceFx.update(dt, (x, y, z) => splash.spawnRipple(x, y + 0.02, z, 0.52));
```

---

## 六、画质档位自动缩放
粒子上限、火舌步距、烟块数量、水花/涟漪与地面电弧经 `effectLimit(100) / 100` 缩放；`FloodWaveSheet` 高度场与 `OvertopWaterCurtain` 垛口水柱直接按 `QUALITY.tier` 调整格宽（高档 `0.34 m` / 中档 `0.50 m` / 低档 `0.70 m`），中低档稳定减面降耗时。
