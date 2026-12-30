import { useEffect, useRef, useState } from 'react';
import { ArrowDownUp } from 'lucide-react';
import { market } from './api.js';
import { PeriodField } from './legacy/audit-filters';
import { formatDay } from './legacy/calculations';
import './legacy/legacy.css';
import './annul.css';
import { STATUS_LABEL } from './annul.jsx';

export const emptyList = () => ({ filters: {}, order: 'desc', scope: 'mine', loaded: 0 });

const AUDIT_WORDS = { mine: 'Mis auditorías', all: 'Auditorías del módulo', one: 'auditoría', many: 'auditorías', author: 'Auditor' };

/** `state` vive en Mercado para conservar filtros y filas cargadas al volver del detalle. */
export default function MyAudits({ user, state, setState, version, onOpen, onExpired, api = market, searchHint = 'Establecimiento o municipio', placeHeader = 'Establecimiento', placeText = a => a.place ? `${a.place.name} · ${a.place.municipality}` : 'Sin establecimiento', words = AUDIT_WORDS }) {
  const elevated = ['SUPERVISOR', 'ADMIN'].includes(user.role);
  const { filters, order, scope } = state;
  const [result, setResult] = useState(null), [error, setError] = useState(''), [loadingMore, setLoadingMore] = useState(false);
  const [text, setText] = useState(filters.q ?? '');
  const request = useRef(0);
  const invalidRange = filters.desde && filters.hasta && filters.desde > filters.hasta;
  const params = () => ({ from: filters.desde, to: filters.hasta, status: filters.status, q: filters.q, order, scope: elevated ? scope : undefined });
  const report = e => { if (e.status === 401) onExpired(); else setError(`No fue posible cargar las ${words.many}. Inténtalo nuevamente.`); };
  useEffect(() => {
    const current = ++request.current; setError(''); setResult(null);
    (async () => {
      // Al volver del detalle se recargan tantas filas como había a la vista.
      let items = [], cursor = null, total = 0;
      do { const page = await api.list(cursor, params()); items = [...items, ...page.items]; cursor = page.nextCursor ?? null; total = page.total ?? items.length; } while (cursor && items.length < state.loaded);
      if (current === request.current) setResult({ items, cursor, total });
    })().catch(e => { if (current === request.current) report(e); });
  }, [filters.desde, filters.hasta, filters.status, filters.q, order, scope, version]);
  useEffect(() => {
    if (text === (filters.q ?? '')) return;
    const timer = setTimeout(() => change({ q: text || undefined }), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const change = patch => setState(s => ({ ...s, loaded: 0, filters: { ...s.filters, ...patch } }));
  async function loadMore() {
    const current = request.current; setLoadingMore(true);
    try {
      const page = await api.list(result.cursor, params());
      if (current !== request.current) return;
      const items = [...result.items, ...page.items.filter(x => !result.items.some(a => a.id === x.id))];
      setResult({ items, cursor: page.nextCursor ?? null, total: page.total ?? items.length });
      setState(s => ({ ...s, loaded: items.length })); setError('');
    } catch (e) { report(e); } finally { setLoadingMore(false); }
  }
  const active = Object.values(filters).some(Boolean);
  const showAuthor = elevated && scope === 'all';
  return <div className="market-panel my-audits">
    <h3>{showAuthor ? words.all : words.mine}</h3>
    <div className="lovable-view audit-filters" role="search" aria-label={`Filtros de ${words.many}`}>
      <PeriodField filters={filters} onChange={next => change({ desde: next.desde, hasta: next.hasta })}/>
      <div className="market-grid">
        <label className="market-field">Buscar<input type="search" maxLength={100} placeholder={searchHint} value={text} onChange={e => setText(e.target.value)}/></label>
        <label className="market-field">Estado<select value={filters.status ?? ''} onChange={e => change({ status: e.target.value || undefined })}><option value="">Todos (sin anulados)</option><option value="BORRADOR">Borrador</option><option value="ENVIADA">Enviada</option><option value="ANULADA">Anulado</option></select></label>
        {elevated && <label className="market-field">Alcance<select value={scope} onChange={e => setState(s => ({ ...s, loaded: 0, scope: e.target.value }))}><option value="mine">Solo las mías</option><option value="all">Todas las del módulo</option></select></label>}
      </div>
      <div className="form-actions">
        <button type="button" onClick={() => setState(s => ({ ...s, loaded: 0, order: s.order === 'asc' ? 'desc' : 'asc' }))}><ArrowDownUp size={15}/> {order === 'asc' ? 'Más antiguas primero' : 'Más recientes primero'}</button>
        {active && <button type="button" onClick={() => { setText(''); setState(s => ({ ...s, loaded: 0, filters: {} })); }}>Limpiar filtros</button>}
      </div>
    </div>
    {invalidRange && <p className="error" role="alert">La fecha «Desde» es posterior a la fecha «Hasta».</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {!result ? (!error && <p role="status">Cargando {words.many}…</p>) : <>
      <p className="catalog-count" role="status">Mostrando {result.items.length} de {result.total} {result.total === 1 ? words.one : words.many}</p>
      {result.items.length === 0 ? <p>{active ? `No hay ${words.many} con los filtros seleccionados.` : `Aún no hay ${words.many} registradas.`}</p> :
        <div className="table-wrap"><table className="stack-table"><thead><tr><th>Fecha de visita</th><th>{placeHeader}</th><th>Estado</th><th>Productos</th>{showAuthor && <th>{words.author}</th>}<th></th></tr></thead>
          <tbody>{result.items.map(a => <tr key={a.id}>
            <td data-label="Fecha de visita">{a.data.visitDate ? formatDay(a.data.visitDate) : '—'}</td>
            <td data-label={placeHeader}>{placeText(a)}</td>
            <td data-label="Estado">{a.status === 'ANULADA' ? <><span className="badge-annulled">{STATUS_LABEL.ANULADA}</span>{a.annulment?.reason && <span className="annulled-id"> Motivo: {a.annulment.reason}</span>}</> : STATUS_LABEL[a.status]}</td>
            <td data-label="Productos">{a.data.items?.length || 0}</td>
            {showAuthor && <td data-label={words.author}>{a.creatorName} ({a.creatorLogin})</td>}
            <td><button className="text-button" onClick={() => onOpen(a)}>{a.status === 'BORRADOR' && a.createdBy === user.id ? 'Continuar' : 'Ver'}</button></td>
          </tr>)}</tbody></table></div>}
      {result.cursor && <button className="secondary" disabled={loadingMore} onClick={loadMore}>{loadingMore ? 'Cargando…' : `Cargar más ${words.many}`}</button>}
    </>}
  </div>;
}
