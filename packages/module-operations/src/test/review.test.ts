import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AppError,
  MemoryMeter,
  MemoryReviewRepository,
  PLANS,
  priceCall,
  type Session,
} from "@acervo/core";
import {
  findOpenPromises,
  findOverdue,
  findOversold,
  parseChatExport,
  parseSheetCsv,
  type LlmPort,
} from "@acervo/engine";
import andina from "../../../engine/evals/cases/andina-seed.json";
import {
  DemoLlm,
  evalRecordings,
  OllamaLlm,
  runOperationsReview,
  type OperationsDeps,
} from "../index";

const session: Session = {
  tenantId: "t-a",
  userId: "u-a",
  locale: "es",
  plan: "free",
  role: "owner",
  areas: [],
};
const NOW = new Date("2026-11-29T15:00:00.000Z");
const input = { chatText: andina.chat, sheetCsv: andina.sheet, today: "2026-11-29" };

let deps: OperationsDeps;
let ids = 0;

beforeEach(async () => {
  ids = 0;
  deps = {
    llm: new DemoLlm(await evalRecordings()),
    llmProvider: "demo",
    reviews: new MemoryReviewRepository(),
    meter: new MemoryMeter(),
    now: () => NOW,
    newId: () => `r${++ids}`,
  };
});

describe("runOperationsReview (R5)", () => {
  it("returns cited contradictions plus oversold, overdue and open promises", async () => {
    const r = await runOperationsReview(deps, session, input);
    expect(r.source).toBe("live");
    expect(r.module).toBe("operations");
    expect(r.findings.promptId).toMatch(/^contradiction-v\d$/);
    expect(r.findings.contradictions.length).toBeGreaterThan(0);
    for (const c of r.findings.contradictions) {
      expect(c.chat.lineNo).toBeGreaterThan(0);
      expect(c.sheet.rowNo).toBeGreaterThan(1);
    }
    const msgs = parseChatExport(andina.chat);
    const rows = parseSheetCsv(andina.sheet);
    expect(r.findings.oversold).toEqual(findOversold(rows));
    expect(r.findings.overdue).toEqual(findOverdue(rows, msgs, new Date("2026-11-29T00:00:00")));
    expect(r.findings.openPromises).toEqual(findOpenPromises(msgs));
    expect(r.counts).toEqual({
      contradictions: r.findings.contradictions.length,
      oversold: r.findings.oversold.length,
      overdue: r.findings.overdue.length,
      openPromises: r.findings.openPromises.length,
    });
  });

  it("stores the review under the session tenant only (R3)", async () => {
    const r = await runOperationsReview(deps, session, input);
    expect(r.tenantId).toBe("t-a");
    expect(r.id).toBe("r1");
    expect(r.createdAt).toBe(NOW.toISOString());
    expect(await deps.reviews.get("t-a", r.id)).toEqual(r);
    expect(await deps.reviews.get("t-b", r.id)).toBeNull();
  });

  it("defaults `today` to the UTC date of now()", async () => {
    const r = await runOperationsReview(deps, session, {
      chatText: andina.chat,
      sheetCsv: andina.sheet,
    });
    expect(r.findings.overdue).toEqual(
      findOverdue(
        parseSheetCsv(andina.sheet),
        parseChatExport(andina.chat),
        new Date("2026-11-29T00:00:00"),
      ),
    );
  });
});

describe("metering (R7)", () => {
  it("records one GenAI call with OTel names and puts its cost on the review", async () => {
    const r = await runOperationsReview(deps, session, input);
    const calls = await deps.meter.calls("t-a", "2026-11-29T00:00:00.000Z");
    expect(calls).toHaveLength(1);
    const c = calls[0]!;
    expect(c["gen_ai.provider.name"]).toBe("demo");
    expect(c["gen_ai.operation.name"]).toBe("chat");
    expect(c["gen_ai.request.model"]).toBe("gemini-3.8-flash");
    expect(c["gen_ai.usage.input_tokens"]).toBe(900);
    expect(c["gen_ai.usage.output_tokens"]).toBe(300);
    expect(c["acervo.latency_ms"]).toBe(1200);
    expect(c["acervo.cost_usd"]).toBe(
      priceCall({ model: "gemini-3.8-flash", tokensIn: 900, tokensOut: 300, at: NOW }).costUsd,
    );
    expect(r.costUsd).toBeCloseTo(c["acervo.cost_usd"], 12);
    expect(await deps.meter.calls("t-b", "2026-11-29T00:00:00.000Z")).toEqual([]);
  });

  it("prices the call with the Medidor table at the review time (M5-R1)", async () => {
    deps.now = () => new Date("2026-12-15T10:00:00.000Z");
    const r = await runOperationsReview(deps, session, { ...input, today: "2026-12-15" });
    const [c] = await deps.meter.calls("t-a", "2026-12-15T00:00:00.000Z");
    expect(c!["acervo.cost_usd"]).toBe(0.0018);
    expect(r.costUsd).toBe(0.0018);
  });

  it("prefers the provider's own costUsd when the usage carries one", async () => {
    deps.llm = {
      classify: async () => ({
        text: '{"items":[]}',
        usage: {
          model: "gemini-3.8-flash",
          tokensIn: 10,
          tokensOut: 10,
          latencyMs: 5,
          costUsd: 0.5,
        },
      }),
    };
    const r = await runOperationsReview(deps, session, input);
    expect(r.costUsd).toBe(0.5);
  });

  it("records a zero-cost call for a model without a price", async () => {
    deps.llm = {
      classify: async () => ({
        text: '{"items":[]}',
        usage: { model: "unknown-model", tokensIn: 10, tokensOut: 10, latencyMs: 5 },
      }),
    };
    const r = await runOperationsReview(deps, session, input);
    expect(r.costUsd).toBe(0);
    expect(await deps.meter.calls("t-a", "2026-11-29T00:00:00.000Z")).toHaveLength(1);
  });
});

describe("demo miss (R6)", () => {
  it("returns sample with demo_miss, no contradictions, deterministic findings kept, nothing metered", async () => {
    deps.llm = new DemoLlm({});
    const r = await runOperationsReview(deps, session, input);
    expect(r.source).toBe("sample");
    expect(r.fallbackReason).toBe("demo_miss");
    expect(r.findings.contradictions).toEqual([]);
    expect(r.findings.oversold).toEqual(findOversold(parseSheetCsv(andina.sheet)));
    expect(r.findings.openPromises.length).toBe(
      findOpenPromises(parseChatExport(andina.chat)).length,
    );
    expect(r.costUsd).toBe(0);
    expect(await deps.meter.calls("t-a", "2026-11-29T00:00:00.000Z")).toEqual([]);
  });

  it("keeps the engine's reason for other LLM failures", async () => {
    deps.llm = {
      classify: async () => ({
        text: "not json",
        usage: { model: "gemini-3.8-flash", tokensIn: 1, tokensOut: 1, latencyMs: 1 },
      }),
    };
    const r = await runOperationsReview(deps, session, input);
    expect(r.source).toBe("sample");
    expect(r.fallbackReason).toBe("invalid_json");
  });

  it("reports an adapter's HTTP status as http_<status> and meters nothing (C-4)", async () => {
    deps.llm = new OllamaLlm({
      baseUrl: "http://127.0.0.1:11434",
      model: "m",
      fetch: (async () => new Response("boom", { status: 500 })) as typeof fetch,
    });
    const r = await runOperationsReview(deps, session, input);
    expect(r.source).toBe("sample");
    expect(r.fallbackReason).toBe("http_500");
    expect(await deps.meter.calls("t-a", "2026-11-29T00:00:00.000Z")).toEqual([]);
  });
});

describe("budget (R8)", () => {
  it("lets only one of two concurrent reviews spend the last reserve (S-2)", async () => {
    await deps.meter.record("t-a", {
      ts: "2026-11-29T01:00:00.000Z",
      "gen_ai.provider.name": "demo",
      "gen_ai.operation.name": "chat",
      "gen_ai.request.model": "gemini-3.8-flash",
      "gen_ai.usage.input_tokens": 0,
      "gen_ai.usage.output_tokens": 0,
      "acervo.cost_usd": PLANS.free.aiDailyBudgetUsd - 1.5 * PLANS.free.aiCallReserveUsd,
      "acervo.latency_ms": 0,
    });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const classify = vi.fn<LlmPort["classify"]>(async () => {
      await gate;
      return {
        text: '{"items":[]}',
        usage: { model: "gemini-3.8-flash", tokensIn: 1, tokensOut: 1, latencyMs: 1, costUsd: 0 },
      };
    });
    deps.llm = { classify };
    const both = Promise.all([
      runOperationsReview(deps, session, input),
      runOperationsReview(deps, session, input),
    ]);
    await new Promise((r) => setTimeout(r, 10));
    release();
    const reasons = (await both).map((r) => r.fallbackReason ?? null);
    expect(reasons.filter((x) => x === "budget_exhausted")).toHaveLength(1);
  });

  it("does not call the LLM when today's spend reached the plan budget", async () => {
    await deps.meter.record("t-a", {
      ts: "2026-11-29T01:00:00.000Z",
      "gen_ai.provider.name": "demo",
      "gen_ai.operation.name": "chat",
      "gen_ai.request.model": "gemini-3.8-flash",
      "gen_ai.usage.input_tokens": 0,
      "gen_ai.usage.output_tokens": 0,
      "acervo.cost_usd": PLANS.free.aiDailyBudgetUsd,
      "acervo.latency_ms": 0,
    });
    const classify = vi.fn<LlmPort["classify"]>();
    deps.llm = { classify };
    const r = await runOperationsReview(deps, session, input);
    expect(classify).not.toHaveBeenCalled();
    expect(r.source).toBe("sample");
    expect(r.fallbackReason).toBe("budget_exhausted");
    expect(r.findings.contradictions).toEqual([]);
    expect(r.findings.oversold).toEqual(findOversold(parseSheetCsv(andina.sheet)));
  });

  it("yesterday's spend does not count", async () => {
    await deps.meter.record("t-a", {
      ts: "2026-11-28T23:00:00.000Z",
      "gen_ai.provider.name": "demo",
      "gen_ai.operation.name": "chat",
      "gen_ai.request.model": "gemini-3.8-flash",
      "gen_ai.usage.input_tokens": 0,
      "gen_ai.usage.output_tokens": 0,
      "acervo.cost_usd": 100,
      "acervo.latency_ms": 0,
    });
    expect((await runOperationsReview(deps, session, input)).source).toBe("live");
  });
});

describe("plan limit (R9)", () => {
  it("rejects with plan.limit_reached once reviewsPerDay is reached, deleted reviews included", async () => {
    for (let i = 0; i < PLANS.free.reviewsPerDay; i++)
      await runOperationsReview(deps, session, input);
    await deps.reviews.softDelete("t-a", "r1", NOW.toISOString());
    const err = await runOperationsReview(deps, session, input).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe("plan.limit_reached");
    expect((err as AppError).params).toEqual({ limit: PLANS.free.reviewsPerDay });
  });

  it("concurrent requests cannot exceed reviewsPerDay (atomic check on save)", async () => {
    const limit = PLANS.free.reviewsPerDay;
    const runs = await Promise.allSettled(
      Array.from({ length: limit + 2 }, () => runOperationsReview(deps, session, input)),
    );
    const rejected = runs.filter((r) => r.status === "rejected");
    expect(runs.filter((r) => r.status === "fulfilled")).toHaveLength(limit);
    expect(rejected).toHaveLength(2);
    for (const r of rejected) expect((r.reason as AppError).code).toBe("plan.limit_reached");
    expect(await deps.reviews.countSince("t-a", "2026-11-29T00:00:00.000Z")).toBe(limit);
  });

  it("another tenant's reviews do not use up this tenant's quota", async () => {
    const other: Session = { ...session, tenantId: "t-b", userId: "u-b" };
    for (let i = 0; i < PLANS.free.reviewsPerDay; i++)
      await runOperationsReview(deps, other, input);
    expect((await runOperationsReview(deps, session, input)).tenantId).toBe("t-a");
  });
});

describe("malformed input (R11)", () => {
  it.each([
    ["chat", { chatText: "esto no es un chat", sheetCsv: andina.sheet }],
    ["sheet", { chatText: andina.chat, sheetCsv: "" }],
    ["sheet header only", { chatText: andina.chat, sheetCsv: "sku,producto,stock\n" }],
  ])("rejects a bad %s with input.invalid", async (_what, bad) => {
    const err = await runOperationsReview(deps, session, bad).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe("input.invalid");
    expect(await deps.reviews.list("t-a")).toEqual([]);
  });
});
