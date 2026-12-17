import { useEffect, useState } from "react";
import { market } from "../api.js";
import { getRouteApi, Link } from "./router-shim";
import { ArrowLeft, ImageIcon, Lock } from "lucide-react";
import { Button } from "./ui-shim";
import {
  establishmentOf,
  formatAmount,
  formatDay,
  priceKinds,
  productOf,
  submittedParts,
  uniqueItems,
} from "./calculations";
import { productLabel } from "./catalogs";
import { PageHeading } from "./shell-shim";
import { useDemoSession } from "./session-shim";

const route = getRouteApi("/auditorias/$auditId");

export function AuditDetail() {
  const search = route.useSearch();
  const { auditId } = route.useParams();
  const [attachments, setAttachments] = useState<any[]>([]);
  const [attachmentError, setAttachmentError] = useState(false);
  useEffect(() => { let active = true; setAttachments([]); setAttachmentError(false); market.attachments(auditId).then(r => { if(active) setAttachments(r.items); }).catch(() => { if(active) setAttachmentError(true); }); return () => { active = false; }; }, [auditId]);
  const { audits: all, user, profile } = useDemoSession();
  const mine = search.origen === "mis";
  // Only submitted audits can be consulted here; an auditor only sees their own.
  const ownOnly = mine || profile === "Auditor";
  const audit = all.find(
    (item) =>
      item.id === auditId && item.status === "Enviada" && (!ownOnly || item.auditorId === user),
  );
  const back = (
    <Button asChild variant="ghost" className="form-back query-back">
      {mine ? (
        <Link to="/mis-auditorias">
          <ArrowLeft size={16} />
          Volver a mis auditorías
        </Link>
      ) : (
        <Link to="/auditorias" search={search}>
          <ArrowLeft size={16} />
          Volver a las auditorías
        </Link>
      )}
    </Button>
  );
  if (!audit)
    return (
      <>
        {back}
        <div className="empty-state">
          <h2>No encontramos esta auditoría enviada</h2>
        </div>
      </>
    );
  const place = establishmentOf(audit);
  const items = uniqueItems(audit);
  const facts = [
    ["Fecha de ejecución", formatDay(audit.executedOn)],
    ["Auditor responsable", audit.auditor],
    ["Tipo de establecimiento", audit.type],
    ["Establecimiento", place?.name ?? "—"],
    ["Departamento", place?.department ?? "—"],
    ["Provincia", place?.province ?? "—"],
    ["Municipio", place?.municipality ?? "—"],
    [
      "Enviada",
      audit.submittedAt
        ? `${submittedParts(audit.submittedAt).day} · ${submittedParts(audit.submittedAt).time}`
        : "—",
    ],
  ] as const;
  return (
    <>
      {back}
      <PageHeading
        title={place?.name ?? "Auditoría"}
        description={`${audit.type} · visita del ${formatDay(audit.executedOn)} · ${audit.auditor}`}
        eyebrow="DETALLE DE AUDITORÍA"
      />
      <p className="readonly-note">
        <Lock size={14} />
        Auditoría enviada · solo lectura
        <span>ID interno {audit.id}</span>
      </p>
      <article className="chart-card data-card">
        <header>
          <h3>Información general de la visita</h3>
        </header>
        <dl className="fact-grid">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </article>
      <div className="section-title">
        <h2>Productos observados</h2>
        <span>
          {items.length} {items.length === 1 ? "producto" : "productos"}
        </span>
      </div>
      <article className="chart-card data-card">
        <table className="catalog-table price-table">
          <thead>
            <tr>
              <th>Producto</th>
              <th>Fabricante</th>
              <th>Línea</th>
              {priceKinds.map(({ kind, label }) => (
                <th key={kind} className="cell-number">
                  {label} (Bs)
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const frozen = (audit as any).snapshotProducts?.find((p: any) => p.id === item.productId);
              const product = frozen ? { ...frozen, description: frozen.name } : productOf(item.productId);
              return (
                <tr key={item.productId}>
                  <td className="cell-title">
                    {product ? productLabel(product) : `Producto ${item.productId}`}
                  </td>
                  <td data-label="Fabricante">{product?.manufacturer ?? "—"}</td>
                  <td data-label="Línea">{product?.line ?? "—"}</td>
                  {priceKinds.map(({ kind, label }) => (
                    <td
                      key={kind}
                      data-label={`${label} (Bs)`}
                      className={`cell-number ${item[kind] === undefined ? "cell-nodata" : ""}`}
                    >
                      {formatAmount(item[kind])}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </article>
      <div className="section-title">
        <h2>Observaciones generales</h2>
      </div>
      <article className="chart-card data-card">
        <p className="detail-text">{audit.notes ?? "Sin observaciones registradas."}</p>
      </article>
      <div className="section-title">
        <h2>Fotografías</h2>
        <span>{attachments.length} adjuntas</span>
      </div>
      <article className="chart-card data-card">
        {attachmentError ? <p role="alert">No se pudieron cargar las fotografías.</p> : attachments.length ? (
          <ul className="photo-list">
            {attachments.map((file, index) => (
              <li key={file.id}>
                <ImageIcon size={22} strokeWidth={1.4} />
                <a href={`/api/v1/modules/mercado/audits/${audit.id}/attachments/${file.id}`}>Descargar fotografía {index + 1}</a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="detail-text">Esta auditoría no tiene fotografías.</p>
        )}
      </article>
    </>
  );
}

