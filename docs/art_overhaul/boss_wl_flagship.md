# T9-1 首领场改造：乌林楼船（`wl_flagship` / `wl_tower` · 水军都督 周默）

> 分支：`feat/art-boss-r4r5` · 目标：以「铁索连环战船阵与赤壁火海远景（远）+ 火烧断船、倒桅、断舷、落跳板（变）+ 七米高主桅望楼与双船江水（大）」重构第四关首领场，保持周默招式与数值零改动。

---

## 一、改造成果

### 1. 远（360° 长江夜水 + 22 艘铁索连环战船阵 + 真像素火 `Blaze` + 进场亮相镜头）
- **双船连环格局**：[roomMaps.ts](../../src/present/asm/roomMaps.ts) 将 `wl_flagship`（21×19，`brokenBridge: true`）改造成「主楼船 + 东侧连环僚舰」双舰场——主楼船（`cols 1..11`）前半截为可烧沉 `,` 船头（`rows 1..8`）、后半截为保留 `.` 船尾（`rows 9..17`），中间隔 1 格宽（1.96 m）深黑蓝江水渠（`col 12` `~`），东侧连环僚舰（`cols 13..19`）自带北船头 `E` 与东舷 `E` 出口；[shapeBuild.ts](../../src/present/asm/shapeBuild.ts) 取消江水边缘高墙并改为低矮木桩系缆墩；[assemble.ts](../../src/present/asm/assemble.ts) 跳过北侧旧地标、南前景栈桥及重复 `farHorizon`，清透夜雾（`fogD = 0.0065, mistA = 0`）。
- **四层纯体素赤壁连环战船远景（4 draw calls）**：[wl_flagship_vista.ts](../../src/present/asm/wulin/wl_flagship_vista.ts) 导出以 `sp.box` 为单一坐标源的 `flagshipLayout(box)`，渲染 360° 封死地平线的黑蓝长江夜水（`y = -2.2 m`）、两艘战船从甲板垂落江面的黑漆朱带船体与桨孔、远近三层共 22 艘连环战船与极远赤壁山崖，以及以 5 Hz 轻晃的碎方块火光倒影（延伸至中渠与沉船水域）。所有火船真火焰与风吹烟柱统一并入 [flagshipSetpiece.ts](../../src/present/act/flagshipSetpiece.ts) 的单个 `Blaze` 实例（0 块摞火）。
- **进场亮相镜头**：进场播放约 2.35 s 船尾低机位推镜（0.25 s 后按键可跳过），刘白全身稳落画面下三分之一，朱红御道线引导视线掠过西侧高桅望楼、右舷红盾墙、东侧连环僚舰与天边起火的赤壁船阵，随后平滑抬回 35° 战斗俯视角。

### 2. 变（周默 65% 血二阶段「火烧断船 · 跃舰死战」）
- **约 3.85 s 火烧沉江演出**：[r45_ai.ts](../../src/present/act/foes/r45_ai.ts) 仅在周默一转阶段（65% 血 Gate 1）加一行 `w.onBossPhase2?.(f)`（零招式/数值改动），[r45_hook.ts](../../src/present/act/regions/r45_hook.ts) 在 `burn()` 加 1 行水格判断防止火片浮在沉没江面上：
  1. `t = 0.14–1.15 s` 十四支亮橙体素火箭自西北火船群高抛落向主楼船船头，率先引燃船头真像素火 `Blaze`（火势由北向南推进，非整片瞬燃）；
  2. `t = 0.66 s` 起前半截甲板沿北向南分 6 波烧红掀翻坠入两米多深的长江（`blocks.sink`），露出水下焦黑断龙骨与 `L.sternZ0` 断口火线；
  3. `t = 1.42 s` 西侧 7.3 m 高主桅望楼底座起火并向东整根砸倒横卧后半截甲板（`blocks.topple`），永久注册为二阶段新掩体；
  4. `t = 1.92–2.38 s` 两船之间四道铁索迸火绷紧、右舷红盾木墙轰然炸碎入江，厚重双格宽木跳板砸下搭通东侧僚舰并即时刷新导航（`FLOOR` + `refreshNav()`）；
  5. `t = 2.60–3.32 s` 停半拍定格全景后切回战斗：周默退守东侧僚舰，玩家可走跳板或直接跃过 1.96 m 水渠在双舰之间死战，结束时执行 `ensureHeroSafe()` 与 `ensureFoesDry()` 确保绝不落坑。

### 3. 大（七米高西侧主桅望楼 + 双舰材质分区）
- **7.3 m 主桅望楼**：[flagshipSetpiece.ts](../../src/present/act/flagshipSetpiece.ts) 以 `blocks.addMass` 构建西侧主桅、斗台望楼、暖黄桅灯、竹肋硬帆与燕尾赤旗，一阶段长阴影横贯甲板，二阶段倒塌成横卧掩体。
- **双舰甲板对比与可读性**：[wl_tower.ts](../../src/present/asm/wulin/wl_tower.ts) 为主楼船后半截铺月夜冷灰桐油木板加朱红中线、为东侧僚舰铺偏暖旧木板，与黑蓝江水及橙金火焰清晰拉开层次，320 px 缩略图下刘白、周默、桅影与预警线依然清晰。

---

## 二、修改文件一览

| 文件 | 变更说明 |
|---|---|
| `src/present/asm/roomMaps.ts` | 仅改 `wl_flagship`：21×19 双船格局（可烧沉 `,` 船头 + 永久船尾 + 1 格水渠 `~` + 东侧连环僚舰） |
| `src/present/asm/shapeBuild.ts` | `wl_flagship` 跳过水边外墙、改矮木系缆墩、洁净挖通水格（加法） |
| `src/present/asm/assemble.ts` | `wl_flagship` 加入 `openNorthBoss`、清透江夜雾距、跳过默认 `farHorizon` 与南前景栈桥（加法） |
| `src/present/asm/wulin/wl_flagship_vista.ts` | 新增：`flagshipLayout(sp.box)` 单一坐标源 + 360° 长江夜水、双舰船体、22 艘连环战船与 5 Hz 碎方块火光倒影（4 draw calls） |
| `src/present/asm/wulin/wl_tower.ts` | 新增 `wl_flagship` 分支：双舰区分材质铺板、低矮红黑舷栏、四角火盆并接入 `buildFlagshipVista` |
| `src/present/act/flagshipSetpiece.ts` | 新增：单实例 `Blaze` 像素火、一阶段合批船头与红盾舷墙、7.3 m 可倒主桅望楼、沉没断龙骨、铁索跳板与亮相/转场演出 |
| `src/present/act/foes/r45_ai.ts` | 周默 65% 血 Gate 1 加一行 `w.onBossPhase2?.(f)`（零数值/招式改动） |
| `src/present/act/regions/r45_hook.ts` | `burn()` 加 1 行 `S.grid.at(x, z) !== 1` 保护防止火片悬空水上 |
| `src/present/act/show.ts` | 接入 `FlagshipSetpiece` 生命周期、一阶段刷怪限定主船、`ensureFoesDry` 与 `__dh.flagshipState/flagshipShift` |

---

## 三、性能对比（1280×720，`px=1`，实机真 GPU）

| 指标 | 改造前基线 (`before`) | 改造后 · 一阶段 | 改造后 · 二阶段（沉船+断口火+跳板） | 相对基线变化 |
|---|---:|---:|---:|---:|
| `__dh.stats()` Draw Calls | 76 | 72 | 85 | **−5.3% ~ +11.8%**（远优于 +25% 预算） |
| `__dh.stats()` 三角面数 | 108,042 | 55,330 | 52,348 | **−48.8% ~ −51.5%** |
| `__dh.perf(60)` 总 Draw Calls | 72 | 69 | 97（含周默齐射瞬态火片） | 一阶段 **−4.2%** |
| `__dh.perf(60)` 总三角面数 | 99,406 | 49,436 | 44,500 | **−50.3% ~ −55.2%** |
| `__dh.perf(60)` 总 GPU 耗时 | 3.37 ms | 3.55 ms | 3.00 ms | 均 ≤ 3.55 ms |
| 场景点光源数（上限 12） | — | 3 | 3 | 远低于 12 上限 |

---

## 四、测试与实机验收结果

- `npm run typecheck`：**PASS**（0 错误）。
- `npx vitest run tests/roomMaps.test.ts tests/airwalls.test.ts tests/roomShape.test.ts`：**307 / 307 PASS**（含所有 boss 场平地校验与物理边界校验）。
- `npx vitest run tests/act.test.ts`：**26 / 28 PASS**（仅 `hud.ts` 与 `post.ts` `vigStage` 两条 `feat/art-overhaul` 基线既有失败项，与本改造无关）。
- `ASM_LOCALE=wl_tower npx vitest run tests/asm.test.ts`：**`督造高阁: every layout builds clean` PASS**（24 组布局 `slots empty >50%: none`；`near-repeats` 为单地点单地标既有特性）。
- 实机闭环检查（Chrome D3D11，1280×720）：
  - 控制台 **0 error**；
  - 一阶段 -> 65% 血转阶段（火箭落头 -> 6 波沉船 -> 主桅东倒 -> 断舷落跳板）-> 二阶段跨船战斗全流程顺畅；
  - 实测刘白可一键跃过 1.96 m 水渠登陆东舰，落入沉船江水区会自动安全回岸；
  - `__dh.bot(true)` 从主楼船出发经跳板顺利渡舰至 `(17.6, 2.1)` 清完护卫并将周默打至残血（31 HP），无卡死。

---

## 五、验收产物路径

- 六格对照表：`%TEMP%\ub_art\boss\wl_flagship\SHEET.jpg`
- 12 格转场分解表（每格 640×360）：`%TEMP%\ub_art\boss\wl_flagship\shift_sheet.jpg`
- 转场完整录屏：`%TEMP%\ub_art\boss\wl_flagship\shift.webm`
- 320 px 可读性缩略图：`%TEMP%\ub_art\boss\wl_flagship\p1_320.png`
