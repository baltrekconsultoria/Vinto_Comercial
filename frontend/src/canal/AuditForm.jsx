import { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { canal } from '../api.js';
import SaveDialog from '../SaveDialog.jsx';
import { adaptAudit, buildCatalogs } from './adapt.js';
import { aFormulario, contarErrores, formularioVacio, interpretarFrentes, interpretarPrecio, nuevaFila, tieneErrores, validarParaBorrador, validarParaEnvio } from './domain/formularioAuditoria';
import { compararProductos, compararTexto, indexarCatalogos, municipiosDe, productosDe, provinciasDe, salasDe, seleccionables } from './domain/catalogos';
import { aISO, formatearFecha } from './domain/fechas';
import './canal.css';

const failure = e => e.code === 'INVALID_FORMAT' ? 'Un formato elegido ya no está disponible. Selecciona otro; el resto de los datos se conserva.' : e.status === 401 ? 'La sesión venció. Vuelve a ingresar.' : e.status === 403 ? 'No tienes permiso para esta acción.' : e.status === 409 ? 'El registro cambió. Actualiza la consulta antes de continuar.' : e.status === 422 ? 'Revisa los campos y las opciones seleccionadas antes de continuar.' : 'No fue posible completar la operación. Inténtalo nuevamente.';
const opt = list => list.map(e => <option key={e.id} value={e.id}>{e.nombre}</option>);

function Field({ id, label, error, required, children }) {
  return <div className="market-field"><label htmlFor={id}>{label}{required && <span aria-hidden="true"> *</span>}</label>{children}{error && <p className="field-error" role="alert">{error}</p>}</div>;
}
function Choice({ id, label, value, onChange, error, placeholder = 'Seleccionar', children, required = true, disabled, hint }) {
  return <Field id={id} label={label} error={error} required={required}><select id={id} value={value} onChange={e => onChange(e.target.value)} disabled={disabled} aria-invalid={error ? true : undefined}><option value="">{placeholder}</option>{children}</select>{hint && <p className="canal-hint" role="status">{hint}</p>}</Field>;
}

/** Datos de la pantalla → cuerpo que espera el servidor. El auditor es el usuario de la sesión. */
export function toApi(f) {
  return {
    visitDate: f.fecha, departmentId: f.departamentoId, provinceId: f.provinciaId, municipalityId: f.municipioId, chainId: f.cadenaId, storeId: f.salaId, notes: f.observaciones.trim(),
    items: f.productos.filter(r => r.productoId || r.formatoId || r.frentes.trim() || r.precio.trim()).map(r => {
      const fronts = interpretarFrentes(r.frentes), price = interpretarPrecio(r.precio);
      return { productId: r.productoId, formatId: r.formatoId, fronts: typeof fronts === 'number' ? String(fronts) : '', price: typeof price === 'number' ? String(price) : '' };
    }),
  };
}

export default function AuditForm({ record: initial, user, apiCatalogs, onBack, onSaved, onExpired }) {
  const catalogs = useMemo(() => buildCatalogs(apiCatalogs, []), [apiCatalogs]);
  const index = useMemo(() => indexarCatalogos(catalogs), [catalogs]);
  const [record, setRecord] = useState(initial);
  const readonly = !!record && (record.status === 'ENVIADA' || record.createdBy !== user.id);
  const [form, setForm] = useState(() => initial ? aFormulario(adaptAudit(initial), catalogs) : formularioVacio(aISO(new Date())));
  const [errors, setErrors] = useState(null), [files, setFiles] = useState([]), [busy, setBusy] = useState(false), [error, setError] = useState(''), [saved, setSaved] = useState(null);
  const submitKey = useRef(null), inFlight = useRef(false);
  useEffect(() => { if (record?.id) canal.attachments(record.id).then(r => setFiles(r.items)).catch(e => setError(failure(e))); }, [record?.id]);
  const fail = e => { if (e.status === 401) return onExpired(); setError(failure(e)); if (e.code === 'INVALID_FORMAT') onSaved(); };
  const set = patch => { setForm(f => ({ ...f, ...patch })); submitKey.current = null; };
  const place = patch => set(Object.fromEntries(Object.entries(patch)));
  const setRow = (id, row) => set({ productos: form.productos.map(r => r.id === id ? row : r) });
  const used = new Set(form.productos.map(r => r.productoId).filter(Boolean));

  async function persist() {
    const body = toApi(form);
    const response = record ? await canal.update(record.id, record.version, body) : await canal.create(body);
    setRecord(response.audit); submitKey.current = null; return response.audit;
  }
  async function save() {
    const e = validarParaBorrador(form); setErrors(e); if (tieneErrores(e)) return;
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError('');
    try { await persist(); setSaved('borrador'); onSaved(); } catch (err) { fail(err); } finally { inFlight.current = false; setBusy(false); }
  }
  async function send() {
    const e = validarParaEnvio(form, catalogs); setErrors(e); if (tieneErrores(e)) return;
    if (inFlight.current) return;
    if (!window.confirm('Al enviar no podrás modificar esta auditoría. ¿Deseas continuar?')) return;
    inFlight.current = true; setBusy(true); setError('');
    try {
      let current = record;
      if (!current || !submitKey.current) current = await persist();
      if (!submitKey.current) submitKey.current = crypto.randomUUID().replaceAll('-', '');
      const response = await canal.submit(current.id, current.version, submitKey.current);
      setRecord(response.audit); setSaved('enviada'); onSaved();
    } catch (err) { fail(err); } finally { inFlight.current = false; setBusy(false); }
  }
  async function upload(ev) {
    const file = ev.target.files?.[0]; ev.target.value = ''; if (!file || !record) return;
    setBusy(true); setError('');
    try { const r = await canal.upload(record.id, record.version, file); setRecord({ ...record, version: r.version }); setFiles([...files, r.attachment]); submitKey.current = null; } catch (err) { fail(err); } finally { setBusy(false); }
  }
  async function remove(id) {
    setBusy(true); setError('');
    try { const r = await canal.removeAttachment(record.id, record.version, id); setRecord({ ...record, version: r.version }); setFiles(files.filter(f => f.id !== id)); submitKey.current = null; } catch (err) { fail(err); } finally { setBusy(false); }
  }

  const dialog = saved && <SaveDialog kind={saved} onContinue={() => setSaved(null)} onGoToList={onBack}
    title={saved === 'enviada' ? 'Auditoría enviada' : 'Borrador guardado'}
    message={saved === 'enviada' ? 'La auditoría quedó cerrada y aparece como Enviada en «Mis auditorías».' : 'Puedes continuarlo desde «Mis auditorías» y enviarlo cuando esté completo.'}/>;
  if (record?.status === 'ENVIADA' || (record && readonly)) return <>{dialog}<Detail record={record} files={files} onBack={onBack} catalogs={catalogs}/></>;
  const c = errors?.campos ?? {}, rows = errors?.filas ?? {};
  const sala = form.salaId;
  const salasLista = seleccionables(salasDe(catalogs, form), sala);
  return <section className="canal-form"><button className="text-button" onClick={onBack}>← Volver a mis auditorías</button>
    <div className="market-heading"><h2>Auditoría de Canal Moderno</h2><p>{record ? 'Estado: Borrador' : 'Registra la visita a la sala y los frentes de cada producto.'}</p></div>
    {errors && tieneErrores(errors) && <p className="error" role="alert">{contarErrores(errors) === 1 ? 'Revisa 1 campo marcado.' : `Revisa ${contarErrores(errors)} campos marcados.`}</p>}
    <fieldset disabled={busy} className="market-panel"><legend>Datos de la visita</legend><div className="market-grid">
      <Field id="c-fecha" label="Fecha de auditoría" required error={c.fecha}><input id="c-fecha" type="date" value={form.fecha} onChange={e => set({ fecha: e.target.value })}/></Field>
      <Choice id="c-departamento" label="Departamento" value={form.departamentoId} error={c.departamentoId} onChange={v => place({ departamentoId: v, provinciaId: '', municipioId: '', salaId: '' })}>{opt(seleccionables(catalogs.departamentos, form.departamentoId))}</Choice>
      <Choice id="c-provincia" label="Provincia" value={form.provinciaId} error={c.provinciaId} onChange={v => place({ provinciaId: v, municipioId: '', salaId: '' })}>{opt(seleccionables(provinciasDe(catalogs, form.departamentoId), form.provinciaId))}</Choice>
      <Choice id="c-municipio" label="Municipio" value={form.municipioId} error={c.municipioId} onChange={v => place({ municipioId: v, salaId: '' })}>{opt(seleccionables(municipiosDe(catalogs, form), form.municipioId))}</Choice>
      <Choice id="c-cadena" label="Cadena" value={form.cadenaId} error={c.cadenaId} onChange={v => place({ cadenaId: v, salaId: '' })}>{opt(seleccionables(catalogs.cadenas, form.cadenaId))}</Choice>
      <Choice id="c-sala" label="Sala" value={sala} error={c.salaId} onChange={v => place({ salaId: v })} placeholder={!form.cadenaId || !form.municipioId ? 'Elige cadena y municipio' : salasLista.length ? 'Seleccionar' : 'Sin salas disponibles'} hint={form.cadenaId && form.municipioId && !salasLista.length ? 'No hay salas de esta cadena en este municipio. Cambia la cadena o el municipio, o pide a un administrador que agregue la sala.' : undefined} disabled={!form.cadenaId || !form.municipioId}>{opt(salasLista)}</Choice>
    </div></fieldset>
    <fieldset disabled={busy} className="market-panel"><legend>Productos observados</legend>
      {errors?.productos && <p className="field-error" role="alert">{errors.productos}</p>}
      {form.productos.map((fila, n) => <Row key={fila.id} n={n + 1} fila={fila} catalogs={catalogs} index={index} used={used} errors={rows[fila.id] ?? {}} onChange={r => setRow(fila.id, r)} onRemove={() => set({ productos: form.productos.filter(r => r.id !== fila.id) })}/>)}
      <button type="button" className="secondary" onClick={() => set({ productos: [...form.productos, nuevaFila()] })}>+ Agregar producto</button>
    </fieldset>
    <fieldset disabled={busy} className="market-panel"><legend>Información complementaria</legend>
      <label className="market-field">Observaciones (opcional)<textarea rows="3" maxLength={4000} value={form.observaciones} onChange={e => set({ observaciones: e.target.value })}/></label>
      <p>Fotografías opcionales · PNG o JPEG · hasta 3 MB cada una (se eliminan los metadatos, incluida la ubicación).</p>
      {record ? <label className="market-field">Agregar fotografía<input type="file" accept="image/png,image/jpeg" onChange={upload}/></label> : <p>Guarda primero el borrador para adjuntar fotografías.</p>}
    </fieldset>
    {files.length > 0 && <div className="market-panel"><h3>Fotografías</h3>{files.map((f, i) => <p key={f.id}><a href={canal.attachmentUrl(record.id, f.id)}>Descargar fotografía {i + 1}</a><button className="text-button" disabled={busy} onClick={() => remove(f.id)}>Quitar</button></p>)}</div>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="form-actions"><button className="secondary" disabled={busy} onClick={save}>Guardar borrador</button><button className="primary" disabled={busy} onClick={send}>Enviar auditoría</button></div>
    {dialog}
  </section>;
}

function sinProductos(catalogs, fila) {
  const f = catalogs.fabricantes.find(x => x.id === fila.fabricanteId)?.nombre, l = catalogs.lineas.find(x => x.id === fila.lineaId)?.nombre;
  if (f && l) return `No hay productos de ${f} en la línea ${l}. Cambia el fabricante o la línea.`;
  return 'No hay productos para esta selección. Cambia el fabricante o la línea.';
}

function Row({ n, fila, catalogs, index, used, errors, onChange, onRemove }) {
  // Al cambiar fabricante o línea se descarta el producto que deje de corresponder.
  const filter = patch => { const p = index.productos.get(fila.productoId); const next = { ...fila, ...patch }; onChange({ ...next, productoId: p && p.fabricanteId === next.fabricanteId && p.lineaId === next.lineaId ? fila.productoId : '' }); };
  const formats = seleccionables(catalogs.formatos, fila.formatoId);
  const inactive = formats.some(f => f.id === fila.formatoId && !f.activo);
  const pick = id => { const p = index.productos.get(id); onChange({ ...fila, productoId: id, fabricanteId: p?.fabricanteId ?? fila.fabricanteId, lineaId: p?.lineaId ?? fila.lineaId }); };
  const products = seleccionables(productosDe(catalogs, fila), fila.productoId).sort(compararProductos(index));
  const makers = seleccionables(catalogs.fabricantes, fila.fabricanteId).sort((a, b) => Number(b.esVinto) - Number(a.esVinto) || compararTexto(a.nombre, b.nombre));
  return <fieldset className="canal-row"><legend className="sr-only">Producto {n}</legend>
    <header><strong>Producto {n}</strong><button type="button" className="text-button" onClick={onRemove}><Trash2 size={14}/> Eliminar</button></header>
    <div className="canal-row-grid">
      <Choice id={`${fila.id}-f`} label="Fabricante" value={fila.fabricanteId} error={errors.fabricanteId} onChange={v => filter({ fabricanteId: v })}>{opt(makers)}</Choice>
      <Choice id={`${fila.id}-l`} label="Línea" value={fila.lineaId} error={errors.lineaId} onChange={v => filter({ lineaId: v })}>{opt(seleccionables(catalogs.lineas, fila.lineaId))}</Choice>
      <Choice id={`${fila.id}-p`} label="Producto" value={fila.productoId} error={errors.productoId} onChange={pick} placeholder={products.length ? 'Seleccionar' : 'Sin productos'} hint={products.length ? undefined : sinProductos(catalogs, fila)}>{products.map(p => <option key={p.id} value={p.id} disabled={used.has(p.id) && p.id !== fila.productoId}>{used.has(p.id) && p.id !== fila.productoId ? `${p.nombre} — ya agregado` : p.nombre}</option>)}</Choice>
      <Choice id={`${fila.id}-fo`} label="Formato" value={fila.formatoId} error={errors.formatoId} onChange={v => onChange({ ...fila, formatoId: v })} placeholder={formats.length ? 'Seleccionar' : 'Sin formatos'}
        hint={inactive ? 'Este formato fue desactivado. El borrador lo conserva, pero para enviar elige otro.' : formats.length ? undefined : 'No hay formatos activos. Pide a un administrador que los agregue en «Formatos».'}>
        {formats.map(f => <option key={f.id} value={f.id}>{f.activo ? f.nombre : `${f.nombre} (desactivado)`}</option>)}</Choice>
      <Field id={`${fila.id}-pr`} label="Precio (Bs)" error={errors.precio}><input id={`${fila.id}-pr`} inputMode="decimal" placeholder="Opcional" value={fila.precio} onChange={e => onChange({ ...fila, precio: e.target.value })}/></Field>
      <Field id={`${fila.id}-fr`} label="Frentes" required error={errors.frentes}><input id={`${fila.id}-fr`} inputMode="numeric" placeholder="0 = sin exhibición" value={fila.frentes} onChange={e => onChange({ ...fila, frentes: e.target.value })}/></Field>
    </div></fieldset>;
}

/** Auditoría enviada, o borrador de otra persona: solo lectura, con los nombres congelados al enviar. */
function Detail({ record, files, onBack, catalogs }) {
  const s = record.snapshot, d = record.data, names = new Map((s?.products ?? []).map(p => [p.id, p]));
  const sentTimes = record.submittedAt ? new Date(record.submittedAt).toLocaleString('es-BO') : null;
  const store = s?.store, indexAll = indexarCatalogos(catalogs);
  // Enviada: solo el nombre congelado al enviar (las anteriores a este campo no tienen). Borrador: el del catálogo.
  const format = i => {
    if (record.status === 'ENVIADA') return names.get(i.productId)?.format ?? 'Sin formato';
    const f = indexAll.formatos.get(i.formatId);
    return f ? (f.activo ? f.nombre : `${f.nombre} (desactivado)`) : 'Sin formato';
  };
  return <section><button className="text-button" onClick={onBack}>← Volver a mis auditorías</button>
    <div className="market-heading"><h2>Detalle de auditoría</h2><p>{record.status === 'ENVIADA' ? 'Enviada' : 'Borrador (solo lectura)'} · visita {d.visitDate ? formatearFecha(d.visitDate) : '—'}{sentTimes && ` · enviada ${sentTimes}`}{record.creatorName && ` · ${record.creatorName}`}</p></div>
    <div className="market-panel"><h3>Información general de la visita</h3>
      <p>{store ? `${store.chain} · ${store.name}` : (indexAll.salas.get(d.storeId)?.nombre ?? 'Sin sala')}</p>
      {store && <p>{store.municipality}, {store.province}, {store.department}</p>}
      <p>{d.notes || 'Sin observaciones.'}</p></div>
    <div className="market-panel"><h3>Productos observados</h3><div className="table-wrap"><table className="stack-table"><thead><tr><th>Producto</th><th>Fabricante</th><th>Línea</th><th>Formato</th><th>Frentes</th><th>Precio (Bs)</th></tr></thead>
      <tbody>{(d.items ?? []).map((i, n) => { const p = names.get(i.productId) ?? indexAll.productos.get(i.productId); return <tr key={n}><td data-label="Producto">{p?.name ?? p?.nombre ?? 'Producto'}</td><td data-label="Fabricante">{p?.manufacturer ?? indexAll.fabricantes.get(p?.fabricanteId)?.nombre ?? '—'}</td><td data-label="Línea">{p?.line ?? indexAll.lineas.get(p?.lineaId)?.nombre ?? '—'}</td><td data-label="Formato">{format(i)}</td><td data-label="Frentes">{i.fronts === '' || i.fronts == null ? '—' : i.fronts}</td><td data-label="Precio (Bs)">{i.price ? i.price.replace('.', ',') : 'Sin dato'}</td></tr>; })}</tbody></table></div></div>
    <div className="market-panel"><h3>Fotografías</h3>{files.length ? files.map((f, i) => <p key={f.id}><a href={canal.attachmentUrl(record.id, f.id)}>Descargar fotografía {i + 1}</a></p>) : <p>Sin fotografías.</p>}</div>
  </section>;
}
