import type { Cs } from "./cesium";
import { sampleTile, sourceTile } from "@/world/lib/terrain";
import type { Pool } from "./pool";
import { tileKey } from "./pool";
import type { GroundStyle } from "@/world/workers/ground";

const N = 65;
/** Globe terrain from Terrarium rasters, over-zoomed below the deepest source level. */
export function terrainProvider(C: Cs, onError: () => void) {
  const scheme = new C.WebMercatorTilingScheme(),
    base = C.TerrainProvider.getEstimatedLevelZeroGeometricErrorForAHeightmap(scheme.ellipsoid, N, scheme.getNumberOfXTilesAtLevel(0));
  const water = new Uint8Array([255]),
    land = new Uint8Array([0]);
  return {
    tilingScheme: scheme,
    hasVertexNormals: false,
    hasWaterMask: true,
    availability: undefined,
    errorEvent: new C.Event(),
    credit: new C.Credit(
      'Terrain: <a href="https://mapterhorn.com/attribution" target="_blank">Mapterhorn</a>, Copernicus DEM GLO-30 © DLR/Airbus, provided under COPERNICUS by the EU and ESA',
      false,
    ),
    getLevelMaximumGeometricError: (l: number) => base / 2 ** l,
    getTileDataAvailable: (_x: number, _y: number, l: number) => l <= 18,
    loadTileDataAvailability: () => undefined,
    requestTileGeometry(x: number, y: number, level: number) {
      return sourceTile(level, x, y).then((t) => {
        const buffer = new Float32Array(N * N);
        let sea = 0;
        if (t) {
          const k = 2 ** (level - t.z),
            ox = x / k - t.x,
            oy = y / k - t.y;
          for (let j = 0; j < N; j++)
            for (let i = 0; i < N; i++) {
              const v = sampleTile(t, ox + i / (N - 1) / k, oy + j / (N - 1) / k);
              buffer[j * N + i] = v;
              if (Math.abs(v) < 0.02) sea++;
            }
        } else onError();
        let mask = land;
        if (sea === N * N) mask = water;
        else if (sea > N * 2 && level > 5) {
          mask = new Uint8Array(4096);
          for (let j = 0; j < 64; j++)
            for (let i = 0; i < 64; i++)
              mask[j * 64 + i] = Math.abs(buffer[j * N + i]) < 0.02 && Math.abs(buffer[(j + 1) * N + i + 1]) < 0.02 ? 255 : 0;
        }
        return new C.HeightmapTerrainData({ buffer, width: N, height: N, waterMask: mask, childTileMask: level >= 18 ? 0 : 15 });
      });
    },
  } as unknown as import("cesium").TerrainProvider;
}

/** Imagery provider whose tiles are painted from vectors in the worker pool. */
export function groundProvider(C: Cs, pool: Pool, style: GroundStyle, enabled: () => boolean) {
  const blank = document.createElement("canvas");
  blank.width = blank.height = 1;
  const scheme = new C.WebMercatorTilingScheme();
  return {
    tileWidth: 512,
    tileHeight: 512,
    minimumLevel: 0,
    maximumLevel: 20,
    tilingScheme: scheme,
    rectangle: scheme.rectangle,
    errorEvent: new C.Event(),
    hasAlphaChannel: true,
    tileDiscardPolicy: undefined,
    proxy: undefined,
    credit: new C.Credit(
      'Vectors: <a href="https://overturemaps.org" target="_blank">Overture Maps Foundation</a>, © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap contributors</a> (ODbL)',
      false,
    ),
    getTileCredits: () => undefined,
    pickFeatures: () => undefined,
    requestImage(x: number, y: number, z: number) {
      if (z < 14 || !enabled()) return Promise.resolve(blank);
      if (pool.pending > 48) return undefined; // Cesium retries later
      const k = 2 ** (z - 14);
      return pool
        .run<ImageBitmap | null>(tileKey(Math.floor(x / k), Math.floor(y / k)), { k: "ground", z, x, y, style })
        .then((b) => b ?? blank)
        .catch(() => blank);
    },
  } as unknown as import("cesium").ImageryProvider;
}

/** The 2017 mosaic is left out: it has no data over Indonesia and much of the world. */
export const S2_YEARS = [2016, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025];
export const s2Url = (y: number) =>
  `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless${y === 2016 ? "" : `-${y}`}_3857/default/g/{z}/{y}/{x}.jpg`;
export const s2Credit = (y: number) =>
  `<a href="https://cloudless.eox.at" target="_blank">Sentinel-2 cloudless ${y}</a> by EOX (modified Copernicus Sentinel data ${y}), ${y === 2016 ? "CC BY 4.0" : "CC BY-NC-SA 4.0"}`;
export const satellite = (C: Cs, y: number) =>
  new C.UrlTemplateImageryProvider({ url: s2Url(y), maximumLevel: 14, credit: new C.Credit(s2Credit(y), false) });
export const settlement = (C: Cs) =>
  new C.WebMapServiceImageryProvider({
    url: "https://geoservice.dlr.de/eoc/land/wms",
    layers: "WSF_Evolution",
    parameters: { format: "image/png", transparent: true },
    tileWidth: 512,
    tileHeight: 512,
    credit: new C.Credit("World Settlement Footprint Evolution © DLR, CC BY 4.0", false),
  });
