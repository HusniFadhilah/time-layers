"""Export GLB (two levels of detail) plus GeoJSON, anchors and the web manifest from the .blend.
The .blend is only read; objects are merged in memory to keep browser draw calls low."""
import json, shutil, sys
from collections import defaultdict
import bpy
from pyproj import Transformer
from config import BLEND, PUBLIC, OUT, ROOT, ACCESSED, BBOX

scene_data = json.loads((OUT / "scene.json").read_text())
evidence = json.loads((ROOT / "reality" / "evidence.json").read_text())
facts = json.loads((OUT / "model_facts.json").read_text())
meta = scene_data["meta"]
inv = Transformer.from_crs(meta["crs"], "EPSG:4326", always_xy=True)
SKIP = {"02_BUILDING_FOOTPRINTS", "11_LIGHTING", "12_CAMERAS", "13_CONTROL_POINTS", "14_VALIDATION_REFERENCES"}
KEYS = ("group", "fidelity", "valid_from", "valid_to")

def export(path, lod):
    bpy.ops.wm.open_mainfile(filepath=str(BLEND / "TIME_LAYERS_CITY.blend"))
    groups = defaultdict(list)
    for o in list(bpy.data.objects):
        col = o.users_collection[0].name
        drop = o.type != "MESH" or col in SKIP
        if lod == 1 and not drop:
            drop = o.get("asset_id") != "way/340412397" and o.get("part") in ("openings", "cornice", "plinth") 
        if drop:
            bpy.data.objects.remove(o)
            continue
        if o.name.startswith("tree_"):  # instances of a shared mesh: exported as they are
            o["layer"] = "trees"
            continue
        separate = o.get("group") == "building" and o.get("valid_from") is not None
        key = ((o.get("asset_id") if separate else None), *[o.get(k) for k in KEYS], o.data.materials[0].name)
        if o.get("group") is None:
            key = (o.name,)
        groups[key].append(o)
    merged = bpy.data.collections.new("export")
    bpy.context.scene.collection.children.link(merged)
    for n, (key, objs) in enumerate(groups.items()):
        verts, faces, uvs = [], [], []
        for o in objs:
            base = len(verts)
            mw = o.matrix_world
            verts += [tuple(mw @ v.co) for v in o.data.vertices]
            faces += [[base + i for i in p.vertices] for p in o.data.polygons]
            layer = o.data.uv_layers[0].data if o.data.uv_layers else None
            uvs += [tuple(layer[i].uv) if layer else (0.0, 0.0) for p in o.data.polygons for i in p.loop_indices]
        first = objs[0]
        me = bpy.data.meshes.new(f"m{n}")
        me.from_pydata(verts, [], faces)
        me.materials.append(first.data.materials[0])
        if any(o.data.uv_layers for o in objs):
            for loop, uv in zip(me.uv_layers.new(name="UVMap").data, uvs):
                loop.uv = uv
        new = bpy.data.objects.new(f"n{n}", me)
        merged.objects.link(new)
        for k in (*KEYS, "asset_id"):
            if first.get(k) is not None and (k != "asset_id" or first.get("group") == "church" or first.get("valid_from") is not None):
                new[k] = first[k]
        if first.get("group") is None:
            new["layer"] = first.name
        for o in objs:
            bpy.data.objects.remove(o)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_extras=True, export_yup=True,
                              export_cameras=False, export_lights=False, export_apply=False)
    return len(groups)

for b in scene_data["buildings"]:  # the detailed study model replaces the two-storey massing
    if b["slug"] == "marba":
        b.update(height=15.87, height_method="published total height (Tesa Arsitektur 2025); parts classed C to E",
                 sources=b["sources"] + ["tesa_marba", "gnfi_marba"])

PUBLIC.mkdir(parents=True, exist_ok=True)
counts = {lod: export(PUBLIC / f"kota_lama_lod{lod}.glb", lod) for lod in (0, 1)}
shutil.copy(BLEND / "TIME_LAYERS_CITY.blend", PUBLIC / "TIME_LAYERS_CITY.blend")

def ll(x, y):
    lon, lat = inv.transform(x + meta["origin_utm"][0], y + meta["origin_utm"][1])
    return [round(lon, 7), round(lat, 7)]

features = [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[ll(*p) for p in b["ring"] + b["ring"][:1]]]},
             "properties": {**{k: b[k] for k in ("id", "name", "dataset", "height", "height_method", "start", "start_note", "sources")},
                            "fidelity": "C" if b["slug"] == "blenduk" else b["fidelity"]}}
            for b in scene_data["buildings"]]
(PUBLIC / "footprints.geojson").write_text(json.dumps({"type": "FeatureCollection", "license": "ODbL 1.0",
    "attribution": "© OpenStreetMap contributors, Overture Maps Foundation", "features": features}, ensure_ascii=False))

anchors = []
for b in scene_data["buildings"]:
    if b["start"] is None:
        continue
    anchors.append({"asset_id": b["id"], "name": b["name"], "anchor_lonlat": b["lonlat"], "anchor_height_m": round(b["base"] + meta["origin_height_m"], 2),
        "crs": meta["crs"], "vertical_datum": meta["vertical_datum"], "transform": {"translation_utm": meta["origin_utm"] + [meta["origin_height_m"]], "rotation_deg": 0, "scale": 1},
        "valid_from": b["start"], "valid_to": None, "geometry_version": "1", "texture_version": "generated patterns, not photographs",
        "evidence": b["sources"], "method": "see fidelity and height_method in footprints.geojson", "fidelity": "C" if b["slug"] == "blenduk" else b["fidelity"],
        "license": "ODbL 1.0 (footprint-derived)"})
(PUBLIC / "anchors.json").write_text(json.dumps(anchors, indent=1, ensure_ascii=False))
(PUBLIC / "georeference.json").write_text(json.dumps({**meta, "gltf_axes": "x = east, y = up, z = south (glTF Y-up)",
    "to_utm": "easting = origin_utm[0] + x; northing = origin_utm[1] - z; height = origin_height_m + y"}, indent=1))

studies = tuple(json.loads((ROOT / "reality" / "landmarks.json").read_text()))
renders = json.loads((OUT / "render_log.json").read_text()) if (OUT / "render_log.json").exists() else {}
renders = {k: v for k, v in renders.items() if not k.startswith(tuple(f"{s}_" for s in studies))}  # studies.json lists those
(PUBLIC / "pilot.json").write_text(json.dumps({
    "meta": meta, "generated": ACCESSED, "facts": facts, "periods": evidence["periods"], "sources": evidence["sources"],
    "buildings": [{"id": b["id"], "n": b["name"], "r": [[round(x, 1), round(y, 1)] for x, y in b["ring"]], "h": b["height"], "m": b["height_method"],
                   "f": "C" if b["slug"] == "blenduk" else b["fidelity"], "s": b["sources"], "from": b["start"], "note": b["start_note"], "c": b["confidence"]}
                  for b in scene_data["buildings"]],
    "renders": renders,
    "downloads": [{"file": f.name, "bytes": f.stat().st_size} for f in sorted(PUBLIC.iterdir()) if f.stem.removesuffix("_context") not in studies and f.suffix in (".glb", ".blend", ".geojson") or f.name in ("anchors.json", "georeference.json")],
}, ensure_ascii=False))
print(counts, [(f.name, f.stat().st_size) for f in PUBLIC.iterdir() if f.is_file()])
