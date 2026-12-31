"""Lawang Sewu: OSM footprints of the four masses and the two tower parts; L-shaped main mass with twin
towers at the corner entrance (Universitas Diponegoro, Teknik). Heights, bay count and ornament are
estimated from looking at public photographs; nothing is measured or photogrammetric."""
import numpy as np
from shapely.geometry import Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from kit import Facade, Kit, rect, arch

A, B, C, D = 23960198, 112669210, 339297018, 339297076
ENTRY, TOWER_N, TOWER_S = 1594196352, 1594196353, 1594196354


def ccw(ring):
    return [np.array(p) for p in list(orient(Polygon(ring), 1.0).exterior.coords)[:-1]]


def build(col, rings, base):
    kit = Kit(col, base, dict(asset_id="way/23960198", label="Lawang Sewu", group="building", valid_from=1907,
                              confidence="low", sources="osm,undip_teknik_lawang,visitjateng_lawang"))
    wall = kit.with_props(part="walls", fidelity="D", method="footprints from OSM; heights estimated from photographs")
    trim = kit.with_props(part="trim", fidelity="D", method="ornament arrangement estimated from photographs")
    openg = kit.with_props(part="openings", fidelity="E", method="number, size and spacing of arches and doors are illustrative")
    roof = kit.with_props(part="roof", fidelity="D", method="tile roof forms as visible; pitches and heights estimated")
    dark = kit.with_props(part="interior", fidelity="E", method="interior not surveyed")

    def arcade(f, depth=2.4, ornament=True):
        """Two storeys of arched loggia with a second wall of tall doors behind it."""
        bays = max(1, round(f.L / 3.7))
        bw = f.L / bays
        us = [bw * (i + 0.5) for i in range(bays)]
        w = min(2.7, bw - 0.8)
        ground = [arch(u, 0.45, w, 4.3) for u in us]
        upper = [arch(u, 5.55, w, 3.7) for u in us]
        wall.wall(f, 0, 10.0, ground + upper, "cream", thickness=0.55)
        for h in ground + upper:
            trim.panel(f, h.buffer(0.28).difference(h).intersection(box(0, h.bounds[3] - w / 2 - 0.05, f.L, 20)), 0.07, 0.09, "plaster")
        doors = [rect(u, z, 1.35, 3.1) for u in us for z in (0.45, 5.55)]
        dark.wall(f, 0, 10.0, doors, "cream", thickness=0.25, off=-depth, u0=0.3, u1=f.L - 0.3)
        for dr in doors:
            openg.window(f, dr, off=-depth - 0.1, frame="timber", glass="timber", cols=2,
                         transoms=tuple(np.arange(dr.bounds[1] + 0.35, dr.bounds[3], 0.35)), bar=0.05)
        for z0, z1 in ((4.95, 5.25), (9.75, 10.0)):
            trim.slab(f, 0, f.L, z0, z1, 0.14, 0.2, "plaster")
        trim.slab(f, 0.3, f.L - 0.3, 5.2, 5.4, -0.55, depth - 0.55, "stone")   # loggia floor
        gaps = unary_union([box(h.bounds[0], 0, h.bounds[2], 1) for h in ground])
        trim.panel(f, box(0, 0, f.L, 0.6).difference(gaps), 0.08, 0.1, "stone")
        for u in us:   # upper balustrade
            trim.slab(f, u - w / 2, u + w / 2, 6.45, 6.57, -0.15, 0.15, "plaster")
            for x in np.arange(u - w / 2 + 0.18, u + w / 2, 0.3):
                trim.slab(f, x - 0.05, x + 0.05, 5.55, 6.45, -0.18, 0.09, "plaster")
        if ornament:
            for i in range(bays + 1):
                u = min(max(bw * i, 0.22), f.L - 0.22)
                for z0, z1 in ((0.6, 4.95), (5.25, 9.75)):
                    trim.slab(f, u - 0.2, u + 0.2, z0, z1, 0.11, 0.13, "plaster")

    def block(ring, ridge_shift=(6.0, 9.0), rise=4.6, faces=None, ornament=True):
        pts = ccw(ring)
        core = Polygon(pts).buffer(-2.9, join_style="mitre")
        dark.prism(list(core.exterior.coords)[:-1], 0, 9.8, "interior")
        for i, (a, b) in enumerate(zip(pts, pts[1:] + pts[:1])):
            f = Facade(a, b)
            if f.L > 3 and (faces is None or i in faces):
                arcade(f, ornament=ornament)
        return pts

    def hip_over(ring, eave, ridge_a, ridge_b, rise, overhang=0.7):
        e = list(orient(Polygon(ring).buffer(overhang, join_style="mitre"), 1.0).exterior.coords)[:-1]
        roof.ridge_roof(e, eave, ridge_a, ridge_b, rise, "roof_tile")

    def axis_ridge(ends_a, ends_b, shrink_a, shrink_b):
        m0, m1 = np.mean(ends_a, axis=0), np.mean(ends_b, axis=0)
        u = (m1 - m0) / np.linalg.norm(m1 - m0)
        return m0 + u * shrink_a, m1 - u * shrink_b, u

    # ---- main L-shaped mass ----------------------------------------------------
    p = [np.array(q) for q in rings[A]]   # v0..v6 as mapped
    assert len(p) == 7 and np.linalg.norm(p[5] - (-30.7, -9.6)) < 0.8, "Lawang footprint changed upstream"
    v0, v1, v2, v3, v4, v5, v6 = p
    for a, b in ((v5, v4), (v4, v3), (v3, v2), (v2, v1), (v1, v0), (v0, v6)):
        arcade(Facade(a, b))
    core = Polygon([tuple(q) for q in p]).buffer(-2.9, join_style="mitre")
    for g in getattr(core, "geoms", [core]):
        dark.prism(list(g.exterior.coords)[:-1], 0, 9.8, "interior")
    wings = (([v6, v2, v1, v0], (v6, v2), (v0, v1), v0, v6), ([v5, v4, v3, v2], (v5, v2), (v4, v3), v5, v4))
    for poly, near, far, o0, o1 in wings:
        r0, r1, u = axis_ridge(near, far, 4.0, 9.0)
        hip_over(poly, 10.05, r0, r1, 5.0)
        outer = Facade(o0, o1)   # small dormers on the street slope
        for s in np.arange(9.0, outer.L - 10, 7.5):
            c0, c1 = outer.xy(s - 0.65, -2.4), outer.xy(s + 0.65, -2.4)
            c2, c3 = outer.xy(s + 0.65, -4.4), outer.xy(s - 0.65, -4.4)
            roof.prism([tuple(c0), tuple(c1), tuple(c2), tuple(c3)], 10.6, 11.9, "cream")
            openg.panel(Facade(c0, c1), rect(0.65, 11.05, 0.8, 0.65), 0.02, 0.04, "interior")
            roof.gable([tuple(c0), tuple(c3), tuple(c2), tuple(c1)], 11.9, 0.7, "roof_tile", overhang=0.2)
    hip_over([v6 + (1.3, -0.4), v5 + (1.3, 0.4), v2], 10.0, (v6 + v5) / 2 + (6, 0), v2 - (8, 0), 3.2, overhang=0.0)

    # ---- entrance block behind the gable --------------------------------------
    ex0, ex1, ey0, ey1 = -29.6, -12.0, -7.2, 2.4
    for a, b in (((ex0, ey0), (ex1, ey0)), ((ex1, ey0), (ex1, ey1)), ((ex1, ey1), (ex0, ey1))):
        wall.wall(Facade(a, b), 9.8, 12.6, [], "cream", thickness=0.4)
    roof.hip([(ex0, ey0), (ex1, ey0), (ex1, ey1), (ex0, ey1)], 12.6, 5.2, "roof_tile", overhang=0.5)

    # ---- corner frontispiece ----------------------------------------------------
    f = Facade(v6, v5)
    m, L = f.L / 2, f.L
    doors = [arch(m - 4.3, 0.1, 2.5, 4.2), arch(m, 0.1, 3.4, 4.7), arch(m + 4.3, 0.1, 2.5, 4.2)]
    big = arch(m, 6.1, 8.6, 7.4, n=28)
    wall.wall(f, 0, 12.2, doors + [big], "cream", thickness=0.8)
    for h in doors:
        openg.window(f, h, off=-0.45, cols=2, transoms=(3.1,), bar=0.12)
        trim.panel(f, h.buffer(0.34).difference(h).intersection(box(0, h.bounds[3] - (h.bounds[2] - h.bounds[0]) / 2, L, 20)), 0.1, 0.12, "plaster")
    lights = [arch(m - 2.7, 6.4, 2.2, 4.9), arch(m, 6.4, 2.5, 6.3), arch(m + 2.7, 6.4, 2.2, 4.9)]
    tymp = kit.with_props(part="stained_glass", fidelity="E", method="arched window group; coloured glazing is a generic pattern, not the real stained-glass design")
    wall.panel(f, big.difference(unary_union(lights)), -0.35, 0.25, "plaster")
    for h in lights:
        tymp.window(f, h, off=-0.5, frame="timber", glass="stained", cols=3, transoms=tuple(np.arange(7.5, h.bounds[3] - 0.6, 1.1)))
    trim.panel(f, big.buffer(0.45).difference(big).intersection(box(0, 9.2, L, 20)), 0.14, 0.18, "plaster")
    for u in (m - 4.75, m + 4.75):
        trim.slab(f, u - 0.35, u + 0.35, 5.4, 9.3, 0.18, 0.22, "plaster")
    for u0, u1 in ((0.0, 0.8), (L - 0.8, L)):
        trim.slab(f, u0, u1, 0, 12.6, 0.2, 0.25, "cream")
        for z0, z1 in ((4.9, 5.3), (9.7, 10.1), (12.3, 12.7)):
            trim.slab(f, u0 - 0.1, u1 + 0.1, z0, z1, 0.32, 0.4, "plaster")
    trim.slab(f, 0.4, L - 0.4, 5.15, 5.45, 0.85, 0.95, "plaster")          # balcony
    trim.slab(f, 0.4, L - 0.4, 6.35, 6.5, 0.85, 0.16, "plaster")
    for u in np.arange(0.6, L - 0.45, 0.33):
        trim.slab(f, u - 0.055, u + 0.055, 5.45, 6.35, 0.8, 0.1, "plaster")
    for u in (m - 6.0, m - 2.2, m + 2.2, m + 6.0):
        trim.slab(f, u - 0.16, u + 0.16, 4.45, 5.15, 0.6, 0.6, "plaster")   # corbels
    apex = 17.2
    gable = Polygon([(0.2, 12.2), (L - 0.2, 12.2), (L - 0.2, 12.9), (m + 0.7, apex), (m - 0.7, apex), (0.2, 12.9)])
    vent = arch(m, 14.0, 1.1, 1.7)
    wall.panel(f, gable.difference(vent), 0.05, 0.55, "plaster")
    openg.panel(f, vent, -0.3, 0.04, "interior")
    trim.surround(f, vent, 0.18, "cream", proud=0.12, sill_z=13.82)
    for side in (-1, 1):   # raked coping and the little corbel arches under it
        e0 = np.array((m + side * (L / 2 - 0.2), 12.9))
        e1 = np.array((m + side * 0.7, apex))
        trim.beam((*f.xy(e0[0], 0.18), e0[1] + 0.12), (*f.xy(e1[0], 0.18), e1[1] + 0.12), 0.18, "cream")
        for t in np.linspace(0.06, 0.94, 11):
            u, z = e0 + (e1 - e0) * t
            trim.panel(f, box(u - 0.2, z - 0.85, u + 0.2, z - 0.25).difference(arch(u, z - 0.9, 0.22, 0.45)), 0.16, 0.11, "cream")
    top = tuple(f.xy(m, -0.2))
    trim.lathe(top, [(0.75, apex), (0.75, apex + 0.3), (0.4, apex + 0.45), (0.55, apex + 0.95), (0.12, apex + 1.35)], 8, "stone")
    flag = kit.with_props(part="flag", fidelity="E", method="flag as visible in photographs")
    pole = f.xy(m, -0.2)
    flag.beam((*pole, apex + 1.3), (*pole, apex + 4.6), 0.045, "metal")
    for z0, material in ((apex + 3.9, "flag_red"), (apex + 3.25, "plaster")):
        flag.slab(f, m, m + 1.9, z0, z0 + 0.65, -0.18, 0.04, material)

    # ---- twin towers -------------------------------------------------------------
    tower = kit.with_props(part="towers", fidelity="D", method="tower position and width from OSM; stages and dome estimated from photographs")
    for way in (TOWER_N, TOWER_S):
        ring = np.array(rings[way])
        c = tuple(float(x) for x in ring.mean(axis=0))
        r = float(np.linalg.norm(ring - ring.mean(axis=0), axis=1).mean())
        rot = np.pi / 8

        def stage(radius, z0, z1, win_z, win_h, count):
            apothem = radius * np.cos(np.pi / 8)
            side = 2 * radius * np.sin(np.pi / 8)
            corners = [np.array(c) + radius * np.array((np.cos(rot + k * np.pi / 4), np.sin(rot + k * np.pi / 4))) for k in range(8)]
            tower.lathe(c, [(radius * 0.8, z0), (radius * 0.8, z1)], 8, "interior", rot=rot)
            for k in range(8):
                face = Facade(corners[k], corners[(k + 1) % 8])
                holes = [arch(side / 2 + (j - (count - 1) / 2) * 0.55, win_z, 0.36, win_h) for j in range(count)]
                tower.wall(face, z0, z1, holes, "plaster", thickness=apothem * 0.12)
                for h in holes:
                    tower.panel(face, h, -apothem * 0.1, 0.03, "glass")

        tower.lathe(c, [(r, 0), (r, 10.2)], 8, "plaster", rot=rot)
        stage(r, 10.2, 15.0, 11.3, 2.7, 3)
        for z, rr in ((10.0, r + 0.25), (14.9, r + 0.4)):
            tower.lathe(c, [(rr - 0.2, z), (rr, z + 0.2), (rr, z + 0.4), (rr - 0.3, z + 0.55)], 8, "cream", rot=rot)
        stage(r * 0.8, 15.4, 19.3, 16.3, 2.1, 2)
        tower.lathe(c, [(r * 0.8, 19.2), (r + 0.05, 19.4), (r + 0.05, 19.65), (r * 0.82, 19.8)], 8, "cream", rot=rot)
        dr = r * 0.82
        tower.lathe(c, [(dr, 19.75)] + [(dr * np.cos(t), 19.8 + 3.2 * np.sin(t)) for t in np.linspace(0.12, 1.45, 10)], 24, "dome_red")
        tower.lathe(c, [(0.45, 22.85), (0.45, 23.3), (0.6, 23.4), (0.2, 23.75)], 12, "cream")
        tower.lathe(c, [(0.1, 23.7), (0.1, 24.5), (0.28, 24.75), (0.08, 25.1), (0.03, 26.0)], 8, "metal")

    # ---- second mass and the two small blocks ---------------------------------
    pts = block(rings[B], ornament=False)
    q = [np.array(x) for x in rings[B]]
    r0, r1, _ = axis_ridge((q[1], q[2]) if len(q) == 6 else (pts[0], pts[1]), (q[3], q[4]), 9.0, 9.0)
    hip_over(rings[B], 10.05, r0, r1, 4.6)
    for way in (C, D):
        ring = ccw(rings[way])
        for a, b in zip(ring, ring[1:] + ring[:1]):
            f = Facade(a, b)
            n = max(1, int(f.L // 3.6))
            holes = [arch(f.L / n * (i + 0.5), z, 1.3, 2.6) for i in range(n) for z in (0.8, 5.4)]
            wall.wall(f, 0, 8.6, holes, "cream", thickness=0.4)
            for h in holes:
                openg.window(f, h, off=-0.22, cols=2)
            trim.slab(f, 0, f.L, 4.6, 4.85, 0.1, 0.12, "plaster")
        dark.prism(list(Polygon(ring).buffer(-0.6, join_style="mitre").exterior.coords)[:-1], 0, 8.4, "interior")
        c = np.mean(ring, axis=0)
        longest = max(zip(ring, ring[1:] + ring[:1]), key=lambda e: np.linalg.norm(e[1] - e[0]))
        u = (longest[1] - longest[0]) / np.linalg.norm(longest[1] - longest[0])
        hip_over(ring, 8.6, c - u * 2.5, c + u * 2.5, 3.0, overhang=0.6)
    return kit
