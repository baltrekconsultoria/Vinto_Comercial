import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Info, RotateCcw } from 'lucide-react';
import { canal } from '../api.js';
import { adaptAudit, buildCatalogs, loadSentAudits } from './adapt.js';
import { indexarCatalogos, limpiarDependientes, municipiosDe, provinciasDe, salasDe } from './domain/catalogos';
import { aISO, agruparPorSemana, desplazarPeriodo, diaCorto, diaMes, esFechaISO, etiquetaPeriodo, fechasDelPeriodo, formatearFecha } from './domain/fechas';
import { calcularResumen, consolidarObservaciones, construirMatriz, filtrarAuditoriasEnviadas } from './domain/frentes';
import { consolidarPrecios, ultimosPreciosPorSala } from './domain/precios';
import { formatearBs, formatearEntero, formatearPorcentaje, formatearPromedio } from './domain/formato';
import './canal.css';

const VISTAS = [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes']];
// «Presentación» del original requiere un atributo que Comercial aún no tiene en el catálogo de productos.
const AGRUPACIONES = [['producto', 'Producto'], ['fabricante', 'Fabricante'], ['linea', 'Línea']];
const TITULOS = { producto: 'Producto', fabricante: 'Fabricante', linea: 'Línea' };
const empty = { departamentoId: '', provinciaId: '', municipioId: '', cadenaId: '', salaId: '' };

const Segmented = ({ label, value, options, onChange }) => <div className="canal-segmented" role="group" aria-label={label}>{options.map(([v, text]) => <button type="button" key={v} aria-pressed={value === v} className={value === v ? 'selected' : ''} onClick={() => onChange(v)}>{text}</button>)}</div>;
const Pick = ({ label, value, onChange, options, all }) => <label className="market-field">{label}<select value={value} onChange={e => onChange(e.target.value)}><option value="">{all}</option>{options.map(o => <option key={o.id} value={o.id}>{o.nombre}</option>)}</select></label>;
const VintoBadge = () => <span className="canal-badge">Vinto</span>;

export default function Dashboard({ onBack, onExpired }) {
  const [data, setData] = useState(null), [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    Promise.all([canal.catalogs(), loadSentAudits(canal)]).then(([c, audits]) => { if (live) setData({ catalogs: buildCatalogs(c.catalogs, audits), audits: audits.map(adaptAudit) }); })
      .catch(e => { if (!live) return; if (e.status === 401) onExpired(); else setError(e.message === 'LIMITE_DE_AUDITORIAS' ? 'Hay más auditorías enviadas de las que este tablero puede cargar. Acota el período con el administrador del sistema.' : e.status === 403 ? 'El tablero está disponible para supervisores y administradores.' : 'No fue posible cargar el tablero. Inténtalo nuevamente.'); });
    return () => { live = false; };
  }, []);
  return <section className="canal-dashboard"><button className="text-button" onClick={onBack}>← Volver a Canal Moderno</button>
    <div className="market-heading"><h2>Dashboard</h2><p>Análisis de frentes y precios a partir de las auditorías enviadas. Los borradores no se contabilizan.</p></div>
    {error && <p className="error" role="alert">{error}</p>}
    {!data ? (!error && <p role="status">Cargando…</p>) : <Content catalogs={data.catalogs} audits={data.audits}/>}
  </section>;
}

function Content({ catalogs, audits }) {
  const last = useMemo(() => audits.reduce((max, a) => a.estado === 'enviada' && a.fecha > max ? a.fecha : max, '') || aISO(new Date()), [audits]);
  const [vista, setVista] = useState('semana'), [fechaElegida, setFecha] = useState(''), [agrupacion, setAgrupacion] = useState('producto'), [place, setPlace] = useState(empty), [auditorId, setAuditor] = useState('');
  const fecha = esFechaISO(fechaElegida) ? fechaElegida : last;
  const change = patch => setPlace(p => limpiarDependientes({ ...p, ...patch }, catalogs));
  const fechas = useMemo(() => fechasDelPeriodo(vista, fecha), [vista, fecha]);
  const { resumen, filas, precios, indice } = useMemo(() => {
    const filtradas = filtrarAuditoriasEnviadas(audits, { ...place, auditorId, desde: fechas[0] ?? '', hasta: fechas.at(-1) ?? '' });
    const observaciones = consolidarObservaciones(filtradas);
    return { resumen: calcularResumen(filtradas, observaciones, catalogs), filas: construirMatriz(observaciones, fechas, agrupacion, catalogs), precios: consolidarPrecios(ultimosPreciosPorSala(filtradas), catalogs), indice: indexarCatalogos(catalogs) };
  }, [audits, catalogs, place, auditorId, fechas, agrupacion]);
  const filtered = !!auditorId || Object.values(place).some(Boolean);
  return <div className="canal-stack">
    <div className="market-panel">
      <div className="canal-toolbar">
        <Segmented label="Período" value={vista} options={VISTAS} onChange={v => { setVista(v); setFecha(fecha); }}/>
        <button type="button" aria-label="Período anterior" onClick={() => setFecha(desplazarPeriodo(vista, fecha, -1))}><ChevronLeft size={16}/></button>
        <button type="button" aria-label="Período siguiente" onClick={() => setFecha(desplazarPeriodo(vista, fecha, 1))}><ChevronRight size={16}/></button>
        <input type="date" aria-label="Ir a una fecha" value={fecha} onChange={e => setFecha(e.target.value)}/>
        <strong data-testid="etiqueta-periodo">{etiquetaPeriodo(vista, fecha)}</strong>
        {filtered && <button type="button" className="text-button" onClick={() => { setPlace(empty); setAuditor(''); }}><RotateCcw size={14}/> Limpiar filtros</button>}
      </div>
      <div className="market-grid">
        <Pick label="Departamento" value={place.departamentoId} onChange={v => change({ departamentoId: v })} options={catalogs.departamentos} all="Todos"/>
        <Pick label="Provincia" value={place.provinciaId} onChange={v => change({ provinciaId: v })} options={provinciasDe(catalogs, place.departamentoId)} all="Todas"/>
        <Pick label="Municipio" value={place.municipioId} onChange={v => change({ municipioId: v })} options={municipiosDe(catalogs, place)} all="Todos"/>
        <Pick label="Cadena" value={place.cadenaId} onChange={v => change({ cadenaId: v })} options={catalogs.cadenas} all="Todas las cadenas"/>
        <Pick label="Sala" value={place.salaId} onChange={v => change({ salaId: v })} options={salasDe(catalogs, place)} all="Todas las salas"/>
        <Pick label="Auditor" value={auditorId} onChange={setAuditor} options={catalogs.auditores} all="Todos"/>
      </div>
    </div>
    <div className="canal-cards">{[
      ['auditorias', 'Auditorías realizadas', formatearEntero(resumen.auditorias), 'Enviadas en el período'],
      ['salas', 'Salas auditadas', formatearEntero(resumen.salas), 'Salas distintas'],
      ['frentes', 'Frentes observados', formatearEntero(resumen.frentes), 'Suma de observaciones del período'],
      ['participacion', 'Participación de Papelera Vinto', formatearPorcentaje(resumen.participacionVinto), resumen.participacionVinto === null ? 'Sin frentes observados' : `${formatearEntero(resumen.frentesVinto)} de ${formatearEntero(resumen.frentes)} frentes. No es cuota de mercado.`],
    ].map(([id, title, value, note]) => <div className="canal-card" key={id} data-testid={`tarjeta-${id}`}><small>{title}</small><strong>{value}</strong><span>{note}</span></div>)}</div>
    <div className="market-panel">
      <div className="canal-toolbar"><div><h3>Matriz de frentes por día</h3><p className="canal-note">«—» sin observación · «0» cero frentes registrados</p></div><Segmented label="Agrupar por" value={agrupacion} options={AGRUPACIONES} onChange={setAgrupacion}/></div>
      <Matrix filas={filas} fechas={fechas} agrupacion={agrupacion}/>
      <p className="canal-note"><Info size={13}/> Los totales del período corresponden a la suma de observaciones diarias, no al número de frentes físicamente existentes en una fecha única. El promedio divide el total entre los días con registro.</p>
    </div>
    <Prices precios={precios} indice={indice}/>
  </div>;
}

function Matrix({ filas, fechas, agrupacion }) {
  if (!filas.length) return <div className="canal-empty"><p><strong>No existen observaciones de frentes.</strong></p><p>No hay auditorías enviadas para el período y los filtros seleccionados.</p></div>;
  const grupos = agruparPorSemana(fechas);
  return <div className="table-wrap"><table className="canal-matrix" data-testid="matriz-frentes">
    <thead><tr><th rowSpan={2} scope="col">{TITULOS[agrupacion]}</th>{grupos.map(g => <th key={g.fechas[0]} colSpan={g.fechas.length} scope="colgroup">{g.etiqueta}</th>)}<th rowSpan={2} scope="col">TOTAL</th><th rowSpan={2} scope="col">PROMEDIO</th></tr>
      <tr>{fechas.map(f => <th key={f} scope="col" title={formatearFecha(f)}><small>{diaCorto(f)}</small><br/>{diaMes(f)}</th>)}</tr></thead>
    <tbody>{filas.map(f => <tr key={f.clave} data-fila={f.clave} className={f.esVinto ? 'vinto' : ''}>
      <th scope="row">{f.etiqueta} {f.esVinto && <VintoBadge/>}{f.detalle && <small className="canal-detail">{f.detalle}</small>}</th>
      {f.valores.map((v, i) => <td key={fechas[i]} className={v === null ? 'none' : ''}>{v === null ? '—' : formatearEntero(v)}</td>)}
      <td data-columna="total"><strong>{formatearEntero(f.total)}</strong></td><td data-columna="promedio"><strong>{formatearPromedio(f.promedio)}</strong></td></tr>)}</tbody></table></div>;
}

function Prices({ precios, indice }) {
  const [modo, setModo] = useState('consolidado');
  const filas = precios.flatMap(precio => {
    const producto = indice.productos.get(precio.productoId); if (!producto) return [];
    const fabricante = indice.fabricantes.get(producto.fabricanteId);
    const base = { producto, fabricante: fabricante?.nombre ?? '—', esVinto: !!fabricante?.esVinto, linea: indice.lineas.get(producto.lineaId)?.nombre ?? '—' };
    if (modo === 'consolidado') return [{ ...base, clave: producto.id, sala: String(precio.salas.length), fecha: precio.ultimaFecha, precio: precio.promedio }];
    return precio.salas.map(s => ({ ...base, clave: `${producto.id}-${s.salaId}`, cadena: indice.cadenas.get(s.cadenaId)?.nombre ?? '—', sala: indice.salas.get(s.salaId)?.nombre ?? '—', fecha: s.fecha, precio: s.precio }));
  });
  return <div className="market-panel"><div className="canal-toolbar"><div><h3>Precios al consumidor final</h3><p className="canal-note">Último precio válido registrado por producto y sala en el período, en Bs.</p></div>
    <Segmented label="Vista de precios" value={modo} options={[['consolidado', 'Consolidado'], ['detalle', 'Detalle por sala']]} onChange={setModo}/></div>
    {!filas.length ? <div className="canal-empty"><p><strong>No existen precios registrados.</strong></p><p>Ninguna auditoría enviada del período y los filtros seleccionados incluye precios.</p></div> :
      <div className="table-wrap"><table className="canal-prices" data-testid="tabla-precios"><thead><tr><th>Fabricante</th><th>Línea</th><th>Producto</th>{modo === 'detalle' ? <><th>Cadena</th><th>Sala</th></> : <th>Salas con precio</th>}<th>Última observación válida</th><th>{modo === 'detalle' ? 'Precio (Bs)' : 'Precio promedio (Bs)'}</th></tr></thead>
        <tbody>{filas.map(f => <tr key={f.clave} data-fila={f.clave}><td>{f.fabricante} {f.esVinto && <VintoBadge/>}</td><td>{f.linea}</td><td>{f.producto.nombre}</td>{modo === 'detalle' ? <><td>{f.cadena}</td><td>{f.sala}</td></> : <td>{f.sala}</td>}<td>{formatearFecha(f.fecha)}</td><td><strong>{formatearBs(f.precio)}</strong></td></tr>)}</tbody></table></div>}
    <p className="canal-note">El precio consolidado es el promedio simple del último precio válido de cada sala: todas las salas pesan igual, sin importar cuántas veces fueron auditadas. Los precios no registrados no participan en el promedio ni equivalen a Bs 0.</p></div>;
}
