"""Render previews from the saved .blend with Cycles (CPU). Usage: render_cycles.py [name ...]"""
import json, sys, time
import bpy
from config import BLEND, PUBLIC, OUT

SHOTS = {  # name: (camera, year, width, height, samples)
    "aerial": ("cam_aerial", 2026, 1920, 1080, 48),
    "aerial_4k": ("cam_aerial", 2026, 3840, 2160, 32),
    "landmark": ("cam_landmark", 2026, 1600, 1200, 64),
    "street": ("cam_street", 2026, 1600, 1200, 64),
    "now": ("cam_then_now", 2026, 1600, 1100, 56),
    "then_1850": ("cam_then_now", 1850, 1600, 1100, 56),
}

def visible(o, year):
    if o.get("group") is None:
        # current roads, water and park are not shown for past years; the ground surface is
        return year == 2026 or o.type != "MESH" or o.name == "terrain"
    start, end = o.get("valid_from"), o.get("valid_to")
    if year == 2026:
        return end is None or end >= year
    return start is not None and start <= year and (end is None or year <= end)

def main(names):
    log_path = OUT / "render_log.json"
    log = json.loads(log_path.read_text()) if log_path.exists() else {}
    (PUBLIC / "renders").mkdir(parents=True, exist_ok=True)
    for name in names or SHOTS:
        cam, year, w, h, samples = SHOTS[name]
        bpy.ops.wm.open_mainfile(filepath=str(BLEND / "TIME_LAYERS_CITY.blend"))
        s = bpy.context.scene
        s.render.engine = "CYCLES"
        s.cycles.device = "CPU"
        s.cycles.samples = samples
        s.cycles.use_adaptive_sampling = True
        s.cycles.use_denoising = True
        s.cycles.max_bounces = 6
        s.render.resolution_x, s.render.resolution_y = w, h
        s.render.image_settings.file_format = "JPEG"
        s.render.image_settings.quality = 90
        s.view_settings.view_transform = "AgX"
        s.view_settings.look = "AgX - Medium High Contrast"
        for o in list(bpy.data.objects):
            if o.type == "MESH" and o.users_collection[0].name not in ("02_BUILDING_FOOTPRINTS", "14_VALIDATION_REFERENCES"):
                o.hide_render = not visible(o, year)
        s.camera = bpy.data.objects[cam]
        target = PUBLIC / "renders" / f"{name}.jpg"
        s.render.filepath = str(target)
        t = time.time()
        bpy.ops.render.render(write_still=True)
        log[name] = {"file": f"renders/{name}.jpg", "engine": "Cycles CPU", "blender": bpy.app.version_string, "width": w, "height": h,
                     "samples": samples, "seconds": round(time.time() - t, 1), "year_shown": year, "bytes": target.stat().st_size}
        log_path.write_text(json.dumps(log, indent=1))
        print(name, log[name]["seconds"], "s", log[name]["bytes"], "bytes", flush=True)

if __name__ == "__main__":
    main(sys.argv[1:])
