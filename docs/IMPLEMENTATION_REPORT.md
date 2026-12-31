# Implementation report (31 December 2026)

## Completed
- 15 pages in English and Indonesian: home, explore, location, time machine, then and now, lost world, ghost architecture, urban evolution, future layers, stories, georeferencing, collections, community, sources and methodology, about.
- Map with search, coordinates, optional geolocation, feature inspection, time filtering, uncertainty circles, satellite overlay with opacity and attribution.
- Then/now swipe, side-by-side and overlay with satellite composites or the user's own photos, with manual alignment.
- 3D view with terrain, footprints and selectable lost structures, with a 2D fallback.
- Land-cover change with table, charts, map, growth animation (WebM) and CSV/JSON export.
- Four synchronised future scenarios, computed in a Web Worker.
- Story "Semarang Through Time".
- Georeferencing of a user-supplied map (affine/projective, RMSE).
- Local collections and community entries (screening, moderation, removal). Images are exported in story, wide and square formats; GeoJSON and CSV export.

## Data actually available
| Item | Amount |
|---|---|
| Places listed | 50 (10 with historical records, in Semarang, Yogyakarta, Jakarta) |
| Features | 27 (Semarang 12, Yogyakarta 7, Jakarta 8) |
| Events | 26 |
| Sources | 37 |
| Satellite periods | 1990-96, 2004-09, 2014-16, 2024-26 per city |

**Reliability by city**

| City | Common valid area | Agreement with WorldCover | Usable periods |
|---|---|---|---|
| Semarang | 256.7 km² | 0.87 | all four |
| Yogyakarta | 190.6 km² | 0.84 | 2014-16 and 2024-26 only |
| Jakarta | 207.5 km² | 0.95 | 2014-16 and 2024-26 only |

Crops/grass/shrub is the weakest class (in Semarang, only about a third of reference pixels are recovered).

## Executed tests (final run)
| Check | Result |
|---|---|
| TypeScript (`tsc --noEmit`) | clean |
| Vitest + React Testing Library | 37 passed, 0 failed |
| Pytest | 12 passed, 0 failed |
| Production build | succeeded, 17 static pages generated |
| Playwright (Chrome, including a 375 px viewport) | 28 passed, 0 failed |

Browser tests ran in Chrome with software WebGL, with every external host blocked, so they exercise the offline map fallback. The live basemap was checked separately by screenshot.

**Not tested:** physical phones, Safari or Firefox, screen readers, a deployed host, performance budgets.

## Not delivered or partial
- **No historical photographs or historical maps.** None with a confirmed licence could be obtained (Wikimedia Commons rate-limited the requests). Then/now and georeferencing work with satellite data or the user's files.
- No primary archive was consulted. Sources are mostly tertiary; all events are class D.
- No bundled community or oral-history entries.
- Layer ordering exists only between satellite imagery and land cover.
- No NDVI/NDWI map layer; indices are only classifier inputs. No Sentinel-2 series.
- No optional AI assistant.
- Some metadata, method notes and export footers are English only.
- Modern footprints cover only the historic-core window of each city.
- Scenario model is uncalibrated.
- Deployed on Vercel from `main`: https://time-layers-sigma.vercel.app

## Suggested next steps
1. Obtain licensed photographs and maps (KITLV/Leiden, ANRI, Wikimedia Commons), with per-item rights records.
2. Check the dates and positions against primary sources and with local historians.
3. Field-check the land-cover classes and improve the pre-2014 composites.
4. Test on real phones and with assistive technology.

## Views, study models and dated records in the 3D explorer (31 Dec 2026)

- **Share this view**: `/world/?v=lat,lon,height,heading,pitch[&year=YYYY]` reopens the same camera and historical year.
- **Study models**: the Reality page's Marba, Tawang and Lawang Sewu GLBs stand at the OpenStreetMap footprints they were
  modelled from (`src/world/lib/landmarks.ts`), with terrain height at the lowest corner. They load within 2.5 km, only in
  the realistic view, and the streamed block under a loaded model is hidden. Tapping one shows what is documented and what
  is estimated. They are study models, not surveys.
- **Historical year**: markers come from the dated records in `src/data/features.json`. Today's blocks turn grey and are
  labelled as present-day context. A study model is shown in a past year only when its record places it there; Marba has
  no dated record, so it stays a grey block. This is not a reconstruction of the historical city.
