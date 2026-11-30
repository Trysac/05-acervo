import { describe, expect, it } from "vitest";
import { AppError } from "@acervo/core";
import fixture from "../../evals/compras-labelled.json";
import { parseInventoryCsv, parseSalesCsv } from "../index";

const INV = "sku,producto,stock,proveedor,plazo_dias,lote\n";
const SALES = "fecha,sku,cantidad\n";

const code = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    return e instanceof AppError ? e.code : "not-app-error";
  }
  return undefined;
};

describe("parseInventoryCsv (M3-R1)", () => {
  it("keeps 1-based row numbers with the header as row 1", () => {
    const items = parseInventoryCsv(fixture.inventory);
    expect(items).toHaveLength(7);
    expect(items[0]).toEqual({
      rowNo: 2,
      sku: "ACE-101",
      product: "Aceite Vegetal 900ml",
      stock: 20,
      supplier: "Distribuidora Kalo",
      leadDays: 5,
      lot: 12,
    });
    expect(items[6]?.rowNo).toBe(8);
  });

  it("accepts the English header in any order, semicolons, CRLF and blank lines", () => {
    const items = parseInventoryCsv(
      "lot;sku;product;supplier;stock;lead_days\r\n4;X-1;Soap;Mora;0;0\r\n\r\n",
    );
    expect(items).toEqual([
      { rowNo: 2, sku: "X-1", product: "Soap", stock: 0, supplier: "Mora", leadDays: 0, lot: 4 },
    ]);
  });

  it.each([
    ["a missing column", "sku,producto,stock,proveedor,plazo_dias\nA,B,1,C,2\n"],
    ["only a header", INV],
    ["a decimal stock", `${INV}A,B,1.5,C,2,1\n`],
    ["a negative stock", `${INV}A,B,-1,C,2,1\n`],
    ["a negative lead time", `${INV}A,B,1,C,-2,1\n`],
    ["a zero lot", `${INV}A,B,1,C,2,0\n`],
    ["an empty sku", `${INV},B,1,C,2,1\n`],
    ["a duplicate sku", `${INV}A,B,1,C,2,1\na,D,1,C,2,1\n`],
  ])("rejects %s with input.invalid", (_label, text) => {
    expect(code(() => parseInventoryCsv(text))).toBe("input.invalid");
  });
});

describe("parseSalesCsv (M3-R1)", () => {
  it("keeps row numbers and every row, known SKU or not", () => {
    const sales = parseSalesCsv(fixture.sales);
    expect(sales[0]).toEqual({ rowNo: 2, date: "2026-11-05", sku: "ACE-101", qty: 14 });
    expect(sales.at(-1)).toEqual({ rowNo: 17, date: "2026-11-20", sku: "XYZ-999", qty: 5 });
  });

  it("accepts the English header and a zero quantity", () => {
    expect(parseSalesCsv("qty,date,sku\n0,2026-11-01,A\n")).toEqual([
      { rowNo: 2, date: "2026-11-01", sku: "A", qty: 0 },
    ]);
  });

  it.each([
    ["a missing column", "fecha,sku\n2026-11-01,A\n"],
    ["only a header", SALES],
    ["an impossible date", `${SALES}2026-02-30,A,1\n`],
    ["a non-ISO date", `${SALES}01/11/2026,A,1\n`],
    ["a decimal quantity", `${SALES}2026-11-01,A,1.5\n`],
    ["an empty sku", `${SALES}2026-11-01,,1\n`],
  ])("rejects %s with input.invalid", (_label, text) => {
    expect(code(() => parseSalesCsv(text))).toBe("input.invalid");
  });
});
