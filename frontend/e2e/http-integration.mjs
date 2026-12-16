import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createServer as createVite } from 'vite';
import { PGlite } from '../../backend/node_modules/@electric-sql/pglite/dist/index.js';
import { createApp } from '../../backend/src/app.js';
import { postgresStore } from '../../backend/src/store.js';
import { hashPassword } from '../../backend/src/password.js';

const origin = 'http://127.0.0.1:4173';
const db = new PGlite();
let backend, vite;
try {
  await db.exec(await readFile(new URL('../../backend/migrations/001_auth.sql', import.meta.url), 'utf8'));
  const id = randomUUID();
  await db.query('INSERT INTO users (id,login,name,password_hash,role) VALUES ($1,$2,$3,$4,$5)', [id, 'tester', 'Prueba', await hashPassword('clave-de-prueba-segura'), 'OPERADOR']);
  await db.query('INSERT INTO user_modules (user_id,module) VALUES ($1,$2)', [id, 'mercado']);
  backend = await createApp({ store: postgresStore(db), origin, secureCookies: false });
  await new Promise((resolve, reject) => backend.once('error', reject).listen(3001, '127.0.0.1', resolve));
  vite = await createVite({ configFile: new URL('../vite.config.js', import.meta.url).pathname, server: { host: '127.0.0.1', port: 4173, strictPort: true }, optimizeDeps: { noDiscovery: true } });
  await vite.listen();
  assert.equal((await fetch(origin)).status, 200);
  const login = await fetch(`${origin}/api/v1/auth/login`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ login: 'tester', password: 'clave-de-prueba-segura' }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const me = await fetch(`${origin}/api/v1/auth/me`, { headers: { cookie } });
  assert.deepEqual((await me.json()).user.modules, ['mercado']);
  assert.equal((await fetch(`${origin}/api/v1/modules/mercado/access`, { headers: { cookie } })).status, 200);
  assert.equal((await fetch(`${origin}/api/v1/modules/reposicion/access`, { headers: { cookie } })).status, 403);
  assert.equal((await fetch(`${origin}/api/v1/auth/logout`, { method: 'POST', headers: { cookie, origin } })).status, 200);
  assert.equal((await fetch(`${origin}/api/v1/auth/me`, { headers: { cookie } })).status, 401);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM sessions WHERE revoked_at IS NOT NULL')).rows[0].n, 1);
  console.log('Integración HTTP PASS: login, permisos y logout con Vite, API y PostgreSQL embebido');
} finally {
  if (vite) await vite.close();
  if (backend) await new Promise(resolve => backend.close(resolve));
  await db.close();
}
