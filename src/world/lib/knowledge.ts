/** Encyclopaedic facts from Wikipedia and Wikidata. Missing statements stay missing. */
import type { Fact } from "./types";
import { geodesic } from "./geo";
export interface Article {
  id: number;
  title: string;
  lon: number;
  lat: number;
  dist: number;
  extract: string;
  url: string;
  thumb?: string;
  qid?: string;
  lang: string;
}
const langFor = (lon: number, lat: number) => (lon > 95 && lon < 141.1 && lat > -11.2 && lat < 6 ? ["id", "en"] : ["en"]);
const cache = new Map<string, Promise<Article[]>>();

async function wiki(url: string) {
  for (let i = 0; i < 2; i++) {
    const r = await fetch(url, { signal: AbortSignal.timeout(9000) });
    if (r.ok) return r.json();
    if (r.status !== 429) throw new Error(`Wikipedia ${r.status}`);
    await new Promise((f) => setTimeout(f, 1500));
  }
  throw new Error("Wikipedia is rate limiting requests. Try again in a minute.");
}

export function nearby(lon: number, lat: number, radius = 1500, limit = 24): Promise<Article[]> {
  const k = `${lon.toFixed(3)}/${lat.toFixed(3)}/${radius}`;
  let p = cache.get(k);
  if (p) return p;
  p = (async () => {
    const seen = new Map<string, Article>();
    let err: unknown,
      ok = 0;
    for (const lang of langFor(lon, lat))
      try {
        const j = await wiki(
          `https://${lang}.wikipedia.org/w/api.php?action=query&generator=geosearch&ggscoord=${lat}|${lon}&ggsradius=${Math.min(10000, radius)}&ggslimit=${limit}&prop=coordinates|pageprops|extracts|pageimages&colimit=50&exintro=1&explaintext=1&exsentences=3&exlimit=max&piprop=thumbnail&pithumbsize=480&pilimit=50&format=json&origin=*`,
        );
        ok++;
        for (const g of Object.values(
          (j.query?.pages ?? {}) as Record<
            string,
            {
              pageid: number;
              title: string;
              coordinates?: { lon: number; lat: number }[];
              extract?: string;
              thumbnail?: { source: string };
              pageprops?: { wikibase_item?: string };
            }
          >,
        )) {
          const c = g.coordinates?.[0];
          if (!c) continue;
          const q = g.pageprops?.wikibase_item,
            key = q ?? `${lang}${g.pageid}`;
          if (seen.has(key)) continue;
          seen.set(key, {
            id: g.pageid,
            title: g.title,
            lon: c.lon,
            lat: c.lat,
            dist: geodesic([lon, lat], [c.lon, c.lat]),
            extract: g.extract ?? "",
            url: `https://${lang}.wikipedia.org/?curid=${g.pageid}`,
            thumb: g.thumbnail?.source,
            qid: q,
            lang,
          });
        }
      } catch (e) {
        err = e;
      }
    if (!ok) throw err;
    return [...seen.values()].sort((a, b) => a.dist - b.dist);
  })();
  cache.set(k, p);
  p.catch(() => cache.delete(k));
  return p;
}

type Claim = {
  rank: string;
  mainsnak: { datavalue?: { value: { id?: string; amount?: string; unit?: string; time?: string; precision?: number } } };
};
/** Documented properties of a Wikidata item. */
export async function documented(qid: string): Promise<Fact[]> {
  const src = "Wikidata",
    j = await wiki(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qid}&props=claims&format=json&origin=*`),
    cl = (j.entities?.[qid]?.claims ?? {}) as Record<string, Claim[]>,
    best = (p: string) => {
      const a = (cl[p] ?? []).filter((c) => c.rank !== "deprecated" && c.mainsnak.datavalue),
        q = a.filter((c) => c.rank === "preferred");
      return (q.length ? q : a).slice(0, 3).map((c) => c.mainsnak.datavalue!.value);
    };
  const refs: [string, string][] = [
      ["P31", "Type"],
      ["P366", "Function"],
      ["P84", "Architect"],
      ["P149", "Style"],
      ["P1435", "Heritage status"],
    ],
    ids = [
      ...new Set(
        refs.flatMap(([p]) =>
          best(p)
            .map((v) => v.id!)
            .filter(Boolean),
        ),
      ),
    ],
    names = new Map<string, string>();
  if (ids.length) {
    const l = await wiki(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${ids.slice(0, 48).join("|")}&props=labels&languages=en|id&format=json&origin=*`,
    );
    for (const [i, e] of Object.entries(l.entities as Record<string, { labels?: Record<string, { value: string }> }>)) {
      const n = e.labels?.en?.value ?? e.labels?.id?.value;
      if (n) names.set(i, n);
    }
  }
  const out: Fact[] = [];
  for (const [p, label] of refs) {
    const v = best(p)
      .map((x) => names.get(x.id!))
      .filter(Boolean);
    if (v.length) out.push({ label, value: v.join(", "), source: src });
  }
  const t = best("P571")[0];
  if (t?.time) {
    const y = t.time.replace(/^\+/, "").slice(0, 4),
      pr = t.precision ?? 9;
    out.push({
      label: "Construction year",
      value: pr >= 9 ? String(+y) : pr === 8 ? `${+y}s` : `${pr === 7 ? "Century around" : "About"} ${+y}`,
      source: src,
    });
  }
  const h = best("P2048")[0];
  if (h?.amount)
    out.push({
      label: "Documented height",
      value: `${+h.amount} ${h.unit?.endsWith("Q3710") ? "ft" : h.unit?.endsWith("Q11573") ? "m" : ""}`.trim(),
      source: src,
    });
  const f = best("P1101")[0];
  if (f?.amount) out.push({ label: "Documented floors", value: String(+f.amount), source: src });
  return out;
}
