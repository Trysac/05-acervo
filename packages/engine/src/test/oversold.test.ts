import { describe, expect, it } from "vitest";
import { findOversold, parseSheetCsv } from "@/engine";
import seedStock from "@/data/seed/andina-stock.csv?raw";

const csv = [
  "sku,producto,stock,cliente,pedido,fecha_entrega,precio",
  "ACE-900,Aceite 900ml,50,Bodega Sur,40,2026-11-27,8.50",
  "ACE-900,Aceite 900ml,50,Tienda Rivera,30,2026-11-28,8.50",
  "ARR-1K,Arroz 1kg,100,Los Pinos,60,2026-11-30,4.20",
  "SAL-1K,Sal 1kg,10,Los Pinos,15,2026-11-30,",
  "SAL-1K,Sal 1kg,10,Bodega Sur,5,2026-11-30,",
].join("\n");

describe("oversold SKUs (R29)", () => {
  it("lists a SKU whose summed orders exceed stock, with every row and S/ at risk", () => {
    const out = findOversold(parseSheetCsv(csv));
    const ace = out.find((o) => o.sku === "ACE-900")!;
    expect(ace).toMatchObject({ demand: 70, stock: 50, shortfall: 20, atRisk: 170 });
    expect(ace.rows.map((r) => r.rowNo)).toEqual([2, 3]);
    expect(ace.rows.map((r) => r.client)).toEqual(["Bodega Sur", "Tienda Rivera"]);
  });
  it("skips SKUs within stock or on one row (that is a stock_short item) and gives null money when unpriced", () => {
    const out = findOversold(parseSheetCsv(csv));
    expect(out.map((o) => o.sku)).toEqual(["ACE-900", "SAL-1K"]);
    expect(out[1]).toMatchObject({ shortfall: 10, atRisk: null });
  });
  it("sorts by S/ at risk, unpriced last", () => {
    const out = findOversold(parseSheetCsv(csv));
    expect(out[0]!.sku).toBe("ACE-900");
  });
  it("finds none in the seed sheet", () => {
    expect(findOversold(parseSheetCsv(seedStock))).toEqual([]);
  });
});
