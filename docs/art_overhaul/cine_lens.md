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

## 二、`CineLens` 参数表

| 分组 | 参数名 | 默认值 | 说明 |
|---|---|---|---|
| 总控 | `enabled` | `false` | 总开关；为 `false` 时 `Post` 零开销直通 |
| | `tierOverride` | `'auto'` | `'auto' \| 'high' \| 'mid' \| 'low'`，QA 切档用 |
| 1. 景深与光斑 | `focusDist` | `45` | 焦平面沿镜头视线距离（米）；关键帧可改传 `focusTarget: () => Vector3 \| null` 自动跟焦/移焦 |
| | `aperture` | `0` | 光圈强度（`0` 全清，`0.45` 中，`0.75–0.85` 大，`0.95` 最大） |
| | `focusRange` | `0.14` | 焦内清晰带半宽（相对焦距）；焦内体素零滤波保持硬边 |
| | `maxBlur` | `14.0` | 最大弥散圆半径（按 720p 像素归一化） |
| | `bokehShape` | `0.85` | 光斑形状：`0` 圆角方形 → `1` 八角形 |
| | `bokehRim` | `0.55` | 光斑外环提亮系数（边缘比中心略亮，避免高斯糊团） |
| | `bokehHighlight` | `1.45` | HDR 高光点（火点、灯火、余烬、反光）光斑能量增益 |
| | `nearBoost` | `1.35` | 前景虚化半径倍率（配合近景 CoC 膨胀实现前景虚边漫过清晰后景） |
| 2. 光晕 | `halation` | `0` | 宽范围低强度高光渗出；自动分色——火光暖橙红、雷电冷紫白 |
| | `halationThreshold` | `0.90` | 高光提取阈值（线性 HDR） |
| 3. 横向眩光 | `anamorphic` | `0` | 变形宽银幕细长水平光条（两级级联连续拉伸，无断续点状伪影，仅雷击 1–2 帧触发） |
| | `anamorphicY` | `-1` | 眩光垂直中心门控（`0..1` 屏幕 Y，`-1` 全屏） |
| 4. 曝光适应 | `exposure` | `1.0` | 曝光倍率（`<1` 闪白后压暗爬回，`>1` 破云过曝半拍落回） |
| 5. 热浪 | `heatHaze` | `0` | 近火上方的整数像素格步进扰动（12fps 步进，非平滑水波，仅高档） |
| 6. 冲击波 | `shockX` / `shockY` | `0.5` | 冲击波折射环圆心（归一化屏幕 UV） |
| | `shockRadius` / `shockWidth` / `shockAmp` | `0` / `0.085` / `0` | 扩散半径、环宽、折射推开强度（约推开 1–3px 后回位） |
| 7. 速度模糊 | `speedBlur` | `0` | 四周竖向运动模糊强度（仅高档）；中心区域由 `speedCenterX/Y` 保护保持锐利 |
| 8. 胶片质感 | `grain` / `vignette` / `chroma` | `0` | 12fps 暗多亮少细颗粒 / 极轻四角暗角 / 雷闪 1–2 帧边缘红蓝色差 |
| 9. 电影黑边 | `letterbox` | `0` | `0..1` 上下纯黑电影遮幅（`1.0` 对应上下各 `10.5%` 屏高） |

---

## 三、如何写关键帧与最小调用例子（给关卡线定场镜头用）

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

## 四、三档画质分级、WebGL1 退路与实测 GPU 耗时（1280×720）

| 画质档位 | 自动条件 | 景深与前景漫出 | 光晕 / 眩光 | 热浪 / 速度模糊 | 实测 `CineLens` 耗时（1280×720） |
|---|---|---|---|---|---|
| **高（High / Ultra）** | 桌面默认 + 支持深度贴图 | 半分辨率 CoC + 1/4 分辨率前景膨胀 + **37 抽头 3 环八角/方圆光斑** + 前景虚边漫出 | 完整双色光晕 + 两级连续横向眩光 | 完整开启 | **0.19 ms**（`cine_dof 0.15ms` + `cine_halo 0.03ms` + `cine_finish 0.01ms`；整帧 **1.72 ms**） |
| **中（Mid）** | 中档预设 | 景深抽头减半（**16 抽头 2 环**），**关闭前景膨胀漫出** | 开启 | **关闭** | **0.30 ms**（`cine_dof 0.18ms` + `cine_halo 0.09ms` + `cine_finish 0.03ms`；整帧 **1.50 ms**） |
| **低（Low / WebGL1 无深度）** | 低档预设或无 `WEBGL_depth_texture` | 关闭深度景深，退回 **屏幕上下分带移轴虚化**（中间清晰） | 关闭 | **关闭** | **0.02 ms**（仅 `cine_finish`：曝光、颗粒、黑边、移轴；整帧 **1.73 ms**） |

- **加速段高档实测**（同时开启大光圈景深 + 光晕 + 边缘竖向速度模糊 + 颗粒黑边）：`cine_dof 0.11ms` + `cine_halo 0.02ms` + `cine_finish 0.02ms` = **0.15 ms**（整帧 **0.88 ms**）。
- **着色器与 WebGL1 替身验证**：全部新着色器均为纯 GLSL ES 1.00（无 `dFdx/dFdy`、无实例化依赖、无 MRT）。桌面全着色器 `143/143` 编译通过（`failed: []`）；去掉 `OES_standard_derivatives`、`ANGLE_instanced_arrays`、`OES_texture_float`、`WEBGL_depth_texture` 后模拟微信开发者工具运行，自动退至 `low` 档，`109/109` 着色器编译通过、控制台 **0 报错**。
- **破庙自查调优记录**：
  - 初期两环抽样在大半径（18px）下产生隐约环状条纹，改为 3 环密铺（6+12+18+1）后彻底消除；
  - 初期横向眩光单次大步距（`13.5` 格）在细雷柱上出现一排点状虚影，改为 1/4 屏紧密预拉伸 + 叠加通道二次水平级联拉伸，并限定仅抽取高亮度中性/冷紫白雷芯，呈连续细长水平光条；
  - 定格前景云片仅在深度景深生效（High/Mid）时显示，避免 Low/关闭档下近景体素块生硬挡画面。
