# T9-2 首领场改造：崔府藏刀阁（`cx_hall` / `cx_vault` · 司空长史 崔玄）

> 分支：`feat/art-boss-r4r5` · 目标：以「三面墙从地到梁二十六柄比人还长的巨刀（大 / 第一眼）+ 万刀震落插满一地成阵与北墙屋顶塌开（变）+ 缺口外雪夜许都重檐与冷暖对撞（远）」重构终局首领场，保持崔玄招式与数值零改动。

---

## 一、改造成果

### 1. 大 / 第一眼（封闭暖烛高阁 + 三面二十六柄文家巨刀墙 + 抬头亮相镜头）
- **宏阔平地藏刀大殿**：[roomMaps.ts](../../src/present/asm/roomMaps.ts) 将 `cx_hall`（22×20）北端拓宽为 14 格（27.4 m）大跨度可塌北壁，保留全部平地与北/东两处出口；[cx_infill.ts](../../src/present/asm/cui/cx_infill.ts)（仅 `roomId === 'cx_hall'` 分支）将东西两侧内墙与西北/东北角墩拔高至 5.4 m 粗大朱柱木阁，留出整洁深红木壁面承托巨刀。
- **二十六柄比人还长的体素环首大刀（仅 2 draw calls）**：[cxHallSetpiece.ts](../../src/present/act/cxHallSetpiece.ts) 以两张 `InstancedMesh`（刀身本体 + 亮钢刃缘与金环高光）合批全部 26 柄 2.28 m 巨型汉式环首刀——西壁 9 柄（3 间×3 层）、东壁 9 柄（3 间×3 层，洁净避开东出口）、北壁 8 柄（中龛两侧各 4 层），全部横挂、宽刀面朝向殿内，在暖黄烛火下逐格闪亮。
- **低机位抬头亮相镜头**：进场播放约 2.40 s 推抬镜头（0.25 s 后按键可跳过），刘白全身稳落画面下三分之一，视角自南门口低处缓缓抬起、扫过三面横刀巨墙与头顶深木屋桁，最终停在阁深处背立的崔玄（`cxIntroCui`）身上，随后平滑升回 35° 战斗视角。

### 2. 变（崔玄 2/3 血二阶段「万刀震落 · 崩壁露雪」）
- **约 3.90 s 转场演出**：[r45_ai.ts](../../src/present/act/foes/r45_ai.ts) 仅在崔玄一转阶段（66% 血 Gate 1，序章跳过）加一行 `w.onBossPhase2?.(f)`（零招式/数值改动）：
  1. `t = 0.22–2.10 s` 26 柄壁挂巨刀先在木架上共振震颤，随后分四波凌空脱离、在地板对应落点先亮细长红金预警条，旋落刺入暗红木地并迸出冷白火花与木屑；其中 14 柄在中庭排成留有 ≥ 3.8 m 宽敞过道的刀阵掩体（插地后露出 1.67 m，仅略齐人物头顶不遮挡战斗），12 柄斜插外廊与碎北口；
  2. `t = 1.60–2.65 s` 6 段北墙木壁与 4 块重型北半边木桁黑瓦屋顶轰然向外崩塌翻坠，露出北缘碎木残桩与吹入殿内的雪堆，大雪（240 粒方块雪点）自缺口直灌阁内；
  3. `t = 2.65–3.35 s` 停半拍定格全景后切回战斗：注册 14 枚中庭落刀掩体碰撞并即时刷新导航（`refreshNav()`），执行 `ensureHeroSafe()` 与 `ensureFoesSafe()` 确保绝不卡入刀体。

### 3. 远（雪夜许都重檐远景 + 冷月/暖烛对撞）
- **三层纯体素雪夜许都远景（3 draw calls）**：[cx_hall_vista.ts](../../src/present/asm/cui/cx_hall_vista.ts) 导出以 `sp.box` 为单一坐标源的 `cxHallLayout(box)`，在北墙之外砌出覆雪青石庭院、两株傲雪老红梅、近中远三层平直深出檐黑瓦雪顶许都重檐与点点暖黄木棂灯窗、外城垣望楼与雪山，360° 封死地平线。
- **冷暖光色各半边**：[assemble.ts](../../src/present/asm/assemble.ts) 为 `cx_hall` 开启冬夜寒月天空（一阶段被完好北墙与深屋顶完全遮严）；二阶段崩壁瞬间，3 盏冷蓝月光点光源自北缺口渐亮漫过北半殿地板与雪堆，与南半殿 2 盏暖黄烛光点光源形成强烈冷暖对撞（总点光源仅 5 个）。
- 注：序章巨手回归二阶段为任务书可选加分项（“排不进去就不做，别做一半”），本期未塞半成品，专注做实核心刀阵与崩阁雪夜演出。

---

## 二、修改文件一览

| 文件 | 变更说明 |
|---|---|
| `src/present/asm/roomMaps.ts` | 仅改 `cx_hall`：拓宽北端 14 格可塌北壁，保持 22×20 纯平地与双出口 |
| `src/present/asm/shapeBuild.ts` | `cx_hall` 北缘改低青石木门槛与矮门墩（加法） |
| `src/present/asm/assemble.ts` | `cx_hall` 加入 `openNorthBoss`、跳过重复 `farHorizon`、开启雪夜寒月天空（加法） |
| `src/present/asm/cui/cx_hall_vista.ts` | 新增：`cxHallLayout(sp.box)` + 阁外傲雪红梅、三层许都重檐暖窗、外城垣与雪山（3 draw calls） |
| `src/present/asm/cui/cx_vault.ts` | 新增 `cx_hall` 分支：移除旧封闭北墙与暗室、置四角汉式连枝铜灯并接入 `buildCxHallVista` |
| `src/present/asm/cui/cx_infill.ts` | 新增 `cx_hall` 分支：东西 5.4 m 粗柱高木壁与西北/东北角墩（专供 26 柄巨刀与崩壁框景） |
| `src/present/act/cxHallSetpiece.ts` | 新增：26 柄 `InstancedMesh` 巨刀、可塌北墙与半边屋顶、吹雪粒子、冷暖动态光与亮相/转场演出 |
| `src/present/act/foes/r45_ai.ts` | 崔玄 66% 血 Gate 1 加一行 `w.onBossPhase2?.(f)`（零数值/招式改动，序章不触发） |
| `src/present/act/show.ts` | 接入 `CxHallSetpiece`、亮相背立崔玄 `cxIntroCui`、`ensureFoesSafe` 与 `__dh.cxHallState/cxHallShift` |

---

## 三、性能对比（1280×720，`px=1`，实机真 GPU）

| 指标 | 改造前基线 (`before`) | 改造后 · 一阶段 | 改造后 · 二阶段（26 刀落地 + 雪夜许都 + 落雪） | 相对基线变化 |
|---|---:|---:|---:|---:|
| `__dh.stats()` Draw Calls | 63 | 63 | 65（稳态 perf）/ 118（含棋阵预警瞬态） | 稳态 **0% ~ +3.2%** |
| `__dh.stats()` 三角面数 | 82,874 | 54,186 | 62,578 | **−24.5% ~ −34.6%** |
| `__dh.perf(60)` 总 Draw Calls | 56 | 62 | 65 | **+10.7% ~ +16.1%**（远优于 +25% 预算） |
| `__dh.perf(60)` 总三角面数 | 76,626 | 56,324 | 39,609 | **−26.5% ~ −48.3%** |
| `__dh.perf(60)` 总 GPU 耗时 | 3.17 ms | 3.33 ms | 3.04 ms | 二阶段反快于基线 |
| 场景点光源数（上限 12） | — | 2（暖烛） | 5（2 暖烛 + 3 冷月） | 远低于 12 上限 |

---

## 四、测试与实机验收结果

- `npm run typecheck`：**PASS**（0 错误）。
- `npx vitest run tests/roomMaps.test.ts tests/airwalls.test.ts tests/roomShape.test.ts`：**307 / 307 PASS**（含所有 boss 场平地校验与物理边界校验）。
- `npx vitest run tests/act.test.ts`：**26 / 28 PASS**（仅 `hud.ts` 与 `post.ts` `vigStage` 两条 `feat/art-overhaul` 基线既有失败项，与本改造无关）。
- `ASM_LOCALE=cx_vault npx vitest run tests/asm.test.ts`：**`藏刀阁: every layout builds clean` PASS**（24 组布局全部无错；`near-repeats` 为单地点单布局既有特性）。
- 实机闭环检查（Chrome D3D11，1280×720）：
  - 控制台 **0 error**；
  - 进场抬头亮相（三面 26 刀 + 背立崔玄）-> 一阶段 -> 66% 血转阶段（26 刀震落插地成阵 + 北墙屋顶塌开露雪夜许都与落雪）-> 二阶段刀阵对决全流程顺畅；
  - `__dh.bot(true)` 在 14 枚插地刀阵掩体间流畅绕行并于 **9.1 s** 内斩杀崔玄（`bossDead: true`），无卡死。

---

## 五、验收产物路径

- 六格对照表：`%TEMP%\ub_art\boss\cx_hall\SHEET.jpg`
- 12 格转场分解表（每格 640×360）：`%TEMP%\ub_art\boss\cx_hall\shift_sheet.jpg`
- 转场完整录屏：`%TEMP%\ub_art\boss\cx_hall\shift.webm`
- 320 px 可读性缩略图：`%TEMP%\ub_art\boss\cx_hall\p1_320.png`
