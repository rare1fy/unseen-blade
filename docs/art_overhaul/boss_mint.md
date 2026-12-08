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

---

## 七、返工二版（V2）美术全面精修记录（2026-12-05）

针对一版「结构过关、美术未到位」的验收意见，按五项顺序逐一返工并实机逐图核验：

### 1. 铜水与远景火的颜色、质感与光照（根治偏粉/果冻块）
- **根因修复（[post.ts](../../src/present/look/post.ts)）**：定位到一版铜水与火在色调映射后偏洋红/生肉粉的真正根因——`post.ts` 中先做 `uSat > 1` 饱和度拉升再进 `aces(col)`，高饱和橙色的蓝通道被拉为负值，而未钳制的 `aces(x)` 二次项把负蓝值翻转为正蓝（最高 +0.49），直接把纯橙扭成洋红粉。在 `aces(x)` 入口加入 `vec3 p = max(x, vec3(0.0))` 后彻底根治。
- **三色阶熔铜 + 浮壳板 + 按格流动（[molten.ts](../../src/present/asm/luoyang/molten.ts)）**：
  - 实测截屏取色（见 `copper_swatch.png`）：浮壳暗板 `#2A262F`（V=18%），**一阶暗红橙底 `#D77746`（H=20.3°）**、**二阶亮橙流带 `#E7B151`（H=38.4°）**、**三阶金黄芯 `#EAD657`（H=51.8°，仅占约 11% 面积）**，主色严格落在 20°～40° 橙金区、零白色碎斑与噪点；
  - 表面改为大块暗红近黑结壳板（4×3～5×4 格）浮在发亮正交熔铜缝上，缝内亮带与一阶段中槽均按 3.8 Hz 节拍逐格移位；
  - 去掉一阶段隐含塌陷坑周边在地面染出的土黄边带，改由 3 盏橙色熔铜点光（`0xff7c14`，上限 3 盏）+ `hemiGround: 0x98420a` 为岛沿、铜人下沿、阎虎与刘白下半身打出真实橙色边光。
- **三层火城去霓虹条 + 聚焦四处大火与体素烟柱（[mint_vista.ts](../../src/present/asm/luoyang/mint_vista.ts)）**：
  - 撤掉所有挂在 `glowMesh` 上像电子霓虹线的屋檐亮条，改在 `staticMesh` 上仅对紧邻大火的屋顶侧檐做受光暖橙着色；
  - 远景火收敛为 4 处成片大火，由暗红橙底块 → 亮橙中段 → 更小更稀的金黄顶端方块组成，按 6 Hz（10 帧/拍）逐格上跳，每处大火上方升起成团错落的深灰体素烟柱（无 45° 斜线阶梯）。

### 2. 冷灰石板台面与战斗可读性（[ly_mint.ts](../../src/present/asm/luoyang/ly_mint.ts)、[shapeBuild.ts](../../src/present/asm/shapeBuild.ts)、[mintSetpiece.ts](../../src/present/act/mintSetpiece.ts)、[tele.ts](../../src/present/act/tele.ts)）
- 铸钱高台全部石板、北栏杆、石桥及一阶段静态塌陷盖板统一改为冷调深灰石板（`0x434a54` / `0x3e454e`，极淡石缝 `0x323842`），暖色完全让给熔铜、炉火与铜人断口；二阶段每座岛边缘压出一圈 3 体素宽深色石沿（`0x22272f`），岛间跳跃间隙一目了然。
- 一阶段熔铜仅保留单格横槽（`roomMaps.ts` 调整为单行 `~` 槽），画面下方不再被大面积熔铜占据；`p1_fight.png` 缩至 320px 宽时，铜人、橙色铜水、阎虎、刘白与冷白描边预警依然一眼辨识。

### 3. 汉代十二金人雕塑重做并北移（[mintSetpiece.ts](../../src/present/act/mintSetpiece.ts)）
- 整体移至北侧三分之一（`z = -16.6..-10.8`），南侧三分之二完全敞开供阎虎冲锋；锚定铁链改为沿 X/Z 正交布置，彻底消除一版的斜线阶梯感。
- 彻底去掉浅卡其绿条纹与平顶方盒盖：改为暗青铜本色（`0x413a2d`）+ 暖铜受光面（`0x6e5c3e`）+ 凹处铜绿氧化（`0x225448`）+ 烤火橙边（`0x823b14`/`0xb65616`）。
- 雕塑出清晰躺卧人形：**后仰微歪的汉代束发梁冠巨首**（额、眉弓、两道闭合横眼缝、鼻梁、颧骨、长耳、收颌，二阶段滚落南岛后同样后仰朝镜头可读）→ **双宽肩 + 交领右衽胸甲** → **大块两色阶札甲躯干 + 铸铜腰带** → **朝向熔铜沟发光流铜的锯断腰口** → **伸出的铠甲巨臂与掌心朝上、五指分段分开的巨掌**（刘白可直接跳站掌心）。

### 4. 二阶段崩坏转场强化（[blocks.ts](../../src/present/act/blocks.ts)、[mintSetpiece.ts](../../src/present/act/mintSetpiece.ts)、[puzzles.ts](../../src/present/act/puzzles.ts)）
- 塌陷预警改用 `quietWarn`（清晰冷白细边 + 极淡暖橙底，不再整排发白盖画面）；
- `blocks.sink` 新增 `tumble` + `splash`：每块 6 体素（0.42 m）厚的深灰石板先微翘再翻滚沉入熔铜，入池瞬间炸起橙金体素水花方块；
- 第 6 波全部沉没的瞬间（`t = 2.72 s`）触发 `flareCopper(1.0)` + 全池升腾余烬热浪方块，镜头定格停半拍（`2.70–3.30 s`），形成整段最具冲击力的一帧。

---

## 八、V2 性能实测、测试与验收素材

### 性能对比（1280×720，`px=1`，实机真 GPU）

| 指标 | 改造前基线 (`before`) | V2 · 一阶段 | V2 · 二阶段（四岛+熔铜海） | 相对基线变化 |
|---|---:|---:|---:|---:|
| `__dh.perf(60)` 总 Draw Calls | 66 | 52（清怪后稳态） | 72 | **−21.2% ~ +9.1%** |
| `__dh.perf(60)` 总三角面数 | 78,851 | 51,193–69,745 | 60,811 | **−35.1% ~ −11.5%** |
| `__dh.perf(60)` `world` GPU | 0.71 ms | 0.74 ms | 0.65 ms | **−8.5% ~ +4.2%** |
| `__dh.perf(60)` 总 GPU 耗时 | 1.50 ms | 1.37 ms | 1.15 ms | **−23.3% ~ −8.7%** |
| 场景点光源数（上限 12） | — | 8 | 8 | 符合上限 |

### V2 测试与实机验收
- `npm run typecheck`：**通过（0 错误）**
- `npx vitest run tests/roomMaps.test.ts tests/airwalls.test.ts tests/roomShape.test.ts`：**307 / 307 全部通过**
- `ASM_LOCALE=ly_mint npx vitest run tests/asm.test.ts`：**3 / 3 通过**
- `npx vitest run tests/act.test.ts`：**27 / 28 通过**（唯一红为 `main` 既有 `vigStage` 断言）
- 实机 `__dh.boss(1)` 全流程：进场亮相、一阶段战斗、二阶段翻沉转场与定格、落铜扣血（`80 → 72`，安全回南岛 `[0, 12.2]`）、二阶段 `__dh.bot(true)` 独立击杀阎虎（`bossAlive: false`），全程控制台 **0 error**。

### V2 验收图清单（`%TEMP%\ub_art\mint\`，旧版已归档至 `v1\`）
- `p1_fight.png`、`p2_fight.png`、`vista.png`、`colossus.png`
- `intro.webm`、`intro_sheet.jpg`（6 帧）、`shift.webm`、`shift_sheet.jpg`
- `copper_swatch.png`（熔铜与体素火 2× 局部放大 + 三色阶实测 HEX/RGB/HSV 色值）
- `V1_V2.jpg`（V1 与 V2 的 `p1_fight` / `p2_fight` 并排对照）

---

## 九、二阶段转场 V2（17a · 12 秒近景环绕 + 4 拍 QTE + 熔铜流体 + 南宫塌顶，2026-12-06）

> 分支：`feat/art-sp-mint` · 沿用 `templeSetpiece.ts` 样板基础设施（`CineShotPlayer`、`CineLens`、`SetpieceQteChain`、`CineActing`、`elementFx.ts`），把铸钱场 3.85 s 俯瞰转场升级为 12.0 s 近景环绕动作演武；结束后四岛两梁与滚落巨首终态 `(3.45, 1.36, 10.2)` 与改前 100% 一致。

### 1. 四步落地内容
1. **12 s 时间轴与低机位近景环绕镜头（`mintSetpiece.ts`、`show.ts`）**：
   - `CineShotPlayer` + `CineLens` 驱动 12.0 s 环绕运镜（前兆 `0–1.5s` → 塌陷与 QTE `1.5–9.0s` → Hero Hold `10.0–11.15s` → 回落战斗视角 `11.15–12.0s`），全程保持主角 50–65% 屏高，仅在 `t = 7.45s` 由贴镜滚过的巨首掩护一次无感知硬切。
   - 新增 `__dh.mintQte` / `__dh.mintFreeze` / `__dh.mintSkip` / `__dh.mintElement` 调试接口，支持 Esc/手柄/屏幕长按跳过，且普通结束与跳过终态完全一致。
2. **场内塌陷、熔铜流体与锻铁链（`elementFx.ts`、`molten.ts`、`puzzles.ts`、`mintSetpiece.ts`）**：
   - 在 `elementFx.ts` 末尾新增可复用 `MoltenCopperSystem`（2 DrawCalls + 1 低位橙光点光源：高重力暗壳粘稠熔铜团、结痂回封坑、8 层台阶不规则熔铜柱、鼓包裂壳）与 `ForgedIronChainRig`（1 DrawCall：拉紧烧红铁链、崩断甩鞭、斩碎方铁环）。
   - 用 2 DrawCalls 的 `RingSlabCollapseField` 替换原 60+ 独立塌陷石板，按由外向内沿机位环绕顺序亮缝→翘起→翻滚落池，同步驱动 `LiquidCopper.setSurfaceState` 整池升浪裂壳与十二金人躯干软化下垂。
3. **4 拍高速 QTE 链与 `CineActing` 角色表演（`mintQteChoreo.ts`、`mintSetpiece.ts`）**：
   - `SetpieceQteChain`（`seenKey: 'mint_collapse'`）：Beat 1 `2.60s` 闪避下沉石板 → Beat 2 `4.60s` 跨跃熔铜柱落上巨掌 → Beat 3 `6.60s` 斩断烧红甩链 → Beat 4 `8.15–8.80s` 蓄力松手接下阎虎大钺劈砍（4/4 全中触发开场破势 `POISE_BREAK_DUR`，失误每拍非致命 −6 HP）。
   - 刘白与阎虎均由 `CineActing` 多阶段关键帧 + 世界空间链式丝带模拟驱动；Beat 2 空中 9 阶段逐帧演变无僵滞，阎虎大钺保持 `weapon.z = 0` 确保月牙刃口朝前劈落，实机斩击拖尾取自真实刀骨 `slashArc.bladeStep`。
4. **北崖外远景大事件（`mint_vista.ts`）**：
   - 约 `t = 6.0s` 触发 `setMintVistaCollapse(0 → 1)`：远景洛阳南宫大殿上层屋顶倾塌下坠，原地窜起金橙体素火星柱，中景四处大火连成一片，在 Hero Hold 中映衬刘白与阎虎对峙剪影。

### 2. 性能与验收汇总（`%TEMP%\ub_art\v2\mint\run1\`）
- **性能对比（1280×720，`px=1`）**：
  - 改前：一阶段 `58 calls / 59,710 tris`，旧转场峰值 `133 calls / 70,940 tris`，二阶段 `70 calls / 72,982 tris`。
  - 改后：转场峰值 **`81 calls / 75,592 tris`**（相对旧 P2 仅 **1.16× calls / 1.04× tris**，远低于 ≤1.4× 上限，且比旧转场峰值下降 **39% DrawCalls**）；二阶段稳态 **`68 calls / 62,498 tris`**；中画质 `44 calls / 57,922 tris`，低画质 `37 calls / 58,072 tris`（全三档 0 error / 0 badShaders，点光源 9 ≤ 12）。
- **测试**：`npm run typecheck` 通过；`vitest` 10 个测试套件 **373 / 373 全部通过**。
- **验收素材**：`shots.jpg`、`beat1.jpg`–`beat4.jpg`、`all.webm`、`all_slow.webm`、`miss.webm`、`before_after.jpg`、`p2_layout.jpg`、`element.jpg`、`temple_check.jpg`、`perf.json`、`auto.json`、`miss.json`。

---

## 十、17a2 返工精修（2026-12-06 · `run1b` 四处硬伤与两项收尾）

针对首轮独立重拍验收指出的四处硬伤与两处遗留项，分三步逐项返工、逐帧核验并推远端：

1. **镜头与走位（`mintSetpiece.ts`、`mintQteChoreo.ts`）**：
   - **主角全程在画**：修复 `t = 7.45s` 巨首掩护硬切后与 Beat 4 接刀后主角出画问题；硬切首帧起刘白即完整位于安全框内，全段 0 帧头出画/贴边（`final_samples.json` 逐帧审计 `bad_hero: []`）。
   - **阎虎前三拍与第四拍调度**：前兆顿钺后留在北岛东侧（距主角 8.1–9.7 m，隔塌陷石板与熔铜，绝不进 4 m 内），并在背景演武（举钺怒吼、缓步巡视、断链时回头望向巨首）；Beat 4 接刀后改为贴地后挫 2.9 m 拄钺单膝稳住（不再飞上天），Hero Hold 与主角隔亮铜对峙 **5.63 m**（4–7 m 标尺）；回战斗镜头 `10.65–12.00 s` 加入完整可见后跃（蹲蓄 → 腾空越铜湖 → 落北岛扬尘，无瞬移/飘移）。
   - **Hero Hold 精修**：压紧至 **0.90 s**（`9.75–10.65 s`），刘白改四分之三侧身接刀余势、飘带回荡，对面 5.63 m 阎虎拄钺喘气，背后北崖外南宫塌顶与火星柱居中映衬。
2. **熔铜鼓包、多格熔坨与深色青铜巨掌（`elementFx.ts`、`mintSetpiece.ts`）**：
   - 废除图腾柱式铜柱与单格碎块，改为底宽 > 2.4× 高度的同心收敛「馒头形」熔铜鼓包（0 悬空格、0 横伸枝杈）；深色浮皮随鼓包撑裂并贴坡下滑，顶峰甩出 4 坨多格粘连重坨（低抛快落），塌回后砸出亮坑并由外向内重新结深色浮皮合拢。
   - 巨掌独立拆分为 `palmGroup`（不再随躯干软化下沉），强化暗青铜本色、铜绿掌纹与翘起五指轮廓，熔铜自下而上打橙光；Beat 2 落掌时加入 −0.11 m 阻尼微沉反馈。
3. **一阶段开销与慢速录像（`mintSetpiece.ts`、`mint_vista.ts`）**：
   - 桥段专用件（`RingSlabCollapseField`、`MoltenCopperSystem`、`ForgedIronChainRig`、`waistSurgeBatch`、`SetpieceQteChain`）改为 `startShift()` 时惰性构建、结束后释放；`VoxelCityFire` 跳过一阶段零缩放火星与连火并按 `setDrawRange` 绘制。
   - **实测性能（`run1b/perf.json`）**：一阶段从 `79 calls / 74,542 tris` 降至 **`60 calls / 59,878 tris`**（相对改前 `58 / 59,710` 仅 **+2 calls / +168 tris**，远低于 ≤ +3 calls / +2,000 tris 目标）；转场峰值 **`80 calls / 71,246 tris`**（相对旧 P2 为 **1.14× calls / 0.98× tris**）。
   - **录像重录**：`all.webm` **14.2 s**（3.33 MB）、`all_slow.webm` **56.8 s**（9.39 MB，严格 **4.00×** 四分之一速）、`miss.webm` **18.0 s**（4.23 MB）；全中触发破势（`brokenT: 1, poise: 0`）、全漏非致命扣 24 HP（`76/100`），0 error / 0 badShaders，`p2_layout.jpg` 与 `temple_check.jpg` 核验一致。
- **验收素材（`%TEMP%\ub_art\v2\mint\run1b\`）**：`sheet_0p2.jpg`（含 `sheet_0p2_A/B.jpg`）、`element.jpg`、`all.webm`、`all_slow.webm`、`miss.webm`、`p2_layout.jpg`、`perf.json`、`auto.json`、`miss.json`、`temple_check.jpg`。

---

## 十一、17a3b 续做：自然燃烧洛阳天空、体积烟柱、空气热浪、阶段式调色与三档统一（2026-12-06）

> 分支：`feat/art-sp-mint` · 范围按 `agy_art_17a3b_mint_sky_resume.md` 收束为天与烟、空气、阶段式调色、高中低三档（不动 `mintQteChoreo.ts`、12 s 时间轴、铜坨、定格构图与声音，也不碰 `cineActing.ts` / `setpieceQte.ts` / `cineShot.ts` / `elementFx.ts` / `show.ts`）。

### 1. 自然天、体积烟与空气
- **自然燃烧洛阳夜空 + 体积火积云烟柱（[mintSky.ts](../../src/present/look/mintSky.ts)、[mint_vista.ts](../../src/present/asm/luoyang/mint_vista.ts)）**：
  - 彻底移除 `mint_vista.ts` 中浮空的深蓝体素方块烟板，改由 `MintSkySystem`（挂载 `VOLUMETRIC_SKY` 钩子，仅在 `mint` 内激活）渲染纯 WebGL1（无求导、无 MRT、无色阶量化、无抖点）深靛蓝夜空 + 稀疏针点星光 + 4 股非对称火积云烟柱（南宫主烟柱 + 西/东/远西辅柱）+ 高空风切残烟幕 + 熔铜湖薄热烟；
  - 双方向自阴影（向底部火光 `underVis` + 向上方夜空 `skyVis`）+ 凹凸沟壑 AO 刻画出清晰的「底火橙红亮面 → 中段暖褐卷瓣 → 顶冠灰岩亮棱 vs 深蓝黑背暗面」，比背景天既有更亮面也有更暗面；南宫塌顶时主烟柱显著蹿高、加宽并从根部剧烈爆亮；
  - **高中低三档同天同烟**：高档 50 步半分辨率（3 层花椰菜噪声）、中档 40 步 1/3 分辨率（2 层匹配权重 + 空段粗跳过）、低档以同套着色器实时烘焙 1536×768 全景图按阶段/机位分桶刷新（8-bit 启用 `sqrt` + 三角 PDF 亚像素去色带），三档构图、明暗与阶段演化完全一致。
- **空气效果（[mintSetpiece.ts](../../src/present/act/mintSetpiece.ts)、[post.ts](../../src/present/look/post.ts)、[mint_vista.ts](../../src/present/asm/luoyang/mint_vista.ts)）**：
  - 新增 1 DrawCall 熔铜湖面柔光晕（`buildCopperSurfaceHalo`，一阶段隐藏 0 开销，无硬边块）+ 随阶段联动的场景半球光自下而上橙色漫反射；
  - `post.ts` 新增仅在铸钱场生效（`uMintAir.x > 0`）的 WebGL1 无求导热浪扰动，深度门控至远景（`d > 20 m`）与中远熔铜面，并二次核验采样深度，绝不扰动近处人物、提示按钮与界面；
  - 远景火星与南宫塌顶火花改为大小不一、快慢各异、随高度顺风（`+X`）斜飘并打散排布。

### 2. 阶段式天空与调色接口（供后续 20–28 秒时间轴直接复用）
调色与氛围**不写死在秒数上**，统一由 `MintSkySystem.setDramaStage(stage, progress, extra)` 驱动，当前 12 s 时间轴仅作为首个调用方（`mintSetpiece.ts` 的 `resolveShiftStage`）：

```ts
export type MintDramaStage = 'p1' | 'omen' | 'motion' | 'catch' | 'hold' | 'p2';
export interface MintStageExtra {
  copperRise?: number;     // 0..1 熔铜液面抬升
  nanggongSurge?: number;  // 0..1 南宫塌顶烟火喷涌
  flash?: number;          // 0..1 接刀震波峰值
}
mintSky.setDramaStage(stage: MintDramaStage, progress: number, extra?: MintStageExtra): void;
```

- 通过 `VolumetricSkyHook` 可选只读钩子 `getMintGrade()`（`[enabled, heat, flash, hold]`）与 `getMintAir()`（`[heatShimmer, copperGlow, nanggongSurge, 0]`）向 `post.ts` 喂参；非铸钱场房间返回 `undefined` → `uMintGrade / uMintAir` 全零跳过，0 影响。
- **阶段色彩弧线**：`p1`（冷青灰石板 + 暗夜，橙色仅限铜槽与远火）→ `omen` / `motion`（自下而上暖橙涌起、暗部压成深蓝黑、对比拉开）→ `catch`（全段最亮一刻：仅熔铜面闪至近白炽金并做软膝压顶，高档不过曝）→ `hold`（下亮铜 / 上暗烟强剪影对比 + 底部橙轮廓光）→ `p2`（热熔实战平衡态）。全程内置近景人物白发与红蒙眼布色相保护，刘白白发在全部 8 帧均不染橙。

### 3. 三档性能对比（1280×720，`px=1`，虚拟时钟实机真 GPU）

| 指标（`calls / tris`） | 一阶段 P1 | 桥段最重一刻（`4.70s`） | 二阶段 P2 | 相对 Run 1 基线 |
|---|---:|---:|---:|---|
| 高档 High（Run 1 → Run 2） | `61 / 66,698` → **`63 / 59,636`** | `113 / 99,848` → **`89 / 68,440`** | `110 / 99,980` → **`82 / 70,056`** | 峰值 `-21.2% calls / -31.5% tris` |
| 中档 Mid（Run 1 → Run 2） | `68 / 73,800` → **`71 / 67,668`** | `67 / 84,440` → **`61 / 68,088`** | `62 / 85,350` → **`55 / 70,038`** | 峰值 `0.91× calls / 0.81× tris`（远低于 ≤1.3× 红线） |
| 低档 Low（Run 1 → Run 2） | `69 / 66,986` → **`74 / 69,342`** | `50 / 68,406` → **`52 / 68,128`** | `51 / 70,376` → **`54 / 70,094`** | 低档全景多 +2 满屏四边形绘制，三角面持平略降 |

### 4. 验收与测试结果（`%TEMP%\ub_art\v2\mint\run2\`）
- **QTE 回归核验**：`auto.json` 4/4 全中、主角血量 `100/100`、巨首终位 `[3.45, 1.36, 10.2]`、`0 error / 0 badShaders`；`miss.json` 0/4 全漏、非致命 `76/100`、同终位、`0 error / 0 badShaders`。
- **零外溢核验（`other_rooms.jpg`）**：熔廊回巷 `ly_kiln`、塌殿 `fallen_hall`、破庙定格、开始画面（`?title=1`）改前改后画面一致；白门楼定格确认未进入铸钱场着色路径（注：原 `run2/base/` 未存白门楼改前基线，仅附改后图与隔离证明）。

---

## 十二、21 · M2「踏像拆链 · 自由砍锁 + 拼刀角力 + 地心环形熔铜炉心」（2026-12-07）

> 分支：`feat/art-sp-mint`（commits `da7ee75` → `c1d049a` → `363ca67`）· 完整保留任务 B 的 `MintSkySystem` 自然燃烧洛阳夜空与体积火烟柱（新增 3 行 `worldOffset` 随 150m 奔袭走廊动态跟随，二阶段复位 `(0,0,0)`）。

### 1. 四幕单世界连续穿越与差异化玩法
- **第 1 幕（0.0–5.2s）踏 15m 倾斜青铜巨人残躯逆冲**：飞跃熔铜溅涌 → 侧闪三段式急坠铸铁坩埚配重 → 纵跃登上高空熔炼栈道。
- **第 2 幕（5.2–10.2s）5 秒真自由操控破双链锁**：交还 `WASD` + `J` 挥刀 + `K` 闪避自由移动，实时砍碎高空栈道左右 2 座发光铁链锚锁（各 3 刀），同时绕避急坠熔渣块，打破纯看时机 QTE 单调感。
- **第 3 幕（10.8–18.4s）倾斜铁链滑行 `J×3` 连斩 → 踏滚落青铜巨首跃瀑 → 零穿模低梁滑铲 → 跃破炉门**：青铜巨首自东侧溜槽滚落入熔铜深渊作借力跳板，主角踏首跃过 14m 熔铜瀑布后低姿滑铲穿过急坠铸铁大梁（`slideAirGapM = +0.334m`）。
- **第 4 幕（18.4–23.2s）西侧外弧绕拍入新炉心 + `J×5` 拼刀角力 + 定格**：压刀连按 `J×5` 顶开阎虎大钺后进入 1.2s 定格（背景熔炉烟囱上方清晰透出任务 B 燃烧洛阳体积火烟天），零像素跳变无缝接管全新二阶段实战地形 **«地心环形熔铜炉心»**（中空八角铸铁外环 + 十字悬空铁桥 + 中央炉心铁砧 + 北沿半埋巨首与五指巨掌，与一阶段方台完全不同，实跑与跳过 100% 一致）。

### 2. Round 3 独立重拍实测结果（`%TEMP%\ub_art\v2\mint\run3\rv_r3\` & `review_round3.md`）
- `npx tsc --noEmit` 0 错误；10 组标准 Vitest **374 / 374 全绿**。
- `realDuration=24.42s`、`simDuration=23.192s`、`teleportCuts=0`、`maxFrameStepM=0.223m`、`totalDisp=150.04m`、`runWindowTimeBelow4=0.000s`（`minRunSpd=4.50 m/s`）、`p50Slip=0`、`minHeadMarginPct=+27.1%`、`minPromptHeroHeightPct=26.5%`、`slideAirGapM=+0.334m`、`gateAirGapM=+0.465m`。
- 玩法闭环：`freeControl 2/2 locks (6 hits)`、`chainCleaved 3/3`、`clashCount 5/5`、`outcomes 8/8 hit`、`auto` 触发开场破势（`maxBrokenT=2, minPoise=0`）、`miss` 全漏精确扣除 32 HP（`8×4`）无破势、`skip` 与 `auto` 落同一炉心地形且零转场扣血。
- 性能与三档：Mid `31–52 DC`、`14.9k–34.2k tris`、`0 badShaders`、`0 errs`；高/中/低三档均稳定透出任务 B 洛阳火烟天。
- **测试**：`npm run typecheck` 通过；`vitest` 10 个测试套件 **373 / 373 全部通过**。
- **验收文件**：`sky.jpg`（3 时刻 × 3 档 9 格 + `fire_smoke_column_night.jpg` 对照 + 1/4 缩略自查）、`colour.jpg`（8 阶段一条）、`all.webm`（14.07 s / 423 帧）、`before_after.jpg`（4 时刻改前改后）、`other_rooms.jpg`、`perf.json`、`auto.json`、`miss.json`。

### 5. 严格独立自检两轮返工（任务十八 · `review_round1.md` → `review_round2.md`）
- **第 1 轮（`329f362`）打回 4 项**：`freezeShiftAt` 先设 `frozenShiftT` 再调 `startShift()` 被清零导致 4.7s 低档错拍跳到南宫塌顶；定格烟冠上方出现孤立悬浮灰条（中档竖条带）及 P1 顶尖指；环绕镜头 3.8–9.6s 与 `t=4.7s` 朝东/东南时天空无烟；第四拍接刀 `post.ts` 线性混白加过强压顶导致熔铜与石台发灰漂淡。
- **第 2 轮（`9baa1f2`）返工并独立重拍通过**：
  - 修复 `freezeShiftAt` 冻结顺序及低档全景冻结锁（`sky.jpg` 9 格三档 MAE `0.88–2.50`，同帧同烟）；
  - 重雕无尖指花椰菜烟冠、收紧顺风烟尾消除悬浮孤立条与中档条带，并在东/东南/西远城外围补布 3 股燃烧烟柱（`3.8–9.6s` 与 `t=4.7s` 三档对比均见体积烟云）；
  - 重调第四拍接刀 `mFlash` 为高饱和炽金芯与温和肩部压顶（0.0% 死白，不漂淡石台，白发与红蒙眼布保真）；
  - 独立构建 `dist/index.html` 重拍全套 + `68c3e22` 改前对照（含补全的白门楼定格与去调试栏开始画面）+ 跨场回归（破庙全中/全漏、白门楼转场）+ 10 套 Vitest（373/373 全过），0 报错 / 0 着色器失败，交付桌面试看页与 `39_*` 验收包。

---

## 十、M2「踏像拆链 · 真自由实操砍锁 + 拼刀角力 + 地心环形熔铜炉心」与洛阳铸钱场体素美术重制（分支 `feat/art-sp-mint`）

> 核心提交：`363ca67` / `ee2043f`（M2 一镜 4 区连续玩法骨架、真自由砍锁与拼刀角力）、`e686513` / `101e100`（`mintChaseStages.ts` + `mintSetpiece.ts` 全区 `0.14m` 洛阳铸钱场体素建筑工艺重制与 5 阶暗渣沸腾熔铜湖着色器）、`f316e74` / `aa80839` / `3b59e25`（全链路镜头无遮挡清理，将 Zone 4 北天际线独立至 `northDistantCity` 并严格于 `t >= 18.6s` 显形）。严守边界：零改动 `roomMaps.ts` 与阎虎战斗招式、数值、血量触发，且 100% 保留任务 B 焚城体积火烟天。

### 1. 4 区连续推进与去同质化玩法设计
- **Zone 1（`z = +8..+24m, y = 0..+3.8m`）**：逆冲踏上 15m 倾倒汉代青铜金人巨像斜坡（分段青铜札甲、鎏金滚边、胸甲熔裂纹、两侧剥落朱漆焚宫墙与砌砖炼炉高塔），千钧一发躲避急坠铁配重。
- **Zone 2（`z = +23.5..+38.5m, y = +3.8m`，`5.20–10.20s`）**：铆钉铸铁上层熔炼天桥，放开 **5 秒真自由移动与挥刀实操**，亲手砍碎左右两座雕琢青铜龙钳锚链锁扣（每锁 3 刀、共 6 刀破锁），俯视镜头全程无任何门架遮挡。
- **Zone 3（`z = +38..+122m, y = +3.8..0m`）**：铁链滑槽 `J×3` 连斩三道火链 → 踏滚落青铜巨首借力飞跃双熔铜瀑布裂谷 → 下层青石拱桥滑铲躲急坠多构件铆钉铸铁大梁（梁底 `1.98m`，斗笠净空 `+0.334m`）→ 跃过破碎炉门门槛（净空 `+0.465m`）。
- **Zone 4（永久二阶段新战场「地心环形熔铜炉心」，`Z = +138.0m`）**：入炉心后触发 `J×5` 拼刀角力震飞阎虎重钺并定格于任务 B 洛阳体积火烟天之下，无缝切入全新中空八角炉环 + 十字悬空铁桥 + 四象限浮渣熔铜井 + 北缘雕琢青铜巨首与五指巨掌（实跑与跳过完全一致）。

### 2. 第 7 轮实机回归与性能实测（`%TEMP%\ub_art\v2\mint\run3\rv_r7\`）
- **自动化测试**：`tsc --noEmit` 0 错误；10 套核心 Vitest 单元套件 **`374/374`** 全部通过。
- **全帧运动学与玩法审计**：实录 `24.42s`（模拟 `23.192s`），`teleportCuts = 0`，`maxFrameStepM = 0.223m`，总位移 `150.04m`，`runWindowTimeBelow4 = 0.000s`（最低 `4.50 m/s`），`p50Slip = 0.000 m/s`，自由操控 `2/2` 锁（`6` 刀）、火链 `3/3`、拼刀 `5/5`，滑铲净空 `+0.334m`，跃门净空 `+0.465m`，最小头顶边距 `27.1%`，定格间距 `5.26m`，`8/8 hit`，`maxBrokenT = 2.0s`，`badShaders = 0`，`errs = []`。
- **四路径与三档画质**：实跑与跳过战后血量同为 `74`（零差值），全漏 `42`（严格扣 `8×4 = 32` 血，非致死）；中档实测 `49 DC`（`16.45s` 滑铲）/ `31 DC`（`21.60s` 炉心定格）；白门楼/破庙跨首领 `0 errs`。

---

## 十三、任务二十三乙：铸钱场「斩链坠炉」分镜走位版（Run 1，2026-12-08）

> 分支：`feat/art-sp-mint` · 仅改铸钱场三文件（`mintChaseStages.ts`、`mintQteChoreo.ts`、`mintSetpiece.ts`），不动 `roomMaps.ts`、阎虎战斗数值与二阶段场地碰撞/格子。

- **单竖井结构与 15.8s 时间轴**：将整段演出统一在 `z = P2_MINT_OFFSET_Z` 熔炉竖井内：16×16 m 铸台初始悬于 `y = 35.0 m`（东西双锚链拴在坑壁，北沿斜倚半熔青铜巨像与可分离巨首），竖井四周砌 8 面 3D 砖墙、7 圈内凸铁箍、8 根带法兰竖管与 28 座发光炉口；底部为结皮熔铜湖（3D 浮皮块 + 撞击波环）。
- **分镜与走位**：`0–2.0s` 0.9 m 仰拍（巨像头肩占上部四成，阎虎步出抡钺，① 1.48 s 闪）；`2.0–3.8s` 低机位反打架刀并裂开台面冒铜；`3.8–9.0s` 低近 3/4 跟随（~44° 俯角 / ~10 m，非俯拍）真自由砍双锁，锁扣用体素方框标出，阎虎全程追击每 ~1.3 s 出招并用 `tele.ts` 扇形预警，3 处下落熔铜坨用 `tele.ts` 预警；`9.0–12.0s` 双链崩断，铸台东南倾 20° 下坠 35 m 至 0 m，两人双脚全程贴合倾面（她刀插台缝稳住、阎虎钺剁台面），广角贴东南低沿仰拍坑壁砖层/铁箍/管道/炉口向上掠过，③ 10.42 s 连按斩 ×3 劈开甩链；`12.0–14.5s` 砸湖浮住推浪、巨像头砸落背景湖面、低机位拼刀（④ 13.15 s 连按斩 ×5 顶飞重钺）；`14.5–15.4s` 0.90 s 定格（她近处 2/3 侧身刀尖斜指，阎虎 5.26 m 外空手单膝跪起）→ `15.4–15.8s` 平滑回二阶段战斗镜头。全程去除所有闪白/雾白切镜与平滑红圈。
- **验收数据（`%TEMP%\ub_art\v3\mint\run1\`）**：`npm run typecheck` 0 错，`tests/roomMaps.test.ts` + `tests/airwalls.test.ts` + `tests/roomShape.test.ts` `307 / 307` 通过；`auto` 结束血量 `100`（`freeLocksBroken = 2`，`maxBrokenT = 2`）、`miss` 血量 `76`（`100 − 4×6`）、`skip` 血量 `100` 且落位一致（`[-2.6, 0, 0.4]`），`bad = 0`、`errs = []`；`drop.json` 32 采样全员在画、`minHeadEdge = 20.1%`、提示帧主角屏高 `50.6% / 27.8% / 51.2%`。已交 `storyboard.jpg`、`sheet_0p2_0..2.jpg`、`drop.json`、`review_round1.md`。

---

## 十四、任务二十三乙·第二次：四处分镜整改与成品收尾（Run 2，2026-12-08）

> 分支：`feat/art-sp-mint`（提交 `0a4ec9c` → `b3d7cca` → `edaa657`）· 严守边界：不动 `roomMaps.ts`、阎虎招式数值与二阶段格子碰撞，仅动铸钱场相关文件与新增 `src/assets/audio/ub_sp_mint_*.mp3`。

### 1. 四处分镜整改（`0a4ec9c`，先逐帧核对写 `review_round1.md`）
1. **坑底地理闭合（12.0s+ 含二阶段战斗）**：`pitShaft`（半径 `21.6 m`）全程保持可见，移除坑底平视远城 `northDistantCity` 与坑外塔楼，仅在二阶段战斗时隐藏南壁 `pitShaftSouth` 避免遮挡南侧战斗镜头；北侧缺口收在 `16.5 m`，12.0–15.4 s 仰拍拼刀与定格四周均被自下而上照亮的砖层/铁箍/炉口坑壁环绕，燃天与火烟只从头顶坑口透出；巨像头自坑口上方（`y = 26.5 m → 2.25 m`）砸入熔铜湖掀浪。
2. **下坠速度感与粗锻铁链（9.2–12.2s）**：坑壁按高度自下而上做熔铜底光渐变（下亮橙、上暗炭），砖层挑沿、9 圈铁箍与管道法兰加受光亮底边；8 层炉口经过铸台时按高度脉冲照亮主角与阎虎；火星与热浪竖向加速上涌；甩链重做为 18 节中空方环锻铁链（每环 4 根粗铁条横竖交替），被斩断后逐节四散飞出。
3. **去台面散落「金币」（3.0s+）**：删去 55 格随机抖动金块，改为沿石板缝走的连续正交亮橙裂缝 + 溅出冷却变暗的暗皮重铜坨。
4. **收束白色大星芒与纯净预警**：全部 `fxFlare` 尺寸缩至 `0.16–0.22`（不超过头宽一半）、寿命 `0.11–0.12 s`（< 0.15 s），自由段移除额外地面大光环，仅保留 `tele.ts` 原生预警。

### 2. 成品收尾（`b3d7cca` → `edaa657`）
- **熔铜与表演**：`buildMoltenLake()` 升级为 60×60 细分 3D 起伏熔铜湖面（慢速黏稠鼓涌 + 平台砸湖/巨像头落湖两道 3D 径向铜浪顶点推高 + 68 块 3D 浮渣暗皮板），自由段下落铜坨改为暗皮裹亮腹加黏稠拖滴；补齐各动作轨道的 `stagger` 错拍与下坠布料上吹气流。
- **四段调色**：开场冷夜带远火 → 自由段铜橙渐满下半 → 下坠下亮上黑 → 坑底橙湖黑壁坑口天；全程保护刘白白发与红蒙眼布、阎虎红黑本色。
- **声音（本机 Stable Audio 3 medium）**：补齐 7 类 8 条单声道 MP3（共 `166.5 KB`，`peak -0.30 ~ -2.99 dBFS` 零削波，`-14.94 ~ -18.95 LUFS`，`≥400Hz` 占比 `36.7% ~ 99.6%`），按 15.8 s 时间轴重对时接入 `mintSetpiece.ts` / `mintQteChoreo.ts`，出桌面试听页 `不见刀_铸钱场桥段_声音试听.html`。

### 3. 全套验收与测试（`%TEMP%\ub_art\v3\mint\run2\`）
- **构建与单测**：`npm run typecheck` 0 错；10 个 Vitest 测试文件 **373 / 373 全通过**；基于已提交构建 `dist/index.html` 虚拟时钟实拍。
- **全中 / 全漏 / 跳过与跨首领冒烟**：
  - 铸钱场全中：`hp = 100`、`freeLocksBroken = 2`、`maxBrokenT = 2`、`minPoise = 0`、`outcomes = ["hit","hit","hit"]`、`bad = 0`、`errs = []`。
  - 铸钱场全漏：`hp = 76`（`100 − 4×6`）、`maxBrokenT = 0`、`bad = 0`、`errs = []`。
  - 铸钱场跳过：`hp = 100`、`heroPos = [-2.6, 0, 0.4]`、`shifted = true`、`bad = 0`、`errs = []`。
  - 破庙全中冒烟：`hp = 100`、`maxBrokenT = 2`、`outcomes = 4×hit`、`bad = 0`、`errs = []`。
  - 白门楼全中冒烟：`hp = 100`、`maxBrokenT = 2`、`outcomes = 10×hit`、`bad = 0`、`errs = []`。
- **三档同景（`tiers.jpg`，10.5s / 12.6s / 15.0s）**：高档 `91–109 dc / 66k–68k tris`、中档 `59–64 dc / 62.8k–65.9k tris`、低档 `49–53 dc / 57.0k–60.1k tris`；三档坑壁、铁箍、炉口、熔铜湖、巨像头与坑口天完全一致。
- **桌面交付**：`不见刀_铸钱场斩链坠炉_试看.html` 及 `不见刀_美术验收\43_铸钱场斩链坠炉_*`（整段、四分之一速、每 0.2 秒一帧、三档对比、十二格分镜、`43_说明.txt`）与 `不见刀_铸钱场桥段_声音试听.html`。

---

## 十五、任务二十三乙·收尾三处（Run 3，2026-12-08）

> 分支：`feat/art-sp-mint`（提交 `714c284`）· 仅动铸钱场四文件与 `setpieceQte.ts`（仅公开 `hideOverlays()`，零行为改动），不动 `roomMaps.ts`、阎虎招式数值、坑底二阶段格子碰撞、裂缝铜与自由段。

1. **坑口接入任务 B 火烟天（`mintSky.ts`、`mintChaseStages.ts`、`mintSetpiece.ts`）**：移除 `MINT_SKY_FS` 里平涂 `y ∈ [0.18, 0.88]` 的橙黄色块带；在 `MINT_SMOKE_FS_BODY` 中把任务 B 的 3D 体积火积云烟柱接入坑口上方仰角段并加入从北/西北/东北坑口沿向内微漫的体积烟，低档全景同步使用本地偏移机位烘焙，高/中/低三档一致，11.2–12.0 s 与 12.4–16.0 s 无平橙黄块。
2. **定格构图与界面隐藏（`mintQteChoreo.ts`、`mintSetpiece.ts`、`setpieceQte.ts`）**：刘白位于前景左三分之一、正面四分之三朝向（脸部与红蒙眼布清晰可见）、刀尖斜指且完整在画内；阎虎位于 5.26 m 外单膝跪起；巨像头落于两人后方中间空当、半沉在熔铜湖内，不遮挡任何一人；`t >= 14.50 s` 隐藏提示按钮、底部操作栏与顶部菱形进度条。
3. **下坠首两秒（`mintChaseStages.ts`、`mintSetpiece.ts`）**：9.0 s 断链起启用 `pitShaftPlungeUpper`（8 面砖墙、铁箍、挑梁、管道与炉口无缝延至 68 m）并隐藏台顶巨像，加快初段下坠曲线（`9.0s: 35.0m → 9.5s: 31.54m → 10.0s: 27.02m → 10.5s: 21.49m → 11.0s: 15.10m → 11.5s: 7.89m → 12.0s: 0.0m`），从 9.2 s 首帧起坑壁占满背景逐帧上冲，110 组细火星与余烬从下往上涌。
4. **实拍与回归（`%TEMP%\ub_art\v3\mint\run3\`）**：`npm run typecheck` 0 错，10 套 Vitest **373/373** 通过；全中 `hp=100, brokenT=2, freeLocksBroken=2`、全漏 `hp=76`、跳过 `hp=100` 且落位一致；破庙 `hp=100, brokenT=2, 4×hit`、白门楼 `hp=100, brokenT=2, 10×hit`；全部 `0` 报错 / `0` 着色器失败；`allInView=true`、`minHeadEdge=24.2%`、`promptHeroPct={1.5s:50.4%, 10.5s:26.8%, 13.5s:42.4%, 15.0s:59.0%}`；`hold.jpg` 高/中/低三档分别为 `91dc 60,124tris` / `41dc 55,092tris` / `31dc 49,258tris`。已刷新桌面 `不见刀_铸钱场斩链坠炉_试看.html` 与 `不见刀_美术验收\43_*`。




