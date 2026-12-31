"""Stasiun Semarang Tawang: OSM footprint; composition (triple-arch portico, square lobby with a
tajug roof and cupola, flanking gable halls, long wings) after Santoso & Fauzy (2017). No published
heights: every height here is estimated from looking at public photographs."""
import numpy as np
from shapely.geometry import Polygon, box
from shapely.ops import unary_union
from kit import Facade, Kit, rect, arch, segmental

A = np.array((0.766, 0.643))    # long axis of the footprint, towards north-east
N = np.array((0.643, -0.766))   # front, towards south-east
S0, S1, BACK, FRONT, END_FRONT, STEP = -82.3, 95.5, -22.0, 5.0, 0.5, -54.1
P0, P1, PFRONT = 11.3, 29.7, 11.45   # portico
PC = (P0 + P1) / 2
LOBBY_BACK = -13.4


def pt(s, d):
    p = A * s + N * d
    return (float(p[0]), float(p[1]))


def quad(s0, s1, d0, d1):
    """CCW corners with edge 0-1 along the long axis."""
    return [pt(s0, d1), pt(s1, d1), pt(s1, d0), pt(s0, d0)]


def walls_of(s0, s1, d0, d1):
    """front (+N), right end, back, left end."""
    return (Facade(pt(s0, d1), pt(s1, d1)), Facade(pt(s1, d1), pt(s1, d0)),
            Facade(pt(s1, d0), pt(s0, d0)), Facade(pt(s0, d0), pt(s0, d1)))


def build(col, rings, base):
    fp = Polygon(rings[23960262])
    for s, d in ((S0, BACK), (S1, BACK), (P0, PFRONT), (P1, PFRONT), (STEP, FRONT)):
        assert fp.exterior.distance(Polygon([pt(s, d), pt(s + 0.1, d), pt(s, d + 0.1)])) < 1.0, ("Tawang footprint changed", s, d)
    kit = Kit(col, base, dict(asset_id="way/23960262", label="Stasiun Semarang Tawang", group="building", valid_from=1914,
                              confidence="low", sources="osm,risa_tawang,visitjateng_tawang"))
    wall = kit.with_props(part="walls", fidelity="D", method="footprint from OSM; heights estimated from photographs")
    trim = kit.with_props(part="trim", fidelity="D", method="ornament arrangement estimated from photographs")
    openg = kit.with_props(part="openings", fidelity="E", method="door and window number, size and spacing are illustrative")
    roof = kit.with_props(part="roof", fidelity="D", method="roof forms as described; pitches and heights estimated")
    sign = kit.with_props(part="sign", fidelity="C", method="station name and +2M as visible on the facade")
    dark = kit.with_props(part="interior", fidelity="E", method="dark interior volume, not surveyed")

    def band(f, z0, z1, proud, material, u0=0.0, u1=None, k=trim):
        k.slab(f, u0, f.L if u1 is None else u1, z0, z1, proud, proud + 0.05, material)

    # ---- wings --------------------------------------------------------------
    def wing(s0, s1, d1, faces):
        front, right, back, left = walls_of(s0, s1, BACK, d1)
        dark.prism(quad(s0 + 0.8, s1 - 0.8, BACK + 0.8, d1 - 0.8), 0, 5.7, "interior")
        for name, f in (("front", front), ("right", right), ("back", back), ("left", left)):
            if name not in faces:
                continue
            bays = max(1, round(f.L / 4.6))
            bw = f.L / bays
            us = [bw * (i + 0.5) for i in range(bays)]
            holes = [segmental(u, 0.3, min(2.4, bw - 1.4), 3.7, 0.45) for u in us]
            wall.wall(f, 0, 6.0, holes, "plaster", thickness=0.4)
            for u, h in zip(us, holes):
                openg.window(f, h, off=-0.22, cols=3, transoms=(2.9,))
                head = h.buffer(0.34, join_style="mitre").difference(h).intersection(box(u - 3, 3.45, u + 3, 7))
                trim.panel(f, head, 0.05, 0.07, "red")
                edge = h.buffer(0.48, join_style="mitre").difference(h.buffer(0.34, join_style="mitre")).intersection(box(u - 3, 3.45, u + 3, 7))
                trim.panel(f, edge, 0.07, 0.09, "black")
            gaps = unary_union([box(h.bounds[0], 0, h.bounds[2], 1) for h in holes])
            trim.panel(f, box(0, 0, f.L, 0.7).difference(gaps), 0.08, 0.1, "stone")
            band(f, 4.55, 4.75, 0.06, "green_tile")
            band(f, 5.7, 6.0, 0.18, "plaster")
            for i in range(bays + 1):
                u = min(max(bw * i, 0.3), f.L - 0.3)
                trim.slab(f, u - 0.28, u + 0.28, 0.7, 5.7, 0.14, 0.16, "plaster")
                trim.slab(f, u - 0.17, u + 0.17, 4.05, 4.4, 0.19, 0.06, "green_tile")
        roof.gable(quad(s0, s1, BACK, d1), 6.0, 4.2, "roof_tile", overhang=1.0, end_overhang=0.3)
        for s, f in ((s0, left), (s1, right)):   # gable end infill
            tri = Polygon([(0, 6.0), (f.L, 6.0), (f.L / 2, 10.1)])
            wall.panel(f, tri, -0.02, 0.3, "plaster")

    wing(S0, STEP, END_FRONT, ("front", "back", "left"))
    wing(STEP, P0 - 9.0, FRONT, ("front", "back", "left"))
    wing(P1 + 9.0, S1, FRONT, ("front", "back", "right"))

    # ---- gable halls flanking the lobby --------------------------------------
    for s0, s1 in ((P0 - 9.0, P0), (P1, P1 + 9.0)):
        front, right, back, left = walls_of(s0, s1, BACK, FRONT)
        dark.prism(quad(s0 + 0.6, s1 - 0.6, BACK + 0.6, FRONT - 0.6), 0, 7.0, "interior")
        for f in (front, back):
            m = f.L / 2
            door = segmental(m, 0.2, 4.6, 4.4, 0.6)
            top = segmental(m, 5.2, 6.0, 2.1, 0.9)
            wall.wall(f, 0, 7.5, [door, top], "plaster", thickness=0.45)
            openg.window(f, door, off=-0.25, cols=4, transoms=(3.3,), bar=0.1)
            openg.window(f, top, off=-0.25, frame="timber", cols=6)
            for h, z in ((door, 3.9), (top, 6.3)):
                trim.panel(f, h.buffer(0.36, join_style="mitre").difference(h).intersection(box(0, z, f.L, 10)), 0.06, 0.08, "red")
            tri = Polygon([(0, 7.5), (f.L, 7.5), (m, 11.0)])
            slot = unary_union([rect(m + dx, 7.9, 0.55, 2.3 - abs(dx) * 0.6) for dx in (-1.6, -0.8, 0, 0.8, 1.6)])
            wall.panel(f, tri.difference(slot), 0.0, 0.3, "plaster")
            openg.panel(f, slot, -0.18, 0.03, "glass")
            trim.panel(f, box(0, 0, f.L, 0.7).difference(box(door.bounds[0], 0, door.bounds[2], 1)), 0.08, 0.1, "stone")
            band(f, 7.3, 7.55, 0.14, "plaster")
            for u0 in (0.0, f.L - 0.55):
                trim.slab(f, u0, u0 + 0.55, 0.7, 7.3, 0.14, 0.16, "plaster")
        for f in (left, right):   # visible above the wing roofs and lobby
            wall.wall(f, 6.0, 7.5, [], "plaster", thickness=0.3, u0=0.0)
        g = quad(s0, s1, BACK, FRONT)
        roof.gable([g[1], g[2], g[3], g[0]], 7.5, 3.5, "roof_tile", overhang=0.5, end_overhang=0.7)

    # ---- central lobby: tajug roof with cupola --------------------------------
    front, right, back, left = walls_of(P0, P1, LOBBY_BACK, FRONT)
    dark.prism(quad(P0 + 0.9, P1 - 0.9, LOBBY_BACK + 0.9, FRONT - 0.9), 0, 12.0, "interior")
    for f in (front, right, back, left):
        m = f.L / 2
        small = [arch(m + dx, 9.3, 1.0, 2.0) for dx in (-5.9, 5.9)]
        centre = [arch(m + dx, 9.1, 1.25, 2.5) for dx in (-0.85, 0.85)]
        ground = [arch(m, 0.3, 5.0, 5.6)] if f in (front, back) else []
        wall.wall(f, 0, 13.0, small + centre + ground, "plaster", thickness=0.55)
        for h in small + centre:
            openg.window(f, h, off=-0.3, frame="timber", glass="interior", cols=2, transoms=tuple(np.arange(9.6, 11.4, 0.28)), bar=0.09)
            trim.surround(f, h, 0.16, "plaster", sill_z=h.bounds[1] - 0.16)
        for h in ground:
            openg.window(f, h, off=-0.3, cols=4, transoms=(3.4,), bar=0.1)
        for u0 in (0.0, f.L - 0.6):
            for z in np.arange(0.2, 11.9, 0.62):   # black quoins at the corners
                trim.slab(f, u0, u0 + 0.6, z, z + 0.36, 0.07, 0.09, "black")
        band(f, 8.6, 8.85, 0.1, "plaster")
        band(f, 12.1, 12.45, 0.2, "plaster")
        band(f, 12.75, 13.0, 0.65, "plaster")
        for u in np.arange(0.35, f.L - 0.2, 0.72):   # dark modillions under the eave
            trim.slab(f, u - 0.11, u + 0.11, 12.45, 12.75, 0.55, 0.5, "black")
    roof.hip(quad(P0, P1, LOBBY_BACK, FRONT), 13.05, 4.9, "roof_tile", overhang=1.0)
    c = pt(PC, (LOBBY_BACK + FRONT) / 2)
    cup = kit.with_props(part="cupola", fidelity="D", method="cupola described; shape and size estimated")
    cup.lathe(c, [(2.0, 17.0), (2.0, 17.7), (1.55, 17.7), (1.55, 19.5)], 8, "cream")
    for i in range(8):
        a = (i + 0.5) * np.pi / 4
        o = np.array(c) + 1.45 * np.array((np.cos(a), np.sin(a)))
        cup.lathe((float(o[0]), float(o[1])), [(0.3, 17.95), (0.3, 19.0), (0.05, 19.3)], 6, "interior")
    cup.lathe(c, [(2.05, 19.5), (2.05, 19.7), (1.5, 20.1), (0.9, 20.8), (0.25, 21.1)], 8, "roof_dark")
    cup.lathe(c, [(0.12, 21.1), (0.12, 21.6), (0.3, 21.75), (0.04, 22.4)], 8, "metal")

    # ---- portico -------------------------------------------------------------
    front, right, back, left = walls_of(P0, P1, FRONT, PFRONT)
    m = front.L / 2
    arches = [arch(m - 5.9, 0.05, 4.2, 5.5), arch(m, 0.05, 5.6, 6.3), arch(m + 5.9, 0.05, 4.2, 5.5)]
    wall.wall(front, 0, 6.9, arches, "plaster", thickness=0.9)
    for h, spring in zip(arches, (3.4, 3.5, 3.4)):
        u = h.centroid.x
        upper = box(u - 4, spring, u + 4, 9)
        trim.panel(front, h.buffer(0.42, quad_segs=8).difference(h).intersection(upper), 0.06, 0.1, "red")
        trim.panel(front, h.buffer(0.56, quad_segs=8).difference(h.buffer(0.42, quad_segs=8)).intersection(upper), 0.09, 0.12, "black")
        for side in (-1, 1):
            x = u + side * (h.bounds[2] - h.bounds[0]) / 2
            trim.slab(front, x - 0.5, x + 0.5, spring - 0.25, spring, 0.14, 0.2, "stone")
    for u in (0.55, m - 2.9, m + 2.9, front.L - 0.55):
        trim.slab(front, u - 0.22, u + 0.22, 4.9, 5.35, 0.08, 0.1, "green_tile")
        trim.slab(front, u - 0.1, u + 0.1, 5.03, 5.22, 0.11, 0.04, "cream")
    for f in (right, left):
        h = arch(f.L / 2, 0.05, 3.6, 5.2)
        # stop short of the front wall so the two do not share faces at the corner
        wall.wall(f, 0, 6.9, [h], "plaster", thickness=0.7, u0=0.9 if f is right else 0.0, u1=f.L if f is right else f.L - 0.9)
        trim.panel(f, h.buffer(0.38).difference(h).intersection(box(0, 3.4, f.L, 9)), 0.06, 0.1, "red")
    roof.prism(quad(P0 + 0.5, P1 - 0.5, FRONT, PFRONT - 0.5), 6.5, 6.9, "stone")
    for f in (front, right, left):
        band(f, 6.9, 7.15, 0.3, "plaster")
        slits = unary_union([rect(u, 7.4, 0.14, 0.55) for u in np.arange(0.9, f.L - 0.7, 0.5)])
        if f is front:
            slits = slits.difference(box(m - 6.3, 7.0, m + 6.3, 8.6))
        wall.wall(f, 7.15, 8.45 if f is front else 8.05, [slits], "plaster", thickness=0.4)
        band(f, 8.45 if f is front else 8.05, 8.65 if f is front else 8.25, 0.1, "black")
        for u in (0.3, f.L - 0.3):
            trim.slab(f, u - 0.3, u + 0.3, 7.15, 8.75, 0.08, 0.5, "plaster")
            trim.slab(f, u - 0.38, u + 0.38, 8.75, 9.0, 0.16, 0.66, "black")
    sign.text(front, "SEMARANG TAWANG", m - 0.7, 7.8, 0.92, 0.03, "sign_red")
    sign.text(front, "+2M", m + 5.3, 7.75, 0.6, 0.03, "sign_red")

    # ---- awnings on the front wings and the platform canopy --------------------
    aw = kit.with_props(part="awning", fidelity="E", method="canopy size and position are illustrative")
    for s0, s1, d in ((STEP, P0 - 9.0, FRONT), (P1 + 9.0, S1, FRONT)):
        q = [(*pt(s0, d + 0.1), 4.45), (*pt(s1, d + 0.1), 4.45), (*pt(s1, d + 2.2), 3.95), (*pt(s0, d + 2.2), 3.95)]
        aw.mesh(q + [(x, y, z - 0.08) for x, y, z in q], [[3, 2, 1, 0], [4, 5, 6, 7], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7]], "awning")
        for s in np.arange(s0 + 0.4, s1, 4.6):
            aw.beam((*pt(s, d + 0.15), 3.0), (*pt(s, d + 2.0), 3.93), 0.06, "metal")
    peron = kit.with_props(part="platform_canopy", fidelity="E", method="steel platform canopy documented; dimensions illustrative")
    for s in np.arange(-48, 66, 6.0):
        for d in (BACK - 1.0, BACK - 5.5):
            peron.beam((*pt(s, d), 0), (*pt(s, d), 4.3), 0.09, "steel")
        peron.beam((*pt(s, BACK - 0.3), 4.3), (*pt(s, BACK - 6.4), 4.3), 0.09, "steel")
    peron.gable(quad(-49, 65, BACK - 6.2, BACK - 0.5), 4.35, 0.9, "steel", overhang=0.3, fascia="metal")
    return kit
