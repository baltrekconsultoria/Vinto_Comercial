import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {randomUUID} from 'node:crypto';import {createTestDb} from '../test-support/db.js';import {saveCatalog} from '../src/catalog-admin.js';

test('administración de catálogo preserva identidades y registra cambios',async t=>{
 const db=await createTestDb();t.after(()=>db.close());for(const f of ['001_auth.sql','002_mercado_catalogs.sql','003_mercado_audits.sql','004_mercado_attachments.sql','005_catalog_admin.sql'])await db.exec(await readFile(new URL(`../migrations/${f}`,import.meta.url),'utf8'));
 const id=randomUUID();await db.query('INSERT INTO users(id,login,name,password_hash,role) VALUES($1,$2,$3,$4,$5)',[id,id,'T','x','ADMIN']);const actor={id};
 const d=await saveCatalog(db,actor,'departments',null,{name:'Zona'});const p=await saveCatalog(db,actor,'provinces',null,{name:'Provincia',departmentId:d.id});
 await assert.rejects(()=>saveCatalog(db,actor,'municipalities',null,{name:'M',provinceId:randomUUID()}),{status:422});
 await assert.rejects(()=>saveCatalog(db,actor,'products',null,{name:'P',code:'X'}),{status:422});
 const manufacturer=await saveCatalog(db,actor,'manufacturers',null,{name:'Marca',kind:'PROPIO'});const line=await saveCatalog(db,actor,'lines',null,{name:'Línea'});
 const data={name:'Igual',code:'X',manufacturerId:manufacturer.id,lineId:line.id};const a=await saveCatalog(db,actor,'products',null,data),b=await saveCatalog(db,actor,'products',null,data);assert.notEqual(a.id,b.id);
 await saveCatalog(db,actor,'provinces',p.id,{active:false});const events=await db.query('SELECT operation,before_data,after_data FROM catalog_change_events WHERE entity_id=$1 ORDER BY created_at',[p.id]);assert.equal(events.rows.length,2);assert.equal(events.rows[1].before_data.active,true);assert.equal(events.rows[1].after_data.active,false);
 await assert.rejects(()=>db.query('DELETE FROM catalog_change_events WHERE entity_id=$1',[p.id]));
});

test('API administrativa deniega a operador y supervisor y registra a administrador',async t=>{
 const {createApp}=await import('../src/app.js');const {postgresStore}=await import('../src/store.js');const db=await createTestDb();for(const f of ['001_auth.sql','002_mercado_catalogs.sql','003_mercado_audits.sql','004_mercado_attachments.sql','005_catalog_admin.sql'])await db.exec(await readFile(new URL(`../migrations/${f}`,import.meta.url),'utf8'));
 const ids=Array.from({length:3},()=>randomUUID());for(let i=0;i<3;i++){await db.query('INSERT INTO users(id,login,name,password_hash,role) VALUES($1,$2,$3,$4,$5)',[ids[i],ids[i],'T','x',['OPERADOR','SUPERVISOR','ADMIN'][i]]);await db.query('INSERT INTO user_modules(user_id,module) VALUES($1,$2)',[ids[i],'mercado'])}
 const store=postgresStore(db);const tokens=await Promise.all(ids.map(id=>store.createSession(id)));const origin='http://localhost:4200';const app=await createApp({store,db,origin,secureCookies:false});await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));t.after(async()=>{await new Promise(resolve=>app.close(resolve));await db.close()});const url=`http://127.0.0.1:${app.address().port}/api/v1/admin/catalogs/departments`;
 const post=(token,org=origin)=>fetch(url,{method:'POST',headers:{cookie:`vinto_session=${token}`,origin:org,'content-type':'application/json'},body:JSON.stringify({name:'Zona'})});
 assert.equal((await post(tokens[0])).status,403);assert.equal((await post(tokens[1])).status,403);assert.equal((await post(tokens[2],'https://otro.example')).status,403);assert.equal((await post(tokens[2])).status,201);
 assert.equal((await fetch(url,{headers:{cookie:`vinto_session=${tokens[1]}`}})).status,403);const listing=await fetch(url,{headers:{cookie:`vinto_session=${tokens[2]}`}});assert.equal(listing.status,200);assert.equal((await listing.json()).items[0].name,'Zona');
});
