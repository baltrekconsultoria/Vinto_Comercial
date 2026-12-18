import { useEffect, useState } from 'react';
import { market, reposicion as api } from '../api.js';
import { fmt } from './domain.js';
import '../canal/canal.css';
import './reposicion.css';

const failure = e => e.status === 422 ? `Datos no válidos (${e.code ?? 'revisa los valores'}). El mínimo no puede superar al máximo y los números admiten hasta 2 decimales.` : e.status === 403 ? 'No tienes permiso.' : 'No fue posible guardar. Inténtalo nuevamente.';

/** Productos habilitados para Reposición: packs por jaba (divisor) y mínimo/máximo en jabas por departamento. */
export default function Parametros({ departments, onBack, onChanged, onExpired }) {
  const [items, setItems] = useState(null), [dep, setDep] = useState(departments[0]?.id ?? ''), [all, setAll] = useState([]), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({}), [add, setAdd] = useState({ productId: '', packs: '' });
  const report = e => { if (e.status === 401) onExpired(); else setError(failure(e)); };
  async function load() {
    try { setItems((await api.params()).items); let list = [], cursor = null; do { const p = await market.adminList('products', cursor); list = [...list, ...p.items]; cursor = p.nextCursor; } while (cursor); setAll(list.filter(p => p.active)); } catch (e) { report(e); }
  }
  useEffect(() => { load(); }, []);
  const run = async (fn, ok) => { setBusy(true); setError(''); setNotice(''); try { await fn(); await load(); onChanged?.(); setNotice(ok); } catch (e) { report(e); } finally { setBusy(false); } };
  const val = (id, k, base) => draft[`${id}:${k}`] ?? base ?? '';
  const edit = (id, k, v) => setDraft(d => ({ ...d, [`${id}:${k}`]: v }));
  const enabled = new Set((items ?? []).map(i => i.productId));
  return <section><button className="text-button" onClick={onBack}>← Volver a Reposición</button>
    <div className="market-heading"><h2>Parámetros de inventario</h2><p>Packs por jaba de cada producto y mínimo y máximo en jabas por departamento. Los registros ya enviados conservan los valores con que se enviaron.</p></div>
    {error && <p className="error" role="alert">{error}</p>}{notice && <p className="success" role="status">{notice}</p>}
    <fieldset disabled={busy} className="market-panel"><legend>Habilitar producto</legend><div className="rep-filters">
      <div className="market-field"><label htmlFor="a-prod">Producto</label><select id="a-prod" value={add.productId} onChange={e => setAdd({ ...add, productId: e.target.value })}><option value="">Seleccionar</option>{all.filter(p => !enabled.has(p.id)).map(p => <option key={p.id} value={p.id}>{p.code ? `${p.code} – ` : ''}{p.name}</option>)}</select></div>
      <div className="market-field"><label htmlFor="a-packs">Packs por jaba</label><input id="a-packs" inputMode="decimal" value={add.packs} onChange={e => setAdd({ ...add, packs: e.target.value })}/></div>
      <div className="market-field"><label>&nbsp;</label><button className="primary" disabled={!add.productId || !add.packs.trim()} onClick={() => run(async () => { await api.saveProduct(add.productId, { packsPerCrate: add.packs.trim().replace(',', '.') }); setAdd({ productId: '', packs: '' }); }, 'Producto habilitado.')}>Habilitar</button></div>
    </div></fieldset>
    <div className="market-field"><label htmlFor="a-dep">Departamento de los parámetros</label><select id="a-dep" value={dep} onChange={e => setDep(e.target.value)}>{departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
    {!items ? <p role="status">Cargando…</p> : <div className="table-wrap rep-scroll"><table className="rep-lines rep-params"><thead><tr><th>Producto</th><th>Packs por jaba</th><th>Mínimo (jabas)</th><th>Máximo (jabas)</th><th>Activo</th><th/></tr></thead>
      <tbody>{!items.length && <tr><td colSpan="6">No hay productos habilitados todavía.</td></tr>}
        {items.map(i => { const par = i.params.find(x => x.departmentId === dep); const id = i.productId;
          return <tr key={id}><td>{i.code ? `${i.code} – ` : ''}{i.name}<br/><small>{i.manufacturer} · {i.line}</small></td>
            <td><input aria-label={`Packs por jaba de ${i.name}`} inputMode="decimal" value={val(id, 'ppc', i.packsPerCrate && String(Number(i.packsPerCrate)))} onChange={e => edit(id, 'ppc', e.target.value)}/></td>
            <td><input aria-label={`Mínimo de ${i.name}`} inputMode="decimal" value={val(`${id}:${dep}`, 'min', par && String(Number(par.min)))} onChange={e => edit(`${id}:${dep}`, 'min', e.target.value)}/></td>
            <td><input aria-label={`Máximo de ${i.name}`} inputMode="decimal" value={val(`${id}:${dep}`, 'max', par && String(Number(par.max)))} onChange={e => edit(`${id}:${dep}`, 'max', e.target.value)}/></td>
            <td><input type="checkbox" aria-label={`Habilitado ${i.name}`} checked={i.active} onChange={e => run(() => api.saveProduct(id, { active: e.target.checked }), 'Producto actualizado.')}/></td>
            <td><button disabled={busy} onClick={() => run(async () => {
              const ppc = val(id, 'ppc', null).trim().replace(',', '.'); if (ppc && Number(ppc) !== Number(i.packsPerCrate)) await api.saveProduct(id, { packsPerCrate: ppc });
              const mn = val(`${id}:${dep}`, 'min', null).trim().replace(',', '.'), mx = val(`${id}:${dep}`, 'max', null).trim().replace(',', '.');
              if (mn !== '' && mx !== '') await api.saveParam(id, dep, { min: mn, max: mx }); setDraft(d => Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith(`${id}:`))));
            }, 'Parámetros guardados.')}>Guardar</button>{!par && <small> Sin parámetros en este departamento</small>}</td></tr>; })}</tbody></table></div>}
  </section>;
}
