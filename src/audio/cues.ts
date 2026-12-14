// Sound cues: presentation code calls cue('clack', 0.6) at the exact frame of a beat; the audio module (step 6) maps each cue
// to layered samples with pitch / volume variation. Until then cues are recorded (QA can assert that beats fire their sounds).
export type Cue =
  | 'clack' | 'select' | 'deselect' | 'whoosh' | 'reveal' | 'count' | 'relic' | 'impact' | 'crit' | 'block' | 'armor' | 'hurt'
  | 'heal' | 'burn' | 'poison' | 'magic' | 'deny' | 'click' | 'coin' | 'win' | 'lose' | 'shatter' | 'summon' | 'curse' | 'roar' | 'tick'
  // act-19: 不见刀's own combat set (Stable Audio 3 medium, GameProtos/sfx/cues_unseen_v1.json; samples ub_<id>_<n>.mp3)
  | 'bladeFlyIn' | 'bladeFlyOut' | 'swish' | 'swishHeavy' | 'cut' | 'cutHeavy' | 'draw' | 'sheathe' | 'parry' | 'dash' | 'jump' | 'land' | 'dartThrow' | 'dartHit' | 'arrow'
  | 'bodyFall' | 'foeSwing' | 'thunder' | 'freeze' | 'iceShatter' | 'boom' | 'fuse' | 'fire' | 'potBreak' | 'crateBreak' | 'hayBurst' | 'pillarFall'
  | 'wallSlam' | 'gateOpen' | 'exitChime' | 'timeSlow' | 'dodgeOk' | 'ultSlash' | 'scroll' | 'hound'
  // act-23: the killing blow's gore (bone chop + splatter)
  | 'gore'
  // 11-18 第二轮: one composed sound per blow (five tiers), the whoosh of each cut, her breath, the blade's ring, a skid; the foes' voices
  // (x = 0 a man, 1 a big man, 2 the chief, 3 a hound), their heavy swing, a guard broken
  | 'hitLight' | 'hitStab' | 'hitHeavy' | 'hitKick' | 'hitKill' | 'hitIai' | 'swingLight' | 'swingSpin' | 'swingStab' | 'swingHeavy'
  | 'breath' | 'bladeRing' | 'skid' | 'foePain' | 'foeDeath' | 'foeCry' | 'foeHeavy' | 'guardBreak'
  // 11-18: one cut of 不见刀's burst (rapid, pitched up as it goes)
  | 'flurry'
  // 11-18 打出界: a foe knocked into the water / down a gully
  | 'splash' | 'dropFar'
  // short music (Stable Audio 3 medium, GameProtos/sfx/cues_unseen_music_v1.json): a run won, a run lost, a room cleared
  | 'stingWin' | 'stingLose' | 'stingClear' | 'stingStele' | 'stingRevive'
  // 11-18 定死的屋子的机关 (act/puzzles.ts): a bronze bell (x = which of three notes), the three at once out of tune, a hollow knock in a
  // wall, a wall caving in, a rope snapping, a bridge slamming down, a door / gate swinging open, a pressure plate's click
  | 'bell' | 'bellWrong' | 'hollow' | 'wallBreak' | 'ropeSnap' | 'bridgeDrop' | 'doorOpen' | 'plate'
  // act-114 (战斗优化第三波): spatialized off-screen high-danger sound-wave cue (x = stereo pan -1..1) & bleed-detonation burst
  | 'dangerOff' | 'bloodBurst'
  // act-122 剧情演出音效 (Stable Audio 3 medium): 对白木石轻点、藏刀阁百刃齐鸣、寒夜风雪、寒针轻啸、乱兵破门、刀劈青石
  | 'textTick' | 'bladeChorus' | 'snowWind' | 'needleZing' | 'warHorn' | 'stoneCarve'
  // act-214 低能量反馈音效: 气竭干鞘轻响 / 柳叶镖空匣轻叩
  | 'drySheathe' | 'emptyQuiver'
  // 听声源轻音效（墙后呼吸与闷脚步，纯合成无新增音频文件）
  | 'heardBreath' | 'heardStep'
  // 雪庭独战的三个动作点。走演出音效通道，避开绝技余音的压低和战斗并发上限。
  | 'courtDraw' | 'courtSweep' | 'courtRing'
  // setpiece audio (破庙高光桥段 18 种长音 / 循环声，走独立 setpiece 通道，不进战斗 0.05s / 12 声道限流)
  | 'spThunderFar' | 'spThunderMid' | 'spThunderNear' | 'spArcZap'
  | 'spRockTear' | 'spRumbleLoop' | 'spRoofCrash' | 'spBeamSweep'
  | 'spWindRise' | 'spCloudIn' | 'spCloudOut' | 'spBrake'
  | 'spFireseaLoop' | 'spHighWindLoop' | 'spBoltSplit' | 'spSlashGiant'
  | 'spQteCue' | 'spRockDescend' | 'spBellShatter';

type Handler = (name: Cue, intensity: number, extra?: number) => void;
let handler: Handler | null = null;
let muteDepth = 0;
let timelineClock: (() => number) | null = null;
let timelineEpochMs = 0;

export interface SetpieceAudioEvent {
  /** Shared setpiece timeline seconds when available (or elapsed real seconds since setpiece start). */
  shiftT: number;
  /** Real elapsed seconds since setpiece start (or page boot if outside setpiece). */
  realT: number;
  kind: 'oneshot' | 'loop_start' | 'loop_mod' | 'loop_stop' | 'cut_tag' | 'music' | 'voice' | 'cue' | 'hum' | 'slow_rate';
  id: string;
  sample?: string;
  gain?: number;
  rate?: number;
  pan?: number;
  panTo?: number;
  panDur?: number;
  fade?: number;
  tag?: string;
  note?: string;
}

export const cueLog: Array<{ name: Cue; intensity: number; t: number; shiftT?: number; extra?: number }> = [];
export const setpieceAudioLog: SetpieceAudioEvent[] = [];

export function bindSetpieceAudioClock(getShiftT: (() => number) | null, clearLog = false) {
  timelineClock = getShiftT;
  if (clearLog) {
    setpieceAudioLog.length = 0;
    timelineEpochMs = performance.now();
  }
}

/** Re-anchor the real-time epoch on the first active frame after a one-time shader compile stall. */
export function syncSetpieceAudioEpoch(shiftT = 0) {
  if (timelineEpochMs <= 0) return;
  const elapsed = (performance.now() - timelineEpochMs) / 1000;
  if (elapsed - shiftT > 0.22) {
    timelineEpochMs = performance.now() - shiftT * 1000;
  }
}

export function recordSetpieceAudio(ev: Omit<SetpieceAudioEvent, 'shiftT' | 'realT'> & { shiftT?: number }) {
  const nowMs = performance.now();
  const realT = timelineEpochMs > 0 ? (nowMs - timelineEpochMs) / 1000 : nowMs / 1000;
  const shiftT = ev.shiftT ?? (timelineClock ? timelineClock() : realT);
  if (setpieceAudioLog.length > 600) setpieceAudioLog.shift();
  setpieceAudioLog.push({
    ...ev,
    shiftT: +shiftT.toFixed(3),
    realT: +realT.toFixed(3),
  });
}

export function setCueHandler(h: Handler) { handler = h; }
/** Run a callback with all audio cues silenced (used by the looping 3D mini-world move preview in 招式谱). */
export function withCueMuted<T>(fn: () => T): T {
  muteDepth++;
  try { return fn(); } finally { muteDepth--; }
}
export function cue(name: Cue, intensity = 1, extra?: number) {
  if (muteDepth > 0) return;
  const nowS = performance.now() / 1000;
  const shiftT = timelineClock ? +timelineClock().toFixed(3) : undefined;
  if (cueLog.length > 300) cueLog.shift();
  cueLog.push({ name, intensity, t: +nowS.toFixed(3), shiftT, extra });
  if (timelineClock) {
    recordSetpieceAudio({ kind: 'cue', id: name, gain: +intensity.toFixed(3), note: extra != null ? `extra=${extra}` : undefined });
  }
  handler?.(name, intensity, extra);
}
