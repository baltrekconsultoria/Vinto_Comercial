-- Revierte 012. Solo si todavía no se anuló ningún registro: con anulaciones se detiene sin cambiar nada,
-- porque volver atrás borraría su trazabilidad. Aplicar en una sola transacción (psql --single-transaction)
-- y con la versión anterior de la aplicación ya desplegada.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM record_annulments) THEN RAISE EXCEPTION 'hay registros anulados: no se revierte'; END IF;
END $$;

DROP TRIGGER market_audits_immutable ON market_audits;
ALTER TABLE market_audits DROP CONSTRAINT market_audits_annulment_check, DROP CONSTRAINT market_audits_status_check, DROP CONSTRAINT market_audits_check;
ALTER TABLE market_audits DROP COLUMN annulled_at, DROP COLUMN annulled_by, DROP COLUMN annulment_reason;
ALTER TABLE market_audits ADD CONSTRAINT market_audits_status_check CHECK (status IN ('BORRADOR','ENVIADA'));
ALTER TABLE market_audits ADD CONSTRAINT market_audits_check CHECK ((status='BORRADOR' AND submitted_at IS NULL AND submitted_by IS NULL AND snapshot IS NULL)
     OR (status='ENVIADA' AND submitted_at IS NOT NULL AND submitted_by IS NOT NULL AND snapshot IS NOT NULL));
CREATE FUNCTION protect_sent_market_audit() RETURNS trigger AS $$
BEGIN
 IF OLD.status='ENVIADA' THEN RAISE EXCEPTION 'auditoria enviada inmutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER market_audits_immutable BEFORE UPDATE OR DELETE ON market_audits FOR EACH ROW EXECUTE FUNCTION protect_sent_market_audit();

DROP TRIGGER canal_audits_immutable ON canal_audits;
ALTER TABLE canal_audits DROP CONSTRAINT canal_audits_annulment_check, DROP CONSTRAINT canal_audits_status_check, DROP CONSTRAINT canal_audits_check;
ALTER TABLE canal_audits DROP COLUMN annulled_at, DROP COLUMN annulled_by, DROP COLUMN annulment_reason;
ALTER TABLE canal_audits ADD CONSTRAINT canal_audits_status_check CHECK (status IN ('BORRADOR','ENVIADA'));
ALTER TABLE canal_audits ADD CONSTRAINT canal_audits_check CHECK ((status='BORRADOR' AND submitted_at IS NULL AND submitted_by IS NULL AND snapshot IS NULL)
     OR (status='ENVIADA' AND submitted_at IS NOT NULL AND submitted_by IS NOT NULL AND snapshot IS NOT NULL));
CREATE FUNCTION protect_sent_canal_audit() RETURNS trigger AS $$
BEGIN
 IF OLD.status='ENVIADA' THEN RAISE EXCEPTION 'auditoria enviada inmutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER canal_audits_immutable BEFORE UPDATE OR DELETE ON canal_audits FOR EACH ROW EXECUTE FUNCTION protect_sent_canal_audit();

DROP TRIGGER reposicion_audits_immutable ON reposicion_audits;
ALTER TABLE reposicion_audits DROP CONSTRAINT reposicion_audits_annulment_check, DROP CONSTRAINT reposicion_audits_status_check, DROP CONSTRAINT reposicion_audits_check;
ALTER TABLE reposicion_audits DROP COLUMN annulled_at, DROP COLUMN annulled_by, DROP COLUMN annulment_reason;
ALTER TABLE reposicion_audits ADD CONSTRAINT reposicion_audits_status_check CHECK (status IN ('BORRADOR','ENVIADA'));
ALTER TABLE reposicion_audits ADD CONSTRAINT reposicion_audits_check CHECK ((status='BORRADOR' AND submitted_at IS NULL AND submitted_by IS NULL AND snapshot IS NULL)
     OR (status='ENVIADA' AND submitted_at IS NOT NULL AND submitted_by IS NOT NULL AND snapshot IS NOT NULL));
CREATE FUNCTION protect_sent_reposicion_audit() RETURNS trigger AS $$
BEGIN
 IF OLD.status='ENVIADA' THEN RAISE EXCEPTION 'auditoria enviada inmutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER reposicion_audits_immutable BEFORE UPDATE OR DELETE ON reposicion_audits FOR EACH ROW EXECUTE FUNCTION protect_sent_reposicion_audit();

DROP FUNCTION protect_closed_audit();
DROP TABLE record_annulments;
