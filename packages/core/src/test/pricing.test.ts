import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { priceCall } from "../index";

const VENDOR = path.resolve(__dirname, "../vendor/medidor");

/** ADR 0011: Medidor 3010fa1 (v1.0.0), copied unmodified. */
const PINNED: Record<string, string> = {
  "cost.ts": "9e06fb5580cd2797ced08284f1b12aa7f907009024b32d39fc09ccdece4ec981",
  "errors.ts": "2e5c2e5e300aa2ee3cafb8aaa6d993cffb5ab114af04eeea416bc042fc31c077",
  "pricing.json": "df167cb01f55bda92e7e126b71fb6102e3d521d61bd9f7ad8a1f1bee27be3e18",
  "types.ts": "2a783046cb2220c669348c953eace576a689c6ed8fc3b68b27de2a15b253be93",
};

describe("vendored Medidor (ADR 0011)", () => {
  it.each(Object.entries(PINNED))("%s is byte-identical to Medidor 3010fa1", (file, sha) => {
    const bytes = readFileSync(path.join(VENDOR, file));
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(sha);
  });
});

describe("priceCall (M5-R1)", () => {
  const call = { model: "gemini-3.8-flash", tokensIn: 900, tokensOut: 300 };

  it("prices with the dated table row that holds the call time", () => {
    expect(priceCall({ ...call, at: "2026-12-15T10:00:00.000Z" })).toEqual({
      costUsd: 0.0018,
      priced: true,
    });
    expect(priceCall({ ...call, at: new Date("2027-01-02T00:00:00.000Z") })).toEqual({
      costUsd: 0.0036,
      priced: true,
    });
  });

  it("prefers the provider's own cost", () => {
    expect(priceCall({ ...call, at: "2026-12-15T10:00:00.000Z", costUsd: 0.5 })).toEqual({
      costUsd: 0.5,
      priced: true,
    });
  });

  it("costs 0, unpriced, for an unknown model or a time before the table", () => {
    expect(priceCall({ ...call, model: "acervo-rules-1", at: "2026-12-15T10:00:00.000Z" })).toEqual(
      { costUsd: 0, priced: false },
    );
    expect(priceCall({ ...call, at: "2026-11-29T15:00:00.000Z" })).toEqual({
      costUsd: 0,
      priced: false,
    });
  });

  it("rejects usage Medidor rejects", () => {
    expect(() => priceCall({ ...call, tokensIn: -1, at: "2026-12-15T10:00:00.000Z" })).toThrow();
  });
});
