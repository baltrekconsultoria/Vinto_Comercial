import { createHash, randomBytes, randomUUID } from 'node:crypto';
export const tokenHash = token => createHash('sha256').update(token).digest('hex');

export function postgresStore(db) {
  return {
    async findUser(login) {
      const { rows } = await db.query('SELECT id, login, name, password_hash, role, active FROM users WHERE login = $1', [login]);
      return rows[0] ?? null;
    },
    async createSession(userId, passwordHash = null) {
      const token = randomBytes(32).toString('base64url');
      const result = await db.query("WITH active_user AS (SELECT id FROM users WHERE id = $2 AND active = true AND ($4::text IS NULL OR password_hash = $4) FOR UPDATE) INSERT INTO sessions (id, user_id, token_hash, expires_at) SELECT $1, id, $3, now() + interval '12 hours' FROM active_user RETURNING id", [randomUUID(), userId, tokenHash(token), passwordHash]);
      // Cuenta desactivada o contraseña cambiada mientras se verificaba.
      if (!result.rows.length) return null;
      return token;
    },
    async getSession(token) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
      const { rows } = await db.query(`SELECT u.id, u.login, u.name, u.role, u.active,
        COALESCE(array_agg(um.module) FILTER (WHERE um.module IS NOT NULL), ARRAY[]::text[]) AS modules
        FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN user_modules um ON um.user_id = u.id
        WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now() AND u.active = true
        GROUP BY u.id`, [tokenHash(token)]);
      return rows[0] ?? null;
    },
    async revokeSession(token) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return;
      await db.query('UPDATE sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL', [tokenHash(token)]);
    },
  };
}
