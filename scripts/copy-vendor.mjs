// MapLibre GL v6 is ESM-only: its worker must be served as a static file.
import { copyFileSync, cpSync, mkdirSync, rmSync } from "node:fs";
mkdirSync("public/vendor", { recursive: true });
for (const f of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"])
  copyFileSync(`node_modules/maplibre-gl/dist/${f}`, `public/vendor/${f}`);

// CesiumJS (3D World Explorer) ships prebuilt workers and assets, served from /cesium instead of being bundled.
rmSync("public/cesium", { recursive: true, force: true });
for (const d of ["Assets", "ThirdParty", "Widgets", "Workers", "Cesium.js"])
  cpSync(`node_modules/cesium/Build/Cesium/${d}`, `public/cesium/${d}`, { recursive: true });
