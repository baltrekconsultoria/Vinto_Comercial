import { useEffect, useState } from 'react';
import { canal } from '../api.js';
import { CatalogAdminPanel } from '../Market.jsx';
import MyAudits, { emptyList } from '../MyAudits.jsx';
import AuditForm from './AuditForm.jsx';
import Dashboard from './Dashboard.jsx';

const ADMIN_TYPES = ['departments', 'provinces', 'municipalities', 'chains', 'stores', 'manufacturers', 'lines', 'products', 'formats'];
const place = a => a.place ? `${a.place.chain} · ${a.place.store} · ${a.place.municipality}` : 'Sin sala';

export default function Canal({ user, onExit, onExpired }) {
  const [page, setPage] = useState('list'), [catalogs, setCatalogs] = useState(null), [editing, setEditing] = useState(null), [error, setError] = useState(''), [list, setList] = useState(emptyList), [version, setVersion] = useState(0);
  const elevated = ['SUPERVISOR', 'ADMIN'].includes(user.role);
  async function refresh() {
    try { const c = await canal.catalogs(); setCatalogs(c.catalogs); setVersion(v => v + 1); setError(''); }
    catch (e) { if (e.status === 401) onExpired(); else setError('No fue posible cargar los catálogos. Inténtalo nuevamente.'); }
  }
  useEffect(() => { refresh(); }, []);
  if (!catalogs) return <section><button className="text-button" onClick={onExit}>← Inicio</button>{error ? <p className="error" role="alert">{error}</p> : <p role="status">Cargando Canal Moderno…</p>}</section>;
  const back = () => { setPage('list'); refresh(); };
  if (page === 'dashboard') return <Dashboard onBack={() => setPage('list')} onExpired={onExpired}/>;
  if (page === 'admin') return <CatalogAdminPanel types={ADMIN_TYPES} backLabel="← Volver a Canal Moderno" onBack={() => setPage('list')} onChanged={refresh}/>;
  if (page === 'editor') return <AuditForm key={editing?.id ?? 'new'} record={editing} user={user} apiCatalogs={catalogs} onBack={back} onSaved={refresh} onExpired={onExpired}/>;
  return <section><button className="text-button" onClick={onExit}>← Inicio</button>
    <div className="market-heading"><h2>Auditoría Canal Moderno</h2><p>Registra frentes y precios por sala y consulta tus auditorías.</p></div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="form-actions"><button className="primary" onClick={() => { setEditing(null); setPage('editor'); }}>Nueva auditoría</button>
      {elevated && <button className="secondary" onClick={() => setPage('dashboard')}>Dashboard</button>}
      {user.role === 'ADMIN' && <button className="secondary" onClick={() => setPage('admin')}>Administrar catálogos</button>}</div>
    <MyAudits user={user} state={list} setState={setList} version={version} api={canal} searchHint="Cadena, sala o municipio" placeHeader="Sala" placeText={place} onOpen={a => { setEditing(a); setPage('editor'); }} onExpired={onExpired}/>
  </section>;
}
