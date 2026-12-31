"""Loads a processed region into PostGIS.  usage: python load_region.py <public/data/region dir>"""
import gzip, json, os, sys
import mapbox_vector_tile as mvt, mercantile, numpy as np, psycopg, shapely

d = sys.argv[1]; R = json.load(open(f"{d}/region.json")); Q = json.load(open(f"{d}/quality.json")); here = os.path.dirname(os.path.abspath(__file__))
with psycopg.connect(os.environ["DATABASE_URL"]) as c:
    c.execute(open(f"{here}/sql/schema.sql").read()); c.execute("DELETE FROM region WHERE id = %s", (R["id"],))
    c.execute("INSERT INTO region VALUES (%s, %s, ST_MakeEnvelope(%s, %s, %s, %s, 4326), %s, %s, %s)", (R["id"], R["name"], *R["bbox"], R["overture_release"], R["fetched"], json.dumps(Q))); n = 0
    c.execute("CREATE TEMP TABLE t (LIKE building INCLUDING DEFAULTS) ON COMMIT DROP"); c.execute("ALTER TABLE t ALTER geom TYPE geometry")
    with c.cursor().copy("COPY t (id, region_id, name, class, height_m, height_source, footprint_source, first_detected, presence, geom) FROM STDIN") as cp:
        for k in R["tiles"]:
            x, y = map(int, k.split("/")); q = mercantile.xy_bounds(x, y, 14); D = mvt.decode(gzip.open(f"{d}/vector/14/{k}.mvtz").read())
            if "building" not in D: continue
            E = D["building"]["extent"]; conv = lambda a: np.stack([(q.left + a[:, 0] / E * (q.right - q.left)) / 20037508.342789244 * 180, np.degrees(np.arctan(np.sinh((q.bottom + a[:, 1] / E * (q.top - q.bottom)) / 6378137)))], 1)
            for f in D["building"]["features"]:
                p = f["properties"]; g = shapely.make_valid(shapely.transform(shapely.geometry.shape(f["geometry"]), conv)); g = shapely.MultiPolygon([h for h in getattr(g, "geoms", [g]) if h.geom_type == "Polygon"])
                if not g.is_empty: cp.write_row((p["i"], R["id"], p.get("n"), p.get("c"), p["h"], int(p["hs"]), p["g"], int(p.get("fy") or 0), p.get("y"), shapely.to_wkb(shapely.set_srid(g, 4326), hex=True, include_srid=True))); n += 1
    m = c.execute("INSERT INTO building SELECT DISTINCT ON (id) * FROM t ON CONFLICT DO NOTHING").rowcount
print("read", n, "loaded", m)
