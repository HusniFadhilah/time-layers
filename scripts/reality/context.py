"""Surroundings from OpenStreetMap: neighbour buildings, streets, water, green areas, mapped trees,
platforms and two mapped monuments. Positions and footprints come from the map; facade patterns,
roof forms, default heights, pavements, lane dashes and tree shapes are illustrative."""
import math, zlib
import bpy
import numpy as np
from mathutils import Vector
from shapely.geometry import Polygon, LineString, Point, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from kit import Kit, Facade, mat, rect

ROAD_W = {"primary": 9, "primary_link": 6, "secondary": 8, "secondary_link": 6, "tertiary": 7, "residential": 5, "unclassified": 5,
          "service": 3.5, "living_street": 4, "pedestrian": 4, "footway": 1.5, "path": 1.2}
COLOURS = ("white", "cream", "ochre", "brick")
FLOOR = 3.5


def pick(key, n, salt=0):
    """Deterministic variation from an OSM id, so a rebuild gives the same scene."""
    return zlib.crc32(f"{key}:{salt}".encode()) % n


def _quad(kit, pts, uvs, material):
    o = kit.mesh(pts, [[0, 1, 2, 3]], material)
    layer = o.data.uv_layers[0] if o.data.uv_layers else o.data.uv_layers.new(name="UVMap")
    for loop, uv in zip(layer.data, uvs):
        loop.uv = uv


def walls(kit, ring, z0, z1, colour, warehouse=False, base=0.0):
    """Walls with whole window bays per edge; ground floor and upper floors use different patterns."""
    floors = max(1, int(round((z1 - base) / FLOOR)))
    gz = min(z1, base + (z1 - base) / floors)
    for a, b in zip(ring, ring[1:] + ring[:1]):
        L = math.dist(a, b)
        if L < 0.05:
            continue
        def quad(lo, hi, u1, v1, material):
            _quad(kit, [(*a, lo), (*b, lo), (*b, hi), (*a, hi)], [(0, 0), (u1, 0), (u1, v1), (0, v1)], material)
        if L < 2.2:
            quad(z0, z1, L / 4, (z1 - z0) / 4, "plaster")
            continue
        bays = max(1, int(round(L / (4.5 if warehouse else 3.2))))
        quad(z0, gz, bays / 2, 1, "fac_ware" if warehouse else f"gnd_{colour}")
        if floors > 1:
            quad(gz, z1, bays / 2, (floors - 1) / 2, "fac_ware" if warehouse else f"fac_{colour}")


def roof(kit, poly, z, shape, key, material=None, angle=None):
    """Hip roof on near-rectangles (ridge along the long side), otherwise a flat roof with parapet."""
    ring = list(orient(poly, 1.0).exterior.coords)[:-1]
    mrr = poly.minimum_rotated_rectangle
    material = material or ("roof_dark" if pick(key, 5, 1) == 0 else "roof_tile")
    if not poly.interiors and poly.area / mrr.area > 0.78 and shape != "flat" and poly.area > 12:
        c = [np.array(p) for p in list(orient(mrr, 1.0).exterior.coords)[:-1]]
        if np.linalg.norm(c[1] - c[0]) < np.linalg.norm(c[2] - c[1]):
            c = c[1:] + c[:1]
        u = (c[1] - c[0]) / np.linalg.norm(c[1] - c[0])
        v = (c[3] - c[0]) / np.linalg.norm(c[3] - c[0])
        e = 0.35
        a, b, cc, d = c[0] - (u + v) * e, c[1] + (u - v) * e, c[2] + (u + v) * e, c[3] - (u - v) * e
        short, long_ = np.linalg.norm(d - a), np.linalg.norm(b - a)
        pitch = min(max(angle, 10), 45) if angle else (30 if short < 16 else 20)
        rise = math.tan(math.radians(pitch)) * short / 2
        inset = min(short / 2, long_ / 2 - 0.05)
        r0, r1 = (a + d) / 2 + u * inset, (b + cc) / 2 - u * inset
        kit.mesh([(*a, z), (*b, z), (*cc, z), (*d, z), (*r0, z + rise), (*r1, z + rise)],
                 [[0, 1, 5, 4], [2, 3, 4, 5], [1, 2, 5], [3, 0, 4]], material)
    else:
        kit.plate(poly, z, "roof_flat")
        for a, b in zip(ring, ring[1:] + ring[:1]):
            _quad(kit, [(*a, z), (*b, z), (*b, z + 0.45), (*a, z + 0.45)], [(0, 0), (math.dist(a, b) / 4, 0), (math.dist(a, b) / 4, .1), (0, .1)], "plaster")


def height(tags, key):
    """(metres, fidelity, method) from tags, else a default."""
    try:
        return float(tags["height"].split()[0]), "D", "OSM height tag"
    except (KeyError, ValueError):
        pass
    try:
        return float(tags["building:levels"].split(";")[0]) * FLOOR + 0.3, "D", "OSM floor count x 3.5 m"
    except (KeyError, ValueError):
        return (4.6, 7.4)[pick(key, 3, 2) == 0], "E", "no height in OSM: illustrative default"


# ---- trees ------------------------------------------------------------------
_trees = {}


def tree_mesh(variant):
    """One shared low-poly tree per variant (instances reuse the mesh)."""
    if variant in _trees and _trees[variant].name in bpy.data.meshes:
        return _trees[variant]
    import bmesh
    rng = np.random.default_rng(100 + variant)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=False, segments=6, radius1=0.22, radius2=0.14, depth=3.2)
    bmesh.ops.translate(bm, verts=bm.verts[:], vec=(0, 0, 1.6))
    trunk_faces = len(bm.faces)
    for centre, r in (((0, 0, 4.4), 2.2), ((1.2, 0.5, 3.7), 1.4), ((-1.0, -0.7, 3.9), 1.5), ((0.1, -0.3, 5.7), 1.3))[:3 + variant % 2]:
        made = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)["verts"]
        for v in made:
            v.co *= 1 + rng.uniform(-0.18, 0.18)
            v.co.z *= 0.82
            v.co += Vector(centre)
    bm.faces.ensure_lookup_table()
    for i, f in enumerate(bm.faces):
        f.material_index = 0 if i < trunk_faces else 1
    me = bpy.data.meshes.new(f"tree{variant}")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat("bark"))
    me.materials.append(mat(("leaf_a", "leaf_b")[variant % 2]))
    _trees[variant] = me
    return me


def tree(col, x, y, z, key, props):
    o = bpy.data.objects.new(f"tree_{key}", tree_mesh(pick(key, 3, 3)))
    o.location = (x, y, z)
    o.rotation_euler = (0, 0, pick(key, 628, 4) / 100)
    s = 0.75 + pick(key, 50, 5) / 100
    o.scale = (s, s, s)
    for k, v in props.items():
        o[k] = v
    col.objects.link(o)
    return o


# ---- the whole neighbourhood of one study ------------------------------------
def build(col, data, centre, to_xy, exclude, radius, skip_ids=()):
    """Flat-ground surroundings. `exclude` = footprints of the detailed model(s), `to_xy` projects lon/lat."""
    nodes = {e["id"]: e for e in data["elements"] if e["type"] == "node"}
    ways = {e["id"]: e for e in data["elements"] if e["type"] == "way"}
    ox, oy = centre

    def xy(n):
        x, y = to_xy(nodes[n]["lon"], nodes[n]["lat"])
        return (float(x - ox), float(y - oy))

    def pts(w):
        return [xy(n) for n in w["nodes"] if n in nodes]

    def area(w):
        p = pts(w)
        return Polygon(p).buffer(0) if len(p) > 3 and w["nodes"][0] == w["nodes"][-1] else Polygon()

    zone = Point(0, 0).buffer(radius, quad_segs=24)
    k = Kit(col, 0.0, {"group": "surroundings", "sources": "osm", "fidelity": "E"})
    built = []

    items = [(f"way/{i}", w.get("tags", {}), area(w)) for i, w in ways.items() if "building" in w.get("tags", {}) and i not in skip_ids]
    for r in (e for e in data["elements"] if e["type"] == "relation" and "building" in e.get("tags", {})):
        outer = [area(ways[m["ref"]]) for m in r["members"] if m["role"] == "outer" and m["ref"] in ways]
        inner = [area(ways[m["ref"]]) for m in r["members"] if m["role"] == "inner" and m["ref"] in ways]
        g = unary_union(outer).difference(unary_union(inner))
        items += [(f"relation/{r['id']}", r["tags"], p) for p in getattr(g, "geoms", [g])]

    for key, tags, poly in items:
        if poly.is_empty or poly.geom_type != "Polygon" or poly.area < 8 or not zone.contains(poly.representative_point()):
            continue
        if exclude.buffer(0.5).contains(poly.representative_point()) or poly.intersection(exclude).area > 0.3 * poly.area:
            continue
        h, _, _ = height(tags, key)
        colour = COLOURS[pick(key, len(COLOURS))]
        warehouse = tags.get("building") in ("warehouse", "industrial") or poly.area > 1400
        bk = k.with_props(part="neighbour")
        if tags.get("building") == "roof":   # open shelter: roof on posts
            for p in list(poly.exterior.coords)[:-1]:
                bk.beam((*p, 0), (*p, h), 0.12, "steel")
        else:
            ring = list(orient(poly, 1.0).exterior.coords)[:-1]
            walls(bk, ring, 0, h, colour, warehouse)
            for hole in poly.interiors:
                walls(bk, list(hole.coords)[:-1][::-1] if hole.is_ccw else list(hole.coords)[:-1], 0, h, colour, warehouse)
        roof(k.with_props(part="neighbour_roof"), poly, h, tags.get("roof:shape"), key)
        built.append(poly)
    blocks = unary_union(built + [exclude])

    # streets, rails, pavements
    drive, walk, rails, dashes = [], [], [], []
    for w in ways.values():
        t = w.get("tags", {})
        if len(pts(w)) < 2 or t.get("tunnel") == "yes":
            continue
        line = LineString(pts(w))
        if t.get("railway") == "rail":
            rails.append(line)
        kind = t.get("highway")
        if kind in ROAD_W and t.get("area") != "yes":
            (drive if ROAD_W[kind] >= 3 else walk).append(line.buffer(ROAD_W[kind] / 2, quad_segs=4))
            if kind in ("primary", "secondary", "tertiary"):
                for s in np.arange(2, line.length - 3, 8):
                    dashes.append(LineString([line.interpolate(s), line.interpolate(s + 3)]).buffer(0.08, cap_style="flat"))
    road = unary_union(drive).intersection(zone)
    pave = unary_union([road.buffer(1.4, quad_segs=3).difference(road), unary_union(walk).intersection(zone).difference(road)]).difference(blocks).intersection(zone)

    water = [area(w) for w in ways.values() if w.get("tags", {}).get("natural") == "water"]
    water += [LineString(pts(w)).buffer({"river": 8, "stream": 4}.get(w["tags"]["waterway"], 1.2)) for w in ways.values()
              if w.get("tags", {}).get("waterway") in ("river", "stream", "drain", "canal") and w["tags"].get("tunnel") != "yes" and len(pts(w)) > 1]
    water = unary_union(water).intersection(zone).difference(road)
    green = unary_union([area(w) for w in ways.values() if w.get("tags", {}).get("leisure") in ("park", "garden")
                         or w.get("tags", {}).get("landuse") in ("grass", "meadow", "forest")]).intersection(zone).difference(road).difference(water).difference(blocks)

    def plate(geom, z, material, name):
        kk = k.with_props(part=name)
        for p in getattr(geom, "geoms", [geom]):
            if p.geom_type == "Polygon" and p.area > 0.05:
                kk.plate(p, z, material)

    plate(box(-700, -700, 700, 700), -0.02, "earth", "ground")
    plate(green, 0.02, "grass", "green")
    plate(pave, 0.05, "sidewalk", "pavement")
    plate(road, 0.035, "asphalt", "road")
    plate(water, 0.06, "water", "water")
    plate(unary_union(dashes).intersection(road), 0.045, "lane", "markings")
    for p in getattr(water, "geoms", [water]):
        if p.geom_type == "Polygon":
            c = list(p.exterior.coords)
            for a, b in zip(c, c[1:]):
                if math.hypot(*a) < radius - 2:
                    k.with_props(part="bank").beam((*a, 0.2), (*b, 0.2), 0.22, "stone")
    for line in rails:
        clipped = line.intersection(zone)
        plate(clipped.buffer(1.6, cap_style="flat").difference(road), 0.07, "ballast", "ballast")
        for part in getattr(clipped, "geoms", [clipped]):
            if part.geom_type == "LineString" and part.length > 2:
                for side in (-0.53, 0.53):
                    plate(part.offset_curve(side).buffer(0.07), 0.16, "steel", "rail")

    for w in ways.values():
        if w.get("tags", {}).get("railway") == "platform":
            g = area(w) if w["nodes"][0] == w["nodes"][-1] else LineString(pts(w)).buffer(1.5, cap_style="flat")
            for p in getattr(g.intersection(zone).difference(exclude), "geoms", [g.intersection(zone).difference(exclude)]):
                if p.geom_type == "Polygon" and p.area > 1:
                    k.with_props(part="platform").prism(list(p.exterior.coords)[:-1], 0, 0.35, "sidewalk")

    # mapped trees only
    for i, n in nodes.items():
        if n.get("tags", {}).get("natural") == "tree":
            x, y = xy(i)
            if math.hypot(x, y) < radius and not blocks.contains(Point(x, y)):
                tree(col, x, y, 0, f"node/{i}", {"group": "surroundings", "part": "tree", "fidelity": "E", "sources": "osm"})

    # mapped monuments, simplified
    for i, w in ways.items():
        if w.get("tags", {}).get("name") == "Tugu Muda" and area(w).area > 1:
            g = area(w)
            c = (g.centroid.x, g.centroid.y)
            m = k.with_props(part="monument", label="Tugu Muda (simplified)")
            r = min(math.sqrt(g.area / math.pi), 9)
            m.lathe(c, [(r, 0), (r, 1.2), (r * 0.7, 1.4), (r * 0.7, 2.6)], 5, "stone")
            m.lathe(c, [(4.2, 2.6), (3.6, 8), (2.4, 9), (1.9, 20), (1.2, 40), (1.0, 46)], 5, "cream")
            m.lathe(c, [(1.0, 46), (1.9, 48), (1.3, 50.5), (0.1, 53)], 10, "flame")
    for i, n in nodes.items():
        t = n.get("tags", {})
        if t.get("historic") == "locomotive" and math.hypot(*xy(i)) < radius:
            x, y = xy(i)
            m = k.with_props(part="locomotive", label="Locomotive C 2301 (simplified)")
            f = Facade((x - 3, y), (x + 3, y))
            m.slab(f, 0, 6, 0.9, 1.2, 1.1, 2.2, "black")
            m.slab(f, 0, 2, 1.2, 3.4, 1.1, 2.2, "black")
            for u in np.arange(2, 5.6, 0.3):
                m.slab(f, u, u + 0.3, 1.2, 2.6, 0.7, 1.4, "black")
            m.slab(f, 4.9, 5.4, 2.6, 3.6, 0.3, 0.6, "black")
            for u in (0.8, 2.4, 3.6, 4.8):
                for off in (1.15, -0.9):
                    m.panel(f, Point(u, 0.6).buffer(0.6, quad_segs=4), off, 0.2, "steel")
    return k
