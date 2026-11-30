import { beforeEach, describe, expect, it } from "vitest";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import {
  CATALOGS,
  FakeAuth,
  MemoryMeter,
  MemoryReminderRepository,
  MemoryReviewRepository,
  migrate,
  PLANS,
} from "@acervo/core";
import { MIGRATIONS_DIR, nodeSqlite, readMigrations } from "@acervo/core/node";
import { DemoLlm, evalRecordings } from "@acervo/module-operations";
import { rulesEngine } from "@acervo/module-questions";
import preguntas from "../../../../packages/module-questions/evals/preguntas-labelled.json";
import procesos from "../../../../packages/module-processes/evals/procesos-labelled.json";
import openapi from "../../../../contracts/openapi.json";
import { fakeAuth, sqlDeps } from "../deps";
import { handle, type ApiDeps, type FullApiDeps } from "../index";

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ ...openapi, $id: "openapi" });

function expectSchema(name: string, body: unknown): void {
  const validate = ajv.getSchema(`openapi#/components/schemas/${name}`);
  if (!validate) throw new Error(`schema ${name} missing`);
  const ok = validate(body);
  expect(validate.errors ?? [], `${name}: ${JSON.stringify(validate.errors)}`).toEqual([]);
  expect(ok).toBe(true);
}

const NOW = new Date("2026-11-30T15:00:00.000Z");
const DAY = "2026-11-30T00:00:00.000Z";
const BASE = "http://127.0.0.1:10500";
const QUESTIONS = "/v1/questions/reviews";
const PROCESSES = "/v1/processes/reviews";
const body = {
  question: "¿Cuánto le vendimos a Bodega Sur en octubre?",
  ledgerCsv: preguntas.ledger,
  today: preguntas.today,
};
const procBody = { chatText: procesos.chat };
const USERS = {
  "tok-a": { userId: "u-a", tenantId: "t-a" },
  "tok-b": { userId: "u-b", tenantId: "t-b" },
};
const TENANTS = {
  "t-a": { id: "t-a", plan: "free" as const, locale: "es" as const },
  "t-b": { id: "t-b", plan: "pro" as const, locale: "en" as const },
};

let deps: ApiDeps;
let full: FullApiDeps;
let ids = 0;

beforeEach(async () => {
  ids = 0;
  const reviews = new MemoryReviewRepository();
  const meter = new MemoryMeter();
  const now = () => NOW;
  const newId = () => `r${++ids}`;
  full = {
    auth: new FakeAuth(USERS, TENANTS),
    operations: {
      llm: new DemoLlm(await evalRecordings()),
      llmProvider: "demo",
      reviews,
      meter,
      now,
      newId,
    },
    sales: { reviews, reminders: new MemoryReminderRepository(), now, newId },
    purchasing: { reviews, now, newId },
    processes: { reviews, now, newId },
    questions: { engine: rulesEngine, reviews, meter, now, newId },
    onboarding: { reviews, now, newId },
  };
  deps = full;
});

function call(
  method: string,
  path: string,
  opts: { token?: string; json?: unknown; raw?: string } = {},
): Promise<Response> {
  const headers: Record<string, string> = {};
  if (opts.token) headers["authorization"] = `Bearer ${opts.token}`;
  let payload: string | undefined;
  if (opts.json !== undefined || opts.raw !== undefined) {
    headers["content-type"] = "application/json";
    payload = opts.raw ?? JSON.stringify(opts.json);
  }
  return handle(new Request(BASE + path, { method, headers, body: payload ?? null }), deps);
}

async function expectError(
  res: Response,
  status: number,
  code: string,
  locale: "en" | "es",
): Promise<void> {
  expect(res.status).toBe(status);
  const b = await res.json();
  expectSchema("Error", b);
  expect(b.error.code).toBe(code);
  expect(b.error.message).toBe(
    (CATALOGS[locale] as Record<string, string>)[code]?.replace("{limit}", "5"),
  );
}

describe("questions reviews (M5-R8)", () => {
  it("answers for the session tenant and ignores tenantId in body and query", async () => {
    const res = await call("POST", `${QUESTIONS}?tenantId=t-b`, {
      token: "tok-a",
      json: { ...body, tenantId: "t-b" },
    });
    expect(res.status).toBe(201);
    const r = await res.json();
    expectSchema("QuestionsReview", r);
    expect(r).toMatchObject({ id: "r1", module: "questions", source: "live", costUsd: 0 });
    expect(r.counts).toEqual({ answered: 1, citations: 2 });
    expect(r.findings).toMatchObject({
      question: body.question,
      answer: { status: "answered", kind: "sales", value: 2050.5 },
    });
    expect(r).not.toHaveProperty("tenantId");
    expect(await full.questions.reviews.get("t-b", "r1")).toBeNull();
    expect(await full.questions.reviews.get("t-a", "r1")).not.toBeNull();
  });

  it("an unanswered question is still a 201 review", async () => {
    const res = await call("POST", QUESTIONS, {
      token: "tok-b",
      json: { ...body, question: "¿Quién es nuestro mejor cliente?" },
    });
    expect(res.status).toBe(201);
    const r = await res.json();
    expectSchema("QuestionsReview", r);
    expect(r.findings.answer).toEqual({ status: "unanswered", reason: "unsupported_question" });
  });

  it("lists, gets and deletes only the session tenant's questions reviews", async () => {
    await call("POST", QUESTIONS, { token: "tok-a", json: body });
    const list = await (await call("GET", QUESTIONS, { token: "tok-a" })).json();
    expectSchema("ReviewList", list);
    expect(list.items.map((i: { id: string; module: string }) => [i.id, i.module])).toEqual([
      ["r1", "questions"],
    ]);
    expect((await (await call("GET", QUESTIONS, { token: "tok-b" })).json()).items).toEqual([]);

    const got = await call("GET", `${QUESTIONS}/r1`, { token: "tok-a" });
    expect(got.status).toBe(200);
    expectSchema("QuestionsReview", await got.json());
    for (const method of ["GET", "DELETE"]) {
      await expectError(
        await call(method, `${QUESTIONS}/r1`, { token: "tok-b" }),
        404,
        "review.not_found",
        "en",
      );
    }
    expect((await call("DELETE", `${QUESTIONS}/r1`, { token: "tok-a" })).status).toBe(204);
    await expectError(
      await call("GET", `${QUESTIONS}/r1`, { token: "tok-a" }),
      404,
      "review.not_found",
      "es",
    );
  });

  it.each([
    ["non-JSON body", { raw: "{not json" }],
    ["missing question", { json: { ledgerCsv: body.ledgerCsv } }],
    ["missing ledgerCsv", { json: { question: body.question } }],
    ["question over 500 characters", { json: { ...body, question: "a".repeat(501) } }],
    ["invalid today", { json: { ...body, today: "30/11/2026" } }],
    ["unreadable ledger", { json: { ...body, ledgerCsv: "hola" } }],
  ])("%s → 400 input.invalid", async (_name, opts) => {
    await expectError(
      await call("POST", QUESTIONS, { token: "tok-b", ...opts }),
      400,
      "input.invalid",
      "en",
    );
  });

  it("wrong method → 404 route.not_found; no session → 401", async () => {
    for (const [method, path] of [
      ["PUT", QUESTIONS],
      ["POST", `${QUESTIONS}/r1`],
    ]) {
      await expectError(
        await call(method!, path!, { token: "tok-a" }),
        404,
        "route.not_found",
        "es",
      );
    }
    await expectError(await call("GET", QUESTIONS), 401, "auth.required", "es");
  });

  it("a deployment without module 5 answers route.not_found", async () => {
    const { questions: _q, ...rest } = full;
    deps = rest;
    await expectError(
      await call("POST", QUESTIONS, { token: "tok-a", json: body }),
      404,
      "route.not_found",
      "es",
    );
  });

  it("module 5 ids answer 404 under processes, and the other way round", async () => {
    const own = (await (await call("POST", QUESTIONS, { token: "tok-a", json: body })).json()).id;
    const proc = (await (await call("POST", PROCESSES, { token: "tok-a", json: procBody })).json())
      .id;
    await expectError(
      await call("GET", `${QUESTIONS}/${proc}`, { token: "tok-a" }),
      404,
      "review.not_found",
      "es",
    );
    await expectError(
      await call("DELETE", `${PROCESSES}/${own}`, { token: "tok-a" }),
      404,
      "review.not_found",
      "es",
    );
  });

  it("shares the daily quota with the other modules → 402", async () => {
    expect((await call("POST", PROCESSES, { token: "tok-a", json: procBody })).status).toBe(201);
    for (let i = 1; i < PLANS.free.reviewsPerDay; i++) {
      expect((await call("POST", QUESTIONS, { token: "tok-a", json: body })).status).toBe(201);
    }
    await expectError(
      await call("POST", QUESTIONS, { token: "tok-a", json: body }),
      402,
      "plan.limit_reached",
      "es",
    );
  });
});

describe("sqlDeps wires module 5 over node:sqlite", () => {
  it("creates, isolates, meters and deletes a questions review", async () => {
    const db = nodeSqlite();
    await migrate(db, readMigrations(MIGRATIONS_DIR));
    let n = 0;
    const sql = await sqlDeps({
      db,
      auth: fakeAuth({ users: USERS, tenants: TENANTS }),
      now: () => NOW,
      newId: () => `q${++n}`,
    });
    deps = sql;
    const res = await call("POST", QUESTIONS, { token: "tok-a", json: body });
    expect(res.status).toBe(201);
    expectSchema("QuestionsReview", await res.json());
    const calls = await sql.questions.meter.calls("t-a", DAY);
    expect(calls.map((c) => c["gen_ai.provider.name"])).toEqual(["rules"]);
    expect(await sql.questions.meter.calls("t-b", DAY)).toEqual([]);
    await expectError(
      await call("DELETE", `${QUESTIONS}/q1`, { token: "tok-b" }),
      404,
      "review.not_found",
      "en",
    );
    expect((await call("DELETE", `${QUESTIONS}/q1`, { token: "tok-a" })).status).toBe(204);
  });
});
