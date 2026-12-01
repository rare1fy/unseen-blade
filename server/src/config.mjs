import fs from 'node:fs';
import path from 'node:path';

/**
 * Minimal .env file loader (zero dependencies).
 * Existing process.env values take precedence over .env file entries.
 */
export function loadEnvFile(envPath) {
  if (!envPath || !fs.existsSync(envPath)) return {};
  const parsed = {};
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    parsed[key] = val;
  }
  return parsed;
}

export function loadConfig(opts = {}) {
  const cwd = opts.cwd || process.cwd();
  const envFile = opts.envFile ?? path.join(cwd, '.env');
  const fileEnv = loadEnvFile(envFile);
  const env = { ...fileEnv, ...process.env, ...(opts.overrides || {}) };

  const intOf = (k, fallback, min = 1) => {
    const n = Number.parseInt(String(env[k] ?? ''), 10);
    return Number.isFinite(n) && n >= min ? n : fallback;
  };
  const boolOf = (k, fallback) => {
    const v = String(env[k] ?? '').trim().toLowerCase();
    if (!v) return fallback;
    return v === '1' || v === 'true' || v === 'yes';
  };

  const dataDir = path.resolve(cwd, env.DATA_DIR || './data');
  const dbPath = env.DB_PATH ? path.resolve(cwd, env.DB_PATH) : path.join(dataDir, 'unseen-blade-saves.db');

  return {
    host: env.HOST || '127.0.0.1',
    port: intOf('PORT', 8787, 1),
    dataDir,
    dbPath,
    wxAppId: String(env.WX_APPID || '').trim(),
    wxAppSecret: String(env.WX_APPSECRET || '').trim(),
    tokenSecret: String(env.TOKEN_SECRET || '').trim(),
    tokenTtlSec: intOf('TOKEN_TTL_SEC', 7 * 24 * 3600, 60),
    maxBodyBytes: intOf('MAX_BODY_BYTES', 256 * 1024, 4096),
    rateLimitPerMin: intOf('RATE_LIMIT_PER_MIN', 90, 5),
    writeLimitPerMin: intOf('WRITE_LIMIT_PER_MIN', 40, 5),
    allowDevLogin: boolOf('ALLOW_DEV_LOGIN', false),
    corsOrigin: String(env.CORS_ORIGIN || '').trim(),
    trustProxy: boolOf('TRUST_PROXY', true),
    wxTimeoutMs: intOf('WX_TIMEOUT_MS', 5000, 500),
  };
}

export function assertProductionConfig(cfg) {
  const missing = [];
  if (!cfg.tokenSecret || cfg.tokenSecret.length < 24) {
    missing.push('TOKEN_SECRET (至少 24 位随机密钥，可用 `openssl rand -hex 32` 生成)');
  }
  if (!cfg.allowDevLogin) {
    if (!cfg.wxAppId) missing.push('WX_APPID (微信小游戏 AppID)');
    if (!cfg.wxAppSecret) missing.push('WX_APPSECRET (微信小游戏 AppSecret)');
  }
  if (missing.length > 0) {
    throw new Error(`配置缺失或不安全:\n  - ${missing.join('\n  - ')}`);
  }
}
