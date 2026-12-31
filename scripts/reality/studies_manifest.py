"""Write public/reality/studies.json for the detailed building studies. Run after build_landmarks.py."""
import json
from config import ROOT, OUT, PUBLIC

specs = json.loads((ROOT / "reality" / "landmarks.json").read_text())
log = json.loads((OUT / "render_log.json").read_text())
sources = json.loads((ROOT / "reality" / "evidence.json").read_text())["sources"]

studies = []
for key, spec in specs.items():
    renders = {view: log[f"{key}_{view}"] for view in spec["cameras"]}
    glb = PUBLIC / f"{key}.glb"
    context = PUBLIC / f"{key}_context.glb"
    assert glb.exists() and context.exists() and all((PUBLIC / r["file"]).exists() for r in renders.values()), key
    studies.append({"key": key, "label": spec["label"], "glb": glb.name, "bytes": glb.stat().st_size,
                    "context": context.name, "contextBytes": context.stat().st_size, "cameras": spec["cameras"],
                    "renders": renders, "documented": spec["documented"], "estimated": spec["estimated"],
                    "sources": [{k: sources[s][k] for k in ("title", "institution", "url", "license")} for s in spec["sources"]]})
(PUBLIC / "studies.json").write_text(json.dumps(studies, indent=1, ensure_ascii=False))
print([s["key"] for s in studies])
