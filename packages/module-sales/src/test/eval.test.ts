import { describe, expect, it } from "vitest";
import { parseChatExport } from "@acervo/engine";
import fixture from "../../evals/cobranza-labelled.json";
import { findPaymentPromises, parseLedgerCsv } from "../index";

/** M2-R10: labelled collections fixture; precision and recall ≥ 0.9, citation fidelity 1.0. */
describe("promise eval (M2-R10)", () => {
  const found = findPaymentPromises(
    parseChatExport(fixture.chat),
    parseLedgerCsv(fixture.ledger),
    fixture.today,
  );
  const labelled = new Set(fixture.promises.map((p) => p.lineNo));
  const hits = found.filter((p) => labelled.has(p.lineNo)).length;

  it("precision and recall are at least 0.9", () => {
    const precision = found.length === 0 ? 0 : hits / found.length;
    const recall = hits / labelled.size;
    expect(precision).toBeGreaterThanOrEqual(0.9);
    expect(recall).toBeGreaterThanOrEqual(0.9);
  });

  it("every quote equals the text of its chat line", () => {
    const lines = fixture.chat.split("\n");
    expect(found.length).toBeGreaterThan(0);
    for (const p of found) {
      expect(lines[p.lineNo - 1]?.endsWith(` - ${p.author}: ${p.quote}`)).toBe(true);
    }
  });
});
