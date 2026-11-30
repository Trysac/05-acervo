import en from "./messages/en.json";
import es from "./messages/es.json";

export type Locale = "en" | "es";
export const LOCALES: readonly Locale[] = ["es", "en"];
export const DEFAULT_LOCALE: Locale = "es";
export const CATALOGS: Record<Locale, Record<string, string>> = { en, es };

/** Catalog message for `key`, with `{name}` placeholders filled from `params`. */
export function t(
  locale: Locale,
  key: string,
  params: Record<string, string | number> = {},
): string {
  const msg = CATALOGS[locale][key];
  if (msg === undefined) throw new Error(`missing catalog key: ${key}`);
  return msg.replace(/\{(\w+)\}/g, (hole, name: string) => {
    const v = params[name];
    return v === undefined ? hole : String(v);
  });
}

/** First supported language in an `Accept-Language` header, else the default. */
export function pickLocale(header: string | null | undefined): Locale {
  if (!header) return DEFAULT_LOCALE;
  const ranked = header
    .split(",")
    .map((part, i) => {
      const [tag = "", ...rest] = part.trim().split(";");
      const q = rest.map((r) => r.trim()).find((r) => r.startsWith("q="));
      return {
        lang: tag.trim().toLowerCase().split("-")[0] ?? "",
        q: q ? Number(q.slice(2)) : 1,
        i,
      };
    })
    .filter((x) => x.lang && Number.isFinite(x.q) && x.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  for (const { lang } of ranked) {
    if ((LOCALES as readonly string[]).includes(lang)) return lang as Locale;
  }
  return DEFAULT_LOCALE;
}
