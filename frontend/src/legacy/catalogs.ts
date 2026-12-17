// Adaptadores de catálogos derivados de capturas enviadas; nunca usar datos demo.
export const allEstablishments: any[]=[];
export const productCatalog: any[]=[];
export const departments: string[]=[];
export const establishmentTypes=['Mercado','Distribuidor'];
export const normalizeText=(v:string)=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export const productOf=(id:string)=>productCatalog.find(p=>p.id===id);
export const productLabel=(p:any)=>p.code ? `${p.code} – ${p.description}` : p.description;
export const provincesOf=(d:string)=>[...new Set(allEstablishments.filter(e=>e.department===d).map(e=>e.province))].sort();
export const municipalitiesOf=(d:string,p:string)=>[...new Set(allEstablishments.filter(e=>e.department===d&&e.province===p).map(e=>e.municipality))].sort();
export function hydrateCatalogs(audits:any[]){
 const places=new Map(), products=new Map();
 for(const a of audits){if(a.status!=='ENVIADA')continue;const p=a.snapshot?.establishment;if(p){const type=p.kind==='MERCADO'?'Mercado':'Distribuidor';if(!places.has(type+'-'+p.id))places.set(type+'-'+p.id,{id:p.id,key:type+'-'+p.id,type,name:p.name,department:p.department,province:p.province,municipality:p.municipality});}
  for(const product of a.snapshot?.products||[])if(!products.has(product.id))products.set(product.id,{id:product.id,description:product.name,code:product.code,manufacturer:product.manufacturer,line:product.line});
 }
 allEstablishments.splice(0,allEstablishments.length,...places.values());productCatalog.splice(0,productCatalog.length,...products.values());departments.splice(0,departments.length,...[...new Set(allEstablishments.map(e=>e.department))].sort());
}
