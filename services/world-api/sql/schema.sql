-- REALWORLD 3D optional database. Requires PostgreSQL 14+ with PostGIS 3.
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE TABLE IF NOT EXISTS region (
  id text PRIMARY KEY, name text NOT NULL, bbox geometry(Polygon, 4326) NOT NULL,
  overture_release text, fetched date, quality jsonb NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS building (
  id text PRIMARY KEY, region_id text NOT NULL REFERENCES region(id) ON DELETE CASCADE,
  name text, class text, height_m real NOT NULL CHECK (height_m > 0),
  height_source smallint NOT NULL CHECK (height_source BETWEEN 1 AND 4), -- 1 tag, 2 floors, 3 model estimate, 4 assumed
  footprint_source text NOT NULL, first_detected smallint, presence text, geom geometry(MultiPolygon, 4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS building_geom_idx ON building USING gist (geom);
CREATE INDEX IF NOT EXISTS building_region_idx ON building (region_id, first_detected);
CREATE TABLE IF NOT EXISTS workspace (id uuid PRIMARY KEY, token_hash text NOT NULL, created timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS bookmark (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspace(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120), camera jsonb NOT NULL, geom geometry(PointZ, 4326) NOT NULL, created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS annotation (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspace(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 1000), geom geometry(PointZ, 4326) NOT NULL, created timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS annotation_geom_idx ON annotation USING gist (geom);
CREATE TABLE IF NOT EXISTS provider_usage (day date NOT NULL DEFAULT current_date, provider text NOT NULL, requests bigint NOT NULL DEFAULT 0, daily_limit bigint, PRIMARY KEY (day, provider));
