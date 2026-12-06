# 天空与远景重做说明（Task 6 · `art-sky`）

> 分支：`feat/art-sky`  
> 目标：把据点、序章与南北九关共 11 处场景的天空与远景系统性地重构为纯像素 / 体素风 360° 全景体系，让低机位镜头（大招收招定格、Boss 登场、剧情过场、自由环视）在任意朝向都具备清晰的三层远景纵深与高辨识度天色，同时保证正常俯视战斗可读性与性能几乎不受影响。

---

## 一、核心架构

### 1. 分层像素天空球 + 3D 体素云带（`src/present/look/skyDome.ts`）
- **6 阶纯像素水平色带**：在 `280 × 1024` 角度像素网格上按阶梯分带，带与带之间仅做 1 像素级有序 Bayer 抖动过渡，完全消除平滑渐变与杂乱噪点。兼容 WebGL1 与 ES2015。
- **像素日月与星辰**：支持 `moon`（像素圆盘 + 二阶月晕 + 月海纹）、`sun`（阶梯暖阳）、`haze`（雨雾/毒雾中隐约方形苍日）、`none` 四类天体；夜空稀疏像素星点仅在非暴雨/非厚云区出现，并完整保留 `opening.ts`/`title.ts` 所需的 legacy uniform（`uTop/uMid/uHor/uMoonCol/uMoonDir/uTint`）。
- **两层像素云带 + 洛阳低垂煤烟穹顶**：近地平线云底受天边余晖/火光染色；洛阳独有 `sootCanopy` 暗烟幕顶。
- **3D 体素云带（`voxelClouds`）**：单 draw call（约 624 三角面）的阶梯体素云环，随相机 XZ 跟随，**在正常俯视战斗机位（`camera.position.y >= 10.5`）自动隐藏（0 开销）**，仅在低机位镜头可见。

### 2. 三层 360° 远景全景环（`src/present/scenes/farHorizon.ts`）
- **零碰撞、零阴影、零 `VoxWorld` 膨胀**：直接以体素方块批次合并为 1 个不透明远景网格（`farHorizon_*`）、1 个自发光点缀网格（`farHorizonGlow_*`，`toneMapped: true` 防止高光冲白）和可选 1 个动画升腾体素烟柱网格（`farSmoke`），共计 **2～3 draw calls**。
- **三层景深 + 阶梯色雾**：远景网格关闭全局 `FogExp2`（`fog: false`），改按层混入阶梯雾色，彻底根治旧版巨型远景墙在雾中糊成平片的问题：
  - **外围封边地/水圈**（`r = 64..215m`）：360° 封死世界边缘，任意偏航角都不会露黑底或虚空。
  - **第一层近中景**（`r = 22..44m`，`fogT ≈ 0.18`）：竹林/枯树/船柱/寨栅/城墙段/宅院檐角。
  - **第二层核心地标**（`r = 50..92m`，`fogT ≈ 0.44`）：望楼、战船桅帆、洛阳残宫高阙、下邳水关垛墙、崔府重院飞檐、函谷攀山长城与火把长龙、铁甲军寨锻炉烟囱等。
  - **第三层远山/天际轮廓**（`r = 115..166m`，`fogT ≈ 0.70`）：纯横竖阶梯体素山脊、嵩山连峰、江岸火线、函谷雪顶高岳。
- **自动挂载与 `ly_mint` 零侵入继承**：通过 `src/present/asm/assemble.ts` 的 `decorate(c)` 与 `src/present/act/hideout.ts` 统一挂载；**未修改 `ly_mint.ts` 任何代码**，`ly_mint` 在拼装或解包加载时自动继承洛阳余烬天空样式（`LY_SKY_STYLE`）与三层洛阳远景。

### 3. 旧版巨型挡空平板清理 + 低机位清晰度与取景微调
- 清理 `hj_village / hj_field / hj_temple / ly_common / xp_infill / wl_infill / cx_infill / north_far` 中 `h = 150..248` 的巨型贴近平板块（旧版在低机位下会被雾糊成挡住整片天空的灰墙）。
- `src/present/look/post.ts`：仅在 `camera.position.y < 8.0` 时平滑削减 `cHaze`（最多 -68%）与 `dhSkyTint`（最多 -65%），俯视战斗机位（`y ≈ 16`）完全不变。
- `src/present/look/styleRig.ts`：收窄 `skyTopMix / skyHorMix` 覆写幅度，避免各关天色被统一滤镜拉成同一灰调。
- `src/present/act/show.ts`（`ultFramePick`）与 `src/present/act/cutscenes.ts`（`bossIntroShots`）：在不改变任何遮挡/碰撞检测逻辑的前提下，优先偏向各关最具代表性的风景朝向（`scenicBearingOf`）。

---

## 二、11 处场景天空与远景设定一览

| 地点 | 代码标识 | 天空与天色阶梯 | 天体 / 天气 | 三层核心远景地标 | 推荐风景向 |
| --- | --- | --- | --- | --- | --- |
| 据点·断碑古窑 | `hideout` | 暮雨暖赭地平 → 铅灰雨云顶 | 隐日暖晕 / 暮雨 | 翠竹、村瓦、远窑烟柱、嵩山阶梯山脊 | 北偏东 |
| 序章·许都雪夜 | `prologue` | 极暗玄靛雪夜 → 冷蓝地平 | 孤月 / 飞雪 | 雪压松林、高耸许都宫阙与零星暖窗、雪山剪影 | 正北 |
| 南一·黄巾残村 | `hj` | 暖橙金暮 → 尘赭天顶 | 落日暖晕 / 浅云 | 荒村矮屋与黄幡、残塔烽烟、中岳山脊 | 正北偏东 |
| 南二·洛阳余烬 | `ly` | 暗煤烟穹顶 → 炽红火烧云底 | 遮蔽无月 / 余烬烟柱 | 焦黑废屋、高耸残宫重阙与火光窗洞、升腾黑烟柱 | 正北 |
| 南三·下邳寒沼 | `xp` | 铅青湿雾 → 苍白冷天边 | 雾中苍日 / 冷雨 | 湿洼柳岸、水城箭楼与冷白窗格、寒岭雾山 | 北偏东 |
| 南四·乌林江夜 | `wl` / `wl_camp` | 墨蓝江夜 → 暗红火映云底 | 满月 / 江风火烟 | 铁锁战船桅杆与旗幡、升腾橘红火烟、对岸赤红火线 | 北偏西 |
| 南五·崔府雪夜 | `cx` | 冷墨深蓝 → 银灰雪云 | 寒月 / 细雪 | 月影青瓦围墙、重重深宅飞檐与暖黄灯窗、远城轮廓 | 正北偏西 |
| 北一·荒驿官道 | `nr1` | 苍白铅黄风沙天 → 枯土色地平 | 昏白淡日 / 荒风 | 枯木官道、古驿望楼与烽燧轻烟、苍莽黄土原岭 | 正北 |
| 北二·毒雾药坞 | `nr2` | 病态墨绿毒穹 → 幽绿瘴气天边 | 瘴雾苍日 / 毒瘴 | 药坞竹篱、炼丹高烟囱与翠绿毒烟柱、幽绿山影 | 正北 |
| 北三·铁甲军寨 | `nr3` | 暗铁墨穹 → 暗红炉光映云底 | 寒月隐云 / 火星黑烟 | 木栅营垒、望楼与咆哮锻炉烟囱、暗红营火群、玄铁山壁 | 北偏东 |
| 北四·函谷雪关 | `nr4` | 清冷靛蓝雪夜 → 冰青天际 | 皓月 / 飞雪 | 雪松与关堡、攀山蛇行长城与 28 盏暖橘火把长龙、高耸雪顶雄峰 | 正北 |

---

## 三、俯视战斗性能对照表（改造前基线 vs 新增远景实际开销）

说明：
- 俯视战斗机位（`camera.position.y >= 10.5`）下，`skyDome` 与原天空球 1:1 替换（**+0 draw calls / +0 tris**），`voxelClouds` 自动隐藏（**+0 draw calls / +0 tris**）；仅 `farHorizon`（含发光层与可选烟柱）产生固定增量，且旧版 `addMass` 巨型平板删除后还回收了一部分体素面片。
- 低机位镜头（`camera.position.y < 10.5`）额外显示 3D 体素云带（**+1 draw call / +624 tris**），所有场景依然严格低于 **+10%** 预算上限。

| 场景（代表房间） | 改造前俯视基线（calls / tris） | 新增 `farHorizon` 实测（calls / tris） | Draw Call 增量占比 | 三角面增量占比 | 是否满足 <= +10% |
| --- | --- | --- | --- | --- | --- |
| 据点（`yard`） | 92 / 153,456 | +3 / +1,846 | +3.3% | +1.2% | 通过 |
| 序章（`pro_bridge`） | 108 / 133,598 | +2 / +3,238 | +1.9% | +2.4% | 通过 |
| 南一·黄巾（`crossroads`） | 82 / 148,144 | +3 / +2,060 | +3.7% | +1.4% | 通过 |
| 南二·洛阳（`bronze_street`） | 59 / 96,142 | +3 / +3,822 | +5.1% | +4.0% | 通过 |
| 南三·下邳（`xp_ferry`） | 73 / 99,670 | +2 / +2,958 | +2.7% | +3.0% | 通过 |
| 南四·乌林（`wl_chains`） | 64 / 91,476 | +3 / +4,768 | +4.7% | +5.2% | 通过 |
| 南五·崔府（`cx_garden`） | 95 / 93,006 | +2 / +3,468 | +2.1% | +3.7% | 通过 |
| 北一·荒驿（`nr1_post_road`） | 71 / 89,562 | +3 / +1,238 | +4.2% | +1.4% | 通过 |
| 北二·毒雾（`nr2_poison_mire`） | 82 / 76,464 | +3 / +1,370 | +3.7% | +1.8% | 通过 |
| 北三·铁甲（`nr3_arsenal`） | 68 / 111,650 | +3 / +1,764 | +4.4% | +1.6% | 通过 |
| 北四·函谷（`nr4_hangu_wall`） | 89 / 82,978 | +2 / +3,658 | +2.2% | +4.4% | 通过 |

> 注：实时战斗抓拍的 `after/*_stats.json` 受同帧敌人入镜数与受击/雨雪特效瞬时波动影响（±15 calls 左右），因此上表采用基线同房间 + 隔离精确统计 `attachFarHorizon` 几何网格的方式给出真实渲染增量。

---

## 四、需要重新预烘焙（re-bake）的 Locale 清单

由于清除了旧版 `far()` 中的巨型贴近平板块（`h = 150..248`），以下 21 个 locale 在后续统一预烘焙阶段需要重新生成静态场景包（本次未触碰 `ly_mint.ts`，新远景环通过 `decorate()` 在开发与打包环境均可直接生效）：

- **南一·黄巾**：`hj_village`、`hj_field`、`hj_temple`
- **南二·洛阳**：`ly_road`、`ly_ward`（`ly_mint` 未动，已自动继承洛阳天空与远景）
- **南三·下邳**：`xp_lane`、`xp_wall`、`xp_gate`
- **南四·乌林**：`wl_dock`、`wl_camp`、`wl_tower`
- **南五·崔府**：`cx_court`、`cx_gallery`
- **北一～北四**：`nr1_post`、`nr1_yard`、`nr2_mire`、`nr2_kiln`、`nr3_camp`、`nr3_forge`、`nr4_pass`、`nr4_board`
- **无需重烘**：据点（`hideout`）与序章（`pro_bridge` 仅使用 `decorate()` 挂载动态远景，无旧远景平板改动）

---

## 五、交付截图与自检结果

所有交付拼图保存在 `%TEMP%\ub_art\sky\`（本机绝对路径 `C:\Users\liufengyun\AppData\Local\Temp\ub_art\sky\`）：
- 11 处正北低机位总览：`NORTH_11.jpg`
- 6 关 5 方向（NW / N / NE / E / W）全景条：`PAN_hj.jpg`、`PAN_ly.jpg`、`PAN_xp.jpg`、`PAN_wl.jpg`、`PAN_cx.jpg`、`PAN_nr4.jpg`
- 4 关同机位改造前后对比：`BEFORE_AFTER.jpg`（黄巾、洛阳、乌林、北四）
- 4 关大招收招定格实拍：`ULT_4.jpg`（寒山、惊雷、霜魄、无锋）
- 九关俯视战斗检查：`TOPDOWN.jpg`

自动化检查：
- `npm run typecheck`：通过（0 error）
- `npx vitest run tests/roomMaps.test.ts tests/airwalls.test.ts tests/roomShape.test.ts`：307 / 307 通过
- 全部交付截图捕获过程控制台 0 报错（`errs=0`）

---

## 六、天空弧形色带与云带小修（Task 12 · `feat/art-sky2`）

### 问题根因
低机位抬头镜头（Boss 亮相、转场、雨夜/雪夜仰视、大招收招）下，原 `skyDome.ts` 存在两处弧形失真：
1. **天空色带与 2D 像素云带**：着色器按每像素 3D 视线的球面仰角 `el = asin(d.y)` 分层；恒定非零仰角在透视像平面上为圆锥曲线，大仰角/广角下呈现一圈圈同心弧，像扣在头顶的穹顶天花板，且云带竖向缝隙向天顶倾斜。
2. **3D 体素云环（`voxelClouds`）**：原 26 朵体素云按同心圆排布（`yaw = a` 切向旋转并绕 Y 轴公转），仰视时左右云块斜倾成绕头顶的圆环。

### 改动说明（仅改 `src/present/look/skyDome.ts`）
- **屏幕水平色带（`SKY_VS` / `SKY_FS` + `dome.onBeforeRender`）**：
  - 渲染前通过 `dome.onBeforeRender` 从当前渲染相机的 `matrixWorld` 与 `projectionMatrix` 读取镜头中轴俯仰 `camPitch`、方位 `camYaw` 及投影缩放/偏移（`uSkyCam`、`uSkyCamX`，兼容 `CAM.shift` 与任意高宽比/FOV）。
  - 片段着色器以 `elFlat = camPitch + atan(yView)`、`azFlat = camYaw + atan(xView)` 替代球面 `(el, az)` 计算 6 阶色带与 2D 像素云带：在 `elFlat = 0` 处与真实 3D 地平线（`d.y = 0`）全宽重合，上方所有色带与阶梯云保持横平竖直；抬头时地平线色带随俯仰下移、高天色露出，左右转向时色带不晃动。
  - 日 / 月像素圆盘与星点仍使用真实 3D 世界方向 `vDir` / `uMoonDir`，保持世界空间固定位置不变。
  - 纯 WebGL1 / GLSL ES 1.00 语法，无 `dFdx` / `dFdy`，不增加任何 Draw Call。
- **3D 体素云列（`buildVoxelCloudMesh` + `CLOUD_VS`）**：
  - 将原双同心圆云环改为严格世界轴对齐（`yaw = 0` / `π/2`）的远处前后错开水平云列（北向 3 排 11 朵 + 东西两翼各 2 排 4 朵，共 19 朵、456 三角面，单 Draw Call，比原版减少 168 面）；`CLOUD_VS` 改用基于云中心属性 `aDriftMeta` 的刚体平行漂移与无缝环绕，消除倾斜圆环感。
  - 俯视战斗机位（`camera.position.y >= 10.5`）继续隐藏 `voxelClouds`，零开销、画面不变。

---

## 七、连续空气透视与山脚薄雾（`temple_vista.ts` & `farHorizon.ts`）

在保持远景山脉、村舍、望楼、战船等有形轮廓依然为清晰体素块的前提下，去除了旧版「按三档固定系数把雾色硬烘焙进顶点色（`fogT = 0.18 / 0.46 / 0.74`）」的做法，改在片段着色器中按真实世界距离与高度连续计算空气透视与山脚薄雾（纯 GLSL ES 1.00 / WebGL1 兼容，零新增 Draw Call）：

- **`src/present/asm/hanmo/temple_vista.ts`（`hj_boss_temple` 三层视差远景）**：
  - 使用独立轻量 `TEMPLE_VISTA_FS`，在体素面片基础方向光照之上按相机到世界点的连续距离施加指数空气透视（`1 - exp(-max(0, dist - start) * density)`），并叠加随谷底高程指数衰减的柔和山脚薄雾（`exp(-max(0, worldY - valleyY) * 0.145)`）。
  - 通过 `updateTempleVistaAtmos(...)` 每帧与当前阶段空气色同步（一阶段暖暗琥珀烟雾、穿云深铅蓝、二阶段月夜深青蓝），彻底消除旧版远山硬蓝平片与锋利底边。
- **`src/present/scenes/farHorizon.ts`（常规室外战斗房 360° 远景环）**：
  - `FarBatch.box` 不再将分层 `fogT` 硬混入顶点色，不透明远景网格改用 `FAR_HORIZON_FS` 连续距离空气透视（越远对比度越低、色相自然向地平线天色偏移）+ 山脚柔雾，同时发光层（`farHorizonGlow_*`）保持原样清晰透出。
  - 严格遵守 `tests/skyRestore.test.ts` 保护边界：标题、开场、序章四房与据点均不挂载 `farHorizon`，像素零改动。

### 验收结果
- 验收对照图（`%TEMP%\ub_art\sky2\`）：
  - `ARC.jpg`（2828×824，每格 704×396）：白门楼、据点雨天、北道雪夜、黄巾黄昏四关仰角 +10° 改前 / 改后上下对照，色带与云列全部横平竖直、零同心弧。
  - `TOPDOWN.jpg`（2828×824）：四关俯视战斗帧改前 / 改后对照，画面无变化、Draw Call 不增加。
- 着色器与质量检查：`__dh.gfx().renderer.info.programs` 在高/低画质下均 `0` 编译失败，控制台 `0` 报错。
- 自动化校验：`npm run typecheck` 通过，`tests/roomMaps.test.ts`、`tests/airwalls.test.ts`、`tests/roomShape.test.ts` 全部通过。

---

## 七、默认天空退回经典版与定稿场景豁免（Task 15 · `feat/art-skyfix`）

### 根因与原则
Task 6 将 `stage.ts` 全局替换为像素天空穹顶（`buildPixelSkyRig`），并在 `assemble.ts` / `hideout.ts` 中无条件挂载三层远景环（`attachFarHorizon`），导致开始画面、开场动画、序章和据点等用户已定稿场景出现蓝色方块云、台阶状像素日月和背景赭黄台阶块，首领场仰视天空也出现矩形云板与漂浮灰方块。

本次改动确立以下永久规矩：
1. **默认天空退回主线经典版（`skyStyle` 默认 `'classic'`）**：`stage.ts` 默认使用 `look/env.ts` 原版 `buildSky()`（平滑渐变 + 柔光日月圆盘 + 雾带），`asm/sky.ts` 恢复与 `origin/main` 逐项一致的 `skyTop / skyMid / skyHor / skyDisc / skyDiscCol`；像素穹顶仅在 `mood.skyStyle = { mode: 'pixel', ... }` 显式点名时才延迟创建并启用。`post.ts` 的低机位 `lowCamK` 与 `styleRig.ts` 的窄混色也仅在点名启用 `pixelSkyDome` 时生效。
2. **全面移除矩形方块云与台阶状像素日月**：无论默认还是点名像素穹顶，彻底关闭 3D `voxelClouds` 方块云和 2D `cloudDeck` / `smokeCanopy` 矩形云条，日月统一使用经典柔光圆盘。
3. **远景环（`farHorizon`）实行白名单/豁免制，以下已定稿场景永远不许挂远景环、永远不许换默认天**：
   - 开始画面（`title-snow`）
   - 开场动画寒山坞大院（`compound-snow`）
   - 冷开场（`hs_forge`、`OPENING_SPEC` 雨夜听雨）
   - 序章四间屋及黎明过场（雪夜残村 `pro-village`、荒村断桥 `pro_bridge` / `pro-bridge`、崔府外廊 `pro-outer`、崔府雪庭 `pro-boss`、`dawnView`）
   - 据点断碑古窑全部时辰与天气（`hideoutScene`）
   - 自带专属远景的首领场（`mint`、`hj_boss_temple`、`baimen`、`wl_flagship`、`cx_hall`、`nr1_boss_yard`、`nr2_boss_kiln`）
   - 其余普通战斗房间保留 `farHorizon` 防低机位露底，同时移除 `farHorizon.ts` 漂浮在天上的 3D 烟柱方块（`farVoxelSmoke`）。
4. **破庙首领间天上灰方块修复**：查明为 `elementFx.ts` 的 `SmokePlumeField` 用 `VoxelBoxBatch` 实心灰盒子绘制麦田烟柱；已改为复用 `title.ts` 中 `Blaze` 的 `smokePlumeMat` 像素烟柱画法（1 draw call、直立 Bayer 抖动像素烟团 + 底部火光映红），不动体积云、像素云片与火海。
5. **开始画面火焰配色根因与修复**：查明系美术分支 `b2b979b9`（铸钱场铜水去洋红修复）在 `post.ts` 的 `aces(x)` 入口加入 `max(x, 0.0)` 后，不再发生主线版 `uSat=1.4` 将蓝通道压负再经未钳制 `aces` 负极点翻正成奶白的副效应，导致 `Blaze` 默认火焰变为高饱和亮黄橙色。保留 `aces(x)` 钳制以守住铸钱场铜水，在 `Blaze` 新增 `'title'` 配色并在开始画面启用，使火焰回到主线的奶白芯 + 暗红边。

### 验收结果与守卫测试
- 守卫测试：`tests/skyRestore.test.ts`（7/7 通过）锁定默认经典天、禁用方块云，以及开始画面 / 开场大院 / 冷开场 / 序章四屋 / 据点全时辰天气均不挂 `farHorizon`。
- 自动化测试：`npm run typecheck` 通过；`tests/skyRestore.test.ts`（7/7）、`tests/title.test.ts`（5/5）、`tests/packedStage.test.ts`（3/3，预烘格式未变）、`tests/mobilePerf.test.ts`（12/12）、`tests/roomMaps.test.ts`（288/288）全过；`tests/act.test.ts` 27/28（唯一失败为基线已有的 `vigStage`）。
- 验收截图（`%TEMP%\ub_art\skyfix\`）：
  - `title_cmp.jpg`：开始画面主线 / 修前 / 修后三联（每格 1280 宽）；上半部分缩至 64×36 逐像素平均绝对差 **4.27**（去除右侧标题文字区 **4.84**，均满足 ≤ 6），左上夜空 RGB 误差 ≤ 0.1。
  - `opening_cmp.jpg`：开场动画四镜 + 序章雪夜残村走入 + 崔府雪庭翻墙，主线 / 修后并排。
  - `hideout_cmp.jpg`：据点主线 / 修后并排，天空、落日与地平线完全还原。
  - `boss_sky.jpg`：七间首领场仰视天空修前 / 修后对照，矩形方块云、台阶状日月与破庙灰烟盒全部清零（注：铸钱场背景仍有其专属 `mint_vista.ts` 原本自带的斜向体素烟块，按规矩未改动场地代码）。
  - `rooms_low.jpg`：南一（`crossroads`）、南三（`xp_ferry`）、北一（`nr1_post_road`）三间普通战斗房低机位北望修前 / 修后对照。

---

## 八、破庙天空第二轮形态定型与后续首领房复用标准（Task 13m）

在 Task 15 守住标题/开场/序章/据点经典天的基础上，Task 13m 确立了首领房自然体积天空的正式生产标准（详见 `docs/art_overhaul/volumetric_pixel_clouds.md` 第五节）：
1. **实心两级菜花云体与三层纵深**：所有首领房大天空云体均采用不透核心 + 两级菜花凸包雕刻 + 强受光/背光反差，严禁平滑软雾或圆筒平切顶；云顶场景须呈现近暗/中主/远淡三层地平线云环与连续起伏云海。
2. **低档 / WebGL1 统一全景烘焙**：不再为低档维护外观不一致的静态手绘云卡，统一由同一套 `CLOUD_FS` 按阶段 GPU 烘焙一次 1536×768 地平线聚焦全景图（无抖动噪声烘焙），确保三档画面为同一片天空。
3. **色彩纯净度与零回归红线**：火夜场景严禁紫红/品红/粉红污染（`post.ts` 仅在 `uDhFilterB.w > 0.5` 的自然天房间用中性暗灰蓝替代紫色 `GRADE.lift`；火烟配色采用金琥珀防止与藏青天混合落入品红区）；月夜冷光保持 `G <= R < B` 杜绝石地铜绿；标题画面与豁免房间零改动。
