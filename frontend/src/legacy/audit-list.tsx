import { getRouteApi, Link } from "./router-shim";
import { ArrowDownUp, ArrowLeft } from "lucide-react";
import { Button } from "./ui-shim";
import {
  demoAuditors,
  establishmentOf,
  filterSubmitted,
  filtersOf,
  formatDay,
  sortAudits,
  submittedParts,
  uniqueItems,
  type AuditFilters,
} from "./calculations";
import { PageHeading } from "./shell-shim";
import { AuditFiltersBar } from "./audit-filters";
import { useDemoSession } from "./session-shim";

const route = getRouteApi("/auditorias/");

export function AuditList() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const filters = filtersOf(search);
  const ascending = search.orden === "asc";
  const { audits: all } = useDemoSession();
  const audits = sortAudits(filterSubmitted(all, filters), ascending ? "asc" : "desc");
  // Same establishment and date more than once: the submission time tells them apart.
  const visits = new Map<string, number>();
  const visitKey = (audit: (typeof audits)[number]) =>
    `${audit.type}-${audit.establishmentId}-${audit.executedOn}`;
  for (const audit of audits) visits.set(visitKey(audit), (visits.get(visitKey(audit)) ?? 0) + 1);

  const go = (next: AuditFilters, asc: boolean) =>
    void navigate({
      to: "/auditorias",
      search: asc ? { ...next, orden: "asc" } : next,
      replace: true,
    });

  return (
    <>
      <Button asChild variant="ghost" className="form-back query-back">
        <Link to="/dashboard" search={filters}>
          <ArrowLeft size={16} />
          Volver al dashboard
        </Link>
      </Button>
      <PageHeading
        title="Consultar auditorías"
        description="Auditorías enviadas, por fecha, ubicación, establecimiento o auditor."
        eyebrow="CONSULTA GENERAL"
      />
      <AuditFiltersBar
        filters={filters}
        auditors={demoAuditors}
        onChange={(next) => go(next, ascending)}
      />
      <div className="section-title">
        <h2>
          {audits.length} {audits.length === 1 ? "auditoría enviada" : "auditorías enviadas"}
        </h2>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="see-audits"
          onClick={() => go(filters, !ascending)}
        >
          <ArrowDownUp size={15} />
          {ascending ? "Más antiguas primero" : "Más recientes primero"}
        </Button>
      </div>
      <article className="chart-card data-card">
        {audits.length === 0 ? (
          <p className="catalog-empty">No hay auditorías enviadas con los filtros seleccionados.</p>
        ) : (
          <table className="catalog-table">
            <thead>
              <tr>
                <th>Fecha de ejecución</th>
                <th>Establecimiento</th>
                <th>Ubicación</th>
                <th>Auditor</th>
                <th className="cell-number">Productos</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {audits.map((audit) => {
                const place = establishmentOf(audit);
                const repeated = (visits.get(visitKey(audit)) ?? 0) > 1;
                return (
                  <tr key={audit.id}>
                    <td data-label="Fecha de ejecución">
                      {formatDay(audit.executedOn)}
                      {repeated && audit.submittedAt && (
                        <small className="cell-time">
                          {" "}
                          · enviada {submittedParts(audit.submittedAt).time}
                        </small>
                      )}
                    </td>
                    <td className="cell-title">
                      {place?.label ?? place?.name ?? "Establecimiento sin catálogo"}
                      <span className="status-badge type-badge">{audit.type}</span>
                    </td>
                    <td data-label="Ubicación">
                      {place
                        ? `${place.municipality}, ${place.province}, ${place.department}`
                        : "—"}
                    </td>
                    <td data-label="Auditor">{audit.auditor}</td>
                    <td data-label="Productos observados" className="cell-number">
                      {uniqueItems(audit).length}
                    </td>
                    <td className="cell-actions">
                      <Button asChild variant="ghost" size="sm">
                        <Link
                          to="/auditorias/$auditId"
                          params={{ auditId: audit.id }}
                          search={search}
                        >
                          Ver detalle
                        </Link>
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </article>
      <p className="catalog-count">
        Los borradores no aparecen en esta consulta.
      </p>
    </>
  );
}

