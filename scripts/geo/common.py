"""Shared configuration for the TIME LAYERS geospatial preprocessing scripts."""
import json, os, pathlib
from pyproj import Transformer

ROOT = pathlib.Path(__file__).resolve().parents[2]
CITIES = {
    "semarang":   {"bbox": (110.35, -7.07, 110.50, -6.93), "epsg": 32749},
    "yogyakarta": {"bbox": (110.31, -7.86, 110.44, -7.74), "epsg": 32749},
    "jakarta":    {"bbox": (106.76, -6.23, 106.88, -6.09), "epsg": 32748},
}
RES = 30  # metres, Landsat native resolution

def grid(city):
    """Return (left, bottom, right, top, width, height) of the city's UTM analysis grid."""
    w, s, e, n = CITIES[city]["bbox"]
    t = Transformer.from_crs(4326, CITIES[city]["epsg"], always_xy=True)
    xs, ys = t.transform([w, e, w, e], [s, s, n, n])
    left, right = min(xs)//RES*RES, max(xs)//RES*RES
    bottom, top = min(ys)//RES*RES, max(ys)//RES*RES
    return left, bottom, right, top, int((right-left)/RES), int((top-bottom)/RES)

def corners(city):
    """Lon/lat corners in MapLibre image-source order: TL, TR, BR, BL."""
    l, b, r, t_, *_ = grid(city)
    tr = Transformer.from_crs(CITIES[city]["epsg"], 4326, always_xy=True)
    return [[round(v, 6) for v in tr.transform(x, y)] for x, y in [(l, t_), (r, t_), (r, b), (l, b)]]
