import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import {createTestDb} from '../test-support/db.js';
import { png, jpeg, segment, exif } from '../test-support/images.js';
import { createAudit } from '../src/market-audits.js';
import { addAttachment,getAttachment,listAttachments,deleteAttachment } from '../src/market-attachments.js';

test('adjuntos privados, límites, permisos y bloqueo de envío',async t=>{
 const db=await createTestDb();t.after(()=>db.close());for(const f of ['001_auth.sql','002_mercado_catalogs.sql','003_mercado_audits.sql','004_mercado_attachments.sql','008_canal_moderno.sql','009_reposicion.sql','011_attachment_upload_key.sql'])await db.exec(await readFile(new URL(`../migrations/${f}`,import.meta.url),'utf8'));
 const owner=randomUUID(),other=randomUUID(),supervisor=randomUUID();for(const id of [owner,other,supervisor])await db.query('INSERT INTO users(id,login,name,password_hash,role) VALUES ($1,$2,$3,$4,$5)',[id,id,'T','x','OPERADOR']);
 const a={id:owner,role:'OPERADOR'}, b={id:other,role:'OPERADOR'}, s={id:supervisor,role:'SUPERVISOR'};
 const draft=await createAudit(db,a,{});const image=png();
 await assert.rejects(()=>addAttachment(db,a,draft.id,1,Buffer.from('bad'),'image/png'),{status:415});
 const upload=await addAttachment(db,a,draft.id,1,image,'image/png');assert.equal(upload.version,2);
 assert.equal((await listAttachments(db,s,draft.id)).length,1);await assert.rejects(()=>listAttachments(db,b,draft.id),{status:404});
 assert.deepEqual(Buffer.from((await getAttachment(db,a,draft.id,upload.attachment.id)).content),image);
 const photo=await addAttachment(db,a,draft.id,2,jpeg({extra:[segment(0xe1,exif(6,'GPS-SINTETICO'))]}),'image/jpeg');
 const stored=await getAttachment(db,a,draft.id,photo.attachment.id);assert.ok(!Buffer.from(stored.content).includes('GPS-SINTETICO'));assert.equal(stored.byte_size,stored.content.length);assert.equal(stored.sha256,createHash('sha256').update(stored.content).digest('hex'));
 await deleteAttachment(db,a,draft.id,photo.attachment.id,3);
 await assert.rejects(()=>deleteAttachment(db,a,draft.id,upload.attachment.id,1),{status:409});
 await assert.rejects(()=>deleteAttachment(db,s,draft.id,upload.attachment.id,4),{status:404});
 assert.equal((await deleteAttachment(db,a,draft.id,upload.attachment.id,4)).version,5);
 await addAttachment(db,a,draft.id,5,image,'image/png');
 await db.query("UPDATE market_audits SET status='ENVIADA',submitted_at=now(),submitted_by=$1,snapshot='{}' WHERE id=$2",[owner,draft.id]);
 await assert.rejects(()=>db.query('DELETE FROM market_attachments WHERE audit_id=$1',[draft.id]));
 await assert.rejects(()=>addAttachment(db,a,draft.id,6,image,'image/png'),{status:409});
});

test('API de adjuntos protege la descarga y cambios con sesión y origen',async t=>{
 const {createApp}=await import('../src/app.js');const {postgresStore}=await import('../src/store.js');const db=await createTestDb();for(const f of ['001_auth.sql','002_mercado_catalogs.sql','003_mercado_audits.sql','004_mercado_attachments.sql','008_canal_moderno.sql','009_reposicion.sql','011_attachment_upload_key.sql'])await db.exec(await readFile(new URL(`../migrations/${f}`,import.meta.url),'utf8'));
 const id=randomUUID();await db.query('INSERT INTO users(id,login,name,password_hash,role) VALUES($1,$2,$3,$4,$5)',[id,id,'T','x','OPERADOR']);await db.query('INSERT INTO user_modules(user_id,module) VALUES($1,$2)',[id,'mercado']);const store=postgresStore(db),token=await store.createSession(id);const draft=await createAudit(db,{id,role:'OPERADOR'},{});const origin='http://localhost:4200',app=await createApp({store,db,origin,secureCookies:false});await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));t.after(async()=>{await new Promise(resolve=>app.close(resolve));await db.close()});const url=`http://127.0.0.1:${app.address().port}/api/v1/modules/mercado/audits/${draft.id}/attachments`,image=png();
 assert.equal((await fetch(url)).status,401);
 const h={cookie:`vinto_session=${token}`,origin,'if-match':'1','content-type':'image/png'};
 assert.equal((await fetch(url,{method:'POST',headers:{...h,origin:'https://otro.example'},body:image})).status,403);
 const response=await fetch(url,{method:'POST',headers:h,body:image});assert.equal(response.status,201);const data=await response.json();
 assert.equal((await fetch(`${url}/${data.attachment.id}`)).status,401);const file=await fetch(`${url}/${data.attachment.id}`,{headers:{cookie:h.cookie}});assert.equal(file.status,200);assert.equal(file.headers.get('content-disposition'),'attachment');assert.deepEqual(Buffer.from(await file.arrayBuffer()),image);
});
