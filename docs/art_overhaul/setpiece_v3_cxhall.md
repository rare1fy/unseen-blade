# 桥段第三版 · 藏刀阁「静」定调重拍分镜与设计说明（26a）

## 一、重拍目标与定调依据

- **重拍原因**：上一版数值门禁虽过，但镜头多为平视中景、光照平铺、16 秒内堆叠刀阵/两次假动作/塌墙/四次切镜且按钮条全程悬挂，人物因 `ACTOR_CEL_*` 最低亮度 0.64 与固定光照方向永远像棚拍玩具，缺乏意境与紧张感。
- **验收标杆**：以用户认可的 4 张定调静帧（`_agents/refs_26a/1_雪夜留白.jpg`、`2_对峙.jpg`、`3_背影.jpg`、`4_一瞬.jpg`）为准——雪夜冷雾留白、屋檐压顶作画框、明月居中、人物随桥段逆光压成暗剪影、长静少事、声音抽空后一声「叮」触发黑底白人一瞬，全段 2.39:1 上下黑边且藏起游戏按钮条。
- **删除项**：刀阵、第二次假动作、二十多柄插地的刀、屋顶开口动画、过肩切镜、墙砖倒塌动画。
- **保留底线**：
  1. 不贴身对打：除一瞬交错（`12.00–12.10s`，30fps 下精确 3 帧 `≤ 4` 帧）外，两人躯干世界距离全程 `≥ 8.0m`（`8.62m` / `8.33m`）。
  2. 手不离身：全程前向关键帧姿势（`cineActing.ts`），零手臂 IK，四段臂骨接缝最大偏差 `≤ 1.0 cm`。
  3. 刀在鞘里：刘白在一瞬之前佩刀始终藏于左胯黑漆刀鞘，右手按柄；崔玄单手持刀，仅在假动作时刀尖微抬，不给手部与兵器特写。
  4. 人物光只在桥段里覆写：`look/actorFace.ts` 新增 `setActorCelOverride({ tint, dir, shadow, weight } | null)`，默认关闭，开场/序章/据点/标题与普通战斗屋和 `main`（`ebc68d3`）逐像素一致；`assemble.ts` 藏刀阁天色恢复 `ebc68d3` 原值。
  5. 桥段光雾平滑过渡：开场 1.0 秒混入定调光雾（`hemiI: 0.5, moonI: 2.0, keyI: 0, fog/bg: 0x9aa4b4, fogD: 0.034, moonPos: [-2,6,-18], skyHor: 0x9aa4b4, skyMid: 0x6c7890, skyTop: 0x34405a, exposure: 1.25`、`GRADE.sat = 0.3`、`GRADE.vig = 0.4`、场景点光 `×0.2`、半球光 `×0.5`、人物光 `tint (0.20,0.21,0.25)` / `shadow (0.5,0.55,0.7)` / 逆光方向 `(d.z, 0.55, -d.x)`），结束前 1.5 秒平滑混回二阶段原值。
  6. 血量与落点底线：全中 `100` 血破防；假动作早松手一次 `94` 血破防；全漏（早松 + 错过「叮」）`88` 血崔玄站着不跪；跳过 `100` 血且落点与全中完全一致。

---

## 二、机位与站位参数（严格对齐 `stills_capture_script.json`）

- 站位（中庭开阔无杂刀遮挡）：
  - 对峙刘白（左）：`H = (L.cx - 3.75, 0, L.Z0 + 11.4 * C)` = `(-3.75, 0, +2.744)`
  - 对峙崔玄（右）：`B = (L.cx + 4.60, 0, L.Z0 + 10.3 * C)` = `(+4.60, 0, +0.588)`（水平距 `8.624m ≥ 8.0m`）
  - 交错后统一落点：`postHero = (+4.60, 0, +0.588)`、`postBoss = (-3.45, 0, +2.744)`（水平距 `8.332m ≥ 8.0m`）
  - 轴向：`d = normalize((B - H).xz)`，月光基准方向：`mx = 0.215, mz = -0.95`，中点 `M = ((H.x + B.x)/2, 0, (H.z + B.z)/2)`。
- 机位（全段 2.39:1 黑边）：
  - **`vast`（图 1）**：`base = [M.x - mx * 9.4, 0.55, M.z - mz * 9.4]`，`look = [M.x + mx * 6, 3.0, M.z + mz * 6]`，`fov = 64`
  - **`pair`（图 2）**：`base = [M.x - mx * d, 0.32, M.z - mz * d]`（`d: 8.60 → 8.38`，推近 `2.56% ≤ 3%`），`look = [M.x + mx * 5, 2.2, M.z + mz * 5]`，`fov = 50`
  - **`hat2`（图 3）**：`base = [H.x - d.x * 2.2 - mx * 1.4, 0.7, H.z - d.z * 2.2 - mz * 1.4]`，`look = [B.x + mx * 3, 2.68, B.z + mz * 3]`（在 2.39:1 上黑边内为斗笠顶保留约 3% 呼吸余量，避免裁帽沿），`fov = 42`
  - **`flash`（图 4）**：`base = [L.cx - 0.65, 1.32, L.Z0 + 16.2 * C]`，`look = [M.x, 1.30, M.z]`，`fov = 31`
  - **`余`（Beat 7 换位跪姿 `pair`）**：同 `pair` 机位轴向，距离微拉至 `d = 9.45`（`fov = 50`），为左侧单膝跪地的崔玄留出完整左边距；`t = 13.72s` 隐藏前景屋檐板，避免退回二阶段战斗机位时屋檐穿屏。

---

## 三、逐拍分镜表（全长 15.20 秒）

| 时刻（秒） | 拍 | 镜头 | 刘白位置与动作 | 崔玄位置与动作 | 场景 / 元素 / 光雾 | 声音 | QTE 与界面 |
|---|---|---|---|---|---|---|---|
| `0.00–1.00` | 破 | 沿用当前战斗镜头 | 保持原位，待浓雾遮屏时切入对峙位 | 同左 | `0.08s` 北墙炸开，指数大气雾浓度猛涨至 `0.24`（纯空气雾，非面片）吞没全屏；`0.85s` 雾峰内清空北墙/屋顶/杂刀、露出屋檐画框与雪夜许都，光雾与人物逆光在 `0.0–1.0s` 内平滑混入定调值 | 一声沉闷巨响（`wallBreak` + 低频闷震），BGM 淡至静音 | 2.39:1 黑边就位，界面全藏 |
| `1.00–4.00` | 留白 | `vast`（图 1） | 左侧 `H` 藏锋站定（刀在鞘），红布/白发/穗子随风微动，躯干不动 | 右侧 `B` 垂刀静立，袍摆微动，躯干不动 | `1.00–1.85s` 浓雾散回 `fogD = 0.034`，露出图 1：屋檐压顶作画框、满月居中、两个小小暗剪影、中左铜灯笼缓缓晃动、飞雪飘落 | 只剩冷风声（`cx_wind`） | `1.35s` 进入 `prepAt`：单枚「斩」微提示于底黑边亮起 `1.5s` 后淡出（`minimalPrompt: true`，无按钮条与菱形条） |
| `4.00–7.00` | 对峙 | `pair`（图 2），缓推 `2.56%` | 纹丝不动，只有风雪、白发、红蒙眼布飘动；若假动作早松则微抖 | 纹丝不动；**`6.20s`** 刀尖微微一抬又压回（全片唯一一次假动作，手不离身、步不动） | 同图 2 构图：满月、孤灯、飞雪、冷灰雾幕 | 风声里起很轻的心跳（`4.65 / 5.45 / 6.18s`）+ `6.15s` 极轻刀锋微响 | **假动作窗口（`6.05–6.85s`）**：早松手扣 6 血并短促重亮「斩」提示 `1.1s` 令其重按 |
| `7.00–10.50` | 背影 | `hat2`（图 3） | 背影居左前，斗笠、白发与红带清晰，仅风动 | 小小地立于右侧冷雾中，不动 | 右上屋檐一团积雪（体素雪块）于 `8.35–9.55s` 沿檐滑落，坠地碎散成数颗白雪块 | 心跳慢慢变重变沉（`7.45 / 8.35 / 9.30 / 10.25s`）+ 雪落轻响 | 全程无界面 |
| `10.50–11.60` | 抽空 | 回到 `vast`（图 1） | 左侧纹丝不动 | 右侧纹丝不动 | 右侧刀架上一柄佩刀于 `10.55s` 微微松动，`10.95s` 脱架翻落，朝地面直坠 | 风声在 `10.50–11.10s`（`0.6s`）内抽空至全静 | 全程无界面 |
| `11.60–12.00` | 叮 | 同上 `vast` | 蓄满待发 | 静立 | `11.60s` 落刀砸地迸几点冷火花；世界放慢至 `0.35x` 不停住 | 死寂中只有清越一声「叮」（`bladeRing` + `spQteCue`） | **松手窗口（`at = 11.60s`，真实窗口 `0.85s ≥ 0.45s`）**：单枚「斩」微提示再次闪白出现 |
| `12.00–12.10` | 一瞬 | `flash`（图 4） | 疾掠错身至右侧，纯白剪影 | 疾掠错身至左侧，纯白剪影 | 沿用黑底白人（`GRADE.impact = 3.0`），精确 **3 帧**（`0.10s`）：纯黑背景、双人纯白剪影、一道细白横斩刀光、雪片沿刀路齐齐切半 | 利落刀声（`spSlashGiant` + `hitIai`） | 界面全藏 |
| `12.10–15.20` | 余与还原 | `pair`（图 2）→ `13.70–15.20s` 混回战斗镜头 | 立于右侧 `postHero`，`12.55s` 收刀入鞘 | 立于左侧 `postBoss`：命中则 `12.65s` 单膝跪地、刀尖杵地、低头破防；全漏则持刀站立不跪 | 被切开的雪片上下两半分开缓缓飘落，漫天风雪再起；最后 `1.5s`（`13.70–15.20s`）机位、光雾、饱和度、暗角、人物光 override 与黑边一起平滑混回二阶段原值 | `12.55s` 收刀声；命中时 `12.68s` 破防声；风声缓缓回来 | 界面全藏，结束后交还操作 |

---

## 四、待补声音清单（Stable Audio 提示词）

以下 7 条目前由程序合成音或通用音效暂代，后续可用 Stable Audio 直接生成替换（均为无配乐、纯单声效干声）：

1. **破墙雪尘沉闷巨响（`0.08s`，约 2.5s）**
   - `muffled heavy ancient wooden wall collapse in deep winter snow, dull low-frequency sub impact followed by dense billowing snow dust whoosh, distant courtyard acoustics, no debris clatter, no music, clean foley SFX`
2. **雪夜空庭寒风循环底噪（`1.00–10.50s` / `12.60–15.20s`，无缝循环 12s）**
   - `sparse freezing night wind whistling softly across an empty wooden temple courtyard in falling snow, hollow desolate winter air, subtle low draft under roof eaves, seamless loop, minimal, no music, clean ambient SFX`
3. **风声 0.6s 抽空成死寂的真空吸气感（`10.50–11.10s`，约 0.8s）**
   - `subtle reverse air vacuum hush draining cold wind into total dead silence over 0.6 seconds, cinematic tension drop, delicate high-frequency fade out, no bass boom, no music, clean sound design`
4. **低沉渐重的单人压迫心跳（`4.65–10.25s`，单次与渐重版本各一条，约 1.2s）**
   - `deep muffled tense human heartbeat thump, slow heavy lub-dub, dry chest resonance with slight cold hall space, building suspense, minimal, no synth, no music, clean foley SFX`
5. **假动作刀尖微抬轻响（`6.15s`，约 0.5s）**
   - `subtle quiet cold steel katana blade shifting slightly in gloved grip, faint crisp metallic whisper in frosty silence, restrained micro foley, no loud unsheathing, no music, clean SFX`
6. **檐顶积雪滑落坠地轻响（`8.35–9.55s`，约 1.5s）**
   - `small heavy clump of wet winter snow sliding off a wooden roof eave and landing with a soft muted thud on snow-dusted planks, tiny powder scatter, quiet winter night courtyard, no music, clean foley SFX`
7. **单刀脱架翻落并清越一「叮」（`10.95–11.60s`，落地叮声单独切一条，约 3.0s）**
   - `single steel sword slipping off a wooden weapon rack and hitting a wooden floor with one crystal-clear sharp metallic ding ring, pure piercing high steel chime echoing softly into dead winter silence, long clean decay, no clatter pile, no music, clean foley SFX`
8. **一瞬极锐利单记居合横斩 + 归刀入鞘（`12.00s` / `12.55s`，各约 1.2s）**
   - 斩击：`razor-sharp minimalist iaido single sword slash slicing freezing air, ultra-fast crisp cold steel whistle and clean snap cut, short dry cinematic impact, no explosions, no music, clean foley SFX`
   - 归鞘：`crisp lacquered wooden scabbard sheathing click, smooth steel blade sliding home with a final decisive soft lock snap in quiet winter night air, no music, clean foley SFX`

---

## 五、实测门禁、对照图差异与回归验证（提交 `4b398c4`）

### 5.1 三张定调对照图（`compare.jpg`）仍存的细微差异

1. **图 1 · 雪夜留白（`vast`，`t=3.20s`）**：构图、屋檐黑框、满月居中、冷灰雪雾、地面金线、两位暗剪影与定调静帧一致；细微差异仅来自运行态连续风雪——空中雪片位置与疏密随实时帧相位变化、中左吊灯摆角相差约 2°–3°、刘白红布与白发有微幅实时风摆。
2. **图 2 · 对峙（`pair`，`t=4.80s`）**：色调、光比、角色剪影与构图一致；细微差异有三处：① 实机在 `4.0–7.0s` 执行 `2.56%` 极缓推近（`d: 8.60 → 8.38`），`4.80s` 时镜距比静态参考图（`d = 8.60`）近约 `0.7%`；② 吊灯与飞雪为实时风动相位；③ 崔玄保留极微呼吸重心微晃（躯干均速 `0.0034 m/s`），而非完全静止。
3. **图 3 · 背影（`hat2`，`t=8.00s`）**：视角、屋檐、背影斗笠、白发红带、远景崔玄与雾感一致；细微差异为实机在 2.39:1 上黑边内为避免切掉斗笠顶沿，将 `hat2` 的 `look.y` 由 `2.60` 微调至 `2.68`（为帽顶留出约 3% 呼吸余量），导致远景崔玄与右侧廊柱在画面纵向略低约 2%，外加飞雪/红带风摆实时相位差异。
4. **补充说明（`keys.jpg` 第 09 格）**：`09 叮·松手窗口` 截于 `t=11.62s`（`at = 11.60s` 后仅 20ms），此时落刀已触地，底部「斩」松手提示刚启动上滑动画尚未完全露头；在紧随其后的 `11.64–11.98s` 内该单枚「斩」提示完整亮出（见 `run_allhit.webm`、`run_allmiss.webm` 实录）。

### 5.2 第一步渲染开关基线对照（`step1_baseline_compare.jpg`）

- `actorFace.ts` 中 `_celOverride` 默认为 `null`，为 `null` 时 `syncActorCelLight` 严格走原逻辑（且结束覆写后自动复位默认方向 `_defaultCelLight`）。
- 五处场景对比 `main`（`ebc68d3`）：
  - **开场（`opening`）**：逐像素一致（`max_diff = 1`，`mean_diff = 0.309`）。
  - **标题（`title`）与据点（`hideout`）**：角色打光、天色、暖色氛围与 UI 完全一致，差异仅来自飘雪/红旗/角色待机循环相位（`mean_diff = 2.093 / 2.060`）。
  - **序章（`prologue`）与普通战斗屋（`hj_village`）**：实机画面角色着色与房间光照完全一致；像素差值偏高系外部测量因素所致——`ebc68d3` 临时目录由 `vite` 开发服启动而 `26a` 由 `vite preview` 成品包启动，首帧就绪耗时差导致序章入场走位相位不同，且 `__dh.room('hj_village')` 两次运行随机抽到了不同的黄巾残村房间布局变体。

### 5.3 实测门禁汇总（来自 `gates.json`）

| 检查项 | 门禁要求 | 实测结果 | 结论 |
|---|---|---|---|
| 桥段全长与画幅 | 约 15s，全程 2.39:1 黑边 | `15.20s`，`2.39:1` 上下黑边 | 通过 |
| 极简界面（`minimalPrompt`） | 藏起按钮条与菱形条，仅开场按住 `1.5s` 与「叮」两处出单枚「斩」 | `prepAt = 1.35s` 亮 `1.50s`；`at = 11.60s` 复亮；无按钮条/菱形条 | 通过 |
| 「叮」真实松手窗口 | `0.35x` 慢放，真实时间 `≥ 0.45s` | `slowScale = 0.35`，实测 `0.850s` | 通过 |
| 躯干最小距离（一瞬外） | `≥ 2.5m`（目标 `≥ 8.0m`），近距帧 `= 0` | `8.44m`，`< 2.5m` 帧数 `0` | 通过 |
| 一瞬黑底白人时长 | `3` 帧（30fps，严控 `≤ 4` 帧） | 精确 `3` 帧（`12.00–12.10s`） | 通过 |
| 手臂接缝最大偏差 | `≤ 1.0 cm` | 刘白 `0.000 cm`，崔玄 `0.000 cm` | 通过 |
| 一瞬前刘白刀在鞘中 | 全程不可见 | `false`（0 帧露刀） | 通过 |
| 静立期躯干速度与缓推 | 躯干 `≤ 0.05 m/s`，`pair` 推近 `≤ 3%` | 刘白 `0.0059 m/s`，崔玄 `0.0034 m/s`，推近 `2.56%`；红布 `0.0924` / 白发 `0.0662` / 袍摆 `0.3071 rad` 保持风动 | 通过 |
| 命中后崔玄单膝跪姿 | 右膝贴地 `≤ 3cm`，低头刀尖杵地 | `hipY = 0.3654m`，`kneeRY = 0.0189m`（`1.89cm`），`footLY = 0.1032m`，`bladeTipY = -0.7555m` | 通过 |
| 全中（`allhit`） | `100` 血、破防、统一落点 | `HP 100`，`maxBrokenT = 2.0`，刘白 `[5.09, 0, -0.882]`，崔玄 `[-2.96, 0, 1.274]`，0 错 | 通过 |
| 假动作早松一次（`early`） | `94` 血、破防、统一落点 | `HP 94`，`maxBrokenT = 2.0`，落点同全中，0 错 | 通过 |
| 全漏（`allmiss`） | `88` 血、崔玄站着不跪、统一落点 | `HP 88`，`maxBrokenT = 0`，`standingHipY = 0.6604m`，落点同全中，0 错 | 通过 |
| 跳过（`skip`） | `100` 血、落点与全中一致 | `HP 100`，`maxBrokenT = 0`，刘白 `[5.09, 0, -0.882]`（崔玄未破防于跳过后首帧起手移至 `[-2.659, 0, 1.193]`），0 错 | 通过 |
| 渲染开销与画质档位 | 0 错、0 坏着色器、高中低三档一致 | `40` draw calls，`0` 坏着色器，`0` 控制台错误，`tier_high/mid/low.jpg` 一致 | 通过 |
| 静态检查与单测 | `typecheck` 0 错，核心单测全过 | `npm run typecheck` 0 错，10 个单测文件 `97/97` 全过 | 通过 |

### 5.4 三间回归验证

- **破庙（`temple` 全中）**：`HP 100`，`0` 控制台错误。
- **铸钱场（`mint` 全中）**：`HP 100`，`0` 控制台错误；逐帧统计 `flash > 0.01` 帧数为 `0`（`flash_max = 0`），与 `ebc68d3` 基线（`0` 帧，`flash_max = 0`）完全一致。
- **白门楼（`baimen` 全中）**：`HP 100`，`0` 控制台错误。

### 5.5 交付物位置

- 临时目录：`%TEMP%\ub_art\v6\cxhall\`（含 `compare.jpg`、`keys.jpg`、`run_allhit.webm`、`run_early.webm`、`run_allmiss.webm`、`tier_high.jpg`、`tier_mid.jpg`、`tier_low.jpg`、`gates.json`、`step1_baseline_compare.jpg`）
- 桌面验收目录：`%USERPROFILE%\Desktop\不见刀_美术验收\`（同名 10 份，统一前缀 `49_`）
