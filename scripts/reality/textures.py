"""Tileable material textures generated from code. They are illustrative surface patterns, NOT
photographs of the buildings: colours follow the model palette, joints and courses use common
dimensions (e.g. 24 x 8 cm brick module), and nothing was sampled from any image."""
from pathlib import Path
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
    else:
        img = base * (1 + 0.07 * fine + 0.04 * broad)[..., None]
    return np.clip(img, 0, 255) / 255


def image(name, rgb):
    """Packed Blender image for a palette name (also written to reality/textures/)."""
    kind, _, _ = SPEC[name]
    img = bpy.data.images.new("tex_" + name, N, N, alpha=False)
    px = np.ones((N, N, 4), np.float32)
    px[..., :3] = pattern(kind, rgb, sorted(SPEC).index(name) * 10 + 1)[::-1]   # Blender rows go bottom-up
    img.pixels.foreach_set(px.ravel())
    DIR.mkdir(parents=True, exist_ok=True)
    img.filepath_raw = str(DIR / f"{name}.jpg")
    img.file_format = "JPEG"
    img.save(quality=85)
    img.pack()
    return img
