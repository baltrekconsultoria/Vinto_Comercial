import { getCanalCatalogs } from './canal-catalogs.js';
/** Catálogos de Reposición: ubicación, cadenas y salas como en Canal Moderno; productos habilitados con su divisor y parámetros vigentes por departamento. */
export async function getReposicionCatalogs(db) {
  const base = await getCanalCatalogs(db);
  const products = (await db.query(`SELECT pr.id, pr.name, pr.code, rp.packs_per_crate::text AS "packsPerCrate", m.name AS manufacturer, l.name AS line
    FROM replenishment_products rp JOIN products pr ON pr.id=rp.product_id JOIN manufacturers m ON m.id=pr.manufacturer_id JOIN product_lines l ON l.id=pr.line_id
    WHERE rp.active AND pr.active AND m.active AND l.active ORDER BY pr.name, pr.id`)).rows;
  const params = (await db.query('SELECT product_id AS "productId", department_id AS "departmentId", min_crates::text AS min, max_crates::text AS max FROM replenishment_params WHERE active')).rows;
  return { departments: base.departments, provinces: base.provinces, municipalities: base.municipalities, chains: base.chains, stores: base.stores, products, params };
}
