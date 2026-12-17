-- Auditoría Canal Moderno: cadenas y salas propias del módulo; fabricantes, líneas y productos se comparten con Mercado.
CREATE TABLE retail_chains (id uuid PRIMARY KEY, name text NOT NULL CHECK (length(trim(name)) > 0), active boolean NOT NULL DEFAULT true);
CREATE TABLE retail_stores (id uuid PRIMARY KEY, chain_id uuid NOT NULL REFERENCES retail_chains(id) ON DELETE RESTRICT, municipality_id uuid NOT NULL REFERENCES geo_municipalities(id) ON DELETE RESTRICT, name text NOT NULL CHECK (length(trim(name)) > 0), active boolean NOT NULL DEFAULT true);
CREATE INDEX retail_stores_chain_idx ON retail_stores(chain_id, municipality_id);

CREATE TABLE canal_audits (
 id uuid PRIMARY KEY, created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 status text NOT NULL DEFAULT 'BORRADOR' CHECK (status IN ('BORRADOR','ENVIADA')),
 version integer NOT NULL DEFAULT 1 CHECK (version > 0), data jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 submitted_at timestamptz, submitted_by uuid REFERENCES users(id) ON DELETE RESTRICT, snapshot jsonb,
 CHECK ((status='BORRADOR' AND submitted_at IS NULL AND submitted_by IS NULL AND snapshot IS NULL)
     OR (status='ENVIADA' AND submitted_at IS NOT NULL AND submitted_by IS NOT NULL AND snapshot IS NOT NULL))
);
CREATE INDEX canal_audits_creator_idx ON canal_audits(created_by, created_at DESC, id);
CREATE INDEX canal_audits_status_idx ON canal_audits(status, created_at DESC, id);
CREATE FUNCTION protect_sent_canal_audit() RETURNS trigger AS $$
BEGIN
 IF OLD.status='ENVIADA' THEN RAISE EXCEPTION 'auditoria enviada inmutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER canal_audits_immutable BEFORE UPDATE OR DELETE ON canal_audits FOR EACH ROW EXECUTE FUNCTION protect_sent_canal_audit();
CREATE TABLE canal_submit_keys (
 actor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 key text NOT NULL, request_hash text NOT NULL, audit_id uuid NOT NULL REFERENCES canal_audits(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (actor_id, key)
);
CREATE TABLE canal_attachments (
 id uuid PRIMARY KEY, audit_id uuid NOT NULL REFERENCES canal_audits(id) ON DELETE RESTRICT,
 created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png')),
 byte_size integer NOT NULL CHECK (byte_size > 0 AND byte_size <= 3145728),
 sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
 content bytea NOT NULL CHECK (octet_length(content) = byte_size),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX canal_attachments_audit_idx ON canal_attachments(audit_id,created_at,id);
CREATE FUNCTION canal_attachment_mutability() RETURNS trigger AS $$
DECLARE audit_status text;
BEGIN
 IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'adjunto no editable' USING ERRCODE='23514'; END IF;
 SELECT status INTO audit_status FROM canal_audits WHERE id=COALESCE(NEW.audit_id,OLD.audit_id) FOR UPDATE;
 IF audit_status <> 'BORRADOR' OR audit_status IS NULL THEN RAISE EXCEPTION 'auditoria enviada inmutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER canal_attachment_guard BEFORE INSERT OR UPDATE OR DELETE ON canal_attachments FOR EACH ROW EXECUTE FUNCTION canal_attachment_mutability();
