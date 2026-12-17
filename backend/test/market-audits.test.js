import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import {createTestDb} from '../test-support/db.js';
import { createAudit,getAudit,updateAudit,submitAudit,listAudits } from '../src/market-audits.js';

test('borradores, permisos, validación, idempotencia e inmutabilidad',async t=>{
 const db=await createTestDb();t.after(()=>db.close());
 for(const f of ['001_auth.sql','002_mercado_catalogs.sql','003_mercado_audits.sql'])await db.exec(await readFile(new URL(`../migrations/${f}`,import.meta.url),'utf8'));
 const ids=Array.from({length:9},()=>randomUUID());const [owner,supervisor,d,p,m,e,manufacturer,line,product]=ids;
 for(const [id,role] of [[owner,'OPERADOR'],[supervisor,'SUPERVISOR']])await db.query('INSERT INTO users(id,login,name,password_hash,role) VALUES ($1,$2,$3,$4,$5)',[id,id,'prueba','x',role]);
 await db.query('INSERT INTO geo_departments(id,name) VALUES ($1,$2)',[d,'D']);
 await db.query('INSERT INTO geo_provinces(id,department_id,name) VALUES ($1,$2,$3)',[p,d,'P']);
 await db.query('INSERT INTO geo_municipalities(id,province_id,name) VALUES ($1,$2,$3)',[m,p,'M']);
 await db.query('INSERT INTO establishments(id,municipality_id,kind,name) VALUES ($1,$2,$3,$4)',[e,m,'MERCADO','Sitio']);
 await db.query('INSERT INTO manufacturers(id,name,kind) VALUES ($1,$2,$3)',[manufacturer,'Marca','PROPIO']);
 await db.query('INSERT INTO product_lines(id,name) VALUES ($1,$2)',[line,'Línea']);
 await db.query('INSERT INTO products(id,manufacturer_id,line_id,name) VALUES ($1,$2,$3,$4)',[product,manufacturer,line,'Producto']);
 const a={id:owner,role:'OPERADOR'},s={id:supervisor,role:'SUPERVISOR'};
 const draft=await createAudit(db,a,{}); assert.equal(draft.status,'BORRADOR');
 assert.equal((await getAudit(db,s,draft.id)).id,draft.id);
 await assert.rejects(()=>updateAudit(db,s,draft.id,1,{}),{status:404});
 await assert.rejects(()=>submitAudit(db,a,draft.id,1,'0123456789abcdef'),{status:422});
 const data={visitDate:'2026-12-14',departmentId:d,provinceId:p,municipalityId:m,establishmentId:e,items:[{productId:product,consumer:'12.50'}]};
 const edited=await updateAudit(db,a,draft.id,1,data); assert.equal(edited.version,2);
 await assert.rejects(()=>updateAudit(db,a,draft.id,1,data),{status:409});
 const sent=await submitAudit(db,a,draft.id,2,'0123456789abcdef'); assert.equal(sent.status,'ENVIADA');assert.equal(sent.snapshot.products[0].name,'Producto');
 assert.equal((await submitAudit(db,a,draft.id,2,'0123456789abcdef')).id,sent.id);
 await assert.rejects(()=>submitAudit(db,a,draft.id,3,'0123456789abcdef'),{status:409});
 await assert.rejects(()=>updateAudit(db,a,draft.id,3,data),{status:409});
 await assert.rejects(()=>db.query('UPDATE market_audits SET data=$1 WHERE id=$2',['{}',draft.id]));
 await db.query('UPDATE products SET name=$1 WHERE id=$2',['Nuevo',product]);
 assert.equal((await getAudit(db,a,draft.id)).snapshot.products[0].name,'Producto');
 const listing=await listAudits(db,s); assert.equal(listing.items.length,1);assert.equal(listing.items[0].creatorName,'prueba');
});

test('rutas HTTP exigen sesión, módulo, origen y propiedad', async t => {
 const { createApp }=await import('../src/app.js'); const { postgresStore }=await import('../src/store.js');
 const db=await createTestDb();for(const f of ['001_auth.sql','002_mercado_catalogs.sql','003_mercado_audits.sql'])await db.exec(await readFile(new URL(`../migrations/${f}`,import.meta.url),'utf8'));
 const id=randomUUID(),other=randomUUID();for(const uid of [id,other]) await db.query('INSERT INTO users(id,login,name,password_hash,role) VALUES ($1,$2,$3,$4,$5)',[uid,uid,'T','x','OPERADOR']);
 const store=postgresStore(db);const token=await store.createSession(id),token2=await store.createSession(other);
 const origin='http://localhost:4200';const app=await createApp({store,db,origin,secureCookies:false});await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));t.after(async()=>{await new Promise(resolve=>app.close(resolve));await db.close()});
 const url=`http://127.0.0.1:${app.address().port}/api/v1/modules/mercado/audits`;const headers={cookie:`vinto_session=${token}`,origin,'content-type':'application/json'};
 assert.equal((await fetch(url)).status,401); assert.equal((await fetch(url,{headers})).status,403);
 await db.query('INSERT INTO user_modules(user_id,module) VALUES ($1,$2),($3,$2)',[id,'mercado',other]);
 assert.equal((await fetch(url,{method:'POST',headers:{...headers,origin:'https://otro.example'},body:'{}'})).status,403);
 const created=await fetch(url,{method:'POST',headers,body:'{}'});assert.equal(created.status,201);const audit=(await created.json()).audit;
 assert.equal((await fetch(`${url}/${audit.id}`,{headers:{cookie:`vinto_session=${token2}`}})).status,404);
 const put=await fetch(`${url}/${audit.id}`,{method:'PUT',headers:{...headers,'if-match':'1'},body:JSON.stringify({notes:'test'})});assert.equal(put.status,200);
 assert.equal((await fetch(`${url}/${audit.id}/submit`,{method:'POST',headers:{...headers,'if-match':'2','idempotency-key':'0123456789abcdef'}})).status,422);
 assert.equal((await fetch(url,{headers})).status,200);
});

test('paginación no pierde registros y no acepta cursores ajenos',async t=>{
 const db=await createTestDb();t.after(()=>db.close());for(const f of ['001_auth.sql','002_mercado_catalogs.sql','003_mercado_audits.sql'])await db.exec(await readFile(new URL(`../migrations/${f}`,import.meta.url),'utf8'));
 const owner=randomUUID(),other=randomUUID();for(const uid of [owner,other])await db.query('INSERT INTO users(id,login,name,password_hash,role) VALUES ($1,$2,$3,$4,$5)',[uid,uid,'T','x','OPERADOR']);
 const a={id:owner,role:'OPERADOR'},b={id:other,role:'OPERADOR'};
 for(let i=0;i<101;i++)await createAudit(db,a,{});const foreign=await createAudit(db,b,{});
 const first=await listAudits(db,a);assert.equal(first.items.length,100);assert.ok(first.nextCursor);
 const second=await listAudits(db,a,first.nextCursor);assert.equal(second.items.length,1);assert.equal(second.nextCursor,null);
 assert.equal(new Set([...first.items,...second.items].map(x=>x.id)).size,101);
 await assert.rejects(()=>listAudits(db,a,foreign.id),{status:400});
 await assert.rejects(()=>listAudits(db,a,'bad'),{status:400});
});
