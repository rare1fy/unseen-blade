# 演出对打编排底盘指南（`fightChoreo.ts` + `fightPoses.ts`）

> 模块位置：`src/present/act/fightChoreo.ts`（共用对打编排底盘，零改动 `cineActing.ts` 已有行为）、`src/present/act/fightPoses.ts`（离线从 CMU 动捕重定标的关键姿势与节奏常量）、`tools/mocap/mocap_retarget.py`（离线 ASF/AMC 解析与重定标脚本，原始数据不进仓库）。

---

## 一、核心接口总览（`src/present/act/fightChoreo.ts`）

| 能力 | 导出接口 | 作用与约束 |
|---|---|---|
| **手臂两骨世界空间 IK** | `solveArmIKWorld(actor, side, targetWorld, elbowPoleWorld, opts?)` | 给定世界目标点与肘部极向，解析解算 `armL/foreL/handL` 或右臂，自动兼容非 1.0 缩放模型（如石雷 `1.08×`）。 |
| **双手长兵器锁杆** | `lockOffhandToWeapon(actor, shaftAnchor, elbowPoleWorld, opts?)` | 主手定位兵器后，将副手锁定在兵器杆指定锚点（`WEAPON_ANCHORS.shileiHalberdOffhandFwd` 等）并随杆转动。 |
| **兵器接触点精准落位** | `placeWeaponPointAtWorld(actor, anchor, targetWorld, desiredWeaponAxisWorld, opts)` | 将刀刃中段（`z=+0.70m`）或戟杆离戟头 `0.3m` 处（`z=+1.10m`）直接送到目标世界坐标，超出臂展时自动微调杆轴以保证接触点误差 `< 0.02m`（过关线 `≤ 0.10m`）。 |
| **接触帧记录与仅停角色顿帧** | `FightContactRecord`、`evalActorHitstopClock(clockT, contacts)`、`applyContactRecoil(pose, postReleaseSec, recoilRad)` | 接触瞬间冻结双方角色与兵器 `3–4 帧`（`0.10–0.133s`），镜头照常推进；解冻后触发「手腕 → 肘 → 肩」反向弹回波（`5–10°`）。 |
| **躯干胶囊防穿插** | `measureActorTorsoCapsule(actor)`、`measureTorsoCapsuleDist(a, b)`、`enforceTorsoSeparation(a, b, minDist, biasB)` | 按模型 `hips/spine/chest` 体素实测胶囊半径，每帧强制两人躯干间距 `≥ 0.70m`（默认 `0.72m`），拼刀时中间隔着伸出的臂与兵器。 |
| **力从腰出 & 先慢后快** | `STRIKE_WAVE_STAGGER`、`WINDUP_WAVE_STAGGER`、`sampleFightWave(...)`、`evalStrikePhase(t, spec)` | 出招错拍：脚/胯 `0` → 躯干 `+1 帧` → 肩 `+2 帧` → 肘 `+3 帧` → 腕/兵器梢 `+4 帧`；蓄力反序。五段非线性速度曲线（蓄力 `0.3–0.5s` → 爆发 `3–5 帧` → 顿帧 → 随势 → 收势 `0.3–0.4s`）。 |
| **活架势 / 抛物线跃 / 脚掌防滑 / 受击** | `applyBossAliveStance`、`evalParabolicLeap`、`FootPlantLock`、`applyWeightedHitOverlay` | 首领非出招期持续换重心与微动兵器梢；跳劈严格走下蹲 → 空中收腿 → 展腿 → 落地缓冲，落地后 `FootPlantLock` 锁脚防滑（`≤ 2cm`）；受击先甩头、再折腰、再退步。 |
| **逐帧量化验标** | `measureFightGateFrame(t, shiftT, hero, boss)` | 采集躯干胶囊距离、刀戟接触点距离、戟头世界坐标、双手距戟杆距离、双脚世界坐标，直接产出 `gates.json`。 |

---

## 二、CMU 动捕实测节奏表（120 fps 原始 ASF/AMC 实测）

通过 `python tools/mocap/mocap_retarget.py --mocap-dir <目录> --out-json <输出>` 实测以下参考片段（原始数据不进仓库；重定标已处理 CMU T-pose 到我方垂臂 I-pose 绑定差，并按积木人短肢比例做 `+20%` 关节角放大）：

| 片段 | 动作内容 | 实测关键指标 | 对应编排取值依据 |
|---|---|---|---|
| `80_71` | 劈柴（双手过顶下劈） | 蓄力 `0.658s`（`f424→f503`），下劈总长 `0.200s`，主爆发 `0.175s`（`5.2 帧 @ 30fps`），手峰值速 `9.80 m/s` | 跳劈/重劈蓄力 `0.35–0.50s`、下劈爆发压在 `3–5 帧`（`0.10–0.16s`），保证兵器梢峰值/均值速比 `≥ 4` |
| `64_02` | 挥杆（先转胯再转肩） | 蓄力到底 `f302`，`0.550s` 达手速峰值 `5.58 m/s`（峰均比 `5.07×`）；**胯过零比肩早 `0.100s`（`3.0 帧 @ 30fps`）**，胯速峰比手速峰早 `0.058s`（`1.8 帧`） | `STRIKE_WAVE_STAGGER` 定为胯 `0` → 躯干 `0.033s` → 肩 `0.066s` → 肘/腕 `0.105–0.115s` |
| `02_04` | 立定纵跳与落地缓冲 | 下蹲 `0.592s`（降 `0.276m`），滞空 `0.517s`（起跳升高 `0.463m`），落地缓冲 `0.542s`（下沉 `0.220m`） | 腾空前必须有明确下蹲蓄力、滞空期收腿→展腿演化、触地必须下沉缓冲 |
| `143_06` | 助跑起跳 | 踏步下蹲 `0.167s`（降 `0.138m`），滞空 `0.267s`（升高 `0.409m`），落地缓冲 `0.125s` | 助跑接跳的起跳下沉压缩在 `0.14–0.18s` |
| `13_11` | 向前跳 | 蓄力下蹲 `0.650s`（降 `0.209m`），滞空 `0.383s`，落地缓冲 `0.675s`（下沉 `0.233m`） | 前扑落地膝弯下沉 `0.20–0.26m` |
| `90_17` | 滑倒失衡 | 失衡到触地前倾倒期（触地前 12 帧 `f527` 四肢甩开），最低胯高 `0.332m` | 震退失衡瞬间先仰头折腰、双臂甩开、脚离地 |
| `90_18` | 骤然滑倒 | 失衡到触地 `0.400s`（`f83→f131`），胯高 `1.184m → 0.169m` | 击飞落定约 `0.35–0.42s` |
| `90_16` | 扑跪着地 | 俯扑着地 `0.242s`（`f427→f456`），膝先落地 | 单膝跪地过渡约 `0.20–0.25s`，随后撑戟起身 |

---

## 三、如何为一次攻防写接触记录（示例）

```ts
import * as THREE from 'three';
import {
  WEAPON_ANCHORS,
  evalActorHitstopClock,
  applyContactRecoil,
  enforceTorsoSeparation,
  placeWeaponPointAtWorld,
  type FightContactRecord,
} from './fightChoreo';

// 1. 声明本次攻防的接触记录（时刻、停顿帧数、双方兵器锚点、世界接触点、弹回角）
const CLASH_CONTACT: FightContactRecord = {
  id: 'temple_beat4_clash',
  at: 13.55,
  hitstopSec: 0.115, // 3.5 帧 @ 30fps：只停双方角色与兵器，镜头照走
  kind: 'clash',
  attackerPoint: WEAPON_ANCHORS.shileiHalberdClash, // 戟杆离戟头 0.3m 处
  defenderPoint: WEAPON_ANCHORS.liubaiBladeMid,     // 环首刀刃中段
  contactWorld: [-0.88, 1.46, 0.10],
  recoilRad: 0.13, // ~7.5°，手腕 -> 肘 -> 肩依次弹回
};

// 2. 每帧按接触记录求角色时钟（顿帧期间角色与兵器静止，镜头不受影响）
const cState = evalActorHitstopClock(shiftT, [CLASH_CONTACT]);
// ... 按 cState.actorT 采样双方躯干与下肢姿势，并在解冻后叠加 applyContactRecoil(...)

// 3. 躯干胶囊防穿插（强制 ≥ 0.72m，拼刀时留出臂与兵器的空间）
enforceTorsoSeparation(hero, boss, 1.18, 0.75);

// 4. 用两骨世界 IK 将双方兵器锚点精确送到同一接触世界坐标（误差 < 0.02m），同时副手锁杆
const clashPt = new THREE.Vector3(...CLASH_CONTACT.contactWorld);
placeWeaponPointAtWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, clashPt, heroBladeAxis, {
  elbowPoleWorld: heroRightElbowPole,
  offhandAnchor: WEAPON_ANCHORS.liubaiBladeBrace,
  offhandPoleWorld: heroLeftElbowPole,
});
placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, clashPt, bossHalberdAxis, {
  elbowPoleWorld: bossRightElbowPole,
  offhandAnchor: WEAPON_ANCHORS.shileiHalberdOffhandFwd,
  offhandPoleWorld: bossLeftElbowPole,
});
```

---

## 四、招式库数据格式、关节死限位与试点验收（24c）

### 1. 关节死限位与逐帧校验（`src/present/act/fightChoreo.ts`）

- `clampActorJointLimits(actor)` / `validateActorJointLimits(actor)`：每帧夹住并验证全部人体极限：
  - 肘关节单轴弯曲 `0°～145°`（禁止反折或侧弯）；
  - 腕部与兵器相对手腕偏转 `≤ ±60°`（限位夹在 `58°`）；
  - 上臂绕自身轴线内外旋 `−70°～+90°`（`measureUpperArmTwistDeg`，过顶区无奇异点）；
  - 手在胸口高度以下时禁止落后于躯干平面超过 `10 cm`（过顶蓄力允许在头后）；
  - 胸相对胯扭转 `≤ 45°`；头相对胸扭转 `≤ 60°`。
- `solveLegIKWorldRig(actor, side, targetWorld, kneePoleWorld, footYawWorld?)`：世界空间两骨腿部 IK，支撑脚全程锚定地面零滑步（实测 `0.00 cm`）。

### 2. 招式库与交手数据格式（`src/present/act/fightMoves.ts`）

后续铺开全部招式及拼回打戏沿用 `MoveSpec` 与 `ExchangeSpec`：

- `MoveSpec`：`id`、`actor`（`'boss' | 'hero'`）、`twoHanded`、`duration`、`windupRange / burstRange / followRange`、`stagger`（胯 → 躯干 → 肩/上臂 → 前臂/腕 → 兵器梢错拍，头提前看向目标）、`keys: MoveKey[]`（时刻 `t`、阶段 `phase`、曲线 `ease`、根节点位移 `rootPos` 与朝向 `rootYaw`、左右脚世界落点与 `plantedL/R`、下蹲 `hipDrop`、全身骨骼角 `bones`、兵器角 `weaponRot`、双手握点 `offhandShaftZ`、是否允许故意失衡 `intentionalImbalance`）、`events`（`windup / step / release / contact / hitstop / spark / dust / recover`）。
- 播放器 `evaluateMoveFrame(actor, spec, elapsedSec, { origin, originYaw, speedScale })` 支持整体调速 `0.8×～1.3×` 及任意站位/朝向复用；`evaluateExchangeFrame(boss, hero, spec, ...)` 仅在接触窗内施加有界接触 IK（手修正 `≤ 10 cm`、兵器轴修正 `≤ 15°`）并驱动 `2～3 帧` 顿帧与接触点火星。
- 练功房（`src/present/act/moveLab.ts`，严格挂在 `__DEBUG_UI__` 后，发行包经 `vite.config.ts` `stripReleaseDead` 剔除）：调参面板「招式库」按钮或 `__dh.moveLab(招式名?)` 进入；支持原速 / 四分之一速 / 逐帧 / 循环与斜前方 / 正侧面 / 正上方三机位。

### 3. 24c 试点六招 + 交手 E1 门禁实测（30 fps，全 7 项 `allPass = true`）

| 条目 | 关节超限帧 | 双手握点最大误差 | 支撑脚滑动 | 错拍峰值帧（胯/胸/臂/梢） | 梢速峰均比（爆发/蓄力） | 躯干相邻转角（常/爆） | 重心最大偏移 |
|---|---:|---:|---:|---|---:|---:|---:|
| B1 上步双手过头劈 | 0 | 0.8 cm | 0.00 cm | 16 / 17 / 19 / 21 | 7.28×（3f / 11f） | 4.3° / 13.1° | 4.9 cm |
| B2 齐颈横扫 | 0 | 1.6 cm | 0.00 cm | 15 / 17 / 19 / 21 | 6.71×（3f / 11f） | 6.9° / 17.9° | 5.2 cm |
| B3 弓步直刺 | 0 | 1.1 cm | 0.00 cm | 12 / 13 / 15 / 17 | 4.85×（3f / 8f） | 13.9° / 21.4° | 3.4 cm |
| H1 进步斜劈 | 0 | —（单手） | 0.00 cm | 11 / 13 / 14 / 15 | 5.15×（3f / 7f） | 6.0° / 26.2° | 3.9 cm |
| H2 上架接挑开 | 0 | —（单手托背） | 0.00 cm | 12 / 14 / 15 / 16 | 5.52×（3f / 8f） | 7.5° / 22.9° | 2.7 cm |
| H3 侧闪反撩 | 0 | —（单手） | 0.00 cm | 12 / 14 / 15 / 17 | 4.07×（3f / 9f） | 7.4° / 27.6° | 7.4 cm |
| E1 交手（B3 vs H2） | 双方 0 | 石雷 1.8 cm | 双方 0.00 cm | 接触距 1.0 cm · 顿帧 2f | 石雷 IK 7.7 cm / 5.4° | 刘白 IK 7.7 cm / 10.1° | — |

### 4. 24c2 招式库返工与 10 项门禁实测（30 fps，全 7 项 `allPass = true`）

针对 24c 首版评审指出的兵器朝向、曲线过猛、手腕死角、低蹲塌胯与交手贴身问题，返工升级如下：

- **兵器定向由手腕刚性驱动**：移除伪 `weaponRot`，在 `MoveKey` 引入世界目标朝向 `weaponAim: { elevDeg, yawDeg, upHint? }`，`aimWeaponViaWrist()` 仅旋转 `handR`（`weapon.quaternion = identity()`）并在 `±58°` 腕限内求解，配合门禁 8 核查 `aimError ≤ 15°`；`B3` 爆发段引入笛卡尔直线 `rightHandTarget` IK 保证直刺轴线笔直不漂移。
- **爆发段多帧显式插值 + 真实缩放尺度**：取消三次 `smoothstep` 瞬移，改为 3～4 帧显式线性过渡，限制单帧梢移（长戟 `≤ 0.80 m`、长刀 `≤ 1.10 m`）与全三维胸骨四元数帧间变化（常态 `≤ 15°`、爆发 `≤ 25°`）；修正 `getTrueActorScale()` 读取石雷 `1.08×` 缩放，左手掌 3 轮迭代贴杆（`≤ 2.4 cm`）。
- **起势挺拔与轨迹塑形**：起势压低 `hipDrop ≤ 6 cm`、B1/B3 全程胯降 `≤ 10 cm`、H1/H3 刀尖全程离地 `≥ 0.21 m`；`moveLab.ts` 暴露 `__labActors` 兼容外部逐帧日志核查，并升级至完整 10 项门禁 + E1 交手门禁。

| 条目 | 门禁1 超限 | 门禁2 握持 | 门禁3 滑步 | 门禁4 错拍(胯/胸/臂/梢) | 门禁5 单帧梢移 / 峰均比 | 门禁6 胸3D(常/爆) | 门禁7 重心 | 门禁8 瞄准误差 | 门禁9/10 关键轨迹与身位实测 |
|---|---:|---:|---:|---|---|---:|---:|---:|---|
| B1 过头劈 | 0 | 主 0 / 副 0.3 cm | 0.00 cm | 26 / 27 / 32 / 34 | 0.72 m / 4.13× (4f/22f) | 2.3° / 8.1° | 2.5 cm | 6.5° | 顶点矢状仰角 `122.0°` · 出面偏移 `0.176 m` · 胯降 `8.0 cm` · 头降 `16.3 cm` |
| B2 齐颈横扫 | 0 | 主 0 / 副 0.3 cm | 0.00 cm | 29 / 33 / 34 / 36 | 0.75 m / 4.15× (4f/25f) | 12.9° / 18.8° | 3.1 cm | 7.8° | 扫段梢高 `1.07～1.25 m`（差 `0.17 m`）· 相对胸转 `66.7°` · 击打肘 `28.7°` |
| B3 弓步直刺 | 0 | 主 0 / 副 2.4 cm | 0.00 cm | 15 / 17 / 18 / 19 | 0.32 m / 5.80× (4f/11f) | 11.2° / 24.1° | 9.6 cm | 1.7° | 戟梢前移 `1.22 m` · 横/纵漂 `0.128 / 0.116 m` · 偏角差 `0.0°` · 回枪比 `0.786` · 胯降 `9.8 cm` |
| H1 进步斜劈 | 0 | 主 0（单手） | 0.00 cm | 13 / 14 / 15 / 17 | 0.68 m / 4.07× (3f/10f) | 6.5° / 22.3° | 2.9 cm | 0.0° | 刀尖最低离地 `0.21 m` · 左拳反拉收腰 · 起势胯降 `6.0 cm` |
| H2 上架挑开 | 0 | 主 0 / 托背 2.7 cm | 0.00 cm | 16 / 18 / 19 / 20 | 0.82 m / 5.33× (4f/7f) | 4.5° / 21.4° | 2.6 cm | 10.7° | 稳持 `6 f` · 刀身高于斗笠顶 `0.102～0.147 m` · 刃朝上 · 屈膝吃劲下沉 `11.0 cm` |
| H3 侧闪反撩 | 0 | 主 0（单手） | 0.00 cm | 15 / 16 / 17 / 18 | 1.02 m / 5.48× (3f/12f) | 5.9° / 20.1° | 7.0 cm | 0.0° | 垂直侧跨 `0.657 m` · 反撩最大仰角 `69.5°`（不翻过头）· 刀尖最低离地 `0.23 m` |
| E1 交手 | 双方 0 | 石雷 1.7 cm | 双方 0.00 cm | 接触距 1.9 cm · 顿帧 3f | 起势距胸 `1.31 m` · 单次接触(1) | 分离最小 `0.22 m` | 外偏 `1.12 m` | — | 石雷 IK `9.2 cm / 3.8°` · 刘白 IK `9.2 cm / 11.5°` |
