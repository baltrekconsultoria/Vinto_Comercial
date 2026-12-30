-- Clave de reintento de cada fotografía: si la respuesta de una subida se pierde, repetirla con la
-- misma clave devuelve el archivo ya guardado en lugar de duplicarlo. Las filas existentes quedan en NULL.
ALTER TABLE market_attachments ADD COLUMN upload_key text;
ALTER TABLE canal_attachments ADD COLUMN upload_key text;
ALTER TABLE reposicion_attachments ADD COLUMN upload_key text;
CREATE UNIQUE INDEX market_attachments_upload_key_idx ON market_attachments(audit_id, upload_key) WHERE upload_key IS NOT NULL;
CREATE UNIQUE INDEX canal_attachments_upload_key_idx ON canal_attachments(audit_id, upload_key) WHERE upload_key IS NOT NULL;
CREATE UNIQUE INDEX reposicion_attachments_upload_key_idx ON reposicion_attachments(audit_id, upload_key) WHERE upload_key IS NOT NULL;
