# 北二首领场：百草丹炉台 · 殷毒（`nr2_boss_kiln` / `nr2_kiln`）

> 分支：`feat/art-boss-n1n2`

---

## 一、性能根治（改前 717–1,272 次绘制 → 改后 70 次）

### 根因定位
1. **北道远程 AI 无限连发状态机漏洞（`src/present/act/foes/north_ai.ts`）**：`enemy.ts` 在 `windup` 结束时执行 `if (!ai?.strike?.(f, w)) strike(f, w);`。`north_ai.ts` 中 `nr_blowdart`、`nr1_boss`（`chainYank` / `fireOrder`）、`nr2_boss`（`venomOrb` / `needleFan`）、`nr4_boss`（`gridCall` / `dualStones`）的 `strike()` 返回 `true` 时遗漏了 `setFoeState(f, 'strike', 0.18)`，导致敌人停留在 `windup` 末尾、每帧 60 次狂刷 3–7 支 `Arrow`（每支 3 个独立 `BoxGeometry` 网格），7.5 秒内即向场景堆入 **1,188 个独立箱体网格**，把 `nr2_boss_kiln` 绘制次数推上 **717–1,272 次**、`nr2_alchemy_terrace` 推上 **324+ 次**。
2. **毒沼水面逐块建网（`src/present/asm/shapeBuild.ts`、`src/present/look/water.ts`）**：`nr2_boss_kiln` 的梯形毒沼被拆为 9 块矩形、`nr2_alchemy_terrace` 为 12 块，每块各自建一个 `createWaterMesh` 与 `c.ambient`。新增 `createMergedWaterMesh` 将整间屋的毒沼水面合批为 **1 个网格（1 次绘制）** 与 1 个合并微粒源，并省略相邻毒坑公共内边石埂，不改动 `nr2_alchemy_terrace` 的任何布局。

### 性能对比（1280×720，`px=1`，实机真 GPU，进入战斗 8 秒后 `__dh.perf(60)`）

| 房间 | 指标 | 改前基线 | 性能修复后 | 变化 |
|---|---|---:|---:|---:|
| `nr2_boss_kiln`（百草丹炉台） | 总 Draw Calls | 1,266（瞬时 1,272） | **70**（瞬时 71） | **−94.5%** |
| `nr2_boss_kiln`（百草丹炉台） | `world` Draw Calls | 1,238 | **41** | **−96.7%** |
| `nr2_boss_kiln`（百草丹炉台） | 总三角面数 | 81,750 | **69,387** | **−15.1%** |
| `nr2_boss_kiln`（百草丹炉台） | 总 GPU 耗时 | 2.86 ms | **1.18 ms** | **−58.7%** |
| `nr2_alchemy_terrace`（丹炉高台） | 总 Draw Calls | 91（静息）/ 324+（吹箭开火） | **88**（吹箭交战稳态） | **≤ 260 达标** |
| `nr2_alchemy_terrace`（丹炉高台） | `world` Draw Calls | 60 / 290+ | **58** | 水面 12→1 合批 |
| `nr2_alchemy_terrace`（丹炉高台） | 总三角面数 | 81,212 | **83,157** | 布局零改动 |
| `nr2_alchemy_terrace`（丹炉高台） | 总 GPU 耗时 | 3.75 ms | **1.11 ms** | **−70.4%** |
