# T7 首领场样板：洛阳铸钱场（`mint` / `ly_mint` · 飞熊校尉 阎虎）

> 分支：`feat/art-boss-mint` · 目标：以「远 / 大 / 变」三字把洛阳铸钱场打造成《无锋》第一座可供后续三座首领场复用的标杆首领战舞台。

---

## 一、三字改造成果

### 1. 远（高台敞口 + 三层纯体素燃烧洛阳 + 进场亮相镜头）
- **北侧敞口高台**：[roomMaps.ts](../../src/present/asm/roomMaps.ts) 将 `mint`（22×19）北侧高炉/厚墙彻底敞开为 14 格宽（27.4 m）视野缺口，仅在西北角保留熔炼高炉基座（`c0..3 r0..5`）、东北角改建风箱绞盘残楼（`c18..21 r0..5`）。
- **低石栏与落差**：[shapeBuild.ts](../../src/present/asm/shapeBuild.ts) 为 `mint` 北边生成 8–11 体素（0.56–0.77 m）低石栏与矮铁栏杆，北门 `E` 改为无檐石阙短柱，彻底消除对远景天际线的遮挡；[ly_mint.ts](../../src/present/asm/luoyang/ly_mint.ts) 在 `PLAY.z0` 处精准切出 9.6 m 垂直台崖。
- **三层纯体素火城**：[mint_vista.ts](../../src/present/asm/luoyang/mint_vista.ts) 构建 9.6 m 夯土砌石悬崖、两条跌落崖底的熔铜飞瀑与三层纯体素远景——近景焦毁宫檐与断椽、中景成片燃烧坊市与量化跳格体素火团（`VoxelCityFire`，0 透明渐变雾与平滑火舌）、远景汉代南宫大殿与双阙城垣剪影映于绯红夜空（整套远景合并为 `mintVistaCity` / `mintVistaGlow` / `mintCityFire` 3 个 Mesh）。
- **进场亮相镜头**：[mintSetpiece.ts](../../src/present/act/mintSetpiece.ts) 在进场后（加载帘幕完全退去时）播放约 2.25 s 过肩低机位镜头，自刘白身后俯瞰铜人、高炉与三层火城再平滑升回战斗视角，0.25 s 后任意动作键可跳过，且不触发误暂停。

### 2. 大（十几米半熔汉代十二金人 + 铁链 + 真实掩体/可跳上巨掌）
- **十二金人雕塑**：[mintSetpiece.ts](../../src/present/act/mintSetpiece.ts) 采用 `COL_VOX = 0.14 m` 块状体素塑造场中偏北横卧的半熔铜人（东西跨度约 13 m）：
  - **铠甲躯干**：汉代札甲横纹与铜质束带，西侧腰口锯开并泛暗红熔橙、沿南侧坡面垂直滴落熔铜流柱，避免二阶段塌陷后悬空。
  - **可跳上巨掌**：西延摊平的青铜手掌（高约 0.68 m）注册为真实 `cover` 碰撞体，刘白可直接跳上站立或绕掌闪避。
  - **可滚落巨首**：3.36 m 高平脸方耳束发冠汉代武士俑巨首，一阶段被两条粗锻铁链锚定于东侧，与躯干共同构成开场掩体。

### 3. 变（阎虎 60% 血二阶段塌陷转场 + 四岛两梁 + 高对比预警）
- **可塌地面标记 `,`**：[roomShape.ts](../../src/present/asm/roomShape.ts) 与 [roomMaps.ts](../../src/present/asm/roomMaps.ts) 新增 `,` 字符（一阶段为可通行石板、二阶段塌陷为 `molten` 熔铜池），保留 `sp.pits[0]` 为原敞口熔铜槽以兼容全部既有地图测试。
- **单 DrawCall 熔铜合批与无缝接缝**：[molten.ts](../../src/present/asm/luoyang/molten.ts) 与 [puzzles.ts](../../src/present/act/puzzles.ts) 将多块次级塌陷熔铜池合批至单个 `LiquidCopper`（`moltenSubSurface`），并在相邻熔铜矩形的公共内边省略石埂与焦壳，塌陷后形成一整片连贯熔铜湖。
- **约 3.25 s 崩坏演出**：[enemy.ts](../../src/present/act/enemy.ts) / [ly_ai.ts](../../src/present/act/foes/ly_ai.ts) 在阎虎进入二阶段（60% 血）时触发 `onBossPhase2` → `mintSetpiece.startShift()`：
  1. 镜头拉高拉远俯瞰全场，演出期间主角无敌（不闪烁）且可随时按键跳过；
  2. 0.55 s 锚定巨首的铁链崩断并飞溅铁屑火花；
  3. 0.58–1.85 s 巨首沿东侧石梁弹跳滚落至南岛新掩体位 `(3.05, 0, 8.65)` 并更新碰撞与寻路；
  4. 0.95 s 起移除静态石板（`mintFloorStatic`），通过既有 `blocks.addFloor` + `blocks.sink` 由北向南分 5 波先亮先抖后逐排坠入熔铜，留下北/南/西/东四座岛与 `c7`/`c14` 两道窄石梁；
  5. 演出结束 `ensureHeroSafe()` 保证刘白必落安全岛（绝不陷在熔铜或滚落巨首内）。
- **二阶段战斗适配**：[show.ts](../../src/present/act/show.ts) 允许二阶段阎虎踩熔铜直行并扬起火星；[tele.ts](../../src/present/act/tele.ts) 在 `mint` 启用 `setTeleHighContrast(true)`（冷白高对比边线 + 深暗底衬），在亮橙熔铜面上清晰可读；落入熔铜维持非致命 −8 HP 并闪回岸边。

---

## 二、修改文件一览

| 文件 | 变更说明 |
|---|---|
| `src/present/asm/roomShape.ts` | `FixedPlan` 新增 `collapsible` 字段，`FloorGrid` 初始将其视为平地 |
| `src/present/asm/roomMaps.ts` | 新增 `,` 字符；重排 `mint` 22×19 布局（敞口北崖、西北高炉、东北绞盘楼、四岛两梁与可塌熔铜区） |
| `src/present/asm/shapeBuild.ts` | `mint` 北沿改低石栏 + 矮铁栏、北出口改矮石阙短柱 |
| `src/present/asm/assemble.ts` | `mint` 跳过北侧默认地标/后排槽位与填边 |
| `src/present/asm/luoyang/molten.ts` | `castPit` 支持跳过共享熔铜内边石埂；`LiquidCopper` 支持多矩形合批 |
| `src/present/asm/luoyang/mint_vista.ts` | 新增：9.6 m 台崖、双熔铜瀑布、三层纯体素燃烧洛阳与 `VoxelCityFire` |
| `src/present/asm/luoyang/ly_mint.ts` | 更新 `MINT_MOOD`（绯红夜空、去月盘、通透雾距），接入 `buildMintVista`（保留非 `mint` 组装测试回退） |
| `src/present/asm/luoyang/ly_infill.ts` | `mintHall` 西北角砌完整高炉、东北角砌风箱绞盘残楼 |
| `src/present/act/puzzles.ts` | 合并次级熔铜池至单实例 `moltenSubSurface` |
| `src/present/act/mintSetpiece.ts` | 新增：十二金人躯干/手掌/巨首、铁链、静态/波浪塌陷石板、进场与二阶段演出 |
| `src/present/act/tele.ts` | 新增 `setTeleHighContrast`（熔铜背景冷白高对比预警边线） |
| `src/present/act/enemy.ts`、`src/present/act/foes/ly_ai.ts` | 接入 `onBossPhase2` 回调（仅在阎虎切二阶段触发，不改动其招式与数值） |
| `src/present/act/show.ts` | 集成 `MintSetpiece` 生命周期、防误暂停、阎虎二阶段涉熔铜、`__dh.mintState/mintShift`、bot 涉熔铜避坑逻辑 |
| `tests/roomMaps.test.ts` | 允许字符集补充 `,` |

> **预烘焙提示**：`mint` 场景布局、北崖敞口与远景已重构，**主干合入前需重新烘焙 `mint` 的预烘焙场景包（scenery pack）**；本分支未触碰离线烘焙产物。

---

## 三、性能对比（1280×720，`px=1`，实机真 GPU）

| 指标 | 改造前基线 (`before`) | 改造后 · 一阶段 | 改造后 · 二阶段（四岛+熔铜海） | 相对基线变化 |
|---|---:|---:|---:|---:|
| `__dh.stats()` Draw Calls | 72 | 60–63 | 62 | **−14% ~ −12.5%** |
| `__dh.stats()` 三角面数 | 87,506 | 63,230–69,904 | 57,344 | **−34.5% ~ −20.1%** |
| `__dh.perf(60)` 总 Draw Calls | 66 | 62 | 68 | **−6.1% ~ +3.0%** |
| `__dh.perf(60)` 总三角面数 | 78,851 | 66,567 | 65,427 | **−17.0% ~ −15.6%** |
| `__dh.perf(60)` `world` GPU | 0.71 ms | 0.45 ms | 0.53 ms | **−36.6% ~ −25.4%** |
| `__dh.perf(60)` 总 GPU 耗时 | 1.50 ms | 0.93 ms | 0.86 ms | **−42.7% ~ −38.0%** |
| 场景点光源数（上限 12） | — | 8 | 8 | 符合上限 |

所有指标均显著优于「≤ 基线 +25%」红线，实测总三角面与 GPU 耗时均低于改造前基线。

---

## 四、测试与实机验收结果

- `npm run typecheck`：**通过（0 错误）**
- `npx vitest run tests/roomMaps.test.ts tests/airwalls.test.ts tests/roomShape.test.ts`：**307 / 307 通过**
- `ASM_LOCALE=ly_mint npx vitest run tests/asm.test.ts`：**3 / 3 通过**（24 组布局，`slots empty >50%: none`）
- `npx vitest run tests/act.test.ts`：**27 / 28 通过**（唯一失败为 `main` 已有 `vigStage` 断言，与本次改动无关）
- 实机 `__dh.boss(1)` 全流程：
  - 进场亮相镜头完整无黑屏、可跳过；
  - 一阶段战斗与二阶段 60% 血崩坏演出（断链 → 巨首滚落南岛 → 北向南塌陷成四岛两梁）触发与落地安全正常；
  - 故意跳入熔铜池实测：`hpBefore=80 → hpAfter=72`（精准 −8 非致命扣血 + 闪回安全南岛岸边 `[0, 12.2]`）；
  - 二阶段开启 `__dh.bot(true)` 成功在四岛与两石梁间周旋并击杀阎虎（`bossDead: true`），不卡死；
  - 全程控制台 **0 error**。

---

## 五、已知不足与后续可精修项

1. **熔铜材质在 ACES 下的暖粉色偏**：`LiquidCopper` 复用既有 `toneMapped: false` 橙红底色（与 `before.png` 一致），在大面积展开的二阶段熔铜海中偏洋红/暖粉，后续若全洛阳统一调色可把 `molten.ts` 中主色往深熔金橙微调。
2. **中景火团密度**：`VoxelCityFire` 当前共 15 处体素火团、偏克制以保 0.9 ms GPU 预算，若后续高画质档希望火势更烈，可按档位增配 6–8 处远端火星柱。
3. **预烘焙包**：如上所述，`mint` 离线预烘焙场景包需在合并前重新跑一次烘焙工具。

---

## 六、验收素材路径

所有截图与录像均位于 `%TEMP%\ub_art\mint\`（`C:\Users\liufengyun\AppData\Local\Temp\ub_art\mint\`）：
- `intro.webm` 与 `intro_sheet.jpg`（进场亮相镜头 6 格预览）
- `p1_fight.png`（一阶段实机战斗，1280×720）
- `shift.webm` 与 `shift_sheet.jpg`（二阶段崩坏演出 12 格预览）
- `p2_fight.png`（二阶段四岛熔铜实机战斗，1280×720）
- `before_after.jpg`（同角度改前 vs 改后拼接对照）
- `vista.png`（高台北栏俯瞰三层燃烧洛阳）
