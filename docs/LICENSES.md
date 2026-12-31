# Licensing and attribution

## Data
| Data | Used for | Terms | Attribution |
|---|---|---|---|
| OpenStreetMap | Positions, footprints (`modern.geojson`, `scripts/osm-footprints.json`) | ODbL 1.0 (share-alike applies to derived databases) | © OpenStreetMap contributors |
| OpenFreeMap / OpenMapTiles | Live basemap, footprint extraction | Free public instance; data ODbL | OpenFreeMap © OpenMapTiles Data from OpenStreetMap |
| Landsat C2 L2 | Composites and classes | Public domain | Landsat data courtesy of the U.S. Geological Survey |
| ESA WorldCover 2021 v200 | Classifier labels | CC BY 4.0 | © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium |
| AWS Terrain Tiles | Elevation | Open; per underlying DEM ([details](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)) | Terrain Tiles: SRTM courtesy of USGS |
| Wikipedia | Facts only, no article text | CC BY-SA 4.0 | Per article in `DATA_SOURCES.md` |
| Official pages, journalism, scholarly works | Facts only, cited | Their publishers' terms | Per entry in `DATA_SOURCES.md` |

Public availability does not by itself permit reuse. Check terms again before redistributing or using this commercially.

## Services at run time
- OpenFreeMap tiles load when a map is shown. If unreachable, the app falls back to its local layers.
- Nominatim is called only when a user presses the OpenStreetMap search button. Follow its [usage policy](https://operations.osmfoundation.org/policies/nominatim/); heavy traffic needs your own geocoder.

## Software
MapLibre GL JS (BSD-3-Clause); Three.js, Next.js, React, proj4js, Turf, Tailwind CSS (MIT). Fonts Inter, Playfair Display and JetBrains Mono (SIL OFL 1.1). Run `npm ls` for the full dependency tree.

No licence has been chosen for this project's own code; that is the owner's decision.
