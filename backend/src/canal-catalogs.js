/** Catálogos activos de Canal Moderno. Fabricantes, líneas y productos son los mismos de Mercado. */
const queries = {
  // Incluye los desactivados (con su marca): un borrador puede conservar uno y la pantalla debe nombrarlo.
  formats: 'SELECT id, name, active FROM canal_formats ORDER BY name, id',
  departments: 'SELECT id, name FROM geo_departments WHERE active = true ORDER BY name, id',
  provinces: 'SELECT p.id, p.name, p.department_id AS "departmentId" FROM geo_provinces p JOIN geo_departments d ON d.id=p.department_id WHERE p.active=true AND d.active=true ORDER BY p.name, p.id',
  municipalities: 'SELECT m.id, m.name, m.province_id AS "provinceId" FROM geo_municipalities m JOIN geo_provinces p ON p.id=m.province_id JOIN geo_departments d ON d.id=p.department_id WHERE m.active=true AND p.active=true AND d.active=true ORDER BY m.name, m.id',
  chains: 'SELECT id, name FROM retail_chains WHERE active=true ORDER BY name, id',
  stores: 'SELECT s.id, s.name, s.chain_id AS "chainId", s.municipality_id AS "municipalityId" FROM retail_stores s JOIN retail_chains c ON c.id=s.chain_id JOIN geo_municipalities m ON m.id=s.municipality_id JOIN geo_provinces p ON p.id=m.province_id JOIN geo_departments d ON d.id=p.department_id WHERE s.active=true AND c.active=true AND m.active=true AND p.active=true AND d.active=true ORDER BY s.name, s.id',
  manufacturers: 'SELECT id, name, kind FROM manufacturers WHERE active=true ORDER BY name, id',
  lines: 'SELECT id, name FROM product_lines WHERE active=true ORDER BY name, id',
  products: 'SELECT pr.id, pr.name, pr.code, pr.manufacturer_id AS "manufacturerId", pr.line_id AS "lineId" FROM products pr JOIN manufacturers m ON m.id=pr.manufacturer_id JOIN product_lines l ON l.id=pr.line_id WHERE pr.active=true AND m.active=true AND l.active=true ORDER BY pr.name, pr.id',
};
export async function getCanalCatalogs(db) {
  const results = await Promise.all(Object.entries(queries).map(async ([key, sql]) => [key, (await db.query(sql)).rows]));
  return Object.fromEntries(results);
}
