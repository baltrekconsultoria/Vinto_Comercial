-- Requiere 001 y 005. Versión para edición concurrente y bitácora de cuentas (sin contraseñas).
ALTER TABLE users ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version > 0);
CREATE TABLE user_change_events (
 id uuid PRIMARY KEY,
 actor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 operation text NOT NULL CHECK (operation IN ('CREATE','UPDATE','PASSWORD_RESET','PASSWORD_CHANGE')),
 before_data jsonb, after_data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX user_change_user_idx ON user_change_events(user_id, created_at);
CREATE TRIGGER user_events_no_update BEFORE UPDATE OR DELETE ON user_change_events FOR EACH ROW EXECUTE FUNCTION catalog_events_append_only();
