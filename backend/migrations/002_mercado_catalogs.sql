-- Catálogos vacíos; las identidades son internas y no se fusionan por nombre.
CREATE TABLE geo_departments (id uuid PRIMARY KEY, name text NOT NULL CHECK (length(trim(name)) > 0), active boolean NOT NULL DEFAULT true);
CREATE TABLE geo_provinces (id uuid PRIMARY KEY, department_id uuid NOT NULL REFERENCES geo_departments(id) ON DELETE RESTRICT, name text NOT NULL CHECK (length(trim(name)) > 0), active boolean NOT NULL DEFAULT true);
CREATE TABLE geo_municipalities (id uuid PRIMARY KEY, province_id uuid NOT NULL REFERENCES geo_provinces(id) ON DELETE RESTRICT, name text NOT NULL CHECK (length(trim(name)) > 0), active boolean NOT NULL DEFAULT true);
CREATE TABLE establishments (id uuid PRIMARY KEY, municipality_id uuid NOT NULL REFERENCES geo_municipalities(id) ON DELETE RESTRICT, kind text NOT NULL CHECK (kind IN ('MERCADO','DISTRIBUIDOR')), name text NOT NULL CHECK (length(trim(name)) > 0), active boolean NOT NULL DEFAULT true);
CREATE TABLE manufacturers (id uuid PRIMARY KEY, name text NOT NULL CHECK (length(trim(name)) > 0), kind text NOT NULL CHECK (kind IN ('PROPIO','COMPETIDOR','PENDIENTE')), active boolean NOT NULL DEFAULT true);
CREATE TABLE product_lines (id uuid PRIMARY KEY, name text NOT NULL CHECK (length(trim(name)) > 0), active boolean NOT NULL DEFAULT true);
CREATE TABLE products (id uuid PRIMARY KEY, manufacturer_id uuid NOT NULL REFERENCES manufacturers(id) ON DELETE RESTRICT, line_id uuid NOT NULL REFERENCES product_lines(id) ON DELETE RESTRICT, code text, name text NOT NULL CHECK (length(trim(name)) > 0), active boolean NOT NULL DEFAULT true);
CREATE INDEX geo_provinces_parent_idx ON geo_provinces(department_id);
CREATE INDEX geo_municipalities_parent_idx ON geo_municipalities(province_id);
CREATE INDEX establishments_municipality_idx ON establishments(municipality_id, kind);
CREATE INDEX products_manufacturer_line_idx ON products(manufacturer_id, line_id);
