"""Check the delivered files against their inputs, then write the reports.
None of these checks measures geographic accuracy: there are no independent control points."""
import gzip, hashlib, json, math
from collections import Counter
import bpy
import numpy as np
import rasterio
from pyproj import Transformer
from shapely.geometry import Polygon, shape
from shapely.strtree import STRtree
from config import BBOX, BLEND, OUT, PUBLIC, RAW, ROOT, ACCESSED

scene = json.loads((OUT / "scene.json").read_text())
evidence = json.loads((ROOT / "reality" / "evidence.json").read_text())
facts = json.loads((OUT / "model_facts.json").read_text())
meta = scene["meta"]
OX, OY = meta["origin_utm"]
fwd = Transformer.from_crs("EPSG:4326", meta["crs"], always_xy=True)
res = {}

# 1. footprints in the saved .blend against the open-data source coordinates
src = {}
for f in json.loads((RAW / "overture_buildings.geojson").read_text())["features"]:
    g = shape(f["geometry"])
    for part in getattr(g, "geoms", [g]):
        pts = np.array([np.subtract(fwd.transform(*c[:2]), (OX, OY)) for c in part.exterior.coords])
        src.setdefault(f["properties"]["id"], []).append(pts)
    rec = str(f["properties"].get("record_id") or "")
    if f["properties"]["dataset"] == "OpenStreetMap" and rec[:1] == "w":
        src[f"way/{rec[1:].split('@')[0]}"] = src[f["properties"]["id"]]
bpy.ops.wm.open_mainfile(filepath=str(BLEND / "TIME_LAYERS_CITY.blend"))
errs = []
for o in bpy.data.collections["02_BUILDING_FOOTPRINTS"].objects:
    key = o.name[:-3]
    aid = next((b for b in scene["buildings"] if (b["slug"] or b["id"].replace("/", "_"))[:55] == key), None)
    if not aid:
        continue
    k = aid["id"].replace("overture/", "")
    if k not in src:
        continue
    verts = np.array([(v.co.x, v.co.y) for v in o.data.vertices])
    allsrc = np.vstack(src[k])
    errs += list(np.sqrt(((verts[:, None, :] - allsrc[None, :, :]) ** 2).sum(-1)).min(1))
e = np.array(errs)
res["footprint_fidelity_to_source"] = {"vertices": int(e.size), "rmse_m": round(float(np.sqrt((e ** 2).mean())), 4), "max_m": round(float(e.max()), 4),
    "meaning": "How faithfully the .blend keeps the source coordinates. Not accuracy against the ground."}
missing_props = [o.name for c in ("03_LANDMARK_BUILDINGS", "04_CONTEXT_BUILDINGS", "10_HISTORICAL_ASSETS") for o in bpy.data.collections[c].objects
                 if o.get("fidelity") not in ("A", "B", "C", "D", "E") or not o.get("sources") or not o.get("method")]
res["assets_missing_metadata"] = len(missing_props)
res["collections"] = {c.name: len(c.objects) for c in bpy.context.scene.collection.children}
blend_b = [max((o.matrix_world @ v.co)[i] for o in bpy.data.collections["01_TERRAIN"].objects for v in o.data.vertices) for i in range(3)]

# 2. both GLB files re-import and keep the metric frame
res["glb"] = {}
for lod in (0, 1):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(PUBLIC / f"kota_lama_lod{lod}.glb"))
    ms = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    terr = next(o for o in ms if o.get("layer") == "terrain")
    tb = [max((terr.matrix_world @ v.co)[i] for v in terr.data.vertices) for i in range(3)]
    res["glb"][f"lod{lod}"] = {"meshes": len(ms), "triangles": int(sum(len(p.vertices) - 2 for o in ms for p in o.data.polygons)),
                              "terrain_extent_error_m": round(float(max(abs(a - b) for a, b in zip(tb, blend_b))), 4),
                              "bytes": (PUBLIC / f"kota_lama_lod{lod}.glb").stat().st_size}

# 3. agreement between two global elevation models (not an accuracy measurement)
with gzip.open(RAW / "srtm" / "S07E110.hgt.gz") as fh:
    hgt = np.frombuffer(fh.read(), dtype=">i2").reshape(3601, 3601)
with rasterio.open(RAW / "copernicus_glo30_crop.tif") as s:
    dem, tr = s.read(1).astype(float), s.transform
diff = []
for i in range(dem.shape[0]):
    for j in range(dem.shape[1]):
        lon, lat = tr * (j + 0.5, i + 0.5)
        if not (BBOX[0] <= lon <= BBOX[2] and BBOX[1] <= lat <= BBOX[3]):
            continue
        v = int(hgt[int(round((-6 - lat) * 3600)), int(round((lon - 110) * 3600))])
        if v > -1000:
            diff.append(dem[i, j] - v)
d = np.array(diff)
res["elevation_agreement_glo30_vs_srtm"] = {"samples": int(d.size), "mean_difference_m": round(float(d.mean()), 2), "rmse_m": round(float(np.sqrt((d ** 2).mean())), 2),
    "p95_abs_m": round(float(np.percentile(np.abs(d), 95)), 2), "note": "SRTM is EGM96 and GLO-30 is EGM2008; both are surface models that include roofs and trees."}

# 4. topology of footprints
polys = [Polygon(b["ring"]) for b in scene["buildings"]]
tree, over = STRtree(polys), 0
for i, p in enumerate(polys):
    over += sum(1 for j in tree.query(p) if j > i and p.intersection(polys[j]).area > 2)
res["overlapping_footprint_pairs_over_2m2"] = over

renders = json.loads((OUT / "render_log.json").read_text())
res["renders"] = {k: {**v, "exists": (PUBLIC / v["file"]).exists()} for k, v in renders.items()}
(PUBLIC / "validation.json").write_text(json.dumps(res, indent=1))

# ------------------------------------------------------------------ reports
R = ROOT / "reality" / "reports"
R.mkdir(exist_ok=True)
B = scene["buildings"]
methods = Counter("OSM height tag" if b["height_method"].startswith("OSM") else "floors x 3.5 m" if b["height_method"].startswith("estimate") else "assumed one storey" for b in B)
fa, el = res["footprint_fidelity_to_source"], res["elevation_agreement_glo30_vs_srtm"]
(R / "accuracy.md").write_text(f"""# Accuracy report, Kota Lama pilot ({ACCESSED})

**Geographic accuracy has not been evaluated.** No independent, authorised control points, survey drawings or LiDAR were available, so no horizontal or vertical RMSE against the ground can be stated.

## What was measured

| Check | Result | What it means |
|---|---|---|
| Footprint vertices in .blend vs source coordinates | RMSE {fa['rmse_m']} m, max {fa['max_m']} m, {fa['vertices']} vertices | The pipeline preserves the source; says nothing about the source's own error |
| Copernicus GLO-30 vs SRTM, {el['samples']} cells | mean {el['mean_difference_m']} m, RMSE {el['rmse_m']} m, 95th percentile {el['p95_abs_m']} m | Agreement of two global surface models with different datums |
| Terrain extent, .blend vs re-imported GLB | LOD0 {res['glb']['lod0']['terrain_extent_error_m']} m | Export keeps metric scale |
| Footprint pairs overlapping by more than 2 m2 | {res['overlapping_footprint_pairs_over_2m2']} | Source topology, not corrected |

## Not independent, so not a validation
The church wall height (9.19 m), tower shaft (10.65 m) and door and window sizes are **inputs** taken from the 2015 total-station survey. Comparing the model with them would be circular. The paper does not state where each distance starts and ends; our reading (eaves, tower shaft) is an assumption.

## Terrain
Heights come from a 30 m surface model. Cells mostly covered by roofs were excluded and the rest interpolated on a 10 m grid. Kota Lama is nearly flat and floods; differences of a metre or more are within the noise of this data. No vertical exaggeration.

## Needed for a real accuracy figure
RTK/total-station control points with stated datum, or an authorised survey or LiDAR of the area.
""")
(R / "fidelity.md").write_text(f"""# Fidelity classification

| Class | Meaning | In this pilot |
|---|---|---|
| A | Survey-validated | none |
| B | Photogrammetric | none |
| C | Evidence-based architecture | Gereja Blenduk walls, dome, gables, towers, portico |
| D | Geospatial massing | {sum(b['fidelity'] == 'D' for b in B) - 1} buildings (footprint plus mapped height or floors), terrain, roads, water |
| E | Illustrative | {sum(b['fidelity'] == 'E' for b in B)} buildings with no height record; church lantern, tower tops, mouldings, openings, pre-1894 roof closure |

Building studies (Gedung Marba, Stasiun Tawang, Lawang Sewu): footprints from OpenStreetMap; walls and trim C or D, openings D or E, heights estimated except where a study publishes them. What is documented and what is estimated per building: `reality/landmarks.json` and the web page.

Height source for the {len(B)} footprints: {", ".join(f"{k}: {v}" for k, v in methods.items())}.
Window patterns, wall colours and textures on context buildings are illustrative. Hip roofs are drawn on near-rectangular plans (mapped shape where recorded, otherwise illustrative; pitch is the mapped angle or 20 to 30 degrees), flat roofs elsewhere. Trees appear only at mapped nodes; their size and shape are illustrative.
""")
per = "\n".join(f"| {p['year']} | {p['status']} | {p['reason']} |" for p in evidence["periods"])
(R / "historical_uncertainty.md").write_text(f"""# Historical uncertainty

| Year | Status | Basis |
|---|---|---|
{per}

- **Dome before 1894:** Aisya et al. describe the 1787 building as close to today's form without towers; Wikipedia says the dome was added in 1894. The model shows it in 1850 and flags it as disputed.
- **Plan before 1894:** assumed identical to today's central plan and four arms.
- **Gedung Marba:** "about 1894" according to several opinions; others say mid-19th century.
- **Jiwasraya / NILLMIJ 1916:** only a low-reliability source was found.
- **Undated buildings** (almost all) are present-day data. They are hidden in past years, or shown as translucent ghosts on request. Current roads and water are treated the same way.
- No licensed historical photograph or georeferenced historical map was obtained, so nothing is reconstructed from imagery.
""")
(R / "gereja_blenduk.md").write_text(f"""# Gereja Blenduk: what each part is based on

| Part | Evidence | Estimated |
|---|---|---|
| Plan | OSM way 1418750680 (32 vertices) | - |
| Walls | 9.19 m, total station (Bayuaji et al. 2015) | reading it as eaves height |
| Dome | octagonal, with lantern (Moedjiono 2011); {2 * facts['dome_radius']} m across from OSM way 1418750681 | drum 2.0 m, rise 8.2 m, curve |
| Towers | two, flanking the south hall; OSM plan; 10.65 m shaft (total station) | upper stage, small domes, finials |
| Portico | four Doric columns, south (Moedjiono; Aisya) | column height 8.0 m, radius |
| Arm roofs | gable (Moedjiono) | 28 degree pitch |
| Openings | window 1.28 x 2.01 m, sill 1.65 m, doors 1.94 x 2.32 m | every position and number of openings |
| Colours | white walls, brick-red dome (IDN Times) | exact tones |

Modelled top of lantern: about {facts['lantern_top_above_base']:.1f} m above ground. This figure comes from the estimates above and must not be quoted as the building's height.
Not modelled: interior, ornament, clock or inscriptions, organ, stained glass.
""")
lic = "\n".join(f"| [{s['title']}]({s['url']}) | {s['institution']} | {s['license']} | {s['accessed']} |" for s in evidence["sources"].values())
files = "\n".join(f"- `{p.name}`: {p.stat().st_size} bytes, sha256 `{hashlib.sha256(p.read_bytes()).hexdigest()[:16]}…`" for p in sorted(PUBLIC.iterdir()) if p.is_file())
(R / "sources_and_licenses.md").write_text(f"""# Source and licence manifest

| Source | Who | Licence / use | Accessed |
|---|---|---|---|
{lic}

SRTM (skadi tile S07E110, AWS Terrain Tiles; NASA/USGS public domain) was used only for the elevation comparison.

**Redistribution:** footprints and the models derived from them carry ODbL 1.0 obligations (attribution, share-alike for derived databases). Keep the Copernicus notice with the terrain.
**Google:** no Google Maps imagery, tiles, geometry or measurements enter the .blend, GLB or renders. "Google Open Buildings" footprints (via Overture) are a separate open dataset.

## Delivered files
{files}
""")
(PUBLIC / "sources.json").write_text(json.dumps(evidence["sources"], indent=1, ensure_ascii=False))
(PUBLIC / "reports").mkdir(exist_ok=True)
for md in R.glob("*.md"):
    (PUBLIC / "reports" / md.name).write_text(md.read_text())
print(json.dumps({k: res[k] for k in ("footprint_fidelity_to_source", "assets_missing_metadata", "glb", "elevation_agreement_glo30_vs_srtm", "overlapping_footprint_pairs_over_2m2")}, indent=1))
