"""Writes docs/DATA_SOURCES.md from src/data/sources.json."""
import json, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[1]
S = json.load(open(ROOT / "src/data/sources.json"))
out = ["# Data source manifest", "",
       f"{len(S)} sources. Generated from `src/data/sources.json`; regenerate with `python3 scripts/build-data-sources-doc.py`.",
       "No historical photographs or scanned historical maps are bundled.", ""]
for kind, title in [("dataset", "Datasets"), ("official", "Official pages"), ("scholarly", "Scholarly works"), ("reference", "Reference and journalism")]:
    out += [f"## {title}", ""]
    for s in S:
        if s["kind"] != kind: continue
        out += [f"### {s['title']} (`{s['id']}`)", "",
                f"- URL: {s['url']}", f"- Creator: {s['creator']}", f"- Date: {s['date']}", f"- Licence: {s['license']}",
                f"- Attribution: {s['attribution']}", f"- Coverage: {s['coverage']}", f"- Accessed: {s['accessed']}",
                f"- Limitations: {s['limitations']}", ""]
(ROOT / "docs/DATA_SOURCES.md").write_text("\n".join(out))
print(len(S), "sources")
