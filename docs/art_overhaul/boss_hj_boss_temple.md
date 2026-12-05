# T8-1 首领场改造：黄巾破庙（`hj_boss_temple` / `hj_temple` · 渠帅 石雷）

> 分支：`feat/art-boss-r1r3` · 目标：以「变（雷劈残殿）+ 远（破殿后展开的燃烧麦田）+ 院中大铜钟」重构第一关首领场，保持石雷招式与数值零改动。

---

## 一、改造成果

### 1. 远（高台悬崖 + 先遮后显的燃烧麦田远景 + 进场亮相镜头）
- **北沿敞开高台**：[roomMaps.ts](../../src/present/asm/roomMaps.ts) 将 `hj_boss_temple`（19×17）北沿缩至东西两角窄墩，敞开 15 格（29.4 m）视野；[shapeBuild.ts](../../src/present/asm/shapeBuild.ts) 为其北沿改建 0.56 m 低矮风化石栏与矮石阙出口；[hj_infill.ts](../../src/present/asm/hanmo/hj_infill.ts)（仅 `templeInfill` 的 `hj_boss_temple` 分支）去掉遮天的两层钟鼓楼，改为低矮焦石角台与火盆；[assemble.ts](../../src/present/asm/assemble.ts) 跳过北侧默认地标与北排槽位，并为 `farHorizon` 留出北向麦田谷地安全内框。
- **三层纯体素燃烧麦田（3 draw calls）**：[temple_vista.ts](../../src/present/asm/hanmo/temple_vista.ts) 在北沿切出 6.8 m 高台护坡崖壁与断石阶，台下铺展大片秋黄麦田与烧黑焦土，设 **三道横推的体素方块火线**（暗橙底 → 亮橙中 → 金黄顶，6 Hz 逐格跳动，post-ACES 校准橙金色、零偏粉）与 **三道横平竖直团状黑烟柱**（绝无 45° 斜线阶梯），远处为暗剪影残村望楼与黄昏金橙天际。
- **「先挡着、塌了才看见」进场亮相镜头**：[templeSetpiece.ts](../../src/present/act/templeSetpiece.ts) 进场播放约 2.20 s 过肩低机位镜头（0.25 s 后按键可跳过），掠过院中大铜钟望向北面完整立着的残殿——此时火海被殿身与后墙遮挡，仅从殿顶不对称破洞与中门缝隙漏出火光与远方烟柱。

### 2. 变（石雷 66% 血二阶段「天雷劈殿」转场 + 露天废墟新掩体）
- **约 3.60 s 崩坏演出**：[enemy.ts](../../src/present/act/enemy.ts) 在石雷进入二阶段（66% 血）时调用 `w.onBossPhase2?.(f)`（不改石雷招式与数值）触发 `templeSetpiece.startShift()`：
  1. 演出期间主角无敌且可跳过（0.45 s 后），先在地面亮起北殿与东西回廊的塌陷预警带；
  2. 粗大纯体素白金色天雷劈中残殿正脊，殿顶左右撕裂、大块梁瓦与后墙翻滚砸落，前排六根朱漆殿柱经破坏系统 `blocks.collapse` 碎塌；
  3. 支雷劈中院中大铜钟，钟声大作、方环声纹扩散，铜钟弹跳翻滚至南侧新掩体位 `(-3.6, 0, 3.3)`；
  4. 东西回廊檐顶分块崩落，八根回廊朱柱通过 `blocks.topple` 依次向院内连环倒塌；
  5. 尘烟散去时定格半拍（`2.45–3.12 s`）：整片燃烧麦田、横推火线与黑烟柱在废墟后豁然展开；结束时 `ensureHeroSafe()` 保证刘白站在安全空地。
- **二阶段战斗变化**：场地变为露天废墟，北面 2 根焦黑大梁与东西 2 处断柱瓦砾注册为真实掩体（合批为 1 个网格）并刷新寻路，暗色大块 silhouette 不撒碎渣；落雷预警与人物在土黄石板地上保持高可读性（`p1_320.png` 清晰可辨）。

### 3. 大（院中卧倒的古铜大钟）
- 按任务书不做巨像，在院中偏西放置一人多高的古铜大钟（暗铜绿氧化纹 + 鎏金乳丁 + 镂空钟口），平时作为掩体；战斗中石雷落雷劈在铜钟 3.1 m 内时（`onThunder` 钩子）铜钟会鸣响震颤并扩散金白声纹方环，转阶段时被支雷劈响并滚落到新位置。

---

## 二、修改文件一览

| 文件 | 变更说明 |
|---|---|
| `src/present/asm/roomMaps.ts` | 仅改 `hj_boss_temple`：北沿敞开 15 格，保留 19×17 与全部出口/0 台子约束 |
| `src/present/asm/shapeBuild.ts` | `hj_boss_temple` 北沿低石栏 + 矮石阙出口（加法） |
| `src/present/asm/assemble.ts` | `hj_boss_temple` 跳过北侧地标/北槽位、清透黄昏雾距、为 `farHorizon` 设麦田谷地内框（加法） |
| `src/present/asm/hanmo/hj_infill.ts` | 仅 `templeInfill` 新增 `hj_boss_temple` 分支：低矮焦石角台与回廊基座 |
| `src/present/asm/hanmo/temple_vista.ts` | 新增：6.8 m 破庙悬崖、三级黄昏色深秋黄麦田、三道横推方块火线、三道团状黑烟柱（仅 3 draw calls） |
| `src/present/asm/hanmo/hj_temple.ts` | `hj_boss_temple` 地面截齐北崖沿、暖黄灰石板可读性配色、接入 `buildTempleVista` |
| `src/present/act/templeSetpiece.ts` | 新增：一阶段单次绘制合批残殿与回廊、二阶段动态裂顶塌柱与回廊连环倒塌、可响可滚古铜大钟、亮相与转场镜头 |
| `src/present/act/enemy.ts` | 石雷转二阶段接入 `onBossPhase2`，`Thunder.bolt` 接入 `onThunder`（零数值/招式改动） |
| `src/present/act/show.ts` | 接入 `TempleSetpiece` 生命周期、防误暂停、相机覆盖与 `__dh.templeState/templeShift` |

---

## 三、性能对比（1280×720，`px=1`，实机真 GPU）

| 指标 | 改造前基线 (`before`) | 改造后 · 一阶段（稳态） | 改造后 · 二阶段（含石雷雷阵/护法） | 相对基线变化 |
|---|---:|---:|---:|---:|
| `__dh.stats()` Draw Calls | 89 | 93 | 157（含二阶段雷阵特效与 5 新增单位） | 一阶段 **+4.5%** |
| `__dh.stats()` 三角面数 | 96,706 | 85,950 | 79,764 | **−11.1% ~ −17.5%** |
| `__dh.perf(60)` 总 Draw Calls | 86 | 90 | 160（稳态 `world:shadow` 仅 7 次） | 一阶段 **+4.7%** |
| `__dh.perf(60)` 总三角面数 | 93,853 | 77,253 | 82,609 | **−17.7% ~ −12.0%** |
| `__dh.perf(60)` 总 GPU 耗时 | 1.44 ms | 1.52 ms | 1.40 ms | **−2.8% ~ +5.6%** |
| 场景点光源数（上限 12） | 6 | 4 | 4 | **−33.3%**（远低于上限） |

注：一阶段全部立着的大殿与 14 根梁柱合批为 1 个静态网格（`templePhase1Static`），仅在转阶段演出时切为动态积木件，塌完即销毁临时落块，二阶段本场仅留 3 个常驻网格（基座、合批瓦砾掩体、铜钟）+ 3 个远景网格；实测 `world:shadow` 仅 6～7 次、三角面低于基线 12%～17.7%，GPU 耗时 1.40 ms 优于基线。手机画质档下远景火线密度与塌落碎块数随 `effectLimit` 自动缩减。

---

## 四、测试与实机验收结果

- `npm run typecheck`：**通过（0 错误）**
- `npx vitest run tests/roomMaps.test.ts tests/airwalls.test.ts tests/roomShape.test.ts`：**307 / 307 通过**
- `ASM_LOCALE=hj_temple npx vitest run tests/asm.test.ts`：**3 / 3 通过**（48 场景，`slots empty >50%: none`）
- `npx vitest run tests/act.test.ts`：**26 / 28 通过**（2 条失败为上游 `feat/art-overhaul` 既有 `hud.ts` 与 `post.ts` `vigStage` 断言，与本次改动无关）
- 实机 `__dh.boss(0)` 全流程：
  - 进场亮相镜头正常、按键跳过无误暂停；
  - 一阶段战斗、石雷 66% 血自然触发「天雷劈殿」转场（殿顶裂塌、铜钟鸣滚、回廊柱连环倒塌、燃烧麦田豁然展开）、落地安全；
  - `__dh.bot(true)` 二阶段正常走位绕掩体并击杀石雷（`bossAlive: false`），顺利进入战后对话（`phase: 'talk', dialogueOn: true`）；
  - 全程控制台 **0 error**。

---

## 五、验收图路径

位于 `%TEMP%\ub_art\boss\hj_boss_temple\`（`C:\Users\liufengyun\AppData\Local\Temp\ub_art\boss\hj_boss_temple\`）：
- `SHEET.jpg`（六格拼图：改前战斗 / 改后一阶段 / 亮相镜头 / 转场裂殿 / 二阶段战斗 / 北沿远眺火海）
- `shift_sheet.jpg`（12 帧转场拼图）与 `shift.webm`
- `p1_320.png`（一阶段战斗帧缩至 320 像素宽可读性核验）

---

## 六、返工精修（V2，按任务八返工单）

### 改动要点
1. **麦田火线换 `Blaze` 像素火 + 点阵飘烟**：移除旧版方块堆叠火 `VoxelFieldFire` 与直筒黑烟柱，在 [templeSetpiece.ts](../../src/present/act/templeSetpiece.ts) 接入开始画面同源 `Blaze`（`src/present/act/title.ts`，约 9.5 cm 横平竖直像素格、四色硬边色带、12 帧步进、断开火星点与下窄上宽随风东飘的 Bayer 点阵烟），沿四道前后错落的横推火线一字排开；天边保留三道红橙横带。
2. **麦田去台板感、改起伏长条麦垄**：[temple_vista.ts](../../src/present/asm/hanmo/temple_vista.ts) 重做谷地麦田（仅 2 draw calls），火线前为有高低起伏的大片金黄长条麦垄与清晰深色垄沟，火线后为焦黑茬地与零星余烬条（无逐格碎点）。
3. **重檐残殿加高并做真残破**：大殿抬升至高约 9.4 m 的重檐大顶（显著高过 4.1 m 东西回廊），一阶段即设殿顶大塌洞（露焦黑断椽）、东侧檐角塌陷、东面两根断柱；敞开的中门、破洞与塌角背后直接透出成片真实跳动的 `Blaze` 橙红火光（无扁平色块、无一阶段上沿穿帮）。
4. **亮相镜头全身入画**：相机后撤至主角身后 6.3～6.8 m，主角全身（含鞋履与斗笠）稳落画面下三分之一，仰望重檐残殿与院中铜钟。

### V2 性能实测（1280×720，`px=1`）
- `__dh.stats()` Draw Calls：一阶段 **97**（较 V1 的 93 仅 **+4**，守住 +8 预算）、二阶段 **121**（较 V1 157 下降 36）；三角面一阶段 **89,834**、二阶段 **81,188**（均低于基线 96,706）。
- `__dh.perf(60)` 总 Draw Calls：一阶段 **92**（较 V1 的 90 仅 **+2**）、二阶段 **112**（较 V1 的 160 下降 48）；三角面 **79,881 / 73,399**（低于基线 14.9%～21.8%）；点光源 **4** 个（上限 12）。

### V2 新增验收图路径（`%TEMP%\ub_art\boss\hj_boss_temple\`，V1 旧图已归档至 `v1\`）
- `SHEET.jpg`（1928×752）、`shift_sheet.jpg`（1928×1504，每格 640×360）、`shift.webm`、`p1_320.png`
- `V1_V2.jpg`（2572×752，V1/V2 上下对照：一阶段 / 转场最好一帧 / 二阶段 / 场边远眺）
- `fire.png`（1926×540，麦田火线近景：游戏镜头 + 压低镜头并排）

