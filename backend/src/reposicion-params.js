import { randomUUID } from 'node:crypto';
import { MarketError } from './market-audits.js';
const fail = (status, code) => { throw new MarketError(status, code); };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const decimal = /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/;
const num = v => (typeof v === 'number' && Number.isFinite(v) ? String(v) : v);
async function transaction(db, fn) {
  if (typeof db.transaction === 'function') return db.transaction(fn);
  const c = await db.connect(); try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}
const event = (c, actor, type, id, before, after) => c.query('INSERT INTO catalog_change_events(id,actor_id,entity_type,entity_id,operation,before_data,after_data) VALUES ($1,$2,$3,$4,$5,$6,$7)', [randomUUID(), actor.id, type, id, before ? 'UPDATE' : 'CREATE', before && JSON.stringify(before), JSON.stringify(after)]);

export async function listParams(db) {
  const products = (await db.query(`SELECT pr.id AS "productId", pr.name, pr.code, m.name AS manufacturer, l.name AS line, rp.packs_per_crate::text AS "packsPerCrate", rp.active
    FROM replenishment_products rp JOIN products pr ON pr.id=rp.product_id JOIN manufacturers m ON m.id=pr.manufacturer_id JOIN product_lines l ON l.id=pr.line_id ORDER BY pr.name, pr.id`)).rows;
  const params = (await db.query('SELECT product_id AS "productId", department_id AS "departmentId", min_crates::text AS min, max_crates::text AS max, active, updated_at AS "updatedAt" FROM replenishment_params')).rows;
  return { items: products.map(p => ({ ...p, params: params.filter(x => x.productId === p.productId) })) };
}
/** Habilita un producto para Reposición con su divisor (packs por jaba) o lo actualiza. */
export async function savePackSetting(db, actor, productId, data) {
  if (!uuid.test(productId)) fail(404, 'NOT_FOUND');
  const keys = data && typeof data === 'object' && !Array.isArray(data) ? Object.keys(data) : null;
  if (!keys || !keys.length || keys.some(k => !['packsPerCrate', 'active'].includes(k))) fail(422, 'INVALID_DATA');
  if (data.packsPerCrate !== undefined && (!decimal.test(num(data.packsPerCrate)) || Number(data.packsPerCrate) <= 0)) fail(422, 'INVALID_PACKS_PER_CRATE');
  if (data.active !== undefined && typeof data.active !== 'boolean') fail(422, 'INVALID_ACTIVE');
  return transaction(db, async c => {
    if (!(await c.query('SELECT id FROM products WHERE id=$1 AND active', [productId])).rows.length) fail(422, 'INVALID_PRODUCT');
    const before = (await c.query('SELECT * FROM replenishment_products WHERE product_id=$1 FOR UPDATE', [productId])).rows[0] ?? null;
    if (!before && data.packsPerCrate === undefined) fail(422, 'REQUIRED_FIELDS');
    const ppc = data.packsPerCrate === undefined ? before.packs_per_crate : num(data.packsPerCrate), active = data.active ?? before?.active ?? true;
    const after = (await c.query(`INSERT INTO replenishment_products(product_id,packs_per_crate,active) VALUES ($1,$2,$3)
      ON CONFLICT (product_id) DO UPDATE SET packs_per_crate=EXCLUDED.packs_per_crate, active=EXCLUDED.active, updated_at=now() RETURNING *`, [productId, ppc, active])).rows[0];
    await event(c, actor, 'reposicion_product', productId, before, after); return { productId, packsPerCrate: after.packs_per_crate, active: after.active };
  });
}
/** Mínimo y máximo en jabas por producto y departamento: una sola configuración vigente, con historial en la bitácora de catálogos. */
export async function saveParam(db, actor, productId, departmentId, data) {
  if (!uuid.test(productId) || !uuid.test(departmentId)) fail(404, 'NOT_FOUND');
  const keys = data && typeof data === 'object' && !Array.isArray(data) ? Object.keys(data) : null;
  if (!keys || !keys.length || keys.some(k => !['min', 'max', 'active'].includes(k))) fail(422, 'INVALID_DATA');
  for (const k of ['min', 'max']) if (data[k] !== undefined && !decimal.test(num(data[k]))) fail(422, k === 'min' ? 'INVALID_MIN' : 'INVALID_MAX');
  if (data.active !== undefined && typeof data.active !== 'boolean') fail(422, 'INVALID_ACTIVE');
  return transaction(db, async c => {
    if (!(await c.query('SELECT product_id FROM replenishment_products WHERE product_id=$1 AND active', [productId])).rows.length) fail(422, 'INVALID_PRODUCT');
    if (!(await c.query('SELECT id FROM geo_departments WHERE id=$1 AND active', [departmentId])).rows.length) fail(422, 'INVALID_DEPARTMENT');
    const before = (await c.query('SELECT * FROM replenishment_params WHERE product_id=$1 AND department_id=$2 FOR UPDATE', [productId, departmentId])).rows[0] ?? null;
    if (!before && (data.min === undefined || data.max === undefined)) fail(422, 'REQUIRED_FIELDS');
    const min = data.min === undefined ? before.min_crates : num(data.min), max = data.max === undefined ? before.max_crates : num(data.max);
    if (Number(min) > Number(max)) fail(422, 'MIN_GREATER_THAN_MAX');
    const active = data.active ?? before?.active ?? true;
    const after = (await c.query(`INSERT INTO replenishment_params(id,product_id,department_id,min_crates,max_crates,active) VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (product_id,department_id) DO UPDATE SET min_crates=EXCLUDED.min_crates, max_crates=EXCLUDED.max_crates, active=EXCLUDED.active, updated_at=now() RETURNING *`, [randomUUID(), productId, departmentId, min, max, active])).rows[0];
    await event(c, actor, 'reposicion_param', after.id, before, after); return { productId, departmentId, min: after.min_crates, max: after.max_crates, active: after.active };
  });
}
