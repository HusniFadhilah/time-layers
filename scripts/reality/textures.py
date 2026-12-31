"""Tileable material textures generated from code. They are illustrative surface patterns, NOT
photographs of the buildings: colours follow the model palette, joints and courses use common
dimensions (e.g. 24 x 8 cm brick module), and nothing was sampled from any image."""
from pathlib import Path
import zlib
import bpy
import numpy as np

N = 512
DIR = Path(__file__).resolve().parents[2] / "reality" / "textures"
# palette name -> (pattern, metres covered by one tile: width, height)
SPEC = {
    "brick": ("brick", 1.92, 1.28), "plaster": ("plaster", 4, 4), "cream": ("plaster", 4, 4),
    "stone": ("ashlar", 2.4, 1.6), "timber": ("planks", 1.2, 2.4), "frame_red": ("planks", 1.2, 2.4),
    "roof_tile": ("tiles", 2.0, 2.0), "roof_dark": ("tiles", 2.0, 2.0), "awning": ("ribbed", 1.2, 1.2),
    "dome_red": ("plaster", 3, 3),
    "stained": ("stained", 1.1, 1.5),
    "asphalt": ("grain", 3, 3), "sidewalk": ("ashlar", 1.8, 1.8), "grass": ("grain", 4, 4),
    "roof_flat": ("grain", 5, 5), "fac_ware": ("warehouse", 9, 3.5),
    **{f"{kind}_{c}": (kind, 1, 1) for c in ("white", "cream", "ochre", "brick") for kind in ("fac", "gnd")},
}


def noise(seed, falloff):
    """Periodic (therefore seamless) noise with unit standard deviation."""
    rng = np.random.default_rng(seed)
    f = np.hypot(*np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N))
    f[0, 0] = 1
    a = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) / f ** falloff).real
    return (a - a.mean()) / a.std()


def cells(cols, rows, stagger, seed, jitter):
    """Running-bond layout: distance to the joints (in pixels) and a per-unit brightness."""
    y, x = np.mgrid[0:N, 0:N].astype(float)
    row = np.floor(y * rows / N).astype(int)
    xs = x * cols / N + stagger * (row % 2)
    col = np.floor(xs).astype(int) % cols
    dx = np.minimum(xs % 1, 1 - xs % 1) * N / cols
    fy = (y * rows / N) % 1
    dy = np.minimum(fy, 1 - fy) * N / rows
    tone = np.random.default_rng(seed).normal(1, jitter, (rows, cols))[row, col]
    return dx, dy, fy, tone


def pattern(kind, rgb, seed):
    base = np.ones((N, N, 3)) * np.array(rgb, float)
    fine, broad = noise(seed, 0.4), noise(seed + 1, 1.6)
    if kind == "brick":
        dx, dy, _, tone = cells(8, 16, 0.5, seed, 0.11)
        img = base * (tone + 0.05 * fine + 0.04 * broad)[..., None]
        mortar = (np.minimum(dx, dy) < 3.2)
        img[mortar] = (np.array((178, 164, 146)) * (1 + 0.04 * fine[..., None]))[mortar]
    elif kind == "tiles":
        dx, dy, fy, tone = cells(9, 6, 0.5, seed, 0.09)
        shade = 1.10 - 0.34 * fy ** 3          # each course overlaps the one below it
        shade *= 0.84 + 0.16 * np.clip(dx / 16, 0, 1)
        img = base * (tone * shade + 0.04 * fine + 0.05 * broad)[..., None]
    elif kind == "plaster":
        streak = np.tile(noise(seed + 2, 1.2)[0], (N, 1))
        img = base * (1 + 0.018 * fine + 0.035 * broad + 0.012 * streak)[..., None]
    elif kind == "ashlar":
        dx, dy, _, tone = cells(4, 5, 0.5, seed, 0.06)
        img = base * (tone + 0.05 * fine + 0.04 * broad)[..., None]
        img[np.minimum(dx, dy) < 2.5] *= 0.72
    elif kind == "planks":
        dx, _, _, _ = cells(6, 1, 0, seed, 0)
        grain = np.tile(noise(seed + 3, 0.6)[0], (N, 1))
        tone = cells(6, 1, 0, seed, 0.08)[3]
        img = base * (tone + 0.09 * grain + 0.03 * fine)[..., None]
        img[dx < 2.5] *= 0.6
    elif kind == "ribbed":
        x = np.arange(N) / N
        img = base * (1 + 0.14 * np.sin(2 * np.pi * 10 * x) + 0.02 * fine + 0.03 * broad)[..., None]
    elif kind == "stained":     # generic leaded coloured glass, not the building's real artwork
        dx, dy, _, _ = cells(4, 6, 0.5, seed, 0)
        y, x = np.mgrid[0:N, 0:N]
        row = y * 6 // N
        col = ((x * 4 / N + 0.5 * (row % 2)).astype(int)) % 4
        colours = np.array([(150, 112, 52), (62, 96, 106), (116, 56, 46), (80, 104, 66), (170, 150, 108)], float)
        img = colours[np.random.default_rng(seed).integers(0, len(colours), (6, 4))[row, col]] * (1 + 0.10 * broad)[..., None]
        ring = np.abs(np.hypot((x % (N // 2)) - N / 4, (y % (N // 2)) - N / 4) - N / 7)
        img[(np.minimum(dx, dy) < 4) | (ring < 4)] = (30, 28, 28)
    elif kind in ("fac", "gnd", "warehouse"):
        img = facade(kind, base, fine, broad, seed)
    else:
        img = base * (1 + 0.07 * fine + 0.04 * broad)[..., None]
    return np.clip(img, 0, 255) / 255


def facade(kind, base, fine, broad, seed):
    """Two bays (u) of one storey (ground) or two storeys (upper floors). Array row 0 is the top."""
    img = base * (1 + 0.02 * fine + 0.05 * broad)[..., None]
    rng = np.random.default_rng(seed)

    def fill(x0, y0, x1, y1, colour, shade=0.03):
        img[int(y0 * N):int(y1 * N), int(x0 * N):int(x1 * N)] = np.array(colour, float) * (1 + shade * fine[int(y0 * N):int(y1 * N), int(x0 * N):int(x1 * N)])[..., None]

    frame, glass, wood, trim = (92, 66, 48), (50, 60, 70), (112, 78, 54), (214, 208, 194)
    if kind == "fac":
        for row in range(2):
            fill(0, row / 2 + 0.47, 1, row / 2 + 0.5, trim)          # floor band
            for bay in range(2):
                x, y = bay / 2 + 0.135, row / 2 + 0.09
                fill(x - 0.02, y - 0.025, x + 0.25, y, trim)          # lintel
                fill(x, y, x + 0.23, y + 0.28, frame)
                fill(x + 0.015, y + 0.012, x + 0.215, y + 0.268, glass, 0.08)
                fill(x + 0.111, y, x + 0.119, y + 0.28, frame)
                fill(x, y + 0.085, x + 0.23, y + 0.095, frame)
                if rng.random() < 0.4:                               # one closed shutter leaf
                    fill(x + 0.015, y + 0.012, x + 0.111, y + 0.268, wood, 0.1)
                fill(x - 0.02, y + 0.28, x + 0.25, y + 0.3, trim)     # sill
    elif kind == "gnd":
        for bay in range(2):
            x = bay / 2 + 0.09
            door = rng.random() < 0.6
            y1 = 0.96 if door else 0.74
            fill(x - 0.018, 0.2, x + 0.338, y1 + 0.012, trim)
            fill(x, 0.22, x + 0.32, y1, frame)
            fill(x + 0.015, 0.24, x + 0.305, y1 - 0.012, glass if not door or bay else wood, 0.09)
            fill(x + 0.156, 0.22, x + 0.164, y1, frame)
            fill(x, 0.36, x + 0.32, 0.375, frame)
        fill(0, 0.05, 1, 0.09, trim)
        img[int(0.93 * N):] *= 0.8                                    # splash-darkened plinth
    else:
        img *= (1 + 0.06 * np.sin(2 * np.pi * 36 * np.arange(N) / N))[None, :, None]
        fill(0.08, 0.28, 0.36, 1.0, (86, 92, 96), 0.05)               # sliding door
        for x in (0.5, 0.64, 0.78):
            fill(x, 0.18, x + 0.09, 0.34, glass)
    return img


def image(name, rgb):
    """Packed Blender image for a palette name (also written to reality/textures/)."""
    kind, _, _ = SPEC[name]
    pixels = pattern(kind, rgb, zlib.crc32(name.encode()) % 10000)
    if kind in ("fac", "gnd", "warehouse", "grain"):
        pixels = pixels[::2, ::2]       # half size: these are seen from further away
    size = len(pixels)
    img = bpy.data.images.new("tex_" + name, size, size, alpha=False)
    px = np.ones((size, size, 4), np.float32)
    px[..., :3] = pixels[::-1]   # Blender rows go bottom-up
    img.pixels.foreach_set(px.ravel())
    DIR.mkdir(parents=True, exist_ok=True)
    img.filepath_raw = str(DIR / f"{name}.jpg")
    img.file_format = "JPEG"
    img.save(quality=85)
    img.pack()
    return img
