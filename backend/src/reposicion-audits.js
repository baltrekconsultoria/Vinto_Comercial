import { createHash, randomUUID } from 'node:crypto';
import { MarketError } from './market-audits.js';
import { computeInventory } from './reposicion-inventory.js';
import { annulmentOf, withAnnulmentAuthor } from './annulment.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const price = /^(?:0|[1-9]\d{0,10})(?:\.\d{1,2})?$/; // el precio cero se acepta, como en Lovable
const quantity = /^(?:0|[1-9]\d{0,5})(?:\.\d{1,2})?$/;
const fail = (status, code) => { throw new MarketError(status, code); };
const validId = value => typeof value === 'string' && uuid.test(value);
const allowedKeys = (obj, keys) => Object.keys(obj).every(k => keys.includes(k));
const object = o => !!o && typeof o === 'object' && !Array.isArray(o);

// Borrador: campos vacíos permitidos, pero lo presente debe tener formato válido.
// Envío: fecha, ubicación, cadena, sala y al menos un producto con packs y jabas (0 permitido); precio opcional >= 0.
export function validateData(data, submitted = false) {
 if (!object(data) || !allowedKeys(data,['visitDate','departmentId','provinceId','municipalityId','chainId','storeId','notes','items'])) fail(422,'INVALID_DATA');
 for (const k of ['departmentId','provinceId','municipalityId','chainId','storeId']) if (data[k] != null && data[k] !== '' && !validId(data[k])) fail(422,'INVALID_ID');
 if (data.visitDate != null && data.visitDate !== '') {
   if (typeof data.visitDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.visitDate)) fail(422,'INVALID_DATE');
   const d = new Date(`${data.visitDate}T00:00:00Z`); if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10) !== data.visitDate) fail(422,'INVALID_DATE');
 }
 if (data.notes != null && (typeof data.notes !== 'string' || data.notes.length > 4000 || data.notes.includes('\0'))) fail(422,'INVALID_NOTES');
 if (data.items != null && (!Array.isArray(data.items) || data.items.length > 100)) fail(422,'INVALID_ITEMS');
 const seen = new Set();
 for (const item of data.items ?? []) {
   if (!object(item) || !allowedKeys(item,['productId','packs','crates','price'])) fail(422,'INVALID_ITEM');
   if (item.productId != null && item.productId !== '' && !validId(item.productId)) fail(422,'INVALID_PRODUCT');
   if (item.productId) { if (seen.has(item.productId)) fail(422,'DUPLICATE_PRODUCT'); seen.add(item.productId); }
   for (const k of ['packs','crates']) if (item[k] != null && item[k] !== '' && (typeof item[k] !== 'string' || !quantity.test(item[k]))) fail(422,k === 'packs' ? 'INVALID_PACKS' : 'INVALID_CRATES');
   if (item.price != null && item.price !== '' && (typeof item.price !== 'string' || !price.test(item.price))) fail(422,'INVALID_PRICE');
 }
 if (submitted && (!data.visitDate || !data.departmentId || !data.provinceId || !data.municipalityId || !data.chainId || !data.storeId || !data.items?.length || data.items.some(i => !i.productId || i.packs == null || i.packs === '' || i.crates == null || i.crates === ''))) fail(422,'REQUIRED_FIELDS');
 return data;
}
async function transaction(db, fn) {
 if (typeof db.transaction === 'function') return db.transaction(fn);
 const client = await db.connect(); try { await client.query('BEGIN'); const result = await fn(client); await client.query('COMMIT'); return result; } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
}
const view = row => ({ id: row.id, createdBy: row.created_by, creatorName: row.creator_name ?? null, status: row.status, version: row.version, data: row.data, createdAt: row.created_at, updatedAt: row.updated_at, submittedAt: row.submitted_at, submittedBy: row.submitted_by, snapshot: row.snapshot, ...annulmentOf(row) });
const elevated = actor => ['SUPERVISOR','ADMIN'].includes(actor.role);
async function load(db, id, lock = false) {
 if (!validId(id)) fail(404,'NOT_FOUND');
 const { rows } = await db.query(`SELECT * FROM reposicion_audits WHERE id=$1${lock ? ' FOR UPDATE' : ''}`, [id]);
 if (!rows.length) fail(404,'NOT_FOUND'); return rows[0];
}
function canChange(actor, row, version) {
 if (row.created_by !== actor.id) fail(404,'NOT_FOUND');
 if (row.status !== 'BORRADOR' || row.version !== version) fail(409,'CONFLICT');
}
export async function createAudit(db, actor, data) {
 validateData(data); const id = randomUUID();
 const { rows } = await db.query('INSERT INTO reposicion_audits(id,created_by,data) VALUES ($1,$2,$3) RETURNING *', [id, actor.id, JSON.stringify(data)]); return view(rows[0]);
}
const day = value => { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const d = new Date(`${value}T00:00:00Z`); return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === value; };
function checkFilters({ from, to, status, q, order, scope, department, chain, store } = {}) {
 for (const v of [department, chain, store]) if (v && !validId(v)) fail(400,'INVALID_FILTER');
 if ((from && !day(from)) || (to && !day(to)) || (status && !['BORRADOR','ENVIADA','ANULADA'].includes(status)) || (order && !['asc','desc'].includes(order)) || (scope && !['mine','all'].includes(scope)) || (q && (q.length > 100 || q.includes('\0')))) fail(400,'INVALID_FILTER');
 return { from: from || null, to: to || null, status: status || null, q: q?.trim() || null, order: order || null, mine: scope === 'mine', department: department || null, chain: chain || null, store: store || null };
}
const plain = sql => `translate(lower(${sql}),'áéíóúüñ','aeiouun')`;
const PLACE_JOIN = "LEFT JOIN retail_stores s ON s.id::text = a.data->>'storeId' LEFT JOIN retail_chains c ON c.id = s.chain_id LEFT JOIN geo_municipalities m ON m.id = s.municipality_id";
const STORE_NAME = "COALESCE(a.snapshot->'store'->>'name', s.name)";
const CHAIN_NAME = "COALESCE(a.snapshot->'store'->>'chain', c.name)";
const MUNICIPALITY = "COALESCE(a.snapshot->'store'->>'municipality', m.name)";
const visitKey = t => `COALESCE(${t}.data->>'visitDate',''), COALESCE(${t}.submitted_at,${t}.created_at), ${t}.id`;

export async function listAudits(db, actor, cursor = null, filters = {}) {
 const f = checkFilters(filters);
 if (cursor !== null && !validId(cursor)) fail(400,'INVALID_CURSOR');
 if (cursor) { const anchor = await db.query('SELECT id FROM reposicion_audits WHERE id=$1 AND ($2::boolean OR created_by=$3)', [cursor, elevated(actor), actor.id]); if (!anchor.rows.length) fail(400,'INVALID_CURSOR'); }
 const values = [elevated(actor), actor.id]; const param = v => { values.push(v); return `$${values.length}`; };
 const where = ['($1::boolean OR a.created_by=$2)'];
 if (f.mine) where.push('a.created_by=$2');
 // Los anulados solo aparecen si se piden expresamente.
 where.push(f.status ? `a.status=${param(f.status)}` : "a.status<>'ANULADA'");
 if (f.from) where.push(`NULLIF(a.data->>'visitDate','') >= ${param(f.from)}`);
 if (f.to) where.push(`NULLIF(a.data->>'visitDate','') <= ${param(f.to)}`);
 if (f.department) where.push(`a.data->>'departmentId' = ${param(f.department)}`);
 if (f.chain) where.push(`a.data->>'chainId' = ${param(f.chain)}`);
 if (f.store) where.push(`a.data->>'storeId' = ${param(f.store)}`);
 if (f.q) where.push(`${plain(`concat_ws(' ',${CHAIN_NAME},${STORE_NAME},${MUNICIPALITY})`)} LIKE ${plain(`${param(`%${f.q.replace(/[\\%_]/g,'\\$&')}%`)}::text`)}`);
 const from = `FROM reposicion_audits a ${PLACE_JOIN} WHERE ${where.join(' AND ')}`;
 const total = (await db.query(`SELECT count(*)::int AS n ${from}`, values)).rows[0]?.n ?? 0;
 const key = f.order ? visitKey('a') : 'a.created_at, a.id', anchorKey = f.order ? visitKey('c') : 'c.created_at, c.id';
 const direction = f.order === 'asc' ? 'ASC' : 'DESC';
 const page = cursor ? ` AND (${key}) ${direction === 'ASC' ? '>' : '<'} (SELECT ${anchorKey} FROM reposicion_audits c WHERE c.id=${param(cursor)})` : '';
 const result = await db.query(`SELECT a.*, (SELECT name FROM users WHERE users.id=a.created_by) AS creator_name, (SELECT login FROM users WHERE users.id=a.created_by) AS creator_login, (SELECT name FROM users WHERE users.id=a.annulled_by) AS annulled_by_name,
  ${STORE_NAME} AS store_name, ${CHAIN_NAME} AS chain_name, ${MUNICIPALITY} AS municipality_name
  ${from}${page} ORDER BY ${(f.order ? ["COALESCE(a.data->>'visitDate','')",'COALESCE(a.submitted_at,a.created_at)','a.id'] : ['a.created_at','a.id']).map(k => `${k} ${direction}`).join(', ')} LIMIT 101`, values);
 const more = result.rows.length > 100; const rows = result.rows.slice(0, 100);
 const managed = await managementFor(db, rows.filter(r => r.status !== 'BORRADOR').map(r => r.id));
 const items = rows.map(r => ({ ...view(r), management: managed.get(r.id) ?? {}, creatorLogin: r.creator_login, place: r.store_name ? { store: r.store_name, chain: r.chain_name, municipality: r.municipality_name } : null }));
 return { items, nextCursor: more ? rows.at(-1).id : null, total };
}
export async function getAudit(db, actor, id) { const row = await load(db, id); if (row.created_by !== actor.id && !elevated(actor)) fail(404,'NOT_FOUND'); return { ...view(await withAnnulmentAuthor(db, row)), management: (await managementFor(db, [row.id])).get(row.id) ?? {} }; }
export async function updateAudit(db, actor, id, version, data) {
 validateData(data);
 return transaction(db, async tx => { const row = await load(tx, id, true); canChange(actor, row, version);
 const { rows } = await tx.query('UPDATE reposicion_audits SET data=$1,version=version+1,updated_at=now() WHERE id=$2 RETURNING *', [JSON.stringify(data), id]); return view(rows[0]); });
}
export async function submitAudit(db, actor, id, version, key) {
 if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{16,100}$/.test(key)) fail(400,'INVALID_IDEMPOTENCY_KEY');
 if (!validId(id)) fail(404,'NOT_FOUND');
 const hash = createHash('sha256').update(`${id}:${version}`).digest('hex');
 return transaction(db, async tx => {
   await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`reposicion:${actor.id}:${key}`]);
   const previous = await tx.query('SELECT request_hash,audit_id FROM reposicion_submit_keys WHERE actor_id=$1 AND key=$2', [actor.id, key]);
   if (previous.rows.length) { if (previous.rows[0].request_hash !== hash) fail(409,'IDEMPOTENCY_CONFLICT'); return view(await load(tx, previous.rows[0].audit_id)); }
   const row = await load(tx, id, true); canChange(actor, row, version); const data = validateData(row.data, true);
   // La sala debe pertenecer a la cadena y al municipio elegidos, y toda la ubicación debe estar activa.
   const places = await tx.query(`SELECT s.id,s.name,c.id AS "chainId",c.name AS chain,m.name AS municipality,p.name AS province,d.name AS department,
    m.id AS "municipalityId",p.id AS "provinceId",d.id AS "departmentId"
    FROM retail_stores s JOIN retail_chains c ON c.id=s.chain_id JOIN geo_municipalities m ON m.id=s.municipality_id JOIN geo_provinces p ON p.id=m.province_id JOIN geo_departments d ON d.id=p.department_id
    WHERE s.id=$1 AND c.id=$2 AND m.id=$3 AND p.id=$4 AND d.id=$5 AND s.active AND c.active AND m.active AND p.active AND d.active`, [data.storeId, data.chainId, data.municipalityId, data.provinceId, data.departmentId]);
   if (!places.rows.length) fail(422,'INVALID_STORE');
   const products = [];
   for (const item of data.items) {
     const r = await tx.query(`SELECT pr.id,pr.name,pr.code,m.name AS manufacturer,l.name AS line,rp.packs_per_crate::text AS "packsPerCrate",
       (SELECT min_crates::text FROM replenishment_params x WHERE x.product_id=pr.id AND x.department_id=$2 AND x.active) AS min,
       (SELECT max_crates::text FROM replenishment_params x WHERE x.product_id=pr.id AND x.department_id=$2 AND x.active) AS max
      FROM products pr JOIN manufacturers m ON m.id=pr.manufacturer_id JOIN product_lines l ON l.id=pr.line_id JOIN replenishment_products rp ON rp.product_id=pr.id
      WHERE pr.id=$1 AND pr.active AND m.active AND l.active AND rp.active`, [item.productId, data.departmentId]);
     if (!r.rows.length) fail(422,'INVALID_PRODUCT');
     const row = r.rows[0];
     // Parámetros congelados: un cambio posterior del catálogo no altera lo ya enviado.
     products.push({ ...row, packs: item.packs, crates: item.crates, ...computeInventory({ packs: item.packs, crates: item.crates, packsPerCrate: row.packsPerCrate, min: row.min, max: row.max }) });
   }
   const number = `REP-${String((await tx.query("SELECT nextval('reposicion_audit_number') AS n")).rows[0].n).padStart(4, '0')}`;
   const { rows } = await tx.query("UPDATE reposicion_audits SET status='ENVIADA',submitted_at=now(),submitted_by=$1,snapshot=$2,version=version+1,updated_at=now() WHERE id=$3 RETURNING *", [actor.id, JSON.stringify({ number, store: places.rows[0], products }), id]);
   await tx.query('INSERT INTO reposicion_submit_keys(actor_id,key,request_hash,audit_id) VALUES ($1,$2,$3,$4)', [actor.id, key, hash, id]); return view(rows[0]);
 });
}

// Estado vigente por línea (auditoría + producto): el del último evento; sin eventos, PENDIENTE con seq 0. La nota vigente es la última no vacía.
async function managementFor(db, ids) {
 const map = new Map(); if (!ids.length) return map;
 const { rows } = await db.query('SELECT e.audit_id,e.product_id,e.seq,e.to_state,e.note,e.created_at,e.actor_id,u.name AS actor_name FROM reposicion_management_events e JOIN users u ON u.id=e.actor_id WHERE e.audit_id=ANY($1::uuid[]) ORDER BY e.audit_id,e.product_id,e.seq', [ids]);
 for (const r of rows) {
   const lines = map.get(r.audit_id) ?? {}; const prev = lines[r.product_id];
   lines[r.product_id] = { state: r.to_state, seq: r.seq, note: r.note ?? prev?.note ?? null, changedAt: r.created_at, changedBy: r.actor_id, changedByName: r.actor_name }; map.set(r.audit_id, lines);
 }
 return map;
}
export async function getManagement(db, actor, id) {
 const row = await load(db, id); if (row.created_by !== actor.id && !elevated(actor)) fail(404,'NOT_FOUND');
 const { rows } = await db.query('SELECT e.id,e.product_id,e.seq,e.from_state,e.to_state,e.note,e.created_at,e.actor_id,u.name AS actor_name FROM reposicion_management_events e JOIN users u ON u.id=e.actor_id WHERE e.audit_id=$1 ORDER BY e.product_id,e.seq', [id]);
 return { items: rows.map(r => ({ id: r.id, productId: r.product_id, seq: r.seq, from: r.from_state, to: r.to_state, note: r.note, at: r.created_at, by: r.actor_id, byName: r.actor_name })) };
}
const STATES = ['PENDIENTE','EN_GESTION','EN_ESPERA','ATENDIDO','NO_PROCEDE','CLIENTE_NO_REQUIERE'];
/** Cambio de gestión, individual o masivo y atómico. Solo supervisor o administrador; no modifica la auditoría enviada ni su estado de inventario. */
export async function changeManagement(db, actor, data, key) {
 if (!elevated(actor)) fail(403,'FORBIDDEN');
 if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{16,100}$/.test(key)) fail(400,'INVALID_IDEMPOTENCY_KEY');
 if (!object(data) || !allowedKeys(data,['state','note','items']) || !STATES.includes(data.state)) fail(422,'INVALID_DATA');
 const note = data.note == null ? null : (typeof data.note === 'string' ? data.note.trim() || null : fail(422,'INVALID_NOTE'));
 if (note && (note.length > 1000 || note.includes('\0'))) fail(422,'INVALID_NOTE');
 if (!Array.isArray(data.items) || !data.items.length || data.items.length > 100) fail(422,'INVALID_ITEMS');
 const seen = new Set();
 for (const i of data.items) {
   if (!object(i) || !allowedKeys(i,['auditId','productId','seq']) || !validId(i.auditId) || !validId(i.productId) || !Number.isSafeInteger(i.seq) || i.seq < 0) fail(422,'INVALID_ITEM');
   if (seen.has(`${i.auditId}:${i.productId}`)) fail(422,'DUPLICATE_ITEM'); seen.add(`${i.auditId}:${i.productId}`);
 }
 return transaction(db, async tx => {
   await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`reposicion-gestion:${actor.id}:${key}`]);
   const prior = await tx.query("SELECT audit_id,product_id,seq,to_state,note FROM reposicion_management_events WHERE actor_id=$1 AND idem_key=$2 ORDER BY audit_id,product_id", [actor.id, key]);
   if (prior.rows.length) {
     const same = prior.rows.every(r => r.to_state === data.state && (r.note ?? null) === note && data.items.some(i => i.auditId === r.audit_id && i.productId === r.product_id));
     if (!same) fail(409,'IDEMPOTENCY_CONFLICT'); return { changed: prior.rows.length, replay: true };
   }
   let changed = 0;
   for (const i of [...data.items].sort((a, b) => `${a.auditId}${a.productId}`.localeCompare(`${b.auditId}${b.productId}`))) {
     const audit = await load(tx, i.auditId, true);
     if (audit.status === 'ANULADA') fail(409,'CONFLICT'); // anulado mientras se gestionaba
     if (audit.status !== 'ENVIADA' || !(audit.snapshot?.products ?? []).some(p => p.id === i.productId)) fail(404,'NOT_FOUND');
     const last = (await tx.query('SELECT seq,to_state FROM reposicion_management_events WHERE audit_id=$1 AND product_id=$2 ORDER BY seq DESC LIMIT 1', [i.auditId, i.productId])).rows[0];
     if ((last?.seq ?? 0) !== i.seq) fail(409,'CONFLICT');
     const from = last?.to_state ?? 'PENDIENTE';
     if (from === data.state && !note) continue; // sin cambio y sin nota: no se registra
     await tx.query('INSERT INTO reposicion_management_events(id,audit_id,product_id,seq,from_state,to_state,actor_id,note,idem_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [randomUUID(), i.auditId, i.productId, i.seq + 1, from, data.state, actor.id, note, key]); changed++;
   }
   return { changed, replay: false };
 });
}
