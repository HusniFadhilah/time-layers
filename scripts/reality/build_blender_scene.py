"""Build reality/blender/TIME_LAYERS_CITY.blend from prepare_geospatial_data.py output.
Run with a Python that has the bpy module. 1 Blender unit = 1 m."""
import json, math
import bpy
import numpy as np
from pyproj import Transformer
from shapely.geometry import Polygon, LineString, Point, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from config import OUT, BLEND, ROOT, RAW, ACCESSED
import context
import kit as kitmod
import marba
from kit import Kit

kitmod.TEXTURED = True

scene_data = json.loads((OUT / "scene.json").read_text())
evidence = json.loads((ROOT / "reality" / "evidence.json").read_text())
meta = scene_data["meta"]
ter = scene_data["terrain"]
xs, ys, Z = np.array(ter["xs"]), np.array(ter["ys"]), np.array(ter["z"])
STEP = float(xs[1] - xs[0])

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0

COLS = {}
for name in ["01_TERRAIN", "02_BUILDING_FOOTPRINTS", "03_LANDMARK_BUILDINGS", "04_CONTEXT_BUILDINGS", "05_ROADS",
             "06_RAILWAYS", "07_RIVERS", "08_COASTLINE", "09_VEGETATION", "10_HISTORICAL_ASSETS", "11_LIGHTING",
             "12_CAMERAS", "13_CONTROL_POINTS", "14_VALIDATION_REFERENCES"]:
    COLS[name] = bpy.data.collections.new(name)
    scene.collection.children.link(COLS[name])

_mats = {}
def mat(name, rgb, rough=0.85, metal=0.0):
    if name not in _mats:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        lin = [(c / 255) ** 2.2 for c in rgb]
        b.inputs["Base Color"].default_value = (*lin, 1)
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
        m.diffuse_color = (*lin, 1)
        _mats[name] = m
    return _mats[name]

GROUND = mat("ground", (150, 143, 128), 0.95)
ASPHALT = mat("road", (84, 82, 80), 0.9)
PATH = mat("path", (172, 160, 140), 0.9)
RAIL = mat("rail", (60, 52, 46), 0.6, 0.3)
WATER = mat("water", (52, 92, 104), 0.12)
GRASS = mat("park", (96, 128, 72), 0.95)
WALL = mat("wall_generic", (214, 205, 188))
WALL_E = mat("wall_unknown_height", (178, 172, 162))
ROOFS = {"tile": mat("roof_tile", (158, 84, 58), 0.75), "concrete": mat("roof_concrete", (150, 148, 142), 0.85),
         "tin": mat("roof_tin", (128, 134, 138), 0.45, 0.6), "asbestos": mat("roof_fibre", (138, 138, 134), 0.8),
         None: mat("roof_unrecorded", (146, 122, 106), 0.85)}
BRICK = mat("brick_generic", (150, 74, 56), 0.9)
WHITE = mat("church_white", (238, 235, 226), 0.7)
DOME = mat("church_dome", (146, 62, 42), 0.55)
CROOF = mat("church_roof", (139, 70, 50), 0.7)
GLASS = mat("glazing_dark", (46, 52, 60), 0.15)
WOOD = mat("timber", (92, 62, 40), 0.6)
TRIM = mat("trim", (222, 217, 204), 0.75)

def obj(name, verts, faces, material, col, **props):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    me.materials.append(material)
    me.update()
    o = bpy.data.objects.new(name, me)
    COLS[col].objects.link(o)
    for k, v in props.items():
        if v is not None:
            o[k] = v
    return o

def prism(name, ring, z0, z1, material, col, **props):
    """Closed extrusion of a counter-clockwise ring."""
    ring = [tuple(p) for p in ring]
    if not Polygon(ring).exterior.is_ccw:
        ring = ring[::-1]
    n = len(ring)
    verts = [(x, y, z0) for x, y in ring] + [(x, y, z1) for x, y in ring]
    faces = [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    faces += [[n + i for i in range(n)], [i for i in range(n)][::-1]]
    return obj(name, verts, faces, material, col, **props)

# ---------------------------------------------------------------- terrain
def ground(x, y):
    """Height on the triangulated grid (same triangles as the terrain mesh)."""
    fx = min(max((x - xs[0]) / STEP, 0), len(xs) - 1.000001)
    fy = min(max((y - ys[0]) / STEP, 0), len(ys) - 1.000001)
    i, j = int(fy), int(fx)
    a, b = fx - j, fy - i
    if a >= b:
        return float(Z[i, j] + (Z[i, j + 1] - Z[i, j]) * a + (Z[i + 1, j + 1] - Z[i, j + 1]) * b)
    return float(Z[i, j] + (Z[i + 1, j + 1] - Z[i + 1, j]) * a + (Z[i + 1, j] - Z[i, j]) * b)

nx, ny = len(xs), len(ys)
tv = [(xs[j], ys[i], Z[i, j]) for i in range(ny) for j in range(nx)]
tf = []
for i in range(ny - 1):
    for j in range(nx - 1):
        k = i * nx + j
        tf += [[k, k + 1, k + nx + 1], [k, k + nx + 1, k + nx]]
obj("terrain", tv, tf, GROUND, "01_TERRAIN", method="Copernicus GLO-30 surface model, roof cells filtered, 10 m grid, no vertical exaggeration",
    sources="glo30", fidelity="D")

def drape(name, geom, offset, material, col, **props):
    """Cut a 2D polygon by the terrain triangles and lift it onto the ground."""
    verts, faces = [], []
    if geom.is_empty:
        return
    minx, miny, maxx, maxy = geom.bounds
    j0, j1 = max(int((minx - xs[0]) // STEP), 0), min(int((maxx - xs[0]) // STEP), nx - 2)
    i0, i1 = max(int((miny - ys[0]) // STEP), 0), min(int((maxy - ys[0]) // STEP), ny - 2)
    from shapely.prepared import prep
    pg = prep(geom)
    for i in range(i0, i1 + 1):
        for j in range(j0, j1 + 1):
            a, b, c, d = (xs[j], ys[i]), (xs[j + 1], ys[i]), (xs[j + 1], ys[i + 1]), (xs[j], ys[i + 1])
            for tri in (Polygon([a, b, c]), Polygon([a, c, d])):
                if not pg.intersects(tri):
                    continue
                piece = geom.intersection(tri)
                for p in getattr(piece, "geoms", [piece]):
                    if p.geom_type != "Polygon" or p.area < 0.05:
                        continue
                    import mapbox_earcut as earcut
                    rings = [list(p.exterior.coords)[:-1]] + [list(r.coords)[:-1] for r in p.interiors]
                    pts = np.array([q for r in rings for q in r], dtype=np.float64)
                    ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
                    idx = earcut.triangulate_float64(pts, ends)
                    base = len(verts)
                    verts += [(x, y, ground(x, y) + offset) for x, y in pts]
                    for t in range(0, len(idx), 3):
                        q = [int(idx[t]), int(idx[t + 1]), int(idx[t + 2])]
                        u, v, w = pts[q]
                        if (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]) < 0:
                            q.reverse()
                        faces.append([base + k for k in q])
    if faces:
        obj(name, verts, faces, material, col, **props)

extent = box(xs[0], ys[0], xs[-1], ys[-1])
roads = [l for l in scene_data["lines"] if l["kind"] == "road"]
drivable = unary_union([LineString(l["points"]).buffer(l["width"] / 2, cap_style="round", quad_segs=4) for l in roads if l["width"] >= 3]).intersection(extent)
paths = unary_union([LineString(l["points"]).buffer(l["width"] / 2, quad_segs=3) for l in roads if l["width"] < 3]).intersection(extent).difference(drivable)
road_props = dict(sources="osm", fidelity="D", method="OSM centrelines; width from width tag, lane count or class default")
drape("roads", drivable, 0.10, ASPHALT, "05_ROADS", **road_props)
drape("footpaths", paths, 0.12, PATH, "05_ROADS", **road_props)
rails = [LineString(l["points"]) for l in scene_data["lines"] if l["kind"] == "rail"]
if rails:
    lines = unary_union([g.parallel_offset(0.55, side).buffer(0.08, quad_segs=2) for g in rails for side in ("left", "right") if g.length > 2])
    drape("rail_tracks", lines.intersection(extent), 0.22, RAIL, "06_RAILWAYS", sources="osm", fidelity="D", method="OSM rail centrelines, two rails drawn")
for k, w in enumerate(scene_data["waters"]):
    drape(f"water_{k}", Polygon(w["ring"]).buffer(0), 0.14, WATER, "07_RIVERS", asset_id=w["id"], label=w["name"], sources="osm", fidelity="D")
for l in scene_data["lines"]:
    if l["kind"] == "water":
        drape("waterway_" + l["id"].split("/")[1], LineString(l["points"]).buffer(l["width"] / 2).intersection(extent), 0.14, WATER, "07_RIVERS", asset_id=l["id"], sources="osm", fidelity="D")
for k, w in enumerate(scene_data["parks"]):
    drape(f"park_{k}", Polygon(w["ring"]).buffer(0).difference(drivable), 0.08, GRASS, "09_VEGETATION", asset_id=w["id"], label=w["name"], sources="osm", fidelity="D",
          method="Park surface; trees are placed separately, only where OpenStreetMap maps one.")

# ---------------------------------------------------------------- context buildings
# Footprints, heights and tagged roofs come from the data; window patterns, wall colours and
# roof forms or materials that are not recorded are illustrative.
ROOF_TEX = {"tile": "roof_tile", "concrete": "roof_flat", "tin": "roof_dark", "asbestos": "roof_flat"}

church_fp = None
for b in scene_data["buildings"]:
    if b["slug"] == "blenduk":
        church_fp = Polygon(b["ring"])
assert church_fp is not None

for b in scene_data["buildings"]:
    ring, poly = b["ring"], Polygon(b["ring"])
    if b["slug"] == "blenduk" or church_fp.contains(poly.representative_point()) or len(ring) < 3:
        continue
    z0, z1 = b["base"] - 0.3, b["base"] + b["height"]
    documented = b["start"] is not None
    col = "03_LANDMARK_BUILDINGS" if documented else "04_CONTEXT_BUILDINGS"
    props = dict(asset_id=b["id"], label=b["name"], fidelity=b["fidelity"], method=b["height_method"],
                 sources=",".join(b["sources"]), valid_from=b["start"], confidence=b["confidence"], group="building")
    name = (b["slug"] or b["id"].replace("/", "_"))[:55]
    if b["slug"] == "marba":  # detailed study model, see marba.py
        marba.build(COLS[col], {340412397: ring}, b["base"])
    else:
        poly = poly.buffer(0)
        bk = Kit(COLS[col], 0.0, props)
        for part in getattr(poly, "geoms", [poly]):
            outline = list(orient(part, 1.0).exterior.coords)[:-1]
            context.walls(bk.with_props(part="walls"), outline, z0, z1, context.COLOURS[context.pick(b["id"], 4)],
                          part.area > 1400, b["base"])
            shape = "flat" if b["roof_shape"] == "flat" else b["roof_shape"]
            context.roof(bk.with_props(part="roof"), part, z1, shape, b["id"], ROOF_TEX.get(b["roof_material"]), b["roof_angle"])
    fp = [(x, y, b["base"] + 0.02) for x, y in ring]
    me = bpy.data.meshes.new(name + "_fp")
    me.from_pydata(fp, [(i, (i + 1) % len(fp)) for i in range(len(fp))], [])
    o = bpy.data.objects.new(name + "_fp", me)
    o.hide_render = True
    COLS["02_BUILDING_FOOTPRINTS"].objects.link(o)

# ---------------------------------------------------------------- mapped trees
_to_utm = Transformer.from_crs("EPSG:4326", meta["crs"], always_xy=True)
_blocks = unary_union([Polygon(b["ring"]).buffer(0) for b in scene_data["buildings"] if len(b["ring"]) > 2])
for e in json.loads((RAW / "osm_extract.json").read_text())["elements"]:
    if e["type"] == "node" and e.get("tags", {}).get("natural") == "tree":
        x, y = _to_utm.transform(e["lon"], e["lat"])
        x, y = x - meta["origin_utm"][0], y - meta["origin_utm"][1]
        if xs[0] < x < xs[-1] and ys[0] < y < ys[-1] and not _blocks.contains(Point(x, y)):
            context.tree(COLS["09_VEGETATION"], x, y, ground(x, y), f"node/{e['id']}", {"sources": "osm", "fidelity": "E"})

# ---------------------------------------------------------------- Gereja Blenduk
P = [tuple(p) for p in next(b for b in scene_data["buildings"] if b["slug"] == "blenduk")["ring"]]
raw = [(-12.45, 7.20), (-5.39, 20.04), (-4.05, -18.62)]
def vert(x, y):
    """Footprint vertex nearest to a surveyed-in-OSM corner, so indexing survives reordering."""
    return min(P, key=lambda p: (p[0] - x) ** 2 + (p[1] - y) ** 2)
CORNERS = [(-12.45, 7.20), (-11.91, 8.29), (-7.22, 13.87), (-6.58, 14.63), (-5.20, 14.98), (-5.39, 20.04), (2.09, 20.31), (2.29, 15.25),
           (9.90, 9.27), (10.31, 8.19), (14.59, 8.38), (14.88, 1.69), (10.61, 1.50), (10.61, 0.43), (9.11, -1.62), (6.67, -4.52), (4.18, -7.49),
           (4.22, -8.45), (10.20, -8.25), (10.37, -13.13), (4.38, -13.32), (4.55, -18.33), (-4.05, -18.62), (-4.22, -13.61), (-9.30, -13.78),
           (-9.45, -9.43), (-4.37, -9.25), (-4.41, -7.77), (-12.19, -1.71), (-15.99, -1.82), (-16.25, 7.08)]
V = [vert(*c) for c in CORNERS]
for c, v in zip(CORNERS, V):
    assert math.dist(c, v) < 0.3, ("church footprint changed upstream", c, v)

base = min(ground(x, y) for x, y in V)
H_WALL = 9.19     # total station 'building height' (end points not stated; read here as eaves height)
H_TOWER = 10.65   # total station 'tower height' (read here as the square shaft)
DOME_C = (-0.57, 3.82)  # centre of OSM way 1418750681
DOME_R = 9.05           # half its 18.1 m extent
ROT = math.atan2(V[6][1] - V[5][1], V[6][0] - V[5][0])  # building axis from the north wall
top = base + H_WALL
CH = "03_LANDMARK_BUILDINGS"

def cp(part, fidelity, method, sources, valid_from=1895, valid_to=None, confidence="medium"):
    return dict(asset_id="way/1418750680", label="Gereja Blenduk (GPIB Immanuel)", part=part, fidelity=fidelity, method=method,
                sources=sources, valid_from=valid_from, valid_to=valid_to, confidence=confidence, group="church")

body = V[:17] + [V[17], V[20], V[23], V[26], V[27], V[28], V[29], V[30]]
prism("blenduk_body", body, base - 0.3, top, WHITE, CH, **cp("walls", "C", "OSM footprint; 9.19 m from total-station survey", "osm,bayuaji2015,aisya", 1787))
outer = Polygon(body).buffer(0.3, join_style="mitre")
prism("blenduk_cornice", list(outer.exterior.coords)[:-1], top - 0.45, top + 0.05, TRIM, CH, **cp("cornice", "E", "illustrative moulding", "moedjiono2011", 1895))
prism("blenduk_plinth", list(Polygon(body).buffer(0.2, join_style="mitre").exterior.coords)[:-1], base - 0.3, base + 0.45, TRIM, CH, **cp("plinth", "E", "illustrative", "moedjiono2011", 1787))

def octagon(c, r, rot):
    return [(c[0] + r * math.cos(rot + math.pi / 8 + k * math.pi / 4), c[1] + r * math.sin(rot + math.pi / 8 + k * math.pi / 4)) for k in range(8)]

DRUM, RISE = 2.0, 8.2
prism("blenduk_drum", octagon(DOME_C, DOME_R + 0.25, ROT), top, top + DRUM, WHITE, CH,
      **cp("dome drum", "E", "octagonal as described; drum height estimated", "moedjiono2011,aisya", 1787, confidence="disputed before 1894"))

def dome(name, c, z, r, rise, rot, sides, material, props, segs=14):
    verts, faces = [], []
    for s in range(segs):
        t = s / segs * math.pi / 2
        rr, zz = r * math.cos(t) ** 0.92, z + rise * math.sin(t)
        verts += [(c[0] + rr * math.cos(rot + math.pi / sides + k * 2 * math.pi / sides), c[1] + rr * math.sin(rot + math.pi / sides + k * 2 * math.pi / sides), zz) for k in range(sides)]
    verts.append((c[0], c[1], z + rise))
    for s in range(segs - 1):
        a, b = s * sides, (s + 1) * sides
        faces += [[a + k, a + (k + 1) % sides, b + (k + 1) % sides, b + k] for k in range(sides)]
    a = (segs - 1) * sides
    faces += [[a + k, a + (k + 1) % sides, len(verts) - 1] for k in range(sides)]
    return obj(name, verts, faces, material, CH, **props)

dome("blenduk_dome", DOME_C, top + DRUM, DOME_R, RISE, ROT, 8, DOME,
     cp("dome", "C", "octagonal dome, diameter from OSM roof outline; rise estimated. Sources disagree whether it predates 1894", "osm,moedjiono2011,aisya,wp_blenduk,idntimes", 1787, confidence="disputed before 1894"))
ztop = top + DRUM + RISE
lp = cp("lantern", "E", "small octagonal louvred lantern as described; size estimated", "moedjiono2011", 1895)
prism("blenduk_lantern", octagon(DOME_C, 1.45, ROT), ztop - 0.35, ztop + 2.0, WHITE, CH, **lp)
for k in range(8):
    ang = ROT + k * math.pi / 4
    ux, uy = math.cos(ang), math.sin(ang)
    d = 1.45 * math.cos(math.pi / 8) + 0.03
    cx, cy = DOME_C[0] + ux * d, DOME_C[1] + uy * d
    prism(f"blenduk_louvre_{k}", [(cx - uy * s * 0.3 + ux * t, cy + ux * s * 0.3 + uy * t) for s, t in ((-1, -0.02), (1, -0.02), (1, 0.03), (-1, 0.03))],
          ztop + 0.4, ztop + 1.55, GLASS, CH, **lp)
dome("blenduk_lantern_cap", DOME_C, ztop + 2.0, 1.7, 1.2, ROT, 8, DOME, lp, segs=8)

def mid(a, b):
    return ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)

def gable(name, p_front_l, p_front_r, toward, z, pitch, props, props_front):
    """Gable roof running from a front edge back toward a point; white gable end at the front."""
    a, b = np.array(p_front_l), np.array(p_front_r)
    m = (a + b) / 2
    d = np.array(toward) - m
    d /= np.linalg.norm(d)
    w = np.linalg.norm(b - a)
    across = (b - a) / w
    d = np.array([-across[1], across[0]]) if np.dot([-across[1], across[0]], d) > 0 else np.array([across[1], -across[0]])
    length = np.dot(np.array(toward) - m, d)
    rise = math.tan(math.radians(pitch)) * w / 2
    a2, b2, m2 = a + d * length, b + d * length, m + d * length
    v = [(*a, z), (*b, z), (*m, z + rise), (*a2, z), (*b2, z), (*m2, z + rise)]
    obj(name, v, [[0, 2, 5, 3], [2, 1, 4, 5]], CROOF, CH, **props)
    obj(name + "_end", v[:3], [[0, 1, 2]], WHITE, CH, **props_front)

arms = {"north": (V[5], V[6]), "east": (V[11], V[10]), "west": (V[30], V[29]), "south": (V[22], V[21])}
for side, (l, r) in arms.items():
    gable(f"blenduk_gable_{side}", l, r, DOME_C, top, 28,
          cp("transept roof", "C", "gable roof on each arm as described; pitch estimated", "moedjiono2011,aisya", 1895),
          cp("pediment", "C", "gable end; shape estimated", "moedjiono2011", 1895))

# towers
for tag, idx in (("east", (17, 18, 19, 20)), ("west", (23, 24, 25, 26))):
    ring = [V[i] for i in idx]
    c = tuple(np.mean(ring, axis=0))
    tp = cp(f"{tag} tower", "C", "OSM footprint; 10.65 m shaft from total-station survey", "osm,bayuaji2015,moedjiono2011", 1895)
    up = cp(f"{tag} tower top", "E", "rounded upper stage and small dome as described; sizes estimated", "moedjiono2011", 1895)
    prism(f"blenduk_tower_{tag}", ring, base - 0.3, base + H_TOWER, WHITE, CH, **tp)
    prism(f"blenduk_tower_{tag}_cornice", list(Polygon(ring).buffer(0.25, join_style="mitre").exterior.coords)[:-1], base + H_TOWER - 0.35, base + H_TOWER + 0.1, TRIM, CH, **up)
    circle = [(c[0] + 1.9 * math.cos(k * math.pi / 12), c[1] + 1.9 * math.sin(k * math.pi / 12)) for k in range(24)]
    prism(f"blenduk_tower_{tag}_drum", circle, base + H_TOWER, base + H_TOWER + 2.8, WHITE, CH, **up)
    dome(f"blenduk_tower_{tag}_dome", c, base + H_TOWER + 2.8, 2.05, 1.9, 0, 24, DOME, up, segs=10)
    for k in range(4):
        ang = ROT + k * math.pi / 2
        ux, uy = math.cos(ang), math.sin(ang)
        cx, cy = c[0] + ux * 1.9, c[1] + uy * 1.9
        prism(f"blenduk_tower_{tag}_louvre_{k}", [(cx - uy * s * 0.45 + ux * t, cy + ux * s * 0.45 + uy * t) for s, t in ((-1, -0.05), (1, -0.05), (1, 0.06), (-1, 0.06))],
              base + H_TOWER + 0.6, base + H_TOWER + 2.2, GLASS, CH, **up)
    prism(f"blenduk_tower_{tag}_finial", [(c[0] + 0.08 * dx, c[1] + 0.08 * dy) for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1))], base + H_TOWER + 4.6, base + H_TOWER + 5.8, RAIL, CH, **up)

# portico: four Doric columns facing south
portico = [V[23], V[22], V[21], V[20]]
pp = cp("portico", "C", "four Doric columns and gable as described; footprint from OSM; column size estimated", "osm,moedjiono2011,aisya", 1895)
prism("blenduk_portico_floor", portico, base - 0.3, base + 0.35, TRIM, CH, **pp)
fl, fr = np.array(V[22]), np.array(V[21])
inward = np.array([-math.sin(ROT), math.cos(ROT)])
H_COL = 8.0
for k in range(4):
    c = fl + (fr - fl) * (0.08 + 0.28 * k) + inward * 0.65
    for nm, r0, r1, z0, z1 in (("shaft", 0.45, 0.37, base + 0.35, base + 0.35 + H_COL - 0.3), ("capital", 0.55, 0.55, base + 0.35 + H_COL - 0.3, base + 0.35 + H_COL)):
        n = 20
        v = [(c[0] + r0 * math.cos(i * 2 * math.pi / n), c[1] + r0 * math.sin(i * 2 * math.pi / n), z0) for i in range(n)]
        v += [(c[0] + r1 * math.cos(i * 2 * math.pi / n), c[1] + r1 * math.sin(i * 2 * math.pi / n), z1) for i in range(n)]
        f = [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)] + [[n + i for i in range(n)]]
        obj(f"blenduk_column_{k}_{nm}", v, f, WHITE, CH, **pp)
prism("blenduk_entablature", portico, base + 0.35 + H_COL, top, TRIM, CH, **pp)

# openings (positions illustrative; sizes from total-station survey and Aisya et al.)
def on_wall(c, normal):
    """Move a point taken on a simplified edge onto the real wall behind it."""
    n = np.array(normal) / np.linalg.norm(normal)
    ray = LineString([tuple(np.array(c) + n * 1.5), tuple(np.array(c) - n * 1.5)])
    hit = ray.intersection(Polygon(body).exterior)
    pts = [np.array(g.coords[0]) for g in getattr(hit, "geoms", [hit]) if not g.is_empty]
    return max(pts, key=lambda q: np.dot(q, n)) if pts else np.array(c)

def arched(name, c, normal, width, height, sill, material, props, frame=True):
    n = np.array(normal) / np.linalg.norm(normal)
    if "main_door" not in name:
        c = on_wall(c, n) + n * 0.12
    t = np.array([-n[1], n[0]])
    def outline(w, h, s):
        r = w / 2
        pts = [(-r, s), (r, s)]
        pts += [(r * math.cos(a), s + h - r + r * math.sin(a)) for a in np.linspace(0, math.pi, 10)]
        return pts
    for nm, w, h, s, off, m in (([("frame", width + 0.3, height + 0.15, sill - 0.0, 0.05, TRIM)] if frame else []) + [("leaf", width, height, sill, 0.09, material)]):
        pts = outline(w, h, s)
        v = [(c[0] + t[0] * u + n[0] * off, c[1] + t[1] * u + n[1] * off, base + z) for u, z in pts]
        obj(f"{name}_{nm}", v, [list(range(len(v)))], m, CH, **props)

op = cp("openings", "E", "arched windows 1.28 x 2.01 m, sill 1.65 m, doors 1.94 x 2.32 m (survey values); positions illustrative", "bayuaji2015,aisya,moedjiono2011", 1895)
simple = list(Polygon(body).simplify(0.45).exterior.coords)[:-1]  # merge nearly collinear wall segments
ring_ccw = simple if Polygon(simple).exterior.is_ccw else simple[::-1]
for k in range(len(ring_ccw)):
    a, b = np.array(ring_ccw[k]), np.array(ring_ccw[(k + 1) % len(ring_ccw)])
    L = np.linalg.norm(b - a)
    if L < 5.5:
        continue
    d = (b - a) / L
    normal = np.array([d[1], -d[0]])
    m = (a + b) / 2
    if normal[1] < -0.9:       # south wall segments are hidden by towers and portico
        continue
    axis_side = abs(normal[0]) > 0.9 and L > 6
    if axis_side:
        arched(f"blenduk_door_{k}", m, normal, 1.94, 2.32, 0.45, WOOD, op)
        for s in (-2.3, 2.3):
            arched(f"blenduk_win_{k}_{int(s > 0)}", m + d * s, normal, 1.275, 2.014, 1.65, GLASS, op)
        arched(f"blenduk_upper_{k}", m, normal, 2.4, 2.6, 5.2, GLASS, op)
    else:
        for s in ([-L * 0.22, L * 0.22] if L > 7 else [0]):
            arched(f"blenduk_win_{k}_{int(s > 0)}", m + d * s, normal, 1.275, 2.014, 1.65, GLASS, op)
            arched(f"blenduk_upper_{k}_{int(s > 0)}", m + d * s, normal, 1.275, 1.9, 5.4, GLASS, op)
south = -inward
hall_mid = mid(V[23], V[20])
arched("blenduk_main_door", hall_mid, south, 1.94, 3.0, 0.35, WOOD, op)

# pre-1894 variant: only what differs from the present building
old = cp("arm roofs before 1894", "E", "roof form before 1894 is not documented: flat closure", "aisya", 1787, 1894, "unknown")
for side, quad in {"north": (4, 5, 6, 7), "east": (9, 10, 11, 12), "west": (28, 29, 30, 0)}.items():
    o = prism(f"blenduk_old_roof_{side}", [V[i] for i in quad], top, top + 0.2, CROOF, "10_HISTORICAL_ASSETS", **old)
o = prism("blenduk_old_roof_south", [V[26], V[17], V[20], V[23]], top, top + 0.2, CROOF, "10_HISTORICAL_ASSETS", **old)
op_old = cp("openings before 1894", "E", "openings were replaced in 1894-95; earlier design unknown, shown as plain dark openings", "aisya", 1787, 1894, "unknown")
for o in list(COLS[CH].objects):
    if o.get("part") == "openings" and o.name.endswith("_leaf") and ("_win_" in o.name or "_door" in o.name):
        c = o.copy()
        c.data = o.data.copy()
        c.name = "old_" + o.name
        for k, v in op_old.items():
            if v is not None:
                c[k] = v
        COLS["10_HISTORICAL_ASSETS"].objects.link(c)
        c.hide_render = True

# ---------------------------------------------------------------- references, cameras, light
def empty(name, loc, col, **props):
    o = bpy.data.objects.new(name, None)
    o.location = loc
    COLS[col].objects.link(o)
    for k, v in props.items():
        o[k] = v

empty("ORIGIN_church_footprint_centroid", (0, 0, 0), "13_CONTROL_POINTS",
      note="Local origin only. NOT a surveyed control point. No independent control points are available.")
ref = [(DOME_C[0] + DOME_R * math.cos(k * math.pi / 16), DOME_C[1] + DOME_R * math.sin(k * math.pi / 16), top) for k in range(32)]
me = bpy.data.meshes.new("osm_dome_outline")
me.from_pydata(ref, [(i, (i + 1) % 32) for i in range(32)], [])
o = bpy.data.objects.new("ref_osm_dome_outline", me)
o.hide_render = True
COLS["14_VALIDATION_REFERENCES"].objects.link(o)

sun = bpy.data.lights.new("sun", "SUN")
sun.energy, sun.angle, sun.color = 4.2, math.radians(0.6), (1.0, 0.93, 0.82)
so = bpy.data.objects.new("sun", sun)
az, el = math.radians(128), math.radians(38)  # illustrative December morning, sun in the south-east
so.rotation_euler = (math.radians(90) - el, 0, math.pi - az)
COLS["11_LIGHTING"].objects.link(so)
world = bpy.data.worlds.new("sky")
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.42, 0.57, 0.82, 1)
bg.inputs["Strength"].default_value = 0.75
scene.world = world

def camera(name, pos, target, lens):
    from mathutils import Vector
    cam = bpy.data.cameras.new(name)
    cam.lens, cam.clip_end = lens, 5000
    o = bpy.data.objects.new(name, cam)
    o.location = pos
    o.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    COLS["12_CAMERAS"].objects.link(o)

camera("cam_aerial", (175, -235, 190), (-5, 5, 0), 50)
camera("cam_landmark", (47, -54, 25), (-1, -1, 9), 45)
camera("cam_street", (30, -29, base + 1.7), (-3, -1, base + 10.5), 22)
camera("cam_then_now", (44, -60, 34), (-1, -1, 9), 52)
camera("cam_top", (0, 0, 420), (0, 0.01, 0), 50)

for k, v in {**meta, "bbox_lonlat": list(meta["bbox_lonlat"]), "accessed": ACCESSED, "project": "TIME LAYERS Reality Engine - Kota Lama pilot",
             "accuracy": "Geographic accuracy NOT evaluated (no independent control points)."}.items():
    scene[k] = v

BLEND.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND / "TIME_LAYERS_CITY.blend"), compress=True)
(OUT / "model_facts.json").write_text(json.dumps({"church_base_z": base, "wall_height": H_WALL, "tower_shaft": H_TOWER, "dome_radius": DOME_R,
    "dome_top_above_base": H_WALL + DRUM + RISE, "lantern_top_above_base": H_WALL + DRUM + RISE + 3.2, "building_axis_deg": math.degrees(ROT)}))
print({n: len(c.objects) for n, c in COLS.items()})
