import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  __setCloudSaveTestEnv,
  CLOUD_META_KEY,
  CLOUD_TOKEN_KEY,
  flushCloudSave,
  getCloudSaveStatus,
  initCloudSave,
  markCloudNewGameEpoch,
  notifyLocalSaveMutated,
  PROFILE_KEY,
  profileProgressScore,
  QTE_KEY,
  reconcileCloudSave,
  RUN_SAVE_KEY,
  setCloudHydrateHook,
  type CloudTransport,
} from '../src/platform/cloudSave';
// @ts-expect-error Pure ESM server modules have no .d.ts in root tsconfig
import { createCloudSaveApp } from '../server/src/app.mjs';
// @ts-expect-error Pure ESM server modules have no .d.ts in root tsconfig
import { signToken, verifyToken } from '../server/src/auth.mjs';

function makeMemoryStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> & { dump(): Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem(k: string) { return map.has(k) ? map.get(k)! : null; },
    setItem(k: string, v: string) { map.set(k, String(v)); },
    removeItem(k: string) { map.delete(k); },
    dump() { return Object.fromEntries(map.entries()); },
  };
}

function makeLiveTransport(opts: {
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  code: string;
  onShowRef?: { cb: (() => void) | null };
  failRequests?: () => boolean;
  delayMs?: number;
}): CloudTransport {
  return {
    storage: opts.storage,
    async wxLogin() {
      return opts.code;
    },
    async request(req) {
      if (opts.delayMs) {
        await new Promise(r => setTimeout(r, opts.delayMs));
      }
      if (opts.failRequests && opts.failRequests()) {
        throw new Error('simulated_offline');
      }
      const res = await fetch(req.url, {
        method: req.method,
        headers: req.headers,
        body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
      });
      const text = await res.text();
      let data: unknown = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = text; }
      return { status: res.status, data };
    },
    onShow(cb) {
      if (opts.onShowRef) opts.onShowRef.cb = cb;
    },
    now: () => Date.now(),
  };
}

function sampleProfile(overrides: Record<string, unknown> = {}) {
  return {
    v: 1,
    runs: 3,
    wins: 1,
    deaths: 2,
    iron: 120,
    herb: 65,
    perks: { hp: 2 },
    mirror: {},
    seen: { intro: 1, yard_first: 1 },
    bonds: { duwu: 3 },
    weapon: 'hanshan',
    weaponLv: { hanshan: 1 },
    keepsake: null,
    keepsakes: {},
    genCleared: {},
    proStage: 'done',
    at: 1_700_000_100_000,
    ...overrides,
  };
}

function sampleRunSave(overrides: Record<string, unknown> = {}) {
  return {
    v: 1,
    at: 1_700_000_105_000,
    route: 'south',
    region: 1,
    room: 3,
    locale: 'hj_field',
    plan: { type: 'fight', locale: 'hj_field', reward: null, waves: [] },
    nextRooms: [],
    cleared: true,
    hp: 82,
    maxHp: 110,
    qi: 40,
    intent: 1,
    intentVal: 20,
    coins: 55,
    perks: { moves: {}, owned: {} },
    kills: 14,
    eliteKills: 1,
    bosses: 0,
    bossKilled: false,
    defy: 1,
    usedRevive: false,
    wine: false,
    ksShield: 0,
    ksRevenge: false,
    divineSchoolRun: null,
    visited: ['fight', 'shop'],
    maps: [],
    shapes: [],
    usedPoolBosses: [],
    genBlessings: [],
    baseFoe: { hp: 1, dmg: 1, aggression: 1, calm: 1, attackers: 2 },
    mods: {},
    ...overrides,
  };
}

describe('cloudSave reconcile rules', () => {
  it('distinguishes each saved prologue crossing from a fresh install', () => {
    const steps = ['village', 'revealed', 'landed', 'ambushed', 'bridge', 'outer', 'boss', 'wake', 'done'];
    const scores = steps.map(proStage => profileProgressScore({ proStage }));
    expect(scores[0]).toBe(0);
    for (let i = 1; i < scores.length; i++) expect(scores[i]).toBeGreaterThan(scores[i-1]);
  });

  it('restores cloud save when local storage is empty (new phone / cleared cache)', () => {
    const decision = reconcileCloudSave(
      { profile: null, runSave: null, qte: null, meta: { rev: 0, epoch: '', dirty: false, lastSyncAt: 0 } },
      {
        exists: true,
        save: {
          rev: 4,
          epoch: 'ep-1',
          profile: sampleProfile(),
          runSave: sampleRunSave(),
          qte: { clash: 2 },
          clientAt: 1_700_000_105_000,
          updatedAt: 1_700_000_106_000,
        },
      },
    );
    expect(decision.kind).toBe('pull');
  });

  it('migrates legacy local save when cloud is empty', () => {
    const decision = reconcileCloudSave(
      { profile: sampleProfile(), runSave: null, qte: null, meta: { rev: 0, epoch: '', dirty: false, lastSyncAt: 0 } },
      { exists: false, save: null },
    );
    expect(decision).toMatchObject({ kind: 'push', baseRev: 0, force: false });
  });

  it('protects progressed cloud save against a fresh prologue save with a skewed future clock', () => {
    const freshLocal = sampleProfile({
      runs: 0, wins: 0, deaths: 0, iron: 0, herb: 0, perks: {}, seen: {}, bonds: {}, weaponLv: {},
      proStage: 'village', at: 1_900_000_000_000,
    });
    const decision = reconcileCloudSave(
      { profile: freshLocal, runSave: null, qte: null, meta: { rev: 0, epoch: '', dirty: true, lastSyncAt: 0 } },
      {
        exists: true,
        save: {
          rev: 7,
          epoch: 'ep-old',
          profile: sampleProfile({ at: 1_700_000_100_000 }),
          runSave: null,
          qte: null,
          clientAt: 1_700_000_100_000,
          updatedAt: 1_700_000_100_000,
        },
      },
    );
    expect(decision.kind).toBe('pull');
  });

  it('honors an explicit offline newGame() force reset over old cloud progress', () => {
    const freshLocal = sampleProfile({
      runs: 0, wins: 0, deaths: 0, iron: 0, herb: 0, perks: {}, seen: {}, bonds: {}, weaponLv: {},
      proStage: 'village', at: 1_700_000_200_000,
    });
    const decision = reconcileCloudSave(
      {
        profile: freshLocal,
        runSave: null,
        qte: null,
        meta: { rev: 7, epoch: 'ep-new', dirty: true, pendingForce: true, lastSyncAt: 0 },
      },
      {
        exists: true,
        save: {
          rev: 7,
          epoch: 'ep-old',
          profile: sampleProfile(),
          runSave: sampleRunSave(),
          qte: { clash: 1 },
          clientAt: 1_700_000_100_000,
          updatedAt: 1_700_000_100_000,
        },
      },
    );
    expect(decision).toMatchObject({ kind: 'push', baseRev: 7, force: true });
  });
});

describe('cloudSave backend + client end-to-end', () => {
  let app: ReturnType<typeof createCloudSaveApp>;
  let baseUrl = '';
  const TOKEN_SECRET = 'test-secret-key-at-least-32-chars-long-0123456789';

  beforeEach(async () => {
    app = createCloudSaveApp(
      {
        host: '127.0.0.1',
        port: 0,
        dbPath: ':memory:',
        wxAppId: 'wx_test_appid',
        wxAppSecret: 'wx_test_secret',
        tokenSecret: TOKEN_SECRET,
        tokenTtlSec: 3600,
        maxBodyBytes: 64 * 1024,
        rateLimitPerMin: 300,
        writeLimitPerMin: 200,
        allowDevLogin: false,
        corsOrigin: '',
        trustProxy: false,
        wxTimeoutMs: 2000,
      },
      {
        fetchImpl: async (url: string) => {
          const u = new URL(url);
          const jsCode = u.searchParams.get('js_code');
          if (jsCode === 'bad-code') {
            return new Response(JSON.stringify({ errcode: 40029, errmsg: 'invalid code' }), { status: 200 });
          }
          expect(u.searchParams.get('appid')).toBe('wx_test_appid');
          expect(u.searchParams.get('secret')).toBe('wx_test_secret');
          return new Response(JSON.stringify({ openid: `openid_${jsCode}`, session_key: 'sk' }), { status: 200 });
        },
      },
    );
    await new Promise<void>(resolve => app.server.listen(0, '127.0.0.1', resolve));
    const addr = app.server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    setCloudHydrateHook(null);
    __setCloudSaveTestEnv(null);
    await app.close();
  });

  it('signs and verifies HMAC tokens and rejects tampered or expired ones', () => {
    const issued = signToken('wx:abc', TOKEN_SECRET, 120, 1_000_000);
    expect(verifyToken(issued.token, TOKEN_SECRET, 1_050_000)?.uid).toBe('wx:abc');
    expect(verifyToken(issued.token + 'x', TOKEN_SECRET, 1_050_000)).toBeNull();
    expect(verifyToken(issued.token, TOKEN_SECRET, 1_200_000)).toBeNull();
  });

  it('serves /health, enforces auth/validation/size limits, optimistic locking, and rollback', async () => {
    const h = await fetch(`${baseUrl}/health`).then(r => r.json());
    expect(h.ok).toBe(true);
    expect(h.players).toBe(0);

    // Unauthenticated access rejected
    const unauth = await fetch(`${baseUrl}/api/save`);
    expect(unauth.status).toBe(401);

    // Invalid WeChat code rejected
    const badLogin = await fetch(`${baseUrl}/api/auth/wx-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'bad-code' }),
    });
    expect(badLogin.status).toBe(401);

    // Valid login
    const login = await fetch(`${baseUrl}/api/auth/wx-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'player_1' }),
    }).then(r => r.json());
    expect(login.ok).toBe(true);
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${login.token}`,
    };

    // Invalid payload rejected
    const badBody = await fetch(`${baseUrl}/api/save`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ profile: { v: 99 } }),
    });
    expect(badBody.status).toBe(400);

    // Oversized payload rejected with 413
    const huge = await fetch(`${baseUrl}/api/save`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ profile: { v: 1, pad: 'a'.repeat(80_000) } }),
    });
    expect(huge.status).toBe(413);

    // Write rev 1
    const w1 = await fetch(`${baseUrl}/api/save`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ baseRev: 0, epoch: 'e1', profile: sampleProfile({ iron: 50 }), runSave: null, qte: { clash: 1 } }),
    }).then(r => r.json());
    expect(w1).toMatchObject({ ok: true, rev: 1 });

    // Write rev 2
    const w2 = await fetch(`${baseUrl}/api/save`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ baseRev: 1, epoch: 'e1', profile: sampleProfile({ iron: 200 }), runSave: sampleRunSave(), qte: { clash: 2 } }),
    }).then(r => r.json());
    expect(w2).toMatchObject({ ok: true, rev: 2 });

    // Stale baseRev returns 409 Conflict with current cloud save
    const stale = await fetch(`${baseUrl}/api/save`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ baseRev: 1, epoch: 'e1', profile: sampleProfile({ iron: 999 }) }),
    });
    expect(stale.status).toBe(409);
    const staleBody = await stale.json();
    expect(staleBody.save.rev).toBe(2);
    expect(staleBody.save.profile.iron).toBe(200);

    // Emergency rollback restores rev 1 snapshot cleanly
    const rolled = app.store.rollbackSave('wx:openid_player_1');
    expect(rolled?.rev).toBe(3);
    expect(rolled?.profile?.iron).toBe(50);
  });

  it('syncs Phone A -> Server -> Phone B (cleared cache / new device) including profile, runSave, and qte', async () => {
    // --- Phone A: plays and saves ---
    const phoneA = makeMemoryStorage();
    __setCloudSaveTestEnv({
      url: baseUrl,
      transport: makeLiveTransport({ storage: phoneA, code: 'user_cross_device' }),
    });
    await initCloudSave();

    const profA = sampleProfile({ iron: 333, herb: 88, wins: 2 });
    const runA = sampleRunSave({ region: 2, room: 4, coins: 120 });
    const qteA = { clash: 3, chain: 1 };
    phoneA.setItem(PROFILE_KEY, JSON.stringify(profA));
    notifyLocalSaveMutated(PROFILE_KEY);
    phoneA.setItem(RUN_SAVE_KEY, JSON.stringify(runA));
    notifyLocalSaveMutated(RUN_SAVE_KEY);
    phoneA.setItem(QTE_KEY, JSON.stringify(qteA));
    notifyLocalSaveMutated(QTE_KEY);

    const flushed = await flushCloudSave();
    expect(flushed).toBe(true);
    expect(getCloudSaveStatus().rev).toBe(1);
    expect(getCloudSaveStatus().dirty).toBe(false);

    // --- Phone B: brand new device / cleared cache, same WeChat account ---
    const phoneB = makeMemoryStorage();
    let hydrateCalls = 0;
    setCloudHydrateHook(() => { hydrateCalls++; });
    __setCloudSaveTestEnv({
      url: baseUrl,
      transport: makeLiveTransport({ storage: phoneB, code: 'user_cross_device' }),
    });
    await initCloudSave();

    expect(hydrateCalls).toBe(1);
    expect(JSON.parse(phoneB.getItem(PROFILE_KEY)!).iron).toBe(333);
    expect(JSON.parse(phoneB.getItem(PROFILE_KEY)!).wins).toBe(2);
    expect(JSON.parse(phoneB.getItem(RUN_SAVE_KEY)!).region).toBe(2);
    expect(JSON.parse(phoneB.getItem(RUN_SAVE_KEY)!).room).toBe(4);
    expect(JSON.parse(phoneB.getItem(QTE_KEY)!).clash).toBe(3);

    // --- Phone B starts a deliberate New Game -> clears runSave & resets profile on cloud ---
    phoneB.removeItem(RUN_SAVE_KEY);
    notifyLocalSaveMutated(RUN_SAVE_KEY);
    markCloudNewGameEpoch();
    phoneB.setItem(PROFILE_KEY, JSON.stringify(sampleProfile({
      runs: 0, wins: 0, deaths: 0, iron: 0, herb: 0, perks: {}, seen: {}, bonds: {}, weaponLv: {}, proStage: 'village',
    })));
    notifyLocalSaveMutated(PROFILE_KEY);
    expect(await flushCloudSave()).toBe(true);
    expect(getCloudSaveStatus().rev).toBe(2);

    // --- Phone C (or Phone A after reboot without local dirty changes) pulls the clean New Game ---
    const phoneC = makeMemoryStorage();
    __setCloudSaveTestEnv({
      url: baseUrl,
      transport: makeLiveTransport({ storage: phoneC, code: 'user_cross_device' }),
    });
    await initCloudSave();
    expect(JSON.parse(phoneC.getItem(PROFILE_KEY)!).iron).toBe(0);
    expect(phoneC.getItem(RUN_SAVE_KEY)).toBeNull();
  });

  it('auto-relogins on 401 expired token and retries dirty saves on wx.onShow after offline recovery', async () => {
    const storage = makeMemoryStorage();
    const onShowRef: { cb: (() => void) | null } = { cb: null };
    let offline = true;

    __setCloudSaveTestEnv({
      url: baseUrl,
      transport: makeLiveTransport({
        storage,
        code: 'user_offline_retry',
        onShowRef,
        failRequests: () => offline,
      }),
    });

    // Offline at boot: initCloudSave must not throw or hang
    await initCloudSave({ timeoutMs: 200 });
    expect(getCloudSaveStatus().ready).toBe(false);

    // Player progresses offline -> saved locally & marked dirty
    storage.setItem(PROFILE_KEY, JSON.stringify(sampleProfile({ iron: 777 })));
    notifyLocalSaveMutated(PROFILE_KEY);
    expect(await flushCloudSave()).toBe(false);
    expect(JSON.parse(storage.getItem(CLOUD_META_KEY)!).dirty).toBe(true);

    // Inject an invalid cached token to verify transparent 401 re-login recovery too
    storage.setItem(CLOUD_TOKEN_KEY, JSON.stringify({ token: 'v1.bad.token', expiresAt: Date.now() + 999_999 }));

    // Network comes back & player returns to WeChat foreground (onShow)
    offline = false;
    onShowRef.cb?.();
    // Wait for flush triggered by onShow
    await new Promise(r => setTimeout(r, 80));
    await flushCloudSave();

    expect(getCloudSaveStatus().dirty).toBe(false);
    expect(getCloudSaveStatus().rev).toBe(1);

    // Verify server actually holds iron=777
    const verifyStorage = makeMemoryStorage();
    __setCloudSaveTestEnv({
      url: baseUrl,
      transport: makeLiveTransport({ storage: verifyStorage, code: 'user_offline_retry' }),
    });
    await initCloudSave();
    expect(JSON.parse(verifyStorage.getItem(PROFILE_KEY)!).iron).toBe(777);
  });
});
