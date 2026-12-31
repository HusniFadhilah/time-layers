"""Standalone building studies (flat ground, OSM roads/rail around), rendered with Cycles and
exported as GLB. Usage: build_landmarks.py marba|tawang|lawang [--preview]"""
import importlib, json, math, subprocess, sys, time
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector
from pyproj import Transformer
from shapely.geometry import LineString, box
from shapely.ops import unary_union
from config import ROOT, OUT, RAW, BLEND, PUBLIC
import kit as kitmod
from kit import Kit, mat

SPECS = json.loads((ROOT / "reality" / "landmarks.json").read_text())
TO_UTM = Transformer.from_crs("EPSG:4326", "EPSG:32749", always_xy=True)
ROAD_W = {"primary": 9, "secondary": 8, "tertiary": 7, "residential": 5, "unclassified": 5, "service": 3.5,
          "living_street": 4, "pedestrian": 4, "footway": 1.5, "path": 1.2}


def flat(col, geom, z, material, name):
    """Flat polygon(s) at height z."""
    k = Kit(col, 0.0, {"part": name, "group": "site"})
    for p in getattr(geom, "geoms", [geom]):
        if p.geom_type == "Polygon" and p.area > 0.05:
            k.plate(p, z, material)


def load(spec):
    """OSM footprints of the listed ways, in metres from the vertex mean of the first one."""
    data = json.loads((RAW / spec["osm"]).read_text())
    nodes = {e["id"]: (e["lon"], e["lat"]) for e in data["elements"] if e["type"] == "node"}
    ways = {e["id"]: e for e in data["elements"] if e["type"] == "way"}
    utm = {w: [TO_UTM.transform(*nodes[n]) for n in ways[w]["nodes"][:-1]] for w in spec["ways"]}
    centre = np.mean(utm[spec["ways"][0]], axis=0)
    rings = {w: [(float(x - centre[0]), float(y - centre[1])) for x, y in r] for w, r in utm.items()}
    return data, nodes, centre, rings


def site(col, data, nodes, centre, extent=110):
    clip = box(-extent, -extent, extent, extent)
    flat(col, box(-600, -600, 600, 600), -0.02, "paving", "ground")
    ox, oy = centre
    roads = []
    for e in data["elements"]:
        tags = e.get("tags", {}) if e["type"] == "way" else {}
        kind = "rail" if tags.get("railway") == "rail" else tags.get("highway")
        if kind != "rail" and kind not in ROAD_W:
            continue
        pts = [TO_UTM.transform(*nodes[n]) for n in e["nodes"] if n in nodes]
        if len(pts) < 2:
            continue
        line = LineString([(x - ox, y - oy) for x, y in pts])
        if kind == "rail":
            flat(col, line.buffer(1.6, cap_style="flat").intersection(clip), 0.03, "roof_dark", "ballast")
            for side in (-0.53, 0.53):
                flat(col, line.offset_curve(side).buffer(0.07).intersection(clip), 0.12, "steel", "rail")
        else:
            roads.append(line.buffer(ROAD_W[kind] / 2))

    flat(col, unary_union(roads).intersection(clip), 0.02, "road", "road")  # one sheet: no coplanar overlaps

def aim(name, pos, target, lens):
    cam = bpy.data.cameras.new(name)
    cam.lens, cam.clip_end = lens, 3000
    o = bpy.data.objects.new(name, cam)
    o.location = pos
    o.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def lighting(azimuth, elevation=40):
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.angle, sun.color = 3.6, math.radians(0.6), (1.0, 0.93, 0.83)
    so = bpy.data.objects.new("sun", sun)
    az, el = math.radians(azimuth), math.radians(elevation)
    d = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))
    so.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(so)
    world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.42, 0.55, 0.78, 1)
    bg.inputs["Strength"].default_value = 0.75
    bpy.context.scene.world = world


def export_glb(path, col):
    """Merge by (part, material, fidelity) so the browser gets few draw calls; meshopt-compressed."""
    groups = {}
    for o in col.objects:
        if o.type == "MESH":
            groups.setdefault((o.get("asset_id"), o.get("part"), o.get("fidelity"), o.data.materials[0].name), []).append(o)
    out = bpy.data.collections.new("export")
    bpy.context.scene.collection.children.link(out)
    for n, objs in enumerate(groups.values()):
        verts, faces, uvs = [], [], []
        for o in objs:
            if o.data.uv_layers:
                uvs += [tuple(d.uv) for d in o.data.uv_layers[0].data]
            b = len(verts)
            verts += [tuple(v.co) for v in o.data.vertices]
            faces += [[b + i for i in p.vertices] for p in o.data.polygons]
        me = bpy.data.meshes.new(f"m{n}")
        me.from_pydata(verts, [], faces)
        me.materials.append(objs[0].data.materials[0])
        if uvs:
            me.uv_layers.new(name="UVMap").data.foreach_set("uv", np.array(uvs, np.float32).ravel())
        new = bpy.data.objects.new(f"n{n}", me)
        for k, v in objs[0].items():
            new[k] = v
        out.objects.link(new)
    bpy.ops.object.select_all(action="DESELECT")
    for o in out.objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_extras=True, export_yup=True,
                              export_cameras=False, export_lights=False, use_selection=True)
    compress(path)


def compress(path):
    """EXT_meshopt_compression via gltf-transform (needs Node); node extras are preserved."""
    subprocess.run(["npx", "--yes", "@gltf-transform/cli@4.5.1", "meshopt", str(path), str(path), "--level", "high"], check=True, cwd=ROOT)


def main(key, preview):
    spec = SPECS[key]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kitmod.TEXTURED = True
    scene = bpy.context.scene
    col = bpy.data.collections.new("building")
    ground = bpy.data.collections.new("site")
    scene.collection.children.link(col)
    scene.collection.children.link(ground)
    data, nodes, centre, rings = load(spec)
    importlib.import_module(key).build(col, rings, 0.0)
    site(ground, data, nodes, centre)
    lighting(spec["sun_azimuth"])
    scene.render.engine = "CYCLES"
    s = scene.cycles
    s.device, s.use_denoising, s.use_adaptive_sampling, s.max_bounces = "CPU", True, True, 6
    s.samples = 10 if preview else 48
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 90
    (PUBLIC / "renders").mkdir(parents=True, exist_ok=True)
    log_path = OUT / "render_log.json"
    for view, cam in spec["cameras"].items():
        scene.camera = aim(f"cam_{view}", cam["pos"], cam["target"], cam["lens"])
        w, h = cam.get("size", [1600, 1200])
        if preview:
            w, h = w // 2, h // 2
        scene.render.resolution_x, scene.render.resolution_y = w, h
        target = (Path("/tmp/shots/preview") if preview else PUBLIC / "renders") / f"{key}_{view}.jpg"
        target.parent.mkdir(parents=True, exist_ok=True)
        scene.render.filepath = str(target)
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print(key, view, round(time.time() - t, 1), "s", flush=True)
        if not preview:
            log = json.loads(log_path.read_text()) if log_path.exists() else {}
            log[f"{key}_{view}"] = {"file": f"renders/{key}_{view}.jpg", "engine": "Cycles CPU", "blender": bpy.app.version_string, "width": w,
                                    "height": h, "samples": s.samples, "seconds": round(time.time() - t, 1), "year_shown": 2026,
                                    "bytes": target.stat().st_size}
            log_path.write_text(json.dumps(log, indent=1))
    if not preview:
        export_glb(PUBLIC / f"{key}.glb", col)
        BLEND.mkdir(parents=True, exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(BLEND / f"{key}.blend"), compress=True)
        print("exported", (PUBLIC / f"{key}.glb").stat().st_size)


if __name__ == "__main__":
    main(sys.argv[1], "--preview" in sys.argv)
