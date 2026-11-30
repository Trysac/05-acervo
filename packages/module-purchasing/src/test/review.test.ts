import { beforeEach, describe, expect, it } from "vitest";
import { AppError, MemoryReviewRepository, PLANS, type Session } from "@acervo/core";
import { parseChatExport } from "@acervo/engine";
import fixture from "../../evals/compras-labelled.json";
import {
  findLeadTimeQuotes,
  parseInventoryCsv,
  parseSalesCsv,
  runPurchasingReview,
  suggestReplenishment,
  type PurchasingDeps,
} from "../index";

const session: Session = {
  tenantId: "t-a",
  userId: "u-a",
  locale: "es",
  plan: "free",
  role: "owner",
  areas: [],
};
const NOW = new Date("2026-11-30T15:00:00.000Z");
const input = {
  inventoryCsv: fixture.inventory,
  salesCsv: fixture.sales,
  chatText: fixture.chat,
  today: fixture.today,
};

let deps: PurchasingDeps;
let ids = 0;

beforeEach(() => {
  ids = 0;
  deps = { reviews: new MemoryReviewRepository(), now: () => NOW, newId: () => `p${++ids}` };
});

async function code(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
  } catch (e) {
    return e instanceof AppError ? e.code : "not-app-error";
  }
  return undefined;
}

describe("runPurchasingReview (M3-R7)", () => {
  it("returns quotes and suggestions as a live, free purchasing review", async () => {
    const r = await runPurchasingReview(deps, session, input);
    const items = parseInventoryCsv(fixture.inventory);
    const quotes = findLeadTimeQuotes(parseChatExport(fixture.chat), items);
    const suggestions = suggestReplenishment(
      items,
      parseSalesCsv(fixture.sales),
      quotes,
      fixture.today,
    );
    expect(r).toMatchObject({
      id: "p1",
      tenantId: "t-a",
      module: "purchasing",
      createdAt: NOW.toISOString(),
      source: "live",
      costUsd: 0,
    });
    expect(r.findings).toEqual({ quotes, suggestions });
    expect(r.counts).toEqual({ items: 7, quotes: 6, suggestions: 3, stockouts: 2 });
    expect(await deps.reviews.get("t-a", "p1")).toEqual(r);
    expect(await deps.reviews.get("t-b", "p1")).toBeNull();
  });

  it("defaults today to the UTC date of now()", async () => {
    const { today: _t, ...rest } = input;
    const r = await runPurchasingReview(deps, session, rest);
    expect(r.findings.suggestions.map((s) => s.sku)).toEqual(["ARR-202", "PAP-707", "ACE-101"]);
  });

  it("accepts an empty chat and uses the sheet lead times", async () => {
    const r = await runPurchasingReview(deps, session, { ...input, chatText: "" });
    expect(r.findings.quotes).toEqual([]);
    expect(r.findings.suggestions.every((s) => s.leadSource.kind === "sheet")).toBe(true);
  });

  it.each([
    ["a broken inventory", { ...input, inventoryCsv: "a,b\n1,2\n" }],
    ["a broken sales sheet", { ...input, salesCsv: "a,b\n1,2\n" }],
    ["an unreadable chat", { ...input, chatText: "hola" }],
    ["an invalid today", { ...input, today: "30/11/2026" }],
  ])("rejects %s with input.invalid and stores nothing", async (_name, bad) => {
    expect(await code(runPurchasingReview(deps, session, bad))).toBe("input.invalid");
    expect(await deps.reviews.list("t-a")).toEqual([]);
  });
});

describe("shared daily plan limit (M3-R7)", () => {
  const limit = PLANS.free.reviewsPerDay;

  it("counts other modules' reviews already saved today", async () => {
    for (let i = 0; i < limit; i++) {
      await deps.reviews.save("t-a", {
        id: `s${i}`,
        tenantId: "t-a",
        module: i % 2 === 0 ? "operations" : "sales",
        createdAt: NOW.toISOString(),
        source: "live",
        costUsd: 0,
        counts: {},
        findings: {},
      });
    }
    expect(await code(runPurchasingReview(deps, session, input))).toBe("plan.limit_reached");
  });

  it("concurrent requests never exceed the limit", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: limit + 3 }, () => runPurchasingReview(deps, session, input)),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(limit);
    for (const r of results) {
      if (r.status === "rejected") {
        expect((r.reason as AppError).code).toBe("plan.limit_reached");
        expect((r.reason as AppError).params).toEqual({ limit });
      }
    }
  });
});
