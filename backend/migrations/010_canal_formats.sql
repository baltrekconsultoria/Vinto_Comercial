-- Catálogo «Formatos» de Auditoría Canal Moderno. Las auditorías guardan el identificador en sus datos
-- y el nombre en la instantánea de envío. Solo agrega una tabla: no modifica registros existentes.
CREATE TABLE canal_formats (id uuid PRIMARY KEY, name text NOT NULL CHECK (length(trim(name)) > 0), active boolean NOT NULL DEFAULT true);
