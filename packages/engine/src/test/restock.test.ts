import { describe, expect, it } from "vitest";
import { restockForItem, restockForOversold } from "@/lib/restock";
import { ledger } from "@/data/ledger";

describe("restock suggestion (R35)", () => {
  it("suggests the shortfall of a stock_short item, citing the row, as a gris draft", () => {
    const item = ledger.find((c) => c.kind === "stock_short")!;
    const s = restockForItem(item)!;
    expect(s.text).toBe("Reponer 28 de Aceite Vegetal 900ml");
    expect(s.row).toBe(2);
    expect(s.tier).toBe("gris");
  });
  it("is null for kinds that are not a stock gap", () => {
    const other = { ...ledger[0]!, kind: "date_conflict" as const };
    expect(restockForItem(other)).toBeNull();
  });
  it("is null when stock covers the order", () => {
    const item = {
      ...ledger[0]!,
      kind: "stock_short" as const,
      sheet: { ...ledger[0]!.sheet, stock: 99 },
    };
    expect(restockForItem(item)).toBeNull();
  });
  it("suggests the shortfall of an oversold SKU, citing the first row", () => {
    const s = restockForOversold({
      sku: "A",
      product: "Aceite",
      demand: 70,
      stock: 50,
      shortfall: 20,
      atRisk: 170,
      rows: [
        { rowNo: 2, ordered: 40 },
        { rowNo: 3, ordered: 30 },
      ],
    });
    expect(s).toMatchObject({ text: "Reponer 20 de Aceite", row: 2, tier: "gris" });
  });
});
