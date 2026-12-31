import { ID, PATTERNS } from "./id";

let lang: "en" | "id" = "en";
export const setUiLang = (l: "en" | "id") => {
  lang = l;
};

export function t(s: string): string {
  if (lang === "en") return s;
  const key = s.trim();
  if (!key) return s;
  let out: string | undefined = ID[key];
  if (out === undefined)
    for (const [re, to] of PATTERNS)
      if (re.test(s)) return s.replace(re, to);
  return out === undefined ? s : s.replace(key, () => out!);
}

/** Props that carry visible or spoken text. */
const TEXT = ["title", "placeholder", "aria-label", "label", "note", "alt"] as const;
export function translateProps<P>(props: P): P {
  if (lang === "en" || !props) return props;
  const p = props as Record<string, unknown>;
  let copy: Record<string, unknown> | undefined;
  const set = (k: string, v: unknown) => ((copy ??= { ...p })[k] = v);
  const c = p.children;
  if (typeof c === "string") set("children", t(c));
  else if (Array.isArray(c) && c.some((x) => typeof x === "string")) set("children", c.map((x) => (typeof x === "string" ? t(x) : x)));
  for (const k of TEXT) if (typeof p[k] === "string") set(k, t(p[k] as string));
  if (Array.isArray(p.options))
    set("options", p.options.map((o) => (Array.isArray(o) && typeof o[1] === "string" ? [o[0], t(o[1])] : o)));
  return (copy ?? props) as P;
}

export const currentLang = () => lang;
