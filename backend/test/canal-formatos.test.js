import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { createTestDb } from '../test-support/db.js';
import { migratedDb } from '../test-support/fixtures.js';
import { createAudit, updateAudit, submitAudit, getAudit } from '../src/canal-audits.js';
import { getCanalCatalogs } from '../src/canal-catalogs.js';
import { saveCatalog, importCatalog, listCatalogAdmin } from '../src/catalog-admin.js';

const code = promise => promise.then(() => null, e => e.code ?? e.message);
const addUser = async (db, role) => { const id = randomUUID(); await db.query('INSERT INTO users(id,login,name,password_hash,role) VALUES ($1,$2,$3,$4,$5)', [id, `u-${id}`, role, 'x', role]); return { id, role, active: true, modules: ['canal_moderno'] }; };

async function places(db, admin) {
  const add = async (type, data) => (await saveCatalog(db, admin, type, null, data)).id;
  const d = await add('departments', { name: 'D' }), p = await add('provinces', { name: 'P', departmentId: d }), m = await add('municipalities', { name: 'M', provinceId: p });
  const chain = await add('chains', { name: 'CADENA' }), store = await add('stores', { name: 'SALA', chainId: chain, municipalityId: m });
  const maker = await add('manufacturers', { name: 'F', kind: 'PROPIO' }), line = await add('lines', { name: 'L' });
  const p1 = await add('products', { name: 'UNO', manufacturerId: maker, lineId: line }), p2 = await add('products', { name: 'DOS', manufacturerId: maker, lineId: line });
  return { add, p1, p2, base: { visitDate: '2026-12-20', departmentId: d, provinceId: p, municipalityId: m, chainId: chain, storeId: store } };
}
async function world(t) {
  const db = await migratedDb(); t.after(() => db.close());
  const admin = await addUser(db, 'ADMIN'), op = await addUser(db, 'OPERADOR');
  const w = await places(db, admin);
  return { db, admin, op, ...w, f1: await w.add('formats', { name: '4*12' }), f2: await w.add('formats', { name: '6*8' }) };
}

test('formatos: crear, editar, activar/desactivar, consultar, importar y dejar bitácora', async t => {
  const { db, admin, f1 } = await world(t);
  await saveCatalog(db, admin, 'formats', f1, { name: '4x12' });
  await saveCatalog(db, admin, 'formats', f1, { active: false });
  assert.deepEqual((await getCanalCatalogs(db)).formats.map(f => [f.name, f.active]), [['4x12', false], ['6*8', true]]);
  await saveCatalog(db, admin, 'formats', f1, { active: true });
  assert.equal(await code(saveCatalog(db, admin, 'formats', null, { name: ' ' })), 'INVALID_NAME');
  assert.equal((await importCatalog(db, admin, 'formats', [{ name: '2*24' }, { name: '1*48', active: false }], 'clave-importacion-fmt')).created, 2);
  assert.equal((await listCatalogAdmin(db, 'formats')).items.length, 4);
  const events = await db.query("SELECT count(*)::int AS n FROM catalog_change_events WHERE entity_type='formats'");
  assert.equal(events.rows[0].n, 7);
});

test('borrador sin formato permitido; el envío lo exige; cada producto conserva el suyo', async t => {
  const { db, op, base, p1, p2, f1, f2 } = await world(t);
  const draft = await createAudit(db, op, { ...base, items: [{ productId: p1, fronts: '1' }, { productId: p2, formatId: f2, fronts: '2' }] });
  assert.equal(await code(submitAudit(db, op, draft.id, 1, 'clave-formato-0001')), 'REQUIRED_FIELDS');
  const saved = await updateAudit(db, op, draft.id, 1, { ...base, items: [{ productId: p1, formatId: f1, fronts: '1' }, { productId: p2, formatId: f2, fronts: '2' }] });
  assert.deepEqual((await getAudit(db, op, draft.id)).data.items.map(i => i.formatId), [f1, f2]);
  const sent = await submitAudit(db, op, draft.id, saved.version, 'clave-formato-0002');
  assert.deepEqual(sent.snapshot.products.map(x => [x.formatId, x.format]), [[f1, '4*12'], [f2, '6*8']]);
  assert.equal(await code(createAudit(db, op, { ...base, items: [{ productId: p1, formatId: 'x' }] })), 'INVALID_FORMAT');
  assert.equal(await code(createAudit(db, op, { ...base, items: [{ productId: p1, formatId: randomUUID() }] })), 'INVALID_FORMAT');
});

test('renombrar o desactivar un formato no altera lo enviado', async t => {
  const { db, admin, op, base, p1, f1 } = await world(t);
  const a = await createAudit(db, op, { ...base, items: [{ productId: p1, formatId: f1, fronts: '1' }] });
  await submitAudit(db, op, a.id, 1, 'clave-formato-0010');
  await saveCatalog(db, admin, 'formats', f1, { name: 'OTRO NOMBRE', active: false });
  const after = await getAudit(db, op, a.id);
  assert.equal(after.data.items[0].formatId, f1);
  assert.equal(after.snapshot.products[0].format, '4*12');
});

test('formato desactivado en un borrador: se conserva, no se puede elegir de nuevo ni enviar', async t => {
  const { db, admin, op, base, p1, p2, f1, f2 } = await world(t);
  const items = [{ productId: p1, formatId: f1, fronts: '1' }];
  const a = await createAudit(db, op, { ...base, items });
  await saveCatalog(db, admin, 'formats', f1, { active: false });
  const kept = await updateAudit(db, op, a.id, 1, { ...base, items, notes: 'sigo' });
  assert.equal(kept.data.items[0].formatId, f1);
  assert.equal(await code(submitAudit(db, op, a.id, kept.version, 'clave-formato-0020')), 'INVALID_FORMAT');
  assert.equal(await code(createAudit(db, op, { ...base, items })), 'INVALID_FORMAT');
  const other = await createAudit(db, op, { ...base, items: [{ productId: p2, fronts: '1' }] });
  assert.equal(await code(updateAudit(db, op, other.id, 1, { ...base, items })), 'INVALID_FORMAT');
  const fixed = await updateAudit(db, op, a.id, kept.version, { ...base, items: [{ ...items[0], formatId: f2 }] });
  assert.equal((await submitAudit(db, op, a.id, fixed.version, 'clave-formato-0021')).status, 'ENVIADA');
});

test('la migración 010 conserva las auditorías anteriores sin inventarles un formato', async t => {
  const db = await createTestDb(); t.after(() => db.close());
  const dir = new URL('../migrations/', import.meta.url);
  const files = (await readdir(dir)).filter(f => f.endsWith('.sql')).sort();
  const run = async list => { for (const f of list) await db.exec(await readFile(new URL(f, dir), 'utf8')); };
  await run(files.filter(f => f < '010'));
  const op = await addUser(db, 'OPERADOR');
  const data = { visitDate: '2026-12-15', items: [{ productId: randomUUID(), fronts: '3', price: '10' }] };
  const snapshot = { store: { name: 'SALA' }, products: [{ id: data.items[0].productId, name: 'UNO' }] };
  const id = randomUUID();
  await db.query("INSERT INTO canal_audits(id,created_by,status,data,submitted_at,submitted_by,snapshot) VALUES ($1,$2,'ENVIADA',$3,now(),$2,$4)", [id, op.id, JSON.stringify(data), JSON.stringify(snapshot)]);
  await run(files.filter(f => f >= '010'));
  const old = await getAudit(db, op, id);
  assert.deepEqual(old.data, data);
  assert.deepEqual(old.snapshot, snapshot);
});
