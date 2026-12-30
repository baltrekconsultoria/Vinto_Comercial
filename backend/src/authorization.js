/** Políticas de autorización puras; el servidor debe obtener la identidad de la sesión. */
const ROLES = new Set(['OPERADOR', 'SUPERVISOR', 'ADMIN']);
const MODULES = new Set(['mercado', 'canal_moderno', 'reposicion']);
const AUDIT_STATES = new Set(['BORRADOR', 'ENVIADA', 'ANULADA']);
const ELEVATED = new Set(['SUPERVISOR', 'ADMIN']);

function validActor(actor) {
  return !!actor && typeof actor.id === 'string' && actor.id.length > 0 &&
    actor.active === true && ROLES.has(actor.role) && Array.isArray(actor.modules);
}

function enabled(actor, module) {
  return validActor(actor) && MODULES.has(module) && actor.modules.includes(module);
}

/** No pasar valores de actor o modules controlados por el cliente. */
export function isAllowed({ actor, action, module, audit } = {}) {
  if (!validActor(actor) || typeof action !== 'string') return false;
  if (action === 'admin.users' || action === 'admin.catalogs') return actor.role === 'ADMIN';
  if (!enabled(actor, module)) return false;
  if (action === 'module.access' || action === 'audit.create') return true;
  if (action === 'dashboard.read') return ELEVATED.has(actor.role);

  if (!audit || audit.module !== module || !AUDIT_STATES.has(audit.status) ||
      typeof audit.createdBy !== 'string' || audit.createdBy.length === 0) return false;
  const own = audit.createdBy === actor.id;
  if (action === 'audit.read') return own || ELEVATED.has(actor.role);
  if (action === 'audit.edit' || action === 'audit.submit') {
    return own && audit.status === 'BORRADOR';
  }
  if (action === 'audit.annul') return actor.role === 'ADMIN' && audit.status === 'ENVIADA';
  if (action === 'management.change') {
    return module === 'reposicion' && audit.status === 'ENVIADA' && ELEVATED.has(actor.role);
  }
  return false;
}
