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

