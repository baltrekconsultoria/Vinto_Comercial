import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { reposicion as api } from '../api.js';
import { ESTADOS_GESTION, GES_LABEL, INV_LABEL, dayText, fmt, timeLaPaz, weekLaPaz } from './domain.js';
import { GesBadge, InvBadge } from './RepForm.jsx';
import '../canal/canal.css';
import './reposicion.css';

const failure = e => e.status === 403 ? 'No tienes permiso para cambiar la gestión.' : e.status === 409 ? 'Otra persona cambió este producto. Se actualizó la lista; vuelve a intentarlo.' : 'No fue posible completar la acción. Inténtalo nuevamente.';
const lineKey = (a, p) => `${a}:${p}`;
const plain = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export default function Seguimiento({ catalogs, onBack, onExpired }) {
  const [filters, setFilters] = useState(() => ({ ...weekLaPaz(), department: '', chain: '', store: '', inv: '', ges: '', q: '' }));
  const [audits, setAudits] = useState(null), [cursor, setCursor] = useState(null), [total, setTotal] = useState(0), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(new Set()), [sel, setSel] = useState(new Set()), [detail, setDetail] = useState(null), [history, setHistory] = useState({});
  const [bulkState, setBulkState] = useState('EN_GESTION'), [bulkNote, setBulkNote] = useState('');
  const request = useRef(0);
  const report = e => { if (e.status === 401) onExpired(); else setError(failure(e)); };
  const f = patch => setFilters(x => ({ ...x, ...patch }));
  const invalid = filters.from && filters.to && filters.from > filters.to;
  const query = () => ({ status: 'ENVIADA', order: 'desc', from: filters.from, to: filters.to, department: filters.department, chain: filters.chain, store: filters.store });

  async function load(more = false) {
    const current = ++request.current; setError('');
    try {
      const page = await api.list(more ? cursor : null, query());
      if (current !== request.current) return;
      setAudits(a => more ? [...(a ?? []), ...page.items] : page.items); setCursor(page.nextCursor ?? null); setTotal(page.total ?? page.items.length);
    } catch (e) { if (current === request.current) report(e); }
  }
  useEffect(() => { if (invalid) return; setAudits(null); setSel(new Set()); load(); }, [filters.from, filters.to, filters.department, filters.chain, filters.store]);

  const stateOf = (a, productId) => a.management?.[productId]?.state ?? 'PENDIENTE';
  const visibleLines = a => (a.snapshot?.products ?? []).filter(p => (!filters.inv || p.inventory === filters.inv) && (!filters.ges || stateOf(a, p.id) === filters.ges)
    && (!filters.q.trim() || plain(`${a.snapshot.number} ${p.code ?? ''} ${p.name}`).includes(plain(filters.q.trim()))));
  const shown = useMemo(() => (audits ?? []).filter(a => visibleLines(a).length), [audits, filters.inv, filters.ges, filters.q]);
  const stores = catalogs.stores.filter(s => !filters.chain || s.chainId === filters.chain);
  const storeName = a => a.snapshot?.store?.name ?? '—', chainName = a => a.snapshot?.store?.chain ?? '—';
  // Solo el departamento congelado al enviar: no se deduce de la cadena ni de la sala.
  const departmentName = a => a.snapshot?.store?.department || 'Sin dato';

  async function refreshAudits(ids) {
    const fresh = await Promise.all([...new Set(ids)].map(id => api.get(id).then(r => r.audit)));
    const byId = new Map(fresh.map(a => [a.id, a])); setAudits(list => list.map(a => byId.has(a.id) ? { ...byId.get(a.id), creatorLogin: a.creatorLogin, place: a.place } : a).filter(a => a.status === 'ENVIADA'));
    // Un registro anulado mientras tanto sale de la lista y de la selección.
    const gone = fresh.filter(a => a.status !== 'ENVIADA').map(a => `${a.id}:`); if (gone.length) setSel(s => new Set([...s].filter(k => !gone.some(prefix => k.startsWith(prefix))))); setHistory(h => Object.fromEntries(Object.entries(h).filter(([id]) => !byId.has(id))));
  }
  async function change(items, state, note) {
    setBusy(true); setError(''); setNotice('');
    try {
      const body = { state, items: items.map(([a, p]) => ({ auditId: a.id, productId: p, seq: a.management?.[p]?.seq ?? 0 })) }; if (note) body.note = note;
      const r = await api.changeManagement(body, crypto.randomUUID().replaceAll('-', ''));
      await refreshAudits(items.map(([a]) => a.id)); setNotice(r.changed ? `${r.changed} producto(s) actualizados a ${GES_LABEL[state]}.` : 'Sin cambios.'); return true;
    } catch (e) { if (e.status === 409) await refreshAudits(items.map(([a]) => a.id)).catch(() => {}); report(e); return false; } finally { setBusy(false); }
  }
  async function applyBulk() {
    const items = [...sel].map(k => { const [a, p] = k.split(':'); return [audits.find(x => x.id === a), p]; }).filter(([a]) => a);
    if (await change(items, bulkState, bulkNote.trim())) { setSel(new Set()); setBulkNote(''); }
  }
  async function showDetail(a, p) {
    const k = lineKey(a.id, p); setDetail(d => d === k ? null : k);
    if (!history[a.id]) try { setHistory(h => ({ ...h, [a.id]: null })); const r = await api.history(a.id); setHistory(h => ({ ...h, [a.id]: r.items })); } catch (e) { report(e); }
  }
  const toggle = id => setOpen(s => { const x = new Set(s); x.has(id) ? x.delete(id) : x.add(id); return x; });
  const toggleSel = (keys, on) => setSel(s => { const x = new Set(s); keys.forEach(k => on ? x.add(k) : x.delete(k)); return x; });

  return <section><button className="text-button" onClick={onBack}>← Volver a Reposición</button>
    <div className="market-heading"><h2>Control y seguimiento</h2><p>Registros enviados del {dayText(filters.from)} al {dayText(filters.to)}. Solo supervisión y administración cambian la gestión.</p></div>
    <div className="rep-filters market-panel">
      <div className="market-field"><label htmlFor="s-desde">Desde</label><input id="s-desde" type="date" value={filters.from} onChange={e => f({ from: e.target.value })}/></div>
      <div className="market-field"><label htmlFor="s-hasta">Hasta</label><input id="s-hasta" type="date" value={filters.to} onChange={e => f({ to: e.target.value })}/></div>
      <div className="market-field"><label htmlFor="s-dep">Departamento</label><select id="s-dep" value={filters.department} onChange={e => f({ department: e.target.value })}><option value="">Todos</option>{catalogs.departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
      <div className="market-field"><label htmlFor="s-cad">Cadena</label><select id="s-cad" value={filters.chain} onChange={e => f({ chain: e.target.value, store: '' })}><option value="">Todas</option>{catalogs.chains.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
      <div className="market-field"><label htmlFor="s-sala">Sala</label><select id="s-sala" value={filters.store} onChange={e => f({ store: e.target.value })}><option value="">Todas</option>{stores.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
      <div className="market-field"><label htmlFor="s-inv">Inventario</label><select id="s-inv" value={filters.inv} onChange={e => f({ inv: e.target.value })}><option value="">Todos</option>{Object.entries(INV_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      <div className="market-field"><label htmlFor="s-ges">Gestión</label><select id="s-ges" value={filters.ges} onChange={e => f({ ges: e.target.value })}><option value="">Todos</option>{ESTADOS_GESTION.map(k => <option key={k} value={k}>{GES_LABEL[k]}</option>)}</select></div>
      <div className="market-field"><label htmlFor="s-q">Buscar</label><input id="s-q" placeholder="Producto o N.º" value={filters.q} onChange={e => f({ q: e.target.value })}/></div>
    </div>
    {invalid && <p className="error" role="alert">La fecha «Desde» no puede ser posterior a «Hasta».</p>}
    {error && <p className="error" role="alert">{error}</p>}{notice && <p className="success" role="status">{notice}</p>}
    {sel.size > 0 && <div className="rep-bulk"><strong>{sel.size} seleccionado(s)</strong>
      <div className="market-field"><label htmlFor="b-est">Nuevo estado de gestión</label><select id="b-est" value={bulkState} onChange={e => setBulkState(e.target.value)}>{ESTADOS_GESTION.map(k => <option key={k} value={k}>{GES_LABEL[k]}</option>)}</select></div>
      <div className="market-field"><label htmlFor="b-nota">Observación (opcional)</label><input id="b-nota" maxLength="1000" value={bulkNote} onChange={e => setBulkNote(e.target.value)}/></div>
      <button className="primary" disabled={busy} onClick={applyBulk}>Aplicar a seleccionados</button><button className="secondary" disabled={busy} onClick={() => setSel(new Set())}>Cancelar</button></div>}
    {!audits && !error && !invalid && <p role="status">Cargando registros…</p>}
    {audits && <div className="table-wrap rep-scroll"><table className="rep-lines rep-main"><thead><tr><th/><th>Registro</th><th>Fecha y hora</th><th>Departamento</th><th>Cadena</th><th>Sala</th><th>Responsable</th><th className="num" title="Productos">Prod.</th><th className="num" title="Críticos">Crít.</th><th className="num" title="Bajos">Bajos</th><th className="num" title="Suficientes">Sufic.</th><th className="num" title="Pendientes de gestión">Pend.</th></tr></thead>
      <tbody>{!shown.length && <tr><td colSpan="12">No hay registros enviados para los filtros seleccionados.</td></tr>}
        {shown.map(a => { const all = a.snapshot.products, lines = visibleLines(a), isOpen = open.has(a.id), keys = lines.map(p => lineKey(a.id, p.id)); const count = fn => all.filter(fn).length;
          return <Fragment key={a.id}>
            <tr className="rep-audit-row" onClick={() => toggle(a.id)}><td>{isOpen ? '▾' : '▸'}</td><td><button className="text-button" aria-expanded={isOpen} aria-label={`Productos de ${a.snapshot.number}`} onClick={e => { e.stopPropagation(); toggle(a.id); }}>{a.snapshot.number}</button></td>
              <td data-label="Fecha y hora">{dayText(a.data.visitDate)} {a.submittedAt ? timeLaPaz(a.submittedAt) : ''}</td><td data-label="Departamento">{departmentName(a)}</td><td data-label="Cadena">{chainName(a)}</td><td data-label="Sala">{storeName(a)}</td><td data-label="Responsable">{a.creatorName ?? '—'}</td><td data-label="Productos" className="num">{all.length}</td>
              <td data-label="Críticos" className="num">{count(p => p.inventory === 'CRITICO')}</td><td data-label="Bajos" className="num">{count(p => p.inventory === 'BAJO')}</td><td data-label="Suficientes" className="num">{count(p => p.inventory === 'SUFICIENTE')}</td><td data-label="Pendientes" className="num">{count(p => stateOf(a, p.id) === 'PENDIENTE')}</td></tr>
            {isOpen && <tr><td/><td colSpan="11">
              {a.data.notes && <p>Observaciones: {a.data.notes}</p>}
              <table className="rep-lines"><thead><tr><th><input type="checkbox" aria-label={`Seleccionar todos los productos de ${a.snapshot.number}`} checked={keys.length > 0 && keys.every(k => sel.has(k))} onChange={e => toggleSel(keys, e.target.checked)}/></th><th>Producto</th><th className="num">Packs</th><th className="num">Jabas alm.</th><th className="num">Jabas total</th><th>Inventario</th><th>Gestión</th><th>Observación</th></tr></thead>
                <tbody>{lines.map(p => { const k = lineKey(a.id, p.id), m = a.management?.[p.id], item = a.data.items.find(i => i.productId === p.id);
                  return <Fragment key={p.id}><tr>
                    <td><input type="checkbox" aria-label={`Seleccionar ${p.code ?? p.name}`} checked={sel.has(k)} onChange={e => toggleSel([k], e.target.checked)}/></td>
                    <td>{p.code ? `${p.code} – ${p.name}` : p.name}</td><td className="num">{fmt(item?.packs)}</td><td className="num">{fmt(item?.crates)}</td><td className="num"><b>{fmt(p.total)}</b></td><td><InvBadge value={p.inventory}/></td>
                    <td><select aria-label={`Estado de gestión ${p.code ?? p.name}`} disabled={busy} value={stateOf(a, p.id)} onChange={e => change([[a, p.id]], e.target.value)}>{ESTADOS_GESTION.map(s => <option key={s} value={s}>{GES_LABEL[s]}</option>)}</select></td>
                    <td>{m?.note ?? '—'} <button className="text-button" onClick={() => showDetail(a, p.id)}>{detail === k ? 'Ocultar' : 'Detalle'}</button></td></tr>
                    {detail === k && <tr><td/><td colSpan="7"><Detail a={a} p={p} item={item} m={m} history={history[a.id]} busy={busy} onNote={note => change([[a, p.id]], stateOf(a, p.id), note)}/></td></tr>}</Fragment>; })}</tbody></table>
            </td></tr>}
          </Fragment>; })}</tbody></table></div>}
    {audits && <p>{shown.length} registro(s) mostrados de {total} en el período{cursor && <> · <button className="text-button" onClick={() => load(true)}>Cargar más</button></>}.</p>}
  </section>;
}

function Detail({ a, p, item, m, history, busy, onNote }) {
  const [note, setNote] = useState(m?.note ?? '');
  const events = (history ?? []).filter(h => h.productId === p.id).sort((x, y) => y.seq - x.seq);
  return <div className="market-panel"><div className="rep-detail">
    <dl className="rep-dl"><dt>Packs por jaba</dt><dd>{fmt(p.packsPerCrate)}</dd><dt>Jabas en góndola</dt><dd>{fmt(p.cratesShelf)}</dd><dt>Mínimo / máximo (jabas)</dt><dd>{p.min != null ? `${fmt(p.min)} / ${fmt(p.max)}` : '—'}</dd><dt>Precio consumidor</dt><dd>{item?.price ? `Bs ${fmt(item.price)}` : '—'}</dd></dl>
    <div className="market-field"><label htmlFor={`n-${a.id}-${p.id}`}>Observación de gestión</label><textarea id={`n-${a.id}-${p.id}`} rows="2" maxLength="1000" value={note} onChange={e => setNote(e.target.value)}/>
      <button disabled={busy || !note.trim() || note.trim() === (m?.note ?? '')} onClick={() => onNote(note.trim())}>Guardar observación</button></div>
    <div><strong>Historial de gestión</strong>{history === null || history === undefined ? <p>Cargando…</p> : events.length === 0 ? <p>Sin cambios: Pendiente desde el envío.</p> : <ul className="rep-history">{events.map(h => <li key={h.id}>{new Date(h.at).toLocaleString('es-BO')} · <GesBadge value={h.from}/> → <GesBadge value={h.to}/> · {h.byName}{h.note && <em> «{h.note}»</em>}</li>)}</ul>}</div>
  </div></div>;
}
