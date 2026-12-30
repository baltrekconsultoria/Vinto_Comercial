import { png } from '../../backend/test-support/images.js';
import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createServer as createVite } from 'vite';
import { createTestDb } from '../../backend/test-support/db.js';
import { createApp } from '../../backend/src/app.js';
import { postgresStore } from '../../backend/src/store.js';
import { hashPassword } from '../../backend/src/password.js';
const origin='http://127.0.0.1:4173',db=await createTestDb();let backend,vite;
try {
 for(const f of ['001_auth.sql','002_mercado_catalogs.sql','003_mercado_audits.sql','004_mercado_attachments.sql','005_catalog_admin.sql','006_catalog_import.sql','008_canal_moderno.sql','009_reposicion.sql','010_canal_formats.sql','011_attachment_upload_key.sql','012_annulment.sql'])await db.exec(await readFile(new URL(`../../backend/migrations/${f}`,import.meta.url),'utf8'));
 const id=randomUUID();await db.query('INSERT INTO users(id,login,name,password_hash,role) VALUES ($1,$2,$3,$4,$5)',[id,'tester','Prueba',await hashPassword('clave-de-prueba-segura'),'ADMIN']);await db.query('INSERT INTO user_modules(user_id,module) VALUES($1,$2)',[id,'canal_moderno']);
 backend=await createApp({store:postgresStore(db),db,origin,secureCookies:false});await new Promise((resolve,reject)=>backend.once('error',reject).listen(3001,'127.0.0.1',resolve));
 vite=await createVite({configFile:new URL('../vite.config.js',import.meta.url).pathname,server:{host:'127.0.0.1',port:4173,strictPort:true},optimizeDeps:{noDiscovery:true}});await vite.listen();
 const login=await fetch(`${origin}/api/v1/auth/login`,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({login:'tester',password:'clave-de-prueba-segura'})});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
 async function call(path,method='GET',data,headers={}){const r=await fetch(`${origin}/api/v1${path}`,{method,headers:{cookie,origin,...(data?{'content-type':'application/json'}:{}),...headers},body:data?JSON.stringify(data):undefined});const body=await r.json();assert.ok(r.ok,`${path}: ${r.status} ${JSON.stringify(body)}`);return body;}
 async function create(type,data){return (await call(`/admin/catalogs/${type}`,'POST',data)).item.id}
 const d=await create('departments',{name:'D'}),p=await create('provinces',{name:'P',departmentId:d}),m=await create('municipalities',{name:'M',provinceId:p});
 const ch=await create('chains',{name:'HIPERMAXI'}),store=await create('stores',{name:'HP - SALA PRADO',chainId:ch,municipalityId:m});
 const f=await create('manufacturers',{name:'PAPELERA VINTO',kind:'PROPIO'}),l=await create('lines',{name:'PAPEL HIGIENICO'}),pr=await create('products',{name:'PERLITA PLUS 4*12',manufacturerId:f,lineId:l});
 const cats=await call('/modules/canal_moderno/catalogs');assert.ok(cats.catalogs.stores.some(s=>s.id===store&&s.chainId===ch));assert.ok(cats.catalogs.products.some(x=>x.id===pr));
 const mercado=await fetch(`${origin}/api/v1/modules/mercado/audits`,{headers:{cookie,origin}});assert.equal(mercado.status,403,'el usuario no tiene Mercado habilitado');
 const format=await create('formats',{name:'4*12'});assert.ok((await call('/modules/canal_moderno/catalogs')).catalogs.formats.some(x=>x.id===format&&x.active));
 const op=randomUUID();await db.query('INSERT INTO users(id,login,name,password_hash,role) VALUES ($1,$2,$3,$4,$5)',[op,'operador','Operador',await hashPassword('clave-de-prueba-segura'),'OPERADOR']);await db.query('INSERT INTO user_modules(user_id,module) VALUES($1,$2)',[op,'canal_moderno']);
 const opLogin=await fetch(`${origin}/api/v1/auth/login`,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({login:'operador',password:'clave-de-prueba-segura'})});const opCookie=opLogin.headers.get('set-cookie').split(';')[0];
 const denied=await fetch(`${origin}/api/v1/admin/catalogs/formats`,{method:'POST',headers:{cookie:opCookie,origin,'content-type':'application/json'},body:JSON.stringify({name:'X'})});assert.equal(denied.status,403,'solo administración gestiona formatos');
 const data={visitDate:'2026-12-14',departmentId:d,provinceId:p,municipalityId:m,chainId:ch,storeId:store,items:[{productId:pr,formatId:format,fronts:'0',price:'53.5'}]};
 const draft=(await call('/modules/canal_moderno/audits','POST',data)).audit;
 const image=png();const upload=await fetch(`${origin}/api/v1/modules/canal_moderno/audits/${draft.id}/attachments`,{method:'POST',headers:{cookie,origin,'if-match':'1','content-type':'image/png'},body:image});assert.equal(upload.status,201);const v=(await upload.json()).version;
 const sent=await call(`/modules/canal_moderno/audits/${draft.id}/submit`,'POST',null,{'if-match':String(v),'idempotency-key':'0123456789abcdef'});assert.equal(sent.audit.status,'ENVIADA');assert.equal(sent.audit.snapshot.store.chain,'HIPERMAXI');assert.equal(sent.audit.snapshot.products[0].format,'4*12');
 const list=await call('/modules/canal_moderno/audits?status=ENVIADA&q=hipermaxi');assert.equal(list.items.length,1);assert.equal(list.total,1);
 const att=await call(`/modules/canal_moderno/audits/${draft.id}/attachments`);assert.equal(att.items.length,1);
 // Anulación por administración: motivo obligatorio, sale de los listados y queda consultable.
 const current=(await call(`/modules/canal_moderno/audits/${draft.id}`)).audit;
 const noReason=await fetch(`${origin}/api/v1/modules/canal_moderno/audits/${draft.id}/annul`,{method:'POST',headers:{cookie,origin,'content-type':'application/json','if-match':String(current.version)},body:'{}'});assert.equal(noReason.status,422);
 const annulled=(await call(`/modules/canal_moderno/audits/${draft.id}/annul`,'POST',{reason:'Enviado por error (prueba)'},{'if-match':String(current.version)})).audit;assert.equal(annulled.status,'ANULADA');assert.equal(annulled.annulment.byName,'Prueba');
 assert.equal((await call('/modules/canal_moderno/audits')).total,0);assert.equal((await call('/modules/canal_moderno/audits?status=ENVIADA')).total,0);assert.equal((await call('/modules/canal_moderno/audits?status=ANULADA')).total,1);
 const locked=await fetch(`${origin}/api/v1/modules/canal_moderno/audits/${draft.id}`,{method:'PUT',headers:{cookie,origin,'content-type':'application/json','if-match':String(annulled.version)},body:JSON.stringify(data)});assert.equal(locked.status,409);
 console.log('Canal Moderno HTTP PASS: catálogos, borrador, adjunto, envío y anulación');
}finally{if(vite)await vite.close();if(backend)await new Promise(resolve=>backend.close(resolve));await db.close();}
