import { createHash, randomUUID } from 'node:crypto';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const price = /^(?:0|[1-9]\d{0,10})(?:\.\d{1,2})?$/;
import { annulmentOf, withAnnulmentAuthor } from './annulment.js';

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
const view = row => ({id:row.id, createdBy:row.created_by, creatorName:row.creator_name ?? null, status:row.status, version:row.version, data:row.data, createdAt:row.created_at, updatedAt:row.updated_at, submittedAt:row.submitted_at, submittedBy:row.submitted_by, snapshot:row.snapshot, ...annulmentOf(row)});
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
const day = value => { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const d = new Date(`${value}T00:00:00Z`); return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === value; };
function checkFilters({ from, to, status, q, order, scope } = {}) {
 if ((from && !day(from)) || (to && !day(to)) || (status && !['BORRADOR','ENVIADA','ANULADA'].includes(status)) || (order && !['asc','desc'].includes(order)) || (scope && !['mine','all'].includes(scope)) || (q && (q.length > 100 || q.includes('\0')))) fail(400,'INVALID_FILTER');
 return { from: from || null, to: to || null, status: status || null, q: q?.trim() || null, order: order || null, mine: scope === 'mine' };
}
// Sin tildes ni mayúsculas, sin depender de la extensión unaccent.
const plain = sql => `translate(lower(${sql}),'áéíóúüñ','aeiouun')`;
const PLACE_JOIN = 'LEFT JOIN establishments e ON e.id::text = a.data->>\'establishmentId\' LEFT JOIN geo_municipalities m ON m.id = e.municipality_id';
const PLACE_NAME = "COALESCE(a.snapshot->'establishment'->>'name', e.name)";
const PLACE_MUNICIPALITY = "COALESCE(a.snapshot->'establishment'->>'municipality', m.name)";
const PLACE_KIND = "COALESCE(a.snapshot->'establishment'->>'kind', e.kind)";
// Orden por fecha de visita y, a igualdad, por envío (o creación) e identificador.
const visitKey = t => `COALESCE(${t}.data->>'visitDate',''), COALESCE(${t}.submitted_at,${t}.created_at), ${t}.id`;

export async function listAudits(db,actor,cursor=null,filters={}) {
 const f=checkFilters(filters);
 if(cursor!==null&&!validId(cursor))fail(400,'INVALID_CURSOR');
 if(cursor){const anchor=await db.query('SELECT id FROM market_audits WHERE id=$1 AND ($2::boolean OR created_by=$3)',[cursor,elevated(actor),actor.id]);if(!anchor.rows.length)fail(400,'INVALID_CURSOR');}
 const values=[elevated(actor),actor.id];const param=v=>{values.push(v);return `$${values.length}`};
 const where=['($1::boolean OR a.created_by=$2)'];
 if(f.mine)where.push('a.created_by=$2');
 // Los anulados solo aparecen si se piden expresamente.
 where.push(f.status?`a.status=${param(f.status)}`:"a.status<>'ANULADA'");
 // Un borrador sin fecha de visita no entra en ningún rango de fechas.
 if(f.from)where.push(`NULLIF(a.data->>'visitDate','') >= ${param(f.from)}`);
 if(f.to)where.push(`NULLIF(a.data->>'visitDate','') <= ${param(f.to)}`);
 if(f.q)where.push(`${plain(`concat_ws(' ',${PLACE_NAME},${PLACE_MUNICIPALITY})`)} LIKE ${plain(`${param(`%${f.q.replace(/[\\%_]/g,'\\$&')}%`)}::text`)}`);
 const from=`FROM market_audits a ${PLACE_JOIN} WHERE ${where.join(' AND ')}`;
 const total=(await db.query(`SELECT count(*)::int AS n ${from}`,values)).rows[0]?.n ?? 0;
 const key=f.order?visitKey('a'):'a.created_at, a.id', anchorKey=f.order?visitKey('c'):'c.created_at, c.id';
 const direction=f.order==='asc'?'ASC':'DESC';
 const page=cursor?` AND (${key}) ${direction==='ASC'?'>':'<'} (SELECT ${anchorKey} FROM market_audits c WHERE c.id=${param(cursor)})`:'';
 const result=await db.query(`SELECT a.*, (SELECT name FROM users WHERE users.id=a.created_by) AS creator_name, (SELECT login FROM users WHERE users.id=a.created_by) AS creator_login, (SELECT name FROM users WHERE users.id=a.annulled_by) AS annulled_by_name,
  ${PLACE_NAME} AS place_name, ${PLACE_MUNICIPALITY} AS place_municipality, ${PLACE_KIND} AS place_kind
  ${from}${page} ORDER BY ${(f.order?["COALESCE(a.data->>'visitDate','')",'COALESCE(a.submitted_at,a.created_at)','a.id']:['a.created_at','a.id']).map(k=>`${k} ${direction}`).join(', ')} LIMIT 101`,values);
 const more=result.rows.length>100;const rows=result.rows.slice(0,100);
 await addSnapshotIds(db,rows);
 const items=rows.map(r=>({...view(r),creatorLogin:r.creator_login,place:r.place_name?{name:r.place_name,municipality:r.place_municipality,kind:r.place_kind}:null}));
 return {items,nextCursor:more?rows.at(-1).id:null,total};
}
// Las instantáneas anteriores solo guardaban nombres. Los identificadores que tenía cada
// entidad al momento del envío se recuperan de la bitácora de catálogos, sin comparar
// nombres y sin modificar la auditoría enviada.
async function addSnapshotIds(db,rows) {
 const legacy=rows.filter(r=>r.snapshot&&(r.snapshot.products?.some(p=>!p.manufacturerId)||!r.snapshot.establishment?.departmentId));
 if(!legacy.length)return;
 const history=new Map();
 async function load(type,ids) {
  const wanted=[...new Set(ids.filter(Boolean))];if(!wanted.length)return;
  const {rows:events}=await db.query('SELECT entity_id,after_data,created_at FROM catalog_change_events WHERE entity_type=$1 AND entity_id=ANY($2::uuid[]) ORDER BY created_at',[type,wanted]);
  for(const event of events){const k=`${type}:${event.entity_id}`;if(!history.has(k))history.set(k,[]);history.get(k).push(event);}
 }
 const at=(type,id,time)=>history.get(`${type}:${id}`)?.findLast(e=>e.created_at<=time)?.after_data;
 await load('products',legacy.flatMap(r=>r.snapshot.products?.map(p=>p.id)??[]));
 await load('establishments',legacy.map(r=>r.snapshot.establishment?.id));
 const values=column=>[...history.values()].flatMap(list=>list.map(e=>e.after_data[column]));
 await load('municipalities',values('municipality_id'));
 await load('provinces',values('province_id'));
 for(const row of legacy){
  const time=row.submitted_at, establishment={...row.snapshot.establishment};
  const municipalityId=at('establishments',establishment.id,time)?.municipality_id;
  const provinceId=municipalityId&&at('municipalities',municipalityId,time)?.province_id;
  const departmentId=provinceId&&at('provinces',provinceId,time)?.department_id;
  if(departmentId)Object.assign(establishment,{municipalityId,provinceId,departmentId});
  const products=(row.snapshot.products??[]).map(p=>{const old=at('products',p.id,time);return old?{...p,manufacturerId:old.manufacturer_id,lineId:old.line_id}:p});
  row.snapshot={...row.snapshot,establishment,products};
 }
}
export async function getAudit(db,actor,id) { const row=await load(db,id); if (!canRead(actor,row)) fail(404,'NOT_FOUND'); return view(await withAnnulmentAuthor(db,row)); }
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
   const places=await tx.query(`SELECT e.id,e.name,e.kind,m.name AS municipality,p.name AS province,d.name AS department,
    m.id AS "municipalityId",p.id AS "provinceId",d.id AS "departmentId"
    FROM establishments e JOIN geo_municipalities m ON m.id=e.municipality_id JOIN geo_provinces p ON p.id=m.province_id JOIN geo_departments d ON d.id=p.department_id
    WHERE e.id=$1 AND m.id=$2 AND p.id=$3 AND d.id=$4 AND e.active AND m.active AND p.active AND d.active`,[data.establishmentId,data.municipalityId,data.provinceId,data.departmentId]);
   if(!places.rows.length)fail(422,'INVALID_ESTABLISHMENT');
   const products=[];
   for(const item of data.items){const r=await tx.query(`SELECT pr.id,pr.name,pr.code,m.name AS manufacturer,l.name AS line,m.id AS "manufacturerId",l.id AS "lineId" FROM products pr JOIN manufacturers m ON m.id=pr.manufacturer_id JOIN product_lines l ON l.id=pr.line_id WHERE pr.id=$1 AND pr.active AND m.active AND l.active`,[item.productId]);if(!r.rows.length)fail(422,'INVALID_PRODUCT');products.push(r.rows[0]);}
   const {rows}=await tx.query("UPDATE market_audits SET status='ENVIADA',submitted_at=now(),submitted_by=$1,snapshot=$2,version=version+1,updated_at=now() WHERE id=$3 RETURNING *",[actor.id,JSON.stringify({establishment:places.rows[0],products}),id]);
   await tx.query('INSERT INTO market_submit_keys(actor_id,key,request_hash,audit_id) VALUES ($1,$2,$3,$4)',[actor.id,key,hash,id]);return view(rows[0]);
 });
}
