// Local crash & error capture (D2): hooks uncaught errors and unhandled promise rejections using platform-safe HAS_DOM,
// keeps a small local ring buffer, deduplicates rapid repeats, and forwards to Steam Electron main process local log.
// Strictly local — never transmits anything to external services.
import { HAS_DOM, G } from './index';
import { steamReportError } from './steam';

export interface CrashLogEntry {
  kind: 'error' | 'unhandledrejection' | 'boot' | 'mini';
  message: string;
  source?: string;
  line?: number;
  col?: number;
  stack?: string;
  build?: string;
  at: string;
}

const MAX_RECENT = 30;
const DEDUP_MS = 2000;
const recent: CrashLogEntry[] = [];
const lastSeen = new Map<string, number>();
let installed = false;

function currentBuild(): string {
  try {
    return typeof __BUILD__ !== 'undefined' ? String(__BUILD__) : 'dev';
  } catch {
    return 'dev';
  }
}

export function getRecentErrors(): readonly CrashLogEntry[] {
  return recent;
}

/** Reset internal state (for unit tests). */
export function _resetCrashLogForTest(): void {
  recent.length = 0;
  lastSeen.clear();
}

export function recordCrashError(input: Omit<CrashLogEntry, 'at' | 'build'> & { build?: string }): boolean {
  const message = String(input.message || 'Unknown error').slice(0, 1200);
  const stack = input.stack ? String(input.stack).slice(0, 4000) : undefined;
  const sig = `${input.kind}|${message}|${input.source ?? ''}:${input.line ?? 0}`;
  const now = Date.now();
  const prev = lastSeen.get(sig);
  if (prev !== undefined && now - prev < DEDUP_MS) return false;
  lastSeen.set(sig, now);
  if (lastSeen.size > 80) {
    const cutoff = now - DEDUP_MS * 2;
    for (const [k, t] of lastSeen) {
      if (t < cutoff) lastSeen.delete(k);
    }
  }

  const entry: CrashLogEntry = {
    kind: input.kind,
    message,
    source: input.source,
    line: input.line,
    col: input.col,
    stack,
    build: input.build ?? currentBuild(),
    at: new Date(now).toISOString(),
  };
  recent.push(entry);
  if (recent.length > MAX_RECENT) recent.shift();
  steamReportError(entry);
  return true;
}

function formatReason(reason: unknown): { message: string; stack?: string } {
  if (reason instanceof Error) {
    return { message: reason.message || reason.name || 'Error', stack: reason.stack };
  }
  if (reason && typeof reason === 'object') {
    const rec = reason as { message?: unknown; stack?: unknown };
    return {
      message: rec.message ? String(rec.message) : String(reason),
      stack: rec.stack ? String(rec.stack) : undefined,
    };
  }
  return { message: String(reason) };
}

/** Install global error / unhandledrejection handlers once. Safe across browser, Electron, WeChat, and Node tests. */
export function installCrashLog(): void {
  if (installed) return;
  installed = true;

  if (HAS_DOM) {
    window.addEventListener('error', (ev: ErrorEvent) => {
      const err = ev.error as Error | undefined;
      recordCrashError({
        kind: 'error',
        message: ev.message || err?.message || 'Uncaught error',
        source: ev.filename || undefined,
        line: ev.lineno || undefined,
        col: ev.colno || undefined,
        stack: err?.stack,
      });
    });
    window.addEventListener('unhandledrejection', (ev: PromiseRejectionEvent) => {
      const info = formatReason(ev.reason);
      recordCrashError({
        kind: 'unhandledrejection',
        message: info.message,
        stack: info.stack,
      });
    });
    return;
  }

  // Mini-game local capture (zero network)
  try {
    const mini = G?.wx || G?.tt;
    if (mini && typeof mini.onError === 'function') {
      mini.onError((err: unknown) => {
        const info = formatReason(err);
        recordCrashError({ kind: 'mini', message: info.message, stack: info.stack });
      });
    }
    if (mini && typeof mini.onUnhandledRejection === 'function') {
      mini.onUnhandledRejection((res: { reason?: unknown }) => {
        const info = formatReason(res?.reason ?? res);
        recordCrashError({ kind: 'unhandledrejection', message: info.message, stack: info.stack });
      });
    }
  } catch { /* unsupported runtime */ }
}
