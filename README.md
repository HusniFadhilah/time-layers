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
