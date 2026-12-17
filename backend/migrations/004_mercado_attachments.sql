-- Binarios privados en la base comercial; no hay enlaces públicos.
CREATE TABLE market_attachments (
 id uuid PRIMARY KEY, audit_id uuid NOT NULL REFERENCES market_audits(id) ON DELETE RESTRICT,
 created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png')),
 byte_size integer NOT NULL CHECK (byte_size > 0 AND byte_size <= 3145728),
 sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
 content bytea NOT NULL CHECK (octet_length(content) = byte_size),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_attachments_audit_idx ON market_attachments(audit_id,created_at,id);
CREATE FUNCTION market_attachment_mutability() RETURNS trigger AS $$
DECLARE audit_status text;
BEGIN
 IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'adjunto no editable' USING ERRCODE='23514'; END IF;
 SELECT status INTO audit_status FROM market_audits WHERE id=COALESCE(NEW.audit_id,OLD.audit_id) FOR UPDATE;
 IF audit_status <> 'BORRADOR' OR audit_status IS NULL THEN RAISE EXCEPTION 'auditoria enviada inmutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER market_attachment_guard BEFORE INSERT OR UPDATE OR DELETE ON market_attachments FOR EACH ROW EXECUTE FUNCTION market_attachment_mutability();
