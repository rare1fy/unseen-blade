# 《不见刀》（Unseen Blade）Steam 发售前核对清单

> 盘点日期：2026-12-05（基于 `origin/main` 与 `feat/steam-must-haves` 代码逐项审计）。
> 标记：`[ ]` 待用户/实机验证；`[x]` 已在代码侧核实；`[!]` 代码审计发现的隐患，建议发售前处理。

---

## 1. Steamworks 配置与商店页周期

- [ ] **`PRODUCTION_APP_ID` 仍为 `0`**（`steam/main.cjs:10`）：正式 AppID 审批通过后必须填入真实数字（启用 `restartAppIfNecessary`），并确认正式打包目录**不包含**临时 `steam_appid.txt`。
- [ ] **商店页两周公示期**：Steam 要求商店页公开上线至少满 **14 天（两周）** 才可正式发售；且商店审核需预留数个工作日。建议先上架商店页并推试玩版攒愿望单，再定发售日。
- [ ] **Steamworks 后台同步配齐 3 项**：
  - Steam Cloud 开启总开关（`profile.json` + `run_save.json`，建议配额 `10 MB / 100 文件`）。
  - 成就 API 名单按 `steam/README.md` 录入全部 **40 项**（名称与文案见 `feat/story-and-humor` 的成就文案表）。
  - Rich Presence 上传 `steam/rich_presence_loc.vdf`。
- [ ] **AI 内容披露表单**：对照 `docs/steam/AI_DISCLOSURE.md` 如实填写 Steamworks「Content Survey → AI-Generated Content Disclosure」（仅预先生成，无运行时生成）。
- [ ] **主工作区未合入改动复核（D9）**：主工作区 `src/audio/audio.ts` 留有一份微信回收断音修复未提交，合入 `main` 发版前请统一审阅合并。

---

## 2. 平台实机测试缺口（Steam Deck / macOS / Linux）

- [ ] **Steam Deck（1280×800 / SteamOS Proton 或原生 Linux）**：
  - **能否顺利启动**：目前记录中**无实机测试**，需实机验证 Electron + `steamworks.js` + `ub://app/` 协议启动、`electronEnableSteamOverlay()` 在 Gamescope 下的表现。
  - **1280×800 字号可读性**：`uiScale.ts` 按 16:9 基准缩放，需在 7 寸 1280×800 掌机屏实测：秘传/刀谱卡面、暂歇菜单、对话字幕、古窑地名牌与药炉心法页的最小字号是否过小。
  - **手柄提示**：验证 Steam Input 默认 Xbox 键位提示在标题、设置、战斗、对话滑动、选牌、暂歇菜单中是否全程显示手柄图标而非键鼠字母。
  - **默认画质档**：`applySteamPerfProfile()` 默认拉高至 PC 极致（4K 阴影 + 4× MSAA + 16 采样接触遮蔽），Steam Deck 核显在 1280×800 下可能掉帧或风扇狂转——建议实测帧率，必要时为 Steam Deck 预设默认「高」档或首次启动基准降档。
- [ ] **macOS（`npm run dist:mac`）**：无实机测试记录；需确认 Apple Silicon / Intel 架构打包、公证（Notarization）要求、`steamworks.js` 原生 `.node` 架构匹配，以及 `use-angle` 仅 Windows 生效后的 WebGL2 着色器兼容性。
- [ ] **Linux（`npm run dist:linux`）**：无实机测试记录；需确认 AppImage / Steam Linux Runtime 依赖库、`steamworks.js` `.so` 路径与无沙盒参数兼容。

---

## 3. 手柄全流程零键鼠通关核对（代码逐页审计）

| 界面 / 环节 | 代码现状审计 | 发现与待实机验证项 |
| :--- | :--- | :--- |
| **开场加载 / 片头** | `show.ts:14556` `n.any` 可跳过/推进 `openingPadTap()` | [ ] 实机确认任意键推进无吞键 |
| **标题页（`title.ts`）** | 12 处手柄支持，支持摇杆/十字键切项、A 确认、B 返回、打开设置 | [ ] 实机确认新档确认弹窗与退出到桌面可走通 |
| **系统设置 & 改键（`pauseMenu.ts`）** | 32 处手柄支持：`↑↓` 选行、`◀ ▶` 双向调节音量/震屏步进器、`LB/RB` 切常规/按键页签、`A` 改键、`B` 返回、`Start` 关闭 | [ ] 实机确认所有手柄键均可重绑定且无保留键冲突 |
| **三选一秘传 / 刀谱 / 商店 / 锻造 / 药炉（`cards.ts` + `show.ts:14596`）** | 支持左/右/上/下、`A` 确认、`X` 副操作、`Y` 切换、`LB/RB` 切页、`RS` 术语、`View` 刀客总览、`B` 离开 | **[!] 隐患**：键盘映射有 `t -> 'expand'`（药炉「拓悟性」快捷操作），`show.ts:14596` 的 `padScreens()` 中**未将任何手柄键映射到 `'expand'`**，需确认药炉扩悟性是否只能靠光标选中卡片/按钮触发，否则建议补一个手柄键位 |
| **对话与选项（`dialogue.ts` + `show.ts:14564`）** | 支持 `↑↓` 选分支、`A/X` 确认推进、长按 `B` 跳过 | [ ] 实机确认选项确认拍点与回响签期间无误触 |
| **底特律滑动交互（`dialogue.ts` + `show.ts:14565`）** | 支持左摇杆、右摇杆与十字键三路取最大向量推满进度条（`swipePad`） | [ ] 实机验证上下左右四向滑动在手柄死区下是否灵敏且易触发 |
| **暂歇菜单与刀客总览（`pauseMenu.ts`）** | `Start` 暂停、`View` 速开刀客面板、`LB/RB` 切页签、`A` 演示招式、`B` 退出 | [ ] 实机确认招式演示中按 `B` 可正常中止演示 |
| **Steam 叠层 & 失焦暂停** | `steam/main.cjs` 监听 `GameOverlayActivated` 与 `blur` 自动通知暂停 | [ ] 实机验证 `Shift+Tab` 唤出叠层时战斗可靠冻结 |

---

## 4. 调试入口（`__DEBUG_UI__`）逐项核对

`vite.config.ts` 中，`vite build --mode steam` 编译时 `REL = true`，故 **`__DEBUG_UI__ = false`**，同时 `stripReleaseDead(true)` 会把 `animPreview.ts`、`movesPreview.ts`、`lab.ts`、`tunePanel.ts` 替换为空壳。以下为全库所有 `__DEBUG_UI__` 及疑似漏网入口的逐项确认：

- [x] **调参面板（`tunePanel.ts`）**：`show.ts:4908` + `tunePanel.ts:82` + Vite 打包裁除 —— Steam 正式包**不会包含**。
- [x] **模型预览台 / 动作预览（`lab.ts` / `animPreview.ts` / `movesPreview.ts`）**：Vite 打包裁除 —— Steam 正式包**不会包含**。
- [x] **URL 调试参数与 `?px=` / `#px` / `?safe=1` / `?rogue=m`**：`main.ts:39,42,106,108`、`pad.ts:234`、`uiScale.ts:155`、`models.ts:580` 全部在 `__DEBUG_UI__` 后 —— Steam 正式包已关闭。
- [x] **调试快捷键（`P` / `[` / `]` 像素键、`U` 换皮肤键）**：`main.ts:47`、`show.ts:5001` 全部在 `__DEBUG_UI__` 后 —— Steam 正式包已关闭。
- [x] **设置里的 `dbg: true` 项（正文字体、造型、帧率显示）**：`show.ts:4854,4859,4907,4950` 已由 `__DEBUG_UI__` 过滤 —— Steam 正式包隐藏。
- [x] **长明灯全解锁白嫖（`allFree`）**：`show.ts:3993,4006` 依赖 `__DEBUG_UI__` —— Steam 正式包为 `false`。
- [x] **帧率统计开关**：`frameMeter.ts:8` 依赖 `__DEBUG_UI__` —— Steam 正式包恒为 `false`。
- [x] **广告跳过按钮**：`adModal.ts:69,76,142` 且 Steam 版 `adsEnabled() === false`。
- [!] **待确认项 #1 —— `画面风格`（`craftLabel()`）未加 `dbg: true`**（`show.ts:4894`）：上方注释写着 `experimental visual style presets stay in desktop/dev builds only`，但该条目**没有**写 `dbg: true`，导致 Steam 正式包设置页仍会显示「画面风格」切换项。发售前请确认：究竟保留给 PC 玩家切换，还是加上 `dbg: true` 锁死默认风格。
- [!] **待确认项 #2 —— `像素`（`show.ts:4860`）与 `main.ts:105`**：当前显式放行 `isSteamEdition()` 给 PC 玩家切 1x/2x/3x/关，属有意设计；请确认商店截图风格与默认值（2x 像素）一致。
- [!] **待确认项 #3 —— `window.__dh` 调试全局对象**：按 CLAUDE.md 规矩未挡 `__dh`（供机器人与测试使用），但在 Steam Electron 正式包中未开启 DevTools 菜单；如需防玩家开参数调控制台，确认 `main.cjs` 禁止生产环境打开 DevTools。

---

## 5. 英文译文（`en.json`）100 句抽检报告

`src/present/act/en.json` 共 **4,733 条**。以下按等距抽样抽取 100 句（涵盖界面、秘传、刀谱、据点、对白、战斗提示），其中标 **`[需改]`** 的共 **17 句**，主要集中在四类机器翻译硬伤：
1. **核心术语不统一**：残铁混用 `Blade Scrap` / `Iron`；药引混用 `Bloodroot` / `Herbs`；秘传混用 `Secret Art` / `Boon`；杜五叫「白哥」混用 `Boss Bai` / `Brother Bai`。
2. **误译 / 错位词**：「破军」译成 `First Blood`（与血刃冲突）；「仇」单字印译成 `Debt`（像欠债）；回气「成功回半格气」译成 `Refund 0.5 Qi`（电商退款腔）。
3. **移动端残留措辞**：PC/Steam 界面仍写 `Tap an unlocked blade...`（手机点按腔）。
4. **对白语气跑偏或遗留死词**：刘白冷冽台词被翻得太夸张（`hack you to pieces`），以及大量旧版括号舞台旁白仍留在 `en.json` 中（虽不再显示但增大校对负担）。

### 5.1 重点标出的明显不通 / 需修改条目（17 处）

| 序号 | 键位置 | 中文原文 | 现用英文 | 问题与修改建议 |
| :---: | :---: | :--- | :--- | :--- |
| 1 | #471 | 仇 | `Debt` | `[需改]` 语气偏债款；作血仇/印章建议改为 `Vengeance` 或 `Grudge` |
| 2 | #189 | ……封寒。今日，我要你碎尸万段。 | `...Feng Han. Today, I will hack you to pieces.` | `[需改]` `hack you to pieces` 口语略卡通，不符刘白冷峻气质；建议 `...Feng Han. Today, you die in pieces.` 或 `...Feng Han. Today, I carve you apart.` |
| 3 | #3150 | 用一格气 · 成功回半格气 | `1 Qi - Refund 0.5 Qi on parry` | `[需改]` `Refund` 像退款；建议 `Costs 1 Qi · Restores 0.5 Qi on parry` |
| 4 | #3291 | 破军 | `First Blood` | `[需改]` 严重错译（破军属破势/重击系，与血刃冲突）；建议 `Breaker` / `Sunderer` |
| 5 | #3385 | 秘传 | `Secret Art` | `[需改]` 全文与 #800/#330 的 `Boon` 混用；建议全库统一为 `Boon` 或 `Art` |
| 6 | #3714 | 获得 5 份残铁与 5 份药引 | `Gain 5 Iron and 5 Herbs` | `[需改]` 货币名与 #2821（`Blade Scrap` / `Bloodroot`）不统一 |
| 7 | #3855 | 视同战死：本趟秘传尽失，残铁与药引照常带回 | `Counts as defeat: Secret Arts are lost, but Blade Scrap and Herbs are kept.` | `[需改]` 同句混用 `Secret Arts` + `Blade Scrap` + `Herbs`（未用 `Bloodroot`） |
| 8 | #3197 | 白哥你不要命了？！外头全是黄巾贼，你连站都站不稳！ | `Got a death wish, Boss Bai? Yellow Turbans everywhere, and you can barely stand!` | `[需改]` 「白哥」此处译 `Boss Bai`，与 #2116 的 `Brother Bai` 矛盾；建议全库统一 `Brother Bai` |
| 9 | #2492 | 杜五的遗灶 · 干粮 | `Du Wu Hearth · Rations` | `[需改]` 缺所有格，读起来生硬；建议 `Du Wu's Hearth · Rations` |
| 10 | #3056 | 点选已夺回的名刀立即拔换 · 找冯铁臂可淬炼升阶 · 点左上返回离开 | `Tap an unlocked blade to equip · Visit Feng Tiebi to forge · Top-left to leave` | `[需改]` 移动端 `Tap` 残留；PC/通用版应改为 `Select an unlocked blade...` |
| 11 | #2398 | ……被铁索拖进了北边毒雾药坞。 | `...dragged in chains north to the Poison Mist Apothecary.` | `[需改]` `Apothecary` 指小药铺，不像山谷坞堡；建议 `Poison Mist Vale` / `Venom Apothecary Fort` |
| 12 | #2069 | 按灰抹喉 | `Press Ash & Slit Throat` | `[需改]` 直译生硬；建议 `Scorch & Slit` / `Ash to the Eyes` |
| 13 | #2210 | 文家三十柄刀散落五地，每夺回一柄，北台刀廊便多一分锋芒。 | `...sharpens the North Rack anew.` | `[需改]` `North Rack` 过平、缺意境；建议 `North Blade Gallery` / `Weapon Hall` |
| 14 | #1082 | 反击回血 | `Counter Heal` | `[需改]` 偏中式直拼；建议 `Parry Recovery` / `Heal on Counter` |
| 15 | #1552 | 寒针幽卒 | `Frost Needle` | `[需改]` 漏了兵种主体，看起来像道具而非敌人；建议 `Frost-Needle Shade` / `Frost Needle Scout` |
| 16 | #4466 | 飞镖打断敌人蓄力出招时触发点穴…… | `...heavy Poise damage on Bosses).` | `[需改]` 句中 `Poise`、#518 `Guard break`、#4184 术语混用；建议统一 `Stagger` 或 `Poise` |
| 17 | #4560/#4607/#4654 | （括号舞台旁白） | `(He slides open the hall door...)` | `[可清理]` 属 `act-255` 去旁白前的遗留文本，建议由母语审校前先清出不再显示的旧 key 减轻校对成本 |

### 5.2 完整 100 句抽样表（供母语者与策划复核）

<details>
<summary>展开查看全部 100 条抽样对照（按 en.json 均匀步长抽取）</summary>

| # | 位置 | 中文原文 | 现用英文 | 判定 |
| :---: | :---: | :--- | :--- | :---: |
| 1 | #1 | ` · {0}阶` | ` · Lv.{0}` | 通顺 |
| 2 | #48 | `WASD 走 · {0} 斩（按住蓄力）· {1} 跳 · {2} 冲刺 · {3} 飞镖` | `WASD Move / {0} Slash (hold to charge) / {1} Jump / {2} Dash / {3} Dart` | 通顺 |
| 3 | #95 | `{0} · 砸沉镇石` | `{0} · Slam Stone` | 通顺 |
| 4 | #142 | `{0}枚` | `{0}` | 通顺 |
| 5 | #189 | `……封寒。今日，我要你碎尸万段。` | `...Feng Han. Today, I will hack you to pieces.` | **需改** |
| 6 | #236 | `【血刃】秘传出现率大增，流血上限 +{0} 层` | `[Blood] Boons appear much more often; Max Bleed stacks +{0}` | 通顺 |
| 7 | #283 | `三段沉重裂阵，后两刀霸体减伤且强击飞` | `Three weighty cleaves; hits 2–3 gain hyper-armor & damage reduction` | 略缺击飞 |
| 8 | #330 | `不占悟性，同启三枚心法自动生效：全招增伤并提高珍品/绝品秘传概率` | `0 Grasp. Auto-activates with 3 other cards: boosts all damage and Rare/Mythic Boon odds` | 通顺 |
| 9 | #377 | `两套方案均保留常用备用键，下方各项也可自由单独改配（支持键盘、鼠标与手柄）。` | `Both presets keep spare bindings; every action below can be rebound to keyboard, mouse, or gamepad.` | 通顺 |
| 10 | #424 | `买技能回血` | `Buy Skills & HP` | 通顺 |
| 11 | #471 | `仇` | `Debt` | **需改** |
| 12 | #518 | `伤害 180% · 专破架势 · 冲后新派生` | `180% dmg - Guard break - Dash branch` | 术语略混 |
| 13 | #565 | `使用` | `Use` | 通顺 |
| 14 | #612 | `偏头推开` | `Turn away` | 通顺 |
| 15 | #659 | `免费温茶` | `Free Tea` | 通顺 |
| 16 | #706 | `关紧府门，雪夜埋尸！` | `Bar the gate! Bury her in snow!` | 通顺 |
| 17 | #753 | `冲刺穿身顺斩并拓宽听声窗，跃起可俯斩` | `Pass-slash widens parry window; air-dash dives through foes` | 通顺 |
| 18 | #800 | `出征斩敌即可择取流派秘传` | `Clear combat rooms to claim School Boons` | 通顺 |
| 19 | #847 | `刀架立好了。换了新刀，来找我试锋。` | `The rack is up. Swap blades and come test your edge with me.` | 通顺 |
| 20 | #894 | `别扑腾，肋骨断了三根。` | `Stop thrashing. Three ribs are broken.` | 通顺 |
| 21 | #941 | `北3名将·张辽破营` | `N3 General · Zhang Liao` | 通顺 |
| 22 | #988 | `十二影针成网钉敌，寒影瞬斩齐爆霜晶` | `Fan 12 frost needles into a silk web, then flash-slice and shatter all ice crystals` | 通顺 |
| 23 | #1035 | `南门结局C·温汤` | `South Ending C · Warm Soup` | 通顺 |
| 24 | #1082 | `反击回血` | `Counter Heal` | **需改** |
| 25 | #1129 | `可强化` | `Upgrade Ready` | 通顺 |
| 26 | #1176 | `吐纳轻身，冲刺回转更快且步履更疾` | `Lighten your breath for faster dash recovery & move speed` | 通顺 |
| 27 | #1223 | `呃！竟把老夫的毒丹劈回来了？！` | `Urgh! You slashed my venom orb right back at me?!` | 通顺 |
| 28 | #1270 | `哪来的白毛小瞎子，敢闯本帅的庙？` | `What white-haired little blind rat dares enter my temple?` | 通顺 |
| 29 | #1317 | `回古窑可强化「{0}」` | `Forge ready: {0}` | 通顺 |
| 30 | #1364 | `在洛阳！他投了西凉董卓的飞熊军，在洛阳掌兵！` | `Luoyang! He commands Dong Zhuo's Flying Bear troops there!` | 通顺 |
| 31 | #1411 | `多谢先生。杜五，撑住。` | `Thank you, Master Hua. Du Wu, hold on.` | 通顺 |
| 32 | #1458 | `好言劝不住该死的鬼，由她爬去。` | `Can't talk a ghost out of dying. Let her crawl.` | 佳译 |
| 33 | #1505 | `官兵` | `Troopers` | 通顺 |
| 34 | #1552 | `寒针幽卒` | `Frost Needle` | **需改** |
| 35 | #1599 | `山贼` | `Bandit` | 通顺 |
| 36 | #1646 | `已入阵心法` | `Active Arcana` | 通顺 |
| 37 | #1693 | `已解锁` | `Unlocked` | 通顺 |
| 38 | #1740 | `开` | `On` | 通顺 |
| 39 | #1787 | `弹指落子，定生死` | `One move decides who lives.` | 通顺 |
| 40 | #1834 | `当前数值` | `Current Value` | 通顺 |
| 41 | #1881 | `快速切换主角的基础造型（斗笠 / 白发）。` | `Quickly switch between the hero's base outfits (Bamboo Hat / White Hair).` | 通顺 |
| 42 | #1928 | `我不是吕布的人。` | `I do not serve Lu Bu.` | 通顺 |
| 43 | #1975 | `扣住他手腕` | `Grab his wrist` | 通顺 |
| 44 | #2022 | `拓悟性` | `Grasp +2` | 通顺 |
| 45 | #2069 | `按灰抹喉` | `Press Ash & Slit Throat` | **需改** |
| 46 | #2116 | `据点火塘 · 首战带血归窑后杜五补袄并试探改口称「白哥」` | `Kiln Hearth · After your first bloody return, Du Wu mends your coat and asks to call you Brother Bai` | 通顺 |
| 47 | #2163 | `收了文家的刀，便该还文家的命。` | `You took the Wen blades. Now you pay with your life.` | 佳译 |
| 48 | #2210 | `文家三十柄刀散落五地，每夺回一柄，北台刀廊便多一分锋芒。` | `Thirty Wen blades scattered across five lands; each one reclaimed sharpens the North Rack anew.` | **需改** |
| 49 | #2257 | `斩杀敌人或血爆时吸回气血` | `Restore HP on kill or Blood Burst` | 通顺 |
| 50 | #2304 | `无战 · 领悟佩刀新招` | `Safe · Master a New Weapon Move` | 通顺 |
| 51 | #2351 | `普通战斗 · 胜后三选一新技能` | `Battle · Pick 1 of 3 new skills` | 通顺 |
| 52 | #2398 | `有个左手缺两指的汉子，把怀里最后半块热胡饼塞给那孩子，自己拦住了捉夫官兵，被铁索拖进了北边毒雾药坞。` | `A man missing two fingers on his left hand pressed his last warm flatbread into the child's hands, then stepped in front of the press-gang and was dragged in chains north to the Poison Mist Apothecary.` | **需改** |
| 53 | #2445 | `本趟出征全程随身 · 归窑即散` | `Lasts the entire run · Clears upon returning` | 通顺 |
| 54 | #2492 | `杜五的遗灶 · 干粮` | `Du Wu Hearth · Rations` | **需改** |
| 55 | #2539 | `柳叶镖（远程）` | `Willow Dart (Ranged)` | 通顺 |
| 56 | #2586 | `死不了就行。银针拔了，我要出门。` | `I'll live. Take the needles out. I'm leaving.` | 佳译 |
| 57 | #2633 | `每 4 连击增伤 +{v} · 上限 +{v2}` | `+{v} DMG per 4 Combo · Cap +{v2}` | 通顺 |
| 58 | #2680 | `每级+5%伤+2%暴` | `+5% DMG & +2% Crit / rank` | 通顺 |
| 59 | #2727 | `毒雾药主 · 殷毒` | `Poison Master · Yin Du` | 通顺 |
| 60 | #2774 | `江东儒将` | `Jiangdong Strategist` | 通顺 |
| 61 | #2821 | `活着带回：百辟残铁 {iron} · 沸血药引 {herb}` | `Brought home: {iron} Blade Scrap / {herb} Bloodroot` | 基准术语 |
| 62 | #2868 | `淬柄纳气` | `Qi-Tempered Hilt` | 通顺 |
| 63 | #2915 | `渠帅` | `Commander` | 通顺 |
| 64 | #2962 | `火路未通！先关西闸再斩东绳，陆某重备油坛！` | `The fire line isn't linked yet! Shut the west sluice and cut the east rope first — I'll set another jar!` | 通顺 |
| 65 | #3009 | `点右上「拓悟性」或先卸下一张已启之牌` | `Expand Grasp top-right or unequip an active card` | 通顺 |
| 66 | #3056 | `点选已夺回的名刀立即拔换 · 找冯铁臂可淬炼升阶 · 点左上返回离开` | `Tap an unlocked blade to equip · Visit Feng Tiebi to forge · Top-left to leave` | **需改** |
| 67 | #3103 | `爆发重顿斩！` | `Delayed Heavy Cleave!` | 通顺 |
| 68 | #3150 | `用一格气 · 成功回半格气` | `1 Qi - Refund 0.5 Qi on parry` | **需改** |
| 69 | #3197 | `白哥你不要命了？！外头全是黄巾贼，你连站都站不稳！` | `Got a death wish, Boss Bai? Yellow Turbans everywhere, and you can barely stand!` | **需改** |
| 70 | #3244 | `直言寻仇，志在崔玄` | `Named Cui Xuan; declared her vendetta` | 通顺 |
| 71 | #3291 | `破军` | `First Blood` | **需改** |
| 72 | #3338 | `破甲或完美闪避时` | `On guard break or perfect dodge` | 通顺 |
| 73 | #3385 | `秘传` | `Secret Art` | **需改** |
| 74 | #3432 | `穿风斩` | `Wind Splitter` | 通顺 |
| 75 | #3479 | `第一关首领。半血插雷旗护阵减伤，两度锁血降天雷弹幕，必先拆旗破阵。` | `Act I Boss. Plants Thunder Banners for damage reduction and summons lightning barrages—destroy banners first.` | 通顺 |
| 76 | #3526 | `箭步斩` | `Swift Draw` | 通顺 |
| 77 | #3573 | `结剑阵，莫让她近阁门！` | `Form sword wall! Keep her from the vault door!` | 通顺 |
| 78 | #3620 | `肯喝那傻小子的汤，倒算还留着半口活人烟火气。` | `Drinking that fool boy's broth means you still have half a breath of the living left.` | 通顺 |
| 79 | #3667 | `荒驿捉夫令在此！蒙眼的瞎子也敢冲关？` | `Imperial conscription orders stand here! A blind vagrant dares storm the pass?` | 通顺 |
| 80 | #3714 | `获得 5 份残铁与 5 份药引` | `Gain 5 Iron and 5 Herbs` | **需改** |
| 81 | #3761 | `虎贲校尉 · 铁镇` | `Armored Commandant · Tie Zhen` | 通顺 |
| 82 | #3808 | `装填提速 +{v} · 命中杀意 +{v2}` | `Reload +{v} · Dart Intent +{v2}` | 通顺 |
| 83 | #3855 | `视同战死：本趟秘传尽失，残铁与药引照常带回` | `Counts as defeat: Secret Arts are lost, but Blade Scrap and Herbs are kept.` | **需改** |
| 84 | #3902 | `试锋碑未启` | `Trial Stele Sealed` | 通顺 |
| 85 | #3949 | `赠「{0}」` | `Grants "{0}"` | 通顺 |
| 86 | #3996 | `踏亮石板 · {0}/{1}` | `Step on stone plate · {0}/{1}` | 通顺 |
| 87 | #4043 | `这一趟出门带40枚铜钱` | `Start with 40 Copper Coins.` | 通顺 |
| 88 | #4090 | `追击流血敌人威力与锐气大增` | `Boosts DMG and Crit Rate against bleeding foes` | 通顺 |
| 89 | #4137 | `遗卷 · 凌空连招` | `Manual · Aerial Combo` | 通顺 |
| 90 | #4184 | `重斩与停顿斩化作超大圈雷光旋风清场` | `Heavy & pause slashes spin twice in a huge thunder whirl` | 通顺 |
| 91 | #4231 | `铜钱买秘传或疗伤` | `Spend Coins on Boons or healing` | 通顺 |
| 92 | #4278 | `长按蓄力 · 藏锋` | `Hold · Draw Stance` | 通顺 |
| 93 | #4325 | `阴` | `Yin` | 通顺 |
| 94 | #4372 | `雪夜放你走……是认出了你……借你的刀，清了我们四个……` | `He let you go that snowy night... because he knew you... using your blade to clear the four of us...` | 通顺 |
| 95 | #4419 | `霜白斗笠与素雪短袍，寒夜独行` | `Frost-white straw hat and snow-bleached tunic` | 通顺 |
| 96 | #4466 | `飞镖打断敌人蓄力出招时触发点穴，令其原地定身数秒无法行动（精英减半，首领短定并重削架势）。` | `Interrupting an enemy windup with a dart freezes them in place for several seconds (half on Elites; brief lock + heavy Poise damage on Bosses).` | **需改** |
| 97 | #4513 | `黄巾刀手` | `Yellow Turban Blade` | 通顺 |
| 98 | #4560 | `（他推开廊门，从架上取下一柄亮钢长刀）` | `(He slides open the hall door and takes a bright steel blade from the rack.)` | 可清理 |
| 99 | #4607 | `（刘白脚步猛地一顿，扑进雪堆，一把摸到他冰冷僵硬的新棉袄袖口）` | `(Liu Bai halts dead in her tracks, drops into the snow, and grips the freezing, stiff sleeve of his new cotton coat.)` | 可清理 |
| 100 | #4654 | `（崔玄蹲下身，指尖探向她的蒙眼布，停在半寸外收了回去）` | `(Cui Xuan crouches. His fingers reach for her blindfold, stop an inch short, and draw back.)` | 可清理 |

</details>
