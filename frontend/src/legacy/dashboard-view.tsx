import { useMemo, useState } from "react";
import { getRouteApi, Link } from "./router-shim";
import { ArrowRight, BarChart3, CircleHelp, Package, Search, Tag } from "lucide-react";
import { Button } from "./ui-shim";
import { normalizeText } from "./catalogs";
import {
  demoAuditors,
  filterSubmitted,
  filtersOf,
  formatAmount,
  formatPercent,
  priceComparison,
  priceKinds,
  productShareInLine,
  shareBy,
  summarize,
  type AuditFilters,
  type ShareRow,
} from "./calculations";
import { PageHeading } from "./shell-shim";
import { AuditFiltersBar, FilterSelect } from "./audit-filters";
import { useDemoSession } from "./session-shim";

const route = getRouteApi("/dashboard");

function ShareList({
  rows,
  empty,
}: {
  rows: (ShareRow & { detail?: string; key?: string | number })[];
  empty: string;
}) {
  if (rows.length === 0) return <p className="catalog-empty">{empty}</p>;
  return (
    <ul className="share-list">
      {rows.map((row) => (
        <li key={row.key ?? row.name}>
          <div className="share-head">
            <span className="share-name">
              {row.name}
              {row.detail && <small>{row.detail}</small>}
            </span>
            <span className="share-count">{row.count} obs.</span>
            <strong>{formatPercent(row.pct)}</strong>
          </div>
          <div className="share-bar" aria-hidden>
            <span style={{ width: `${row.pct}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function DashboardView() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const filters = filtersOf(search);
  const { audits: all } = useDemoSession();
  const audits = useMemo(() => filterSubmitted(all, filters), [all, filters]);

  const [line, setLine] = useState("");
  const [lineManufacturer, setLineManufacturer] = useState("");
  const [lineProduct, setLineProduct] = useState("");
  const [priceText, setPriceText] = useState("");
  const [priceLine, setPriceLine] = useState("");
  const [priceManufacturer, setPriceManufacturer] = useState("");

  const totals = summarize(audits);
  const byManufacturer = shareBy(audits, "manufacturer");
  const byLine = shareBy(audits, "line");
  const activeLine = byLine.some((row) => row.key === line) ? line : (byLine[0]?.key ?? "");
  const activeLineName = byLine.find((row) => row.key === activeLine)?.name ?? "";
  const inLine = productShareInLine(audits, activeLine);
  const lineRows = inLine.rows.filter(
    (row) =>
      (!lineManufacturer || row.manufacturerKey === lineManufacturer) &&
      (!lineProduct || String(row.productId) === lineProduct),
  );
  const narrowed = lineRows.length !== inLine.rows.length;
  const prices = priceComparison(audits);
  const priceRows = prices.filter(
    (row) =>
      (!priceLine || row.lineKey === priceLine) &&
      (!priceManufacturer || row.manufacturerKey === priceManufacturer) &&
      normalizeText(`${row.line} ${row.manufacturer} ${row.product}`).includes(
        normalizeText(priceText),
      ),
  );
  const unique = (pairs: [string, string][]) =>
    [...new Map(pairs)].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));

  const setFilters = (next: AuditFilters) =>
    void navigate({ to: "/dashboard", search: next, replace: true });

  const metrics = [
    {
      label: "Auditorías enviadas",
      icon: BarChart3,
      value: String(totals.audits),
      note: "Visitas con estado Enviada en la selección",
    },
    {
      label: "Productos observados",
      icon: Package,
      value: String(totals.observations),
      note: "Registros de productos, con o sin precio",
    },
    {
      label: "Observaciones con precio",
      icon: Tag,
      value: totals.observations ? formatPercent(totals.withPricePct) : "—",
      note: "Con al menos un precio: mayorista, minorista o consumidor",
    },
  ];

  return (
    <>
      <PageHeading
        title="Dashboard"
        description="Presencia observada y precios a partir de las auditorías enviadas."
        eyebrow="ANÁLISIS DE MERCADO"
      />
      <AuditFiltersBar filters={filters} auditors={demoAuditors} onChange={setFilters} />

      <div className="section-title">
        <h2>Indicadores generales</h2>
        <Button asChild variant="outline" size="sm" className="see-audits">
          <Link to="/auditorias" search={filters}>
            Ver auditorías <ArrowRight size={15} />
          </Link>
        </Button>
      </div>
      <div className="metric-grid metric-grid-3">
        {metrics.map(({ label, icon: Icon, value, note }) => (
          <article className="metric-card" key={label}>
            <div className="metric-top">
              <span>{label}</span>
              <Icon size={19} />
            </div>
            <div className="metric-value">{value}</div>
            <p>{note}</p>
          </article>
        ))}
      </div>

      <div className="section-title">
        <h2>Presencia observada</h2>
        <span>{totals.observations} observaciones</span>
      </div>
      <div className="chart-grid">
        <article className="chart-card data-card">
          <header>
            <div>
              <h3>Participación por fabricante</h3>
              <p>Observaciones del fabricante sobre el total filtrado</p>
            </div>
          </header>
          <ShareList rows={byManufacturer} empty="Sin observaciones en la selección." />
        </article>
        <article className="chart-card data-card">
          <header>
            <div>
              <h3>Participación por línea</h3>
              <p>Observaciones de la línea sobre el total filtrado</p>
            </div>
          </header>
          <ShareList rows={byLine} empty="Sin observaciones en la selección." />
        </article>
        <article className="chart-card data-card card-wide">
          <header>
            <div>
              <h3>Participación por producto dentro de una línea</h3>
              <p>
                {activeLine
                  ? `Porcentajes sobre las ${inLine.total} observaciones de ${activeLineName}`
                  : "Sin líneas observadas"}
                {narrowed && " · se muestra solo una parte de la línea"}
              </p>
            </div>
          </header>
          <div className="card-filters">
            <FilterSelect
              id="linea-producto"
              label="Línea"
              value={activeLine}
              options={byLine.map((row) => ({ value: row.key, label: row.name }))}
              allLabel="Sin líneas"
              disabled={byLine.length === 0}
              onChange={(value) => {
                setLine(value);
                setLineManufacturer("");
                setLineProduct("");
              }}
            />
            <FilterSelect
              id="linea-fabricante"
              label="Fabricante"
              value={lineManufacturer}
              options={unique(inLine.rows.map((row) => [row.manufacturerKey, row.manufacturer]))}
              allLabel="Todos"
              onChange={(value) => {
                setLineManufacturer(value);
                setLineProduct("");
              }}
            />
            <FilterSelect
              id="linea-item"
              label="Producto"
              value={lineProduct}
              options={inLine.rows
                .filter((row) => !lineManufacturer || row.manufacturerKey === lineManufacturer)
                .map((row) => ({ value: String(row.productId), label: row.label }))}
              allLabel="Todos"
              onChange={setLineProduct}
            />
          </div>
          <ShareList
            rows={lineRows.map((row) => ({
              key: row.productId,
              name: row.label,
              detail: row.manufacturer,
              count: row.count,
              pct: row.pct,
            }))}
            empty="Sin productos observados en esta línea."
          />
        </article>
      </div>
      <div className="dashboard-note">
        <CircleHelp size={16} />
        <span>
          Los porcentajes representan la distribución de productos observados en las auditorías
          seleccionadas; no representan participación en ventas ni cuota de mercado.
        </span>
      </div>

      <div className="section-title">
        <h2>Comparativo de precios</h2>
        <span className="price-mode">
          {filters.est ? "Últimos precios observados" : "Precios promedio por establecimiento"}
        </span>
      </div>
      <article className="chart-card data-card">
        <div className="card-filters">
          <div className="form-field filter-field">
            <label htmlFor="precio-buscar">Buscar</label>
            <div className="catalog-search">
              <Search size={16} aria-hidden />
              <input
                id="precio-buscar"
                className="form-control"
                placeholder="Línea, fabricante o producto"
                value={priceText}
                onChange={(event) => setPriceText(event.target.value)}
              />
            </div>
          </div>
          <FilterSelect
            id="precio-linea"
            label="Línea"
            value={priceLine}
            options={unique(prices.map((row) => [row.lineKey, row.line]))}
            allLabel="Todas"
            onChange={setPriceLine}
          />
          <FilterSelect
            id="precio-fabricante"
            label="Fabricante"
            value={priceManufacturer}
            options={unique(prices.map((row) => [row.manufacturerKey, row.manufacturer]))}
            allLabel="Todos"
            onChange={setPriceManufacturer}
          />
        </div>
        {priceRows.length === 0 ? (
          <p className="catalog-empty">Sin productos para mostrar con la selección actual.</p>
        ) : (
          <table className="catalog-table price-table">
            <thead>
              <tr>
                <th>Línea</th>
                <th>Fabricante</th>
                <th>Producto</th>
                {priceKinds.map(({ kind, label }) => (
                  <th key={kind} className="cell-number">
                    {label} (Bs)
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {priceRows.map((row) => (
                <tr key={row.productId}>
                  <td data-label="Línea">{row.line}</td>
                  <td data-label="Fabricante">{row.manufacturer}</td>
                  <td className="cell-title">{row.product}</td>
                  {priceKinds.map(({ kind, label }) => (
                    <td
                      key={kind}
                      data-label={`${label} (Bs)`}
                      className={`cell-number ${row[kind] === null ? "cell-nodata" : ""}`}
                    >
                      {formatAmount(row[kind])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
      <div className="dashboard-note">
        <CircleHelp size={16} />
        <span>
          {filters.est
            ? "Último precio disponible de cada producto y tipo de precio en el establecimiento, dentro del período."
            : "Promedio simple del último precio disponible de cada establecimiento, dentro del período; los establecimientos sin dato no se promedian."}
        </span>
      </div>
    </>
  );
}

