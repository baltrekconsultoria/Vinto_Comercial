import { randomUUID } from 'node:crypto';
import { MarketError } from './market-audits.js';
import { hashPassword, verifyPassword } from './password.js';
import { tokenHash } from './store.js';

const fail = (status, code) => { throw new MarketError(status, code); };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROLES = ['OPERADOR', 'SUPERVISOR', 'ADMIN'];
const MODULES = ['mercado', 'canal_moderno', 'reposicion'];
const PAGE = 100;

async function transaction(db, fn) {
  if (typeof db.transaction === 'function') return db.transaction(fn);
  const client = await db.connect();
  try { await client.query('BEGIN'); const result = await fn(client); await client.query('COMMIT'); return result; }
  catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

// Las operaciones administrativas se serializan y revalidan al actor: así dos
// administradores no pueden degradarse entre sí y dejar la plataforma sin ninguno.
function asAdmin(db, actor, fn) {
  return transaction(db, async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended('user-admin', 0))");
    const current = await tx.query("SELECT id FROM users WHERE id=$1 AND active AND role='ADMIN'", [actor.id]);
    if (!current.rows.length) fail(403, 'FORBIDDEN');
    return fn(tx);
  });
}

const object = (data, keys) => {
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Object.keys(data).length || Object.keys(data).some(k => !keys.includes(k))) fail(422, 'INVALID_DATA');
};
const text = (value, code) => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 200 || value.includes('\0')) fail(422, code);
  return value.trim();
};
function checkFields(data) {
  if (data.role !== undefined && !ROLES.includes(data.role)) fail(422, 'INVALID_ROLE');
  if (data.active !== undefined && typeof data.active !== 'boolean') fail(422, 'INVALID_ACTIVE');
  if (data.modules !== undefined && (!Array.isArray(data.modules) || data.modules.some(m => !MODULES.includes(m)) || new Set(data.modules).size !== data.modules.length)) fail(422, 'INVALID_MODULES');
}
async function newHash(password) {
  if (typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password) > 1024) fail(422, 'WEAK_PASSWORD');
  return hashPassword(password);
}

// Nunca incluye el hash de la contraseña.
async function view(db, id) {
  const { rows } = await db.query('SELECT id, login, name, role, active, version FROM users WHERE id=$1', [id]);
  if (!rows.length) fail(404, 'NOT_FOUND');
  const modules = await db.query('SELECT module FROM user_modules WHERE user_id=$1 ORDER BY module', [id]);
  return { ...rows[0], modules: modules.rows.map(r => r.module) };
}
const record = (db, actorId, userId, operation, before, after) => db.query(
  'INSERT INTO user_change_events(id,actor_id,user_id,operation,before_data,after_data) VALUES ($1,$2,$3,$4,$5,$6)',
  [randomUUID(), actorId, userId, operation, before && JSON.stringify(before), JSON.stringify(after)]);
async function setModules(db, id, modules) {
  await db.query('DELETE FROM user_modules WHERE user_id=$1', [id]);
  for (const module of modules) await db.query('INSERT INTO user_modules(user_id,module) VALUES ($1,$2)', [id, module]);
}

export async function listUsers(db, cursor = null) {
  if (cursor !== null) {
    if (!uuid.test(cursor) || !(await db.query('SELECT id FROM users WHERE id=$1', [cursor])).rows.length) fail(400, 'INVALID_CURSOR');
  }
  const { rows } = await db.query(`SELECT u.id, u.login, u.name, u.role, u.active, u.version,
      ARRAY(SELECT module FROM user_modules WHERE user_id=u.id ORDER BY module) AS modules
    FROM users u WHERE ($1::uuid IS NULL OR u.login > (SELECT login FROM users WHERE id=$1))
    ORDER BY u.login LIMIT ${PAGE + 1}`, [cursor]);
  const items = rows.slice(0, PAGE);
  return { items, nextCursor: rows.length > PAGE ? items.at(-1).id : null };
}

export async function createUser(db, actor, data) {
  object(data, ['login', 'name', 'role', 'password', 'modules']);
  const login = text(data.login, 'INVALID_LOGIN').toLowerCase();
  const name = text(data.name, 'INVALID_NAME');
  if (data.role === undefined) fail(422, 'INVALID_ROLE');
  checkFields(data);
  const hash = await newHash(data.password);
  return asAdmin(db, actor, async tx => {
    if ((await tx.query('SELECT id FROM users WHERE login=$1', [login])).rows.length) fail(409, 'LOGIN_TAKEN');
    const id = randomUUID();
    await tx.query('INSERT INTO users(id,login,name,password_hash,role) VALUES ($1,$2,$3,$4,$5)', [id, login, name, hash, data.role]);
    await setModules(tx, id, data.modules ?? []);
    const user = await view(tx, id);
    await record(tx, actor.id, id, 'CREATE', null, user);
    return user;
  });
}

export async function updateUser(db, actor, id, version, data) {
  if (!uuid.test(id)) fail(404, 'NOT_FOUND');
  object(data, ['name', 'role', 'active', 'modules']);
  checkFields(data);
  const name = data.name === undefined ? undefined : text(data.name, 'INVALID_NAME');
  return asAdmin(db, actor, async tx => {
    const before = await view(tx, id);
    if (before.version !== version) fail(409, 'CONFLICT');
    if (id === actor.id && ((data.role !== undefined && data.role !== before.role) || data.active === false)) fail(422, 'SELF_CHANGE');
    // La desactivación revoca las sesiones mediante el trigger de 001.
    await tx.query('UPDATE users SET name=$2, role=$3, active=$4, version=version+1 WHERE id=$1',
      [id, name ?? before.name, data.role ?? before.role, data.active ?? before.active]);
    if (data.modules !== undefined) await setModules(tx, id, data.modules);
    const user = await view(tx, id);
    await record(tx, actor.id, id, 'UPDATE', before, user);
    return user;
  });
}

export async function resetPassword(db, actor, id, data) {
  if (!uuid.test(id)) fail(404, 'NOT_FOUND');
  object(data, ['password']);
  // La propia contraseña se cambia demostrando la actual.
  if (id === actor.id) fail(422, 'SELF_CHANGE');
  const hash = await newHash(data.password);
  return asAdmin(db, actor, async tx => {
    const before = await view(tx, id);
    await tx.query('UPDATE users SET password_hash=$2, version=version+1 WHERE id=$1', [id, hash]);
    await tx.query('UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [id]);
    const user = await view(tx, id);
    await record(tx, actor.id, id, 'PASSWORD_RESET', before, user);
    return user;
  });
}

export async function changeOwnPassword(db, actor, currentToken, currentPassword, newPassword) {
  const found = await db.query('SELECT password_hash FROM users WHERE id=$1 AND active', [actor.id]);
  const old = found.rows[0]?.password_hash;
  if (!old || !(await verifyPassword(currentPassword, old))) fail(403, 'WRONG_PASSWORD');
  const hash = await newHash(newPassword);
  await transaction(db, async tx => {
    const updated = await tx.query('UPDATE users SET password_hash=$2, version=version+1 WHERE id=$1 AND password_hash=$3 AND active RETURNING id', [actor.id, hash, old]);
    if (!updated.rows.length) fail(409, 'CONFLICT');
    // Se conserva solo la sesión desde la que se hizo el cambio.
    await tx.query('UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL AND token_hash<>$2', [actor.id, tokenHash(currentToken)]);
    await record(tx, actor.id, actor.id, 'PASSWORD_CHANGE', null, await view(tx, actor.id));
  });
}
