import { describe, expect, it } from "vitest";
import { ledger } from "@/data/ledger";
import { buildReport, fallbackText, redTierApprover } from "@/lib/report";

describe("report", () => {
  it("cites chat line and sheet row for every item", () => {
    const md = buildReport({ items: ledger.slice(0, 2), more: ledger.slice(2) });
    for (const c of ledger) {
      expect(md).toContain(`Chat, línea ${c.chat.line}`);
      expect(md).toContain(`Planilla, fila ${c.sheet.row}`);
    }
    expect(md).toContain("# Guardadas para después");
  });
  it("adds the run line only for live results", () => {
    const run = {
      model: "m",
      latencyMs: 4200,
      tokensIn: 10,
      tokensOut: 5,
      promptId: "contradiction-v1",
      promptHash: "abcdef0123456789",
      messages: 20,
      rows: 8,
      pairs: 6,
    };
    expect(buildReport({ items: ledger, more: [], run })).toContain("4.2 s · 10+5 tokens");
    expect(buildReport({ items: ledger, more: [] })).not.toContain("tokens");
  });
  it("explains each fallback in plain Spanish", () => {
    expect(fallbackText("timeout")).toMatch(/30 segundos/);
    expect(fallbackText("schema")).toMatch(/formato/);
    expect(fallbackText("http_500")).toMatch(/no respondió/);
    expect(fallbackText(undefined)).toMatch(/esta vez/);
  });
  it("names the second approver by kind", () => {
    expect(redTierApprover("stock_short")).toMatch(/Finanzas/);
    expect(redTierApprover("date_conflict")).toMatch(/Despacho/);
  });
});
