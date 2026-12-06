// "A cinematic shot is playing" — one counter that knows nothing about any room or boss.
// While it is held, the game hides the combat overlays: bark bubbles, enemy HP bars, damage numbers,
// occlusion outlines and the skill bar (ActShow.isSetpieceActive() reads cineUiHeld()).
//
// CineShotPlayer holds it by itself from start() until the shot finishes, is skipped or is stopped, so a
// room's establishing shot gets the clean frame for free. Other code can hold it by hand:
//   const release = holdCineUi();  ...  release();
let held = 0;
let gen = 0;

/** Hide the combat overlays until the returned function is called (calling it twice is harmless). */
export function holdCineUi(): () => void {
  held++;
  const mine = gen;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    // a hold taken before resetCineUi() was already dropped by it; it must not eat a newer hold
    if (mine === gen) held = Math.max(0, held - 1);
  };
}

/** True while any cinematic shot (or a manual hold) wants the combat overlays hidden. */
export const cineUiHeld = (): boolean => held > 0;

/** Drop every hold. Called on room teardown so a shot that was thrown away without stop() cannot leave the HUD hidden. */
export function resetCineUi() {
  held = 0;
  gen++;
}
