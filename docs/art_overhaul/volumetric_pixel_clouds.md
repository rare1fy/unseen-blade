# 像素量化体积云系统设计说明（`VolumetricCloudSystem` + `PixelSkyCardRing`）

> 适用范围：`hj_boss_temple` 已实装验证；其余 8 个首领房（及大场景室外房）可直接复用本套体积云 + 程序像素云片方案，**零改动 `skyDome.ts`**，不挂载的房间 **0 GPU 开销**。

---

## 一、渲染管线与挂载点（`src/present/look/volumetricClouds.ts` & `post.ts`）

- 全局单点挂钩 `VOLUMETRIC_SKY`（通过 `setVolumetricSky(sys | null)` 注册/注销），仅在开启的房间内于 `post.ts` 中主场景 `r.render(scene, camera)` 之后、最终 ACES/敦煌调色（`final`）之前执行，并用 `gpuMark('clouds')` 单独记账 GPU 耗时。
- 全部着色器使用纯 **GLSL ES 1.00**（WebGL1 / WebGL2 通用，零 3D 纹理、固定循环上限、纯 ALU 3D 噪声），并在主场景 `targetRt`（MSAA `depthTexture`）解析完成后读取场景深度，**完整复用后续 ACES 色调映射、敦煌偏色、屏幕闪光与体素轮廓描边**：
  1. **Pass 2a（`SKY_FS`）**：在 `z = 0.99999`、`depthTest: true` 下直接绘制到 `post.rt` 远端，输出清晰的黄昏玫瑰金窄条（`#c98a6a`）+ 5 级分层静谧靛蓝夜空 + 像素星点，彻底消除远景天际锯齿拉丝，同时绝不改动公共 `skyDome.ts`。
  2. **Pass 1（`CLOUD_FS` → 低分辨率 `cloudRt`，`NearestFilter`）**：读取 `post.rt.depthTexture` 做 5 点 `min-cross` 深度裁剪（确保云不吞前景体素边缘），沿视线做像素格锁定的 Bayer 抖动起始步进光行进，输出预乘色与遮罩至 `cloudRt`。
  3. **Pass 2b（`COMP_FS` → `post.rt`）**：采用预乘混合（`SRC_ALPHA = ONE, DST_ALPHA = ONE_MINUS_SRC_ALPHA`，颜色 `ONE, ONE_MINUS_SRC_ALPHA`）合成回 `post.rt`，同时通过 `alpha = 0` 保护主场景体素轮廓通道（`rt.alpha`），避免给空气云加黑描边。

---

## 二、三维密度场定义（`sampleCloud` & `sampleCloudFast`）

采用纯程序 3D 噪声（`vnoise3` + 3 倍频 `billowFbm`，每层 `abs(n * 2 - 1)` 反褶皱形成菜花鼓包），按 `uMode` 支持三种典型空间构型：

| 模式 `uMode` | 构型描述 | 关键几何参数 |
|---|---|---|
| `0`（地面/攀升/穿云） | **平底积雨云墙 + 悬垂乳状云底 + 暗调不规则穿云介质** | 锐利平云底 `botCut = smoothstep(-mam, 2.0, h)` 叠加乳状云垂包；后方 6 座多峰积雨云塔（`evalCumulonimbus`）；穿云段（`6.9–8.3 s`）去除了硬边界圆洞与追光泡，改以多频非对称噪声在相机至石台视线间做不规则变薄（`sightClear`），云内以深靛紫暗调与快速距离衰减为主，仅在闪电 1–2 帧从左上深处定向照亮附近云絮，末段由 `uBreakout` 透出头顶玫瑰金天光后冲出云顶 |
| `1`（高空定格 `Hero Hold`） | **起伏云海 + 右下破洞 + 右上巨型主云塔 + 左后远景小云山** | 底层起伏云海（双频 2D 波浪 `wave` + 岩柱领口避让 + 右下不规则火海破洞及边缘隆起 `rimBump`）；保留右上主峰（高 82 m）与左上引雷云砧，左后方远距（`z = -214 / -236 m`）新增 2 座更小更浅更冷的远景云山（`tFarL1 / tFarL2`）与低远云线（`farLine`），云塔间透出玫瑰金天光建立大纵深 |
| `2`（云顶二阶段战斗） | **鼓包云海顶面 + 3–4 处斜切火海破洞 + 台外落雷内照** | 抬升云海至 `CLOUD_TOP_SETTLE_Y = -4.2 m` 紧贴断墙根（`terraceClear` 14.3–16.5 m），`sampleCloud` 与 `sampleCloudFast` 共享多频云顶高度场 `p2SeaCrest(xz)` 呈现清晰受光浅/背光深云顶鼓包与单向东流；破洞沿俯视视线斜切 `p2MinRift(p)` 并配琥珀金边，直透下方 `y = -44 m` 活体火海；台外落雷调用 `triggerP2CloudBolt()` 从云海内部照亮该片云 |

> **HLSL/FXC 首次编译优化**：阴影步进与内部雷光吸收采用独立的轻量函数 `sampleCloudFast(p)`（仅保留宏观包络 + 单倍频 `vnoise3`），把 Windows D3D11 ANGLE/FXC 冷编译时间从约 95–100 秒压低至 **< 4 秒**，同时保持与全密度场一致的立体折光与菜花明暗。

---

## 三、像素量化与时间步进

- **硬件像素格分辨率**：低分辨率 `cloudRt` 强制 `THREE.NearestFilter`（关闭 mipmap），高档 `1/2` 分辨率（`640×360`）、中档 `1/4` 分辨率（`320×180`），上采样即产生整齐硬像素块，零平滑双线性发糊。
- **超窄 Bayer 交界带（`quantBayer`）**：4×4 Bayer 点阵收窄至色阶交界的窄带 `[0.44, 0.56]`（仅约 2 px 宽），色阶内部保持干净平色，外缘透明过渡亦收窄至 `[0.24, 0.40]`，彻底消除大面积麻点感。
- **6 级冷靛紫主色板**（针对 ACES + 敦煌偏色重新压顶校准，避免高亮云顶跨入米白阈值）：
  - `P0 (0.011, 0.010, 0.038)` → `P1 (0.020, 0.018, 0.066)` → `P2 (0.036, 0.032, 0.105)` → `P3 (0.058, 0.054, 0.155)` → `P4 (0.086, 0.082, 0.212)` → `P5 (0.118, 0.114, 0.268)` 亮冷薰衣草云顶；暖底映扩展至 4 级（`W1..W4`）。
- **12 fps 步进节拍**：云层漂移时间 `uStepTime = floor(t * 12) / 12`、火光底映脉动 `uFirePulse` 及程序像素云片漂移均锁定 12 fps，与体素火焰 `Blaze` 和角色动画步进一致，杜绝半透明丝滑漂移导致的画风割裂。

---

## 四、四重光照与「云内闪雷」

1. **前左上主光 Beer-Lambert 自阴影**：主光方向 `normalize(-0.46, 0.74, +0.38)`（带 `+Z` 确保面朝镜头的菜花瓣立体受光），沿主光做 2 次步进（高档 2 tap / 中档 1 tap）计算透射率 `exp(-shAcc * 1.70)` 并叠高度抬升 `heightLift`。
2. **黄昏玫瑰金顶缘轮廓光**：仅亲吻穿云后稀薄的高空云砧顶缘（`uDuskRim` + Bayer 阈值化）。
3. **火海 3 级暖底映**：根据云底相对火海高度 `yFall` 与火洞距离 `fireZone`，将云腹与破洞边缘量化为 3 级玫瑰紫→琥珀金（`#6e4c64 → #b9714e → #d99a5b`），并随 12 fps 火脉轻闪。
4. **最多 4 盏云内雷击点光（`flashAt(x, y, z, power, radius, life)`）**：
   - 点光源置于云体**内部**，每步计算 `1 / (1 + (d²/r²) * 2.1)` 距离衰减与中点吸收 `exp(-sampleCloudFast(mid) * 2.15)`，再叠加薄嵴透光项 `ridgeGlow` 与软肩 `1 - exp(-boltVal * 1.15)`。
   - 量化为 4 级冷紫白（最高级 `#c9c4f0` 附近），自然呈现「**光从云肚子里透出来、外侧厚鼓包保留暗剪影**」的 3D 体积感，绝非平贴白圆斑；衰减期（0.24–0.38 s）余光在云缝间渐暗。

---

## 五、三档画质分级与退路

| 画质档位 | 自动判定条件 | 体积云 `cloudRt` | 光行进步数 / 阴影 | 程序像素云片 `PixelSkyCardRing` | 实测 `clouds` 耗时（1280×720） |
|---|---|---|---|---|---|
| **高档（High / Ultra）** | 桌面默认 + 支持 `WEBGL_depth_texture` | `1/2`（`640×360`） | 48 步 / 2 tap | 远景 4 层地平线环常驻（远山、云山、雨幕、薄雾） | **0.58 ms（二阶段） / 0.70 ms（Hero Hold）** |
| **中档（Mid）** | 低 DPR / 中档预设 / 可手动切换 | `1/4`（`320×180`） | 24 步 / 1 tap | 远景 4 层地平线环常驻 | 约高档 35%–45% |
| **低档（Low）** | 移动端 / 无深度贴图 / 低档预设 | 关闭（**0 ms**） | — | 远景环 + 完整中近景像素云山、云海、云内独立闪雷层与穿云像素云团（**零灰体素方块**） | **0.00 ms**（仅普通像素片 draw） |

### 程序像素云片图集（`src/present/look/pixelSkyCards.ts`）
- 启动时在 CPU 一次性程序绘制单张 `512×512` 整数像素图集（`NearestFilter`、硬 Alpha 边、零平滑模糊）：
  - 积雨云山 A / B（重叠圆形菜花弧瓣 + 4×4 Bayer 窄过渡 + 上缘亮边）
  - 配套独立 **云内雷芯图**（内缩 4 px 暗边，闪雷时以 `AdditiveBlending` 叠在云山内部点亮）
  - 远景低云带（带柔和琥珀底映）、穿云单朵云团、Bayer 抖动薄雾带、1 px 斜向像素雨幕、双层远景像素山影。

---

## 六、其余 8 个首领房接入指南

1. **挂载**：在首领房 setpiece 构造函数中创建 `new VolumetricCloudSystem()` 并调用 `setVolumetricSky(this.volClouds)`；在 `dispose()` 中调用 `this.volClouds.dispose()`（自动注销 `VOLUMETRIC_SKY`）。
2. **配合远景片**：按需挂载 `new PixelSkyCardRing()`，并将房间基础 `Mood.skyStyle.voxClouds` 设为 `0` 避免与旧体素云片重叠；每帧根据 `!volClouds.isVolumetricActive()` 切换 `skyCards.setLowFallback(...)`。
3. **调参接口**：每帧写入 `volClouds.cfg`（`mode`、`cloudY`、`fireSeaY`、`fireGlow`、`duskRim`、`skyMood`、`stars`、`punchAmt`、`opacity`）并调用 `volClouds.update(dt)`；闪电/技能爆发时调用 `volClouds.flashAt(x, y, z, power, radius, life)` 即刻从云内照亮。
4. **QA 调试口**：可通过 `volClouds.cfg.tierOverride = 'high' | 'mid' | 'low' | 'auto'` 在任意桌面设备直接验证三档退路。
