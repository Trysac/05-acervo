import en from "./messages/en.json";
import es from "./messages/es.json";

export type Locale = "en" | "es";
export const LOCALES: readonly Locale[] = ["es", "en"];
export const DEFAULT_LOCALE: Locale = "es";
export const CATALOGS: Record<Locale, Record<string, string>> = { en, es };

/** Catalog message for `key`, with `{name}` placeholders filled from `params`. */
export function t(_locale: Locale, _key: string, _params?: Record<string, string | number>): string {
  throw new Error("not implemented");
}

/** First supported language in an `Accept-Language` header, else the default. */
export function pickLocale(_header: string | null | undefined): Locale {
  throw new Error("not implemented");
}
