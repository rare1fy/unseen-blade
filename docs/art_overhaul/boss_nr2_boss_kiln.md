# 北二首领场 · 百草丹炉台（`nr2_boss_kiln` / `nr2_kiln`）美术改造与性能修复

## 一、先修根因：绘制调用（draw calls）暴涨问题（Commit `39e3a51`）

### 根因定位
1. **弹道泄露根因**（`src/present/act/foes/north_ai.ts`）：`nr_blowdart`、`nr1_boss`（`chainYank`/`fireOrder`）、`nr2_boss`（`venomOrb`/`needleFan`）、`nr4_boss`（`gridCall`/`dualStones`）的 `strike()` 回调返回 `true` 时未调用 `setFoeState(f, 'strike', 0.18)`。`enemy.ts` 在 `ai.strike()` 返回 `true` 时跳过默认状态切换，导致敌人永久滞留在 `windup` 且 `f.t >= f.dur`，以 **60 次/秒** 的频率狂射 `Arrow`（每发 3 个 `BoxGeometry`），7.5 秒实战将 `nr2_boss_kiln` 推到 **1,272 draw calls**，`nr2_alchemy_terrace` 推到 **324+ draw calls**。
   - **修复**：新增 `endStrike(f, dur = 0.18)` 并在所有返回 `true` 的 `north_ai.ts` 招式里统一收口。
2. **毒池水面合并**（`src/present/look/water.ts` + `src/present/asm/shapeBuild.ts`）：新增 `createMergedWaterMesh()`，把同房间所有 `kind === 'poison'` 毒坑水面合并为 **1 个**网格与 **1 个**粒子发射器（`nr2_alchemy_terrace` 12→1，`nr2_boss_kiln` 9→1），不改毒雾药谷布局。

### 实测对比（1280×720, dpr=1）
| 房间 / 阶段 | Draw Calls | Tris | GPU / 备注 |
|---|---:|---:|---|
| `nr2_boss_kiln` 改造前（8s 实战） | 1,266（峰值 1,272） | 81,750 | 2.86 ms（弹道泄漏） |
| `nr2_boss_kiln` 仅性能修复后 | 70 | 69,387 | 1.18 ms |
| `nr2_boss_kiln` 完整改造 · 一阶段实战 | **86** | 73,356 | 0 控制台报错，+2 点光源 |
| `nr2_boss_kiln` 完整改造 · 二阶段实战 | **84** | 78,570 | 含残炉/毒池/4 块掩体/药谷远景 |
| `nr2_alchemy_terrace` 修复前（交战） | 324+（静置 91） | — | 3.75 ms |
| `nr2_alchemy_terrace` 修复后（交战） | **88** | — | 1.11 ms |

---

## 二、首领场「远 / 大 / 变」美术改造

### 1. 远（深谷药坞与雾散对比）
- **文件**：`src/present/asm/north/nr2_kiln_vista.ts`、`src/present/asm/north/index.ts`、`src/present/asm/north/north_far.ts`、`src/present/asm/shapeBuild.ts`、`src/present/asm/assemble.ts`
- 高台坐落于深谷峭壁之上（谷底 `y = -7.0m`），北侧低矮青石栏墙（`y <= 9`）与北口敞开，俯视战斗镜头上沿直接望见台外落差。
- **一阶段**：场景原生 `FogExp2` 浓毒雾（`fogD = 0.0175`，无任何半透明雾面片），台面为干净冷暗青石（`0x39434e`），绿色只留给大丹炉碧火、药汁与殷毒招式。
- **二阶段**：大炉炸开气浪推散毒雾（`fogD → 0.0046`，天雾切清朗夜色），整条药谷一览无余：谷底 28 座成片小药窑的碧绿/暖金窑火点与蜿蜒碧绿毒溪、坡上多层竹木晒药架、对面月光峭壁上的悬崖木栈道与垂吊药篓、360° 阶梯远山（共 3 次合批绘制）。

### 2. 大（三层楼高青铜大丹炉）
- **文件**：`src/present/act/kilnSetpiece.ts`、`src/present/act/title.ts`
- `nr2_boss_kiln` 北中立一座 ~7.0 m 高的纯体素横平竖直青铜大丹炉：青石基座 + 三只外张兽爪铜足 + 阶梯叠出的熏铜铜绿圆腹 + 正面凹凸兽面纹（眉弓、云雷纹、双发光碧绿兽目）+ 双镂空立耳 + 镂空炉盖。
- 炉火使用 `Blaze(..., 'venom')` 真像素碧绿丹火与底面泛碧的烟柱，绝不叠方块充火。
- 开场运镜（~2.4s，可跳过）：柳白全身上半身至脚立于左下前景（严控在南墙内，零穿墙），殷毒居中，三层青铜大丹炉与雾中药谷作后景。

### 3. 变（炸炉 · 散雾 · 中央毒池环形场）
- **文件**：`src/present/act/kilnSetpiece.ts`、`src/present/act/show.ts`、`src/present/act/foes/north_ai.ts`、`src/present/asm/roomMaps.ts`
- 在殷毒 **65% 血** 进二阶段触发（约 3.85s，可跳过，期间主角无敌），与 30% 血灭灯反转（`lightsOut.ts`）完全错开：
  1. 炉腹爆开碧绿光缝 → 上半炉炸碎，炉盖 + 2 块兽面炉壁 + 断耳残片共 4 大块翻滚飞出，地面亮预警圈后砸落外环成为真实掩体（`solids.add`）；
  2. 三层方环气浪推散毒雾，药谷全貌首次清晰展现；
  3. 残炉四口倾泻碧绿药浆，中央 `,` 青石板由内向外同心闪绿预警、震动翻滚沉入毒池（`blocks.addFloor` + `blocks.sink`），碧绿药池上涌至 `y = -0.18m`，外沿溅出不规则阶梯药斑；二阶段化作绕着中央碧绿毒池的 360° 环形战场。
- **色调映射后颜色实测**：对 `p2_fight.png` 中央毒池采样 20,869 像素，HSV 色相中位数 **144.0°**（纯正碧绿，不偏脏黄绿、不洗白）。

---

## 三、测试与验收产物

- `npm run typecheck`：0 错误
- `npx vitest run tests/roomMaps.test.ts tests/airwalls.test.ts tests/roomShape.test.ts`：**307 / 307 通过**
- `ASM_LOCALE=nr2_kiln npx vitest run tests/asm.test.ts`：`百草丹炉台: every layout builds clean`（36 场景）通过
- 实战自检：P2 毒池触发 `pit: "poison"` 并安全拉回外环（`alive: true`）；`__dh.bot(true)` 实战 5s 正常交战走位无卡死，0 控制台报错
- 验收截图与视频（`%TEMP%\ub_art\boss\nr2_boss_kiln\`）：
  - `SHEET.jpg`（6 格：改造前 / 改造后 P1 / 开场最佳帧 / 转场高潮帧 / P2 实战 / 崖边远景）
  - `shift_sheet.jpg`（12 格转场组图，单格 640×360）
  - `shift.webm`（79 帧 / 3.90s 转场实录）
  - `p1_320.png`（320px 缩略可读性验证）
  - `furnace.png`（俯视战斗 + 开场低角双视角青铜大丹炉特写）
  - `perf.txt`（性能实测明细）
