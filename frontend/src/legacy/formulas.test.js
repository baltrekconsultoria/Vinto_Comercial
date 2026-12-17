// Ejemplos con datos ficticios. Los resultados esperados están calculados a mano en los comentarios.
import {describe,expect,test} from 'vitest';
import {hydrateCatalogs,productCatalog} from './catalogs';
import {filterSubmitted,priceComparison,productShareInLine,shareBy,summarize,formatPercent} from './calculations';
import {adapt} from './OriginalQueries.jsx';
import {labelsFor} from '../labels.js';

// Dos fabricantes «Marca» y dos líneas «Higiénico» con identificadores distintos.
const P = {
 a: {id:'prod-a',name:'Rollo Suave 4x12',code:'001',manufacturerId:'fab-1111',manufacturer:'Marca',lineId:'lin-1111',line:'Higiénico'},
 b: {id:'prod-b',name:'Rollo Suave 4x12',code:'002',manufacturerId:'fab-1111',manufacturer:'Marca',lineId:'lin-1111',line:'Higiénico'},
 c: {id:'prod-c',name:'Rollo Suave 4x12 Plus',code:null,manufacturerId:'fab-2222',manufacturer:'Marca',lineId:'lin-2222',line:'Higiénico'},
};
const place = (id,name,municipality='Muni') => ({id,name,kind:'MERCADO',department:'Depto',province:'Prov',municipality,departmentId:'d1',provinceId:'p1',municipalityId:'mu1'});
const audit = (id,date,sentAt,where,rows,who=['u1','Ana Pérez','ana1']) => ({id,status:'ENVIADA',createdBy:who[0],creatorName:who[1],creatorLogin:who[2],submittedAt:sentAt,
 data:{visitDate:date,items:rows.map(([p,consumer])=>({productId:p.id,consumer}))},
 snapshot:{establishment:where,products:rows.map(([p])=>p)}});
const load = list => { hydrateCatalogs(list); return list.map(adapt).filter(Boolean); };
const E1=place('e1','Central'), E2=place('e2','Central'), E3=place('e3','Norte');
const base = () => [
 audit('1','2026-12-10','2026-12-10T12:00:00Z',E1,[[P.a,'10'],[P.b,'20'],[P.c,'30']]),
 audit('2','2026-12-11','2026-12-11T12:00:00Z',E2,[[P.a,'14']],['u2','Ana Pérez','ana2']),
 // Visita antigua enviada después: no debe desplazar el precio del 10/12 en E1.
 audit('3','2026-12-01','2026-12-15T12:00:00Z',E1,[[P.a,'99']]),
 audit('4','2026-12-12','2026-12-12T12:00:00Z',E3,[[P.a,undefined],[P.b,undefined]]),
];

describe('participación',()=>{
 // Observaciones: 1→a,b,c; 2→a; 3→a; 4→a,b. Total 7: fab-1111 = 6 y fab-2222 = 1.
 test('por fabricante y por línea, sin unir nombres iguales',()=>{
  const audits=load(base());
  for(const [field,ids] of [['manufacturer',['fab-1111','fab-2222']],['line',['lin-1111','lin-2222']]]){
   const rows=shareBy(audits,field);
   expect(rows.map(r=>[r.key,r.count])).toEqual([[ids[0],6],[ids[1],1]]);
   expect(rows.map(r=>formatPercent(r.pct))).toEqual(['85,7 %','14,3 %']);
   expect(new Set(rows.map(r=>r.name)).size).toBe(2);
  }
 });
 // Línea lin-1111: a aparece 4 veces y b 2 veces; 4/6 y 2/6.
 test('de productos dentro de una línea',()=>{
  const {total,rows}=productShareInLine(load(base()),'lin-1111');
  expect(total).toBe(6);
  expect(rows.map(r=>[r.productId,r.count,formatPercent(r.pct)])).toEqual([['prod-a',4,'66,7 %'],['prod-b',2,'33,3 %']]);
 });
 test('totales y observaciones con precio: 5 de 7',()=>{
  const t=summarize(load(base()));
  expect([t.audits,t.observations,formatPercent(t.withPricePct)]).toEqual([4,7,'71,4 %']);
 });
});

describe('precios',()=>{
 // a: E1 último por visita = 10 (no 99); E2 = 14; E3 sin precio. Promedio = 12.
 test('promedio simple del último precio por establecimiento',()=>{
  const rows=priceComparison(load(base()));
  const a=rows.find(r=>r.productId==='prod-a');
  expect(a.precio_consumidor_bs).toBe(12);
  expect(a.precio_mayorista_bs).toBeNull();
  expect(rows.find(r=>r.productId==='prod-b').precio_consumidor_bs).toBe(20);
 });
 // Del 01/12 al 01/12 solo entra la visita antigua: 99.
 test('rango de fechas y establecimiento',()=>{
  const audits=load(base());
  expect(priceComparison(filterSubmitted(audits,{desde:'2026-12-01',hasta:'2026-12-01'}))[0].precio_consumidor_bs).toBe(99);
  expect(filterSubmitted(audits,{desde:'2026-12-11'}).map(a=>a.id)).toEqual(['2','4']);
  expect(filterSubmitted(audits,{est:'Mercado-e2'}).map(a=>a.id)).toEqual(['2']);
  expect(filterSubmitted(audits,{dep:'d1',auditor:'u2'}).map(a=>a.id)).toEqual(['2']);
  expect(filterSubmitted(audits,{mun:'otro'})).toEqual([]);
 });
});

describe('identidades y cambios de nombre',()=>{
 test('dos auditores con el mismo nombre se distinguen por su usuario',()=>{
  const audits=load(base());
  const people=labelsFor(new Map(base().map(a=>[a.createdBy,{id:a.createdBy,name:a.creatorName,login:a.creatorLogin}])).values(),p=>p.login);
  expect([...people.values()].sort()).toEqual(['Ana Pérez · ana1','Ana Pérez · ana2']);
  expect(filterSubmitted(audits,{auditor:'u1'})).toHaveLength(3);
 });
 test('establecimientos homónimos tienen etiquetas distintas',()=>{
  load(base());
  expect(productCatalog).toHaveLength(3);
 });
 // El fabricante fab-1111 cambia de nombre y prod-a cambia de fabricante: lo ya enviado no se mueve.
 test('el agregado usa el nombre enviado más reciente y cada visita conserva su fabricante',()=>{
  const later=audit('5','2026-12-16','2026-12-16T12:00:00Z',E3,[[{...P.a,manufacturerId:'fab-2222',manufacturer:'Otra'},'11'],[{...P.b,manufacturer:'Marca nueva'},'21']]);
  const audits=load([...base(),later]);
  const rows=shareBy(audits,'manufacturer');
  // fab-1111: 6 anteriores + b de la visita 5 = 7; fab-2222: c + a de la visita 5 = 2.
  expect(rows.map(r=>[r.key,r.name,r.count])).toEqual([['fab-1111','Marca nueva',7],['fab-2222','Otra',2]]);
  expect(audits[0].snapshotProducts[0].manufacturer).toBe('Marca');
 });
 test('una instantánea sin identificadores no se une a otra por parecido de nombre',()=>{
  const old={...P.a,manufacturerId:undefined,lineId:undefined};
  const audits=load([...base(),audit('6','2026-12-02','2026-12-02T00:00:00Z',E1,[[old,'1']])]);
  expect(shareBy(audits,'manufacturer').map(r=>r.key).sort()).toEqual(['fab-1111','fab-2222','nombre:Marca']);
 });
});
