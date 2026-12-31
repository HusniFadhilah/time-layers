"""Multi-temporal Landsat Collection 2 Level-2 land-cover composites.

Source: USGS Landsat C2 L2 (public domain), read through the Microsoft Planetary
Computer STAC API with its anonymous SAS token.
Output: public/data/<city>/{rgb,class}_<epoch>.png, landcover.json, grid.json
"""
import base64, json, sys, time, urllib.request
import numpy as np, rasterio
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from rasterio.enums import Resampling
from PIL import Image
from common import CITIES, RES, ROOT, grid, corners

STAC = "https://planetarycomputer.microsoft.com/api/stac/v1/search"
EPOCHS = [("1990-1996", "1990-01-01", "1996-12-31"), ("2004-2009", "2004-01-01", "2009-12-31"),
          ("2014-2016", "2014-01-01", "2016-12-31"), ("2024-2026", "2024-01-01", "2026-10-31")]
CLASSES = {1: "water", 2: "tree_cover", 3: "crops_grass_shrub", 4: "built_or_bare"}
COLORS = {1: (37, 99, 235), 2: (22, 130, 60), 3: (190, 200, 100), 4: (214, 106, 78)}
BANDS = ["blue", "green", "red", "nir08", "swir16"]
# ESA WorldCover code -> our class
WC_MAP = {80: 1, 10: 2, 95: 2, 20: 3, 30: 3, 40: 3, 90: 3, 50: 4, 60: 4}
TRAIN = ("train-2020-2022", "2020-01-01", "2022-12-31")
CACHE = ROOT / ".cache" / "composites"
MAX_SCENES = 8

def req(url, body=None):
    for i in range(5):
        try:
            r = urllib.request.Request(url, data=json.dumps(body).encode() if body else None,
                                       headers={"content-type": "application/json"})
            return json.load(urllib.request.urlopen(r, timeout=60))
        except Exception as e:
            err = e; time.sleep(5 * (i + 1))
    raise err

def search(city, start, end):
    feats = req(STAC, {"collections": ["landsat-c2-l2"], "bbox": CITIES[city]["bbox"], "limit": 250,
        "datetime": f"{start}T00:00:00Z/{end}T23:59:59Z", "query": {"eo:cloud_cover": {"lt": 40}}})["features"]
    ok = []
    for f in feats:
        p = f["properties"]; month = int(p["datetime"][5:7])
        # dry season only; skip Landsat 7 (scan-line gaps after 2003)
        year = int(p["datetime"][:4])
        # skip Landsat 7 (scan-line gaps), Tier 2 scenes and 1991-92 (Pinatubo aerosol years)
        if 5 <= month <= 10 and p["platform"] != "landsat-7" and f["id"].endswith("T1") and year not in (1991, 1992):
            ok.append(f)
    return sorted(ok, key=lambda f: f["properties"]["eo:cloud_cover"])[:MAX_SCENES]

def read(href, token, city, resampling=Resampling.bilinear):
    l, b, r, t, w, h = grid(city)
    for i in range(4):
        try:
            with rasterio.open(href + "?" + token) as src, WarpedVRT(src, crs=f"EPSG:{CITIES[city]['epsg']}",
                    transform=from_origin(l, t, RES, RES), width=w, height=h, resampling=resampling) as vrt:
                return vrt.read(1)
        except Exception as e:
            err = e; time.sleep(4 * (i + 1))
    raise err

def composite(city, items, token):
    bands = ["blue", "green", "red", "nir08", "swir16"]
    stacks = {k: [] for k in bands}
    used = []
    for f in items:
        a = f["assets"]
        try:
            qa = read(a["qa_pixel"]["href"], token, city, Resampling.nearest)
            clear = (qa & 0b11111) == 0  # fill, dilated cloud, cirrus, cloud, shadow
            if clear.mean() < 0.8: continue
            data = {}
            for k in bands:
                dn = read(a[k]["href"], token, city).astype("float32")
                sr = dn * 0.0000275 - 0.2
                sr[(~clear) | (dn == 0)] = np.nan
                data[k] = sr
        except Exception as e:
            print("  skip", f["id"], e); continue
        for k in bands: stacks[k].append(data[k])
        used.append({"id": f["id"], "date": f["properties"]["datetime"][:10], "platform": f["properties"]["platform"],
                     "sceneCloudCover": f["properties"]["eo:cloud_cover"]})
        print("  used", f["id"], round(float(clear.mean()), 2), flush=True)
    with np.errstate(all="ignore"):
        import warnings; warnings.simplefilter("ignore")
        return {k: np.nanmedian(np.stack(v), axis=0) for k, v in stacks.items()}, used

def cached_composite(city, label, start, end, token):
    p = CACHE / f"{city}_{label}.npz"
    if p.exists():
        z = np.load(p, allow_pickle=True)
        return {k: z[k] for k in BANDS}, json.loads(str(z["used"]))
    comp, used = composite(city, search(city, start, end), token)
    CACHE.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(p, used=json.dumps(used), **comp)
    return comp, used

def normalise(comp, ref):
    """Relative radiometric normalisation: per band, fit comp->ref on the most stable 40% of pixels
    (iteratively trimmed least squares), to reduce sensor (TM vs OLI) and atmosphere differences."""
    out, coefs = {}, {}
    for k in BANDS:
        m = np.isfinite(comp[k]) & np.isfinite(ref[k])
        x, y = comp[k][m], ref[k][m]
        keep = np.ones(x.size, bool); a, b = 1.0, 0.0
        for _ in range(6):
            a, b = np.polyfit(x[keep], y[keep], 1)
            res = np.abs(a * x + b - y); keep = res <= np.quantile(res, 0.4)
        out[k] = a * comp[k] + b; coefs[k] = [round(float(a), 4), round(float(b), 5)]
    return out, coefs

def features(c):
    eps = 1e-6
    nd = lambda a, b: (c[a] - c[b]) / (c[a] + c[b] + eps)
    return np.stack([c[k] for k in BANDS] + [nd("nir08", "red"), nd("swir16", "nir08"), nd("green", "swir16")], axis=-1)

def train(comp, wc):
    """Random forest trained on WorldCover labels, validated on held-out 2 km spatial blocks."""
    from sklearn.ensemble import RandomForestClassifier
    X = features(comp); y = np.zeros(wc.shape, "uint8")
    for code, k in WC_MAP.items(): y[wc == code] = k
    valid = (y > 0) & np.isfinite(X).all(axis=-1)
    rows, cols = np.indices(y.shape); block = 2000 // RES
    holdout = ((rows // block) * 7 + (cols // block) * 3) % 10 < 3
    rng = np.random.default_rng(42)
    def sample(mask, n):
        idx = np.flatnonzero(mask); return rng.choice(idx, min(n, idx.size), replace=False)
    Xf, yf = X.reshape(-1, X.shape[-1]), y.ravel()
    tr = sample((valid & ~holdout).ravel(), 40000)
    model = RandomForestClassifier(n_estimators=80, min_samples_leaf=5, random_state=42, n_jobs=-1).fit(Xf[tr], yf[tr])
    te = np.flatnonzero((valid & holdout).ravel())
    pred = model.predict(Xf[te]); truth = yf[te]
    acc = {"overallAgreement": round(float((pred == truth).mean()), 3), "holdoutPixels": int(te.size), "perClass": {}}
    for k, n in CLASSES.items():
        p, t = pred == k, truth == k
        acc["perClass"][n] = {"usersAccuracy": round(float((p & t).sum() / p.sum()), 3) if p.sum() else None,
                              "producersAccuracy": round(float((p & t).sum() / t.sum()), 3) if t.sum() else None,
                              "referencePixels": int(t.sum())}
    return model, acc

def classify(model, c):
    X = features(c); valid = np.isfinite(X).all(axis=-1)
    out = np.zeros(valid.shape, "uint8"); out[valid] = model.predict(X[valid])
    return out

def save_png(path, rgb, alpha):
    Image.fromarray(np.dstack([rgb, alpha]).astype("uint8"), "RGBA").save(path, optimize=True)

def main(city):
    out = ROOT / "public" / "data" / city
    out.mkdir(parents=True, exist_ok=True)
    token = req("https://planetarycomputer.microsoft.com/api/sas/v1/token/landsat-c2-l2")["token"]
    w, s_, e, n = CITIES[city]["bbox"]
    url = f"https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_S{int(-(s_//3)*3):02d}E{int((w//3)*3):03d}_Map.tif"
    wc = read(url, "", city, Resampling.mode)
    ref, ref_used = cached_composite(city, *TRAIN, token)
    model, accuracy = train(ref, wc)
    print("accuracy", accuracy, flush=True)
    classes, meta = {}, []
    for label, start, end in EPOCHS:
        print(city, label, flush=True)
        comp, used = cached_composite(city, label, start, end, token)
        norm, coefs = normalise(comp, ref)
        cls = classify(model, norm); classes[label] = cls
        rgb = np.dstack([norm["red"], norm["green"], norm["blue"]])
        rgb = np.clip(np.nan_to_num(rgb) / 0.22, 0, 1) ** 0.85 * 255
        save_png(out / f"rgb_{label}.png", rgb, np.where(cls > 0, 255, 0))
        col = np.zeros((*cls.shape, 3))
        for k, v in COLORS.items(): col[cls == k] = v
        save_png(out / f"class_{label}.png", col, np.where(cls > 0, 255, 0))
        # a gain far from 1 means the composite is hazy or poorly matched: flag it as unreliable
        reliable = all(0.7 <= coefs[k][0] <= 1.35 for k in ("green", "red", "nir08", "swir16"))
        meta.append({"epoch": label, "reliable": reliable, "start": min(u["date"] for u in used), "end": max(u["date"] for u in used),
                     "scenes": used, "normalisation": coefs})

    common = np.ones_like(classes[EPOCHS[0][0]], dtype=bool)
    for c in classes.values(): common &= c > 0
    cell_km2 = RES * RES / 1e6
    for m in meta:
        c = classes[m["epoch"]]
        m["areaKm2"] = {nm: round(float(((c == k) & common).sum()) * cell_km2, 3) for k, nm in CLASSES.items()}
    labels = [e[0] for e in EPOCHS]
    transitions = {}
    for i, a in enumerate(labels):
        for b in labels[i+1:]:
            transitions[f"{a}>{b}"] = [[round(float(((classes[a] == x) & (classes[b] == y) & common).sum()) * cell_km2, 3)
                                        for y in CLASSES] for x in CLASSES]
    check = {"reference": "ESA WorldCover 10 m 2021 v200", "url": url, **accuracy,
             "trainingComposite": {"period": "2020-2022", "scenes": [u["id"] for u in ref_used]},
             "note": "Agreement with another satellite product on spatially held-out blocks; not a field-validated accuracy. Accuracy for pre-2020 epochs is unknown and likely lower."}
    l, b, r, t, W, H = grid(city)
    json.dump({"city": city, "crs": f"EPSG:{CITIES[city]['epsg']}", "resolutionM": RES, "width": W, "height": H,
               "corners": corners(city), "bbox": CITIES[city]["bbox"],
               "commonValidKm2": round(float(common.sum()) * cell_km2, 3), "totalKm2": round(W * H * cell_km2, 3),
               "classes": list(CLASSES.values()), "epochs": meta, "transitions": transitions, "crossCheck": check,
               "method": "Median composite of up to 8 clear May-October Landsat 5/8/9 pixels per period (QA_PIXEL mask). Each composite is radiometrically normalised to a 2020-2022 composite on stable pixels, then classified by a random forest (80 trees, seed 42) trained on ESA WorldCover 2021. Areas are counted only on pixels valid in every period, on a UTM grid.",
               "license": "Landsat data courtesy of the U.S. Geological Survey (public domain)."},
              open(out / "landcover.json", "w"), indent=1)
    # compact grid (2x decimated = 60 m) for the in-browser analysis and scenario engine
    pack = lambda a: base64.b64encode(a[::2, ::2].astype("uint8").tobytes()).decode()
    small = classes[labels[0]][::2, ::2]
    json.dump({"width": small.shape[1], "height": small.shape[0], "cellM": RES * 2, "corners": corners(city),
               "epochs": {k: pack(v) for k, v in classes.items()}}, open(out / "grid.json", "w"))

if __name__ == "__main__":
    for c in sys.argv[1:] or CITIES: main(c)
