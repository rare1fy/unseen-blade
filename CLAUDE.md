# 不见刀（unseen-blade）

- 2026-12-12 角色动作打磨覆盖刘白以外的全员，保留刘白已有动作及所有行头。微信性能需在实际构建中核验，明确模拟器与真机的区别。

三国乱世，一个蒙着眼的刀客。俯视角即时动作游戏：九章手工关卡的战役加一段复仇故事，一间一间屋子打过去（2026-12-07 起主体不再是肉鸽；通关后另开肉鸽「独行」模式）；电脑和手机横屏都能玩；体素 + 像素风。用户是游戏策划，这是个人项目。**全程用中文沟通。**

- 名字由 agy 起（2026-11-16）：「不见」既是蒙眼看不见，也是刀快到看不见。远端 https://github.com/rare1fy/unseen-blade （公开仓库），本地 `GameProtos\unseen-blade\`。
- 来历：2026-11-16 在 `GameProtos\dicehero3d`（骰子肉鸽《六面史诗》3D 版）的 `act` 分支上做的「动作原型」，act-01 到 act-12 都在那边打了 tag；act-12 之后整理出这个独立仓库（新历史，不带 dicehero3d 的提交）。旧分支和 tag 留在 dicehero3d 里作历史，不再往那边提交。
- 设计文档：`docs/DESIGN.md`（每一轮反馈和做法，第一轮起）、`docs/GAME_PLAN.md`（整体设计草案：杀意 + 绝·一刀、技槽、刀谱、门派秘传、三个地域、局外成长）。

---

## 一、用户的规矩（每次都要守）

- **先设计、用户确认后再做**；需要用户拍板的先问，问完一口气做完再汇报，不要磨蹭。
- **每轮用户反馈后，先把结论记进 `docs/FEEDBACK_LOG.md`（顶部加一条：原话 → 结论）和 `docs/DESIGN.md`，再动手。** 本文件每次对话都会整篇带上，别往里写流水账；只有会长期管住以后做法的结论，才在第四节加一行短的。
- 美术：横平竖直的大块体；**不许斜线阶梯「梯」**，不许逐格随机碎点；不加暗色遮罩；高亮克制；体素 7 厘米一格（人物 3.5 厘米）。**风格一致性铁律（2026-11-20 用户强调）**：所有新增特效、刀光、UI 与场景元素必须严格统一为 3D 体素 / 像素风，严禁混入高清平滑矢量面片、光滑曲线或半透明雾感，不用等用户提醒、自己验收把关。**基调（2026-12-06 用户修订）**：积木大舞台放进真实世界、像电影一样拍（「像乐高大电影一样」）——上面的铁律只管有形的东西（人物、建筑、地形、道具、碎块、刀光、UI 实物）；空气、光和镜头（天、日月、云、雾、光柱、辉光、景深）按真实世界做，平滑柔和有体积，不量化、不抖点、不拼方块。
- UI 全是 3D 实物（铁器风：铁盾按钮、甲片、铜钉），按钮上不放字；2D 平面面板不行。换场景不黑屏。
- 玩家看到的文字由 agy 写、我核对（不把策划案式的说明放到玩家界面上）。
- 构建只放桌面（`%USERPROFILE%\Desktop`），不发 Artifact；**桌面不再出 `不见刀_白发女模型.html`**（用户 11-18：「不要模型页了」；网页版 `?lab` 仍能打开模型查看页）。每次给用户看的构建打 tag（`act-NN`，接着 dicehero3d 那边的编号），并在 `docs/RELEASE_LOG.md` 末尾记一行。**发版规矩（2026-11-20 用户定）**：后续每次只做三件事——① 推 GitHub 远程仓库（`main` + 新 tag）、② 推 GitHub Pages（`npm run build` 后 `node tools/publish-pages.mjs dist/index.html act-NN`，`gh-pages` 只留最新版 `index.html`，地址 https://rare1fy.github.io/unseen-blade/ ，约 1 分钟生效）、③ 更新桌面 `不见刀_微信小游戏\` 工程目录（`npm run wx -- --tag act-NN`）；**不用再打任何 zip 包**（微信 zip、CrazyGames zip 都不默认生成，桌面也不再放多余文件；需要时再手动传 `--zip` 或跑 `npm run cg`）。
- git：不用 `git stash`、`checkout --`、`restore`、`reset --hard`；只提交自己改的文件；提交信息结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`。远端 `origin` = github.com/rare1fy/unseen-blade（2026-11-16 用户建好并给了地址）：出包提交后推 `main` 和新 tag；用户另有说法就照用户的。
- **多会话并行防冲突铁律（2026-11-23 用户定，所有新会话开工必守）**：
  1. **严禁直接裸改本地主工作区 `unseen-blade\`**，也不得在主工作区里跑 `npm run wx`（否则会拿旧分支或未提交脏状态覆盖桌面微信包）。所有改动一律先 `git fetch origin --tags`，再基于最新 `origin/main` 建独立 worktree（`git worktree add -b feat/<topic> ... origin/main` + `node_modules` junction）进行，做完清理临时 worktree。
  2. **开发与发版解耦（防多窗口抢推 `main` 互盖桌面包）**：日常按主题分会话开发时，默认将改动提交并推送到各自的远端主题分支（如 `origin/feat/ui`、`origin/feat/cutscene`、`origin/feat/wx-size`），**不要未经确认就各自强推 `main` 或抢覆桌面 `不见刀_微信小游戏\`**；只有用户明确要求「合进 main / 出包 / 发版」时，才由发版会话统一 `fetch` → 合入 `origin/main` → 跑校验 → 更新 GitHub Pages 与桌面微信包。
  3. **发版前必查漏网改动**：每次准备合并进 `origin/main` 或打桌面微信包前，必须先检查远端未合并的 `origin/feat/*` 分支以及本地主工作区 `git status` / 未推送提交；若发现有其他会话留下的未合入改动，**先明确提醒用户是否一并合入**，绝不静默跳过导致覆盖。
- 机械的、要求写得清清楚楚的活可以派 Codex；审美、判断、验收自己做。

---

## 二、技术

- three.js 0.162 + Vite 5 + TypeScript 5.6 + Vitest 2，版本在 `package.json` 锁死，打包进产物，不走 CDN。
- pxui（`GameProtos\pxui`，用户自己的 UI 运行时）只用到平台层四个文件，已复制到 `src/vendor/pxui/platform/`（别名 `pxui/…`），本仓库不依赖同级目录。
- 字体：「长坂点宋 16」（`fonts/changban16/`，v1.3.2 SC，OFL；act-35 起，用户：「我们的长坂点宋字体要用16号的版本」；12 号留在 `fonts/changban12/`），缺字退回缝合像素体（`fonts/fusion-pixel/`，OFL）。`npm run font` 用本机 Chrome 按 8 倍大小渲染、取像素中心，烘成 `ui/font.js`（直接按原大小渲会偏半像素，笔画间隙会糊掉；字宽存「宽 − 1」，16 像素宽放得进一位十六进制）。加了新的中文字就重烘。
- 命令：
  - `npm run dev`：开发服务器 http://127.0.0.1:5237 （5173 / 5181 / 8823 是别的会话的服务器，别碰）。
  - `npm run typecheck`、`npm test`（`tests/`）、`npm run build`（单文件 `dist/index.html`）、`npm run check`（三样一起）。
  - 严格安全策略测试：`cd dist && python ../tools/csp_serve.py 89xx`（每次换一个没人用的 89xx 端口），再用 cap.mjs 打开。
  - 截图 / 录屏 / 脚本操作：`node tools/cap.mjs <url> <输出目录> <动作 JSON> 1280x720 1 [vt]`（视口要横的，竖的游戏会自己转 90°；`vt` = 虚拟时钟逐帧）。拼图：`python tools/sheet.py`。
  - 机器人打一整局：`node tools/cap.mjs <url> out/bot tools/bot.json 1280x720 1`（`__dh.bot(true)`，从练武场走出去打到头目，结果在 `out/bot/result.json`）。
  - **CrazyGames 英文版**（11-18，用户：「crazygames的版本让codex做了……和主干的中文版本要时刻同步更新」）：`npm run cg -- --tag act-NN` → 桌面 `不见刀_CrazyGames_act-NN.zip`（根目录 `index.html`，上传时引擎选 HTML5）。同一份代码：中文是源，`src/present/act/en.json` 是译文（译名表 `docs/ENGLISH_GLOSSARY.md`），设置里能切中 / 英；CrazyGames 构建默认英文、藏调参面板、接 SDK v3（存档走 Data Module，SDK 不在时退回本地）。新加的玩家文字没有英文时 `npx vitest run tests/i18n.test.ts` 会列出来，补进 en.json（工具页、调试面板的字不用译，在测试里排除）。**2026-11-20 起日常发版不默认打 CrazyGames zip**（仍保持 `en.json` 和单测同步，要发 CrazyGames 时再跑 `npm run cg`）。
  - **微信小游戏**（11-18 起主平台）：`npm run wx -- --tag act-NN` → 桌面 `不见刀_微信小游戏\`（微信开发者工具「导入项目」选它；**2026-11-20 起默认不再生成 `.zip`**，需要压缩包时显式传 `--zip <路径>`）；**只打到桌面**（`GameProtos/Unseen-Blade-Wechat` 用户 11-18 定了不要、已删，别再 `--out` 到那里；`--out <目录>` 只给测试用，那里原来的 `project.config.json` 的 appid 保留）。微信开发者工具的样子在本机测：`node tools/wx-devtools-sim.mjs <工程目录> [端口]` 起一个页面（真的、只读的 `document` + 假 `wx`，`game.js` 包在函数里跑，只给 WebGL1、没有实例化和浮点贴图，和开发者工具一样），再用 cap.mjs 打开 `http://127.0.0.1:<端口>/?strip=OES_standard_derivatives,EXT_blend_minmax,OES_vertex_array_object`（用户那台开发者工具的 WebGL 就是这样），`window.__simErrors` 是页面抓到的报错，`__dh.gfx().renderer.info.programs` 里 `diagnostics.runnable` 为假的是编译失败的着色器。**新着色器要用 `dFdx` / `dFdy` 先看 `CAPS.derivatives`（`engine/perfOpts.ts`）**。做法：`vite build --mode wechat` 出一个 `dist-wx/game.js`（不内联资源），`tools/wxAssets.ts` 把音效 / 配音 / 立绘 / 正文字体的 `?inline` 换成包内路径，`tools/build-wechat.mjs` 拼 `wechat/adapter.js`（pxui 的垫片）+ `wechat/glue.js`（localStorage、atob、读分包文件的 fetch、图片、`wx.createWebAudioContext`）+ 游戏代码，音频按约 3.8 MB 分成 audio1… 分包，`game.json` 开 iOS 高性能模式（`--no-ios-hp` 关）。构建是 **ES2015**（上传不转译 `?.` / `??` / `import()`），`npm run wx` 先按 ES2015 解析整个 game.js、再看主包 ≤ 4 MB / 合计 ≤ 30 MB，过不了就报错；字体在 `fonts` 分包、音频在 `audio1…` 分包。场景在出包时预烘（`tools/bake-wechat-stages.ts`：默认标题进主包、其余按地点进 `scenery*` 分包；网页版照旧现场拼），换场景是小刀转场（`scenes/loadingBlade.ts`，**只在微信**，网页 / CrazyGames 照旧劈开和竹子扫过）。冒烟：pxui 的无 DOM 沙盒（`GameProtos/pxui/test/sandbox`，Web Worker 里一个假 `wx`）能把 game.js 原样跑起来。
- 调试接口 `window.__dh`：`act()`（游戏对象）、`bot(true)`、`run()` 开一局、`yard()` 回练武场、`wear(id)` 换造型、`skin(id)` 换界面、`intent(n)` 设杀意、`cardsDemo()`、`lineup(...)` 造型站排、`cam([x,y,z],[lx,ly,lz],fov)` / `cam(null)` 固定镜头、`motion(i, {...})`、`lplay(i, name)`、`press(name, ms)` / `unpress(name)` / `stick(x, y, ms)` 脚本输入、`arrow(d)` 朝主角射一箭、`stats()`（draw call）、`px(on, size)`。游戏启动完成设 `window.__dhready = true`。
- 代码：`src/main.ts` 启动；游戏全在 `src/present/act/`——`show.ts`（流程、房间、战斗判定、见切、杀意、一刀 QTE）、`hero.ts`（主角状态机：五段连斩、点按 / 长按、入鞘 / 抽刀、冲刺、跳 / 二段跳、下劈）、`enemy.ts`（山贼、山犬、弓手、头目、木人桩）、`tele.ts`（地面预警形状）、`missiles.ts`（飞镖、刃风的月牙刀光）、`input.ts`（键盘 / 手柄 / 触屏合成）、`tune.ts` + `tunePanel.ts`（调参面板，右上「调」或 ` 键）、`ironUi.ts` / `hud.ts` / `skin.ts`（铁器界面和另外两套皮）、`ninjaAct.ts`（程序化动作）、`blind.ts` / `blind2.ts`（主角造型）、`yard.ts`（练武场）、`cards.ts` / `boons.ts`（秘传三选一，三档品质）、`schools.ts` / `chill.ts`（太平道雷、江东水师寒的效果，寒气冻结规则）、`run.ts`（一局 6 间屋的规划、兵种和地点）、`stations.ts`（行商 / 歇脚 / 遗卷的摊位和席子）、`coins.ts`（铜钱）、`runBoard.ts`（路牌）、`hitArc.ts`（受击方向弧）、`foes/hj_models.ts`（黄巾兵体素模型）。黄巾残村的三个地点在 `src/present/asm/hanmo/`（残村 `hj_village`、麦田 `hj_field`、破庙 `hj_temple`）。act-20 起：`title.ts`（开始画面五版）、`profile.ts`（本机存档）/ `meta.ts`（局外货币和成长）、`hideout.ts` + `hideout_kit.ts` + `hideout_people.ts`（据点断碑古窑和五个人）、`hideoutLines.ts`（据点台词，agy）、`stele.ts`（刻名断碑）、`dialogue.ts`（立绘对话，立绘在 `src/assets/portraits/`，`tools/portraits.py` 生成）、`timeline.ts` + `cutscenes.ts`（演出）、`scripts.ts`（剧情台词）；剧情设定 `docs/STORY.md`。调试：`__dh.title(n)`、`newGame()`、`boss()` 直接进头目间、`talkTest(n)`、`hideout(time, weather, view)`。其余 `src/present/*` 是从 dicehero3d 带过来的渲染、体素、场景拼装、特效、角色工具。
- 性能预算：手机 60fps、每帧 draw call ≤ 150（act-55 起一间战斗屋约 220：世界约 65、阴影约 40、界面 3D 层约 97、文字 5；角色部件已合批）。量法：`__dh.perf(帧数)`（每段 GPU 毫秒、绘制次数、三角面）、`__dh.opt({ shadowTiles, batch, uiScissor })` 单项开关对比、`__dh.quality('auto' | 'high' | 'mid' | 'low')`、`__dh.batchStats()`。
- **平台规矩**（11-18，以微信为准）：新代码走平台层，不直接碰 DOM / CSS / FontFace / localStorage；要判断「真有网页 DOM」用 `HAS_DOM`（`src/platform/index.ts`）——小游戏的垫片造了一个假 `document`，`typeof document` 判断不出来（act-50 的微信包就因为调参面板在启动时崩）。调参面板（快速切关、打不死、全部招式）是 DOM，微信里没有。
- **调试开关只进桌面版**（11-19，act-77）：玩家碰得到的调试（「设置」里的测试项、调试按键、读网址的开关）一律放在 `__DEBUG_UI__` 后面（`vite.config.ts`：开发服务器和桌面网页版为真，微信包和 CrazyGames 包为假）；`__dh` 调试接口不用挡（机器人、截图、沙盒靠它）。**全局（11-19，用户）：GitHub Pages 上的网页版 = 开发版**（带调试按钮和功能）；**微信包和 CrazyGames 包必须是面向玩家的正式版**（不带任何调试入口；act-81 加的「显示帧率」也要挪进 `dbg: true`）。
- 键位：WASD / 方向键 移动，J 斩（点按 = 砍，按住 = 入鞘，松手 = 抽刀 / 见切），空格 跳（空中再按 = 二段跳，空中按斩 = 下劈），K / Shift 冲刺，L / E 飞镖（点一下一枚，按住连甩），U 换界面皮，Esc 暂歇。手柄：左摇杆 / 十字键走、X 斩、A 跳、B / RB / RT 冲刺、Y 飞镖（按住时右摇杆瞄）、Start 暂歇。斩 / 冲 / 跳 / 镖的键盘键和手柄键都能在暂歇菜单「键位」里改（`act/pad.ts` 的键位表，记在本机 `ub.bind`）；暂歇菜单 `act/pauseMenu.ts`（世界停住 = 引擎 `PAUSE.on` 时每帧给游戏 0 步长，菜单走 `onRealUpdate`）。测手柄：页面里替换 `navigator.getGamepads`（`tools/fakepad.js`，cap.mjs 里 eval 它），`__act` 是游戏对象。

---

## 三、待做 / 已知问题

- draw call：角色部件已合批（act-55，`engine/rigidBatch.ts`）；剩界面 3D 层约 97 次——每片甲片 / 铜钉一个材质（各自发光、变暗），要合就得把这些状态改成顶点色或实例属性。
- 微信里还没有的：调参面板（DOM）里的快速切关 / 打不死 / 全部招式要挪进 3D 暂停菜单才能在真机上用；iOS 高性能模式社区报过个别机型 WebGL 黑屏、读文件卡死，真机上要看。
- 敌人用的是通用动作（劈、砸、施法、射、咬），横扫、捅、戟突、雷法举戟还没有专门的动作；头巾尾巴还不会飘。
- 秋天的天气会飘红枫叶（共用的 `sky.ts`），在麦田里显得像日本。（练武场在 act-20 换成了据点断碑古窑。）
- `GAME_PLAN.md` 的 M3（练武场局外成长：残页、心法图、第二本刀谱）、M4（地域二三、其余三派、合击）、M5（剧情、江湖人、誓约）还没做。
- 历史上用户反感、不许再犯：斜线阶梯和随机碎点；跑步左摇右晃；耸肩（没脖子）；空着的手僵直；待机转刀像 bug；出刀太快太密；按钮上放字；血条抽象；摇杆满屏响应、跟手拖着跑；文字暴力描边发糊。

---

## 四、长期有效的结论（从历次反馈里提炼）

本文件每次对话都会整篇带上，所以这里只留会一直管住以后做法的结论，一条一行。每一轮的原话和做法在 `docs/FEEDBACK_LOG.md`（最新的在最上面），细案在 `docs/DESIGN.md`。新一轮反馈记进那两个文件；只有新出现的长期规矩才在这里加一行。分支合并时这一节冲突：把分支里新增的整段条目搬进 `docs/FEEDBACK_LOG.md` 顶部，这里保持短。

- **act-263 之后（12-05，性能专项开工）**：用户：「另外一个会话正在做美术的优化。我希望你这边也用你来列举发现问题，然后指挥调用agy的neon high来动手干活的方式处理接下来的工作。你要做到对品质的极致把控，把本游戏当成一个可以经得起市场验证的商业化steam佳作为标准来要求和审核。本对话执行分析对游戏的性能优化，本作不仅要上steam，还要在移动端（微信小游戏、taptap、抖音小游戏）平台保持流畅稳定」。我先实测出问题清单（基线、清单、铁律、量法都在 `docs/perf/BRIEF.md`），用户看后定：「1、你直接调用agy cli，其他会话已经跑通这个流程了。2、最好一次多做一些。3、抖音先不管。4、不保了，没意义，需要的时候再说。5、暂时补做这个。」→ ① **性能专项的分工**：Claude 实测找问题、写任务说明、拿数字验收，改代码由 agy（`gemini-4-neon-high`）做；任务说明放 `unseen-blade-wt\_agents\agy_perf_*.md`，每个任务一个 worktree 和 `feat/perf-*` 分支，不碰主工作区和 `main`；② **一次并行四路**：性能量具（一条命令出基线表和及格线）、敌人与飞行物（吹箭兵每帧射箭的 bug、飞行物几何体泄漏）、渲染核心（换画质档不重编着色器、自动降档策略、每帧提交绘制的 CPU）、流程与卡顿（战斗 / 演出中途现场编译、启动后第一分钟、跨屋泄漏、每帧垃圾）；③ **抖音小游戏先不管**；**TapTap H5 和 CrazyGames 的网页包不保了**（用户：「没意义，需要的时候再说」，以后日常不再为它们做适配）；④ 第 5 条是回我问的「要不要做一个带帧耗时记录的真机测试包」，我按「暂时不做」理解（原话是「暂时补做这个」，可能是输入法），没做，等用户再说；⑤ **性能任务的铁律**：画面不许变（改前改后同一时刻截图逐像素比）、玩法数值和时序不许变、每项优化要有能重跑出来的改前改后数字、新优化带 `OPT` 开关。

- **act-261 之后（12-05，`act-262` 修正杜五初醒「喝汤」分支称呼倒置「恩公」并重录听审配音）**：反馈「一开始杜五为啥会叫刘白恩公？莫名其妙」→ 查明系 `PRO_WAKE` `wake_drink` 分支（`scripts.ts`）写反了施救主客关系（明明是杜五花钱背回刘白救命，却把被救者叫成「恩公」），全库仅此一处；已改为与 `wake_refuse` 一致且符合车夫口吻的「肯喝就行！哎，小兄弟怎么称呼？」（同步更新 `voice.ts` / `en.json` / `tests/storyLogic.test.ts` 禁词护栏），沿用杜五定稿音色重录 `duwu/pro_wake_drink_ask.mp3` 并亲耳听审通过。

**人物和故事**
- 全员模型都以刘白的完成度为准，首领、小兵和据点人物也要看五官、体态、手脚、服装层次及动作中的衔接（12-12）。
- 主角对外叫刘白（本名文皎，小名阿皎，铸刀文家的女儿，蒙眼）。默认造型白发 `fine_white`；模型有 `vox/*.vox` 时以它为准，改代码里的模型前先看。女性角色不做突出的鼻子。
- 重要角色在游戏俯视距离也要有各自的体型和待机姿态。精雕时用前后同镜头、剪影和动作检查身体与衣饰。
- 故事是悲凉的复仇，主角孤独，不要说书人。南线五个仇人：石雷、阎虎、封寒、周默、崔玄（她的生父）；北道四个首领：厉锋、殷毒、铁镇、谢渊。人名用常用字（孙婆婆、韩越）。打完崔玄由玩家选结局。杜五的诀别在北二毒雾药坞。设定见 `docs/STORY.md`、`docs/对白/`、`docs/DUAL_ROUTE_DESIGN.md`。
- 台词像小说和戏：长短跟着情绪走，不交代设定，不像说明书。据点的人和刘白是慢慢熟起来的。
- 对话是哈迪斯式立绘对话：立绘的大小是用户专门定的，不改；谁开口谁才上；没说话的人压暗缩小。演出用 timeline，只交代剧情和气氛，上下加黑边；不用文字旁白框，用镜头表演和滑动交互。
- 立绘是干净像素、汉末装束，按原图像素格还原、整数倍放大；刘白脸上只有蒙眼布是红的。
- 配音用本机 Breeze TTS 2：逐句写情绪指示，沿用各人定稿的音色，配完逐条听；所有对白都要有配音。音效用 Stable Audio。不再加新曲子；胜负不放旋律。

**战斗和关卡**
- **主体是战役，不是肉鸽**（12-07 用户确认，细案见 `docs/DESIGN.md`「方向调整：战役为主」）：学到的归她——刀谱永久；秘传是收集加配装（带的张数靠槽位）；死了从检查点重来、不丢东西；回古窑不清空；藏起来的东西定死、有名字。「每局清空、随机抽」只属于通关后的独行模式。标尺：做好一个动作游戏，讲好一段故事。
- 招式名用中国说法，不出现日本武术词（藏锋、破势、箭步斩、归鞘、回锋斩、不见刀、杀气）。
- 强化只有两类：刀谱（学新招，按佩刀分池）和秘传（强化已有的，不改按法；全是刀客路数，不做雷火冰法术）。
- 四柄名刀各有自己的连段和大招；大招单独一颗钮（键盘 I、手柄 RT），只在能放的那一刻弹出。拼刀和连环接刀只在精英、首领战里出。
- 敌人不凭空出现（翻墙、从门外跑进来），也不从天上掉、不在空中飞：进场要有真实来路（门、路口、真有的墙），首领各有各的登场，不共用一个套路（12-11）；出招预警要看得出节奏；同时出手的人数有上限。
- 墙高过人，二段跳翻不过去；战斗图里的高台少而小，别挡着打；地图是定死的，不随机；歇脚、行商、遗卷之后至少打一场。
- 机关要有因果反馈；战斗中不刷提示，清场后走近才提示。
- 数值要防膨胀（一局进账、养成梯度、敌人曲线），依据在 `docs/DESIGN.md` 和 `docs/balance/`。

**界面和文字**
- 界面是主机游戏那种无框风格（对马岛之魂、黑神话：悟空），不要手游、页游的样子。图标是真的 3D 体素模型，不用平面贴图；3D 监视窗只给人物和武器。
- 像素字用长坂点宋 16（伤害数字、横幅、标题），说明文字用高清字。手机上字要够大，避开刘海和微信胶囊；键鼠、手柄、触屏的按键提示各显各的。
- 派生招提示是换按钮里的图标，不闪；按钮按下不出声；横幅和提示不挡战斗；能点开说明的术语用漆牌嵌片，不用下划线。
- 文案不写成程序备注或说明书；不出现「BOSS」「英雄」，叫首领、刀客；选路牌直接写得到什么；设置页的说明写直白，不要代入腔。
- 开始画面只有「雪夜破庙、刀插雪地」这一版，原版锻铁像素标题，标题下不放标语。
- 据点按关卡进度一项项解锁，新区域落成要有演出；点卡片只是选中，上阵、购买由按钮执行。

**做事方式**
- 平台问题先查别人怎么做，一次改对，不要报一个错修一个错。
- 广告只做自愿的激励点，不打断；三选一没有刷新。
- 演出和动作要自己逐帧看过：不穿模、脚不滑、不鬼畜；人和场景物件有碰撞。
- 演出守物理、场地连续：升起来的要有东西撑着，碎块往下掉，不许稳稳悬空；破了的地方回去还是破的；切镜头可以，切场景不行（12-10）。变化本身要拍出来，切镜头不能跳过过程（12-11）。拍场面变化时人也要在画里，镜头以人为主（12-11）。

---

## 五、出包记录

每次给用户看的构建打 tag `act-NN`，在 `docs/RELEASE_LOG.md` 末尾追加一行（日期、tag、内容、用户结论）。最近一版：act-266（2026-12-09）；下一个编号以 `git tag` 为准。
