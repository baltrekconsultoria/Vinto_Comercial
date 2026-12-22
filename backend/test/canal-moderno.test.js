import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migratedDb } from '../test-support/fixtures.js';
import { createAudit, updateAudit, submitAudit, listAudits, getAudit } from '../src/canal-audits.js';
import { addAttachment, listAttachments } from '../src/canal-attachments.js';
import { getCanalCatalogs } from '../src/canal-catalogs.js';
import { saveCatalog, importCatalog } from '../src/catalog-admin.js';
import { png } from '../test-support/images.js';

async function world(t) {
  const db = await migratedDb(); t.after(() => db.close());
  const actor = async (role, name) => { const id = randomUUID(); await db.query('INSERT INTO users(id,login,name,password_hash,role) VALUES ($1,$2,$3,$4,$5)', [id, `${name}-${role}`.toLowerCase(), name, 'x', role]); return { id, role, active: true, modules: ['canal_moderno'] }; };
  const admin = await actor('ADMIN', 'Admin'), op = await actor('OPERADOR', 'Ana'), other = await actor('OPERADOR', 'Beto'), boss = await actor('SUPERVISOR', 'Sup');
  const add = async (type, data) => (await saveCatalog(db, admin, type, null, data)).id;
  const d = await add('departments', { name: 'Cochabamba' }), p = await add('provinces', { name: 'Cercado', departmentId: d }), m = await add('municipalities', { name: 'Cochabamba', provinceId: p });
  const m2 = await add('municipalities', { name: 'Sacaba', provinceId: p });
  const hm = await add('chains', { name: 'HIPERMAXI' }), ic = await add('chains', { name: 'ICNORTE' });
  const prado = await add('stores', { name: 'HP - SALA PRADO', chainId: hm, municipalityId: m });
  const sacaba = await add('stores', { name: 'HP - SACABA', chainId: hm, municipalityId: m2 });
  const vinto = await add('manufacturers', { name: 'PAPELERA VINTO', kind: 'PROPIO' }), copelme = await add('manufacturers', { name: 'COPELME', kind: 'COMPETIDOR' });
  const line = await add('lines', { name: 'PAPEL HIGIENICO' });
  const p1 = await add('products', { name: 'PERLITA PLUS 4*12', code: '10347', manufacturerId: vinto, lineId: line });
  const p2 = await add('products', { name: 'COPELME 3D 4*12', manufacturerId: copelme, lineId: line });
  const fmt = await add('formats', { name: '4*12' });
  const base = { visitDate: '2026-12-10', departmentId: d, provinceId: p, municipalityId: m, chainId: hm, storeId: prado };
  const draft = (who, extra = {}) => createAudit(db, who, { ...base, items: [{ productId: p1, formatId: fmt, fronts: '3', price: '53.5' }, { productId: p2, formatId: fmt, fronts: '0' }], ...extra });
  return { db, admin, op, other, boss, add, ids: { d, p, m, m2, hm, ic, prado, sacaba, vinto, copelme, line, p1, p2, fmt }, base, draft };
}
const code = async (promise) => promise.then(() => null, e => e.code ?? e.message);

test('borrador incompleto permitido; envío exige datos y frentes (0 permitido); precio opcional > 0', async t => {
  const { db, op, base, ids } = await world(t);
  const empty = await createAudit(db, op, {});
  assert.equal(await code(submitAudit(db, op, empty.id, 1, 'clave-de-envio-0001')), 'REQUIRED_FIELDS');
  const noFronts = await createAudit(db, op, { ...base, items: [{ productId: ids.p1, formatId: ids.fmt }] });
  assert.equal(await code(submitAudit(db, op, noFronts.id, 1, 'clave-de-envio-0002')), 'REQUIRED_FIELDS');
  const none = await createAudit(db, op, { ...base, items: [] });
  assert.equal(await code(submitAudit(db, op, none.id, 1, 'clave-de-envio-0003')), 'REQUIRED_FIELDS');
  const ok = await createAudit(db, op, { ...base, items: [{ productId: ids.p1, formatId: ids.fmt, fronts: '0' }] });
  const sent = await submitAudit(db, op, ok.id, 1, 'clave-de-envio-0004');
  assert.equal(sent.status, 'ENVIADA');
  for (const bad of [{ price: '0' }, { price: '-1' }, { price: '1.234' }, { price: 'abc' }, { fronts: '-1' }, { fronts: '1.5' }, { fronts: 'x' }, { fronts: 3 }]) {
    assert.match(await code(createAudit(db, op, { ...base, items: [{ productId: ids.p1, formatId: ids.fmt, fronts: '1', ...bad }] })), /^INVALID_(PRICE|FRONTS)$/, JSON.stringify(bad));
  }
  assert.equal(await code(createAudit(db, op, { ...base, items: [{ productId: ids.p1, formatId: ids.fmt }, { productId: ids.p1, formatId: ids.fmt }] })), 'DUPLICATE_PRODUCT');
  assert.equal(await code(createAudit(db, op, { ...base, auditorId: 'x' })), 'INVALID_DATA');
});

test('la sala debe corresponder a cadena y municipio; el envío congela identificadores y nombres', async t => {
  const { db, op, base, ids, add, admin } = await world(t);
  const wrongChain = await createAudit(db, op, { ...base, chainId: ids.ic, items: [{ productId: ids.p1, formatId: ids.fmt, fronts: '1' }] });
  assert.equal(await code(submitAudit(db, op, wrongChain.id, 1, 'clave-de-envio-0010')), 'INVALID_STORE');
  const wrongMuni = await createAudit(db, op, { ...base, municipalityId: ids.m2, items: [{ productId: ids.p1, formatId: ids.fmt, fronts: '1' }] });
  assert.equal(await code(submitAudit(db, op, wrongMuni.id, 1, 'clave-de-envio-0011')), 'INVALID_STORE');
  const a = await createAudit(db, op, { ...base, items: [{ productId: ids.p1, formatId: ids.fmt, fronts: '4', price: '10' }, { productId: ids.p2, formatId: ids.fmt, fronts: '0' }] });
  const sent = await submitAudit(db, op, a.id, 1, 'clave-de-envio-0012');
  assert.equal(sent.snapshot.store.chain, 'HIPERMAXI');
  assert.equal(sent.snapshot.store.chainId, ids.hm);
  assert.equal(sent.snapshot.store.municipalityId, ids.m);
  assert.deepEqual(sent.snapshot.products.map(x => [x.manufacturerId, x.manufacturerKind, x.lineId]), [[ids.vinto, 'PROPIO', ids.line], [ids.copelme, 'COMPETIDOR', ids.line]]);
  // Renombrar la sala no cambia lo enviado.
  await saveCatalog(db, admin, 'stores', ids.prado, { name: 'HP - NUEVO NOMBRE' });
  assert.equal((await getAudit(db, op, a.id)).snapshot.store.name, 'HP - SALA PRADO');
  // Una sala inactiva ya no permite enviar.
  await saveCatalog(db, admin, 'stores', ids.sacaba, { active: false });
  const inactive = await createAudit(db, op, { ...base, municipalityId: ids.m2, storeId: ids.sacaba, items: [{ productId: ids.p1, formatId: ids.fmt, fronts: '1' }] });
  assert.equal(await code(submitAudit(db, op, inactive.id, 1, 'clave-de-envio-0013')), 'INVALID_STORE');
});

test('permisos: cada quien edita lo suyo; supervisor/administrador consultan sin modificar; enviada inmutable', async t => {
  const { db, op, other, boss, admin, draft } = await world(t);
  const a = await draft(op);
  assert.equal(await code(updateAudit(db, other, a.id, 1, { items: [] })), 'NOT_FOUND');
  assert.equal(await code(getAudit(db, other, a.id)), 'NOT_FOUND');
  assert.equal((await getAudit(db, boss, a.id)).status, 'BORRADOR');
  assert.equal((await getAudit(db, admin, a.id)).id, a.id);
  assert.equal(await code(updateAudit(db, boss, a.id, 1, { items: [] })), 'NOT_FOUND');
  assert.equal(await code(submitAudit(db, boss, a.id, 1, 'clave-de-envio-0020')), 'NOT_FOUND');
  const up = await updateAudit(db, op, a.id, 1, { ...a.data, notes: 'cambio' });
  assert.equal(up.version, 2);
  assert.equal(await code(updateAudit(db, op, a.id, 1, a.data)), 'CONFLICT');
  const sent = await submitAudit(db, op, a.id, 2, 'clave-de-envio-0021');
  // Reintento con la misma clave devuelve la misma auditoría.
  assert.equal((await submitAudit(db, op, a.id, 2, 'clave-de-envio-0021')).id, sent.id);
  assert.equal(await code(updateAudit(db, op, a.id, sent.version, a.data)), 'CONFLICT');
  assert.equal(await code(db.query("UPDATE canal_audits SET data='{}' WHERE id=$1", [a.id])), '23514');
  assert.equal(await code(db.query('DELETE FROM canal_audits WHERE id=$1', [a.id])), '23514');
  // Operador: solo lo suyo; supervisor: todo.
  const b = await draft(other);
  assert.equal((await listAudits(db, op, null, {})).total, 1);
  assert.equal((await listAudits(db, boss, null, { scope: 'all' })).total, 2);
});

test('lista con filtros, búsqueda por cadena/sala/municipio, orden y paginación', async t => {
  const { db, op, boss, base, ids } = await world(t);
  const mk = (date, extra = {}) => createAudit(db, op, { ...base, visitDate: date, items: [{ productId: ids.p1, formatId: ids.fmt, fronts: '1' }], ...extra });
  const a = await mk('2026-12-01'), b = await mk('2026-12-10', { storeId: ids.sacaba, municipalityId: ids.m2 });
  await submitAudit(db, op, a.id, 1, 'clave-de-envio-0030');
  const list = filters => listAudits(db, boss, null, { scope: 'all', ...filters }).then(r => r.items.map(x => x.id));
  assert.deepEqual(await list({ order: 'desc' }), [b.id, a.id]);
  assert.deepEqual(await list({ order: 'asc' }), [a.id, b.id]);
  assert.deepEqual(await list({ status: 'ENVIADA' }), [a.id]);
  assert.deepEqual(await list({ from: '2026-12-05' }), [b.id]);
  assert.deepEqual(await list({ q: 'sacaba' }), [b.id]);
  assert.deepEqual(await list({ q: 'hipermaxi', order: 'asc' }), [a.id, b.id]);
  assert.deepEqual(await list({ q: 'icnorte' }), []);
  assert.equal(await code(listAudits(db, boss, null, { status: 'X' })), 'INVALID_FILTER');
  const first = (await listAudits(db, boss, null, { scope: 'all' })).items[0];
  assert.deepEqual(first.place, { store: 'HP - SACABA', chain: 'HIPERMAXI', municipality: 'Sacaba' });
  // Paginación con 205 filas.
  for (let i = 0; i < 203; i++) await mk('2026-11-01');
  const seen = []; let cursor = null;
  do { const page = await listAudits(db, op, cursor, { order: 'desc' }); assert.equal(page.total, 205); seen.push(...page.items.map(x => x.id)); cursor = page.nextCursor; } while (cursor);
  assert.equal(new Set(seen).size, 205);
});

test('catálogos: cadenas y salas se administran y se importan con errores por fila', async t => {
  const { db, admin, ids } = await world(t);
  const catalogs = await getCanalCatalogs(db);
  assert.deepEqual(catalogs.chains.map(c => c.name), ['HIPERMAXI', 'ICNORTE']);
  assert.deepEqual(catalogs.stores.map(s => s.name), ['HP - SACABA', 'HP - SALA PRADO']);
  assert.equal(await code(saveCatalog(db, admin, 'stores', null, { name: 'X', chainId: ids.hm })), 'REQUIRED_FIELDS');
  assert.equal(await code(saveCatalog(db, admin, 'stores', null, { name: 'X', chainId: randomUUID(), municipalityId: ids.m })), 'INVALID_PARENT');
  const rows = [{ name: 'IC - AMERICA', chainId: ids.ic, municipalityId: ids.m }, { name: '', chainId: ids.ic, municipalityId: ids.m }, { name: 'Z', chainId: randomUUID(), municipalityId: ids.m }];
  const error = await importCatalog(db, admin, 'stores', rows, 'clave-importacion-01').catch(e => e);
  assert.deepEqual(error.rows.map(r => r.row), [2, 3]);
  assert.equal((await getCanalCatalogs(db)).stores.length, 2, 'no crea nada si falla una fila');
  // Dos salas con el mismo nombre en otra cadena no se fusionan.
  const dup = await importCatalog(db, admin, 'stores', [{ name: 'HP - SALA PRADO', chainId: ids.ic, municipalityId: ids.m }], 'clave-importacion-02');
  assert.equal(dup.created, 1);
  assert.equal((await getCanalCatalogs(db)).stores.filter(s => s.name === 'HP - SALA PRADO').length, 2);
});

test('fotografías opcionales: imagen válida sin metadatos, inválida rechazada, bloqueadas tras el envío', async t => {
  const { db, op, other, boss, draft } = await world(t);
  const a = await draft(op);
  assert.equal(await code(addAttachment(db, op, a.id, 1, Buffer.from('no es imagen'), 'image/png')), 'INVALID_IMAGE');
  const added = await addAttachment(db, op, a.id, 1, png(), 'image/png');
  assert.equal(added.version, 2);
  assert.equal((await listAttachments(db, boss, a.id)).length, 1);
  assert.equal(await code(listAttachments(db, other, a.id)), 'NOT_FOUND');
  assert.equal(await code(addAttachment(db, boss, a.id, 2, png(), 'image/png')), 'NOT_FOUND');
  const sent = await submitAudit(db, op, a.id, 2, 'clave-de-envio-0040');
  assert.equal(await code(addAttachment(db, op, a.id, sent.version, png(), 'image/png')), 'CONFLICT');
  // Se puede enviar sin fotografías.
  const b = await draft(op);
  assert.equal((await submitAudit(db, op, b.id, 1, 'clave-de-envio-0041')).status, 'ENVIADA');
});
