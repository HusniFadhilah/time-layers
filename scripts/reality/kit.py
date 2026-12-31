"""Small architectural modelling kit on top of bpy: walls with real openings, windows,
hip roofs, turned profiles and lettering. 1 Blender unit = 1 m; z is up."""
import math
import bpy
from mathutils import Vector
import numpy as np
import mapbox_earcut as earcut
from shapely.geometry import Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
import textures

TEXTURED = False   # build_landmarks turns this on; the city scene keeps flat colours

PALETTE = {
    "brick": ((160, 92, 72), 0.9), "plaster": ((232, 228, 217), 0.75), "cream": ((226, 221, 207), 0.75),
    "stone": ((158, 153, 143), 0.85), "timber": ((104, 64, 42), 0.6), "frame_red": ((122, 46, 36), 0.6),
    "red": ((146, 42, 36), 0.65), "green_tile": ((34, 66, 52), 0.35), "glass": ((44, 52, 60), 0.12),
    "interior": ((38, 34, 32), 1.0), "awning": ((132, 66, 46), 0.55), "roof_dark": ((98, 78, 70), 0.7),
    "roof_tile": ((152, 78, 56), 0.8), "dome_red": ((148, 54, 42), 0.45), "metal": ((70, 72, 74), 0.45),
    "road": ((98, 96, 94), 0.95),
    "steel": ((110, 116, 120), 0.4), "black": ((28, 26, 25), 0.6), "sign_red": ((176, 40, 28), 0.5),
    "flag_red": ((206, 24, 30), 0.7),
    "asphalt": ((82, 80, 80), 0.9), "sidewalk": ((168, 160, 146), 0.9), "earth": ((150, 142, 122), 0.95), "grass": ((98, 122, 68), 0.95),
    "roof_flat": ((142, 138, 130), 0.85), "water": ((52, 82, 80), 0.06), "lane": ((222, 220, 210), 0.7), "ballast": ((104, 92, 82), 0.95),
    "bark": ((92, 72, 54), 0.95), "leaf_a": ((70, 104, 52), 0.85), "leaf_b": ((92, 118, 56), 0.85), "flame": ((190, 92, 40), 0.5),
    "fac_ware": ((168, 164, 152), 0.7),
    "fac_white": ((224, 220, 210), 0.75), "gnd_white": ((216, 211, 200), 0.75), "fac_cream": ((218, 200, 160), 0.75), "gnd_cream": ((208, 190, 150), 0.75),
    "fac_ochre": ((196, 148, 96), 0.75), "gnd_ochre": ((184, 138, 90), 0.75), "fac_brick": ((164, 96, 76), 0.85), "gnd_brick": ((152, 90, 72), 0.85), "stained": ((110, 100, 80), 0.18), "paving": ((150, 143, 128), 0.95),
}


def mat(name):
    m = bpy.data.materials.get("lm_" + name)
    if m:
        return m
    rgb, rough = PALETTE[name]
    m = bpy.data.materials.new("lm_" + name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    lin = [(c / 255) ** 2.2 for c in rgb]
    b.inputs["Base Color"].default_value = (*lin, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = 0.6 if name in ("metal", "steel") else 0.0
    m.diffuse_color = (*lin, 1)
    if TEXTURED and name in textures.SPEC:
        node = m.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = textures.image(name, rgb)
        m.node_tree.links.new(node.outputs["Color"], b.inputs["Base Color"])
    return m


def project_uv(me, material):
    """UVs in real metres: u runs horizontally along each face, v up its slope."""
    _, width, height = textures.SPEC[material]
    layer = me.uv_layers.new(name="UVMap")
    for p in me.polygons:
        n = p.normal
        if abs(n.z) > 0.999:
            t, up = Vector((1, 0, 0)), Vector((0, 1, 0))
        else:
            t = Vector((0, 0, 1)).cross(n).normalized()
            up = n.cross(t)
        for li in p.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            layer.data[li].uv = (v.dot(t) / width, v.dot(up) / height)


# ---- 2D shapes in facade coordinates (u along the wall, z up) --------------
def rect(u, z, w, h):
    """Rectangle centred on u with its sill at z."""
    return box(u - w / 2, z, u + w / 2, z + h)


def arch(u, z, w, h, n=14):
    """Round-headed opening of total height h."""
    r = w / 2
    pts = [(u - r, z), (u + r, z)]
    pts += [(u + r * math.cos(a), z + h - r + r * math.sin(a)) for a in np.linspace(0, math.pi, n)]
    return Polygon(pts).buffer(0)


def segmental(u, z, w, h, rise, n=10):
    r = (rise * rise + (w / 2) ** 2) / (2 * rise)
    half = math.asin(w / 2 / r)
    pts = [(u - w / 2, z), (u + w / 2, z)]
    pts += [(u + r * math.sin(a), z + h - r + r * math.cos(a)) for a in np.linspace(half, -half, n)]
    return Polygon(pts).buffer(0)


class Facade:
    """A vertical wall plane from A to B. Outward normal is to the right of A->B (CCW footprints)."""

    def __init__(self, a, b):
        self.a = np.array(a, float)
        d = np.array(b, float) - self.a
        self.L = float(np.linalg.norm(d))
        self.t = d / self.L
        self.n = np.array([self.t[1], -self.t[0]])

    def xy(self, u, off=0.0):
        return self.a + self.t * u + self.n * off


class Kit:
    def __init__(self, collection, base=0.0, props=None):
        self.col, self.base, self.props = collection, base, dict(props or {})
        self.count = 0

    def with_props(self, **extra):
        k = Kit(self.col, self.base, {**self.props, **extra})
        return k

    def mesh(self, verts, faces, material, name=None):
        self.count += 1
        name = name or f"{self.props.get('part', 'part')}_{self.count}"
        me = bpy.data.meshes.new(name)
        me.from_pydata([(float(x), float(y), float(z) + self.base) for x, y, z in verts], [], faces)
        me.materials.append(mat(material))
        me.update()
        if TEXTURED and material in textures.SPEC:
            project_uv(me, material)
        o = bpy.data.objects.new(name, me)
        self.col.objects.link(o)
        for k, v in self.props.items():
            if v is not None:
                o[k] = v
        return o

    # ---- extrusions ---------------------------------------------------------
    def panel(self, f, shape, off, thickness, material):
        """Extrude a facade-plane shape from offset `off` inwards by `thickness`."""
        for poly in getattr(shape, "geoms", [shape]):
            if poly.geom_type != "Polygon" or poly.area < 1e-4:
                continue
            poly = orient(poly, 1.0)
            rings = [list(poly.exterior.coords)[:-1]] + [list(r.coords)[:-1] for r in poly.interiors]
            pts = np.array([p for r in rings for p in r], dtype=np.float64)
            ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
            idx = earcut.triangulate_float64(pts, ends)
            n = len(pts)
            verts = [(*f.xy(u, off), z) for u, z in pts] + [(*f.xy(u, off - thickness), z) for u, z in pts]
            faces = []
            for i in range(0, len(idx), 3):
                q = [int(idx[i]), int(idx[i + 1]), int(idx[i + 2])]
                p0, p1, p2 = pts[q]
                if (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]) < 0:
                    q.reverse()
                faces.append(q)
                faces.append([n + k for k in reversed(q)])
            start = 0
            for r in rings:
                m = len(r)
                for i in range(m):
                    a, b = start + i, start + (i + 1) % m
                    faces.append([a, n + a, n + b, b])
                start += m
            self.mesh(verts, faces, material)

    def slab(self, f, u0, u1, z0, z1, off, thickness, material):
        self.panel(f, box(u0, z0, u1, z1), off, thickness, material)

    def wall(self, f, z0, z1, openings, material, thickness=0.45, off=0.0, u0=0.0, u1=None):
        shape = box(u0, z0, f.L if u1 is None else u1, z1)
        if openings:
            shape = shape.difference(unary_union(openings))
        self.panel(f, shape, off, thickness, material)

    def window(self, f, shape, off=-0.2, frame="timber", glass="glass", cols=2, transoms=(), bar=0.07):
        """Glazing, frame and bars set back inside an opening."""
        inner = shape.buffer(-0.09, join_style="mitre")
        self.panel(f, inner, off - 0.04, 0.03, glass)
        self.panel(f, shape.difference(inner), off + 0.04, 0.1, frame)
        u0, z0, u1, z1 = shape.bounds
        bars = [box(u0 + (u1 - u0) * k / cols - bar / 2, z0, u0 + (u1 - u0) * k / cols + bar / 2, z1) for k in range(1, cols)]
        bars += [box(u0, z - bar / 2, u1, z + bar / 2) for z in transoms]
        if bars:
            self.panel(f, unary_union(bars).intersection(inner), off + 0.02, 0.06, frame)

    def surround(self, f, shape, width, material, proud=0.08, sill_z=None):
        """Raised moulding around an opening (open at the bottom unless a sill is wanted)."""
        ring = shape.buffer(width, join_style="mitre").difference(shape)
        u0, z0, u1, _ = shape.bounds
        ring = ring.difference(box(u0 - width - 1, z0 - width - 1, u1 + width + 1, z0 if sill_z is None else sill_z))
        self.panel(f, ring, proud, proud + 0.02, material)

    def plate(self, poly, z, material):
        """Flat polygon (holes allowed), facing up."""
        poly = orient(poly, 1.0)
        rings = [list(poly.exterior.coords)[:-1]] + [list(r.coords)[:-1] for r in poly.interiors]
        pts = np.array([p for r in rings for p in r], dtype=np.float64)
        idx = earcut.triangulate_float64(pts, np.cumsum([len(r) for r in rings]).astype(np.uint32))
        faces = []
        for i in range(0, len(idx), 3):
            q = [int(idx[i]), int(idx[i + 1]), int(idx[i + 2])]
            p0, p1, p2 = pts[q]
            faces.append(q if (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]) > 0 else q[::-1])
        return self.mesh([(x, y, z) for x, y in pts], faces, material)

    def prism(self, ring, z0, z1, material):
        ring = [tuple(p) for p in ring]
        if not Polygon(ring).exterior.is_ccw:
            ring = ring[::-1]
        n = len(ring)
        verts = [(x, y, z0) for x, y in ring] + [(x, y, z1) for x, y in ring]
        faces = [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
        pts = np.array(ring, dtype=np.float64)
        idx = earcut.triangulate_float64(pts, np.array([n], dtype=np.uint32))
        for i in range(0, len(idx), 3):
            q = [int(idx[i]), int(idx[i + 1]), int(idx[i + 2])]
            p0, p1, p2 = pts[q]
            if (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]) < 0:
                q.reverse()
            faces.append([n + k for k in q])
            faces.append([k for k in reversed(q)])
        return self.mesh(verts, faces, material)

    def beam(self, p0, p1, r, material):
        """Square-section strut between two 3D points."""
        p0, p1 = np.array(p0, float), np.array(p1, float)
        d = p1 - p0
        d /= np.linalg.norm(d)
        a = np.cross(d, (0, 0, 1) if abs(d[2]) < 0.9 else (1, 0, 0))
        a /= np.linalg.norm(a)
        b = np.cross(d, a)
        off = [a * r + b * r, -a * r + b * r, -a * r - b * r, a * r - b * r]
        verts = [tuple(p0 + o) for o in off] + [tuple(p1 + o) for o in off]
        faces = [[i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i] for i in range(4)] + [[3, 2, 1, 0], [4, 5, 6, 7]]
        self.mesh(verts, faces, material)

    def lathe(self, c, profile, sides, material, rot=0.0, squash=1.0):
        """Revolve [(radius, z), ...] around the vertical axis at c with `sides` faces."""
        verts, faces = [], []
        for r, z in profile:
            verts += [(c[0] + r * math.cos(rot + 2 * math.pi * k / sides), c[1] + r * squash * math.sin(rot + 2 * math.pi * k / sides), z) for k in range(sides)]
        for s in range(len(profile) - 1):
            a, b = s * sides, (s + 1) * sides
            faces += [[a + k, a + (k + 1) % sides, b + (k + 1) % sides, b + k] for k in range(sides)]
        faces.append([k for k in reversed(range(sides))])
        faces.append([(len(profile) - 1) * sides + k for k in range(sides)])
        self.mesh(verts, faces, material)

    def hip(self, quad, z, rise, material, overhang=0.6, ridge_inset=None, fascia="timber"):
        """Hipped roof over a rectangle given as four CCW corners."""
        p = [np.array(q, float) for q in quad]
        if np.linalg.norm(p[1] - p[0]) < np.linalg.norm(p[2] - p[1]):
            p = p[1:] + p[:1]
        a, b, c, d = p
        u = (b - a) / np.linalg.norm(b - a)
        v = (d - a) / np.linalg.norm(d - a)
        a, b, c, d = a - (u + v) * overhang, b + (u - v) * overhang, c + (u + v) * overhang, d - (u - v) * overhang
        short, long_ = np.linalg.norm(d - a), np.linalg.norm(b - a)
        inset = min(short / 2, long_ / 2 - 0.05) if ridge_inset is None else ridge_inset
        r0, r1 = (a + d) / 2 + u * inset, (b + c) / 2 - u * inset
        verts = [(*a, z), (*b, z), (*c, z), (*d, z), (*r0, z + rise), (*r1, z + rise)]
        self.mesh(verts, [[0, 1, 5, 4], [2, 3, 4, 5], [1, 2, 5], [3, 0, 4]], material)
        self.mesh([(*q, z - 0.02) for q in (a, b, c, d)], [[3, 2, 1, 0]], fascia)
        for s, e in ((a, b), (b, c), (c, d), (d, a)):
            self.beam((*s, z - 0.08), (*e, z - 0.08), 0.1, fascia)
        for s, e in ((a, r0), (d, r0), (b, r1), (c, r1), (r0, r1)):
            zs, ze = (z if any(np.allclose(q, s) for q in (a, b, c, d)) else z + rise), z + rise
            self.beam((*s, zs + 0.03), (*e, ze + 0.03), 0.09, material)

    def ridge_roof(self, eave, z, r0, r1, rise, material, fascia="timber"):
        """Hipped roof over any convex eave polygon with one straight ridge from r0 to r1."""
        eave = [np.array(p, float) for p in eave]
        r0, r1 = np.array(r0, float), np.array(r1, float)
        u = r1 - r0

        def on_ridge(p):
            return r0 + u * float(np.clip(np.dot(p - r0, u) / np.dot(u, u), 0, 1))

        n = len(eave)
        for i in range(n):
            p, q = eave[i], eave[(i + 1) % n]
            a, b = on_ridge(p), on_ridge(q)
            face = [(*p, z), (*q, z), (*b, z + rise)]
            if np.linalg.norm(a - b) > 0.05:
                face.append((*a, z + rise))
            self.mesh(face, [list(range(len(face)))], material)
            self.beam((*p, z - 0.08), (*q, z - 0.08), 0.1, fascia)
            self.beam((*p, z + 0.03), (*a, z + rise + 0.03), 0.09, material)
        self.beam((*r0, z + rise + 0.03), (*r1, z + rise + 0.03), 0.12, material)
        self.mesh([(*p, z - 0.02) for p in eave], [list(range(n))[::-1]], fascia)

    def gable(self, quad, z, rise, material, overhang=0.6, end_overhang=None, fascia="timber"):
        """Two-slope roof; the ridge runs parallel to quad[0] -> quad[1] (CCW corners)."""
        a, b, c, d = [np.array(q, float) for q in quad]
        u = (b - a) / np.linalg.norm(b - a)
        v = (d - a) / np.linalg.norm(d - a)
        e = overhang if end_overhang is None else end_overhang
        a, b, c, d = a - u * e - v * overhang, b + u * e - v * overhang, c + u * e + v * overhang, d - u * e + v * overhang
        r0, r1 = (a + d) / 2, (b + c) / 2
        for face in ([(*a, z), (*b, z), (*r1, z + rise), (*r0, z + rise)], [(*c, z), (*d, z), (*r0, z + rise), (*r1, z + rise)]):
            self.mesh(face, [[0, 1, 2, 3]], material)
            self.mesh([(x, y, h - 0.07) for x, y, h in face], [[3, 2, 1, 0]], fascia)
        self.beam((*r0, z + rise + 0.04), (*r1, z + rise + 0.04), 0.14, material)
        for p, r in ((a, r0), (d, r0), (b, r1), (c, r1)):
            self.beam((*p, z - 0.05), (*r, z + rise - 0.05), 0.11, fascia)
        for p, q in ((a, b), (c, d)):
            self.beam((*p, z - 0.08), (*q, z - 0.08), 0.1, fascia)

    def text(self, f, string, u, z, size, off, material, depth=0.05):
        """Extruded lettering centred at (u, z) on the facade."""
        cur = bpy.data.curves.new("txt", "FONT")
        cur.body, cur.size, cur.align_x, cur.align_y = string, size, "CENTER", "CENTER"
        cur.extrude = depth
        tmp = bpy.data.objects.new("txt", cur)
        bpy.context.scene.collection.objects.link(tmp)
        me = tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        verts = [(*f.xy(u + v.co.x, off + v.co.z), z + v.co.y) for v in me.vertices]
        faces = [list(p.vertices) for p in me.polygons]
        tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh_clear()
        bpy.data.objects.remove(tmp)
        bpy.data.curves.remove(cur)
        self.mesh(verts, faces, material)
