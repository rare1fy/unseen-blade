// 新手引导（精简克制 + 100% 必中不扑空）：
// - 普通攻击与闪避不专门停顿打断战斗，只在真正有机制深度的 2 个节点停顿引导：
//   1. 飞镖断招（dart）：仅在前方存在无遮挡、可远程打断的非首领蓄力敌人时触发，出手即锁定必断招；
//   2. 藏锋待敌 → 敌至松手·识破（stance → parry）：仅在敌方已起手朝主角挥招且在拔刀射程内时触发，绝不在敌人后撤/空距时放慢扑空；
// - 首次触发各类 QTE 时由 qte.ts / show.ts 负责教学减速，与本模块互斥不重叠。
import * as THREE from 'three';
import type { UiLayer } from '../ui3d/layer';
import type { Input, BtnName } from './input';
import { BIND, PAD, keyName, glyphArt, paintGlyph, GLYPH_H, isTouchLayout } from './pad';
import { drawPix, pixW, PIX_H } from '../v2/pix';
import { canvasOf } from '../hud/paint';
import { FX } from '../engine/clock';
import { audio } from '../../audio/audio';
import { preferences } from '../../platform/preferences';
import { language, t as localize } from './i18n';
import { TUNE } from './tune';
import { Hero } from './hero';
import { isBoss, isRangedFoe, type Foe } from './enemy';
import { uiScale, uiSafeInsets } from './uiScale';
import type { HeardOpening } from './heardOpening';

export type LessonId = 'move' | 'attack' | 'dash' | 'dart' | 'jump' | 'stance' | 'parry';
const BTN: Record<LessonId, BtnName | null> = { move: null, attack: 'attack', dash: 'dash', dart: 'special', jump: 'jump', stance: 'attack', parry: 'attack' };
const COPY: Record<LessonId, { title: string; touch: string; hold?: 'hold' | 'release' }> = {
  move: { title: '移动', touch: '上推摇杆' },
  attack: { title: '出刀', touch: '点攻击' },
  dash: { title: '闪身', touch: '点闪避' },
  dart: { title: '甩镖断招', touch: '点飞镖' },
  jump: { title: '跃起', touch: '点跳跃' },
  stance: { title: '藏锋待敌', touch: '长按攻击', hold: 'hold' },
  parry: { title: '敌至松手 · 识破', touch: '松开攻击', hold: 'release' },
};
const PREF = 'ub.tutorial';

export interface TutCtx {
  phase: string; prologue: number; hero: Hero; inp: Input; foes: Foe[];
  /** foes whose blow lands on her within `win` s */ threats: (win: number) => number;
  /** true when a dart from `from` to `to` has an unobstructed line of sight (no wall/prop/bystander blocking) */
  hasClearShot?: (from: THREE.Vector3, to: THREE.Vector3, target: Foe) => boolean;
  /** true when foe `f` is currently winding up an attack whose warning area actually covers the hero (within slack) */
  inThreat?: (f: Foe, slack?: number) => boolean;
  /** guarantee the taught mechanic lands cleanly when player performs the prompted input */
  onGuarantee?: (id: LessonId, target: Foe | null) => void;
}

const DART_MIN_DIST = 2.4;
const DART_MAX_DIST = () => Math.min(8.8, TUNE.dartRange - 1.0);
const STANCE_MAX_DIST = () => Math.min(3.9, TUNE.relDist + 0.1);

export class Tutorial {
  /** 设置「操作提示」 */
  enabled = preferences.get(PREF) !== '0';
  private done = new Set<LessonId>();
  cur: LessonId | null = null;
  /** 0 = time runs, 1 = stopped (eased) */
  k = 0;
  private fightT = 0; private sinceDone = 0; private stanceLeftT = 0;
  private animT = 0;
  private lockedTarget: Foe | null = null;
  private forced = false;
  private doneBurst = { t: 0, btn: null as BtnName | null };
  private plate: THREE.Group; private face: THREE.MeshBasicMaterial; private sides: THREE.MeshLambertMaterial; private texKey = ''; private pw = 1; private ph = 1;
  // Restrained console-grade target button halo + single quiet confirm ring (no bouncing arrow or mobile popup)
  private ringMain: THREE.Mesh; private ringPulse: THREE.Mesh; private ringBurst: THREE.Mesh;
  constructor(private L: UiLayer) {
    this.face = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false });
    this.sides = new THREE.MeshLambertMaterial({ color: 0x22252c, transparent: true });
    const s = this.sides, box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), [s, s, s, s, this.face, s]);
    this.plate = new THREE.Group(); this.plate.add(box); this.plate.renderOrder = 32; this.plate.visible = false; L.scene.add(this.plate);
    const rMat = (col: number, add = false) => new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, ...(add ? { blending: THREE.AdditiveBlending } : {}) });
    this.ringMain = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.51, 8, 1, Math.PI / 8), rMat(0xf5e8c8, true));
    this.ringPulse = new THREE.Mesh(new THREE.RingGeometry(0.47, 0.50, 8, 1, Math.PI / 8), rMat(0xe6c884, true));
    this.ringBurst = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.50, 8, 1, Math.PI / 8), rMat(0xfff4d8, true));
    for (const [m, ro] of [[this.ringMain, 42], [this.ringPulse, 43], [this.ringBurst, 44]] as Array<[THREE.Mesh, number]>) {
      m.visible = false; m.renderOrder = ro; m.userData.noTilt = true; L.scene.add(m);
    }
  }
  setEnabled(on: boolean) { this.enabled = on; preferences.set(PREF, on ? '1' : '0'); if (!on) this.stop(); }
  /** a new game: every lesson again */
  reset() { this.done.clear(); this.stop(); this.fightT = 0; this.sinceDone = 0; this.doneBurst.t = 0; }
  /** debug: start one lesson now */
  force(id: LessonId) { this.done.delete(id); this.cur = id; this.lockedTarget = null; this.forced = true; this.sinceDone = 99; }
  /** 识破 landed */
  parried() { this.done.add('parry'); this.done.add('stance'); this.lockedTarget = null; this.forced = false; if (this.cur === 'parry' || this.cur === 'stance') this.finish(); }
  /** Heavy Slam Plate smashed in prologue */
  notifyPlungePlate() { this.done.add('jump'); }
  /** true while the player is holding 藏锋 right between the stance prompt and the imminent parry release prompt */
  get awaitingParry() { return this.enabled && this.done.has('stance') && !this.done.has('parry'); }
  /** 系统取消蓄力时退回长按教学，不能把取消当成一次识破。 */
  cancelStance() {
    if (!this.awaitingParry && this.cur !== 'parry') return;
    this.done.delete('stance');
    if (this.cur === 'parry') this.cur = 'stance';
    this.stanceLeftT = 0;
  }
  /** if the player releases 藏锋 slightly ahead of the parry freeze while the locked attacker is already mid-windup in reach, still award a clean non-whiff parry! */
  consumePendingParryTarget(h: Hero): Foe | null {
    if (!this.awaitingParry && this.cur !== 'parry') return null;
    const f = this.lockedTarget;
    if (!f || f.st !== 'windup' || f.pos.distanceTo(h.pos) > STANCE_MAX_DIST() + 0.35) return null;
    this.lockedTarget = null;
    return f;
  }
  stop() {
    this.cur = null; this.k = 0; this.lockedTarget = null; this.forced = false; FX.hold = 1; audio.slowBand(0);
    this.plate.visible = false; this.ringMain.visible = false; this.ringPulse.visible = false; this.ringBurst.visible = false;
    this.L.text.hide('act.tut.ok');
  }
  private finish() {
    if (this.cur) {
      const doneId = this.cur;
      this.done.add(doneId);
      this.doneBurst = { t: 0.42, btn: BTN[doneId] };
      if (doneId !== 'stance') this.lockedTarget = null;
    }
    this.cur = null; this.forced = false; this.sinceDone = 0;
  }
  /** how far the screen greys (show.ts merges it into its own dimming) */
  get dim() { return this.k * 0.46; }
  get btn() { return this.cur ? BTN[this.cur] : null; }

  /** strict filter: non-boss foe actively winding up at ranged distance with clear unobstructed shot */
  private pickDartTarget(c: TutCtx): Foe | null {
    const h = c.hero, maxD = DART_MAX_DIST();
    let best: Foe | null = null, bestScore = 1e9;
    for (const f of c.foes) {
      if (f.st !== 'windup' || isBoss(f) || f.kind === 'dummy') continue;
      if (f.dur <= 0 || f.dur - f.t < 0.24) continue;
      const d = f.pos.distanceTo(h.pos);
      if (d < DART_MIN_DIST || d > maxD) continue;
      if (c.hasClearShot && !c.hasClearShot(h.pos, f.pos, f)) continue;
      const score = (isRangedFoe(f) ? 0 : 30) + d;
      if (score < bestScore) { bestScore = score; best = f; }
    }
    return best;
  }

  /** strict filter: enemy ALREADY committed to a telegraphed melee windup aimed at the hero and within guaranteed 藏锋/识破 reach */
  private pickStanceTarget(c: TutCtx, minRemain: number, maxRemain = 99): Foe | null {
    const h = c.hero, maxD = STANCE_MAX_DIST();
    let best: Foe | null = null, bestScore = 1e9;
    for (const f of c.foes) {
      if (f.st !== 'windup' || f.kind === 'dummy' || !f.shape) continue;
      const rem = f.dur - f.t;
      if (rem < minRemain || rem > maxRemain) continue;
      const d = f.pos.distanceTo(h.pos);
      if (d > maxD) continue;
      if (c.inThreat && !c.inThreat(f, 0.72)) continue;
      const score = (isBoss(f) ? 0 : 10) + rem * 4 + d;
      if (score < bestScore) { bestScore = score; best = f; }
    }
    return best;
  }

  /** every fight frame, before the hero reads the input: pick a lesson, hold time, keep only its key, guarantee payoff */
  frame(rdt: number, c: TutCtx, busy: boolean) {
    this.animT += rdt;
    if (this.doneBurst.t > 0) this.doneBurst.t = Math.max(0, this.doneBurst.t - rdt);
    const live = this.enabled && c.prologue > 0 && c.phase === 'fight' && c.hero.alive && !busy;
    if (!live) { if (this.cur || this.k > 0) this.stop(); this.fightT = 0; return; }
    this.fightT += rdt; this.sinceDone += rdt;
    const h = c.hero, inp = c.inp;
    // Keep 藏锋 breath & Qi alive between stance -> parry in any prologue room (Rooms 2–4, fixing stale prologue===3 check)
    if (c.prologue >= 2 && this.done.has('stance') && !this.done.has('parry')) {
      if (h.qi < 1.6) h.qi = Math.min(Hero.QI_MAX, 1.6);
      if (h.st === 'charge') {
        h.tutHoldBreath();
        // If our locked attacker got interrupted/killed before swinging, release cleanly so we never stall or whiff!
        const lt = this.lockedTarget;
        if (lt && ((lt.st as string) === 'dead' || (lt.st !== 'windup' && lt.pos.distanceTo(h.pos) > STANCE_MAX_DIST() + 0.8))) {
          this.lockedTarget = null;
        }
      }
    }
    if (!this.cur) this.pick(c, rdt);
    if (this.cur) {
      const id = this.cur, n = BTN[id], b = n ? inp.b[n] : null;
      // Defensive validity check: never keep time slowed if the interrupt/parry target disappeared or left windup!
      if (!this.forced && id === 'dart') {
        if (!this.lockedTarget || this.lockedTarget.st !== 'windup' || isBoss(this.lockedTarget)) {
          this.lockedTarget = this.pickDartTarget(c);
          if (!this.lockedTarget) { this.stop(); return; }
        }
        h.dartCd = 0;
        if (h.dartAmmo < 1) h.dartAmmo = 1;
      } else if (!this.forced && (id === 'stance' || id === 'parry')) {
        if (!this.lockedTarget || this.lockedTarget.st !== 'windup' || this.lockedTarget.pos.distanceTo(h.pos) > STANCE_MAX_DIST() + 0.45) {
          this.lockedTarget = this.pickStanceTarget(c, id === 'stance' ? 0.15 : 0.01);
          if (!this.lockedTarget) {
            if (id === 'parry') this.done.delete('stance');
            this.stop();
            return;
          }
        }
      }
      if (id === 'dash') h.tutReadyDash();
      if (id === 'stance') { if (h.qi < 1.6) h.qi = Math.min(Hero.QI_MAX, 1.6); h.tutHoldBreath(); }
      if (id === 'parry') { if (h.qi < 1.6) h.qi = Math.min(Hero.QI_MAX, 1.6); h.tutFullCharge(); }
      const ok = id === 'move' ? Math.hypot(inp.move.x, inp.move.y) > 0.3
        : id === 'stance' ? h.st === 'charge' || (!!b && b.down && b.held >= TUNE.holdToCharge)
        : id === 'parry' ? !!b && (b.released || !b.down)
        : !!b && b.pressed;
      for (const m of Object.keys(inp.b) as BtnName[]) if (m !== n) { const o = inp.b[m]; o.pressed = o.down = o.released = false; o.held = 0; }
      // Freeze windup progress cleanly: dart targets keep plenty of windup cushion; parry targets wait right on the edge of impact
      for (const f of c.foes) {
        if (f.st === 'windup' && f.dur > 0) {
          const guardTail = (id === 'dart' && f === this.lockedTarget) ? 0.35 : (id === 'stance' && f === this.lockedTarget) ? 0.36 : 0.10;
          f.t = Math.min(f.t, Math.max(0, f.dur - guardTail));
        }
      }
      if (ok) {
        let target: Foe | null = this.lockedTarget;
        if (id === 'dart') {
          if (!target || target.st !== 'windup' || isBoss(target)) target = this.pickDartTarget(c);
          if (target) { h.a.yaw = Math.atan2(target.pos.x - h.pos.x, target.pos.z - h.pos.z); }
        } else if (id === 'stance') {
          if (target) { h.a.yaw = Math.atan2(target.pos.x - h.pos.x, target.pos.z - h.pos.z); }
        } else if (id === 'parry') {
          if (!target || target.st !== 'windup') target = this.pickStanceTarget(c, 0.01);
          if (target) {
            h.a.yaw = Math.atan2(target.pos.x - h.pos.x, target.pos.z - h.pos.z);
            if (target.dur > 0) target.t = Math.max(target.t, target.dur - 0.04);
          }
          h.tutFullCharge();
        } else if (id === 'attack' || id === 'dash') {
          for (const f of c.foes) if (f.st !== 'dead' && f.st !== 'enter') {
            if (!target || f.pos.distanceTo(h.pos) < target.pos.distanceTo(h.pos)) target = f;
          }
          if (id === 'attack' && target) h.a.yaw = Math.atan2(target.pos.x - h.pos.x, target.pos.z - h.pos.z);
        }
        c.onGuarantee?.(id, target);
        this.finish();
      }
    }
    const want = this.cur ? 1 : 0;
    const snap = this.cur === 'dash' || this.cur === 'parry';
    this.k += (want - this.k) * Math.min(1, rdt * (want ? (snap ? 28 : 9) : 15)); if (!want && this.k < 0.01) this.k = 0;
    FX.hold = this.k > 0 ? 1 - 0.94 * this.k : 1;
    audio.slowBand(this.k);
  }
  private pick(c: TutCtx, rdt: number) {
    const h = c.hero, d = this.done, gap = this.sinceDone > 1.8;
    // Basic attack & dash are NOT freeze-taught: keep onboarding breathable and focused on core signature mechanics (飞镖断招 + 藏锋识破).
    // 1. 飞镖断招 (Rooms 1–3): ONLY when a non-boss enemy is actively winding up at ranged distance with a clear unobstructed shot!
    if (c.prologue >= 1 && c.prologue <= 3 && !d.has('dart') && this.fightT > 0.6 && gap) {
      const dartReady = h.dartAmmo > 0 && h.dartCd <= 0 && !h.airborne && (h.st === 'free' || /^k[1-4]$/.test(h.st)) && c.threats(0.28) === 0;
      if (dartReady) {
        const tgt = this.pickDartTarget(c);
        if (tgt) { this.lockedTarget = tgt; this.cur = 'dart'; return; }
      }
    }
    // 2. 藏锋待敌 → 敌至松手·识破 (Rooms 2–4): ONLY when an attacker is ALREADY mid-windup aimed right at Liu Bai within guaranteed draw reach!
    if (c.prologue < 2 || c.prologue > 4) return;
    if (!d.has('stance')) {
      if (gap && h.st === 'free' && !h.airborne && c.threats(0.28) === 0) {
        const tgt = this.pickStanceTarget(c, 0.38);
        if (tgt) {
          if (h.qi < 1.6) h.qi = Math.min(Hero.QI_MAX, 1.6);
          this.lockedTarget = tgt;
          this.cur = 'stance';
        }
      }
      return;
    }
    if (d.has('parry')) return;
    if (h.st === 'charge') {
      this.stanceLeftT = 0;
      // Only prompt release when the locked attacker (or any threatening melee foe inside reach) is ACTUALLY about to land!
      const lt = this.lockedTarget;
      const maxD = STANCE_MAX_DIST();
      if (lt && lt.st === 'windup' && lt.pos.distanceTo(h.pos) <= maxD && lt.dur - lt.t <= 0.32 && (!c.inThreat || c.inThreat(lt, 0.65))) {
        this.cur = 'parry';
        return;
      }
      const other = this.pickStanceTarget(c, 0.01, 0.32);
      if (other) {
        this.lockedTarget = other;
        this.cur = 'parry';
        return;
      }
      // If the locked attacker stopped winding up (e.g. staggered/killed) and no swing is coming for > 1.2s, reset stance cleanly
      if (!lt || lt.st !== 'windup') {
        if ((this.stanceLeftT += rdt) > 1.1) { this.done.delete('stance'); this.lockedTarget = null; this.stanceLeftT = 0; }
      }
      return;
    }
    if ((this.stanceLeftT += rdt) > 1.15) { this.done.delete('stance'); this.lockedTarget = null; this.stanceLeftT = 0; }
  }

  /** after HUD layout: subtle white-gold target button halo + sleek minimal console prompt plate */
  post(h: Hero, btns: Record<BtnName, { hot?: boolean; x?: number; y?: number; size?: number }>, kick: (n: BtnName) => void) {
    const id = this.cur, n = id ? BTN[id] : null;
    for (const m of ['dash', 'jump', 'special'] as BtnName[]) btns[m].hot = false;
    if (n) { btns[n].hot = true; if (this.k < 0.25) kick(n); }
    const L = this.L, kHud = uiScale(L.w, L.h, 0.65, 2.8);
    this.L.text.hide('act.tut.ok');
    // Subtle single confirm ripple on the button when executed
    if (this.doneBurst.t > 0 && !id && this.doneBurst.btn) {
      const b = btns[this.doneBurst.btn], prog = 1 - this.doneBurst.t / 0.42;
      if (b && b.x != null && b.y != null && b.size) {
        this.ringBurst.visible = true; L.at(b.x, b.y, 7, this.ringBurst.position);
        this.ringBurst.scale.setScalar(L.px(b.size * (1.0 + 0.75 * prog), 7));
        (this.ringBurst.material as THREE.MeshBasicMaterial).opacity = (1 - prog) * 0.65;
      } else this.ringBurst.visible = false;
    } else this.ringBurst.visible = false;

    const on = !!id && this.k > 0.05;
    this.plate.visible = on;
    if (!on || !id) {
      this.ringMain.visible = false; this.ringPulse.visible = false;
      return;
    }
    const tb = n ? btns[n] : null;
    if (tb && tb.x != null && tb.y != null && tb.size) {
      const pulse = 0.5 + 0.5 * Math.sin(this.animT * 6.5);
      const wave = (this.animT * 0.95) % 1;
      const a = Math.min(1, this.k * 1.5);
      this.ringMain.visible = true; L.at(tb.x, tb.y, 7, this.ringMain.position);
      this.ringMain.scale.setScalar(L.px(tb.size * (1.05 + 0.05 * pulse), 7));
      (this.ringMain.material as THREE.MeshBasicMaterial).opacity = (0.48 + 0.24 * pulse) * a;
      this.ringPulse.visible = true; L.at(tb.x, tb.y, 7, this.ringPulse.position);
      this.ringPulse.scale.setScalar(L.px(tb.size * (1.58 - 0.58 * wave), 7));
      (this.ringPulse.material as THREE.MeshBasicMaterial).opacity = Math.sin(wave * Math.PI) * 0.52 * a;
    } else {
      this.ringMain.visible = false; this.ringPulse.visible = false;
    }
    // Understated lower-center console prompt plate: crisp keycap/glyph + concise action word only (lifted clear of console dock)
    this.paint(id);
    const u = L.px(1), py = isTouchLayout() ? Math.min(L.h - 76 * kHud, L.h * 0.81) : Math.min(L.h - 146 * kHud, L.h * 0.74);
    L.at(Math.round(L.w * 0.5), Math.round(py), 4, this.plate.position);
    const sc = 0.94 + 0.06 * Math.min(1, this.k * 1.4);
    this.plate.scale.set(this.pw * u * sc, this.ph * u * sc, Math.max(4, this.ph * 0.12) * u);
    const a = Math.min(1, this.k * 1.5); this.face.opacity = a; this.sides.opacity = a;
    void h;
  }
  hideWalkHint() { if (!this.cur) this.plate.visible = false; }
  /** No time stop. Called after post() clears the plate and HUD layout has placed the live stick. */
  walkHint(walk: Pick<HeardOpening, 't' | 'still' | 'walked'>, stick: { x: number; y: number; size: number } | null) {
    if (this.cur || !this.enabled || (PAD.device === 'touch' && !stick)) return;
    // Wait for the place card to leave. On phones, the first step immediately clears the hint.
    const afterCard = walk.t - 4.6, afterRest = walk.still - 3.5;
    const elapsed = stick ? Math.min(afterCard, afterRest) : walk.walked < 1.2 ? afterCard : afterRest;
    const a = Math.min(1, elapsed / 0.5);
    if (a <= 0.02) return;
    this.paint('move');
    const L = this.L, kHud = uiScale(L.w, L.h, 0.65, 2.8), u = L.px(1, stick ? 4 : 0);
    let x = L.w * 0.5, y = L.h - 44 * kHud;
    if (stick) {
      const safe = uiSafeInsets(L.w, L.h), pad = 12 * kHud;
      const gap = stick.size * 0.58 + this.ph / 2 + pad;
      x = Math.max(safe.left + this.pw / 2 + pad, Math.min(stick.x, L.w - safe.right - this.pw / 2 - pad));
      const top = x + this.pw / 2 > L.w - safe.topRight ? Math.max(safe.top, safe.capsuleBottom) : safe.top;
      y = stick.y - gap < top + this.ph / 2 + pad ? stick.y + gap : stick.y - gap;
    }
    L.at(Math.round(x), Math.round(y), 4, this.plate.position);
    this.plate.scale.set(this.pw * u, this.ph * u, Math.max(4, this.ph * 0.12) * u);
    this.face.opacity = a; this.sides.opacity = a; this.plate.visible = true;
  }
  private paint(id: LessonId) {
    const dev = PAD.device, dpr = this.L.dpr || 1, k = uiScale(this.L.w, this.L.h, 0.66, 2.8);
    const s = Math.max(1, Math.round(Math.max(19, 22 * k) * dpr / PIX_H)), n = BTN[id];
    const key = `${id}|${dev}|${PAD.family}|${n ? BIND.key[n][0] + BIND.pad[n][0] : ''}|${s}|${language}`;
    if (key === this.texKey) return; this.texKey = key;
    const info = COPY[id];
    const title = localize(info.title);
    const sSmall = Math.max(1, Math.round(s * 0.78));
    const cap = dev === 'key' ? (n ? keyName(BIND.key[n][0]) : 'WASD') : null;
    const holdPrefix = info.hold === 'hold' ? localize('长按') : info.hold === 'release' ? localize('松开') : '';
    const glyph = dev === 'pad' && n ? BIND.pad[n][0] : null;
    const touchPill = dev === 'touch' ? localize(info.touch) : null;

    const padX = 11 * s, padY = 6 * s, gap = 6 * s;
    const lh = (PIX_H + 2) * s, smH = (PIX_H + 2) * sSmall;
    const holdW = holdPrefix && (cap || glyph != null) ? pixW(holdPrefix) * sSmall + 4 * s : 0;
    const capW = cap ? pixW(cap) * s + 9 * s : 0;
    const gs = Math.max(1, Math.round(lh / GLYPH_H)), gw = glyph != null ? glyphArt(glyph).w * gs : 0;
    const touchW = touchPill ? pixW(touchPill) * sSmall + 8 * s : 0;
    const leadW = holdW + (capW || gw || touchW);
    const W = padX * 2 + (leadW ? leadW + gap : 0) + pixW(title) * s + 4 * s;
    const H = padY * 2 + lh + 2 * s;

    const { c, g } = canvasOf(W, H);
    // Clean, quiet Sekiro/Ghost-of-Tsushima obsidian iron plate with thin tarnished-silver border
    g.fillStyle = '#8b8374'; g.fillRect(s, 0, W - 2 * s, H); g.fillRect(0, s, W, H - 2 * s);
    g.fillStyle = '#14151b'; g.fillRect(2 * s, s, W - 4 * s, H - 2 * s); g.fillRect(s, 2 * s, W - 2 * s, H - 4 * s);
    g.fillStyle = '#242732'; g.fillRect(2 * s, s, W - 4 * s, s);

    let x = padX + 2 * s;
    const midY = H / 2;
    if (holdW && holdPrefix) {
      drawPix(g, holdPrefix, x, midY - (PIX_H * sSmall) / 2, { scale: sSmall, color: '#d8ceb8', outline: '#0b0a0c' });
      x += holdW;
    }
    if (cap) {
      const ch = lh + 2 * s;
      g.fillStyle = '#9a8e76'; g.fillRect(x + s, midY - ch / 2, capW - 2 * s, ch); g.fillRect(x, midY - ch / 2 + s, capW, ch - 2 * s);
      g.fillStyle = '#f2ead8'; g.fillRect(x + s, midY - ch / 2 + s, capW - 2 * s, ch - 3 * s);
      drawPix(g, cap, x + capW / 2, midY - (PIX_H * s) / 2, { scale: s, color: '#141210', align: 'center' });
      x += capW + gap;
    } else if (glyph != null) {
      paintGlyph(g, glyph, x, Math.round(midY - (GLYPH_H * gs) / 2), gs);
      x += gw + gap;
    } else if (touchPill) {
      const ch = smH + 3 * s;
      g.fillStyle = '#8f826a'; g.fillRect(x, midY - ch / 2, touchW, ch);
      g.fillStyle = '#25232a'; g.fillRect(x + s, midY - ch / 2 + s, touchW - 2 * s, ch - 2 * s);
      drawPix(g, touchPill, x + touchW / 2, midY - (PIX_H * sSmall) / 2, { scale: sSmall, color: '#f2ead8', align: 'center' });
      x += touchW + gap;
    }
    drawPix(g, title, x, midY - (PIX_H * s) / 2, { scale: s, color: '#f6eedc', outline: '#0b0a0c' });

    const old = this.face.map, t = new THREE.CanvasTexture(c as HTMLCanvasElement);
    t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
    this.face.map = t; this.face.needsUpdate = true; old?.dispose();
    this.pw = W / dpr; this.ph = H / dpr;
  }
}
