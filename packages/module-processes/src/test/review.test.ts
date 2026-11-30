import { beforeEach, describe, expect, it } from "vitest";
import { AppError, MemoryReviewRepository, PLANS, type Session } from "@acervo/core";
import fixture from "../../evals/procesos-labelled.json";
import { getManual, runProcessesReview, type ProcessesDeps } from "../index";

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
const START = Date.parse("2026-11-30T15:00:00.000Z");
const NOW_ISO = "2026-11-30T16:00:00.000Z";

const chat = (...lines: string[]) => lines.join("\n") + "\n";
const at = (who: string, text: string) => `26/11/2026, 9:00 - ${who}: ${text}`;

let deps: ProcessesDeps;
let ids = 0;
let ticks = 0;

beforeEach(() => {
  ids = 0;
  ticks = 0;
  deps = {
    reviews: new MemoryReviewRepository(),
    now: () => new Date(START + 1000 * ticks++),
    newId: () => `p${++ids}`,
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

describe("runProcessesReview (M4-R5)", () => {
  it("returns the chat's procedures as a live, free processes review", async () => {
    const r = await runProcessesReview(deps, session, { chatText: fixture.chat });
    expect(r).toMatchObject({
      id: "p1",
      tenantId: "t-a",
      module: "processes",
      createdAt: new Date(START).toISOString(),
      source: "live",
      costUsd: 0,
    });
    expect(r.findings.procedures.map((p) => [p.key, p.version, p.status, p.reviewId])).toEqual([
      ["cierre-de-caja", 1, "new", "p1"],
      ["limpieza", 1, "new", "p1"],
      ["recibir-mercaderia", 1, "new", "p1"],
    ]);
    expect(r.counts).toEqual({ procedures: 3, steps: 11, new: 3, updated: 0, untranscribed: 1 });
    expect(await deps.reviews.get("t-a", "p1")).toEqual(r);
    expect(await deps.reviews.get("t-b", "p1")).toBeNull();
  });

  it("versions a review's procedures against the manual before it", async () => {
    await runProcessesReview(deps, session, {
      chatText: chat(at("Rosa", "Procedimiento: limpieza"), "1. Barrer", "2. Trapear"),
    });
    const r = await runProcessesReview(deps, session, {
      chatText: chat(
        at("Rosa", "Procedimiento: limpieza"),
        "1. Barrer",
        "2. Trapear con lejía",
        at("Rosa", "Procedimiento: apertura"),
        "1. Abrir",
      ),
    });
    expect(r.findings.procedures.map((p) => [p.key, p.version, p.status, p.changes])).toEqual([
      ["apertura", 1, "new", { added: ["Abrir"], removed: [] }],
      ["limpieza", 2, "updated", { added: ["Trapear con lejía"], removed: ["Trapear"] }],
    ]);
    expect(r.counts).toMatchObject({ procedures: 2, new: 1, updated: 1 });
  });

  it.each([
    ["an unreadable chat", "hola"],
    ["an empty chat", ""],
  ])("rejects %s with input.invalid and stores nothing", async (_name, chatText) => {
    expect(await code(runProcessesReview(deps, session, { chatText }))).toBe("input.invalid");
    expect(await deps.reviews.list("t-a")).toEqual([]);
  });

  it("accepts a chat without procedures as an empty review", async () => {
    const r = await runProcessesReview(deps, session, { chatText: chat(at("Rosa", "hola")) });
    expect(r.findings.procedures).toEqual([]);
    expect(r.counts).toEqual({ procedures: 0, steps: 0, new: 0, updated: 0, untranscribed: 0 });
  });
});

describe("getManual (M4-R4, R6)", () => {
  it("folds the session tenant's processes reviews and ignores other modules and tenants", async () => {
    await runProcessesReview(deps, session, {
      chatText: chat(at("Rosa", "Procedimiento: limpieza"), "1. Barrer"),
    });
    await deps.reviews.save("t-a", {
      id: "s1",
      tenantId: "t-a",
      module: "sales",
      createdAt: new Date(START).toISOString(),
      source: "live",
      costUsd: 0,
      counts: {},
      findings: {},
    });
    await runProcessesReview(deps, other, {
      chatText: chat(at("Tito", "Procedimiento: apertura"), "1. Abrir"),
    });
    await runProcessesReview(deps, session, {
      chatText: chat(at("Rosa", "Procedimiento: limpieza"), "1. Barrer", "2. Trapear"),
    });

    const manual = await getManual(deps, session);
    expect(manual.map((m) => [m.key, m.version, m.reviewId])).toEqual([["limpieza", 2, "p3"]]);
    expect((await getManual(deps, other)).map((m) => m.key)).toEqual(["apertura"]);
  });

  it("drops a deleted review from the history", async () => {
    await runProcessesReview(deps, session, {
      chatText: chat(at("Rosa", "Procedimiento: limpieza"), "1. Barrer"),
    });
    await runProcessesReview(deps, session, {
      chatText: chat(at("Rosa", "Procedimiento: limpieza"), "1. Barrer", "2. Trapear"),
    });
    expect(await deps.reviews.softDelete("t-b", "p2", NOW_ISO)).toBe(false);
    expect((await getManual(deps, session))[0]!.version).toBe(2);
    await deps.reviews.softDelete("t-a", "p2", NOW_ISO);
    expect((await getManual(deps, session))[0]).toMatchObject({ version: 1, reviewId: "p1" });
    await deps.reviews.softDelete("t-a", "p1", NOW_ISO);
    expect(await getManual(deps, session)).toEqual([]);
  });

  it("never counts against the daily quota", async () => {
    for (let i = 0; i < 20; i++) await getManual(deps, session);
    expect(await deps.reviews.list("t-a")).toEqual([]);
  });

  it("keeps save order with a fixed clock and 10+ saves (C-2)", async () => {
    const fixed: ProcessesDeps = { ...deps, now: () => new Date(START) };
    const pro: Session = { ...session, plan: "pro" };
    for (let i = 1; i <= 12; i++) {
      await runProcessesReview(fixed, pro, {
        chatText: chat(at("Rosa", "Procedimiento: limpieza"), `1. Paso ${i}`),
      });
    }
    expect((await getManual(deps, session))[0]).toMatchObject({
      version: 12,
      status: "updated",
      reviewId: "p12",
      steps: [expect.objectContaining({ text: "Paso 12" })],
    });
  });
});

describe("shared daily plan limit (M4-R7)", () => {
  const limit = PLANS.free.reviewsPerDay;
  const input = { chatText: fixture.chat };

  it("counts other modules' reviews already saved today", async () => {
    for (let i = 0; i < limit; i++) {
      await deps.reviews.save("t-a", {
        id: `s${i}`,
        tenantId: "t-a",
        module: i % 2 === 0 ? "operations" : "purchasing",
        createdAt: new Date(START).toISOString(),
        source: "live",
        costUsd: 0,
        counts: {},
        findings: {},
      });
    }
    expect(await code(runProcessesReview(deps, session, input))).toBe("plan.limit_reached");
  });

  it("concurrent requests never exceed the limit", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: limit + 3 }, () => runProcessesReview(deps, session, input)),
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
