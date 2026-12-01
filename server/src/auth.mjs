import crypto from 'node:crypto';

function b64urlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function b64urlDecode(str) {
  return Buffer.from(str, 'base64url').toString('utf8');
}

function hmacSign(data, secret) {
  return crypto.createHmac('sha256', secret).update(data).digest('base64url');
}

/**
 * Issue a compact stateless HMAC-SHA256 bearer token.
 * Format: v1.<base64url(jsonPayload)>.<base64url(hmac)>
 */
export function signToken(uid, secret, ttlSec = 7 * 24 * 3600, nowMs = Date.now()) {
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + Math.max(60, Math.floor(ttlSec));
  const payload = b64urlEncode(JSON.stringify({ sub: uid, iat, exp }));
  const body = `v1.${payload}`;
  const sig = hmacSign(body, secret);
  return {
    token: `${body}.${sig}`,
    expiresIn: exp - iat,
    expiresAt: exp * 1000,
  };
}

export function verifyToken(token, secret, nowMs = Date.now()) {
  if (typeof token !== 'string' || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  const body = `${parts[0]}.${parts[1]}`;
  const expected = hmacSign(body, secret);
  const sigBuf = Buffer.from(parts[2]);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const data = JSON.parse(b64urlDecode(parts[1]));
    if (!data || typeof data.sub !== 'string' || !data.sub) return null;
    if (typeof data.exp !== 'number' || Math.floor(nowMs / 1000) >= data.exp) return null;
    return { uid: data.sub, iat: data.iat, exp: data.exp };
  } catch {
    return null;
  }
}

export class AuthError extends Error {
  constructor(message, statusCode = 400, code = 'auth_error') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Exchange wx.login() temporary code for a stable WeChat openid via jscode2session.
 * In local dev/test mode (allowDevLogin=true), codes prefixed with `dev:` bypass WeChat API.
 */
export async function exchangeWxCode(code, opts) {
  const trimmed = typeof code === 'string' ? code.trim() : '';
  if (!trimmed || trimmed.length > 256) {
    throw new AuthError('invalid login code', 400, 'invalid_code');
  }

  if (opts.allowDevLogin && trimmed.startsWith('dev:')) {
    const id = trimmed.slice(4).trim();
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
      throw new AuthError('invalid dev login id', 400, 'invalid_code');
    }
    return { uid: `dev:${id}`, openid: id };
  }

  if (!opts.wxAppId || !opts.wxAppSecret) {
    throw new AuthError('wechat credentials not configured', 500, 'server_misconfigured');
  }

  const url = new URL('https://api.weixin.qq.com/sns/jscode2session');
  url.searchParams.set('appid', opts.wxAppId);
  url.searchParams.set('secret', opts.wxAppSecret);
  url.searchParams.set('js_code', trimmed);
  url.searchParams.set('grant_type', 'authorization_code');

  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.wxTimeoutMs || 5000);
  try {
    const res = await fetchImpl(url.toString(), {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new AuthError(`wechat api http ${res.status}`, 502, 'wx_upstream_error');
    }
    const body = await res.json();
    if (!body || typeof body !== 'object') {
      throw new AuthError('empty wechat response', 502, 'wx_upstream_error');
    }
    if (body.errcode && body.errcode !== 0) {
      // 40029 = invalid code, 40163 = code been used
      const status = body.errcode === 40029 || body.errcode === 40163 ? 401 : 502;
      throw new AuthError(
        `wechat jscode2session error ${body.errcode}: ${body.errmsg || 'unknown'}`,
        status,
        'wx_login_failed',
      );
    }
    if (typeof body.openid !== 'string' || !body.openid) {
      throw new AuthError('wechat response missing openid', 502, 'wx_upstream_error');
    }
    return {
      uid: `wx:${body.openid}`,
      openid: body.openid,
      unionid: typeof body.unionid === 'string' ? body.unionid : undefined,
    };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    if (err && err.name === 'AbortError') {
      throw new AuthError('wechat api timeout', 504, 'wx_timeout');
    }
    throw new AuthError('wechat api network error', 502, 'wx_upstream_error');
  } finally {
    clearTimeout(timer);
  }
}
