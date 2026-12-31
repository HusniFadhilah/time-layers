"""Tests for the preprocessing helpers. Run: pytest -q scripts/geo"""
import json
import numpy as np
import pytest
from common import CITIES, RES, ROOT, grid, corners
from landsat_change import BANDS, features, normalise
from osm_modern import tile_of

@pytest.mark.parametrize("city", CITIES)
def test_grid_is_metric_and_aligned(city):
    l, b, r, t, w, h = grid(city)
    assert l % RES == 0 and t % RES == 0
    assert (r - l) / RES == w and (t - b) / RES == h

@pytest.mark.parametrize("city", CITIES)
def test_corners_are_clockwise_from_top_left(city):
    tl, tr, br, bl = corners(city)
    assert tl[0] < tr[0] and bl[1] < tl[1] and br[1] < tr[1]
    w, s, e, n = CITIES[city]["bbox"]
    assert abs(tl[0] - w) < 0.01 and abs(tl[1] - n) < 0.01

@pytest.mark.parametrize("city", CITIES)
def test_published_areas_match_published_grid(city):
    d = ROOT / "public" / "data" / city
    lc = json.loads((d / "landcover.json").read_text())
    for name, m in lc["transitions"].items():
        assert np.array(m).sum() == pytest.approx(lc["commonValidKm2"], abs=0.5), name

def test_normalise_recovers_a_linear_sensor_difference():
    rng = np.random.default_rng(0)
    ref = {k: rng.random((60, 60)) for k in BANDS}
    comp = {k: (ref[k] - 0.02) / 1.1 for k in BANDS}
    out, coefs = normalise(comp, ref)
    for k in BANDS:
        np.testing.assert_allclose(out[k], ref[k], atol=1e-4)
        assert coefs[k][0] == pytest.approx(1.1, abs=1e-3)

def test_features_add_three_indices():
    c = {k: np.full((2, 2), 0.2) for k in BANDS}
    assert features(c).shape == (2, 2, len(BANDS) + 3)

def test_tile_of_known_point():
    assert tile_of(0.0001, -0.0001) == (8192, 8192)
