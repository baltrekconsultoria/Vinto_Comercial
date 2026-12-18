-- Reposición Canal Moderno: registros con estado de inventario congelado, parámetros por producto y departamento, y bitácora de gestión.
-- Cadenas, salas, productos y ubicaciones se comparten con Canal Moderno y Mercado.
CREATE TABLE replenishment_products (
 product_id uuid PRIMARY KEY REFERENCES products(id) ON DELETE RESTRICT,
 packs_per_crate numeric(12,2) NOT NULL CHECK (packs_per_crate > 0),
 active boolean NOT NULL DEFAULT true,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE replenishment_params (
 id uuid PRIMARY KEY, product_id uuid NOT NULL REFERENCES replenishment_products(product_id) ON DELETE RESTRICT,
 department_id uuid NOT NULL REFERENCES geo_departments(id) ON DELETE RESTRICT,
 min_crates numeric(12,2) NOT NULL CHECK (min_crates >= 0), max_crates numeric(12,2) NOT NULL,
 active boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (max_crates >= min_crates), UNIQUE (product_id, department_id)
);
CREATE SEQUENCE reposicion_audit_number;

CREATE TABLE reposicion_audits (
 id uuid PRIMARY KEY, created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 status text NOT NULL DEFAULT 'BORRADOR' CHECK (status IN ('BORRADOR','ENVIADA')),
 version integer NOT NULL DEFAULT 1 CHECK (version > 0), data jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 submitted_at timestamptz, submitted_by uuid REFERENCES users(id) ON DELETE RESTRICT, snapshot jsonb,
 CHECK ((status='BORRADOR' AND submitted_at IS NULL AND submitted_by IS NULL AND snapshot IS NULL)
     OR (status='ENVIADA' AND submitted_at IS NOT NULL AND submitted_by IS NOT NULL AND snapshot IS NOT NULL))
);
CREATE INDEX reposicion_audits_creator_idx ON reposicion_audits(created_by, created_at DESC, id);
CREATE INDEX reposicion_audits_status_idx ON reposicion_audits(status, created_at DESC, id);
CREATE FUNCTION protect_sent_reposicion_audit() RETURNS trigger AS $$
BEGIN
 IF OLD.status='ENVIADA' THEN RAISE EXCEPTION 'auditoria enviada inmutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER reposicion_audits_immutable BEFORE UPDATE OR DELETE ON reposicion_audits FOR EACH ROW EXECUTE FUNCTION protect_sent_reposicion_audit();
CREATE TABLE reposicion_submit_keys (
 actor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 key text NOT NULL, request_hash text NOT NULL, audit_id uuid NOT NULL REFERENCES reposicion_audits(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (actor_id, key)
);
CREATE TABLE reposicion_attachments (
 id uuid PRIMARY KEY, audit_id uuid NOT NULL REFERENCES reposicion_audits(id) ON DELETE RESTRICT,
 created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png')),
 byte_size integer NOT NULL CHECK (byte_size > 0 AND byte_size <= 3145728),
 sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
 content bytea NOT NULL CHECK (octet_length(content) = byte_size),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reposicion_attachments_audit_idx ON reposicion_attachments(audit_id,created_at,id);
CREATE FUNCTION reposicion_attachment_mutability() RETURNS trigger AS $$
DECLARE audit_status text;
BEGIN
 IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'adjunto no editable' USING ERRCODE='23514'; END IF;
 SELECT status INTO audit_status FROM reposicion_audits WHERE id=COALESCE(NEW.audit_id,OLD.audit_id) FOR UPDATE;
 IF audit_status <> 'BORRADOR' OR audit_status IS NULL THEN RAISE EXCEPTION 'auditoria enviada inmutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER reposicion_attachment_guard BEFORE INSERT OR UPDATE OR DELETE ON reposicion_attachments FOR EACH ROW EXECUTE FUNCTION reposicion_attachment_mutability();

-- Gestión por línea (auditoría + producto). Solo inserción; el estado vigente es el del último evento (sin eventos: PENDIENTE).
CREATE TABLE reposicion_management_events (
 id uuid PRIMARY KEY, audit_id uuid NOT NULL REFERENCES reposicion_audits(id) ON DELETE RESTRICT,
 product_id uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT, seq integer NOT NULL CHECK (seq > 0),
 from_state text NOT NULL CHECK (from_state IN ('PENDIENTE','EN_GESTION','EN_ESPERA','ATENDIDO','NO_PROCEDE','CLIENTE_NO_REQUIERE')),
 to_state text NOT NULL CHECK (to_state IN ('PENDIENTE','EN_GESTION','EN_ESPERA','ATENDIDO','NO_PROCEDE','CLIENTE_NO_REQUIERE')),
 actor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT, note text CHECK (note IS NULL OR length(note) <= 1000),
 idem_key text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (audit_id, product_id, seq), UNIQUE (actor_id, idem_key, audit_id, product_id),
 CHECK (from_state <> to_state OR note IS NOT NULL)
);
CREATE INDEX reposicion_management_audit_idx ON reposicion_management_events(audit_id, product_id, seq);
CREATE FUNCTION reposicion_management_guard() RETURNS trigger AS $$
DECLARE audit_status text;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'bitacora inmutable' USING ERRCODE='23514'; END IF;
 SELECT status INTO audit_status FROM reposicion_audits WHERE id=NEW.audit_id;
 IF audit_status IS DISTINCT FROM 'ENVIADA' THEN RAISE EXCEPTION 'solo auditorias enviadas' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER reposicion_management_guard BEFORE INSERT OR UPDATE OR DELETE ON reposicion_management_events FOR EACH ROW EXECUTE FUNCTION reposicion_management_guard();
