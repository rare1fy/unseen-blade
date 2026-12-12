// 微信小游戏云存档同步层（本地优先 + 启动拉取 + 防抖上传 + 切后台冲刷 + 防回档合并）
// 仅在微信小游戏包（非 CrazyGames、非 TapTap 小游戏）且配置了服务器 HTTPS 地址时启用。
// 同步的 3 个进度键：ub.profile（局外永久档）、ub.run.v1（局内房间断点）、ub.qte（首次拼刀教学记录）。
import { G } from './index';

/**
 * 若希望固化服务器域名，可直接填在这里（例如 'https://save.你的域名.com'）；
 * 也支持打包时通过环境变量 VITE_CLOUD_SAVE_URL 或 `npm run wx -- --cloud-url https://...` 注入。
 */
export const DEFAULT_CLOUD_SAVE_URL = 'https://save.sanplay.asia';

export const PROFILE_KEY = 'ub.profile';
export const RUN_SAVE_KEY = 'ub.run.v1';
export const QTE_KEY = 'ub.qte';
export const CLOUD_META_KEY = 'ub.cloud.meta';
export const CLOUD_TOKEN_KEY = 'ub.cloud.token';

const TRACKED_KEYS = new Set<string>([PROFILE_KEY, RUN_SAVE_KEY, QTE_KEY]);
const BOOT_TIMEOUT_MS = 3000;
const REQUEST_TIMEOUT_MS = 5000;
const DEBOUNCE_MS = 1200;
const TOKEN_REFRESH_MARGIN_MS = 10 * 60 * 1000;

export interface CloudMeta {
  rev: number;
  epoch: string;
  dirty: boolean;
  pendingForce?: boolean;
  lastSyncAt: number;
}

export interface StoredToken {
  token: string;
  expiresAt: number;
}

export interface SaveSnapshot {
  profile: Record<string, unknown> | null;
  runSave: Record<string, unknown> | null;
  qte: Record<string, unknown> | null;
}

export interface CloudSaveRecord extends SaveSnapshot {
  rev: number;
  epoch: string;
  clientAt: number;
  updatedAt: number;
}

export interface ReconcileLocalInput extends SaveSnapshot {
  meta: CloudMeta;
}

export interface ReconcileCloudInput {
  exists: boolean;
  save: CloudSaveRecord | null;
}

export type ReconcileAction =
  | { kind: 'noop' }
  | { kind: 'pull'; reason: string }
  | { kind: 'push'; baseRev: number; force: boolean; reason: string };

export interface CloudHttpResponse {
  status: number;
  data: any;
}

export interface CloudTransport {
  wxLogin(): Promise<string>;
  request(opts: {
    url: string;
    method: 'GET' | 'POST' | 'PUT';
    headers?: Record<string, string>;
    body?: unknown;
    timeoutMs?: number;
  }): Promise<CloudHttpResponse>;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  onShow?(cb: () => void): void;
  now?(): number;
}

export interface CloudSaveStatus {
  enabled: boolean;
  url: string;
  ready: boolean;
  rev: number;
  epoch: string;
  dirty: boolean;
  lastSyncAt: number;
  lastAction: string;
  lastError: string | null;
}

function safeParseObj(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function defaultMeta(): CloudMeta {
  return { rev: 0, epoch: '', dirty: false, pendingForce: false, lastSyncAt: 0 };
}

function makeEpoch(nowMs: number): string {
  return nowMs.toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

/**
 * Rough monotonic progress score for tie-breaking rare two-device offline conflicts.
 * Never used to override an explicit `newGame()` (which sets `pendingForce: true`).
 */
export function profileProgressScore(p: Record<string, unknown> | null): number {
  if (!p) return 0;
  let score = 0;
  const num = (k: string) => (typeof p[k] === 'number' && Number.isFinite(p[k] as number) ? (p[k] as number) : 0);
  const objKeys = (k: string) => (p[k] && typeof p[k] === 'object' ? Object.keys(p[k] as Record<string, unknown>).length : 0);
  score += num('runs') * 100;
  score += num('wins') * 300;
  score += num('deaths') * 40;
  score += num('northRuns') * 100;
  score += num('northWins') * 300;
  score += num('bestRegion') * 80 + num('bestRoom') * 15;
  score += num('northBestRegion') * 80 + num('northBestRoom') * 15;
  score += Math.min(500, num('iron') + num('herb'));
  score += objKeys('perks') * 30;
  score += objKeys('mirror') * 30;
  score += objKeys('seen') * 10;
  score += objKeys('bonds') * 15;
  score += objKeys('weaponLv') * 25;
  score += objKeys('keepsakes') * 25;
  score += objKeys('genCleared') * 40;
  if (p.proStage === 'done') score += 50;
  else if (p.proStage === 'wake') score += 30;
  else if (p.proStage === 'boss') score += 15;
  // A mid-prologue save must not be mistaken for an untouched new slot.
  else if (p.proStage === 'outer') score += 12;
  else if (p.proStage === 'bridge') score += 9;
  else if (p.proStage === 'ambushed') score += 6;
  else if (p.proStage === 'landed') score += 4;
  else if (p.proStage === 'revealed') score += 2;
  return score;
}

function snapshotClientAt(snap: SaveSnapshot): number {
  const pAt = snap.profile && typeof snap.profile.at === 'number' && Number.isFinite(snap.profile.at) ? snap.profile.at : 0;
  const rAt = snap.runSave && typeof snap.runSave.at === 'number' && Number.isFinite(snap.runSave.at) ? snap.runSave.at : 0;
  return Math.max(pAt, rAt);
}

/**
 * Pure deterministic conflict resolver between local storage and cloud snapshot.
 */
export function reconcileCloudSave(local: ReconcileLocalInput, cloud: ReconcileCloudInput): ReconcileAction {
  const hasLocal = local.profile !== null || local.runSave !== null;
  const hasCloud = Boolean(cloud.exists && cloud.save && (cloud.save.profile !== null || cloud.save.runSave !== null));

  if (!hasLocal && !hasCloud) return { kind: 'noop' };
  if (!hasLocal && hasCloud) return { kind: 'pull', reason: 'local_empty_restore_cloud' };
  if (hasLocal && !hasCloud) return { kind: 'push', baseRev: 0, force: false, reason: 'cloud_empty_migrate_local' };

  const c = cloud.save!;
  // Explicit "New Game" performed offline takes precedence so cloud never resurrects a deliberately reset save.
  if (local.meta.dirty && local.meta.pendingForce) {
    return { kind: 'push', baseRev: c.rev, force: true, reason: 'local_new_game_force' };
  }

  // Same revision: push only if local has unsynced mutations.
  if (local.meta.rev === c.rev && c.rev > 0) {
    return local.meta.dirty
      ? { kind: 'push', baseRev: c.rev, force: false, reason: 'local_dirty_same_rev' }
      : { kind: 'noop' };
  }

  // Cloud moved ahead while local has no unsynced changes -> clean pull (cross-device switch).
  if (c.rev > local.meta.rev && !local.meta.dirty) {
    return { kind: 'pull', reason: 'cloud_newer_rev' };
  }

  // Both devices have diverged (e.g. offline play on two phones, or legacy local save without meta.rev).
  const localScore = profileProgressScore(local.profile);
  const cloudScore = profileProgressScore(c.profile);
  const localAt = snapshotClientAt(local);
  const cloudAt = Math.max(c.clientAt || 0, snapshotClientAt(c));

  // Protect real cloud progress against an untouched fresh prologue save on a new phone with a skewed clock.
  if (localScore === 0 && cloudScore > 0) {
    return { kind: 'pull', reason: 'protect_cloud_from_fresh_local' };
  }
  if (cloudScore === 0 && localScore > 0) {
    return { kind: 'push', baseRev: c.rev, force: false, reason: 'protect_local_from_fresh_cloud' };
  }

  // If timestamps clearly decide, trust the newer play session; tie-break by higher progress score.
  if (localAt > cloudAt) {
    return { kind: 'push', baseRev: c.rev, force: false, reason: 'conflict_local_newer_ts' };
  }
  if (cloudAt > localAt) {
    return { kind: 'pull', reason: 'conflict_cloud_newer_ts' };
  }
  if (localScore > cloudScore) {
    return { kind: 'push', baseRev: c.rev, force: false, reason: 'conflict_local_higher_progress' };
  }
  return { kind: 'pull', reason: 'conflict_cloud_default' };
}

function getNativeWx(): any {
  const g = globalThis as any;
  const candidate = (typeof wx !== 'undefined' && wx) || G?.wx || g?.wx || null;
  if (!candidate || typeof candidate.login !== 'function' || typeof candidate.request !== 'function') {
    return null;
  }
  return candidate;
}

function resolveConfiguredUrl(): string {
  const buildUrl = typeof __CLOUD_SAVE_URL__ === 'string' ? __CLOUD_SAVE_URL__ : '';
  const raw = (overrideUrl !== null ? overrideUrl : (buildUrl || DEFAULT_CLOUD_SAVE_URL)).trim();
  return raw.replace(/\/+$/, '');
}

function createWxTransport(wxApi: any): CloudTransport {
  return {
    wxLogin() {
      return new Promise<string>((resolve, reject) => {
        try {
          wxApi.login({
            timeout: REQUEST_TIMEOUT_MS,
            success: (res: { code?: string }) => {
              if (res && typeof res.code === 'string' && res.code) resolve(res.code);
              else reject(new Error('wx.login returned empty code'));
            },
            fail: (err: unknown) => reject(err || new Error('wx.login failed')),
          });
        } catch (err) {
          reject(err);
        }
      });
    },
    request(opts) {
      return new Promise<CloudHttpResponse>((resolve, reject) => {
        try {
          wxApi.request({
            url: opts.url,
            method: opts.method,
            header: opts.headers || {},
            data: opts.body,
            dataType: 'json',
            timeout: opts.timeoutMs || REQUEST_TIMEOUT_MS,
            success: (res: { statusCode?: number; data?: any }) => {
              resolve({ status: Number(res?.statusCode || 0), data: res?.data });
            },
            fail: (err: unknown) => reject(err || new Error('wx.request failed')),
          });
        } catch (err) {
          reject(err);
        }
      });
    },
    storage: localStorage,
    onShow(cb) {
      try { wxApi.onShow?.(cb); } catch { /* ignore */ }
    },
    now: () => Date.now(),
  };
}

let overrideUrl: string | null = null;
let overrideTransport: CloudTransport | null = null;
let hydrateHook: (() => void) | null = null;
let hydrating = false;
let ready = false;
let onShowHooked = false;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let inFlightFlush: Promise<boolean> | null = null;
let rerunFlush = false;
let mutationSeq = 0;
let lastAction = 'idle';
let lastError: string | null = null;
let bootHydrationAllowed = true;

function getTransport(): CloudTransport | null {
  if (overrideTransport) return overrideTransport;
  const wxApi = getNativeWx();
  return wxApi ? createWxTransport(wxApi) : null;
}

export function isCloudSaveEnabled(): boolean {
  if (!resolveConfiguredUrl()) return false;
  if (overrideTransport) return true;
  if (typeof __CG__ !== 'undefined' && __CG__) return false;
  if (typeof __STEAM__ !== 'undefined' && __STEAM__) return false;
  if (G && G.__ubTapMiniGame) return false;
  return !!getNativeWx();
}

export function setCloudHydrateHook(fn: (() => void) | null): void {
  hydrateHook = fn;
}

function readMeta(storage: CloudTransport['storage']): CloudMeta {
  try {
    const o = safeParseObj(storage.getItem(CLOUD_META_KEY));
    if (!o) return defaultMeta();
    return {
      rev: typeof o.rev === 'number' && Number.isFinite(o.rev) ? Math.max(0, Math.floor(o.rev)) : 0,
      epoch: typeof o.epoch === 'string' ? o.epoch : '',
      dirty: Boolean(o.dirty),
      pendingForce: Boolean(o.pendingForce),
      lastSyncAt: typeof o.lastSyncAt === 'number' && Number.isFinite(o.lastSyncAt) ? o.lastSyncAt : 0,
    };
  } catch {
    return defaultMeta();
  }
}

function writeMeta(storage: CloudTransport['storage'], meta: CloudMeta): void {
  try {
    storage.setItem(CLOUD_META_KEY, JSON.stringify(meta));
  } catch { /* ignore */ }
}

function readStoredToken(storage: CloudTransport['storage']): StoredToken | null {
  try {
    const o = safeParseObj(storage.getItem(CLOUD_TOKEN_KEY));
    if (!o || typeof o.token !== 'string' || !o.token) return null;
    if (typeof o.expiresAt !== 'number' || !Number.isFinite(o.expiresAt)) return null;
    return { token: o.token, expiresAt: o.expiresAt };
  } catch {
    return null;
  }
}

function writeStoredToken(storage: CloudTransport['storage'], tok: StoredToken | null): void {
  try {
    if (!tok) storage.removeItem(CLOUD_TOKEN_KEY);
    else storage.setItem(CLOUD_TOKEN_KEY, JSON.stringify(tok));
  } catch { /* ignore */ }
}

function readLocalSnapshot(storage: CloudTransport['storage']): SaveSnapshot {
  let pRaw: string | null = null;
  let rRaw: string | null = null;
  let qRaw: string | null = null;
  try { pRaw = storage.getItem(PROFILE_KEY); } catch { /* ignore */ }
  try { rRaw = storage.getItem(RUN_SAVE_KEY); } catch { /* ignore */ }
  try { qRaw = storage.getItem(QTE_KEY); } catch { /* ignore */ }
  return {
    profile: safeParseObj(pRaw),
    runSave: safeParseObj(rRaw),
    qte: safeParseObj(qRaw),
  };
}

function applyCloudToLocal(storage: CloudTransport['storage'], save: CloudSaveRecord, nowMs: number): void {
  hydrating = true;
  try {
    if (save.profile) storage.setItem(PROFILE_KEY, JSON.stringify(save.profile));
    else storage.removeItem(PROFILE_KEY);

    if (save.runSave) storage.setItem(RUN_SAVE_KEY, JSON.stringify(save.runSave));
    else storage.removeItem(RUN_SAVE_KEY);

    if (save.qte) storage.setItem(QTE_KEY, JSON.stringify(save.qte));
    else storage.removeItem(QTE_KEY);

    writeMeta(storage, {
      rev: save.rev,
      epoch: save.epoch || '',
      dirty: false,
      pendingForce: false,
      lastSyncAt: nowMs,
    });
  } finally {
    hydrating = false;
  }
  try { hydrateHook?.(); } catch { /* ignore */ }
}

async function ensureToken(transport: CloudTransport, baseUrl: string, forceRelogin = false): Promise<string | null> {
  const nowMs = transport.now ? transport.now() : Date.now();
  if (!forceRelogin) {
    const cached = readStoredToken(transport.storage);
    if (cached && cached.expiresAt - TOKEN_REFRESH_MARGIN_MS > nowMs) {
      return cached.token;
    }
  } else {
    writeStoredToken(transport.storage, null);
  }

  const code = await transport.wxLogin();
  const res = await transport.request({
    url: `${baseUrl}/api/auth/wx-login`,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { code },
    timeoutMs: REQUEST_TIMEOUT_MS,
  });
  if (res.status !== 200 || !res.data || typeof res.data.token !== 'string') {
    throw new Error(`wx-login failed (${res.status})`);
  }
  const expiresAt = typeof res.data.expiresAt === 'number'
    ? res.data.expiresAt
    : nowMs + (Number(res.data.expiresIn) || 3600) * 1000;
  writeStoredToken(transport.storage, { token: res.data.token, expiresAt });
  return res.data.token;
}

async function authedRequest(
  transport: CloudTransport,
  baseUrl: string,
  method: 'GET' | 'PUT',
  path: string,
  body?: unknown,
): Promise<CloudHttpResponse> {
  let token = await ensureToken(transport, baseUrl, false);
  if (!token) throw new Error('missing auth token');

  const send = (tok: string) =>
    transport.request({
      url: `${baseUrl}${path}`,
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tok}`,
      },
      body,
      timeoutMs: REQUEST_TIMEOUT_MS,
    });

  let res = await send(token);
  if (res.status === 401) {
    token = await ensureToken(transport, baseUrl, true);
    if (!token) return res;
    res = await send(token);
  }
  return res;
}

async function pushSnapshot(
  transport: CloudTransport,
  baseUrl: string,
  opts: { baseRev?: number; force?: boolean; allowConflictRetry?: boolean } = {},
): Promise<boolean> {
  const nowMs = transport.now ? transport.now() : Date.now();
  const snapSeq = mutationSeq;
  const meta = readMeta(transport.storage);
  const snap = readLocalSnapshot(transport.storage);
  if (!snap.profile && !snap.runSave && !snap.qte) {
    writeMeta(transport.storage, { ...meta, dirty: false, pendingForce: false });
    return true;
  }

  const epoch = meta.epoch || makeEpoch(nowMs);
  if (epoch !== meta.epoch) {
    writeMeta(transport.storage, { ...meta, epoch });
  }

  const force = Boolean(opts.force || meta.pendingForce);
  const baseRev = opts.baseRev !== undefined ? opts.baseRev : meta.rev;
  const payload = {
    baseRev: baseRev > 0 ? baseRev : 0,
    force,
    epoch,
    profile: snap.profile,
    runSave: snap.runSave,
    qte: snap.qte,
    clientAt: snapshotClientAt(snap) || nowMs,
  };

  const res = await authedRequest(transport, baseUrl, 'PUT', '/api/save', payload);
  if (res.status === 200 && res.data && res.data.ok) {
    const latestMeta = readMeta(transport.storage);
    const hasNewerMutation = mutationSeq !== snapSeq;
    writeMeta(transport.storage, {
      rev: Number(res.data.rev) || Math.max(1, latestMeta.rev + 1),
      epoch: typeof res.data.epoch === 'string' && res.data.epoch ? res.data.epoch : epoch,
      dirty: hasNewerMutation,
      pendingForce: latestMeta.epoch === epoch ? false : latestMeta.pendingForce,
      lastSyncAt: nowMs,
    });
    lastAction = 'push_ok';
    lastError = null;
    return true;
  }

  if (res.status === 409 && res.data && res.data.save && opts.allowConflictRetry !== false) {
    const cloudSave = res.data.save as CloudSaveRecord;
    const latestMeta = readMeta(transport.storage);
    const decision = reconcileCloudSave(
      { ...snap, meta: { ...latestMeta, dirty: true } },
      { exists: true, save: cloudSave },
    );
    if (decision.kind === 'push') {
      return pushSnapshot(transport, baseUrl, {
        baseRev: cloudSave.rev,
        force: decision.force,
        allowConflictRetry: false,
      });
    }
    // Cloud is strictly newer/safer; adopt its rev and hydrate only if still at boot.
    if (bootHydrationAllowed) {
      applyCloudToLocal(transport.storage, cloudSave, nowMs);
      lastAction = 'conflict_pull_ok';
    } else {
      writeMeta(transport.storage, {
        ...latestMeta,
        rev: cloudSave.rev,
        dirty: false,
        pendingForce: false,
        lastSyncAt: nowMs,
      });
      lastAction = 'conflict_yield_cloud';
    }
    lastError = null;
    return true;
  }

  lastError = `put_save_${res.status}`;
  return false;
}

/**
 * Cold-start cloud sync: logs in via wx.login, pulls cloud snapshot, reconciles with local storage.
 * Guaranteed to settle within `timeoutMs` (default 3000ms) so title boot is never blocked offline.
 */
export async function initCloudSave(opts: { timeoutMs?: number } = {}): Promise<void> {
  if (!isCloudSaveEnabled()) return;
  const transport = getTransport();
  const baseUrl = resolveConfiguredUrl();
  if (!transport || !baseUrl) return;

  if (!onShowHooked) {
    onShowHooked = true;
    transport.onShow?.(() => {
      const m = readMeta(transport.storage);
      if (m.dirty) void flushCloudSave();
    });
  }

  bootHydrationAllowed = true;
  const timeoutMs = opts.timeoutMs ?? BOOT_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const work = (async () => {
    const nowMs = transport.now ? transport.now() : Date.now();
    const res = await authedRequest(transport, baseUrl, 'GET', '/api/save');
    if (res.status !== 200 || !res.data || !res.data.ok) {
      throw new Error(`get_save_${res.status}`);
    }
    ready = true;
    const localSnap = readLocalSnapshot(transport.storage);
    const localMeta = readMeta(transport.storage);
    const cloudInput: ReconcileCloudInput = {
      exists: Boolean(res.data.exists && res.data.save),
      save: (res.data.save as CloudSaveRecord | null) || null,
    };
    const decision = reconcileCloudSave({ ...localSnap, meta: localMeta }, cloudInput);

    if (decision.kind === 'pull' && cloudInput.save) {
      if (bootHydrationAllowed) {
        applyCloudToLocal(transport.storage, cloudInput.save, nowMs);
        lastAction = decision.reason;
      } else {
        lastAction = 'late_pull_skipped';
      }
      lastError = null;
      return;
    }

    if (decision.kind === 'push') {
      await pushSnapshot(transport, baseUrl, {
        baseRev: decision.baseRev,
        force: decision.force,
      });
      lastAction = decision.reason;
      return;
    }

    if (cloudInput.save && localMeta.rev !== cloudInput.save.rev) {
      writeMeta(transport.storage, {
        ...localMeta,
        rev: cloudInput.save.rev,
        epoch: cloudInput.save.epoch || localMeta.epoch,
        lastSyncAt: nowMs,
      });
    }
    lastAction = 'in_sync';
    lastError = null;
  })().catch(err => {
    lastError = err instanceof Error ? err.message : String(err);
  });

  try {
    await Promise.race([
      work,
      new Promise<void>(resolve => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    // Freeze boot-time cloud overwrite once the game proceeds to build ActShow.
    bootHydrationAllowed = false;
  }
}

/**
 * Mark an explicit "Start New Game" epoch before writing the fresh profile,
 * so cloud sync forces the reset instead of restoring the old cloud save.
 */
export function markCloudNewGameEpoch(): void {
  if (!isCloudSaveEnabled()) return;
  const transport = getTransport();
  if (!transport) return;
  const nowMs = transport.now ? transport.now() : Date.now();
  const meta = readMeta(transport.storage);
  mutationSeq++;
  writeMeta(transport.storage, {
    ...meta,
    epoch: makeEpoch(nowMs),
    dirty: true,
    pendingForce: true,
  });
}

/**
 * Called automatically when profileStorage writes/removes one of the 3 save keys.
 */
export function notifyLocalSaveMutated(key: string, opts: { immediate?: boolean } = {}): void {
  if (hydrating || !TRACKED_KEYS.has(key) || !isCloudSaveEnabled()) return;
  const transport = getTransport();
  if (!transport) return;

  mutationSeq++;
  const meta = readMeta(transport.storage);
  if (!meta.dirty) {
    writeMeta(transport.storage, { ...meta, dirty: true });
  }

  if (opts.immediate || meta.pendingForce) {
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    void flushCloudSave();
    return;
  }

  if (flushTimer !== null) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushCloudSave();
  }, DEBOUNCE_MS);
}

/**
 * Immediately upload pending local save changes (serialized, safe to call on onHide / run end).
 */
export function flushCloudSave(): Promise<boolean> {
  if (!isCloudSaveEnabled()) return Promise.resolve(false);
  const transport = getTransport();
  const baseUrl = resolveConfiguredUrl();
  if (!transport || !baseUrl) return Promise.resolve(false);

  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (inFlightFlush) {
    rerunFlush = true;
    return inFlightFlush;
  }

  inFlightFlush = (async () => {
    let ok = false;
    try {
      do {
        rerunFlush = false;
        const meta = readMeta(transport.storage);
        if (!meta.dirty) {
          ok = true;
          break;
        }
        ok = await pushSnapshot(transport, baseUrl);
        if (!ok) break;
      } while (rerunFlush);
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      ok = false;
    } finally {
      inFlightFlush = null;
    }
    return ok;
  })();

  return inFlightFlush;
}

export function getCloudSaveStatus(): CloudSaveStatus {
  const transport = getTransport();
  const meta = transport ? readMeta(transport.storage) : defaultMeta();
  return {
    enabled: isCloudSaveEnabled(),
    url: resolveConfiguredUrl(),
    ready,
    rev: meta.rev,
    epoch: meta.epoch,
    dirty: meta.dirty,
    lastSyncAt: meta.lastSyncAt,
    lastAction,
    lastError,
  };
}

/** Test-only hook to inject mock transport & server URL without touching WeChat globals. */
export function __setCloudSaveTestEnv(opts: { url?: string | null; transport?: CloudTransport | null } | null): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  overrideUrl = opts && opts.url !== undefined ? opts.url : null;
  overrideTransport = opts && opts.transport !== undefined ? opts.transport : null;
  hydrating = false;
  ready = false;
  onShowHooked = false;
  inFlightFlush = null;
  rerunFlush = false;
  mutationSeq = 0;
  lastAction = 'idle';
  lastError = null;
  bootHydrationAllowed = true;
}
