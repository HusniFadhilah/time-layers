# TIME LAYERS

**Every Place Has a Thousand Stories.** An English / Bahasa Indonesia web app for exploring how places changed: choose a place, move through time, inspect the layers and their sources. It runs entirely in the browser. No account, no paid AI API, no paid map key.

## Run it

Requires Node.js 22 or newer.

```bash
npm ci
npm run dev        # http://localhost:3000
npm run build      # static site in out/
npm start          # serves out/ (downloads `serve` through npx the first time)
```

The bundled data is already in `src/data/` and `public/data/`, so Python is not needed to run the app.

## Test

```bash
npm run typecheck
npm test                # Vitest + React Testing Library
pip install -r scripts/geo/requirements.txt
npm run test:geo        # Pytest
npm run build && npm run test:e2e   # Playwright; uses /usr/bin/google-chrome (see playwright.config.ts)
```

## Layout

| Path | Contents |
|---|---|
| `src/app/` | 15 pages (Next.js App Router, static export) |
| `src/components/` | Map (MapLibre), time control, inspector, 3D scene (Three.js) |
| `src/lib/` | Engines: temporal queries, geometry/CRS, georeferencing, land-cover change, scenarios, export, storage |
| `src/data/` | Sources, features, events, places |
| `public/data/<city>/` | Satellite composites, land-cover rasters, analysis grid, modern footprints |
| `scripts/` | Data pipeline |
| `tests/`, `scripts/geo/test_geo.py` | Tests |
| `docs/` | Methodology, sources, licences, deployment, implementation report |

## Rebuild the data

Needs network access to Microsoft Planetary Computer, the ESA WorldCover and AWS Terrain Tiles buckets, and OpenFreeMap. Results can differ if the upstream archives change.

```bash
python3 scripts/geo/landsat_change.py
python3 scripts/geo/elevation.py
python3 scripts/geo/osm_modern.py
python3 scripts/build-data.py
python3 scripts/build-data-sources-doc.py
```

## Honesty rules the app follows

Each record carries an evidence class (A recorded source, B geographic observation, C reconstruction, D approximation, E speculative future). Missing data is shown as missing. No image is generated and presented as historical.

## Reality Engine (Kota Lama Semarang pilot)

`/reality/` shows a digital twin built in Blender from open data; `/google-3d/` is a separate page that
loads Google's photorealistic 3D map with the visitor's own API key (untested with a key). Google content
never enters the .blend, GLB or renders. Geographic accuracy has not been evaluated.

The page also has study models of Gedung Marba, Stasiun Semarang Tawang and Lawang Sewu (`marba.py`,
`tawang.py`, `lawang.py`, settings in `reality/landmarks.json`). Footprints come from OpenStreetMap; most
heights and all bay counts are estimated from looking at public photographs, which are not reused.

The viewer works from the committed files in `public/reality/`. To rebuild them (Python 3.13):

```bash
python3 -m venv .venv && .venv/bin/pip install -r scripts/reality/requirements.txt
cd scripts/reality
../../.venv/bin/python acquire_authorized_data.py
../../.venv/bin/python prepare_geospatial_data.py
../../.venv/bin/python build_blender_scene.py
../../.venv/bin/python build_landmarks.py marba    # also: tawang, lawang
../../.venv/bin/python render_cycles.py        # CPU, several minutes
../../.venv/bin/python export_glb.py           # after rendering, so the page lists the renders
../../.venv/bin/python studies_manifest.py
../../.venv/bin/python validate_outputs.py
../../.venv/bin/python -m pytest -q .
```

Downloaded inputs (`reality/data/`) and the working .blend (`reality/blender/`) are not committed;
upstream data changes over time, so a rebuild can differ. Evidence and sources: `reality/evidence.json`,
reports in `reality/reports/`.
