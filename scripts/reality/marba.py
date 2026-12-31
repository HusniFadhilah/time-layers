"""Gedung Marba: OSM footprint, storey heights and opening sizes from Widiangkoso & Estika (2025),
arrangement of bays estimated by looking at public photographs (no photogrammetry; surface textures are generated in textures.py)."""
import numpy as np
from shapely.ops import unary_union
from shapely.geometry import box, Point, Polygon
from kit import Facade, Kit, rect, arch

# corners relative to the mean of the five footprint vertices, counter-clockwise
CORNERS = {"sw": (-16.1, -10.7), "se": (12.9, -9.3), "ne_e": (12.3, 4.3), "ne_n": (7.6, 8.4), "nw": (-16.7, 7.2)}
G, EAVE, RIDGE = 5.6, 11.3, 15.87   # ground floor, cornice level, total height (published)


def build(col, rings, base):
    pts = [np.array(p, float) for p in rings[340412397]]
    c = np.mean(pts, axis=0)
    v = {k: min(pts, key=lambda p: np.linalg.norm(p - c - np.array(o))) for k, o in CORNERS.items()}
    for k, o in CORNERS.items():
        assert np.linalg.norm(v[k] - c - np.array(o)) < 0.6, ("Marba footprint changed upstream", k)
    kit = Kit(col, base, dict(asset_id="way/340412397", label="Gedung Marba", group="building", valid_from=1894, confidence="low",
                              sources="osm,tesa_marba,indraswara,gnfi_marba"))
    walls = kit.with_props(part="walls", fidelity="C", method="OSM footprint; storey heights as published")
    trim = kit.with_props(part="trim", fidelity="D", method="white plaster pilasters and bands as described; sizes estimated")
    openg = kit.with_props(part="openings", fidelity="D", method="opening sizes as published; number of bays estimated from photographs")
    roof = kit.with_props(part="roof", fidelity="D", method="hipped roof, ridge 15.87 m as published; material disputed between sources")

    order = [v["sw"], v["se"], v["ne_e"], v["ne_n"], v["nw"]]
    inner = []
    core = Polygon([tuple(p) for p in order]).buffer(-1.6, join_style="mitre")
    kit.with_props(part="interior", fidelity="E", method="dark interior volume, not surveyed").prism(list(core.exterior.coords)[:-1], 0, EAVE - 0.4, "interior")

    south, east = Facade(v["sw"], v["se"]), Facade(v["se"], v["ne_e"])
    corner, north, west = Facade(v["ne_e"], v["ne_n"]), Facade(v["ne_n"], v["nw"]), Facade(v["nw"], v["sw"])
    for f in (south, west):   # sides without documentation: plain brick, no invented openings
        walls.wall(f, 0, EAVE, [], "brick")

    def base_and_bands(f, plinth_gaps=()):
        plinth = box(0, 0, f.L, 0.55)
        if plinth_gaps:
            plinth = plinth.difference(unary_union(plinth_gaps))
        trim.panel(f, plinth, 0.1, 0.12, "stone")
        trim.slab(f, 0, f.L, G - 0.35, G + 0.3, 0.1, 0.12, "plaster")
        trim.slab(f, -0.1, f.L + 0.1, G + 0.3, G + 0.45, 0.28, 0.3, "plaster")
        trim.slab(f, 0, f.L, EAVE - 0.75, EAVE - 0.2, 0.1, 0.12, "plaster")
        trim.slab(f, -0.1, f.L + 0.1, EAVE - 0.2, EAVE, 0.38, 0.4, "plaster")
        for u in np.arange(0.5, f.L - 0.3, 0.75):   # cornice brackets
            trim.slab(f, u - 0.09, u + 0.09, EAVE - 0.45, EAVE - 0.2, 0.3, 0.2, "plaster")

    def side(f, bays, ground_kind, canopy):
        bw = f.L / bays
        us = [bw * (i + 0.5) for i in range(bays)]
        gw = min(2.3, bw - 1.0)
        ground = [arch(u, 0.15, gw, 3.9) if ground_kind == "arch" else rect(u, 0.15, gw, 3.3) for u in us]
        upper = [rect(u, G + 1.05, min(1.7, bw - 1.2), 2.75) for u in us]
        walls.wall(f, 0, EAVE, ground + upper, "brick")
        base_and_bands(f, ground)
        for u, g, w in zip(us, ground, upper):
            openg.window(f, g, off=-0.25, frame="timber", cols=3 if ground_kind != "arch" else 2, transoms=(2.95,), bar=0.09)
            trim.surround(f, g, 0.2, "plaster")
            openg.window(f, w, off=-0.2, frame="plaster", cols=4, transoms=(G + 2.95,), bar=0.06)
            trim.surround(f, w, 0.16, "plaster", sill_z=w.bounds[1] - 0.16)
            trim.slab(f, w.bounds[0] - 0.35, w.bounds[2] + 0.35, w.bounds[3] + 0.16, w.bounds[3] + 0.34, 0.14, 0.15, "plaster")
        for i in range(bays + 1):    # pilasters between bays
            u = min(max(bw * i, 0.3), f.L - 0.3)
            trim.slab(f, u - 0.3, u + 0.3, G + 0.45, EAVE - 0.75, 0.12, 0.14, "plaster")
            trim.slab(f, u - 0.16, u + 0.16, G + 0.9, EAVE - 1.2, 0.15, 0.04, "brick")
            trim.slab(f, u - 0.45, u + 0.45, 0.55, G - 0.35, 0.07, 0.09, "brick")
            trim.slab(f, u - 0.5, u + 0.5, 3.0, 3.25, 0.13, 0.14, "plaster")
            trim.slab(f, u - 0.3, u + 0.3, EAVE, EAVE + 0.75, 0.05, 0.4, "plaster")
        trim.slab(f, 0, f.L, EAVE, EAVE + 0.45, -0.05, 0.3, "brick")
        trim.slab(f, 0, f.L, EAVE + 0.45, EAVE + 0.6, 0.02, 0.4, "plaster")
        aw = kit.with_props(part="awning", fidelity="D", method="metal awning (documented from 1907); shape estimated")
        if canopy == "lean":
            z_hi, z_lo, depth = 4.75, 3.95, 1.5
        else:
            z_hi, z_lo, depth = G + 4.35, G + 3.95, 1.25
        u0, u1 = 0.4, f.L - 0.4
        verts = [(*f.xy(u0, 0.05), z_hi), (*f.xy(u1, 0.05), z_hi), (*f.xy(u1, depth), z_lo), (*f.xy(u0, depth), z_lo)]
        verts += [(x, y, z - 0.08) for x, y, z in verts]
        aw.mesh(verts, [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], "awning")
        for i in range(bays + 1):
            u = min(max(bw * i, u0), u1)
            aw.beam((*f.xy(u, 0.08), z_lo - 0.95), (*f.xy(u, depth - 0.1), z_lo - 0.08), 0.06, "plaster" if canopy != "lean" else "metal")

    side(east, 3, "arch", "lean")
    side(north, 6, "rect", "high")

    # ---- chamfered entrance corner -----------------------------------------
    f, L, m = corner, corner.L, corner.L / 2
    door = arch(m, 0.15, 2.3, 4.7)
    win = rect(m, 7.35, 2.7, 2.25)
    walls.wall(f, 0, EAVE, [door, win], "brick")
    base_and_bands(f, [door])
    openg.window(f, door, off=-0.28, frame="timber", cols=2, transoms=(3.65,), bar=0.14)
    for u in (m - 0.55, m + 0.55):   # timber lower panels of the two leaves
        openg.slab(f, u - 0.42, u + 0.42, 0.3, 1.5, -0.2, 0.06, "timber")
    trim.surround(f, door, 0.38, "plaster", proud=0.16)
    openg.window(f, win, off=-0.2, frame="plaster", cols=4, transoms=(8.95,), bar=0.08)
    trim.surround(f, win, 0.22, "plaster", sill_z=7.35 - 0.22)
    trim.slab(f, win.bounds[0] - 0.45, win.bounds[2] + 0.45, 9.6, 9.95, 0.16, 0.18, "plaster")
    for u0, u1 in ((0.0, 0.85), (L - 0.85, L)):
        trim.slab(f, u0, u1, 0.55, 13.0, 0.18, 0.2, "brick")
        for z in np.arange(0.75, 12.6, 0.62):   # white quoin courses
            trim.slab(f, u0 - 0.03, u1 + 0.03, z, z + 0.34, 0.23, 0.07, "plaster")
        trim.slab(f, u0 - 0.12, u1 + 0.12, 13.0, 13.25, 0.34, 0.6, "plaster")
    # parapet with the name, vent and coping
    trim.slab(f, 0.85, L - 0.85, EAVE, 12.85, 0.12, 0.45, "plaster")
    trim.slab(f, 0.6, L - 0.6, 12.85, 13.05, 0.34, 0.6, "roof_dark")
    sign = kit.with_props(part="sign", fidelity="C", method="name lettering on the parapet, as published and visible")
    sign.text(f, "MARBA", m + 0.25, 12.05, 0.82, 0.14, "black")
    vent = Point(1.2, 12.1).buffer(0.26)
    trim.panel(f, vent.buffer(0.1).difference(vent), 0.2, 0.1, "stone")
    openg.panel(f, vent, 0.14, 0.03, "interior")

    eave = list(core.buffer(1.6 - 0.35, join_style="mitre").exterior.coords)[:-1]
    mid_w, mid_e = (v["sw"] + v["nw"]) / 2, v["se"] + (v["nw"] - v["sw"]) / 2
    axis = (mid_e - mid_w) / np.linalg.norm(mid_e - mid_w)
    roof.ridge_roof(eave, EAVE + 0.35, mid_w + axis * 8.5, mid_e - axis * 8.5, RIDGE - EAVE - 0.35, "roof_dark")
    return kit
