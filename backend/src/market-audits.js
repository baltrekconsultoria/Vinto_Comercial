import { createHash, randomUUID } from 'node:crypto';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const price = /^(?:0|[1-9]\d{0,10})(?:\.\d{1,2})?$/;
export class MarketError extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const fail = (status, code) => { throw new MarketError(status, code); };
const validId = value => typeof value === 'string' && uuid.test(value);
const allowedKeys = (obj, keys) => Object.keys(obj).every(k => keys.includes(k));
const object = o => !!o && typeof o === 'object' && !Array.isArray(o);

// Campos vacíos son válidos en borrador; valores presentes siempre tienen formato válido.
export function validateData(data, submitted = false) {
 if (!object(data) || !allowedKeys(data,['visitDate','departmentId','provinceId','municipalityId','establishmentId','notes','items'])) fail(422,'INVALID_DATA');
 for (const k of ['departmentId','provinceId','municipalityId','establishmentId']) if (data[k] != null && data[k] !== '' && !validId(data[k])) fail(422,'INVALID_ID');
 if (data.visitDate != null && data.visitDate !== '') {
   if (typeof data.visitDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.visitDate)) fail(422,'INVALID_DATE');
   const d=new Date(`${data.visitDate}T00:00:00Z`); if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10)!==data.visitDate) fail(422,'INVALID_DATE');
 }
 if (data.notes != null && (typeof data.notes !== 'string' || data.notes.length > 4000 || data.notes.includes('\0'))) fail(422,'INVALID_NOTES');
 if (data.items != null && (!Array.isArray(data.items) || data.items.length > 100)) fail(422,'INVALID_ITEMS');
 for (const item of data.items ?? []) {
   if (!object(item) || !allowedKeys(item,['productId','wholesale','retail','consumer'])) fail(422,'INVALID_ITEM');
   if (item.productId != null && item.productId !== '' && !validId(item.productId)) fail(422,'INVALID_PRODUCT');
   for (const k of ['wholesale','retail','consumer']) if (item[k] != null && item[k] !== '' && (typeof item[k] !== 'string' || !price.test(item[k]) || Number(item[k]) <= 0)) fail(422,'INVALID_PRICE');
 }
 if (submitted && (!data.visitDate || !data.departmentId || !data.provinceId || !data.municipalityId || !data.establishmentId || !data.items?.length || data.items.some(i=>!i.productId))) fail(422,'REQUIRED_FIELDS');
 return data;
}
async function transaction(db, fn) {
 if (typeof db.transaction === 'function') return db.transaction(fn);
 const client=await db.connect(); try { await client.query('BEGIN'); const result=await fn(client); await client.query('COMMIT'); return result; } catch(e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
}
const view = row => ({id:row.id, createdBy:row.created_by, creatorName:row.creator_name ?? null, status:row.status, version:row.version, data:row.data, createdAt:row.created_at, updatedAt:row.updated_at, submittedAt:row.submitted_at, submittedBy:row.submitted_by, snapshot:row.snapshot});
const elevated = actor => ['SUPERVISOR','ADMIN'].includes(actor.role);
async function load(db,id,lock=false) {
 if (!validId(id)) fail(404,'NOT_FOUND');
 const {rows}=await db.query(`SELECT * FROM market_audits WHERE id=$1${lock?' FOR UPDATE':''}`,[id]);
 if (!rows.length) fail(404,'NOT_FOUND'); return rows[0];
}
function canRead(actor,row) { return row.created_by === actor.id || elevated(actor); }
function canChange(actor,row,version) {
 if (row.created_by !== actor.id) fail(404,'NOT_FOUND');
 if (row.status !== 'BORRADOR' || row.version !== version) fail(409,'CONFLICT');
}
export async function createAudit(db,actor,data) {
 validateData(data); const id=randomUUID();
 const {rows}=await db.query('INSERT INTO market_audits(id,created_by,data) VALUES ($1,$2,$3) RETURNING *',[id,actor.id,JSON.stringify(data)]); return view(rows[0]);
}
export async function listAudits(db,actor,cursor=null) {
 if(cursor!==null&&!validId(cursor))fail(400,'INVALID_CURSOR');
 if(cursor){const anchor=await db.query('SELECT id FROM market_audits WHERE id=$1 AND ($2::boolean OR created_by=$3)',[cursor,elevated(actor),actor.id]);if(!anchor.rows.length)fail(400,'INVALID_CURSOR');}
 const result=await db.query(`SELECT market_audits.*, (SELECT name FROM users WHERE users.id=market_audits.created_by) AS creator_name FROM market_audits WHERE ($1::boolean OR created_by=$2)
 AND ($3::uuid IS NULL OR (created_at,id) < (SELECT created_at,id FROM market_audits WHERE id=$3 AND ($1::boolean OR created_by=$2)))
 ORDER BY created_at DESC,id DESC LIMIT 101`,[elevated(actor),actor.id,cursor]);
 const more=result.rows.length>100;const rows=result.rows.slice(0,100);
 return {items:rows.map(view),nextCursor:more?rows.at(-1).id:null};
}
export async function getAudit(db,actor,id) { const row=await load(db,id); if (!canRead(actor,row)) fail(404,'NOT_FOUND'); return view(row); }
export async function updateAudit(db,actor,id,version,data) {
 validateData(data);
 return transaction(db,async tx=>{const row=await load(tx,id,true);canChange(actor,row,version);
 const {rows}=await tx.query('UPDATE market_audits SET data=$1,version=version+1,updated_at=now() WHERE id=$2 RETURNING *',[JSON.stringify(data),id]);return view(rows[0]);});
}
export async function submitAudit(db,actor,id,version,key) {
 if (typeof key!=='string' || !/^[A-Za-z0-9_-]{16,100}$/.test(key)) fail(400,'INVALID_IDEMPOTENCY_KEY');
 if (!validId(id)) fail(404,'NOT_FOUND');
 const hash=createHash('sha256').update(`${id}:${version}`).digest('hex');
 return transaction(db,async tx=>{
   // Serialize same actor/key across different records too; transaction scoped for concurrent requests.
   await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',[`${actor.id}:${key}`]);
   const previous=await tx.query('SELECT request_hash,audit_id FROM market_submit_keys WHERE actor_id=$1 AND key=$2',[actor.id,key]);
   if(previous.rows.length){if(previous.rows[0].request_hash!==hash)fail(409,'IDEMPOTENCY_CONFLICT'); return view(await load(tx,previous.rows[0].audit_id));}
   const row=await load(tx,id,true);canChange(actor,row,version);const data=validateData(row.data,true);
   const places=await tx.query(`SELECT e.id,e.name,e.kind,m.name AS municipality,p.name AS province,d.name AS department
    FROM establishments e JOIN geo_municipalities m ON m.id=e.municipality_id JOIN geo_provinces p ON p.id=m.province_id JOIN geo_departments d ON d.id=p.department_id
    WHERE e.id=$1 AND m.id=$2 AND p.id=$3 AND d.id=$4 AND e.active AND m.active AND p.active AND d.active`,[data.establishmentId,data.municipalityId,data.provinceId,data.departmentId]);
   if(!places.rows.length)fail(422,'INVALID_ESTABLISHMENT');
   const products=[];
   for(const item of data.items){const r=await tx.query(`SELECT pr.id,pr.name,pr.code,m.name AS manufacturer,l.name AS line FROM products pr JOIN manufacturers m ON m.id=pr.manufacturer_id JOIN product_lines l ON l.id=pr.line_id WHERE pr.id=$1 AND pr.active AND m.active AND l.active`,[item.productId]);if(!r.rows.length)fail(422,'INVALID_PRODUCT');products.push(r.rows[0]);}
   const {rows}=await tx.query("UPDATE market_audits SET status='ENVIADA',submitted_at=now(),submitted_by=$1,snapshot=$2,version=version+1,updated_at=now() WHERE id=$3 RETURNING *",[actor.id,JSON.stringify({establishment:places.rows[0],products}),id]);
   await tx.query('INSERT INTO market_submit_keys(actor_id,key,request_hash,audit_id) VALUES ($1,$2,$3,$4)',[actor.id,key,hash,id]);return view(rows[0]);
 });
}
