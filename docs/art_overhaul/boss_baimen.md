# T8-2 首领场改造：下邳白门楼（`baimen` / `xp_gate` · 截指鬼医 封寒）

> 分支：`feat/art-boss-r1r3` · 目标：以「高城墙外淹城远景（远）+ 破闸涨水与一次性浮冰块（变）+ 西北三层白门楼（大）」重构第三关首领场，保持封寒招式与数值零改动。

---

## 一、改造成果

### 1. 远（8.5 m 高城墙外壁 + 淹了半座城的寒冬洪水远景 + 进场亮相镜头）
- **宽阔城墙顶与低垛口**：[roomMaps.ts](../../src/present/asm/roomMaps.ts) 将 `baimen`（21×19）改造成宽敞下邳城头——西北角 `c0..4, r0..4` 筑高耸白门楼墩台，北沿敞开 13 格低矮湿砖城垛，东北角立封冻水闸冰坝，中央为汉代战鼓鼓台，四周环绕两格宽（3.92 m）的可塌 `,` 城头水渠；[shapeBuild.ts](../../src/present/asm/shapeBuild.ts) 为 `baimen` 砌出 0.70 m 低垛口（不挡视野）并去掉相邻 `,` 水坑之间的多余硬隔墙；[assemble.ts](../../src/present/asm/assemble.ts) 跳过北侧旧地标及默认 `farHorizon`（消除重复白门楼巨塔，将上半天际彻底让给冬暮冷月与体素云）。
- **三层纯体素淹城远景（3 draw calls）**：[baimen_vista.ts](../../src/present/asm/xiapi/baimen_vista.ts) 在北沿切出 8.5 m 冷灰湿砖城墙外壁与马面石墩，墙外铺开深冷蓝灰洪水，露出半截白灰山墙、三层阶梯黑瓦屋顶与带木棂的孤灯暖窗；水面上 46 块青白浮冰与湿木以 4 Hz 踏步轻浮；远处立下邳外城墙与三座望楼剪影及低矮雪顶寒山，360° 封死地平线。
- **进场亮相镜头**：[baimenSetpiece.ts](../../src/present/act/baimenSetpiece.ts) 进场播放约 2.25 s 过肩低机位镜头（0.25 s 后按键可跳过），掠过城头战鼓朝西北望去，一次性把完整的三层白门楼与城垛外茫茫淹城洪水收入眼底，随后自然升回 35° 战斗俯视角。

### 2. 变（封寒 65% 血二阶段「破闸涨水」+ 四向一次性浮冰块）
- **约 3.75 s 破闸涨水演出**：[xp_ai.ts](../../src/present/act/foes/xp_ai.ts) 仅在封寒一转阶段（65% 血 Gate 1）加一行 `w.onBossPhase2?.(f)`（零招式/数值改动），并由 [show.ts](../../src/present/act/show.ts) 自动 `duel.abort()` 与清敌箭防止 QTE 弹框穿入转场：
  1. 镜头拉高同时框入西北白门楼、东北冰闸、北城垛外洪水与中央鼓台；
  2. `t = 0.48 s` 东北封冻水闸冰坝轰然炸碎（青白冰块与铁条四散）；
  3. `t = 0.62–2.38 s` 城外整片洪水（`baimenExteriorFlood`）连涨三浪，自 `y = -6.20 m` 涌升至 `y = -0.45 m` 齐平北城垛，青白浪花方块翻越女墙涌入；
  4. `t = 0.68 s` 起环绕鼓台的冷灰湿砖自东北向西南分 5 波掀翻沉入冰冷深水（`blocks.sink`），将城头切分为中央鼓台与四方城垛马道；
  5. `t = 2.28 s` 东西南北四道水渠浮起四组两段咬合的青白浮冰通道，并定格半拍（`2.45–3.20 s`）收尾；结束时执行 `ensureHeroSafe()` 与 `ensureFoesDry()`，确保刘白与寒鼎/敌方均落在干爽石砖上。
- **一次性浮冰走位机制**：四向浮冰在二阶段注册为可通行地面，踩上即触发 2.0 s 颤动裂冰预警（音画反馈），到点碎沉入水 4.5 s 后重新浮起；若届时仍未离开浮冰，按现有落水规则扣 8 HP（不致死）并闪回干岸，且 `heroSafePos` 永不落在临时浮冰上。

### 3. 大（西北角三层白门楼 + 鼓台汉代战鼓）
- **三层白门楼**：[xp_infill.ts](../../src/present/asm/xiapi/xp_infill.ts)（仅 `roomId === 'baimen'` 分支）在西北角砌出三层递收白灰墙黑瓦重檐城楼（高约 8.8 m），底层开木门洞与暖黄格窗、一檐下垂绞绳、檐角置红战旗与火盆；亮起 1 盏克制暖黄点光源衬出冷暖对比；亮相镜头看全楼，日常 35° 战斗在左上角自然露出一角，不遮挡战斗。
- **冷灰湿砖可读性**：[xp_gate.ts](../../src/present/asm/xiapi/xp_gate.ts) 城头地面用比深蓝灰洪水亮一档的冷灰湿砖与鼓台亮边，使封寒银针扇、绿毒与青白霜圈在 320 px 缩略图下依然清晰可辨。

---

## 二、修改文件一览

| 文件 | 变更说明 |
|---|---|
| `src/present/asm/roomMaps.ts` | 仅改 `baimen`：21×19 高城墙顶（西北白门楼、北敞开低垛、中央鼓台、四周两格 `,` 蓄水渠） |
| `src/present/asm/shapeBuild.ts` | `baimen` 低垛口护栏与无缝相邻水坑（加法） |
| `src/present/asm/assemble.ts` | `baimen` 跳过北侧旧地标/北槽位及重复 `farHorizon`，调优冬暮雾距（加法） |
| `src/present/asm/xiapi/baimen_vista.ts` | 新增：8.5 m 湿砖城墙外壁、半淹下邳屋顶与带棂暖窗、可涨升淹城洪水与 46 块漂浮冰木、外城墙与雪山（3 draw calls） |
| `src/present/asm/xiapi/xp_gate.ts` | `baimen` 城头冷灰湿砖与鼓台石边、截齐北城沿并接入 `buildBaimenVista` |
| `src/present/asm/xiapi/xp_infill.ts` | 新增 `baimen` 分支：西北三层白灰黑瓦白门楼（绞绳/暖窗/战旗/火盆）、东北闸墩与低垛 |
| `src/present/act/baimenSetpiece.ts` | 新增：一阶段合批盖板、汉代战鼓、可炸东北冰闸、亮相与破闸涨水演出、四向一次性浮冰与安全落地 |
| `src/present/act/foes/xp_ai.ts` | 封寒 65% 血 Gate 1 加一行 `w.onBossPhase2?.(f)`（零数值/招式改动） |
| `src/present/act/show.ts` | 接入 `BaimenSetpiece`、转场清 QTE、`heroSafePos` 避开临时浮冰、`ensureFoesDry` 与 bot 跨水/破鼎适配 |

---

## 三、性能对比（1280×720，`px=1`，实机真 GPU）

| 指标 | 改造前基线 (`before`) | 改造后 · 一阶段（稳态） | 改造后 · 二阶段（涨水 + 4 浮冰） | 相对基线变化 |
|---|---:|---:|---:|---:|
| `__dh.stats()` Draw Calls | 130 | 93 | 92 | **−28.5% ~ −29.2%** |
| `__dh.stats()` 三角面数 | 89,354 | 62,484 | 61,646 | **−30.1% ~ −31.0%** |
| `__dh.perf(60)` 总 Draw Calls | 126 | 105 | 85 | **−16.7% ~ −32.5%** |
| `__dh.perf(60)` 总三角面数 | 88,792 | 60,662 | 59,072 | **−31.7% ~ −33.5%** |
| `__dh.perf(60)` 总 GPU 耗时 | 1.22 ms | 3.06 ms（无阴影批合并时总帧 3 ms） | 2.90 ms | 绝对值均 ≤ 3.1 ms |
| 场景点光源数（上限 12） | 5 | 1 | 1 | **−80.0%**（远低于上限） |

注：改造后一、二阶段总 Draw Calls 与三角面数均大幅低于原基线（Draw Calls 下降 16.7%～32.5%，三角面下降 31.7%～33.5%，点光源仅 1 个）。

---

## 四、测试与实机验收结果

- `npm run typecheck`：**通过（0 错误）**
- `npx vitest run tests/roomMaps.test.ts tests/airwalls.test.ts tests/roomShape.test.ts`：**307 / 307 通过**
- `ASM_LOCALE=xp_gate npx vitest run tests/asm.test.ts`：**`白门楼: every layout builds clean` 通过**（24 场景，`slots empty >50%: none`；第 2 条 `near-repeats` 系单地点单地标强制抽 10 间所致）
- `npx vitest run tests/act.test.ts`：**26 / 28 通过**（2 条失败为上游 `feat/art-overhaul` 既有 `hud.ts` 与 `post.ts` `vigStage` 断言）
- 实机 `__dh.boss(2)` 全流程：
  - 进场亮相镜头按键 `j` 正常跳过并进入 `fight`；
  - 封寒 65% 血自然触发破闸涨水演出，城外水面升至 `y = -0.45 m`，四周水渠塌陷，四组浮冰浮起，无敌人/寒鼎困于水中（`anyInPit: 0`）；
  - 站上北侧浮冰 0.32 s 进入 `cracking`，2.0 s 后沉没（`sunk`）并按落水规则扣血回干岸；故意跳入深水扣 8 HP（58 → 50，不致死）并闪回干岸 `(0, 1.5)`；
  - `__dh.bot(true)` 走浮冰跨渠击杀封寒（`bossKilled: true`）并进入战后奖励/收尾流程（`phase: 'pick'`）；
  - 全程控制台 **0 error**。

---

## 五、验收图路径

位于 `%TEMP%\ub_art\boss\baimen\`（`C:\Users\liufengyun\AppData\Local\Temp\ub_art\boss\baimen\`）：
- `SHEET.jpg`（六格拼图：改前战斗 / 改后一阶段 / 亮相镜头 / 破闸涨水定格 / 二阶段战斗 / 北垛远眺淹城）
- `shift_sheet.jpg`（12 帧转场拼图）与 `shift.webm`
- `p1_320.png`（一阶段战斗帧缩至 320 像素宽可读性核验）

---

## 六、返工精修（V2，按任务八返工单）

### 改动要点
1. **彻底拉开四档明暗与色彩**：
   - **墙顶湿砖**：[xp_gate.ts](../../src/present/asm/xiapi/xp_gate.ts) 与 [shapeBuild.ts](../../src/present/asm/shapeBuild.ts) 整体提亮一档至中等亮度冷灰（`0x7c8b97～0x8e9da8`），配亮石台缘 `0xa2b2be`；
   - **冬洪水**：场内水池切换为 `kind: 'flood'` 深墨蓝（`0x051220`），[baimen_vista.ts](../../src/present/asm/xiapi/baimen_vista.ts) 城外洪水压深为 `0x081726～0x0e253b` 并加错落横向亮纹；
   - **青白浮冰**：高亮青白（`0xbce8f6～0xf2fcff`）在深墨蓝水面上清晰跳出；
   - **北正中真白灰墙白门楼**：[xp_infill.ts](../../src/present/asm/xiapi/xp_infill.ts) 将白门楼移至北面正中（`c6..12, r0..2`、宽 13.7 m），采用真正比墙顶亮两档的白灰墙（`0xedf2f6 / 0xdce4ec`）、炭黑瓦檐、暖黄格窗与 4 盏檐下红框暖灯，35° 俯视战斗镜头正中上方清晰可见门楼台基与完整一层。
2. **「真正看得见涨」的三步转场演出**：[baimenSetpiece.ts](../../src/present/act/baimenSetpiece.ts) 镜头先压低朝北同时框住白门楼、北垛口与墙外半淹下邳屋顶 → 东北冰闸炸碎后墙外洪水三级顿升（`-6.2 → -4.2 → -2.1 → +0.30 m`，每级停顿，墙外高低错落的屋顶一截截被吞掉）→ 第三级漫过北面垛口，一整排体素水帘（`baimenOvertopWaterfall`）翻越垛口泻进墙顶 → 一排亮青白沫方块组成的水头（`baimenWaveFront`）顺墙顶由北向南平推，冰蓝预警框紧贴水头前方亮起，水头推到哪里哪里的砖板才被顶起翻滚漂走 → 镜头回到战斗视角并定格半拍在「水灌满、五块浮冰浮起、门楼窗与檐灯点亮」帧。
3. **重画非对称淹没布局（去铸钱场同质化）**：[roomMaps.ts](../../src/present/asm/roomMaps.ts) 将 `,` 重画为覆盖东北整片与中北宽渠的 122 格低洼区（占二阶段可玩面积约 **38.5%**），剩下形状各异的五块高地——北中门楼台基（宽方台）、西曲尺长条马道、东垛口马道、中央方形鼓台、南登城半岛——彼此隔 1～2 格水，由 5 块可踩裂沉重生的青白浮冰连通；[show.ts](../../src/present/act/show.ts) 同步更新 `ensureFoesDry()` 干地锚点。
4. **压低亮相镜头仰角**：亮相镜头改为约 −12° 微俯角，白门楼与淹城占满上半画面、天际只露顶部窄条（不改公共天空即自然避开阴天弧云），主角全身位于画面下三分之一。
5. **冰蓝塌砖预警参数**：[blocks.ts](../../src/present/act/blocks.ts) `sink()` 与 [tele.ts](../../src/present/act/tele.ts) `Tele` 新增可选颜色参数（默认值与其余关卡表现不变），白门楼传入冰蓝 `0x62dcff`。

### V2 性能与实机验证（1280×720，`px=1`）
- `__dh.stats()` Draw Calls：一阶段 **98**、二阶段 **104**（较基线 130 下降 **20.0%～24.6%**）；三角面 **67,978 / 77,326**（较基线 89,354 下降 **13.5%～23.9%**）。
- `__dh.perf(60)` 总 Draw Calls：一阶段 **107**、二阶段 **115**（较基线 126 下降 **8.7%～15.1%**）；三角面 **70,439 / 73,162**（下降 **17.6%～20.7%**）；场景点光源 **3** 个（上限 12）。
- 实机全流程：亮相按键跳过、自然转阶段（`anyInPit: 0`）、北侧浮冰踩上裂沉并重生、故意落入东北深水安全回干岸（`inPitAfterWater: false`）、`__dh.bot(true)` 跨水击杀封寒并进入战后阶段（`bossAlive: false, phase: 'pick'`），控制台 **0 error**。

### V2 新增验收图路径（`%TEMP%\ub_art\boss\baimen\`，V1 旧图已归档至 `v1\`）
- `SHEET.jpg`（1928×752）、`shift_sheet.jpg`（1928×1504，每格 640×360）、`shift.webm`、`p1_320.png`
- `V1_V2.jpg`（2572×752，V1/V2 上下对照：一阶段 / 转场最好一帧 / 二阶段 / 场边远眺）

---

## 七、高光桥段第二版（Run 1 · 分支 `feat/art-sp-baimen`）

### 1. 镜头语法与三拍时间轴（12.0 s）
- **侧面横移的追逐长镜头**（[baimenSetpiece.ts](../../src/present/act/baimenSetpiece.ts)）：使用 `CineShotPlayer` + `CineLens` 全程在墙顶南侧朝北、与北垛口平行自东向西横移跟拍主角，全段仅进/出两次衔接，收尾平滑推回战斗机位且 `CineLens` 归零、零黑屏。
  - **预兆（0–1.65 s）**：主角低伏东垛、封寒在东北墙头弹银针入冰闸；冰裂沿格子一格格亮起外爬并呲出细水柱，墙外浮冰同步起向西定向漂流。
  - **场地运动 + 四拍提示（1.65–9.82 s）**：冰坝炸裂迸半透明棱角冰块 → 墙外洪水三级顿升吞没屋顶 → 远景外城望楼灯自东向西逐盏熄灭 → 连续水帘自东向西漫过北垛 → 深青蓝连续水面 + 成团白沫水头贴着主角脚跟由东向西追涌、湿砖掀翻漂浮；四拍 `SetpieceQteChain`：`dash`（2.60 s 低身冲刺）/ `jump`（4.60 s 跃上 2 号浮冰并下沉回弹）/ `attack`（6.60 s 拨碎七枚冰针扇）/ `attack` `hold_release`（8.05 s 藏锋蓄力 → 8.80 s 劈水破势，水墙顺刀线向两侧翻卷露出浸湿暗砖）。全中奖 +1 刀意并在二阶段开场破封寒架势（`brokenT > 0`），漏拍扣 6 HP（不致死）不打断。
  - **定格与回战（9.82–12.0 s）**：主角与封寒分立中央鼓台干地，五块浮冰全浮起，白门楼冷暗窗遮罩瞬间撤去、暖黄窗与檐灯点亮成为全画唯一暖光；12.0 s 结束与原版 P2 布局完全一致（含中途跳过）。

### 2. 共用水冰元素件与人物表演
- **水与冰元素件**（[elementFx.ts](../../src/present/act/elementFx.ts) 末尾追加，接口见 [element_fx.md](./element_fx.md) 第四节）：`FloodWaveSheet`（连续水面 + 绕障回卷 + 劈水翻卷 + 成团白沫 + 湿砖反光，3 DC）、`OvertopWaterCurtain`（自东向西逐段展开拱形水帘 + 冲击白沫，2 DC）、`WaterSplashSystem`（抛物线水花/水柱 + 落水八边形涟漪，2 DC）、`IceCrackAndShardSystem`（格子步进冰裂 + 半透明棱角冰碎块，2 DC），全纯 WebGL1（零 `dFdx/dFdy`）。
- **四拍人物表演**（[baimenQteChoreo.ts](../../src/present/act/baimenQteChoreo.ts)）：刘白与封寒全走 `CineActing`（`CineActorController`、分段错峰波、`CineGroundSpec` 双骨脚底 IK、`CineClothSim` 世界空间布料与流苏延迟、活呼吸与收招刀尖微颤），封寒长袍脚步幅严格收在 `±0.16 m` 内防穿模。
- **远景事件**（[baimen_vista.ts](../../src/present/asm/xiapi/baimen_vista.ts)）：新增 1 DC 合并远景望楼灯（`baimenFarWatchLights`，按 `drawRange` 自东向西逐盏熄灭）及浮冰定向西漂速度接口（`driftSpeed`）。

### 3. 性能、测试与 QA 产物（`%TEMP%\ub_art\v2\baimen\run1\`）
- **性能对比**（960×540，虚拟时钟，真 GPU，预算上限 ≤ 1.4× P2 基线 = **123 calls / 88,847 tris / ≤ 12 点光源**）：
  - 改前基线：P1 `106 calls / 67,724 tris`，P2 `88 calls / 63,462 tris`；
  - 改后实测：P1 `96 calls / 70,350 tris`，高潮劈浪峰值 `57 calls / 48,308 tris`（高/中/低三档实测 `95 / 51 / 44 calls`、`73,994 / 43,648 / 42,598 tris`），P2 `70 calls / 49,490 tris`，点光源 **1** 盏，三档均 **0 报错 / 0 着色器编译失败**。
- **自动测试**：`npm run typecheck` 通过；10 组 Vitest（`act` / `cineLens` / `cineUiHold` / `roomMaps` / `airwalls` / `roomShape` / `mobilePerf` / `i18n` / `title` / `skyRestore`）**10 / 10 文件、373 / 373 用例全过**。
- **验收产物**：`shots.jpg`、`beat1.jpg`..`beat4.jpg`、`element.jpg`、`before_after.jpg`、`p2_layout.jpg`、`temple_check.jpg`、`all.webm`、`all_slow.webm`、`miss.webm`、`auto.json`（4/4 命中、+1 刀意、封寒 `bossBrokenT: 1.45`）、`miss.json`（0/4、HP `100→76`、封寒未破势）、`perf.json`。

---

## 八、高光桥段第二版返工精修（Run 1b · 5 项硬伤定向修复）

### 1. 五项硬伤修复要点
1. **转场结束 0.3 s 被扣 11 HP**：[show.ts](../../src/present/act/show.ts) 在白门楼 `onShiftStart` / `onShiftEnd` 中清掉转场前遗留敌方飞行物（含 `FrostMark`）、打断敌方未落地前摇并重置攻击冷却，同步复位被 `skipStory()` 锁住的 `FX.speed`，并在恢复操控瞬间授予刘白 1.0 s 保护无敌帧与 HUD 同步。实测 `auto`（`100→100→100`）、`miss`（`76→76→76`）、`skip`（`100→100→100`）原地站立 3 秒零掉血（`hp.json`）。
2. **开场两秒封寒紧贴主角身后站桩**：[baimenQteChoreo.ts](../../src/present/act/baimenQteChoreo.ts) 与 [baimenSetpiece.ts](../../src/present/act/baimenSetpiece.ts) 将封寒开场挪至城墙右偏后高处冰闸墩台（`x = +9.45, z = -3.85`），全程仅在起势弹银针与第三拍现身甩七枚冰针扇，不再出现主角身后的重影站桩。
3. **第四拍边缘构图与挡镜头白块**：[baimenSetpiece.ts](../../src/present/act/baimenSetpiece.ts) 放缓第四拍横向提前量使蓄力与劈浪双双居中偏左、`heroHeadPct` 稳定在构图安全区，刘白与封寒同时完整入画；[elementFx.ts](../../src/present/act/elementFx.ts) 浪花与冰屑全链路加设 ≥ 1.35 m 镜头避让区，杜绝贴脸白块。
4. **重写阶梯方格水体（彻底消灭斜滑梯与玻璃棱锥）**：[elementFx.ts](../../src/present/act/elementFx.ts) 将 `FloodWaveSheet` 改写为单 draw call（`Uint16Array` 索引）7 cm 阶梯体素高度场——顶面纯水平亮青、立面纯竖直深靛青，零斜坡、零三角形折面；`OvertopWaterCurtain` 改写为单 draw call 连续阶梯垛口水柱与城顶连接水花带；第四拍刀落将水体沿劈开线垂落至露湿暗砖再由远及近在约 1.5 s 内合拢；按高/中/低档自适应网格步长（`0.34 / 0.50 / 0.70 m`），同时压低南侧近机位波峰确保人物不被遮挡。
5. **克制塌砖与炸闸冰屑**：[baimenSetpiece.ts](../../src/present/act/baimenSetpiece.ts) 移除 `blocks.sink` 的默认翻滚大碎块喷射，改用 1 DC `DriftingBrickBatch` 让湿砖贴水低浮（抬升 ≤ 0.26 m）、略倾互碰并随浪渐沉；[baimenQteChoreo.ts](../../src/present/act/baimenQteChoreo.ts) 与 [elementFx.ts](../../src/present/act/elementFx.ts) 将炸闸冰屑减半至 24 块、单块全尺寸封顶 ≤ 0.44 m 且按抛物线落水激起涟漪而非上天弹跳，并移除第一拍叠球残影。

### 2. 三档性能与自动测试验证（`%TEMP%\ub_art\v2\baimen\run1b\`）
- **三档性能实测**（960×540，虚拟时钟，真 GPU，点光源均为 **1** 盏，三档 **0 控制台报错 / 0 着色器编译失败**）：
  | 画质档位 | P1 战前（Calls / Tris） | 高潮劈浪峰值（Calls / Tris） | P2 战后（Calls / Tris） | 峰值 / P2 比值 |
  |---|---:|---:|---:|---:|
  | **High** | 160 / 99,014 | **131 / 92,330** | 101 / 84,988 | 1.30× / 1.09×（≤ 1.4×） |
  | **Mid** | 111 / 74,914 | **77 / 63,058** | 56 / 57,564 | 1.38× / 1.10× |
  | **Low** | 102 / 68,782 | **63 / 52,126** | 51 / 55,540 | 1.24× / 0.94× |
- **自动测试**：`npm run typecheck` 通过（0 错误）；10 组 Vitest（`act` / `cineLens` / `cineUiHold` / `roomMaps` / `airwalls` / `roomShape` / `mobilePerf` / `i18n` / `title` / `skyRestore`）**10 / 10 文件、373 / 373 用例全过**。
- **验收产物**：`hp.json`、`sheet_0p2.jpg`（+ `sheet_0p2_A.jpg` / `sheet_0p2_B.jpg`）、`element.jpg`（含黑白剪影）、`tiers.jpg`、`p2_layout.jpg`（三栏地形一致）、`temple_check.jpg`（一关零回归）、`all.webm`、`all_slow.webm`（0.25×）、`miss.webm`、`auto.json`、`miss.json`、`perf.json`。

---

## 九、高光桥段第三版：高速奔逃长镜头（Run 3 · 按 12-07 修订标准）

> 依据 `agy_art_17_0_setpiece_rollout_common.md` §2 修订版与 `agy_art_17b3_baimen_chase.md`，将白门楼二阶段转场重构为 **23.45 s、145.75 m 逆时针绕城墙高速奔逃戏**，并补齐 `cineActing.ts` 13 套奔跑/躲障动作库（详见 [cine_acting.md](./cine_acting.md) 第五节）。

### 1. 路线、高速体感与三角度连续跟拍
- **逆时针贴城垛长路线**（[baimenSetpiece.ts](../../src/present/act/baimenSetpiece.ts)）：弧长参数化 23.45 s 路线自南登城台起跑，逆时针经东马道 → 东北闸口 → 北门楼下 → 西北折角 → 西长马道 → 南绕入中央鼓台，总跑距 **145.7 m**（> 100 m 门限），全程贴墙垛且与所有 `#` 实体墙及战鼓保持 ≥ 1.13 m 净距。
- **速度与不掉速实测**（`speed.json`，`auto` 全中）：
  - 全程实录耗时 **24.45 s**（仿真 23.47 s），最高速度 **9.04 m/s**，全程均速 **5.96 m/s**；
  - 奔跑段（`1.45..18.85 s`）总跑距 **142.06 m**，实拍时长 18.15 s，均速 **7.83 m/s**，**≥ 4 m/s 占比 94.5%**（`< 4 m/s` 累计 1.00 s，`< 0.5 m/s` 仅 0.20 s）；
  - 前三拍慢放窗口（`0.36×`）内主角持续前冲 **2.33 m**（约 2.90 m/s），彻底消除原地摆造型。
- **三机位连续长镜头**：后偏左过肩追拍（东段）→ 贴地滑铲低机位 → 北段侧面横移跟拍（加 1 DC 细柱前景高速掠过 `baimenFlybyPosts`）→ 西北超前迎拍 → 西段低机位倒退迎拍 → 极坐标环绕切入中央鼓台双人定格（收尾 `worldCamera.up` 复位 `(0,1,0)`，跳过/结束零残影）。构图全程 **0 帧出画（`outOfViewFrames: 0 / 1464`）**，`headPctMax = 89.3%`，并在转场起止隐藏非 Boss 小怪杜绝穿帮。

### 2. 多前线阶梯洪水、9 类实体险情与 4 拍行进中提示
- **多前线阶梯体素水体**（[elementFx.ts](../../src/present/act/elementFx.ts) `FloodWaveSheet` 加法扩展 `chaseFronts` / `chaseBounds` / `flankStream`，不传参时默认行为不变）：主水头紧贴主角身后约 5.5 m 沿各段直线追涌，东/南第二股汇流合围至鼓台，收尾定格时阶梯青白水流持续贴鼓台两侧奔流；相机安全避让半径 2.65 m（高/中/低档网格步长 `0.42 / 0.56 / 0.78 m`）。
- **9 类有形险情 + 15 处 0.7–1.45 s 密集节奏**：1 DC `chaseHazardBatch`（`DriftingBrickBatch` 64 槽位）驱动落檐横梁、滚冰柱、倾倒残垛、炸飞湿砖块、塌桥浮冰、冰刺地涌、飞旋瓦片、浪顶合围等 9 类实体险情 + 5 波银针扇，配合 [cineActing.ts](../../src/present/act/cineActing.ts) 13 套奔跑躲障轨（步相严格锁定 `dist / 2.30`，零滑步），全程无 ≥ 2 s 空跑段。
- **四拍行进中 QTE + 封寒并跑追击**（[setpieceQte.ts](../../src/present/act/setpieceQte.ts) 新增可选 `slowScale`，不改默认 0.15；[baimenQteChoreo.ts](../../src/present/act/baimenQteChoreo.ts) 新增防穿袍 `BOSS_CHASE_FLING_TRACK`）：
  1. `baimen_dash`（`4.88 s`，`0.36×`，`0.72 s`）：东段破口低身冲刺穿过飞瓦浪雾；
  2. `baimen_slash`（`8.38 s`，`0.36×`，`0.72 s`）：北段全速奔跑中横向反手斩碎封寒七枚银针扇；
  3. `baimen_jump`（`10.76 s`，`0.36×`，`0.72 s`）：西北崩塌水渠飞跃落上青白浮冰，浮冰下沉回弹继续前冲；
  4. `baimen_split`（`prepAt 18.80 s` / `at 19.55 s`，`0.32×`，`0.90 s`）：中央鼓台正面藏锋蓄力劈开合围水墙，白门楼暖窗檐灯瞬亮、封寒破势定格。
- **全中 / 全漏 / 跳过血量与回归**（`auto.json` / `miss.json` / `hp.json`）：
  - `auto`：4/4 全中，+1 刀意，封寒 `maxBrokenT = 2.0 s`，结束/+1s/+3s 血量 `100 → 100 → 100`；
  - `miss`：0/4 漏拍，每拍非致命扣 6 HP 且不中断奔跑，封寒 `bossBrokenT = 0`，结束/+1s/+3s 血量 `76 → 76 → 76`；
  - `skip`：`shifted = true`，P2 五高地 + 五浮冰几何与原版完全一致，血量 `100 → 100 → 100`。

### 3. 三档性能、自动测试、已知不足与验收产物（`%TEMP%\ub_art\v2\baimen\run3\`）
- **三档性能实测**（1280×720，`px=1`，虚拟时钟，真 GPU，点光源均为 **1** 盏，三档 **0 报错 / 0 着色器编译失败**）：
  | 画质档位 | P1 战前（Calls / Tris） | 高潮奔逃峰值（Calls / Tris） | P2 战后（Calls / Tris） | 峰值 / P2 比值（预算 ≤ 1.5×） |
  |---|---:|---:|---:|---:|
  | **High** | 126 / 68,740 | **101 / 85,918** | 87 / 60,536 | 1.16× / 1.42× |
  | **Mid** | 105 / 74,940 | **55 / 49,502** | 75 / 66,514 | 0.73× / 0.74× |
  | **Low** | 103 / 68,706 | **47 / 45,956** | 51 / 58,408 | 0.92× / 0.79× |
- **自动测试**：`npm run typecheck` 通过（0 错误）；10 组 Vitest（`act` / `cineLens` / `cineUiHold` / `roomMaps` / `airwalls` / `roomShape` / `mobilePerf` / `i18n` / `title` / `skyRestore`）**10 / 10 文件、373 / 373 用例全过**；一关（`temple_check.jpg`）与二关（`mint_check.jpg`）对照零回归。
- **诚实记录的不足**：
  1. 第四拍蓄力前转场瞬间（约 `t ≈ 18.0–18.8 s`）主角跑入鼓台与封寒波峰跃落点短暂接近至 `minBossDistBeforeB4 = 3.28 m`（略小于 5 m 理想值，未重叠穿模，人物均完整入画）；
  2. `p2_layout.jpg` 中栏（`p2_new_normal`）因进场清波次阶段角色本身低血带有 HUD 低血红边，五块高地与五块浮冰几何与左/右两栏 100% 一致；
  3. 本轮为 Pass 1 表演与奔逃骨架，水雾/冷月氛围细节与配套音效留待后续润色。
- **验收产物**：`all.webm`（24.40 s, 30 fps）、`all_slow.webm`（92.17 s, 真 0.25×）、`miss.webm`、`shots.jpg`、`sheet_0p2.jpg`（含 `A/B/C`）、`dodges.jpg`、`beat1.jpg`..`beat4.jpg`、`before_after.jpg`、`p2_layout.jpg`、`tiers.jpg`、`element.jpg`（附 LEGO Horizon Adventures `05.jpg` 对照）、`temple_check.jpg`、`mint_check.jpg`、`speed.json`、`auto.json`、`miss.json`、`hp.json`、`perf.json`。

---

## 十、严格自审返工与真水替换（Run 3 终版 · 提交 `42bfbed`）

> 依据 `agy_art_18_strict_self_review.md` 与用户 12-07 00:34 直接验收反馈（后视追逐镜头、迎面障碍、双人成行运动美感与连续真水），历经 3 轮独立构建重拍返工，全部硬数字、逐帧、三档、真水四时刻对比与跨首领回归过关（验收单见 `%TEMP%\ub_art\v2\baimen\run3\review_round1..4.md`）。

### 1. 后视追逐镜头与硬数字整改（`8556af8` / `6cc130c`）
- **全面改用「从后往前看」追逐镜头**（[baimenSetpiece.ts](../../src/present/act/baimenSetpiece.ts) `evalChaseCamFrame`）：删除原 5.8 s 倒拍正面黑斗笠镜头与远距侧拍，全程（`0.85–18.4 s`）保持后偏内侧跟拍、速度耦合 FOV 扩张（`50.5°→58°`）、过弯滚转压弯与实墙/视线防穿模约束；两侧贴道外缘布置 1 DC 战旗/灯柱/城垛速度标尺（绝不遮挡人物）。
- **无停顿行进 QTE 与身后塌砖**：[setpieceQte.ts](../../src/present/act/setpieceQte.ts) 在 `hitstopDur === 0` 时命中立即恢复 `1.0×` 速度（仅终结第 4 拍保留 `0.04 s` 顿刀，破庙/铸钱场默认 `0.06 s` 不变），可塌砖板按绕城进度严格在主角身后塌陷。
- **独立重拍实测数字**（`rv_r4/audit/audit.json`）：
  - 时长 `23.45 s`（仿真 `22.85 s`），总位移 **`141.55 m`**；
  - 跑动窗口 `< 4 m/s` 累计 `0.585 s`（≤ 1.5 s），**`< 0.5 m/s` 严格 `0.000 s`**（最低 `3.25 m/s`）；
  - 头顶距上下左右四边最小留白 **`14.7%`**（≥ 6%），提示时主角屏高 `32.4%`（≥ 22%）；
  - 终结前首领最近距 **`5.568 m`**（≥ 5 m），劈水与定格 **`4.652–4.941 m`**（4–7 m）；
  - 白门楼窗棂暗遮罩改为直接读取 `sp.solid` 精确体素坐标，定格 `20.75 s` 瞬间三层暖窗与檐灯啪地全亮；定格压缩为 ~1.1 s。

### 2. 连续平滑法线真水（过渡版 · `c9f8f98` / `42bfbed`）
- **外观参数单一收口**（[elementFx.ts](../../src/present/act/elementFx.ts) `BAIMEN_WATER_LOOK`）：方便后续关卡线定稿全游戏水规范后一处对齐。
- **连续高度场与线性 HDR 着色器**：`FloodWaveSheet` 取消 7 cm 取整台阶，改为平滑法线连续网格（高档 `0.21 m` / 中档 `0.35 m` / 低档 `0.50 m`，≤ 20,736 顶点 `Uint16Array` 安全，纯 WebGL1 GLSL ES 1.00 无 `dFdx/dFdy`），具备前陡后缓前卷水头、流向细波纹、Beer-Lambert 深墨青→透青渐变、次表面透青、月光与白门楼暖金灯火反光、浪尖柔化蕾丝白沫与第 4 拍向两侧翻开的水墙；`OvertopWaterCurtain` 与新建 `WaterArchCurtain` 均为连续曲形流动水帘。岸、垛口、砖板、浮冰、冰闸保持体素积木。
- **三档性能与回归**（`rv_r4/water4/perf_3tier.json`，1280×720 虚拟时钟）：
  | 画质档位 | P1（Calls / Tris） | 高潮峰值（Calls / Tris） | P2（Calls / Tris） | `badShaders` |
  |---|---:|---:|---:|---:|
  | **High（水格 0.21 m）** | 148 / 99,168 | **95 / 87,080** | 113 / 52,570 | 0 |
  | **Mid（水格 0.35 m）** | 97 / 76,592 | **49 / 53,966** | 90 / 57,486 | 0 |
  | **Low（水格 0.50 m）** | 102 / 69,036 | **39 / 44,744** | 90 / 57,454 | 0 |
- **自动测试与跨首领回归**：`npm run typecheck` 0 错；10 组 Vitest `373/373` 全过；破庙全中/全漏、铸钱场全中/全漏、白门楼全中/全漏/跳过与二阶段三栏对比全部通过。

---

## 十一、零滑步 3D 步态与八段因果障碍重构（按 12-07 08:59 用户反馈 · 提交 `cae37a9`）

> 针对 12-07 08:59 用户实看意见（「步伐的频率和位移的距离匹配不上，像在原地踏步。机关和障碍物出现的时机和逻辑混乱，感受上就是不知道是在躲什么」），历经第 5、6 两轮独立构建重拍返工，全部指标与逐帧审核通过（验收单 `%TEMP%\ub_art\v2\baimen\run3\review_round5..6.md`）。

### 1. 零滑步 3D 骨盆补偿奔跑与上身躲避叠层（[cineActing.ts](../../src/present/act/cineActing.ts)）
- 新增可复用通用函数 `sampleZeroSlipSprint`、`overlayRunningSlash`、`overlayRunningHurt`（供白门楼与后续所有奔逃首领共用，不动破庙/铸钱场旧轨道默认行为）：
  - 以刘白真实腿骨尺寸（`H = 0.77 m, T = 0.35 m, S = 0.28 m, ANK = 0.14 m`）逐帧解析求解 **3D 骨盆逆变换双骨脚底 IK**：单周期 `strideM = 2.28 m`（单步 1.14 m）、触地占空 `duty = 0.31`，支撑期脚掌局部 Z 严格按 `-speed * dt` 线性推进并锁死在砖面 `y = 0`（不受骨盆倾角/扭转/压弯拖曳），步间 19% 腾空期由 `+0.132 m` 抛物线腾跃承接剩余水平位移，摆动末段加速向后扒地贴合地面速度；
  - 侧闪压肩、拍 2 奔跑横斩、漏拍受击均以**上身叠层**方式叠加在零滑步双腿上，彻底消灭旧版 7.5 秒固定腿躲避滑行；每次真实落地附带细微湿砖靴底溅水。
- **实测滑步数字**（`rv_r6/audit/audit.json`，340 帧平踏实测）：支撑脚世界滑步中位数 **`0.225 m/s`**（单步总滑移约 **2.1 cm**），均值 `0.705 m/s`，最大摆动踝高 `0.469 m`；0.05 s/帧近景连拍（`foot_stride_check.jpg`）确认靴底贴紧砖缝推进、步间清晰腾空换脚。

### 2. 八段强因果、零错位障碍重排（[baimenSetpiece.ts](../../src/present/act/baimenSetpiece.ts) / [baimenQteChoreo.ts](../../src/present/act/baimenQteChoreo.ts) / [elementFx.ts](../../src/present/act/elementFx.ts)）
- 清除旧版 7 处无来源/悬浮/错位碎障碍（东段灰翘砖、北段与西段侧插细针、悬空摇檐木、西段凭空双石板、偏离 6 米的西南木条、南段无源低头针），精简为 **8 段因果完整、提前 ≥ 1.0 s 正前方预警的大件险情**，且所有障碍 3D 坐标与朝向统一从 `CHASE_HAZARDS = evalHeroRoute(tContact)` 自动派生（11 处锚点实测接触误差 **`0.000～0.062 m`**）：
  1. **东段冰坝滚石**（`2.85 s`）：冰闸炸裂直弹东道提前 1.4 s 预警，零滑步压肩左闪擦肩而过；
  2. **东段漫水断口**（`3.90 s`）：洪水冲开深青水缝与喷泉提前 1.2 s 预警，起跳沿跃过；
  3. **★拍 1 东北冲水拱帘**（`4.82 s` 提示 / `5.22 s` 穿过）：`WaterArchCurtain` 新增可选 `yaw` 参数正对赛道朝向、锚定双破垛石墩、拱高 `1.72 m`，低身滑铲贴地穿过；
  4. **北段门楼垂落横梁**（`6.68 s`）：右侧锚定门楼立柱、`5.60→6.12 s` 铰链砸落石墩，左手正中撑梁侧翻；
  5. **★拍 2 封寒七针冰扇**（`8.34 s` 提示 / `8.46 s` 劈碎）：白门楼台封寒蓄力光晕出手、七根亮青冰针直袭胸口，零滑步奔跑横斩劈碎；
  6. **★拍 3 西北断桥浮冰**（`10.64 s` 提示 / `11.22 s` 踩沉）：西北桥砖 `9.60 s` 提前冲塌、青白浮冰居中浮出，跃涧踩沉浮冰（追浪滞后留出清晰视野）借力上西道；
  7. **西段坠落垛石 & 门楣**（`13.10 s` / `14.56 s`）：西墙外浪拍落覆霜垛石砸右道→零滑步左闪；紧接着门楣砸落正中→凌空高跃（`+0.84 m` 净空零穿模）越过门楣后平地前滚起身；
  8. **南水道双石筏 → 鼓台拍 4 定格**（`17.72 s` / `18.22 s` / `19.45 s`）：南道 `16.05 s` 冲开双石筏浮出，靴底精确踩沉双筏上鼓台，接劈浪与 1.1 s 白门楼亮灯定格。

### 3. 第 6 轮最终验证数字（`rv_r6`）
- 时长 `23.45 s`（仿真 `22.85 s`），总位移 **`133.04 m`**，奔跑段 `< 0.5 m/s` 严格 **`0.000 s`**，`≥ 4 m/s` 占比 **`95.6%`**；
- 头距四边最小留白 **`12.8%`**，提示时主角屏高 **`35.2%`**，终结前首领最近距 **`5.568 m`**；
- 全中 `hp=100, brokenT=2.0s` / 全漏 `hp=76` / 跳过 `hp=100` 且 P2 布局一致；中档 `51 / 48 DC`；0 报错 / 0 坏着色器；破庙与铸钱场跨场回归通过；`typecheck` + 10 套 Vitest（`373/373`）全过。

---

## 十二、四幕式好莱坞低机位追逐打戏重构（按 12-07 10:07/10:26 用户反馈 · R7→R9 · 提交 `e662df1` / `a3fa680` / `fcb9a6b`）

> 针对 12-07 10:07 用户实看意见（「跟在游乐场里面过家家一样」「好莱坞大片或者优秀的3A动作游戏里的追逐是怎么表现的」），获批后将白门楼二阶段逃命桥段重构为 20.60 s（实拍 21.20 s）顺时针四幕式追逐打戏，历经 R7、R8、R9 三轮独立构建重拍返工，全部指标与逐帧验收通过（验收单 `%TEMP%\ub_art\v2\baimen\run3\review_round7..9.md`）。

### 1. 因果顺时针逃亡动线与四幕高潮编排（[baimenSetpiece.ts](../../src/present/act/baimenSetpiece.ts) / [baimenQteChoreo.ts](../../src/present/act/baimenQteChoreo.ts)）
- **120.17 m 顺时针背向冰坝逃命**：开场 `0.00 s` 起跑位于东北冰闸（`DAM_POS`）前 `[15.2, -10.8]` 仰视封寒一刀炸闸，随后顺时针沿东城道 → 南门楼坍塌瓦顶 → 西城三连塌墙 → 西北断桥瀑布 → 白门楼下近身截杀 → 东水道双石筏 → 中央鼓台，总长 `20.60 s`（实拍 `21.20 s`），共 15 节拍满幅建筑险情（相邻危险最大间隔 `1.47 s`，全 15 处样条锚点误差 `0.000～0.060 m`）：
  - **第一幕·破闸泄洪（`0.00–4.60 s`）**：低仰角封寒立冰闸挥刀触发冲击波炸闸，冰山断梁迎面扑落右闪 → `2.00–3.55 s` 侧前 3/4 回望压迫机位将 `3.65 m` 东城黑青前卷巨浪贴踵吞城与跃涧同框 → 东南塌柱右闪。
  - **第二幕·南楼崩顶（`4.60–7.80 s`）**：封寒斩断 `6.5 m` 南门楼瓦顶与红幡瀑布砸落 → **★拍 1** 脚踝低机位（`camY ≈ 0.56 m`）贴地滑铲穿过 → 单手撑翻断椽挂灯 → 西南战车断口飞跃。
  - **第三幕·决堤截杀（`7.80–16.80 s`）**：三连塌墙右闪 → 西道门楣跃滚 → **★拍 2** 西北断桥 `3.15 m` 翻垛水帘前大飞跃踩沉发光浮冰 → 门楼横梁撑翻 → **★拍 3** 白门楼下封寒空降正前堵路与七针冰扇，紧凑 `51°` 越肩双打机位零滑步边跑边斩冲击波击飞 → 东水道双石筏疾驰登鼓台。
  - **第四幕·迎浪断流（`16.80–20.60 s`）**：180° 低机位绕转直面 `3.55 m` 压顶巨浪墙与俯冲封寒 → **★拍 4** 蓄力金芒劈浪分水 → 低仰角白门楼三层暖灯齐亮、双翼 `2.05 m` 分流卷浪环抱的英雄定格 → 平滑交还二阶段战斗。
- **电影机位与光学脉冲**：复用 `CineShotPlayer` 同步 5 处 `CineShotImpulse`（`shockwave` / `flare` / `exposure`）与暴风暗青→劈浪暖金动态 `CineLens` 调色，并新增 1 DC 暴风飞沫碎屑 `ChaseStormDebris`（高潮劈浪前收束停播以保定格画面澄澈）。

### 2. R7→R9 逐帧返工修掉的视觉缺陷（[elementFx.ts](../../src/present/act/elementFx.ts) / [baimenSetpiece.ts](../../src/present/act/baimenSetpiece.ts) / [baimenQteChoreo.ts](../../src/present/act/baimenQteChoreo.ts)）
- **R8（`a3fa680`）**：为 `FloodWaveSheet` 增加相机到主角 2D 视廊退避（`camSightHero` + `camClr = 2.75 m`）与障碍 `pushSafe()` 镜头清理，消灭 `1.6s` 冰块与 `15.4–16.0s` 转弯水浪穿镜；重做侧前 3/4 回望机位确保东城 `3.65 m` 巨浪与奔跑侧身同框；越梁加高机位并快速冲走已越木梁；定格帧降低曝光与光晕、收紧拍 4 刀光寿命并在冻结直跳时清空残留刀弧、压低北侧分流浪墙使三层白门楼居中完整露脸。
- **R9（`fcb9a6b`）**：为西北角 `OvertopWaterCurtain` 增加 `nwCamGuard`（`10.90–12.10 s` 平滑淡退），消除 `11.6–11.8 s` 翻垛水帘贴镜灰雾；为 `baimenQteChoreo.ts` 拍 3/拍 4 兜底刀光加上限时间窗（`13.32–13.75 s`、`17.54–18.00 s`），消除直跳 `19.10 s` 冻结定格时误触发金条刀光。

### 3. 第 9 轮最终验证数字（`rv_r9`，`fcb9a6b`）
- 时长 `21.20 s`（仿真 `20.60 s`），总位移 **`120.17 m`**；奔跑段 `< 4 m/s` 仅 `0.802 s`（均为 QTE 0.46× 慢动作窗），`< 0.5 m/s` 严格 **`0.000 s`**；
- 支撑脚世界滑步中位数 **`0.318 m/s`**，最大摆动踝高 `0.471 m`；全 15 处障碍锚点对齐误差 **`0.000～0.060 m`**；
- 头距四边最小留白 **`10.5%`**（全 1,273 帧均在画内），提示时主角屏高 **`37.2%`**；终结前首领最近距 **`5.541 m`**，劈浪与定格 **`4.663–5.054 m`**；
- 全中 `hp=100, brokenT=2.000s` / 全漏 `hp=76` / 跳过 `hp=100` 且 P2 布局三图一致；高档 `98–108 DC / 56k–97k tris`，中档 `54 DC / 61k tris`，低档 `42 DC / 49k tris`，三档同构同物，0 报错 / 0 坏着色器；破庙与铸钱场跨场回归通过；`typecheck` 0 错 + 10 套 Vitest（`373/373`）全过。
- 单帧边角记录：`sheet_p2.jpg` `8.0 s` 单帧（0.2 s）西南拐角左缘掠过实心城墙边角，主角头肩仍在画内（留白 ≥ 10.5%），`8.2 s` 即完全开阔。







