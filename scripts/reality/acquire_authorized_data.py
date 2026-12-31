"""Download open data for the study area. One small request per source; nothing from Google."""
import json, os, urllib.request
from urllib.parse import urlparse
import pyarrow.compute as pc
import pyarrow.dataset as ds
from pyarrow import fs
import rasterio
from rasterio.windows import from_bounds
from shapely import wkb
from shapely.geometry import mapping
from config import BBOX, RAW, OVERTURE_RELEASE, USER_AGENT

W, S, E, N = BBOX
DEM_URL = ("https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_S07_00_E110_00_DEM/"
           "Copernicus_DSM_COG_10_S07_00_E110_00_DEM.tif")

def get(url, path):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    path.write_bytes(urllib.request.urlopen(req, timeout=90).read())
    print("saved", path.name, path.stat().st_size)

SRTM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/skadi/S07/S07E110.hgt.gz"  # inter-DEM comparison only

def overture_buildings():
    proxy = os.environ.get("HTTPS_PROXY")
    opts = {}
    if proxy:
        u = urlparse(proxy)
        opts["proxy_options"] = f"{u.scheme}://{u.netloc}"
        ca = os.environ.get("SSL_CERT_FILE") or os.environ.get("REQUESTS_CA_BUNDLE")
        if ca: opts["tls_ca_file_path"] = ca
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", **opts)
    data = ds.dataset(f"overturemaps-us-west-2/release/{OVERTURE_RELEASE}/theme=buildings/type=building/",
                      filesystem=s3, format="parquet")
    flt = ((pc.field("bbox", "xmin") < E) & (pc.field("bbox", "xmax") > W) &
           (pc.field("bbox", "ymin") < N) & (pc.field("bbox", "ymax") > S))
    cols = ["id", "geometry", "sources", "names", "height", "num_floors", "roof_shape", "class"]
    rows = data.to_table(filter=flt, columns=cols).to_pylist()
    feats = []
    for r in rows:
        geom = mapping(wkb.loads(r.pop("geometry")))
        src = r.pop("sources") or []
        first = src[0] if src else {}
        props = {"id": r["id"], "name": (r["names"] or {}).get("primary"), "height": r["height"],
                 "num_floors": r["num_floors"], "roof_shape": r["roof_shape"], "class": r["class"],
                 "dataset": first.get("dataset"), "record_id": first.get("record_id"),
                 "update_time": first.get("update_time"), "license": first.get("license")}
        feats.append({"type": "Feature", "properties": props, "geometry": geom})
    (RAW / "overture_buildings.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": feats}, default=str))
    print("overture buildings", len(feats))

def dem():
    with rasterio.open(f"/vsicurl/{DEM_URL}") as src:
        pad = 0.003
        win = from_bounds(W - pad, S - pad, E + pad, N + pad, src.transform).round_offsets().round_lengths()
        data = src.read(1, window=win)
        prof = src.profile
        prof.update(driver="GTiff", width=data.shape[1], height=data.shape[0],
                    transform=src.window_transform(win), compress="deflate", tiled=False)
        prof.pop("blockxsize", None); prof.pop("blockysize", None)
        with rasterio.open(RAW / "copernicus_glo30_crop.tif", "w", **prof) as dst:
            dst.write(data, 1)
    print("dem", data.shape, float(data.min()), float(data.max()))

if __name__ == "__main__":
    RAW.mkdir(parents=True, exist_ok=True)
    get(f"https://api.openstreetmap.org/api/0.6/map.json?bbox={W},{S},{E},{N}", RAW / "osm_extract.json")
    # building studies outside the main box (Tawang station, Lawang Sewu)
    get("https://api.openstreetmap.org/api/0.6/map.json?bbox=110.4255,-6.9668,110.4305,-6.9630", RAW / "osm_tawang.json")
    get("https://api.openstreetmap.org/api/0.6/map.json?bbox=110.4090,-6.9855,110.4128,-6.9822", RAW / "osm_lawang.json")
    dem()
    (RAW / "srtm").mkdir(exist_ok=True)
    get(SRTM_URL, RAW / "srtm" / "S07E110.hgt.gz")
    overture_buildings()
