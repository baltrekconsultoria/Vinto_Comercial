import {useEffect,useState} from 'react';
import {market} from '../api.js';
import {DashboardView} from './dashboard-view';
import {AuditList} from './audit-list';
import {AuditDetail} from './audit-detail';
import {SessionContext} from './session-shim';
import {RouteContext} from './router-shim';
import {hydrateCatalogs} from './catalogs';
import {demoAuditors} from './calculations';
import './legacy.css';

function adapt(a) {
 const place=a.snapshot?.establishment;
 if(a.status!=='ENVIADA'||!place)return null;
 return {_place:{id:place.id,key:(place.kind==='MERCADO'?'Mercado':'Distribuidor')+'-'+place.id,name:place.name,department:place.department,province:place.province,municipality:place.municipality},snapshotProducts:a.snapshot?.products||[],id:a.id,status:'Enviada',executedOn:a.data.visitDate,submittedAt:a.submittedAt,auditor:a.creatorName||a.createdBy,type:place.kind==='MERCADO'?'Mercado':'Distribuidor',establishmentId:place.id,notes:a.data.notes||undefined,items:(a.data.items||[]).map(item=>({productId:item.productId,...(item.wholesale?{precio_mayorista_bs:Number(item.wholesale)}:{}),...(item.retail?{precio_minorista_bs:Number(item.retail)}:{}),...(item.consumer?{precio_consumidor_bs:Number(item.consumer)}:{})}))};
}
export default function OriginalQueries({user,onBack,onExpired}) {
 const [state,setState]=useState({loading:true}),[route,setRoute]=useState({to:'/dashboard',search:{},params:{}});
 useEffect(()=>{let alive=true;(async()=>{try{let cursor=null,all=[],seen=new Set();do{const page=await market.list(cursor);all.push(...page.items);cursor=page.nextCursor;if(cursor){if(seen.has(cursor)||seen.size>=10000)throw Error('Paginación incompleta');seen.add(cursor)}}while(cursor);if(!alive)return;hydrateCatalogs(all);const audits=all.map(adapt).filter(Boolean);demoAuditors.splice(0,demoAuditors.length,...[...new Set(audits.map(a=>a.auditor))].sort());setState({audits})}catch(e){if(!alive)return;if(e.status===401)onExpired();else setState({error:'No se pudieron cargar todas las auditorías. Inténtalo nuevamente.'})}})();return()=>{alive=false}},[]);
 if(state.loading)return <p role="status">Cargando auditorías…</p>;
 if(state.error)return <div><p className="error" role="alert">{state.error}</p><button className="secondary" onClick={onBack}>Volver</button></div>;
 const navigate=({to,search,params})=>{if(to==='/mis-auditorias')return onBack();setRoute({to,search:search||{},params:params||{}})};
 return <div className="lovable-view"><button className="text-button" onClick={onBack}>← Volver a Mercado</button><RouteContext.Provider value={{...route,navigate}}><SessionContext.Provider value={{audits:state.audits,user:user.id,profile:user.role==='OPERADOR'?'Auditor':'Supervisor'}}>{route.to==='/dashboard'?<DashboardView/>:route.to==='/auditorias'?<AuditList/>:<AuditDetail/>}</SessionContext.Provider></RouteContext.Provider></div>;
}
