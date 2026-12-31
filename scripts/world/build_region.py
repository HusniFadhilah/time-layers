"""Step 4-9: turn fetched sources into streamable region tiles for the web app.

usage: python build_region.py <region> <work_dir> <public/world/data dir>

Outputs   vector/{z}/{x}/{y}.mvtz   gzipped MVT (building, segment, land_use, water, place ...)
          trees/{z}/{x}/{y}.bin.gz  uint16 x, y, height(dm), crown radius(cm/2) per detected tree
          terrain/{z}/{x}/{y}.png   Terrarium-encoded bare-earth estimate (z12-14)
          region.json, quality.json
Every building keeps a height-source code `hs`:
  1 height tag   2 floor count x storey height   3 Open Buildings 2.5D estimate   4 assumed default
"""
import gzip, json, math, os, sys
import numpy as np, rasterio, geopandas as gpd, mercantile, shapely
from rasterio.features import rasterize
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_bounds
from scipy import ndimage as ndi
from shapely.ops import transform as shp_transform
from PIL import Image
import mapbox_vector_tile as mvt
from pyproj import Transformer

HERE = os.path.dirname(os.path.abspath(__file__))
STOREY = 3.2; ROOF = 1.0; DEFAULT_H = 4.0; PRESENT = 0.35; Z = 14; EXT = 16384


def ncv(v):
    return None if v is None or (isinstance(v, float) and math.isnan(v)) or v is np.nan or v == "" else v


def name(n):
    return ncv(n["primary"]) if isinstance(n, dict) else None


def bare_earth(dsm, cell, built, canopy):
    """Asymmetric normalised convolution: a smooth ground surface pulled to the lower, unobstructed cells.
    This is a *data-derived estimate* of ground level, not a surveyed DTM."""
    g = lambda a, m: ndi.gaussian_filter(a, m / cell, mode="nearest")
    ok = np.isfinite(dsm); z = np.where(ok, dsm, 0)
    base = g(z * ok, 260) / np.maximum(g(ok.astype("f4"), 260), 1e-3); r = np.where(ok, z - base, 0)
    obs = np.clip(1.2 * built + 0.8 * canopy, 0, 1); w0 = ok * (0.03 + (1 - obs) ** 2); s = r.copy()
    gy, gx = np.gradient(g(z, 60), cell); tau = 1.0 + 60 * np.hypot(gx, gy)  # steep land: be less suspicious of high cells
    for _ in range(12):
        d = r - s; w = w0 * np.where(d > 0, np.exp(-d / tau), 1.0)
        s = g(w * r, 42) / np.maximum(g(w, 42), 1e-6)
    est = base + s
    # Outside obstructed areas keep the original relief (ridges, embankments).
    keep = np.clip(g((1 - obs) ** 2, 14), 0, 1)
    out = keep * z + (1 - keep) * np.minimum(est, z + 1.0)
    # Fade to the untouched GLO-30 surface at the region edge so that neighbouring global tiles join without a step.
    n, m = z.shape; yy, xx = np.ogrid[:n, :m]; edge = np.minimum(np.minimum(yy, n - 1 - yy), np.minimum(xx, m - 1 - xx)) * cell
    k = np.clip((edge - 230) / 300, 0, 1); return np.where(ok, k * out + (1 - k) * z, 0)


def zonal(labels, arr, n, pct=None):
    f = labels > 0; f &= np.isfinite(arr); l = labels[f]; v = arr[f]
    if pct is None:
        c = np.bincount(l, minlength=n + 1); s = np.bincount(l, weights=v, minlength=n + 1)
        with np.errstate(all="ignore"): return s / c, c
    o = np.lexsort((v, l)); l, v = l[o], v[o]; out = np.full(n + 1, np.nan)
    st = np.searchsorted(l, np.arange(n + 2)); c = np.diff(st); i = np.nonzero(c)[0]
    out[i] = v[st[i] + np.minimum((c[i] * pct).astype(int), c[i] - 1)]
    return out, c


def main(rid, work, pub):
    cfg = json.load(open(f"{HERE}/regions/{rid}.json")); out = f"{pub}/{rid}"; V = f"{work}/vectors"; os.makedirs(out, exist_ok=True)
    rel = json.load(open(f"{work}/release.json")); q = {"region": cfg["name"], **rel}
    read = lambda t: gpd.read_parquet(f"{V}/{t}.parquet")
    yrs = cfg["years"]; ob = [rasterio.open(f"{work}/ob25d_{y}.tif") for y in yrs]; tr = ob[0].transform; H, W = ob[0].shape

    # ---- buildings -------------------------------------------------------------------------------------------
    b = read("building"); b = b[~b.is_underground.fillna(False)].reset_index(drop=True); u = b.to_crs(cfg["utm"]); n = len(b)
    area = u.area.values; order = np.argsort(-area)
    lab = rasterize(((g, int(i) + 1) for g, i in zip(u.geometry.values[order], order)), (H, W), transform=tr, dtype="int32")
    hgt = ob[-1].read(1); lp = lab > 0; ll = lab[lp]
    pres = np.empty((len(yrs), H, W), "u1")  # presence quantised to 1/200; 255 = no data
    for i, d in enumerate(ob): a = d.read(2); pres[i] = np.where(np.isfinite(a), np.clip(a, 0, 1) * 200, 255).astype("u1"); del a
    h80, cnt = zonal(lab, hgt, n, .8); h80, cnt = h80[1:], cnt[1:]
    def pmean(p):
        v = p[lp]; g = v != 255; c = np.bincount(ll[g], minlength=n + 1); s = np.bincount(ll[g], weights=v[g].astype("f4"), minlength=n + 1)
        with np.errstate(all="ignore"): return (s / c / 200)[1:]
    P = np.stack([pmean(p) for p in pres]); del ll, lp
    c = u.centroid; col = ((c.x - tr.c) / tr.a).astype(int).clip(0, W - 1).values; row = ((c.y - tr.f) / tr.e).astype(int).clip(0, H - 1).values
    miss = cnt == 0; h80[miss] = hgt[row[miss], col[miss]]; P[:, miss] = np.where(pres[:, row[miss], col[miss]] == 255, np.nan, pres[:, row[miss], col[miss]] / 200)
    tag, fl = b.height.values.astype(float), b.num_floors.values.astype(float)
    hf = fl * STOREY + ROOF; est_ok = np.isfinite(h80) & (h80 >= 2)
    h = np.where(est_ok, h80, DEFAULT_H); hs = np.where(est_ok, 3, 4)
    h = np.where(np.isfinite(fl) & (fl > 0), hf, h); hs = np.where(np.isfinite(fl) & (fl > 0), 2, hs)
    t = np.isfinite(tag) & (tag > 1.5); h = np.where(t, tag, h); hs = np.where(t, 1, hs)
    # height agreement between independent sources
    def err(a, bb):
        d = a - bb; return {"n": int(len(d)), "bias_m": round(float(d.mean()), 2), "mae_m": round(float(np.abs(d).mean()), 2), "rmse_m": round(float(np.sqrt((d ** 2).mean())), 2), "median_abs_m": round(float(np.median(np.abs(d))), 2)}
    m1 = t & est_ok; m2 = np.isfinite(fl) & (fl > 0) & est_ok; m3 = m2 & (fl >= 4)
    q["building_height"] = {"open_buildings_vs_height_tag": err(h80[m1], tag[m1]), "open_buildings_vs_floor_count": err(h80[m2], hf[m2]), "open_buildings_vs_floor_count_4plus": err(h80[m3], hf[m3]),
        "note": "Neither source is a survey. OSM height tags and floor counts are volunteer-collected (HOT InAWARE 2018); Open Buildings 2.5D is a model estimate. The table measures agreement, not absolute accuracy."}
    q["height_source_share"] = {k: round(float((hs == i).mean()), 4) for i, k in [(1, "height_tag"), (2, "floor_count"), (3, "open_buildings_2_5d"), (4, "assumed_default")]}
    # yearly presence
    PP = np.nan_to_num(P); seen = PP >= PRESENT; valid = np.isfinite(P).all(0)
    first = np.where(seen.any(0), seen.argmax(0), -1)
    # require persistence (two consecutive detections, or last year)
    for i in range(len(yrs) - 1): bad = (first == i) & ~seen[i + 1]; first = np.where(bad, np.where(seen[i + 1:].any(0), i + 1 + seen[i + 1:].argmax(0), first), first)
    fy = np.where(valid & (first >= 0), np.array(yrs)[first], 0)
    gone = valid & (PP[:2].max(0) > .55) & (PP[-2:].max(0) < .2)
    q["temporal"] = {"years": yrs, "threshold": PRESENT, "source": "Google Open Buildings 2.5D Temporal v1 (CC BY 4.0)",
        "footprints_detected_by_year": [int(((fy > 0) & (fy <= y)).sum()) for y in yrs], "footprints_never_detected": int((fy == 0).sum()), "possibly_removed": int(gone.sum()),
        "raster_built_km2": [round(float(((p >= PRESENT * 200) & (p < 255)).sum() * tr.a ** 2 / 1e6), 2) for p in pres]}
    # horizontal alignment: OSM footprints vs Open Buildings presence, 1.6 km blocks
    osm = np.isin(lab, np.nonzero(b.sources.apply(lambda s: s[0]["dataset"] == "OpenStreetMap").values)[0] + 1).astype("f4"); pr = np.where(pres[-1] == 255, 0, pres[-1] / 200).astype('f4'); off, iou = [], []
    B = 800
    for r0 in range(0, H - B + 1, B):
        for c0 in range(0, W - B + 1, B):
            a, p = osm[r0:r0 + B, c0:c0 + B], pr[r0:r0 + B, c0:c0 + B]
            if a.mean() < .08 or p.mean() < .05: continue
            cc = np.fft.ifft2(np.fft.fft2(a - a.mean()) * np.conj(np.fft.fft2(p - p.mean()))).real; cc = np.fft.fftshift(cc)[B // 2 - 12:B // 2 + 13, B // 2 - 12:B // 2 + 13]
            k = np.unravel_index(cc.argmax(), cc.shape); off.append(((k[1] - 12) * 2, -(k[0] - 12) * 2)); x, y2 = a > .5, p > PRESENT; iou.append((x & y2).sum() / max((x | y2).sum(), 1))
    off = np.array(off); d = np.hypot(*off.T)
    q["horizontal_alignment"] = {"method": "FFT cross-correlation of OSM footprints against Open Buildings presence in 1.6 km blocks, 2 m grid", "blocks": len(d), "mean_offset_east_m": round(float(off[:, 0].mean()), 2), "mean_offset_north_m": round(float(off[:, 1].mean()), 2), "median_offset_m": round(float(np.median(d)), 2), "rmse_m": round(float(np.sqrt((d ** 2).mean())), 2), "mean_iou": round(float(np.mean(iou)), 3)}
    al = pr >= PRESENT; fp = ndi.binary_dilation(lab > 0, iterations=2)
    q["footprint_completeness"] = {"built_pixels_within_4m_of_a_footprint": round(float((al & fp).sum() / al.sum()), 3), "note": "Share of 2023 detected built-up pixels lying within 4 m of a mapped footprint."}

    # ---- terrain ---------------------------------------------------------------------------------------------
    D = rasterio.open(f"{work}/dem_glo30.tif"); dsm = D.read(1); srtm = rasterio.open(f"{work}/dem_srtm.tif").read(1)
    cp = rasterio.open(f"{work}/canopy.tif"); can = cp.read(1)
    to10 = lambda a, t0: reproject(a.astype("f4"), np.zeros(dsm.shape, "f4"), src_transform=t0, src_crs=cfg["utm"], dst_transform=D.transform, dst_crs=cfg["utm"], resampling=Resampling.average)[0]
    built10 = to10(((pres[0] >= PRESENT * 200) & (pres[0] < 255)), tr); can10 = to10(can > 3, cp.transform)
    dtm = bare_earth(dsm, 10.0, ndi.gaussian_filter(built10, 1), ndi.gaussian_filter(can10, 1)).astype("f4")
    dd = lambda a, bb, m: {"bias_m": round(float((a - bb)[m].mean()), 2), "mae_m": round(float(np.abs(a - bb)[m].mean()), 2), "rmse_m": round(float(np.sqrt(((a - bb)[m] ** 2).mean())), 2), "coverage": round(float(m.mean()), 3)}
    ok = np.isfinite(dsm) & np.isfinite(srtm) & (srtm > -10) & (dsm > 1); opn = ok & (built10 < .05) & (can10 < .05); bl = ok & (built10 > .4)
    q["terrain"] = {"glo30_vs_srtm_all": dd(dsm, srtm, ok), "glo30_vs_srtm_open_ground": dd(dsm, srtm, opn), "bare_earth_minus_glo30_open_ground": dd(dtm, dsm, opn), "bare_earth_minus_glo30_built_up": dd(dtm, dsm, bl),
        "note": "Copernicus GLO-30 and SRTM are independent surface models. No ground control points were available, so absolute vertical error is not reported."}
    ttiles = []; import shutil; shutil.rmtree(out, ignore_errors=True); os.makedirs(out)
    for z in (12, 13, 14):
        for tl in mercantile.tiles(*cfg["bbox"], z):
            bb = mercantile.xy_bounds(tl); N = 257 if False else 256
            dst = np.full((N, N), np.nan, "f4")
            reproject(dtm, dst, src_transform=D.transform, src_crs=cfg["utm"], src_nodata=None, dst_transform=from_bounds(*bb, N, N), dst_crs=3857, resampling=Resampling.bilinear, dst_nodata=np.nan)
            if not np.isfinite(dst).all(): continue
            v = dst + 32768; e = np.stack([np.floor(v / 256), np.floor(v % 256), np.floor((v % 1) * 256)], -1).astype("u1")
            p = f"{out}/terrain/{z}/{tl.x}"; os.makedirs(p, exist_ok=True); Image.fromarray(e).save(f"{p}/{tl.y}.png", optimize=True); ttiles.append(f'{z}/{tl.x}/{tl.y}')

    del pres, pr, osm, hgt
    # ---- trees -----------------------------------------------------------------------------------------------
    blab = reproject((lab > 0).astype("u1"), np.zeros(can.shape, "u1"), src_transform=tr, src_crs=cfg["utm"], dst_transform=cp.transform, dst_crs=cfg["utm"], resampling=Resampling.nearest)[0]
    cs = ndi.gaussian_filter(can.astype("f4"), 1.0); pk = np.zeros(can.shape, bool)
    for lo, hi, k in [(3, 8, 5), (8, 15, 7), (15, 99, 11)]:
        mx = ndi.maximum_filter(cs, footprint=np.hypot(*np.mgrid[-(k // 2):k // 2 + 1, -(k // 2):k // 2 + 1]) <= k / 2); pk |= (cs == mx) & (can >= lo) & (can < hi)
    pk &= blab == 0; r, cc = np.nonzero(pk); th = can[r, cc].astype("f4"); T = Transformer.from_crs(cfg["utm"], 3857, always_xy=True)
    tx, ty = T.transform(cp.transform.c + (cc + .5), cp.transform.f - (r + .5)); q["vegetation"] = {"detected_tree_crowns": int(len(r)), "source": "Meta/WRI Global Canopy Height v1, 1 m (CC BY 4.0)", "note": "Positions are local maxima of a modelled canopy raster. Crown shape and species are visual enhancements."}

    # ---- vector tiles ----------------------------------------------------------------------------------------
    ck = lambda dct: {k: v for k, v in dct.items() if ncv(v) is not None and v is not False}
    src = {"OpenStreetMap": "o", "Microsoft ML Buildings": "m", "Google Open Buildings": "g"}
    L = {}
    cen = b.geometry.centroid; dig = np.clip((PP * 9).round(), 0, 9).astype(int)
    L["building"] = (b.geometry.values, [ck({"i": r.id, "h": round(float(h[k]), 1), "hs": int(hs[k]), "n": name(r.names), "c": r["class"], "s": r.subtype, "g": src.get(r.sources[0]["dataset"], "x"), "ut": str(r.sources[0]["update_time"] or "")[:10], "rid": r.sources[0]["record_id"] if r.sources[0]["dataset"] == "OpenStreetMap" else None,
              "nf": int(fl[k]) if fl[k] > 0 else None, "mh": r.min_height, "fc": r.facade_color, "fm": r.facade_material, "rc": r.roof_color, "rs": r.roof_shape, "e": round(float(h80[k]), 1) if est_ok[k] else None, "fy": int(fy[k]), "y": "".join(map(str, dig[:, k])) if valid[k] else None, "x": bool(gone[k])}) for k, r in b.iterrows()], cen)
    s = read("segment")
    def flags(r):
        rf = r.road_flags; br = [list(f["between"]) if f["between"] is not None else [0, 1] for f in (rf if rf is not None else []) if "is_bridge" in f["values"]]; tn = any("is_tunnel" in f["values"] for f in (rf if rf is not None else []))
        ow = None
        for a in (r.access_restrictions if r.access_restrictions is not None else []):
            w = a["when"]
            if a["access_type"] == "denied" and w and w["heading"] in ("backward", "forward") and w["mode"] is None: ow = 1 if w["heading"] == "backward" else -1
        return json.dumps([[round(x, 4) for x in q2] for q2 in br]) if br else None, tn, ow
    pr2 = []
    for _, r in s.iterrows():
        br, tn, ow = flags(r); wr = r.width_rules; rs = r.road_surface
        pr2.append(ck({"i": r.id, "n": name(r.names), "c": r["class"], "sc": r.subclass, "st": r.subtype, "w": float(wr[0]["value"]) if wr is not None and len(wr) else None, "sf": rs[0]["value"] if rs is not None and len(rs) else None, "br": br, "tn": tn, "ow": ow}))
    L["segment"] = (s.geometry.values, pr2, None)
    for t in ("land_use", "land_cover", "water", "land", "infrastructure"):
        g = read(t)
        if t == "infrastructure": g = g[(g.subtype.isin(["bridge", "power", "communication", "utility", "pier"])) | g["class"].isin(["traffic_signals", "crossing", "bridge", "pier", "breakwater", "helipad"])]
        if t == "land": g = g[~g["class"].isin(["land"])]
        L[t] = (g.geometry.values, [ck({"i": r.id, "c": r.get("class"), "s": r.subtype, "n": name(r.get("names")), "h": r.get("height"), "wd": r.get("wikidata")}) for _, r in g.iterrows()], None)
    p = read("place"); p = p[p.confidence > .5]
    L["place"] = (p.geometry.values, [ck({"i": r.id, "n": name(r.names), "c": r.basic_category, "cf": round(r.confidence, 2)}) for _, r in p.iterrows()], None)
    tiles = [t for t in mercantile.tiles(*cfg['bbox'], Z) if (lambda q: q.west >= cfg['bbox'][0] - .0005 and q.east <= cfg['bbox'][2] + .0005 and q.south >= cfg['bbox'][1] - .0005 and q.north <= cfg['bbox'][3] + .0005)(mercantile.bounds(t))]; M = Transformer.from_crs(4326, 3857, always_xy=True); size = 0; nb = 0; idx = []
    LM = {k: (shapely.transform(v[0], lambda a: np.stack(M.transform(a[:, 0], a[:, 1]), 1)), v[1], v[2]) for k, v in L.items()}
    trees = {k: shapely.STRtree(v[0]) for k, v in LM.items()}; bx, by = M.transform(cen.x.values, cen.y.values)
    for tl in tiles:
        bb = mercantile.xy_bounds(tl); sz = bb.right - bb.left; layers = []
        for k, (gs, ps, ce) in LM.items():
            if ce is not None: ids = np.nonzero((bx >= bb.left) & (bx < bb.right) & (by >= bb.bottom) & (by < bb.top))[0]; nb += len(ids); feats = [(gs[i], ps[i]) for i in ids]
            else:
                bf = sz * (.004 if k == "place" else .02); box = shapely.box(bb.left - bf, bb.bottom - bf, bb.right + bf, bb.top + bf); ids = trees[k].query(box, "intersects"); feats = []
                for i in ids:
                    g = gs[i]
                    if k != "segment": g = shapely.intersection(shapely.make_valid(g), box)
                    if not g.is_empty: feats.append((g, ps[i]))
            feats = [{"geometry": g, "properties": pp} for g, pp in feats if g.geom_type in ("Polygon", "MultiPolygon", "LineString", "MultiLineString", "Point")]
            if feats: layers.append({"name": k, "features": feats})
        data = gzip.compress(mvt.encode(layers, default_options={"quantize_bounds": tuple(bb), "extents": EXT}), 9, mtime=0); d0 = f"{out}/vector/{Z}/{tl.x}"; os.makedirs(d0, exist_ok=True); open(f"{d0}/{tl.y}.mvtz", "wb").write(data)
        m = (tx >= bb.left) & (tx < bb.right) & (ty >= bb.bottom) & (ty < bb.top)
        t4 = np.stack([(tx[m] - bb.left) / sz * 65535, (bb.top - ty[m]) / sz * 65535, th[m] * 10, np.clip(th[m] * .22 + .9, 1, 7) * 100], 1).astype("<u2"); d1 = f"{out}/trees/{Z}/{tl.x}"; os.makedirs(d1, exist_ok=True); t4 = gzip.compress(t4.tobytes(), 9, mtime=0); open(f"{d1}/{tl.y}.bin.gz", "wb").write(t4)
        size += len(data) + len(t4); idx.append(f"{tl.x}/{tl.y}")
    q["buildings_in_tiles"] = nb; q["roads"] = {"segments": len(s), "length_km": round(float(s.to_crs(cfg["utm"]).length.sum() / 1000), 1), "note": "Completeness against an official road inventory was not assessed: no open reference dataset was found."}
    json.dump({"id": rid, "name": cfg["name"], "z": Z, "bbox": cfg["bbox"], "tiles": idx, "terrainZ": [12, 14], "terrainTiles": ttiles, "years": yrs, **rel, "stats": q["temporal"]}, open(f"{out}/region.json", "w"))
    json.dump(q, open(f"{out}/quality.json", "w"), indent=1); print(json.dumps(q, indent=1)); print("tiles", len(tiles), f"{size/1e6:.1f} MB")


if __name__ == "__main__": main(*sys.argv[1:4])
