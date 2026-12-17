import pg from 'pg';
import { createApp } from './app.js';
import { postgresStore } from './store.js';

const { DATABASE_URL, APP_ORIGIN, PORT = '3001', HOST = '127.0.0.1' } = process.env;
if (!DATABASE_URL || !APP_ORIGIN) throw new Error('DATABASE_URL y APP_ORIGIN son obligatorios');
const pool = new pg.Pool({ connectionString: DATABASE_URL });
// Sin este manejador, el corte de una conexión inactiva detiene el proceso.
pool.on('error', error => process.stderr.write(`Conexión PostgreSQL interrumpida: ${error.code ?? error.name}\n`));
await pool.query('SELECT 1');
const server = await createApp({ store: postgresStore(pool), db: pool, origin: APP_ORIGIN });
server.listen(Number(PORT), HOST, () => process.stdout.write('Servidor Comercial iniciado\n'));
async function stop() { server.close(async () => { await pool.end(); }); }
process.on('SIGTERM', stop); process.on('SIGINT', stop);
