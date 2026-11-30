import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError, MemoryMeter, MemoryReviewRepository, PLANS, type Session } from "@acervo/core";
import fixture from "../../evals/preguntas-labelled.json";
import {
  rulesEngine,
  runQuestionsReview,
  type QuestionEnginePort,
  type QuestionsDeps,
} from "../index";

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
const NOW = new Date("2026-12-15T10:00:00.000Z");
const input = {
  question: "¿Cuánto nos debe Bodega Sur?",
  ledgerCsv: fixture.ledger,
  today: "2026-11-30",
};

let deps: QuestionsDeps;
let ids = 0;

beforeEach(() => {
  ids = 0;
  deps = {
    engine: rulesEngine,
    reviews: new MemoryReviewRepository(),
    meter: new MemoryMeter(),
    now: () => NOW,
    newId: () => `q${++ids}`,
  };
});

async function code(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
  } catch (e) {
    return e instanceof AppError ? e.code : "not-app-error";
  }
  return undefined;
}

describe("runQuestionsReview (M5-R7)", () => {
  it("saves the cited answer as a live questions review for the session tenant", async () => {
    const r = await runQuestionsReview(deps, session, input);
    expect(r).toMatchObject({
      id: "q1",
      tenantId: "t-a",
      module: "questions",
      createdAt: NOW.toISOString(),
      source: "live",
      costUsd: 0,
      counts: { answered: 1, citations: 2 },
    });
    expect(r.findings.question).toBe(input.question);
    expect(r.findings.answer).toMatchObject({ status: "answered", kind: "balance", value: 1050.5 });
    expect(await deps.reviews.get("t-a", "q1")).toEqual(r);
    expect(await deps.reviews.get("t-b", "q1")).toBeNull();
  });

  it("counts an unanswered question as a review with no citations", async () => {
    const r = await runQuestionsReview(deps, session, {
      ...input,
      question: "¿Quién es nuestro mejor cliente?",
    });
    expect(r.findings.answer).toEqual({ status: "unanswered", reason: "unsupported_question" });
    expect(r.counts).toEqual({ answered: 0, citations: 0 });
  });

  it("records each engine call on the meter with the Medidor price at the call time", async () => {
    const engine: QuestionEnginePort = {
      answer: async (req) => ({
        answer: (await rulesEngine.answer(req)).answer,
        usage: {
          provider: "gcp.gemini",
          model: "gemini-3.8-flash",
          tokensIn: 900,
          tokensOut: 300,
          latencyMs: 42,
        },
      }),
    };
    deps.engine = engine;
    const r = await runQuestionsReview(deps, session, input);
    expect(r.costUsd).toBe(0.0018);
    const calls = await deps.meter.calls("t-a", "1970-01-01T00:00:00.000Z");
    expect(calls).toEqual([
      {
        ts: NOW.toISOString(),
        "gen_ai.provider.name": "gcp.gemini",
        "gen_ai.operation.name": "chat",
        "gen_ai.request.model": "gemini-3.8-flash",
        "gen_ai.usage.input_tokens": 900,
        "gen_ai.usage.output_tokens": 300,
        "acervo.cost_usd": 0.0018,
        "acervo.latency_ms": 42,
      },
    ]);
    expect(await deps.meter.calls("t-b", "1970-01-01T00:00:00.000Z")).toEqual([]);
  });

  it("records the free rules call at 0 USD", async () => {
    await runQuestionsReview(deps, session, input);
    const calls = await deps.meter.calls("t-a", "1970-01-01T00:00:00.000Z");
    expect(calls.map((c) => [c["gen_ai.provider.name"], c["acervo.cost_usd"]])).toEqual([
      ["rules", 0],
    ]);
  });

  it("does not call the engine once today's AI budget is spent", async () => {
    await deps.meter.record("t-a", {
      ts: NOW.toISOString(),
      "gen_ai.provider.name": "gcp.gemini",
      "gen_ai.operation.name": "chat",
      "gen_ai.request.model": "gemini-3.8-flash",
      "gen_ai.usage.input_tokens": 1,
      "gen_ai.usage.output_tokens": 1,
      "acervo.cost_usd": PLANS.free.aiDailyBudgetUsd,
      "acervo.latency_ms": 1,
    });
    const answer = vi.fn(rulesEngine.answer);
    deps.engine = { answer };
    const r = await runQuestionsReview(deps, session, input);
    expect(answer).not.toHaveBeenCalled();
    expect(r.findings.answer).toEqual({ status: "unanswered", reason: "budget_exhausted" });
    expect(r.costUsd).toBe(0);
    expect(await deps.meter.calls("t-a", "1970-01-01T00:00:00.000Z")).toHaveLength(1);
    // Another tenant's budget is untouched.
    const b = await runQuestionsReview(deps, other, input);
    expect(b.findings.answer.status).toBe("answered");
    expect(answer).toHaveBeenCalledTimes(1);
  });

  it("defaults today to the UTC date of now()", async () => {
    const { today: _t, ...rest } = input;
    const r = await runQuestionsReview(deps, session, {
      ...rest,
      question: "¿Cuántas facturas emitimos en diciembre?",
    });
    expect(r.findings.answer).toMatchObject({ status: "answered", value: 0 });
    if (r.findings.answer.status === "answered") {
      expect(r.findings.answer.sql).toContain("'2026-12-01' AND '2026-12-31'");
    }
  });

  it.each([
    ["an empty question", { ...input, question: "  " }],
    ["a question over 500 characters", { ...input, question: "a".repeat(501) }],
    ["an invalid today", { ...input, today: "2026-02-30" }],
    ["an unreadable ledger", { ...input, ledgerCsv: "hola" }],
  ])("rejects %s with input.invalid and saves nothing", async (_n, bad) => {
    expect(await code(runQuestionsReview(deps, session, bad))).toBe("input.invalid");
    expect(await deps.reviews.list("t-a")).toEqual([]);
  });
});

describe("plan limit (M5-R8)", () => {
  it("shares the daily reviewsPerDay quota and rejects the next one", async () => {
    for (let i = 0; i < PLANS.free.reviewsPerDay; i++)
      await runQuestionsReview(deps, session, input);
    expect(await code(runQuestionsReview(deps, session, input))).toBe("plan.limit_reached");
    expect(await code(runQuestionsReview(deps, other, input))).toBeUndefined();
  });
});
