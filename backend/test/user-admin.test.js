import test from 'node:test';
import assert from 'node:assert/strict';
import { migratedDb, addUser } from '../test-support/fixtures.js';
import { realPostgres } from '../test-support/db.js';
import { createApp } from '../src/app.js';
import { postgresStore } from '../src/store.js';
import { hashPassword } from '../src/password.js';
import { createUser, updateUser, listUsers } from '../src/user-admin.js';

const origin = 'http://localhost:4200';
const password = 'clave-de-prueba-segura', other = 'otra-clave-de-prueba';

async function setup(t) {
  const db = await migratedDb();
  const hash = await hashPassword(password);
  const admin = await addUser(db, 'ADMIN', { login: 'admin', hash, modules: [] });
  const app = await createApp({ store: postgresStore(db), db, origin, secureCookies: false });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise(resolve => app.close(resolve)); await db.close(); });
  const base = `http://127.0.0.1:${app.address().port}/api/v1`;
  const call = async (cookie, path, method = 'GET', body, headers = {}) => {
    const response = await fetch(`${base}${path}`, { method, headers: { origin, ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body && JSON.stringify(body) });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const login = async (name, pass = password) => (await call(null, '/auth/login', 'POST', { login: name, password: pass }));
  return { db, admin, call, login };
}

test('el administrador crea cuentas, asigna módulos y los cambios se aplican a la sesión abierta', async t => {
  const { db, call, login } = await setup(t);
  const boss = (await login('admin')).cookie;
  const created = await call(boss, '/admin/users', 'POST', { login: ' Ana ', name: 'Ana', role: 'OPERADOR', password });
  assert.equal(created.status, 201);
  assert.deepEqual(created.body.user.modules, []);
  assert.equal(created.body.user.login, 'ana');
  assert.equal(JSON.stringify(created.body).includes('scrypt'), false);
  assert.equal((await call(boss, '/admin/users', 'POST', { login: 'ANA', name: 'Otra', role: 'OPERADOR', password })).status, 409);
  assert.equal((await call(boss, '/admin/users', 'POST', { login: 'b', name: 'B', role: 'OPERADOR', password: 'corta' })).status, 422);
  assert.equal((await call(boss, '/admin/users', 'POST', { login: 'b', name: 'B', role: 'JEFE', password })).status, 422);

  const ana = (await login('ana')).cookie, id = created.body.user.id;
  assert.equal((await call(ana, '/modules/mercado/audits')).status, 403);
  assert.equal((await call(ana, '/admin/users')).status, 403);
  const granted = await call(boss, `/admin/users/${id}`, 'PATCH', { modules: ['mercado'] }, { 'if-match': '1' });
  assert.equal(granted.status, 200);
  assert.equal((await call(ana, '/modules/mercado/audits')).status, 200);
  assert.equal((await call(boss, `/admin/users/${id}`, 'PATCH', { modules: [] }, { 'if-match': '1' })).status, 409);
  assert.equal((await call(boss, `/admin/users/${id}`, 'PATCH', { active: false }, { 'if-match': '2' })).status, 200);
  assert.equal((await call(ana, '/modules/mercado/audits')).status, 401);
  assert.equal((await login('ana')).status, 401);

  const events = await db.query('SELECT operation, before_data, after_data FROM user_change_events ORDER BY created_at, operation');
  assert.deepEqual(events.rows.map(e => e.operation), ['CREATE', 'UPDATE', 'UPDATE']);
  assert.equal(JSON.stringify(events.rows).includes('scrypt'), false);
  await assert.rejects(() => db.query('DELETE FROM user_change_events'));
});

test('restablecer o cambiar la contraseña revoca las otras sesiones', async t => {
  const { admin, call, login } = await setup(t);
  const boss = (await login('admin')).cookie;
  const { body } = await call(boss, '/admin/users', 'POST', { login: 'ana', name: 'Ana', role: 'OPERADOR', password });
  const first = (await login('ana')).cookie, second = (await login('ana')).cookie;
  assert.equal((await call(first, '/auth/password', 'POST', { currentPassword: 'no-es-la-actual', newPassword: other })).status, 403);
  assert.equal((await call(first, '/auth/password', 'POST', { currentPassword: password, newPassword: 'corta' })).status, 422);
  assert.equal((await call(first, '/auth/password', 'POST', { currentPassword: password, newPassword: other }, { origin: 'https://otro.example' })).status, 403);
  assert.equal((await call(first, '/auth/password', 'POST', { currentPassword: password, newPassword: other })).status, 200);
  assert.equal((await call(first, '/auth/me')).status, 200);
  assert.equal((await call(second, '/auth/me')).status, 401);
  assert.equal((await login('ana')).status, 401);
  assert.equal((await call(boss, `/admin/users/${body.user.id}/password`, 'POST', { password })).status, 200);
  assert.equal((await call(first, '/auth/me')).status, 401);
  assert.equal((await login('ana')).status, 200);
  assert.equal((await call(boss, `/admin/users/${admin.id}/password`, 'POST', { password: other })).status, 422);
});

test('adivinar la contraseña actual desde una sesión queda limitado', async t => {
  const { call, login } = await setup(t);
  const boss = (await login('admin')).cookie;
  for (let i = 0; i < 5; i++) assert.equal((await call(boss, '/auth/password', 'POST', { currentPassword: 'incorrecta-incorrecta', newPassword: other })).status, 403);
  assert.equal((await call(boss, '/auth/password', 'POST', { currentPassword: password, newPassword: other })).status, 429);
});

test('un administrador no puede desactivarse ni quitarse el rol, pero sí asignarse módulos', async t => {
  const { admin, call, login } = await setup(t);
  const boss = (await login('admin')).cookie;
  assert.equal((await call(boss, `/admin/users/${admin.id}`, 'PATCH', { active: false }, { 'if-match': '1' })).status, 422);
  assert.equal((await call(boss, `/admin/users/${admin.id}`, 'PATCH', { role: 'OPERADOR' }, { 'if-match': '1' })).status, 422);
  assert.equal((await call(boss, `/admin/users/${admin.id}`, 'PATCH', { modules: ['mercado'] }, { 'if-match': '1' })).status, 200);
  assert.equal((await call(boss, '/modules/mercado/audits')).status, 200);
});

test('el listado de cuentas pagina sin omitir', async t => {
  const db = await migratedDb();
  t.after(() => db.close());
  for (let i = 0; i < 101; i++) await addUser(db, 'OPERADOR', { modules: [] });
  const first = await listUsers(db), next = await listUsers(db, first.nextCursor);
  assert.equal(new Set([...first.items, ...next.items].map(u => u.id)).size, 101);
  assert.equal(next.nextCursor, null);
});

test('dos administradores que se degradan a la vez dejan al menos uno', { skip: !realPostgres && 'requiere TEST_DATABASE_URL' }, async t => {
  const db = await migratedDb();
  t.after(() => db.close());
  const a = await addUser(db, 'ADMIN'), b = await addUser(db, 'ADMIN');
  const results = await Promise.allSettled([updateUser(db, a, b.id, 1, { role: 'OPERADOR' }), updateUser(db, b, a.id, 1, { role: 'OPERADOR' })]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM users WHERE role='ADMIN' AND active")).rows[0].n, 1);
  const same = { login: 'repetido', name: 'R', role: 'OPERADOR', password };
  const admin = results[0].status === 'fulfilled' ? a : b;
  const twice = await Promise.allSettled([createUser(db, admin, same), createUser(db, admin, same)]);
  assert.equal(twice.find(r => r.status === 'rejected').reason.status, 409);
});

test('un ingreso verificado con la contraseña anterior no abre sesión tras restablecerla', async t => {
  const db = await migratedDb();
  t.after(() => db.close());
  const user = await addUser(db, 'OPERADOR', { hash: 'anterior' });
  await db.query("UPDATE users SET password_hash='nueva' WHERE id=$1", [user.id]);
  assert.equal(await postgresStore(db).createSession(user.id, 'anterior'), null);
  assert.ok(await postgresStore(db).createSession(user.id, 'nueva'));
});
