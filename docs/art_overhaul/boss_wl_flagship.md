# T9-1 首领场改造：乌林楼船（`wl_flagship` / `wl_tower` · 水军都督 周默）

> 分支：`feat/art-boss-r4r5` · 目标：以「四档明度/色相清晰拉开（湿褐甲板与暖光斑 / 更暗黑蓝江水与碎火倒影 / 低半层浅帆暖灯邻船 / 最亮浅木浅米色帆主桅望楼）+ 两侧齐射长尾体素火箭、船头烧沉、专属主桅倒塌节拍与浅米色倒帆掩体 + 焦黑断口余烬与橙色火边光 + 焦黑残骸托火」精修第四关首领场，保持周默招式与数值零改动。

---

## 一、返工精修成果（v2）

### 1. 一阶段四档明度拉开（彻底告别整屏暗藏蓝）
- **甲板**：[wl_tower.ts](../../src/present/asm/wulin/wl_tower.ts) 与 [flagshipSetpiece.ts](../../src/present/act/flagshipSetpiece.ts) 船头（统一改用 `toon()` 材质无缝衔接）均改深湿褐桐油木板（比旧版暗蓝灰高一档），在火盆与主桅提灯下方铺出大块直角暖光斑。
- **江水**：[wl_flagship_vista.ts](../../src/present/asm/wulin/wl_flagship_vista.ts) 江面压深为更暗的黑蓝色（`0x030914`/`0x050e1e`），压低西舷栏（`0.28m`）并在西舷外与东侧 `col 12` 水渠内铺满亮橙/金黄碎方块倒影与暖灯点，320 px 缩略图下仍一眼分清甲板与江水。
- **邻船**：左右及船头近层连环僚舰甲板低半层（`y = -0.65m`），统一配粗大收卷浅米色帆（`0xd8ccb4`/`0xe8dec8`）与成排暖黄舷灯窗，在战斗镜头左右与上沿清晰露出。

### 2. 主桅望楼辨识度与专属倒塌节拍
- **全船最亮大件**：主桅改浅暖木色（`0xa88258`/`0xc29a6c`），横桁卷起粗壮浅米色硬帆，望斗挂醒目发光暖灯，杆顶挂周默红金大令旗，俯视一阶段一眼认出是主桅。
- **专属倒塌节拍 + 明亮倒帆掩体**：转场 `1.30–2.46s` 镜头专给主桅一拍——预警亮起 → 整根浅木主桅带着浅米色帆向东砸落甲板迸出木屑并震屏 → 落地后展开 `flagshipFallenSailSpread` 浅米色倒帆与红旗，二阶段掩体轮廓明亮清楚。

### 3. 断口焦黑余烬、橙色火边光与水渠火倒影
- **焦黑带与余烬**：`flagshipSunkenKeel` 在二阶段断口北缘留出 1.6m 宽焦黑烧痕带，内嵌 `flagshipBreakEmbers` 一明一暗呼吸闪烁的余烬方块。
- **橙色火边光**：断口设 3 盏橙色点光（全场景共 4 盏，远低于 12 上限）照亮近处人物、舷栏与倒桅朝火一侧；两船水渠内开启 `flagshipP2ChannelRefl` 5 Hz 跳动橙金火倒影。

### 4. 火箭来路与焦黑残骸托火
- **头半秒火箭齐射**：转场 `0.04–1.05s` 自左右两侧僚舰齐射 18 支 2.6m 长尾亮橙体素火箭，在 `shift_sheet.jpg` 第 2–3 格清晰可见落向船头后才引燃火海。
- **残骸托火（零空水漂火）**：远景火船与沉没船头全部 `Blaze` 火点降至焦黑船体与半沉焦黑肋骨/断桅残骸之上（去掉旧版悬空与整块亮橙平面），`vista.png` 绝无空水漂火。

---

## 二、修改文件一览

| 文件 | 变更说明 |
|---|---|
| `src/present/asm/wulin/wl_tower.ts` | 双船甲板改深湿褐木色与直角暖光斑、压低西舷栏显出江水 |
| `src/present/asm/wulin/wl_flagship_vista.ts` | 江水压深黑蓝、加西舷与水渠碎火倒影、邻船低半层加浅米色收帆与成排暖灯、远景火点落于焦黑肋骨残骸上 |
| `src/present/act/flagshipSetpiece.ts` | 船头改 `toon()` 湿褐木板无缝对齐、浅木浅米色帆主桅+红金令旗+望斗暖灯、18 支两侧长尾火箭、专属倒桅节拍与浅米色倒帆、断口焦黑带/闪烁余烬/橙色点光/水渠火倒影、沉船焦黑残骸托火 |

---

## 三、性能对比（1280×720，`px=1`，实机真 GPU）

| 指标 | 改造前基线 (`before`) | v2 · 一阶段 | v2 · 二阶段（沉船 + 断口火 + 倒帆 + 跳板） | 相对基线变化 |
|---|---:|---:|---:|---:|
| `__dh.stats()` Draw Calls | 76 | 66 | 96（含周默火雨与守卫瞬态） | 一阶段 **−13.2%** |
| `__dh.stats()` 三角面数 | 108,042 | 47,596 | 52,368 | **−51.5% ~ −55.9%** |
| `__dh.perf(60)` 总 Draw Calls | 72 | 70 | 114（含周默齐射瞬态火片） | 一阶段 **−2.8%** |
| `__dh.perf(60)` 总三角面数 | 99,406 | 53,968 | 55,044 | **−44.6% ~ −45.7%** |
| `__dh.perf(60)` 总 GPU 耗时 | 3.37 ms | 0.97 ms | 1.08 ms | 显著优于基线 |
| 场景点光源数（上限 12） | — | 1（左舷火光） | 4（左舷 + 断口 3 盏橙光） | 远低于 12 上限 |

---

## 四、测试与实机验收结果

- `npm run typecheck`：**PASS**（0 错误）。
- `npx vitest run tests/roomMaps.test.ts tests/airwalls.test.ts tests/roomShape.test.ts`：**307 / 307 PASS**。
- `npx vitest run tests/act.test.ts`：**26 / 28 PASS**（仅 `hud.ts` 与 `post.ts` `vigStage` 两条主线既有红项）。
- `ASM_LOCALE=wl_tower npx vitest run tests/asm.test.ts`：**`督造高阁: every layout builds clean` PASS**（24 组布局 `slots empty >50%: none`）。
- 实机闭环检查（Chrome D3D11，1280×720，无调试按钮）：
  - 控制台 **0 error**；
  - 亮相（无横幅遮挡）-> 一阶段四档分明 -> 65% 血转场（双舷 18 支长尾火箭 -> 船头 6 波烧沉 -> 专属倒桅展浅帆 -> 断舷砸跳板）-> 二阶段双舰跨船死战；
  - 故意落入沉船江水实测扣非致命伤（`80 -> 68 HP`）并安全回岸（`inPit: false`）；
  - `__dh.bot(true)` 经跳板渡舰清场并斩杀周默（`bossDead: true`, `bossHp: 0`, `liveFoes: []`），无卡死。

---

## 五、验收产物路径

- 六格对照表：`%TEMP%\ub_art\boss\wl_flagship\SHEET.jpg`
- 12 格转场分解表（每格 640×360）：`%TEMP%\ub_art\boss\wl_flagship\shift_sheet.jpg`
- 转场完整录屏：`%TEMP%\ub_art\boss\wl_flagship\shift.webm`
- 320 px 可读性缩略图：`%TEMP%\ub_art\boss\wl_flagship\p1_320.png`
- v1 / v2 上下对照表：`%TEMP%\ub_art\boss\wl_flagship\V1_V2.jpg`（旧版已归档至 `v1\`）
