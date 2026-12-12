// One profile shared by chapter, retry and roguelike runs. Keep these keys
// separate: dying in the first wave must not consume the boss or phase two.
export type BossBeat = 'room' | 'intro' | 'shift' | 'descent' | 'finale';
export function sceneKey(kind: string, beat: BossBeat) {
  if (kind === 'hj_boss' && beat === 'shift') return 'temple_shift';
  return 'boss_' + beat + '_' + kind;
}

export function watched(seen: Record<string, number>, kind: string, beat: BossBeat) {
  if (seen[sceneKey(kind, beat)]) return true;
  // Saves predating room tracking may already have seen the boss.
  return beat === 'room' && !!seen[sceneKey(kind, 'intro')];
}

export interface BossTransition {
  readonly shifted: boolean;
  readonly shiftActive: boolean;
  startShift(repeat?: boolean): void;
  skipShift(): void;
}

// Skip through the real end handler in the same tick. In particular this
// enables the drum/floes and hot chains without fast-forwarding gameplay.
export function beginBossTransition(scene: BossTransition, repeat: boolean) {
  if (scene.shifted || scene.shiftActive) return;
  scene.startShift(repeat);
  if (repeat && scene.shiftActive) scene.skipShift();
}
