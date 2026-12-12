# 不见刀 · 性能专项（2026-12-05 起）

用户的要求（原话）：「你要做到对品质的极致把控，把本游戏当成一个可以经得起市场验证的商业化steam佳作为标准来要求和审核。」「本作不仅要上steam，还要在移动端（微信小游戏、taptap、抖音小游戏）平台保持流畅稳定。」

分工：Claude 实测找问题、写任务、验收；改代码由 agy（Gemini 4 Neon High）做。12-05 用户补充：抖音先不管；TapTap H5 和 CrazyGames 的网页包不保了；真机测试包暂时不做。

本文件是这个专项的公共底稿：基线数字、问题清单、铁律、量法。各任务的进度写在 `docs/perf/<任务名>.md`。

---

## 一、基线（act-263，origin/main e5714d8）

量法：无头 Chrome（D3D11，和 Steam 壳的图形后端相同）；网页生产构建（`npx vite build --minify false`）和桌面微信包（`tools/wx-devtools-sim.mjs`）；视口 1920x1080@1 和 932x430@2。「降速 4 倍」= cap.mjs 的 `{"cpu":4}`，「关 JIT」= `CAP_JITLESS=1`。没上真机。脚本原件在 `tools/perf/seed/`。

| 项 | 实测 |
|---|---|
| 各关战斗屋（中画质）绘制 / 三角面 | 75–116 次 / 8–12 万 |
| 微信包启动到标题 | 4.4 秒 |
| 网页路径启动（现场拼场景 + 启动时全量编译着色器） | 17–46 秒；关 JIT 112 秒 |
| 第一关战斗一帧（网页构建，本机不降速，932x430@2 中画质） | 整帧 19.6 ms：逻辑 2.5、提交绘制 8.5 |
| 同上，关 JIT | 整帧 29.6 ms：逻辑 6.5、提交绘制 22.2 |
| 据点，关 JIT | 整帧 81 ms：逻辑 56.6（后台预建下一间占大头）、提交绘制 20.9 |
| 微信包第一关战斗，降速 4 倍，中画质 | 稳定后整帧 65–70 ms：逻辑 11–19、提交绘制 45–49 |
| 战斗中 JS 堆增长（垃圾产生速度） | 约 12 MB/秒 |
| 微信包换屋后 JS 堆瞬时峰值 | 522–543 MB，开打约 15 秒后回落到约 80 MB |
| 微信包正常打两间半：几何体 / 贴图 / 着色器程序数 | 77→417 / 56→125 / 70→90，换屋不回落 |
| 微信包体 | 28.64 MB（上限 30）：音频 15.3、场景 7.0、引擎 4.3 |

关 JIT 时第一关战斗的精确占比（解释执行没有内联，归属是准的）：提交绘制合计 36%——其中场景分块裁剪 `updateStageTiles` 11%、矩阵更新 `updateMatrixWorld` 11%、逐次绘制的参数上传 `setProgram` 11%、`projectObject` 6%、界面合成矩形 `UiPass.rects` 3%、`traverseVisible`（`padLights` 等）3%；逻辑里角色姿势 `pose` 9%、主角挂钩 `heroHook` 4.7%（其中飘带头发 `tails` 3.5%）、`hud.update` 4.3%、`IronBtn.update` 4.2%；战斗中现造 3D 图标模板 `skillIcon3D → customIcon3D → template` 2.2%。

---

## 二、问题清单

### 必须先修

1. **北线吹箭兵每帧射箭**。`act/foes/north_ai.ts:396` 的 `strike` 返回 `true`（自己处理了出招）却没有 `setSt`，`act/enemy.ts:485` 在 `f.t >= f.dur` 时每帧再调它。毒沼间开打 10 秒：绘制 85→1329，几何体 143→8379（26 秒，每秒多约 460 个，离开房间不释放）。`Arrow` 每支新建 2 个 `BoxGeometry` 和 1 个材质，`kill()` 不回收（`enemy.ts:1043`）；`Talisman`、`VenomOrb` 同类。north_ai 另有 5 处、r45_ai / hj_ai 若干处 `strike` 返回 `true`，没逐个验证。
2. **换画质档 = 全部着色器重编**。四档的点光数量（24 / 18 / 2 / 1，`look/quality.ts` `TIERS`，`engine/world.ts` `padLights`）和阴影开关（`engine/gfx.ts` `shadowTier`）是写进着色器的宏。自动降档（`qualityFrame`）在帧率低时触发，于是在最卡的时候再卡一次：实测中→低新编 21 个程序、卡死 10 秒；微信包标题画面降速 4 倍下自己降档、卡 6.5 秒；手动切「极致」约 60 秒。降了不会升回。用户真机症状：「iPhone 16 Pro Max 一开始是自动高画质，有时候打着打着就给我自动切到中或者低了」。
3. **战斗和演出中途现场编译 / 现场建模**。微信包、降速 4 倍：开打瞬间 1071 ms，之后 15 秒内十几次 200–500 ms；清场后冯铁臂登场演出开头 4400 ms（新增 3 个程序）；选路阶段 1085 ms（新增 1 个程序）；出门 1304 ms。发布版没设 `renderer.debug.checkShaderErrors = false`。

### 结构性

4. **每帧 CPU 偏重**，占比见上一节。
5. **启动后第一分钟最卡**。微信包标题画面降速 4 倍：前 50 秒整帧 31–62 ms，之后回到 17–20 ms。后台的音频解码、分包预热、预建都压在主线程；这段慢帧还会触发第 2 条的自动降档。
6. **内存**：战斗垃圾约 12 MB/秒（`act/` 下 1445 处 `.clone()`、983 处 `V3(`，很多在每帧路径上）；换屋瞬时堆 540 MB；几何体 / 贴图跨屋只增不减。
7. **网页 / Steam 路径首次启动 17–46 秒**（`main.ts:132` 的 `precompileAll()`；Steam 默认极致档 24 盏点光的着色器最慢）。真 Steam 包还没量。
8. **微信包 28.64 / 30 MB**，音频占一半多。
9. **全屏调色着色器**（`look/post.ts` 的 `applyDunhuangGrade`）每像素做色相转换、噪声和多次幂运算，手机上的代价要真机数据。

### 打磨

- Steam 帧率上限节奏：`gfx.ts` 用 `now - drawnAt < gap - 1.5` 丢帧，144 Hz 屏选 60 实际 48 帧，选 120 实际不限。
- 发布版每帧白算：`post.ts` 的 `LOOK_SNAPSHOT` 每帧 25 次 `toFixed`；`padLights` 每帧遍历全场景；`UiPass.rects` 每帧遍历加数组分配。
- Steam 预解码全部背景音乐（`audio.ts` `warmSteamMusic`）。
- 没有性能回归关卡。

---

## 三、铁律（所有性能任务都守）

- **画面不许变**。同一场景、同一时刻（cap.mjs 的 `vt` 虚拟时钟）改前改后截图逐像素比：差异像素占比 ≤ 0.1%，单通道最大差 ≤ 3。做不到逐像素的地方（粒子随机）在汇报里写明是哪块、为什么。美术会话正在改画面，性能任务不碰任何调色、光照、模型、特效的观感参数。
- **玩法不许变**：伤害、血量、出招时刻、冷却、敌人行为的任何数值和时序都不动（修 bug 除外，修了要写清原来和现在各是什么）。
- **平台规矩**（CLAUDE.md 第二节）：新代码走平台层，判断真 DOM 用 `HAS_DOM`；微信构建是 ES2015；新着色器用 `dFdx` / `dFdy` 先看 `CAPS.derivatives`；没有实例化、没有浮点贴图时的退路（`CAPS`）不能坏；调试入口放在 `__DEBUG_UI__` 后面，`__dh` 调试接口不用挡。
- **优化要能关**：新的优化加一个 `OPT.<名字>` 开关（`engine/perfOpts.ts`），默认开，`__dh.opt({ 名字: false })` 能关掉对比；纯粹的 bug 修复不用。
- **每项都要有改前改后的数字**，量法写清，能让别人重跑出来。量不出好处的改动不要留。
- **不做的事**：不跑 `npm run wx` / `npm run steam` / `npm run cg` / `npm run taptap`，不动桌面，不发 Pages，不打 tag，不碰 `main` 和主工作区，不改 `CLAUDE.md` / `docs/DESIGN.md`。

---

## 四、量法备忘

- 构建：`npx vite build --minify false`（出 `dist/index.html`，函数名保留，剖析看得懂）。起服务：`cd dist && python ../tools/csp_serve.py <89xx 端口>`。
- 微信包：只读用桌面那份 `%USERPROFILE%\Desktop\不见刀_微信小游戏`，`node tools/wx-devtools-sim.mjs <目录> <端口>`。发布包不显示标题以外的调试入口，但 `__dh` 都在：`__dh.region(关, 间, 'fight')` 直接进战斗，`__dh.act().god = true` 打不死，`__dh.bot(true)` 机器人接管。
- 无头浏览器被识别成手机（`QUALITY.phone === true`，自动档 = 中）。固定档位用 `__dh.quality('mid')`。
- 关键调试接口：`__dh.perf(帧数)`（各段 GPU 毫秒、绘制、面数）、`__dh.stats()`（`ms` 整帧、`logic`、`render`，都是 0.05 系数的滑动平均，切场景后要等 5 秒再读）、`__dh.gfx().renderer.info`（`memory.geometries` / `textures`、`programs.length`）、`__dh.worldScene()`、`__dh.opt({...})`、`__dh.batchStats()`。
- cap.mjs 动作：`{"cpu":4}` 降速、`{"profStart":250}` / `{"profStop":"x.cpuprofile"}` 剖析、`{"json":"表达式","file":"x.json"}` 取值（会等 Promise）。剖析用 `node tools/perf/seed/prof.mjs x.cpuprofile 40 [函数名前缀]` 看自耗时、含子调用耗时和调用者。
- 剖析的坑：开着 JIT 时内联会把耗时记到邻近函数头上（本次 `Hud.qte` 被记了 6%，其实不是它）；要准确归属用 `CAP_JITLESS=1`。`profStop` 本身会卡几秒，别把它算进卡顿。
- 本机内存紧，别的会话也在跑：无头浏览器一次只开一个，单次不超过 4 分钟；不跑整局机器人；不跑全量 `npm test`（15 分钟）和全量 `tests/asm.test.ts`。
