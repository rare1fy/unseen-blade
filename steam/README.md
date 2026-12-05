# 不见刀 · Steam 桌面壳 (`steam/`)

本目录与仓库根目录共享同一套 `src/` 游戏核心代码（单一代码库多目标构建，日常改玩法、剧情、美术只改一份代码）。

## 快速开发与预览

1. **浏览器快速热更预览 Steam 买断版**（含全套去广告买断制、F 键交互、键鼠操作、护心模式、极致画质、原生高刷）：
   ```bash
   npm run dev:steam
   ```

2. **构建 Steam 正式产物 + 离线烘焙全量 UBK3 关卡**：
   ```bash
   # 完整构建（Vite 多文件原生音频/字体 + 全量 UBK3 离线烘焙 + 同步至 steam/app/）
   npm run steam

   # 日常迭代复用已烘焙关卡（秒级出包）
   node tools/build-steam.mjs --reuse-scenes

   # 快速验证（跳过离线烘焙，运行时自动回退程序化构筑）
   node tools/build-steam.mjs --skip-bake
   ```

3. **在 Electron 桌面壳中启动**：
   ```bash
   cd steam
   npm install
   npm start
   ```

## 接入真实 Steam AppID

1. **开发联调**：在 `steam/` 下放入临时 `steam_appid.txt`（测试可填 `480` Spacewar，本文件已从正式打包列表排除，切勿上传到 SteamPipe）。
2. **正式发售**：把 `steam/main.cjs` 顶部的 `PRODUCTION_APP_ID = 0` 改为你的正式 AppID（启用 `restartAppIfNecessary`）。
3. **Steamworks 后台配对 3 项**：
   - **Steam Cloud**：开启总开关即可（代码直接走 SDK `cloud.writeFile` 读写 `profile.json` 与 `run_save.json`，建议配额 `10 MB` / `100` 文件）。
   - **成就 API 名称（共 40 项）**：
     - **主线与首领（11）**：`ACH_BOSS_SHILEI`、`ACH_BOSS_YANHU`、`ACH_BOSS_FENGHAN`、`ACH_BOSS_ZHOUMO`、`ACH_CLEAR_SOUTH`、`ACH_CLEAR_NORTH`、`ACH_FIVE_FOES`、`ACH_BOSS_LIFENG`、`ACH_BOSS_YINDU`、`ACH_BOSS_TIEZHEN`、`ACH_TRUE_ENDING`
     - **名刀与淬炼（6）**：`ACH_ALL_WEAPONS`、`ACH_WIN_HANSHAN`、`ACH_WIN_THUNDER`、`ACH_WIN_FROST`、`ACH_WIN_BLUNT`、`ACH_WEAPON_MAX`
     - **流派极势（4）**：`ACH_SYN_BLOOD`、`ACH_SYN_POISE`、`ACH_SYN_SHADOW`、`ACH_SYN_GALE`
     - **首领无伤（9）**：`ACH_NOHIT_SHILEI`、`ACH_NOHIT_YANHU`、`ACH_NOHIT_FENGHAN`、`ACH_NOHIT_ZHOUMO`、`ACH_NOHIT_CUIXUAN`、`ACH_NOHIT_LIFENG`、`ACH_NOHIT_YINDU`、`ACH_NOHIT_TIEZHEN`、`ACH_NOHIT_XIEYUAN`
     - **连战、孤刃与药圃（4）**：`ACH_SOLO_BLADE`、`ACH_FULL_GARDEN`、`ACH_GAUNTLET_SOUTH`、`ACH_GAUNTLET_NORTH`
     - **死法与冷门操作（6）**：`ACH_DEATH_FIRST`、`ACH_DEATH_TEN`、`ACH_DEATH_ROOM1`、`ACH_DEATH_HAZARD`、`ACH_PARRY_ARROW`、`ACH_CLASH_WIN_STREAK`
   - **Rich Presence 本地化**：在 Steamworks 后台「社区 → 丰富状态」上传 `steam/rich_presence_loc.vdf`。
4. 确保已安装 `steamworks.js`（已在 `optionalDependencies` 中声明；未安装或未开 Steam 客户端时会自动降级为本地磁盘云存模拟器，不影响正常游玩）。
5. 打包 Windows / macOS / Linux 可执行目录供 SteamPipe 上传：
   ```bash
   cd steam
   npm run pack
   ```

## 已接入能力
- **显示模式**：无边框全屏 / 独占全屏 / 窗口模式（设置页实时切换并记住，支持 `Alt+Enter` / `F11`）。
- **原生高刷 VSync**：不禁用垂直同步，配合渲染器零跳帧锁与 4K 软阴影 / 4x MSAA / 16 采样接触遮蔽。
- **Steam Overlay 与失焦自动暂停**：在 `app.whenReady()` 之前注册 Overlay GPU 开关，且窗口失焦（`Alt+Tab`）或触发覆盖层时自动暂停战斗。
- **自动跟随 Steam 客户端语言**：首次启动按 `currentGameLanguage()` 自动切换简体中文 / 英文（玩家在设置里手动切换后以玩家选择为准）。
- **安全退出与断点存档**：标题页 / 暂停菜单「退出到桌面」或点击窗口关闭按钮时，自动落盘当前房间断点与局外档案。
- **音频分路与舒适度设置**：总音量 / 音乐 / 音效 / 语音四路独立混音（与压低/淡入淡出乘法叠加）、震屏强度 0%–100%、闪白开关，全平台经 `platform.storage` 持久化。
- **本地崩溃与报错日志**：捕获渲染进程未处理错误与 Promise 拒绝、主进程未捕获异常、`render-process-gone` 与窗口无响应，本地轮转写入 `<userData>/logs/unseen-blade.log`（零外发），设置页提供「打开日志文件夹」入口。
- **Steam Cloud & 成就**：局外档案（`profile.json`）与局内断点（`run_save.json`）均自动双向同步，40 项成就持久化于 `profile.ach` 并单调同步至 Steamworks。
