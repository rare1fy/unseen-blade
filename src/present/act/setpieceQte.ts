// Reusable Setpiece High-Speed QTE Chain ("高光桥段高速提示链")
// Standalone, boss- and room-agnostic module: zero knowledge of Shi Lei, temple, or any specific arena.
// Any boss setpiece passes a list of beats (timeline timestamp, real action button, window, callbacks);
// this module owns:
//   - slowing the shared setpiece/CineShot timeline clock to ~0.15x during each prompt window,
//   - real-button input capture (tap OR hold-then-release 藏锋→破势, following player rebinds via Input),
//   - wrong-key debounce (0.14s, shakes lit button without failing),
//   - 0.06s hitstop + soft white flash + gamepad rumble on hit,
//   - non-lethal chip damage callback on miss (no restart),
//   - long-press skip (no damage, no reward),
//   - crisp integer-pixel top-center diamond tally strip & fixed-radius gold countdown perimeter border
//     drawn on UiLayer text scene (strictly ABOVE CineLens letterbox bars, ZERO text, ZERO shrinking ring).
import * as THREE from 'three';
import type { UiLayer } from '../ui3d/layer';
import type { BtnName } from './input';
import { hitstop } from '../engine/clock';
import { GRADE } from '../look/post';
import { audio } from '../../audio/audio';
import { cue } from '../../audio/cues';
import { preferences } from '../../platform/preferences';
import { makeCanvas, markPersistentCanvas } from '../../platform/index';
import { uiScale, uiSafeInsets } from './uiScale';
import { paintPixelSkipRing } from './timeline';

export type SetpieceQteKind = 'tap' | 'hold_release' | 'mash';
export type SetpieceQteMode = null | 'auto' | 'miss' | 'early' | 'spare';
export type SetpieceBeatOutcome = 'pending' | 'hit' | 'miss';

export interface SetpieceQteFakeout {
  id: string;
  /** Timeline start seconds of the fakeout trap window during hold_release prep. */
  start: number;
  /** Timeline end seconds of the fakeout trap window during hold_release prep. */
  end: number;
  /** Fired once if the player releases early inside this fakeout window. */
  onEarlyRelease?: () => void;
}

export interface SetpieceQteBtnState {
  down: boolean;
  pressed: boolean;
  released: boolean;
  held: number;
}

export interface SetpieceQteInputSnap {
  b: Record<BtnName, SetpieceQteBtnState>;
  move: { x: number; y: number };
  skipHeld: boolean;
}

export interface SetpieceQteBeat {
  id: string;
  /** Shared setpiece timeline timestamp (seconds) when the beat triggers slowmo & opens the input window. */
  at: number;
  /** Optional earlier timestamp (for 'hold_release') when the button prompts holding (藏锋) before slowmo. */
  prepAt?: number;
  /** Which real action button ('attack' | 'dash' | 'jump' | 'special'). */
  btn: BtnName;
  /** 'tap' = press in window (default); 'hold_release' = hold to charge -> flash white at `at` -> release; 'mash' = rapid multi-tap until mashTarget! */
  kind?: SetpieceQteKind;
  /** Number of rapid taps required when kind === 'mash' (default 3). */
  mashTarget?: number;
  /** Accent hex color for the lit real button on this beat. */
  color: number;
  /** Real-time window duration in seconds (defaults to chain defaultWindow = 1.1s, or 1.6s on first encounter). */
  window?: number;
  /** Optional per-beat slow-motion timeline speed multiplier (e.g. 0.35 for in-motion chase prompts; defaults to opts.slowScale). */
  slowScale?: number;
  /** Optional fakeout windows during a 'hold_release' prep stage; releasing early inside one deducts missDamage and re-prompts hold. */
  fakeouts?: SetpieceQteFakeout[];
  /** Finale choice mode (ONLY for cx_hall Finale): waits on prep until held; early release resets hold with ZERO damage; skip jumps to choiceSkipTo; releasing in window = Cut (onHit), holding past window = Spare (onMiss, ZERO damage). */
  choiceMode?: boolean;
  /** Timeline timestamp (s) that long-press skip jumps to in choiceMode (typically beat.at - 0.50). */
  choiceSkipTo?: number;
  /** Fired in choiceMode whenever the player places or lifts their hand on/off the hilt during prep. */
  onHoldStateChange?: (holding: boolean, wasEarlyRelease: boolean) => void;
  /** Fired every frame during choiceMode active window with real elapsed & total window seconds. */
  onChoiceWindowProgress?: (winElapsed: number, winDur: number) => void;
  /** Fired once when entering prep phase (if prepAt is defined). */
  onPrep?: () => void;
  /** Fired once when the beat opens its slowmo window. */
  onEnter?: () => void;
  /** Fired every frame during prep/active hold with hold progress 0..1 and whether release-now white flash is live. */
  onHoldProgress?: (charge: number, readyToRelease: boolean) => void;
  /** Fired on each intermediate/final tap during a 'mash' beat (step = 1..target). */
  onMashStep?: (step: number, target: number, move: { x: number; y: number }) => void;
  /** Fired once when the player hits the beat! Receives player's live move stick/WASD vector. */
  onHit?: (move: { x: number; y: number }) => void;
  /** Fired once when the window expires without hitting. */
  onMiss?: () => void;
}

export interface SetpieceQteHudState {
  /** Free running on touch devices keeps the joystick and normal action positions. */
  freeMove?: boolean;
  active: boolean;
  /** True when the skill bar should rise up (0.30s before a beat prompt through prompt end); false = retracted/hidden. */
  barShow: boolean;
  /** Which button is leading/prompted while barShow is true (used by touch layout to show ONLY that button). */
  leadBtn: BtnName | null;
  targetBtn: BtnName | null;
  accentColor: number;
  /** 1 -> 0 remaining fraction during active window; -1 during prep/idle (no countdown border). */
  remainFrac: number;
  /** True when the prompted button is in hold-to-charge mode (Beat 4). */
  holdMode: boolean;
  /** True when the prompted button is in rapid multi-tap (mash) mode. */
  mashMode: boolean;
  /** Current completed taps inside a 'mash' beat. */
  mashCount: number;
  /** Total required taps for a 'mash' beat. */
  mashTarget: number;
  /** 0..1 bottom-to-top gold fill on the prompted button (藏锋 or 连击槽). */
  charge: number;
  /** True when the button should flash pure white ("release now" / 破势). */
  flashWhite: boolean;
  /** Incremented whenever a wrong action key is pressed during a window (shakes lit button). */
  wrongPulse: number;
  /** Incremented whenever a beat is hit (kicks lit button). */
  hitPulse: number;
  /** >0 right after a miss so the hero's HP bar briefly flashes in and retracts. */
  hpFlashT: number;
  /** 0..1 long-press skip progress. */
  skipFrac: number;
  /** True when running in cinema-minimal mode (hides dock bar, other action buttons, and diamond tally; shows only target prompt at prep & release). */
  minimalPrompt?: boolean;
}

export interface SetpieceBranchPromptState {
  active: boolean;
  selected: 'left' | 'right';
  remainFrac: number;
  leftTitle: string;
  leftSub: string;
  rightTitle: string;
  rightSub: string;
}

export interface SetpieceQteResult {
  hits: number;
  total: number;
  skipped: boolean;
  outcomes: SetpieceBeatOutcome[];
  earlyReleases?: number;
}

export interface SetpieceQteStartOpts {
  /** Save preference key so first encounter widens window from 1.1s -> 1.6s. */
  seenKey?: string;
  /** Timeline clock speed during an open beat window (default 0.15). */
  slowScale?: number;
  /** Hitstop freeze duration in real seconds on a successful beat hit (default 0.06). */
  hitstopDur?: number;
  /** Default real-time window duration in seconds (default 1.1). */
  defaultWindow?: number;
  /** First-encounter real-time window duration in seconds (default 1.6). */
  firstWindow?: number;
  /** Real seconds of holding skip input required to skip the setpiece (default 0.72). */
  skipHoldDur?: number;
  /** Minimum timeline seconds before skip hold is accepted (default 0.45). */
  skipAfter?: number;
  /** Damage inflicted on miss (default 6; host ensures hero keeps >= 1 HP). */
  missDamage?: number;
  /** Cinema-minimal prompt mode: hides full button dock & diamond tally; shows only target button for 1.5s at prepAt and again at release window (default false). */
  minimalPrompt?: boolean;
  /** Gamepad / device vibration callback. */
  onVibrate?: (level: 'light' | 'medium' | 'heavy') => void;
  /** Called on miss so host applies non-lethal HP chip + flask hit animation. */
  onMissDamage?: (dmg: number) => void;
  /** Called once when chain finishes (natural completion or skip). */
  onComplete?: (res: SetpieceQteResult) => void;
}

export interface SetpieceQteStepOut {
  /** Scaled dt to advance the shared setpiece/CineShot timeline clock this frame. */
  simDt: number;
  /** True if long-press skip completed this frame. */
  skipped: boolean;
  /** Current audio/visual slowmo factor 0..1. */
  slowK: number;
  /** Non-undefined when choiceMode long-press skip jumps the timeline straight to just before the choice beat. */
  jumpToT?: number;
}

const ACTION_BTNS: readonly BtnName[] = ['attack', 'dash', 'jump', 'special'];
const WRONG_DEBOUNCE = 0.14;
const PREF_PREFIX = 'ub.sqte.';

/** Crisp integer-pixel sculpted diamond tally notch (matches qte.ts Chain Parry visual language, zero text). */
function drawPixDiamond(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  rim: string,
  hi?: string,
  dark?: string,
) {
  cx = Math.round(cx);
  cy = Math.round(cy);
  r = Math.max(2, Math.round(r));
  for (let dy = -r - 1; dy <= r + 1; dy++) {
    const span = (r + 1) - Math.abs(dy);
    g.fillStyle = '#0c070a';
    g.fillRect(cx - span, cy + dy, span * 2 + 1, 1);
  }
  for (let dy = -r; dy <= r; dy++) {
    const span = r - Math.abs(dy);
    g.fillStyle = rim;
    g.fillRect(cx - span, cy + dy, span * 2 + 1, 1);
  }
  for (let dy = -(r - 1); dy <= r - 1; dy++) {
    const span = (r - 1) - Math.abs(dy);
    g.fillStyle = hi && dy <= -Math.floor(r * 0.22) ? hi : (dark && dy >= Math.floor(r * 0.35) ? dark : fill);
    g.fillRect(cx - span, cy + dy, span * 2 + 1, 1);
  }
  if (r >= 6 && hi) {
    g.fillStyle = '#fffaf0';
    g.fillRect(cx - 2, cy - Math.floor(r * 0.45), 2, 2);
  }
}

/** Build ordered pixel points along an octagonal perimeter on a 64x64 grid starting at 12 o'clock clockwise. */
function buildOctagonPerimeter(cx: number, cy: number, r: number): Array<[number, number]> {
  const c = Math.round(r * 0.414); // regular octagon vertex offset: tan(pi/8) ≈ 0.414
  const verts: Array<[number, number]> = [
    [cx, cy - r],          // 12 o'clock start
    [cx + c, cy - r],
    [cx + r, cy - c],
    [cx + r, cy + c],
    [cx + c, cy + r],
    [cx - c, cy + r],
    [cx - r, cy + c],
    [cx - r, cy - c],
    [cx - c, cy - r],
    [cx, cy - r],          // close loop
  ];
  const pts: Array<[number, number]> = [];
  for (let s = 0; s < verts.length - 1; s++) {
    const [x0, y0] = verts[s];
    const [x1, y1] = verts[s + 1];
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i < steps; i++) {
      const u = i / Math.max(1, steps);
      pts.push([Math.round(x0 + (x1 - x0) * u), Math.round(y0 + (y1 - y0) * u)]);
    }
  }
  return pts;
}

const OCT_PTS = buildOctagonPerimeter(32, 32, 27);

interface PixPlane {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  mesh: THREE.Mesh;
  w: number;
  h: number;
}

export class SetpieceQteChain {
  active = false;
  debugMode: SetpieceQteMode = null;

  private beats: SetpieceQteBeat[] = [];
  private outcomes: SetpieceBeatOutcome[] = [];
  private opts: Required<Omit<SetpieceQteStartOpts, 'seenKey' | 'onVibrate' | 'onMissDamage' | 'onComplete'>> & Pick<SetpieceQteStartOpts, 'seenKey' | 'onVibrate' | 'onMissDamage' | 'onComplete'> = {
    slowScale: 0.15,
    hitstopDur: 0.06,
    defaultWindow: 1.1,
    firstWindow: 1.6,
    skipHoldDur: 0.72,
    skipAfter: 0.45,
    missDamage: 6,
    minimalPrompt: false,
  };
  private isFirstEncounter = false;
  private idx = 0;
  private stage: 'idle' | 'prep' | 'active' = 'idle';
  private prepElapsed = 0;
  private prepHeldElapsed = 0;
  private reholdCueT = 0;
  private winElapsed = 0;
  private winDur = 1.1;
  private hitstopLeft = 0;
  private slowK = 0;
  private wrongCd = 0;
  private wrongPulse = 0;
  private hitPulse = 0;
  private hpFlashT = 0;
  private skipHoldT = 0;
  private lastTimelineT = 0;

  // Hold-release & multi-tap mash tracking
  private charge = 0;
  private holdEngaged = false;
  private readyToRelease = false;
  private mashCount = 0;
  private mashFlashT = 0;
  private triggeredFakeouts = new Set<string>();
  private earlyReleaseCount = 0;
  private fakeoutReholdCd = 0;
  /** Prevents a button still held down from the previous beat (e.g. Beat 3 Attack) from counting as Beat 4's fresh hold. */
  private mustRelease: Partial<Record<BtnName, boolean>> = {};
  private preHeld: Partial<Record<BtnName, boolean>> = {};

  // Crisp integer-pixel overlay planes on L.text.scene (drawn ABOVE CineLens letterbox bars!)
  private diamondPlane: PixPlane | null = null;
  private diamondKey = '';
  private timerPlane: PixPlane | null = null;
  private timerKey = '';
  private branchPlane: PixPlane | null = null;
  private branchKey = '';
  private branchPrompt: SetpieceBranchPromptState | null = null;
  private skipMesh: THREE.Mesh | null = null;
  private skipCanvas: HTMLCanvasElement | null = null;
  private skipTex: THREE.CanvasTexture | null = null;
  private skipStep = -1;

  constructor(private L: UiLayer) {}

  get slowAmount(): number {
    return this.slowK;
  }

  setBranchPrompt(p: SetpieceBranchPromptState | null) {
    this.branchPrompt = p;
  }

  setDebugMode(mode: SetpieceQteMode) {
    this.debugMode = mode;
  }

  start(beats: SetpieceQteBeat[], opts: SetpieceQteStartOpts = {}) {
    this.beats = beats;
    this.outcomes = beats.map(() => 'pending');
    this.opts = {
      seenKey: opts.seenKey,
      slowScale: opts.slowScale ?? 0.15,
      hitstopDur: opts.hitstopDur ?? 0.06,
      defaultWindow: opts.defaultWindow ?? 1.1,
      firstWindow: opts.firstWindow ?? 1.6,
      skipHoldDur: opts.skipHoldDur ?? 0.72,
      skipAfter: opts.skipAfter ?? 0.45,
      missDamage: opts.missDamage ?? 6,
      minimalPrompt: opts.minimalPrompt ?? false,
      onVibrate: opts.onVibrate,
      onMissDamage: opts.onMissDamage,
      onComplete: opts.onComplete,
    };
    this.isFirstEncounter = opts.seenKey ? preferences.get(PREF_PREFIX + opts.seenKey) !== '1' : false;
    this.active = beats.length > 0;
    this.idx = 0;
    this.stage = 'idle';
    this.prepElapsed = 0;
    this.prepHeldElapsed = 0;
    this.reholdCueT = 0;
    this.winElapsed = 0;
    this.winDur = this.isFirstEncounter ? this.opts.firstWindow : this.opts.defaultWindow;
    this.hitstopLeft = 0;
    this.slowK = 0;
    this.wrongCd = 0;
    this.wrongPulse = 0;
    this.hitPulse = 0;
    this.hpFlashT = 0;
    this.skipHoldT = 0;
    this.lastTimelineT = 0;
    this.charge = 0;
    this.holdEngaged = false;
    this.readyToRelease = false;
    this.mashCount = 0;
    this.mashFlashT = 0;
    this.triggeredFakeouts.clear();
    this.earlyReleaseCount = 0;
    this.fakeoutReholdCd = 0;
    this.mustRelease = {};
    this.preHeld = {};
    this.diamondKey = '';
    this.timerKey = '';
    this.skipStep = -1;
    audio.slowBand(0);
    audio.setSetpieceSlowRate(1);
  }

  /** Stop cleanly (room exit / dispose) without awarding or damaging. */
  stop() {
    this.active = false;
    this.stage = 'idle';
    this.slowK = 0;
    this.hitstopLeft = 0;
    this.hpFlashT = 0;
    this.skipHoldT = 0;
    this.lastTimelineT = 0;
    audio.slowBand(0);
    audio.setSetpieceSlowRate(1);
    audio.hum(0);
    this.hideOverlays();
  }

  /** Finish the chain naturally at the end of the setpiece (fires onComplete once & marks first-encounter seen). */
  finish(skipped = false): SetpieceQteResult {
    const res: SetpieceQteResult = {
      hits: this.outcomes.filter(o => o === 'hit').length,
      total: this.outcomes.length,
      skipped,
      outcomes: this.outcomes.slice(),
      earlyReleases: this.earlyReleaseCount,
    };
    if (!skipped && this.opts.seenKey && this.outcomes.length > 0) {
      preferences.set(PREF_PREFIX + this.opts.seenKey, '1');
    }
    const cb = this.opts.onComplete;
    this.opts.onComplete = undefined;
    this.stop();
    cb?.(res);
    return res;
  }

  getResult(): SetpieceQteResult {
    return {
      hits: this.outcomes.filter(o => o === 'hit').length,
      total: this.outcomes.length,
      skipped: false,
      outcomes: this.outcomes.slice(),
      earlyReleases: this.earlyReleaseCount,
    };
  }

  /** Expose HUD spotlight state for ActHud & IronBtn. */
  hudState(): SetpieceQteHudState {
    const beat = this.idx < this.beats.length ? this.beats[this.idx] : null;
    const prompted = !!(this.active && beat && (this.stage === 'prep' || this.stage === 'active'));
    const promptStart = beat ? (beat.prepAt ?? beat.at) : 9999;
    const minimal = !!this.opts.minimalPrompt;
    const inLead = !minimal && !!(this.active && beat && this.stage === 'idle' && this.lastTimelineT >= promptStart - 0.18);
    const minimalVisible = !!(this.active && beat && (
      this.stage === 'active'
      || (this.stage === 'prep' && (
        beat.choiceMode
          ? (!this.holdEngaged || this.prepHeldElapsed < 1.35 || this.reholdCueT > 0)
          : (this.prepElapsed < 1.50 || this.reholdCueT > 0)
      ))
    ));
    const barShow = minimal ? minimalVisible : (prompted || inLead);
    const kind: SetpieceQteKind = beat?.kind ?? 'tap';
    const isMash = !!prompted && kind === 'mash';
    const mashTarget = isMash ? Math.max(2, beat?.mashTarget ?? 3) : 0;
    return {
      active: this.active,
      barShow,
      leadBtn: barShow && beat ? beat.btn : null,
      targetBtn: (minimal ? minimalVisible : prompted) && beat ? beat.btn : null,
      accentColor: barShow && beat ? beat.color : 0xffe070,
      remainFrac: this.active && this.stage === 'active' ? Math.max(0, 1 - this.winElapsed / Math.max(0.05, this.winDur)) : -1,
      holdMode: !!prompted && kind === 'hold_release',
      mashMode: isMash,
      mashCount: isMash ? this.mashCount : 0,
      mashTarget,
      charge: prompted ? this.charge : 0,
      flashWhite: !!prompted && this.stage === 'active' && (
        (kind === 'hold_release' && this.readyToRelease)
        || (isMash && this.mashFlashT > 0)
      ),
      wrongPulse: this.wrongPulse,
      hitPulse: this.hitPulse,
      hpFlashT: this.hpFlashT,
      skipFrac: this.active ? Math.min(1, this.skipHoldT / Math.max(0.1, this.opts.skipHoldDur)) : 0,
      minimalPrompt: minimal,
    };
  }

  /** Advance QTE chain on real time & compute scaled dt for the shared setpiece/CineShot timeline! */
  step(realDt: number, timelineT: number, snap: SetpieceQteInputSnap): SetpieceQteStepOut {
    const rdt = Math.min(0.05, Math.max(0, realDt));
    this.lastTimelineT = timelineT;
    if (this.hpFlashT > 0) this.hpFlashT = Math.max(0, this.hpFlashT - rdt);
    if (!this.active) return { simDt: rdt, skipped: false, slowK: 0 };

    // 1. Long-press skip (choiceMode jumps to just before "叮" keeping the choice intact; other setpieces finish skipped)
    const activeBeatForSkip = this.idx < this.beats.length ? this.beats[this.idx] : null;
    if (activeBeatForSkip?.choiceMode) {
      const skipTarget = activeBeatForSkip.choiceSkipTo ?? Math.max(0, activeBeatForSkip.at - 0.50);
      if (snap.skipHeld && timelineT >= this.opts.skipAfter && timelineT < skipTarget - 0.05) {
        this.skipHoldT += rdt;
        if (this.skipHoldT >= this.opts.skipHoldDur) {
          this.skipHoldT = 0;
          this.reholdCueT = 1.8;
          this.stage = 'prep';
          this.prepHeldElapsed = 0;
          return { simDt: 0, skipped: false, slowK: 0, jumpToT: skipTarget };
        }
      } else {
        this.skipHoldT = Math.max(0, this.skipHoldT - rdt * 3.0);
      }
    } else if (snap.skipHeld && timelineT >= this.opts.skipAfter) {
      this.skipHoldT += rdt;
      if (this.skipHoldT >= this.opts.skipHoldDur) {
        this.finish(true);
        return { simDt: 0, skipped: true, slowK: 0 };
      }
    } else {
      this.skipHoldT = Math.max(0, this.skipHoldT - rdt * 3.0);
    }

    // 2. Release-gate bookkeeping: clear mustRelease once the player actually lifts the previous beat's button;
    //    track fresh pre-holds (e.g. holding Attack before 8.0s after releasing Beat 3 Attack).
    for (const n of ACTION_BTNS) {
      const bs = snap.b[n];
      if (this.mustRelease[n]) {
        if (!bs.down) this.mustRelease[n] = false;
      } else if (bs.down) {
        this.preHeld[n] = true;
      } else {
        this.preHeld[n] = false;
      }
    }

    if (this.wrongCd > 0) this.wrongCd = Math.max(0, this.wrongCd - rdt);
    if (this.mashFlashT > 0) this.mashFlashT = Math.max(0, this.mashFlashT - rdt);
    if (this.fakeoutReholdCd > 0) this.fakeoutReholdCd = Math.max(0, this.fakeoutReholdCd - rdt);
    if (this.reholdCueT > 0) this.reholdCueT = Math.max(0, this.reholdCueT - rdt);

    // 3. Post-hit crisp 0.06s hitstop freeze (shared clock holds at 0!)
    if (this.hitstopLeft > 0) {
      this.hitstopLeft = Math.max(0, this.hitstopLeft - rdt);
      this.slowK = 0;
      audio.slowBand(0);
      audio.setSetpieceSlowRate(1);
      return { simDt: 0, skipped: false, slowK: 0 };
    }

    const beat = this.idx < this.beats.length ? this.beats[this.idx] : null;
    if (!beat) {
      this.slowK = Math.max(0, this.slowK - rdt * 12);
      audio.slowBand(this.slowK);
      audio.setSetpieceSlowRate(1 - 0.5 * this.slowK);
      return { simDt: rdt, skipped: false, slowK: this.slowK };
    }

    const kind: SetpieceQteKind = beat.kind ?? 'tap';
    const isAuto = this.debugMode === 'auto';
    const isMiss = this.debugMode === 'miss';
    const isEarly = this.debugMode === 'early';
    const isSpare = this.debugMode === 'spare';

    // 4. Enter prep stage (for 'hold_release' Beat 4 at prepAt)
    if (this.stage === 'idle' && beat.prepAt != null && timelineT >= beat.prepAt && timelineT < beat.at) {
      this.stage = 'prep';
      this.prepElapsed = 0;
      this.prepHeldElapsed = 0;
      this.reholdCueT = 0;
      this.charge = 0;
      this.holdEngaged = false;
      this.readyToRelease = false;
      beat.onPrep?.();
    }

    // 5. Update prep stage
    if (this.stage === 'prep') {
      this.prepElapsed += rdt;
      const bs = snap.b[beat.btn];
      const canHold = !this.mustRelease[beat.btn];
      const fakeouts = beat.fakeouts;

      if (beat.choiceMode) {
        // Choice mode: waits on prep until held; releasing before "叮" drops hand off hilt & re-prompts with ZERO damage!
        const wasHolding = this.holdEngaged;
        let holding = false;
        if (isAuto || isSpare) {
          holding = true;
        } else if (isEarly) {
          const fkDue = fakeouts?.find(fk => !this.triggeredFakeouts.has(fk.id) && timelineT >= fk.start + 0.22 && timelineT <= fk.end);
          if (fkDue) {
            this.triggeredFakeouts.add(fkDue.id);
            this.fakeoutReholdCd = 0.65;
            holding = false;
          } else if (this.fakeoutReholdCd > 0) {
            holding = false;
          } else {
            holding = true;
          }
        } else {
          holding = canHold && (bs.down || !!this.preHeld[beat.btn]);
        }

        if (holding) {
          if (!wasHolding) {
            this.holdEngaged = true;
            this.prepHeldElapsed = 0;
            beat.onHoldStateChange?.(true, false);
          }
          this.prepHeldElapsed += rdt;
          this.charge = Math.min(1, this.charge + rdt / 0.28);
          beat.onHoldProgress?.(this.charge, false);
        } else {
          if (wasHolding) {
            this.holdEngaged = false;
            this.charge = 0;
            this.earlyReleaseCount++;
            this.reholdCueT = 1.8;
            beat.onHoldStateChange?.(false, true);
          } else {
            this.charge = Math.max(0, this.charge - rdt * 3.5);
          }
          beat.onHoldProgress?.(this.charge, false);
          // Pause timeline progression while waiting for player to hold or re-hold (snow & wind keep moving in real time!)
          return { simDt: 0, skipped: false, slowK: 0 };
        }
      } else {
        const fireEarly = (fk: SetpieceQteFakeout) => {
          this.triggeredFakeouts.add(fk.id);
          this.earlyReleaseCount++;
          this.holdEngaged = false;
          this.charge = 0;
          this.wrongPulse++;
          this.hpFlashT = 1.55;
          this.fakeoutReholdCd = 0.45;
          this.reholdCueT = 1.15;
          this.opts.onVibrate?.('light');
          this.opts.onMissDamage?.(this.opts.missDamage);
          fk.onEarlyRelease?.();
        };

        if (fakeouts && fakeouts.length > 0 && (isMiss || isEarly)) {
          const fkDue = fakeouts.find(fk => !this.triggeredFakeouts.has(fk.id) && timelineT >= fk.start + 0.30 && timelineT <= fk.end);
          if (fkDue) {
            fireEarly(fkDue);
          } else if (this.fakeoutReholdCd > 0) {
            this.holdEngaged = false;
            this.charge = 0;
          } else {
            this.holdEngaged = true;
            this.charge = Math.min(1, this.charge + rdt / 0.28);
          }
        } else {
          const wasHolding = this.holdEngaged;
          const holding = isAuto || (!isMiss && canHold && (bs.down || !!this.preHeld[beat.btn]));
          if (holding) {
            this.holdEngaged = true;
            this.charge = Math.min(1, this.charge + rdt / 0.28);
          } else {
            if (wasHolding && fakeouts && fakeouts.length > 0) {
              const fkHit = fakeouts.find(fk => !this.triggeredFakeouts.has(fk.id) && timelineT >= fk.start && timelineT <= fk.end);
              if (fkHit) {
                fireEarly(fkHit);
              } else {
                this.holdEngaged = false;
                this.charge = Math.max(0, this.charge - rdt * 3.5);
              }
            } else {
              this.holdEngaged = false;
              this.charge = Math.max(0, this.charge - rdt * 3.5);
            }
          }
        }
        beat.onHoldProgress?.(this.charge, false);
      }
    }

    // 6. Enter active slowmo window when timeline reaches beat.at!
    if (this.stage !== 'active' && timelineT >= beat.at) {
      const wasPrep = this.stage === 'prep';
      this.stage = 'active';
      this.winElapsed = 0;
      this.winDur = beat.window ?? (this.isFirstEncounter ? this.opts.firstWindow : this.opts.defaultWindow);
      if (!wasPrep) {
        this.charge = 0;
        this.holdEngaged = false;
        this.readyToRelease = false;
        this.mashCount = 0;
        this.mashFlashT = 0;
      }
      if (kind === 'hold_release') {
        const bs = snap.b[beat.btn];
        const canHold = !this.mustRelease[beat.btn];
        if (isAuto || isEarly || isSpare || (!isMiss && canHold && (this.holdEngaged || bs.down || !!this.preHeld[beat.btn]))) {
          this.holdEngaged = true;
          this.charge = Math.max(this.charge, 0.72);
          this.readyToRelease = true;
        }
      }
      beat.onEnter?.();
    }

    // 7. Process active slowmo window
    if (this.stage === 'active') {
      this.winElapsed += rdt;
      this.slowK = Math.min(1, this.slowK + rdt * 16);
      audio.slowBand(this.slowK);
      audio.setSetpieceSlowRate(1 - 0.5 * this.slowK);

      const bs = snap.b[beat.btn];
      let hitNow = false;
      let moveVec = { x: snap.move.x, y: snap.move.y };

      if (kind === 'tap') {
        if (isAuto) {
          if (this.winElapsed >= Math.min(0.24, this.winDur * 0.36)) {
            hitNow = true;
            moveVec = { x: 1, y: 0 };
          }
        } else if (!isMiss) {
          if (bs.pressed) {
            hitNow = true;
          } else if (this.wrongCd <= 0) {
            const wrong = ACTION_BTNS.some(n => n !== beat.btn && snap.b[n].pressed);
            if (wrong) {
              this.wrongCd = WRONG_DEBOUNCE;
              this.wrongPulse++;
              cue('deny', 0.45);
            }
          }
        }
      } else if (kind === 'mash') {
        const target = Math.max(2, beat.mashTarget ?? 3);
        let tapNow = false;
        if (isAuto) {
          const stepGap = Math.min(0.16, (this.winDur * 0.56) / target);
          const nextAt = 0.12 + this.mashCount * stepGap;
          if (this.winElapsed >= nextAt) {
            tapNow = true;
            moveVec = { x: 1, y: 0 };
          }
        } else if (!isMiss) {
          if (bs.pressed) {
            tapNow = true;
          } else if (this.wrongCd <= 0) {
            const wrong = ACTION_BTNS.some(n => n !== beat.btn && snap.b[n].pressed);
            if (wrong) {
              this.wrongCd = WRONG_DEBOUNCE;
              this.wrongPulse++;
              cue('deny', 0.45);
            }
          }
        }
        if (tapNow) {
          this.mashCount++;
          this.charge = Math.min(1, this.mashCount / target);
          this.mashFlashT = 0.08;
          this.hitPulse++;
          this.opts.onVibrate?.('light');
          beat.onMashStep?.(this.mashCount, target, moveVec);
          if (this.mashCount >= target) {
            hitNow = true;
          }
        }
      } else {
        // 'hold_release': hold to charge (藏锋) -> button flashes white -> release to 破势!
        if (beat.choiceMode) {
          beat.onChoiceWindowProgress?.(this.winElapsed, this.winDur);
        }
        if (isAuto || isEarly) {
          this.holdEngaged = true;
          this.charge = 1;
          this.readyToRelease = true;
          beat.onHoldProgress?.(1, true);
          if (this.winElapsed >= 0.34) hitNow = true;
        } else if (isSpare || isMiss) {
          // debug 'spare'/'miss': keep holding past the full window without releasing
          this.holdEngaged = true;
          this.charge = 1;
          this.readyToRelease = beat.choiceMode ? true : this.winElapsed >= 0.25;
          beat.onHoldProgress?.(this.charge, this.readyToRelease);
        } else {
          const canHold = !this.mustRelease[beat.btn];
          if (this.readyToRelease) {
            this.charge = 1;
            beat.onHoldProgress?.(1, true);
            if (bs.released || !bs.down) {
              hitNow = true;
            }
          } else if (canHold && bs.down) {
            this.holdEngaged = true;
            this.charge = Math.min(1, this.charge + rdt / 0.16);
            if (this.charge >= 0.92) {
              this.charge = 1;
              this.readyToRelease = true;
            }
            beat.onHoldProgress?.(this.charge, this.readyToRelease);
          } else {
            this.holdEngaged = false;
            this.charge = Math.max(0, this.charge - rdt * 4.0);
            beat.onHoldProgress?.(this.charge, false);
            if (this.wrongCd <= 0 && !beat.choiceMode) {
              const wrong = ACTION_BTNS.some(n => n !== beat.btn && snap.b[n].pressed);
              if (wrong) {
                this.wrongCd = WRONG_DEBOUNCE;
                this.wrongPulse++;
                cue('deny', 0.45);
              }
            }
          }
        }
      }

      if (hitNow) {
        this.outcomes[this.idx] = 'hit';
        this.hitPulse++;
        // If player is still holding this button on hit (e.g. Beat 3 Attack), require release before Beat 4 Attack counts!
        if (bs.down) this.mustRelease[beat.btn] = true;
        this.preHeld[beat.btn] = false;
        this.idx++;
        this.stage = 'idle';
        this.charge = 0;
        this.holdEngaged = false;
        this.readyToRelease = false;
        this.mashCount = 0;
        this.mashFlashT = 0;
        this.slowK = 0;
        audio.slowBand(0);
        audio.setSetpieceSlowRate(1);
        this.hitstopLeft = this.opts.hitstopDur;
        if (this.opts.hitstopDur > 0) hitstop(this.opts.hitstopDur);
        const isClimax = kind === 'hold_release';
        // Crisp restrained micro-flash (NEVER a milky 0.42 grey-white screen wash!)
        GRADE.flashCol.setHex(isClimax ? 0xfff4d8 : 0xeef6ff);
        GRADE.flash = Math.max(GRADE.flash, isClimax ? 0.06 : 0.04);
        this.opts.onVibrate?.(isClimax ? 'heavy' : 'medium');
        beat.onHit?.(moveVec);
        // Immediate hitstop starts this frame when hitstopDur > 0; when hitstopDur === 0 (fluid chase QTE), resume 1.0x immediately with ZERO frozen frames!
        return { simDt: this.opts.hitstopDur > 0 ? 0 : rdt, skipped: false, slowK: 0 };
      }

      if (this.winElapsed >= this.winDur) {
        this.outcomes[this.idx] = 'miss';
        this.idx++;
        this.stage = 'idle';
        this.charge = 0;
        this.holdEngaged = false;
        this.readyToRelease = false;
        this.mashCount = 0;
        this.mashFlashT = 0;
        this.slowK = 0;
        audio.slowBand(0);
        audio.setSetpieceSlowRate(1);
        if (!beat.choiceMode) {
          this.hpFlashT = 1.55;
          this.opts.onVibrate?.('light');
          this.opts.onMissDamage?.(this.opts.missDamage);
        }
        beat.onMiss?.();
        return { simDt: rdt, skipped: false, slowK: 0 };
      }

      const beatSlow = beat.choiceMode && this.winElapsed >= 0.85 ? 0 : (beat.slowScale ?? this.opts.slowScale);
      return { simDt: rdt * beatSlow, skipped: false, slowK: this.slowK };
    }

    this.slowK = Math.max(0, this.slowK - rdt * 14);
    audio.slowBand(this.slowK);
    audio.setSetpieceSlowRate(1 - 0.5 * this.slowK);
    return { simDt: rdt, skipped: false, slowK: this.slowK };
  }

  // ------------------------------------------------------------------ Crisp Integer-Pixel Overlays (ABOVE CineLens Letterbox!)
  private ensurePlane(cur: PixPlane | null, w: number, h: number, renderOrder: number): PixPlane {
    if (cur && cur.w === w && cur.h === h) return cur;
    if (cur) {
      cur.mesh.parent?.remove(cur.mesh);
      cur.mesh.geometry.dispose();
      cur.tex.dispose();
      (cur.mesh.material as THREE.Material).dispose();
    }
    const canvas = markPersistentCanvas(makeCanvas(w, h) as HTMLCanvasElement);
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    mesh.renderOrder = renderOrder;
    mesh.visible = false;
    this.L.text.scene.add(mesh);
    return { canvas, ctx, tex, mesh, w, h };
  }

  private placePlane(p: PixPlane, cx: number, cy: number, cssW: number, cssH: number) {
    const dpr = this.L.dpr || 1;
    p.mesh.scale.set(cssW, cssH, 1);
    p.mesh.position.set(Math.round(cx * dpr) / dpr, -Math.round(cy * dpr) / dpr, 0);
    p.mesh.visible = true;
  }

  hideOverlays() {
    if (this.diamondPlane) this.diamondPlane.mesh.visible = false;
    if (this.timerPlane) this.timerPlane.mesh.visible = false;
    if (this.branchPlane) this.branchPlane.mesh.visible = false;
    if (this.skipMesh) this.skipMesh.visible = false;
  }

  /** Paint and place the top-center 4-diamond tally strip, the lit button's gold countdown border, and the skip ring.
   *  Must be called AFTER ActHud.update() so button anchors (x, y, size) are up to date! */
  renderOverlay(btnAnchors: Record<BtnName, { x: number; y: number; size: number }>) {
    if (!this.active) {
      this.hideOverlays();
      return;
    }
    const L = this.L;
    const safe = uiSafeInsets(L.w, L.h);
    const k = uiScale(L.w, L.h, 0.72, 2.4);

    // 1. Top-center row of sculpted pixel diamonds (drawn strictly ABOVE top cinema letterbox bar, ZERO text!; hidden in minimalPrompt mode!)
    const n = this.outcomes.length;
    if (n > 0 && !this.opts.minimalPrompt) {
      const gap = n > 6 ? 20 : 26;
      const dr = n > 6 ? 6 : 8;
      const W = Math.max(120, n * (gap + 4) + 22);
      const H = 28;
      const dp = this.diamondPlane = this.ensurePlane(this.diamondPlane, W, H, 62);
      const curIdx = this.stage === 'prep' || this.stage === 'active' ? this.idx : -1;
      const hot = this.stage === 'active';
      const key = `${n}|${curIdx}|${hot ? 1 : 0}|${this.mashCount}|${this.outcomes.join(',')}`;
      if (key !== this.diamondKey || !dp.mesh.visible) {
        this.diamondKey = key;
        const g = dp.ctx;
        g.clearRect(0, 0, W, H);
        const startX = W * 0.5 - ((n - 1) * gap) * 0.5;
        const cy = Math.round(H * 0.5);
        for (let i = 0; i < n; i++) {
          const nx = Math.round(startX + i * gap);
          const st = this.outcomes[i];
          if (st === 'hit') {
            // Hit: gleaming forged gold
            drawPixDiamond(g, nx, cy, dr, '#e8b63e', '#fff6c4', '#ffffff', '#946218');
          } else if (st === 'miss') {
            // Missed: dark dull iron
            drawPixDiamond(g, nx, cy, Math.max(5, dr - 1), '#2d272c', '#5e5258', '#443a40', '#161216');
          } else if (i === curIdx) {
            // Current beat: bright white-gold (slightly larger when active)
            drawPixDiamond(g, nx, cy, hot ? dr + 1 : dr, '#fff2c2', '#ffffff', '#ffffff', '#d8b256');
          } else {
            // Upcoming pending: quiet dark slate-iron
            drawPixDiamond(g, nx, cy, Math.max(5, dr - 1), '#1f2330', '#5a6278', '#333a4e', '#10121a');
          }
        }
        dp.tex.needsUpdate = true;
      }
      const scale = Math.max(1.0, k * 1.15);
      // Sit squarely inside the top 7.5% cinema black bar (visually framed ON TOP of the letterbox!)
      const topBarH = L.h * 0.075;
      const topY = Math.max(safe.top + 16, Math.round(topBarH * 0.52));
      this.placePlane(dp, L.w * 0.5, topY, Math.round(W * scale), Math.round(H * scale));
    } else if (this.diamondPlane) {
      this.diamondPlane.mesh.visible = false;
    }

    // 2. Fixed-radius gold countdown border wrapping the lit real button (shows remaining window time, NEVER shrinks!)
    const st = this.hudState();
    if (st.targetBtn && st.remainFrac >= 0) {
      const anchor = btnAnchors[st.targetBtn];
      const tp = this.timerPlane = this.ensurePlane(this.timerPlane, 64, 64, 63);
      const steps = Math.max(0, Math.min(OCT_PTS.length, Math.round(st.remainFrac * OCT_PTS.length)));
      const tKey = `${steps}|${st.flashWhite ? 1 : 0}|${st.mashMode ? st.mashCount : -1}|${st.mashTarget}`;
      if (tKey !== this.timerKey || !tp.mesh.visible) {
        this.timerKey = tKey;
        const g = tp.ctx;
        g.clearRect(0, 0, 64, 64);
        // Subtle dark iron perimeter backing track
        g.fillStyle = 'rgba(12, 8, 12, 0.72)';
        for (let i = 0; i < OCT_PTS.length; i++) {
          const [px, py] = OCT_PTS[i];
          g.fillRect(px - 2, py - 2, 5, 5);
        }
        g.fillStyle = '#362e36';
        for (let i = 0; i < OCT_PTS.length; i++) {
          const [px, py] = OCT_PTS[i];
          g.fillRect(px - 1, py - 1, 3, 3);
        }
        // Remaining gold perimeter arc (clockwise from 12 o'clock; pure white flash when Beat 4 is ready to release or on mash tap!)
        const mainCol = st.flashWhite ? '#ffffff' : '#ffe078';
        const tipCol = '#ffffff';
        const bodyCol = st.flashWhite ? '#fff8d8' : '#e8b038';
        for (let i = 0; i < steps; i++) {
          const [px, py] = OCT_PTS[i];
          const isHead = i >= steps - 4;
          g.fillStyle = isHead ? tipCol : (i % 2 === 0 ? mainCol : bodyCol);
          g.fillRect(px - 1, py - 1, 3, 3);
        }
        // Rapid multi-tap ('mash') pip row across top rim (ZERO text — unmistakably signals rapid repeated presses!)
        if (st.mashMode && st.mashTarget > 1) {
          const mGap = st.mashTarget > 4 ? 10 : 12;
          const mX0 = 32 - ((st.mashTarget - 1) * mGap) * 0.5;
          for (let i = 0; i < st.mashTarget; i++) {
            const filled = i < st.mashCount;
            drawPixDiamond(
              g,
              mX0 + i * mGap,
              5,
              filled ? 4 : 3,
              filled ? '#ffe26a' : '#1b1d26',
              filled ? '#ffffff' : '#7a849c',
              filled ? '#ffffff' : '#353c4f',
              filled ? '#a86e18' : '#0e1016',
            );
          }
        }
        tp.tex.needsUpdate = true;
      }
      // Fixed diameter hugging the button's outer rim (1.30x button size so the octagonal gold border frames the armor plates crisply!)
      const sz = Math.round(anchor.size * 1.32);
      this.placePlane(tp, anchor.x, anchor.y, sz, sz);
    } else if (this.timerPlane) {
      this.timerPlane.mesh.visible = false;
    }

    // 2.5 Unmistakable Split-Branch Decision Prompt Overlay (Left A vs Right D wings + center countdown bar!)
    const bp = this.branchPrompt;
    if (bp && bp.active) {
      const BW = 540, BH = 86;
      const bpl = this.branchPlane = this.ensurePlane(this.branchPlane, BW, BH, 63);
      const stepQ = Math.max(0, Math.min(24, Math.round(bp.remainFrac * 24)));
      const bKey = `${bp.selected}|${stepQ}|${bp.leftTitle}|${bp.rightTitle}`;
      if (bKey !== this.branchKey || !bpl.mesh.visible) {
        this.branchKey = bKey;
        const g = bpl.ctx;
        g.clearRect(0, 0, BW, BH);
        const drawCard = (x: number, y: number, w: number, h: number, sel: boolean, accent: string, bg: string, title: string, sub: string, alignLeft: boolean) => {
          g.fillStyle = sel ? 'rgba(18, 14, 10, 0.90)' : 'rgba(12, 13, 18, 0.72)';
          g.fillRect(x, y, w, h);
          g.strokeStyle = sel ? accent : 'rgba(140, 148, 168, 0.45)';
          g.lineWidth = sel ? 3 : 2;
          g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
          if (sel) {
            g.fillStyle = bg;
            g.fillRect(x + 3, y + 3, w - 6, 4);
            g.fillRect(x + 3, y + h - 7, w - 6, 4);
          }
          g.textAlign = alignLeft ? 'left' : 'right';
          g.textBaseline = 'middle';
          const tx = alignLeft ? x + 16 : x + w - 16;
          g.font = 'bold 20px "Microsoft YaHei", "SimHei", sans-serif';
          g.fillStyle = sel ? '#fff8d8' : '#b8c0d4';
          g.fillText(title, tx, y + 25);
          g.font = 'bold 13px "Microsoft YaHei", "SimHei", sans-serif';
          g.fillStyle = sel ? accent : '#8690a8';
          g.fillText(sub, tx, y + 48);
        };
        drawCard(4, 4, 224, 62, bp.selected === 'left', '#ffd85c', 'rgba(255, 216, 92, 0.35)', bp.leftTitle, bp.leftSub, true);
        drawCard(BW - 228, 4, 224, 62, bp.selected === 'right', '#c8a8ff', 'rgba(200, 168, 255, 0.35)', bp.rightTitle, bp.rightSub, false);
        // Center "择路" emblem + shrinking gold bar
        g.fillStyle = 'rgba(14, 14, 20, 0.85)';
        g.fillRect(BW * 0.5 - 38, 14, 76, 42);
        g.strokeStyle = '#ffd85c';
        g.lineWidth = 2;
        g.strokeRect(BW * 0.5 - 37, 15, 74, 40);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = 'bold 16px "Microsoft YaHei", "SimHei", sans-serif';
        g.fillStyle = '#ffe896';
        g.fillText('A / D', BW * 0.5, 35);
        // Bottom countdown bar
        const barW = 280, barX = (BW - barW) * 0.5, barY = 74;
        g.fillStyle = 'rgba(12, 12, 18, 0.80)';
        g.fillRect(barX, barY, barW, 8);
        const fillW = Math.max(2, Math.round(barW * Math.max(0, Math.min(1, bp.remainFrac))));
        g.fillStyle = bp.selected === 'left' ? '#ffd85c' : '#c8a8ff';
        g.fillRect(barX + (barW - fillW) * 0.5, barY + 1, fillW, 6);
        bpl.tex.needsUpdate = true;
      }
      const sc = Math.max(0.85, Math.min(1.45, k * 1.15));
      this.placePlane(bpl, L.w * 0.5, Math.round(L.h * 0.23), Math.round(BW * sc), Math.round(BH * sc));
    } else if (this.branchPlane) {
      this.branchPlane.mesh.visible = false;
    }

    // 3. Long-press pixel skip square ring (top-right corner, only shown while player holds skip!)
    const skipStep = st.skipFrac > 0.03 ? Math.max(1, Math.min(16, Math.ceil(st.skipFrac * 16))) : 0;
    if (skipStep > 0) {
      if (!this.skipMesh) {
        this.skipCanvas = markPersistentCanvas(makeCanvas(16, 16) as HTMLCanvasElement);
        this.skipCanvas.width = 16;
        this.skipCanvas.height = 16;
        this.skipTex = new THREE.CanvasTexture(this.skipCanvas);
        this.skipTex.magFilter = this.skipTex.minFilter = THREE.NearestFilter;
        this.skipTex.generateMipmaps = false;
        this.skipTex.colorSpace = THREE.SRGBColorSpace;
        this.skipMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(1, 1),
          new THREE.MeshBasicMaterial({ map: this.skipTex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }),
        );
        this.skipMesh.renderOrder = 64;
        this.L.text.scene.add(this.skipMesh);
      }
      if (skipStep !== this.skipStep && this.skipCanvas && this.skipTex) {
        this.skipStep = skipStep;
        paintPixelSkipRing(this.skipCanvas, skipStep);
        this.skipTex.needsUpdate = true;
      }
      const sz = Math.round(32 * Math.max(0.9, k));
      const rx = L.w - safe.right - sz * 0.5 - 18;
      const ry = Math.max(safe.top + sz * 0.5 + 8, Math.round(L.h * 0.038));
      const dpr = L.dpr || 1;
      this.skipMesh.scale.set(sz, sz, 1);
      this.skipMesh.position.set(Math.round(rx * dpr) / dpr, -Math.round(ry * dpr) / dpr, 0);
      this.skipMesh.visible = true;
    } else if (this.skipMesh) {
      this.skipMesh.visible = false;
      this.skipStep = -1;
    }
  }

  dispose() {
    this.stop();
    for (const p of [this.diamondPlane, this.timerPlane, this.branchPlane]) {
      if (!p) continue;
      p.mesh.parent?.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.tex.dispose();
      (p.mesh.material as THREE.Material).dispose();
    }
    this.diamondPlane = null;
    this.timerPlane = null;
    this.branchPlane = null;
    if (this.skipMesh) {
      this.skipMesh.parent?.remove(this.skipMesh);
      this.skipMesh.geometry.dispose();
      this.skipTex?.dispose();
      (this.skipMesh.material as THREE.Material).dispose();
      this.skipMesh = null;
      this.skipTex = null;
      this.skipCanvas = null;
    }
  }
}
