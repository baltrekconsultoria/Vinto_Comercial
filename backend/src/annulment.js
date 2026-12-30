// Anulación de registros enviados, igual en los tres módulos. No borra: cambia el estado a ANULADA.
import { MarketError } from './market-audits.js';

const TABLES = { mercado: 'market_audits', canal_moderno: 'canal_audits', reposicion: 'reposicion_audits' };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail = (status, code) => { throw new MarketError(status, code); };
async function transaction(db, fn) {
  if (typeof db.transaction === 'function') return db.transaction(fn);
  const c = await db.connect(); try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}

/** Datos de anulación para las respuestas; vacío si el registro no está anulado. */
export const annulmentOf = row => row.status === 'ANULADA'
  ? { annulment: { at: row.annulled_at, by: row.annulled_by, byName: row.annulled_by_name ?? null, reason: row.annulment_reason } } : {};

export async function withAnnulmentAuthor(db, row) {
  if (row.status !== 'ANULADA') return row;
  const { rows } = await db.query('SELECT name FROM users WHERE id=$1', [row.annulled_by]);
  return { ...row, annulled_by_name: rows[0]?.name ?? null };
}

/** Solo administración, con motivo y sobre la versión vista. La bitácora la escribe la base. */
export async function annulAudit(db, actor, module, id, version, data) {
  if (actor.role !== 'ADMIN') fail(403, 'FORBIDDEN');
  const table = Object.hasOwn(TABLES, module) ? TABLES[module] : fail(404, 'NOT_FOUND');
  if (typeof id !== 'string' || !uuid.test(id)) fail(404, 'NOT_FOUND');
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).some(k => k !== 'reason')) fail(422, 'INVALID_DATA');
  const reason = typeof data.reason === 'string' ? data.reason.trim() : '';
  if (!reason) fail(422, 'REASON_REQUIRED');
  if (reason.length > 1000 || reason.includes('\0')) fail(422, 'INVALID_REASON');
  await transaction(db, async tx => {
    const { rows } = await tx.query(`SELECT status,version FROM ${table} WHERE id=$1 FOR UPDATE`, [id]);
    if (!rows.length) fail(404, 'NOT_FOUND');
    if (rows[0].status !== 'ENVIADA' || rows[0].version !== version) fail(409, 'CONFLICT');
    await tx.query(`UPDATE ${table} SET status='ANULADA',annulled_at=now(),annulled_by=$1,annulment_reason=$2,version=version+1,updated_at=now() WHERE id=$3`, [actor.id, reason, id]);
  });
}
