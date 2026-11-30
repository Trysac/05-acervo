import { describe, expect, it } from "vitest";
import { AppError, CATALOGS, ERROR_CODES, pickLocale, t } from "../index";

describe("catalogs (R10)", () => {
  it("EN and ES have the same keys", () => {
    expect(Object.keys(CATALOGS.en).sort()).toEqual(Object.keys(CATALOGS.es).sort());
  });

  it("every AppError code is a key in both catalogs", () => {
    for (const code of Object.keys(ERROR_CODES)) {
      expect(CATALOGS.en[code], `en ${code}`).toBeTruthy();
      expect(CATALOGS.es[code], `es ${code}`).toBeTruthy();
    }
  });

  it("placeholders match between EN and ES", () => {
    const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of Object.keys(CATALOGS.en)) {
      expect(holes(CATALOGS.es[key]!), key).toEqual(holes(CATALOGS.en[key]!));
    }
  });
});

describe("t", () => {
  it("returns the message in the asked locale and fills params", () => {
    expect(t("en", "plan.limit_reached", { limit: 5 })).toContain("5 per day");
    expect(t("es", "plan.limit_reached", { limit: 5 })).toContain("5 por día");
  });

  it("throws on an unknown key so a missing message fails tests", () => {
    expect(() => t("es", "nope.missing")).toThrow(/nope\.missing/);
  });
});

describe("pickLocale", () => {
  it.each([
    ["en-US,en;q=0.9", "en"],
    ["es-PE,es;q=0.9,en;q=0.5", "es"],
    ["fr-FR,en;q=0.8", "en"],
    ["fr-FR", "es"],
    ["", "es"],
    [null, "es"],
  ] as const)("%s → %s", (header, want) => {
    expect(pickLocale(header)).toBe(want);
  });
});

describe("AppError", () => {
  it("carries the code, its HTTP status and params", () => {
    const e = new AppError("plan.limit_reached", { limit: 5 });
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe("plan.limit_reached");
    expect(e.status).toBe(402);
    expect(e.params).toEqual({ limit: 5 });
  });
});
