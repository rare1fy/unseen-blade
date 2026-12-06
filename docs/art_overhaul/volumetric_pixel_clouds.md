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
| `0`（地面/攀升/穿云） | **悬垂鼓包云底 + 三层离散胞元云絮 + 定向云内闪电 + 破云天光** | 进云前由宏观大鼓包 + 台顶悬垂云囊压下（鼓包间留缝，石台先钻入主囊）；云内完全放弃均匀雾墙，改用三层 12 fps 向下刷过的离散 3D 胞元云团 `evalPuffLayer`（近景大而快、中景适中、深处慢速暗鼓包，仅用最暗 4 级 `P0–P3`）；`7.5 s` 左上深处定向冷紫白雷芯照亮后台云团、石台呈深靛剪影配朝光侧冷边光（1–2 帧亮→第 3 帧缝隙余光→暗回）；`7.9 s` 出云由顶部分开云包、漏下斜向天光束并勾出 1–2 px 玫瑰金云顶轮廓 |
| `1`（高空定格 `Hero Hold`） | **低位云海 + 柱身顶起云浪 + 右下火海破洞 + 右上主云塔 + 左后冷浅远山** | 云海压低至 `CLOUD_HOLD_Y = -52 m`（不动镜头关键帧，让约 36–40 m 雕塑岩柱从云海长长戳出），柱身四周加入不对称顶起云浪领口 `collarWave`；右下破洞对齐低位云海直透 `-74 m` 活体火海；右上主峰与左后两座更小更浅更冷的远景云山（按 `p.z < -172 m` 无点阵平滑提浅偏冷）保持完整天际构图 |
| `2`（云顶二阶段战斗） | **鼓包云海顶面 + 3–4 处斜切火海破洞 + 台外落雷内照** | 抬升云海至 `CLOUD_TOP_SETTLE_Y = -4.2 m` 紧贴断墙根（`terraceClear` 14.3–16.5 m），`sampleCloud` 与 `sampleCloudFast` 共享多频云顶高度场 `p2SeaCrest(xz)` 呈现清晰受光浅/背光深云顶鼓包与单向东流；破洞沿俯视视线斜切 `p2MinRift(p)` 并配预量化琥珀暖边，直透下方 `y = -44 m` 活体火海；台外落雷调用 `triggerP2CloudBolt()` 从云海内部预量化点亮该片云 |

> **HLSL/FXC 首次编译优化**：阴影步进与内部雷光吸收采用独立的轻量函数 `sampleCloudFast(p)`（仅保留宏观包络 + 单倍频 `vnoise3`），把 Windows D3D11 ANGLE/FXC 冷编译时间从约 95–100 秒压低至 **< 4 秒**，同时保持与全密度场一致的立体折光与菜花明暗。

---

## 三、像素量化与云着色四条铁律（后续 8 间首领房强制遵循）

> **踩坑总结**：若把 4×4 Bayer 抖动直接塞进光行进起始步长 `t`，且只在 5 个大跨度色阶或量化后再叠加白/橙点阵，会把云面和闪电打成「电视雪花」和「撒沙子」。后续所有房间复用体积云时，必须严格遵守以下四条规矩：

1. **色阶要多（常规云 ≥ 8 级，含雷芯共 11 级）**：
   - 采用统一冷靛紫→薰衣草→冷紫白 11 级色板（`P0..P10`，针对 ACES + 敦煌偏色校准）：常规雷云占满 `P0..P7` 整整 **8 级**（相邻级线性亮度比约 1.3×，明度差极小、零生硬跳阶），闪电高亮平滑推入 `P8..P10`（冷紫白 `#c9c4f0`，绝不发米发白）。
   - 远景云山（如 `p.z < -172 m`）直接平滑提亮偏冷，**禁止**对远景深度或大色差做满屏 `step(b, ...)` 棋盘格点阵。
2. **过渡带要窄（`w ≈ 0.30`）且光行进零 Bayer 抖动**：
   - 光行进起始点固定为 `t = tStart + stepLen * 0.5`（杜绝把 4×4 空间纹路注入密度/光照累积）。
   - 量化统一使用 `floor(v * N + 0.5 + (bayer - 0.5) * w)`，`w = 0.30`（`w = 1` 是满屏麻点，`w = 0` 是硬色带）：每级内部约 70% 为干净平色块，仅在阈值交界处留 2–3 个云像素宽的窄点阵，且相邻两色接近，缩半看是柔顺分层色块。
3. **所有光都在量化之前加**：
   - 云内闪电（`boltSoft`）、火海暖底映（`warmVal`）、破云天光（`breakVal`）必须先累加到连续亮度 `vTotal` 再做一次量化，**严禁在量化后另叠一层白点或橙点**。被闪电照亮的云塔整体往亮色阶平移，3D 菜花暗缝与层次完整保留。
4. **边光是连续细线，不是散点**：
   - 云顶朝向黄昏天光/破云天缝的轮廓光禁止使用 Bayer 散点阈值；通过光行进首段掠射轮廓检测 + `COMP_FS` 上邻空域 1–2 px 轮廓判定，只在受光顶缘勾出 **1–2 个云像素粗的连续琥珀/玫瑰金细线**，云体内部与背光面零橙色散点。
- **硬件像素格与 12 fps 步进**：低分辨率 `cloudRt` 强制 `THREE.NearestFilter`（高档 `1/2` 分辨率 `640×360`、中档 `1/4` 分辨率 `320×180`），云层漂移、穿云云絮下刷与火海脉动统一锁定 12 fps，与体素火焰 `Blaze` 节拍一致。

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
| **高档（High / Ultra）** | 桌面默认 + 支持 `WEBGL_depth_texture` | `1/2`（`640×360`） | 48 步 / 2 tap | 远景 4 层地平线环常驻（远山、云山、雨幕、薄雾） | **0.58 ms（二阶段） / 1.29 ms（Hero Hold，整帧 2.54 ms）** |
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
5. **13h 收尾补充**：
   - **Hero Hold 暖琥珀火洞与云底反光**：提高 `sampleWarmPalette` 橙金饱和度并在 `CLOUD_FS` Mode 1 增强火洞坑壁暖映与洞口正上方云底暖反光（`canopyUnderWarm`），配合 `fireSeaSim.ts` 坑底高亮火线与全洞口覆盖点火。
   - **低画质二阶段云海退路**：`pixelSkyCards.ts` 补齐 `buildP2SeaAtlas()`（`256×256` `NearestFilter` 俯视云顶 + 曲线火河破洞），低档二阶段台外以两层 12 fps 东漂像素云片与 3 处不同旋转火洞铺满云海，零纯蓝漏底。
