-- Revierte 011. Solo se pierden las claves de reintento; las fotografías no se tocan.
-- Ejecutar únicamente con la versión anterior de la aplicación ya desplegada.
DROP INDEX market_attachments_upload_key_idx, canal_attachments_upload_key_idx, reposicion_attachments_upload_key_idx;
ALTER TABLE market_attachments DROP COLUMN upload_key;
ALTER TABLE canal_attachments DROP COLUMN upload_key;
ALTER TABLE reposicion_attachments DROP COLUMN upload_key;
