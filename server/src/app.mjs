import http from 'node:http';
import { AuthError, exchangeWxCode, signToken, verifyToken } from './auth.mjs';
import { createSaveStore } from './db.mjs';
import { createRateLimiter } from './ratelimit.mjs';

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function validateSavePayload(body) {
  if (!isPlainObject(body)) return 'body must be a JSON object';

  if (body.profile !== undefined && body.profile !== null) {
    if (!isPlainObject(body.profile)) return 'profile must be an object or null';
    if (body.profile.v !== 1) return 'profile.v must be 1';
  }
  if (body.runSave !== undefined && body.runSave !== null) {
    if (!isPlainObject(body.runSave)) return 'runSave must be an object or null';
    if (body.runSave.v !== 1) return 'runSave.v must be 1';
  }
  if (body.qte !== undefined && body.qte !== null) {
    if (!isPlainObject(body.qte)) return 'qte must be an object or null';
  }
  if (body.epoch !== undefined && (typeof body.epoch !== 'string' || body.epoch.length > 64)) {
    return 'epoch must be a string <= 64 chars';
  }
  if (body.baseRev !== undefined && body.baseRev !== null) {
    if (typeof body.baseRev !== 'number' || !Number.isInteger(body.baseRev) || body.baseRev < 0) {
      return 'baseRev must be a non-negative integer';
    }
  }
  if (body.clientAt !== undefined && (typeof body.clientAt !== 'number' || !Number.isFinite(body.clientAt) || body.clientAt < 0)) {
    return 'clientAt must be a non-negative number';
  }
  if (body.profile == null && body.runSave == null && body.qte == null) {
    return 'at least one of profile, runSave, or qte must be provided';
  }
  return null;
}

class PayloadTooLargeError extends Error {
  constructor() {
    super('payload too large');
    this.statusCode = 413;
  }
}

class BadJsonError extends Error {
  constructor() {
    super('invalid json body');
    this.statusCode = 400;
  }
}

async function readJsonBody(req, maxBytes) {
  let total = 0;
  const chunks = [];
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    total += buf.length;
    if (total > maxBytes) {
      throw new PayloadTooLargeError();
    }
    chunks.push(buf);
  }
  if (total === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new BadJsonError();
  }
}

function getClientIp(req, trustProxy) {
  if (trustProxy) {
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      return xff.split(',')[0].trim();
    }
    const xri = req.headers['x-real-ip'];
    if (typeof xri === 'string' && xri.trim()) return xri.trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function extractBearer(req) {
  const auth = req.headers.authorization;
  if (typeof auth !== 'string') return null;
  const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return m ? m[1].trim() : null;
}

export function createCloudSaveApp(config, deps = {}) {
  const store = deps.store || createSaveStore(config.dbPath);
  const ipLimiter = createRateLimiter({ maxRequests: config.rateLimitPerMin || 90 });
  const writeLimiter = createRateLimiter({ maxRequests: config.writeLimitPerMin || 40 });
  const startedAt = Date.now();
  const fetchImpl = deps.fetchImpl || globalThis.fetch;

  function applyHeaders(res) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (config.corsOrigin) {
      res.setHeader('Access-Control-Allow-Origin', config.corsOrigin);
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
    }
  }

  function sendJson(res, status, payload, extraHeaders = {}) {
    applyHeaders(res);
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
    res.statusCode = status;
    res.end(JSON.stringify(payload));
  }

  async function handler(req, res) {
    const method = (req.method || 'GET').toUpperCase();
    const urlObj = new URL(req.url || '/', 'http://localhost');
    const pathname = urlObj.pathname;

    if (method === 'OPTIONS' && config.corsOrigin) {
      applyHeaders(res);
      res.statusCode = 204;
      res.end();
      return;
    }

    if (pathname === '/health') {
      if (method !== 'GET') {
        sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
        return;
      }
      const st = store.stats();
      sendJson(res, 200, {
        ok: true,
        service: 'unseen-blade-save',
        uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
        players: st.players,
      });
      return;
    }

    const ip = getClientIp(req, config.trustProxy);
    const ipCheck = ipLimiter.allow(ip);
    if (!ipCheck.ok) {
      sendJson(
        res,
        429,
        { ok: false, error: 'rate_limited', retryAfterSec: ipCheck.retryAfterSec },
        { 'Retry-After': String(ipCheck.retryAfterSec) },
      );
      return;
    }

    try {
      if (pathname === '/api/auth/wx-login') {
        if (method !== 'POST') {
          sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
          return;
        }
        const body = await readJsonBody(req, 4096);
        const identity = await exchangeWxCode(body?.code, {
          wxAppId: config.wxAppId,
          wxAppSecret: config.wxAppSecret,
          allowDevLogin: config.allowDevLogin,
          wxTimeoutMs: config.wxTimeoutMs,
          fetchImpl,
        });
        const issued = signToken(identity.uid, config.tokenSecret, config.tokenTtlSec);
        sendJson(res, 200, {
          ok: true,
          token: issued.token,
          expiresIn: issued.expiresIn,
          expiresAt: issued.expiresAt,
        });
        return;
      }

      if (pathname === '/api/save') {
        const bearer = extractBearer(req);
        const session = verifyToken(bearer, config.tokenSecret);
        if (!session) {
          sendJson(res, 401, { ok: false, error: 'unauthorized' });
          return;
        }

        if (method === 'GET') {
          const save = store.getSave(session.uid);
          if (!save) {
            sendJson(res, 200, { ok: true, exists: false, save: null });
            return;
          }
          sendJson(res, 200, { ok: true, exists: true, save });
          return;
        }

        if (method === 'PUT') {
          const wCheck = writeLimiter.allow(session.uid);
          if (!wCheck.ok) {
            sendJson(
              res,
              429,
              { ok: false, error: 'write_rate_limited', retryAfterSec: wCheck.retryAfterSec },
              { 'Retry-After': String(wCheck.retryAfterSec) },
            );
            return;
          }
          const body = await readJsonBody(req, config.maxBodyBytes);
          const validationError = validateSavePayload(body);
          if (validationError) {
            sendJson(res, 400, { ok: false, error: 'invalid_payload', message: validationError });
            return;
          }
          const result = store.putSave(session.uid, {
            baseRev: body.baseRev ?? null,
            force: Boolean(body.force),
            epoch: body.epoch || '',
            profile: body.profile ?? null,
            runSave: body.runSave ?? null,
            qte: body.qte ?? null,
            clientAt: body.clientAt ?? Date.now(),
          });
          if (result.status === 'conflict') {
            sendJson(res, 409, { ok: false, error: 'conflict', save: result.save });
            return;
          }
          sendJson(res, 200, {
            ok: true,
            rev: result.rev,
            epoch: result.epoch,
            updatedAt: result.updatedAt,
          });
          return;
        }

        sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
        return;
      }

      sendJson(res, 404, { ok: false, error: 'not_found' });
    } catch (err) {
      if (err instanceof PayloadTooLargeError || err instanceof BadJsonError) {
        sendJson(res, err.statusCode, { ok: false, error: err.message });
        return;
      }
      if (err instanceof AuthError) {
        sendJson(res, err.statusCode, { ok: false, error: err.code, message: err.message });
        return;
      }
      console.error('[save-server] unhandled error:', err);
      sendJson(res, 500, { ok: false, error: 'internal_error' });
    }
  }

  const server = http.createServer((req, res) => {
    void handler(req, res);
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 60_000;

  async function close() {
    await new Promise(resolve => {
      if (!server.listening) { resolve(); return; }
      server.close(() => resolve());
    });
    store.close();
  }

  return { server, handler, store, close };
}
