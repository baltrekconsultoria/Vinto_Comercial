import { labelsFor } from '../labels.js';
export const establishmentTypes=['Mercado','Distribuidor'] as const;
export type EstablishmentType=typeof establishmentTypes[number];
export type CatalogProduct={id:string;manufacturer:string;line:string;code?:string;description:string};
export function buildCatalogs(c:any){
 const list=(rows:any[])=>[...labelsFor(rows)].map(([value,label])=>({value,label}));
 const products:CatalogProduct[]=c.products.map((p:any)=>({id:p.id,manufacturer:p.manufacturerId,line:p.lineId,code:p.code,description:p.name}));
 const named=labelsFor(c.products.map((p:any)=>({id:p.id,name:p.code?`${p.code} – ${p.name}`:p.name})));
  for(const p of products as any[]) if(named.get(p.id)!==(p.code?`${p.code} – ${p.description}`:p.description)) p.description=`${p.description} · ID ${p.id.slice(0,6)}`;
  return {departments:list(c.departments),provincesOf:(id:string)=>list(c.provinces.filter((p:any)=>p.departmentId===id)),municipalitiesOf:(_d:string,id:string)=>list(c.municipalities.filter((m:any)=>m.provinceId===id)),places:(m:string,t:string)=>list(c.establishments.filter((e:any)=>e.municipalityId===m&&e.kind===(t==='Mercado'?'MERCADO':'DISTRIBUIDOR'))),manufacturers:list(c.manufacturers),lines:list(c.lines),products,productsFor:(man:string,line:string)=>products.filter(p=>p.manufacturer===man&&p.line===line)};
}
export const productLabel=(p:CatalogProduct)=>p.code?`${p.code} – ${p.description}`:p.description;
export const matchesProductSearch=(p:CatalogProduct,q:string)=>productLabel(p).toLocaleLowerCase().includes(q.toLocaleLowerCase());
export const isPriceDraft=(p:string)=>/^\d*(?:[.,]\d{0,2})?$/.test(p);
export const parsePrice=(p:string)=>{if(!/^\d+(?:[.,]\d{1,2})?$/.test(p))return null;const n=Number(p.replace(',','.'));return n>0?n:null};
