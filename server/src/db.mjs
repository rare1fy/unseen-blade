import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

function safeParseJson(raw) {
  if (raw == null || raw === '') return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function rowToSave(row) {
  if (!row) return null;
  return {
    rev: Number(row.rev),
    epoch: String(row.epoch || ''),
    profile: safeParseJson(row.profile_json),
    runSave: safeParseJson(row.run_json),
    qte: safeParseJson(row.qte_json),
    clientAt: Number(row.client_at || 0),
    updatedAt: Number(row.updated_at || 0),
  };
}

export function createSaveStore(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS player_saves (
      uid          TEXT PRIMARY KEY,
      rev          INTEGER NOT NULL DEFAULT 1,
      epoch        TEXT NOT NULL DEFAULT '',
      profile_json TEXT,
      run_json     TEXT,
      qte_json     TEXT,
      prev_payload TEXT,
      client_at    INTEGER NOT NULL DEFAULT 0,
      updated_at   INTEGER NOT NULL,
      created_at   INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_player_saves_updated_at ON player_saves(updated_at);
  `);

  const stmtSelect = db.prepare(
    'SELECT uid, rev, epoch, profile_json, run_json, qte_json, prev_payload, client_at, updated_at, created_at FROM player_saves WHERE uid = ?',
  );
  const stmtInsert = db.prepare(`
    INSERT INTO player_saves (uid, rev, epoch, profile_json, run_json, qte_json, prev_payload, client_at, updated_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)
  `);
  const stmtUpdate = db.prepare(`
    UPDATE player_saves
    SET rev = ?, epoch = ?, profile_json = ?, run_json = ?, qte_json = ?, prev_payload = ?, client_at = ?, updated_at = ?
    WHERE uid = ?
  `);
  const stmtCount = db.prepare('SELECT COUNT(*) AS cnt FROM player_saves');

  function getSave(uid) {
    const row = stmtSelect.get(uid);
    return rowToSave(row);
  }

  /**
   * Atomically create or update a player's save snapshot with optimistic locking.
   * Always preserves the previous snapshot in `prev_payload` for emergency ops rollback.
   */
  function putSave(uid, input, nowMs = Date.now()) {
    const profileJson = input.profile == null ? null : JSON.stringify(input.profile);
    const runJson = input.runSave == null ? null : JSON.stringify(input.runSave);
    const qteJson = input.qte == null ? null : JSON.stringify(input.qte);
    const epoch = typeof input.epoch === 'string' ? input.epoch.slice(0, 64) : '';
    const clientAt = typeof input.clientAt === 'number' && Number.isFinite(input.clientAt)
      ? Math.max(0, Math.floor(input.clientAt))
      : nowMs;
    const baseRev = typeof input.baseRev === 'number' && Number.isFinite(input.baseRev)
      ? Math.floor(input.baseRev)
      : null;
    const force = Boolean(input.force);

    db.exec('BEGIN IMMEDIATE');
    try {
      const existing = stmtSelect.get(uid);
      if (!existing) {
        stmtInsert.run(uid, 1, epoch, profileJson, runJson, qteJson, clientAt, nowMs, nowMs);
        db.exec('COMMIT');
        return {
          status: 'ok',
          rev: 1,
          epoch,
          updatedAt: nowMs,
        };
      }

      const currentRev = Number(existing.rev);
      if (!force && baseRev !== null && baseRev !== currentRev) {
        db.exec('ROLLBACK');
        return {
          status: 'conflict',
          save: rowToSave(existing),
        };
      }

      const prevSnapshot = JSON.stringify({
        rev: currentRev,
        epoch: String(existing.epoch || ''),
        profile: safeParseJson(existing.profile_json),
        runSave: safeParseJson(existing.run_json),
        qte: safeParseJson(existing.qte_json),
        clientAt: Number(existing.client_at || 0),
        updatedAt: Number(existing.updated_at || 0),
      });
      const nextRev = currentRev + 1;
      stmtUpdate.run(nextRev, epoch, profileJson, runJson, qteJson, prevSnapshot, clientAt, nowMs, uid);
      db.exec('COMMIT');
      return {
        status: 'ok',
        rev: nextRev,
        epoch,
        updatedAt: nowMs,
      };
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw err;
    }
  }

  /**
   * Emergency rollback helper: restores `prev_payload` for a given uid.
   */
  function rollbackSave(uid, nowMs = Date.now()) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const existing = stmtSelect.get(uid);
      if (!existing || !existing.prev_payload) {
        db.exec('ROLLBACK');
        return null;
      }
      const prev = safeParseJson(existing.prev_payload);
      if (!prev) {
        db.exec('ROLLBACK');
        return null;
      }
      const nextRev = Number(existing.rev) + 1;
      stmtUpdate.run(
        nextRev,
        String(prev.epoch || ''),
        prev.profile == null ? null : JSON.stringify(prev.profile),
        prev.runSave == null ? null : JSON.stringify(prev.runSave),
        prev.qte == null ? null : JSON.stringify(prev.qte),
        null,
        Number(prev.clientAt || nowMs),
        nowMs,
        uid,
      );
      db.exec('COMMIT');
      return getSave(uid);
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw err;
    }
  }

  function stats() {
    const row = stmtCount.get();
    return {
      players: Number(row?.cnt || 0),
    };
  }

  function close() {
    db.close();
  }

  return { getSave, putSave, rollbackSave, stats, close };
}
