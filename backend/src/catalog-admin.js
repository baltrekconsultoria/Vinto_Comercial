import { createHash, randomUUID } from 'node:crypto';
import { MarketError } from './market-audits.js';
const fail=(status,code)=>{throw new MarketError(status,code)};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const cfg={
 departments:{table:'geo_departments',fields:{name:'name',active:'active'}},
 provinces:{table:'geo_provinces',fields:{name:'name',active:'active',departmentId:'department_id'},parents:{departmentId:'geo_departments'}},
 municipalities:{table:'geo_municipalities',fields:{name:'name',active:'active',provinceId:'province_id'},parents:{provinceId:'geo_provinces'}},
 establishments:{table:'establishments',fields:{name:'name',active:'active',municipalityId:'municipality_id',kind:'kind'},parents:{municipalityId:'geo_municipalities'},kind:['MERCADO','DISTRIBUIDOR']},
 manufacturers:{table:'manufacturers',fields:{name:'name',active:'active',kind:'kind'},kind:['PROPIO','COMPETIDOR','PENDIENTE']},
 lines:{table:'product_lines',fields:{name:'name',active:'active'}},
 chains:{table:'retail_chains',fields:{name:'name',active:'active'}},
 stores:{table:'retail_stores',fields:{name:'name',active:'active',chainId:'chain_id',municipalityId:'municipality_id'},parents:{chainId:'retail_chains',municipalityId:'geo_municipalities'}},
 formats:{table:'canal_formats',fields:{name:'name',active:'active'}},
 products:{table:'products',fields:{name:'name',active:'active',manufacturerId:'manufacturer_id',lineId:'line_id',code:'code'},parents:{manufacturerId:'manufacturers',lineId:'product_lines'}},
};
async function transaction(db,fn){if(typeof db.transaction==='function')return db.transaction(fn);const c=await db.connect();try{await c.query('BEGIN');const r=await fn(c);await c.query('COMMIT');return r}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
function validate(spec,data,create){
 if(!data||typeof data!=='object'||Array.isArray(data)||!Object.keys(data).length||Object.keys(data).some(k=>!Object.hasOwn(spec.fields,k)))fail(422,'INVALID_DATA');
 if(create&&(!data.name||Object.keys(spec.parents??{}).some(k=>!data[k])||(spec.kind&&!data.kind)))fail(422,'REQUIRED_FIELDS');
 if(data.name!==undefined&&(typeof data.name!=='string'||!data.name.trim()||data.name.length>200||data.name.includes('\0')))fail(422,'INVALID_NAME');
 if(data.code!==undefined&&data.code!==null&&(typeof data.code!=='string'||data.code.length>100||data.code.includes('\0')))fail(422,'INVALID_CODE');
 if(data.active!==undefined&&typeof data.active!=='boolean')fail(422,'INVALID_ACTIVE');
 if(data.kind!==undefined&&!spec.kind?.includes(data.kind))fail(422,'INVALID_KIND');
 for(const k of Object.keys(spec.parents??{}))if(data[k]!==undefined&&(typeof data[k]!=='string'||!uuid.test(data[k])))fail(422,'INVALID_PARENT');
}
export async function saveCatalog(db,actor,type,id,data){
 const spec=Object.hasOwn(cfg,type)&&cfg[type];if(!spec)fail(404,'NOT_FOUND');const create=!id;if(id&&!uuid.test(id))fail(404,'NOT_FOUND');validate(spec,data,create);
 return transaction(db,c=>saveCatalogInTransaction(c,actor,type,id,data));
}
async function saveCatalogInTransaction(c,actor,type,id,data){
 const spec=Object.hasOwn(cfg,type)&&cfg[type];if(!spec)fail(404,'NOT_FOUND');const create=!id;if(id&&!uuid.test(id))fail(404,'NOT_FOUND');validate(spec,data,create);
  let before=null;if(!create){const r=await c.query(`SELECT * FROM ${spec.table} WHERE id=$1 FOR UPDATE`,[id]);if(!r.rows.length)fail(404,'NOT_FOUND');before=r.rows[0]}
  for(const [k,table] of Object.entries(spec.parents??{}))if(data[k]!==undefined){const r=await c.query(`SELECT id FROM ${table} WHERE id=$1 AND active=true`,[data[k]]);if(!r.rows.length)fail(422,'INVALID_PARENT');}
  const keys=Object.keys(data),cols=keys.map(k=>spec.fields[k]),values=keys.map(k=>k==='name'?data[k].trim():data[k]);let result;
  if(create){id=randomUUID();result=await c.query(`INSERT INTO ${spec.table} (id,${cols.join(',')}) VALUES ($1,${cols.map((_,i)=>`$${i+2}`).join(',')}) RETURNING *`,[id,...values]);}
  else {result=await c.query(`UPDATE ${spec.table} SET ${cols.map((col,i)=>`${col}=$${i+2}`).join(',')} WHERE id=$1 RETURNING *`,[id,...values]);}
  const after=result.rows[0];await c.query('INSERT INTO catalog_change_events(id,actor_id,entity_type,entity_id,operation,before_data,after_data) VALUES ($1,$2,$3,$4,$5,$6,$7)',[randomUUID(),actor.id,type,id,create?'CREATE':'UPDATE',before&&JSON.stringify(before),JSON.stringify(after)]);
  return after;
}
function reject(rejected){if(rejected.length){const error=new MarketError(422,`ROW_${rejected[0].row}_${rejected[0].code}`);error.rows=rejected;throw error}}
export async function importCatalog(db,actor,type,rows,key) {
 if (!Array.isArray(rows) || rows.length<1 || rows.length>100) fail(422,'INVALID_BATCH');
 if(typeof key!=='string'||!/^[A-Za-z0-9_-]{16,100}$/.test(key))fail(400,'INVALID_IDEMPOTENCY_KEY');
 if(!Object.hasOwn(cfg,type))fail(404,'NOT_FOUND');
 // Primero se revisan todas las filas, para informar cada error y no solo el primero.
 const rejected=[];
 rows.forEach((row,i)=>{try{validate(cfg[type],row,true);if(Object.values(row).some(value=>typeof value==='string' && /^[=+@-]/.test(value.trim())))fail(422,'INVALID_CELL')}catch(e){if(!(e instanceof MarketError))throw e;rejected.push({row:i+1,code:e.code})}});
 const hash=createHash('sha256').update(JSON.stringify({type,rows})).digest('hex');
 return transaction(db,async c=>{
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`${actor.id}:catalog:${key}`]);
  const prior=await c.query('SELECT request_hash,result FROM catalog_import_keys WHERE actor_id=$1 AND key=$2',[actor.id,key]);
  if(prior.rows.length){if(prior.rows[0].request_hash!==hash)fail(409,'IDEMPOTENCY_CONFLICT');return prior.rows[0].result;}
  const failed=new Set(rejected.map(r=>r.row)),found=[...rejected];
  for(const [k,table] of Object.entries(cfg[type].parents??{})){const usable=rows.map((row,i)=>({row,i})).filter(x=>!failed.has(x.i+1));const known=new Set((await c.query(`SELECT id::text AS id FROM ${table} WHERE active=true AND id=ANY($1::uuid[])`,[usable.map(x=>x.row[k])])).rows.map(r=>r.id));for(const x of usable)if(!known.has(x.row[k].toLowerCase()))found.push({row:x.i+1,code:'INVALID_PARENT'})}
  reject([...new Map(found.map(r=>[r.row,r])).values()].sort((a,b)=>a.row-b.row));
  const ids=[];for(let i=0;i<rows.length;i++){try{const item=await saveCatalogInTransaction(c,actor,type,null,rows[i]);ids.push(item.id)}catch(e){if(e instanceof MarketError)throw new MarketError(e.status,`ROW_${i+1}_${e.code}`);throw e}}
  const result={created:ids.length,ids};await c.query('INSERT INTO catalog_import_keys(actor_id,key,request_hash,result) VALUES($1,$2,$3,$4)',[actor.id,key,hash,JSON.stringify(result)]);return result;
 });
}
export async function listCatalogAdmin(db,type,cursor=null){
 const spec=Object.hasOwn(cfg,type)&&cfg[type];if(!spec)fail(404,'NOT_FOUND');
 if(cursor!==null&&!uuid.test(cursor))fail(400,'INVALID_CURSOR');
 if(cursor){const anchor=await db.query(`SELECT id FROM ${spec.table} WHERE id=$1`,[cursor]);if(!anchor.rows.length)fail(400,'INVALID_CURSOR');}
 const {rows}=await db.query(`SELECT * FROM ${spec.table} WHERE ($1::uuid IS NULL OR (name,id) > (SELECT name,id FROM ${spec.table} WHERE id=$1)) ORDER BY name,id LIMIT 201`,[cursor]);
 const more=rows.length>200;const page=rows.slice(0,200);
 return {items:page.map(row=>Object.fromEntries([['id',row.id],...Object.entries(spec.fields).map(([key,col])=>[key,row[col]])])),nextCursor:more?page.at(-1).id:null};
}
