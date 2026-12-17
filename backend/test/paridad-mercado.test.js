import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migratedDb } from '../test-support/fixtures.js';
import { createAudit, submitAudit, listAudits } from '../src/market-audits.js';
import { saveCatalog, importCatalog } from '../src/catalog-admin.js';

async function world(t) {
  const db = await migratedDb(); t.after(() => db.close());
  const actor = async (role, name) => { const id = randomUUID(); await db.query('INSERT INTO users(id,login,name,password_hash,role) VALUES ($1,$2,$3,$4,$5)', [id, `${name}-${role}`.toLowerCase(), name, 'x', role]); return { id, role }; };
  const admin = await actor('ADMIN', 'Admin'), op = await actor('OPERADOR', 'Ana'), other = await actor('OPERADOR', 'Beto'), boss = await actor('SUPERVISOR', 'Sup');
  const add = async (type, data) => (await saveCatalog(db, admin, type, null, data)).id;
  const d = await add('departments', { name: 'D' }), p = await add('provinces', { name: 'P', departmentId: d }), m = await add('municipalities', { name: 'Peñón', provinceId: p });
  const e = await add('establishments', { name: 'Mercado Álamo', kind: 'MERCADO', municipalityId: m }), e2 = await add('establishments', { name: 'Feria 100%', kind: 'MERCADO', municipalityId: m });
  const f = await add('manufacturers', { name: 'Marca', kind: 'PROPIO' }), l = await add('lines', { name: 'Línea' });
  const product = await add('products', { name: 'Producto', manufacturerId: f, lineId: l });
  const draft = (who, date, est = e) => createAudit(db, who, { visitDate: date, departmentId: d, provinceId: p, municipalityId: m, establishmentId: est, items: [{ productId: product }] });
  return { db, admin, op, other, boss, add, ids: { d, p, m, e, e2, f, l, product }, draft };
}

test('lista: filtros, orden, búsqueda, alcance y permisos', async t => {
  const { db, op, other, boss, ids, draft } = await world(t);
  const a = await draft(op, '2026-12-01'), b = await draft(op, '2026-12-10', ids.e2), c = await draft(other, '2026-12-05');
  const blank = await createAudit(db, op, {});
  await submitAudit(db, op, a.id, 1, 'clave-de-envio-0001');
  const list = (who, filters) => listAudits(db, who, null, filters).then(r => ({ ids: r.items.map(x => x.id), total: r.total, items: r.items }));
  assert.deepEqual((await list(op, { order: 'desc' })).ids, [b.id, a.id, blank.id]);
  assert.deepEqual((await list(op, { order: 'asc' })).ids, [blank.id, a.id, b.id]);
  // Un operador no amplía su alcance por parámetros.
  assert.equal((await list(op, { order: 'desc', scope: 'all' })).total, 3);
  assert.equal((await list(boss, { order: 'desc', scope: 'mine' })).total, 0);
  assert.equal((await list(boss, { order: 'desc', scope: 'all' })).total, 4);
  assert.deepEqual((await list(boss, { order: 'asc', from: '2026-12-02', to: '2026-12-09' })).ids, [c.id]);
  assert.deepEqual((await list(op, { order: 'desc', status: 'ENVIADA' })).ids, [a.id]);
  assert.deepEqual((await list(op, { order: 'desc', q: 'alamo' })).ids, [a.id]);
  assert.equal((await list(op, { order: 'desc', q: 'PENON' })).total, 2);
  // Los comodines se buscan como texto.
  assert.deepEqual((await list(op, { order: 'desc', q: '100%' })).ids, [b.id]);
  assert.equal((await list(op, { order: 'desc', q: '_' })).total, 0);
  const shown = (await list(boss, { order: 'desc', status: 'ENVIADA', scope: 'all' })).items[0];
  assert.deepEqual(shown.place, { name: 'Mercado Álamo', municipality: 'Peñón', kind: 'MERCADO' });
  assert.equal(shown.creatorLogin, 'ana-operador');
  for (const bad of [{ from: '2026-13-01' }, { status: 'X' }, { order: 'x' }, { scope: 'x' }, { q: 'a'.repeat(101) }]) await assert.rejects(() => listAudits(db, op, null, bad), { code: 'INVALID_FILTER' });
  await assert.rejects(() => listAudits(db, other, a.id, { order: 'desc' }), { code: 'INVALID_CURSOR' });
});

test('lista: la paginación recorre todo sin repetir en ambos sentidos', async t => {
  const { db, op, draft } = await world(t);
  for (let i = 0; i < 205; i++) await draft(op, i % 3 ? '2026-12-02' : '2026-12-01');
  for (const order of ['asc', 'desc', null]) {
    const seen = []; let cursor = null;
    do { const page = await listAudits(db, op, cursor, { order }); assert.equal(page.total, 205); seen.push(...page.items.map(x => x.id)); cursor = page.nextCursor; } while (cursor);
    assert.equal(seen.length, 205); assert.equal(new Set(seen).size, 205);
  }
});

test('instantáneas: guardan identificadores y las antiguas se completan desde la bitácora', async t => {
  const { db, admin, op, ids, draft, add } = await world(t);
  const a = await draft(op, '2026-12-01');
  const sent = await submitAudit(db, op, a.id, 1, 'clave-de-envio-0002');
  assert.equal(sent.snapshot.products[0].manufacturerId, ids.f);
  assert.equal(sent.snapshot.establishment.departmentId, ids.d);
  // Auditoría como las enviadas antes de este cambio: instantánea sin identificadores.
  const old = await draft(op, '2026-12-02');
  await db.query("UPDATE market_audits SET status='ENVIADA',submitted_at=now(),submitted_by=$1,snapshot=$2 WHERE id=$3", [op.id,
    JSON.stringify({ establishment: { id: ids.e, name: 'Mercado Álamo', kind: 'MERCADO', municipality: 'Peñón', province: 'P', department: 'D' }, products: [{ id: ids.product, name: 'Producto', manufacturer: 'Marca', line: 'Línea' }] }), old.id]);
  // Cambios posteriores en el catálogo no deben alterar lo que se informa de esa visita.
  const f2 = await add('manufacturers', { name: 'Marca', kind: 'COMPETIDOR' });
  await saveCatalog(db, admin, 'products', ids.product, { manufacturerId: f2 });
  await saveCatalog(db, admin, 'manufacturers', ids.f, { name: 'Renombrada' });
  const listed = (await listAudits(db, admin)).items.find(x => x.id === old.id);
  assert.equal(listed.snapshot.products[0].manufacturerId, ids.f);
  assert.equal(listed.snapshot.products[0].manufacturer, 'Marca');
  assert.equal(listed.snapshot.establishment.departmentId, ids.d);
  const stored = (await db.query('SELECT snapshot FROM market_audits WHERE id=$1', [old.id])).rows[0].snapshot;
  assert.equal(stored.products[0].manufacturerId, undefined, 'la auditoría guardada no se modifica');
});

test('importación: informa todas las filas rechazadas y no crea ninguna', async t => {
  const { db, admin, ids } = await world(t);
  const count = async () => (await db.query('SELECT count(*)::int AS n FROM geo_provinces')).rows[0].n;
  const before = await count();
  await assert.rejects(() => importCatalog(db, admin, 'provinces', [
    { name: 'Buena', departmentId: ids.d }, { name: '=1+1', departmentId: ids.d }, { name: 'Sin padre', departmentId: randomUUID() }, { name: 'Sin referencia' },
  ], 'clave-importacion-0001'), error => {
    assert.deepEqual(error.rows, [{ row: 2, code: 'INVALID_CELL' }, { row: 3, code: 'INVALID_PARENT' }, { row: 4, code: 'REQUIRED_FIELDS' }]);
    return true;
  });
  await assert.rejects(() => importCatalog(db, admin, 'provinces', [{ name: 'Buena', departmentId: ids.d }, { name: 'Sin padre', departmentId: randomUUID() }], 'clave-importacion-0002'),
    error => { assert.deepEqual(error.rows, [{ row: 2, code: 'INVALID_PARENT' }]); return true; });
  assert.equal(await count(), before);
});
