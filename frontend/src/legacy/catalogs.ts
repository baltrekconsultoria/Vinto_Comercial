// Adaptadores de catálogos derivados de las instantáneas enviadas; nunca usar datos demo.
import { labelsFor } from '../labels.js';
export const allEstablishments: any[]=[];
export const productCatalog: any[]=[];
export const departments: {value:string;label:string}[]=[];
export const establishmentTypes=['Mercado','Distribuidor'];
export const normalizeText=(v:string)=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const labels: Record<string,Map<string,string>>={manufacturer:new Map(),line:new Map(),department:new Map(),province:new Map(),municipality:new Map()};
export const entityLabel=(kind:string,key:string)=>labels[kind]?.get(key)??key.replace(/^nombre:/,'');
export const productOf=(id:string)=>productCatalog.find(p=>p.id===id);
export const productLabel=(p:any)=>p.code ? `${p.code} – ${p.description}` : p.description;
const options=(kind:string,keys:string[])=>[...new Set(keys)].map(value=>({value,label:entityLabel(kind,value)})).sort((a,b)=>a.label.localeCompare(b.label));
export const provincesOf=(d:string)=>options('province',allEstablishments.filter(e=>e.departmentId===d).map(e=>e.provinceId));
export const municipalitiesOf=(d:string,p:string)=>options('municipality',allEstablishments.filter(e=>e.departmentId===d&&e.provinceId===p).map(e=>e.municipalityId));
/**
 * Registra las entidades por identificador. El nombre agregado es el de la instantánea
 * enviada más recientemente; cada auditoría conserva el suyo en el detalle.
 */
export function hydrateCatalogs(audits:any[]){
 const seen: Record<string,Map<string,{id:string;name:string}>>={manufacturer:new Map(),line:new Map(),department:new Map(),province:new Map(),municipality:new Map()};
 const places=new Map<string,any>(), products=new Map<string,any>();
 const sent=audits.filter(a=>a.status==='ENVIADA'&&a.snapshot).sort((a,b)=>String(a.submittedAt??'').localeCompare(String(b.submittedAt??'')));
 const name=(kind:string,id:string,text:string)=>seen[kind]!.set(id,{id,name:text});
 for(const a of sent){
  const p=a.snapshot.establishment;
  if(p){const type=p.kind==='MERCADO'?'Mercado':'Distribuidor';
   const ids={departmentId:p.departmentId??'nombre:'+p.department,provinceId:p.provinceId??'nombre:'+p.province,municipalityId:p.municipalityId??'nombre:'+p.municipality};
   name('department',ids.departmentId,p.department);name('province',ids.provinceId,p.province);name('municipality',ids.municipalityId,p.municipality);
   places.set(type+'-'+p.id,{id:p.id,key:type+'-'+p.id,type,name:p.name,department:p.department,province:p.province,municipality:p.municipality,...ids});}
  for(const x of a.snapshot.products??[]){
   const manufacturerKey=x.manufacturerId??'nombre:'+x.manufacturer, lineKey=x.lineId??'nombre:'+x.line;
   name('manufacturer',manufacturerKey,x.manufacturer);name('line',lineKey,x.line);
   products.set(x.id,{id:x.id,description:x.name,code:x.code,manufacturer:x.manufacturer,line:x.line,manufacturerKey,lineKey});
  }
 }
 for(const kind of Object.keys(seen))labels[kind]=labelsFor(seen[kind]!.values());
 // Establecimientos y productos con igual nombre: primero municipio o código, después ID.
 const placeNames=labelsFor([...places.values()].map(e=>({...e,id:e.key})),(e:any)=>e.municipality);
 for(const [key,e] of places)e.label=placeNames.get(key);
 const productNames=labelsFor([...products.values()].map(x=>({id:x.id,name:productLabel(x)})));
 for(const [id,x] of products)if(productNames.get(id)!==productLabel(x))x.description=`${x.description} · ID ${id.slice(0,6)}`;
 allEstablishments.splice(0,allEstablishments.length,...places.values());productCatalog.splice(0,productCatalog.length,...products.values());
 departments.splice(0,departments.length,...options('department',allEstablishments.map(e=>e.departmentId)));
}
