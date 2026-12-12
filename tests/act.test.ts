// The cut button: a tap is decided at the release (held < TUNE.holdToCharge), a hold is not a tap (it is the 居合 stance) — act-12.
// The ground warnings: who stands inside a 劈 / 扑 / 砸 / 箭 shape (the 见切 check and the hits use it).
import { describe, it, expect } from 'vitest';
import { createMinigamePlatform, type PxPointer } from 'pxui/platform/index.js';
import { Input } from '../src/present/act/input';
import { TUNE } from '../src/present/act/tune';
import { inside, HOT } from '../src/present/act/tele';
import { slashArc } from '../src/present/act/slashArc';
import { damageFoe, canStrike, isRangedFoe, updateFoe, elitePoise, EDEFS, POISE_BREAK_DUR, type Foe, type FoeWorld } from '../src/present/act/enemy';
import { archCounts, archTier, applyBoon, newPerks } from '../src/present/act/boons';
import { GRADE } from '../src/present/look/post';
import { buildHatFine } from '../src/present/act/heroineFine';
import { audio } from '../src/audio/audio';
import { cueLog } from '../src/audio/cues';
import { V3 } from '../src/present/engine/world';

/** every source file's text, keyed 'src/…' (vite's glob: no node types needed) */
const SRC = Object.fromEntries(Object.entries(import.meta.glob('../src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>).map(([k, v]) => [k.slice(3), v]));   // '../src/…' → 'src/…'
/** a relative import resolved: 'src/a/b.ts' + '../c/d' → 'src/a/c/d' */
const join = (from: string, spec: string) => { const parts = from.split('/').slice(0, -1); for (const s of spec.split('/')) { if (s === '..') parts.pop(); else if (s !== '.') parts.push(s); } return parts.join('/'); };

const run = (inp: Input, s: number, dt = 1 / 60) => { const out: Array<{ pressed: boolean; released: boolean; last: number }> = []; for (let t = 0; t < s; t += dt) { inp.frame(dt); const b = inp.b.attack; out.push({ pressed: b.pressed, released: b.released, last: b.last }); } return out; };

describe('the cut button', () => {
  it('a short press is released with its length (a tap)', () => {
    const inp = new Input(); inp.hold('attack', 0.08);
    const f = run(inp, 0.3), rel = f.find(x => x.released)!;
    expect(f.filter(x => x.pressed).length).toBe(1);
    expect(rel.last).toBeLessThan(TUNE.holdToCharge);
    expect(rel.last).toBeGreaterThan(0.05);
  });
  it('a long press is released held past the stance threshold (no tap)', () => {
    const inp = new Input(); inp.hold('attack', 0.6);
    const rel = run(inp, 1).find(x => x.released)!;
    expect(rel.last).toBeGreaterThanOrEqual(TUNE.holdToCharge);
  });
});

describe('ground warnings', () => {
  it('a cone in front catches what is in front, not behind', () => {
    const cone = { k: 'cone', r: 2.5, half: 0.6 } as const;
    expect(inside(cone, 0, 0, 0, 0, 2, 0.3)).toBe(true);
    expect(inside(cone, 0, 0, 0, 0, -2, 0.3)).toBe(false);
    expect(inside(cone, 0, 0, 0, 0, 3.2, 0.3)).toBe(false);
  });
  it('a lunge strip and a slam circle', () => {
    expect(inside({ k: 'rect', len: 4, w: 1 }, 0, 0, Math.PI / 2, 3, 0.2, 0.3)).toBe(true);
    expect(inside({ k: 'rect', len: 4, w: 1 }, 0, 0, Math.PI / 2, 3, 1.5, 0.3)).toBe(false);
    expect(inside({ k: 'circle', r: 1.5, ahead: 1 }, 0, 0, 0, 0, 2.2, 0.3)).toBe(true);
  });
});

// the foe models live in other modules that register themselves into the bestiary ROSTER on import; the slim entry once forgot
// one of those imports and every room threw "no model jp_bandit" (the models need a 2D canvas, so this checks the imports statically)
describe('models', () => {
  it('every foe model is defined in a module the game imports', () => {
    const read = (f: string) => SRC[f];
    const enemy = read('src/present/act/enemy.ts'), ids = [...enemy.matchAll(/model: '([a-z_]+)'/g)].map(m => m[1]);
    const files = Object.keys(SRC);
    // some module imports `f` (relative specifiers resolved against the importing file)
    // (comments and type-only imports don't run the module, so they don't count)
    const code = (g: string) => read(g).replace(/^\s*\/\/.*$/gm, '').replace(/^import type .*$/gm, '');
    const imported = (f: string) => files.some(g => g !== f && [...code(g).matchAll(/(?:from |import )'(\.[^']+)'/g)].some(m => join(g, m[1]) + '.ts' === f));
    expect(ids.length).toBeGreaterThanOrEqual(5);
    for (const id of ids) {
      const home = files.find(f => { const s = read(f); return s.includes(`id: '${id}'`) && s.includes('ROSTER'); });   // the module that registers it
      expect(home, id).toBeTruthy();
      expect(imported(home!), `${id} (${home}) is imported somewhere`).toBe(true);
    }
  });
});

describe('touch pointers (negative iOS identifiers)', () => {
  it('Input tracks stick drags with negative pointer IDs and clears on release', () => {
    for (const pid of [-1428193215, -1]) {
      const inp = new Input();
      inp.stick.r = 70;
      inp.stickDown(pid, 100, 300);
      inp.stickMove(pid, 160, 300);
      inp.frame(1 / 60);
      expect(Math.hypot(inp.move.x, inp.move.y)).toBeGreaterThan(0.3);
      expect(inp.move.x).toBeGreaterThan(0.8);
      inp.releaseAll(pid);
      inp.frame(1 / 60);
      expect(inp.stick.id).toBeNull();
      expect(inp.move).toEqual({ x: 0, y: 0 });
    }
  });

  it('Input keeps buttons held and dart aim dragging with negative pointer IDs', () => {
    for (const pid of [-1428193215, -1]) {
      const inp = new Input();
      inp.press('attack', pid);
      for (let i = 0; i < 16; i++) inp.frame(1 / 60);
      expect(inp.b.attack.down).toBe(true);
      expect(inp.b.attack.held).toBeGreaterThan(0.2);
      inp.releaseAll(pid);
      inp.frame(1 / 60);
      expect(inp.b.attack.down).toBe(false);
      expect(inp.b.attack.released).toBe(true);

      inp.press('special', pid);
      inp.aimBegin(pid, 700, 100, 700, 100);
      expect(inp.aimMove(pid, 740, 100)).toBe(true);
      const aim = inp.aimScreen();
      expect(aim).not.toBeNull();
      expect(aim!.x).toBeCloseTo(1, 5);
      expect(aim!.y).toBeCloseTo(0, 5);
      inp.releaseAll(pid);
    }
  });

  it('createMinigamePlatform normalizes negative identifiers and isolates multi-touch fingers', () => {
    const handlers: Record<string, Array<(e: any) => void>> = { start: [], move: [], end: [], cancel: [] };
    const api = {
      getSystemInfoSync: () => ({ windowWidth: 844, windowHeight: 390, pixelRatio: 2 }),
      onTouchStart: (fn: (e: any) => void) => handlers.start.push(fn),
      onTouchMove: (fn: (e: any) => void) => handlers.move.push(fn),
      onTouchEnd: (fn: (e: any) => void) => handlers.end.push(fn),
      onTouchCancel: (fn: (e: any) => void) => handlers.cancel.push(fn),
    };
    const emit = (kind: keyof typeof handlers, e: any) => { for (const fn of handlers[kind]) fn(e); };
    const p = createMinigamePlatform(api, 'wx');
    const seen: PxPointer[] = [];
    p.onPointer(ev => { seen.push(ev); });

    const stickRaw = -1428193215;
    const btnRaw = -1;
    emit('start', { changedTouches: [{ identifier: stickRaw, clientX: 110, clientY: 300 }], touches: [{ identifier: stickRaw, clientX: 110, clientY: 300 }] });
    emit('start', {
      changedTouches: [{ identifier: btnRaw, clientX: 720, clientY: 280 }],
      touches: [{ identifier: stickRaw, clientX: 110, clientY: 300 }, { identifier: btnRaw, clientX: 720, clientY: 280 }],
    });
    // Empty changedTouches on move should fall back to touches
    emit('move', {
      changedTouches: [],
      touches: [{ identifier: stickRaw, clientX: 180, clientY: 300 }, { identifier: btnRaw, clientX: 720, clientY: 280 }],
    });
    emit('end', { changedTouches: [{ identifier: btnRaw, clientX: 720, clientY: 280 }], touches: [{ identifier: stickRaw, clientX: 180, clientY: 300 }] });
    emit('end', { changedTouches: [{ identifier: stickRaw, clientX: 180, clientY: 300 }], touches: [] });

    expect(seen.length).toBe(6);
    for (const ev of seen) {
      expect(Number.isInteger(ev.id)).toBe(true);
      expect(ev.id).toBeGreaterThanOrEqual(0);
    }
    const stickDown = seen[0], btnDown = seen[1], stickMove = seen[2], btnMove = seen[3], btnUp = seen[4], stickUp = seen[5];
    expect(stickDown.id).not.toBe(btnDown.id);
    expect(stickMove.id).toBe(stickDown.id);
    expect(stickMove.x).toBe(180);
    expect(btnMove.id).toBe(btnDown.id);
    expect(btnUp.id).toBe(btnDown.id);
    expect(stickUp.id).toBe(stickDown.id);
  });
});

describe('combat feel polish (act-109)', () => {
  it('show.ts combat fxImpact calls disable duplicate hitstop/shake so feel() owns BEAT contrast', () => {
    const show = SRC['src/present/act/show.ts'];
    const calls = [...show.matchAll(/fxImpact\([^\n]+/g)].map(m => m[0]);
    expect(calls.length).toBeGreaterThanOrEqual(4);
    for (const c of calls) {
      expect(c).toContain('stop: false');
      expect(c).toContain('shake: false');
    }
  });
  it('slashArc uses blade-tip-glued world-axis-aligned 3D voxel cubes (no solid outline / smoothstep / derivatives)', () => {
    const src = SRC['src/present/act/slashArc.ts'].replace(/\/\/.*$/gm, '');
    expect(src).not.toMatch(/\bdFd[xy]\b|\bfwidth\b|\btexelFetch\b|\bsmoothstep\b/);
    expect(src).toContain('transparent: true');
    expect(src).toContain('depthWrite: false');
    slashArc.bladeStep(V3(0, 0.9, 0.2), V3(0.8, 0.9, 0.8), V3(0, 0.9, 0.2), V3(-0.8, 0.9, 0.8), 'k1');
    slashArc.bladeStep(V3(0, 0.9, 0.2), V3(0, 0.9, 1.0), V3(0, 0.9, 0.4), V3(0, 0.9, 1.6), 'k4');
    slashArc.swing({ kind: 'k1', from: V3(0, 0, 0), yaw: 0, range: 2, half: 1.0, counter: true });
    slashArc.line({ a: V3(0, 0, 0), b: V3(0, 0, 5), width: 0.9, palette: 'iai' });
    slashArc.update(0.05);
    slashArc.update(0.5);
    slashArc.clear();
  });
  it('Input.frame(dt, true) freezes hold timer during hitstop so taps are not misread as 藏锋', () => {
    const inp = new Input();
    inp.press('attack', 1);
    inp.frame(0.05, false);
    expect(inp.b.attack.held).toBeCloseTo(0.05, 5);
    // during 0.4s of hitstop, held timer stays frozen below holdToCharge
    for (let i = 0; i < 24; i++) inp.frame(1 / 60, true);
    expect(inp.b.attack.held).toBeCloseTo(0.05, 5);
    inp.releaseAll(1);
    inp.frame(1 / 60, false);
    expect(inp.b.attack.released).toBe(true);
    expect(inp.b.attack.last).toBeLessThan(TUNE.holdToCharge);
  });
});

describe('combat wave 2: poise break & staggered cadence (act-113)', () => {
  const fakeActor = () => ({ hit: () => {}, hurt: () => {}, play: () => {}, tint: () => {}, chest: () => V3(0, 1, 0), head: () => V3(0, 1.7, 0) }) as unknown as Foe['a'];
  const fakeFoe = (over: Partial<Foe>): Foe => ({
    kind: 'hj_brute', d: { model: 'hj_brute', hp: 120, r: 0.7, speed: 2, mass: 2.6, poise: 34, gold: 8, name: '黄巾力士', role: 'brute' },
    a: fakeActor(), hp: 120, maxHp: 120, pos: V3(0, 0, 0), vel: V3(), yaw: 0, st: 'windup', t: 0.2, dur: 0.9, tele: null, teleYaw: 0, telePos: V3(), shape: null, dmg: 12,
    cd: 0, poise: 34, brokenT: 0, poiseIdleT: 0, attacking: true, hitHero: false, lunge: null, strafe: 1, move: '', lastDmg: 0, uid: 1,
    bleed: 0, bleedT: 0, bleedTick: 0, bleedDrop: 0, sunderT: 0, wob: { x: 0, z: 0, vx: 0, vz: 0 }, elite: false, role: 'brute', atk: 'slam', combo: 0, extra: [], inv: 0, phase: 1, summonT: 3, thunderCd: 3, auraT: 0, mem: {},
    ...over,
  });

  it('depleting poise triggers guard-break vulnerability window and interrupts attack', () => {
    const brute = fakeFoe({});
    damageFoe(brute, 10, V3(0, 0, -2), { poiseDmg: 18, quiet: true });
    expect(brute.poise).toBe(16);
    expect(brute.brokenT).toBe(0);
    expect(brute.st).toBe('windup');
    damageFoe(brute, 10, V3(0, 0, -2), { poiseDmg: 20, quiet: true });
    expect(brute.poise).toBe(0);
    expect(brute.brokenT).toBeCloseTo(POISE_BREAK_DUR, 5);
    expect(brute.st).toBe('stagger');
    expect(brute.attacking).toBe(false);
  });

  it('ranged and melee foes have independent attacker budgets so an aiming archer does not freeze melee', () => {
    const archer = fakeFoe({ kind: 'hj_archer', role: 'archer', attacking: true, d: { model: 'hj_archer', hp: 28, r: 0.44, speed: 2.6, mass: 0.9, poise: 0, gold: 3, name: '黄巾弓手', role: 'archer' } });
    const blade = fakeFoe({ kind: 'hj_blade', role: 'blade', attacking: false, st: 'move', cd: 0, d: { model: 'hj_blade', hp: 40, r: 0.44, speed: 2.8, mass: 1, poise: 0, gold: 3, name: '黄巾刀手', role: 'blade' } });
    const archer2 = fakeFoe({ kind: 'hj_archer', role: 'archer', attacking: false, st: 'move', cd: 0, d: archer.d });
    const w = { heroAlive: true, foes: [archer, blade, archer2] } as unknown as FoeWorld;
    expect(isRangedFoe(archer)).toBe(true);
    expect(isRangedFoe(blade)).toBe(false);
    // archer is occupying the ranged slot -> melee blade can STILL strike, while a second archer waits
    expect(canStrike(blade, w, { calm: true, slots: 1 })).toBe(true);
    expect(canStrike(archer2, w, { calm: true, slots: 1 })).toBe(false);
  });

  it('boss phase 2 transitions cleanly at half HP and chains sweep into a low thunder-slam with recovery window (act-114)', () => {
    const boss = fakeFoe({
      kind: 'hj_boss', role: 'boss', hp: 200, maxHp: 420, poise: 0, brokenT: 1.4, phase: 1, st: 'move', attacking: false,
      d: { model: 'hj_boss', hp: 420, r: 0.85, speed: 2.0, mass: 3.6, poise: 64, gold: 40, name: '黄巾渠帅', role: 'boss', boss: true },
      a: { pos: V3(), yaw: 0, act: null, hit: () => {}, play: () => {}, setRunning: () => {}, roar: () => {}, tint: () => {}, chest: () => V3(0, 1, 0), weapon: () => V3(0, 1, 0), head: () => V3(0, 2, 0), die: () => {} } as unknown as Foe['a'],
    });
    const w = {
      heroPos: V3(0, 0, -2), heroR: 0.38, heroAlive: true, heroY: 0, heroDodge: false,
      foes: [boss], arrows: [], clamp: () => {}, hurtHero: () => {}, dodged: () => {},
    } as unknown as FoeWorld;
    const before = cueLog.length;
    updateFoe(boss, w, 0.05);
    expect(boss.phase).toBe(2);
    expect(boss.st).toBe('roar');
    expect(boss.brokenT).toBe(0);
    expect(boss.poise).toBe(64);
    expect(cueLog.slice(before).some(c => c.name === 'thunder')).toBe(true);

    // Phase 2 close-range sweep sets combo = 1 and chains into a jumpable thunder slam
    boss.st = 'move'; boss.inv = 0; boss.cd = 0; boss.thunderCd = 9; boss.t = 0; boss.dur = 1;
    updateFoe(boss, w, 0.05);
    expect(boss.st).toBe('windup');
    expect(boss.atk).toBe('sweep');
    expect(boss.combo).toBe(1);
    // Finish sweep strike -> chains directly into low thunder slam
    boss.st = 'strike'; boss.t = 0.2; boss.dur = 0.18;
    updateFoe(boss, w, 0.02);
    expect(boss.st).toBe('windup');
    expect(boss.atk).toBe('slam');
    expect(boss.lowAtk).toBe(true);
    expect(boss.combo).toBe(0);
    // Finish slam -> enters readable 0.95s punish recovery
    boss.st = 'strike'; boss.t = 0.2; boss.dur = 0.18;
    updateFoe(boss, w, 0.02);
    expect(boss.st).toBe('recover');
    expect(boss.dur).toBeCloseTo(0.95, 2);
  });

  it('act-152 Hades-2 Boss Impervious Phase Gates: HP clamps at 66%/33%, invulnerable until adds cleared or flee barrage ends', () => {
    const boss = fakeFoe({
      kind: 'hj_boss', role: 'boss', hp: 540, maxHp: 540, poise: 110, brokenT: 0, phase: 1, st: 'move', attacking: false,
      d: { model: 'hj_boss', hp: 540, r: 0.85, speed: 2.0, mass: 3.6, poise: 110, gold: 40, name: '黄巾渠帅 · 石雷', role: 'boss', boss: true },
      a: { pos: V3(), yaw: 0, act: null, hit: () => {}, hurt: () => {}, play: () => {}, setRunning: () => {}, roar: () => {}, tint: () => {}, chest: () => V3(0, 1, 0), weapon: () => V3(0, 1, 0), head: () => V3(0, 2, 0), die: () => {} } as unknown as Foe['a'],
    });
    const w = {
      heroPos: V3(0, 0, -4), heroR: 0.38, heroAlive: true, heroY: 0, heroDodge: false,
      foes: [boss], arrows: [], clamp: () => {}, hurtHero: () => {}, dodged: () => {},
    } as unknown as FoeWorld;
    // Huge burst hit cannot skip 66% gate threshold!
    damageFoe(boss, 450, V3(0, 0, -2), { quiet: true });
    expect(boss.hp).toBe(Math.floor(540 * 0.66));
    // Next tick triggers Impervious Gate #1 (spawns flags + squad, boss becomes invincible)
    updateFoe(boss, w, 0.05);
    expect(boss.phase).toBe(2);
    expect(boss.inv).toBeGreaterThan(10);
    expect(boss.mem.barrier).toBe(1);
    expect(w.foes.length).toBeGreaterThan(3);
    // Attacks while barrier is up deal 0 damage
    const hpLocked = boss.hp;
    damageFoe(boss, 100, V3(0, 0, -2), { quiet: true });
    expect(boss.hp).toBe(hpLocked);
    // Clearing all spawned flags & adds shatters the barrier and staggers the boss
    for (const o of w.foes) if (o !== boss) o.st = 'dead';
    updateFoe(boss, w, 0.05);
    expect(boss.mem.barrier).toBe(0);
    expect(boss.inv).toBe(0);
    expect(boss.st).toBe('stagger');
    // Burst past 33% clamps at 33% and enters 6.5s pure flee barrage
    damageFoe(boss, 350, V3(0, 0, -2), { quiet: true });
    expect(boss.hp).toBe(Math.floor(540 * 0.33));
    updateFoe(boss, w, 0.05);
    expect(boss.phase).toBe(3);
    expect(boss.mem.barrier).toBe(2);
    expect(boss.mem.barrierMode).toBe('flee');
    expect(boss.inv).toBeGreaterThan(10);
  });

  it('combat & build overhaul invariants (act-118): universal elite poise, unified 0.26s parry beat, 4 build archetypes', () => {
    expect(HOT).toBeCloseTo(0.26, 2);
    expect(TUNE.maxAttackers).toBeGreaterThanOrEqual(2);
    expect(elitePoise(EDEFS.hj_blade, 'hj_blade')).toBeGreaterThanOrEqual(28);
    expect(elitePoise(EDEFS.hj_archer, 'hj_archer')).toBeGreaterThanOrEqual(20);
    expect(elitePoise(EDEFS.hj_brute, 'hj_brute')).toBeGreaterThan(EDEFS.hj_brute.poise);

    const p = newPerks();
    applyBoon(p, 'bleed', 0);
    expect(archTier(p, 'blood')).toBe(0);
    applyBoon(p, 'behead', 1);
    expect(archCounts(p).blood).toBe(2);
    expect(archTier(p, 'blood')).toBe(2);
    applyBoon(p, 'drink', 2);
    expect(archTier(p, 'blood')).toBe(3);
  });

  it('onboarding & QTE readability invariants (act-125 / act-265 / act-267): streamlined clash & chain QTEs only (no arrow/ult QTE popups)', () => {
    expect(TUNE.clashTime).toBeGreaterThanOrEqual(1.6);
    expect(TUNE.clashTime).toBeLessThanOrEqual(2.5);
    expect(TUNE.chainWin).toBeGreaterThanOrEqual(0.30);
    expect(TUNE.clashPush).toBeGreaterThanOrEqual(0.14);
    expect(TUNE.clashBoss).toBeLessThanOrEqual(0.45);
    expect(SRC['src/present/act/show.ts']).not.toContain('private startQte(');
    expect(SRC['src/present/act/show.ts']).toContain('private ultReadyFrame()');
    expect(SRC['src/present/act/qte.ts']).not.toContain('watchArrows(');
  });

  it('console polish invariants (act-126): conical hat default with full under-hat hair crown, shader bloodVig, and zombie-voice audio recovery', () => {
    expect(SRC['src/present/act/ironUi.ts']).toContain("HP_FACE = { id: 'fine_hat' }");
    expect(SRC['src/present/act/show.ts']).toContain("DEFAULT_HERO = 'fine_hat'");
    expect(GRADE.bloodVig).toBe(0);
    // Conical hat model must have full sculpted white hair dome at y=53..57 on bone 'head' so removing hat while healing has no cut-off top
    const v = buildHatFine();
    expect(v.get(0, 53, 0)?.part).toBe('head');
    expect(v.get(0, 54, 0)?.part).toBe('head');
    expect(v.get(0, 54, 0)?.part).toBe('head');
    expect(v.get(0, 55, 0)?.part).toBe('head');
    expect(v.get(0, 56, 0)?.part).toBe('head');
    expect(v.get(0, 59, 0)?.part).toBe('hat');
    // Audio recover() must prune expired zombie voices whose onended was dropped during OS suspension
    const eng = audio as unknown as {
      ctx: { state: string; currentTime: number; resume: () => Promise<void> } | null;
      live: Array<{ src: unknown; pri: number; t: number; endAt: number }>;
      duck: { gain: { cancelScheduledValues: () => void; setValueAtTime: () => void } };
      hush: { gain: { cancelScheduledValues: () => void; setValueAtTime: () => void } };
      musicHush: { gain: { cancelScheduledValues: () => void; setValueAtTime: () => void } };
      music: { gain: { cancelScheduledValues: () => void; setValueAtTime: () => void } };
    };
    const prevCtx = eng.ctx;
    const noopGain = { gain: { cancelScheduledValues: () => {}, setValueAtTime: () => {} } };
    eng.ctx = { state: 'running', currentTime: 100, resume: async () => {} };
    eng.duck = noopGain; eng.hush = noopGain; eng.musicHush = noopGain; eng.music = noopGain;
    eng.live.push({ src: {}, pri: 3, t: 10, endAt: 11 }, { src: {}, pri: 3, t: 99, endAt: 105 });
    audio.recover();
    expect(eng.live.length).toBe(1);
    expect(eng.live[0].endAt).toBe(105);
    eng.live.length = 0;
    eng.ctx = prevCtx;
  });

  it('act-127 invariants: prologue boss never vanishes, Chinese terminology (识破), opening bandit pronoun (他) + 2nd sentry, prologue checkpoints', () => {
    expect(SRC['src/present/act/show.ts']).toContain("popPix('识破'");
    expect(SRC['src/present/act/show.ts']).not.toContain("popPix('见切'");
    expect(SRC['src/present/act/show.ts']).toContain('revealFoe(boss)');
    expect(SRC['src/present/act/show.ts']).toContain("profile().proStage = 'boss'");
    expect(SRC['src/present/act/show.ts']).toContain("profile().proStage = 'wake'");
    expect(SRC['src/present/act/show.ts']).toContain("profile().proStage = 'done'");
    expect(SRC['src/present/act/show.ts']).toContain('resumePrologueBoss');
    expect(SRC['src/present/act/scripts.ts']).toContain('摸他怀里！肯定藏着干粮！');
    expect(SRC['src/present/act/scripts.ts']).not.toContain('摸她怀里！肯定藏着干粮！');
    expect(SRC['src/present/act/scripts.ts']).toContain("L('sentry2'");
    expect(SRC['src/present/act/dialogue.ts']).toContain('resolvePortrait');
    expect(SRC['src/present/act/dialogue.ts']).toContain('sentry2:');
    expect(SRC['src/present/act/title.ts']).toContain('class PlantedSword');
  });

  it('act-128 invariants: modal dim, scroll unroll + 3D reroll plaque, hideout outer corridor + GateGlow, rich weather/time variety, 3D merchant + voice, hurt_breath loop', async () => {
    const { UI_LOOK, uiSceneUniforms, updateUiSceneUniforms } = await import('../src/present/look/uiLook');
    const u = uiSceneUniforms();
    UI_LOOK.modalDim = 1;
    updateUiSceneUniforms(u, true);
    expect(u.uUiModalDim.value).toBe(1);
    UI_LOOK.modalDim = 0;
    updateUiSceneUniforms(u, true);
    expect(u.uUiModalDim.value).toBe(0);

    // Steam Console manualRowLayout + live 3D dojoStage invariant (3-pick reroll removed in act-169; bamboo scroll retired in act-199)
    expect(SRC['src/present/act/cards3d.ts']).toContain('manualRowLayout');
    expect(SRC['src/present/act/cards3d.ts']).toContain('this.dojoStage');
    expect(SRC['src/present/act/cards3d.ts']).not.toContain('rerollPlaque()');
    expect(SRC['src/present/act/show.ts']).toContain('UI_LOOK.modalDim');
    expect(SRC['src/present/act/show.ts']).toContain('HideoutTrailAtmosphere');
    expect(SRC['src/present/act/show.ts']).toContain("sayMerchant('greet')");
    expect(SRC['src/present/act/show.ts']).toContain("sayMerchant('buy')");
    expect(SRC['src/present/act/prologue.ts']).toContain('setHurtBreath(true)');
    expect(SRC['src/present/act/prologue.ts']).toContain('setHurtBreath(false)');

    const { HIDEOUT } = await import('../src/present/act/hideout');
    expect(HIDEOUT.exit.z).toBeGreaterThanOrEqual(9.0);
    expect(HIDEOUT.floor.z1).toBeGreaterThanOrEqual(10.0);

    const { TIMES, WEATHER_OF, pickSpec } = await import('../src/present/asm/pick');
    const { moodFor, weatherAmbient, lampFor } = await import('../src/present/asm/sky');
    expect(TIMES.length).toBeGreaterThanOrEqual(6);
    expect(WEATHER_OF.autumn).toContain('storm');
    expect(WEATHER_OF.autumn).toContain('embers');
    for (const tm of TIMES) {
      expect(moodFor(tm, 'autumn', 'storm').sky).toBe(true);
      expect(lampFor(tm, 'storm')).toBeGreaterThan(0);
    }
    expect(weatherAmbient('storm', 'autumn', 'overcast', true).some(a => a.kind === 'storm')).toBe(true);
    expect(weatherAmbient('embers', 'autumn', 'sunset', true).some(a => a.kind === 'embers')).toBe(true);

    // Check pickSpec consecutive variety
    const { HANMO_LOCALES } = await import('../src/present/asm/hanmo');
    const { LAYOUTS } = await import('../src/present/asm/layouts');
    const recent: ReturnType<typeof pickSpec>[] = [];
    for (let i = 0; i < 6; i++) {
      const sp = pickSpec(100 + i * 37, HANMO_LOCALES, LAYOUTS, recent, { season: 'autumn' });
      if (recent.length) expect(sp.time).not.toBe(recent[recent.length - 1].time);
      recent.push(sp);
    }
    expect(new Set(recent.map(s => s.time)).size).toBeGreaterThanOrEqual(4);
    expect(new Set(recent.map(s => s.weather)).size).toBeGreaterThanOrEqual(3);

    // 3D traveling merchant actor builds & updates cleanly without NaN
    const { HIDEOUT_MERCHANT } = await import('../src/present/act/hideout_people');
    const { BattleActor } = await import('../src/present/bestiary/battle');
    const merchant = new BattleActor(HIDEOUT_MERCHANT);
    merchant.update(0.5);
    expect(merchant.height).toBeGreaterThan(1.5);
    merchant.dispose();
    expect(SRC['src/present/act/stations.ts']).toContain('new BattleActor(HIDEOUT_MERCHANT)');
    expect(SRC['src/present/act/stations.ts']).toContain('track.position.set');

    // All new Breeze TTS 2 voice clips exist and are bundled via voice.ts
    const { hasVoiceAsset } = await import('../src/audio/voice');
    for (const rel of [
      'jiangjin/pro_wake_2.mp3',
      'jiangjin/hurt_breath.mp3',
      'merchant/greet_0.mp3',
      'merchant/greet_1.mp3',
      'merchant/buy_0.mp3',
      'merchant/buy_1.mp3',
    ]) {
      expect(hasVoiceAsset(rel), rel).toBe(true);
    }
  });

  it('act-129 invariants: complete white-haired head under conical hat, cutscene hides NPC prompts, far-end exit corridor, voice-matched portraits, WeChat pop-free audio', async () => {
    // 1. fine_hat.vox head is 100% complete and identical to fine_white.vox head (no flat y=49 cut-off)
    const voxMap = import.meta.glob('../vox/fine_*.vox', { eager: true, import: 'default' }) as Record<string, string>;
    const b64 = (s: string) => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
    const { readVox } = await import('../src/present/look/vox');
    const whiteVox = readVox(b64(voxMap['../vox/fine_white.vox']));
    const hatVox = readVox(b64(voxMap['../vox/fine_hat.vox']));
    const wHead = whiteVox.models.find(m => m.name === 'head');
    const hHead = hatVox.models.find(m => m.name === 'head');
    expect(wHead).toBeTruthy();
    expect(hHead).toBeTruthy();
    expect(hHead!.voxels.length).toBe(wHead!.voxels.length);
    expect(hatVox.models.some(m => m.name === 'hrA1')).toBe(true);

    // 2. Departure exit sits at the far end of the outer corridor (z >= 13.0)
    const { HIDEOUT } = await import('../src/present/act/hideout');
    expect(HIDEOUT.exit.z).toBeGreaterThanOrEqual(13.0);
    expect(HIDEOUT.floor.z1).toBeGreaterThanOrEqual(14.0);

    // 3. Cutscenes & dialogue suppress all hideout NPC prompts, 3D bubbles/!, and ground rings
    const showSrc = SRC['src/present/act/show.ts'];
    expect(showSrc).toMatch(/this\.phase = 'talk';[^\n]*this\.hideHideoutLabels\(\)/);
    expect(showSrc).toMatch(/this\.phase = 'cine';[^\n]*this\.hideHideoutLabels\(\)/);
    expect(showSrc).toContain('m.exc.visible = false; m.bub.visible = false;');
    expect(showSrc).toContain('rm.opacity = uiClear ?');

    // 4. Voice-matched emotion portraits (including new duwu_grin.png, fixed sentry2/jiangjin_hat)
    const portraitFiles = import.meta.glob('../src/assets/portraits/*.png', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>;
    expect(portraitFiles['../src/assets/portraits/duwu_grin.png']).toBeTruthy();
    expect(portraitFiles['../src/assets/portraits/sentry2.png']).toBeTruthy();
    expect(portraitFiles['../src/assets/portraits/jiangjin_hat.png']).toBeTruthy();
    expect(portraitFiles['../src/assets/portraits/jiangjin_hat_fierce.png']).toBeTruthy();
    const dlgSrc = SRC['src/present/act/dialogue.ts'];
    expect(dlgSrc).toContain("want = 'duwu_grin'");
    expect(dlgSrc).toContain('捡了便宜|值钱货');
    expect(dlgSrc).toContain('跨不进去');
    expect(dlgSrc).not.toContain('醒|……|刀呢');

    // 5. WeChat closing electrical-pop fix (native outGate ramp + softSuspend + noFilter compressor bypass)
    const glueMap = import.meta.glob('../wechat/glue.js', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const glueSrc = glueMap['../wechat/glue.js'] ?? '';
    expect(glueSrc).toContain('outGate');
    expect(glueSrc).toContain('softSuspend');
    expect(SRC['src/audio/audio.ts']).toContain('if (this.noFilter)');

    // 6. Occluded interactive props receive silhouette outlines via setPropOcc
    expect(showSrc).toContain('setPropOcc(this.stele?.g');
    expect(showSrc).toContain('setPropOcc(this.exitSign');
    expect(showSrc).toContain('setPropOcc(s.g, k); setPropOcc(s.sign, k)');
    expect(showSrc).toContain('setActorOcc(this.stations.merchant.root');
  });

  it('act-130 invariants: gentler 一闪 full-screen flash & clean snowWind SFX', async () => {
    const showSrc = SRC['src/present/act/show.ts'];
    // 一闪 draw & delayed burst flash intensities lowered so they never blind the screen
    expect(showSrc).toContain("this.flashScreen(o.soft ? 0.05 : 0.16, 0xfff4dc)");
    expect(showSrc).toContain("this.flashScreen(0.22, 0xfff6e4)");
    expect(showSrc).toContain("GRADE.flash = this.flashK * 0.62");
  });

  it('act-131 invariants: boss death routs surviving minions & slain story bosses are replaced by random Boss Pool', async () => {
    // Load all foe models, AI, regions, and boss pool
    await import('../src/present/act/foes/hj_models');
    await import('../src/present/act/foes/ly_models');
    await import('../src/present/act/foes/xp_models');
    await import('../src/present/act/foes/r45_models');
    await import('../src/present/act/regions');
    const { BOSS_POOL_IDS, isPoolBoss, isStoryBossDead, pickPoolBoss, resolveBossRoomWaves } = await import('../src/present/act/bossPool');
    const { ROSTER } = await import('../src/present/bestiary/models');
    const rosterIds = new Set(ROSTER.map(m => m.id));

    // 1. All 6 pool bosses registered in EDEFS as bosses with valid models
    expect(BOSS_POOL_IDS.length).toBeGreaterThanOrEqual(6);
    for (const id of BOSS_POOL_IDS) {
      const def = EDEFS[id];
      expect(def, id).toBeTruthy();
      expect(def.boss, id).toBe(true);
      expect(rosterIds.has(def.model), `model ${def.model} for ${id}`).toBe(true);
      expect(isPoolBoss(id)).toBe(true);
    }

    // 2. Story boss alive -> keeps canonical story boss untouched
    const used = new Set<string>();
    const aliveRes = resolveBossRoomWaves([['hj_blade'], ['hj_boss', 'hj_mob']], 0, {}, used);
    expect(aliveRes.replaced).toBe(false);
    expect(aliveRes.waves[1][0]).toBe('hj_boss');

    // 3. Story boss slain -> never resurrects; replaced by random non-repeating pool boss across regions
    const seenAllDead = { ch1_boss_after: 1, ch2_boss_after: 1, ch3_boss_after: 1, ch4_boss_after: 1, cuixuan_dead: 1 };
    const storyBosses = ['hj_boss', 'ly_boss', 'xp_boss', 'wl_boss', 'cx_boss'];
    const picked = new Set<string>();
    for (let ri = 0; ri < 5; ri++) {
      expect(isStoryBossDead(ri, seenAllDead)).toBe(true);
      const res = resolveBossRoomWaves([['hj_mob'], [storyBosses[ri], 'hj_mob']], ri, seenAllDead, used);
      expect(res.replaced).toBe(true);
      expect(res.bossKind).toBeTruthy();
      expect(storyBosses).not.toContain(res.bossKind);
      expect(isPoolBoss(res.waves[1][0])).toBe(true);
      expect(res.waves[1][1]).toBe('hj_mob');
      picked.add(res.waves[1][0]);
    }
    expect(picked.size).toBe(5); // zero repeats within a single run!

    // Ending B spares Cui Xuan (cuixuan_dead absent) -> Cui Xuan stays alive for Ch5
    expect(isStoryBossDead(4, { ch1_boss_after: 1, ch4_boss_after: 1, ending_b: 1 })).toBe(false);

    // Exhausting all 6 pool entries recycles cleanly
    const sixth = pickPoolBoss(used);
    expect(isPoolBoss(sixth)).toBe(true);
    expect(picked.has(sixth)).toBe(false);
    const seventh = pickPoolBoss(used);
    expect(isPoolBoss(seventh)).toBe(true);

    // 4. Boss death immediately routs minions & prevents late spawns / dead-boss CH_AFTER replay
    const showSrc = SRC['src/present/act/show.ts'];
    expect(showSrc).toContain('this.routMinions(f.pos)');
    expect(showSrc).toContain('this.bossDefeated = true');
    expect(showSrc).toContain('if (this.phase !== \'fight\' || this.bossDefeated) return null;');
    expect(showSrc).toContain('!this.poolBossRoom && CH_AFTER[ai]?.length');
  });

  it('act-135: boss summons & prologue ambushers enter over outer walls (never pop out of thin air) and elite HP bars are visually distinct', () => {
    // 1. Boss summon call sites route through w.spawnReinforce (ly_boss Task 5 #1 removed periodic minion waves for pure 1v1 duel)
    for (const file of [
      'src/present/act/enemy.ts',
      'src/present/act/foes/xp_ai.ts',
      'src/present/act/foes/r45_ai.ts',
    ]) {
      expect(SRC[file], `${file} must route boss summons through w.spawnReinforce`).toContain('w.spawnReinforce');
    }
    expect(SRC['src/present/act/foes/ly_ai.ts']).not.toContain('spawnFoe(');

    // 2. show.ts provides guaranteed perimeter wall-vault entry for both wave spawns and boss reinforcements, plus prologue perimeter vaulting
    const showSrc = SRC['src/present/act/show.ts'];
    expect(showSrc).toContain('private entryFromGuaranteed(');
    expect(showSrc).toContain('private spawnReinforce(');
    expect(showSrc).toContain('spawnReinforce: (kind, idx) => this.spawnReinforce(kind, idx)');
    expect(showSrc).toContain('this.entryFromGuaranteed(p, hp, i, zb ?? null, sz)');
    expect(showSrc).toContain('!this.entering.some(e => e.f === f)');
    // Opening 4 Yellow Turban ambushers start strictly outside the arena perimeter, hidden before j.t0, and climb+vault over walls
    expect(showSrc).toContain('const crest = V3(to.x + dx * edgeDist, 0, to.z + dz * edgeDist);');
    expect(showSrc).toContain('const from = V3(crest.x + dx * 0.9, 0, crest.z + dz * 0.9);');
    expect(showSrc).toContain('f.a.root.visible = false;');
    expect(showSrc).toContain('if (el < 0) { f.a.root.visible = false; continue; }');

    // 3. hud.ts renders larger forged-gold framed elite HP bars with diamond emblem, sheen, '精英' tag, and leak-free cleanup
    const hudSrc = SRC['src/present/act/hud.ts'];
    expect(hudSrc).toContain('ELITE_RIM');
    expect(hudSrc).toContain('ELITE_FILL');
    expect(hudSrc).toContain('this.newBar(!!f.elite)');
    expect(hudSrc).toContain('const bw = (f.elite ? 92 : 58) * this.k, bh = (f.elite ? 12 : 8) * this.k;');
    expect(hudSrc).toContain("localize('精英')");
    expect(hudSrc).toContain("this.L.text.hide('act.el.' + uid)");
    expect(hudSrc).toContain('const vis = this.on && !this.inDuel && p.z < 1 && f.a.root.visible;');   // QTE 中景时收起头顶血条（4f1c834）
  });

  it('act-137: boss first-kill kneel & mid-dialogue execution, articulated wall-vault, zero-shove dash pass-through, and restrained distinct weapon VFX', () => {
    const showSrc = SRC['src/present/act/show.ts'];
    const proSrc = SRC['src/present/act/prologue.ts'];
    const heroSrc = SRC['src/present/act/hero.ts'];
    const arcSrc = SRC['src/present/act/slashArc.ts'];

    // 1. Boss first-kill kneel & mid-dialogue execution slash (never sinks underground before CH_AFTER!)
    expect(proSrc).toContain('export function bossKneelDefeatPose(');
    expect(showSrc).toContain('private isFirstStoryBossKill()');
    expect(showSrc).toContain('const holdKneel = bossClear && !fell && this.isFirstStoryBossKill();');
    expect(showSrc).toContain('private stageBossAfterScene(ai: number, opts?: { route?: \'south\' | \'north\' })');
    expect(showSrc).toContain('onActionDone: () => {');
    expect(showSrc).toContain('heroHoldThroatPose(this.hero.a, throatStop, afterT)');

    // 2. Articulated parkour wall-vault (climb -> perch -> leap -> land -> sprint-in)
    expect(proSrc).toContain('export function poseWallVault(');
    expect(showSrc).toContain('poseWallVault(f.a, ent.posePhase, ent.poseU)');
    expect(showSrc).toContain('poseWallVault(f.a, pPhase, pU)');

    // 3. Dash passes cleanly through enemies with ZERO body shoving
    expect(heroSrc).toContain("const phasing = this.dodgeWin || this.st === 'dash'");
    expect(showSrc).toContain("h.st === 'reel' || h.airborne || h.dodgeWin");
    expect(showSrc).toContain('if (a.isHero && b.f) { wa = 1; wb = 0; }');

    // 4. Restrained, distinct weapon & move VFX (no neon purple thunder or garish page-game bloom)
    expect(arcSrc).not.toContain('0x7056a8');
    expect(arcSrc).not.toContain('0x6244c0');
    expect(arcSrc).toContain('const szMul = isThunder ? 1.14 : isFrost ? 0.80');
    expect(arcSrc).toContain('const wScale = Math.max(0.62, Math.min(1.18, o.width));');
    expect(showSrc).not.toContain('0x7a58d8');
    expect(showSrc).not.toContain('0x8a64f0');

    // 5. act-138 / build-rework: every upgraded combo / manual / boon move emits crisp, unmistakable 3D voxel signature VFX
    expect(arcSrc).toContain('ringArc(');
    expect(showSrc).toContain("slashArc.line({ a, b, width: 1.18, y: 1.0, palette: 'thunder_heavy'");
    expect(showSrc).toContain("slashArc.ringArc(at, r, 0.92, gold ? 'thunder_heavy' : 'spin'");
    expect(showSrc).toContain('if (o.keepCut)');
    expect(showSrc).toContain("slashArc.clashCross(c, side, -0.58, 'iai'");
    expect(showSrc).toContain("slashArc.clashCross(at, last ? V3(fx, 0, fz) : side");
    expect(heroSrc).toContain('bigSpin: this.bigSpin');
    expect(heroSrc).toContain('keepCut: this.keepCut && this.hits === 1');

    // 6. 3-tier build rework + 截脉点穴 (interrupt-only acupoint control) invariants
    expect(heroSrc).not.toContain('this.moves.keep');
    expect(heroSrc).not.toContain('this.moves.dbl');
    expect(showSrc).toContain("popPix('点穴！'");
    expect(showSrc).toContain('this.pinFoe(f, isBoss(f));');
    expect(showSrc.match(/this\.pinFoe\(/g)?.length).toBe(1);
    expect(showSrc).toContain("if (isControlled && hasBoon(this.perks, 'exploit'))");
  });

  it('act-218: onboarding overhaul — 3-door prologue + 2 fake forks, dart interrupt/detonate, heavy slam plates & broken bridges, interactive dialogue, early manual & terse voiced smith', async () => {
    const showSrc = SRC['src/present/act/show.ts'];
    const dlgSrc = SRC['src/present/act/dialogue.ts'];
    const puzSrc = SRC['src/present/act/puzzles.ts'];
    const voiceSrc = SRC['src/audio/voice.ts'];

    // 1. Dart combat utility: windup interrupt (断招) + melee dart detonation (爆镖)
    expect(showSrc).toContain("popPix('断招'");
    expect(showSrc).toContain("popPix('爆镖'");

    // 2. Heavy Slam Plate (aerial plunge 劈山) + Broken Bridge traversal cue visible during combat
    expect(puzSrc).toContain('hitSlam(');
    expect(showSrc).toContain('this.pieces?.hitSlam(');
    expect(showSrc).toContain("this.worldPlates.setTag('pz.gap'");

    // 3. Three-door prologue (1 -> 2 pro_bridge -> 3 Cui Xuan) + 2 fake forks + guaranteed Unseen Blade QTE + starter herb
    expect(showSrc).toContain("this.forceMap = 'pro_bridge'");
    expect(showSrc).toContain('this.proFork1Arch');
    expect(showSrc).toContain('this.proFork2Idx');
    expect(showSrc).toContain('this.proUltDone');
    expect(showSrc).toContain("seeOnce('wake_starter_herb')");

    // 4. Interactive dialogue choices + Detroit-style action beats
    expect(dlgSrc).toContain('export interface ChoiceOption');
    expect(dlgSrc).toContain('paintChoices(');
    expect(dlgSrc).toContain('paintAction(');
    const { PRO_AMBUSH, PRO_CUIXUAN, PRO_FALL, PRO_DAWN, PRO_WAKE, DEATH_POOL } = await import('../src/present/act/scripts');
    expect(PRO_AMBUSH.some(l => !!l.choices?.length)).toBe(true);
    expect(PRO_AMBUSH.some(l => !!l.action)).toBe(true);
    expect(PRO_CUIXUAN.some(l => !!l.choices?.length)).toBe(true);
    expect(PRO_FALL.some(l => !!l.action)).toBe(true);
    expect(PRO_DAWN.some(l => !!l.action)).toBe(true);
    expect(PRO_WAKE.some(l => !!l.choices?.length)).toBe(true);
    expect(PRO_WAKE.some(l => !!l.action)).toBe(true);

    // 5. Act 1 Room 3 early manual guarantee
    const { doorsFrom } = await import('../src/present/act/run');
    for (let s = 0; s < 10; s++) {
      const doors = doorsFrom(1, ['fight', 'fight'], () => (s + 0.13) % 1, 0);
      expect(doors.some(d => d.reward?.k === 'manual')).toBe(true);
    }

    // 6. Terse voiced blacksmith (冯铁臂): no longer mute, concise lines, registered in voice.ts
    expect(dlgSrc).not.toContain("fengtiebi: { name: '冯铁臂', side: 'R', mute: true }");
    expect(DEATH_POOL.fengtiebi.every(line => !line.startsWith('（') && line.length <= 16)).toBe(true);
    expect(voiceSrc).toContain("['fengtiebi', 'forge_built'");

    // 7. v2 fixes: tactical dart targeting past front-row grunts, immediate post-clear rewards across 3 prologue doors, real HUD Attack button action prompt
    const heroSrc = SRC['src/present/act/hero.ts'];
    const hudSrc = SRC['src/present/act/hud.ts'];
    expect(heroSrc).toContain('private dartPick(');
    expect(heroSrc).toContain('isRangedFoe(f)');
    expect(showSrc).toContain('d.aimTarget && d.aimTarget !== f');
    expect(showSrc).toContain('const PRO_OUTER_WAVES');
    expect(hudSrc).toContain('setActionPrompt(');
    expect(hudSrc).toContain('attackAnchor(');
    expect(dlgSrc).toContain('actionState(');

    // 8. Opening CG overhaul (extended title-snow burning compound + memory shader + white-fog flash decay)
    const postSrc = SRC['src/present/look/post.ts'];
    const titleSrc = SRC['src/present/act/title.ts'];
    const coldSrc = SRC['src/present/act/coldopen.ts'];
    expect(postSrc).toContain('uMemory');
    expect(postSrc).toContain('memory: 0');
    expect(titleSrc).toContain('function burnHanshanCompound(');
    expect(coldSrc).toContain('export function compoundColdOpenShots(');
    expect(showSrc).toContain('compoundColdOpenShots(');
    expect(dlgSrc).toContain('private flashLeft = 0');

    // 9. act-223 / act-256 polish: chunky upright pixel-art Blaze + Bayer smoke + pure Sumi-ink memory edge fade (softDream) + open-south slow rear-tracking prologue walk
    expect(titleSrc).toContain('function flamePlumeMat(');
    expect(titleSrc).toContain('float bayer4(');
    expect(postSrc).toContain('softDream');
    expect(postSrc).not.toContain('uMemoryStyle');
    expect(showSrc).toContain("pack: 'pro-village', openFront: true");
    expect(showSrc).not.toContain('Reverse front-3/4 angle');

    // 10. Opening draw-clash beat + act-225 Detroit-style swipe gestures, full dialogue branch audit & original cutscene speed
    const drawLine = PRO_AMBUSH.find(l => !!l.action);
    expect(drawLine?.action?.verb).toBe('拔刀迎敌');
    expect(drawLine?.action?.swipe).toBe('right');
    expect(drawLine?.action?.hold ?? 0).toBe(0);
    const silentOpt = PRO_AMBUSH.flatMap(l => l.choices ?? []).find(c => c.id === 'amb_draw');
    expect(silentOpt?.end).toBe(true);
    expect(showSrc).toContain('private playOpeningDrawClash(');
    expect(SRC['src/present/act/prologue.ts']).toContain('export function poseFoeBladeBlock(');

    // 11. act-225: All interactive story beats use directional swipe gestures + matching keyboard/gamepad controls
    expect(PRO_FALL.find(l => !!l.action)?.action?.swipe).toBe('right');
    expect(PRO_DAWN.find(l => !!l.action)?.action?.swipe).toBe('up');
    expect(PRO_WAKE.find(l => !!l.action)?.action?.swipe).toBe('up');
    expect(dlgSrc).toContain('paintSwipeAction(');
    expect(dlgSrc).toContain('swipeKey(');
    expect(dlgSrc).toContain('swipePad(');

    // 12. act-225: Full dialogue branch audit — PRO_CUIXUAN has zero unconditional fall-through after cx_ask, PRO_WAKE keeps full context & name intro on both branches
    expect(PRO_CUIXUAN.length).toBe(3);
    const cxAsk = PRO_CUIXUAN[2].choices?.find(c => c.id === 'cx_ask');
    expect(cxAsk?.reply?.some(l => /能活过这三招/.test(l.text))).toBe(true);
    expect(cxAsk?.reply?.some(l => /好灵的耳朵/.test(l.text))).toBe(false);
    expect(PRO_WAKE.some(l => /图行头？/.test(l.text))).toBe(true);
    const wakeChoice = PRO_WAKE.find(l => l.choices?.some(c => c.id === 'wake_refuse'))?.choices ?? [];
    for (const opt of wakeChoice) {
      expect(opt.reply?.some(l => /刘白/.test(l.text))).toBe(true);
      expect(opt.reply?.some(l => /破瓦窑/.test(l.text))).toBe(true);
    }

    // 13. act-225: Original cutscene speed restored (Du Wu rescue dawnShots uses natural step(dt), zero 1.65x speedup!)
    const proSrc = SRC['src/present/act/prologue.ts'];
    expect(proSrc).not.toContain('step(dt * 1.65)');
    expect(proSrc).toContain('{ dur: 2.7, ease: \'out\'');
    expect(proSrc).toContain('{ dur: 2.9, ease: \'linear\'');
    expect(proSrc).toContain('{ dur: 3.1, ease: \'out\'');

    // 14. Post-interaction 3-phase dialogue feedback: choice commit stamp, swipe lock-in burst, UI-free 3D postBeat hold, Han-seal echo & prone wrist-grab fix
    expect(dlgSrc).toContain('private choiceCommit:');
    expect(dlgSrc).toContain('private actionCommit:');
    expect(dlgSrc).toContain('private postBeat:');
    expect(dlgSrc).toContain('private paintSwipeBurst(');
    expect(dlgSrc).toContain('private paintEcho(');
    expect(proSrc).toContain('const grab = this.lying ? smK(this.reach) : 0;');
    for (const seq of [PRO_AMBUSH, PRO_CUIXUAN, PRO_WAKE]) {
      for (const opt of seq.flatMap(l => l.choices ?? [])) {
        expect(opt.sfx, `choice ${opt.id} missing sfx`).toBeTruthy();
        expect(opt.echo, `choice ${opt.id} missing echo`).toBeTruthy();
        if (!opt.end) expect(opt.postBeat ?? 0, `choice ${opt.id} missing postBeat`).toBeGreaterThanOrEqual(0.25);
      }
    }
    expect(PRO_FALL.find(l => !!l.action)?.action?.postBeat ?? 0).toBeGreaterThanOrEqual(0.6);
    expect(PRO_DAWN.find(l => !!l.action)?.action?.postBeat ?? 0).toBeGreaterThanOrEqual(0.5);
    expect(PRO_WAKE.find(l => !!l.action)?.action?.postBeat ?? 0).toBeGreaterThanOrEqual(0.8);
  });

  it('act-234: per-weapon mobility (doubleJump/keepComboDash), distinct attack cadence, and Hades-style hitstun & anti-stunlock', async () => {
    const { WEAPONS } = await import('../src/present/act/weapons');
    const { damageFoe } = await import('../src/present/act/enemy');
    const THREE = await import('three');

    // 1. Mobility split across the 4 Wen-family blades
    expect(WEAPONS.hanshan.doubleJump).toBe(true);
    expect(WEAPONS.hanshan.keepComboDash).toBe(false);
    expect(WEAPONS.frost.doubleJump).toBe(true);
    expect(WEAPONS.frost.keepComboDash).toBe(true);
    expect(WEAPONS.blunt.doubleJump).toBe(false);
    expect(WEAPONS.blunt.keepComboDash).toBe(true);
    expect(WEAPONS.thunder.doubleJump).toBe(false);
    expect(WEAPONS.thunder.keepComboDash).toBe(false);
    expect(WEAPONS.thunder.armorDr).toBeCloseTo(0.35, 2);
    expect(WEAPONS.thunder.cuts[1].hyperArmor).toBe(true);
    expect(WEAPONS.thunder.cuts[2].hyperArmor).toBe(true);

    // 2. Crisp light-to-heavy attack cadence hierarchy: frost < hanshan < blunt < thunder
    expect(WEAPONS.frost.cuts[0].durMul).toBeLessThan(WEAPONS.hanshan.cuts[0].durMul);
    expect(WEAPONS.hanshan.cuts[0].durMul).toBeLessThan(WEAPONS.blunt.cuts[0].durMul);
    expect(WEAPONS.blunt.cuts[0].durMul).toBeLessThan(WEAPONS.thunder.cuts[0].durMul);

    const mkFoe = (opts: { poise: number; boss?: boolean }) => ({
      kind: 'hj_blade', role: opts.boss ? 'boss' : opts.poise > 0 ? 'brute' : 'blade',
      d: { poise: opts.poise, mass: 1, r: 0.44, boss: !!opts.boss },
      hp: 300, maxHp: 300, poise: opts.poise, brokenT: 0, poiseIdleT: 0, poiseBreaks: 0,
      pos: new THREE.Vector3(2, 0, 0), vel: new THREE.Vector3(), yaw: 0,
      st: 'move', t: 0, dur: 0, cd: 0, inv: 0, attacking: false, hitHero: false,
      lunge: null, combo: 0, tele: null, extra: [], mem: {},
      a: { root: new THREE.Object3D(), chest: () => new THREE.Vector3(2, 1, 0), tint: () => {}, hurt: () => {}, hit: () => {}, play: () => {} },
    }) as any;
    const from = new THREE.Vector3(0, 0, 0);

    // 3. Unarmored mob: light hit = 0.15s stagger, heavy hit = 0.42s stagger, 3rd rapid hit triggers 1.35s anti-stunlock poiseArmorT!
    const mob = mkFoe({ poise: 0 });
    damageFoe(mob, 8, from, { heavy: false, quiet: true });
    expect(mob.st).toBe('stagger');
    expect(mob.dur).toBeCloseTo(0.15, 2);
    expect(mob.staggerCnt).toBe(1);

    mob.st = 'move';
    damageFoe(mob, 14, from, { heavy: true, quiet: true });
    expect(mob.st).toBe('stagger');
    expect(mob.dur).toBeCloseTo(0.42, 2);
    expect(mob.staggerCnt).toBe(2);

    mob.st = 'move';
    damageFoe(mob, 8, from, { heavy: false, quiet: true });
    expect(mob.poiseArmorT).toBeCloseTo(1.35, 2);

    // 4th hit while poiseArmorT > 0 must NOT interrupt windup!
    mob.st = 'windup'; mob.t = 0.1; mob.dur = 0.9;
    damageFoe(mob, 12, from, { heavy: true, quiet: true });
    expect(mob.st).toBe('windup');

    // 4. Poise elite: immune to stagger while poise > 0; after break, heavy attacks refresh brief 0.28s stagger (capped at 2 per break)
    const elite = mkFoe({ poise: 30 });
    elite.st = 'windup'; elite.t = 0.1; elite.dur = 1.0;
    damageFoe(elite, 10, from, { heavy: true, poiseDmg: 10, quiet: true });
    expect(elite.st).toBe('windup');
    damageFoe(elite, 25, from, { heavy: true, poiseDmg: 25, quiet: true });
    expect(elite.st).toBe('stagger');
    expect(elite.brokenT).toBeGreaterThan(0);

    elite.st = 'move';
    damageFoe(elite, 14, from, { heavy: true, quiet: true });
    expect(elite.st).toBe('stagger');
    expect(elite.dur).toBeCloseTo(0.28, 2);
    elite.st = 'move';
    damageFoe(elite, 14, from, { heavy: true, quiet: true });
    expect(elite.st).toBe('stagger');
    elite.st = 'windup'; elite.t = 0.1; elite.dur = 1.0;
    damageFoe(elite, 14, from, { heavy: true, quiet: true });
    expect(elite.st).toBe('windup'); // capped at 2 refreshes!

    // 5. Boss: stays immune to normal attack hitstun even during brokenT
    const boss = mkFoe({ poise: 30, boss: true });
    damageFoe(boss, 35, from, { heavy: true, poiseDmg: 35, quiet: true });
    expect(boss.brokenT).toBeGreaterThan(0);
    boss.st = 'windup'; boss.t = 0.1; boss.dur = 1.0;
    damageFoe(boss, 20, from, { heavy: true, quiet: true });
    expect(boss.st).toBe('windup');
  });

  it('prologue Cui Xuan wall-vault post-landing walk stays inside zero-slide IK envelope with planted alternating steps', async () => {
    const THREE = await import('three');
    const { BattleActor } = await import('../src/present/bestiary/battle');
    const { HEROES, motionOf } = await import('../src/present/act/ninjaAct');
    const { bossIntroShots } = await import('../src/present/act/cutscenes');

    const heroActor = new BattleActor(HEROES[0]);
    const bossActor = {
      yaw: Math.PI,
      bones: { blade: { visible: true }, fan: { visible: true } },
      update: () => {},
    } as any;
    const boss = { kind: 'cx_boss', pos: new THREE.Vector3(0, 0, -3.5), a: bossActor } as any;
    const host = {
      hero: { a: heroActor, pos: heroActor.home },
      puppet: () => boss,
      clearPuppets: () => {},
    };

    const shots = bossIntroShots(host, boss, '崔玄', { prologue: true });
    expect(shots.length).toBe(3);
    const [shotA, shotB] = shots;

    // Run Shot 1A (perch + launch) then Shot 1B (drop + 3-point land + walk) at fixed 60 FPS
    const dt = 1 / 60;
    for (const [atT, fn] of shotA.at ?? []) if (atT === 0) fn();
    for (let t = 0; t < shotA.dur; t += dt) shotA.tick?.(t, dt);

    let maxV = 0, maxRun = 0, cruiseSlipSum = 0, cruiseSlipN = 0, cruiseYawErrMax = 0;
    let prevFoot = -1, px = 0, pz = 0, footSwaps = 0;
    let prevPos = heroActor.home.clone();
    let walkFrames = 0;
    for (let t = 0; t < shotB.dur; t += dt) {
      shotB.tick?.(t, dt);
      const cur = heroActor.home.clone();
      const dx = cur.x - prevPos.x, dz = cur.z - prevPos.z;
      const d = Math.hypot(dx, dz), v = d / dt;
      // Grounded post-landing walk frames (after AIR_B + LAND_DUR)
      if (heroActor.root.position.y < 0.05 && t > 1.05 && v > 0.15) {
        walkFrames++;
        if (v > maxV) maxV = v;
        const r = motionOf(heroActor).run;
        if (r > maxRun) maxRun = r;
        heroActor.root.updateMatrixWorld(true);
        const fl = heroActor.bones.footL.localToWorld(new THREE.Vector3(0, -0.03, 0.02));
        const fr = heroActor.bones.footR.localToWorld(new THREE.Vector3(0, -0.03, 0.02));
        const foot = fl.y <= fr.y ? 0 : 1;
        const fp = foot === 0 ? fl : fr;
        const inCruise = t > 1.45 && t < shotB.dur - 0.55;
        if (inCruise) {
          const moveYaw = Math.atan2(dx, dz);
          const hdDeg = Math.abs(Math.atan2(Math.sin(moveYaw - heroActor.yaw), Math.cos(moveYaw - heroActor.yaw))) * 180 / Math.PI;
          if (hdDeg > cruiseYawErrMax) cruiseYawErrMax = hdDeg;
          if (foot === prevFoot) {
            cruiseSlipSum += (Math.hypot(fp.x - px, fp.z - pz) / dt) * 100;
            cruiseSlipN++;
          }
        }
        if (prevFoot >= 0 && foot !== prevFoot) footSwaps++;
        prevFoot = foot; px = fp.x; pz = fp.z;
      }
      prevPos.copy(cur);
    }

    const cruiseAvgSlipCmS = cruiseSlipSum / Math.max(1, cruiseSlipN);
    expect(walkFrames).toBeGreaterThan(60);
    expect(maxV).toBeLessThan(2.0);            // strictly below heroWalk 2.2 m/s threshold
    expect(maxRun).toBeLessThan(0.42);         // strictly below heroWalk 0.48 sprint threshold
    expect(footSwaps).toBeGreaterThanOrEqual(3); // real alternating strides, never frozen legs
    expect(cruiseYawErrMax).toBeLessThan(5);   // aligned straight forward during cruise
    expect(cruiseAvgSlipCmS).toBeLessThan(12); // planted-foot slip < 12 cm/s (was 400-573 cm/s!)
    heroActor.dispose();
  });

  it('streamlined tutorial skips attack/dash freezes, requires clear ranged-interruptible target for dart, and prevents stance/parry whiffs', async () => {
    const THREE = await import('three');
    const { Tutorial } = await import('../src/present/act/tutorial');

    const mkUi = () => ({
      scene: new THREE.Scene(),
      w: 1280, h: 720, dpr: 1,
      px: (n: number) => n * 0.01,
      at: () => {},
      text: { set: () => {}, hide: () => {} },
    }) as any;
    const mkInp = () => ({
      move: { x: 0, y: 0 },
      b: {
        attack: { pressed: false, down: false, released: false, held: 0, last: 0 },
        dash: { pressed: false, down: false, released: false, held: 0, last: 0 },
        special: { pressed: false, down: false, released: false, held: 0, last: 0 },
        jump: { pressed: false, down: false, released: false, held: 0, last: 0 },
        ult: { pressed: false, down: false, released: false, held: 0, last: 0 },
      },
    }) as any;
    const mkHero = () => ({
      alive: true, airborne: false, st: 'free', qi: 2, dartAmmo: 3, dartCd: 0,
      pos: new THREE.Vector3(0, 0, 0),
      a: { yaw: 0 },
      tutReadyDash: () => {},
      tutHoldBreath: () => {},
      tutFullCharge: () => {},
    }) as any;

    const tut = new Tutorial(mkUi());
    tut.enabled = true;
    tut.reset();

    // 1. Prologue Room 1: close melee foe & imminent threat must NEVER freeze for attack or dash!
    const h = mkHero();
    const inp = mkInp();
    const grunt = fakeFoe({
      kind: 'hj_blade', role: 'blade', st: 'windup', t: 0.4, dur: 0.5,
      pos: new THREE.Vector3(0, 0, -1.6), // too close for dart (< 2.4m), prime old attack/dash trigger
      d: { ...EDEFS.hj_blade },
    });
    for (let i = 0; i < 40; i++) {
      tut.frame(0.1, { phase: 'fight', prologue: 1, hero: h, inp, foes: [grunt], threats: () => 1 }, false);
      expect(tut.cur).toBeNull();
    }

    // 2. Dart tutorial MUST NOT trigger on a boss, nor when obstructed, nor when foe is not winding up
    const bossWind = fakeFoe({
      kind: 'cx_boss', role: 'ext', st: 'windup', t: 0.1, dur: 0.9,
      pos: new THREE.Vector3(0, 0, -5.0),
      d: { ...EDEFS.cx_boss },
    });
    tut.frame(0.1, { phase: 'fight', prologue: 1, hero: h, inp, foes: [bossWind], threats: () => 0, hasClearShot: () => true }, false);
    expect(tut.cur).toBeNull();

    const archer = fakeFoe({
      kind: 'hj_archer', role: 'archer', st: 'windup', t: 0.1, dur: 0.9,
      pos: new THREE.Vector3(0, 0, -5.4),
      d: { ...EDEFS.hj_archer },
    });
    // Obstructed line of sight -> must NOT trigger
    tut.frame(0.1, { phase: 'fight', prologue: 1, hero: h, inp, foes: [archer], threats: () => 0, hasClearShot: () => false }, false);
    expect(tut.cur).toBeNull();

    // Clear line of sight on winding-up ranged enemy -> triggers 'dart' & guarantees exact target on press!
    let guaranteed: Array<{ id: string; target: Foe | null }> = [];
    tut.frame(0.1, {
      phase: 'fight', prologue: 1, hero: h, inp, foes: [archer],
      threats: () => 0, hasClearShot: () => true,
      onGuarantee: (id, target) => guaranteed.push({ id, target }),
    }, false);
    expect(tut.cur).toBe('dart');

    inp.b.special.pressed = true;
    tut.frame(0.05, {
      phase: 'fight', prologue: 1, hero: h, inp, foes: [archer],
      threats: () => 0, hasClearShot: () => true,
      onGuarantee: (id, target) => guaranteed.push({ id, target }),
    }, false);
    inp.b.special.pressed = false;
    expect(tut.cur).toBeNull();
    expect(guaranteed).toEqual([{ id: 'dart', target: archer }]);

    // 3. Stance/Parry tutorial in Room 4 (Cui Xuan): NEVER triggers while Cui Xuan is merely pacing ('move') or out of reach!
    const cui = fakeFoe({
      kind: 'cx_boss', role: 'ext', st: 'move', t: 0, dur: 0,
      pos: new THREE.Vector3(0, 0, -3.2),
      shape: { k: 'cone', r: 3.0, half: 0.9 } as any,
      d: { ...EDEFS.cx_boss },
    });
    for (let i = 0; i < 30; i++) {
      tut.frame(0.1, { phase: 'fight', prologue: 4, hero: h, inp, foes: [cui], threats: () => 0, inThreat: () => true }, false);
      expect(tut.cur).toBeNull();
    }

    // Once Cui Xuan actually commits a telegraphed windup within reach aimed at Liu Bai -> triggers 'stance'
    cui.st = 'windup'; cui.t = 0.1; cui.dur = 0.96;
    tut.frame(0.1, {
      phase: 'fight', prologue: 4, hero: h, inp, foes: [cui],
      threats: () => 0, inThreat: () => true,
    }, false);
    expect(tut.cur).toBe('stance');

    // Player holds Attack -> enters charge, breath stays held while waiting for Cui Xuan's strike
    let breathHeld = 0;
    h.tutHoldBreath = () => { breathHeld++; };
    h.st = 'charge';
    inp.b.attack.down = true;
    tut.frame(0.05, {
      phase: 'fight', prologue: 4, hero: h, inp, foes: [cui],
      threats: () => 0, inThreat: () => true,
    }, false);
    expect(tut.cur).toBeNull();
    expect(tut.awaitingParry).toBe(true);

    // Next frame while waiting in charge -> breath is actively protected in Room 4 (fixing stale prologue===3 bug!)
    cui.t = 0.72; // 0.24s left -> inside parry window!
    tut.frame(0.05, {
      phase: 'fight', prologue: 4, hero: h, inp, foes: [cui],
      threats: () => 1, inThreat: () => true,
    }, false);
    expect(breathHeld).toBeGreaterThan(0);
    expect(tut.cur).toBe('parry');

    // Player releases Attack -> synchronous onGuarantee('parry', cui) with zero whiff!
    guaranteed = [];
    inp.b.attack.down = false;
    inp.b.attack.released = true;
    tut.frame(0.05, {
      phase: 'fight', prologue: 4, hero: h, inp, foes: [cui],
      threats: () => 1, inThreat: () => true,
      onGuarantee: (id, target) => guaranteed.push({ id, target }),
    }, false);
    expect(tut.cur).toBeNull();
    expect(guaranteed).toEqual([{ id: 'parry', target: cui }]);
  });

  it('first-time QTE triggers teaching slowdown & extended telegraph, then runs full speed on repeat encounters', async () => {
    const THREE = await import('three');
    const { Duel } = await import('../src/present/act/qte');
    const { profileStorage } = await import('../src/platform/crazygames');
    const prevStorage = (globalThis as any).localStorage;
    const store = new Map<string, string>();
    if (!prevStorage) {
      (globalThis as any).localStorage = {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, String(v)); },
        removeItem: (k: string) => { store.delete(k); },
      };
    }
    profileStorage.removeItem('ub.qte');

    const fakeCanvas = () => ({
      width: 300, height: 120,
      getContext: () => ({
        imageSmoothingEnabled: false,
        clearRect: () => {}, fillRect: () => {}, strokeRect: () => {},
        fillStyle: '', strokeStyle: '', lineWidth: 1,
        beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, stroke: () => {}, fill: () => {},
        save: () => {}, restore: () => {}, translate: () => {}, scale: () => {},
      }),
    });
    const prevDoc = (globalThis as any).document;
    if (!prevDoc) (globalThis as any).document = { createElement: () => fakeCanvas() };

    try {
      const inp = {
        lastDevice: 'key' as const,
        latch: () => {},
        b: {
          attack: { pressed: false, down: false, released: false, held: 0, last: 0 },
          jump: { pressed: false, down: false, released: false, held: 0, last: 0 },
        },
      } as any;
      const hero = {
        alive: true, r: 0.38, y: 0, st: 'free', qi: 1, inv: 0, parryT: 0, iaiBonus: false,
        pos: new THREE.Vector3(0, 0, 0), vel: new THREE.Vector3(),
        a: { yaw: 0, act: null, play: () => {}, chest: () => new THREE.Vector3(0, 1, 0), head: () => new THREE.Vector3(0, 1.8, 0), fwd: () => new THREE.Vector3(0, 0, -1) },
        forceFree: () => {}, clearInput: () => {}, scriptPose: null as any,
      } as any;
      const foe = fakeFoe({
        kind: 'hj_blade', role: 'blade', elite: true, st: 'move',
        pos: new THREE.Vector3(0, 0, -2.0),
        a: {
          yaw: 0, act: null, root: { visible: true },
          play: () => {}, setRunning: () => {},
          chest: () => new THREE.Vector3(0, 1, -2), head: () => new THREE.Vector3(0, 1.8, -2),
        } as any,
        d: { ...EDEFS.hj_blade },
      });
      const host = {
        L: { w: 1280, h: 720, dpr: 1, text: { scene: new THREE.Scene(), hide: () => {} } },
        hud: () => ({ k: 1, btnKick: () => {}, btns: { attack: { down: false, pid: null } } }),
        inp,
        hero: () => hero,
        foes: () => [foe],
        grid: () => null,
        canRun: () => true,
        tutEnabled: () => true,
        log: () => {},
        solids: () => [],
        bannerY: () => 0,
        clamp: () => {},
        hitFoe: () => {},
        feel: () => {},
        hurtHero: () => {},
        addIntent: () => {},
        camKick: () => {}, camPunch: () => {}, vibrate: () => {},
      } as any;

      const duel = new Duel(host);

      // First chain QTE: telegraph stays active past normal 0.42s (extended to 1.00s), then slows down on Beat 0!
      expect(duel.force('chain')).toBe(true);
      duel.frame(0.016);
      expect(duel.state.first).toBe(true);
      expect(duel.state.stage).toBe('telegraph');
      duel.frame(0.55); // past normal 0.42s, still in extended 1.00s first-time telegraph!
      expect(duel.state.stage).toBe('telegraph');
      expect(duel.state.teachSlow).toBeGreaterThan(0);

      // Advance into run and up to beat 0 convergence zone -> teaching slowmo engages (teachSlow > 0)!
      duel.frame(0.50);
      expect(duel.state.stage).toBe('run');
      let sawRunSlow = false;
      for (let i = 0; i < 60; i++) {
        duel.frame(0.04);
        if (duel.state.stage === 'run' && duel.state.teachSlow > 0) { sawRunSlow = true; break; }
      }
      expect(sawRunSlow).toBe(true);
      duel.abort();

      // Second chain QTE: NOT first-time -> normal crisp 0.42s telegraph & zero teaching slowdown!
      expect(duel.force('chain')).toBe(true);
      duel.frame(0.016);
      expect(duel.state.first).toBe(false);
      expect(duel.state.teachSlow).toBe(0);
      duel.frame(0.45); // already past 0.42s -> immediately live in 'run'!
      expect(duel.state.stage).toBe('run');

      // Atmosphere-first QTE forgiveness: pressing slightly early during the approach buffers cleanly (no early-press lockout!)
      for (let i = 0; i < 40; i++) {
        duel.frame(0.03);
        const toB = duel.state.toBeat;
        if (toB != null && toB < 0.36 && toB > 0.20) {
          inp.b.attack.down = true;
          duel.frame(0.03);
          inp.b.attack.down = false;
          break;
        }
      }
      for (let i = 0; i < 20 && duel.state.beat === 0 && duel.state.stage === 'run'; i++) duel.frame(0.03);
      expect(duel.state.stats.chain.caught).toBeGreaterThanOrEqual(1);
      duel.abort();

      // Atmosphere-first Clash forgiveness: simply holding attack (even with clashHold off) comfortably wins a clash!
      expect(duel.force('clash')).toBe(true);
      duel.frame(0.016);
      duel.frame(1.10); // past first-time telegraph into 'run'
      expect(duel.state.stage).toBe('run');
      inp.b.attack.down = true;
      for (let i = 0; i < 120 && duel.state.stage === 'run'; i++) duel.frame(0.03);
      inp.b.attack.down = false;
      expect(duel.state.stats.clash.win).toBe(1);
      duel.abort();
    } finally {
      profileStorage.removeItem('ub.qte');
      if (!prevDoc) delete (globalThis as any).document;
      if (!prevStorage) delete (globalThis as any).localStorage;
    }
  });
});
