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

1. 在 `steam/` 下放入你的 `steam_appid.txt`（开发测试阶段可填 `480` Spacewar，上线前换为正式 AppID）。
2. 确保已安装 `steamworks.js`（已在 `optionalDependencies` 中声明；未安装或未开 Steam 客户端时会自动降级为本地磁盘云存模拟器，不影响正常游玩）。
3. 打包 Windows / macOS / Linux 可执行目录供 SteamPipe 上传：
   ```bash
   cd steam
   npm run pack
   ```

## 已接入能力
- **显示模式**：无边框全屏 / 独占全屏 / 窗口模式（设置页实时切换并记住）。
- **原生高刷 VSync**：不禁用垂直同步，配合渲染器零跳帧锁与 4K 软阴影 / 4x MSAA / 16 采样接触遮蔽。
- **Steam Overlay 自动暂停**：按 `Shift+Tab` 呼出 Steam 叠层时自动暂停战斗。
- **安全退出与断点存档**：标题页 / 暂停菜单「退出游戏 / 退出到桌面」或点击窗口关闭按钮时，自动落盘当前房间断点与局外档案。
- **Steam Cloud & 成就**：局外进度自动同步至 `unseen_blade_profile.json`，推进主线/击败首领/收集名刀自动触发成就同步。
