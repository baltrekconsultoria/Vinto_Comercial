import test from 'node:test';
import assert from 'node:assert/strict';
import { migratedDb, addUser, marketData } from '../test-support/fixtures.js';
import { createApp } from '../src/app.js';
import { postgresStore } from '../src/store.js';
import { hashPassword } from '../src/password.js';

const origin = 'http://localhost:4200';
async function server(t, db, options = {}) {
  const app = await createApp({ store: postgresStore(db), db, origin, secureCookies: false, ...options });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise(resolve => app.close(resolve)); await db.close(); });
  return `http://127.0.0.1:${app.address().port}/api/v1`;
}

test('una auditoría con 100 productos y notas largas se guarda por HTTP; el exceso devuelve 413', async t => {
  const db = await migratedDb();
  const user = await addUser(db);
  const { audit } = await marketData(db, 100);
  const token = await postgresStore(db).createSession(user.id);
  const base = await server(t, db);
  const headers = { cookie: `vinto_session=${token}`, origin, 'content-type': 'application/json' };
  const body = { ...audit, notes: 'ñ'.repeat(4000) };
  const created = await fetch(`${base}/modules/mercado/audits`, { method: 'POST', headers, body: JSON.stringify(body) });
  assert.equal(created.status, 201);
  const { audit: draft } = await created.json();
  const updated = await fetch(`${base}/modules/mercado/audits/${draft.id}`, { method: 'PUT', headers: { ...headers, 'if-match': '1' }, body: JSON.stringify(body) });
  assert.equal(updated.status, 200);
  const huge = await fetch(`${base}/modules/mercado/audits`, { method: 'POST', headers, body: JSON.stringify({ notes: 'a'.repeat(200000) }) });
  assert.equal(huge.status, 413);
});

test('el límite de intentos cuenta fallos por cuenta y no bloquea a otras tras el mismo proxy', async t => {
  const db = await migratedDb();
  const password = 'clave-de-prueba-segura';
  const hash = await hashPassword(password);
  await addUser(db, 'OPERADOR', { login: 'uno', hash });
  await addUser(db, 'OPERADOR', { login: 'dos', hash });
  let now = 0;
  const base = await server(t, db, { clock: () => now });
  const login = (name, pass) => fetch(`${base}/auth/login`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ login: name, password: pass }) }).then(r => r.status);
  for (let i = 0; i < 8; i++) assert.equal(await login('uno', password), 200);
  for (let i = 0; i < 5; i++) assert.equal(await login('uno', 'incorrecta-incorrecta'), 401);
  assert.equal(await login('uno', password), 429);
  assert.equal(await login('dos', password), 200);
  now = 900000;
  assert.equal(await login('uno', password), 200);
});

test('un texto con carácter nulo se rechaza como dato inválido, no como error interno', async t => {
  const db = await migratedDb();
  const user = await addUser(db, 'ADMIN');
  const token = await postgresStore(db).createSession(user.id);
  const base = await server(t, db);
  const headers = { cookie: `vinto_session=${token}`, origin, 'content-type': 'application/json' };
  assert.equal((await fetch(`${base}/modules/mercado/audits`, { method: 'POST', headers, body: JSON.stringify({ notes: 'a\u0000b' }) })).status, 422);
  assert.equal((await fetch(`${base}/admin/catalogs/departments`, { method: 'POST', headers, body: JSON.stringify({ name: 'a\u0000b' }) })).status, 422);
});
