import { describe, expect, it } from "vitest";
import { sheetDelimiter, splitRecords } from "@acervo/engine";
import fixture from "../../evals/preguntas-labelled.json";
import { rulesEngine, type Answer } from "../index";

interface Label {
  question: string;
  status: string;
  kind?: string;
  value?: number;
  rows?: number[];
  reason?: string;
}

const hit = (a: Answer, l: Label): boolean =>
  a.status === "answered"
    ? l.status === "answered" &&
      a.kind === l.kind &&
      a.value === l.value &&
      JSON.stringify(a.citations.map((c) => c.rowNo)) === JSON.stringify(l.rows)
    : l.status === "unanswered" && a.reason === l.reason;

/** M5-R9: labelled questions fixture. */
describe("questions eval (M5-R9)", async () => {
  const labels = fixture.cases as Label[];
  const answers = await Promise.all(
    labels.map(
      async (l) =>
        (
          await rulesEngine.answer({
            question: l.question,
            ledgerCsv: fixture.ledger,
            today: fixture.today,
          })
        ).answer,
    ),
  );

  it("hit rate is at least 0.9", () => {
    const hits = answers.filter((a, i) => hit(a, labels[i]!)).length;
    expect(hits / labels.length).toBeGreaterThanOrEqual(0.9);
  });

  it("citation fidelity is 1.0: every quoted row equals its ledger row", () => {
    const records = splitRecords(fixture.ledger, sheetDelimiter(fixture.ledger));
    const cited = answers.flatMap((a) =>
      a.status === "answered" ? a.citations.map((c, i) => [c, a.rows[i]] as const) : [],
    );
    expect(cited.length).toBeGreaterThan(0);
    for (const [c, row] of cited) {
      expect(c.table).toBe("ledger");
      expect(row).toEqual(records[c.rowNo - 1]);
    }
  });
});
