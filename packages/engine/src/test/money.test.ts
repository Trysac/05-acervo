import { describe, expect, it } from "vitest";
import { ledger } from "@/data/ledger";
import { formatSoles, moneyAtRisk, totalAtRisk } from "@/lib/money";

describe("money at risk (R15)", () => {
  const [stockShort, dateConflict, qtyMismatch] = ledger;
  it("prices each kind from the sheet row", () => {
    expect(moneyAtRisk(stockShort!)).toBe((40 - 12) * 8.5);
    expect(moneyAtRisk(dateConflict!)).toBe(60 * 4.2);
    expect(moneyAtRisk(qtyMismatch!)).toBeCloseTo(10 * 24.9);
    expect(totalAtRisk(ledger)).toBeCloseTo(238 + 252 + 249);
  });
  it("shows nothing when the row has no price", () => {
    const { precio: _drop, ...sheet } = stockShort!.sheet;
    expect(moneyAtRisk({ ...stockShort!, sheet })).toBeNull();
    expect(totalAtRisk([{ ...stockShort!, sheet }])).toBeNull();
  });
  it("formats soles for Peru", () => {
    expect(formatSoles(739)).toMatch(/^S\/\s?739\.00$/);
  });
});
