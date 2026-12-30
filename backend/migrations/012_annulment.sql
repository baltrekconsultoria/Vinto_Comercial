-- Anulación controlada de registros enviados en los tres módulos. No borra nada: el registro pasa de
-- ENVIADA a ANULADA, conserva datos, instantánea, fotografías y gestión, y queda cerrado para siempre.
-- Requiere 001-009. Aplicar en una sola transacción (psql --single-transaction).

-- Bitácora de anulaciones: solo inserción. La escribe el disparador, en la misma transacción que la anulación.
CREATE TABLE record_annulments (
 module text NOT NULL CHECK (module IN ('mercado','canal_moderno','reposicion')),
 audit_id uuid NOT NULL,
 actor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 1000),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (module, audit_id)
);
CREATE TRIGGER record_annulments_append_only BEFORE UPDATE OR DELETE ON record_annulments FOR EACH ROW EXECUTE FUNCTION catalog_events_append_only();

CREATE FUNCTION protect_closed_audit() RETURNS trigger AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.status='ANULADA' THEN RAISE EXCEPTION 'solo se anulan registros enviados' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.status='ANULADA' THEN RAISE EXCEPTION 'registro anulado inmutable' USING ERRCODE='23514'; END IF;
 IF OLD.status='ENVIADA' THEN
  -- Única transición admitida: anular, sin tocar nada de lo enviado.
  IF TG_OP='UPDATE' THEN
   IF NEW.status='ANULADA'
      AND (to_jsonb(NEW) - ARRAY['status','version','updated_at','annulled_at','annulled_by','annulment_reason'])
        = (to_jsonb(OLD) - ARRAY['status','version','updated_at','annulled_at','annulled_by','annulment_reason']) THEN
    INSERT INTO record_annulments(module,audit_id,actor_id,reason,created_at) VALUES (TG_ARGV[0], OLD.id, NEW.annulled_by, NEW.annulment_reason, NEW.annulled_at);
    RETURN NEW;
   END IF;
  END IF;
  RAISE EXCEPTION 'auditoria enviada inmutable' USING ERRCODE='23514';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF NEW.status='ANULADA' THEN RAISE EXCEPTION 'solo se anulan registros enviados' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$$ LANGUAGE plpgsql;

ALTER TABLE market_audits ADD COLUMN annulled_at timestamptz, ADD COLUMN annulled_by uuid REFERENCES users(id) ON DELETE RESTRICT, ADD COLUMN annulment_reason text;
ALTER TABLE market_audits DROP CONSTRAINT market_audits_status_check, DROP CONSTRAINT market_audits_check;
ALTER TABLE market_audits ADD CONSTRAINT market_audits_status_check CHECK (status IN ('BORRADOR','ENVIADA','ANULADA'));
ALTER TABLE market_audits ADD CONSTRAINT market_audits_check CHECK (
 (status='BORRADOR' AND submitted_at IS NULL AND submitted_by IS NULL AND snapshot IS NULL)
 OR (status<>'BORRADOR' AND submitted_at IS NOT NULL AND submitted_by IS NOT NULL AND snapshot IS NOT NULL));
ALTER TABLE market_audits ADD CONSTRAINT market_audits_annulment_check CHECK (
 (status<>'ANULADA' AND annulled_at IS NULL AND annulled_by IS NULL AND annulment_reason IS NULL)
 OR (status='ANULADA' AND annulled_at IS NOT NULL AND annulled_by IS NOT NULL AND annulment_reason IS NOT NULL AND length(trim(annulment_reason)) BETWEEN 1 AND 1000));
DROP TRIGGER market_audits_immutable ON market_audits;
DROP FUNCTION protect_sent_market_audit();
CREATE TRIGGER market_audits_immutable BEFORE INSERT OR UPDATE OR DELETE ON market_audits FOR EACH ROW EXECUTE FUNCTION protect_closed_audit('mercado');

ALTER TABLE canal_audits ADD COLUMN annulled_at timestamptz, ADD COLUMN annulled_by uuid REFERENCES users(id) ON DELETE RESTRICT, ADD COLUMN annulment_reason text;
ALTER TABLE canal_audits DROP CONSTRAINT canal_audits_status_check, DROP CONSTRAINT canal_audits_check;
ALTER TABLE canal_audits ADD CONSTRAINT canal_audits_status_check CHECK (status IN ('BORRADOR','ENVIADA','ANULADA'));
ALTER TABLE canal_audits ADD CONSTRAINT canal_audits_check CHECK (
 (status='BORRADOR' AND submitted_at IS NULL AND submitted_by IS NULL AND snapshot IS NULL)
 OR (status<>'BORRADOR' AND submitted_at IS NOT NULL AND submitted_by IS NOT NULL AND snapshot IS NOT NULL));
ALTER TABLE canal_audits ADD CONSTRAINT canal_audits_annulment_check CHECK (
 (status<>'ANULADA' AND annulled_at IS NULL AND annulled_by IS NULL AND annulment_reason IS NULL)
 OR (status='ANULADA' AND annulled_at IS NOT NULL AND annulled_by IS NOT NULL AND annulment_reason IS NOT NULL AND length(trim(annulment_reason)) BETWEEN 1 AND 1000));
DROP TRIGGER canal_audits_immutable ON canal_audits;
DROP FUNCTION protect_sent_canal_audit();
CREATE TRIGGER canal_audits_immutable BEFORE INSERT OR UPDATE OR DELETE ON canal_audits FOR EACH ROW EXECUTE FUNCTION protect_closed_audit('canal_moderno');

ALTER TABLE reposicion_audits ADD COLUMN annulled_at timestamptz, ADD COLUMN annulled_by uuid REFERENCES users(id) ON DELETE RESTRICT, ADD COLUMN annulment_reason text;
ALTER TABLE reposicion_audits DROP CONSTRAINT reposicion_audits_status_check, DROP CONSTRAINT reposicion_audits_check;
ALTER TABLE reposicion_audits ADD CONSTRAINT reposicion_audits_status_check CHECK (status IN ('BORRADOR','ENVIADA','ANULADA'));
ALTER TABLE reposicion_audits ADD CONSTRAINT reposicion_audits_check CHECK (
 (status='BORRADOR' AND submitted_at IS NULL AND submitted_by IS NULL AND snapshot IS NULL)
 OR (status<>'BORRADOR' AND submitted_at IS NOT NULL AND submitted_by IS NOT NULL AND snapshot IS NOT NULL));
ALTER TABLE reposicion_audits ADD CONSTRAINT reposicion_audits_annulment_check CHECK (
 (status<>'ANULADA' AND annulled_at IS NULL AND annulled_by IS NULL AND annulment_reason IS NULL)
 OR (status='ANULADA' AND annulled_at IS NOT NULL AND annulled_by IS NOT NULL AND annulment_reason IS NOT NULL AND length(trim(annulment_reason)) BETWEEN 1 AND 1000));
DROP TRIGGER reposicion_audits_immutable ON reposicion_audits;
DROP FUNCTION protect_sent_reposicion_audit();
CREATE TRIGGER reposicion_audits_immutable BEFORE INSERT OR UPDATE OR DELETE ON reposicion_audits FOR EACH ROW EXECUTE FUNCTION protect_closed_audit('reposicion');

