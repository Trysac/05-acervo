import { describe, expect, it } from "vitest";
import { parseChatExport } from "@acervo/engine";
import fixture from "../../evals/procesos-labelled.json";
import { extractProcedures } from "../index";

const pr = (found: string[], labelled: string[]) => {
  const want = new Set(labelled);
  const hits = found.filter((k) => want.has(k)).length;
  return {
    precision: found.length === 0 ? 0 : hits / found.length,
    recall: want.size === 0 ? 1 : hits / want.size,
  };
};

/** M4-R8: labelled processes fixture. */
describe("processes eval (M4-R8)", () => {
  const procedures = extractProcedures(parseChatExport(fixture.chat));

  it("finds exactly the labelled procedure keys", () => {
    expect(procedures.map((p) => p.key)).toEqual(fixture.procedures.map((p) => p.key));
  });

  it("step precision and recall are at least 0.9", () => {
    const { precision, recall } = pr(
      procedures.flatMap((p) => p.steps.map((s) => `${p.key}:${s.lineNo}:${s.text}`)),
      fixture.procedures.flatMap((p) => p.steps.map((s) => `${p.key}:${s.lineNo}:${s.text}`)),
    );
    expect(precision).toBeGreaterThanOrEqual(0.9);
    expect(recall).toBeGreaterThanOrEqual(0.9);
  });

  it("every step quote equals the text of its chat line", () => {
    const lines = fixture.chat.split("\n");
    const steps = procedures.flatMap((p) => p.steps.map((s) => ({ ...s, author: p.author })));
    expect(steps.length).toBeGreaterThan(0);
    for (const s of steps) {
      const line = lines[s.lineNo - 1] ?? "";
      expect(line === s.quote || line.endsWith(` - ${s.author}: ${s.quote}`)).toBe(true);
    }
  });

  it("lists the voice notes left untranscribed", () => {
    expect(procedures.map((p) => p.untranscribed.map((u) => u.lineNo))).toEqual(
      fixture.procedures.map((p) => p.untranscribed),
    );
  });
});
