import { describe, expect, it } from "vitest";
import { AppError } from "@acervo/core";
import { parseChatExport } from "@acervo/engine";
import fixture from "../../evals/compras-labelled.json";
import {
  dailyDemand,
  findLeadTimeQuotes,
  parseInventoryCsv,
  parseSalesCsv,
  suggestReplenishment,
  type Item,
} from "../index";

const items = parseInventoryCsv(fixture.inventory);
const sales = parseSalesCsv(fixture.sales);
const quotes = findLeadTimeQuotes(parseChatExport(fixture.chat), items);
const run = () => suggestReplenishment(items, sales, quotes, fixture.today);

const item = (over: Partial<Item>): Item => ({
  rowNo: 2,
  sku: "A",
  product: "Alfa",
  stock: 0,
  supplier: "S",
  leadDays: 0,
  lot: 1,
  ...over,
});

describe("dailyDemand (M3-R2)", () => {
  it("averages the 28 days before today, today excluded, citing rows", () => {
    const d = dailyDemand(sales, fixture.today);
    expect(d.get("ACE-101")).toEqual({ perDay: 2, rows: [2, 4, 6, 8] });
    expect(d.get("FID-505")).toEqual({ perDay: 1, rows: [14] });
    expect(d.get("LEC-606")).toEqual({ perDay: 0.5, rows: [15] });
    expect(d.has("DET-404")).toBe(false);
  });

  it("rounds to cents", () => {
    const s = parseSalesCsv("fecha,sku,cantidad\n2026-11-29,A,10\n");
    expect(dailyDemand(s, "2026-11-30").get("A")?.perDay).toBe(0.36);
  });

  it("rejects an invalid today", () => {
    expect(() => dailyDemand(sales, "2026-13-01")).toThrow(AppError);
  });
});

describe("suggestReplenishment (M3-R4, M3-R5)", () => {
  it("matches the labelled suggestions in order", () => {
    expect(
      run().map(({ sku, urgency, dailyDemand, leadDays, reorderPoint, qty, daysOfCover }) => ({
        sku,
        urgency,
        dailyDemand,
        leadDays,
        reorderPoint,
        qty,
        daysOfCover,
      })),
    ).toEqual(fixture.suggestions);
  });

  it("cites the latest chat quote, or the sheet row, as the lead-time source", () => {
    const [arr, pap, ace] = run();
    expect(arr?.leadSource).toEqual({ kind: "chat", lineNo: 8, messageId: expect.any(String) });
    expect(pap?.leadSource).toEqual({ kind: "sheet", rowNo: 8 });
    expect(ace?.leadSource).toMatchObject({ kind: "chat", lineNo: 2 });
    expect(ace).toMatchObject({
      product: "Aceite Vegetal 900ml",
      supplier: "Distribuidora Kalo",
      stock: 20,
      inventoryRow: 2,
      salesRows: [2, 4, 6, 8],
    });
  });

  it("orders more than one lot and at least one lot", () => {
    const s = parseSalesCsv("fecha,sku,cantidad\n2026-11-29,A,28\n2026-11-29,B,28\n");
    const out = suggestReplenishment(
      [
        item({ sku: "A", stock: 3, leadDays: 0, lot: 1 }),
        item({ sku: "B", rowNo: 3, stock: 17, leadDays: 0, lot: 5 }),
      ],
      s,
      [],
      "2026-11-30",
    );
    // A: rp ceil(1·3) = 3, target ceil(1·17) = 17, 17 − 3 = 14. B: 17 > 3, no suggestion.
    expect(out.map((x) => [x.sku, x.qty, x.urgency])).toEqual([["A", 14, "reorder"]]);
    const at = suggestReplenishment(
      [item({ sku: "A", stock: 17, leadDays: 14, lot: 6 })],
      s,
      [],
      "2026-11-30",
    );
    // rp ceil(1·17) = 17 ≥ 17; target 31 − 17 = 14 → 18 (3 lots).
    expect(at.map((x) => x.qty)).toEqual([18]);
  });

  it("avoids float drift in ceilings", () => {
    // 2 / 28 rounds to 0.07, and 0.07 · 100 is 7.000000000000001 in floats; the point must be 7.
    const s = parseSalesCsv("fecha,sku,cantidad\n2026-11-29,A,2\n");
    expect(dailyDemand(s, "2026-11-30").get("A")?.perDay).toBe(0.07);
    const out = suggestReplenishment(
      [item({ sku: "A", stock: 7, leadDays: 97 })],
      s,
      [],
      "2026-11-30",
    );
    expect(out.map((x) => [x.reorderPoint, x.qty])).toEqual([[7, 1]]);
  });

  it("never suggests a SKU without demand, and ignores unknown SKUs", () => {
    const skus = run().map((x) => x.sku);
    expect(skus).not.toContain("DET-404");
    expect(skus).not.toContain("XYZ-999");
  });
});
