CREATE TABLE catalog_import_keys (
 actor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 key text NOT NULL, request_hash text NOT NULL, result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (actor_id,key)
);
