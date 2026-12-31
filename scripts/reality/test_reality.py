"""Checks on the delivered Reality Engine files. Run after the pipeline: pytest -q scripts/reality"""
import json, struct
from pathlib import Path

P = Path(__file__).resolve().parents[2] / "public" / "reality"

def glb_json(path):
    data = path.read_bytes()
    magic, version, length = struct.unpack("<4sII", data[:12])
    assert magic == b"glTF" and version == 2 and length == len(data)
    n, kind = struct.unpack("<I4s", data[12:20])
    assert kind == b"JSON"
    return json.loads(data[20:20 + n])

def test_blend_is_real():
    head = (P / "TIME_LAYERS_CITY.blend").read_bytes()[:7]
    assert head == b"BLENDER" or head[:4] == b"\x28\xb5\x2f\xfd"  # plain or zstd-compressed

def test_glb_carries_temporal_metadata():
    for lod in (0, 1):
        extras = [n.get("extras", {}) for n in glb_json(P / f"kota_lama_lod{lod}.glb")["nodes"]]
        assert any(e.get("layer") == "terrain" for e in extras)
        assert any(e.get("group") == "church" and e.get("valid_from") == 1895 for e in extras)
        assert any(e.get("valid_to") == 1894 for e in extras)

def test_validation_results():
    v = json.loads((P / "validation.json").read_text())
    assert v["assets_missing_metadata"] == 0
    assert v["footprint_fidelity_to_source"]["max_m"] < 0.01
    assert all(r["exists"] for r in v["renders"].values()) and len(v["renders"]) == 15  # six city views, three per building study

def test_building_studies_are_real_and_labelled():
    studies = json.loads((P / "studies.json").read_text())
    assert [s["key"] for s in studies] == ["marba", "tawang", "lawang"]
    for s in studies:
        extras = [n.get("extras", {}) for n in glb_json(P / s["glb"])["nodes"]]
        assert extras and all(e.get("asset_id") and e.get("sources") and e.get("fidelity") in ("C", "D", "E") for e in extras)
        assert all((P / r["file"]).stat().st_size > 20_000 for r in s["renders"].values())
        around = glb_json(P / s["context"])
        parts = {n.get("extras", {}).get("part") for n in around["nodes"]}
        assert {"neighbour", "neighbour_roof", "road"} <= parts  # surroundings are a separate, labelled file


def test_no_google_content_in_manifest():
    urls = [s["url"] for s in json.loads((P / "sources.json").read_text()).values()]
    assert not any("google.com" in u for u in urls)
