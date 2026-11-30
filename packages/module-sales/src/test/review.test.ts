import { beforeEach, describe, expect, it } from "vitest";
import {
  AppError,
  MemoryReminderRepository,
  MemoryReviewRepository,
  PLANS,
  type Session,
} from "@acervo/core";
import { parseChatExport } from "@acervo/engine";
import fixture from "../../evals/cobranza-labelled.json";
import {
  draftReminders,
  findDebtors,
  findPaymentPromises,
  parseLedgerCsv,
  runSalesReview,
  type SalesDeps,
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
const input = { chatText: fixture.chat, ledgerCsv: fixture.ledger, today: fixture.today };

let deps: SalesDeps;
let ids = 0;

beforeEach(() => {
  ids = 0;
  deps = {
    reviews: new MemoryReviewRepository(),
    reminders: new MemoryReminderRepository(),
    now: () => NOW,
    newId: () => `s${++ids}`,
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

describe("runSalesReview (M2-R5, M2-R9)", () => {
  it("returns debtors and promises as a live, free sales review", async () => {
    const r = await runSalesReview(deps, session, input);
    const invoices = parseLedgerCsv(fixture.ledger);
    const debtors = findDebtors(invoices, fixture.today);
    const promises = findPaymentPromises(parseChatExport(fixture.chat), invoices, fixture.today);
    expect(r).toMatchObject({
      id: "s1",
      tenantId: "t-a",
      module: "sales",
      createdAt: NOW.toISOString(),
      source: "live",
      costUsd: 0,
    });
    expect(r.findings.debtors).toEqual(debtors);
    expect(r.findings.promises).toEqual(promises);
    expect(r.counts).toEqual({
      debtors: 4,
      promises: 7,
      brokenPromises: 2,
      reminders: 4,
    });
    expect(await deps.reviews.get("t-a", "s1")).toEqual(r);
  });

  it("stores one draft reminder per debtor, tied to the review", async () => {
    const r = await runSalesReview(deps, session, input);
    const drafts = draftReminders(r.findings.debtors, r.findings.promises, "es");
    const stored = await deps.reminders.list("t-a");
    expect(r.findings.reminderIds).toEqual(stored.map((m) => m.id));
    expect(stored).toEqual(
      drafts.map((d, i) => ({
        ...d,
        id: `s${i + 2}`,
        tenantId: "t-a",
        reviewId: "s1",
        createdAt: NOW.toISOString(),
        status: "draft",
      })),
    );
    expect(await deps.reminders.list("t-b")).toEqual([]);
  });

  it("defaults today to the UTC date of now()", async () => {
    const r = await runSalesReview(deps, session, {
      chatText: fixture.chat,
      ledgerCsv: fixture.ledger,
    });
    expect(r.findings.debtors).toEqual(findDebtors(parseLedgerCsv(fixture.ledger), "2026-11-29"));
  });

  it.each([
    ["an unreadable chat", { chatText: "hola", ledgerCsv: fixture.ledger }],
    ["a broken ledger", { chatText: fixture.chat, ledgerCsv: "a,b\n1,2\n" }],
  ])("rejects %s with input.invalid and stores nothing", async (_name, bad) => {
    expect(await code(runSalesReview(deps, session, bad))).toBe("input.invalid");
    expect(await deps.reviews.list("t-a")).toEqual([]);
    expect(await deps.reminders.list("t-a")).toEqual([]);
  });
});

describe("shared daily plan limit (M2-R9)", () => {
  const limit = PLANS.free.reviewsPerDay;

  it("counts operations reviews already saved today", async () => {
    for (let i = 0; i < limit; i++) {
      await deps.reviews.save("t-a", {
        id: `op${i}`,
        tenantId: "t-a",
        module: "operations",
        createdAt: NOW.toISOString(),
        source: "live",
        costUsd: 0,
        counts: {},
        findings: {},
      });
    }
    expect(await code(runSalesReview(deps, session, input))).toBe("plan.limit_reached");
    expect(await deps.reminders.list("t-a")).toEqual([]);
  });

  it("concurrent requests never exceed the limit", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: limit + 3 }, () => runSalesReview(deps, session, input)),
    );
    const ok = results.filter((r) => r.status === "fulfilled").length;
    expect(ok).toBe(limit);
    for (const r of results) {
      if (r.status === "rejected") {
        expect(r.reason).toBeInstanceOf(AppError);
        expect((r.reason as AppError).code).toBe("plan.limit_reached");
        expect((r.reason as AppError).params).toEqual({ limit });
      }
    }
    const reviewIds = new Set((await deps.reviews.list("t-a")).map((r) => r.id));
    for (const m of await deps.reminders.list("t-a")) expect(reviewIds.has(m.reviewId)).toBe(true);
  });
});
