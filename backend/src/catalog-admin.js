import { randomUUID } from 'node:crypto';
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
 products:{table:'products',fields:{name:'name',active:'active',manufacturerId:'manufacturer_id',lineId:'line_id',code:'code'},parents:{manufacturerId:'manufacturers',lineId:'product_lines'}},
};
async function transaction(db,fn){if(typeof db.transaction==='function')return db.transaction(fn);const c=await db.connect();try{await c.query('BEGIN');const r=await fn(c);await c.query('COMMIT');return r}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
function validate(spec,data,create){
 if(!data||typeof data!=='object'||Array.isArray(data)||!Object.keys(data).length||Object.keys(data).some(k=>!Object.hasOwn(spec.fields,k)))fail(422,'INVALID_DATA');
 if(create&&(!data.name||Object.keys(spec.parents??{}).some(k=>!data[k])||(spec.kind&&!data.kind)))fail(422,'REQUIRED_FIELDS');
 if(data.name!==undefined&&(typeof data.name!=='string'||!data.name.trim()||data.name.length>200))fail(422,'INVALID_NAME');
 if(data.code!==undefined&&data.code!==null&&(typeof data.code!=='string'||data.code.length>100))fail(422,'INVALID_CODE');
 if(data.active!==undefined&&typeof data.active!=='boolean')fail(422,'INVALID_ACTIVE');
 if(data.kind!==undefined&&!spec.kind?.includes(data.kind))fail(422,'INVALID_KIND');
 for(const k of Object.keys(spec.parents??{}))if(data[k]!==undefined&&(typeof data[k]!=='string'||!uuid.test(data[k])))fail(422,'INVALID_PARENT');
}
export async function saveCatalog(db,actor,type,id,data){
 const spec=Object.hasOwn(cfg,type)&&cfg[type];if(!spec)fail(404,'NOT_FOUND');const create=!id;if(id&&!uuid.test(id))fail(404,'NOT_FOUND');validate(spec,data,create);
 return transaction(db,async c=>{
  let before=null;if(!create){const r=await c.query(`SELECT * FROM ${spec.table} WHERE id=$1 FOR UPDATE`,[id]);if(!r.rows.length)fail(404,'NOT_FOUND');before=r.rows[0]}
  for(const [k,table] of Object.entries(spec.parents??{}))if(data[k]!==undefined){const r=await c.query(`SELECT id FROM ${table} WHERE id=$1 AND active=true`,[data[k]]);if(!r.rows.length)fail(422,'INVALID_PARENT');}
  const keys=Object.keys(data),cols=keys.map(k=>spec.fields[k]),values=keys.map(k=>k==='name'?data[k].trim():data[k]);let result;
  if(create){id=randomUUID();result=await c.query(`INSERT INTO ${spec.table} (id,${cols.join(',')}) VALUES ($1,${cols.map((_,i)=>`$${i+2}`).join(',')}) RETURNING *`,[id,...values]);}
  else {result=await c.query(`UPDATE ${spec.table} SET ${cols.map((col,i)=>`${col}=$${i+2}`).join(',')} WHERE id=$1 RETURNING *`,[id,...values]);}
  const after=result.rows[0];await c.query('INSERT INTO catalog_change_events(id,actor_id,entity_type,entity_id,operation,before_data,after_data) VALUES ($1,$2,$3,$4,$5,$6,$7)',[randomUUID(),actor.id,type,id,create?'CREATE':'UPDATE',before&&JSON.stringify(before),JSON.stringify(after)]);
  return after;
 });
}
export async function listCatalogAdmin(db,type){
 const spec=Object.hasOwn(cfg,type)&&cfg[type];if(!spec)fail(404,'NOT_FOUND');
 const {rows}=await db.query(`SELECT * FROM ${spec.table} ORDER BY name,id LIMIT 1000`);
 return rows.map(row=>Object.fromEntries([['id',row.id],...Object.entries(spec.fields).map(([key,col])=>[key,row[col]])]));
}
