import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createTestDb} from '../test-support/db.js';
import {importCatalog,saveCatalog} from '../src/catalog-admin.js';
import {createApp} from '../src/app.js';
import {postgresStore} from '../src/store.js';

async function setup(){const db=await createTestDb();for(const f of ['001_auth.sql','002_mercado_catalogs.sql','003_mercado_audits.sql','004_mercado_attachments.sql','005_catalog_admin.sql','006_catalog_import.sql'])await db.exec(await readFile(new URL(`../migrations/${f}`,import.meta.url),'utf8'));return db;}
test('importación transaccional, idempotente, sin fusiones automáticas',async t=>{
 const db=await setup();t.after(()=>db.close());const id=randomUUID(),actor={id};await db.query('INSERT INTO users(id,login,name,password_hash,role) VALUES ($1,$2,$3,$4,$5)',[id,id,'T','x','ADMIN']);
 const man=await saveCatalog(db,actor,'manufacturers',null,{name:'Marca',kind:'PROPIO'});const line=await saveCatalog(db,actor,'lines',null,{name:'Línea'});
 const good={name:'Producto',code:'ABC',manufacturerId:man.id,lineId:line.id};
 await assert.rejects(()=>importCatalog(db,actor,'products',[good,{...good,lineId:randomUUID()}],'0123456789abcdef'),{status:422});assert.equal((await db.query('SELECT count(*)::int AS n FROM products')).rows[0].n,0);
 await assert.rejects(()=>importCatalog(db,actor,'products',[{...good,name:'=CMD'}],'fedcba9876543210'),{status:422});
 const first=await importCatalog(db,actor,'products',[good,good],'0123456789abcdef');assert.equal(first.created,2);assert.notEqual(first.ids[0],first.ids[1]);
 assert.deepEqual(await importCatalog(db,actor,'products',[good,good],'0123456789abcdef'),first);assert.equal((await db.query('SELECT count(*)::int AS n FROM products')).rows[0].n,2);
 await assert.rejects(()=>importCatalog(db,actor,'products',[good],'0123456789abcdef'),{status:409});assert.equal((await db.query("SELECT count(*)::int AS n FROM catalog_change_events WHERE entity_type='products'")).rows[0].n,2);
});
test('importar por HTTP requiere administrador, módulo y origen correcto',async t=>{
 const db=await setup();const ids=[randomUUID(),randomUUID()];for(let i=0;i<ids.length;i++){await db.query('INSERT INTO users(id,login,name,password_hash,role) VALUES ($1,$2,$3,$4,$5)',[ids[i],ids[i],'T','x',i?'ADMIN':'OPERADOR']);await db.query('INSERT INTO user_modules(user_id,module) VALUES ($1,$2)',[ids[i],'mercado']);}
 const store=postgresStore(db),tokens=await Promise.all(ids.map(id=>store.createSession(id)));const origin='http://localhost:4200';const app=await createApp({store,db,origin,secureCookies:false});await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));t.after(async()=>{await new Promise(resolve=>app.close(resolve));await db.close()});const url=`http://127.0.0.1:${app.address().port}/api/v1/admin/catalogs/departments/import`;
 const post=(token,o=origin)=>fetch(url,{method:'POST',headers:{cookie:`vinto_session=${token}`,origin:o,'content-type':'application/json','idempotency-key':'0123456789abcdef'},body:JSON.stringify({rows:[{name:'Zona'}]})});
 assert.equal((await post(tokens[0])).status,403);assert.equal((await post(tokens[1],'https://otro.example')).status,403);assert.equal((await post(tokens[1])).status,200);assert.equal((await post(tokens[1])).status,200);assert.equal((await db.query('SELECT count(*)::int AS n FROM geo_departments')).rows[0].n,1);
});
test('listado administrativo pagina sin omitir catálogos con nombres repetidos',async t=>{
 const {listCatalogAdmin}=await import('../src/catalog-admin.js');const db=await setup();t.after(()=>db.close());
 const ids=Array.from({length:201},()=>randomUUID());for(const id of ids)await db.query('INSERT INTO geo_departments(id,name) VALUES ($1,$2)',[id,'Mismo']);
 const first=await listCatalogAdmin(db,'departments');assert.equal(first.items.length,200);assert.ok(first.nextCursor);const next=await listCatalogAdmin(db,'departments',first.nextCursor);assert.equal(next.items.length,1);assert.equal(next.nextCursor,null);assert.equal(new Set([...first.items,...next.items].map(v=>v.id)).size,201);
 await assert.rejects(()=>listCatalogAdmin(db,'departments',randomUUID()),{status:400});
});
