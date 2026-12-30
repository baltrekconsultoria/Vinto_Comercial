import { createHash, randomUUID } from 'node:crypto';
import { MarketError } from './market-audits.js';
import { sanitizeImage } from './image-sanitize.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail=(status,code)=>{throw new MarketError(status,code)};
async function tx(db, fn) { if(typeof db.transaction==='function')return db.transaction(fn); const c=await db.connect();try{await c.query('BEGIN');const r=await fn(c);await c.query('COMMIT');return r}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()} }
async function audit(db,id,actor,mutate=false,version) {
 if(!uuid.test(id))fail(404,'NOT_FOUND');
 const {rows}=await db.query(`SELECT id,created_by,status,version FROM reposicion_audits WHERE id=$1${mutate?' FOR UPDATE':''}`,[id]);
 const a=rows[0];if(!a || (a.created_by!==actor.id && !['SUPERVISOR','ADMIN'].includes(actor.role)))fail(404,'NOT_FOUND');
 if(mutate){if(a.created_by!==actor.id)fail(404,'NOT_FOUND');if(a.status!=='BORRADOR'||a.version!==version)fail(409,'CONFLICT');}
 return a;
}
const metadata=r=>({id:r.id,mime:r.mime,byteSize:r.byte_size,sha256:r.sha256,createdAt:r.created_at});
export async function listAttachments(db,actor,id){await audit(db,id,actor);return (await db.query('SELECT id,mime,byte_size,sha256,created_at FROM reposicion_attachments WHERE audit_id=$1 ORDER BY created_at,id',[id])).rows.map(metadata)}
export async function getAttachment(db,actor,id,fileId){await audit(db,id,actor);if(!uuid.test(fileId))fail(404,'NOT_FOUND');const {rows}=await db.query('SELECT id,mime,byte_size,sha256,created_at,content FROM reposicion_attachments WHERE audit_id=$1 AND id=$2',[id,fileId]);if(!rows.length)fail(404,'NOT_FOUND');return rows[0]}
export async function addAttachment(db,actor,id,version,buffer,mime,key=null){
 if(key!==null&&!/^[A-Za-z0-9_-]{16,100}$/.test(key))fail(400,'INVALID_IDEMPOTENCY_KEY');
 if(!Buffer.isBuffer(buffer)||buffer.length===0||buffer.length>3145728)fail(413,'FILE_SIZE');
 const png=buffer.length>=8&&buffer.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
 const jpeg=buffer.length>=4&&buffer[0]===255&&buffer[1]===216&&buffer[2]===255&&buffer.at(-2)===255&&buffer.at(-1)===217;
 if(!((mime==='image/png'&&png)||(mime==='image/jpeg'&&jpeg)))fail(415,'INVALID_IMAGE');
 // Se guarda y se resume (sha256) la versión sin metadatos; nunca el archivo original.
 let clean;try{clean=sanitizeImage(buffer,mime)}catch{fail(415,'INVALID_IMAGE')}
 if(clean.length>3145728)fail(413,'FILE_SIZE');
 const hash=createHash('sha256').update(clean).digest('hex');
 return tx(db,async c=>{
  if(key){
   await audit(c,id,actor);await c.query('SELECT id FROM reposicion_audits WHERE id=$1 FOR UPDATE',[id]);const a=await audit(c,id,actor);
   const prior=(await c.query('SELECT id,mime,byte_size,sha256,created_at FROM reposicion_attachments WHERE audit_id=$1 AND upload_key=$2',[id,key])).rows[0];
   // Reintento de una subida que ya se guardó: mismo archivo, misma respuesta. Solo quien la subió.
   if(prior&&a.created_by===actor.id){if(prior.sha256!==hash)fail(409,'IDEMPOTENCY_CONFLICT');return {attachment:metadata(prior),version:a.version};}
  }
  await audit(c,id,actor,true,version);const count=await c.query('SELECT count(*)::int AS n FROM reposicion_attachments WHERE audit_id=$1',[id]);if(count.rows[0].n>=5)fail(422,'TOO_MANY_FILES');const aid=randomUUID();
  const r=await c.query('INSERT INTO reposicion_attachments(id,audit_id,created_by,mime,byte_size,sha256,content,upload_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,mime,byte_size,sha256,created_at',[aid,id,actor.id,mime,clean.length,hash,clean,key]);
  const updated=await c.query('UPDATE reposicion_audits SET version=version+1,updated_at=now() WHERE id=$1 RETURNING version',[id]);return {attachment:metadata(r.rows[0]),version:updated.rows[0].version};});
}
export async function deleteAttachment(db,actor,id,fileId,version){if(!uuid.test(fileId))fail(404,'NOT_FOUND');return tx(db,async c=>{await audit(c,id,actor,true,version);const deleted=await c.query('DELETE FROM reposicion_attachments WHERE audit_id=$1 AND id=$2 RETURNING id',[id,fileId]);if(!deleted.rows.length)fail(404,'NOT_FOUND');const r=await c.query('UPDATE reposicion_audits SET version=version+1,updated_at=now() WHERE id=$1 RETURNING version',[id]);return {version:r.rows[0].version};});}
