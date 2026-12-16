import http from 'node:http';
import { verifyPassword, hashPassword } from './password.js';
import { isAllowed } from './authorization.js';
import { getMarketCatalogs } from './market-catalogs.js';

const COOKIE = 'vinto_session';
function cookieToken(header = '') {
  const matches = header.split(';').map(s => s.trim()).filter(s => s.startsWith(`${COOKIE}=`));
  return matches.length === 1 ? matches[0].slice(COOKIE.length + 1) : '';
}
function reply(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(JSON.stringify(body));
}
async function readBody(req) {
  let size = 0; const chunks = [];
  for await (const part of req) { size += part.length; if (size > 4096) throw new Error('body'); chunks.push(part); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

/** origin es el origen HTTPS exacto configurado; no confiar en cabeceras de proxy. */
export async function createApp({ store, db, origin, secureCookies = true, clock = () => Date.now() }) {
  if (!store || !origin || new URL(origin).origin !== origin) throw new Error('Configure un origen exacto');
  if (secureCookies && new URL(origin).protocol !== 'https:') throw new Error('Producción requiere HTTPS');
  const dummyHash = await hashPassword('valor-ficticio-de-comparacion');
  const attempts = new Map();
  const cookie = (value, maxAge) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secureCookies ? '; Secure' : ''}`;
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, origin);
      if (url.pathname === '/api/v1/auth/login' && req.method === 'POST') {
        if (req.headers.origin !== origin) return reply(res, 403, { error: 'ORIGIN_INVALID' });
        if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply(res, 415, { error: 'CONTENT_TYPE' });
        const now = clock();
        for (const [key, value] of attempts) if (now - value.start >= 900000) attempts.delete(key);
        const ip = req.socket.remoteAddress || 'unknown';
        const attempt = attempts.get(ip) ?? { start: now, count: 0 };
        if (attempt.count >= 5) return reply(res, 429, { error: 'RATE_LIMIT' });
        attempt.count++; attempts.set(ip, attempt);
        let body; try { body = await readBody(req); } catch { return reply(res, 400, { error: 'INVALID_REQUEST' }); }
        if (!body || typeof body.login !== 'string' || typeof body.password !== 'string' || body.login.length > 200 || Buffer.byteLength(body.password) > 1024) return reply(res, 400, { error: 'INVALID_REQUEST' });
        const login = body.login.trim().toLowerCase();
        const user = await store.findUser(login);
        const valid = await verifyPassword(body.password, user?.password_hash || dummyHash);
        if (!user || !valid || !user.active) return reply(res, 401, { error: 'INVALID_CREDENTIALS' });
        const old = cookieToken(req.headers.cookie); if (old) await store.revokeSession(old);
        const token = await store.createSession(user.id);
        return reply(res, 200, { ok: true }, { 'Set-Cookie': cookie(token, 43200) });
      }
      if (url.pathname === '/api/v1/auth/me' && req.method === 'GET') {
        const user = await store.getSession(cookieToken(req.headers.cookie));
        if (!user) return reply(res, 401, { error: 'UNAUTHENTICATED' });
        return reply(res, 200, { user: { id: user.id, login: user.login, name: user.name, role: user.role, modules: user.modules } });
      }
      if (url.pathname === '/api/v1/auth/logout' && req.method === 'POST') {
        if (req.headers.origin !== origin) return reply(res, 403, { error: 'ORIGIN_INVALID' });
        await store.revokeSession(cookieToken(req.headers.cookie));
        return reply(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) });
      }
      if (url.pathname === '/api/v1/modules/mercado/catalogs' && req.method === 'GET') {
        const user = await store.getSession(cookieToken(req.headers.cookie));
        if (!user) return reply(res, 401, { error: 'UNAUTHENTICATED' });
        if (!isAllowed({ actor: user, action: 'module.access', module: 'mercado' })) return reply(res, 403, { error: 'FORBIDDEN' });
        if (!db) return reply(res, 503, { error: 'UNAVAILABLE' });
        return reply(res, 200, { catalogs: await getMarketCatalogs(db) });
      }
      if (url.pathname.startsWith('/api/v1/modules/') && req.method === 'GET') {
        const module = url.pathname.split('/')[4];
        if (url.pathname !== `/api/v1/modules/${module}/access`) return reply(res, 404, { error: 'NOT_FOUND' });
        const user = await store.getSession(cookieToken(req.headers.cookie));
        if (!user) return reply(res, 401, { error: 'UNAUTHENTICATED' });
        if (!isAllowed({ actor: user, action: 'module.access', module })) return reply(res, 403, { error: 'FORBIDDEN' });
        return reply(res, 200, { module, allowed: true });
      }
      return reply(res, 404, { error: 'NOT_FOUND' });
    } catch { return reply(res, 500, { error: 'INTERNAL_ERROR' }); }
  });
}
