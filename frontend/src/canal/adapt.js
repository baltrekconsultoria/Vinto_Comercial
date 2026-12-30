import { labelsFor } from '../labels.js';

const sentTime = a => a.submittedAt ?? a.updatedAt;

/** Auditoría del servidor → forma que consumen las reglas de cálculo originales. */
export function adaptAudit(a) {
  const d = a.data ?? {};
  return {
    id: a.id,
    estado: a.status === 'ENVIADA' ? 'enviada' : a.status === 'ANULADA' ? 'anulada' : 'borrador',
    auditorId: a.createdBy,
    fecha: d.visitDate || '',
    departamentoId: d.departmentId || '',
    provinciaId: d.provinceId || '',
    municipioId: d.municipalityId || '',
    cadenaId: d.chainId || '',
    salaId: d.storeId || '',
    observaciones: d.notes || '',
    fotos: [],
    productos: (d.items ?? []).map((i, n) => ({
      id: `${a.id}-${n}`,
      productoId: i.productId || '',
      formatoId: i.formatId || '',
      frentes: i.fronts === '' || i.fronts == null ? null : Number(i.fronts),
      precio: i.price ? Number(i.price) : null,
    })),
    creadaEn: a.createdAt,
    actualizadaEn: a.updatedAt,
    enviadaEn: a.submittedAt ?? null,
  };
}

/**
 * Catálogos para los cálculos: los activos del servidor más lo que aparece en auditorías enviadas
 * y ya no está activo (se conserva por identificador, marcado inactivo). Nada se une por nombre.
 * Si un nombre cambia en el catálogo, los totales muestran el nombre vigente; cada auditoría
 * conserva en su instantánea los nombres que tenía al enviarse.
 */
export function buildCatalogs(api, audits = []) {
  const maps = Object.fromEntries(['departamentos', 'provincias', 'municipios', 'cadenas', 'salas', 'fabricantes', 'lineas', 'productos', 'formatos'].map(k => [k, new Map()]));
  const put = (key, item) => { if (item.id && !maps[key].has(item.id)) maps[key].set(item.id, item); };
  for (const x of api.departments ?? []) put('departamentos', { id: x.id, nombre: x.name, activo: true });
  for (const x of api.provinces ?? []) put('provincias', { id: x.id, nombre: x.name, activo: true, departamentoId: x.departmentId });
  for (const x of api.municipalities ?? []) put('municipios', { id: x.id, nombre: x.name, activo: true, provinciaId: x.provinceId });
  for (const x of api.chains ?? []) put('cadenas', { id: x.id, nombre: x.name, activo: true });
  for (const x of api.stores ?? []) put('salas', { id: x.id, nombre: x.name, activo: true, cadenaId: x.chainId, municipioId: x.municipalityId });
  for (const x of api.manufacturers ?? []) put('fabricantes', { id: x.id, nombre: x.name, activo: true, esVinto: x.kind === 'PROPIO' });
  for (const x of api.lines ?? []) put('lineas', { id: x.id, nombre: x.name, activo: true });
  for (const x of api.products ?? []) put('productos', { id: x.id, nombre: x.name, codigo: x.code ?? '', activo: true, fabricanteId: x.manufacturerId, lineaId: x.lineId, presentacion: '' });
  for (const x of api.formats ?? []) put('formatos', { id: x.id, nombre: x.name, activo: x.active !== false });
  for (const a of audits) {
    const s = a.snapshot; if (!s) continue;
    const st = s.store ?? {};
    put('departamentos', { id: st.departmentId, nombre: st.department, activo: false });
    put('provincias', { id: st.provinceId, nombre: st.province, activo: false, departamentoId: st.departmentId });
    put('municipios', { id: st.municipalityId, nombre: st.municipality, activo: false, provinciaId: st.provinceId });
    put('cadenas', { id: st.chainId, nombre: st.chain, activo: false });
    put('salas', { id: st.id, nombre: st.name, activo: false, cadenaId: st.chainId, municipioId: st.municipalityId });
    for (const p of s.products ?? []) {
      put('fabricantes', { id: p.manufacturerId, nombre: p.manufacturer, activo: false, esVinto: p.manufacturerKind === 'PROPIO' });
      put('lineas', { id: p.lineId, nombre: p.line, activo: false });
      put('productos', { id: p.id, nombre: p.name, codigo: p.code ?? '', activo: false, fabricanteId: p.manufacturerId, lineaId: p.lineId, presentacion: '' });
    }
  }
  const lists = Object.fromEntries(Object.entries(maps).map(([k, m]) => [k, [...m.values()]]));
  // Los nombres repetidos se distinguen en pantalla (código, cadena o ID); los datos no se unen.
  const named = (list, hint) => { const labels = labelsFor(list.map(e => ({ id: e.id, name: e.nombre, e })), x => hint?.(x.e) ?? ''); return list.map(e => ({ ...e, nombre: labels.get(e.id) })); };
  const auditors = new Map();
  for (const a of audits) if (!auditors.has(a.createdBy)) auditors.set(a.createdBy, { id: a.createdBy, name: a.creatorName ?? 'Usuario', login: a.creatorLogin ?? '' });
  const auditores = [...auditors.values()];
  const authorLabels = labelsFor(auditores, x => x.login);
  const chainName = new Map(lists.cadenas.map(c => [c.id, c.nombre]));
  return {
    departamentos: named(lists.departamentos), provincias: named(lists.provincias), municipios: named(lists.municipios),
    cadenas: named(lists.cadenas), fabricantes: named(lists.fabricantes), lineas: named(lists.lineas),
    salas: named(lists.salas, s => chainName.get(s.cadenaId)),
    productos: named(lists.productos, p => p.codigo),
    formatos: named(lists.formatos),
    auditores: auditores.map(a => ({ id: a.id, nombre: authorLabels.get(a.id), activo: true })),
  };
}

/** Todas las auditorías enviadas, por páginas. Si no caben en el límite se informa; nunca se muestran incompletas como completas. */
export async function loadSentAudits(api, maxPages = 200) {
  const items = []; let cursor = null;
  for (let page = 0; page < maxPages; page++) {
    const result = await api.list(cursor, { status: 'ENVIADA', scope: 'all' });
    items.push(...result.items); cursor = result.nextCursor ?? null;
    if (!cursor) return items;
  }
  throw new Error('LIMITE_DE_AUDITORIAS');
}
export { sentTime };
