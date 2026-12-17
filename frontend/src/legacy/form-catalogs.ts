export const establishmentTypes=['Mercado','Distribuidor'] as const;
export type EstablishmentType=typeof establishmentTypes[number];
export type CatalogProduct={id:string;manufacturer:string;line:string;code?:string;description:string};
export function buildCatalogs(c:any){
 const option=(r:any)=>({value:r.id,label:r.name});
 const products:CatalogProduct[]=c.products.map((p:any)=>({id:p.id,manufacturer:p.manufacturerId,line:p.lineId,code:p.code,description:p.name}));
 return {departments:c.departments.map(option),provincesOf:(id:string)=>c.provinces.filter((p:any)=>p.departmentId===id).map(option),municipalitiesOf:(_d:string,id:string)=>c.municipalities.filter((m:any)=>m.provinceId===id).map(option),places:(m:string,t:string)=>c.establishments.filter((e:any)=>e.municipalityId===m&&e.kind===(t==='Mercado'?'MERCADO':'DISTRIBUIDOR')).map(option),manufacturers:c.manufacturers.map(option),lines:c.lines.map(option),products,productsFor:(man:string,line:string)=>products.filter(p=>p.manufacturer===man&&p.line===line)};
}
export const productLabel=(p:CatalogProduct)=>p.code?`${p.code} – ${p.description}`:p.description;
export const matchesProductSearch=(p:CatalogProduct,q:string)=>productLabel(p).toLocaleLowerCase().includes(q.toLocaleLowerCase());
export const isPriceDraft=(p:string)=>/^\d*(?:[.,]\d{0,2})?$/.test(p);
export const parsePrice=(p:string)=>{if(!/^\d+(?:[.,]\d{1,2})?$/.test(p))return null;const n=Number(p.replace(',','.'));return n>0?n:null};
