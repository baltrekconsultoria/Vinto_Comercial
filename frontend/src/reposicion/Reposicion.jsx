import { useEffect, useState } from 'react';
import { reposicion as api } from '../api.js';
import { CatalogAdminPanel } from '../Market.jsx';
import MyAudits, { emptyList } from '../MyAudits.jsx';
import RepForm from './RepForm.jsx';
import Seguimiento from './Seguimiento.jsx';
import Parametros from './Parametros.jsx';

const ADMIN_TYPES = ['chains', 'stores'];
const WORDS = { mine: 'Mis reposiciones', all: 'Reposiciones del módulo', one: 'reposición', many: 'reposiciones', author: 'Responsable' };
const place = a => a.place ? `${a.place.chain} · ${a.place.store} · ${a.place.municipality}` : 'Sin sala';

export default function Reposicion({ user, onExit, onExpired }) {
  const [page, setPage] = useState('list'), [catalogs, setCatalogs] = useState(null), [editing, setEditing] = useState(null), [error, setError] = useState(''), [list, setList] = useState(emptyList), [version, setVersion] = useState(0);
  const elevated = ['SUPERVISOR', 'ADMIN'].includes(user.role);
  async function refresh() {
    try { const c = await api.catalogs(); setCatalogs(c.catalogs); setVersion(v => v + 1); setError(''); }
    catch (e) { if (e.status === 401) onExpired(); else setError('No fue posible cargar los catálogos. Inténtalo nuevamente.'); }
  }
  useEffect(() => { refresh(); }, []);
  if (!catalogs) return <section><button className="text-button" onClick={onExit}>← Inicio</button>{error ? <p className="error" role="alert">{error}</p> : <p role="status">Cargando Reposición…</p>}</section>;
  const back = () => { setPage('list'); refresh(); };
  if (page === 'seguimiento') return <Seguimiento catalogs={catalogs} onBack={() => setPage('list')} onExpired={onExpired}/>;
  if (page === 'cadenas') return <CatalogAdminPanel types={ADMIN_TYPES} backLabel="← Volver a Reposición" purpose="las reposiciones" onBack={back} onChanged={refresh}/>;
  if (page === 'parametros') return <Parametros departments={catalogs.departments} onBack={back} onChanged={refresh} onExpired={onExpired}/>;
  if (page === 'editor') return <RepForm key={editing?.id ?? 'new'} record={editing} user={user} catalogs={catalogs} onBack={back} onSaved={refresh} onExpired={onExpired}/>;
  return <section><button className="text-button" onClick={onExit}>← Inicio</button>
    <div className="market-heading"><h2>Reposición Canal Moderno</h2><p>Registra el inventario de góndola y almacén por sala y consulta tus reposiciones.</p></div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="form-actions"><button className="primary" onClick={() => { setEditing(null); setPage('editor'); }}>Nueva reposición</button>
      {elevated && <button className="secondary" onClick={() => setPage('seguimiento')}>Control y seguimiento</button>}
      {user.role === 'ADMIN' && <button className="secondary" onClick={() => setPage('parametros')}>Parámetros de inventario</button>}
      {user.role === 'ADMIN' && <button className="secondary" onClick={() => setPage('cadenas')}>Cadenas y salas</button>}</div>
    <MyAudits words={WORDS} user={user} state={list} setState={setList} version={version} api={api} searchHint="Cadena, sala o municipio" placeHeader="Sala" placeText={place} onOpen={a => { setEditing(a); setPage('editor'); }} onExpired={onExpired}/>
  </section>;
}
