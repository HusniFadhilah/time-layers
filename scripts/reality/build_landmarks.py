"""Standalone building studies (flat ground, OSM roads/rail around), rendered with Cycles and
exported as GLB. Usage: build_landmarks.py marba|tawang|lawang [--preview]"""
import importlib, json, math, subprocess, sys, time
from pathlib import Path
import bpy
import numpy as np
from mathutils import Matrix, Vector
from pyproj import Transformer
from shapely.geometry import MultiPoint, Polygon
from shapely.ops import unary_union
from config import ROOT, OUT, RAW, BLEND, PUBLIC
import kit as kitmod
import context

SPECS = json.loads((ROOT / "reality" / "landmarks.json").read_text())
TO_UTM = Transformer.from_crs("EPSG:4326", "EPSG:32749", always_xy=True)
def load(spec):
    """OSM footprints of the listed ways, in metres from the vertex mean of the first one."""
    data = json.loads((RAW / spec["osm"]).read_text())
    nodes = {e["id"]: (e["lon"], e["lat"]) for e in data["elements"] if e["type"] == "node"}
    ways = {e["id"]: e for e in data["elements"] if e["type"] == "way"}
    utm = {w: [TO_UTM.transform(*nodes[n]) for n in ways[w]["nodes"][:-1]] for w in spec["ways"]}
    centre = np.mean(utm[spec["ways"][0]], axis=0)
    rings = {w: [(float(x - centre[0]), float(y - centre[1])) for x, y in r] for w, r in utm.items()}
    return data, centre, rings


def church(col, centre):
    """The detailed Gereja Blenduk from the city scene, moved into a study's local frame."""
    meta = json.loads((OUT / "scene.json").read_text())["meta"]
    base = json.loads((OUT / "model_facts.json").read_text())["church_base_z"]
    with bpy.data.libraries.load(str(BLEND / "TIME_LAYERS_CITY.blend")) as (src, dst):
        dst.collections = ["03_LANDMARK_BUILDINGS"]
    shift = Vector((meta["origin_utm"][0] - centre[0], meta["origin_utm"][1] - centre[1], -base))
    parts = []
    for o in dst.collections[0].objects:
        if o.get("group") != "church" or o.type != "MESH":
            continue
        o.data = o.data.copy()
        o.data.transform(Matrix.Translation(shift))
        o["group"] = "surroundings"
        col.objects.link(o)
        parts.append(o)
    pts = [(v.co.x, v.co.y) for o in parts for v in o.data.vertices if o.name.startswith("blenduk_body")]
    return MultiPoint(pts).convex_hull


def aim(name, pos, target, lens):
    cam = bpy.data.cameras.new(name)
    cam.lens, cam.clip_end = lens, 3000
    o = bpy.data.objects.new(name, cam)
    o.location = pos
    o.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def clear_view(col, pos, target):
    """Hide, for this view only, mapped trees that stand right in front of the lens."""
    a, b = Vector(pos[:2]), Vector(target[:2])
    d = (b - a).normalized()
    for o in col.objects:
        if o.get("part") != "tree":
            continue
        v = Vector(o.location[:2]) - a
        along = v.dot(d)
        o.hide_render = pos[2] < 20 and (v.length < 16 or (0 < along < 40 and abs(v.cross(d)) < 4 + along * 0.2))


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
    nt = world.node_tree
    coord, sep, ramp = nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeSeparateXYZ"), nt.nodes.new("ShaderNodeValToRGB")
    nt.links.new(coord.outputs["Generated"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], ramp.inputs[0])
    stops = ramp.color_ramp.elements
    stops[0].position, stops[0].color = 0.0, (0.78, 0.80, 0.82, 1)
    stops[1].position, stops[1].color = 0.55, (0.24, 0.40, 0.72, 1)
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.8
    bpy.context.scene.world = world


def export_glb(path, col, name="export"):
    """Merge by (part, material, fidelity) so the browser gets few draw calls; meshopt-compressed."""
    groups = {}
    instances = [o for o in col.objects if o.type == "MESH" and o.get("part") == "tree"]
    for o in col.objects:
        if o.type == "MESH" and o not in instances:
            groups.setdefault((o.get("asset_id"), o.get("part"), o.get("fidelity"), o.data.materials[0].name), []).append(o)
    out = bpy.data.collections.new(name)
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
    for o in list(out.objects) + instances:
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
    data, centre, rings = load(spec)
    importlib.import_module(key).build(col, rings, 0.0)
    footprint = unary_union([Polygon(r).buffer(0) for r in rings.values()])
    skip = set(spec["ways"])
    if spec.get("church"):
        hull = church(ground, centre)
        footprint = unary_union([footprint, hull])
    context.build(ground, data, centre, TO_UTM.transform, footprint, spec["radius"], skip)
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
        clear_view(ground, cam["pos"], cam["target"])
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
        export_glb(PUBLIC / f"{key}_context.glb", ground, "context")
        BLEND.mkdir(parents=True, exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(BLEND / f"{key}.blend"), compress=True)
        print("exported", (PUBLIC / f"{key}.glb").stat().st_size)


if __name__ == "__main__":
    main(sys.argv[1], "--preview" in sys.argv)
