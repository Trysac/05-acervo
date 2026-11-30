import { describe, expect, it } from "vitest";
import { parseChatExport } from "@acervo/engine";
import fixture from "../../evals/compras-labelled.json";
import {
  findLeadTimeQuotes,
  parseInventoryCsv,
  parseSalesCsv,
  suggestReplenishment,
} from "../index";

const pr = (found: string[], labelled: string[]) => {
  const want = new Set(labelled);
  const hits = found.filter((k) => want.has(k)).length;
  return {
    precision: found.length === 0 ? 0 : hits / found.length,
    recall: want.size === 0 ? 1 : hits / want.size,
  };
};

/** M3-R8: labelled purchasing fixture. */
describe("purchasing eval (M3-R8)", () => {
  const items = parseInventoryCsv(fixture.inventory);
  const quotes = findLeadTimeQuotes(parseChatExport(fixture.chat), items);
  const suggestions = suggestReplenishment(
    items,
    parseSalesCsv(fixture.sales),
    quotes,
    fixture.today,
  );

  it("lead-time quote precision and recall are at least 0.9", () => {
    const { precision, recall } = pr(
      quotes.map((q) => `${q.lineNo}:${q.sku}:${q.days}`),
      fixture.quotes.map((q) => `${q.lineNo}:${q.sku}:${q.days}`),
    );
    expect(precision).toBeGreaterThanOrEqual(0.9);
    expect(recall).toBeGreaterThanOrEqual(0.9);
  });

  it("every quote equals the text of its chat line", () => {
    const lines = fixture.chat.split("\n");
    expect(quotes.length).toBeGreaterThan(0);
    for (const q of quotes) {
      expect(lines[q.lineNo - 1]?.endsWith(` - ${q.author}: ${q.quote}`)).toBe(true);
    }
  });

  it("suggested SKU precision and recall are at least 0.9", () => {
    const { precision, recall } = pr(
      suggestions.map((s) => s.sku),
      fixture.suggestions.map((s) => s.sku),
    );
    expect(precision).toBeGreaterThanOrEqual(0.9);
    expect(recall).toBeGreaterThanOrEqual(0.9);
  });
});
