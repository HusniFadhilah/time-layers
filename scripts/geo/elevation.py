"""Adds SRTM-derived elevation (AWS Terrain Tiles, Terrarium encoding) to each city's 60 m grid."""
import base64, io, json, math, sys, urllib.request
import numpy as np
from PIL import Image
from pyproj import Transformer
from common import CITIES, ROOT, grid

Z = 12
URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"

def main(city):
    l, b, r, t, w, h = grid(city)
    gw, gh = (w + 1) // 2, (h + 1) // 2
    xs = l + (np.arange(gw) * 2 + 0.5) * 30; ys = t - (np.arange(gh) * 2 + 0.5) * 30
    X, Y = np.meshgrid(xs, ys)
    lon, lat = Transformer.from_crs(CITIES[city]["epsg"], 4326, always_xy=True).transform(X, Y)
    n = 2 ** Z
    px = (lon + 180) / 360 * n * 256
    py = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n * 256
    out = np.zeros(X.shape); tiles = {}
    tx, ty = (px // 256).astype(int), (py // 256).astype(int)
    for x in np.unique(tx):
        for y in np.unique(ty):
            raw = urllib.request.urlopen(URL.format(z=Z, x=x, y=y), timeout=40).read()
            a = np.asarray(Image.open(io.BytesIO(raw)).convert("RGB"), dtype="float64")
            tiles[(x, y)] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
            m = (tx == x) & (ty == y)
            out[m] = tiles[(x, y)][(py[m] % 256).astype(int), (px[m] % 256).astype(int)]
    p = ROOT / "public" / "data" / city / "grid.json"
    g = json.load(open(p))
    assert (g["width"], g["height"]) == (gw, gh)
    g["elevation"] = base64.b64encode(np.clip(np.round(out * 10), -32000, 32000).astype("<i2").tobytes()).decode()
    g["elevationSource"] = "AWS Terrain Tiles (SRTM and other open DEMs), accessed 2026-12-31; decimetres, int16"
    json.dump(g, open(p, "w"))
    print(city, round(float(out.min()), 1), round(float(out.max()), 1), "share below 2 m:", round(float((out < 2).mean()), 3))

if __name__ == "__main__":
    for c in sys.argv[1:] or CITIES: main(c)
