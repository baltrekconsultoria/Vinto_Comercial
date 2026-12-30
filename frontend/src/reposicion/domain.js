// Reglas de pantalla de Reposición. El servidor es la autoridad: calcula y congela el estado al enviar.
export const ESTADOS_GESTION = ['PENDIENTE', 'EN_GESTION', 'EN_ESPERA', 'ATENDIDO', 'NO_PROCEDE', 'CLIENTE_NO_REQUIERE'];
export const GES_LABEL = { PENDIENTE: 'Pendiente', EN_GESTION: 'En gestión', EN_ESPERA: 'En espera', ATENDIDO: 'Atendido', NO_PROCEDE: 'No procede', CLIENTE_NO_REQUIERE: 'Cliente no requiere' };
export const INV_LABEL = { CRITICO: 'Crítico', BAJO: 'Bajo', SUFICIENTE: 'Suficiente', SIN_PARAMETROS: 'Sin parámetros' };
const quantity = /^(?:0|[1-9]\d{0,5})(?:\.\d{1,2})?$/, price = /^(?:0|[1-9]\d{0,10})(?:\.\d{1,2})?$/;
/** '' si está vacío, el texto normalizado (coma → punto) si es válido, null si no lo es. */
export const parseQuantity = v => { const t = String(v ?? '').trim().replace(',', '.'); return t === '' ? '' : quantity.test(t) ? t : null; };
export const parsePrice = v => { const t = String(v ?? '').trim().replace(',', '.'); return t === '' ? '' : price.test(t) ? t : null; };
export const fmt = (value, digits = 2) => value == null || value === '' ? '—' : Number(value).toLocaleString('es-BO', { maximumFractionDigits: digits });
export const todayLaPaz = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
/** Semana calendario en curso en Bolivia, de lunes a domingo, como fechas AAAA-MM-DD. */
export function weekLaPaz(d = new Date()) {
  // La fecha boliviana se opera como UTC: así los días no dependen de la zona del dispositivo.
  const today = new Date(`${todayLaPaz(d)}T00:00:00Z`);
  const day = offset => new Date(today.getTime() + offset * 86400000).toISOString().slice(0, 10);
  const sinceMonday = (today.getUTCDay() + 6) % 7;
  return { from: day(-sinceMonday), to: day(6 - sinceMonday) };
}
export const dayText = ymd => { const [y, m, d] = String(ymd ?? '').split('-'); return y ? `${d}/${m}/${y}` : '—'; };
export const timeLaPaz = iso => new Intl.DateTimeFormat('es-BO', { timeZone: 'America/La_Paz', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
export const emptyRow = () => ({ id: crypto.randomUUID(), productId: '', packs: '', crates: '', price: '' });
export const emptyForm = () => ({ date: todayLaPaz(), departmentId: '', provinceId: '', municipalityId: '', chainId: '', storeId: '', notes: '', rows: [emptyRow()] });
export const fromApi = data => ({ date: data.visitDate ?? '', departmentId: data.departmentId ?? '', provinceId: data.provinceId ?? '', municipalityId: data.municipalityId ?? '', chainId: data.chainId ?? '', storeId: data.storeId ?? '', notes: data.notes ?? '',
  rows: (data.items?.length ? data.items : [{}]).map(i => ({ id: crypto.randomUUID(), productId: i.productId ?? '', packs: i.packs ?? '', crates: i.crates ?? '', price: i.price ?? '' })) });
export const toApi = f => ({ visitDate: f.date, departmentId: f.departmentId, provinceId: f.provinceId, municipalityId: f.municipalityId, chainId: f.chainId, storeId: f.storeId, notes: f.notes.trim(),
  items: f.rows.filter(r => r.productId || r.packs.trim() || r.crates.trim() || r.price.trim()).map(r => ({ productId: r.productId, packs: parseQuantity(r.packs) ?? '', crates: parseQuantity(r.crates) ?? '', price: parsePrice(r.price) ?? '' })) });
/** Errores por campo. `submit` exige todos los datos; el borrador solo exige formato válido en lo escrito. */
export function validate(f, submit) {
  const e = { fields: {}, rows: {} };
  if (submit) for (const [k, label] of [['date', 'la fecha'], ['departmentId', 'el departamento'], ['provinceId', 'la provincia'], ['municipalityId', 'el municipio'], ['chainId', 'la cadena'], ['storeId', 'la sala']]) if (!f[k]) e.fields[k] = `Selecciona ${label}.`;
  const used = new Set(); const rows = f.rows.filter(r => r.productId || r.packs.trim() || r.crates.trim() || r.price.trim());
  if (submit && !rows.length) e.fields.rows = 'Agrega al menos un producto.';
  for (const r of rows) {
    const x = {};
    if (submit && !r.productId) x.productId = 'Selecciona el producto.';
    if (r.productId && used.has(r.productId)) x.productId = 'Este producto ya está en la lista.'; used.add(r.productId);
    for (const [k, label] of [['packs', 'los packs'], ['crates', 'las jabas']]) { const v = parseQuantity(r[k]); if (v === null) x[k] = 'Número no negativo, hasta 2 decimales.'; else if (submit && v === '') x[k] = `Ingresa ${label} (0 si no hay).`; }
    if (parsePrice(r.price) === null) x.price = 'Número no negativo, hasta 2 decimales.';
    if (Object.keys(x).length) e.rows[r.id] = x;
  }
  e.count = Object.keys(e.fields).length + Object.values(e.rows).reduce((n, x) => n + Object.keys(x).length, 0);
  return e;
}
