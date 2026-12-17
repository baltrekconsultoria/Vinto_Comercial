// Datos sintéticos comunes. No representan clientes ni catálogos reales.
import { readdir, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createTestDb } from './db.js';

export async function migratedDb() {
  const db = await createTestDb();
  const dir = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) await db.exec(await readFile(new URL(file, dir), 'utf8'));
  return db;
}

export async function addUser(db, role = 'OPERADOR', { login, hash = 'x', modules = ['mercado'] } = {}) {
  const id = randomUUID();
  await db.query('INSERT INTO users(id,login,name,password_hash,role) VALUES ($1,$2,$3,$4,$5)', [id, login ?? id, 'Prueba', hash, role]);
  for (const module of modules) await db.query('INSERT INTO user_modules(user_id,module) VALUES ($1,$2)', [id, module]);
  return { id, role };
}

export async function marketData(db, products = 1) {
  const [d, p, m, e, f, l] = Array.from({ length: 6 }, () => randomUUID());
  await db.query('INSERT INTO geo_departments(id,name) VALUES ($1,$2)', [d, 'Departamento sintético']);
  await db.query('INSERT INTO geo_provinces(id,department_id,name) VALUES ($1,$2,$3)', [p, d, 'Provincia sintética']);
  await db.query('INSERT INTO geo_municipalities(id,province_id,name) VALUES ($1,$2,$3)', [m, p, 'Municipio sintético']);
  await db.query('INSERT INTO establishments(id,municipality_id,kind,name) VALUES ($1,$2,$3,$4)', [e, m, 'MERCADO', 'Mercado sintético']);
  await db.query('INSERT INTO manufacturers(id,name,kind) VALUES ($1,$2,$3)', [f, 'Fabricante sintético', 'PROPIO']);
  await db.query('INSERT INTO product_lines(id,name) VALUES ($1,$2)', [l, 'Línea sintética']);
  const ids = Array.from({ length: products }, () => randomUUID());
  for (const id of ids) await db.query('INSERT INTO products(id,manufacturer_id,line_id,name) VALUES ($1,$2,$3,$4)', [id, f, l, `Producto ${id}`]);
  return {
    manufacturerId: f, lineId: l, productIds: ids,
    audit: { visitDate: '2026-12-14', departmentId: d, provinceId: p, municipalityId: m, establishmentId: e, items: ids.map(productId => ({ productId, wholesale: '10.50', retail: '11.50', consumer: '12.50' })) },
  };
}
