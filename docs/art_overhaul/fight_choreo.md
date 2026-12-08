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
