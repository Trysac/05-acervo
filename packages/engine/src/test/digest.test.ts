import { describe, expect, it } from "vitest";
import { buildDigest } from "@/lib/digest";
import { ledger } from "@/data/ledger";
import { waLink } from "@/lib/whatsapp";

const base = { items: ledger, promises: 1, overdue: 3, oversold: 0, date: "2026-11-28" };

describe("daily digest (R31)", () => {
  const text = buildDigest(base);
  it("has up to 3 items, each with its chat line and sheet row", () => {
    expect(text).toContain("línea 11");
    expect(text).toContain("fila 2");
    expect((text.match(/^\d\. /gm) ?? []).length).toBeLessThanOrEqual(3);
  });
  it("states counts and S/ at risk, with the date as 'sáb 28/11'", () => {
    expect(text).toContain("sáb 28/11");
    expect(text).toContain("1 promesa abierta");
    expect(text).toContain("3 pedidos vencidos");
    expect(text).toMatch(/S\/\s?\d/);
  });
  it("stays under 1,000 characters even with long summaries", () => {
    const long = ledger.map((c) => ({ ...c, summary: "x".repeat(900) }));
    expect(buildDigest({ ...base, items: long }).length).toBeLessThanOrEqual(1000);
  });
  it("has no exclamation marks or em dashes", () => {
    expect(text).not.toMatch(/[!—]/);
  });
  it("opens wa.me with the text and no phone", () => {
    expect(waLink(text).startsWith("https://wa.me/?text=")).toBe(true);
  });
  it("says so when nothing was found", () => {
    expect(buildDigest({ ...base, items: [], promises: 0, overdue: 0 })).toContain(
      "Sin contradicciones",
    );
  });
});
