import { beforeEach, describe, expect, it } from "vitest";
import { AppError, MemoryReviewRepository, PLANS, type Session } from "@acervo/core";
import { runProcessesReview } from "@acervo/module-processes";
import fixture from "../../evals/incorporacion-labelled.json";
import { runOnboardingReview, type OnboardingDeps } from "../index";

const session: Session = {
  tenantId: "t-a",
  userId: "u-a",
  locale: "es",
  plan: "free",
  role: "owner",
  areas: [],
};
const other: Session = {
  tenantId: "t-b",
  userId: "u-b",
  locale: "es",
  plan: "free",
  role: "owner",
  areas: [],
};
const NOW = new Date("2026-11-30T16:00:00.000Z");
const question = "¿Cómo se hace el cierre de caja?";

let deps: OnboardingDeps;
let ids = 0;

beforeEach(async () => {
  ids = 0;
  deps = {
    reviews: new MemoryReviewRepository(),
    now: () => NOW,
    newId: () => `o${++ids}`,
  };
  await runProcessesReview(deps, session, { chatText: fixture.manualChat });
});

async function code(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
  } catch (e) {
    return e instanceof AppError ? e.code : "not-app-error";
  }
  return undefined;
}

describe("runOnboardingReview (M6-R5)", () => {
  it("answers from the session tenant's manual and saves a live, free onboarding review", async () => {
    const r = await runOnboardingReview(deps, session, { question, chatText: fixture.teamChat });
    expect(r).toMatchObject({
      id: "o2",
      tenantId: "t-a",
      module: "onboarding",
      createdAt: NOW.toISOString(),
      source: "live",
      costUsd: 0,
      counts: { answered: 1, steps: 4, cases: 2 },
    });
    expect(r.findings.question).toBe(question);
    expect(r.findings.answer).toMatchObject({
      status: "answered",
      procedure: { key: "cierre-de-caja", version: 1 },
    });
    expect(await deps.reviews.get("t-a", "o2")).toEqual(r);
    expect(await deps.reviews.get("t-b", "o2")).toBeNull();
  });

  it("without a team chat it still answers, with no cases", async () => {
    const r = await runOnboardingReview(deps, session, { question });
    expect(r.counts).toEqual({ answered: 1, steps: 4, cases: 0 });
  });

  it("never reads another tenant's manual", async () => {
    const r = await runOnboardingReview(deps, other, { question, chatText: fixture.teamChat });
    expect(r.tenantId).toBe("t-b");
    expect(r.findings.answer).toEqual({ status: "unanswered", reason: "no_manual" });
    expect(r.counts).toEqual({ answered: 0, steps: 0, cases: 0 });
  });

  it("counts an unmatched question as a review with nothing cited", async () => {
    const r = await runOnboardingReview(deps, session, { question: "¿Cómo pido vacaciones?" });
    expect(r.findings.answer).toEqual({ status: "unanswered", reason: "no_match" });
    expect(r.counts).toEqual({ answered: 0, steps: 0, cases: 0 });
  });

  it.each([
    ["an empty question", { question: "  " }],
    ["a question over 500 characters", { question: "a".repeat(501) }],
    ["an unreadable team chat", { question, chatText: "hola" }],
    ["an empty team chat", { question, chatText: "" }],
  ])("rejects %s with input.invalid and saves nothing", async (_n, bad) => {
    expect(await code(runOnboardingReview(deps, session, bad))).toBe("input.invalid");
    expect((await deps.reviews.list("t-a")).map((r) => r.module)).toEqual(["processes"]);
  });
});

describe("plan limit (M6-R6)", () => {
  it("shares the daily reviewsPerDay quota and rejects the next one", async () => {
    // The processes review in beforeEach already used one.
    for (let i = 1; i < PLANS.free.reviewsPerDay; i++)
      await runOnboardingReview(deps, session, { question });
    expect(await code(runOnboardingReview(deps, session, { question }))).toBe("plan.limit_reached");
    expect(await code(runOnboardingReview(deps, other, { question }))).toBeUndefined();
  });
});
