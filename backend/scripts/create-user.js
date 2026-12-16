import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { hashPassword } from '../src/password.js';

// Conectar stdin desde una fuente privada; no incluir contraseñas en argumentos o logs.
const { DATABASE_URL, USER_LOGIN, USER_NAME, USER_ROLE = 'ADMIN' } = process.env;
if (!DATABASE_URL || !USER_LOGIN || !USER_NAME || !['ADMIN', 'SUPERVISOR', 'OPERADOR'].includes(USER_ROLE)) throw new Error('Configure DATABASE_URL, USER_LOGIN, USER_NAME y USER_ROLE válido');
const login = USER_LOGIN.trim().toLowerCase();
if (!login || login.length > 200 || !USER_NAME.trim() || USER_NAME.length > 200) throw new Error('Datos de usuario inválidos');
let password = '';
for await (const chunk of process.stdin) { password += chunk; if (Buffer.byteLength(password) > 1025) throw new Error('Entrada demasiado larga'); }
password = password.replace(/\r?\n$/, '');
const hash = await hashPassword(password);
const pool = new pg.Pool({ connectionString: DATABASE_URL });
try {
  await pool.query('INSERT INTO users (id, login, name, password_hash, role) VALUES ($1,$2,$3,$4,$5)', [randomUUID(), login, USER_NAME.trim(), hash, USER_ROLE]);
  process.stdout.write('Usuario creado sin módulos asignados.\n');
} finally { await pool.end(); }
