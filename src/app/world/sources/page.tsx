"use client";
import { Page, useTr } from "@/components/ui";

const D: { name: string; use: string; lic: string; url: string }[] = [
  {
    name: "Overture Maps Foundation",
    use: "Building footprints, roads, water, land cover, places. Read live from the current monthly release; Semarang uses a stored snapshot.",
    lic: "ODbL for OpenStreetMap-derived layers, CDLA-Permissive 2.0 for places, CC BY 4.0 for land cover",
    url: "https://docs.overturemaps.org/attribution/",
  },
  {
    name: "OpenStreetMap contributors",
    use: "Original source of most footprints and all roads. Search uses Nominatim.",
    lic: "ODbL 1.0",
    url: "https://www.openstreetmap.org/copyright",
  },
  {
    name: "Google Open Buildings 2.5D Temporal",
    use: "Estimated heights and yearly detection of buildings, 2016–2023, in Semarang.",
    lic: "CC BY 4.0",
    url: "https://sites.research.google/gr/open-buildings/temporal/",
  },
  {
    name: "Meta and WRI Global Canopy Height",
    use: "Positions and heights of detected trees in Semarang.",
    lic: "CC BY 4.0",
    url: "https://registry.opendata.aws/dataforgood-fb-forests/",
  },
  {
    name: "Copernicus DEM GLO-30",
    use: "Terrain, streamed through Mapterhorn. In Semarang, buildings and trees were filtered out to estimate bare ground.",
    lic: "Free licence. © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided under COPERNICUS by the European Union and ESA; all rights reserved",
    url: "https://dataspace.copernicus.eu/",
  },
  {
    name: "Sentinel-2 cloudless by EOX",
    use: "Yearly satellite mosaics, 10 m.",
    lic: "2016: CC BY 4.0. From 2018: CC BY-NC-SA 4.0, so commercial use needs a licence from EOX",
    url: "https://cloudless.eox.at",
  },
  {
    name: "World Settlement Footprint Evolution, DLR",
    use: "Settlement growth layer, 1985–2015.",
    lic: "CC BY 4.0",
    url: "https://geoservice.dlr.de/web/maps/eoc:wsfevolution",
  },
  {
    name: "OpenAerialMap",
    use: "Drone and aerial photos where contributors have shared them.",
    lic: "CC BY 4.0 unless the image says otherwise",
    url: "https://openaerialmap.org",
  },
  {
    name: "Wikipedia and Wikidata",
    use: "Landmark descriptions, photos and documented facts.",
    lic: "Text CC BY-SA 4.0, Wikidata CC0, photos as stated on their pages",
    url: "https://www.wikidata.org/wiki/Wikidata:Licensing",
  },
  {
    name: "OSRM",
    use: "Road routes on OpenStreetMap data, from the public demo servers.",
    lic: "ODbL data, fair-use service",
    url: "https://project-osrm.org",
  },
  {
    name: "Open-Meteo",
    use: "Current weather from numerical models.",
    lic: "CC BY 4.0, free for non-commercial use",
    url: "https://open-meteo.com",
  },
  {
    name: "Panoramax and Mapillary",
    use: "Street-level photos near a selected point. Mapillary only when the server has a token.",
    lic: "As stated per photo; Mapillary images CC BY-SA 4.0",
    url: "https://panoramax.fr",
  },
  {
    name: "Google Photorealistic 3D Tiles",
    use: "Optional, with your own key. Streamed only: never stored, extracted or measured.",
    lic: "Google Maps Platform terms",
    url: "https://developers.google.com/maps/documentation/tile/policies",
  },
  { name: "CesiumJS", use: "3D globe and rendering engine.", lic: "Apache 2.0", url: "https://cesium.com/platform/cesiumjs/" },
];
export default function WorldSources() {
  const { tr } = useTr();
  return (
    <Page
      title={tr("3D World Explorer: data and licences", "Penjelajah Dunia 3D: data dan lisensi")}
      intro={tr(
        "Shapes and positions come from these sources. Windows, wall colours, roof forms, lane markings and tree crowns are drawn by the application for appearance.",
        "Bentuk dan posisi berasal dari sumber-sumber ini. Jendela, warna dinding, bentuk atap, marka jalan, dan tajuk pohon digambar aplikasi untuk tampilan.",
      )}
    >
      <p className="mb-3">
        <a className="btn" href="/world/">{tr("Open the 3D explorer", "Buka penjelajah 3D")}</a>
      </p>
      <ul className="grid gap-2">
        {D.map((d) => (
          <li key={d.name} className="card">
            <a className="underline" href={d.url} target="_blank" rel="noreferrer">
              {d.name}
            </a>
            <p className="note" lang="en">{d.use}</p>
            <p className="note" lang="en">{d.lic}</p>
          </li>
        ))}
      </ul>
      <p className="note mt-4">
        {tr(
          "Some of these services are free for non-commercial use only. Check the EOX and Open-Meteo terms before using this site commercially.",
          "Sebagian layanan ini gratis hanya untuk pemakaian nonkomersial. Periksa ketentuan EOX dan Open-Meteo sebelum memakai situs ini secara komersial.",
        )}
      </p>
    </Page>
  );
}
