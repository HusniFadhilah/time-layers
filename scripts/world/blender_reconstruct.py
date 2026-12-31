"""Optional offline reconstruction with Blender (bpy): region tiles -> georeferenced GLB -> 3D Tiles 1.1.

usage: python blender_reconstruct.py <public/world/data/region dir> <west,south,east,north> <out dir> [--blend scene.blend]

Reads only the open data produced by build_region.py. It never reads Google or other restricted tiles.
Writes lod0.glb, lod1.glb, tileset.json and validation.json.
"""
import argparse, gzip, json, math, os
import bpy, bmesh, mathutils
import numpy as np, mercantile, shapely
import mapbox_vector_tile as mvt
from PIL import Image
from pyproj import Transformer

ECEF = Transformer.from_crs(4979, 4978, always_xy=True); BACK = Transformer.from_crs(4978, 4979, always_xy=True)
WIDTH = {"trunk": 11, "primary": 10, "secondary": 8, "tertiary": 6.5, "residential": 4.6, "living_street": 3.2, "service": 3.6, "unclassified": 5}


def enu(lon, lat, h):
    la, lo = math.radians(lat), math.radians(lon); s, c, S, C = math.sin(la), math.cos(la), math.sin(lo), math.cos(lo)
    R = np.array([[-S, C, 0], [-s * C, -s * S, c], [c * C, c * S, s]]); o = np.array(ECEF.transform(lon, lat, h)); return R, o


class Terrain:
    def __init__(self, d): self.d, self.c = d, {}
    def __call__(self, lon, lat, z=14):
        n = 2 ** z; x = (lon + 180) / 360 * n; y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n; k = (int(x), int(y))
        if k not in self.c: a = np.asarray(Image.open(f"{self.d}/terrain/{z}/{k[0]}/{k[1]}.png")).astype("f8"); self.c[k] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        a = self.c[k]; fx, fy = np.clip((x % 1) * 256 - .5, 0, 254.999), np.clip((y % 1) * 256 - .5, 0, 254.999); i, j = int(fx), int(fy); u, v = fx - i, fy - j
        return (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v


def load(d, bb):
    B, R = [], []; box = shapely.box(*bb)
    for t in mercantile.tiles(*bb, 14):
        f = f"{d}/vector/14/{t.x}/{t.y}.mvtz"
        if not os.path.exists(f): continue
        q = mercantile.xy_bounds(t); D = mvt.decode(gzip.open(f).read())  # y up
        for name, out in (("building", B), ("segment", R)):
            if name not in D: continue
            E = D[name]["extent"]
            conv = lambda a: np.stack([(q.left + a[:, 0] / E * (q.right - q.left)) / 20037508.342789244 * 180, np.degrees(np.arctan(np.sinh((q.bottom + a[:, 1] / E * (q.top - q.bottom)) / 6378137)))], 1)
            for ft in D[name]["features"]:
                g = shapely.transform(shapely.geometry.shape(ft["geometry"]), conv)
                if name == "building":
                    if box.contains(g.centroid): B += [(p, ft["properties"]) for p in getattr(g, "geoms", [g])]
                elif ft["properties"].get("c") in WIDTH and g.intersects(box): R += [(p, ft["properties"]) for p in getattr(g.intersection(box), "geoms", [g.intersection(box)]) if p.geom_type == "LineString"]
    return B, R


def material(name, rgb, rough=.9):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes.get("Principled BSDF"); b.inputs["Base Color"].default_value = (*rgb, 1); b.inputs["Roughness"].default_value = rough; return m


def obj(name, bm, mats):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); [me.materials.append(m) for m in mats]; o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


def buildings(B, F, T, simple):
    bm = bmesh.new(); rec = []
    for g, p in B:
        g = g.minimum_rotated_rectangle if simple else g
        if g.geom_type != "Polygon" or g.is_empty: continue
        r = np.asarray(shapely.geometry.polygon.orient(g).exterior.coords)[:-1]
        if len(r) < 3: continue
        hs = [T(*c) for c in r]; mid = float(np.mean(hs)); base = min(hs) - 1.0; h = float(p["h"])
        lo = [bm.verts.new(F(c[0], c[1], base)) for c in r]; up = [bm.verts.new(F(c[0], c[1], mid + h)) for c in r]
        try:
            f = bm.faces.new(up); f.material_index = 1
            for i in range(len(r)): bm.faces.new((lo[i], lo[(i + 1) % len(r)], up[(i + 1) % len(r)], up[i])).material_index = 0
        except ValueError: continue
        c = g.centroid; rec.append((c.x, c.y, mid, h, p.get("hs")))
    bmesh.ops.triangulate(bm, faces=bm.faces[:]); return bm, rec


def terrain(bb, F, T, step):
    W, S, E, N = bb; nx = int((E - W) * 111320 * math.cos(math.radians(S)) / step) + 1; ny = int((N - S) * 110574 / step) + 1; bm = bmesh.new(); V = []
    for j in range(ny + 1): V.append([(lambda a, b: bm.verts.new(F(a, b, T(a, b))))(W + (E - W) * i / nx, S + (N - S) * j / ny) for i in range(nx + 1)])
    for j in range(ny):
        for i in range(nx): bm.faces.new((V[j][i], V[j][i + 1], V[j + 1][i + 1], V[j + 1][i]))
    return bm


def roads(R, F, T):
    bm = bmesh.new()
    for g, p in R:
        w = WIDTH[p["c"]] / 2; L = np.asarray(shapely.segmentize(g, 0.00009).coords); P = [mathutils.Vector(F(a, b, T(a, b) + .12)) for a, b in L]; prev = None
        for i, q in enumerate(P):
            d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]); d.z = 0
            if d.length < 1e-4: continue
            d.normalize(); s = mathutils.Vector((-d.y, d.x, 0)) * w; cur = (bm.verts.new(q + s), bm.verts.new(q - s))
            if prev: bm.faces.new((prev[1], cur[1], cur[0], prev[0]))
            prev = cur
    return bm


def main():
    a = argparse.ArgumentParser(); a.add_argument("region"); a.add_argument("bbox"); a.add_argument("out"); a.add_argument("--blend"); a = a.parse_args(); bb = [float(v) for v in a.bbox.split(",")]; os.makedirs(a.out, exist_ok=True)
    T = Terrain(a.region); lon0, lat0 = (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2; h0 = T(lon0, lat0); M, O = enu(lon0, lat0, h0); F = lambda lo, la, h: tuple(M @ (np.array(ECEF.transform(lo, la, h)) - O))
    B, R = load(a.region, bb); report = {"bbox": bb, "origin": [lon0, lat0, h0], "source_buildings": len(B), "source_road_segments": len(R), "blender": bpy.app.version_string, "lods": {}}
    for lod in (0, 1):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        wall, roof, soil, tar = material("wall", (.62, .56, .46)), material("roof", (.25, .1, .065)), material("terrain", (.2, .19, .13)), material("asphalt", (.07, .07, .075), .8)
        bm, rec = buildings(B, F, T, lod == 1); o = obj("buildings", bm, [wall, roof]); obj("terrain", terrain(bb, F, T, 12 if lod == 0 else 45), [soil])
        if lod == 0: obj("roads", roads(R, F, T), [tar])
        if a.blend and lod == 0: bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(a.blend))
        f = os.path.abspath(f"{a.out}/lod{lod}.glb"); tri = sum(len(p.vertices) - 2 for ob in bpy.data.objects for p in ob.data.polygons)
        bpy.ops.export_scene.gltf(filepath=f, export_format="GLB", export_yup=True, export_apply=True, export_normals=True, export_texcoords=False, export_draco_mesh_compression_enable=False)
        # Validation: read the exported file back and compare it with the source footprints and heights.
        bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f); v = np.concatenate([np.array([ob.matrix_world @ q.co for q in ob.data.vertices]) for ob in bpy.data.objects if ob.type == "MESH" and ob.name.startswith("buildings")]); tree = None
        from scipy.spatial import cKDTree
        top = np.array([F(x, y, z + h) for x, y, z, h, _ in rec]); tree = cKDTree(v[:, :2]); dz, dxy = [], []
        for (x, y, z), (lo, la, md, h, _) in zip(top, rec):
            near = v[tree.query_ball_point((x, y), 60)]
            if len(near): k = np.abs(near[:, 2] - z).argmin(); dz.append(near[k, 2] - z)
        ll = np.array(BACK.transform(*((v[:2000] @ M) + O).T)).T; inside = ((ll[:, 0] > bb[0] - .002) & (ll[:, 0] < bb[2] + .002) & (ll[:, 1] > bb[1] - .002) & (ll[:, 1] < bb[3] + .002)).mean(); dz = np.array(dz)
        report["lods"][f"lod{lod}"] = {"triangles": int(tri), "bytes": os.path.getsize(f), "buildings_exported": len(rec), "mesh_completeness": round(len(rec) / max(len(B), 1), 4), "roof_height_roundtrip_mae_m": round(float(np.abs(dz).mean()), 4), "roof_height_roundtrip_rmse_m": round(float(np.sqrt((dz ** 2).mean())), 4), "vertices_inside_bbox_after_georeferencing": round(float(inside), 4)}
    c = [F(x, y, z) for x in bb[::2] for y in bb[1::2] for z in (h0 - 15, h0 + 110)]; lo, hi = np.min(c, 0), np.max(c, 0); m, hf = (lo + hi) / 2, (hi - lo) / 2; box = [*m, hf[0], 0, 0, 0, hf[1], 0, 0, 0, hf[2]]; tr = np.eye(4); tr[:3, :3] = M.T; tr[:3, 3] = O
    json.dump({"asset": {"version": "1.1", "generator": "REALWORLD 3D Blender pipeline", "copyright": "Overture Maps, © OpenStreetMap contributors (ODbL); Google Open Buildings (CC BY 4.0); Copernicus DEM"}, "geometricError": 200, "root": {"transform": [float(x) for x in tr.T.ravel()], "boundingVolume": {"box": [float(x) for x in box]}, "geometricError": 14, "refine": "REPLACE", "content": {"uri": "lod1.glb"}, "children": [{"boundingVolume": {"box": [float(x) for x in box]}, "geometricError": 0, "content": {"uri": "lod0.glb"}}]}}, open(f"{a.out}/tileset.json", "w"), indent=1)
    json.dump(report, open(f"{a.out}/validation.json", "w"), indent=1); print(json.dumps(report, indent=1))


main()
