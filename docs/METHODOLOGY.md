# Methodology

## Evidence classes
| Class | Meaning here |
|---|---|
| A | Stated by an official or scholarly source that was consulted. Not cross-checked against primary archives. |
| B | Present-day or satellite geographic observation (OpenStreetMap, Landsat). |
| C | Reconstruction from evidence. |
| D | Approximation, including facts that rest on tertiary sources or journalism. |
| E | Conditional scenario about the future. |

Record and location are classed separately for each feature.

## Temporal model
A feature has a start date, an optional end date, a precision (day, year, circa, decade, century, unknown) and the last year a source documents it. Precision widens into a tolerance: circa/decade ±5 years, century ±50, unknown ±25. A query returns *present*, *possible*, *absent* or *undocumented*. Past the last documented year with no recorded end, the answer is *undocumented*, not *present*. New versions are appended; earlier ones are kept (`src/lib/temporal.ts`).

## Coordinates
Features are stored in WGS 84 (EPSG:4326). Where OpenStreetMap has the object, its position is used (B); otherwise the position is approximate (D) and drawn with an uncertainty circle. Areas on rasters are counted on a 30 m UTM grid (EPSG:32749 for Semarang and Yogyakarta, 32748 for Jakarta).

## Land-cover change (`scripts/geo/landsat_change.py`)
1. Landsat 5/8/9 Collection 2 Level-2, May-October, Tier 1, scene cloud under 40%, at most 8 scenes per period. Landsat 7 and 1991-92 are excluded.
2. Cloud, shadow and cirrus are masked with QA_PIXEL; the median is taken per pixel.
3. Each composite is radiometrically normalised to a 2020-2022 composite using stable pixels, to reduce differences between sensors and atmospheres.
4. A random forest (80 trees, seed 42) is trained on ESA WorldCover 2021 with four classes: water, tree cover, crops/grass/shrub, built or bare. Inputs are five bands and three normalised differences (vegetation and water/built indices).
5. Agreement is measured on spatially separated 2 km blocks. This is agreement with another satellite product, not field accuracy, and it was not measured for the older periods.
6. Only pixels valid in all four periods are counted. ΔA = A₂ − A₁ and R = ΔA / A₁ × 100; R is reported as undefined when A₁ = 0.
7. A composite whose normalisation gain falls outside 0.7-1.35 is flagged unreliable and the app warns about it.

## Georeferencing (`src/lib/georef.ts`)
Least-squares affine (3 or more points) or projective (4 or more). Residuals and RMSE are in metres. RMSE is not reported when the points only just determine the transform. A small RMSE describes fit at the control points, not accuracy everywhere.

## 3D
Terrain comes from a surface model sampled at 60 m; it includes buildings and canopy and has artefacts, including false negative heights. Modern footprints are OpenStreetMap; missing heights are assumed. Volumes for lost structures are approximate or speculative and labelled so. No dimension is presented as surveyed.

## Future scenarios (`src/lib/scenario.ts`)
A seeded cellular automaton on the 60 m grid converts tree or open cells next to built land, up to a development budget. Four presets vary tree protection, transit weighting, a heritage buffer and flood avoidance. Water level uses a connected "bathtub" model on the surface model.

**The model is not calibrated or validated.** The default development rate is an adjustable assumption. These are conditional scenarios, not forecasts, and the flood layer must not be used for risk decisions. In Semarang the transit and heritage presets differ little from the baseline; the app says so.
