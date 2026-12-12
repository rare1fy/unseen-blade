// 北出官道（第二入口）8 种全新敌兵 + 4 位全新首领「零雷同」专属战斗机制与 AI：
//   一、8 种新敌兵：
//     - nr_jailer（捉夫押差：铁叉长刺）、nr_lasso（官驿套索手：红索预警拽人，格挡反制）
//     - nr_potter（毒鼎试药夫：死后爆 2.35m 持续毒雾区）、nr_blowdart（毒雾吹箭手：三连/五连可弹反毒箭）
//     - nr_baipi（百辟刀卫：亮钢月牙刀气波）、nr_halberd（虎贲重戟手：霸体二连重戟）
//     - nr_chess_w（玄台白棋卫：高速残影疾刺）、nr_chess_b（玄台黑棋卫：重压震地低波）
//   二、4 位首领各自绑定引擎一套完全不同的核心系统（杜绝换皮雷同）：
//     1. nr1_boss（厉锋 · 锁链反制 & 火油滚木阵）：
//        - 铁钩锁链拽人（w.pull）→ 精准格挡（w.heroParry）反震厉锋、削 32 架势并开 1.2s 破绽！
//        - 贯穿场地的滚木火油带（GroundBlow foes:true + w.ignite 真实地面火焰，可烧自己小兵，逼迫上高台！）
//        - 可跳低扫铁戟 + 扩散冲击波（Shockwave）
//        - 60% 血量 Hades-2 无敌阶段「无敌 · 破捉夫铁阵」：召押差与套索手结阵，自身场外放长索压制
//     2. nr2_boss（殷毒 · 可斩回毒丹球 & 毒雾盲听潜行 & 毒鼎连线 & 高台避毒潮）：
//        - 发光翡翠毒丹球（VenomOrb extends Arrow）：慢追踪可一刀斩回！斩回命中殷毒或毒鼎直接爆高伤破韧！
//        - 碧毒迷雾隐身潜行（hiddenFoe + 地面声波扩散圈）：听声提前劈出直接破隐 1.5× 易伤！
//        - 65% 血量「无敌 · 击碎毒炉断毒源」：召 2 尊 3D 毒药鼎连绿线供能，可斩球炸鼎或突进碎鼎
//        - 30% 起毒潮接回弹毒丹：高台或跳跃避潮，近身破势打断追招
//     3. nr3_boss（铁镇 · 正面绝对虎盾 & 冲锋撞墙自晕 & 百辟十字对斩）：
//        - 正面 ±65° 虎头重盾完全弹开轻攻击与飞镖（FoeAI.guard）→ 奖励绕背（1.35×）、重击破盾或诱撞墙！
//        - 虎贲铁骑冲锋（tigerCharge）：诱导他一头撞上墙体/石柱直接自我震晕 2.4s + 1.5× 易伤！
//        - 寒山百辟刀气十字斩 + 可弹反飞刃 + 虎盾震地波
//        - 62% 方阵掩护冲锋，30% 增加反向追斩，诱撞墙可取消追斩
//     4. nr4_boss（谢渊 · 黑白围棋大棋盘双色规则 & 执扇推人弹棋 & 灭灯暗棋三阶段）：
//        - 严格对齐脚下黑白大理石棋盘的「纵横天元棋线剑阵」（只留棋格中心气眼！）
//        - 「白子落局（阳·天雷柱→闪避气眼）」与「黑子落局（阴·贴地低波+冲击波→起跳凌空）」双色连环手！
//        - 执扇回风推离（w.pull）+ 3 枚可弹反玄金飞棋（GoPieceBolt，弹回命中直接破韧打断！）
//        - 66% 黑白棋卫掩护并灭灯听声，33% 进入劫争。先封纵线，再回击起手时的旧落点
import { signal, type Signal } from './bossSignal';
import * as THREE from 'three';
import { V3, R, scene } from '../../engine/world';
import { PLAY } from '../../scenes/props';
import { shake, clock } from '../../engine/clock';
import { cue } from '../../../audio/cues';
import { fxSparks, fxSmoke, fxRing, fxGlow, fxEmbers, fxFlare, fxChips, trailSeg } from '../../fx/fx';
import { fxAfterimage, fxShock, fxBolt } from '../../fx/skillFx';
import { Action } from '../../actors/rig';
import { toon } from '../../look/toon';
import { slashArc } from '../slashArc';
import { Tele, inside } from '../tele';
import { TUNE } from '../tune';
import {
  addFoes, FOE_AI, fx_, spawnFoe, startAttack, canStrike, steerFoe, aimWindup,
  setFoeState, dropTeles, interruptFoe, Arrow, Shockwave, LOW_CLEAR, bossBarrierFx, shatterBossBarrier, liveBossAdds,
  type Foe, type FoeWorld,
} from '../enemy';
import { GroundBlow } from './r45_ai';
import { leadStep, observeStride } from './stride';
import { fade } from './fade';
import './north_models';
import './north_poses';

// 仅独立弹体与地形伤害手动缩放。startAttack 已按章节和精英倍率统一结算。
const dmgOf = (n: number) => Math.round(n * TUNE.enemyDmg);
const flat = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
const side = (dir: THREE.Vector3, s: number) => V3(dir.z, 0, -dir.x).multiplyScalar(s);
const angVec = (y: number) => V3(Math.sin(y), 0, Math.cos(y));
const angleDiff = (a: number, b: number) => {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
};

// ------------------------------------------------------------------ 1. 持续毒雾区（PoisonPatch）
const poisonGeo = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
export class PoisonPatch extends Arrow {
  private t = 0; private tick: number; private disc: THREE.Mesh;
  constructor(at: THREE.Vector3, private r: number, private dur: number, dmg: number, firstHit = .25) {
    super(V3(at.x, 0.05, at.z), 0, dmg, 0, true);
    this.tick = firstHit;
    this.friendly = true; this.life = 99;
    this.disc = new THREE.Mesh(
      poisonGeo,
      new THREE.MeshBasicMaterial({ color: 0x36dc6e, transparent: true, opacity: 0.36, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    this.disc.scale.setScalar(r);
    this.disc.position.set(at.x, 0.06, at.z);
    this.disc.renderOrder = 3;
    scene.add(this.disc);
  }
  update(dt: number, w: FoeWorld) {
    if (this.dead) return;
    this.t += dt; this.tick -= dt;
    const k = this.t / this.dur;
    const m = this.disc.material as THREE.MeshBasicMaterial;
    m.opacity = 0.36 * Math.min(1, (1 - k) * 4) * (0.82 + 0.18 * Math.sin(this.t * 9));
    if (Math.random() < dt * 16) {
      fxSmoke(V3(this.p.x + R(-this.r, this.r) * 0.65, 0.2, this.p.z + R(-this.r, this.r) * 0.65), 0x38d86c, 1, { r: 0.25, spd: 0.4, up: 1.0, s: 0.42, life: 0.85, alpha: 0.65 });
    }
    const heroElev = (w.heroBaseY ?? 0) + w.heroY;
    if (this.tick <= 0 && w.heroAlive && heroElev < 0.68 && flat(this.p, w.heroPos) < this.r + w.heroR * 0.45) {
      this.tick = 0.65;
      w.hurtHero(this.dmg, this.p.clone(), undefined, 'poison');
    }
    if (k >= 1) this.kill();
  }
  kill() { this.disc.parent?.remove(this.disc); (this.disc.material as THREE.Material).dispose(); super.kill(); }
}

// ------------------------------------------------------------------ 2. 殷毒专属：可一刀斩回的翡翠毒丹球（VenomOrb）
const shellGeo = new THREE.BoxGeometry(0.42, 0.16, 0.42);
const shellMat = new THREE.MeshBasicMaterial({ color: 0x1a7838 });
const rimGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.04, 10);
const orbGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
const orbVenomMat = new THREE.MeshBasicMaterial({ color: 0x4ef686 });
const orbGoldMat = new THREE.MeshBasicMaterial({ color: 0xffe87a });
export class VenomOrb extends Arrow {
  private tele: Tele | null = null;
  private core: THREE.Mesh;
  private spin = 0;
  constructor(p: THREE.Vector3, yaw: number, dmg: number, range = 11) {
    super(p, yaw, dmg, 6.2, true);
    this.life = Math.max(1.0, Math.min(2.6, range / 6.2));
    this.core = new THREE.Mesh(orbGeo, orbVenomMat);
    const shell = new THREE.Mesh(shellGeo, shellMat);
    this.body.add(this.core, shell);
  }
  update(dt: number, w: FoeWorld) {
    if (this.dead) return;
    const p0 = this.p.clone();
    if (!this.friendly && w.heroAlive) {
      const want = Math.atan2(w.heroPos.x - this.p.x, w.heroPos.z - this.p.z);
      const cur = Math.atan2(this.v.x, this.v.z);
      const d = angleDiff(want, cur);
      const y = cur + Math.max(-1.05 * dt, Math.min(1.05 * dt, d));
      this.v.set(Math.sin(y), 0, Math.cos(y)).multiplyScalar(6.2);
    }
    this.p.addScaledVector(this.v, dt);
    this.g.position.copy(this.p);
    this.life -= dt;
    this.spin += dt * (this.friendly ? 20 : 7);
    this.body.rotation.set(this.spin * 0.7, this.spin, 0);
    trailSeg(p0, this.p.clone(), this.friendly ? 0xffe87a : 0x3ce876, 0.28, { life: 0.32, bright: 2.5, spark: 0.4 });
    if (!this.friendly) {
      if (this.life < 0.7) {
        if (!this.tele) this.tele = new Tele({ k: 'circle', r: 1.8, ahead: 0 });
        const end = this.p.clone().addScaledVector(this.v, Math.max(0, this.life));
        this.tele.set(end.x, end.z, 0, 1 - Math.max(0, this.life) / 0.7);
      }
      if (w.heroAlive && w.heroY < 1.65 && flat(this.p, w.heroPos) < w.heroR + 0.38) {
        this.burst(w); return;
      }
    } else {
      for (const f of w.foes) {
        if (f.st !== 'dead' && flat(this.p, f.pos) < f.d.r + 0.48) {
          this.burst(w); return;
        }
      }
    }
    const q = this.p.clone(); (w.clampAir ?? w.clamp)(q, 0);
    if (q.distanceTo(this.p) > 0.3 || this.life <= 0) this.burst(w);
  }
  private burst(w: FoeWorld) {
    const c = V3(this.p.x, 0.08, this.p.z);
    if (this.friendly) {
      // 斩回毒丹球爆破：对殷毒/毒鼎造成巨额反噬爆炸与高削韧！
      fxShock(c, 0xffe87a, 2.8, { life: 0.45 });
      fxSparks(this.p, 0x76ff9e, 28, 7.5);
      fxFlare(this.p, 0xffe87a, 2.2, 0.32);
      cue('boom', 0.85); shake(0.28 * TUNE.shake);
      for (const f of w.foes.slice()) {
        if (f.st !== 'dead' && flat(c, f.pos) <= 2.6 + f.d.r) {
          // 斩回毒丹直接震碎毒鼎，或反噬殷毒 3 倍伤害 + 大量破韧！
          const prevDmg = this.dmg;
          this.dmg = f.kind === 'totem_cauldron' ? Math.max(90, f.hp + 10) : Math.round(prevDmg * 2.8);
          w.arrowHit(f, this);
          this.dmg = prevDmg;
          if (f.kind === 'nr2_boss') {
            f.poise = Math.max(0, f.poise - 34);
            w.say?.(f, '呃！竟把老夫的毒丹劈回来了？！');
          }
        }
      }
    } else {
      fxRing(c, 0x4ef686, 2.3, { life: 0.42 } as never);
      fxSmoke(c.clone().setY(0.35), 0x2ec862, 12, { r: 0.8, s: 0.48, life: 0.9 });
      cue('boom', 0.55);
      const d = flat(c, w.heroPos);
      if (w.heroAlive && ((w.heroBaseY ?? 0) + w.heroY) < 1.35 && d <= 1.9 + w.heroR) {
        if (w.heroDodge) w.dodged(c); else w.hurtHero(this.dmg, c, undefined, 'poison');
      }
      w.arrows.push(new PoisonPatch(c, 2.35, 5.4, dmgOf(6)));
    }
    this.kill();
  }
  deflect(dir: THREE.Vector3) {
    super.deflect(dir);
    this.v.setLength(16.5);
    this.life = 1.4;
    this.tele?.dispose(); this.tele = null;
    this.core.material = orbGoldMat;
  }
  kill() { this.tele?.dispose(); this.tele = null; super.kill(); }
}

// ------------------------------------------------------------------ 3. 殷毒专属：高台可免疫的漫谷碧绿毒潮（LowPoisonTide）
class LowPoisonTide extends Arrow {
  private t = 0; private hit = false;
  constructor(at: THREE.Vector3, dmg: number, private r0: number, private r1: number, private dur: number) {
    super(V3(at.x, 0.05, at.z), 0, dmg, 0, true);
    this.friendly = true; this.life = 99;
    fxRing(V3(at.x, 0.09, at.z), 0x4ef686, r1, { r0, life: dur, width: 0.34, fill: 0.08, bright: 2.2 } as never);
  }
  update(dt: number, w: FoeWorld) {
    if (this.dead) return;
    this.t += dt;
    const k = Math.min(1, this.t / this.dur), rr = this.r0 + (this.r1 - this.r0) * k;
    const d = flat(this.p, w.heroPos);
    // 站上 Z 轴高台（heroBaseY >= 0.65）或起跳（heroY >= LOW_CLEAR）均可免疫贴地毒潮！
    const heroElev = (w.heroBaseY ?? 0) + w.heroY;
    if (!this.hit && w.heroAlive && Math.abs(d - rr) < 0.42 + w.heroR) {
      this.hit = true;
      if (heroElev >= LOW_CLEAR || w.heroDodge) w.dodged(this.p.clone());
      else w.hurtHero(this.dmg, this.p.clone(), undefined, 'poison');
    }
    if (k >= 1) this.kill();
  }
}

// ------------------------------------------------------------------ 4. 谢渊专属：可弹反玄金飞棋子（GoPieceBolt）
const stoneGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.1, 10);
const stoneBlackMat = toon(0x1e1c28);
const stoneWhiteMat = toon(0xeef4ff);
const stoneGoldMat = new THREE.MeshBasicMaterial({ color: 0xffdc68 });
class GoPieceBolt extends Arrow {
  private disc: THREE.Mesh;
  constructor(p: THREE.Vector3, yaw: number, dmg: number, white: boolean, speed = 12.8) {
    super(p, yaw, dmg, speed, true);
    this.life = 1.9;
    this.disc = new THREE.Mesh(stoneGeo, white ? stoneWhiteMat : stoneBlackMat);
    const rim = new THREE.Mesh(rimGeo, stoneGoldMat);
    this.body.add(this.disc, rim);
  }
  deflect(dir: THREE.Vector3) {
    super.deflect(dir);
    this.disc.material = stoneGoldMat;
    this.dmg = Math.round(this.dmg * 2.2);
  }
}

// ------------------------------------------------------------------ 5. 通用辅助
// 强制位移与命中使用同一块锁定的预警，绕至背后、登高或闪离均能躲开。
function catchesHero(f: Foe, w: FoeWorld) {
  if (!w.heroAlive || !f.shape || Math.abs(f.pos.y - ((w.heroBaseY ?? w.heroPos.y) + w.heroY)) > 0.92) return false;
  return inside(f.shape, f.telePos.x, f.telePos.z, f.teleYaw, w.heroPos.x, w.heroPos.z, w.heroR)
    && (!w.sees || w.sees(f));
}

function endStrike(f: Foe, dur = 0.18) {
  f.tele?.flash();
  for (const e of f.extra) e.t.flash();
  setFoeState(f, 'strike', dur);
}

// 可受击阶段只在第一招蓄力时发令。沿用该招的预警、命中帧与收招，跨血线不打断硬直或已经亮出的招式。
function phaseOrder(f: Foe, kind: Signal, normal: NonNullable<Parameters<typeof startAttack>[6]>['act']) {
  const x = fx_(f);
  if (f.phase < 2 || x.orderPhase === f.phase) return normal;
  x.orderPhase = f.phase;
  return { ...normal, name: 'bossSignal', data: { kind } };
}

function approach(f: Foe, w: FoeWorld, dt: number, dist: number, dir: THREE.Vector3, yawTo: number, wantMin: number, wantMax: number, spdMul = 1) {
  if (dist > wantMax) steerFoe(f, dir.clone(), f.d.speed * spdMul, dt, yawTo);
  else if (dist < wantMin) steerFoe(f, dir.clone().multiplyScalar(-1), f.d.speed * 0.55, dt, yawTo, true);
  else steerFoe(f, side(dir, f.strafe), f.d.speed * 0.72, dt, yawTo, true);
}

function summonAdd(w: FoeWorld, kind: Foe['kind'], at: THREE.Vector3, smokeCol: number, index: number) {
  // 走正常的外围入场路线。找不到可走入口时允许缺员，不往玩家脚下补刷。
  if (w.spawnReinforce) return w.spawnReinforce(kind, index);
  w.clamp(at, 0.65);
  const m = spawnFoe(kind, at, w.heroPos.clone());
  m.cd = R(0.65, 1.25);
  w.foes.push(m);
  fxSmoke(at.clone().setY(0.35), smokeCol, 9, { r: 0.6, spd: 1.2, up: 0.7, s: 0.42, life: 0.75 });
  return m;
}

// ------------------------------------------------------------------ 注册 8 种全新北道敌兵 + 4 位全新北道首领
export const NORTH_BOSS_ORDER = ['nr1_boss', 'nr2_boss', 'nr3_boss', 'nr4_boss'] as const;

const BARK_NR1 = [
  '抓流民没说要抓拿刀的啊！', '套索甩准点，别套着我脖子！', '这盲女比逃兵难缠十倍！', '厉百夫长在后头看着呢，装个样子先！', '谁把滚木放早了，差点碾着咱！',
  '就问个收尸人的下落，至于砍人吗？', '别挡我退路，驿站后门在哪？', '手冻僵了，锁链甩不出去！', '官驿风大，我先回屋烤烤火——喂别砍！', '她那眼神——哦她蒙着眼，更吓人了！',
];
const BARK_NR2 = [
  '殷主事，这毒雾吹回咱这边了！', '吹箭别含太猛，刚呛着自己了！', '别打碎药鼎，味儿太冲咱先熏晕了！', '她闭着眼咋知道我躲雾里？！', '试药的跑了咱顶数，拼了吧！',
  '谁把解药藏哪儿了，我也头晕！', '这疯子连毒球都能一刀斩回来？！', '早说过抓那缺指头汉子要出事！', '站高台上去，雾漫过来了！', '别挤我！再挤掉毒沟里了！',
];
const BARK_NR3 = [
  '穿这么沉铁甲，转身还没她闪得快！', '铁校尉冲起来连自己人都撞，快闪开！', '百辟刀卫在前头顶着，我喊两声助威！', '她怎么专往盾后头钻？！', '营门外喊杀声咋回事，援兵呢？',
  '这刀法哪路教的，根本不讲武德！', '我这重戟举起来手酸，能歇一拍吗？', '谁说盲女好对付，站出来我保证不打你！', '头盔歪了挡视线，等等再砍！', '军饷拖了三个月，演两下得了！',
];
const BARK_NR4 = [
  '太尉摆这大棋盘，咱站哪格不算违令？', '别踩白线！刚才老李踩错格被雷劈了！', '黑棋卫往左，白棋卫往右——哎谁撞我！', '太尉在台上摇扇子，咱在底下挨刀子！', '连灯都灭了，咱自己也看不见啊！',
  '她蒙着眼本来就黑，灭灯图啥？！', '外关援军咋还不来？夏侯将军拦门了？！', '退一步算弃子，进一步也是弃子！', '这棋局太烧脑，我还是直接跑吧！', '她连飞棋都能弹回去，谁爱挡谁挡！',
];

addFoes({
  // 北一：荒驿官道
  nr_jailer: { model: 'nr_jailer', elite: 'nr_jailer_e', hp: 52, r: 0.48, speed: 2.35, mass: 1.2, poise: 26, gold: 8, name: '捉夫押差', role: 'ext', barks: BARK_NR1 },
  nr_lasso:  { model: 'nr_lasso',  elite: 'nr_lasso_e',  hp: 42, r: 0.44, speed: 2.45, mass: 1.0, poise: 18, gold: 9, name: '官驿套索手', role: 'ext', barks: BARK_NR1 },
  // 北二：毒雾药坞
  nr_potter:   { model: 'nr_potter',   elite: 'nr_potter_e',   hp: 56, r: 0.50, speed: 2.30, mass: 1.3, poise: 28, gold: 10, name: '毒鼎试药夫', role: 'ext', barks: BARK_NR2 },
  nr_blowdart: { model: 'nr_blowdart', elite: 'nr_blowdart_e', hp: 38, r: 0.42, speed: 2.55, mass: 0.9, poise: 16, gold: 10, name: '毒雾吹箭手', role: 'ext', barks: BARK_NR2 },
  // 北三：铁甲军寨
  nr_baipi:   { model: 'nr_baipi',   elite: 'nr_baipi_e',   hp: 66, r: 0.48, speed: 2.50, mass: 1.4, poise: 34, gold: 12, name: '百辟刀卫', role: 'ext', barks: BARK_NR3 },
  nr_halberd: { model: 'nr_halberd', elite: 'nr_halberd_e', hp: 82, r: 0.54, speed: 2.15, mass: 1.9, poise: 46, gold: 13, name: '虎贲重戟手', role: 'ext', barks: BARK_NR3 },
  // 北四：函谷玄台
  nr_chess_w: { model: 'nr_chess_w', elite: 'nr_chess_w_e', hp: 62, r: 0.45, speed: 3.05, mass: 1.1, poise: 30, gold: 14, name: '玄台白棋卫', role: 'ext', barks: BARK_NR4 },
  nr_chess_b: { model: 'nr_chess_b', elite: 'nr_chess_b_e', hp: 88, r: 0.54, speed: 2.10, mass: 2.0, poise: 52, gold: 15, name: '玄台黑棋卫', role: 'ext', barks: BARK_NR4 },
  // 四位全新原创北道首领
  nr1_boss: {
    model: 'nr1_boss', hp: 740, r: 0.68, speed: 2.55, mass: 3.4, poise: 115, gold: 36,
    name: '镇驿百夫长 · 厉锋', role: 'ext', boss: true, tag: '铁索抓捕 · 格挡反制 · 滚木火阵',
    intro: '荒驿捉夫令在此！蒙眼的瞎子也敢冲关？',
  },
  nr2_boss: {
    model: 'nr2_boss', hp: 960, r: 0.60, speed: 2.65, mass: 2.8, poise: 128, gold: 40,
    name: '毒雾药主 · 殷毒', role: 'ext', boss: true, tag: '斩回毒丹 · 毒雾听声 · 登台避潮',
    intro: '凭一把破刀，也敢闯老夫的百草丹坞？',
  },
  nr3_boss: {
    model: 'nr3_boss', hp: 1180, r: 0.68, speed: 2.40, mass: 3.6, poise: 150, gold: 44,
    name: '虎贲校尉 · 铁镇', role: 'ext', boss: true, tag: '虎盾御前 · 诱撞破势 · 百辟十字',
    intro: '寒山坞的百辟刀果然好使！你便是那个漏网的文家丫头？',
  },
  nr4_boss: {
    model: 'nr4_boss', hp: 1600, r: 0.60, speed: 2.75, mass: 3.2, poise: 180, gold: 54,
    name: '监军太尉 · 谢渊', role: 'ext', boss: true, tag: '黑白棋局 · 天元气眼 · 灭灯收官',
    intro: '区区铁匠之女，竟从南门杀到函谷玄台……',
  },
});

// ================================================================== 8 种新敌兵独立 AI
FOE_AI.nr_jailer = {
  think(f, w, dt, dist, dir, yawTo) {
    if (!w.heroAlive) return;
    approach(f, w, dt, dist, dir, yawTo, 1.8, 3.3);
    if (!canStrike(f, w)) return;
    if (dist < 4.4) {
      startAttack(f, w, { k: 'rect', len: 4.5, w: 1.15 }, 0.56, 12, yawTo, { atk: 'forkThrust', act: { name: 'attack', imp: 0.52, tail: 0.34, data: { atk: 'thrust' } } });
    }
  },
  windup: aimWindup,
  strike(f) {
    const fwd = angVec(f.yaw);
    slashArc.line({ a: f.pos.clone(), b: f.pos.clone().addScaledVector(fwd, 4.2), width: 0.55, y: 1.0, palette: 'steel', fade: 0.22 });
    cue('swingStab', 0.65);
    return false;
  },
  recover: () => 0.72,
};

FOE_AI.nr_lasso = {
  think(f, w, dt, dist, dir, yawTo) {
    if (!w.heroAlive) return;
    approach(f, w, dt, dist, dir, yawTo, 4.2, 7.6);
    if (!canStrike(f, w)) return;
    if (dist < 8.4 && dist > 2.2) {
      startAttack(f, w, { k: 'rect', len: 7.4, w: 1.05 }, 0.74, 9, yawTo, { atk: 'snare', act: { name: 'attack', imp: 0.55, tail: 0.4, data: { atk: 'thrust' } } });
    } else if (dist <= 2.2) {
      startAttack(f, w, { k: 'cone', r: 2.5, half: 1.0 }, 0.48, 10, yawTo, { atk: 'slash', act: { name: 'attack', imp: 0.5, tail: 0.3 } });
    }
  },
  windup: aimWindup,
  strike(f, w) {
    if (f.atk === 'snare') {
      const fwd = angVec(f.yaw);
      const b = f.pos.clone().addScaledVector(fwd, 7.2);
      trailSeg(f.pos.clone().setY(1.0), b.clone().setY(0.95), 0xe87040, 0.1, { life: 0.26, bright: 1.8, spark: 0.2 });
      if (!w.heroDodge && !w.heroParry && catchesHero(f, w)) {
        const pullTo = f.pos.clone().addScaledVector(fwd, 1.8);
        w.clamp(pullTo, 0.45);
        w.pull?.(pullTo);
      }
      cue('swishHeavy', 0.6);
    }
    return false;
  },
  recover: () => 0.88,
};

FOE_AI.nr_potter = {
  think(f, w, dt, dist, dir, yawTo) {
    if (!w.heroAlive) return;
    approach(f, w, dt, dist, dir, yawTo, 1.3, 2.5, 1.05);
    if (!canStrike(f, w)) return;
    if (dist < 2.9) {
      startAttack(f, w, { k: 'circle', r: 2.4, ahead: 0.9 }, 0.62, 13, yawTo, { atk: 'smash', low: true, act: { name: 'attack', imp: 0.55, tail: 0.35, data: { atk: 'slam' } } });
    }
  },
  windup: aimWindup,
  strike(f, w) {
    const fwd = angVec(f.yaw);
    const at = f.pos.clone().addScaledVector(fwd, 0.9);
    fxRing(at.clone().setY(0.08), 0x3ae876, 2.2, { life: 0.36 } as never);
    fxSmoke(at.clone().setY(0.35), 0x38d86c, 8, { r: 0.6, s: 0.45, life: 0.8 });
    if (f.elite) w.arrows.push(new PoisonPatch(at, 1.85, 4.2, dmgOf(5)));
    cue('hitHeavy', 0.6);
    return false;
  },
  recover: () => 0.78,
};

/** 死亡后不再进入 AI.tick。由死亡结算调用，先画出毒圈，给近身击杀者撤离时间。 */
export function burstPotter(f: Foe, w: FoeWorld) {
  const x = fx_(f);
  if (f.kind !== 'nr_potter' || x.burstDone) return;
  x.burstDone = 1;
  const at = f.pos.clone();
  fxRing(at.clone().setY(.1), 0x52f282, 2.35, { life: .85 } as never);
  fxSmoke(at.clone().setY(.4), 0x32cc62, 14, { r: .9, spd: 1.5, up: 1.4, s: .52, life: 1.1 });
  w.arrows.push(new PoisonPatch(at, 2.35, 5.2, dmgOf(6), .85));
  cue('boom', .45);
}

FOE_AI.nr_blowdart = {
  think(f, w, dt, dist, dir, yawTo) {
    if (!w.heroAlive) return;
    approach(f, w, dt, dist, dir, yawTo, 5.2, 8.8);
    if (!canStrike(f, w)) return;
    if (dist < 10.5) {
      const lane = { k: 'rect' as const, len: 10.5, w: 0.4 };
      const spread = f.elite ? [-0.32, -0.16, 0.16, 0.32] : [-0.16, 0.16];
      startAttack(f, w, lane, 0.66, 8, yawTo, { atk: 'dartVolley',
        extra: spread.map(dy => ({ s: lane, dy })), act: { name: 'attack', imp: 0.55, tail: 0.36 } });
    }
  },
  windup: aimWindup,
  strike(f, w) {
    for (const dy of [0, ...f.extra.map(e => e.dy)]) {
      const arrow = new Arrow(f.pos.clone().add(V3(0, 1.15, 0)), f.teleYaw + dy, f.dmg, 11.5);
      arrow.element = 'poison';
      if (f.shape?.k === 'rect') arrow.life = f.shape.len / 11.5;
      w.arrows.push(arrow);
    }
    fxSparks(f.pos.clone().setY(1.2), 0x52f082, 6, 3.0);
    cue('dartThrow', 0.65);
    endStrike(f);
    return true;
  },
  recover: () => 1.05,
};

FOE_AI.nr_baipi = {
  think(f, w, dt, dist, dir, yawTo) {
    if (!w.heroAlive) return;
    approach(f, w, dt, dist, dir, yawTo, 2.2, 4.6);
    if (!canStrike(f, w)) return;
    if (dist < 3.1) {
      startAttack(f, w, { k: 'cone', r: 3.2, half: 1.15 }, 0.50, 14, yawTo, { atk: 'slash', act: { name: 'attack', imp: 0.52, tail: 0.32 } });
    } else if (dist < 7.8) {
      startAttack(f, w, { k: 'rect', len: 7.4, w: 1.5 }, 0.68, 15, yawTo, { atk: 'baipiWave', low: true, act: { name: 'attack', imp: 0.56, tail: 0.38, data: { atk: 'sweep' } } });
    }
  },
  windup: aimWindup,
  strike(f) {
    if (f.atk === 'baipiWave') {
      const fwd = angVec(f.yaw);
      slashArc.line({ a: f.pos.clone(), b: f.pos.clone().addScaledVector(fwd, 7.2), width: 1.1, y: 1.05, palette: 'zhaoyun', fade: 0.30 });
      fxSparks(f.pos.clone().addScaledVector(fwd, 2.2).setY(1.0), 0xd8f0ff, 12, 5.2);
      cue('bladeRing', 0.72);
    }
    return false;
  },
  recover: () => 0.76,
};

// 北三、北四的重击会与快刀或白棋穿插。精英也要留出看清先手、闪避后再应对重击的时间。
const HEAVY_TELL = 0.90;

FOE_AI.nr_halberd = {
  think(f, w, dt, dist, dir, yawTo) {
    if (!w.heroAlive) return;
    approach(f, w, dt, dist, dir, yawTo, 1.8, 3.4);
    if (!canStrike(f, w)) return;
    const x = fx_(f); x.combo = 0;
    if (dist < 3.8) {
      x.combo = 1;
      startAttack(f, w, { k: 'cone', r: 3.7, half: 1.25 }, 0.62, 15, yawTo, { atk: 'sweep', minWindup: HEAVY_TELL, act: { name: 'attack', imp: 0.54, tail: 0.32, data: { atk: 'sweep' } } });
    }
  },
  windup: aimWindup,
  follow(f, w, yawTo) {
    const x = fx_(f);
    if (f.atk === 'sweep' && x.combo === 1) {
      x.combo = 0;
      startAttack(f, w, { k: 'rect', len: 4.6, w: 1.5 }, 0.50, 17, yawTo, { atk: 'cleave', minWindup: HEAVY_TELL, act: { name: 'attack', imp: 0.56, tail: 0.36, data: { atk: 'slam' } } });
      return true;
    }
    return false;
  },
  recover: () => 0.85,
};

FOE_AI.nr_chess_w = {
  think(f, w, dt, dist, dir, yawTo) {
    if (!w.heroAlive) return;
    approach(f, w, dt, dist, dir, yawTo, 2.2, 4.8, 1.15);
    if (!canStrike(f, w)) return;
    if (dist < 6.0) {
      fxAfterimage(f.pos.clone(), 2.0, 0xd8e8ff, { life: 0.32, glow: 0.55 });
      startAttack(f, w, { k: 'rect', len: 5.8, w: 1.2 }, 0.44, 14, yawTo, { atk: 'whiteDash', act: { name: 'attack', imp: 0.52, tail: 0.28, data: { atk: 'thrust' } } });
    }
  },
  windup: aimWindup,
  strike(f) {
    const fwd = angVec(f.yaw);
    slashArc.line({ a: f.pos.clone(), b: f.pos.clone().addScaledVector(fwd, 5.5), width: 0.72, y: 1.05, palette: 'zhaoyun', fade: 0.24 });
    cue('swish', 0.75);
    return false;
  },
  recover: () => 0.58,
};

FOE_AI.nr_chess_b = {
  think(f, w, dt, dist, dir, yawTo) {
    if (!w.heroAlive) return;
    approach(f, w, dt, dist, dir, yawTo, 1.6, 3.0);
    if (!canStrike(f, w)) return;
    if (dist < 3.6) {
      startAttack(f, w, { k: 'circle', r: 3.1, ahead: 1.1 }, 0.74, 19, yawTo, { atk: 'blackSlam', minWindup: HEAVY_TELL, low: true, act: { name: 'attack', imp: 0.58, tail: 0.40, data: { atk: 'slam' } } });
    }
  },
  windup: aimWindup,
  strike(f) {
    const fwd = angVec(f.yaw);
    const at = f.pos.clone().addScaledVector(fwd, 1.1);
    fxShock(at, 0xf2c858, 3.0, { life: 0.45 });
    fxSparks(at.clone().setY(0.3), 0xffd878, 12, 5.5);
    shake(0.12);
    cue('hitHeavy', 0.75);
    return false;
  },
  recover: () => 0.92,
};

// ================================================================== BOSS 1 · 镇驿百夫长 · 厉锋
// 机制核心：铁钩锁链拽人（格挡反震破韧） + 滚木火油通道（真实地面火焰+友伤小兵） + 低扫冲击波 + 60% 捉夫铁阵无敌阶段
function lifengFireLane(f: Foe, w: FoeWorld, two: boolean) {
  const toH = w.heroPos.clone().sub(f.pos).setY(0);
  const baseYaw = Math.atan2(toH.x, toH.z);
  const offsets = two ? [-0.26, 0.26] : [0];
  offsets.forEach((dy, idx) => {
    const yaw = baseYaw + dy;
    const fwd = angVec(yaw);
    const from = f.pos.clone().addScaledVector(fwd, 1.0);
    w.arrows.push(new GroundBlow(from, { k: 'rect', len: 11.5, w: 1.55 }, yaw, dmgOf(16), idx * 0.22, 0.92, {
      foes: true, owner: f,
      onLand() {
        cue('fire', 0.85); shake(0.2 * TUNE.shake);
        // 沿滚木通道点燃真实环境火焰（w.ignite），逼迫玩家利用高台/斜坡换位！
        for (let s = 2.0; s <= 10.0; s += 2.6) {
          const p = from.clone().addScaledVector(fwd, s);
          w.ignite?.(p.x, p.z, 1.25, 5.5);
          fxEmbers(p.clone().setY(0.4), 0xff7828, 8, { up: 1.5 });
        }
      },
    }));
  });
}

FOE_AI.nr1_boss = {
  tick(f, w, dt) {
    const x = fx_(f);
    if (x.init == null) { x.init = 1; x.fireCd = 5.5; x.chainCd = 2.2; }
    x.fireCd = Math.max(0, (x.fireCd ?? 0) - dt);
    x.chainCd = Math.max(0, (x.chainCd ?? 0) - dt);
    // 60% 捉夫铁阵：清掉押差或救出两笼人都能提早破阵。
    if (f.mem.barrier > 0) {
      bossBarrierFx(f, dt, 0xe85a32);
      f.vel.multiplyScalar(Math.exp(-dt * 8)); f.a.setRunning(false);
      f.mem.barPulseT = (f.mem.barPulseT ?? 1.4) - dt;
      f.mem.barMaxT = (f.mem.barMaxT ?? 24) - dt;
      f.mem.barrierLabel = '无敌 · 破捉夫铁阵';
      if (f.mem.barPulseT <= 0 && w.heroAlive) {
        f.mem.barPulseT = 2.4;
        lifengFireLane(f, w, false);
        f.a.play(new Action('cast', 0.55, 0.45));
      }
      if (liveBossAdds(f, w) === 0 || f.mem.barMaxT <= 0 || (f.mem.rescuedCages ?? 0) >= 2) {
        shatterBossBarrier(f, w, 0xe85a32, '废物！还得老子亲手拿人！');
        f.phase = 2; f.poise = f.d.poise;
        w.onBossPhase2?.(f);
      }
      return true;
    }
    if (!f.mem.gate1 && f.hp <= f.maxHp * 0.60) {
      f.mem.gate1 = true; dropTeles(f); f.attacking = false; f.lunge = null; f.inv = 99;
      f.mem.barrier = 1; f.mem.barPulseT = 1.4; f.mem.barMaxT = 24; f.mem.barrierLabel = '无敌 · 破捉夫铁阵';
      setFoeState(f, 'roar', 99); f.a.play(signal('encircle', 1.6)); cue('warHorn', 0.85); shake(0.35 * TUNE.shake);
      w.say?.(f, '吹号！捉夫队结阵，围死这瞎子！');
      summonAdd(w, 'nr_jailer', f.pos.clone().add(V3(-3.6, 0, 1.4)), 0x5a524c, 0);
      summonAdd(w, 'nr_lasso',  f.pos.clone().add(V3(3.6, 0, 1.4)), 0x5a524c, 1);
      summonAdd(w, 'nr_jailer', f.pos.clone().add(V3(0, 0, 3.8)), 0x5a524c, 2);
      return true;
    }
    return false;
  },
  think(f, w, dt, dist, dir, yawTo) {
    if (!w.heroAlive || f.mem.barrier > 0) return;
    const x = fx_(f), p2 = f.phase > 1;
    approach(f, w, dt, dist, dir, yawTo, 2.2, 4.2, p2 ? 1.14 : 1.0);
    if (!canStrike(f, w)) return;
    x.combo = 0;
    // 1. 铁钩锁链拽人（核心互动：格挡反扯破韧！）
    if (dist >= 3.4 && dist < 8.8 && x.chainCd <= 0) {
      x.chainCd = p2 ? 4.4 : 5.8;
      x.combo = 1;
      startAttack(f, w, { k: 'rect', len: 8.6, w: 1.35 }, 0.68, 14, yawTo, { atk: 'chainYank', act: { name: 'attack', imp: 0.56, tail: 0.36, data: { atk: 'thrust' } } });
      return;
    }
    // 2. 滚木火油阵（点燃真实火焰地板，可友伤小兵）
    if (dist > 3.2 && dist < 12.5 && x.fireCd <= 0) {
      x.fireCd = p2 ? 6.5 : 8.5;
      startAttack(f, w, { k: 'cone', r: 3.0, half: 0.9 }, 0.62, 12, yawTo, { atk: 'fireOrder', act: { name: 'cast', imp: 0.55, tail: 0.35 } });
      return;
    }
    // 避免在射程之外反复落空。火道封两翼后，留给中央的退路正对下一钩。
    if (dist > 5.2) return;
    // 3. 近身低扫铁戟 + 扩散冲击波（奖励跳跃空斩！）
    if (dist < 3.8) {
      if (Math.random() < 0.55) {
        startAttack(f, w, { k: 'circle', r: 3.6, ahead: 0.2 }, 0.64, 17, yawTo, { atk: 'lowWhirl', low: true, act: { name: 'attack', imp: 0.56, tail: 0.38, data: { atk: 'whirl' } } });
      } else {
        x.combo = 1;
        startAttack(f, w, { k: 'cone', r: 4.1, half: 1.25 }, 0.56, 16, yawTo, { atk: 'sweep', act: { name: 'attack', imp: 0.54, tail: 0.30, data: { atk: 'sweep' } } });
      }
    } else {
      fxAfterimage(f.pos.clone(), 2.0, 0xd8482c, { life: 0.35, glow: 0.5 });
      startAttack(f, w, { k: 'circle', r: 3.3, ahead: 2.0 }, 0.72, 19, yawTo, { atk: 'leapSlam', low: true, act: { name: 'attack', imp: 0.58, tail: 0.40, data: { atk: 'slam' } } });
    }
  },
  windup(f, w, dt, p, yawTo) {
    // 锁链从亮线起就固定方向，其余招式只在预警前段追踪。
    return aimWindup(f, w, dt, p, f.atk === 'chainYank' ? f.teleYaw : yawTo);
  },
  strike(f, w) {
    const fwd = angVec(f.yaw);
    if (f.atk === 'chainYank') {
      fwd.copy(angVec(f.teleYaw));
      const tip = f.pos.clone().addScaledVector(fwd, 8.4);
      trailSeg(f.pos.clone().setY(1.1), tip.clone().setY(1.0), 0xff5a36, 0.14, { life: 0.32, bright: 2.4, spark: 0.4 });
      cue('swishHeavy', 0.85);
      if (catchesHero(f, w)) {
        if (w.heroDodge) { w.dodged(f.pos.clone()); endStrike(f); return true; }
        if (w.heroParry) {
          // 精准格挡反扯锁链！厉锋反被拽晃、猛掉架势进入破绽！
          f.poise = Math.max(0, f.poise - 34);
          fx_(f).combo = 0;
          interruptFoe(f, 1.25);
          fxShock(f.pos.clone().setY(0.15), 0xffe488, 2.6, { life: 0.42 });
          fxSparks(f.a.chest(), 0xfff4c0, 22, 6.5);
          cue('guardBreak', 0.95); shake(0.24 * TUNE.shake);
          w.say?.(f, '竟敢反扯老子锁链？！');
          return true;
        }
        const pullTo = f.pos.clone().addScaledVector(fwd, 1.85);
        w.clamp(pullTo, 0.5);
        w.pull?.(pullTo);
        w.hurtHero(dmgOf(11), f.pos.clone(), f);
        cue('wallSlam', 0.7);
      }
      endStrike(f);
      return true;
    }
    if (f.atk === 'fireOrder') {
      lifengFireLane(f, w, f.phase > 1);
      cue('warHorn', 0.7);
      endStrike(f);
      return true;
    }
    if (f.atk === 'lowWhirl') {
      fxRing(f.pos.clone().setY(0.35), 0xe85a32, 3.6, { life: 0.35, width: 0.24 } as never);
      w.arrows.push(new Shockwave(f.pos.clone(), dmgOf(14), 1.2, 8.8, 1.05));
      cue('swishHeavy', 0.9);
    } else if (f.atk === 'leapSlam') {
      const land = f.pos.clone().addScaledVector(fwd, 2.0);
      fxShock(land, 0xe85a32, 3.3, { life: 0.48 });
      if (f.phase > 1) w.ignite?.(land.x, land.z, 1.5, 4.5);
      shake(0.18 * TUNE.shake); cue('hitHeavy', 0.88);
    }
    return false;
  },
  follow(f, w, yawTo) {
    const x = fx_(f);
    if (f.atk === 'fireOrder' && f.phase >= 2) {
      const d = flat(f.pos, w.heroPos);
      if (d < 3.4 || d > 8.6) return false;
      x.combo = 1;
      x.chainCd = 4.4;
      startAttack(f, w, { k: 'rect', len: 8.6, w: 1.35 }, 1.0, 14, yawTo,
        { atk: 'chainYank', act: { name: 'attack', imp: 0.56, data: { atk: 'thrust' } } });
      return true;
    }
    if ((f.atk === 'chainYank' || f.atk === 'sweep') && x.combo === 1) {
      if (flat(f.pos, w.heroPos) > 5.0) return false;
      x.combo = 0;
      startAttack(f, w, { k: 'circle', r: 3.0, ahead: 1.5 }, 0.52, 19, yawTo, { atk: 'leapSlam', low: true, act: { name: 'attack', imp: 0.56, tail: 0.38, data: { atk: 'slam' } } });
      return true;
    }
    return false;
  },
  recover: f => (f.phase > 1 ? 0.55 : 0.68),
};

// ================================================================== BOSS 2 · 毒雾药主 · 殷毒
// 机制核心：可一刀斩回的翡翠毒丹球（VenomOrb） + 毒雾隐身盲听声波圈（hiddenFoe） + 65% 双毒鼎连线阵 + 30% 登高台免疫的漫谷碧绿毒潮
function spawnYinDuCauldrons(f: Foe, w: FoeWorld) {
  const existing = w.foes.filter(o => o.kind === 'totem_cauldron' && o.st !== 'dead').length;
  const need = Math.max(0, 2 - existing);
  for (let i = 0; i < need; i++) {
    const s = (existing + i) % 2 === 0 ? -1 : 1;
    const p = V3(f.pos.x + s * 4.8, 0, f.pos.z + R(-1.8, 1.8));
    w.clamp(p, 0.85);
    const c = spawnFoe('totem_cauldron', p, w.heroPos.clone());
    c.mem.tick = 1.6 + i * 1.1;
    w.foes.push(c);
    fxRing(p.clone().setY(0.12), 0x4ef686, 1.8, { life: 0.5 } as never);
    fxSmoke(p.clone().setY(0.35), 0x32cc62, 10, { r: 0.65, spd: 1.3, up: 0.8, s: 0.45, life: 0.8 });
  }
  if (need > 0) cue('magic', 0.75);
}

FOE_AI.nr2_boss = {
  tick(f, w, dt) {
    const x = fx_(f);
    if (x.init == null) { x.init = 1; x.orbCd = 2.0; x.mistCd = 7.5; x.exposed = 0; }
    x.orbCd = Math.max(0, (x.orbCd ?? 0) - dt);
    x.mistCd = Math.max(0, (x.mistCd ?? 0) - dt);
    x.exposed = Math.max(0, (x.exposed ?? 0) - dt);

    // 毒雾隐身盲听潜行状态（地面发出声波圈，玩家听声提前一刀劈出直接破隐 + 1.5× 易伤！）
    if (x.hidden) {
      x.mistT = (x.mistT ?? 0) - dt;
      x.stepRingT = (x.stepRingT ?? 0) - dt;
      const toH = w.heroPos.clone().sub(f.pos).setY(0);
      const d = toH.length() || 1;
      const stalkDir = toH.clone().divideScalar(d).addScaledVector(side(toH.clone().divideScalar(d), f.strafe), 0.55).normalize();
      f.pos.addScaledVector(stalkDir, dt * 4.2);
      w.clamp(f.pos, f.d.r);
      f.a.place(f.pos, Math.atan2(toH.x, toH.z));
      if (x.stepRingT <= 0) {
        x.stepRingT = 0.42;
        fxRing(f.pos.clone().setY(0.08), 0x52f88c, 1.45, { life: 0.48, width: 0.14 } as never);
        fxSmoke(f.pos.clone().setY(0.35), 0x2ec862, 4, { r: 0.4, spd: 0.7, up: 0.6, s: 0.38, life: 0.55 });
        cue('whoosh', 0.35);
      }
      if (x.mistT <= 0 || d < 2.3) {
        x.hidden = 0; fade(f, 1);
        fxSmoke(f.pos.clone().setY(0.8), 0x4ef686, 12, { r: 0.65, spd: 1.5, up: 1.0, s: 0.48, life: 0.65 });
        const ny = Math.atan2(w.heroPos.x - f.pos.x, w.heroPos.z - f.pos.z);
        startAttack(f, w, { k: 'cone', r: 3.5, half: 1.2 }, 0.46, 18, ny, { atk: 'mistAmbush', act: { name: 'attack', imp: 0.54, tail: 0.34, data: { atk: 'sweep' } } });
      }
      return true;
    }

    // 双鼎才是屏障的来源。打碎两鼎即可继续进攻，试药夫可以留着。
    if (f.mem.barrier > 0) {
      bossBarrierFx(f, dt, 0x4ef686);
      f.vel.multiplyScalar(Math.exp(-dt * 8)); f.a.setRunning(false);
      f.mem.barPulseT = (f.mem.barPulseT ?? 1.0) - dt;
      f.mem.barMaxT = (f.mem.barMaxT ?? 24) - dt;
      // 绘制毒鼎与殷毒之间的碧绿供能毒脉连线
      const cauls = w.foes.filter(o => o.kind === 'totem_cauldron' && o.st !== 'dead');
      x.linkT = (x.linkT ?? 0) - dt;
      if (cauls.length && x.linkT <= 0) {
        x.linkT = 0.28;
        for (const c of cauls) trailSeg(c.a.chest(), f.a.chest(), 0x4ef686, 0.06, { life: 0.25, bright: 2.2, spark: 0.1 });
      }
      if (!cauls.length || f.mem.barMaxT <= 0) {
        shatterBossBarrier(f, w, 0x4ef686, '毒炉竟毁？！看来得下死手了！');
        f.phase = 2; f.poise = f.d.poise;
        w.onBossPhase2?.(f);
      } else if (f.mem.barPulseT <= 0 && w.heroAlive) {
        f.mem.barPulseT = 2.2;
        const yaw = Math.atan2(w.heroPos.x - f.pos.x, w.heroPos.z - f.pos.z);
        w.arrows.push(new VenomOrb(f.pos.clone().setY(1.15), yaw, dmgOf(14), 12));
        cue('magic', 0.65);
      }
      return true;
    }

    if (!f.mem.gate1 && f.hp <= f.maxHp * 0.65) {
      f.mem.gate1 = true; dropTeles(f); f.attacking = false; f.inv = 99;
      f.mem.barrier = 1; f.mem.barPulseT = 1.1; f.mem.barMaxT = 24; f.mem.barrierLabel = '无敌 · 击碎毒炉断毒源';
      setFoeState(f, 'roar', 99); f.a.play(signal('raiseVessel', 1.2)); cue('roar', 0.85);
      w.say?.(f, '百草丹炉起！尝尝替那傻小子配的新毒！');
      spawnYinDuCauldrons(f, w);
      summonAdd(w, 'nr_potter', f.pos.clone().add(V3(0, 0, 3.2)), 0x2ec862, 0);
      return true;
    }
    if (!f.mem.gate2 && f.hp <= f.maxHp * 0.30) {
      f.mem.gate2 = true;
      f.phase = 3;
      x.tideCd = 0;
      cue('roar', 0.92); shake(0.38 * TUNE.shake);
      w.say?.(f, '翻倒丹炉！漫谷毒潮，看你往哪躲！');
    }
    if (f.phase >= 3) x.tideCd = Math.max(0, (x.tideCd ?? 0) - dt);
    return false;
  },
  taken(f) { return (fx_(f).exposed ?? 0) > 0 ? 1.5 : 1; },
  interrupted(f) {
    const x = fx_(f);
    if (x.hidden) {
      x.hidden = 0; x.exposed = 3.2; fade(f, 1);
      fxShock(f.pos.clone().setY(0.2), 0xffe87a, 2.4, { life: 0.4 });
    }
  },
  think(f, w, dt, dist, dir, yawTo) {
    if (!w.heroAlive || f.mem.barrier > 0) return;
    const x = fx_(f), p2 = f.phase > 1;
    approach(f, w, dt, dist, dir, yawTo, 3.8, 7.0, p2 ? 1.12 : 1.0);
    if (!canStrike(f, w)) return;
    // 毒潮与毒丹错拍。第一段可跳上高台，第二段可斩回，破势会中断后续动作。
    if (f.phase >= 3 && x.tideCd <= 0 && dist < 14) {
      x.tideCd = 6.2;
      x.orbCd = 3.5;
      startAttack(f, w, { k: 'circle', r: 2.0, ahead: 0 }, 1.08, 16, yawTo,
        { atk: 'venomTide', low: true, act: phaseOrder(f, 'spillVenom', { name: 'cast', imp: 0.58 }) });
      cue('magic', 0.75);
      return;
    }
    // 1. 碧毒迷雾隐身潜行（盲听声波圈玩法！）
    if (x.mistCd <= 0 && dist < 8.5) {
      x.mistCd = p2 ? 8.5 : 11.0;
      x.hidden = 1; x.mistT = 2.4; x.stepRingT = 0.15;
      fade(f, 0.08);
      fxSmoke(f.pos.clone().setY(0.8), 0x3ce876, 16, { r: 0.75, spd: 1.6, up: 1.2, s: 0.52, life: 0.85 });
      cue('whoosh', 0.8);
      w.say?.(f, '隐入毒雾，看你听不听得见老夫脚步！');
      return;
    }
    // 2. 翡翠毒丹球（可一刀斩回反噬殷毒！）
    if (x.orbCd <= 0 && dist > 2.6) {
      x.orbCd = p2 ? 4.2 : 5.4;
      startAttack(f, w, { k: 'line', len: 9.5 }, 0.64, 14, yawTo, { atk: 'venomOrb', act: { name: 'cast', imp: 0.55, tail: 0.34 } });
      return;
    }
    if (dist < 3.2) {
      startAttack(f, w, { k: 'circle', r: 3.2, ahead: 0.2 }, 0.58, 16, yawTo, { atk: 'venomBurst', low: true, act: { name: 'attack', imp: 0.55, tail: 0.36, data: { atk: 'slam' } } });
    } else {
      startAttack(f, w, { k: 'rect', len: 9.0, w: 1.4 }, 0.60, 10, yawTo, { atk: 'needleFan', act: { name: 'attack', imp: 0.54, tail: 0.34 } });
    }
  },
  windup: aimWindup,
  strike(f, w) {
    if (f.atk === 'venomTide') {
      w.arrows.push(new LowPoisonTide(f.pos.clone(), f.dmg, 0.35, 14.5, 1.65));
      cue('boom', 0.62); shake(0.18 * TUNE.shake);
      endStrike(f);
      return true;
    }
    if (f.atk === 'venomOrb') {
      const n = f.phase > 1 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const sp = n === 2 ? (i === 0 ? -0.22 : 0.22) : 0;
        w.arrows.push(new VenomOrb(f.pos.clone().setY(1.15), f.yaw + sp, dmgOf(14), 12));
      }
      fxSparks(f.pos.clone().setY(1.2), 0x52f88c, 12, 4.0); cue('magic', 0.78);
      endStrike(f);
      return true;
    }
    if (f.atk === 'needleFan') {
      const n = f.phase > 1 ? 7 : 5;
      for (let i = 0; i < n; i++) {
        const sp = (i - (n - 1) * 0.5) * 0.14;
        const needle = new Arrow(f.pos.clone().setY(1.15), f.yaw + sp, dmgOf(10), 12.2);
        needle.element = 'poison';
        w.arrows.push(needle);
      }
      fxSparks(f.pos.clone().setY(1.2), 0x52f282, 10, 4.2); cue('needleZing', 0.8);
      endStrike(f);
      return true;
    }
    if (f.atk === 'venomBurst') {
      fxRing(f.pos.clone().setY(0.1), 0x4ef484, 3.2, { life: 0.4 } as never);
      w.arrows.push(new PoisonPatch(f.pos.clone(), 2.4, 5.0, dmgOf(6)));
      cue('boom', 0.5);
    }
    return false;
  },
  follow(f, w, yawTo) {
    if (f.atk !== 'venomTide' || flat(f.pos, w.heroPos) > 11) return false;
    startAttack(f, w, { k: 'line', len: 11 }, 0.95, 14, yawTo,
      { atk: 'venomOrb', act: { name: 'cast', imp: 0.55 } });
    return true;
  },
  recover: f => (f.phase > 1 ? 0.58 : 0.70),
};

// ================================================================== BOSS 3 · 虎贲校尉 · 铁镇
// 机制核心：正面虎头铁盾绝对防御（FoeAI.guard） + 诱冲锋撞墙自我眩晕（wallSlam） + 寒山百辟十字刀气 + 62%/30% 双阶段转场
FOE_AI.nr3_boss = {
  tick(f, w, dt) {
    const x = fx_(f);
    if (f.phase > 1) observeStride(f, w);
    x.riftCd = Math.max(0, (x.riftCd ?? 1.2) - dt);
    if (x.init == null) { x.init = 1; x.chargeCd = 4.2; x.exposed = 0; x.guardWarnCd = 0; }
    x.chargeCd = Math.max(0, (x.chargeCd ?? 0) - dt);
    x.exposed = Math.max(0, (x.exposed ?? 0) - dt);
    x.guardWarnCd = Math.max(0, (x.guardWarnCd ?? 0) - dt);

    // 虎贲铁骑冲锋撞墙判定（r45_hook.ts 在 pushed 时置 f.mem.wallSlam = 1）
    if (f.mem.wallSlam) {
      f.mem.wallSlam = 0;
      dropTeles(f); f.attacking = false; f.lunge = null; f.vel.set(0, 0, 0);
      f.poise = Math.max(0, f.poise - 58);
      x.exposed = 2.8;
      setFoeState(f, 'stagger', 2.4);
      f.a.play(new Action('tigerReel', f.dur, .1));
      fxShock(f.pos.clone().setY(0.2), 0xffdc68, 3.4, { life: 0.55 });
      fxChips(f.a.chest(), [0xf2c248, 0x5a6070, 0xffffff], 14, { speed: 5.5, up: 3.4, size: 0.1, glow: 0.8 });
      cue('wallSlam', 1.0); cue('guardBreak', 0.9); shake(0.36 * TUNE.shake);
      w.say?.(f, '盾……裂了！');
      return true;
    }

    // 援军夹击时仍可直接伤害铁镇。保留撞墙、破势的完整硬直。
    if (!f.mem.gate1 && f.hp <= f.maxHp * 0.62) {
      f.mem.gate1 = true; f.phase = 2; x.chargeCd = 0;
      cue('warHorn', 0.9); shake(0.35 * TUNE.shake);
      w.say?.(f, '三鼓齐，撞阵！');
      summonAdd(w, 'nr_baipi', f.pos.clone().add(V3(-3.4, 0, 1.2)), 0xd8a83c, 0);
      summonAdd(w, 'nr_baipi', f.pos.clone().add(V3(3.4, 0, 1.2)), 0xd8a83c, 1);
    }
    if (!f.mem.gate2 && f.hp <= f.maxHp * 0.30) {
      f.mem.gate2 = true; f.phase = 3; x.chargeCd = 0;
      cue('warHorn', 0.95); shake(0.42 * TUNE.shake);
      w.say?.(f, '寒山百辟，十方斩阵！');
    }
    return false;
  },
  // 正面虎头铁盾完全挡开普通轻刀与飞镖！绕背 / 重击蓄力 / 撞墙破盾！
  guard(f, from, { heavy, dart }) {
    if (f.st === 'stagger' || f.st === 'recover' || f.brokenT > 0 || (fx_(f).exposed ?? 0) > 0) return false;
    const toAttacker = Math.atan2(from.x - f.pos.x, from.z - f.pos.z);
    const frontCone = Math.abs(angleDiff(toAttacker, f.yaw)) < 1.12; // ±64° 正面虎盾扇面
    if (!frontCone) return false;
    if (heavy) {
      // 重击/下劈直接崩开虎盾！削 45 架势 + 短暴露！
      f.poise = Math.max(0, f.poise - 45);
      fx_(f).exposed = 2.0;
      fxSparks(f.a.chest(), 0xffe478, 22, 6.5);
      cue('guardBreak', 0.85);
      return false;
    }
    // 轻刀与飞镖正面被虎盾铿然弹开！
    fxSparks(f.a.chest(), 0xffd870, dart ? 10 : 16, 5.5);
    fxRing(f.a.chest(), 0xf2c248, 0.85, { life: 0.25 } as never);
    cue('parry', 0.85);
    f.a.hit(0.35);
    return true;
  },
  taken(f) {
    if ((fx_(f).exposed ?? 0) > 0) return 1.5;
    return 1.0;
  },
  think(f, w, dt, dist, dir, yawTo) {
    if (!w.heroAlive || f.mem.barrier > 0) return;
    const x = fx_(f), p2 = f.phase > 1;
    approach(f, w, dt, dist, dir, yawTo, 1.9, 3.8, p2 ? 1.12 : 1.0);
    if (!canStrike(f, w)) return;
    // 1. 虎贲铁骑冲锋（长距离真实高速突进，撞墙自我晕眩！）
    if (x.chargeCd <= 0 && (dist >= 3.2 || p2) && dist < 9.5) {
      x.chargeCd = f.phase >= 3 ? 4.8 : p2 ? 5.6 : 7.2;
      fxAfterimage(f.pos.clone(), 2.2, 0xe8b842, { life: 0.4, glow: 0.65 });
      startAttack(f, w, { k: 'rect', len: 9.45, w: 2.0 }, p2 ? 0.94 : 0.78, 21, yawTo, {
        atk: 'tigerCharge', act: phaseOrder(f, f.phase >= 3 ? 'bladeRain' : 'shieldWall',
          { name: 'attack', imp: 0.56, tail: 0.45, data: { atk: 'thrust' } }),
      });
      return;
    }
    if (dist < 3.6) {
      if (Math.random() < 0.52) {
        startAttack(f, w, { k: 'cone', r: 3.9, half: 1.25 }, 0.56, 19, yawTo, { atk: 'baipiSlash', act: { name: 'attack', imp: 0.54, tail: 0.34, data: { atk: 'sweep' } } });
      } else {
        startAttack(f, w, { k: 'circle', r: 3.8, ahead: 0.6 }, 0.72, 22, yawTo, { atk: 'shieldQuake', low: true, act: { name: 'attack', imp: 0.58, tail: 0.42, data: { atk: 'slam' } } });
      }
    } else if (dist < 9.2) {
      startAttack(f, w, { k: 'rect', len: 8.8, w: 1.75 }, 0.66, 19, yawTo, { atk: 'crossWave', low: true, act: { name: 'attack', imp: 0.56, tail: 0.38, data: { atk: 'cleave' } } });
    } else if (p2 && x.riftCd <= 0) {
      // 远端砸盾裂地：沿之前的跑动方向横断去路。预警和判定共用一条固定低线。
      const trail = leadStep(f, w, .7).sub(w.heroPos);
      const across = trail.lengthSq() > 1 ? Math.atan2(trail.x, trail.z) : yawTo + Math.PI / 2;
      const at = w.heroPos.clone().addScaledVector(angVec(across), -5.4);
      x.riftCd = f.phase >= 3 ? 4.5 : 5.5;
      f.yaw = yawTo;
      startAttack(f, w, { k: 'rect', len: 10.8, w: 2.4 }, 1, 17, across, {
        atk: 'shieldRift', anchor: true, at, low: true, minWindup: .86,
        act: { name: 'attack', imp: .6, tail: .4, data: { atk: 'slam' } },
      });
    }
  },
  windup(f, w, dt, p, yawTo) {
    if (f.atk === 'shieldRift') return true;
    if (f.atk === 'tigerCharge' || f.atk === 'tigerReturn') {
      // 预警、位移和受击共用锁定朝向。冲锋前段可追，后段留足侧闪时间。
      if (f.atk === 'tigerCharge' && p < 0.32) f.teleYaw = yawTo;
      f.yaw = f.teleYaw;
      return true;
    }
    return aimWindup(f, w, dt, p, yawTo);
  },
  strike(f, w) {
    const fwd = angVec(f.yaw);
    if (f.atk === 'shieldRift') {
      const a = f.telePos.clone(), b = a.clone().addScaledVector(angVec(f.teleYaw), 10.8);
      slashArc.line({ a, b, width: 2.4, y: .25, palette: 'zhaoyun', fade: .35 });
      fxShock(f.pos.clone().setY(.1), 0xf2c248, 1.4, { life: .35 });
      cue('wallSlam', .85);
      return false;
    }
    if (f.atk === 'tigerCharge') {
      // 真实高速物理冲刺：给 lunge 向量，冲刺过程由 enemy.ts 推动，若撞墙立即触发 wallSlam 自晕！
      f.lunge = angVec(f.teleYaw).multiplyScalar(17.5);
      setFoeState(f, 'strike', 0.54);
      cue('foeHeavy', 0.95); shake(0.14 * TUNE.shake);
      return true;
    }
    if (f.atk === 'tigerReturn') {
      slashArc.line({ a: f.pos.clone(), b: f.pos.clone().addScaledVector(fwd, 10), width: 1.65, y: 0.4, palette: 'zhaoyun', fade: 0.32 });
      cue('bladeRing', 0.9);
      // 低斩由引擎按预警矩形结算。两翼延迟封路，留出正线供起跳后反攻。
      for (const dy of [-0.48, 0.48]) {
        w.arrows.push(new GroundBlow(f.pos.clone(), { k: 'rect', len: 10.5, w: 1.45 },
          f.teleYaw + dy, dmgOf(15), 0, 0.86,
          { owner: f, onLand() { cue('bladeRing', 0.65); } }));
      }
      return false;
    }
    if (f.atk === 'crossWave') {
      slashArc.line({ a: f.pos.clone(), b: f.pos.clone().addScaledVector(fwd, 8.6), width: 1.35, y: 1.1, palette: 'zhaoyun', fade: 0.32 });
      // 同时甩出一枚亮钢刀气飞刃（可弹反！）+ 目标脚下垂直十字地裂！
      w.arrows.push(new Arrow(f.pos.clone().setY(1.1), f.yaw, dmgOf(14), 13.5));
      // 横裂以起手后玩家当前站位为中心，两侧同距，脱离正线后还可向内切或跳过。
      const crossAt = w.heroPos.clone(), across = Math.atan2(crossAt.x - f.pos.x, crossAt.z - f.pos.z) + Math.PI / 2;
      const start = crossAt.clone().addScaledVector(angVec(across), -5.2);
      w.arrows.push(new GroundBlow(start, { k: 'rect', len: 10.4, w: 1.85 }, across, dmgOf(17), 0.14, 0.75, {
        low: true, owner: f,
        onLand() { fxRing(crossAt.clone().setY(0.1), 0xf6d468, 2.5, { life: 0.36 } as never); cue('bladeRing', 0.8); },
      }));
      cue('bladeRing', 0.88);
    } else if (f.atk === 'shieldQuake') {
      const land = f.pos.clone().addScaledVector(fwd, 0.6);
      fxShock(land, 0xf2c248, 3.8, { life: 0.52 });
      w.arrows.push(new Shockwave(land, dmgOf(15), 1.0, 9.5, 1.1));
      shake(0.22 * TUNE.shake); cue('hitHeavy', 0.9);
    }
    return false;
  },
  follow(f, w) {
    // 奔袭后回身斩原路，诱撞墙或打断第一段即可截断整套追斩。
    if (f.phase < 3 || f.atk !== 'tigerCharge' || f.mem.wallSlam || f.brokenT > 0) return false;
    startAttack(f, w, { k: 'rect', len: 10, w: 2.4 }, 1.05, 18, f.teleYaw + Math.PI,
      { atk: 'tigerReturn', low: true, act: { name: 'attack', imp: 0.58, data: { atk: 'cleave' } } });
    return true;
  },
  recover: f => f.atk === 'tigerReturn' ? 1.25 : f.atk === 'shieldRift' ? .95 : (f.phase > 1 ? 0.58 : 0.72),
};

// ================================================================== BOSS 4 · 监军太尉 · 谢渊（终局三阶段黑白大棋盘）
// 机制核心：棋盘网格对齐剑阵（气眼生存） + 白子阳雷(闪避) / 黑子阴波(起跳)双色连环 + 执扇推人弹飞棋 + 66% 黑白护法 + 33% 灭灯暗棋劫争
/** 每次沿玩家最近的棋线布阵。两翼留气眼，避免玄台外围出现整圈永远安全的区域。 */
function xieGridCut(f: Foe, w: FoeWorld, vertical: boolean, target: THREE.Vector3) {
  const pitch = 4.6;
  const min = vertical ? PLAY.x0 : PLAY.z0, max = vertical ? PLAY.x1 : PLAY.z1;
  const grid = Math.round((vertical ? target.x : target.z) / (pitch / 2)) * (pitch / 2);
  const center = Math.max(min + .45, Math.min(max - .45, grid));
  const len = vertical ? PLAY.z1 - PLAY.z0 : PLAY.x1 - PLAY.x0;
  for (const offset of [0, -pitch, pitch]) {
    const coord = center + offset;
    if (coord < min || coord > max) continue;
    const at = vertical ? V3(coord, 0, PLAY.z0) : V3(PLAY.x0, 0, coord);
    const yaw = vertical ? 0 : Math.PI * 0.5;
    w.arrows.push(new GroundBlow(at, { k: 'rect', len, w: 1.65 }, yaw, dmgOf(18), offset ? 0.16 : 0, 0.95, {
      owner: f,
      onLand() {
        const mid = vertical ? V3(coord, 0.55, target.z) : V3(target.x, 0.55, coord);
        fxGlow(mid, 0xe8f2ff, 2.4, 0.35);
        cue('bladeRing', 0.72);
      },
    }));
  }
}

function xieDualStones(f: Foe, w: FoeWorld, count: number) {
  // 连续跑动时改下征子：白子抢先，黑子压原位，下一颗白子沿斜线再封半边。折返一侧留空。
  const first = f.phase > 1 ? leadStep(f, w, .83) : w.heroPos.clone();
  const ladder = flat(first, w.heroPos) > 2.8;
  const forward = first.clone().sub(w.heroPos).setY(0).normalize();
  const flank = fx_(f).gridFlip ? 1 : -1;
  const spots: THREE.Vector3[] = [];
  if (ladder) count = 3;
  for (let i = 0; i < count; i++) {
    const white = i % 2 === 0;
    const ang = (i / count) * Math.PI * 2 + f.yaw;
    const rad = i === 0 ? 0.3 : 2.9;
    const at = w.heroPos.clone();
    if (!ladder) at.add(V3(Math.cos(ang) * rad, 0, Math.sin(ang) * rad));
    else if (i === 0) at.copy(first);
    else if (i === 2) at.copy(first).addScaledVector(forward, 2.5).addScaledVector(side(forward, flank), 2.5);
    w.clamp(at, 0.5);
    if (spots.some(p => flat(p, at) < 1.5)) continue;
    spots.push(at);
    w.arrows.push(new GroundBlow(at, { k: 'circle', r: 2.2, ahead: 0 }, 0, dmgOf(18), i * 0.24, 0.88, {
      low: !white, owner: f,
      onLand(ww) {
        if (white) {
          fxBolt(V3(at.x, 8.5, at.z), V3(at.x, 0.1, at.z), 0xe6f2ff, { jag: 0.4, seg: 9, width: 0.13, life: 0.3, bright: 0.7 });
          fxFlare(at.clone().setY(0.5), 0xd8ecff, 2.0, 0.34);
          cue('thunder', 0.7);
        } else {
          fxShock(at, 0xffcc58, 2.4, { life: 0.45 });
          ww.arrows.push(new Shockwave(at.clone(), dmgOf(14), 0.8, 7.6, 0.95));
          cue('boom', 0.55);
        }
      },
    }));
  }
}

FOE_AI.nr4_boss = {
  tick(f, w, dt) {
    const x = fx_(f);
    if (f.phase > 1) observeStride(f, w);
    if (x.init == null) { x.init = 1; x.gridCd = 5.0; x.fanCd = 3.8; }
    x.gridCd = Math.max(0, (x.gridCd ?? 0) - dt);
    x.fanCd = Math.max(0, (x.fanCd ?? 0) - dt);

    // 确保谢渊死亡时玄台灯火恢复明亮
    if (f.st === 'dead' && x.darkOn) { x.darkOn = 0; w.dark?.(0); return false; }

    // 护卫和封线同时施压，既能拆掉两子，也能顶着夹击抢攻谢渊。
    if (!f.mem.gate1 && f.hp <= f.maxHp * 0.66) {
      f.mem.gate1 = true; f.phase = 2; x.gridCd = 0;
      cue('roar', 0.85); shake(0.32 * TUNE.shake);
      w.say?.(f, '熄灯。黑白二子，合围！');
      w.dark?.(1); x.darkOn = 1;
      summonAdd(w, 'nr_chess_w', f.pos.clone().add(V3(-3.8, 0, 1.4)), 0xd8e8ff, 0);
      summonAdd(w, 'nr_chess_b', f.pos.clone().add(V3(3.8, 0, 1.4)), 0x2a2438, 1);
    }
    if (!f.mem.gate2 && f.hp <= f.maxHp * 0.33) {
      f.mem.gate2 = true; f.phase = 3; x.gridCd = 0;
      if (!x.darkOn) { w.dark?.(1); x.darkOn = 1; }
      cue('snowWind', 1.0); cue('thunder', 0.75); shake(0.42 * TUNE.shake);
      w.say?.(f, '劫尽。你还听得出这最后一手么？');
    }
    return false;
  },
  think(f, w, dt, dist, dir, yawTo) {
    if (!w.heroAlive || f.mem.barrier > 0) return;
    const x = fx_(f), p2 = f.phase >= 2, p3 = f.phase >= 3;
    approach(f, w, dt, dist, dir, yawTo, 2.5, 5.4, p3 ? 1.18 : p2 ? 1.1 : 1.0);
    if (!canStrike(f, w)) return;
    x.combo = 0;
    // 1. 天元纵横棋线剑阵（对齐黑白大棋盘网格！）
    if (x.gridCd <= 0) {
      x.gridCd = p3 ? 5.2 : 6.8;
      // 真正的危险来自落地棋线，起手不额外画一个无伤害的近身扇区。
      startAttack(f, w, null, 0.64, 0, yawTo, {
        atk: 'gridCall', act: phaseOrder(f, p3 ? 'snuffLamps' : 'pincer', { name: 'cast', imp: 0.55, tail: 0.34 }),
      });
      return;
    }
    // 2. 近身执扇回风推离 + 三连可弹反玄金飞棋！
    if (dist < 3.6 && x.fanCd <= 0) {
      x.fanCd = p3 ? 4.4 : 5.8;
      x.combo = 1;
      startAttack(f, w, { k: 'cone', r: 4.0, half: 1.3 }, 0.52, 17, yawTo, { atk: 'fanShove', act: { name: 'attack', imp: 0.52, tail: 0.30, data: { atk: 'sweep' } } });
      return;
    }
    // 够不到便落子。真正的警示来自各棋子，不在五米处画一个不会结算的伤害圈。
    if (dist > 8.8 || (f.atk !== 'dualStones' && Math.random() < .55)) {
      startAttack(f, w, null, .62, 0, yawTo, { atk: 'dualStones', act: { name: 'cast', imp: .55, tail: .34 } });
      if (dist > 8.8) f.cd = 2.4;
    } else {
      fxAfterimage(f.pos.clone(), 2.2, 0x9ab8f8, { life: 0.38, glow: 0.6 });
      startAttack(f, w, { k: 'rect', len: 8.8, w: 1.55 }, 0.58, 20, yawTo, { atk: 'gridSlash', act: { name: 'attack', imp: 0.54, tail: 0.36, data: { atk: 'thrust' } } });
    }
  },
  windup: aimWindup,
  strike(f, w) {
    const fwd = angVec(f.yaw);
    if (f.atk === 'gridCall') {
      const vertical = (fx_(f).gridFlip = ((fx_(f).gridFlip ?? 0) + 1) % 2) === 0;
      const target = w.heroPos.clone();
      xieGridCut(f, w, vertical, target);
      // 记住第一手的落点。横纵两手之间可打断施法，第二手不再追踪玩家。
      const x = fx_(f);
      x.readX = target.x; x.readZ = target.z;
      cue('bladeChorus', 0.72);
      endStrike(f);
      return true;
    }
    if (f.atk === 'gridReturn') {
      const x = fx_(f);
      const at = V3(x.readX, 0, x.readZ);
      xieGridCut(f, w, x.gridFlip !== 0, at);
      // 黑子在旧落点震出可跳低波，留给斜移后跳斩追身的反击窗口。
      w.arrows.push(new Shockwave(at, dmgOf(13), 0.5, 8.5, 1.15));
      cue('bladeChorus', 0.86);
      endStrike(f);
      return true;
    }
    if (f.atk === 'fanShove') {
      // 执扇回风将主角推离棋盘中心 + 甩出 3 枚可弹反黑白飞棋！
      if (!w.heroDodge && !w.heroParry && catchesHero(f, w)) {
        const pushDir = w.heroPos.clone().sub(f.pos).setY(0).normalize();
        const to = w.heroPos.clone().addScaledVector(pushDir, 3.6);
        w.clamp(to, 0.5);
        w.pull?.(to);
      }
      for (let i = -1; i <= 1; i++) {
        w.arrows.push(new GoPieceBolt(f.pos.clone().setY(1.15), f.yaw + i * 0.24, dmgOf(11), i === 0, 12.8));
      }
      fxRing(f.pos.clone().setY(0.9), 0xd8e8ff, 3.8, { life: 0.32 } as never);
      cue('swishHeavy', 0.85);
      return false;
    }
    if (f.atk === 'dualStones') {
      xieDualStones(f, w, f.phase >= 2 ? 4 : 3);
      cue('bladeRing', 0.8);
      endStrike(f);
      return true;
    }
    if (f.atk === 'gridSlash') {
      slashArc.line({ a: f.pos.clone(), b: f.pos.clone().addScaledVector(fwd, 8.8), width: 1.2, y: 1.15, palette: 'zhaoyun', fade: 0.32 });
      const at = w.heroPos.clone();
      w.arrows.push(new GroundBlow(at, { k: 'rect', len: 7.6, w: 1.45 }, f.yaw + Math.PI * 0.5, dmgOf(18), 0.14, 0.72, {
        owner: f,
        onLand() { fxRing(at.clone().setY(0.1), 0xe6f0ff, 2.2, { life: 0.35 } as never); cue('bladeRing', 0.75); },
      }));
      cue('bladeRing', 0.85);
    }
    return false;
  },
  follow(f, w, yawTo) {
    const x = fx_(f);
    if (f.atk === 'gridCall' && f.phase >= 3 && f.brokenT <= 0) {
      startAttack(f, w, { k: 'circle', r: 1.4, ahead: 0 }, 1.12, 13, yawTo, {
        atk: 'gridReturn', at: V3(x.readX, 0, x.readZ), anchor: true, low: true,
        act: { name: 'cast', imp: 0.6, tail: 0.46 },
      });
      return true;
    }
    if (f.atk === 'fanShove' && x.combo === 1) {
      x.combo = 0;
      startAttack(f, w, null, .48, 0, yawTo, { atk: 'dualStones', act: { name: 'cast', imp: .54, tail: .34 } });
      return true;
    }
    return false;
  },
  recover: f => f.atk === 'gridReturn' ? 1.25 : f.atk === 'dualStones' ? .95 : (f.phase >= 3 ? .48 : f.phase >= 2 ? .56 : .64),
};
