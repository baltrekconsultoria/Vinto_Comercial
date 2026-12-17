// Cálculos y filtros originales de Lovable, adaptados a identidades UUID y catálogos recibidos por API.
import { allEstablishments, productOf, productLabel, entityLabel } from './catalogs';
export { allEstablishments, productOf } from './catalogs';
export const demoAuditors: {value:string;label:string}[] = [];
export const priceKinds = [{kind:'precio_mayorista_bs',label:'Precio mayorista'},{kind:'precio_minorista_bs',label:'Precio minorista'},{kind:'precio_consumidor_bs',label:'Precio consumidor final'}] as const;
export type PriceKind = typeof priceKinds[number]['kind'];
export type EstablishmentType = 'Mercado' | 'Distribuidor';
export type Observation = { productId:string; manufacturerKey?:string; lineKey?:string; precio_mayorista_bs?:number; precio_minorista_bs?:number; precio_consumidor_bs?:number };
export type DemoAudit = {id:string;status:'Enviada'|'Borrador';executedOn:string;submittedAt?:string;auditor:string;auditorId?:string;type:EstablishmentType;establishmentId:string;notes?:string;photos?:string[];items:Observation[]};
export const establishmentKey = (type:string,id:string) => type+'-'+id;
export function establishmentOf(audit: Pick<DemoAudit,'type'|'establishmentId'>) { return (audit as any)._place || allEstablishments.find(item=>item.key===establishmentKey(audit.type,audit.establishmentId)); }
// ---------- Filters ----------
export type AuditFilters = {
  desde?: string;
  hasta?: string;
  dep?: string;
  prov?: string;
  mun?: string;
  tipo?: EstablishmentType;
  est?: string;
  auditor?: string;
};
/** `origen: "mis"` marks a detail opened from «Mis auditorías». */
export type AuditSearch = AuditFilters & { orden?: "asc"; origen?: "mis" };
const filterKeys = ["desde", "hasta", "dep", "prov", "mun", "est", "auditor"] as const;

/** Route search validation shared by the dashboard, the audit list and the audit detail. */
export function parseAuditSearch(search: Record<string, unknown>): AuditSearch {
  const out: AuditSearch = {};
  for (const key of filterKeys) {
    const value = search[key];
    if (typeof value === "string" && value) out[key] = value;
  }
  const tipo = search["tipo"];
  if (tipo === "Mercado" || tipo === "Distribuidor") out.tipo = tipo;
  if (search["orden"] === "asc") out.orden = "asc";
  if (search["origen"] === "mis") out.origen = "mis";
  return out;
}
export function filtersOf(search: AuditSearch): AuditFilters {
  const { orden: _orden, origen: _origen, ...filters } = search;
  return filters;
}

/** Establishments that match the chosen location and type. */
export function establishmentOptions(filters: AuditFilters) {
  return allEstablishments.filter(
    (item) =>
      (!filters.tipo || item.type === filters.tipo) &&
      (!filters.dep || (item.departmentId ?? item.department) === filters.dep) &&
      (!filters.prov || (item.provinceId ?? item.province) === filters.prov) &&
      (!filters.mun || (item.municipalityId ?? item.municipality) === filters.mun),
  );
}

/** Sets one filter, clearing the dependent selections that stop being valid. */
export function withFilter<K extends keyof AuditFilters>(
  filters: AuditFilters,
  key: K,
  value: AuditFilters[K] | "",
): AuditFilters {
  const next: AuditFilters = { ...filters };
  if (value) next[key] = value as NonNullable<AuditFilters[K]>;
  else delete next[key];
  if (key === "dep") {
    delete next.prov;
    delete next.mun;
  }
  if (key === "prov") delete next.mun;
  if (next.est && !establishmentOptions({ ...next, est: "" }).some((e) => e.key === next.est))
    delete next.est;
  return next;
}

/** Submitted audits only (drafts never feed the dashboard or the general query). */
export function filterSubmitted(audits: DemoAudit[], filters: AuditFilters): DemoAudit[] {
  return audits.filter((audit) => {
    if (audit.status !== "Enviada") return false;
    if (filters.desde && audit.executedOn < filters.desde) return false;
    if (filters.hasta && audit.executedOn > filters.hasta) return false;
    if (filters.tipo && audit.type !== filters.tipo) return false;
    if (filters.auditor && (audit.auditorId ?? audit.auditor) !== filters.auditor) return false;
    if (filters.est && establishmentKey(audit.type, audit.establishmentId) !== filters.est)
      return false;
    const place = establishmentOf(audit);
    if (filters.dep && (place?.departmentId ?? place?.department) !== filters.dep) return false;
    if (filters.prov && (place?.provinceId ?? place?.province) !== filters.prov) return false;
    if (filters.mun && (place?.municipalityId ?? place?.municipality) !== filters.mun) return false;
    return true;
  });
}

const chronoKey = (audit: DemoAudit) => `${audit.executedOn}|${audit.submittedAt ?? ""}|${audit.id}`;
/** Chronological order: execution date, then submission date/time. */
export function sortAudits(audits: DemoAudit[], direction: "asc" | "desc") {
  const sign = direction === "asc" ? 1 : -1;
  return [...audits].sort((a, b) => sign * chronoKey(a).localeCompare(chronoKey(b)));
}

// ---------- Calculations ----------
/** Within one audit each product counts once; repeated rows merge their prices. */
export function uniqueItems(audit: DemoAudit): Observation[] {
  const merged = new Map<string, Observation>();
  for (const item of audit.items)
    merged.set(item.productId, { ...merged.get(item.productId), ...item });
  return [...merged.values()];
}
const hasPrice = (item: Observation) =>
  item.precio_mayorista_bs !== undefined ||
  item.precio_minorista_bs !== undefined ||
  item.precio_consumidor_bs !== undefined;
const percent = (part: number, total: number) => (total ? (part / total) * 100 : 0);

export function summarize(audits: DemoAudit[]) {
  const items = audits.flatMap(uniqueItems);
  return {
    audits: audits.length,
    observations: items.length,
    withPricePct: percent(items.filter(hasPrice).length, items.length),
  };
}

export type ShareRow = { key: string; name: string; count: number; pct: number };
// Identidad del fabricante o línea de cada observación, según la instantánea de su auditoría.
const keyOf = (item: Observation, field: "manufacturer" | "line") =>
  (field === "manufacturer" ? item.manufacturerKey : item.lineKey) ??
  (productOf(item.productId) as any)?.[field + "Key"] ?? productOf(item.productId)?.[field] ?? "Sin catálogo";
/** Share of observations by manufacturer or by line, over all filtered observations. */
export function shareBy(audits: DemoAudit[], field: "manufacturer" | "line"): ShareRow[] {
  const counts = new Map<string, number>();
  let total = 0;
  for (const item of audits.flatMap(uniqueItems)) {
    const key = keyOf(item, field);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    total += 1;
  }
  return [...counts]
    .map(([key, count]) => ({ key, name: entityLabel(field, key), count, pct: percent(count, total) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export type ProductShareRow = {
  productId: string;
  label: string;
  manufacturer: string;
  manufacturerKey: string;
  count: number;
  pct: number;
};
/** Share of each product inside one line; the denominator is always the whole line. */
export function productShareInLine(audits: DemoAudit[], line: string) {
  const counts = new Map<string, number>();
  const makers = new Map<string, string>();
  let total = 0;
  for (const item of audits.flatMap(uniqueItems)) {
    if (keyOf(item, "line") !== line) continue;
    makers.set(item.productId, keyOf(item, "manufacturer"));
    counts.set(item.productId, (counts.get(item.productId) ?? 0) + 1);
    total += 1;
  }
  const rows: ProductShareRow[] = [...counts]
    .map(([productId, count]) => {
      const product = productOf(productId);
      return {
        productId,
        label: product ? productLabel(product) : `Producto ${productId}`,
        manufacturerKey: makers.get(productId)!,
        manufacturer: entityLabel("manufacturer", makers.get(productId)!),
        count,
        pct: percent(count, total),
      };
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return { total, rows };
}

export type PriceRow = {
  productId: string;
  line: string;
  lineKey: string;
  manufacturer: string;
  manufacturerKey: string;
  product: string;
} & Record<PriceKind, number | null>;
/**
 * Per product and price type: the latest value of each establishment inside the filtered
 * audits, then the simple average across establishments that have one. With a single
 * establishment selected this is its latest observed price.
 */
export function priceComparison(audits: DemoAudit[]): PriceRow[] {
  const latest = new Map<string, Record<PriceKind, Map<string, number>>>();
  // Fabricante y línea de la visita más reciente en que apareció el producto.
  const current = new Map<string, Observation>();
  for (const audit of sortAudits(audits, "asc")) {
    const place = establishmentKey(audit.type, audit.establishmentId);
    for (const item of uniqueItems(audit)) {
      current.set(item.productId, item);
      let entry = latest.get(item.productId);
      if (!entry) {
        entry = {
          precio_mayorista_bs: new Map(),
          precio_minorista_bs: new Map(),
          precio_consumidor_bs: new Map(),
        };
        latest.set(item.productId, entry);
      }
      for (const { kind } of priceKinds) {
        const value = item[kind];
        // A later audit without this price keeps the previous valid one.
        if (value !== undefined) entry[kind].set(place, value);
      }
    }
  }
  const average = (values: Map<string, number>) =>
    values.size ? [...values.values()].reduce((sum, v) => sum + v, 0) / values.size : null;
  return [...latest]
    .map(([productId, entry]) => {
      const product = productOf(productId);
      return {
        productId,
        lineKey: keyOf(current.get(productId)!, "line"),
        line: entityLabel("line", keyOf(current.get(productId)!, "line")),
        manufacturerKey: keyOf(current.get(productId)!, "manufacturer"),
        manufacturer: entityLabel("manufacturer", keyOf(current.get(productId)!, "manufacturer")),
        product: product ? productLabel(product) : `Producto ${productId}`,
        precio_mayorista_bs: average(entry.precio_mayorista_bs),
        precio_minorista_bs: average(entry.precio_minorista_bs),
        precio_consumidor_bs: average(entry.precio_consumidor_bs),
      };
    })
    .sort(
      (a, b) =>
        a.line.localeCompare(b.line) ||
        a.manufacturer.localeCompare(b.manufacturer) ||
        a.product.localeCompare(b.product),
    );
}

// ---------- Formatting ----------
export const formatAmount = (value: number | null | undefined) =>
  value === null || value === undefined ? "Sin dato" : value.toFixed(2).replace(".", ",");
export const formatPercent = (value: number) => `${value.toFixed(1).replace(".", ",")} %`;
const boliviaTime = new Intl.DateTimeFormat("es-BO", { timeZone: "America/La_Paz", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** Fecha y hora de envío en Bolivia a partir del instante UTC guardado por el servidor. */
export function submittedParts(instant: string) {
  const parts = Object.fromEntries(boliviaTime.formatToParts(new Date(instant)).map((part) => [part.type, part.value]));
  return { day: `${parts.day}/${parts.month}/${parts.year}`, time: `${parts.hour}:${parts.minute}` };
}
export function formatDay(day: string) {
  const [year, month, date] = day.split("-");
  return `${date}/${month}/${year}`;
}

