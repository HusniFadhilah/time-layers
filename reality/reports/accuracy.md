# Accuracy report, Kota Lama pilot (2026-12-31)

**Geographic accuracy has not been evaluated.** No independent, authorised control points, survey drawings or LiDAR were available, so no horizontal or vertical RMSE against the ground can be stated.

## What was measured

| Check | Result | What it means |
|---|---|---|
| Footprint vertices in .blend vs source coordinates | RMSE 0.0004 m, max 0.0007 m, 5471 vertices | The pipeline preserves the source; says nothing about the source's own error |
| Copernicus GLO-30 vs SRTM, 540 cells | mean -3.22 m, RMSE 4.39 m, 95th percentile 8.22 m | Agreement of two global surface models with different datums |
| Terrain extent, .blend vs re-imported GLB | LOD0 0.0 m | Export keeps metric scale |
| Footprint pairs overlapping by more than 2 m2 | 0 | Source topology, not corrected |

## Not independent, so not a validation
The church wall height (9.19 m), tower shaft (10.65 m) and door and window sizes are **inputs** taken from the 2015 total-station survey. Comparing the model with them would be circular. The paper does not state where each distance starts and ends; our reading (eaves, tower shaft) is an assumption.

## Terrain
Heights come from a 30 m surface model. Cells mostly covered by roofs were excluded and the rest interpolated on a 10 m grid. Kota Lama is nearly flat and floods; differences of a metre or more are within the noise of this data. No vertical exaggeration.

## Needed for a real accuracy figure
RTK/total-station control points with stated datum, or an authorised survey or LiDAR of the area.
