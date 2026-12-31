"""Modern footprints for the 3D scene, decoded from OpenFreeMap vector tiles (OpenStreetMap, ODbL 1.0)."""
import json, math, urllib.request
import mapbox_vector_tile
from shapely.geometry import shape, mapping, box
from common import ROOT

UA = {"User-Agent": "TimeLayersResearch/0.1"}
# historic-core windows (west, south, east, north)
CORES = {"semarang": (110.4185, -6.9735, 110.4335, -6.9615),
         "yogyakarta": (110.3585, -7.8105, 110.3715, -7.7955),
         "jakarta": (106.8070, -6.1400, 106.8200, -6.1240)}
Z = 14

def tile_of(lon, lat):
    n = 2 ** Z
    return int((lon + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)

def fetch(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40).read()

def main():
    tilejson = json.loads(fetch("https://tiles.openfreemap.org/planet"))
    template = tilejson["tiles"][0]
    for city, (w, s, e, n) in CORES.items():
        clip = box(w, s, e, n)
        x0, y0 = tile_of(w, n); x1, y1 = tile_of(e, s)
        feats = []
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                tile = mapbox_vector_tile.decode(fetch(template.format(z=Z, x=x, y=y)), default_options={"y_coord_down": True})
                for layer, kind in (("building", "building"), ("water", "water"), ("waterway", "waterway"), ("transportation", "road")):
                    L = tile.get(layer)
                    if not L: continue
                    ext = L["extent"]
                    def ll(px, py):
                        X = (x + px / ext) / 2 ** Z; Y = (y + py / ext) / 2 ** Z
                        return (round(X * 360 - 180, 6), round(math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * Y)))), 6))
                    def walk(c):
                        return ll(*c) if isinstance(c[0], (int, float)) else [walk(i) for i in c]
                    for f in L["features"]:
                        g = shape({"type": f["geometry"]["type"], "coordinates": walk(f["geometry"]["coordinates"])})
                        if not g.is_valid: g = g.buffer(0)
                        g = g.intersection(clip)
                        if g.is_empty or g.geom_type == "GeometryCollection": continue
                        p = f["properties"]
                        cls = p.get("class")
                        if kind == "road" and cls in ("ferry", "path", "aerialway"): continue
                        props = {"kind": "rail" if cls == "rail" else kind}
                        if kind == "road": props["class"] = cls
                        if kind == "building" and p.get("render_height"): props["h"] = p["render_height"]
                        feats.append({"type": "Feature", "properties": props, "geometry": mapping(g)})
        out = ROOT / "public" / "data" / city
        out.mkdir(parents=True, exist_ok=True)
        json.dump({"type": "FeatureCollection", "bbox": [w, s, e, n], "source": "OpenFreeMap / OpenStreetMap contributors (ODbL 1.0)",
                   "tiles": template, "accessed": "2026-12-31", "features": feats},
                  open(out / "modern.geojson", "w"), separators=(",", ":"))
        kinds = {}
        for f in feats: kinds[f["properties"]["kind"]] = kinds.get(f["properties"]["kind"], 0) + 1
        print(city, kinds)

if __name__ == "__main__": main()
