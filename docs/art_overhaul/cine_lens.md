# 电影镜头档（`CineLens`）与一镜到底轨迹（`CineShot`）使用文档

> 设计宗旨：**方块是故意的，镜头是真的。** 把体素世界当成实体微缩模型，用真实电影镜头（大光圈景深、多边形亮边光斑、前景虚化漫出、双色光晕、变形宽银幕横向眩光、曝光适应、热浪、冲击波、速度模糊、12fps 胶片颗粒、轻暗角、色差、电影黑边）去拍摄。
>
> **铁律**：`CineLens` 默认全关（`enabled: false`）；关闭时 `Post.render()` 跳过全部电影镜头 FBO 与着色器，战斗画面与关闭前 **逐像素一致**（实测 `battle_same.png` 最大 RGB 差值 `[0, 0, 0]`）。

---

## 一、核心模块与调试入口

- **光学管线**：`src/present/look/cineLens.ts`（`CINE_LENS` 全局状态 + `CineLensPass` 多通道管线，挂接于 `src/present/look/post.ts`）。
- **一镜到底轨迹**：`src/present/act/cineShot.ts`（`CineShotPlayer`、`sampleCineSpline`、`evalCineLensTimeline`，零首领/房间依赖，任何房间传关键帧即可复用）。
- **控制台调试**：
  - `__dh.cine({ aperture: 0.85, focusDist: 24, halation: 0.6, letterbox: 1 })`：即时开关并调节任意单项参数。
  - `__dh.cine(false)`：在演出期间强制关闭（方便 A/B 对比）。
  - `__dh.cine(null)`：清除调试覆盖并归零全关。

---

## 二、镜头档用法五条铁律（后续所有演出强制遵守）

> 镜头不是「开了就对」。每一镜下参数前必须先回答三件事：**主体是谁、虚掉的是什么、这一镜要让人看到什么。**

1. **主体永远清楚**：石台、岩柱、台上角色等主体像素必须 100% 落在零弥散圆清晰带内，逐像素保持硬边体素锐度，绝不允许因为主体有纵深就把近半边或中段虚掉。
2. **对焦是一段范围（`[focusNear, focusFar]` / `focusBox`）**：优先在关键帧里传世界空间包围盒 `focusBox`（自动沿镜头视线投影并前后各留约 10% 余量），或显式指定 `focusNear` / `focusFar`；镜头推拉移动时清晰范围跟着主体走，虚的只允许是明显在它前面与明显在它后面的东西。
3. **每一镜虚多少要有理由（`bgScale` 分镜控制）**：背景虚到「还认得出是什么」为止，虚化是为了托出主体，不是把景抹成雾。例如近景残殿用中等背景虚化（`bgScale ≈ 0.65`）、加速段火海用中等偏轻（`bgScale ≈ 0.32`，火线成暖光斑但田块河流走向仍可辨）、穿云保留云层层次（`bgScale ≈ 0.06`）、大远景定格背景几乎不虚（`bgScale = 0.0`，只让贴镜头的前景云絮虚成大块影子）。
4. **发光体（雷电、电弧、杖头光）在景深之后画**：通过 `registerPostDofLayer(mesh)` 注册到 `POST_DOF_EMISSIVES`，在景深通道写回世界缓冲之后、保留原硬件深度缓冲的前提下做深度裁剪补绘（并暂置 `scene.background = null` 防清屏），再进入辉光与双色光晕/横向眩光通道——细亮雷纹永不被景深抹没。
5. **光晕只给真正的光源**：高光提取按 HDR 峰值与光谱门控严格限定于火、余烬、村舍灯、雷电与被雷照亮的云芯；受光的石头、米色屋面、云的亮面一律不晕。桥段期间同步收起喊话气泡、血条、伤害数字与遮挡红线描边，黑边高度不超过屏高 9%（当前 `7.5%`）并确保主体与主角完整落在黑边之间。

---

## 三、`CineLens` 参数表

| 分组 | 参数名 | 默认值 | 说明 |
|---|---|---|---|
| 总控 | `enabled` | `false` | 总开关；为 `false` 时 `Post` 零开销直通 |
| | `tierOverride` | `'auto'` | `'auto' \| 'high' \| 'mid' \| 'low'`，QA 切档用 |
| 1. 景深与光斑 | `focusNear` / `focusFar` | `0` / `0` | 焦内清晰带近端/远端（米）；`focusFar > focusNear > 0` 时区间内 CoC 恒为 0；关键帧推荐传 `focusBox` 自动投影 |
| | `focusDist` / `focusRange` | `45` / `0.14` | 单点对焦回退参数（调试 `__dh.cine({ focusDist })` 或未设范围时生效） |
| | `aperture` | `0` | 光圈强度（`0` 全清，`0.62` 中，`0.78–0.86` 大） |
| | `bgScale` | `1.0` | 分镜背景虚化系数（`0` 大远景不虚、`0.32` 中等偏轻、`0.65` 中、`1.0` 全开） |
| | `maxBlur` | `14.0` | 最大弥散圆半径（按 720p 像素归一化） |
| | `bokehShape` | `0.85` | 光斑形状：`0` 圆角方形 → `1` 八角形（IGN 每像素旋转黄金角盘 + 焦外 3×3 邻域门控微平滑，零横条纹） |
| | `bokehRim` | `0.55` | 光斑外环提亮系数（边缘比中心略亮，避免高斯糊团） |
| | `bokehHighlight` | `1.45` | HDR 高光点（村舍灯、余烬、飞星、火线前沿）光斑能量增益 |
| | `nearBoost` | `1.35` | 前景虚化半径倍率（配合近景 CoC 膨胀实现前景虚边漫过清晰主体） |
| 2. 光晕 | `halation` | `0` | 宽范围低强度双色高光渗出（仅真光源：火暖橙红、雷冷紫白；过滤受光漫反射表面） |
| | `halationThreshold` | `1.35` | 真光源高光提取门槛（线性 HDR） |
| 3. 横向眩光 | `anamorphic` | `0` | 变形宽银幕细长水平光条（两级级联连续拉伸，仅雷电白紫芯 1–2 帧触发） |
| | `anamorphicY` | `-1` | 眩光垂直中心门控（`0..1` 屏幕 Y，`-1` 全屏） |
| 4. 曝光适应 | `exposure` | `1.0` | 曝光倍率（`<1` 闪白后压暗爬回，`>1` 破云过曝半拍落回） |
| 5. 热浪 | `heatHaze` | `0` | 近火上方的整数像素格步进扰动（12fps 步进，非平滑水波，仅高档） |
| 6. 冲击波 | `shockX` / `shockY` | `0.5` | 冲击波折射环圆心（归一化屏幕 UV） |
| | `shockRadius` / `shockWidth` / `shockAmp` | `0` / `0.085` / `0` | 扩散半径、环宽、折射推开强度（约推开 1–3px 后回位） |
| 7. 速度模糊 | `speedBlur` | `0` | 四周竖向运动模糊强度（仅高档）；中心区域由 `speedCenterX/Y` 保护保持锐利 |
| 8. 胶片质感 | `grain` / `vignette` / `chroma` | `0` | 12fps 暗多亮少细颗粒 / 极轻四角暗角 / 雷闪 1–2 帧边缘红蓝色差 |
| 9. 电影黑边 | `letterbox` | `0` | `0..1` 上下纯黑电影遮幅（`1.0` 对应上下各 `7.5%` 屏高，≤ 9%） |

---

## 四、如何写关键帧与最小调用例子（给关卡线定场镜头用）

`CineShotPlayer` 使用单调安全 C1 连续 Catmull-Rom / 三次 Hermite 样条插值 `base` / `look` / `fov`（零硬切、零横滚、定格点零过冲），并与 `CineLens` 共享同一时钟；`base` / `look` / `fov` 支持 `'start'`（起拍机位）和 `'normal'`（实时战斗镜头），跳过或播完自动归零 `CINE_LENS`。

```ts
import { CineShotPlayer, type CineShotKnot } from './cineShot';

// 标杆图「第一次进场的定场镜头」最小调用例子（低机位全景一镜落回战斗镜头）
const establishingShot = new CineShotPlayer();

const knots: CineShotKnot[] = [
  {
    t: 0.0,
    base: [0, 3.6, 26],
    look: [0, 4.2, -18],
    fov: 34,
    hold: true,
    lens: { focusDist: 32, aperture: 0.72, halation: 0.45, grain: 0.20, vignette: 0.20, letterbox: 1.0 },
  },
  {
    t: 1.6,
    base: [2, 6.2, 22],
    look: [0, 2.8, -10],
    fov: 38,
    lens: { focusDist: 24, aperture: 0.55, halation: 0.35, letterbox: 1.0 },
  },
  {
    t: 2.8,
    base: 'normal',
    look: 'normal',
    fov: 'normal',
    hold: true,
    lens: { aperture: 0, halation: 0, grain: 0, vignette: 0, letterbox: 0 },
  },
];

// 进房时启动；任意瞬间可传 impulses（shockwave / flare / exposure）
establishingShot.start(knots, { skipAfter: 0.3, onFinish: () => { /* 恢复 HUD */ } });

// 每帧 update(dt, skipPressed)，在房间 camPose(normal) 里返回 establishingShot.camPose(normal)
```

---

## 五、三档画质分级、WebGL1 退路与实测 GPU 耗时（1280×720）

| 画质档位 | 自动条件 | 景深与前景漫出 | 光晕 / 眩光 | 热浪 / 速度模糊 | 实测 `CineLens` 耗时（1280×720） |
|---|---|---|---|---|---|
| **高（High / Ultra）** | 桌面默认 + 支持深度贴图 | 半分辨率 CoC + 1/4 屏前景膨胀 + **40 抽头 IGN 旋转黄金角八角/方圆光斑** + 焦外门控 3×3 微平滑 + 景深后雷电层 | 真光源双色光晕 + 两级连续横向眩光 | 完整开启 | **0.16 ms**（`cine_dof 0.06ms` + `cine_halo 0.06ms` + `cine_finish 0.04ms`；整帧 **1.17 ms**） |
| **中（Mid）** | 中档预设 | **18 抽头 IGN 旋转光斑**，**关闭前景膨胀漫出与焦外微平滑** | 开启 | **关闭** | **0.19 ms**（`cine_dof 0.13ms` + `cine_halo 0.02ms` + `cine_finish 0.04ms`；整帧 **1.26 ms**） |
| **低（Low / WebGL1 无深度）** | 低档预设或无 `WEBGL_depth_texture` | 关闭深度景深，退回 **屏幕上下分带移轴虚化**（中间清晰） | 关闭 | **关闭** | **0.02 ms**（仅 `cine_finish`：曝光、颗粒、黑边、移轴；整帧 **1.14 ms**） |

- **着色器与 WebGL1 验证**：全部新着色器均为纯 GLSL ES 1.00（无 `dFdx/dFdy`、无实例化依赖、无 MRT）。桌面全着色器 `133/133` 编译通过（`failed: []`）；缺少 `WEBGL_depth_texture` 时 `effectiveTier()` 自动退至 `low` 档零报错。
- **13e2 实拍调优记录**：
  - 将单点对焦升级为 `[focusNear, focusFar]` 清晰区间（配合 `focusBox` 自动投影主体包围盒 +10% 余量）及分镜 `bgScale`，五镜主体 2× 放大与关闭时逐像素同锐；
  - 将 `LightningSystem` 挂入 `POST_DOF_EMISSIVES`，在景深后以原场景硬件深度补绘并暂置 `scene.background = null`，彻底解决细雷折线被景深抹掉的问题；
  - 将 `DOF_BOKEH_FS` 改为 IGN 每像素旋转黄金角盘 + 焦外 3×3 邻域门控微平滑，彻底消除虚化横条纹与拖痕，并提升村舍灯火/余烬/火星 HDR 亮度形成清晰八角光斑；
  - 桥段期间统一收起 `barks` 喊话气泡、敌方血条、`popPix` 伤害数字与 `seeThrough` 红色遮挡描边，黑边收窄至 `7.5%` 并微调预兆注视点使主角全身完整留在黑边之内。
  - **13h 收尾**：`upgradeWebGL2Shaders(renderer)` 在 WebGL2 下将 `nearMat / bokehMat / haloBlurMat / haloAddMat` 升格为 `GLSL3` `textureLod(..., 0.0)`，彻底消除 D3D11/ANGLE 下的 `warning X3595` 着色器警告（WebGL1 原样回退 GLSL ES 1.00）；微调 `halo` 冷光增幅并配合仅在 `CINE_LENS.isActive()` 时挂载的 2 片柔边前景虚云，关闭镜头时零额外改动。
