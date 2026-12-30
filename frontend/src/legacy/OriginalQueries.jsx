import {useEffect,useState} from 'react';
import {market} from '../api.js';
import {DashboardView} from './dashboard-view';
import {AuditList} from './audit-list';
import {AuditDetail} from './audit-detail';
import {SessionContext} from './session-shim';
import {RouteContext} from './router-shim';
import {hydrateCatalogs,allEstablishments} from './catalogs';
import {labelsFor} from '../labels.js';
import {demoAuditors} from './calculations';
import './legacy.css';
import {currentRange} from '../period.js';

export function adapt(a) {
 const place=a.snapshot?.establishment;
 if(a.status!=='ENVIADA'||!place)return null;
 const type=place.kind==='MERCADO'?'Mercado':'Distribuidor';
 // Ubicación propia de la instantánea, con la etiqueta distintiva del catálogo agregado.
 const known=allEstablishments.find(e=>e.key===type+'-'+place.id);
 const products=a.snapshot?.products||[];
 return {_place:{...known,...place,key:type+'-'+place.id,departmentId:place.departmentId??'nombre:'+place.department,provinceId:place.provinceId??'nombre:'+place.province,municipalityId:place.municipalityId??'nombre:'+place.municipality},auditorId:a.createdBy,snapshotProducts:a.snapshot?.products||[],id:a.id,status:'Enviada',executedOn:a.data.visitDate,submittedAt:a.submittedAt,auditor:a.creatorName||a.createdBy,auditorLogin:a.creatorLogin,type,establishmentId:place.id,notes:a.data.notes||undefined,items:(a.data.items||[]).map((item,i)=>{const x=products[i]?.id===item.productId?products[i]:products.find(p=>p.id===item.productId);return {productId:item.productId,...(x?{manufacturerKey:x.manufacturerId??'nombre:'+x.manufacturer,lineKey:x.lineId??'nombre:'+x.line}:{}),...(item.wholesale?{precio_mayorista_bs:Number(item.wholesale)}:{}),...(item.retail?{precio_minorista_bs:Number(item.retail)}:{}),...(item.consumer?{precio_consumidor_bs:Number(item.consumer)}:{})}})};
}
export default function OriginalQueries({user,onBack,onExpired}) {
 const [state,setState]=useState({loading:true}),[route,setRoute]=useState(()=>({to:'/dashboard',search:currentRange(),params:{}}));
 useEffect(()=>{let alive=true;(async()=>{try{let cursor=null,all=[],seen=new Set();do{const page=await market.list(cursor);all.push(...page.items);cursor=page.nextCursor;if(cursor){if(seen.has(cursor)||seen.size>=10000)throw Error('Paginación incompleta');seen.add(cursor)}}while(cursor);if(!alive)return;hydrateCatalogs(all);const audits=all.map(adapt).filter(Boolean);const people=new Map(audits.map(a=>[a.auditorId,{id:a.auditorId,name:a.auditor,login:a.auditorLogin}]));
 const names=labelsFor(people.values(),p=>p.login);for(const a of audits)a.auditor=names.get(a.auditorId);
 demoAuditors.splice(0,demoAuditors.length,...[...people.keys()].map(id=>({value:id,label:names.get(id)})).sort((a,b)=>a.label.localeCompare(b.label)));setState({audits})}catch(e){if(!alive)return;if(e.status===401)onExpired();else setState({error:'No se pudieron cargar todas las auditorías. Inténtalo nuevamente.'})}})();return()=>{alive=false}},[]);
 if(state.loading)return <p role="status">Cargando auditorías…</p>;
 if(state.error)return <div><p className="error" role="alert">{state.error}</p><button className="secondary" onClick={onBack}>Volver</button></div>;
 const navigate=({to,search,params})=>{if(to==='/mis-auditorias')return onBack();setRoute({to,search:search||{},params:params||{}})};
 return <div className="lovable-view"><button className="text-button" onClick={onBack}>← Volver a Mercado</button><RouteContext.Provider value={{...route,navigate}}><SessionContext.Provider value={{audits:state.audits,user:user.id,profile:user.role==='OPERADOR'?'Auditor':'Supervisor'}}>{route.to==='/dashboard'?<DashboardView/>:route.to==='/auditorias'?<AuditList/>:<AuditDetail/>}</SessionContext.Provider></RouteContext.Provider></div>;
}
