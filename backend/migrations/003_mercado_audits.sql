-- Las auditorías se crean únicamente en Comercial, sin datos históricos de Monday.
CREATE TABLE market_audits (
 id uuid PRIMARY KEY, created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 status text NOT NULL DEFAULT 'BORRADOR' CHECK (status IN ('BORRADOR','ENVIADA')),
 version integer NOT NULL DEFAULT 1 CHECK (version > 0), data jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 submitted_at timestamptz, submitted_by uuid REFERENCES users(id) ON DELETE RESTRICT, snapshot jsonb,
 CHECK ((status='BORRADOR' AND submitted_at IS NULL AND submitted_by IS NULL AND snapshot IS NULL)
     OR (status='ENVIADA' AND submitted_at IS NOT NULL AND submitted_by IS NOT NULL AND snapshot IS NOT NULL))
);
CREATE INDEX market_audits_creator_idx ON market_audits(created_by, created_at DESC, id);
CREATE INDEX market_audits_submitted_idx ON market_audits(status, created_at DESC, id);
CREATE FUNCTION protect_sent_market_audit() RETURNS trigger AS $$
BEGIN
 IF OLD.status='ENVIADA' THEN RAISE EXCEPTION 'auditoria enviada inmutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER market_audits_immutable BEFORE UPDATE OR DELETE ON market_audits FOR EACH ROW EXECUTE FUNCTION protect_sent_market_audit();
CREATE TABLE market_submit_keys (
 actor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 key text NOT NULL, request_hash text NOT NULL, audit_id uuid NOT NULL REFERENCES market_audits(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (actor_id, key)
);
