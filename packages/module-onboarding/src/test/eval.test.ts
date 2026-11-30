import { describe, expect, it } from "vitest";
import { parseChatExport } from "@acervo/engine";
import { buildManual, extractProcedures } from "@acervo/module-processes";
import fixture from "../../evals/incorporacion-labelled.json";
import { answerOnboarding, type OnboardingAnswer } from "../index";

interface Label {
  question: string;
  status: string;
  key?: string;
  cases?: number[];
  reason?: string;
}

const hit = (a: OnboardingAnswer, l: Label): boolean =>
  a.status === "answered"
    ? l.status === "answered" &&
      a.procedure.key === l.key &&
      JSON.stringify(a.cases.map((c) => c.lineNo)) === JSON.stringify(l.cases)
    : l.status === "unanswered" && a.reason === l.reason;

/** M6-R7: labelled onboarding questions fixture. */
describe("onboarding eval (M6-R7)", () => {
  const manual = buildManual([
    {
      reviewId: "p1",
      createdAt: "2026-11-24T15:00:00.000Z",
      procedures: extractProcedures(parseChatExport(fixture.manualChat)),
    },
  ]);
  const team = parseChatExport(fixture.teamChat);
  const labels = fixture.cases as Label[];
  const answers = labels.map((l) => answerOnboarding(l.question, manual, team));

  it("hit rate is at least 0.9", () => {
    const hits = answers.filter((a, i) => hit(a, labels[i]!)).length;
    expect(hits / labels.length).toBeGreaterThanOrEqual(0.9);
  });

  it("citation fidelity is 1.0: every quoted step and case equals its chat line", () => {
    const manualLines = fixture.manualChat.split("\n");
    const byId = new Map(team.map((m) => [m.id, m]));
    const answered = answers.flatMap((a) => (a.status === "answered" ? [a] : []));
    expect(answered.flatMap((a) => a.steps).length).toBeGreaterThan(0);
    expect(answered.flatMap((a) => a.cases).length).toBeGreaterThan(0);
    for (const a of answered) {
      for (const s of a.steps) expect(s.quote).toBe(manualLines[s.lineNo - 1]);
      for (const c of a.cases) {
        const m = byId.get(c.messageId)!;
        expect([c.quote, c.lineNo, c.author]).toEqual([m.text, m.lineNo, m.author]);
      }
    }
  });
});
