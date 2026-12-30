import http from 'node:http';
import { verifyPassword, hashPassword } from './password.js';
import { isAllowed } from './authorization.js';
import { getMarketCatalogs } from './market-catalogs.js';
import * as marketAudits from './market-audits.js';
import { annulAudit } from './annulment.js';
import { MarketError } from './market-audits.js';
import * as marketFiles from './market-attachments.js';
import * as canalAudits from './canal-audits.js';
import * as canalFiles from './canal-attachments.js';
import { getCanalCatalogs } from './canal-catalogs.js';
import * as reposicionAudits from './reposicion-audits.js';
import * as reposicionFiles from './reposicion-attachments.js';
import { getReposicionCatalogs } from './reposicion-catalogs.js';
import { listParams, savePackSetting, saveParam } from './reposicion-params.js';
import { saveCatalog, listCatalogAdmin, importCatalog } from './catalog-admin.js';
import { listUsers, createUser, updateUser, resetPassword, changeOwnPassword } from './user-admin.js';

const COOKIE = 'vinto_session';
// La administración de catálogos se abre con cualquiera de los módulos de auditoría habilitados.
const catalogModuleAccess = actor => isAllowed({ actor, action: 'module.access', module: 'mercado' }) || isAllowed({ actor, action: 'module.access', module: 'canal_moderno' }) || isAllowed({ actor, action: 'module.access', module: 'reposicion' });
function cookieToken(header = '') {
  const matches = header.split(';').map(s => s.trim()).filter(s => s.startsWith(`${COOKIE}=`));
  return matches.length === 1 ? matches[0].slice(COOKIE.length + 1) : '';
}
function reply(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(JSON.stringify(body));
}
// Al exceder el límite se descarta el resto para poder responder 413; más allá del tope se corta la conexión.
const DRAIN_LIMIT = 8 * 1024 * 1024;
async function readBytes(req, maxBytes, tooLarge) {
  let size = 0; const chunks = [];
  for await (const part of req) {
    size += part.length;
    if (size > DRAIN_LIMIT) break;
    if (size > maxBytes) chunks.length = 0; else chunks.push(part);
  }
  if (size > maxBytes) throw new MarketError(413, tooLarge);
  return Buffer.concat(chunks);
}
async function readBody(req, maxBytes = 4096) {
  const raw = await readBytes(req, maxBytes, 'BODY_TOO_LARGE');
  try { return JSON.parse(raw.toString('utf8')); } catch { throw new MarketError(400, 'INVALID_REQUEST'); }
}
// 100 productos más 4000 caracteres de notas; y 100 filas de importación.
const AUDIT_BODY_LIMIT = 65536;
const IMPORT_BODY_LIMIT = 131072;
const WINDOW_MS = 900000;
const MAX_ACCOUNT_FAILURES = 5;
const MAX_IP_FAILURES = 50;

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
        for (const [key, value] of attempts) if (now - value.start >= WINDOW_MS) attempts.delete(key);
        const body = await readBody(req);
        if (!body || typeof body.login !== 'string' || typeof body.password !== 'string' || body.login.length > 200 || body.login.includes('\0') || Buffer.byteLength(body.password) > 1024) return reply(res, 400, { error: 'INVALID_REQUEST' });
        const login = body.login.trim().toLowerCase();
        // Detrás de un proxy todas las personas comparten IP: el límite estricto es por cuenta.
        const ip = req.socket.remoteAddress || 'unknown';
        const counters = [[`ip ${ip}`, MAX_IP_FAILURES], [`cuenta ${ip} ${login}`, MAX_ACCOUNT_FAILURES]]
          .map(([key, max]) => ({ key, max, entry: attempts.get(key) ?? { start: now, count: 0 } }));
        if (counters.some(c => c.entry.count >= c.max)) return reply(res, 429, { error: 'RATE_LIMIT' });
        // Se cuenta antes de verificar (cubre intentos simultáneos) y se descuenta si acierta.
        for (const { key, entry } of counters) { entry.count++; attempts.set(key, entry); }
        const user = await store.findUser(login);
        const valid = await verifyPassword(body.password, user?.password_hash || dummyHash);
        if (!user || !valid || !user.active) return reply(res, 401, { error: 'INVALID_CREDENTIALS' });
        for (const { entry } of counters) entry.count--;
        const old = cookieToken(req.headers.cookie); if (old) await store.revokeSession(old);
        const token = await store.createSession(user.id, user.password_hash);
        if (!token) return reply(res, 401, { error: 'INVALID_CREDENTIALS' });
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
      if (url.pathname === '/api/v1/auth/password' && req.method === 'POST') {
        const token = cookieToken(req.headers.cookie);
        const actor = await store.getSession(token);
        if (!actor) return reply(res, 401, { error: 'UNAUTHENTICATED' });
        if (req.headers.origin !== origin) return reply(res, 403, { error: 'ORIGIN_INVALID' });
        if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply(res, 415, { error: 'CONTENT_TYPE' });
        if (!db) return reply(res, 503, { error: 'UNAVAILABLE' });
        const body = await readBody(req);
        const now = clock(), key = `contraseña ${actor.id}`;
        let entry = attempts.get(key);
        if (!entry || now - entry.start >= WINDOW_MS) entry = { start: now, count: 0 };
        if (entry.count >= MAX_ACCOUNT_FAILURES) return reply(res, 429, { error: 'RATE_LIMIT' });
        entry.count++; attempts.set(key, entry);
        try { await changeOwnPassword(db, actor, token, body?.currentPassword, body?.newPassword); }
        catch (error) { if (error.code !== 'WRONG_PASSWORD') entry.count--; throw error; }
        attempts.delete(key);
        return reply(res, 200, { ok: true });
      }
      if (/^\/api\/v1\/admin\/users(?:\/[^/]+(?:\/password)?)?$/.test(url.pathname)) {
        const actor = await store.getSession(cookieToken(req.headers.cookie));
        if (!actor) return reply(res, 401, { error: 'UNAUTHENTICATED' });
        if (!isAllowed({ actor, action: 'admin.users' })) return reply(res, 403, { error: 'FORBIDDEN' });
        if (!db) return reply(res, 503, { error: 'UNAVAILABLE' });
        const [, , , , , id, action] = url.pathname.split('/');
        if (req.method === 'GET' && !id) return reply(res, 200, await listUsers(db, url.searchParams.get('cursor')));
        const create = req.method === 'POST' && !id, reset = req.method === 'POST' && action === 'password', update = req.method === 'PATCH' && id && !action;
        if (!create && !reset && !update) return reply(res, 404, { error: 'NOT_FOUND' });
        if (req.headers.origin !== origin) return reply(res, 403, { error: 'ORIGIN_INVALID' });
        if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply(res, 415, { error: 'CONTENT_TYPE' });
        const data = await readBody(req);
        if (create) return reply(res, 201, { user: await createUser(db, actor, data) });
        if (reset) return reply(res, 200, { user: await resetPassword(db, actor, id, data) });
        const version = Number(req.headers['if-match']); if (!Number.isSafeInteger(version) || version < 1) return reply(res, 400, { error: 'INVALID_VERSION' });
        return reply(res, 200, { user: await updateUser(db, actor, id, version, data) });
      }
      if (/^\/api\/v1\/modules\/(?:mercado|canal_moderno|reposicion)\/catalogs$/.test(url.pathname) && req.method === 'GET') {
        const user = await store.getSession(cookieToken(req.headers.cookie));
        const module = url.pathname.split('/')[4];
        if (!user) return reply(res, 401, { error: 'UNAUTHENTICATED' });
        if (!isAllowed({ actor: user, action: 'module.access', module })) return reply(res, 403, { error: 'FORBIDDEN' });
        if (!db) return reply(res, 503, { error: 'UNAVAILABLE' });
        return reply(res, 200, { catalogs: module === 'mercado' ? await getMarketCatalogs(db) : module === 'reposicion' ? await getReposicionCatalogs(db) : await getCanalCatalogs(db) });
      }
      if (/^\/api\/v1\/admin\/catalogs\/[^/]+\/import$/.test(url.pathname) && req.method==='POST') {
        const actor=await store.getSession(cookieToken(req.headers.cookie));if(!actor)return reply(res,401,{error:'UNAUTHENTICATED'});
        if(!isAllowed({actor,action:'admin.catalogs'}) || !catalogModuleAccess(actor))return reply(res,403,{error:'FORBIDDEN'});
        if(req.headers.origin!==origin)return reply(res,403,{error:'ORIGIN_INVALID'});if(!db)return reply(res,503,{error:'UNAVAILABLE'});
        if(req.headers['content-type']?.split(';')[0].trim().toLowerCase()!=='application/json')return reply(res,415,{error:'CONTENT_TYPE'});
        const data=await readBody(req,IMPORT_BODY_LIMIT);
        if(!data || typeof data!=='object' || Array.isArray(data) || Object.keys(data).some(k=>k!=='rows'))return reply(res,422,{error:'INVALID_DATA'});
        return reply(res,200,await importCatalog(db,actor,url.pathname.split('/')[5],data.rows,req.headers['idempotency-key']));
      }
      if (/^\/api\/v1\/admin\/catalogs\/[^/]+(?:\/[^/]+)?$/.test(url.pathname) && ['GET','POST','PATCH'].includes(req.method)) {
        const actor=await store.getSession(cookieToken(req.headers.cookie));if(!actor)return reply(res,401,{error:'UNAUTHENTICATED'});
        if(!isAllowed({actor,action:'admin.catalogs'}) || !catalogModuleAccess(actor))return reply(res,403,{error:'FORBIDDEN'});
        if(!db)return reply(res,503,{error:'UNAVAILABLE'});
        const parts=url.pathname.split('/');const type=parts[5],id=parts[6];
        if(req.method==='GET'&&!id)return reply(res,200,await listCatalogAdmin(db,type,url.searchParams.get('cursor')));
        if(req.headers.origin!==origin)return reply(res,403,{error:'ORIGIN_INVALID'});
        if(req.headers['content-type']?.split(';')[0].trim().toLowerCase()!=='application/json')return reply(res,415,{error:'CONTENT_TYPE'});
        if((req.method==='POST'&&id)||(req.method==='PATCH'&&!id))return reply(res,404,{error:'NOT_FOUND'});
        const data=await readBody(req);
        return reply(res,req.method==='POST'?201:200,{item:await saveCatalog(db,actor,type,id,data)});
      }
      if (/^\/api\/v1\/modules\/(?:mercado|canal_moderno|reposicion)\/audits\/[^/]+\/attachments(?:\/[^/]+)?$/.test(url.pathname)) {
        const actor=await store.getSession(cookieToken(req.headers.cookie));
        const module=url.pathname.split('/')[4];const { listAttachments, getAttachment, addAttachment, deleteAttachment } = module==='mercado'?marketFiles:module==='reposicion'?reposicionFiles:canalFiles;
        if (!actor) return reply(res,401,{error:'UNAUTHENTICATED'});
        if (!isAllowed({actor,action:'module.access',module})) return reply(res,403,{error:'FORBIDDEN'});
        if (!db) return reply(res,503,{error:'UNAVAILABLE'});
        const parts=url.pathname.split('/'); const id=parts[6], fileId=parts[8];
        if(req.method==='GET' && !fileId) return reply(res,200,{items:await listAttachments(db,actor,id)});
        if(req.method==='GET' && fileId) {const f=await getAttachment(db,actor,id,fileId);res.writeHead(200,{'Content-Type':f.mime,'Content-Length':f.byte_size,'Content-Disposition':'attachment','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"});return res.end(f.content);}
        if(['POST','DELETE'].includes(req.method) && req.headers.origin!==origin) return reply(res,403,{error:'ORIGIN_INVALID'});
        const version=Number(req.headers['if-match']); if(!Number.isSafeInteger(version)||version<1) return reply(res,400,{error:'INVALID_VERSION'});
        if(req.method==='POST' && !fileId) {
          const mime=req.headers['content-type']?.split(';')[0].trim().toLowerCase();if(!['image/png','image/jpeg'].includes(mime))return reply(res,415,{error:'INVALID_IMAGE'});
          return reply(res,201,await addAttachment(db,actor,id,version,await readBytes(req,3145728,'FILE_SIZE'),mime,req.headers['idempotency-key']??null));
        }
        if(req.method==='DELETE' && fileId) return reply(res,200,await deleteAttachment(db,actor,id,fileId,version));
        return reply(res,404,{error:'NOT_FOUND'});
      }
      if (/^\/api\/v1\/modules\/reposicion\/audits\/[^/]+\/management$/.test(url.pathname) && req.method === 'GET') {
        const actor = await store.getSession(cookieToken(req.headers.cookie));
        if (!actor) return reply(res, 401, { error: 'UNAUTHENTICATED' });
        if (!isAllowed({ actor, action: 'module.access', module: 'reposicion' })) return reply(res, 403, { error: 'FORBIDDEN' });
        if (!db) return reply(res, 503, { error: 'UNAVAILABLE' });
        return reply(res, 200, await reposicionAudits.getManagement(db, actor, url.pathname.split('/')[6]));
      }
      if (url.pathname === '/api/v1/modules/reposicion/management' && req.method === 'POST') {
        const actor = await store.getSession(cookieToken(req.headers.cookie));
        if (!actor) return reply(res, 401, { error: 'UNAUTHENTICATED' });
        if (!isAllowed({ actor, action: 'module.access', module: 'reposicion' }) || !['SUPERVISOR','ADMIN'].includes(actor.role)) return reply(res, 403, { error: 'FORBIDDEN' });
        if (req.headers.origin !== origin) return reply(res, 403, { error: 'ORIGIN_INVALID' });
        if (!db) return reply(res, 503, { error: 'UNAVAILABLE' });
        if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply(res, 415, { error: 'CONTENT_TYPE' });
        return reply(res, 200, await reposicionAudits.changeManagement(db, actor, await readBody(req), req.headers['idempotency-key']));
      }
      if (/^\/api\/v1\/admin\/reposicion\/(?:params|products\/[^/]+(?:\/params\/[^/]+)?)$/.test(url.pathname) && ['GET','PUT'].includes(req.method)) {
        const actor = await store.getSession(cookieToken(req.headers.cookie)); if (!actor) return reply(res, 401, { error: 'UNAUTHENTICATED' });
        if (!isAllowed({ actor, action: 'admin.catalogs' }) || !catalogModuleAccess(actor)) return reply(res, 403, { error: 'FORBIDDEN' });
        if (!db) return reply(res, 503, { error: 'UNAVAILABLE' });
        const parts = url.pathname.split('/');
        if (req.method === 'GET') return parts[5] === 'params' ? reply(res, 200, await listParams(db)) : reply(res, 404, { error: 'NOT_FOUND' });
        if (parts[5] !== 'products') return reply(res, 404, { error: 'NOT_FOUND' });
        if (req.headers.origin !== origin) return reply(res, 403, { error: 'ORIGIN_INVALID' });
        if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply(res, 415, { error: 'CONTENT_TYPE' });
        const data = await readBody(req);
        return reply(res, 200, { item: parts[7] === 'params' ? await saveParam(db, actor, parts[6], parts[8], data) : await savePackSetting(db, actor, parts[6], data) });
      }
      if (/^\/api\/v1\/modules\/(?:mercado|canal_moderno|reposicion)\/audits(?:\/[^/]+(?:\/(?:submit|annul))?)?$/.test(url.pathname)) {
        const actor = await store.getSession(cookieToken(req.headers.cookie));
        const module = url.pathname.split('/')[4];
        const { createAudit, listAudits, getAudit, updateAudit, submitAudit } = module === 'mercado' ? marketAudits : module === 'reposicion' ? reposicionAudits : canalAudits;
        if (!actor) return reply(res, 401, { error: 'UNAUTHENTICATED' });
        if (!isAllowed({ actor, action: 'module.access', module })) return reply(res, 403, { error: 'FORBIDDEN' });
        if (!db) return reply(res, 503, { error: 'UNAVAILABLE' });
        const parts = url.pathname.split('/'); const id = parts[6]; const action = parts[7];
        if (req.method === 'GET' && !id) return reply(res, 200, await listAudits(db, actor, url.searchParams.get('cursor'), Object.fromEntries(['from','to','status','q','order','scope','department','chain','store'].map(k => [k, url.searchParams.get(k)]))));
        if (req.method === 'GET' && id && !action) return reply(res, 200, { audit: await getAudit(db, actor, id) });
        if (['POST','PUT'].includes(req.method) && req.headers.origin !== origin) return reply(res, 403, { error: 'ORIGIN_INVALID' });
        if (req.method === 'POST' && !id || req.method === 'PUT' && id && !action) {
          if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply(res, 415, { error: 'CONTENT_TYPE' });
          const data = await readBody(req, AUDIT_BODY_LIMIT);
          if (req.method === 'POST') return reply(res, 201, { audit: await createAudit(db, actor, data) });
          const version = Number(req.headers['if-match']); if (!Number.isSafeInteger(version) || version < 1) return reply(res, 400, { error: 'INVALID_VERSION' });
          return reply(res, 200, { audit: await updateAudit(db, actor, id, version, data) });
        }
        if (req.method === 'POST' && id && action === 'submit') {
          const version = Number(req.headers['if-match']); if (!Number.isSafeInteger(version) || version < 1) return reply(res, 400, { error: 'INVALID_VERSION' });
          return reply(res, 200, { audit: await submitAudit(db, actor, id, version, req.headers['idempotency-key']) });
        }
        if (req.method === 'POST' && id && action === 'annul') {
          if (actor.role !== 'ADMIN') return reply(res, 403, { error: 'FORBIDDEN' });
          if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply(res, 415, { error: 'CONTENT_TYPE' });
          const version = Number(req.headers['if-match']); if (!Number.isSafeInteger(version) || version < 1) return reply(res, 400, { error: 'INVALID_VERSION' });
          await annulAudit(db, actor, module, id, version, await readBody(req, 8192));
          return reply(res, 200, { audit: await getAudit(db, actor, id) });
        }
        return reply(res, 404, { error: 'NOT_FOUND' });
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
    } catch (error) {
      if (error instanceof MarketError) return reply(res, error.status, { error: error.code, ...(error.rows ? { rows: error.rows } : {}) });
      // Solo tipo y código: los mensajes del motor pueden incluir datos capturados.
      process.stderr.write(`Error interno: ${req.method} ${error?.name ?? 'Error'} ${error?.code ?? ''}\n`);
      return reply(res, 500, { error: 'INTERNAL_ERROR' });
    }
  });
}

