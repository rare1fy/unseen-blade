# 高光桥段高速提示链（`SetpieceQteChain`）接入指南

> 模块位置：`src/present/act/setpieceQte.ts`（不依赖任何首领、房间或地图；黄巾破庙为首个样板，其余八间首领场可直接复用）。
> 视觉与交互铁律：**只亮原本那颗真操作钮**（不另造按钮、不另造图标、不放大字、不做对时机缩圈）、窗口内按到即 100% 成功、错键只抖钮不判负（0.14s 防抖）、漏按仅扣非致死小血且桥段继续、长按跳过直达结果且不扣血不给奖、所有元素画在 `CineLens` 电影黑边**之上**。

---

## 一、核心职责与共用单一时钟

`SetpieceQteChain` 接管整段高光桥段的**单一时钟缩放**：

1. **到点放慢**：当共享时间轴 `timelineT >= beat.at` 时，返回 `simDt = realDt * 0.15`（默认 `0.15×`），同步拉低音频（桌面走 `audio.slowBand` 窄带滤波，微信无滤波器环境自动降音量）。最长停留 **1.1 秒**真实时间；同一存档首次遇到该桥段（按 `seenKey` 记在 `preferences`）自动放宽到 **1.6 秒**。
2. **与镜头轨迹 / `CineLens` 绝对同步**：调用方把 `simDt` 同时喂给 `shiftT += simDt`、`cineShot.setTime(shiftT)`、云、火、雷、掉落物与人物动作，杜绝镜头/曝光/提示脱节。
3. **命中反馈**：立刻恢复 `1.0×` 速度，附带 **0.06 秒**顿帧（`simDt = 0` + `hitstop(0.06)`）、轻闪白（`GRADE.flash`）与手柄震动（`onVibrate`），主角大动作自当帧起播。
4. **两种拍型**：
   - `'tap'`（点按）：窗口内按下 `beat.btn` 立即生效；按别的动作键仅触发亮钮抖动（0.14 s 防抖）。
   - `'hold_release'`（按住藏锋 → 闪白松手破势）：自 `prepAt` 起即可提前按住蓄力（若上一拍同键仍按着未松，要求先松开再按），按钮由下往上灌金；到 `beat.at` 放慢并整颗闪白，松手立刻触发破势；若提前松手，窗口内重按再松同样算成。
5. **漏按与跳过**：
   - 窗口走完未按：触发 `onMissDamage(6)`（宿主页扣除最多 6 点血且至少留 1 血，绝不致死）并短暂亮出主角血条 1.55 秒后收回，桥段照常推进。
   - 长按跳过（桌面 `Esc` / 手柄 `Start` 或 `Select` / 触屏长按空白处约 0.72 秒）：右上亮起像素方环，满环直达结果（`skipped: true`，不扣血、不给奖励）。

---

## 二、怎么给别的首领场接一条提示链（最小示例）

### 1. 在首领 Setpiece 类中创建并启动 `SetpieceQteChain`

```ts
import { SetpieceQteChain, type SetpieceQteInputSnap, type SetpieceQteMode } from './setpieceQte';

export class OtherBossSetpiece {
  readonly qte: SetpieceQteChain;
  shiftActive = false;
  shiftT = 0;

  constructor(private host: BossHost) {
    this.qte = new SetpieceQteChain(host.uiLayer);
  }

  startShift() {
    this.shiftActive = true;
    this.shiftT = 0;
    this.qte.start(
      [
        {
          id: 'beat_1_dash',
          at: 2.50,
          btn: 'dash',
          kind: 'tap',
          color: 0x74d8ff,
          onEnter: () => { /* 危险停在「马上到」的位置 */ },
          onHit: move => { /* 朝安全方向大位移 + 残影 + 放大版 slashArc.scaledLine */ },
          onMiss: () => { /* 踉跄受击动作 */ },
        },
        {
          id: 'beat_2_iai',
          prepAt: 6.60,
          at: 7.00,
          btn: 'attack',
          kind: 'hold_release',
          color: 0xffe070,
          onPrep: () => { /* 藏锋收刀起势 */ },
          onHoldProgress: (charge, ready) => { /* 蓄力光环与姿态 */ },
          onEnter: () => { /* 大招压顶停帧 */ },
          onHit: () => { /* 横贯画面的一闪（slashArc.scaledLine）+ 首领踉跄 */ },
          onMiss: () => { /* 被震退 */ },
        },
      ],
      {
        seenKey: 'baimen_flood', // 每个首领场用独立 key 记录「首次放宽 1.6s」
        onVibrate: this.host.onVibrate,
        onMissDamage: this.host.onQteMissDamage,
        onComplete: this.host.onQteComplete,
      },
    );
  }

  update(realDt: number, qteInput?: SetpieceQteInputSnap) {
    let simDt = realDt;
    if (this.shiftActive && this.qte.active && qteInput) {
      const step = this.qte.step(realDt, this.shiftT, qteInput);
      if (step.skipped) { this.skipShift(); return; }
      simDt = step.simDt;
    }
    this.shiftT += simDt;
    // 用同一个 simDt 推进 cineShot.setTime(this.shiftT)、环境特效、危险物件与人物表演！
  }
}
```

### 2. 在 `show.ts` 中接通输入快照、HUD 聚光与后置叠层

1. **在 `if (busy)` 清空 `this.inp` 之前**，拍一份 `SetpieceQteInputSnap`（含 `attack/dash/jump/special/ult` 状态、`move` 方向、以及长按跳过标志 `skipHeld`），保证玩家按键**绝不漏成真实出招**，且自动跟随暂歇菜单「键位」里的改键。
2. **驱动真按钮与让路**：`this.hud.setSetpieceQte(setpiece.qteHudState())`。
   - 桌面 / 手柄：底部铁栏保持显示，目标钮放大约两成并换拍色、其余三钮缩小下沉让开；仅留原生键帽 / 手柄图徽，**不显示多余文字**。
   - 触屏：右下圆钮保持显示，目标钮放大约两成、其余三钮向右下缩小让开；**不显示任何键盘 / 手柄键名与文字**。
   - 漏按时 `hpFlashT > 0`，`ActHud` 自动短暂亮出主角血条再收回。
3. **在 `this.hud.update(...)` 之后**调用 `setpiece.renderQteOverlay(this.hud.btnAnchors())`：在 `UiLayer.text` 层画出正中上方一排像素菱（沿用 `qte.ts` 连环接刀样式：白金当前 / 金色命中 / 暗铁漏按）与紧贴目标钮外缘的**定半径八角金线倒计时框**（仅标剩余时间，绝不缩圈），并天然叠在 `CineLens` 电影黑边之上。
4. **结束解锁与奖励**：桥段结束时调 `this.hud.setSetpieceQte(null)` 与 `this.inp.latch(false)` 防止按键粘连；若全中授予破防状态，挂标志等首领转阶段 `roar` / 屏障结束后立即施加 `POISE_BREAK_DUR` 破防，不被重整架势覆盖。

---

## 三、放大版体素刀光与调试接口

- **远景放大刀光**：请调用 `slashArc.scaledLine(...)` / `slashArc.scaledArc(...)`（`src/present/act/slashArc.ts`），复用同一套世界轴对齐 3D 体素立方体缓冲（严禁平滑面片），拉远镜头下依然清晰锐利。
- **调试开关**：`qte.setDebugMode('auto' | 'miss' | null)`（破庙已接 `__dh.templeQte('auto' | 'miss' | null)`），供自动化录屏与验收对比。
- **13h 收尾补充**：第二拍断梁放大为 `16.5 m` 粗木梁配 `4.4 m` 朱漆鎏金钟架并增加地面白横条预警，命中后以 `15.5 m/s` 贴地擦火花从主角脚底掠过；`templeQteChoreo.setEnvTint()` 在穿云期随环境压暗全部碎块，并于 `6.85 s` 后确保隐藏屋面与断梁；漏拍第四拍近雷 `ub_sp_thunder_near_2` 补打 `beat4_miss_thunder` 标签以便急停后平滑收尾。

---

## 四、铁律：每一拍 QTE 必须近景或特写（其余八间首领场必守）

> 经破庙 13i 实测验证，把镜头拉出 100–230 m 拍「航拍大全景」会让主角与首领缩成几像素小点，动作、危险与表演全部看不清，QTE 彻底脱戏。其余八间首领场制作高光 QTE 桥段时必须遵守下列硬规矩：

1. **机位留在人物身边（不拉大远景）**：
   - 每一拍 QTE 期间必须给到**近景或特写**，相机留在场内或紧贴场沿（距主角约 **4–10 m**、机位高度 **1–3 m**、FOV **36°–50°**），让主角从头顶到脚底稳定占到屏幕高度的 **25%–60%**（首领有特写反应时一并入画，零画面裁剪、零杂兵/道具挡镜头）。
   - 用 `CineShotKnot.cut: true` 切镜，配合 `() => Vec3` 动态机位/注视点紧跟主角与首领，绝不为了「一镜到底」牺牲 QTE 可读性；需要交代大环境（如悬崖、洪水、火海、巨兽全貌）时，只插 **0.5–1.0 s** 的短切中景/俯掠或结尾 **≤ 30 m** 的中景定格，绝不抢占 QTE 节拍窗口。
2. **用背景相对运动演位移与速度，不用退远镜头**：
   - 上升、下坠、急流冲刷、飞驰等大位移感，靠主角与机位周边 **3–15 m 近景层**的逆向高速元素（雨丝、火星、余烬、云絮、水花、崩石）、场沿滑落碎块、顺风压向的衣摆飘带以及 0.5 s 场沿向下/向外一瞥来演，相机自身始终贴紧人。
3. **QTE 道具与特效按近景尺度建**：
   - 危险物（屋面、断梁、落雷、水浪、刀光、蓄力光环）全部按 4–8 m 近景比例建模与定粗细；特别是近景雷电（`LightningSystem` `thickness` 控在 `0.08–0.14`）与刀光 HDR 避免糊屏发白，命中高潮可硬切侧面特写把出招手、刀光与首领受击反应拍满一屏。
4. **首领近景全程有戏**：
   - 近景里首领不再是远处站桩剪影，喊话、施法、引招、招式被破的惊愕护脸与破势踉跄必须逐拍驱动骨架与头部动作，让 QTE 真正成为双人近身过招。

---

## 五、铁律补充：近景里的东西要经得起近看（13k 实测沉淀，其余八间首领场必守）

> 镜头拉近到 4–10 m 后，所有远景里能糊弄过去的粗块特效、站位拥挤、假残影与常驻 HUD 都会瞬间穿帮。参照 `ref_lego/` 确立的「**实体归砖块、气和光归光滑**」原则，所有首领场近景 QTE 必须同步遵守以下五条：

1. **站位拉开安全距离，拒绝贴脸拥挤**：
   - 非近身拼刀镜头下，主角与首领水平距离保持 **`>= 5 m`**（常规铺垫/中段推荐 `8–12 m`）；终局对峙拍保持 **`4–7 m`**，既能让双人在近景中清晰同框（主角 `>= 25%`、定格双方 `>= 20%`），又不因长焦压缩变成背靠背贴身。
2. **实体归砖块，气与光归光滑**：
   - 崩塌屋瓦、断梁、碎石等**有形实体**必须做足多色块层次与结构（瓦垄/木椽/铁箍/裂纹），且在空中全程带重力与三轴翻滚、落地碎成小砖块，**严禁**无旋转静态悬空大平板。
   - 闪电、光晕、尘烟、雨丝等**气与光**必须用柔和光效：近景雷电用 `LightningRibbonBatch` + `buildJaggedBoltSegs` 画成极细亮芯 + 柔和电光晕 + 局部 `PointLight` 打光，压低全屏 `GRADE.flash`（`<= 0.06–0.20`）绝不洗白；尘烟用半透明 `fxSmoke`；高速雨丝用极细低透明光带并避开镜头近区（`>= 5 m`）。
3. **人物动作痕迹必须复用正常战斗同一套视觉**：
   - 闪避用 `fxAfterimage` + `dustBlocks`，起跳/落地用 `dustBlocks` + `fxSmoke`，挥刀直接绑定真实剑骨驱动 `slashArc.bladeStep` / `slashArc.dojoArc`，蓄力用 `fxGather` + `fxFlare`，一闪从刀尖前方挥出并配柔光晕；**严禁**为 QTE 另造柱状假残影、虚线大圆点或脱节悬浮块。
4. **上升感不许靠仰镜头，主角任何时候不出画（13l 硬规矩）**：
   - **严禁**为了制造地平线下降而把镜头越仰越高、把主角挤出画面或只剩帽顶。机位俯仰必须保持平视到微仰（`≤ 20°`），任何一帧（含起跳、出刀等动作帧）都须保证主角头至腰以上完整在画内、占画面高度不小于三分之一、位于下三分之二以内且不贴底边。
   - 在云中/无地平线环境里，上升或疾驰感改用相对运动来演：近大虚/远小密双层云絮与雨丝高速自上而下刷镜、衣摆/飘带/发梢被迎面气流压低、台面细碎石屑浮起掠过、穿云厚薄带驱动的光影明暗呼吸，并辅以冷色轮廓光与强局部地面反光把人物从暗背景里抠出来。
5. **非提示时刻底部零技能条，触屏只出当前单钮**：
   - `SetpieceQteHudState.barShow` 仅在提示窗（含极短 `0.14 s` 前导滑入）为真，其余叙事/运镜/定格帧彻底收起技能条与键帽；按下后快速滑出屏底零残留；触屏布局仅显示当前唯一目标钮，零文字、零键帽、其余钮完全隐藏且跳过点击命中检测（确保长按空白跳过畅通）。
6. **近景与特写里的人物动作按电影镜头标准做（13n 铁律，详见 [cine_acting.md](./cine_acting.md)）**：
   - 每一拍与待机演出必须拆成「预备 → 错拍发力（胯→胸→臂→腕/刀尖）→ 过程持续变化 → 落地/急停深压回弹 → 收势」，**任何 0.15 秒以上姿势保持不变都算毛病**；腾空上升与下落必须区分姿势，严禁单姿势乘正弦平移或 40 Hz 假抖。
   - **定格镜头也要有生命感**：胸肩保持自然呼吸起伏、飘带与头发走物理弹簧链（`CineActorController` / `CineClothSim`）按真实速度与加速度晚半拍跟随、停刀初段带衰减微颤后静止；严禁在动作交接处清零骨头硬跳，进出动作统一做 `0.06–0.12 s` 混合。



