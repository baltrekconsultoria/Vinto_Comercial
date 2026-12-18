import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migratedDb } from '../test-support/fixtures.js';
import { createAudit, updateAudit, submitAudit, listAudits, getAudit, getManagement, changeManagement } from '../src/reposicion-audits.js';
import { addAttachment } from '../src/reposicion-attachments.js';
import { getReposicionCatalogs } from '../src/reposicion-catalogs.js';
import { listParams, savePackSetting, saveParam } from '../src/reposicion-params.js';
import { computeInventory } from '../src/reposicion-inventory.js';
import { saveCatalog } from '../src/catalog-admin.js';
import { png } from '../test-support/images.js';

async function world(t) {
  const db = await migratedDb(); t.after(() => db.close());
  const actor = async (role, name) => { const id = randomUUID(); await db.query('INSERT INTO users(id,login,name,password_hash,role) VALUES ($1,$2,$3,$4,$5)', [id, `${name}-${role}`.toLowerCase(), name, 'x', role]); return { id, role }; };
  const admin = await actor('ADMIN', 'Admin'), op = await actor('OPERADOR', 'Rita'), other = await actor('OPERADOR', 'Beto'), boss = await actor('SUPERVISOR', 'Sup');
  const add = async (type, data) => (await saveCatalog(db, admin, type, null, data)).id;
  const d = await add('departments', { name: 'Cochabamba' }), d2 = await add('departments', { name: 'Santa Cruz' }), p = await add('provinces', { name: 'Cercado', departmentId: d }), m = await add('municipalities', { name: 'Cochabamba', provinceId: p });
  const hm = await add('chains', { name: 'HIPERMAXI' }), prado = await add('stores', { name: 'HP - SALA PRADO', chainId: hm, municipalityId: m });
  const vinto = await add('manufacturers', { name: 'PAPELERA VINTO', kind: 'PROPIO' }), line = await add('lines', { name: 'PAPEL HIGIENICO' });
  const p1 = await add('products', { name: 'PERLITA PLUS 4*12', code: '10347', manufacturerId: vinto, lineId: line });
  const p2 = await add('products', { name: 'PERLITA MEGA 4*12', manufacturerId: vinto, lineId: line });
  const p3 = await add('products', { name: 'SIN CONFIGURAR', manufacturerId: vinto, lineId: line });
  await savePackSetting(db, admin, p1, { packsPerCrate: '12' }); await savePackSetting(db, admin, p2, { packsPerCrate: '4' });
  await saveParam(db, admin, p1, d, { min: '2', max: '10' });
  const base = { visitDate: '2026-12-10', departmentId: d, provinceId: p, municipalityId: m, chainId: hm, storeId: prado };
  const draft = (who, extra = {}) => createAudit(db, who, { ...base, items: [{ productId: p1, packs: '24', crates: '1', price: '0' }, { productId: p2, packs: '8', crates: '3' }], ...extra });
  return { db, admin, op, other, boss, add, ids: { d, d2, p, m, hm, prado, p1, p2, p3 }, base, draft };
}
const code = promise => promise.then(() => null, e => e.code ?? e.message);
let n = 0; const key = () => `clave-reposicion-${String(++n).padStart(4, '0')}`;

test('cálculo exacto: jabas de góndola, total y umbrales (total <= mínimo es CRÍTICO)', () => {
  assert.deepEqual(computeInventory({ packs: '8', crates: '3', packsPerCrate: '4', min: '2', max: '10' }), { cratesShelf: '2.0000', total: '5.0000', inventory: 'BAJO' });
  assert.equal(computeInventory({ packs: '12', crates: '0', packsPerCrate: '12', min: '1', max: '3' }).inventory, 'CRITICO'); // total == mínimo
  assert.equal(computeInventory({ packs: '12.12', crates: '0', packsPerCrate: '12', min: '1', max: '3' }).inventory, 'BAJO'); // apenas sobre el mínimo
  assert.equal(computeInventory({ packs: '12', crates: '1', packsPerCrate: '12', min: '1', max: '3' }).inventory, 'BAJO'); // total 2 == punto medio
  assert.equal(computeInventory({ packs: '12', crates: '1.01', packsPerCrate: '12', min: '1', max: '3' }).inventory, 'SUFICIENTE');
  assert.equal(computeInventory({ packs: '1000', crates: '0', packsPerCrate: '12', min: '1', max: '3' }).inventory, 'SUFICIENTE'); // sobre el máximo
  assert.equal(computeInventory({ packs: '5', crates: '0', packsPerCrate: '12' }).inventory, 'SIN_PARAMETROS');
  assert.equal(computeInventory({ packs: '10', crates: '1', packsPerCrate: '12', min: '1.8', max: '6' }).total, '1.8333'); // 10/12 + 1, sin redondeo previo
  assert.equal(computeInventory({ packs: '10.8', crates: '0', packsPerCrate: '6', min: '1.8', max: '6' }).inventory, 'CRITICO'); // 1.8 exacto, sin error de coma flotante
  assert.equal(computeInventory({ packs: '0', crates: '0', packsPerCrate: '12', min: '0', max: '0' }).inventory, 'CRITICO');
  assert.throws(() => computeInventory({ packs: '1', crates: '0', packsPerCrate: '0' }));
});

test('borrador incompleto permitido; envío exige packs y jabas (0 permitido) y acepta precio cero', async t => {
  const { db, op, base, ids } = await world(t);
  const empty = await createAudit(db, op, {});
  assert.equal(await code(submitAudit(db, op, empty.id, 1, key())), 'REQUIRED_FIELDS');
  const noCrates = await createAudit(db, op, { ...base, items: [{ productId: ids.p1, packs: '1' }] });
  assert.equal(await code(submitAudit(db, op, noCrates.id, 1, key())), 'REQUIRED_FIELDS');
  for (const [item, expected] of [[{ packs: '-1' }, 'INVALID_PACKS'], [{ packs: '1.234' }, 'INVALID_PACKS'], [{ crates: 'abc' }, 'INVALID_CRATES'], [{ price: '-5' }, 'INVALID_PRICE'], [{ price: '1,5' }, 'INVALID_PRICE']])
    assert.equal(await code(createAudit(db, op, { ...base, items: [{ productId: ids.p1, packs: '1', crates: '1', ...item }] })), expected);
  assert.equal(await code(createAudit(db, op, { ...base, items: [{ productId: ids.p1 }, { productId: ids.p1 }] })), 'DUPLICATE_PRODUCT');
  const ok = await createAudit(db, op, { ...base, items: [{ productId: ids.p1, packs: '0', crates: '0', price: '0' }] });
  const sent = await submitAudit(db, op, ok.id, 1, key());
  assert.equal(sent.status, 'ENVIADA');
  assert.equal(sent.snapshot.products[0].inventory, 'CRITICO'); assert.equal(sent.snapshot.products[0].total, '0.0000');
  assert.match(sent.snapshot.number, /^REP-\d{4}$/);
});

test('el envío congela divisor, mínimo, máximo, totales y estado; cambios posteriores del catálogo no los alteran', async t => {
  const { db, op, admin, draft, ids } = await world(t);
  const a = await draft(op); const sent = await submitAudit(db, op, a.id, 1, key());
  const [l1, l2] = sent.snapshot.products;
  assert.deepEqual([l1.packsPerCrate, l1.min, l1.max, l1.cratesShelf, l1.total, l1.inventory], ['12.00', '2.00', '10.00', '2.0000', '3.0000', 'BAJO']);
  assert.deepEqual([l2.min, l2.max, l2.total, l2.inventory], [null, null, '5.0000', 'SIN_PARAMETROS']); // p2 sin parámetros: no se asigna SUFICIENTE
  await saveParam(db, admin, ids.p1, ids.d, { min: '50', max: '60' }); await savePackSetting(db, admin, ids.p1, { packsPerCrate: '6' });
  const after = await getAudit(db, op, a.id);
  assert.deepEqual([after.snapshot.products[0].packsPerCrate, after.snapshot.products[0].min, after.snapshot.products[0].inventory], ['12.00', '2.00', 'BAJO']);
  const b = await draft(op); const sentB = await submitAudit(db, op, b.id, 1, key());
  assert.equal(sentB.snapshot.products[0].inventory, 'CRITICO'); // el nuevo cálculo usa los parámetros vigentes
  assert.notEqual(sentB.snapshot.number, sent.snapshot.number);
});

test('parámetros por producto y departamento: otro departamento no hereda; producto no habilitado o inactivo no se envía', async t => {
  const { db, op, admin, base, ids } = await world(t);
  await saveParam(db, admin, ids.p1, ids.d2, { min: '20', max: '30' });
  const cats = await getReposicionCatalogs(db);
  assert.deepEqual(cats.products.map(p => p.id).sort(), [ids.p1, ids.p2].sort()); assert.equal(cats.products.find(p => p.id === ids.p1).packsPerCrate, '12.00');
  assert.equal(cats.params.length, 2);
  const unconfigured = await createAudit(db, op, { ...base, items: [{ productId: ids.p3, packs: '1', crates: '1' }] });
  assert.equal(await code(submitAudit(db, op, unconfigured.id, 1, key())), 'INVALID_PRODUCT');
  await savePackSetting(db, admin, ids.p2, { active: false });
  const off = await createAudit(db, op, { ...base, items: [{ productId: ids.p2, packs: '1', crates: '1' }] });
  assert.equal(await code(submitAudit(db, op, off.id, 1, key())), 'INVALID_PRODUCT');
  assert.equal(await code(savePackSetting(db, admin, ids.p1, { packsPerCrate: '0' })), 'INVALID_PACKS_PER_CRATE');
  assert.equal(await code(saveParam(db, admin, ids.p1, ids.d, { min: '5', max: '4' })), 'MIN_GREATER_THAN_MAX');
  assert.equal(await code(saveParam(db, admin, ids.p3, ids.d, { min: '1', max: '2' })), 'INVALID_PRODUCT');
  const events = (await db.query("SELECT entity_type,operation FROM catalog_change_events WHERE entity_type LIKE 'reposicion_%' ORDER BY created_at")).rows;
  assert.ok(events.length >= 5 && events.every(e => ['CREATE', 'UPDATE'].includes(e.operation)));
  const listed = await listParams(db); assert.equal(listed.items.find(i => i.productId === ids.p1).params.length, 2);
});

test('permisos de registro: solo el dueño edita; supervisor y administrador consultan; enviada inmutable e idempotente', async t => {
  const { db, op, other, boss, admin, draft } = await world(t);
  const a = await draft(op);
  assert.equal(await code(updateAudit(db, other, a.id, 1, { visitDate: '2026-12-11' })), 'NOT_FOUND');
  assert.equal(await code(getAudit(db, other, a.id)), 'NOT_FOUND');
  assert.equal((await getAudit(db, boss, a.id)).id, a.id);
  assert.equal(await code(updateAudit(db, boss, a.id, 1, { visitDate: '2026-12-11' })), 'NOT_FOUND');
  assert.equal(await code(submitAudit(db, admin, a.id, 1, key())), 'NOT_FOUND');
  const k = key(); const sent = await submitAudit(db, op, a.id, 1, k);
  assert.equal((await submitAudit(db, op, a.id, 1, k)).version, sent.version);
  assert.equal(await code(updateAudit(db, op, a.id, sent.version, { visitDate: '2026-12-11' })), 'CONFLICT');
  assert.equal(await code(db.query("UPDATE reposicion_audits SET data='{}' WHERE id=$1", [a.id])), '23514');
});

test('gestión: empieza PENDIENTE; solo supervisor y administrador cambian; historial inmutable con actor, estados y nota', async t => {
  const { db, op, boss, admin, draft, ids } = await world(t);
  const a = await submitAudit(db, op, (await draft(op)).id, 1, key());
  assert.deepEqual((await getAudit(db, op, a.id)).management, {}); // sin eventos: PENDIENTE
  const item = (seq = 0, productId = ids.p1) => ({ auditId: a.id, productId, seq });
  assert.equal(await code(changeManagement(db, op, { state: 'ATENDIDO', items: [item()] }, key())), 'FORBIDDEN');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM reposicion_management_events')).rows[0].n, 0);
  assert.deepEqual(await changeManagement(db, boss, { state: 'ATENDIDO', items: [item()] }, key()), { changed: 1, replay: false }); // PENDIENTE -> ATENDIDO
  await changeManagement(db, admin, { state: 'EN_GESTION', note: 'Se coordina con el cliente', items: [item(1)] }, key()); // ATENDIDO -> EN_GESTION
  const m = (await getAudit(db, op, a.id)).management[ids.p1];
  assert.deepEqual([m.state, m.seq, m.note], ['EN_GESTION', 2, 'Se coordina con el cliente']);
  const hist = (await getManagement(db, op, a.id)).items;
  assert.deepEqual(hist.map(h => [h.seq, h.from, h.to, h.byName]), [[1, 'PENDIENTE', 'ATENDIDO', 'Sup'], [2, 'ATENDIDO', 'EN_GESTION', 'Admin']]);
  assert.equal(await code(changeManagement(db, boss, { state: 'NO_PROCEDE', items: [item(1)] }, key())), 'CONFLICT'); // seq desactualizado
  assert.equal(await code(changeManagement(db, boss, { state: 'NADA', items: [item(2)] }, key())), 'INVALID_DATA');
  assert.equal(await code(changeManagement(db, boss, { state: 'NO_PROCEDE', items: [item(2, ids.p3)] }, key())), 'NOT_FOUND');
  // Solo nota (mismo estado) se registra; mismo estado sin nota no genera evento.
  assert.equal((await changeManagement(db, boss, { state: 'EN_GESTION', note: 'Llamar el lunes', items: [item(2)] }, key())).changed, 1);
  assert.equal((await changeManagement(db, boss, { state: 'EN_GESTION', items: [item(3)] }, key())).changed, 0);
  assert.equal((await getAudit(db, op, a.id)).management[ids.p1].note, 'Llamar el lunes');
  // El inventario congelado no cambia con la gestión.
  assert.equal((await getAudit(db, op, a.id)).snapshot.products[0].inventory, 'BAJO');
  // Bitácora inmutable.
  assert.equal(await code(db.query("UPDATE reposicion_management_events SET note='x'")), '23514');
  assert.equal(await code(db.query('DELETE FROM reposicion_management_events')), '23514');
});

test('gestión masiva atómica e idempotente; no aplica a borradores', async t => {
  const { db, op, boss, draft, ids } = await world(t);
  const a = await submitAudit(db, op, (await draft(op)).id, 1, key()), b = await submitAudit(db, op, (await draft(op)).id, 1, key());
  const bad = [{ auditId: a.id, productId: ids.p1, seq: 0 }, { auditId: b.id, productId: ids.p1, seq: 5 }];
  assert.equal(await code(changeManagement(db, boss, { state: 'EN_ESPERA', items: bad }, key())), 'CONFLICT');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM reposicion_management_events')).rows[0].n, 0); // todo o nada
  const items = [{ auditId: a.id, productId: ids.p1, seq: 0 }, { auditId: a.id, productId: ids.p2, seq: 0 }, { auditId: b.id, productId: ids.p1, seq: 0 }];
  const k = key();
  assert.deepEqual(await changeManagement(db, boss, { state: 'EN_ESPERA', note: 'Sin stock en proveedor', items }, k), { changed: 3, replay: false });
  assert.deepEqual(await changeManagement(db, boss, { state: 'EN_ESPERA', note: 'Sin stock en proveedor', items }, k), { changed: 3, replay: true });
  assert.equal(await code(changeManagement(db, boss, { state: 'ATENDIDO', items }, k)), 'IDEMPOTENCY_CONFLICT');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM reposicion_management_events')).rows[0].n, 3);
  const dr = await draft(op);
  assert.equal(await code(changeManagement(db, boss, { state: 'ATENDIDO', items: [{ auditId: dr.id, productId: ids.p1, seq: 0 }] }, key())), 'NOT_FOUND');
  assert.equal(await code(db.query("INSERT INTO reposicion_management_events(id,audit_id,product_id,seq,from_state,to_state,actor_id,idem_key) VALUES (gen_random_uuid(),$1,$2,1,'PENDIENTE','ATENDIDO',$3,'x')", [dr.id, ids.p1, boss.id])), '23514');
  assert.equal(await code(changeManagement(db, boss, { state: 'ATENDIDO', items: Array.from({ length: 101 }, (_, i) => ({ auditId: a.id, productId: ids.p1, seq: i })) }, key())), 'INVALID_ITEMS');
});

test('lista con filtros por fecha, departamento, cadena, sala y búsqueda; incluye gestión vigente', async t => {
  const { db, op, other, boss, draft, ids, base } = await world(t);
  const a = await submitAudit(db, op, (await draft(op)).id, 1, key());
  await submitAudit(db, other, (await draft(other, { visitDate: '2026-12-12' })).id, 1, key());
  await draft(op, { visitDate: '2026-12-13' });
  await changeManagement(db, boss, { state: 'ATENDIDO', items: [{ auditId: a.id, productId: ids.p1, seq: 0 }] }, key());
  assert.equal((await listAudits(db, op, null, {})).total, 2);
  const all = await listAudits(db, boss, null, { status: 'ENVIADA', order: 'desc' });
  assert.deepEqual(all.items.map(i => i.data.visitDate), ['2026-12-12', '2026-12-10']);
  assert.equal(all.items[1].management[ids.p1].state, 'ATENDIDO');
  assert.equal((await listAudits(db, boss, null, { status: 'ENVIADA', from: '2026-12-11', to: '2026-12-12' })).total, 1);
  assert.equal((await listAudits(db, boss, null, { department: ids.d2 })).total, 0);
  assert.equal((await listAudits(db, boss, null, { department: base.departmentId, chain: ids.hm, store: ids.prado, q: 'hipermáx' })).total, 3);
  assert.equal(await code(listAudits(db, boss, null, { chain: 'no-es-uuid' })), 'INVALID_FILTER');
});

test('fotos opcionales y saneadas; se bloquean al enviar', async t => {
  const { db, op, draft } = await world(t);
  const a = await draft(op);
  const r = await addAttachment(db, op, a.id, 1, png(), 'image/png'); assert.equal(r.attachment.mime, 'image/png');
  const sent = await submitAudit(db, op, a.id, r.version, key());
  assert.equal(await code(addAttachment(db, op, a.id, sent.version, png(), 'image/png')), 'CONFLICT');
});
