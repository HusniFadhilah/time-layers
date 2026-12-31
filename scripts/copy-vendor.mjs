// MapLibre GL v6 is ESM-only: its worker must be served as a static file.
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("public/vendor", { recursive: true });
for (const f of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"])
  copyFileSync(`node_modules/maplibre-gl/dist/${f}`, `public/vendor/${f}`);
