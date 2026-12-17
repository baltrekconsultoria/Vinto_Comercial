// Con PGlite las operaciones se serializan en una sola conexión: estos casos solo
// prueban concurrencia verdadera con TEST_DATABASE_URL (PostgreSQL real).
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migratedDb, addUser, marketData } from '../test-support/fixtures.js';
import { realPostgres } from '../test-support/db.js';
import { createAudit, updateAudit, submitAudit, getAudit } from '../src/market-audits.js';
import { addAttachment, listAttachments } from '../src/market-attachments.js';
import { importCatalog } from '../src/catalog-admin.js';
import { postgresStore } from '../src/store.js';

const skip = !realPostgres && 'requiere TEST_DATABASE_URL';
const key = () => randomUUID().replaceAll('-', '');
const png = Buffer.from('89504e470d0a1a0a01020304', 'hex');
const count = async (db, sql, params) => (await db.query(sql, params)).rows[0].n;

async function setup(t) {
  const db = await migratedDb();
  t.after(() => db.close());
  const actor = await addUser(db);
  const data = await marketData(db);
  return { db, actor, data };
}
const split = results => ({ ok: results.filter(r => r.status === 'fulfilled'), ko: results.filter(r => r.status === 'rejected').map(r => r.reason.status) });

test('envíos simultáneos con la misma clave devuelven un solo envío', { skip }, async t => {
  const { db, actor, data } = await setup(t);
  const draft = await createAudit(db, actor, data.audit), same = key();
  const results = await Promise.all(Array.from({ length: 8 }, () => submitAudit(db, actor, draft.id, 1, same)));
  assert.equal(new Set(results.map(r => `${r.id}:${r.version}:${r.status}`)).size, 1);
  assert.equal(await count(db, 'SELECT count(*)::int AS n FROM market_submit_keys'), 1);
});

test('envíos simultáneos con claves distintas: uno gana y el resto recibe 409', { skip }, async t => {
  const { db, actor, data } = await setup(t);
  const draft = await createAudit(db, actor, data.audit);
  const { ok, ko } = split(await Promise.allSettled(Array.from({ length: 6 }, () => submitAudit(db, actor, draft.id, 1, key()))));
  assert.equal(ok.length, 1);
  assert.deepEqual(ko, Array(5).fill(409));
});

test('ediciones simultáneas sobre la misma versión no se pisan', { skip }, async t => {
  const { db, actor, data } = await setup(t);
  const draft = await createAudit(db, actor, data.audit);
  const { ok, ko } = split(await Promise.allSettled(Array.from({ length: 6 }, (_, i) => updateAudit(db, actor, draft.id, 1, { notes: `n${i}` }))));
  assert.equal(ok.length, 1);
  assert.deepEqual(ko, Array(5).fill(409));
  assert.equal((await getAudit(db, actor, draft.id)).version, 2);
});

test('adjuntos simultáneos no superan el límite ni se cuelan tras el envío', { skip }, async t => {
  const { db, actor, data } = await setup(t);
  const draft = await createAudit(db, actor, data.audit);
  for (let version = 1; version <= 4; version++) await addAttachment(db, actor, draft.id, version, png, 'image/png');
  const { ok } = split(await Promise.allSettled(Array.from({ length: 4 }, () => addAttachment(db, actor, draft.id, 5, png, 'image/png'))));
  assert.equal(ok.length, 1);
  assert.equal((await listAttachments(db, actor, draft.id)).length, 5);

  const other = await createAudit(db, actor, data.audit);
  const race = await Promise.allSettled([submitAudit(db, actor, other.id, 1, key()), addAttachment(db, actor, other.id, 1, png, 'image/png')]);
  assert.equal(race.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(race.find(r => r.status === 'rejected').reason.status, 409);
});

test('importaciones simultáneas con la misma clave crean las filas una sola vez', { skip }, async t => {
  const { db } = await setup(t);
  const admin = await addUser(db, 'ADMIN'), same = key();
  const rows = [{ name: 'Línea A' }, { name: 'Línea B' }];
  const results = await Promise.all(Array.from({ length: 6 }, () => importCatalog(db, admin, 'lines', rows, same)));
  assert.equal(new Set(results.map(r => r.ids.join())).size, 1);
  assert.equal(await count(db, "SELECT count(*)::int AS n FROM product_lines WHERE name IN ('Línea A','Línea B')"), 2);
});

test('desactivar mientras se abren sesiones no deja ninguna sesión utilizable', { skip }, async t => {
  const { db, actor } = await setup(t);
  const store = postgresStore(db);
  const [deactivated, ...sessions] = await Promise.allSettled([
    db.query('UPDATE users SET active=false WHERE id=$1', [actor.id]),
    ...Array.from({ length: 6 }, () => store.createSession(actor.id)),
  ]);
  assert.equal(deactivated.status, 'fulfilled');
  for (const s of sessions) if (s.status === 'fulfilled') assert.equal(await store.getSession(s.value), null);
  assert.equal(await count(db, 'SELECT count(*)::int AS n FROM sessions WHERE revoked_at IS NULL AND user_id=$1', [actor.id]), 0);
});
