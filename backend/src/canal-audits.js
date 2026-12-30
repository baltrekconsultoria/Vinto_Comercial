import { createHash, randomUUID } from 'node:crypto';
import { MarketError } from './market-audits.js';
import { annulmentOf, withAnnulmentAuthor } from './annulment.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const price = /^(?:0|[1-9]\d{0,10})(?:\.\d{1,2})?$/;
const fronts = /^(?:0|[1-9]\d{0,5})$/;
const fail = (status, code) => { throw new MarketError(status, code); };
const validId = value => typeof value === 'string' && uuid.test(value);
const allowedKeys = (obj, keys) => Object.keys(obj).every(k => keys.includes(k));
const object = o => !!o && typeof o === 'object' && !Array.isArray(o);

// Borrador: campos vacíos permitidos, pero lo presente debe tener formato válido.
// Envío: fecha, ubicación, cadena, sala y al menos un producto con formato y frentes (0 permitido); precio opcional > 0.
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
   if (!object(item) || !allowedKeys(item,['productId','formatId','fronts','price'])) fail(422,'INVALID_ITEM');
   if (item.formatId != null && item.formatId !== '' && !validId(item.formatId)) fail(422,'INVALID_FORMAT');
   if (item.productId != null && item.productId !== '' && !validId(item.productId)) fail(422,'INVALID_PRODUCT');
   if (item.productId) { if (seen.has(item.productId)) fail(422,'DUPLICATE_PRODUCT'); seen.add(item.productId); }
   if (item.fronts != null && item.fronts !== '' && (typeof item.fronts !== 'string' || !fronts.test(item.fronts))) fail(422,'INVALID_FRONTS');
   if (item.price != null && item.price !== '' && (typeof item.price !== 'string' || !price.test(item.price) || Number(item.price) <= 0)) fail(422,'INVALID_PRICE');
 }
 if (submitted && (!data.visitDate || !data.departmentId || !data.provinceId || !data.municipalityId || !data.chainId || !data.storeId || !data.items?.length || data.items.some(i => !i.productId || !i.formatId || i.fronts == null || i.fronts === ''))) fail(422,'REQUIRED_FIELDS');
 return data;
}
async function transaction(db, fn) {
 if (typeof db.transaction === 'function') return db.transaction(fn);
 const client = await db.connect(); try { await client.query('BEGIN'); const result = await fn(client); await client.query('COMMIT'); return result; } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
}
const formatIds = data => (data?.items ?? []).map(i => i.formatId).filter(Boolean).map(id => id.toLowerCase());
// En un borrador solo se puede elegir un formato activo; uno ya guardado se conserva aunque después se desactive.
async function checkDraftFormats(db, data, saved) {
 const kept = new Set(formatIds(saved));
 const added = [...new Set(formatIds(data))].filter(id => !kept.has(id));
 if (!added.length) return;
 const { rows } = await db.query('SELECT count(*)::int AS n FROM canal_formats WHERE active AND id=ANY($1::uuid[])', [added]);
 if (rows[0].n !== added.length) fail(422,'INVALID_FORMAT');
}
const view = row => ({ id: row.id, createdBy: row.created_by, creatorName: row.creator_name ?? null, status: row.status, version: row.version, data: row.data, createdAt: row.created_at, updatedAt: row.updated_at, submittedAt: row.submitted_at, submittedBy: row.submitted_by, snapshot: row.snapshot, ...annulmentOf(row) });
const elevated = actor => ['SUPERVISOR','ADMIN'].includes(actor.role);
async function load(db, id, lock = false) {
 if (!validId(id)) fail(404,'NOT_FOUND');
 const { rows } = await db.query(`SELECT * FROM canal_audits WHERE id=$1${lock ? ' FOR UPDATE' : ''}`, [id]);
 if (!rows.length) fail(404,'NOT_FOUND'); return rows[0];
}
function canChange(actor, row, version) {
 if (row.created_by !== actor.id) fail(404,'NOT_FOUND');
 if (row.status !== 'BORRADOR' || row.version !== version) fail(409,'CONFLICT');
}
export async function createAudit(db, actor, data) {
 validateData(data); await checkDraftFormats(db, data); const id = randomUUID();
 const { rows } = await db.query('INSERT INTO canal_audits(id,created_by,data) VALUES ($1,$2,$3) RETURNING *', [id, actor.id, JSON.stringify(data)]); return view(rows[0]);
}
const day = value => { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const d = new Date(`${value}T00:00:00Z`); return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === value; };
function checkFilters({ from, to, status, q, order, scope } = {}) {
 if ((from && !day(from)) || (to && !day(to)) || (status && !['BORRADOR','ENVIADA','ANULADA'].includes(status)) || (order && !['asc','desc'].includes(order)) || (scope && !['mine','all'].includes(scope)) || (q && (q.length > 100 || q.includes('\0')))) fail(400,'INVALID_FILTER');
 return { from: from || null, to: to || null, status: status || null, q: q?.trim() || null, order: order || null, mine: scope === 'mine' };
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
 if (cursor) { const anchor = await db.query('SELECT id FROM canal_audits WHERE id=$1 AND ($2::boolean OR created_by=$3)', [cursor, elevated(actor), actor.id]); if (!anchor.rows.length) fail(400,'INVALID_CURSOR'); }
 const values = [elevated(actor), actor.id]; const param = v => { values.push(v); return `$${values.length}`; };
 const where = ['($1::boolean OR a.created_by=$2)'];
 if (f.mine) where.push('a.created_by=$2');
 // Los anulados solo aparecen si se piden expresamente.
 where.push(f.status ? `a.status=${param(f.status)}` : "a.status<>'ANULADA'");
 if (f.from) where.push(`NULLIF(a.data->>'visitDate','') >= ${param(f.from)}`);
 if (f.to) where.push(`NULLIF(a.data->>'visitDate','') <= ${param(f.to)}`);
 if (f.q) where.push(`${plain(`concat_ws(' ',${CHAIN_NAME},${STORE_NAME},${MUNICIPALITY})`)} LIKE ${plain(`${param(`%${f.q.replace(/[\\%_]/g,'\\$&')}%`)}::text`)}`);
 const from = `FROM canal_audits a ${PLACE_JOIN} WHERE ${where.join(' AND ')}`;
 const total = (await db.query(`SELECT count(*)::int AS n ${from}`, values)).rows[0]?.n ?? 0;
 const key = f.order ? visitKey('a') : 'a.created_at, a.id', anchorKey = f.order ? visitKey('c') : 'c.created_at, c.id';
 const direction = f.order === 'asc' ? 'ASC' : 'DESC';
 const page = cursor ? ` AND (${key}) ${direction === 'ASC' ? '>' : '<'} (SELECT ${anchorKey} FROM canal_audits c WHERE c.id=${param(cursor)})` : '';
 const result = await db.query(`SELECT a.*, (SELECT name FROM users WHERE users.id=a.created_by) AS creator_name, (SELECT login FROM users WHERE users.id=a.created_by) AS creator_login, (SELECT name FROM users WHERE users.id=a.annulled_by) AS annulled_by_name,
  ${STORE_NAME} AS store_name, ${CHAIN_NAME} AS chain_name, ${MUNICIPALITY} AS municipality_name
  ${from}${page} ORDER BY ${(f.order ? ["COALESCE(a.data->>'visitDate','')",'COALESCE(a.submitted_at,a.created_at)','a.id'] : ['a.created_at','a.id']).map(k => `${k} ${direction}`).join(', ')} LIMIT 101`, values);
 const more = result.rows.length > 100; const rows = result.rows.slice(0, 100);
 const items = rows.map(r => ({ ...view(r), creatorLogin: r.creator_login, place: r.store_name ? { store: r.store_name, chain: r.chain_name, municipality: r.municipality_name } : null }));
 return { items, nextCursor: more ? rows.at(-1).id : null, total };
}
export async function getAudit(db, actor, id) { const row = await load(db, id); if (row.created_by !== actor.id && !elevated(actor)) fail(404,'NOT_FOUND'); return view(await withAnnulmentAuthor(db, row)); }
export async function updateAudit(db, actor, id, version, data) {
 validateData(data);
 return transaction(db, async tx => { const row = await load(tx, id, true); canChange(actor, row, version);
 await checkDraftFormats(tx, data, row.data);
 const { rows } = await tx.query('UPDATE canal_audits SET data=$1,version=version+1,updated_at=now() WHERE id=$2 RETURNING *', [JSON.stringify(data), id]); return view(rows[0]); });
}
export async function submitAudit(db, actor, id, version, key) {
 if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{16,100}$/.test(key)) fail(400,'INVALID_IDEMPOTENCY_KEY');
 if (!validId(id)) fail(404,'NOT_FOUND');
 const hash = createHash('sha256').update(`${id}:${version}`).digest('hex');
 return transaction(db, async tx => {
   await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`canal:${actor.id}:${key}`]);
   const previous = await tx.query('SELECT request_hash,audit_id FROM canal_submit_keys WHERE actor_id=$1 AND key=$2', [actor.id, key]);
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
     const r = await tx.query(`SELECT pr.id,pr.name,pr.code,m.name AS manufacturer,m.kind AS "manufacturerKind",l.name AS line,m.id AS "manufacturerId",l.id AS "lineId" FROM products pr JOIN manufacturers m ON m.id=pr.manufacturer_id JOIN product_lines l ON l.id=pr.line_id WHERE pr.id=$1 AND pr.active AND m.active AND l.active`, [item.productId]);
     if (!r.rows.length) fail(422,'INVALID_PRODUCT');
     const f = await tx.query('SELECT id,name FROM canal_formats WHERE id=$1 AND active', [item.formatId]);
     if (!f.rows.length) fail(422,'INVALID_FORMAT');
     // Los productos no se repiten en una auditoría, así que el formato viaja junto a su producto en la instantánea.
     products.push({ ...r.rows[0], formatId: f.rows[0].id, format: f.rows[0].name });
   }
   const { rows } = await tx.query("UPDATE canal_audits SET status='ENVIADA',submitted_at=now(),submitted_by=$1,snapshot=$2,version=version+1,updated_at=now() WHERE id=$3 RETURNING *", [actor.id, JSON.stringify({ store: places.rows[0], products }), id]);
   await tx.query('INSERT INTO canal_submit_keys(actor_id,key,request_hash,audit_id) VALUES ($1,$2,$3,$4)', [actor.id, key, hash, id]); return view(rows[0]);
 });
}
