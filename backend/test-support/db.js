// Base de pruebas desechable. Sin TEST_DATABASE_URL usa PGlite; con ella usa un
// PostgreSQL real, aislando cada caso en un esquema propio que se elimina al cerrar.
// Nunca apuntar TEST_DATABASE_URL a una base con datos reales.
import { randomBytes } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

export const realPostgres = !!process.env.TEST_DATABASE_URL;

export async function createTestDb() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return new PGlite();
  const schema = `t_${randomBytes(8).toString('hex')}`;
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = new pg.Pool({ connectionString: url, options: `-c search_path=${schema}`, max: 10 });
  return {
    query: (...args) => pool.query(...args),
    exec: sql => pool.query(sql),
    connect: () => pool.connect(),
    async close() {
      await pool.end();
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.end();
    },
  };
}
