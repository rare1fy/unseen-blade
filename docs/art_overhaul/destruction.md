# T3 破坏系统（`feat/art-destruction`）

分支 `feat/art-destruction`，基于 `origin/feat/art-overhaul`。图都在 `%TEMP%\ub_art\destruction\`。

## 进度

| 项 | 状态 | 关键图 |
|---|---|---|
| 一闪切景（沿刀势斜面切开、上半截滑落、桩子留下、一排依次倒） | 做了，黄巾 / 崔府 / 洛阳三处拍过 | `cut_hj\cut_hj.webm`、`cut_hj\crop_c.jpg`；`cut_cx\`、`cut_ly\` |
| 碎块池（一个合并网格、主次分块、落地弹、平躺、缩掉） | 做了 | 同上 |
| 积木件接口 + `__dh.blocksDemo()` | 接口和演示入口写了，逐帧图待补 | — |
| 撞穿（被打飞的敌人撞穿矮木件） | 逻辑接了，逐帧图待补 | — |
| 重招留痕（矮块、取地面色、每间上限） | 逻辑接了，逐帧图待补 | — |

## 哪些是「物件」、哪些是烘死的地形

- 场地里能打的东西（陶罐、木箱、草垛、火油坛、立柱、木栅、兵器架、旗、灯柱、掩体）**都是运行时物件**：`asm/arena.ts` 的 `arenaPlan` / `drawnPlan` 按房间种子算出一张确定的摆放表，`act/breakables.ts` 照表建模型。它们不在预烘的静态地形里。
- 预烘包（微信 `scenery*`）只存静态地形的网格；摆放表每次进房间现算。所以**新加的可切物件不用改预烘数据**，网页和微信走同一条路。
- 烘死的地形（墙、远景竹林、屋子）切不了，也不该切。要让「刀路上的竹子 / 灯柱 / 旗杆」能切，做法是在摆放表里**加可切的物件**：`arena.ts` 的 `CUT_SETS`（按地点前缀）+ `cutRows()`，在两种摆放（方院 `arenaPlan`、画好的图 `drawnPlan`）的最后追加，前面已有物件的随机序列不变。
  - 黄巾 `hj_*`：竹丛 4 连 ×2 排 + 2 连 ×1。
  - 洛阳 `ly_*`：西凉军旗杆 3 连 + 焦木 2 连 ×2 + 单旗杆；原有的灯柱、旗、兵器架、木栅也能切。
  - 崔府 `cx_court` / `cx_gallery`：雪竹 4 连 + 石灯 2 连 ×2 + 红梅 ×2；`cx_vault` 石灯一对。
  - 北道 `nr2_*` 竹，`nr1_*`、`xp_*` 焦木。
  - 一排优先靠东西向的墙（横在画面里），离镜头近的南缘 5.2 米内不放；歇脚 / 行商间不放；头目场只放一排。

## 一闪切景怎么走

1. `show.sweep({ kind: 'rel' })`（屏息那一拍结束之后才调）→ `props.hitSeg(..., { cleave: true })`。
2. `hitSeg` 给这一刀定**一个平面**（`Blade`）：含刀路这条线、绕它倾 0.45 弧度；刀路一侧的东西，上半截朝刀路这边滑（两侧都有就朝镜头）。
3. 被这一刀打断的每个物件 → `Breakables.sliceProp` → `Blocks.sliceCells`：按格子真切（`voxCut.cutCells`，跨平面的格子逐面裁、补切面，切面用芯色）。下半截留在原地当桩子（`stub`，再挨一下才清掉，不掉东西）；上半截是一块刚体。
4. 上半截：先定住（`hold` 0.1 秒 + 沿刀路每米 1/18 秒，一个接一个）→ 白线一闪（`seamFx`，沿刀路的一根细线）→ 贴着斜面滑（先慢后快，带一点自转）→ 离开桩子后下坠 → 脚着地后倒 → 砸地（尘、轻震、声音）→ 碎成块进碎块池。
5. 第五刀重斩、穿风斩：`heavy` 时细的东西（`THIN`）也是一刀切；立柱一闪时齐根切、顺着刀势倒下留在地上。

调：`breakables.ts` 的 `SLICE`（哪些能切、芯色、落地声）、`hitSeg` 里的 `tilt / wave / hold`；`blocks.ts` `update()` 里滑落 / 下坠 / 倒的几个数。

## 积木件接口（`act/blocks.ts`，`show.blocks`，调试 `__dh.blocks()`）

```ts
blocks.sliceCells({ cells, pos, yaw, n, at, slide?, delay?, core?, fate?: 'shatter' | 'rest', light?, heavy?, sfx?, slideLen?, maxBits?, onLand? })
blocks.addMass({ build | cells, x, z, y?, yaw?, solid?: { hx, hz, maxY? } | null, core?, sfx? }) → Piece   // 一段墙、一个台子、一尊像
blocks.addFloor({ rect, pit?, thick?, top?, side?, y? }) → Piece                                        // 盖在坑上的一块地（格子记成能走）
blocks.sink(piece, { warn?, delay? })            // 地面一格陷下去：预警 → 抖 → 掉下去碎；格子改回坑、敌人寻路重算、站在上面的掉下去
blocks.collapse(piece, { dir?, chunks? })        // 一段墙 / 台子塌掉：横着分几段，依次往一边倒、碎
blocks.topple(piece, { dir, warn?, dmgFoe?, dmgHero?, then?: 'shatter' | 'rest', w? })   // 整件倒下砸人（地上先亮长条预警）
blocks.slice(piece, { n, at, slide?, fate?, delay? })                                    // 按任意平面切成两个刚体
blocks.scar(x, z, 'slam' | 'line', { r?, dir?, len? })                                   // 重招留痕
blocks.removePiece(piece); blocks.reset(); blocks.stats()
```

- 宿主（`BlocksHost`，`show.ts` 里一处）：`root / groundAt / grid / solids / refreshNav / hurt / sunk`。
- 地面陷落：`addFloor` 要盖在**地图里画好的坑**上（`~` 水 / 沟 / 熔池 / 毒沼）；完好时 `FloorGrid` 记成 `FLOOR`，陷下去时 `FloorGrid.setPit()` 改回坑并 `refreshNav()`。
- 上限：碎块池 260 块（按画质档 `effectLimit` 自动减）、留痕 44 处（满了去最早的）、换房间 `reset()` 全清。
- 演示：`__dh.blocksDemo('row' | 'slice' | 'collapse' | 'topple' | 'floor' | 'scar' | 'all')`。

## 还差

- 积木件演示、撞穿、留痕的逐帧图和自查。
- 性能前后对比的正式数字、竹子切断的专用声音（现在借用 `ropeSnap` / `crateBreak`）。
