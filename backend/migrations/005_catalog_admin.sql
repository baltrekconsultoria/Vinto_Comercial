CREATE TABLE catalog_change_events (
 id uuid PRIMARY KEY, actor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 entity_type text NOT NULL, entity_id uuid NOT NULL, operation text NOT NULL CHECK(operation IN ('CREATE','UPDATE')),
 before_data jsonb, after_data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX catalog_change_entity_idx ON catalog_change_events(entity_type,entity_id,created_at);
CREATE FUNCTION catalog_events_append_only() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'bitacora inmutable' USING ERRCODE='23514'; END; $$ LANGUAGE plpgsql;
CREATE TRIGGER catalog_events_no_update BEFORE UPDATE OR DELETE ON catalog_change_events FOR EACH ROW EXECUTE FUNCTION catalog_events_append_only();
