"""Reproject open data to a local metric frame (UTM 49S minus origin), derive heights with
provenance, and build a ground surface from the 30 m surface model."""
import json, math
import numpy as np
import rasterio
from pyproj import Transformer
from shapely.geometry import shape, Polygon, LineString, box, Point
from shapely.ops import unary_union
from shapely.strtree import STRtree
from config import BBOX, RAW, OUT, ROOT, CRS_GEO, CRS_PROJ, VERTICAL_DATUM

fwd = Transformer.from_crs(CRS_GEO, CRS_PROJ, always_xy=True)
inv = Transformer.from_crs(CRS_PROJ, CRS_GEO, always_xy=True)
evidence = json.loads((ROOT / "reality" / "evidence.json").read_text())

osm = json.loads((RAW / "osm_extract.json").read_text())["elements"]
nodes = {e["id"]: (e["lon"], e["lat"]) for e in osm if e["type"] == "node"}
ways = {e["id"]: e for e in osm if e["type"] == "way"}

# origin: mean of the church footprint vertices, rounded to 1 cm
church = [fwd.transform(*nodes[n]) for n in ways[1418750680]["nodes"][:-1]]
OX, OY = (round(float(np.mean([p[i] for p in church])), 2) for i in (0, 1))
local = lambda lon, lat: tuple(round(v - o, 3) for v, o in zip(fwd.transform(lon, lat), (OX, OY)))

corners = [local(BBOX[0], BBOX[1]), local(BBOX[2], BBOX[1]), local(BBOX[2], BBOX[3]), local(BBOX[0], BBOX[3])]
area = Polygon(corners)

# ---- ground surface -------------------------------------------------------
STEP = 10.0
minx, miny, maxx, maxy = area.bounds
xs = np.arange(math.floor(minx), math.ceil(maxx) + STEP, STEP)
ys = np.arange(math.floor(miny), math.ceil(maxy) + STEP, STEP)

overture = json.loads((RAW / "overture_buildings.geojson").read_text())["features"]
def to_local_polys(geom):
    g = shape(geom)
    for part in getattr(g, "geoms", [g]):
        p = Polygon([local(*c[:2]) for c in part.exterior.coords])
        if p.is_valid and p.area > 4:
            yield p

footprints = [(f, p) for f in overture for p in to_local_polys(f["geometry"]) if area.intersects(p)]

with rasterio.open(RAW / "copernicus_glo30_crop.tif") as src:
    dem = src.read(1).astype(float)
    tr = src.transform
rows, cols = np.indices(dem.shape)
lon = tr.c + (cols + 0.5) * tr.a
lat = tr.f + (rows + 0.5) * tr.e
px, py = fwd.transform(lon, lat)
px, py = px - OX, py - OY
tree = STRtree([p for _, p in footprints])
cell = np.zeros(dem.shape, dtype=float)
for i in range(dem.shape[0]):
    for j in range(dem.shape[1]):
        sq = box(px[i, j] - 15, py[i, j] - 15, px[i, j] + 15, py[i, j] + 15)
        cell[i, j] = sum(footprints[k][1].intersection(sq).area for k in tree.query(sq)) / sq.area
ground_mask = cell < 0.25  # cells mostly free of mapped roofs
gx, gy, gz = px[ground_mask], py[ground_mask], dem[ground_mask]

def ground_raw(x, y):
    d2 = (gx - x) ** 2 + (gy - y) ** 2
    idx = np.argpartition(d2, 8)[:8]
    w = 1.0 / (d2[idx] + 225.0)
    return float(np.sum(w * np.minimum(gz[idx], np.median(gz[idx]) + 1.0)) / w.sum())

grid = np.array([[ground_raw(x, y) for x in xs] for y in ys])
ORIGIN_Z = round(ground_raw(0, 0), 3)
grid = np.round(grid - ORIGIN_Z, 3)

def ground(x, y):
    fx = np.clip((x - xs[0]) / STEP, 0, len(xs) - 1.001)
    fy = np.clip((y - ys[0]) / STEP, 0, len(ys) - 1.001)
    i, j = int(fy), int(fx)
    a, b = fx - j, fy - i
    return float((grid[i, j] * (1 - a) + grid[i, j + 1] * a) * (1 - b) + (grid[i + 1, j] * (1 - a) + grid[i + 1, j + 1] * a) * b)

# ---- buildings ------------------------------------------------------------
LEVEL_M = 3.5
ROOF_COLOURS = {"tile", "concrete", "tin", "asbestos"}
buildings = []
for f, poly in footprints:
    p = f["properties"]
    rec = str(p.get("record_id") or "")
    osm_id = int(rec[1:].split("@")[0]) if p["dataset"] == "OpenStreetMap" and rec[:1] == "w" else None
    tags = ways.get(osm_id, {}).get("tags", {})
    key = f"way/{osm_id}" if osm_id else None
    ev = evidence["features"].get(key)

    def num(v):
        try: return float(str(v).split()[0])
        except (ValueError, IndexError): return None

    h, levels = num(tags.get("height")), num(tags.get("building:levels")) or p.get("num_floors")
    if h and h >= 3 and (not levels or h >= levels * 2.5):
        height, method = h, "OSM height tag" + (" (mapper's estimate)" if tags.get("source:height") == "estimated" else "")
    elif levels:
        height, method = levels * LEVEL_M, f"estimate: {levels:g} mapped floors x {LEVEL_M} m"
    else:
        height, method = LEVEL_M + 0.5, "assumption: one storey (no height or floor record)"
    fidelity = "E" if method.startswith("assumption") else "D"
    ring = list(poly.exterior.coords)[:-1]
    if Polygon(ring).exterior.is_ccw is False:
        ring = ring[::-1]
    c = poly.centroid
    buildings.append({
        "id": key or f"overture/{p['id']}", "osm_id": osm_id, "dataset": p["dataset"],
        "name": (ev or {}).get("name") or tags.get("name") or p.get("name"),
        "ring": [[round(x, 3), round(y, 3)] for x, y in ring],
        "base": round(min(ground(x, y) for x, y in ring), 3),
        "height": round(height, 2), "height_method": method, "fidelity": fidelity,
        "roof_shape": tags.get("roof:shape") or p.get("roof_shape"),
        "roof_angle": num(tags.get("roof:angle")),
        "roof_material": tags.get("building:roof") if tags.get("building:roof") in ROOF_COLOURS else None,
        "material": (ev or {}).get("material") or tags.get("building:material"),
        "slug": (ev or {}).get("slug"),
        "start": (ev or {}).get("start"), "start_note": (ev or {}).get("start_note"),
        "confidence": (ev or {}).get("confidence"),
        "sources": (ev or {}).get("sources") or ["osm" if osm_id else "overture", "glo30"],
        "lonlat": [round(v, 7) for v in inv.transform(c.x + OX, c.y + OY)],
    })

# ---- roads, rail, water, parks ---------------------------------------------
DEFAULT_WIDTH = {"trunk": 12, "primary": 10, "secondary": 9, "tertiary": 7, "unclassified": 5, "residential": 5,
                 "living_street": 4, "service": 3.5, "pedestrian": 4, "footway": 1.8, "track": 3,
                 "primary_link": 6, "secondary_link": 6}
lines, waters, parks = [], [], []
for wid, w in ways.items():
    t = w.get("tags", {})
    coords = [local(*nodes[n]) for n in w["nodes"] if n in nodes]
    if len(coords) < 2:
        continue
    closed = w["nodes"][0] == w["nodes"][-1] and len(coords) >= 4
    if (t.get("natural") == "water") and closed:
        g = Polygon(coords).intersection(area)
        waters += [{"id": f"way/{wid}", "name": t.get("name"), "ring": list(p.exterior.coords)[:-1]} for p in getattr(g, "geoms", [g]) if not p.is_empty]
        continue
    if t.get("leisure") in ("park", "garden") and closed:
        g = Polygon(coords).intersection(area)
        parks += [{"id": f"way/{wid}", "name": t.get("name"), "ring": list(p.exterior.coords)[:-1]} for p in getattr(g, "geoms", [g]) if not p.is_empty]
        continue
    kind = "road" if "highway" in t and t["highway"] in DEFAULT_WIDTH else "rail" if t.get("railway") == "rail" else "water" if "waterway" in t else None
    if not kind or t.get("tunnel") == "yes":
        continue
    try:
        width, wm = float(t["width"]), "OSM width tag"
    except (KeyError, ValueError):
        if kind == "road" and t.get("lanes", "").isdigit():
            width, wm = int(t["lanes"]) * 3.0, "estimate: lanes x 3 m"
        else:
            width = DEFAULT_WIDTH.get(t.get("highway"), 1.6 if kind == "rail" else 4)
            wm = "estimate: class default"
    g = LineString(coords).intersection(area)
    for part in getattr(g, "geoms", [g]):
        if part.geom_type == "LineString" and part.length > 1:
            pts = part.segmentize(8).coords
            lines.append({"id": f"way/{wid}", "kind": kind, "name": t.get("name"), "width": width, "width_method": wm,
                          "points": [[round(x, 3), round(y, 3)] for x, y in pts]})

meta = {
    "crs": CRS_PROJ, "origin_utm": [OX, OY], "origin_lonlat": [round(v, 7) for v in inv.transform(OX, OY)],
    "origin_height_m": ORIGIN_Z, "vertical_datum": VERTICAL_DATUM, "units": "metres",
    "axes": "x = grid east, y = grid north, z = up",
    "grid_convergence_deg": round(math.degrees(math.atan(math.tan(math.radians(inv.transform(OX, OY)[0] - 111)) * math.sin(math.radians(inv.transform(OX, OY)[1])))), 4),
    "bbox_lonlat": BBOX,
}
dem_stats = {"raw_min": round(float(dem.min()), 2), "raw_max": round(float(dem.max()), 2),
             "ground_min": round(float(grid.min() + ORIGIN_Z), 2), "ground_max": round(float(grid.max() + ORIGIN_Z), 2),
             "ground_cells_used": int(ground_mask.sum()), "cells": int(ground_mask.size)}
OUT.mkdir(parents=True, exist_ok=True)
(OUT / "scene.json").write_text(json.dumps({
    "meta": meta, "dem_stats": dem_stats, "terrain": {"xs": xs.tolist(), "ys": ys.tolist(), "z": grid.tolist()},
    "buildings": buildings, "lines": lines, "waters": waters, "parks": parks}))
from collections import Counter
print(meta)
print(dem_stats)
print(len(buildings), Counter(b["fidelity"] for b in buildings), Counter(b["height_method"].split(":")[0] for b in buildings), len(lines), len(waters), len(parks))
print([ (b["slug"], b["height"]) for b in buildings if b["slug"]])
