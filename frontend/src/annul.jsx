import { useRef, useState } from 'react';
import './annul.css';

export const STATUS_LABEL = { BORRADOR: 'Borrador', ENVIADA: 'Enviada', ANULADA: 'Anulado' };
const when = iso => iso ? new Date(iso).toLocaleString('es-BO', { timeZone: 'America/La_Paz' }) : '—';

/**
 * En el detalle de un registro: muestra la anulación si la hay y, a administración, permite
 * anular uno enviado con confirmación y motivo. El servidor es quien autoriza.
 */
export function Annulment({ api, record, user, onAnnulled, onExpired }) {
  const [open, setOpen] = useState(false), [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const inFlight = useRef(false);
  if (record.status === 'ANULADA') {
    const a = record.annulment ?? {};
    return <div className="annulled" role="note"><strong>Registro anulado</strong>
      <p>Anulado por {a.byName ?? 'administración'} · {when(a.at)}</p><p>No cuenta en tableros ni indicadores y no se puede editar ni reabrir.</p>
      <p><b>Motivo:</b> {a.reason}</p><p className="annulled-id">ID del registro: {record.id}</p></div>;
  }
  if (record.status !== 'ENVIADA' || user.role !== 'ADMIN') return null;
  async function confirm(event) {
    event.preventDefault();
    if (inFlight.current || !reason.trim()) return;
    inFlight.current = true; setBusy(true); setError('');
    try { const { audit } = await api.annul(record.id, record.version, reason.trim()); onAnnulled(audit); }
    catch (e) {
      if (e.status === 401) return onExpired();
      setError(e.status === 403 ? 'Solo administración puede anular.' : e.status === 409 ? 'El registro cambió o ya estaba anulado. Vuelve a la lista y ábrelo de nuevo.' : 'No se pudo confirmar la anulación. Vuelve a la lista y revisa el estado del registro antes de reintentar.');
    } finally { inFlight.current = false; setBusy(false); }
  }
  if (!open) return <div className="annul-start"><button type="button" className="danger" onClick={() => setOpen(true)}>Anular registro</button></div>;
  return <form className="annul-form" role="dialog" aria-labelledby="annul-title" onSubmit={confirm}>
    <h3 id="annul-title">¿Anular este registro enviado?</h3>
    <p>No se puede deshacer. El registro no se borra: queda como «Anulado», visible para auditoría, y sale de tableros, indicadores y listados operativos.</p>
    <p className="annulled-id">ID del registro: {record.id}</p>
    <label className="market-field">Motivo de la anulación (obligatorio)<textarea rows="3" maxLength={1000} required value={reason} onChange={e => setReason(e.target.value)} autoFocus/></label>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="form-actions"><button type="submit" className="danger" disabled={busy || !reason.trim()}>{busy ? 'Anulando…' : 'Confirmar anulación'}</button>
      <button type="button" className="secondary" disabled={busy} onClick={() => { setOpen(false); setReason(''); setError(''); }}>Cancelar</button></div>
  </form>;
}
