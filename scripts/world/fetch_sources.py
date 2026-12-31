"""Step 1-3: fetch the open source data for a region (no credentials needed).

Overture Maps GeoParquet (ODbL/CDLA)   -> vectors/*.parquet
Google Open Buildings 2.5D Temporal    -> ob25d_<year>.tif      (CC BY 4.0)
Meta/WRI canopy height model (1 m)     -> canopy.tif            (CC BY 4.0)
Copernicus GLO-30 + SRTM (Terrarium)   -> dem_glo30.tif, dem_srtm.tif
"""
import json, math, os, re, sys, time, urllib.request
import numpy as np, rasterio, duckdb, mercantile, io
from rasterio.warp import reproject, Resampling, transform_bounds
from rasterio.transform import from_origin
from PIL import Image

os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
os.environ.setdefault("CPL_VSIL_CURL_CACHE_SIZE", "200000000")
os.environ.setdefault("GDAL_HTTP_MAX_RETRY", "4")
OB = "https://storage.googleapis.com/open-buildings-temporal-data/"
CHM = "https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/"
GLO = "https://copernicus-dem-30m.s3.amazonaws.com/"


def get(u, tries=4):
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "realworld3d-pipeline"}), timeout=60).read()
        except Exception:
            if i == tries - 1: raise
            time.sleep(2 ** i)


def grid(cfg, res):
    w, s, e, n = transform_bounds(4326, cfg["utm"], *cfg["bbox"])
    w, s, e, n = math.floor(w / 100) * 100 - 200, math.floor(s / 100) * 100 - 200, math.ceil(e / 100) * 100 + 200, math.ceil(n / 100) * 100 + 200
    return from_origin(w, n, res, res), int((n - s) / res), int((e - w) / res), (w, s, e, n)


def save(path, arr, tr, crs, nodata=None):
    arr = arr if arr.ndim == 3 else arr[None]
    with rasterio.open(path, "w", driver="GTiff", height=arr.shape[1], width=arr.shape[2], count=arr.shape[0], dtype=arr.dtype,
                       crs=crs, transform=tr, compress="deflate", tiled=True, nodata=nodata) as d:
        d.write(arr)


def overture(cfg, out):
    rel = json.loads(get("https://stac.overturemaps.org/catalog.json"))["latest"]
    os.makedirs(f"{out}/vectors", exist_ok=True)
    w, s, e, n = cfg["bbox"]; p = 0.004
    con = duckdb.connect(); con.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial; SET s3_region='us-west-2'; SET s3_access_key_id=''; SET s3_secret_access_key=''; SET s3_session_token=''; SET preserve_insertion_order=false;")
    for theme, typ in [("buildings", "building"), ("buildings", "building_part"), ("transportation", "segment"),
                       ("base", "land_use"), ("base", "land_cover"), ("base", "water"), ("base", "land"), ("base", "infrastructure"), ("places", "place")]:
        f = f"{out}/vectors/{typ}.parquet"
        if os.path.exists(f): continue
        t = time.time()
        con.execute(f"""COPY (SELECT * FROM read_parquet('s3://overturemaps-us-west-2/release/{rel}/theme={theme}/type={typ}/*', hive_partitioning=0)
            WHERE bbox.xmin < {e+p} AND bbox.xmax > {w-p} AND bbox.ymin < {n+p} AND bbox.ymax > {s-p}) TO '{f}' (FORMAT PARQUET)""")
        print(typ, con.execute(f"select count(*) from '{f}'").fetchone(), f"{time.time()-t:.0f}s", flush=True)
    json.dump({"overture_release": rel, "fetched": time.strftime("%Y-%m-%d")}, open(f"{out}/release.json", "w"))


def open_buildings(cfg, out):
    tr, h, w, b = grid(cfg, 2.0)
    for y in cfg["years"]:
        f = f"{out}/ob25d_{y}.tif"
        if os.path.exists(f): continue
        t = time.time(); acc = np.full((2, h, w), np.nan, "f4")
        keys = re.findall(r"<Key>(.*?)</Key>", get(OB + f"?prefix=v1/geotiffs/{cfg['open_buildings_cell']}_{y}_06_30/").decode())
        for k in keys:
            with rasterio.open("/vsicurl/" + OB + k) as d:
                x0, y0, x1, y1 = max(d.bounds.left, b[0]), max(d.bounds.bottom, b[1]), min(d.bounds.right, b[2]), min(d.bounds.top, b[3])
                if x1 - x0 < 4 or y1 - y0 < 4 or str(d.crs) != cfg["utm"]: continue
                c0, c1 = int(round((x0 - b[0]) / 2)), int(round((x1 - b[0]) / 2)); r0, r1 = int(round((b[3] - y1) / 2)), int(round((b[3] - y0) / 2))
                win = rasterio.windows.from_bounds(x0, y0, x1, y1, d.transform)
                a = d.read([2, 3], window=win, out_shape=(2, r1 - r0, c1 - c0), masked=True).filled(np.nan)
                dst = acc[:, r0:r1, c0:c1]; m = np.isfinite(a); dst[m] = a[m]
        save(f, acc.astype("f4"), tr, cfg["utm"], np.nan); print("ob25d", y, f"{time.time()-t:.0f}s cover {np.isfinite(acc[0]).mean():.2f}", flush=True)


def canopy(cfg, out):
    f = f"{out}/canopy.tif"
    if os.path.exists(f): return
    tr, h, w, b = grid(cfg, 1.0); acc = np.zeros((h, w), "u1")
    for t in mercantile.tiles(*cfg["bbox"], 9):
        u = "/vsicurl/" + CHM + mercantile.quadkey(t) + ".tif"
        with rasterio.open(u) as d:
            bb = transform_bounds(cfg["utm"], d.crs, *b)
            bb = max(bb[0], d.bounds.left), max(bb[1], d.bounds.bottom), min(bb[2], d.bounds.right), min(bb[3], d.bounds.top)
            if bb[0] >= bb[2] or bb[1] >= bb[3]: continue
            win = rasterio.windows.from_bounds(*bb, d.transform).round_offsets().round_lengths()
            a = d.read(1, window=win); tmp = np.zeros((h, w), "u1")
            reproject(a, tmp, src_transform=d.window_transform(win), src_crs=d.crs, dst_transform=tr, dst_crs=cfg["utm"], resampling=Resampling.nearest)
            acc = np.maximum(acc, np.where(tmp == 255, 0, tmp))
    save(f, acc, tr, cfg["utm"]); print("canopy >3 m share", (acc > 3).mean(), flush=True)


def dem(cfg, out):
    tr, h, w, b = grid(cfg, 10.0)
    if not os.path.exists(f"{out}/dem_glo30.tif"):
        acc = np.full((h, w), np.nan, "f4"); W, S, E, N = cfg["bbox"]
        for la in range(math.floor(S - .01), math.floor(N + .01) + 1):
            for lo in range(math.floor(W - .01), math.floor(E + .01) + 1):
                nm = f"Copernicus_DSM_COG_10_{'N' if la>=0 else 'S'}{abs(la):02d}_00_{'E' if lo>=0 else 'W'}{abs(lo):03d}_00_DEM"
                try: d = rasterio.open(f"/vsicurl/{GLO}{nm}/{nm}.tif")
                except Exception as ex: print("no DEM tile (sea?)", nm); continue
                tmp = np.full((h, w), np.nan, "f4")
                reproject(rasterio.band(d, 1), tmp, dst_transform=tr, dst_crs=cfg["utm"], resampling=Resampling.bilinear, dst_nodata=np.nan)
                acc = np.where(np.isfinite(tmp), tmp, acc)
        save(f"{out}/dem_glo30.tif", acc, tr, cfg["utm"], np.nan); print("glo30", np.nanmin(acc), np.nanmax(acc), flush=True)
    if not os.path.exists(f"{out}/dem_srtm.tif"):
        ts = list(mercantile.tiles(*cfg["bbox"], 13)); xs = [t.x for t in ts]; ys = [t.y for t in ts]
        A = np.zeros(((max(ys) - min(ys) + 1) * 256, (max(xs) - min(xs) + 1) * 256), "f4")
        for t in ts:
            i = np.asarray(Image.open(io.BytesIO(get(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/{t.x}/{t.y}.png"))).convert("RGB")).astype("f4")
            A[(t.y - min(ys)) * 256:(t.y - min(ys) + 1) * 256, (t.x - min(xs)) * 256:(t.x - min(xs) + 1) * 256] = i[..., 0] * 256 + i[..., 1] + i[..., 2] / 256 - 32768
        ul = mercantile.xy_bounds(min(xs), min(ys), 13); r = (ul.right - ul.left) / 256; tmp = np.full((h, w), np.nan, "f4")
        reproject(A, tmp, src_transform=from_origin(ul.left, ul.top, r, r), src_crs=3857, dst_transform=tr, dst_crs=cfg["utm"], resampling=Resampling.bilinear, dst_nodata=np.nan)
        save(f"{out}/dem_srtm.tif", tmp, tr, cfg["utm"], np.nan); print("srtm", np.nanmin(tmp), np.nanmax(tmp), flush=True)


if __name__ == "__main__":
    cfg = json.load(open(f"{os.path.dirname(os.path.abspath(__file__))}/regions/{sys.argv[1]}.json")); out = sys.argv[2]; os.makedirs(out, exist_ok=True)
    for fn in (dem, canopy, overture, open_buildings):
        fn(cfg, out)
    print("DONE")
