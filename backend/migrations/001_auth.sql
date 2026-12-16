-- Ejecutar únicamente en una base independiente destinada a Vinto Comercial.
CREATE TABLE users (
  id uuid PRIMARY KEY,
  login text NOT NULL UNIQUE CHECK (login = lower(login) AND length(login) BETWEEN 1 AND 200),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('OPERADOR', 'SUPERVISOR', 'ADMIN')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE user_modules (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  module text NOT NULL CHECK (module IN ('mercado', 'canal_moderno', 'reposicion')),
  PRIMARY KEY (user_id, module)
);
CREATE TABLE sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (expires_at > created_at)
);
CREATE INDEX sessions_user_id_idx ON sessions(user_id);
CREATE INDEX sessions_expires_at_idx ON sessions(expires_at);

-- La desactivación revoca sesiones de forma permanente, incluso tras reactivar.
CREATE FUNCTION revoke_sessions_on_deactivation() RETURNS trigger AS $$
BEGIN
  IF OLD.active = true AND NEW.active = false THEN
    UPDATE sessions SET revoked_at = now() WHERE user_id = NEW.id AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER users_revoke_on_deactivate AFTER UPDATE OF active ON users
FOR EACH ROW EXECUTE FUNCTION revoke_sessions_on_deactivation();
