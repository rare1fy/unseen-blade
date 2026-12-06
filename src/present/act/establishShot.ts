// First-entry room establishing shot controller (generic across any RoomMap with `establish` keyframes).
// Converts map-grid coordinates ([col, row, yMeters]) into world coordinates and delegates camera/lens/UI-hold
// playback to CineShotPlayer (act/cineShot.ts) without duplicating any UI-hiding logic.
import type { Rect } from '../asm/types';
import { MAP_CELL } from '../asm/roomMaps';
import type { EstablishCell3, EstablishFocusBox, EstablishKnot, EstablishLens, ShapePlan } from '../asm/roomShape';
import { CineShotPlayer, type CineLensKey, type CineShotKnot, type CineShotPose, type FocusBoxSpec } from './cineShot';
import { profile, save as saveProfile, seeOnce } from './profile';

/** Minimum playback time (s) before any key / tap can skip the establishing shot. */
export const ESTABLISH_SKIP_AFTER = 0.3;

const SEEN_PREFIX = 'establish_';

/** Profile `seen` key recording that a room's establishing shot has already played once. */
export function establishSeenKey(roomId: string): string {
  return `${SEEN_PREFIX}${roomId}`;
}

/** Convert map-grid coordinates `[col, row, yMeters]` (floats & out-of-bounds allowed) into world `[x, y, z]`. */
export function establishGridToWorld(
  box: Pick<Rect, 'x0' | 'z0'>,
  pt: EstablishCell3,
  cellSize = MAP_CELL,
): [number, number, number] {
  return [
    box.x0 + (pt[0] + 0.5) * cellSize,
    pt[2],
    box.z0 + (pt[1] + 0.5) * cellSize,
  ];
}

/** Convert a grid-space focus box into a world-space FocusBoxSpec for CineLens auto-projection. */
export function establishFocusBoxToWorld(
  box: Pick<Rect, 'x0' | 'z0'>,
  fb: EstablishFocusBox,
  cellSize = MAP_CELL,
): FocusBoxSpec {
  const a = establishGridToWorld(box, fb.min, cellSize);
  const b = establishGridToWorld(box, fb.max, cellSize);
  return {
    min: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])],
    max: [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])],
    ...(fb.margin != null ? { margin: fb.margin } : {}),
  };
}

function convertLens(
  box: Pick<Rect, 'x0' | 'z0'>,
  lens: EstablishLens | undefined,
  cellSize: number,
): CineLensKey | undefined {
  if (!lens) return undefined;
  const { focusBox, ...rest } = lens;
  const out: CineLensKey = { ...rest };
  if (focusBox) {
    const worldBox = establishFocusBoxToWorld(box, focusBox, cellSize);
    out.focusBox = () => worldBox;
  }
  return out;
}

const ZERO_LENS_END: CineLensKey = {
  aperture: 0,
  halation: 0,
  grain: 0,
  vignette: 0,
  letterbox: 0,
};

/**
 * Convert authored grid-space `EstablishKnot[]` into world-space `CineShotKnot[]`.
 * Always guarantees the final keyframe settles cleanly on `'normal'` (live combat camera) with lens zeroed.
 */
export function buildEstablishKnots(
  box: Pick<Rect, 'x0' | 'z0'>,
  raw: readonly EstablishKnot[],
  cellSize = MAP_CELL,
): CineShotKnot[] {
  if (!raw.length) return [];
  const hasAnyLens = raw.some(k => !!k.lens);
  const lastIdx = raw.length - 1;
  return raw.map((k, idx) => {
    const isLast = idx === lastIdx;
    const base = isLast || k.base === 'normal' ? 'normal' : establishGridToWorld(box, k.base, cellSize);
    const look = isLast || k.look === 'normal' ? 'normal' : establishGridToWorld(box, k.look, cellSize);
    const fov = isLast || k.fov === 'normal' ? 'normal' : k.fov;
    const lens = convertLens(box, k.lens, cellSize);
    const finalLens = isLast && hasAnyLens ? { ...ZERO_LENS_END, ...lens, aperture: 0, halation: 0, grain: 0, vignette: 0, letterbox: 0 } : lens;
    return {
      t: k.t,
      base,
      look,
      fov,
      ...(k.hold || isLast ? { hold: true } : {}),
      ...(finalLens ? { lens: finalLens } : {}),
    };
  });
}

export interface EstablishSeenStore {
  has(key: string): boolean;
  mark(key: string): void;
  clear(key: string): void;
  clearAll(): string[];
}

export function profileEstablishStore(): EstablishSeenStore {
  return {
    has: (key) => !!profile().seen[key],
    mark: (key) => {
      seeOnce(key);
      saveProfile();
    },
    clear: (key) => {
      const p = profile();
      if (key in p.seen) {
        delete p.seen[key];
        saveProfile();
      }
    },
    clearAll: () => {
      const p = profile();
      const cleared: string[] = [];
      for (const k of Object.keys(p.seen)) {
        if (k.startsWith(SEEN_PREFIX)) {
          delete p.seen[k];
          cleared.push(k);
        }
      }
      if (cleared.length) saveProfile();
      return cleared;
    },
  };
}

export interface EstablishStartOpts {
  force?: boolean;
  onFinish?: (skipped: boolean) => void;
  cellSize?: number;
}

/**
 * Room-level controller driving a room's optional first-entry establishing shot via CineShotPlayer.
 * Tracks seen-once state in profile storage, queues skip input after 0.3 s, and exposes clean hooks for show.ts.
 */
export class EstablishShotController {
  private readonly player = new CineShotPlayer();
  private readonly store: EstablishSeenStore;
  private skipQueued = false;
  private roomId: string | null = null;
  private hidHud = false;

  constructor(store: EstablishSeenStore = profileEstablishStore()) {
    this.store = store;
  }

  get active(): boolean {
    return this.player.active;
  }

  get t(): number {
    return this.player.t;
  }

  get duration(): number {
    return this.player.duration;
  }

  get currentRoomId(): string | null {
    return this.roomId;
  }

  canSkip(): boolean {
    return this.player.active && this.player.t >= ESTABLISH_SKIP_AFTER;
  }

  /**
   * Attempt to start the establishing shot for `shape`.
   * Returns false (without modifying state or UI hold) if the room has no `establish` data or was already seen.
   */
  tryStart(
    shape: Pick<ShapePlan, 'box' | 'fixed'> | null | undefined,
    opts: EstablishStartOpts = {},
  ): boolean {
    if (!shape) return false;
    const fx = shape.fixed;
    const raw = fx?.establish;
    if (!fx?.id || !raw?.length) return false;
    const key = establishSeenKey(fx.id);
    if (!opts.force && this.store.has(key)) return false;
    const knots = buildEstablishKnots(shape.box, raw, opts.cellSize ?? MAP_CELL);
    if (!knots.length || knots[knots.length - 1].t <= 0) return false;
    if (!opts.force) this.store.mark(key);
    this.skipQueued = false;
    this.roomId = fx.id;
    this.hidHud = true;
    this.player.start(knots, {
      skipAfter: ESTABLISH_SKIP_AFTER,
      holdUi: true,
      onFinish: (skipped) => {
        this.skipQueued = false;
        this.hidHud = false;
        opts.onFinish?.(skipped);
      },
    });
    return this.player.active;
  }

  /** Queue a skip for the next update tick (only honored after ESTABLISH_SKIP_AFTER seconds). */
  requestSkip(): boolean {
    if (!this.canSkip()) return false;
    this.skipQueued = true;
    return true;
  }

  /** Handle a DOM keydown event during playback; returns true when consumed. */
  onKey(e: { key: string; repeat?: boolean; preventDefault?: () => void }): boolean {
    if (!this.player.active) return false;
    if (e.key === 'F12') return false;
    if (!e.repeat && this.canSkip()) {
      this.skipQueued = true;
      e.preventDefault?.();
      return true;
    }
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault?.();
      return true;
    }
    return false;
  }

  /** Advance the shot clock; when `paused` (e.g. loading curtain busy), holds time at 0 without consuming skip. */
  update(dt: number, paused = false): boolean {
    if (!this.player.active) return false;
    if (paused) {
      this.skipQueued = false;
      return true;
    }
    const skip = this.skipQueued;
    this.skipQueued = false;
    return this.player.update(dt, skip);
  }

  /** Sample current camera pose and sync CineLens; returns null when inactive. */
  camPose(normal: CineShotPose): CineShotPose | null {
    return this.player.camPose(normal);
  }

  /** Stop immediately without firing onFinish (e.g. room teardown). Returns true if it had hidden the HUD. */
  stop(): boolean {
    const hadHud = this.hidHud;
    this.hidHud = false;
    this.skipQueued = false;
    this.player.stop();
    return hadHud;
  }

  /** Clear seen record for a specific room id, or all `establish_*` keys when omitted/null. */
  clearSeen(roomId?: string | null): string[] {
    if (roomId) {
      const key = establishSeenKey(roomId);
      this.store.clear(key);
      return [key];
    }
    return this.store.clearAll();
  }

  /** Scrub clock for QA captures. */
  setTime(t: number) {
    if (!this.player.active) return;
    this.player.setTime(t);
    this.player.syncLensNow();
  }
}
