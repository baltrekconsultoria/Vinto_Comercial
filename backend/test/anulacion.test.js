import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createTestDb, realPostgres } from '../test-support/db.js';
import { migratedDb, addUser, marketData } from '../test-support/fixtures.js';
import { png } from '../test-support/images.js';
import { createApp } from '../src/app.js';
import { postgresStore } from '../src/store.js';
import { hashPassword } from '../src/password.js';
import { annulAudit } from '../src/annulment.js';
import { isAllowed } from '../src/authorization.js';
import * as market from '../src/market-audits.js';
import * as canal from '../src/canal-audits.js';
import * as repo from '../src/reposicion-audits.js';
import * as marketFiles from '../src/market-attachments.js';
import * as canalFiles from '../src/canal-attachments.js';
import * as repoFiles from '../src/reposicion-attachments.js';

const key = () => randomUUID().replaceAll('-', '');
const code = promise => promise.then(() => 'OK', e => e.code);
const sql = async file => readFile(new URL(`../migrations/${file}`, import.meta.url), 'utf8');

/** Catálogos sintéticos mínimos para los tres módulos. */
async function seed(db) {
  const base = await marketData(db), d = base.audit, productId = base.productIds[0];
  const chainId = randomUUID(), storeId = randomUUID(), formatId = randomUUID();
  await db.query('INSERT INTO retail_chains(id,name) VALUES ($1,$2)', [chainId, 'Cadena sintética']);
  await db.query('INSERT INTO retail_stores(id,chain_id,municipality_id,name) VALUES ($1,$2,$3,$4)', [storeId, chainId, d.municipalityId, 'Sala sintética']);
  await db.query('INSERT INTO canal_formats(id,name) VALUES ($1,$2)', [formatId, 'Formato sintético']);
  await db.query('INSERT INTO replenishment_products(product_id,packs_per_crate) VALUES ($1,4)', [productId]);
  const place = { visitDate: d.visitDate, departmentId: d.departmentId, provinceId: d.provinceId, municipalityId: d.municipalityId, chainId, storeId };
  return {
    mercado: { api: market, files: marketFiles, data: d },
    canal_moderno: { api: canal, files: canalFiles, data: { ...place, items: [{ productId, formatId, fronts: '2' }] } },
    reposicion: { api: repo, files: repoFiles, data: { ...place, items: [{ productId, packs: '8', crates: '3' }] } },
  };
}
async function sent(db, m, owner) {
  const draft = await m.api.createAudit(db, owner, m.data);
  const up = await m.files.addAttachment(db, owner, draft.id, 1, png(), 'image/png');
  return m.api.submitAudit(db, owner, draft.id, up.version, key());
}

for (const module of ['mercado', 'canal_moderno', 'reposicion']) {
  test(`${module}: solo administración anula, con motivo; el registro se conserva y queda cerrado`, async t => {
    const db = await migratedDb(); t.after(() => db.close());
    const m = (await seed(db))[module], table = { mercado: 'market', canal_moderno: 'canal', reposicion: 'reposicion' }[module];
    const owner = await addUser(db, 'OPERADOR'), boss = await addUser(db, 'SUPERVISOR'), admin = await addUser(db, 'ADMIN');
    const record = await sent(db, m, owner), other = await sent(db, m, owner);
    const annul = (actor, data = { reason: 'Enviado por error' }, id = record.id, version = record.version) => annulAudit(db, actor, module, id, version, data);

    for (const actor of [owner, boss]) assert.equal(await code(annul(actor)), 'FORBIDDEN');
    for (const data of [{}, { reason: '' }, { reason: '   ' }, { reason: null }]) assert.equal(await code(annul(admin, data)), 'REASON_REQUIRED');
    assert.equal(await code(annul(admin, { reason: 'x'.repeat(1001) })), 'INVALID_REASON');
    assert.equal(await code(annul(admin, { reason: 'ok', annulledBy: owner.id })), 'INVALID_DATA');
    assert.equal(await code(annul(admin, undefined, record.id, record.version - 1)), 'CONFLICT');
    assert.equal(await code(annul(admin, undefined, randomUUID())), 'NOT_FOUND');
    const draft = await m.api.createAudit(db, owner, m.data);
    assert.equal(await code(annul(admin, undefined, draft.id, 1)), 'CONFLICT');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM record_annulments')).rows[0].n, 0);

    const before = (await db.query(`SELECT data,snapshot,submitted_at,submitted_by,created_by FROM ${table}_audits WHERE id=$1`, [record.id])).rows[0];
    await annul(admin, { reason: '  Enviado por error  ' });
    const after = await m.api.getAudit(db, boss, record.id);
    assert.equal(after.status, 'ANULADA');
    assert.equal(after.annulment.reason, 'Enviado por error'); assert.equal(after.annulment.by, admin.id); assert.equal(after.annulment.byName, 'Prueba'); assert.ok(after.annulment.at);
    assert.deepEqual((await db.query(`SELECT data,snapshot,submitted_at,submitted_by,created_by FROM ${table}_audits WHERE id=$1`, [record.id])).rows[0], before, 'no cambia nada de lo enviado');
    assert.equal((await m.files.listAttachments(db, boss, record.id)).length, 1, 'las fotografías se conservan');
    const log = (await db.query('SELECT module,audit_id,actor_id,reason,created_at FROM record_annulments')).rows;
    assert.equal(log.length, 1); assert.deepEqual([log[0].module, log[0].audit_id, log[0].actor_id, log[0].reason], [module, record.id, admin.id, 'Enviado por error']); assert.ok(log[0].created_at);

    // No se vuelve a anular, editar, enviar ni cambiar sus fotografías, ni por el servicio ni por SQL.
    assert.equal(await code(annul(admin, undefined, record.id, after.version)), 'CONFLICT');
    assert.equal(await code(m.api.updateAudit(db, owner, record.id, after.version, m.data)), 'CONFLICT');
    assert.equal(await code(m.api.submitAudit(db, owner, record.id, after.version, key())), 'CONFLICT');
    assert.equal(await code(m.files.addAttachment(db, owner, record.id, after.version, png(), 'image/png')), 'CONFLICT');
    const photo = (await m.files.listAttachments(db, boss, record.id))[0];
    assert.equal(await code(m.files.deleteAttachment(db, owner, record.id, photo.id, after.version)), 'CONFLICT');
    for (const statement of [
      `UPDATE ${table}_audits SET status='ENVIADA',annulled_at=NULL,annulled_by=NULL,annulment_reason=NULL WHERE id='${record.id}'`,
      `UPDATE ${table}_audits SET status='BORRADOR' WHERE id='${record.id}'`,
      `UPDATE ${table}_audits SET annulment_reason='otro' WHERE id='${record.id}'`,
      `DELETE FROM ${table}_audits WHERE id='${record.id}'`,
      `DELETE FROM ${table}_attachments WHERE audit_id='${record.id}'`,
      `UPDATE record_annulments SET reason='otro'`, 'DELETE FROM record_annulments',
      // Una enviada solo admite la anulación completa y sin tocar su contenido.
      `UPDATE ${table}_audits SET status='ANULADA' WHERE id='${other.id}'`,
      `UPDATE ${table}_audits SET status='ANULADA',annulled_at=now(),annulled_by='${admin.id}',annulment_reason='x',data='{}' WHERE id='${other.id}'`,
      `UPDATE ${table}_audits SET status='ANULADA',annulled_at=now(),annulled_by='${admin.id}',annulment_reason='x' WHERE id='${draft.id}'`,
    ]) await assert.rejects(() => db.query(statement), undefined, statement);

    // Listados: fuera por defecto y del filtro que usan tableros y seguimiento; visibles solo al pedirlos.
    const ids = async (actor, filters) => (await m.api.listAudits(db, actor, null, filters)).items.map(a => a.id).sort();
    assert.deepEqual(await ids(admin), [other.id, draft.id].sort());
    assert.deepEqual(await ids(admin, { status: 'ENVIADA', scope: 'all' }), [other.id]);
    assert.equal((await m.api.listAudits(db, admin, null)).total, 2);
    for (const actor of [admin, boss, owner]) assert.deepEqual(await ids(actor, { status: 'ANULADA' }), [record.id]);
    assert.deepEqual(await ids(await addUser(db, 'OPERADOR'), { status: 'ANULADA' }), [], 'otro operador no lo ve');
    assert.equal((await m.api.listAudits(db, boss, null, { status: 'ANULADA' })).items[0].annulment.byName, 'Prueba');
  });
}

test('reposición anulada: conserva su historial de gestión y no admite cambios nuevos', async t => {
  const db = await migratedDb(); t.after(() => db.close());
  const m = (await seed(db)).reposicion;
  const owner = await addUser(db, 'OPERADOR'), boss = await addUser(db, 'SUPERVISOR'), admin = await addUser(db, 'ADMIN');
  const record = await sent(db, m, owner), productId = record.snapshot.products[0].id;
  await repo.changeManagement(db, boss, { state: 'EN_GESTION', note: 'Antes', items: [{ auditId: record.id, productId, seq: 0 }] }, key());
  await annulAudit(db, admin, 'reposicion', record.id, record.version, { reason: 'Error' });
  assert.equal(await code(repo.changeManagement(db, boss, { state: 'ATENDIDO', items: [{ auditId: record.id, productId, seq: 1 }] }, key())), 'CONFLICT');
  assert.equal((await repo.getManagement(db, boss, record.id)).items.length, 1);
  assert.equal((await repo.getAudit(db, boss, record.id)).management[productId].state, 'EN_GESTION');
});

test('PostgreSQL: dos anulaciones y una gestión a la vez dejan un único resultado coherente', { skip: !realPostgres && 'requiere TEST_DATABASE_URL' }, async t => {
  const db = await migratedDb(); t.after(() => db.close());
  const m = (await seed(db)).reposicion;
  const owner = await addUser(db, 'OPERADOR'), boss = await addUser(db, 'SUPERVISOR'), one = await addUser(db, 'ADMIN'), two = await addUser(db, 'ADMIN');
  for (let round = 0; round < 5; round++) {
    const record = await sent(db, m, owner), productId = record.snapshot.products[0].id;
    const [a, b, change] = await Promise.all([
      code(annulAudit(db, one, 'reposicion', record.id, record.version, { reason: 'Uno' })),
      code(annulAudit(db, two, 'reposicion', record.id, record.version, { reason: 'Dos' })),
      code(repo.changeManagement(db, boss, { state: 'EN_GESTION', items: [{ auditId: record.id, productId, seq: 0 }] }, key())),
    ]);
    assert.deepEqual([a, b].sort(), ['CONFLICT', 'OK']);
    assert.ok(['OK', 'CONFLICT'].includes(change), change);
    const after = await repo.getAudit(db, boss, record.id);
    assert.equal(after.status, 'ANULADA'); assert.equal(after.version, record.version + 1);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM record_annulments WHERE audit_id=$1', [record.id])).rows[0].n, 1);
    assert.equal((await repo.getManagement(db, boss, record.id)).items.length, change === 'OK' ? 1 : 0);
  }
});

test('la política solo permite anular a administración y sobre enviadas', () => {
  const actor = role => ({ id: 'u', active: true, role, modules: ['mercado'] });
  const can = (role, status) => isAllowed({ actor: actor(role), action: 'audit.annul', module: 'mercado', audit: { module: 'mercado', status, createdBy: 'otro' } });
  assert.equal(can('ADMIN', 'ENVIADA'), true);
  for (const role of ['OPERADOR', 'SUPERVISOR']) assert.equal(can(role, 'ENVIADA'), false);
  for (const status of ['BORRADOR', 'ANULADA']) assert.equal(can('ADMIN', status), false);
});

test('API de anulación: rol, módulo, origen, versión y motivo; y nada reabre el registro', async t => {
  const db = await migratedDb(); const origin = 'http://localhost:4300';
  const app = await createApp({ store: postgresStore(db), db, origin, secureCookies: false });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise(resolve => app.close(resolve)); await db.close(); });
  const m = (await seed(db)).mercado, hash = await hashPassword('clave-de-prueba-segura'), url = `http://127.0.0.1:${app.address().port}/api/v1`;
  const session = async (role, modules) => { const user = await addUser(db, role, { hash, modules }); return { user, cookie: `vinto_session=${await postgresStore(db).createSession(user.id)}` }; };
  const owner = await session('OPERADOR', ['mercado']), boss = await session('SUPERVISOR', ['mercado']), admin = await session('ADMIN', ['mercado']), outsider = await session('ADMIN', ['reposicion']);
  const record = await sent(db, m, owner.user), path = `${url}/modules/mercado/audits/${record.id}`;
  const post = (who, { headers = {}, body = { reason: 'Error' } } = {}) => fetch(`${path}/annul`, { method: 'POST', headers: { cookie: who.cookie, origin, 'content-type': 'application/json', 'if-match': String(record.version), ...headers }, body: JSON.stringify(body) });
  assert.equal((await post({ cookie: '' })).status, 401);
  for (const who of [owner, boss, outsider]) assert.equal((await post(who)).status, 403);
  assert.equal((await post(admin, { headers: { origin: 'https://otro.example' } })).status, 403);
  assert.equal((await post(admin, { headers: { 'if-match': '' } })).status, 400);
  assert.equal((await post(admin, { headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await post(admin, { body: { reason: ' ' } })).status, 422);
  const ok = await post(admin); assert.equal(ok.status, 200);
  const { audit } = await ok.json(); assert.equal(audit.status, 'ANULADA'); assert.equal(audit.annulment.byName, 'Prueba');
  assert.equal((await post(admin)).status, 409, 'repetir la pulsación no crea otra anulación');
  const h = { cookie: owner.cookie, origin, 'content-type': 'application/json', 'if-match': String(audit.version) };
  assert.equal((await fetch(path, { method: 'PUT', headers: h, body: JSON.stringify(m.data) })).status, 409);
  assert.equal((await fetch(`${path}/submit`, { method: 'POST', headers: { ...h, 'idempotency-key': key() } })).status, 409);
  assert.equal((await fetch(`${path}/attachments`, { method: 'POST', headers: { ...h, 'content-type': 'image/png' }, body: png() })).status, 409);
});

test('las migraciones 011 y 012 conservan los datos anteriores y se revierten mientras no haya anulaciones', async t => {
  const db = await createTestDb(); t.after(() => db.close());
  const files = (await readdir(new URL('../migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort();
  for (const f of files.filter(f => f < '011')) await db.exec(await sql(f));
  const all = await seed(db), owner = await addUser(db, 'OPERADOR'), admin = await addUser(db, 'ADMIN');
  // Registros anteriores a la actualización: un borrador y una enviada por módulo, escritos con el esquema antiguo.
  const old = [];
  for (const [table, module] of [['market_audits', 'mercado'], ['canal_audits', 'canal_moderno'], ['reposicion_audits', 'reposicion']]) {
    const draft = randomUUID(), done = randomUUID();
    await db.query(`INSERT INTO ${table}(id,created_by,data) VALUES ($1,$2,'{}')`, [draft, owner.id]);
    await db.query(`INSERT INTO ${table}(id,created_by,status,data,submitted_at,submitted_by,snapshot) VALUES ($1,$2,'ENVIADA',$3,now(),$2,'{}')`, [done, owner.id, JSON.stringify(all[module].data)]);
    old.push({ table, module, draft, done });
  }
  const dump = async () => Promise.all(old.map(async o => (await db.query(`SELECT id,status,version,data,snapshot,submitted_at FROM ${o.table} ORDER BY id`)).rows));
  const before = await dump();
  for (const f of files.filter(f => f >= '011')) await db.exec(await sql(f));
  assert.deepEqual(await dump(), before);
  await db.exec(await sql('rollback/012_annulment.down.sql'));
  await db.exec(await sql('rollback/011_attachment_upload_key.down.sql'));
  assert.deepEqual(await dump(), before);
  for (const o of old) await assert.rejects(() => db.query(`UPDATE ${o.table} SET version=version+1 WHERE id=$1`, [o.done]), undefined, 'la protección anterior vuelve');
  // Se puede volver a aplicar; con una anulación registrada, la reversa se niega.
  for (const f of files.filter(f => f >= '011')) await db.exec(await sql(f));
  await annulAudit(db, admin, 'mercado', old[0].done, 1, { reason: 'Prueba' });
  const down = await sql('rollback/012_annulment.down.sql');
  await assert.rejects(() => db.exec(down), /hay registros anulados/);
});
