import { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { reposicion as api } from '../api.js';
import { computeInventory } from './inventory.js';
import SaveDialog from '../SaveDialog.jsx';
import { INV_LABEL, GES_LABEL, dayText, emptyForm, emptyRow, fmt, fromApi, parsePrice, parseQuantity, toApi, validate } from './domain.js';
import '../canal/canal.css';
import './reposicion.css';

const failure = e => e.status === 401 ? 'La sesión venció. Vuelve a ingresar.' : e.status === 403 ? 'No tienes permiso para esta acción.' : e.status === 409 ? 'El registro cambió. Actualiza la consulta antes de continuar.' : e.status === 422 ? 'Revisa los campos y las opciones seleccionadas antes de continuar.' : 'No fue posible completar la acción. Inténtalo nuevamente.';
export const Badge = ({ kind, children }) => <span className={`rep-badge rep-${kind}`}>{children ?? kind}</span>;
export const InvBadge = ({ value }) => <Badge kind={value}>{INV_LABEL[value]}</Badge>;
export const GesBadge = ({ value }) => <Badge kind={value}>{GES_LABEL[value]}</Badge>;
const byName = (a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
const opt = list => list.map(e => <option key={e.id} value={e.id}>{e.name}</option>);
const productLabel = p => p.code ? `${p.code} – ${p.name}` : p.name;

function Field({ id, label, error, required, children, hint }) {
  return <div className="market-field"><label htmlFor={id}>{label}{required && <span aria-hidden="true"> *</span>}</label>{children}{hint && <p className="canal-hint" role="status">{hint}</p>}{error && <p className="field-error" role="alert">{error}</p>}</div>;
}
function Choice({ id, label, value, onChange, error, placeholder = 'Seleccionar', children, disabled, hint }) {
  return <Field id={id} label={label} error={error} required hint={hint}><select id={id} value={value} onChange={e => onChange(e.target.value)} disabled={disabled} aria-invalid={error ? true : undefined}><option value="">{placeholder}</option>{children}</select></Field>;
}

export default function RepForm({ record: initial, user, catalogs, onBack, onSaved, onExpired }) {
  const [record, setRecord] = useState(initial);
  const readonly = !!record && (record.status === 'ENVIADA' || record.createdBy !== user.id);
  const [form, setForm] = useState(() => initial ? fromApi(initial.data) : emptyForm());
  const [errors, setErrors] = useState(null), [files, setFiles] = useState([]), [busy, setBusy] = useState(false), [error, setError] = useState(''), [saved, setSaved] = useState(null);
  const submitKey = useRef(null), inFlight = useRef(false);
  useEffect(() => { if (record?.id) api.attachments(record.id).then(r => setFiles(r.items)).catch(e => setError(failure(e))); }, [record?.id]);
  const fail = e => { if (e.status === 401) onExpired(); else setError(failure(e)); };
  const set = patch => { setForm(f => ({ ...f, ...patch })); submitKey.current = null; };
  const setRow = (id, row) => set({ rows: form.rows.map(r => r.id === id ? row : r) });
  const products = useMemo(() => [...catalogs.products].sort(byName), [catalogs]);
  const params = useMemo(() => new Map(catalogs.params.map(p => [`${p.productId}:${p.departmentId}`, p])), [catalogs]);
  const provinces = catalogs.provinces.filter(p => p.departmentId === form.departmentId), municipalities = catalogs.municipalities.filter(m => m.provinceId === form.provinceId);
  const stores = catalogs.stores.filter(s => s.chainId === form.chainId && s.municipalityId === form.municipalityId).sort(byName);
  const used = new Set(form.rows.map(r => r.productId).filter(Boolean));

  async function persist() {
    const body = toApi(form); const response = record ? await api.update(record.id, record.version, body) : await api.create(body);
    setRecord(response.audit); submitKey.current = null; return response.audit;
  }
  async function save() {
    const e = validate(form, false); setErrors(e); if (e.count) return;
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError('');
    try { await persist(); setSaved('borrador'); onSaved(); } catch (err) { fail(err); } finally { inFlight.current = false; setBusy(false); }
  }
  async function send() {
    const e = validate(form, true); setErrors(e); if (e.count) return;
    if (inFlight.current) return;
    if (!window.confirm('Al enviar no podrás modificar este registro. ¿Deseas continuar?')) return;
    inFlight.current = true; setBusy(true); setError('');
    try {
      let current = record; if (!current || !submitKey.current) current = await persist();
      if (!submitKey.current) submitKey.current = crypto.randomUUID().replaceAll('-', '');
      const response = await api.submit(current.id, current.version, submitKey.current);
      setRecord(response.audit); setSaved('enviada'); onSaved();
    } catch (err) { fail(err); } finally { inFlight.current = false; setBusy(false); }
  }
  async function upload(ev) {
    const file = ev.target.files?.[0]; ev.target.value = ''; if (!file || !record) return; setBusy(true); setError('');
    try { const r = await api.upload(record.id, record.version, file); setRecord({ ...record, version: r.version }); setFiles([...files, r.attachment]); submitKey.current = null; } catch (err) { fail(err); } finally { setBusy(false); }
  }
  async function remove(id) {
    setBusy(true); setError('');
    try { const r = await api.removeAttachment(record.id, record.version, id); setRecord({ ...record, version: r.version }); setFiles(files.filter(f => f.id !== id)); submitKey.current = null; } catch (err) { fail(err); } finally { setBusy(false); }
  }

  // Reposición llama «registro» a lo que envía; la lista de destino conserva el título «Mis auditorías».
  const dialog = saved && <SaveDialog kind={saved} onContinue={() => setSaved(null)} onGoToList={onBack}
    title={saved === 'enviada' ? 'Registro enviado' : 'Borrador guardado'}
    message={saved === 'enviada' ? 'El registro quedó cerrado y aparece como Enviada en «Mis auditorías». Todos los productos inician en Pendiente.' : 'Puedes continuarlo desde «Mis auditorías» y enviarlo cuando esté completo.'}/>;
  if (readonly) return <>{dialog}<Detail record={record} files={files} onBack={onBack} catalogs={catalogs}/></>;
  const c = errors?.fields ?? {}, rowErrors = errors?.rows ?? {};
  const noStores = form.chainId && form.municipalityId && !stores.length;
  return <section className="canal-form"><button className="text-button" onClick={onBack}>← Volver a mis registros</button>
    <div className="market-heading"><h2>Reposición Canal Moderno</h2><p>{record ? 'Editando borrador guardado.' : 'Registra el inventario por sala. El estado se calcula al enviar.'}</p></div>
    {errors?.count > 0 && <p className="error" role="alert">{errors.count === 1 ? 'Revisa 1 campo marcado.' : `Revisa ${errors.count} campos marcados.`}</p>}
    <fieldset disabled={busy} className="market-panel"><legend>Datos de la visita</legend><div className="market-grid">
      <Field id="r-fecha" label="Fecha" required error={c.date}><input id="r-fecha" type="date" value={form.date} onChange={e => set({ date: e.target.value })}/></Field>
      <Choice id="r-dep" label="Departamento" value={form.departmentId} error={c.departmentId} onChange={v => set({ departmentId: v, provinceId: '', municipalityId: '', storeId: '' })}>{opt(catalogs.departments)}</Choice>
      <Choice id="r-prov" label="Provincia" value={form.provinceId} error={c.provinceId} onChange={v => set({ provinceId: v, municipalityId: '', storeId: '' })}>{opt(provinces)}</Choice>
      <Choice id="r-mun" label="Municipio" value={form.municipalityId} error={c.municipalityId} onChange={v => set({ municipalityId: v, storeId: '' })}>{opt(municipalities)}</Choice>
      <Choice id="r-cad" label="Cadena" value={form.chainId} error={c.chainId} onChange={v => set({ chainId: v, storeId: '' })}>{opt(catalogs.chains)}</Choice>
      <Choice id="r-sala" label="Sala" value={form.storeId} error={c.storeId} onChange={v => set({ storeId: v })} disabled={!form.chainId || !form.municipalityId}
        placeholder={!form.chainId || !form.municipalityId ? 'Elige cadena y municipio' : stores.length ? 'Seleccionar' : 'Sin salas disponibles'}
        hint={noStores ? 'No hay salas de esta cadena en este municipio. Cambia la cadena o el municipio, o pide a un administrador que agregue la sala.' : undefined}>{opt(stores)}</Choice>
    </div></fieldset>
    <fieldset disabled={busy} className="market-panel"><legend>Productos observados</legend>
      {c.rows && <p className="field-error" role="alert">{c.rows}</p>}
      {!products.length && <p className="canal-hint" role="status">No hay productos habilitados para Reposición. Un administrador debe configurarlos en «Parámetros de inventario».</p>}
      {form.rows.map((r, i) => <Row key={r.id} n={i + 1} row={r} products={products} used={used} errors={rowErrors[r.id] ?? {}} departmentId={form.departmentId} params={params} onChange={row => setRow(r.id, row)}
        onRemove={() => set({ rows: form.rows.length > 1 ? form.rows.filter(x => x.id !== r.id) : [emptyRow()] })}/>)}
      <button type="button" onClick={() => set({ rows: [...form.rows, emptyRow()] })}>+ Agregar producto</button>
    </fieldset>
    <fieldset disabled={busy} className="market-panel"><legend>Información complementaria</legend>
      <div className="market-field"><label htmlFor="r-notes">Observaciones (opcional)</label><textarea id="r-notes" rows="3" maxLength="4000" value={form.notes} onChange={e => set({ notes: e.target.value })}/></div>
      <p>Fotografías opcionales · PNG o JPEG · hasta 3 MB cada una (se eliminan los metadatos, incluida la ubicación).</p>
      {record ? <label className="market-field">Agregar fotografía<input type="file" accept="image/png,image/jpeg" onChange={upload}/></label> : <p>Guarda primero el borrador para adjuntar fotografías.</p>}
    </fieldset>
    {files.length > 0 && <div className="market-panel"><h3>Fotografías</h3>{files.map((f, i) => <p key={f.id}><a href={api.attachmentUrl(record.id, f.id)}>Descargar fotografía {i + 1}</a><button className="text-button" disabled={busy} onClick={() => remove(f.id)}>Quitar</button></p>)}</div>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="form-actions"><button className="secondary" disabled={busy} onClick={save}>Guardar borrador</button><button className="primary" disabled={busy} onClick={send}>Enviar registro</button></div>
    {dialog}
  </section>;
}

function Row({ n, row, products, used, errors, departmentId, params, onChange, onRemove }) {
  const product = products.find(p => p.id === row.productId), par = product && departmentId ? params.get(`${product.id}:${departmentId}`) : null;
  const packs = parseQuantity(row.packs), crates = parseQuantity(row.crates);
  const calc = product && departmentId && packs && crates !== null && crates !== '' && packs !== null ? computeInventory({ packs, crates, packsPerCrate: product.packsPerCrate, min: par?.min ?? null, max: par?.max ?? null }) : null;
  return <fieldset className="canal-row"><legend className="sr-only">Producto {n}</legend>
    <header><strong>Producto {n}</strong><button type="button" className="text-button" onClick={onRemove}><Trash2 size={14}/> Eliminar</button></header>
    <div className="rep-row-grid">
      <Field id={`${row.id}-p`} label="Producto" required error={errors.productId}><select id={`${row.id}-p`} value={row.productId} onChange={e => onChange({ ...row, productId: e.target.value })} aria-invalid={errors.productId ? true : undefined}>
        <option value="">Seleccionar</option>{products.map(p => <option key={p.id} value={p.id} disabled={used.has(p.id) && p.id !== row.productId}>{productLabel(p)}{used.has(p.id) && p.id !== row.productId ? ' — ya agregado' : ''}</option>)}</select></Field>
      <Field id={`${row.id}-pk`} label="Packs góndola" required error={errors.packs}><input id={`${row.id}-pk`} inputMode="decimal" value={row.packs} onChange={e => onChange({ ...row, packs: e.target.value })}/></Field>
      <Field id={`${row.id}-cr`} label="Jabas almacén" required error={errors.crates}><input id={`${row.id}-cr`} inputMode="decimal" value={row.crates} onChange={e => onChange({ ...row, crates: e.target.value })}/></Field>
      <Field id={`${row.id}-pr`} label="Precio (Bs)" error={errors.price}><input id={`${row.id}-pr`} inputMode="decimal" placeholder="Opcional" value={row.price} onChange={e => onChange({ ...row, price: e.target.value })}/></Field>
    </div>
    <div className="rep-calc" data-testid={`calc-${n}`}>
      <span>Packs por jaba: <b>{product ? fmt(product.packsPerCrate) : '—'}</b></span><span>Jabas góndola: <b>{calc ? fmt(calc.cratesShelf) : '—'}</b></span><span>Jabas totales: <b>{calc ? fmt(calc.total) : '—'}</b></span>
      <span>Mín / Máx: <b>{par ? `${fmt(par.min)} / ${fmt(par.max)}` : '—'}</b></span>
      <span className="rep-spacer">{!departmentId ? 'Selecciona el departamento' : product && !par ? <InvBadge value="SIN_PARAMETROS"/> : calc ? <InvBadge value={calc.inventory}/> : 'Ingresa las cantidades'}</span>
    </div>
  </fieldset>;
}

/** Registro enviado, o borrador de otra persona: solo lectura, con los valores congelados al enviar. */
function Detail({ record, files, onBack, catalogs }) {
  const s = record.snapshot, d = record.data, names = new Map((s?.products ?? []).map(p => [p.id, p]));
  const store = s?.store ?? catalogs.stores.find(x => x.id === d.storeId);
  return <section><button className="text-button" onClick={onBack}>← Volver a mis registros</button>
    <div className="market-heading"><h2>Detalle de reposición{s?.number ? ` ${s.number}` : ''}</h2><p>{record.status === 'ENVIADA' ? 'Enviado' : 'Borrador (solo lectura)'} · visita {dayText(d.visitDate)}{record.submittedAt && ` · enviado ${new Date(record.submittedAt).toLocaleString('es-BO')}`}{record.creatorName && ` · ${record.creatorName}`}</p></div>
    <div className="market-panel"><h3>Información general de la visita</h3><p>{store ? `${store.chain ?? ''}${store.chain ? ' · ' : ''}${store.name}` : 'Sin sala'}</p>{s?.store && <p>{store.municipality}, {store.province}, {store.department}</p>}<p>{d.notes || 'Sin observaciones.'}</p></div>
    <div className="market-panel"><h3>Productos observados</h3><div className="table-wrap rep-scroll"><table className="rep-lines"><thead><tr><th>Producto</th><th className="num">Packs góndola</th><th className="num">Jabas almacén</th><th className="num">Packs/jaba</th><th className="num">Jabas totales</th><th className="num">Mín / Máx</th><th>Inventario</th><th>Gestión</th><th className="num">Precio (Bs)</th></tr></thead>
      <tbody>{(d.items ?? []).map((i, n) => { const p = names.get(i.productId), m = record.management?.[i.productId]; return <tr key={n}><td>{p ? (p.code ? `${p.code} – ${p.name}` : p.name) : 'Producto'}</td><td className="num">{fmt(i.packs)}</td><td className="num">{fmt(i.crates)}</td><td className="num">{fmt(p?.packsPerCrate)}</td><td className="num">{fmt(p?.total)}</td><td className="num">{p?.min != null ? `${fmt(p.min)} / ${fmt(p.max)}` : '—'}</td><td>{p ? <InvBadge value={p.inventory}/> : '—'}</td><td>{record.status === 'ENVIADA' ? <GesBadge value={m?.state ?? 'PENDIENTE'}/> : '—'}</td><td className="num">{i.price ? fmt(i.price) : '—'}</td></tr>; })}</tbody></table></div></div>
    <div className="market-panel"><h3>Fotografías</h3>{files.length ? files.map((f, i) => <p key={f.id}><a href={api.attachmentUrl(record.id, f.id)}>Descargar fotografía {i + 1}</a></p>) : <p>Sin fotografías.</p>}</div>
  </section>;
}
